package external_test

import (
	"encoding/hex"
	"math/big"
	"strings"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"

	"philaepay/backend/src/service/external"
)

// G-18: the decode reads spentToday, day, agentId and categoryMask from the
// router's own tuple layout (PhilaePayRouter.sol:68-80).
func TestDecodeSession_AgentFields(t *testing.T) {
	agentID := common.HexToHash("0x" + strings.Repeat("7a", 32))

	encoded := encodeSessionTuple(t, sessionTuple{
		agentID: agentID, perPaymentCap: 60_000, dailyCap: 100_000, totalCap: 300_000,
		spentTotal: 85_000, categoryMask: 0b1010, expiresAt: 1_800_000_000,
		day: 20_655, spentToday: 7_500, active: true, merchants: []uint64{4, 9},
	})

	session, err := external.DecodeSession("0x"+hex.EncodeToString(encoded), "0x"+strings.Repeat("ab", 32))
	if err != nil {
		t.Fatalf("decodeSession: %v", err)
	}

	if session.AgentID != agentID.Hex() {
		t.Fatalf("agentId is %s, want %s", session.AgentID, agentID.Hex())
	}

	if session.SpentToday != 7_500 {
		t.Fatalf("spentToday is %d, want 7500", session.SpentToday)
	}

	if session.Day != 20_655 {
		t.Fatalf("day is %d, want 20655", session.Day)
	}

	if session.CategoryMask != 0b1010 {
		t.Fatalf("categoryMask is %d, want 10", session.CategoryMask)
	}

	if !session.Active || session.PerPaymentCap != 60_000 || session.DailyCap != 100_000 {
		t.Fatalf("the rest of the tuple decoded wrong: %+v", session)
	}

	if session.ExpiresAt != time.Unix(1_800_000_000, 0).UTC() {
		t.Fatalf("expiresAt is %v", session.ExpiresAt)
	}

	if len(session.Merchants) != 2 || session.Merchants[0] != "4" || session.Merchants[1] != "9" {
		t.Fatalf("merchants are %v", session.Merchants)
	}
}

// SpentTodayMatches guards the daily counter: a stale day must not be trusted.
func TestSession_SpentTodayMatches(t *testing.T) {
	now := time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)
	day := uint64(now.Unix() / 86400)

	if !(external.Session{Day: day}).SpentTodayMatches(now) {
		t.Fatal("the same UTC day did not match")
	}

	if (external.Session{Day: day - 1}).SpentTodayMatches(now) {
		t.Fatal("yesterday's counter matched today")
	}
}

type sessionTuple struct {
	agentID       common.Hash
	perPaymentCap uint64
	dailyCap      uint64
	totalCap      uint64
	spentTotal    uint64
	categoryMask  uint32
	expiresAt     uint64
	day           uint64
	spentToday    uint64
	active        bool
	merchants     []uint64
}

// encodeSessionTuple writes the ABI encoding of PhilaePayRouter.Session: one
// dynamic tuple, words in declaration order, the merchant array at word 10.
func encodeSessionTuple(t *testing.T, tuple sessionTuple) []byte {
	t.Helper()

	word := func(value *big.Int) []byte {
		out := make([]byte, 32)
		value.FillBytes(out)

		return out
	}

	active := uint64(0)
	if tuple.active {
		active = 1
	}

	head := make([]byte, 0, 11*32)
	head = append(head, tuple.agentID.Bytes()...)
	head = append(head, word(new(big.Int).SetUint64(tuple.perPaymentCap))...)
	head = append(head, word(new(big.Int).SetUint64(tuple.dailyCap))...)
	head = append(head, word(new(big.Int).SetUint64(tuple.totalCap))...)
	head = append(head, word(new(big.Int).SetUint64(tuple.spentTotal))...)
	head = append(head, word(new(big.Int).SetUint64(uint64(tuple.categoryMask)))...)
	head = append(head, word(new(big.Int).SetUint64(tuple.expiresAt))...)
	head = append(head, word(new(big.Int).SetUint64(tuple.day))...)
	head = append(head, word(new(big.Int).SetUint64(tuple.spentToday))...)
	head = append(head, word(new(big.Int).SetUint64(active))...)
	head = append(head, word(big.NewInt(int64(len(head)+32)))...)

	tail := make([]byte, 0, 32+len(tuple.merchants)*32)
	tail = append(tail, word(new(big.Int).SetUint64(uint64(len(tuple.merchants))))...)

	for _, merchant := range tuple.merchants {
		tail = append(tail, word(new(big.Int).SetUint64(merchant))...)
	}

	// The top level carries the offset to the tuple as its first word.
	encoded := append(word(big.NewInt(32)), append(head, tail...)...)

	return encoded
}
