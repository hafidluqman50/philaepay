package agent

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	apperror "philaepay/backend/src/app"
	agentcore "philaepay/backend/src/app/core/agent"
	"philaepay/backend/src/model"
	"philaepay/backend/src/service/external"
)

// The detector's whole definition of a subscription, in named constants so a
// reviewer can change the arithmetic without reading the algorithm.
const (
	detectWindowDays  = 180
	minOccurrences    = 2
	minIntervalDays   = 20
	maxIntervalDays   = 45
	intervalTolerance = 0.20
	dueWindowDays     = 3
	unusedAfterDays   = 30

	// defaultIntervalDays is what an accepted candidate advances by when the
	// request carries no interval, matching the bills.interval_days default.
	defaultIntervalDays = 30
	// maxTrackedIntervalDays bounds what an owner may track: nothing more than a
	// year, so a typo cannot push a due date into the next decade.
	maxTrackedIntervalDays = 366
)

// notTrackedNote is the only sentence the detector uses for a merchant the owner
// has not accepted: no due date can be implied for a bill that does not exist.
const notTrackedNote = "Not tracked yet. Track it as a subscription?"

type Finding = agentcore.Finding

type FindingsView = agentcore.FindingsView

type SubscriptionCandidate = agentcore.SubscriptionCandidate

type PersistFindingInput = agentcore.PersistFindingInput

type PersistedFinding = agentcore.PersistedFinding

// SubscriptionService owns feature B: every finding it produces comes from rows
// in the database, never from a merchant name, id or amount written in code.
type SubscriptionService struct {
	Users     UserStore
	Bills     BillStore
	Receipts  ReceiptReader
	Transfers TransferReader
	Decisions DecisionStore
	Labels    LabelReader
	Chain     external.Client
}

type DetectInput struct {
	Account    string
	Now        time.Time
	WindowDays int
}

// AcceptInput is the owner's act of tracking a detected subscription. Every
// figure comes from the candidate the owner was shown; the payout and the
// category come from the merchant registry on chain, never from the request.
type AcceptInput struct {
	Account      string
	MerchantID   uint64
	Amount       uint64
	IntervalDays int
	NextDue      time.Time
	Name         string
	Category     uint8
}

// Candidates is Detect with the window expressed the way a tool argument is.
func (service *SubscriptionService) Candidates(ctx context.Context, account string, windowDays int) ([]SubscriptionCandidate, error) {
	return service.Detect(ctx, DetectInput{Account: account, Now: time.Now().UTC(), WindowDays: windowDays})
}

var _ agentcore.Detector = (*SubscriptionService)(nil)

// Detect reads verified receipts for the account, finds recurrence, and attaches
// the bill that already exists for the same merchant, if any.
func (service *SubscriptionService) Detect(ctx context.Context, input DetectInput) ([]SubscriptionCandidate, error) {
	receipts, err := service.Receipts.ListByAccount(ctx, input.Account)
	if err != nil {
		return nil, err
	}

	bills, err := service.Bills.ListByAccount(ctx, input.Account)
	if err != nil {
		return nil, err
	}

	names, err := service.merchantNames(ctx, receipts)
	if err != nil {
		return nil, err
	}

	return DetectCandidates(receipts, bills, names, input), nil
}

