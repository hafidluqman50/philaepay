package customer

import (
    "context"

    "philaepay/backend/src/service/external"
)

type AccountView struct {
    Address string `json:"address"`
    Balance uint64 `json:"balance"`
}

type AccountService struct {
    Chain external.Client
}

func (service *AccountService) Get(ctx context.Context, address string) (AccountView, error) {
    balance, err := service.Chain.Balance(ctx, address)
    if err != nil {
        return AccountView{}, err
    }
    return AccountView{Address: address, Balance: balance}, nil
}
