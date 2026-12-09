package customer

import (
	"context"
	"net/http"

	apperror "philaepay/backend/src/app"
	"philaepay/backend/src/model"
	"philaepay/backend/src/repository"
)

type ReceiptService struct {
	Transfers *repository.TransferRepository
}

func (service *ReceiptService) Get(ctx context.Context, digest string) (model.Receipt, error) {
	transfer, found, err := service.Transfers.GetByDigest(ctx, digest)
	if err != nil {
		return model.Receipt{}, err
	}
	if !found {
		return model.Receipt{}, apperror.Error("receipt: not found", http.StatusNotFound, "not_found", nil)
	}
	return transfer.Receipt(), nil
}
