package model

import "time"

type EmailCode struct {
    ID        uint      `gorm:"primaryKey"`
    Email     string    `gorm:"column:email;index"`
    CodeHash  string    `gorm:"column:code_hash"`
    ExpiresAt time.Time `gorm:"column:expires_at"`
    Consumed  bool      `gorm:"column:consumed"`
}

func (EmailCode) TableName() string { return "email_codes" }
