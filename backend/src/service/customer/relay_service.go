package customer

import (
	"context"
	"log"
	"net/http"
	"time"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/model"
	"philaepay/backend/src/service/external"
)

type RelayInput struct {
	MerchantID     uint64 `json:"merchantId"`
	To             string `json:"to"`
	Amount         uint64 `json:"amount"`
	Category       uint8  `json:"category"`
	ItemsHash      string `json:"itemsHash"`
	IssuedAt       uint64 `json:"issuedAt"`
	ReceiptDigest  string `json:"receiptDigest"`
	DecisionHash   string `json:"decisionHash"`
	Nonce          string `json:"nonce"`
	Deadline       uint64 `json:"deadline"`
	Signature      string `json:"signature"`
	PermitValue    string `json:"permitValue"`
	PermitDeadline uint64 `json:"permitDeadline"`
	PermitV        uint8  `json:"permitV"`
	PermitR        string `json:"permitR"`
	PermitS        string `json:"permitS"`
}

func (service *CheckoutService) SubmitRelay(ctx context.Context, account string, input RelayInput) (model.Receipt, error) {
	if input.To == "" || input.Amount == 0 || input.ReceiptDigest == "" || input.Signature == "" {
		return model.Receipt{}, apperror.Error("payment: incomplete signed payment", http.StatusBadRequest, "invalid_payment", nil)
	}
	user, err := service.Users.EnsureByAddress(ctx, account)
	if err != nil {
		return model.Receipt{}, err
	}
	txHash, err := service.Chain.Relay(ctx, external.RelayPayment{
		Account: account, Signer: account, MerchantID: input.MerchantID, To: input.To,
		Amount: input.Amount, Category: input.Category, ItemsHash: input.ItemsHash,
		IssuedAt: input.IssuedAt, ReceiptDigest: input.ReceiptDigest, DecisionHash: input.DecisionHash,
		Nonce: input.Nonce, Deadline: input.Deadline, Signature: input.Signature,
		PermitValue: input.PermitValue, PermitDeadline: input.PermitDeadline, PermitV: input.PermitV,
		PermitR: input.PermitR, PermitS: input.PermitS,
	})
	if err != nil {
		log.Printf("relay: %v", err)
		return model.Receipt{}, err
	}
	now := time.Now().UTC()
	receipt := model.Receipt{
		Digest: input.ReceiptDigest, TxHash: txHash, BlockNumber: uint64(now.Unix()), BlockTime: now,
		UserID: user.ID, Account: account, Signer: account, MerchantID: input.MerchantID,
		To: input.To, Amount: input.Amount, Category: input.Category, ItemsHash: input.ItemsHash,
		IssuedAt: now, DecisionHash: input.DecisionHash, Status: "verified",
	}
	if err := service.Receipts.Insert(ctx, receipt); err != nil {
		return model.Receipt{}, err
	}
	transfer := model.Transfer{
		UserID: user.ID, TxHash: txHash, BlockTime: now, From: account, To: input.To,
		Amount: input.Amount, ReceiptDigest: &receipt.Digest, Kind: "payment",
	}
	if err := service.Transfers.Insert(ctx, transfer); err != nil {
		return model.Receipt{}, err
	}
	return receipt, nil
}
