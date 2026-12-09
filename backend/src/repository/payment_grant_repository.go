package repository

import (
	"context"
	"errors"
	"time"

	"gorm.io/gorm"

	"philaepay/backend/src/model"
)

type PaymentGrantRepository struct {
	DB *gorm.DB
}

// Live returns the newest grant for this account and bill that is neither
// revoked nor expired. A nil result with a nil error means there is none.
func (repository *PaymentGrantRepository) Live(ctx context.Context, account string, billID string, now time.Time) (*model.PaymentGrant, error) {
	var grant model.PaymentGrant

	err := repository.DB.WithContext(ctx).
		Where("account = ? AND bill_id = ? AND revoked_at IS NULL AND expires_at > ?", account, billID, now).
		Order("created_at desc").
		First(&grant).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}

	return &grant, nil
}

func (repository *PaymentGrantRepository) Create(ctx context.Context, grant *model.PaymentGrant) error {
	return repository.DB.WithContext(ctx).Create(grant).Error
}

func (repository *PaymentGrantRepository) Revoke(ctx context.Context, account string, id uint, now time.Time) (bool, error) {
	result := repository.DB.WithContext(ctx).Model(&model.PaymentGrant{}).
		Where("id = ? AND account = ? AND revoked_at IS NULL", id, account).
		Update("revoked_at", now)

	return result.RowsAffected > 0, result.Error
}

func (repository *PaymentGrantRepository) ListByAccount(ctx context.Context, account string) ([]model.PaymentGrant, error) {
	var grants []model.PaymentGrant

	err := repository.DB.WithContext(ctx).
		Where("account = ?", account).
		Order("created_at desc").
		Find(&grants).Error

	return grants, err
}
