package customer

import (
	"context"
	"strconv"

	"philaepay/backend/src/repository"
	"philaepay/backend/src/service/external"
)

type PayeeView struct {
	MerchantID uint64 `json:"merchantId"`
	Name       string `json:"name"`
	Sub        string `json:"sub"`
	To         string `json:"to"`
	Amount     uint64 `json:"amount"`
	Category   uint8  `json:"category"`
	Initial    string `json:"initial"`
	Registered bool   `json:"registered"`
}

type PayeesView struct {
	Items []PayeeView `json:"items"`
}

type PayeeService struct {
	Bills *repository.BillRepository
	Chain external.Client
}

func (service *PayeeService) List(ctx context.Context, account string) (PayeesView, error) {
	bills, err := service.Bills.ListAll(ctx)
	if err != nil {
		return PayeesView{}, err
	}

	items := make([]PayeeView, 0, len(bills))
	seen := make(map[string]bool)
	for _, bill := range bills {
		if seen[bill.PayTo] {
			continue
		}
		category := bill.Category
		if service.Chain != nil {
			merchant, merchantErr := service.Chain.Merchant(ctx, bill.MerchantID)
			if merchantErr == nil {
				if !merchant.Active {
					continue
				}
				category = merchant.DefaultCategory
			}
		}
		seen[bill.PayTo] = true
		initial := "?"
		if len(bill.Name) > 0 {
			initial = bill.Name[:1]
		}
		items = append(items, PayeeView{
			MerchantID: bill.MerchantID,
			Name:       bill.Name,
			Sub:        "Registered shop #" + merchantLabel(bill.MerchantID),
			To:         bill.PayTo,
			Amount:     bill.Amount,
			Category:   category,
			Initial:    initial,
			Registered: true,
		})
	}

	return PayeesView{Items: items}, nil
}

func merchantLabel(id uint64) string {
	return strconv.FormatUint(id, 10)
}
