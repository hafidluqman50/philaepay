package repository

import (
	"context"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"philaepay/backend/src/model"
)

type AccountRepository struct {
	DB *gorm.DB
}

func (repository *AccountRepository) Save(ctx context.Context, deployment model.AccountDeployment) error {
	return repository.DB.WithContext(ctx).
		Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "address"}}, DoNothing: true}).
		Create(&deployment).Error
}

func (repository *AccountRepository) Find(ctx context.Context, address string) (model.AccountDeployment, bool, error) {
	var deployment model.AccountDeployment

	err := repository.DB.WithContext(ctx).
		Where("lower(address) = lower(?)", address).
		Order("id DESC").
		First(&deployment).Error

	if err != nil {
		if err == gorm.ErrRecordNotFound {
			return model.AccountDeployment{}, false, nil
		}

		return model.AccountDeployment{}, false, err
	}

	return deployment, true, nil
}

func (repository *AccountRepository) SetStatus(
	ctx context.Context,
	address string,
	status string,
	attempts int,
	message string,
	verifiedAt *time.Time,
) error {
	updates := map[string]any{
		"status":   status,
		"attempts": attempts,
		"error":    message,
	}

	if verifiedAt != nil {
		updates["verified_at"] = *verifiedAt
	}

	return repository.DB.WithContext(ctx).
		Model(&model.AccountDeployment{}).
		Where("lower(address) = lower(?)", address).
		Updates(updates).Error
}

func (repository *AccountRepository) SetTxHash(ctx context.Context, address string, txHash string) error {
	return repository.DB.WithContext(ctx).
		Model(&model.AccountDeployment{}).
		Where("lower(address) = lower(?)", address).
		Update("tx_hash", txHash).Error
}

// CountByIPSince bounds one caller. CountSince bounds the whole relayer budget,
// because every deployment spends gas the operator pays for.
func (repository *AccountRepository) CountByIPSince(ctx context.Context, ipHash string, since time.Time) (int64, error) {
	var count int64

	err := repository.DB.WithContext(ctx).
		Model(&model.AccountDeployment{}).
		Where("ip_hash = ? AND created_at >= ?", ipHash, since).
		Count(&count).Error

	return count, err
}

func (repository *AccountRepository) CountSince(ctx context.Context, since time.Time) (int64, error) {
	var count int64

	err := repository.DB.WithContext(ctx).
		Model(&model.AccountDeployment{}).
		Where("created_at >= ?", since).
		Count(&count).Error

	return count, err
}
