package customer

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"os"
	"time"

	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

type CheckoutIntent struct {
	MerchantID      uint64    `json:"merchantId"`
	To              string    `json:"to"`
	Amount          uint64    `json:"amount"`
	Category        uint8     `json:"category"`
	ItemsHash       string    `json:"itemsHash"`
	IssuedAt        time.Time `json:"issuedAt"`
	Digest          string    `json:"digest"`
	MerchantReceipt string    `json:"merchantReceipt"`
}

type CheckoutSendView struct {
	TxHash string `json:"txHash"`
}

type CheckoutService struct {
	Users     *repository.UserRepository
	Receipts  *repository.ReceiptRepository
	Transfers *repository.TransferRepository
	Chain     external.Client
}

func (service *CheckoutService) CreateIntent(ctx context.Context) (CheckoutIntent, error) {
	now := time.Now().UTC()
	to := os.Getenv("MERCHANT1_ADDRESS")
	if to == "" {
		to = "0xAD8EAbdddC914629b994332e6129851ABE363193"
	}
	intent := CheckoutIntent{
		MerchantID:      1,
		To:              to,
		Amount:          40_000,
		Category:        0,
		ItemsHash:       digest("items:pasar-segar"),
		IssuedAt:        now,
		Digest:          digest("receipt:pasar-segar"),
		MerchantReceipt: digest("merchant-receipt:pasar-segar"),
	}
	return intent, nil
}

func digest(value string) string {
	sum := sha256.Sum256([]byte(value))
	return "0x" + hex.EncodeToString(sum[:])
}

type CheckoutSubmitInput struct {
	Account    string `json:"-"`
	MerchantID uint64 `json:"merchantId"`
	To         string `json:"to"`
	Amount     uint64 `json:"amount"`
	Category   uint8  `json:"category"`
	Digest     string `json:"digest"`
}

func (service *CheckoutService) Send(ctx context.Context, account string, to string, amount uint64) (CheckoutSendView, error) {
	user, err := service.Users.EnsureByAddress(ctx, account)
	if err != nil {
		return CheckoutSendView{}, err
	}

	txHash, err := service.Chain.Send(ctx, to, amount)
	if err != nil {
		return CheckoutSendView{}, err
	}

	transfer := model.Transfer{
		UserID:    user.ID,
		TxHash:    txHash,
		BlockTime: time.Now().UTC(),
		From:      account,
		To:        to,
		Amount:    amount,
		Kind:      "no_receipt",
	}
	if err := service.Transfers.Insert(ctx, transfer); err != nil {
		return CheckoutSendView{}, err
	}

	return CheckoutSendView{TxHash: txHash}, nil
}

func (service *CheckoutService) Submit(ctx context.Context, account string, input CheckoutSubmitInput) (model.Receipt, error) {
	input.Account = account
	now := time.Now().UTC()
	if input.Digest == "" {
		input.Digest = digest(input.Account + now.String())
	}

	user, err := service.Users.EnsureByAddress(ctx, input.Account)
	if err != nil {
		return model.Receipt{}, err
	}

	txHash, err := service.Chain.Pay(ctx, external.Payment{
		Account: input.Account, To: input.To, Amount: input.Amount,
		MerchantID: input.MerchantID, Category: input.Category,
	})
	if err != nil {
		return model.Receipt{}, err
	}

	receipt := model.Receipt{
		Digest:      input.Digest,
		TxHash:      txHash,
		BlockNumber: uint64(now.Unix()),
		BlockTime:   now,
		UserID:      user.ID,
		Account:     input.Account,
		Signer:      input.Account,
		MerchantID:  input.MerchantID,
		To:          input.To,
		Amount:      input.Amount,
		Category:    input.Category,
		ItemsHash:   digest("items:" + input.Digest),
		IssuedAt:    now,
		Status:      "verified",
		KeyHash:     digest("merchant-key"),
	}
	if err := service.Receipts.Insert(ctx, receipt); err != nil {
		return model.Receipt{}, err
	}

	transfer := model.Transfer{
		UserID:        user.ID,
		TxHash:        receipt.TxHash,
		BlockTime:     now,
		From:          input.Account,
		To:            input.To,
		Amount:        input.Amount,
		ReceiptDigest: &receipt.Digest,
		Kind:          "payment",
	}
	if err := service.Transfers.Insert(ctx, transfer); err != nil {
		return model.Receipt{}, err
	}
	return receipt, nil
}
