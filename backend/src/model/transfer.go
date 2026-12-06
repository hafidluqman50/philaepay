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
}

func (Transfer) TableName() string { return "transfers" }
