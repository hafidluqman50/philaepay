package model

type AddressLabel struct {
    Address string `gorm:"column:address;primaryKey"`
    Label   string `gorm:"column:label"`
}

func (AddressLabel) TableName() string { return "address_labels" }
