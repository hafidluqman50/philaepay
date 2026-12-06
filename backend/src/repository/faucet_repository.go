package repository

import (
	"context"
	"errors"

	"gorm.io/gorm"

	"philaepay/backend/src/model"
)

type FaucetRepository struct {
	DB *gorm.DB
}

func (repository *FaucetRepository) LastClaim(ctx context.Context, address string) (model.FaucetClaim, bool, error) {
	var claim model.FaucetClaim
	err := repository.DB.WithContext(ctx).Where("address = ?", address).Order("claimed_at desc").First(&claim).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.FaucetClaim{}, false, nil
	}
	if err != nil {
		return model.FaucetClaim{}, false, err
	}
	return claim, true, nil
}

func (repository *FaucetRepository) Insert(ctx context.Context, claim model.FaucetClaim) error {
	return repository.DB.WithContext(ctx).Create(&claim).Error
}