// Accept turns a detected subscription into a bill the agent can read, pay and
// advance. It is idempotent on (account, merchant_id): a second accept returns
// the row that already exists instead of creating a second claim on the owner's
// money. Nothing else in the tree creates a bill: not the detector, not the
// model and not the executor (§3.3.1).
func (service *SubscriptionService) Accept(ctx context.Context, input AcceptInput) (model.Bill, error) {
	if input.MerchantID == 0 || input.Amount == 0 || input.NextDue.IsZero() {
		return model.Bill{}, apperror.Error("subscription: merchantId, amount and nextDue are required", http.StatusBadRequest, "invalid_request", nil)
	}

	interval := input.IntervalDays
	if interval <= 0 {
		interval = defaultIntervalDays
	}

	if interval > maxTrackedIntervalDays {
		return model.Bill{}, apperror.Error("subscription: intervalDays must be 366 or less", http.StatusBadRequest, "invalid_request", nil)
	}

	existing, found, err := service.Bills.FindByMerchant(ctx, input.Account, input.MerchantID)
	if err != nil {
		return model.Bill{}, err
	}

	if found {
		return existing, nil
	}

	payTo, category, err := service.merchantTerms(ctx, input)
	if err != nil {
		return model.Bill{}, err
	}

	user, err := service.Users.EnsureByAddress(ctx, input.Account)
	if err != nil {
		return model.Bill{}, err
	}

	id, err := newBillID(input.MerchantID)
	if err != nil {
		return model.Bill{}, err
	}

	name := strings.TrimSpace(input.Name)
	if name == "" {
		name = "Merchant " + strconv.FormatUint(input.MerchantID, 10)
	}

	bill := model.Bill{
		ID: id, UserID: user.ID, Account: input.Account, MerchantID: input.MerchantID,
		Name: name, Amount: input.Amount, PayTo: payTo, NextDue: input.NextDue.UTC(),
		IntervalDays: interval, Autopay: false, Category: category, Status: "active",
	}

	if err := service.Bills.Create(ctx, bill); err != nil {
		// A concurrent accept can win the race; the row that exists is the answer,
		// so the caller never sees two bills for one merchant.
		if existing, found, findErr := service.Bills.FindByMerchant(ctx, input.Account, input.MerchantID); findErr == nil && found {
			return existing, nil
		}

		return model.Bill{}, err
	}

	return bill, nil
}

// merchantTerms reads the payout and the default category from the merchant
// registry on chain. A payout written by the client would be a payout the agent
// pays to, so it is never taken from the request.
func (service *SubscriptionService) merchantTerms(ctx context.Context, input AcceptInput) (string, uint8, error) {
	if service.Chain == nil {
		return "", 0, apperror.Error("subscription: the chain reader is not configured", http.StatusServiceUnavailable, "chain_unavailable", nil)
	}

	merchant, err := service.Chain.Merchant(ctx, input.MerchantID)
	if err != nil {
		return "", 0, apperror.Error(
			"subscription: the merchant registry could not be read, so no payout is known: "+err.Error(),
			http.StatusServiceUnavailable, "chain_unavailable", err,
		)
	}

	if !merchant.Active || merchant.Payout == "" {
		return "", 0, apperror.Error("subscription: this merchant has no payout on chain", http.StatusConflict, "merchant_not_tracked", nil)
	}

	category := input.Category
	if category == 0 {
		category = merchant.DefaultCategory
	}

	return merchant.Payout, category, nil
}

// newBillID builds a bill id that cannot collide across accounts: the merchant
// id makes it readable, the random suffix makes it unique.
func newBillID(merchantID uint64) (string, error) {
	buffer := make([]byte, 8)
	if _, err := rand.Read(buffer); err != nil {
		return "", err
	}

	return "bill-" + strconv.FormatUint(merchantID, 10) + "-" + hex.EncodeToString(buffer), nil
}

func (service *SubscriptionService) merchantNames(ctx context.Context, receipts []model.Receipt) (map[uint64]string, error) {
	names := make(map[uint64]string)

	if service.Labels == nil {
		return names, nil
	}

	for _, receipt := range receipts {
		if _, found := names[receipt.MerchantID]; found {
			continue
		}

		label, found, err := service.Labels.Get(ctx, receipt.To)
		if err != nil {
			return nil, err
		}

		if found && label != "" {
			names[receipt.MerchantID] = label
		}
	}

	return names, nil
}

