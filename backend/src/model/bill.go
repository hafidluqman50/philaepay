package model

import "time"

type Bill struct {
    ID         string     `gorm:"column:id;primaryKey"`
    UserID     uint       `gorm:"column:user_id;index"`
    Account    string     `gorm:"column:account;index"`
    MerchantID uint64     `gorm:"column:merchant_id"`
    Name       string     `gorm:"column:name"`
    Amount     uint64     `gorm:"column:amount"`
    PayTo      string     `gorm:"column:pay_to"`
    NextDue    time.Time  `gorm:"column:next_due"`
    Autopay    bool       `gorm:"column:autopay"`
    Category   uint8      `gorm:"column:category"`
    Status     string     `gorm:"column:status"`
    LastUsedAt *time.Time `gorm:"column:last_used_at"`
}

func (Bill) TableName() string { return "bills" }
