package bootstrap

import (
	"gorm.io/gorm"

	"philaepay/backend/src/model"
)

func Migrate(db *gorm.DB) error {
	if err := db.AutoMigrate(
		&model.User{},
		&model.Transfer{},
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

	// bills.interval_days (0007 §3.3.1): the column's own default fills existing
	// rows, so no separate UPDATE is needed - and nothing here re-runs data.
	if err := db.Exec("ALTER TABLE bills ADD COLUMN IF NOT EXISTS interval_days INTEGER NOT NULL DEFAULT 30").Error; err != nil {
		return err
	}
	if err := db.Exec("DROP INDEX IF EXISTS idx_users_email").Error; err != nil {
		return err
	}
	if err := db.Exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_nonempty ON users (email) WHERE email <> ''").Error; err != nil {
		return err
	}

	// 0009 §3.0: one row per payment, so at most one attestation per digest.
	if err := db.Exec("CREATE UNIQUE INDEX IF NOT EXISTS transfers_digest ON transfers (receipt_digest) WHERE receipt_digest IS NOT NULL").Error; err != nil {
		return err
	}

	if err := db.Exec("ALTER TABLE bills ADD COLUMN IF NOT EXISTS payment_id BIGINT").Error; err != nil {
		return err
	}
	if err := db.Exec("CREATE UNIQUE INDEX IF NOT EXISTS bills_payment ON bills (payment_id) WHERE payment_id IS NOT NULL").Error; err != nil {
		return err
	}

	// 0009: receipts is folded into transfers. Its backfill ran while the table
	// still existed, so what is left is the drop itself; IF EXISTS keeps this a
	// no-op on every later boot.
	if err := db.Exec("DROP TABLE IF EXISTS receipts, receipt_items").Error; err != nil {
		return err
	}

	if err := db.Exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_transfers_log ON transfers (tx_hash, log_index)").Error; err != nil {
		return err
	}

	return nil
}
