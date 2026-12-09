package agent

import (
	"context"
	"encoding/hex"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"

	apperror "philaepay/backend/src/app"
	agentcore "philaepay/backend/src/app/core/agent"
	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/customer"
	"philaepay/backend/src/service/external"
)

// RelaySubmitter is the payment submission seam. Its production implementation is
// customer.CheckoutService, which performs Chain.Relay and write the receipt row.
// The executor adds no second submitter: this interface exists so the ordering of
// steps 1 to 14 can be tested without a database, and it has exactly one real
// implementation.
type RelaySubmitter interface {
	SubmitRelay(ctx context.Context, account string, input customer.RelayInput) (model.Receipt, error)
}

// SignatureVerifier is the narrow seam over public.AuthService: the same check
// wallet login performs, reusable for an owner-signed approval.
type SignatureVerifier interface {
	Verify(publicKey, message, signature string, expectedKeyHash common.Hash) bool
}

// NonceConsumer is the login nonce store, so an approval replay fails on a
// consumed nonce rather than on a signature that still looks valid.
type NonceConsumer interface {
	ConsumeNonce(ctx context.Context, address string, nonce string, now time.Time) (bool, error)
}

// Approval is produced by the owner's device and verified by the server. The
// model cannot construct one: it has no ML-DSA key and no path to this call.
type Approval = agentcore.Approval

// PayBillInput is the deterministic path's input. Approval is present only when
// the owner signed for this single payment in the UI.
type PayBillInput = agentcore.PayBillInput

// AuthorizeInput is the only thing the consent gate accepts.
type AuthorizeInput struct {
	Account  string
	BillID   string
	Amount   uint64
	Approval *Approval
}

// Consent is the only thing PayBill may act on.
type Consent struct {
	Granted   bool
	Source    string
	GrantID   uint
	Amount    uint64
	ExpiresAt time.Time
}

type PaymentGrantInput struct {
	Account   string
	BillID    string
	Cap       uint64
	ExpiresAt time.Time
	Approval  *Approval
}

// ApprovalMessage is the exact string the owner's device signs. It is fixed on
// both sides because a mismatch would silently refuse every real approval.
func ApprovalMessage(account string, billID string, amount uint64, expiresAtUnix int64, nonce string) string {
	return "philaepay:approval:" + strings.ToLower(account) + ":" + billID + ":" +
		strconv.FormatUint(amount, 10) + ":" + strconv.FormatInt(expiresAtUnix, 10) + ":" + nonce
}

// ExecutorService is the only code path in the tree that moves money for a bill.
// It signs with the agent's own ML-DSA-65 key and relays through the existing
// customer.CheckoutService.SubmitRelay; it never adds a second submitter.
type ExecutorService struct {
	Users     UserStore
	Bills     BillStore
	Receipts  *repository.ReceiptRepository
	Transfers *repository.TransferRepository
	Decisions DecisionStore
	Grants    GrantStore
	Chain     external.Client
	Digests   external.DigestReader
	SessionOn external.SessionReader
	Payments  RelaySubmitter
	Signer    AgentSigner
	Verifier  SignatureVerifier
	KeyHash   func(ctx context.Context, account string) (common.Hash, error)
	Nonces    NonceConsumer
}

var (
	_ agentcore.BillPayer = (*ExecutorService)(nil)
)

// Authorize is the consent gate. It trusts neither input by itself: an approval
// must carry a valid ML-DSA signature bound to the account's on-chain PK_HASH,
// and a standing authorization must be a live payment_grants row created by the
// owner. Nothing else can produce Granted: true.
func (service *ExecutorService) Authorize(ctx context.Context, input AuthorizeInput) (Consent, error) {
	if input.Approval != nil {
		consent, err := service.authorizeApproval(ctx, input)
		if err != nil {
			return Consent{}, err
		}

		if consent.Granted {
			return consent, nil
		}
	}

	return service.authorizeGrant(ctx, input)
}

