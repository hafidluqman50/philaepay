package agent

import (
	"context"
	"errors"

	apperror "philaepay/backend/src/app"
	agentcore "philaepay/backend/src/app/core/agent"
)

// appCode reads the stable error code off an AppError.
func appCode(err error) string {
	var appError *apperror.AppError
	if errors.As(err, &appError) {
		return appError.Code
	}

	return ""
}

// staticSummary is a SummaryReader with fixed numbers, so the tool-calling test
// never touches the chain or the database.
type staticSummary struct{}

func (staticSummary) AccountSummary(ctx context.Context, account string) (agentcore.AccountSummary, error) {
	return agentcore.AccountSummary{Balance: 420_000, TotalCap: 300_000, SpentTotal: 85_000, SessionActive: true, CanPay: true}, nil
}

func (staticSummary) TokenMeta(ctx context.Context) (string, uint8, error) {
	return "tUSD8", 6, nil
}
