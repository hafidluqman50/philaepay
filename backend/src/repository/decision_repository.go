package repository

import (
	"context"
	"errors"

	"gorm.io/gorm"

	"philaepay/backend/src/model"
)

type DecisionRepository struct {
	DB *gorm.DB
}

func (repository *DecisionRepository) FindByKey(ctx context.Context, key string) (model.Decision, bool, error) {
	var decision model.Decision
	err := repository.DB.WithContext(ctx).Where("finding_key = ?", key).First(&decision).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.Decision{}, false, nil
	}
	if err != nil {
		return model.Decision{}, false, err
	}
	return decision, true, nil
}

func (repository *DecisionRepository) Get(ctx context.Context, id uint) (model.Decision, bool, error) {
	var decision model.Decision
	err := repository.DB.WithContext(ctx).Where("id = ?", id).First(&decision).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.Decision{}, false, nil
	}
	if err != nil {
		return model.Decision{}, false, err
	}
	return decision, true, nil
}

func (repository *DecisionRepository) Create(ctx context.Context, decision model.Decision) (model.Decision, error) {
	err := repository.DB.WithContext(ctx).Create(&decision).Error
	return decision, err
}

func (repository *DecisionRepository) Update(ctx context.Context, decision model.Decision) error {
	return repository.DB.WithContext(ctx).Save(&decision).Error
}

func (repository *DecisionRepository) ListPending(ctx context.Context, account string, cycle string) ([]model.Decision, error) {
	var decisions []model.Decision
	err := repository.DB.WithContext(ctx).
		Where("account = ? AND cycle = ? AND status = ?", account, cycle, "pending").
		Order("created_at asc").
		Find(&decisions).Error
	return decisions, err
}
