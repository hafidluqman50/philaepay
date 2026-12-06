package model

import "time"

type UserSession struct {
    ID        uint      `gorm:"primaryKey"`
    UserID    uint      `gorm:"column:user_id;index"`
    TokenHash string    `gorm:"column:token_hash;uniqueIndex"`
    Subject   string    `gorm:"column:subject"`
    Address   string    `gorm:"column:address;index"`
    CreatedAt time.Time `gorm:"column:created_at;autoCreateTime"`
    ExpiresAt time.Time `gorm:"column:expires_at"`
}

func (UserSession) TableName() string { return "user_sessions" }
