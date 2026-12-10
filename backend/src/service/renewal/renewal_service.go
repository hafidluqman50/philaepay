// Package renewal is the in-process loop that pays a bill when it comes due.
// It is a service of its own, next to the indexer rather than inside the
// role-agent folder: it depends on the executor's PayBill and adds no second
// payment path, and it never calls the model (0010 §3.3).
package renewal

import (
	"context"
	"errors"
	"log"
	"time"

	apperror "philaepay/backend/src/app"
	agentcore "philaepay/backend/src/app/core/agent"
	"philaepay/backend/src/model"
)

const (
	// defaultInterval is the cadence used when Interval is unset, matching
	// RENEWAL_INTERVAL_SECONDS.
	defaultInterval = 60 * time.Second
	// defaultWindowDays is how far ahead a bill is selected, matching the
	// analyzer's due window and RENEWAL_WINDOW_DAYS.
	defaultWindowDays = 3
	// defaultIntervalDays is the fallback schedule used when a bill carries none.
	defaultIntervalDays = 30
	// dueBatch caps one tick, so a large backlog is paid across ticks instead of
	// in one burst of relayed transactions.
	dueBatch = 50
)

// RenewalService selects due bills and hands them to the executor. The consent
// the executor checks is unchanged: only a live payment_grants row authorizes a
// payment here, because the loop passes no Approval.
// DueBills and BillPayer are what the loop needs, so the loop can be exercised
// without a database or a chain. *repository.BillRepository and
// *agentsvc.ExecutorService satisfy them unchanged.
type DueBills interface {
	ListDue(ctx context.Context, before time.Time, limit int) ([]model.Bill, error)
}

type BillPayer interface {
	PayBill(ctx context.Context, input agentcore.PayBillInput) (agentcore.PayBillResult, error)
}

type RenewalService struct {
	Bills    DueBills
	Executor BillPayer
	Interval time.Duration
	Window   int
}

// Run ticks until ctx is cancelled. Each tick is independent: one refusal never
// stops the loop and never hides the next bill.
func (service *RenewalService) Run(ctx context.Context) {
	interval := service.Interval
	if interval <= 0 {
		interval = defaultInterval
	}

	for {
		service.PayDue(ctx)

		timer := time.NewTimer(interval)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}

// PayDue pays every bill inside the window once. It is exported so a test can
// drive one pass without a timer, and so a caller could run a single sweep. Nothing here builds a prompt, an
// approval or a model call: PayBill is the same deterministic path the UI uses.
func (service *RenewalService) PayDue(ctx context.Context) int {
	if service.Bills == nil || service.Executor == nil {
		return 0
	}

	window := service.Window
	if window <= 0 {
		window = defaultWindowDays
	}

	bills, err := service.Bills.ListDue(ctx, time.Now().UTC().AddDate(0, 0, window), dueBatch)
	if err != nil {
		log.Printf("renewal: list due bills: %v", err)
		return 0
	}

	paid := 0

	now := time.Now().UTC()

	for _, bill := range bills {
		if err := ctx.Err(); err != nil {
			return paid
		}

		// A bill that was just paid but whose due date failed to advance would be
		// selected again; paying it twice in one cycle is the one outcome the
		// executor cannot undo. Skip it and let the next pass or the advance repair.
		if bill.LastUsedAt != nil {
			interval := bill.IntervalDays
			if interval <= 0 {
				interval = defaultIntervalDays
			}
			if bill.LastUsedAt.AddDate(0, 0, interval).After(now) {
				log.Printf("renewal: %s for %s was paid at %s, waiting for its schedule", bill.ID, bill.Account, bill.LastUsedAt.Format(time.RFC3339))
				continue
			}
		}

		result, err := service.Executor.PayBill(ctx, agentcore.PayBillInput{Account: bill.Account, BillID: bill.ID})
		if err != nil {
			log.Printf("renewal: %s for %s refused: %s (%v)", bill.ID, bill.Account, refusalCode(err), err)
			continue
		}

		paid++
		log.Printf("renewal: %s for %s paid in %s", bill.ID, bill.Account, result.TxHash)
	}

	return paid
}

// refusalCode is the stable code the executor refuses with (approval_required,
// session_cap, merchant_not_allowed, ...), so the log line can be grepped.
func refusalCode(err error) string {
	var appError *apperror.AppError
	if errors.As(err, &appError) && appError.Code != "" {
		return appError.Code
	}

	return "error"
}
