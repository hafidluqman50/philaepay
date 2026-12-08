package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"philaepay/backend/src/model"
)

type TransferRepository struct {
	DB *gorm.DB
}

func (repository *TransferRepository) ListByAccount(ctx context.Context, address string, limit int) ([]model.Transfer, error) {
	var transfers []model.Transfer
	err := repository.DB.WithContext(ctx).
		Where("from_address = ? OR to_address = ?", address, address).
		Order("block_time desc, log_index desc").
		Limit(limit).
		Find(&transfers).Error
	return transfers, err
}

func (repository *TransferRepository) ListBetween(ctx context.Context, address string, start time.Time, end time.Time) ([]model.Transfer, error) {
	var transfers []model.Transfer
	err := repository.DB.WithContext(ctx).
		Where("(lower(from_address) = lower(?) OR lower(to_address) = lower(?)) AND block_time >= ? AND block_time < ?", address, address, start, end).
		Order("block_time asc, log_index asc").
		Find(&transfers).Error
	return transfers, err
}

func (repository *TransferRepository) Insert(ctx context.Context, transfer model.Transfer) error {
	return repository.DB.WithContext(ctx).Clauses(clause.OnConflict{DoNothing: true}).Create(&transfer).Error
}

func (repository *TransferRepository) InsertIgnore(ctx context.Context, transfer model.Transfer) error {
	return repository.DB.WithContext(ctx).Clauses(clause.OnConflict{DoNothing: true}).Create(&transfer).Error
}

func (repository *TransferRepository) FindMatch(ctx context.Context, txHash string, from string, to string, amount uint64) (model.Transfer, bool, error) {
	var transfer model.Transfer
	err := repository.DB.WithContext(ctx).
		Where("tx_hash = ? AND lower(from_address) = lower(?) AND lower(to_address) = lower(?) AND amount = ?", txHash, from, to, amount).
		First(&transfer).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.Transfer{}, false, nil
	}
	if err != nil {
		return model.Transfer{}, false, err
	}
	return transfer, true, nil
}

func (repository *TransferRepository) UpdateChainPosition(ctx context.Context, id uint, blockNumber uint64, logIndex uint, blockTime time.Time, receiptDigest *string) error {
	values := map[string]any{"block_number": blockNumber, "log_index": logIndex, "block_time": blockTime}
	if receiptDigest != nil {
		values["receipt_digest"] = *receiptDigest
	}
	return repository.DB.WithContext(ctx).Model(&model.Transfer{}).Where("id = ?", id).Updates(values).Error
}

func (repository *TransferRepository) SetReceipt(ctx context.Context, id uint, digest string) error {
	return repository.DB.WithContext(ctx).Model(&model.Transfer{}).Where("id = ? AND receipt_digest IS NULL", id).Update("receipt_digest", digest).Error
}

// ListMissingReceipt returns indexed transfers that were never given a receipt.
// The app-written placeholder rows have block_number 0, so they are skipped.
func (repository *TransferRepository) ListMissingReceipt(ctx context.Context, limit int) ([]model.Transfer, error) {
	var transfers []model.Transfer

	err := repository.DB.WithContext(ctx).
		Where("receipt_digest IS NULL AND block_number > 0").
		Order("block_number asc, log_index asc").
		Limit(limit).
		Find(&transfers).Error

	return transfers, err
}

// SetReceiptBatch links many transfers to their receipts in one statement.
func (repository *TransferRepository) SetReceiptBatch(ctx context.Context, digests map[uint]string) error {
	if len(digests) == 0 {
		return nil
	}

	ids := make([]uint, 0, len(digests))
	values := make([]string, 0, len(digests))
	args := make([]any, 0, len(digests)*2)
	for id, digest := range digests {
		ids = append(ids, id)
		placeholders := fmt.Sprintf("($%d::bigint, $%d::text)", len(args)+1, len(args)+2)
		values = append(values, placeholders)
		args = append(args, id, digest)
	}

	query := fmt.Sprintf(
		"UPDATE transfers SET receipt_digest = v.digest FROM (VALUES %s) AS v(id, digest) WHERE transfers.id = v.id",
		strings.Join(values, ", "),
	)

	return repository.DB.WithContext(ctx).Exec(query, args...).Error
}
