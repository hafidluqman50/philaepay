package customer

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

const (
	labelRecurring = "recurring"
	labelOneTime   = "one_time"
	maxLabelDays   = 366
)

// LabelInput is what the owner chooses for one payment.
type LabelInput struct {
	Kind         string `json:"kind"`
	IntervalDays int    `json:"intervalDays"`
}

// TransferService owns the transfer row, so the label lives here. A recurring
// label is the only thing in the system that creates a bill (0009 §3.1).
type TransferService struct {
	Transfers *repository.TransferRepository
	Bills     *repository.BillRepository
	// Chain is the merchant registry. A bill created from a payment carries the
	// merchant's own name and the registry payout, never a raw address (0010 §3.4).
	Chain external.Client
}

func (service *TransferService) Label(ctx context.Context, account string, transferID uint, input LabelInput) (model.Transfer, error) {
	kind := strings.TrimSpace(input.Kind)
	if kind != labelRecurring && kind != labelOneTime {
		return model.Transfer{}, apperror.Error("transfer: kind must be recurring or one_time", http.StatusBadRequest, "invalid_kind", nil)
	}

	var interval *int
	if kind == labelRecurring {
		days := input.IntervalDays
		if days <= 0 || days > maxLabelDays {
			return model.Transfer{}, apperror.Error("transfer: intervalDays must be between 1 and 366", http.StatusBadRequest, "invalid_interval", nil)
		}
		interval = &days
	}

	transfer, err := service.Transfers.SetLabel(ctx, account, transferID, kind, interval)
	if err != nil {
		return model.Transfer{}, err
	}

	if kind != labelRecurring {
		return transfer, service.Bills.DeleteByPayment(ctx, account, transferID)
	}

	nextDue := transfer.BlockTime.AddDate(0, 0, *interval)
	amount := transfer.Amount
	payTo := transfer.To
	category := uint8(0)
	if transfer.Category != nil {
		category = *transfer.Category
	}

	merchantID := uint64(0)
	if transfer.MerchantID != nil {
		merchantID = *transfer.MerchantID
	}

	// A payment sent straight to a merchant's payout carries no merchant id, but
	// the registry knows that address. Without this the bill would name no
	// merchant and sit at category 0, which no agent session can ever pay.
	if merchantID == 0 {
		if resolved, defaultCategory, ok := service.merchantByPayout(ctx, payTo); ok {
			merchantID = resolved
			if category == 0 {
				category = defaultCategory
			}
		}
	}

	// The registry names the payee and pins the payout the router will use. The
	// address stays the fallback for a transfer with no merchant behind it.
	name := billName(merchantID, payTo)
	if merchantName, payout, ok := service.merchant(ctx, merchantID); ok {
		if merchantName != "" {
			name = merchantName
		}
		if payout != "" {
			payTo = payout
		}
	}

	existing, found, err := service.Bills.FindByPayment(ctx, account, transferID)
	if err != nil {
		return model.Transfer{}, err
	}

	if found {
		return transfer, service.Bills.UpdateFromLabel(ctx, existing.ID, amount, payTo, nextDue, *interval, category)
	}

	id, err := newBillID(merchantID)
	if err != nil {
		return model.Transfer{}, err
	}

	bill := model.Bill{
		ID: id, UserID: transfer.UserID, Account: account,
		MerchantID: merchantID,
		Name:       name,
		Amount:     amount, PayTo: payTo, NextDue: nextDue,
		IntervalDays: *interval, Category: category, Status: "active",
		PaymentID: &transferID,
	}
	if err := service.Bills.Create(ctx, bill); err != nil {
		return model.Transfer{}, err
	}

	return transfer, nil
}

// merchantByPayout finds the registry merchant whose payout is this address.
func (service *TransferService) merchantByPayout(ctx context.Context, payout string) (uint64, uint8, bool) {
	if service.Chain == nil || payout == "" {
		return 0, 0, false
	}

	count, err := service.Chain.MerchantCount(ctx)
	if err != nil || count == 0 {
		return 0, 0, false
	}

	merchants, err := service.Chain.Merchants(ctx, count)
	if err != nil {
		return 0, 0, false
	}

	for _, merchant := range merchants {
		if strings.EqualFold(merchant.Payout, payout) {
			return merchant.MerchantID, merchant.DefaultCategory, true
		}
	}

	return 0, 0, false
}

// merchant reads the registry entry behind a payment's merchant id. Without a
// merchant, or when the registry cannot be read, the caller keeps the address.
func (service *TransferService) merchant(ctx context.Context, merchantID uint64) (name string, payout string, ok bool) {
	if service.Chain == nil || merchantID == 0 {
		return "", "", false
	}

	merchant, err := service.Chain.Merchant(ctx, merchantID)
	if err != nil || !merchant.Active {
		return "", "", false
	}

	return strings.TrimSpace(merchant.Name), merchant.Payout, true
}

func (service *TransferService) Unlabel(ctx context.Context, account string, transferID uint) error {
	if _, err := service.Transfers.ClearLabel(ctx, account, transferID); err != nil {
		return err
	}
	return service.Bills.DeleteByPayment(ctx, account, transferID)
}

func (service *TransferService) ListLabeled(ctx context.Context, account string, kind string) ([]model.Transfer, error) {
	return service.Transfers.ListLabeled(ctx, account, kind, 100)
}

func newBillID(merchantID uint64) (string, error) {
	buffer := make([]byte, 8)
	if _, err := rand.Read(buffer); err != nil {
		return "", err
	}
	return "bill-" + strconv.FormatUint(merchantID, 10) + "-" + hex.EncodeToString(buffer), nil
}

// billName never invents a merchant: without a merchant id the payee address is
// the only true name there is.
func billName(merchantID uint64, payTo string) string {
	if merchantID > 0 {
		return fmt.Sprintf("Subscription #%d", merchantID)
	}
	return payTo
}
