package customer

import (
	"context"
	"encoding/hex"
	"math/big"
	"net/http"
	"strings"

	apperror "philaepay/backend/src/app"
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

type AccountExecuteInput struct {
	Account   string `json:"-"`
	Target    string `json:"target"`
	Value     string `json:"value"`
	Data      string `json:"data"`
	Nonce     string `json:"nonce"`
	Signature string `json:"signature"`
}

type AccountExecuteView struct {
	TxHash string `json:"txHash"`
}

func (service *AccountService) Execute(ctx context.Context, input AccountExecuteInput) (AccountExecuteView, error) {
	if input.Account == "" || input.Target == "" || input.Data == "" || input.Nonce == "" || input.Signature == "" {
		return AccountExecuteView{}, apperror.Error("account: incomplete call", http.StatusBadRequest, "invalid_request", nil)
	}

	if _, err := service.Chain.AccountKeyHash(ctx, input.Account); err != nil {
		return AccountExecuteView{}, apperror.Error("account: not deployed", http.StatusBadRequest, "account_missing", err)
	}

	data, err := hex.DecodeString(strings.TrimPrefix(input.Data, "0x"))
	if err != nil {
		return AccountExecuteView{}, apperror.Error("account: invalid call data", http.StatusBadRequest, "invalid_request", err)
	}

	signature, err := hex.DecodeString(strings.TrimPrefix(input.Signature, "0x"))
	if err != nil {
		return AccountExecuteView{}, apperror.Error("account: invalid signature", http.StatusBadRequest, "invalid_request", err)
	}

	nonce, ok := new(big.Int).SetString(input.Nonce, 10)
	if !ok {
		return AccountExecuteView{}, apperror.Error("account: invalid nonce", http.StatusBadRequest, "invalid_request", nil)
	}

	value := big.NewInt(0)
	if input.Value != "" {
		parsed, ok := new(big.Int).SetString(input.Value, 10)
		if !ok {
			return AccountExecuteView{}, apperror.Error("account: invalid value", http.StatusBadRequest, "invalid_request", nil)
		}
		value = parsed
	}

	txHash, err := service.Chain.ExecuteAccount(ctx, external.AccountCall{
		Account:   input.Account,
		Target:    input.Target,
		Value:     value,
		Data:      data,
		Nonce:     nonce,
		Signature: signature,
	})
	if err != nil {
		return AccountExecuteView{}, err
	}

	return AccountExecuteView{TxHash: txHash}, nil
}
