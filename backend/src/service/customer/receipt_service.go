package customer

import (
    "context"
    "net/http"

    apperror "philaepay/backend/src/app"
    "philaepay/backend/src/model"
    "philaepay/backend/src/repository"
)

type ReceiptService struct {
    Receipts *repository.ReceiptRepository
}

func (service *ReceiptService) Get(ctx context.Context, digest string) (model.Receipt, error) {
    receipt, found, err := service.Receipts.Get(ctx, digest)
    if err != nil {
        return model.Receipt{}, err
    }
    if !found {
        return model.Receipt{}, apperror.Error("receipt: not found", http.StatusNotFound, "not_found", nil)
    }
    return receipt, nil
}
