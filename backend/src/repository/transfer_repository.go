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

// UpsertAttestation writes the router's own facts onto the transfer row and
// returns the stored row. It is the only writer of the attestation columns;
// the indexer calls Insert/UpdateChainPosition and never touches them.
func (repository *TransferRepository) UpsertAttestation(ctx context.Context, payment model.Transfer) (model.Transfer, error) {
	var existing model.Transfer

	err := repository.DB.WithContext(ctx).
		Where("tx_hash = ? AND log_index = ?", payment.TxHash, payment.LogIndex).
		First(&existing).Error

	if errors.Is(err, gorm.ErrRecordNotFound) {
		if createErr := repository.DB.WithContext(ctx).Create(&payment).Error; createErr != nil {
			return model.Transfer{}, createErr
		}
		return payment, nil
	}

	if err != nil {
		return model.Transfer{}, err
	}

	return repository.fillAttestation(ctx, existing.ID, payment)
}

// fillAttestation fills, never overwrites: the relay and the indexer both call
// it, and the first attestation written is the one that stays (0009 §3.0).
func (repository *TransferRepository) fillAttestation(ctx context.Context, id uint, payment model.Transfer) (model.Transfer, error) {
	updates := map[string]any{
		"account":        gorm.Expr("COALESCE(NULLIF(account, ''), ?)", payment.Account),
		"receipt_digest": gorm.Expr("COALESCE(receipt_digest, ?)", payment.ReceiptDigest),
		"merchant_id":    gorm.Expr("COALESCE(merchant_id, ?)", payment.MerchantID),
		"category":       gorm.Expr("COALESCE(category, ?)", payment.Category),
		"items_hash":     gorm.Expr("COALESCE(items_hash, ?)", payment.ItemsHash),
		"issued_at":      gorm.Expr("COALESCE(issued_at, ?)", payment.IssuedAt),
		"decision_hash":  gorm.Expr("COALESCE(decision_hash, ?)", payment.DecisionHash),
		"signer":         gorm.Expr("COALESCE(signer, ?)", payment.Signer),
		"agent_id":       gorm.Expr("COALESCE(agent_id, ?)", payment.AgentID),
		"key_hash":       gorm.Expr("COALESCE(key_hash, ?)", payment.KeyHash),
		"status":         gorm.Expr("CASE WHEN status = '' OR status = 'no_receipt' THEN ? ELSE status END", payment.Status),
		"kind":           gorm.Expr("CASE WHEN kind = '' OR kind = 'transfer' THEN ? ELSE kind END", payment.Kind),
	}

	if err := repository.DB.WithContext(ctx).Model(&model.Transfer{}).Where("id = ?", id).Updates(updates).Error; err != nil {
		return model.Transfer{}, err
	}

	return repository.GetByID(ctx, id)
}

func (repository *TransferRepository) GetByID(ctx context.Context, id uint) (model.Transfer, error) {
	var transfer model.Transfer
	err := repository.DB.WithContext(ctx).First(&transfer, id).Error
	return transfer, err
}

// GetByDigest is the only receipt lookup left: a receipt is a transfer with an
// attestation, so there is no second table to consult.
func (repository *TransferRepository) GetByDigest(ctx context.Context, digest string) (model.Transfer, bool, error) {
	var transfer model.Transfer
	err := repository.DB.WithContext(ctx).Where("receipt_digest = ?", digest).First(&transfer).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.Transfer{}, false, nil
	}
	if err != nil {
		return model.Transfer{}, false, err
	}
	return transfer, true, nil
}

// ListReceiptsAfter returns the next page of the account's attested payments
// after the (block_number, log_index) cursor. The cursor is the chain position,
// so a caller can walk the whole history without re-reading a row (0010 §3.5).
// It replaces the single fixed-cap read, which lost history silently.
func (repository *TransferRepository) ListReceiptsAfter(ctx context.Context, account string, afterBlock uint64, afterLog uint, limit int) ([]model.Transfer, error) {
	var transfers []model.Transfer
	err := repository.DB.WithContext(ctx).
		Where("lower(account) = lower(?) AND receipt_digest IS NOT NULL", account).
		Where("(block_number > ? OR (block_number = ? AND log_index > ?))", afterBlock, afterBlock, afterLog).
		Order("block_number asc, log_index asc").
		Limit(limit).
		Find(&transfers).Error
	return transfers, err
}

// ListLabeled returns the account's transfers carrying a label, newest first.
func (repository *TransferRepository) ListLabeled(ctx context.Context, account string, kind string, limit int) ([]model.Transfer, error) {
	var transfers []model.Transfer

	query := repository.DB.WithContext(ctx).
		Where("(lower(from_address) = lower(?) OR lower(to_address) = lower(?)) AND label_kind IS NOT NULL", account, account)

	if kind != "" {
		query = query.Where("label_kind = ?", kind)
	}

	err := query.Order("block_time desc, log_index desc").Limit(limit).Find(&transfers).Error
	return transfers, err
}

// SetLabel writes the owner's label on one payment.
func (repository *TransferRepository) SetLabel(ctx context.Context, account string, id uint, kind string, intervalDays *int) (model.Transfer, error) {
	result := repository.DB.WithContext(ctx).
		Model(&model.Transfer{}).
		Where("id = ? AND (lower(from_address) = lower(?) OR lower(to_address) = lower(?))", id, account, account).
		Updates(map[string]any{
			"label_kind":    kind,
			"interval_days": intervalDays,
			"labeled_at":    time.Now().UTC(),
			"label_source":  "owner",
		})
	if result.Error != nil {
		return model.Transfer{}, result.Error
	}
	if result.RowsAffected == 0 {
		return model.Transfer{}, gorm.ErrRecordNotFound
	}
	return repository.GetByID(ctx, id)
}

// ClearLabel removes the label columns. The caller deletes the derived bill.
func (repository *TransferRepository) ClearLabel(ctx context.Context, account string, id uint) (model.Transfer, error) {
	result := repository.DB.WithContext(ctx).
		Model(&model.Transfer{}).
		Where("id = ? AND (lower(from_address) = lower(?) OR lower(to_address) = lower(?))", id, account, account).
		Updates(map[string]any{"label_kind": nil, "interval_days": nil, "labeled_at": nil, "label_source": nil})
	if result.Error != nil {
		return model.Transfer{}, result.Error
	}
	if result.RowsAffected == 0 {
		return model.Transfer{}, gorm.ErrRecordNotFound
	}
	return repository.GetByID(ctx, id)
}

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
