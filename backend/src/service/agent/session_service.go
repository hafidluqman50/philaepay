package agent

import (
	"context"
	"encoding/hex"
	"math/big"
	"net/http"
	"strings"
	"time"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/service/external"
)

type AgentSessionView struct {
	Active        bool      `json:"active"`
	PerPaymentCap uint64    `json:"perPaymentCap"`
	DailyCap      uint64    `json:"dailyCap"`
	TotalCap      uint64    `json:"totalCap"`
	SpentTotal    uint64    `json:"spentTotal"`
	ExpiresAt     time.Time `json:"expiresAt"`
	SessionKey    string    `json:"sessionKey"`
	Merchants     []string  `json:"merchants"`
}

type RevokeView struct {
	TxHash string `json:"txHash"`
}

type SessionService struct {
	Chain external.Client
}

// RevokeInput is what the device signs; the server verifies nothing itself,
// because the router verifies the owner's signature against the account.
type RevokeInput struct {
	Key       string
	Nonce     string
	Deadline  uint64
	Signature string
}

// Revoke submits the owner-signed revoke. It refuses a past deadline and a
// malformed signature before spending gas, and returns the transaction hash so
// the UI can link to it.
func (service *SessionService) Revoke(ctx context.Context, account string, input RevokeInput) (RevokeView, error) {
	if strings.TrimSpace(input.Key) == "" || strings.TrimSpace(input.Signature) == "" {
		return RevokeView{}, apperror.Error("session: key and signature are required", http.StatusBadRequest, "invalid_request", nil)
	}
	if input.Deadline <= uint64(time.Now().UTC().Unix()) {
		return RevokeView{}, apperror.Error("session: the signed deadline has passed", http.StatusBadRequest, "session_revoke_expired", nil)
	}

	nonce, ok := new(big.Int).SetString(strings.TrimSpace(input.Nonce), 10)
	if !ok || !nonce.IsUint64() {
		return RevokeView{}, apperror.Error("session: nonce must be an integer", http.StatusBadRequest, "invalid_request", nil)
	}

	signature, err := hex.DecodeString(strings.TrimPrefix(strings.TrimSpace(input.Signature), "0x"))
	if err != nil {
		return RevokeView{}, apperror.Error("session: signature is not hex", http.StatusBadRequest, "invalid_request", nil)
	}

	txHash, err := service.Chain.RevokeSession(ctx, account, input.Key, nonce, input.Deadline, signature)
	if err != nil {
		return RevokeView{}, err
	}

	return RevokeView{TxHash: txHash}, nil
}

func (service *SessionService) Get(ctx context.Context, account string) (AgentSessionView, error) {
	stored, err := service.Chain.Session(ctx, account)
	if err != nil {
		return AgentSessionView{}, err
	}
	return AgentSessionView{
		Active:        stored.Active,
		PerPaymentCap: stored.PerPaymentCap,
		DailyCap:      stored.DailyCap,
		TotalCap:      stored.TotalCap,
		SpentTotal:    stored.SpentTotal,
		ExpiresAt:     stored.ExpiresAt,
		SessionKey:    stored.SessionKey,
		Merchants:     stored.Merchants,
	}, nil
}
