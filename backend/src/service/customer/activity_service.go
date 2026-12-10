package customer

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"philaepay/backend/src/repository"
)

type ActivityItem struct {
	ID           uint      `json:"id"`
	LabelKind    string    `json:"labelKind,omitempty"`
	Kind         string    `json:"kind"`
	Counterparty string    `json:"counterparty"`
	Amount       uint64    `json:"amount"`
	Time         time.Time `json:"time"`
	To           string    `json:"to,omitempty"`
	MerchantID   uint64    `json:"merchantId,omitempty"`
	Digest       *string   `json:"digest,omitempty"`
	Status       *string   `json:"status,omitempty"`
}

type ActivityResponse struct {
	Items []ActivityItem `json:"items"`
}

type ActivityService struct {
	Transfers *repository.TransferRepository
	Labels    *repository.LabelRepository
}

func (service *ActivityService) List(ctx context.Context, address string, limitValue string) (ActivityResponse, error) {
	limit, err := strconv.Atoi(limitValue)
	if err != nil || limit <= 0 {
		limit = 20
	}
	transfers, err := service.Transfers.ListByAccount(ctx, address, limit)
	if err != nil {
		return ActivityResponse{}, err
	}

	items := make([]ActivityItem, 0, len(transfers))
	for _, transfer := range transfers {
		// The row id is what the label endpoint takes: an item without it looks
		// like a payment that does not exist, and every label attempt becomes /0.
		item := ActivityItem{ID: transfer.ID, Amount: transfer.Amount, Time: transfer.BlockTime}

		if transfer.Kind == "topup" {
			item.Kind = "topup"
			item.Counterparty = service.counterparty(ctx, transfer.From, "Top up")
			items = append(items, item)
			continue
		}

		if transfer.LabelKind != nil {
			item.LabelKind = *transfer.LabelKind
		}

		if transfer.From == address {
			item.Kind = "out"
			item.To = transfer.To
			item.Counterparty = service.counterparty(ctx, transfer.To, service.shortAddress(transfer.To))
			if transfer.ReceiptDigest != nil {
				item.Digest = transfer.ReceiptDigest
				status := transfer.Status
				item.Status = &status
				if transfer.MerchantID != nil {
					item.MerchantID = *transfer.MerchantID
				}
			} else {
				status := "no_receipt"
				item.Status = &status
			}
			items = append(items, item)
			continue
		}

		item.Kind = "in"
		item.Counterparty = service.counterparty(ctx, transfer.From, service.shortAddress(transfer.From))
		items = append(items, item)
	}

	return ActivityResponse{Items: items}, nil
}

func (service *ActivityService) counterparty(ctx context.Context, address string, fallback string) string {
	label, found, err := service.Labels.Get(ctx, address)
	if err != nil {
		return fallback
	}
	if found {
		return label
	}
	return fallback
}

func (service *ActivityService) shortAddress(address string) string {
	if len(address) < 10 {
		return address
	}
	return fmt.Sprintf("%s…%s", address[:6], address[len(address)-4:])
}