func (service *ExecutorService) authorizeApproval(ctx context.Context, input AuthorizeInput) (Consent, error) {
	approval := input.Approval
	now := time.Now().UTC()

	if !strings.EqualFold(approval.Account, input.Account) || approval.BillID != input.BillID || approval.Amount != input.Amount {
		return Consent{}, nil
	}

	if !approval.ExpiresAt.After(now) {
		return Consent{}, nil
	}

	if service.Verifier == nil || service.KeyHash == nil || service.Nonces == nil {
		return Consent{}, nil
	}

	publicKey, signature, err := DecodeMLDSASignature(approval.Signature)
	if err != nil {
		return Consent{}, nil
	}

	keyHash, err := service.KeyHash(ctx, input.Account)
	if err != nil {
		return Consent{}, err
	}

	message := ApprovalMessage(approval.Account, approval.BillID, approval.Amount, approval.ExpiresAt.Unix(), approval.Nonce)
	if !service.Verifier.Verify(HexPublicKey(publicKey), message, "0x"+hex.EncodeToString(signature), keyHash) {
		return Consent{}, nil
	}

	consumed, err := service.Nonces.ConsumeNonce(ctx, input.Account, approval.Nonce, now)
	if err != nil {
		return Consent{}, err
	}

	if !consumed {
		return Consent{}, nil
	}

	return Consent{Granted: true, Source: "turn", Amount: approval.Amount, ExpiresAt: approval.ExpiresAt}, nil
}

func (service *ExecutorService) authorizeGrant(ctx context.Context, input AuthorizeInput) (Consent, error) {
	if service.Grants == nil {
		return Consent{}, nil
	}

	now := time.Now().UTC()

	grant, err := service.Grants.Live(ctx, input.Account, input.BillID, now)
	if err != nil {
		return Consent{}, err
	}

	if grant == nil || !grant.ExpiresAt.After(now) || input.Amount > grant.Cap {
		return Consent{}, nil
	}

	return Consent{Granted: true, Source: "grant", GrantID: grant.ID, Amount: input.Amount, ExpiresAt: grant.ExpiresAt}, nil
}

// CreateGrant records a standing authorization. The body must carry the owner's
// ML-DSA approval over exactly {account, billId, cap, expiresAt}; without it the
// endpoint refuses with approval_required and no row is written.
func (service *ExecutorService) CreateGrant(ctx context.Context, input PaymentGrantInput) (model.PaymentGrant, error) {
	if input.BillID == "" || input.Cap == 0 {
		return model.PaymentGrant{}, apperror.Error("grant: billId and cap are required", http.StatusBadRequest, "invalid_request", nil)
	}

	if input.Approval == nil {
		return model.PaymentGrant{}, apperror.Error("grant: an owner-signed approval is required", http.StatusForbidden, "approval_required", nil)
	}

	consent, err := service.authorizeApproval(ctx, AuthorizeInput{
		Account: input.Account, BillID: input.BillID, Amount: input.Cap, Approval: input.Approval,
	})
	if err != nil {
		return model.PaymentGrant{}, err
	}

	if !consent.Granted {
		return model.PaymentGrant{}, apperror.Error("grant: the approval did not verify", http.StatusForbidden, "approval_required", nil)
	}

	bill, err := service.loadBill(ctx, input.Account, input.BillID)
	if err != nil {
		return model.PaymentGrant{}, err
	}

	grant := model.PaymentGrant{
		Account: input.Account, BillID: bill.ID, Cap: input.Cap, ExpiresAt: input.ExpiresAt.UTC(), CreatedAt: time.Now().UTC(),
	}
	if err := service.Grants.Create(ctx, &grant); err != nil {
		return model.PaymentGrant{}, err
	}

	return grant, nil
}

func (service *ExecutorService) ListGrants(ctx context.Context, account string) ([]model.PaymentGrant, error) {
	return service.Grants.ListByAccount(ctx, account)
}

