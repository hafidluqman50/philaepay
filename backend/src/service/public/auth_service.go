package public

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"log/slog"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/accounts"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

type AuthService struct {
	Auth   *repository.AuthRepository
	Users  *repository.UserRepository
	Faucet *repository.FaucetRepository
	Chain  external.Client
}

type NonceView struct {
	Nonce    string    `json:"nonce"`
	IssuedAt time.Time `json:"issuedAt"`
}

type TokenView struct {
	Token string `json:"token"`
}

type BindView struct {
	Address string `json:"address"`
}

type FaucetView struct {
	TxHash string `json:"txHash"`
	Amount uint64 `json:"amount"`
}

func (service *AuthService) RequestEmailCode(ctx context.Context, email string) error {
	code, err := generateCode()
	if err != nil {
		return err
	}

	now := time.Now().UTC()
	slog.InfoContext(ctx, "auth: email code", "email", email, "code", code)

	return service.Auth.SaveCode(ctx, model.EmailCode{
		Email:     email,
		CodeHash:  hashCode(code),
		ExpiresAt: now.Add(10 * time.Minute),
		Consumed:  false,
	})
}

func (service *AuthService) VerifyEmailCode(ctx context.Context, email string, code string) (TokenView, error) {
	consumed, err := service.Auth.ConsumeCode(ctx, email, hashCode(code), time.Now().UTC())
	if err != nil {
		return TokenView{}, err
	}

	if !consumed {
		return TokenView{}, apperror.Error("auth: code is invalid or expired", http.StatusUnauthorized, "invalid_code", nil)
	}

	user, err := service.Users.EnsureByEmail(ctx, email)
	if err != nil {
		return TokenView{}, err
	}

	token, err := service.issueToken(ctx, email, "", user.ID)
	if err != nil {
		return TokenView{}, err
	}

	return TokenView{Token: token}, nil
}

func (service *AuthService) RequestNonce(ctx context.Context, address string) (NonceView, error) {
	buffer := make([]byte, 16)
	if _, err := rand.Read(buffer); err != nil {
		return NonceView{}, err
	}

	user, err := service.Users.EnsureByAddress(ctx, address)
	if err != nil {
		return NonceView{}, err
	}

	now := time.Now().UTC()
	nonce := hex.EncodeToString(buffer)

	if err := service.Auth.SaveNonce(ctx, model.UserNonce{
		UserID:    user.ID,
		Address:   address,
		Nonce:     nonce,
		IssuedAt:  now,
		ExpiresAt: now.Add(10 * time.Minute),
	}); err != nil {
		return NonceView{}, err
	}

	return NonceView{Nonce: nonce, IssuedAt: now}, nil
}

func (service *AuthService) WalletLogin(ctx context.Context, address string, nonce string, signature string) (TokenView, error) {
	if !verifyWalletSignature(address, nonce, signature) {
		return TokenView{}, apperror.Error("auth: signature is invalid", http.StatusUnauthorized, "invalid_signature", nil)
	}

	consumed, err := service.Auth.ConsumeNonce(ctx, address, nonce, time.Now().UTC())
	if err != nil {
		return TokenView{}, err
	}

	if !consumed {
		return TokenView{}, apperror.Error("auth: nonce is invalid or expired", http.StatusUnauthorized, "invalid_nonce", nil)
	}

	user, err := service.Users.EnsureByAddress(ctx, address)
	if err != nil {
		return TokenView{}, err
	}

	token, err := service.issueToken(ctx, address, address, user.ID)
	if err != nil {
		return TokenView{}, err
	}

	return TokenView{Token: token}, nil
}

