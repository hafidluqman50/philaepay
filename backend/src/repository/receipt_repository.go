package repository

import (
	"context"
	"errors"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"philaepay/backend/src/model"
)

type ReceiptRepository struct {
	DB *gorm.DB
}

func (repository *ReceiptRepository) ListByAccount(ctx context.Context, address string) ([]model.Receipt, error) {
	var receipts []model.Receipt
	err := repository.DB.WithContext(ctx).
		Where("account = ?", address).
		Order("block_time asc, log_index asc").
		Find(&receipts).Error
	return receipts, err
}

func (repository *ReceiptRepository) Get(ctx context.Context, digest string) (model.Receipt, bool, error) {
	var receipt model.Receipt
	err := repository.DB.WithContext(ctx).Where("digest = ?", digest).First(&receipt).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.Receipt{}, false, nil
	}
	if err != nil {
		return model.Receipt{}, false, err
	}
	return receipt, true, nil
}

func (repository *ReceiptRepository) Insert(ctx context.Context, receipt model.Receipt) error {
	return repository.DB.WithContext(ctx).Clauses(clause.OnConflict{DoNothing: true}).Create(&receipt).Error
}

func (repository *ReceiptRepository) InsertIgnore(ctx context.Context, receipt model.Receipt) error {
	return repository.DB.WithContext(ctx).Clauses(clause.OnConflict{DoNothing: true}).Create(&receipt).Error
}

func (repository *ReceiptRepository) FindByTxToAmount(ctx context.Context, txHash string, to string, amount uint64) ([]model.Receipt, error) {
	var receipts []model.Receipt
	err := repository.DB.WithContext(ctx).
		Where("tx_hash = ? AND lower(to_address) = lower(?) AND amount = ?", txHash, to, amount).
		Find(&receipts).Error
	return receipts, err
}

// InsertIgnoreBatch writes many receipts in one statement; one round trip per
// batch instead of one per receipt.
func (repository *ReceiptRepository) InsertIgnoreBatch(ctx context.Context, receipts []model.Receipt) error {
	if len(receipts) == 0 {
		return nil
	}

	return repository.DB.WithContext(ctx).
		Clauses(clause.OnConflict{DoNothing: true}).
		CreateInBatches(&receipts, 200).Error
}