// DetectCandidates is the arithmetic on its own: verified receipts in, candidates
// out, no database and no clock beyond input.Now.
func DetectCandidates(receipts []model.Receipt, bills []model.Bill, names map[uint64]string, input DetectInput) []SubscriptionCandidate {
	windowDays := input.WindowDays
	if windowDays <= 0 {
		windowDays = detectWindowDays
	}

	now := input.Now
	if now.IsZero() {
		now = time.Now().UTC()
	}

	cutoff := now.AddDate(0, 0, -windowDays)

	verified := make([]model.Receipt, 0, len(receipts))
	for _, receipt := range receipts {
		if receipt.Status != "verified" {
			continue
		}

		if receipt.BlockTime.Before(cutoff) {
			continue
		}

		verified = append(verified, receipt)
	}

	sortReceipts(verified)

	candidates := make([]SubscriptionCandidate, 0)

	for _, group := range groupByMerchant(verified) {
		if len(group) < minOccurrences {
			continue
		}

		gaps := gapsInDays(group)
		if len(gaps) < minOccurrences-1 {
			continue
		}

		period := medianGapDays(gaps)
		if !isRecurring(gaps, period) {
			continue
		}

		last := group[len(group)-1]
		interval := int(math.Round(period))

		candidate := SubscriptionCandidate{
			MerchantID:   last.MerchantID,
			Name:         names[last.MerchantID],
			Amount:       last.Amount,
			IntervalDays: interval,
			Occurrences:  len(group),
			LastPaidAt:   last.BlockTime,
			NextDue:      last.BlockTime.Add(time.Duration(math.Round(period*24)) * time.Hour),
			Receipts:     receiptDigests(group),
		}

		if candidate.Name == "" {
			candidate.Name = "Merchant " + strconv.FormatUint(last.MerchantID, 10)
		}

		if bill, found := billForMerchant(bills, last.MerchantID); found {
			candidate.BillID = bill.ID
			candidate.Name = bill.Name
			candidate.Existing = true
		}

		candidates = append(candidates, candidate)
	}

	sort.Slice(candidates, func(left int, right int) bool {
		return candidates[left].NextDue.Before(candidates[right].NextDue)
	})

	return candidates
}

func sortReceipts(receipts []model.Receipt) {
	sort.SliceStable(receipts, func(left int, right int) bool {
		if receipts[left].BlockTime.Equal(receipts[right].BlockTime) {
			return receipts[left].LogIndex < receipts[right].LogIndex
		}

		return receipts[left].BlockTime.Before(receipts[right].BlockTime)
	})
}

func groupByMerchant(receipts []model.Receipt) [][]model.Receipt {
	order := make([]uint64, 0)
	groups := make(map[uint64][]model.Receipt)

	for _, receipt := range receipts {
		if _, seen := groups[receipt.MerchantID]; !seen {
			order = append(order, receipt.MerchantID)
		}

		groups[receipt.MerchantID] = append(groups[receipt.MerchantID], receipt)
	}

	out := make([][]model.Receipt, 0, len(order))
	for _, merchantID := range order {
		out = append(out, groups[merchantID])
	}

	return out
}

func gapsInDays(group []model.Receipt) []float64 {
	gaps := make([]float64, 0, len(group)-1)

	for index := 1; index < len(group); index++ {
		gaps = append(gaps, group[index].BlockTime.Sub(group[index-1].BlockTime).Hours()/24)
	}

	return gaps
}

func medianGapDays(gaps []float64) float64 {
	sorted := make([]float64, len(gaps))
	copy(sorted, gaps)
	sort.Float64s(sorted)

	middle := len(sorted) / 2
	if len(sorted)%2 == 1 {
		return sorted[middle]
	}

	return (sorted[middle-1] + sorted[middle]) / 2
}

// isRecurring is the one place the period rule lives: a monthly band, and every
// gap within intervalTolerance of the median.
func isRecurring(gaps []float64, period float64) bool {
	if period < minIntervalDays || period > maxIntervalDays {
		return false
	}

	lower := period * (1 - intervalTolerance)
	upper := period * (1 + intervalTolerance)

	for _, gap := range gaps {
		if gap < lower || gap > upper {
			return false
		}
	}

	return true
}

func billForMerchant(bills []model.Bill, merchantID uint64) (model.Bill, bool) {
	for _, bill := range bills {
		if bill.MerchantID == merchantID {
			return bill, true
		}
	}

	return model.Bill{}, false
}

func receiptDigests(group []model.Receipt) []string {
	digests := make([]string, 0, len(group))
	for _, receipt := range group {
		digests = append(digests, receipt.Digest)
	}

	return digests
}

