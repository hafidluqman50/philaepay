package public

import (
	"context"
	"crypto/mldsa"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

type AuthService struct {
	Auth  *repository.AuthRepository
	Users *repository.UserRepository
	Chain external.Client
}

type NonceView struct {
	Nonce    string    `json:"nonce"`
	IssuedAt time.Time `json:"issuedAt"`
}

type TokenView struct {
	Token string `json:"token"`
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

// WalletLogin accepts an ML-DSA-65 signature over the nonce and binds the caller
// to the account's on-chain PK_HASH, so a signature cannot claim an address it
// does not own.
func (service *AuthService) WalletLogin(ctx context.Context, address string, nonce string, signature string, publicKey string) (TokenView, error) {
	keyHash, err := service.Chain.AccountKeyHash(ctx, address)
	if err != nil {
		return TokenView{}, apperror.Error("auth: account is not deployed", http.StatusBadRequest, "account_missing", err)
	}

	if !verifyMlDsaSignature(publicKey, "philaepay:"+nonce, signature, keyHash) {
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

// Verify is the one entry point other packages use to check an ML-DSA-65
// signature against an on-chain PK_HASH. It delegates to the exact routine
// wallet login uses, so an approval and a login are verified by the same code.
func (service *AuthService) Verify(publicKey string, message string, signature string, expectedKeyHash common.Hash) bool {
	return verifyMlDsaSignature(publicKey, message, signature, expectedKeyHash)
}

func verifyMlDsaSignature(publicKey string, message string, signature string, expectedKeyHash common.Hash) bool {
	keyBytes, err := hex.DecodeString(strings.TrimPrefix(publicKey, "0x"))
	if err != nil {
		return false
	}

	if crypto.Keccak256Hash(keyBytes) != expectedKeyHash {
		return false
	}

	sigBytes, err := hex.DecodeString(strings.TrimPrefix(signature, "0x"))
	if err != nil {
		return false
	}

	public, err := mldsa.NewPublicKey(mldsa.MLDSA65(), keyBytes)
	if err != nil {
		return false
	}

	return mldsa.Verify(public, []byte(message), sigBytes, nil) == nil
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
