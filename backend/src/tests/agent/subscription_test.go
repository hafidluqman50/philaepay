package agent

import (
	"context"
	"testing"
	"time"

	"philaepay/backend/src/model"
	agentsvc "philaepay/backend/src/service/agent"
)

// G-9: two runs in one cycle yield one decision row and the same decisionId.
func TestAnalyze_DecisionIdempotent(t *testing.T) {
	now := time.Now().UTC()
	service := newSubscriptionHarness(now)

	first, err := service.Analyze(context.Background(), testAccount, now.Format("2006-01"))
	if err != nil {
		t.Fatalf("first Analyze: %v", err)
	}

	if len(first.Findings) == 0 {
		t.Fatal("the first run produced no findings")
	}

	second, err := service.Analyze(context.Background(), testAccount, now.Format("2006-01"))
	if err != nil {
		t.Fatalf("second Analyze: %v", err)
	}

	if len(second.Findings) != len(first.Findings) {
		t.Fatalf("the second run produced %d findings, want %d", len(second.Findings), len(first.Findings))
	}

	for index := range first.Findings {
		if first.Findings[index].DecisionID != second.Findings[index].DecisionID {
			t.Fatalf("finding %d has decision %d, then %d", index, first.Findings[index].DecisionID, second.Findings[index].DecisionID)
		}

		if first.Findings[index].DecisionID == 0 {
			t.Fatal("a finding carried decisionId 0")
		}
	}
}

// G-10: a price increase needs two verified receipts for the same merchant.
func TestAnalyze_PriceIncreaseNeedsTwoReceipts(t *testing.T) {
	now := time.Now().UTC()

	single := newSubscriptionHarness(now)
	single.Receipts.(*fakeReceipts).rows = []model.Receipt{verifiedReceipt(77, 40_000, now.AddDate(0, 0, -40))}

	view, err := single.Analyze(context.Background(), testAccount, now.Format("2006-01"))
	if err != nil {
		t.Fatalf("Analyze: %v", err)
	}

	if kindPresent(view, "price_increase") {
		t.Fatal("one receipt produced a price_increase finding")
	}

	pair := newSubscriptionHarness(now)
	pair.Receipts.(*fakeReceipts).rows = []model.Receipt{
		verifiedReceipt(77, 20_000, now.AddDate(0, 0, -60)),
		verifiedReceipt(77, 40_000, now.AddDate(0, 0, -30)),
	}

	view, err = pair.Analyze(context.Background(), testAccount, now.Format("2006-01"))
	if err != nil {
		t.Fatalf("Analyze: %v", err)
	}

	if !kindPresent(view, "price_increase") {
		t.Fatalf("two receipts did not produce a price_increase finding: %+v", view.Findings)
	}
}

// Findings come back with severity and numbers, and only kinds from the table.
func TestAnalyze_OnlyKnownKindsWithNumbers(t *testing.T) {
	now := time.Now().UTC()
	service := newSubscriptionHarness(now)

	view, err := service.Analyze(context.Background(), testAccount, now.Format("2006-01"))
	if err != nil {
		t.Fatalf("Analyze: %v", err)
	}

	known := map[string]bool{
		"new_subscription": true, "price_increase": true, "unused_subscription": true,
		"renewal_exceeds_cap": true, "spend_above_income": true,
	}

	for _, finding := range view.Findings {
		if !known[finding.Kind] {
			t.Fatalf("unknown finding kind %q", finding.Kind)
		}

		if finding.Severity == "" {
			t.Fatalf("finding %q has no severity", finding.Kind)
		}

		if len(finding.Numbers) == 0 {
			t.Fatalf("finding %q has no numbers", finding.Kind)
		}
	}
}

// ListFindings writes nothing.
func TestListFindings_WritesNothing(t *testing.T) {
	now := time.Now().UTC()
	service := newSubscriptionHarness(now)

	if _, err := service.ListFindings(context.Background(), testAccount, now.Format("2006-01")); err != nil {
		t.Fatalf("ListFindings: %v", err)
	}

	if len(service.Decisions.(*fakeDecisions).rows) != 0 {
		t.Fatalf("ListFindings wrote %d rows", len(service.Decisions.(*fakeDecisions).rows))
	}
}

func kindPresent(view agentsvc.FindingsView, kind string) bool {
	for _, finding := range view.Findings {
		if finding.Kind == kind {
			return true
		}
	}

	return false
}

func newSubscriptionHarness(now time.Time) *agentsvc.SubscriptionService {
	receipts := &fakeReceipts{}
	for index := 0; index < 3; index++ {
		receipts.rows = append(receipts.rows, verifiedReceipt(555, 20_000, now.AddDate(0, 0, -30*(2-index))))
	}

	return &agentsvc.SubscriptionService{
		Users:     fakeUsers{},
		Bills:     &fakeBills{},
		Receipts:  receipts,
		Transfers: fakeTransfers{},
		Decisions: &fakeDecisions{},
		Labels:    fakeLabels{},
	}
}

type fakeReceipts struct {
	rows []model.Receipt
}

func (store *fakeReceipts) ListByAccount(ctx context.Context, address string) ([]model.Receipt, error) {
	return store.rows, nil
}

type fakeTransfers struct{}

func (fakeTransfers) ListBetween(ctx context.Context, address string, start time.Time, end time.Time) ([]model.Transfer, error) {
	return nil, nil
}

type fakeLabels struct{}

func (fakeLabels) Get(ctx context.Context, address string) (string, bool, error) {
	return "A merchant with a label", true, nil
}
