// Package agentcore holds the types every agent role shares: the turn state the
// graph moves between nodes, the run context tools read, and the narrow ports a
// role may depend on. It performs no I/O.
//
// It lives under src/app/core/agent, the same place PulsarFi puts its own, so
// service/agent can import the three role packages while the roles import only
// this one. Putting these types in service/agent instead would make that an
// import cycle.
package agentcore

import (
	"time"

	"github.com/cloudwego/eino/schema"

	"philaepay/backend/src/model"
)

// Route is where the supervisor decided this request goes. The model may only
// pick one of these four values; the graph does the rest.
type Route string

const (
	RouteNone                Route = "none"
	RouteAnalyzerOnly        Route = "analyzer_only"
	RouteAnalyzerThenExecute Route = "analyzer_then_executor"
	RouteExecutorOnly        Route = "executor_only"
)

func IsKnownRoute(route string) bool {
	switch Route(route) {
	case RouteNone, RouteAnalyzerOnly, RouteAnalyzerThenExecute, RouteExecutorOnly:
		return true
	}

	return false
}

func RouteNeedsAnalyzer(route Route) bool {
	return route == RouteAnalyzerOnly || route == RouteAnalyzerThenExecute
}

func RouteNeedsExecutor(route Route) bool {
	return route == RouteExecutorOnly || route == RouteAnalyzerThenExecute
}

// Card is one rendered block the supervisor asks the UI to show. Every field is
// filled from backend data; the browser never recomputes a cap.
type Card struct {
	Kind    string         `json:"kind"`
	BillID  string         `json:"billId,omitempty"`
	Checks  []Check        `json:"checks,omitempty"`
	Rows    []CardRow      `json:"rows,omitempty"`
	Count   int            `json:"count,omitempty"`
	Total   uint64         `json:"total,omitempty"`
	Cap     uint64         `json:"cap,omitempty"`
	Amount  uint64         `json:"amount,omitempty"`
	Reason  string         `json:"reason,omitempty"`
	Receipt *model.Receipt `json:"receipt,omitempty"`
}

type Check struct {
	Label  string `json:"label"`
	Value  string `json:"value"`
	Passed bool   `json:"passed"`
}

type CardRow struct {
	Name   string `json:"name"`
	Who    string `json:"who"`
	Amount uint64 `json:"amount"`
}

// Finding is one deterministic observation the analyzer produced, with the
// decision row that records it. Kind and Numbers never come from the model.
type Finding struct {
	Kind       string   `json:"kind"`
	MerchantID uint64   `json:"merchantId"`
	Question   string   `json:"question"`
	DecisionID uint     `json:"decisionId"`
	Actions    []string `json:"actions"`
	Severity   string   `json:"severity"`
	Numbers    []string `json:"numbers"`
}

// PaymentResult is what a completed executor payment reports back.
type PaymentResult struct {
	Receipt model.Receipt `json:"receipt"`
	TxHash  string        `json:"txHash"`
}

// TurnState is the value the compiled graph threads from node to node.
type TurnState struct {
	RouteAnnounced bool `json:"-"`
	Account   string
	Messages  []*schema.Message
	Route     Route
	Request   string
	Questions []string
	Reply     string
	Cards     []Card
	Findings  []Finding
	Payment   *PaymentResult
	Refusal   string
	Analyzed  bool
	Executed  bool
}

func (state *TurnState) NeedsAnalyzer() bool {
	return state != nil && !state.Analyzed && RouteNeedsAnalyzer(state.Route)
}

func (state *TurnState) NeedsExecutor() bool {
	if state == nil || state.Executed || !RouteNeedsExecutor(state.Route) {
		return false
	}

	// A route that starts with the analyzer never reaches the executor until
	// the analyzer has actually run, so the executor sees the findings.
	return !RouteNeedsAnalyzer(state.Route) || state.Analyzed
}

// AccountSummary is what the supervisor may quote without reading raw rows.
type AccountSummary struct {
	Symbol        string    `json:"symbol"`
	Decimals      int       `json:"decimals"`
	BalanceText   string    `json:"balanceText"`
	MonthInText   string    `json:"monthInText"`
	MonthOutText  string    `json:"monthOutText"`
	DueSevenText  string    `json:"dueNextSevenText"`
	DueThirtyText string    `json:"dueNextThirtyText"`
	Balance       uint64    `json:"balance"`
	MonthIn       uint64    `json:"monthIn"`
	MonthOut      uint64    `json:"monthOut"`
	SessionActive bool      `json:"sessionActive"`
	PerPaymentCap uint64    `json:"perPaymentCap"`
	DailyCap      uint64    `json:"dailyCap"`
	SpentToday    uint64    `json:"spentToday"`
	TotalCap      uint64    `json:"totalCap"`
	SpentTotal    uint64    `json:"spentTotal"`
	ExpiresAt     time.Time `json:"expiresAt"`
	DueNextSeven  uint64    `json:"dueNextSeven"`
	DueNextThirty uint64    `json:"dueNextThirty"`
	CanPay        bool      `json:"canPay"`
}
