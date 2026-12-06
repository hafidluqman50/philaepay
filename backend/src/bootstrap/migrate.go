package bootstrap

import (
	"gorm.io/gorm"

	"philaepay/backend/src/model"
)

func Migrate(db *gorm.DB) error {
	if err := db.AutoMigrate(
		&model.User{},
		&model.Transfer{},
		&model.Receipt{},
		&model.ReceiptItem{},
		&model.AddressLabel{},
		&model.Bill{},
		&model.Decision{},
		&model.UserNonce{},
		&model.UserSession{},
		&model.EmailCode{},
		&model.FaucetClaim{},
		&model.IndexerState{},
	); err != nil {
		return err
	}

	if err := db.Exec("DROP INDEX IF EXISTS idx_users_email").Error; err != nil {
		return err
	}
	if err := db.Exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_nonempty ON users (email) WHERE email <> ''").Error; err != nil {
		return err
	}
	if err := db.Exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_transfers_log ON transfers (tx_hash, log_index)").Error; err != nil {
		return err
	}

	return nil
}
