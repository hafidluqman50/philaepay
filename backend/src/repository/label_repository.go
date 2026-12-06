package repository

import (
	"context"
	"errors"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"philaepay/backend/src/model"
)

type LabelRepository struct {
	DB *gorm.DB
}

func (repository *LabelRepository) Get(ctx context.Context, address string) (string, bool, error) {
	var label model.AddressLabel
	err := repository.DB.WithContext(ctx).Where("address = ?", address).First(&label).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return label.Label, true, nil
}

func (repository *LabelRepository) Upsert(ctx context.Context, address string, label string) error {
	return repository.DB.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "address"}},
		DoUpdates: clause.AssignmentColumns([]string{"label"}),
	}).Create(&model.AddressLabel{Address: address, Label: label}).Error
}
