package model

import "time"

// AccountDeployment tracks one wallet creation request and the state of its
// source verification on the explorer.
type AccountDeployment struct {
	ID         uint       `gorm:"primaryKey"`
	Address    string     `gorm:"column:address;size:64;uniqueIndex"`
	PkHash     string     `gorm:"column:pk_hash;size:66;index"`
	Salt       string     `gorm:"column:salt;size:66"`
	TxHash     string     `gorm:"column:tx_hash;size:66"`
	IPHash     string     `gorm:"column:ip_hash;size:66;index"`
	Status     string     `gorm:"column:status;size:16;index"`
	Attempts   int        `gorm:"column:attempts"`
	Error      string     `gorm:"column:error;size:255"`
	VerifiedAt *time.Time `gorm:"column:verified_at"`
	CreatedAt  time.Time  `gorm:"column:created_at;index"`
}

func (AccountDeployment) TableName() string { return "account_deployments" }

const (
	VerificationPending  = "pending"
	VerificationVerified = "verified"
	VerificationFailed   = "failed"
)
