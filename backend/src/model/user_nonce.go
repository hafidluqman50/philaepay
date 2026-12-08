package model

import "time"

type UserNonce struct {
	ID        uint      `gorm:"primaryKey"`
	UserID    uint      `gorm:"column:user_id;index"`
	Address   string    `gorm:"column:address;index"`
	Nonce     string    `gorm:"column:nonce"`
	IssuedAt  time.Time `gorm:"column:issued_at"`
	ExpiresAt time.Time `gorm:"column:expires_at"`
	Consumed  bool      `gorm:"column:consumed;not null;default:false"`
}

func (UserNonce) TableName() string { return "user_nonces" }
