package customer

import (
	"context"
	"time"

	"philaepay/backend/src/repository"
)

type BillView struct {
	ID           string     `json:"id"`
	MerchantID   uint64     `json:"merchantId"`
	Name         string     `json:"name"`
	Amount       uint64     `json:"amount"`
	NextDue      time.Time  `json:"nextDue"`
	IntervalDays int        `json:"intervalDays"`
	Autopay      bool       `json:"autopay"`
	Category     uint8      `json:"category"`
	Status       string     `json:"status"`
	LastUsedAt   *time.Time `json:"lastUsedAt"`
}

type BillsSummary struct {
	PerMonth  uint64 `json:"perMonth"`
	NextSeven uint64 `json:"nextSeven"`
}

type BillsResponse struct {
	Bills   []BillView   `json:"bills"`
	Summary BillsSummary `json:"summary"`
}

type BillsService struct {
	Bills *repository.BillRepository
}

func (service *BillsService) List(ctx context.Context, account string) (BillsResponse, error) {
	stored, err := service.Bills.ListByAccount(ctx, account)
	if err != nil {
		return BillsResponse{}, err
	}

	now := time.Now().UTC()
	sevenDays := now.AddDate(0, 0, 7)
	response := BillsResponse{Bills: make([]BillView, 0, len(stored))}

	for _, bill := range stored {
		response.Bills = append(response.Bills, BillView{
			ID:           bill.ID,
			MerchantID:   bill.MerchantID,
			Name:         bill.Name,
			Amount:       bill.Amount,
			NextDue:      bill.NextDue,
			IntervalDays: bill.IntervalDays,
			Autopay:      bill.Autopay,
			Category:     bill.Category,
			Status:       bill.Status,
			LastUsedAt:   bill.LastUsedAt,
		})

		if bill.Status == "stopped" {
			continue
		}
		response.Summary.PerMonth += bill.Amount
		if !bill.NextDue.Before(now) && !bill.NextDue.After(sevenDays) {
			response.Summary.NextSeven += bill.Amount
		}
	}

	return response, nil
}

func (service *BillsService) SetAutopay(ctx context.Context, account string, billID string, enabled bool) (BillView, error) {
	bill, found, err := service.Bills.Find(ctx, billID)
	if err != nil {
		return BillView{}, err
	}
	if !found || bill.Account != account {
		return BillView{}, nil
	}
	if err := service.Bills.UpdateAutopay(ctx, billID, enabled); err != nil {
		return BillView{}, err
	}
	bill.Autopay = enabled
	return BillView{
		ID:           bill.ID,
		MerchantID:   bill.MerchantID,
		Name:         bill.Name,
		Amount:       bill.Amount,
		NextDue:      bill.NextDue,
		IntervalDays: bill.IntervalDays,
		Autopay:      bill.Autopay,
		Category:     bill.Category,
		Status:       bill.Status,
		LastUsedAt:   bill.LastUsedAt,
	}, nil
}
