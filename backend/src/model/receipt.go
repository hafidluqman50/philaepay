package model

import "time"

type Receipt struct {
	Digest       string    `gorm:"column:digest;primaryKey" json:"digest"`
	UserID       uint      `gorm:"column:user_id;index" json:"-"`
	TxHash       string    `gorm:"column:tx_hash" json:"txHash"`
	BlockNumber  uint64    `gorm:"column:block_number" json:"-"`
	LogIndex     uint      `gorm:"column:log_index" json:"-"`
	BlockTime    time.Time `gorm:"column:block_time;index" json:"blockTime"`
	Account      string    `gorm:"column:account;index" json:"account"`
	Signer       string    `gorm:"column:signer" json:"signer"`
	AgentID      string    `gorm:"column:agent_id" json:"-"`
	MerchantID   uint64    `gorm:"column:merchant_id;index" json:"merchantId"`
	To           string    `gorm:"column:to_address" json:"to"`
	Amount       uint64    `gorm:"column:amount" json:"amount"`
	Category     uint8     `gorm:"column:category" json:"category"`
	ItemsHash    string    `gorm:"column:items_hash" json:"-"`
	IssuedAt     time.Time `gorm:"column:issued_at" json:"issuedAt"`
	DecisionHash string    `gorm:"column:decision_hash" json:"-"`
	Status       string    `gorm:"column:status" json:"status"`
	Kind         string    `gorm:"column:kind;size:16;index;default:payment" json:"kind"`
	KeyHash      string    `gorm:"column:key_hash" json:"-"`
}

func (Receipt) TableName() string { return "receipts" }

type ReceiptItem struct {
	ID         uint   `gorm:"primaryKey"`
	Digest     string `gorm:"column:digest;index"`
	Name       string `gorm:"column:name"`
	Quantity   string `gorm:"column:quantity"`
	UnitAmount uint64 `gorm:"column:unit_amount"`
	LineAmount uint64 `gorm:"column:line_amount"`
}

func (ReceiptItem) TableName() string { return "receipt_items" }
