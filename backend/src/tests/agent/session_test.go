package agent

import (
	"context"
	"fmt"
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

// §3.2: a grant the router would refuse is refused here, before any gas.
func TestGrant_RefusesWhatTheRouterWouldReject(t *testing.T) {
	key := "0x" + strings.Repeat("33", 32)
	future := uint64(time.Now().Add(24 * time.Hour).Unix())

	base := func() agentsvc.GrantInput {
		return agentsvc.GrantInput{
			Key: key, AgentID: key,
			PerPaymentCap: 60_000, DailyCap: 100_000, TotalCap: 300_000,
			CategoryMask: 1 << 1, ExpiresAt: future,
			Nonce: "1", Deadline: future, Merchants: []uint64{4},
		}
	}

	cases := []struct {
		name   string
		mutate func(*agentsvc.GrantInput)
	}{
		{name: "zero per-payment cap", mutate: func(input *agentsvc.GrantInput) { input.PerPaymentCap = 0 }},
		{name: "zero daily cap", mutate: func(input *agentsvc.GrantInput) { input.DailyCap = 0 }},
		{name: "zero total cap", mutate: func(input *agentsvc.GrantInput) { input.TotalCap = 0 }},
		{name: "expired expiry", mutate: func(input *agentsvc.GrantInput) {
			input.ExpiresAt = uint64(time.Now().Add(-time.Minute).Unix())
		}},
		{name: "expired deadline", mutate: func(input *agentsvc.GrantInput) {
			input.Deadline = uint64(time.Now().Add(-time.Minute).Unix())
		}},
		{name: "no merchants", mutate: func(input *agentsvc.GrantInput) { input.Merchants = nil }},
		{name: "no category", mutate: func(input *agentsvc.GrantInput) { input.CategoryMask = 0 }},
	}

	for _, testCase := range cases {
		chain := &fakeChain{}
		service := &agentsvc.SessionService{Chain: chain}

		input := base()
		testCase.mutate(&input)

		if _, err := service.Grant(context.Background(), "0xaccount", input, "0xdead"); err == nil {
			t.Fatalf("%s: Grant accepted the grant", testCase.name)
		}

		if len(chain.granted) != 0 {
			t.Fatalf("%s: Grant submitted a transaction", testCase.name)
		}
	}
}

// §3.2: the signed grant is relayed as it was signed, and the hash comes back.
func TestGrant_RelaysTheSignedGrant(t *testing.T) {
	key := "0x" + strings.Repeat("44", 32)
	expiry := uint64(time.Now().Add(30 * 24 * time.Hour).Unix())

	chain := &fakeChain{}
	service := &agentsvc.SessionService{Chain: chain}

	view, err := service.Grant(context.Background(), "0x1111111111111111111111111111111111111111", agentsvc.GrantInput{
		Key: key, AgentID: key,
		PerPaymentCap: 60_000, DailyCap: 100_000, TotalCap: 300_000,
		CategoryMask: 1 << 1, ExpiresAt: expiry,
		Nonce: "9", Deadline: expiry, Merchants: []uint64{4, 9},
	}, "0xdeadbeef")
	if err != nil {
		t.Fatalf("Grant: %v", err)
	}

	if view.TxHash != "0xfake-grant" {
		t.Fatalf("tx = %q", view.TxHash)
	}

	if len(chain.granted) != 1 {
		t.Fatalf("the chain saw %d grants, want 1", len(chain.granted))
	}

	grant := chain.lastGrant
	if got := fmt.Sprintf("0x%x", grant.Key[:]); got != key {
		t.Fatalf("key = %s, want %s", got, key)
	}

	if len(grant.MerchantIDs) != 2 || grant.MerchantIDs[0].Uint64() != 4 || grant.MerchantIDs[1].Uint64() != 9 {
		t.Fatalf("merchants = %v, want 4 and 9", grant.MerchantIDs)
	}

	if grant.PerPaymentCap.Uint64() != 60_000 || grant.TotalCap.Uint64() != 300_000 {
		t.Fatalf("caps = %s / %s, want the signed ones", grant.PerPaymentCap, grant.TotalCap)
	}

	if string(chain.lastGrantSignature) != "\xde\xad\xbe\xef" {
		t.Fatalf("signature = %x, want the decoded bytes", chain.lastGrantSignature)
	}
}
