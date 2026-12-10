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

	// 0009 §3.0: one row per payment. The attestation columns live on transfers
	// now; backfill them from the old receipts table so the cutover starts from
	// the same numbers the statement had before.
	// The backfill may only run while the old table is still there: on the boot
	// after the drop it is gone, and an unguarded UPDATE would stop the process.
	var hasReceipts bool
	if err := db.Raw("SELECT to_regclass('public.receipts') IS NOT NULL").Scan(&hasReceipts).Error; err != nil {
		return err
	}
	if hasReceipts {
		if err := db.Exec(`UPDATE transfers t SET
		account        = r.account,
		merchant_id    = r.merchant_id,
		category       = r.category,
		items_hash     = r.items_hash,
		issued_at      = r.issued_at,
		decision_hash  = r.decision_hash,
		signer         = r.signer,
		agent_id       = r.agent_id,
		key_hash       = r.key_hash,
		status         = r.status,
		receipt_digest = COALESCE(t.receipt_digest, r.digest),
		kind           = 'payment'
	FROM receipts r
	WHERE lower(t.tx_hash) = lower(r.tx_hash)
	  AND lower(t.to_address) = lower(r.to_address)
	  AND t.amount = r.amount
	  AND t.receipt_digest IS NULL`).Error; err != nil {
			return err
		}
	}

	if err := db.Exec("CREATE UNIQUE INDEX IF NOT EXISTS transfers_digest ON transfers (receipt_digest) WHERE receipt_digest IS NOT NULL").Error; err != nil {
		return err
	}

	if err := db.Exec("ALTER TABLE bills ADD COLUMN IF NOT EXISTS payment_id BIGINT").Error; err != nil {
		return err
	}
	if err := db.Exec("CREATE UNIQUE INDEX IF NOT EXISTS bills_payment ON bills (payment_id) WHERE payment_id IS NOT NULL").Error; err != nil {
		return err
	}

	// 0009: receipts is folded into transfers. The table is gone, not just unused.
	if err := db.Exec("DROP TABLE IF EXISTS receipts, receipt_items").Error; err != nil {
		return err
	}

	if err := db.Exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_transfers_log ON transfers (tx_hash, log_index)").Error; err != nil {
		return err
	}

	return nil
}
