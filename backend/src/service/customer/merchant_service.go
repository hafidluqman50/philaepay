package customer

import (
	"context"

	"philaepay/backend/src/service/external"
)

// MerchantView is what the grant sheet needs from the registry: who may be paid,
// to which address, and under which category bit.
type MerchantView struct {
	MerchantID uint64 `json:"merchantId"`
	Name       string `json:"name"`
	Payout     string `json:"payout"`
	Category   uint8  `json:"category"`
	Active     bool   `json:"active"`
}

type MerchantService struct {
	Chain external.Client
}

func (service *MerchantService) List(ctx context.Context) ([]MerchantView, error) {
	merchants, err := service.Chain.Merchants(ctx, 200)
	if err != nil {
		return nil, err
	}

	views := make([]MerchantView, 0, len(merchants))
	for _, merchant := range merchants {
		views = append(views, MerchantView{
			MerchantID: merchant.MerchantID,
			Name:       merchant.Name,
			Payout:     merchant.Payout,
			Category:   merchant.DefaultCategory,
			Active:     merchant.Active,
		})
	}

	return views, nil
}