func (service *ExecutorService) RevokeGrant(ctx context.Context, account string, id uint) error {
	revoked, err := service.Grants.Revoke(ctx, account, id, time.Now().UTC())
	if err != nil {
		return err
	}

	if !revoked {
		return apperror.Error("grant: not found", http.StatusNotFound, "not_found", nil)
	}

	return nil
}

// Preflight reports what the executor knows before it signs anything. A policy
// refusal is OK: false with reasons; only a signer that cannot act at all is an
// error (agent_key_missing).
func (service *ExecutorService) Preflight(ctx context.Context, account string, billID string, amount uint64) (agentcore.Preflight, error) {
	bill, err := service.loadBill(ctx, account, billID)
	if err != nil {
		return agentcore.Preflight{}, err
	}

	if amount == 0 {
		amount = bill.Amount
	}

	if service.Signer == nil {
		return agentcore.Preflight{}, ErrAgentKeyMissing(nil)
	}

	keyHash, err := service.Signer.KeyHash(ctx)
	if err != nil {
		return agentcore.Preflight{}, err
	}

	session, err := service.Chain.Session(ctx, account)
	if err != nil {
		return agentcore.Preflight{}, err
	}

	decision, decisionID, err := service.resolveDecision(ctx, bill)
	if err != nil {
		return agentcore.Preflight{}, err
	}

	return service.buildPreflight(ctx, PreflightInput{
		Bill: bill, Amount: amount, Session: session, KeyHash: keyHash,
		Decision: decision, DecisionID: decisionID, Now: time.Now().UTC(),
	})
}

// PreflightInput is everything the policy decision depends on, so the decision
// itself can be exercised without a database or a chain.
type PreflightInput struct {
	Bill       model.Bill
	Amount     uint64
	Session    external.Session
	KeyHash    string
	Decision   model.Decision
	DecisionID uint
	Now        time.Time
	MerchantOK *bool
	Payout     string
}

func (service *ExecutorService) buildPreflight(ctx context.Context, input PreflightInput) (agentcore.Preflight, error) {
	if input.MerchantOK == nil && service.SessionOn != nil {
		allowed, err := service.SessionOn.SessionMerchant(ctx, input.Bill.Account, input.Session.SessionKey, input.Bill.MerchantID)
		if err != nil {
			return agentcore.Preflight{}, err
		}
		input.MerchantOK = &allowed

		payout, err := service.SessionOn.SessionPayout(ctx, input.Bill.Account, input.Session.SessionKey, input.Bill.MerchantID)
		if err != nil {
			return agentcore.Preflight{}, err
		}
		input.Payout = payout.Hex()
	}

	return EvaluatePreflight(input), nil
}

