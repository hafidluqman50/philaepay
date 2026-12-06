package repository

import (
	"context"
	"errors"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"philaepay/backend/src/model"
)

type IndexerRepository struct {
	DB *gorm.DB
}

func (repository *IndexerRepository) Get(ctx context.Context, name string) (uint64, bool, error) {
	var state model.IndexerState
	err := repository.DB.WithContext(ctx).Where("name = ?", name).First(&state).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, err
	}
	return state.LastBlock, true, nil
}

func (repository *IndexerRepository) Save(ctx context.Context, name string, lastBlock uint64) error {
	return repository.DB.WithContext(ctx).Clauses(clause.OnConflict{
		Columns:   []clause.Column{{Name: "name"}},
		DoUpdates: clause.AssignmentColumns([]string{"last_block"}),
	}).Create(&model.IndexerState{Name: name, LastBlock: lastBlock}).Error
}
