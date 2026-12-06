package model

type IndexerState struct {
	Name      string `gorm:"column:name;primaryKey"`
	LastBlock uint64 `gorm:"column:last_block;not null"`
}

func (IndexerState) TableName() string { return "indexer_state" }
