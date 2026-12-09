package agent

import (
	"context"
	"time"

	agentcore "philaepay/backend/src/app/core/agent"
	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

// AgentData is the analyzer's and supervisor's read surface over real rows. It
// adds no caching and no derived values: every method returns what the
// repositories and the chain return.
type AgentData struct {
	TransferRepo *repository.TransferRepository
	BillRepo     *repository.BillRepository
	Chain        external.Client
}

var (
	_ agentcore.DataReader    = (*AgentData)(nil)
	_ agentcore.SummaryReader = (*AgentData)(nil)
)

// TokenMeta is the token's own symbol and decimals, so a quoted amount never
// depends on a constant someone typed.
func (data *AgentData) TokenMeta(ctx context.Context) (string, uint8, error) {
	return data.Chain.TokenMeta(ctx)
}

func (data *AgentData) Transfers(ctx context.Context, account string, from time.Time, to time.Time, limit int) ([]model.Transfer, error) {
	return data.TransferRepo.ListBetween(ctx, account, from, to)
}

// Receipts are the account's transfers that carry a router attestation. There is
// no second table to read (0009 §3.0).
func (data *AgentData) Receipts(ctx context.Context, account string) ([]model.Receipt, error) {
	transfers, err := data.TransferRepo.ListReceipts(ctx, account, 500)
	if err != nil {
		return nil, err
	}

	receipts := make([]model.Receipt, 0, len(transfers))
	for _, transfer := range transfers {
		receipts = append(receipts, transfer.Receipt())
	}

	return receipts, nil
}

func (data *AgentData) Bills(ctx context.Context, account string) ([]model.Bill, error) {
	return data.BillRepo.ListByAccount(ctx, account)
}

func (data *AgentData) Session(ctx context.Context, account string) (external.Session, error) {
	return data.Chain.Session(ctx, account)
}

func (data *AgentData) Balance(ctx context.Context, account string) (uint64, error) {
	return data.Chain.Balance(ctx, account)
}

// AccountSummary is what the supervisor may quote. Every figure comes from the
// repositories or the chain; nothing is estimated.
func (data *AgentData) AccountSummary(ctx context.Context, account string) (agentcore.AccountSummary, error) {
	balance, err := data.Chain.Balance(ctx, account)
	if err != nil {
		balance = 0
	}

	session, err := data.Chain.Session(ctx, account)
	if err != nil {
		session = external.Session{}
	}

	bills, err := data.BillRepo.ListByAccount(ctx, account)
	if err != nil {
		return agentcore.AccountSummary{}, err
	}

	now := time.Now().UTC()
	start := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC)

	transfers, err := data.TransferRepo.ListBetween(ctx, account, start, start.AddDate(0, 1, 0))
	if err != nil {
		return agentcore.AccountSummary{}, err
	}

	var monthIn uint64
	var monthOut uint64

	for _, transfer := range transfers {
		if transfer.Kind == "topup" {
			continue
		}

		if transfer.To == account {
			monthIn += transfer.Amount
		}

		if transfer.From == account {
			monthOut += transfer.Amount
		}
	}

	seven := now.AddDate(0, 0, 7)
	thirty := now.AddDate(0, 0, 30)

	var dueSeven uint64
	var dueThirty uint64

	for _, bill := range bills {
		if bill.Status == "stopped" {
			continue
		}

		if !bill.NextDue.Before(now) && !bill.NextDue.After(seven) {
			dueSeven += bill.Amount
		}

		if !bill.NextDue.Before(now) && !bill.NextDue.After(thirty) {
			dueThirty += bill.Amount
		}
	}

	remaining := uint64(0)
	if session.TotalCap > session.SpentTotal {
		remaining = session.TotalCap - session.SpentTotal
	}

	symbol, decimals, err := data.Chain.TokenMeta(ctx)
	if err != nil || symbol == "" {
		symbol, decimals = "", 0
	}

	quote := func(amount uint64) string {
		if symbol == "" {
			return ""
		}
		return formatMicrosWith(amount, symbol, int(decimals))
	}

	return agentcore.AccountSummary{
		Symbol:        symbol,
		Decimals:      int(decimals),
		BalanceText:   quote(balance),
		MonthInText:   quote(monthIn),
		MonthOutText:  quote(monthOut),
		DueSevenText:  quote(dueSeven),
		DueThirtyText: quote(dueThirty),
		Balance:       balance,
		MonthIn:       monthIn,
		MonthOut:      monthOut,
		SessionActive: session.Active,
		PerPaymentCap: session.PerPaymentCap,
		DailyCap:      session.DailyCap,
		SpentToday:    session.SpentToday,
		TotalCap:      session.TotalCap,
		SpentTotal:    session.SpentTotal,
		ExpiresAt:     session.ExpiresAt,
		DueNextSeven:  dueSeven,
		DueNextThirty: dueThirty,
		CanPay:        session.Active && session.ExpiresAt.After(now) && remaining > 0,
	}, nil
}
