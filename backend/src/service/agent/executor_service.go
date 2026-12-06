package agent

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"os"
	"time"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

type ExecutorService struct {
	Users     *repository.UserRepository
	Bills     *repository.BillRepository
	Receipts  *repository.ReceiptRepository
	Transfers *repository.TransferRepository
	Chain     external.Client
}

func (service *ExecutorService) PayBill(ctx context.Context, account string, billID string) (model.Receipt, error) {
	bill, found, err := service.Bills.Find(ctx, billID)
	if err != nil {
		return model.Receipt{}, err
	}
	if !found || bill.Account != account {
		return model.Receipt{}, apperror.Error("bill: not found", http.StatusNotFound, "not_found", nil)
	}
	if bill.Status == "stopped" {
		return model.Receipt{}, apperror.Error("bill: stopped", http.StatusConflict, "stopped", nil)
	}
	if !bill.Autopay {
		return model.Receipt{}, apperror.Error("bill: approval required", http.StatusConflict, "approval_required", nil)
	}

	user, err := service.Users.EnsureByAddress(ctx, account)
	if err != nil {
		return model.Receipt{}, err
	}

	txHash, err := service.Chain.Pay(ctx, external.Payment{
		Account:      account,
		To:           bill.PayTo,
		Amount:       bill.Amount,
		MerchantID:   bill.MerchantID,
		Category:     bill.Category,
		DecisionHash: digest("decision:" + billID),
	})
	if err != nil {
		if errors.Is(err, external.ErrSessionCap) {
			return model.Receipt{}, apperror.Error("executor: session cap", http.StatusConflict, "session_cap", err)
		}
		return model.Receipt{}, err
	}

	now := time.Now().UTC()
	receipt := model.Receipt{
		Digest:       digest(account + billID + now.String()),
		TxHash:       txHash,
		BlockTime:    now,
		UserID:       user.ID,
		Account:      account,
		Signer:       signerAddress(),
		MerchantID:   bill.MerchantID,
		To:           bill.PayTo,
		Amount:       bill.Amount,
		Category:     bill.Category,
		ItemsHash:    digest("items:" + billID),
		IssuedAt:     now,
		DecisionHash: digest("decision:" + billID),
		Status:       "verified",
		KeyHash:      digest("merchant-key"),
	}
	if err := service.Receipts.Insert(ctx, receipt); err != nil {
		return model.Receipt{}, err
	}
	transfer := model.Transfer{
		UserID:        user.ID,
		TxHash:        receipt.TxHash,
		BlockTime:     now,
		From:          account,
		To:            receipt.To,
		Amount:        receipt.Amount,
		ReceiptDigest: &receipt.Digest,
		Kind:          "payment",
	}
	if err := service.Transfers.Insert(ctx, transfer); err != nil {
		return model.Receipt{}, err
	}
	return receipt, nil
}

func signerAddress() string {
	if value := os.Getenv("SESSION_KEY"); value != "" {
		return value
	}
	return ""
}

func digest(value string) string {
	sum := sha256.Sum256([]byte(value))
	return "0x" + hex.EncodeToString(sum[:])
}
