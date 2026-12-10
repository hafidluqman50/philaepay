package agent

import (
	"context"
	"time"

	"philaepay/backend/src/model"
)

// The executor needs four narrow slices of persistence. They are interfaces, not
// the concrete repositories, so the consent gate and the fourteen preflight
// steps can be exercised without a database. The concrete repositories satisfy
// every one of them, so production wiring is unchanged.

type BillReader interface {
	Find(ctx context.Context, id string) (model.Bill, bool, error)
	ListByAccount(ctx context.Context, account string) ([]model.Bill, error)
}

// BillStore is the whole bill slice the agent needs: the reader above, the one
// writer the accept endpoint is allowed to use, the merchant lookup it is
// idempotent on, and the due-date advance that follows a recorded payment.
// repository.BillRepository satisfies all four, and nothing else in the tree
// creates a bill.
type BillStore interface {
	BillReader
	Create(ctx context.Context, bill model.Bill) error
	FindByMerchant(ctx context.Context, account string, merchantID uint64) (model.Bill, bool, error)
	AdvanceAfterPayment(ctx context.Context, id string, at time.Time) (model.Bill, bool, error)
}

type DecisionStore interface {
	FindByKey(ctx context.Context, key string) (model.Decision, bool, error)
	Get(ctx context.Context, id uint) (model.Decision, bool, error)
	Create(ctx context.Context, decision model.Decision) (model.Decision, error)
	Update(ctx context.Context, decision model.Decision) error
	ListByBill(ctx context.Context, account string, billID string) ([]model.Decision, error)
}

type GrantStore interface {
	Live(ctx context.Context, account string, billID string, now time.Time) (*model.PaymentGrant, error)
	Create(ctx context.Context, grant *model.PaymentGrant) error
	Revoke(ctx context.Context, account string, id uint, now time.Time) (bool, error)
	ListByAccount(ctx context.Context, account string) ([]model.PaymentGrant, error)
}

type UserStore interface {
	EnsureByAddress(ctx context.Context, address string) (model.User, error)
}

// ReceiptReader is the detector's receipt read surface. AgentData implements it
// with the Receipts method it already had, and that read pages the transfers
// table, so no adapter sits between the detector and the rows (0010 §3.5).
type ReceiptReader interface {
	Receipts(ctx context.Context, address string) ([]model.Receipt, error)
}

type TransferReader interface {
	ListBetween(ctx context.Context, address string, start time.Time, end time.Time) ([]model.Transfer, error)
}

type LabelReader interface {
	Get(ctx context.Context, address string) (string, bool, error)
}