// Analyze runs detection and the five deterministic rule sets, writes one
// decisions row per finding and returns them with their decision ids.
func (service *SubscriptionService) Analyze(ctx context.Context, account string, month string) (FindingsView, error) {
	computed, err := service.compute(ctx, account, month)
	if err != nil {
		return FindingsView{}, err
	}

	findings := make([]Finding, 0, len(computed))

	for _, finding := range computed {
		persisted, err := service.Persist(ctx, account, PersistFindingInput{
			Kind: finding.Kind, MerchantID: finding.MerchantID, BillID: finding.BillID, Cycle: finding.Cycle,
			Question: finding.Question, Evidence: finding.Evidence, Severity: finding.Severity, Numbers: finding.Numbers,
		})
		if err != nil {
			return FindingsView{}, err
		}

		if persisted.DecisionID == 0 {
			continue
		}

		findings = append(findings, Finding{
			Kind: finding.Kind, MerchantID: finding.MerchantID, Question: finding.Question,
			DecisionID: persisted.DecisionID, Actions: actionsFor(finding.Kind),
			Severity: finding.Severity, Numbers: finding.Numbers,
		})
	}

	return FindingsView{Findings: findings}, nil
}

// ListFindings is the read-only view: the same computation, joined with the
// decision row that already records it. It writes nothing.
func (service *SubscriptionService) ListFindings(ctx context.Context, account string, month string) (FindingsView, error) {
	computed, err := service.compute(ctx, account, month)
	if err != nil {
		return FindingsView{}, err
	}

	now := time.Now().UTC()
	findings := make([]Finding, 0, len(computed))

	for _, finding := range computed {
		decision, found, err := service.Decisions.FindByKey(ctx, findingKey(finding.Kind, finding.MerchantID, finding.Cycle))
		if err != nil {
			return FindingsView{}, err
		}

		if !found {
			continue
		}

		if decision.SuppressedUntil != nil && now.Before(*decision.SuppressedUntil) {
			continue
		}

		findings = append(findings, Finding{
			Kind: finding.Kind, MerchantID: finding.MerchantID, Question: decision.Question,
			DecisionID: decision.ID, Actions: actionsFor(finding.Kind),
			Severity: finding.Severity, Numbers: finding.Numbers,
		})
	}

	return FindingsView{Findings: findings}, nil
}

// Persist is the only writer of decisions rows for analyzer findings. The unique
// finding_key index makes a second run in the same cycle return the existing row.
func (service *SubscriptionService) Persist(ctx context.Context, account string, input PersistFindingInput) (PersistedFinding, error) {
	if input.Cycle == "" {
		return PersistedFinding{}, apperror.Error("analyzer: cycle is required", http.StatusBadRequest, "invalid_request", nil)
	}

	key := findingKey(input.Kind, input.MerchantID, input.Cycle)

	existing, found, err := service.Decisions.FindByKey(ctx, key)
	if err != nil {
		return PersistedFinding{}, err
	}

	if found {
		if existing.SuppressedUntil != nil && time.Now().UTC().Before(*existing.SuppressedUntil) {
			return PersistedFinding{DecisionID: 0, Created: false, Kind: input.Kind}, nil
		}

		return PersistedFinding{DecisionID: existing.ID, Created: false, Kind: existing.Kind}, nil
	}

	user, err := service.Users.EnsureByAddress(ctx, account)
	if err != nil {
		return PersistedFinding{}, err
	}

	decision, err := service.Decisions.Create(ctx, model.Decision{
		UserID:     user.ID,
		Account:    account,
		Kind:       input.Kind,
		MerchantID: input.MerchantID,
		BillID:     input.BillID,
		Cycle:      input.Cycle,
		FindingKey: key,
		Question:   input.Question,
		Action:     0,
		Status:     "pending",
	})
	if err != nil {
		return PersistedFinding{}, err
	}

	return PersistedFinding{DecisionID: decision.ID, Created: true, Kind: decision.Kind}, nil
}

// findingKey is the idempotency key: kind, merchant and cycle, as the plan says.
func findingKey(kind string, merchantID uint64, cycle string) string {
	return fmt.Sprintf("%s:%d:%s", kind, merchantID, cycle)
}

func actionsFor(kind string) []string {
	if kind == "unused_subscription" {
		return []string{"stop", "keep"}
	}

	return []string{"keep"}
}

// computedFinding is one rule result before it becomes a decisions row.
type computedFinding struct {
	Kind       string
	MerchantID uint64
	BillID     string
	Cycle      string
	Question   string
	Severity   string
	Numbers    []string
	Evidence   []string
}

