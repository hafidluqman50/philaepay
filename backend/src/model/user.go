package model

import "time"

type User struct {
    ID          uint       `gorm:"primaryKey"`
    Email       string     `gorm:"column:email"`
    Address     string     `gorm:"column:address;uniqueIndex"`
    CreatedAt   time.Time  `gorm:"column:created_at;autoCreateTime"`
    LastLoginAt *time.Time `gorm:"column:last_login_at"`
}

func (User) TableName() string { return "users" }