func verifyWalletSignature(address string, nonce string, signature string) bool {
	raw, err := hex.DecodeString(strings.TrimPrefix(signature, "0x"))
	if err != nil || len(raw) != 65 {
		return false
	}

	if raw[64] >= 27 {
		raw[64] -= 27
	}

	expected := common.HexToAddress(address)
	messages := [][]byte{[]byte("philaepay:" + nonce), []byte(nonce)}
	if decoded, decodeErr := hex.DecodeString(strings.TrimPrefix(nonce, "0x")); decodeErr == nil {
		messages = append(messages, decoded)
	}

	for _, message := range messages {
		publicKey, recoverErr := crypto.SigToPub(accounts.TextHash(message), raw)
		if recoverErr == nil && strings.EqualFold(crypto.PubkeyToAddress(*publicKey).Hex(), expected.Hex()) {
			return true
		}
	}

	return false
}

func (service *AuthService) BindAddress(ctx context.Context, token string, email string, address string) (BindView, error) {
	session, found, err := service.Auth.ResolveToken(ctx, token, time.Now().UTC())
	if err != nil {
		return BindView{}, err
	}

	if !found {
		return BindView{}, apperror.Error("auth: token required", http.StatusUnauthorized, "unauthorized", nil)
	}

	if session.Address != "" && session.Address != address {
		return BindView{}, apperror.Error("auth: address does not match token", http.StatusForbidden, "address_mismatch", nil)
	}

	if err := service.Auth.BindToken(ctx, token, address); err != nil {
		return BindView{}, err
	}

	if err := service.Users.UpdateAddress(ctx, email, address); err != nil {
		return BindView{}, err
	}

	now := time.Now().UTC()
	if err := service.Users.Upsert(ctx, model.User{
		Email:       email,
		Address:     address,
		LastLoginAt: &now,
	}); err != nil {
		return BindView{}, err
	}

	return BindView{Address: address}, nil
}

func (service *AuthService) ClaimFaucet(ctx context.Context, token string) (FaucetView, error) {
	session, found, err := service.Auth.ResolveToken(ctx, token, time.Now().UTC())
	if err != nil {
		return FaucetView{}, err
	}

	if !found || session.Address == "" {
		return FaucetView{}, apperror.Error("auth: token required", http.StatusUnauthorized, "unauthorized", nil)
	}

	now := time.Now().UTC()
	claim, claimed, err := service.Faucet.LastClaim(ctx, session.Address)
	if err != nil {
		return FaucetView{}, err
	}

	if claimed && now.Sub(claim.ClaimedAt) < 24*time.Hour {
		return FaucetView{}, apperror.Error("faucet: already claimed today", http.StatusTooManyRequests, "rate_limited", nil)
	}

	if err := service.Faucet.Insert(ctx, model.FaucetClaim{
		UserID:    session.UserID,
		Address:   session.Address,
		Amount:    100_000,
		ClaimedAt: now,
	}); err != nil {
		return FaucetView{}, err
	}

	txHash, err := service.Chain.Credit(ctx, session.Address, 100_000)
	if err != nil {
		return FaucetView{}, err
	}

	return FaucetView{TxHash: txHash, Amount: 100_000}, nil
}

func (service *AuthService) issueToken(ctx context.Context, subject string, address string, userID uint) (string, error) {
	buffer := make([]byte, 32)
	if _, err := rand.Read(buffer); err != nil {
		return "", err
	}

	token := "tok_" + hex.EncodeToString(buffer)

	if err := service.Auth.SaveToken(ctx, token, subject, address, userID, time.Now().UTC().Add(24*time.Hour)); err != nil {
		return "", err
	}

	return token, nil
}

func generateCode() (string, error) {
	code := ""
	for index := 0; index < 6; index++ {
		digit, err := rand.Int(rand.Reader, big.NewInt(10))
		if err != nil {
			return "", err
		}

		code += digit.String()
	}

	return code, nil
}

func hashCode(code string) string {
	sum := sha256.Sum256([]byte(code))

	return hex.EncodeToString(sum[:])
}

func (service *AuthService) Logout(ctx context.Context, token string) error {
	if token == "" {
		return nil
	}
	return service.Auth.DeleteToken(ctx, token)
}
