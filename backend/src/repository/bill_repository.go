package repository

import (
	"context"
	"errors"

	"gorm.io/gorm"

	"philaepay/backend/src/model"
)

type BillRepository struct {
	DB *gorm.DB
}

func (repository *BillRepository) ListByAccount(ctx context.Context, address string) ([]model.Bill, error) {
	var bills []model.Bill
	err := repository.DB.WithContext(ctx).
		Where("account = ?", address).
		Order("next_due asc").
		Find(&bills).Error
	return bills, err
}

func (repository *BillRepository) Find(ctx context.Context, id string) (model.Bill, bool, error) {
	var bill model.Bill
	err := repository.DB.WithContext(ctx).Where("id = ?", id).First(&bill).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.Bill{}, false, nil
	}
	if err != nil {
		return model.Bill{}, false, err
	}
	return bill, true, nil
}

func (repository *BillRepository) Create(ctx context.Context, bill model.Bill) error {
	return repository.DB.WithContext(ctx).Create(&bill).Error
}

func (repository *BillRepository) UpdateAutopay(ctx context.Context, id string, enabled bool) error {
	return repository.DB.WithContext(ctx).Model(&model.Bill{}).Where("id = ?", id).Update("autopay", enabled).Error
}

func (repository *BillRepository) UpdateStatus(ctx context.Context, id string, status string) error {
	return repository.DB.WithContext(ctx).Model(&model.Bill{}).Where("id = ?", id).Update("status", status).Error
}

func (repository *BillRepository) ListAll(ctx context.Context) ([]model.Bill, error) {
	var bills []model.Bill
	err := repository.DB.WithContext(ctx).Order("merchant_id asc, id asc").Find(&bills).Error
	return bills, err
}
