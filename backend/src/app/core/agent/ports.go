package agentcore

import (
	"context"
	"time"

	"philaepay/backend/src/model"
	"philaepay/backend/src/service/external"
)

// SummaryReader is the supervisor's only view of the owner's money.
type SummaryReader interface {
	AccountSummary(ctx context.Context, account string) (AccountSummary, error)
	TokenMeta(ctx context.Context) (string, uint8, error)
}

// DataReader is the analyzer's read surface. Every method returns real rows.
type DataReader interface {
	Transfers(ctx context.Context, account string, from time.Time, to time.Time, limit int) ([]model.Transfer, error)
	Receipts(ctx context.Context, account string) ([]model.Receipt, error)
	Bills(ctx context.Context, account string) ([]model.Bill, error)
	Session(ctx context.Context, account string) (external.Session, error)
	Balance(ctx context.Context, account string) (uint64, error)
}

// FindingWriter is the analyzer's only write surface.
type FindingWriter interface {
	Persist(ctx context.Context, account string, input PersistFindingInput) (PersistedFinding, error)
}

type PersistFindingInput struct {
	Kind       string
	MerchantID uint64
	BillID     string
	Cycle      string
	Question   string
	Evidence   []string
	Severity   string
	Numbers    []string
}

type PersistedFinding struct {
	DecisionID uint   `json:"decisionId"`
	Created    bool   `json:"created"`
	Kind       string `json:"kind"`
}

// FindingsView is the shape both /analyzer endpoints return.
type FindingsView struct {
	Findings []Finding `json:"findings"`
}

// SubscriptionCandidate is one recurring merchant found in the receipts. Every
// field comes from rows; nothing here is a fixture.
type SubscriptionCandidate struct {
	MerchantID   uint64    `json:"merchantId"`
	BillID       string    `json:"billId,omitempty"`
	Name         string    `json:"name"`
	Amount       uint64    `json:"amount"`
	IntervalDays int       `json:"intervalDays"`
	Occurrences  int       `json:"occurrences"`
	LastPaidAt   time.Time `json:"lastPaidAt"`
	NextDue      time.Time `json:"nextDue"`
	Existing     bool      `json:"existing"`
	Receipts     []string  `json:"receipts"`
}

// Detector is the analyzer's view of the detector: recurrence over real receipts.
type Detector interface {
	Candidates(ctx context.Context, account string, windowDays int) ([]SubscriptionCandidate, error)
}

// Preflight is what the executor knows before it signs anything.
type Preflight struct {
	OK             bool      `json:"ok"`
	Amount         uint64    `json:"amount"`
	Reasons        []string  `json:"reasons,omitempty"`
	Checks         []Check   `json:"checks"`
	RemainingTotal uint64    `json:"remainingTotal"`
	RemainingDaily uint64    `json:"remainingDaily"`
	ExpiresAt      time.Time `json:"expiresAt"`
	DecisionID     uint      `json:"decisionId"`
}

type PayBillInput struct {
	Account  string
	BillID   string
	Decision uint
	Amount   uint64
	Approval *Approval
}

// Approval is the object the owner's device produces by signing one message.
// Consent never comes from a boolean: the model cannot construct an Approval,
// so a model that hallucinates consent produces a refusal, not a payment.
type Approval struct {
	Account   string    `json:"account"`
	BillID    string    `json:"billId"`
	Amount    uint64    `json:"amount"`
	Nonce     string    `json:"nonce"`
	ExpiresAt time.Time `json:"expiresAt"`
	Signature string    `json:"signature"`
}

// BillPayer is the executor role's only path to money.
type BillPayer interface {
	Preflight(ctx context.Context, account string, billID string, amount uint64) (Preflight, error)
	PayBill(ctx context.Context, input PayBillInput) (PayBillResult, error)
}

type PayBillResult struct {
	Receipt model.Receipt `json:"receipt"`
	TxHash  string        `json:"txHash"`
	// BillAdvanceFailed is true when the payment was relayed but the renewal
	// date could not be advanced. The money moved, so the caller still gets the
	// receipt; the next detection run re-derives the schedule from that receipt.
	BillAdvanceFailed bool `json:"billAdvanceFailed,omitempty"`
}
