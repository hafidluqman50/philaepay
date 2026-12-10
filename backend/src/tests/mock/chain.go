package mock

import (
	"context"
	"math/big"
	"sync"
	"time"

	"github.com/ethereum/go-ethereum/common"

	"philaepay/backend/src/service/external"
)

type Chain struct {
	mutex      sync.Mutex
	balance    uint64
	lastPkHash common.Hash
}

func NewChain() *Chain {
	return &Chain{balance: 420_000}
}

func (chain *Chain) Balance(ctx context.Context, address string) (uint64, error) {
	chain.mutex.Lock()
	defer chain.mutex.Unlock()

	return chain.balance, nil
}

func (chain *Chain) Session(ctx context.Context, address string) (external.Session, error) {
	return external.Session{
		Active:        true,
		PerPaymentCap: 60_000,
		DailyCap:      100_000,
		TotalCap:      300_000,
		SpentTotal:    85_000,
		ExpiresAt:     time.Date(2026, 12, 31, 23, 59, 59, 0, time.UTC),
		SessionKey:    "0x5e3b7f1c9a2d4e6f8a0b1c3d5e7f91a0",
		Merchants:     []string{"Lumen AI", "CloudBox", "News+", "Tunes", "PLN Listrik"},
	}, nil
}

func (chain *Chain) Pay(ctx context.Context, payment external.Payment) (string, error) {
	chain.mutex.Lock()
	defer chain.mutex.Unlock()

	if payment.DecisionHash != "" && payment.Amount > 60_000 {
		return "", external.ErrSessionCap
	}

	if payment.Amount > chain.balance {
		return "", external.ErrInsufficientBalance
	}

	chain.balance -= payment.Amount

	return "0xmock-pay", nil
}

func (chain *Chain) Send(ctx context.Context, to string, amount uint64) (string, error) {
	chain.mutex.Lock()
	defer chain.mutex.Unlock()

	if amount > chain.balance {
		return "", external.ErrInsufficientBalance
	}

	chain.balance -= amount

	return "0xmock-send", nil
}

func (chain *Chain) Revoke(ctx context.Context) (string, error) {
	return "0xmock-revoke", nil
}

func (chain *Chain) AccountKeyHash(ctx context.Context, account string) (common.Hash, error) {
	return common.Hash{}, nil
}

func (chain *Chain) ExecuteAccount(ctx context.Context, call external.AccountCall) (string, error) {
	return "0xmock-execute", nil
}

func (chain *Chain) AccountAddress(ctx context.Context, pkHash string, salt string) (common.Address, error) {
	return common.HexToAddress(pkHash), nil
}

func (chain *Chain) AccountVerifier(ctx context.Context, account string) (common.Address, error) {
	return common.Address{}, nil
}

func (chain *Chain) DeployAccount(ctx context.Context, pkHash string, salt string) (string, error) {
	return "0xmock-deploy", nil
}

func (chain *Chain) TokenMeta(ctx context.Context) (string, uint8, error) {
	return "tUSD8", 6, nil
}

func (chain *Chain) MerchantCount(ctx context.Context) (uint64, error) {
	return 0, nil
}

func (chain *Chain) Merchants(ctx context.Context, limit uint64) ([]external.Merchant, error) {
	return nil, nil
}

func (chain *Chain) PaymentLog(ctx context.Context, txHash string, to string, amount uint64) (string, uint, uint64, time.Time, error) {
	return "0x00000000000000000000000000000000000000aa", 0, 1, time.Now().UTC(), nil
}

func (chain *Chain) RevokeSession(ctx context.Context, account string, key string, nonce *big.Int, deadline uint64, signature []byte) (string, error) {
	return "0xmock-revoke", nil
}

var _ external.Client = (*Chain)(nil)

func (chain *Chain) BlockNumber(ctx context.Context) (uint64, error) {
	return 0, nil
}

func (chain *Chain) TransferEvents(ctx context.Context, from uint64, to uint64) ([]external.TransferEvent, error) {
	return nil, nil
}

func (chain *Chain) ReceiptEvents(ctx context.Context, from uint64, to uint64) ([]external.ReceiptEvent, error) {
	return nil, nil
}

func (chain *Chain) Relay(ctx context.Context, payment external.RelayPayment) (string, error) {
	return "0xmock-relay", nil
}

func (chain *Chain) Merchant(ctx context.Context, merchantID uint64) (external.Merchant, error) {
	return external.Merchant{MerchantID: merchantID, Active: true, DefaultCategory: 1, CategoryMask: 1}, nil
}
