package public

import (
	"context"

	"philaepay/backend/src/service/external"
)

type AccountDeployView struct {
	TxHash          string `json:"txHash,omitempty"`
	AlreadyDeployed bool   `json:"alreadyDeployed,omitempty"`
}

// AccountService deploys the counterfactual smart account. Deployment is
// permissionless on chain; this only pays the gas with the relayer key.
type AccountService struct {
	Chain external.Client
}

// Deploy is idempotent: if the account already has code it returns without
// sending a transaction, so a retry after a dropped response is safe.
func (service *AccountService) Deploy(ctx context.Context, account string, pkHash string, salt string) (AccountDeployView, error) {
	if account != "" {
		if _, err := service.Chain.AccountKeyHash(ctx, account); err == nil {
			return AccountDeployView{AlreadyDeployed: true}, nil
		}
	}

	txHash, err := service.Chain.DeployAccount(ctx, pkHash, salt)
	if err != nil {
		return AccountDeployView{}, err
	}

	return AccountDeployView{TxHash: txHash}, nil
}
