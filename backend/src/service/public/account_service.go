package public

import (
	"context"
	"crypto/mldsa"
	"encoding/hex"
	"fmt"
	"log"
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

const (
	// One caller may create a handful of wallets; the relayer pays gas for each,
	// so both the per-caller and the global budget are bounded.
	deployPerIPPerHour = 5
	deployGlobalPerDay = 300
	deployProofWindow  = 5 * time.Minute
)

type AccountDeployView struct {
	TxHash          string `json:"txHash,omitempty"`
	AlreadyDeployed bool   `json:"alreadyDeployed,omitempty"`
	Status          string `json:"status"`
}

type AccountStatusView struct {
	Address    string     `json:"address"`
	Status     string     `json:"status"`
	VerifiedAt *time.Time `json:"verifiedAt,omitempty"`
	Error      string     `json:"error,omitempty"`
}

// AccountService deploys the counterfactual smart account, publishes its source
// to the explorer in the background, and records the state of both actions.
type AccountService struct {
	Chain    external.Client
	Explorer *external.Explorer
	Accounts *repository.AccountRepository
}

type DeployRequest struct {
	Account   string
	PkHash    string
	Salt      string
	Timestamp int64
	Signature string
	PublicKey string
	IPHash    string
}

func (service *AccountService) Deploy(ctx context.Context, input DeployRequest) (AccountDeployView, error) {
	if input.Account == "" || input.PkHash == "" || input.Salt == "" {
		return AccountDeployView{}, apperror.Error("account: missing fields", http.StatusBadRequest, "invalid_request", nil)
	}

	expected, err := service.Chain.AccountAddress(ctx, input.PkHash, input.Salt)
	if err != nil {
		return AccountDeployView{}, apperror.Error("account: cannot derive address", http.StatusBadRequest, "invalid_request", err)
	}

	if !strings.EqualFold(expected.Hex(), input.Account) {
		return AccountDeployView{}, apperror.Error("account: address does not match the key", http.StatusBadRequest, "invalid_request", nil)
	}

	// The caller must hold the ML-DSA key. Without this anyone could make the
	// relayer deploy arbitrary accounts and burn the gas budget.
	if !verifyDeployProof(input) {
		return AccountDeployView{}, apperror.Error("account: signature is invalid", http.StatusUnauthorized, "invalid_signature", nil)
	}

	if err := service.checkQuota(ctx, input.IPHash); err != nil {
		return AccountDeployView{}, err
	}

	deployment := model.AccountDeployment{
		Address: strings.ToLower(input.Account),
		PkHash:  input.PkHash,
		Salt:    input.Salt,
		IPHash:  input.IPHash,
		Status:  model.VerificationPending,
	}
	if err := service.Accounts.Save(ctx, deployment); err != nil {
		return AccountDeployView{}, err
	}

	already := false

	if _, err := service.Chain.AccountKeyHash(ctx, input.Account); err == nil {
		already = true
	} else {
		txHash, deployErr := service.Chain.DeployAccount(ctx, input.PkHash, input.Salt)
		if deployErr != nil {
			service.markFailed(ctx, input.Account, deployErr)

			return AccountDeployView{}, deployErr
		}

		if err := service.Accounts.SetTxHash(ctx, input.Account, txHash); err != nil {
			log.Printf("account: save tx %s: %v", input.Account, err)
		}
	}

	go service.publish(input.Account, input.PkHash)

	return AccountDeployView{AlreadyDeployed: already, Status: model.VerificationPending}, nil
}

func (service *AccountService) Status(ctx context.Context, address string) (AccountStatusView, error) {
	deployment, found, err := service.Accounts.Find(ctx, address)
	if err != nil {
		return AccountStatusView{}, err
	}

	if !found {
		return AccountStatusView{Address: address, Status: "unknown"}, nil
	}

	return AccountStatusView{
		Address:    deployment.Address,
		Status:     deployment.Status,
		VerifiedAt: deployment.VerifiedAt,
		Error:      deployment.Error,
	}, nil
}

func (service *AccountService) checkQuota(ctx context.Context, ipHash string) error {
	hour, err := service.Accounts.CountByIPSince(ctx, ipHash, time.Now().UTC().Add(-time.Hour))
	if err != nil {
		return err
	}
	if hour >= deployPerIPPerHour {
		return apperror.Error("account: too many wallets from this address", http.StatusTooManyRequests, "rate_limited", nil)
	}

	day, err := service.Accounts.CountSince(ctx, time.Now().UTC().Add(-24*time.Hour))
	if err != nil {
		return err
	}
	if day >= deployGlobalPerDay {
		return apperror.Error("account: wallet creation is paused", http.StatusServiceUnavailable, "capacity", nil)
	}

	return nil
}

func verifyDeployProof(input DeployRequest) bool {
	if input.PublicKey == "" || input.Signature == "" || input.Timestamp == 0 {
		return false
	}

	age := time.Since(time.Unix(input.Timestamp, 0))
	if age > deployProofWindow || age < -deployProofWindow {
		return false
	}

	keyBytes, err := hex.DecodeString(strings.TrimPrefix(input.PublicKey, "0x"))
	if err != nil {
		return false
	}

	if !strings.EqualFold("0x"+hex.EncodeToString(crypto.Keccak256(keyBytes)), input.PkHash) {
		return false
	}

	signature, err := hex.DecodeString(strings.TrimPrefix(input.Signature, "0x"))
	if err != nil {
		return false
	}

	public, err := mldsa.NewPublicKey(mldsa.MLDSA65(), keyBytes)
	if err != nil {
		return false
	}

	return mldsa.Verify(public, []byte(DeployMessage(input.PkHash, input.Salt, input.Timestamp)), signature, nil) == nil
}

// DeployMessage is the exact string the client signs to ask for a deployment.
func DeployMessage(pkHash string, salt string, timestamp int64) string {
	return fmt.Sprintf("philaepay:deploy:%s:%s:%d", strings.ToLower(pkHash), strings.ToLower(salt), timestamp)
}

func (service *AccountService) markFailed(ctx context.Context, address string, cause error) {
	_ = service.Accounts.SetStatus(ctx, address, model.VerificationFailed, 0, cause.Error(), nil)
}

// publish runs after the response. Verification is asynchronous on the explorer
// and must never make wallet creation fail or wait.
func (service *AccountService) publish(account string, pkHash string) {
	if service.Explorer == nil || !service.Explorer.Configured() {
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()

	verifier, err := service.Chain.AccountVerifier(ctx, account)
	if err != nil {
		log.Printf("explorer: verifier lookup %s: %v", account, err)
		service.markVerifyFailed(ctx, account, err)

		return
	}

	// The explorer only indexes the deployment a few seconds after the receipt,
	// and a submission before that is answered with "Unable to verify".
	for attempt := 1; attempt <= 4; attempt++ {
		time.Sleep(6 * time.Second)

		err = service.Explorer.VerifyAccount(ctx, account, verifier.Hex(), common.HexToHash(pkHash))
		if err == nil {
			now := time.Now().UTC()
			_ = service.Accounts.SetStatus(ctx, account, model.VerificationVerified, attempt, "", &now)
			log.Printf("explorer: verified %s", account)

			return
		}

		log.Printf("explorer: attempt %d for %s: %v", attempt, account, err)
	}

	service.markVerifyFailed(ctx, account, err)
}

func (service *AccountService) markVerifyFailed(ctx context.Context, account string, cause error) {
	message := "verification failed"
	if cause != nil {
		message = cause.Error()
	}

	_ = service.Accounts.SetStatus(ctx, account, model.VerificationFailed, 4, message, nil)
}