func (service *SubscriptionService) compute(ctx context.Context, account string, month string) ([]computedFinding, error) {
	parsed, err := time.Parse("2006-01", month)
	if err != nil {
		return nil, apperror.Error("analyzer: month must be YYYY-MM", http.StatusBadRequest, "invalid_request", err)
	}

	cycle := parsed.Format("2006-01")
	now := time.Now().UTC()

	receipts, err := service.Receipts.ListByAccount(ctx, account)
	if err != nil {
		return nil, err
	}

	bills, err := service.Bills.ListByAccount(ctx, account)
	if err != nil {
		return nil, err
	}

	names, err := service.merchantNames(ctx, receipts)
	if err != nil {
		return nil, err
	}

	session := external.Session{}
	if service.Chain != nil {
		if stored, err := service.Chain.Session(ctx, account); err == nil {
			session = stored
		}
	}

	candidates := DetectCandidates(receipts, bills, names, DetectInput{Account: account, Now: now})

	findings := make([]computedFinding, 0)
	findings = append(findings, newSubscriptionFindings(candidates, cycle)...)
	findings = append(findings, priceIncreaseFindings(receipts, names, cycle)...)
	findings = append(findings, unusedSubscriptionFindings(bills, receipts, names, cycle, now)...)
	findings = append(findings, capPressureFindings(candidates, session, cycle)...)

	income, err := service.spendAboveIncome(ctx, account, parsed, cycle)
	if err != nil {
		return nil, err
	}

	findings = append(findings, income...)

	return findings, nil
}

// newSubscriptionFindings: a recurring merchant with no bill yet.
func newSubscriptionFindings(candidates []SubscriptionCandidate, cycle string) []computedFinding {
	findings := make([]computedFinding, 0)

	for _, candidate := range candidates {
		if candidate.Existing {
			continue
		}

		question := fmt.Sprintf(
			"I see %d charges from %s every ~%d days, last %s on %s. %s",
			candidate.Occurrences, candidate.Name, candidate.IntervalDays,
			formatMicros(candidate.Amount), formatDate(candidate.LastPaidAt), notTrackedNote,
		)

		findings = append(findings, computedFinding{
			Kind: "new_subscription", MerchantID: candidate.MerchantID, Cycle: cycle,
			Question: question, Severity: "info",
			Numbers:  []string{formatMicros(candidate.Amount), strconv.Itoa(candidate.IntervalDays), formatDate(candidate.LastPaidAt)},
			Evidence: candidate.Receipts,
		})
	}

	return findings
}

// priceIncreaseFindings: the last two verified receipts for one merchant rose.
func priceIncreaseFindings(receipts []model.Receipt, names map[uint64]string, cycle string) []computedFinding {
	verified := make([]model.Receipt, 0, len(receipts))
	for _, receipt := range receipts {
		if receipt.Status == "verified" {
			verified = append(verified, receipt)
		}
	}

	sortReceipts(verified)

	findings := make([]computedFinding, 0)

	for _, group := range groupByMerchant(verified) {
		if len(group) < 2 {
			continue
		}

		previous := group[len(group)-2]
		current := group[len(group)-1]

		if current.Amount <= previous.Amount || current.MerchantID != previous.MerchantID {
			continue
		}

		name := merchantName(names, current.MerchantID)
		question := fmt.Sprintf("%s rose from %s to %s. Keep it?", name, formatMicros(previous.Amount), formatMicros(current.Amount))

		findings = append(findings, computedFinding{
			Kind: "price_increase", MerchantID: current.MerchantID, Cycle: cycle,
			Question: question, Severity: "warn",
			Numbers:  []string{formatMicros(previous.Amount), formatMicros(current.Amount)},
			Evidence: []string{previous.Digest, current.Digest},
		})
	}

	return findings
}

