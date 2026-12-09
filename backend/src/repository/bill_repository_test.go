package repository

import (
	"testing"
	"time"
)

func TestNextDueAfterIsIdempotentAndMonotonic(t *testing.T) {
	paidAt := time.Date(2026, 12, 8, 22, 28, 0, 0, time.UTC)
	due := time.Date(2026, 12, 10, 0, 0, 0, 0, time.UTC)

	first := nextDueAfter(due, paidAt, 30)
	if want := time.Date(2027, 1, 7, 22, 28, 0, 0, time.UTC); !first.Equal(want) {
		t.Fatalf("first advance = %s, want %s", first, want)
	}

	second := nextDueAfter(first, paidAt, 30)
	if !second.Equal(first) {
		t.Fatalf("applying the same payment time twice moved the due date: %s -> %s", first, second)
	}

	if got := nextDueAfter(due, paidAt, 0); !got.Equal(time.Date(2027, 1, 7, 22, 28, 0, 0, time.UTC)) {
		t.Fatalf("zero interval should fall back to the default 30 days, got %s", got)
	}

	ahead := time.Date(2027, 3, 1, 0, 0, 0, 0, time.UTC)
	if got := nextDueAfter(ahead, paidAt, 30); !got.Equal(ahead) {
		t.Fatalf("a bill already scheduled ahead was moved backwards: %s -> %s", ahead, got)
	}
}
