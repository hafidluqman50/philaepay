package model

import "time"

type Decision struct {
    ID              uint       `gorm:"primaryKey" json:"id"`
    UserID          uint       `gorm:"column:user_id;index" json:"-"`
    Account         string     `gorm:"column:account;index" json:"-"`
    Kind            string     `gorm:"column:kind" json:"kind"`
    MerchantID      uint64     `gorm:"column:merchant_id" json:"merchantId"`
    BillID          string     `gorm:"column:bill_id" json:"-"`
    Cycle           string     `gorm:"column:cycle;index" json:"-"`
    FindingKey      string     `gorm:"column:finding_key;uniqueIndex" json:"-"`
    Question        string     `gorm:"column:question" json:"question"`
    Action          uint8      `gorm:"column:action" json:"action"`
    Hash            string     `gorm:"column:hash" json:"hash"`
    Status          string     `gorm:"column:status" json:"status"`
    SuppressedUntil *time.Time `gorm:"column:suppressed_until" json:"-"`
    CreatedAt       time.Time  `gorm:"column:created_at;autoCreateTime" json:"-"`
    DecidedAt       *time.Time `gorm:"column:decided_at" json:"-"`
}

func (Decision) TableName() string { return "decisions" }