// unusedSubscriptionFindings: a live bill renews soon and nothing has used it
// since the last payment or within the unused window. bill.last_used_at is the
// only usage signal in this codebase, so the wording says "last recorded use".
func unusedSubscriptionFindings(bills []model.Bill, receipts []model.Receipt, names map[uint64]string, cycle string, now time.Time) []computedFinding {
	findings := make([]computedFinding, 0)
	horizon := now.AddDate(0, 0, dueWindowDays)

	for _, bill := range bills {
		if bill.Status == "stopped" || bill.NextDue.IsZero() || bill.NextDue.After(horizon) {
			continue
		}

		lastPayment := time.Time{}
		for _, receipt := range receipts {
			if receipt.MerchantID == bill.MerchantID && receipt.Status == "verified" && receipt.BlockTime.After(lastPayment) {
				lastPayment = receipt.BlockTime
			}
		}

		unusedSince := now.AddDate(0, 0, -unusedAfterDays)
		if lastPayment.After(unusedSince) {
			unusedSince = lastPayment
		}

		if bill.LastUsedAt == nil || !bill.LastUsedAt.Before(unusedSince) {
			continue
		}

		days := daysBetween(now, bill.NextDue)
		unused := int(now.Sub(*bill.LastUsedAt).Hours() / 24)
		name := bill.Name
		if name == "" {
			name = merchantName(names, bill.MerchantID)
		}

		question := fmt.Sprintf("%s renews in %d days. Last recorded use %d days ago. Stop it?", name, days, unused)

		findings = append(findings, computedFinding{
			Kind: "unused_subscription", MerchantID: bill.MerchantID, BillID: bill.ID, Cycle: cycle,
			Question: question, Severity: "warn",
			Numbers:  []string{formatDate(bill.NextDue), strconv.Itoa(days), strconv.Itoa(unused)},
			Evidence: []string{formatDate(*bill.LastUsedAt)},
		})
	}

	return findings
}

// capPressureFindings: what is left of the session cannot cover what renews.
func capPressureFindings(candidates []SubscriptionCandidate, session external.Session, cycle string) []computedFinding {
	if !session.Active {
		return nil
	}

	remaining := uint64(0)
	if session.TotalCap > session.SpentTotal {
		remaining = session.TotalCap - session.SpentTotal
	}

	findings := make([]computedFinding, 0)

	for _, candidate := range candidates {
		if !candidate.Existing {
			continue
		}

		if remaining >= candidate.Amount {
			continue
		}

		question := fmt.Sprintf(
			"My cap has %s left and %s needs %s on %s.",
			formatMicros(remaining), candidate.Name, formatMicros(candidate.Amount), formatDate(candidate.NextDue),
		)

		findings = append(findings, computedFinding{
			Kind: "renewal_exceeds_cap", MerchantID: candidate.MerchantID, BillID: candidate.BillID, Cycle: cycle,
			Question: question, Severity: "alert",
			Numbers:  []string{formatMicros(remaining), formatMicros(candidate.Amount), formatDate(candidate.NextDue)},
			Evidence: candidate.Receipts,
		})
	}

	return findings
}

// spendAboveIncomeFindings: the month's transfers out are bigger than in, top-ups
// excluded, because a top-up is not income.
func (service *SubscriptionService) spendAboveIncome(ctx context.Context, account string, parsed time.Time, cycle string) ([]computedFinding, error) {
	start := time.Date(parsed.Year(), parsed.Month(), 1, 0, 0, 0, 0, time.UTC)

	transfers, err := service.Transfers.ListBetween(ctx, account, start, start.AddDate(0, 1, 0))
	if err != nil {
		return nil, err
	}

	var in uint64
	var out uint64

	for _, transfer := range transfers {
		if transfer.Kind == "topup" {
			continue
		}

		if transfer.To == account {
			in += transfer.Amount
		}

		if transfer.From == account {
			out += transfer.Amount
		}
	}

	if out <= in {
		return nil, nil
	}

	return []computedFinding{{
		Kind: "spend_above_income", MerchantID: 0, Cycle: cycle,
		Question: fmt.Sprintf("You spent %s more than you earned.", formatMicros(out-in)),
		Severity: "warn",
		Numbers:  []string{formatMicros(out - in)},
	}}, nil
}

func merchantName(names map[uint64]string, merchantID uint64) string {
	if name, found := names[merchantID]; found && name != "" {
		return name
	}

	return "Merchant " + strconv.FormatUint(merchantID, 10)
}

func daysBetween(from time.Time, to time.Time) int {
	days := int(to.Sub(from).Hours() / 24)
	if days < 0 {
		return 0
	}

	return days
}

func formatAmount(amount uint64) string {
	whole := amount / 1_000_000
	fraction := amount % 1_000_000
	if fraction%10_000 == 0 {
		return fmt.Sprintf("%d.%02d", whole, fraction/10_000)
	}

	return fmt.Sprintf("%d.%03d", whole, fraction/1_000)
}