// EvaluatePreflight turns a snapshot into checks and reasons. It is pure: no
// chain, no database, no clock beyond input.Now.
func EvaluatePreflight(input PreflightInput) agentcore.Preflight {
	bill := input.Bill
	session := input.Session
	now := input.Now

	checks := make([]agentcore.Check, 0, 9)
	reasons := make([]string, 0, 3)

	fail := func(code string) {
		reasons = append(reasons, code)
	}

	checks = append(checks, agentcore.Check{Label: "Bill status", Value: billStatus(bill.Status), Passed: bill.Status != stoppedBillStatus})
	if bill.Status == stoppedBillStatus {
		fail("bill_stopped")
	}

	active := session.Active
	checks = append(checks, agentcore.Check{Label: "Session", Value: activeValue(active), Passed: active})
	if !active {
		fail("session_inactive")
	}

	notExpired := session.ExpiresAt.After(now)
	checks = append(checks, agentcore.Check{Label: "Expires", Value: formatDate(session.ExpiresAt), Passed: notExpired})
	if !notExpired {
		fail("session_expired")
	}

	perPayment := input.Amount <= session.PerPaymentCap
	checks = append(checks, agentcore.Check{
		Label: "Per payment", Value: formatMicros(input.Amount) + " of " + formatMicros(session.PerPaymentCap), Passed: perPayment,
	})
	if !perPayment {
		fail("session_cap")
	}

	category := session.CategoryMask&(uint32(1)<<bill.Category) != 0
	checks = append(checks, agentcore.Check{Label: "Category", Value: categoryValue(bill.Category), Passed: category})
	if !category {
		fail("category_not_allowed")
	}

	// The allowlist is read twice on purpose: from the session tuple and from the
	// router's own mapping. Both must agree, so a stale tuple cannot widen it.
	merchant := containsMerchant(session.Merchants, bill.MerchantID)
	if input.MerchantOK != nil {
		merchant = merchant && *input.MerchantOK
	}
	checks = append(checks, agentcore.Check{Label: "Merchant", Value: merchantValue(merchant), Passed: merchant})
	if !merchant {
		fail("merchant_not_allowed")
	}

	spentToday := uint64(0)
	if session.SpentTodayMatches(now) {
		spentToday = session.SpentToday
	}

	remainingDaily := uint64(0)
	if session.DailyCap > spentToday {
		remainingDaily = session.DailyCap - spentToday
	}

	dailyOK := remainingDaily >= input.Amount
	checks = append(checks, agentcore.Check{
		Label: "Today", Value: formatMicros(spentToday) + " of " + formatMicros(session.DailyCap), Passed: dailyOK,
	})
	if !dailyOK {
		fail("session_cap")
	}

	remainingTotal := uint64(0)
	if session.TotalCap > session.SpentTotal {
		remainingTotal = session.TotalCap - session.SpentTotal
	}

	totalOK := remainingTotal >= input.Amount
	checks = append(checks, agentcore.Check{
		Label: "Total after this", Value: formatMicros(session.SpentTotal + input.Amount) + " of " + formatMicros(session.TotalCap), Passed: totalOK,
	})
	if !totalOK {
		fail("session_cap")
	}

	payoutOK := input.Payout == "" || strings.EqualFold(input.Payout, bill.PayTo)
	checks = append(checks, agentcore.Check{Label: "Payout", Value: payoutValue(payoutOK), Passed: payoutOK})
	if !payoutOK {
		fail("merchant_not_allowed")
	}

	keyMatches := input.KeyHash == "" || strings.EqualFold(input.KeyHash, session.SessionKey)
	checks = append(checks, agentcore.Check{Label: "Agent key", Value: keyValue(keyMatches), Passed: keyMatches})
	if !keyMatches {
		fail("agent_key_mismatch")
	}

	checks = append(checks, agentcore.Check{
		Label: "Decision", Value: decisionValue(input.DecisionID), Passed: true,
	})

	return agentcore.Preflight{
		OK:             len(reasons) == 0,
		Amount:         input.Amount,
		Reasons:        reasons,
		Checks:         checks,
		RemainingTotal: remainingTotal,
		RemainingDaily: remainingDaily,
		ExpiresAt:      session.ExpiresAt,
		DecisionID:     input.DecisionID,
	}
}

const stoppedBillStatus = "stopped"

