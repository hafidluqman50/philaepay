package repository

import (
	"context"
	"errors"
	"time"

	"gorm.io/gorm"

	"philaepay/backend/src/model"
)

// defaultIntervalDays is the column default: a monthly claim. It is the only
// place a fallback interval is defined, so the model, the migration and the
// advance all agree.
const defaultIntervalDays = 30

type BillRepository struct {
	DB *gorm.DB
}

func (repository *BillRepository) ListByAccount(ctx context.Context, address string) ([]model.Bill, error) {
	var bills []model.Bill
	err := repository.DB.WithContext(ctx).
		Where("account = ?", address).
		Order("next_due asc").
		Find(&bills).Error
	return bills, err
}

// ListDue selects the bills the renewal worker owns: live bills created from a
// payment, due on or before `before`. next_due advances inside PayBill, so a
// paid bill leaves this selection on the next tick (0010 §3.3).
func (repository *BillRepository) ListDue(ctx context.Context, before time.Time, limit int) ([]model.Bill, error) {
	var bills []model.Bill
	err := repository.DB.WithContext(ctx).
		Where("status = ? AND payment_id IS NOT NULL AND next_due <= ?", "active", before.UTC()).
		Order("next_due asc").
		Limit(limit).
		Find(&bills).Error
	return bills, err
}

func (repository *BillRepository) Find(ctx context.Context, id string) (model.Bill, bool, error) {
	var bill model.Bill
	err := repository.DB.WithContext(ctx).Where("id = ?", id).First(&bill).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.Bill{}, false, nil
	}
	if err != nil {
		return model.Bill{}, false, err
	}
	return bill, true, nil
}

func (repository *BillRepository) Create(ctx context.Context, bill model.Bill) error {
	if bill.IntervalDays <= 0 {
		bill.IntervalDays = defaultIntervalDays
	}

	return repository.DB.WithContext(ctx).Create(&bill).Error
}

// FindByMerchant returns the bill this account already tracks for a merchant.
// It is the uniqueness key the accept endpoint is idempotent on: one account
// tracks a merchant once, so a second accept returns this row instead of making
// a second claim on the owner's money.
func (repository *BillRepository) FindByMerchant(ctx context.Context, account string, merchantID uint64) (model.Bill, bool, error) {
	var bill model.Bill

	err := repository.DB.WithContext(ctx).
		Where("account = ? AND merchant_id = ?", account, merchantID).
		Order("next_due asc").
		First(&bill).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.Bill{}, false, nil
	}
	if err != nil {
		return model.Bill{}, false, err
	}

	return bill, true, nil
}

// AdvanceAfterPayment moves the due date on by interval_days and records the
// payment as the last recorded use, in one statement. It is step 14 of
// ExecutorService.PayBill: a recorded payment that left a stale due date behind
// would make the analyzer repeat the same warning every turn and would let the
// executor pay the same bill twice in one cycle.
// nextDueAfter is the only place the renewal date is computed. It is
// idempotent in `at` and monotonic in `current`: applying it twice with the same
// payment time yields the same date, and it never moves a bill backwards. That
// is what makes a retry after a lost response safe, given that the receipt write
// and this update are two statements.
func nextDueAfter(current, at time.Time, intervalDays int) time.Time {
	if intervalDays <= 0 {
		intervalDays = defaultIntervalDays
	}
	candidate := at.UTC().AddDate(0, 0, intervalDays)
	if current.After(candidate) {
		return current.UTC()
	}
	return candidate
}

// AdvanceAfterPayment moves the bill to the next renewal after a payment.
func (repository *BillRepository) AdvanceAfterPayment(ctx context.Context, id string, at time.Time) (model.Bill, bool, error) {
	bill, found, err := repository.Find(ctx, id)
	if err != nil || !found {
		return model.Bill{}, found, err
	}

	due := nextDueAfter(bill.NextDue, at, bill.IntervalDays)
	if err := repository.DB.WithContext(ctx).
		Model(&model.Bill{}).
		Where("id = ?", id).
		Updates(map[string]any{"next_due": due, "last_used_at": at.UTC()}).Error; err != nil {
		return model.Bill{}, true, err
	}

	return repository.Find(ctx, id)
}

func (repository *BillRepository) FindByPayment(ctx context.Context, account string, paymentID uint) (model.Bill, bool, error) {
	var bill model.Bill
	err := repository.DB.WithContext(ctx).
		Where("lower(account) = lower(?) AND payment_id = ?", account, paymentID).
		First(&bill).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return model.Bill{}, false, nil
	}
	if err != nil {
		return model.Bill{}, false, err
	}
	return bill, true, nil
}

func (repository *BillRepository) DeleteByPayment(ctx context.Context, account string, paymentID uint) error {
	return repository.DB.WithContext(ctx).
		Where("lower(account) = lower(?) AND payment_id = ?", account, paymentID).
		Delete(&model.Bill{}).Error
}

func (repository *BillRepository) UpdateFromLabel(ctx context.Context, id string, amount uint64, payTo string, nextDue time.Time, intervalDays int, category uint8) error {
	return repository.DB.WithContext(ctx).Model(&model.Bill{}).Where("id = ?", id).Updates(map[string]any{
		"amount": amount, "pay_to": payTo, "next_due": nextDue,
		"interval_days": intervalDays, "category": category,
	}).Error
}

func (repository *BillRepository) UpdateAutopay(ctx context.Context, id string, enabled bool) error {
	return repository.DB.WithContext(ctx).Model(&model.Bill{}).Where("id = ?", id).Update("autopay", enabled).Error
}

func (repository *BillRepository) UpdateStatus(ctx context.Context, id string, status string) error {
	return repository.DB.WithContext(ctx).Model(&model.Bill{}).Where("id = ?", id).Update("status", status).Error
}

func (repository *BillRepository) ListAll(ctx context.Context) ([]model.Bill, error) {
	var bills []model.Bill
	err := repository.DB.WithContext(ctx).Order("merchant_id asc, id asc").Find(&bills).Error
	return bills, err
}
