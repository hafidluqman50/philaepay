package model

import "time"

type FaucetClaim struct {
    ID        uint      `gorm:"primaryKey"`
    UserID    uint      `gorm:"column:user_id;index"`
    Address   string    `gorm:"column:address;index"`
    Amount    uint64    `gorm:"column:amount"`
    ClaimedAt time.Time `gorm:"column:claimed_at"`
}

func (FaucetClaim) TableName() string { return "faucet_claims" }