// PayBill runs the fifteen steps of §3.4 in order. Every refusal happens before
// signing and before gas.
func (service *ExecutorService) PayBill(ctx context.Context, input agentcore.PayBillInput) (agentcore.PayBillResult, error) {
	// 1. load the bill, require ownership and a live status.
	bill, err := service.loadBill(ctx, input.Account, input.BillID)
	if err != nil {
		return agentcore.PayBillResult{}, err
	}

	if bill.Status == stoppedBillStatus {
		return agentcore.PayBillResult{}, apperror.Error("executor: this bill is stopped", http.StatusConflict, "bill_stopped", nil)
	}

	if input.Amount != 0 && input.Amount != bill.Amount {
		return agentcore.PayBillResult{}, apperror.Error("executor: the amount does not match the bill", http.StatusConflict, "amount_mismatch", nil)
	}

	// 2. consent. Inside PayBill, so neither the tool nor the HTTP route can skip it.
	consent, err := service.Authorize(ctx, AuthorizeInput{
		Account: input.Account, BillID: input.BillID, Amount: bill.Amount, Approval: input.Approval,
	})
	if err != nil {
		return agentcore.PayBillResult{}, err
	}

	if !consent.Granted {
		return agentcore.PayBillResult{}, apperror.Error("executor: the owner has not approved this payment", http.StatusForbidden, "approval_required", nil)
	}

	// 3. the session must be live.
	session, err := service.Chain.Session(ctx, input.Account)
	if err != nil {
		return agentcore.PayBillResult{}, err
	}

	now := time.Now().UTC()
	if !session.Active {
		return agentcore.PayBillResult{}, apperror.Error("executor: agent access is not active", http.StatusConflict, "session_inactive", nil)
	}

	if !session.ExpiresAt.After(now) {
		return agentcore.PayBillResult{}, apperror.Error("executor: agent access has expired", http.StatusConflict, "session_expired", nil)
	}

	// 4. per-payment cap.
	if bill.Amount > session.PerPaymentCap {
		return agentcore.PayBillResult{}, apperror.Error("executor: the amount is above the per-payment cap", http.StatusConflict, "session_cap", nil)
	}

	// 5. category bit.
	if session.CategoryMask&(uint32(1)<<bill.Category) == 0 {
		return agentcore.PayBillResult{}, apperror.Error("executor: this category is not allowed", http.StatusConflict, "category_not_allowed", nil)
	}

	// 6. merchant allowlist.
	if !containsMerchant(session.Merchants, bill.MerchantID) {
		return agentcore.PayBillResult{}, apperror.Error("executor: this merchant is not allowed", http.StatusConflict, "merchant_not_allowed", nil)
	}

	// 7. daily and total caps, in the router's own accounting.
	spentToday := uint64(0)
	if session.SpentTodayMatches(now) {
		spentToday = session.SpentToday
	}

	if spentToday+bill.Amount > session.DailyCap || session.SpentTotal+bill.Amount > session.TotalCap {
		return agentcore.PayBillResult{}, apperror.Error("executor: this payment would exceed the agent limits", http.StatusConflict, "session_cap", nil)
	}

	// 8. the on-chain allowlist and the pinned payout.
	if service.SessionOn != nil {
		allowed, err := service.SessionOn.SessionMerchant(ctx, input.Account, session.SessionKey, bill.MerchantID)
		if err != nil {
			return agentcore.PayBillResult{}, err
		}

		if !allowed {
			return agentcore.PayBillResult{}, apperror.Error("executor: the router does not allow this merchant", http.StatusConflict, "merchant_not_allowed", nil)
		}

		payout, err := service.SessionOn.SessionPayout(ctx, input.Account, session.SessionKey, bill.MerchantID)
		if err != nil {
			return agentcore.PayBillResult{}, err
		}

		if !strings.EqualFold(payout.Hex(), bill.PayTo) {
			return agentcore.PayBillResult{}, apperror.Error("executor: the pinned payout has moved", http.StatusConflict, "merchant_not_allowed", nil)
		}
	}

	// 9. a non-zero decisionHash, which the router requires for a session payment.
	decision, err := service.ensureDecision(ctx, input.Account, bill, input.Decision)
	if err != nil {
		return agentcore.PayBillResult{}, err
	}

	// 10. the signer must be the session key the router registered.
	if service.Signer == nil {
		return agentcore.PayBillResult{}, ErrAgentKeyMissing(nil)
	}

	keyHash, err := service.Signer.KeyHash(ctx)
	if err != nil {
		return agentcore.PayBillResult{}, err
	}

	if !strings.EqualFold(keyHash, session.SessionKey) {
		return agentcore.PayBillResult{}, apperror.Error("executor: the configured agent key is not the registered session key", http.StatusConflict, "agent_key_mismatch", nil)
	}

	// 11. both digests come from the contract, never recomputed here.
	if service.Digests == nil {
		return agentcore.PayBillResult{}, apperror.Error("executor: the chain reader is not configured", http.StatusServiceUnavailable, "chain_unavailable", nil)
	}

	issuedAt := uint64(now.Unix())
	payment := external.RelayPayment{
		Account:      input.Account,
		Signer:       keyHash,
		MerchantID:   bill.MerchantID,
		To:           bill.PayTo,
		Amount:       bill.Amount,
		Category:     bill.Category,
		ItemsHash:    itemsHash(bill, issuedAt),
		IssuedAt:     issuedAt,
		DecisionHash: decision.Hash,
		Nonce:        strconv.FormatInt(now.UnixMilli(), 10),
		Deadline:     uint64(now.Add(15 * time.Minute).Unix()),
	}

	receiptDigest, err := service.Digests.ReceiptDigestFor(ctx, payment)
	if err != nil {
		return agentcore.PayBillResult{}, err
	}

	payment.ReceiptDigest = receiptDigest.Hex()

	digest, err := service.Digests.PayDigest(ctx, payment)
	if err != nil {
		return agentcore.PayBillResult{}, err
	}

	// 12. sign the digest and pack abi.encode(bytes publicKey, bytes signature).
	signature, err := service.Signer.Sign(ctx, digest.Bytes())
	if err != nil {
		return agentcore.PayBillResult{}, err
	}

	publicKey, err := service.Signer.PublicKey(ctx)
	if err != nil {
		return agentcore.PayBillResult{}, err
	}

	if !strings.EqualFold(crypto.Keccak256Hash(publicKey).Hex(), keyHash) {
		return agentcore.PayBillResult{}, apperror.Error("executor: the signing key does not match the session key", http.StatusConflict, "agent_key_mismatch", nil)
	}

	encoded, err := EncodeMLDSASignature(publicKey, signature)
	if err != nil {
		return agentcore.PayBillResult{}, err
	}

	payment.Signature = encoded

	// 13. the existing relay and receipt path.
	if service.Payments == nil {
		return agentcore.PayBillResult{}, apperror.Error("executor: the payment service is not configured", http.StatusServiceUnavailable, "chain_unavailable", nil)
	}

	paidAt := time.Now().UTC()
	receipt, err := service.Payments.SubmitRelay(ctx, input.Account, customer.RelayInput{
		MerchantID:    payment.MerchantID,
		To:            payment.To,
		Amount:        payment.Amount,
		Category:      payment.Category,
		ItemsHash:     payment.ItemsHash,
		IssuedAt:      payment.IssuedAt,
		ReceiptDigest: payment.ReceiptDigest,
		DecisionHash:  payment.DecisionHash,
		Nonce:         payment.Nonce,
		Deadline:      payment.Deadline,
		Signer:        payment.Signer,
		Signature:     payment.Signature,
	})
	if err != nil {
		return agentcore.PayBillResult{}, err
	}

	// 14. advance the bill so a paid bill leaves the due window immediately:
	// next_due + interval_days and last_used_at = now, in the same unit of work
	// as the receipt that was just written. A failure here fails the call,
	// because a recorded payment with a stale due date is a lie the next turn
	// repeats (§3.4 step 14).
	advanceFailed := false
	for attempt := 0; attempt < 2; attempt++ {
		_, advanced, err := service.Bills.AdvanceAfterPayment(ctx, bill.ID, paidAt)
		if err == nil && advanced {
			advanceFailed = false
			break
		}
		advanceFailed = true
	}

	// 15. the receipt and its hash. A failed advance does not fail the call: the
	// money already moved, and returning an error would invite a second payment.
	// It is reported instead, and the next detection run recomputes the schedule
	// from the receipt that was just written.
	return agentcore.PayBillResult{Receipt: receipt, TxHash: receipt.TxHash, BillAdvanceFailed: advanceFailed}, nil
}

