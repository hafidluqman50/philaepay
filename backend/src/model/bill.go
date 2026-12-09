package model

import "time"

// Bill is one claim on the owner's future money. IntervalDays is how far the due
// date moves after a payment is recorded, so a paid bill leaves the due window
// immediately instead of renewing every turn (§3.3.1, §3.4 step 14).
type Bill struct {
	ID           string     `gorm:"column:id;primaryKey" json:"id"`
	UserID       uint       `gorm:"column:user_id;index" json:"-"`
	Account      string     `gorm:"column:account;index" json:"account"`
	MerchantID   uint64     `gorm:"column:merchant_id" json:"merchantId"`
	Name         string     `gorm:"column:name" json:"name"`
	Amount       uint64     `gorm:"column:amount" json:"amount"`
	PayTo        string     `gorm:"column:pay_to" json:"payTo"`
	NextDue      time.Time  `gorm:"column:next_due" json:"nextDue"`
	IntervalDays int        `gorm:"column:interval_days;not null;default:30" json:"intervalDays"`
	Autopay      bool       `gorm:"column:autopay" json:"autopay"`
	Category     uint8      `gorm:"column:category" json:"category"`
	Status       string     `gorm:"column:status" json:"status"`
	LastUsedAt   *time.Time `gorm:"column:last_used_at" json:"lastUsedAt"`
	PaymentID    *uint      `gorm:"column:payment_id;index" json:"paymentId"`
}

func (Bill) TableName() string { return "bills" }
