package public

import (
	"context"
	"log"
	"time"

	"github.com/ethereum/go-ethereum/common"

	"philaepay/backend/src/service/external"
)

type AccountDeployView struct {
	TxHash          string `json:"txHash,omitempty"`
	AlreadyDeployed bool   `json:"alreadyDeployed,omitempty"`
}

// AccountService deploys the counterfactual smart account and publishes its
// source to the explorer, so every wallet a user creates is verified.
type AccountService struct {
	Chain    external.Client
	Explorer *external.Explorer
}

func (service *AccountService) Deploy(ctx context.Context, account string, pkHash string, salt string) (AccountDeployView, error) {
	already := false

	if account != "" {
		if _, err := service.Chain.AccountKeyHash(ctx, account); err == nil {
			already = true
		}
	}

	if !already {
		if _, err := service.Chain.DeployAccount(ctx, pkHash, salt); err != nil {
			return AccountDeployView{}, err
		}
	}

	if account != "" {
		go service.publish(account, pkHash)
	}

	return AccountDeployView{AlreadyDeployed: already}, nil
}

// publish runs after the response: verification is asynchronous on the explorer
// and must never make wallet creation fail or wait.
func (service *AccountService) publish(account string, pkHash string) {
	if service.Explorer == nil || !service.Explorer.Configured() {
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()

	verifier, err := service.Chain.AccountVerifier(ctx, account)
	if err != nil {
		log.Printf("explorer: verifier lookup %s: %v", account, err)

		return
	}

	// The explorer only indexes the deployment a few seconds after the receipt,
	// and a submission before that is answered with "Unable to verify", so the
	// first attempt waits and the whole thing is retried.
	for attempt := 1; attempt <= 4; attempt++ {
		time.Sleep(6 * time.Second)

		err = service.Explorer.VerifyAccount(ctx, account, verifier.Hex(), common.HexToHash(pkHash))
		if err == nil {
			log.Printf("explorer: verified %s", account)

			return
		}

		log.Printf("explorer: attempt %d for %s: %v", attempt, account, err)
	}
}
