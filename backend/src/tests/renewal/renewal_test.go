package renewal_test

import (
	"context"
	"errors"
	"testing"
	"time"

	apperror "philaepay/backend/src/app"
	agentcore "philaepay/backend/src/app/core/agent"
	"philaepay/backend/src/model"
	"philaepay/backend/src/service/renewal"
)

type fakeDue struct {
	bills []model.Bill
	err   error
	asked time.Time
}

func (bills *fakeDue) ListDue(ctx context.Context, before time.Time, limit int) ([]model.Bill, error) {
	bills.asked = before
	return bills.bills, bills.err
}

type fakePayer struct {
	paid  []string
	calls int
	err   error
}

func (payer *fakePayer) PayBill(ctx context.Context, input agentcore.PayBillInput) (agentcore.PayBillResult, error) {
	payer.calls++
	if payer.err != nil {
		return agentcore.PayBillResult{}, payer.err
	}
	payer.paid = append(payer.paid, input.BillID)
	return agentcore.PayBillResult{TxHash: "0xpaid"}, nil
}

func TestPayDuePaysEachBillOnce(t *testing.T) {
	due := &fakeDue{bills: []model.Bill{{ID: "b1", Account: "0xacct"}, {ID: "b2", Account: "0xacct"}}}
	payer := &fakePayer{}
	service := &renewal.RenewalService{Bills: due, Executor: payer, Window: 3}

	if paid := service.PayDue(context.Background()); paid != 2 {
		t.Fatalf("paid %d bills, want 2", paid)
	}
	if payer.calls != 2 || len(payer.paid) != 2 {
		t.Fatalf("payer calls = %d, paid = %v", payer.calls, payer.paid)
	}
}

func TestPayDueSkipsABillWithoutConsent(t *testing.T) {
	due := &fakeDue{bills: []model.Bill{{ID: "b1", Account: "0xacct"}}}
	payer := &fakePayer{err: apperror.Error("executor: consent required", 403, "approval_required", nil)}
	service := &renewal.RenewalService{Bills: due, Executor: payer}

	if paid := service.PayDue(context.Background()); paid != 0 {
		t.Fatalf("paid %d bills without consent, want 0", paid)
	}
	if payer.calls != 1 {
		t.Fatalf("payer was not asked exactly once: %d", payer.calls)
	}
}

func TestPayDueSurvivesAPayerError(t *testing.T) {
	due := &fakeDue{bills: []model.Bill{{ID: "b1"}, {ID: "b2"}}}
	payer := &fakePayer{err: errors.New("chain down")}
	service := &renewal.RenewalService{Bills: due, Executor: payer}

	if paid := service.PayDue(context.Background()); paid != 0 {
		t.Fatalf("paid %d bills while the payer failed, want 0", paid)
	}
	if payer.calls != 2 {
		t.Fatalf("the loop stopped after the first failure: %d calls", payer.calls)
	}
}

func TestPayDueAsksForTheWindow(t *testing.T) {
	due := &fakeDue{}
	service := &renewal.RenewalService{Bills: due, Executor: &fakePayer{}, Window: 3}
	service.PayDue(context.Background())

	want := time.Now().UTC().AddDate(0, 0, 3)
	if due.asked.Before(want.Add(-time.Minute)) || due.asked.After(want.Add(time.Minute)) {
		t.Fatalf("ListDue asked for %s, want about %s", due.asked, want)
	}
}

func TestPayDueSkipsABillPaidInsideItsCycle(t *testing.T) {
	paidAt := time.Now().UTC().AddDate(0, 0, -2)
	due := &fakeDue{bills: []model.Bill{{
		ID: "b1", Account: "0xacct", IntervalDays: 30, LastUsedAt: &paidAt,
		NextDue: time.Now().UTC().AddDate(0, 0, -1),
	}}}
	payer := &fakePayer{}
	service := &renewal.RenewalService{Bills: due, Executor: payer}

	// The bill still looks due because its schedule did not advance, but it was
	// paid two days ago inside a 30-day cycle: paying again would be a double charge.
	if paid := service.PayDue(context.Background()); paid != 0 {
		t.Fatalf("paid %d bills inside their cycle, want 0", paid)
	}
	if payer.calls != 0 {
		t.Fatalf("the payer was called %d times for a recently paid bill", payer.calls)
	}
}

func TestPayDuePaysWhenTheCycleHasReallyElapsed(t *testing.T) {
	paidAt := time.Now().UTC().AddDate(0, 0, -40)
	due := &fakeDue{bills: []model.Bill{{
		ID: "b1", Account: "0xacct", IntervalDays: 30, LastUsedAt: &paidAt,
	}}}
	payer := &fakePayer{}
	service := &renewal.RenewalService{Bills: due, Executor: payer}

	if paid := service.PayDue(context.Background()); paid != 1 {
		t.Fatalf("paid %d bills after a full cycle, want 1", paid)
	}
}
