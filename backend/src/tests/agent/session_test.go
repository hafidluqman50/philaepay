package agent

import (
	"context"
	"strings"
	"testing"
	"time"

	agentsvc "philaepay/backend/src/service/agent"
)

func TestRevokeRefusesAnExpiredDeadline(t *testing.T) {
	chain := &fakeChain{}
	service := &agentsvc.SessionService{Chain: chain}

	_, err := service.Revoke(context.Background(), "0xaccount", agentsvc.RevokeInput{
		Key:       "0x" + strings.Repeat("11", 32),
		Nonce:     "1",
		Deadline:  uint64(time.Now().Add(-time.Minute).Unix()),
		Signature: "0xdead",
	})
	if err == nil {
		t.Fatalf("Revoke accepted an expired deadline")
	}
	if len(chain.revoked) != 0 {
		t.Fatalf("Revoke submitted a transaction for an expired deadline")
	}
}

func TestRevokeSubmitsTheSignedKey(t *testing.T) {
	chain := &fakeChain{}
	service := &agentsvc.SessionService{Chain: chain}
	key := "0x" + strings.Repeat("22", 32)

	view, err := service.Revoke(context.Background(), "0xaccount", agentsvc.RevokeInput{
		Key:       key,
		Nonce:     "7",
		Deadline:  uint64(time.Now().Add(5 * time.Minute).Unix()),
		Signature: "0xdeadbeef",
	})
	if err != nil {
		t.Fatalf("Revoke: %v", err)
	}
	if view.TxHash != "0xfake-revoke" {
		t.Fatalf("tx = %q", view.TxHash)
	}
	if len(chain.revoked) != 1 || chain.revoked[0] != key {
		t.Fatalf("revoked = %v, want the signed key", chain.revoked)
	}
}
