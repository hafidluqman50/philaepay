package agent

import (
	"errors"
	"context"
	"strings"
	"testing"
	"time"

	agentcore "philaepay/backend/src/app/core/agent"
	"philaepay/backend/src/model"
	agentsvc "philaepay/backend/src/service/agent"
)

// A detected subscription becomes a bill only through Accept, and a second
// accept returns the row that already exists instead of creating a second one
// (§3.3.1, DoD 13).
func TestAcceptSubscription_CreatesOnceThenReturnsTheSameRow(t *testing.T) {
	now := time.Now().UTC()
	bills := &fakeBills{}
	service := &agentsvc.SubscriptionService{
		Users: fakeUsers{}, Bills: bills, Receipts: &fakeReceipts{}, Transfers: fakeTransfers{},
		Decisions: &fakeDecisions{}, Labels: fakeLabels{}, Chain: &fakeChain{},
	}

	input := agentsvc.AcceptInput{
		Account: testAccount, MerchantID: 4242, Amount: 20_000, IntervalDays: 30,
		NextDue: now.AddDate(0, 0, 5), Name: "A merchant",
	}

	first, err := service.Accept(context.Background(), input)
	if err != nil {
		t.Fatalf("first Accept: %v", err)
	}

	if bills.creates != 1 {
		t.Fatalf("the first accept created %d bills, want 1", bills.creates)
	}

	if first.ID == "" {
		t.Fatal("the created bill has no id")
	}

	if first.IntervalDays != 30 {
		t.Fatalf("intervalDays is %d, want 30", first.IntervalDays)
	}

	if first.Autopay {
		t.Fatal("the created bill has autopay on: a grant, not a bill flag, authorizes a payment")
	}

	if first.PayTo == "" {
		t.Fatal("the created bill has no payout: it could never be paid")
	}

	if first.Status != "active" {
		t.Fatalf("status is %q, want active", first.Status)
	}

	second, err := service.Accept(context.Background(), input)
	if err != nil {
		t.Fatalf("second Accept: %v", err)
	}

	if bills.creates != 1 {
		t.Fatalf("the second accept created a second bill: %d creates", bills.creates)
	}

	if second.ID != first.ID {
		t.Fatalf("the second accept returned bill %q, want %q", second.ID, first.ID)
	}

	// The admin answer stays the same even when the second request carries
	// different numbers: the row that exists wins.
	input.Amount = 99_000
	third, err := service.Accept(context.Background(), input)
	if err != nil {
		t.Fatalf("third Accept: %v", err)
	}

	if third.ID != first.ID || third.Amount != first.Amount {
		t.Fatalf("the third accept returned %+v, want the first row", third)
	}
}

// Accept refuses a request that would become a bill it cannot pay.
func TestAcceptSubscription_RequiresMerchantAmountAndDueDate(t *testing.T) {
	service := &agentsvc.SubscriptionService{
		Users: fakeUsers{}, Bills: &fakeBills{}, Receipts: &fakeReceipts{}, Transfers: fakeTransfers{},
		Decisions: &fakeDecisions{}, Labels: fakeLabels{}, Chain: &fakeChain{},
	}

	_, err := service.Accept(context.Background(), agentsvc.AcceptInput{
		Account: testAccount, MerchantID: 4242, Amount: 0, NextDue: time.Now().UTC(),
	})

	if code := appCode(err); code != "invalid_request" {
		t.Fatalf("code is %q, want invalid_request", code)
	}
}

