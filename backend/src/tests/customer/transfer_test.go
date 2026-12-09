package customer_test

import (
	"context"
	"testing"

	customersvc "philaepay/backend/src/service/customer"
)

func TestLabelRefusesAnUnknownKind(t *testing.T) {
	service := &customersvc.TransferService{}

	if _, err := service.Label(context.Background(), "0xaccount", 1, customersvc.LabelInput{Kind: "subscription"}); err == nil {
		t.Fatalf("Label accepted kind 'subscription'")
	}
}

func TestLabelRefusesAnIntervalOutsideTheRange(t *testing.T) {
	service := &customersvc.TransferService{}

	for _, days := range []int{0, -1, 367} {
		if _, err := service.Label(context.Background(), "0xaccount", 1, customersvc.LabelInput{Kind: "recurring", IntervalDays: days}); err == nil {
			t.Fatalf("Label accepted intervalDays %d", days)
		}
	}
}

func TestOneTimeNeedsNoInterval(t *testing.T) {
	// Validation happens before any repository call, so a one-time label with no
	// interval reaches the store and fails there instead of on validation.
	service := &customersvc.TransferService{}

	defer func() {
		if recover() == nil {
			t.Fatalf("expected the store to be reached for a valid one-time label")
		}
	}()

	_, _ = service.Label(context.Background(), "0xaccount", 1, customersvc.LabelInput{Kind: "one_time"})
}
