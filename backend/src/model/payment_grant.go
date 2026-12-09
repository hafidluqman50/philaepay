package model

import "time"

// PaymentGrant is the only standing authorization in the system. A row exists
// only because the owner signed an approval on their own device for exactly
// this account, bill, cap and expiry. Nothing the agent does can create or
// extend one.
type PaymentGrant struct {
	ID        uint       `gorm:"primaryKey" json:"id"`
	Account   string     `gorm:"column:account;index" json:"account"`
	BillID    string     `gorm:"column:bill_id" json:"billId"`
	Cap       uint64     `gorm:"column:cap" json:"cap"`
	ExpiresAt time.Time  `gorm:"column:expires_at" json:"expiresAt"`
	CreatedAt time.Time  `gorm:"column:created_at;autoCreateTime" json:"createdAt"`
	RevokedAt *time.Time `gorm:"column:revoked_at" json:"revokedAt,omitempty"`
}

func (PaymentGrant) TableName() string { return "payment_grants" }
