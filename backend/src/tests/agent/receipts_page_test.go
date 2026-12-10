package agent_test

import (
	"context"
	"testing"

	"philaepay/backend/src/model"
	agent "philaepay/backend/src/service/agent"
)

// pageOf builds one page of transfers with increasing chain positions.
func pageOf(start uint64, size int) []model.Transfer {
	page := make([]model.Transfer, 0, size)
	for i := 0; i < size; i++ {
		page = append(page, model.Transfer{BlockNumber: start + uint64(i), LogIndex: uint(i)})
	}
	return page
}

func TestCollectTransfersStopsOnAShortPage(t *testing.T) {
	calls := 0
	fetch := func(afterBlock uint64, afterLog uint, limit int) ([]model.Transfer, error) {
		calls++
		switch calls {
		case 1:
			return pageOf(1, limit), nil
		default:
			return pageOf(1+uint64(limit), 1), nil
		}
	}

	collected, err := agent.ReceiptPager{PageSize: 2, Ceiling: 100}.Collect(context.Background(), fetch)
	if err != nil {
		t.Fatalf("collect: %v", err)
	}
	if len(collected) != 3 {
		t.Fatalf("collected %d rows, want 3", len(collected))
	}
	if calls != 2 {
		t.Fatalf("fetch called %d times, want 2", calls)
	}
}

func TestCollectTransfersStopsAtTheCeiling(t *testing.T) {
	calls := 0
	ceiling := 0
	fetch := func(afterBlock uint64, afterLog uint, limit int) ([]model.Transfer, error) {
		calls++
		return pageOf(uint64(calls)*10, limit), nil
	}

	collected, err := agent.ReceiptPager{PageSize: 2, Ceiling: 4, OnCeiling: func() { ceiling++ }}.Collect(context.Background(), fetch)
	if err != nil {
		t.Fatalf("collect: %v", err)
	}
	if len(collected) != 4 {
		t.Fatalf("collected %d rows, want the 4-row ceiling", len(collected))
	}
	if ceiling != 1 {
		t.Fatalf("ceiling was reported %d times, want once", ceiling)
	}
	if calls != 2 {
		t.Fatalf("fetch called %d times, want 2", calls)
	}
}

func TestCollectTransfersPagesByChainPosition(t *testing.T) {
	var seen []uint64
	fetch := func(afterBlock uint64, afterLog uint, limit int) ([]model.Transfer, error) {
		seen = append(seen, afterBlock)
		if len(seen) == 1 {
			return pageOf(5, limit), nil
		}
		return pageOf(99, 1), nil
	}

	if _, err := (agent.ReceiptPager{PageSize: 2, Ceiling: 100}).Collect(context.Background(), fetch); err != nil {
		t.Fatalf("collect: %v", err)
	}
	if len(seen) != 2 || seen[0] != 0 || seen[1] != 6 {
		t.Fatalf("cursors = %v, want [0 6]", seen)
	}
}
