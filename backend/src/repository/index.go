package repository

import "gorm.io/gorm"

type Registry struct {
	DB        *gorm.DB
	Users     *UserRepository
	Transfers *TransferRepository
	Receipts  *ReceiptRepository
	Bills     *BillRepository
	Decisions *DecisionRepository
	Labels    *LabelRepository
	Auth      *AuthRepository
	Faucet    *FaucetRepository
	Indexer   *IndexerRepository
}

func NewRegistry(db *gorm.DB) *Registry {
	return &Registry{
		DB:        db,
		Users:     &UserRepository{DB: db},
		Transfers: &TransferRepository{DB: db},
		Receipts:  &ReceiptRepository{DB: db},
		Bills:     &BillRepository{DB: db},
		Decisions: &DecisionRepository{DB: db},
		Labels:    &LabelRepository{DB: db},
		Auth:      &AuthRepository{DB: db},
		Faucet:    &FaucetRepository{DB: db},
		Indexer:   &IndexerRepository{DB: db},
	}
}