// G-14 (§2): a paid bill leaves the due window immediately, so paying twice
// leaves zero due findings, not two.
func TestPayBill_AdvanceKeepsPaidBillOutOfTheDueWindow(t *testing.T) {
	now := time.Now().UTC()
	harness := newHarness(t)

	// The bill renews tomorrow and nothing has used it since last month.
	lastUsed := now.AddDate(0, 0, -45)
	harness.bills.bill.NextDue = now.AddDate(0, 0, 1)
	harness.bills.bill.LastUsedAt = &lastUsed
	harness.bills.bill.IntervalDays = 30

	receipts := &fakeReceipts{rows: []model.Receipt{verifiedReceipt(testMerchant, 20_000, now.AddDate(0, 0, -30))}}

	subscription := &agentsvc.SubscriptionService{
		Users: fakeUsers{}, Bills: harness.bills, Receipts: receipts, Transfers: fakeTransfers{},
		Decisions: &fakeDecisions{}, Labels: fakeLabels{},
	}

	cycle := now.Format("2006-01")

	dueFindings := func(step string) int {
		view, err := subscription.Analyze(context.Background(), testAccount, cycle)
		if err != nil {
			t.Fatalf("%s: Analyze: %v", step, err)
		}

		count := 0
		for _, finding := range view.Findings {
			if finding.Kind == "unused_subscription" && finding.MerchantID == testMerchant {
				count++
			}
		}

		return count
	}

	if before := dueFindings("before payment"); before != 1 {
		t.Fatalf("before the payment there are %d due findings, want 1", before)
	}

	harness.grants.grant = liveGrant()

	if _, err := harness.service.PayBill(context.Background(), agentcore.PayBillInput{Account: testAccount, BillID: testBillID}); err != nil {
		t.Fatalf("first PayBill: %v", err)
	}

	afterFirst := harness.bills.bill.NextDue
	if !afterFirst.After(now.AddDate(0, 0, 25)) {
		t.Fatalf("next_due is %s after the payment, want it advanced by interval_days", afterFirst)
	}

	if harness.bills.bill.LastUsedAt == nil || !harness.bills.bill.LastUsedAt.After(lastUsed) {
		t.Fatalf("last_used_at is %v after the payment, want it set to now", harness.bills.bill.LastUsedAt)
	}

	if after := dueFindings("after one payment"); after != 0 {
		t.Fatalf("after the payment there are %d due findings, want 0: a paid bill must leave the due window", after)
	}

	if _, err := harness.service.PayBill(context.Background(), agentcore.PayBillInput{Account: testAccount, BillID: testBillID}); err != nil {
		t.Fatalf("second PayBill: %v", err)
	}

	if after := dueFindings("after two payments"); after != 0 {
		t.Fatalf("after two payments there are %d due findings, want 0", after)
	}

	// The renewal is anchored to the payment time and is monotonic, so paying
	// twice in the same instant cannot move the due date backwards, and paying
	// again later moves it forward from the later payment.
	if second := harness.bills.bill.NextDue; second.Before(afterFirst) {
		t.Fatalf("next_due is %s after the second payment, want at least %s", second, afterFirst)
	}
}

// A detected merchant that was never accepted is reported as not tracked, never
// with a due date the agent could not pay (§3.3.1).
func TestAnalyze_UntrackedCandidateSaysNotTracked(t *testing.T) {
	now := time.Now().UTC()

	receipts := &fakeReceipts{rows: monthlyReceipts(4242, 20_000, now, 3)}

	service := &agentsvc.SubscriptionService{
		Users: fakeUsers{}, Bills: &fakeBills{}, Receipts: receipts, Transfers: fakeTransfers{},
		Decisions: &fakeDecisions{}, Labels: fakeLabels{},
	}

	view, err := service.Analyze(context.Background(), testAccount, now.Format("2006-01"))
	if err != nil {
		t.Fatalf("Analyze: %v", err)
	}

	found := false
	for _, finding := range view.Findings {
		if finding.Kind != "new_subscription" || finding.MerchantID != 4242 {
			continue
		}

		found = true

		if !strings.Contains(strings.ToLower(finding.Question), "not tracked") {
			t.Fatalf("the untracked finding reads %q, want it to say not tracked", finding.Question)
		}

		// The median interval of these three charges is 30 days, so a due date
		// computed from them would land a month out. That date must not appear.
		implied := now.AddDate(0, 0, 30).UTC().Format("2 Jan 2006")
		if strings.Contains(finding.Question, implied) {
			t.Fatalf("the untracked finding implies a due date: %q", finding.Question)
		}
	}

	if !found {
		t.Fatalf("no new_subscription finding for the detected merchant: %+v", view.Findings)
	}
}

// The money already moved when the advance runs, so a failing advance must not
// turn a completed payment into an error the UI would invite the user to retry:
// the receipt is returned and the failure is reported (§3.4 step 14).
func TestPayBill_AdvanceFailureReturnsReceiptAndFlag(t *testing.T) {
	harness := newHarness(t)
	harness.grants.grant = liveGrant()
	harness.bills.advanceErr = errors.New("database is gone")

	result, err := harness.service.PayBill(context.Background(), agentcore.PayBillInput{Account: testAccount, BillID: testBillID})
	if err != nil {
		t.Fatalf("PayBill returned an error after the money moved: %v", err)
	}
	if result.TxHash == "" {
		t.Fatalf("PayBill returned no tx hash")
	}
	if !result.BillAdvanceFailed {
		t.Fatalf("PayBill did not report the failed advance")
	}
}
