package model

import "time"

type Transfer struct {
	ID            uint      `gorm:"primaryKey"`
	UserID        uint      `gorm:"column:user_id;index"`
	TxHash        string    `gorm:"column:tx_hash;index"`
	LogIndex      uint      `gorm:"column:log_index"`
	BlockNumber   uint64    `gorm:"column:block_number"`
	BlockTime     time.Time `gorm:"column:block_time;index"`
	From          string    `gorm:"column:from_address;index"`
	To            string    `gorm:"column:to_address;index"`
	Amount        uint64    `gorm:"column:amount"`
	ReceiptDigest *string   `gorm:"column:receipt_digest"`
	Kind          string    `gorm:"column:kind"`

	// Router attestation. Null for a plain transfer; the indexer never writes
	// these and never overwrites them (0009 §3.0).
	Account      string     `gorm:"column:account;index"`
	MerchantID   *uint64    `gorm:"column:merchant_id;index"`
	Category     *uint8     `gorm:"column:category"`
	ItemsHash    *string    `gorm:"column:items_hash"`
	IssuedAt     *time.Time `gorm:"column:issued_at"`
	DecisionHash *string    `gorm:"column:decision_hash"`
	Signer       *string    `gorm:"column:signer"`
	AgentID      *string    `gorm:"column:agent_id"`
	KeyHash      *string    `gorm:"column:key_hash"`
	Status       string     `gorm:"column:status;default:no_receipt"`

	// The owner's label on this payment.
	LabelKind    *string    `gorm:"column:label_kind"`
	IntervalDays *int       `gorm:"column:interval_days"`
	LabeledAt    *time.Time `gorm:"column:labeled_at"`
	LabelSource  *string    `gorm:"column:label_source"`
}

func (Transfer) TableName() string { return "transfers" }

// Receipt is the API view of a transfer that carries a router attestation. It
// exists so handlers and the frontend keep their shape after the receipts table
// was folded into this one.
func (transfer Transfer) Receipt() Receipt {
	receipt := Receipt{
		Digest:       deref(transfer.ReceiptDigest),
		TxHash:       transfer.TxHash,
		BlockNumber:  transfer.BlockNumber,
		LogIndex:     transfer.LogIndex,
		BlockTime:    transfer.BlockTime,
		Account:      transfer.Account,
		Signer:       deref(transfer.Signer),
		AgentID:      deref(transfer.AgentID),
		MerchantID:   derefU64(transfer.MerchantID),
		To:           transfer.To,
		Amount:       transfer.Amount,
		Category:     derefU8(transfer.Category),
		ItemsHash:    deref(transfer.ItemsHash),
		DecisionHash: deref(transfer.DecisionHash),
		KeyHash:      deref(transfer.KeyHash),
		Status:       transfer.Status,
		UserID:       transfer.UserID,
	}
	if transfer.IssuedAt != nil {
		receipt.IssuedAt = *transfer.IssuedAt
	}
	return receipt
}

func deref(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func derefU64(value *uint64) uint64 {
	if value == nil {
		return 0
	}
	return *value
}

func derefU8(value *uint8) uint8 {
	if value == nil {
		return 0
	}
	return *value
}
