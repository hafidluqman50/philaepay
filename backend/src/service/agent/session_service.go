package agent

import (
	"context"
	"encoding/hex"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/common"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/service/external"
)

type AgentSessionView struct {
	AgentKeyHash  string    `json:"agentKeyHash"`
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
	// AgentKeyHash is the signer's PK_HASH, the only key a session may name.
	// It is reported even when no session exists, because the grant needs it.
	AgentKeyHash string
}

// SessionGranter is the slice of the chain the grant path needs. The relayer
// client implements it; a chain that cannot submit a grant answers
// chain_unavailable instead of relaying something else.
type SessionGranter interface {
	SetSessionBySig(ctx context.Context, grant external.SessionGrant, signature []byte) (string, error)
}

// GrantInput is the grant the device signed: the caps, the allowlist, the expiry
// and the two values that make the signature single-use. The server validates
// the shape and relays; the router verifies the owner's signature itself.
type GrantInput struct {
	Key           string
	AgentID       string
	PerPaymentCap uint64
	DailyCap      uint64
	TotalCap      uint64
	CategoryMask  uint32
	ExpiresAt     uint64
	Nonce         string
	Deadline      uint64
	Merchants     []uint64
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

// Grant relays the owner-signed session grant. It refuses a grant no owner could
// have meant — a zero cap, an expiry in the past, an empty allowlist — before
// spending gas, and returns the transaction hash of setSessionBySig so the UI can
// link to it. The signature is not checked here: the router verifies it against
// the account (0010 §3.2).
func (service *SessionService) Grant(ctx context.Context, account string, input GrantInput, signature string) (RevokeView, error) {
	if strings.TrimSpace(input.Key) == "" || strings.TrimSpace(input.AgentID) == "" || strings.TrimSpace(signature) == "" {
		return RevokeView{}, apperror.Error("session: key, agentId and signature are required", http.StatusBadRequest, "invalid_request", nil)
	}

	if input.PerPaymentCap == 0 || input.DailyCap == 0 || input.TotalCap == 0 {
		return RevokeView{}, apperror.Error("session: every cap must be above zero", http.StatusBadRequest, "invalid_request", nil)
	}

	if input.CategoryMask == 0 || len(input.Merchants) == 0 {
		return RevokeView{}, apperror.Error("session: a category and at least one merchant are required", http.StatusBadRequest, "invalid_request", nil)
	}

	now := uint64(time.Now().UTC().Unix())
	if input.ExpiresAt <= now {
		return RevokeView{}, apperror.Error("session: the expiry has passed", http.StatusBadRequest, "session_grant_expired", nil)
	}

	if input.Deadline <= now {
		return RevokeView{}, apperror.Error("session: the signed deadline has passed", http.StatusBadRequest, "session_grant_expired", nil)
	}

	nonce, ok := new(big.Int).SetString(strings.TrimSpace(input.Nonce), 10)
	if !ok || !nonce.IsUint64() {
		return RevokeView{}, apperror.Error("session: nonce must be an integer", http.StatusBadRequest, "invalid_request", nil)
	}

	key, err := sessionHash(input.Key)
	if err != nil {
		return RevokeView{}, err
	}

	agentID, err := sessionHash(input.AgentID)
	if err != nil {
		return RevokeView{}, err
	}

	merchants := make([]*big.Int, 0, len(input.Merchants))
	for _, merchantID := range input.Merchants {
		merchants = append(merchants, new(big.Int).SetUint64(merchantID))
	}

	decoded, err := hex.DecodeString(strings.TrimPrefix(strings.TrimSpace(signature), "0x"))
	if err != nil || len(decoded) == 0 {
		return RevokeView{}, apperror.Error("session: signature is not hex", http.StatusBadRequest, "invalid_request", nil)
	}

	granter, ok := any(service.Chain).(SessionGranter)
	if !ok {
		return RevokeView{}, apperror.Error("session: the chain reader cannot submit a grant", http.StatusServiceUnavailable, "chain_unavailable", nil)
	}

	txHash, err := granter.SetSessionBySig(ctx, external.SessionGrant{
		Account:       common.HexToAddress(account),
		Key:           key,
		AgentID:       agentID,
		PerPaymentCap: new(big.Int).SetUint64(input.PerPaymentCap),
		DailyCap:      new(big.Int).SetUint64(input.DailyCap),
		TotalCap:      new(big.Int).SetUint64(input.TotalCap),
		CategoryMask:  input.CategoryMask,
		ExpiresAt:     input.ExpiresAt,
		Nonce:         nonce,
		Deadline:      input.Deadline,
		MerchantIDs:   merchants,
	}, decoded)
	if err != nil {
		return RevokeView{}, err
	}

	return RevokeView{TxHash: txHash}, nil
}

// sessionHash reads a 32-byte hex value (the agent key hash, the agent id) and
// refuses anything else, so a mistyped value cannot be signed into a session.
func sessionHash(value string) ([32]byte, error) {
	trimmed := strings.TrimPrefix(strings.TrimSpace(value), "0x")
	if len(trimmed) != 64 {
		return [32]byte{}, apperror.Error("session: key and agentId must be 32-byte hex", http.StatusBadRequest, "invalid_request", nil)
	}

	decoded, err := hex.DecodeString(trimmed)
	if err != nil {
		return [32]byte{}, apperror.Error("session: key and agentId must be 32-byte hex", http.StatusBadRequest, "invalid_request", nil)
	}

	return [32]byte(common.BytesToHash(decoded)), nil
}

func (service *SessionService) Get(ctx context.Context, account string) (AgentSessionView, error) {
	stored, err := service.Chain.Session(ctx, account)
	if err != nil {
		return AgentSessionView{}, err
	}
	return AgentSessionView{
		AgentKeyHash:  service.AgentKeyHash,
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
