package repository

import "gorm.io/gorm"

type Registry struct {
	DB        *gorm.DB
	Users     *UserRepository
	Transfers *TransferRepository
	Receipts  *ReceiptRepository
	Bills     *BillRepository
	Decisions *DecisionRepository
	Grants    *PaymentGrantRepository
	Labels    *LabelRepository
	Account   *AccountRepository
	Auth      *AuthRepository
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
		Grants:    &PaymentGrantRepository{DB: db},
		Labels:    &LabelRepository{DB: db},
		Account:   &AccountRepository{DB: db},
		Auth:      &AuthRepository{DB: db},
		Indexer:   &IndexerRepository{DB: db},
	}
}
