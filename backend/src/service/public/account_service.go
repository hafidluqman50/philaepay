package public

import (
	"context"

	"philaepay/backend/src/service/external"
)

type AccountDeployView struct {
	TxHash string `json:"txHash"`
}

// AccountService deploys the counterfactual smart account. Deployment is
// permissionless on chain; this only pays the gas with the relayer key.
type AccountService struct {
	Chain external.Client
}

func (service *AccountService) Deploy(ctx context.Context, pkHash string, salt string) (AccountDeployView, error) {
	txHash, err := service.Chain.DeployAccount(ctx, pkHash, salt)
	if err != nil {
		return AccountDeployView{}, err
	}

	return AccountDeployView{TxHash: txHash}, nil
}
