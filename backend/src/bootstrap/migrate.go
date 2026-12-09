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
		&model.AddressLabel{},
		&model.Bill{},
		&model.Decision{},
		&model.UserNonce{},
		&model.UserSession{},
		&model.IndexerState{},
		&model.AccountDeployment{},
		&model.PaymentGrant{},
	); err != nil {
		return err
	}

	if err := db.Exec("CREATE INDEX IF NOT EXISTS payment_grants_live ON payment_grants (account, bill_id) WHERE revoked_at IS NULL").Error; err != nil {
		return err
	}

	// bills.interval_days (0007 §3.3.1): a due date that never advances is worse
	// than no due date, so the column carries the advance itself. Migrations in
	// this repo are this function, not a directory, so the column lives here.
	if err := db.Exec("ALTER TABLE bills ADD COLUMN IF NOT EXISTS interval_days INTEGER NOT NULL DEFAULT 30").Error; err != nil {
		return err
	}
	if err := db.Exec("UPDATE bills SET interval_days = 30 WHERE interval_days IS NULL OR interval_days <= 0").Error; err != nil {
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