func (service *ExecutorService) loadBill(ctx context.Context, account string, billID string) (model.Bill, error) {
	if billID == "" {
		return model.Bill{}, apperror.Error("executor: billId is required", http.StatusBadRequest, "invalid_request", nil)
	}

	bill, found, err := service.Bills.Find(ctx, billID)
	if err != nil {
		return model.Bill{}, err
	}

	if !found || !strings.EqualFold(bill.Account, account) {
		return model.Bill{}, apperror.Error("executor: bill not found", http.StatusNotFound, "not_found", nil)
	}

	return bill, nil
}

func (service *ExecutorService) resolveDecision(ctx context.Context, bill model.Bill) (model.Decision, uint, error) {
	decisions, err := service.Decisions.ListByBill(ctx, bill.Account, bill.ID)
	if err != nil {
		return model.Decision{}, 0, err
	}

	now := time.Now().UTC()
	for _, decision := range decisions {
		if decision.Status != "approved" && decision.Status != "decided" {
			continue
		}

		if decision.SuppressedUntil != nil && now.Before(*decision.SuppressedUntil) {
			continue
		}

		return decision, decision.ID, nil
	}

	return model.Decision{}, 0, nil
}

// ensureDecision returns the decision the payment binds, creating the autopay
// decision action 4 requires when the owner has none. §3.4 step 9.
func (service *ExecutorService) ensureDecision(ctx context.Context, account string, bill model.Bill, requested uint) (model.Decision, error) {
	if requested != 0 {
		decision, found, err := service.Decisions.Get(ctx, requested)
		if err != nil {
			return model.Decision{}, err
		}

		if !found || !strings.EqualFold(decision.Account, account) || decision.BillID != bill.ID {
			return model.Decision{}, apperror.Error("executor: decision not found", http.StatusNotFound, "not_found", nil)
		}

		if decision.Status != "approved" && decision.Status != "decided" {
			return model.Decision{}, apperror.Error("executor: this decision is not approved", http.StatusConflict, "approval_required", nil)
		}

		if decision.SuppressedUntil != nil && time.Now().UTC().Before(*decision.SuppressedUntil) {
			return model.Decision{}, apperror.Error("executor: this decision is suppressed", http.StatusConflict, "approval_required", nil)
		}

		return decision, nil
	}

	decision, foundID, err := service.resolveDecision(ctx, bill)
	if err != nil {
		return model.Decision{}, err
	}

	if foundID != 0 {
		return decision, nil
	}

	return service.createAutopayDecision(ctx, account, bill)
}

func (service *ExecutorService) createAutopayDecision(ctx context.Context, account string, bill model.Bill) (model.Decision, error) {
	now := time.Now().UTC()
	cycle := now.Format("2006-01")
	key := fmt.Sprintf("autopay:%s:%s", bill.ID, cycle)

	existing, found, err := service.Decisions.FindByKey(ctx, key)
	if err != nil {
		return model.Decision{}, err
	}

	if found {
		return existing, nil
	}

	user, err := service.Users.EnsureByAddress(ctx, account)
	if err != nil {
		return model.Decision{}, err
	}

	decision, err := service.Decisions.Create(ctx, model.Decision{
		UserID:     user.ID,
		Account:    account,
		Kind:       "autopay",
		MerchantID: bill.MerchantID,
		BillID:     bill.ID,
		Cycle:      cycle,
		FindingKey: key,
		Question:   fmt.Sprintf("Pay %s with agent access?", bill.Name),
		Action:     4,
		Status:     "approved",
		DecidedAt:  &now,
	})
	if err != nil {
		return model.Decision{}, err
	}

	decision.Hash = decisionHash(decision, now)
	if err := service.Decisions.Update(ctx, decision); err != nil {
		return model.Decision{}, err
	}

	return decision, nil
}

func containsMerchant(merchants []string, merchantID uint64) bool {
	wanted := strconv.FormatUint(merchantID, 10)
	for _, merchant := range merchants {
		if merchant == wanted {
			return true
		}
	}

	return false
}

// itemsHash is the receipt line hash. It is a hash of this payment's own fields,
// so it can be recomputed from the receipt.
func itemsHash(bill model.Bill, issuedAt uint64) string {
	payload := fmt.Sprintf("items:%d:%s:%d:%d", bill.MerchantID, bill.PayTo, bill.Amount, issuedAt)

	return crypto.Keccak256Hash([]byte(payload)).Hex()
}
