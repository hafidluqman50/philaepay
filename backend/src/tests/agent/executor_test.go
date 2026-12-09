package agent

import (
	"context"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/crypto"

	agentcore "philaepay/backend/src/app/core/agent"
	"philaepay/backend/src/model"
	agentsvc "philaepay/backend/src/service/agent"
	"philaepay/backend/src/service/external"
)

const (
	testAccount  = "0x1111111111111111111111111111111111111111"
	testBillID   = "bill-test"
	testMerchant = uint64(1234)
	testPayTo    = "0x2222222222222222222222222222222222222222"
)

// G-12: every refusal returns its own code without signing anything.
func TestPreflight_RefusalCodes(t *testing.T) {
	base := time.Date(2026, 12, 15, 12, 0, 0, 0, time.UTC)
	keyHash := strings.Repeat("ab", 32)

	cases := []struct {
		name    string
		mutate  func(*agentsvc.PreflightInput)
		wantOK  bool
		reasons []string
	}{
		{name: "all checks pass", mutate: func(*agentsvc.PreflightInput) {}, wantOK: true},
		{
			name: "stopped bill",
			mutate: func(input *agentsvc.PreflightInput) { input.Bill.Status = "stopped" },
			reasons: []string{"bill_stopped"},
		},
		{
			name: "inactive session",
			mutate: func(input *agentsvc.PreflightInput) { input.Session.Active = false },
			reasons: []string{"session_inactive"},
		},
		{
			name: "expired session",
			mutate: func(input *agentsvc.PreflightInput) { input.Session.ExpiresAt = base.Add(-time.Hour) },
			reasons: []string{"session_expired"},
		},
		{
			name: "above per payment cap",
			mutate: func(input *agentsvc.PreflightInput) { input.Session.PerPaymentCap = 1_000 },
			reasons: []string{"session_cap"},
		},
		{
			name: "category not allowed",
			mutate: func(input *agentsvc.PreflightInput) { input.Session.CategoryMask = 0 },
			reasons: []string{"category_not_allowed"},
		},
		{
			name: "merchant not allowed",
			mutate: func(input *agentsvc.PreflightInput) { input.Session.Merchants = []string{"9"} },
			reasons: []string{"merchant_not_allowed"},
		},
		{
			name: "daily cap",
			mutate: func(input *agentsvc.PreflightInput) {
				input.Session.Day = uint64(base.Unix() / 86400)
				input.Session.SpentToday = 95_000
				input.Session.DailyCap = 100_000
			},
			reasons: []string{"session_cap"},
		},
		{
			name: "total cap",
			mutate: func(input *agentsvc.PreflightInput) {
				input.Session.SpentTotal = 295_000
				input.Session.TotalCap = 300_000
			},
			reasons: []string{"session_cap"},
		},
		{
			name: "agent key mismatch",
			mutate: func(input *agentsvc.PreflightInput) { input.Session.SessionKey = strings.Repeat("cd", 32) },
			reasons: []string{"agent_key_mismatch"},
		},
		{
			name: "payout moved",
			mutate: func(input *agentsvc.PreflightInput) {
				other := "0x3333333333333333333333333333333333333333"
				input.Payout = other
			},
			reasons: []string{"merchant_not_allowed"},
		},
	}

	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			input := defaultPreflightInput(base, keyHash)
			input.MerchantOK = boolPtr(true)
			input.Payout = testPayTo
			testCase.mutate(&input)

			preflight := agentsvc.EvaluatePreflight(input)

			if preflight.OK != testCase.wantOK {
				t.Fatalf("OK is %v, want %v (reasons %v)", preflight.OK, testCase.wantOK, preflight.Reasons)
			}

			for _, reason := range testCase.reasons {
				if !contains(preflight.Reasons, reason) {
					t.Fatalf("reasons %v do not contain %q", preflight.Reasons, reason)
				}
			}

			if len(preflight.Checks) == 0 {
				t.Fatal("preflight returned no checks")
			}
		})
	}
}

// G-13: an over-cap bill returns session_cap and never calls Relay.
func TestPayBill_OverCapDoesNotRelay(t *testing.T) {
	harness := newHarness(t)
	harness.grants.grant = liveGrant()
	harness.chain.session.PerPaymentCap = 1_000

	_, err := harness.service.PayBill(context.Background(), agentcore.PayBillInput{Account: testAccount, BillID: testBillID})

	if code := appCode(err); code != "session_cap" {
		t.Fatalf("code is %q, want session_cap", code)
	}

	if harness.chain.relays != 0 {
		t.Fatalf("Relay was called %d times, want 0", harness.chain.relays)
	}

	if harness.checkout.calls != 0 {
		t.Fatalf("SubmitRelay was called %d times, want 0", harness.checkout.calls)
	}
}

// G-14: an expired session returns session_expired and never signs.
func TestPayBill_ExpiredSession(t *testing.T) {
	harness := newHarness(t)
	harness.grants.grant = liveGrant()
	harness.chain.session.ExpiresAt = time.Now().UTC().Add(-time.Minute)

	_, err := harness.service.PayBill(context.Background(), agentcore.PayBillInput{Account: testAccount, BillID: testBillID})

	if code := appCode(err); code != "session_expired" {
		t.Fatalf("code is %q, want session_expired", code)
	}

	if harness.chain.relays != 0 {
		t.Fatalf("Relay was called %d times, want 0", harness.chain.relays)
	}
}

// G-15: with no signer the executor refuses with agent_key_missing and HTTP 503.
func TestPayBill_NoSigner(t *testing.T) {
	harness := newHarness(t)
	harness.service.Signer = &agentsvc.UnconfiguredSigner{}
	harness.grants.grant = liveGrant()

	_, err := harness.service.PayBill(context.Background(), agentcore.PayBillInput{Account: testAccount, BillID: testBillID})

	if code := appCode(err); code != "agent_key_missing" {
		t.Fatalf("code is %q, want agent_key_missing", code)
	}

	if status := appStatus(err); status != http.StatusServiceUnavailable {
		t.Fatalf("status is %d, want 503", status)
	}

	if harness.chain.relays != 0 {
		t.Fatalf("Relay was called %d times, want 0", harness.chain.relays)
	}
}

// With no approval and no grant, the payment is refused before any gas.
func TestPayBill_NoConsent(t *testing.T) {
	harness := newHarness(t)

	_, err := harness.service.PayBill(context.Background(), agentcore.PayBillInput{Account: testAccount, BillID: testBillID})

	if code := appCode(err); code != "approval_required" {
		t.Fatalf("code is %q, want approval_required", code)
	}

	if harness.chain.relays != 0 {
		t.Fatalf("Relay was called %d times, want 0", harness.chain.relays)
	}
}

// A forged approval fails verification, so it authorizes nothing.
func TestPayBill_ForgedApprovalRefuses(t *testing.T) {
	harness := newHarness(t)

	approval := &agentcore.Approval{
		Account: testAccount, BillID: testBillID, Amount: 20_000,
		Nonce: "forged", ExpiresAt: time.Now().UTC().Add(time.Hour),
		Signature: forgedSignature(t),
	}

	_, err := harness.service.PayBill(context.Background(), agentcore.PayBillInput{
		Account: testAccount, BillID: testBillID, Approval: approval,
	})

	if code := appCode(err); code != "approval_required" {
		t.Fatalf("code is %q, want approval_required", code)
	}

	if harness.chain.relays != 0 {
		t.Fatalf("Relay was called %d times, want 0", harness.chain.relays)
	}
}

// A valid signature over a different amount fails the amount match.
func TestPayBill_TamperedAmountRefuses(t *testing.T) {
	harness := newHarness(t)

	expiresAt := time.Now().UTC().Add(time.Hour)
	approval := harness.signApproval(t, 999_999, expiresAt, "nonce-tampered")

	_, err := harness.service.PayBill(context.Background(), agentcore.PayBillInput{
		Account: testAccount, BillID: testBillID, Approval: approval,
	})

	if code := appCode(err); code != "approval_required" {
		t.Fatalf("code is %q, want approval_required", code)
	}

	if harness.chain.relays != 0 {
		t.Fatalf("Relay was called %d times, want 0", harness.chain.relays)
	}
}

// An expired approval refuses even with a valid signature.
func TestPayBill_ExpiredApprovalRefuses(t *testing.T) {
	harness := newHarness(t)

	expiresAt := time.Now().UTC().Add(-time.Minute)
	approval := harness.signApproval(t, 20_000, expiresAt, "nonce-expired")

	if _, err := harness.service.Authorize(context.Background(), agentsvc.AuthorizeInput{
		Account: testAccount, BillID: testBillID, Amount: 20_000, Approval: approval,
	}); err != nil {
		t.Fatalf("Authorize: %v", err)
	}

	consent, err := harness.service.Authorize(context.Background(), agentsvc.AuthorizeInput{
		Account: testAccount, BillID: testBillID, Amount: 20_000, Approval: approval,
	})
	if err != nil {
		t.Fatalf("Authorize: %v", err)
	}

	if consent.Granted {
		t.Fatal("an expired approval granted consent")
	}
}

// A nonce that was already consumed refuses, so a replay is not a payment.
func TestAuthorize_ReplayedApprovalRefuses(t *testing.T) {
	harness := newHarness(t)

	expiresAt := time.Now().UTC().Add(time.Hour)
	approval := harness.signApproval(t, 20_000, expiresAt, "nonce-replay")

	first, err := harness.service.Authorize(context.Background(), agentsvc.AuthorizeInput{
		Account: testAccount, BillID: testBillID, Amount: 20_000, Approval: approval,
	})
	if err != nil {
		t.Fatalf("first Authorize: %v", err)
	}

	if !first.Granted || first.Source != "turn" {
		t.Fatalf("a valid approval gave %+v, want Source turn", first)
	}

	second, err := harness.service.Authorize(context.Background(), agentsvc.AuthorizeInput{
		Account: testAccount, BillID: testBillID, Amount: 20_000, Approval: approval,
	})
	if err != nil {
		t.Fatalf("second Authorize: %v", err)
	}

	if second.Granted {
		t.Fatal("a replayed approval granted consent a second time")
	}
}

// A revoked grant refuses immediately.
func TestAuthorize_RevokedGrantRefuses(t *testing.T) {
	harness := newHarness(t)
	harness.grants.grant = liveGrant()

	live, err := harness.service.Authorize(context.Background(), agentsvc.AuthorizeInput{
		Account: testAccount, BillID: testBillID, Amount: 20_000,
	})
	if err != nil {
		t.Fatalf("Authorize: %v", err)
	}

	if !live.Granted || live.Source != "grant" {
		t.Fatalf("a live grant gave %+v, want Source grant", live)
	}

	harness.grants.grant = nil

	revoked, err := harness.service.Authorize(context.Background(), agentsvc.AuthorizeInput{
		Account: testAccount, BillID: testBillID, Amount: 20_000,
	})
	if err != nil {
		t.Fatalf("Authorize after revoke: %v", err)
	}

	if revoked.Granted {
		t.Fatal("a revoked grant authorized a payment")
	}
}

// A grant whose cap is below the amount refuses.
func TestAuthorize_GrantCapRefuses(t *testing.T) {
	harness := newHarness(t)
	harness.grants.grant = liveGrant()
	harness.grants.grant.Cap = 10_000

	consent, err := harness.service.Authorize(context.Background(), agentsvc.AuthorizeInput{
		Account: testAccount, BillID: testBillID, Amount: 20_000,
	})
	if err != nil {
		t.Fatalf("Authorize: %v", err)
	}

	if consent.Granted {
		t.Fatal("a grant with a lower cap authorized a larger payment")
	}
}

// G-16: the success path relays exactly once, with signer == PK_HASH and an
// abi.encode(bytes, bytes) payload.
func TestPayBill_RelaysOnceWithEncodedSignature(t *testing.T) {
	harness := newHarness(t)
	harness.grants.grant = liveGrant()

	result, err := harness.service.PayBill(context.Background(), agentcore.PayBillInput{Account: testAccount, BillID: testBillID})
	if err != nil {
		t.Fatalf("PayBill: %v", err)
	}

	if harness.checkout.calls != 1 {
		t.Fatalf("SubmitRelay was called %d times, want 1", harness.checkout.calls)
	}

	if result.TxHash == "" {
		t.Fatal("PayBill returned no transaction hash")
	}

	relayed := harness.checkout.last

	if relayed.Signer != harness.keyHash {
		t.Fatalf("signer is %s, want %s", relayed.Signer, harness.keyHash)
	}

	publicKey, signature, err := agentsvc.DecodeMLDSASignature(relayed.Signature)
	if err != nil {
		t.Fatalf("DecodeMLDSASignature: %v", err)
	}

	if len(publicKey) == 0 || len(signature) == 0 {
		t.Fatal("the signature payload is not abi.encode(bytes, bytes)")
	}

	if crypto.Keccak256Hash(publicKey).Hex() != harness.keyHash {
		t.Fatal("keccak256(publicKey) is not the session key")
	}

	if relayed.DecisionHash == "" || relayed.DecisionHash == "0x"+strings.Repeat("0", 64) {
		t.Fatalf("decisionHash is %q, want a non-zero hash", relayed.DecisionHash)
	}

	if relayed.Amount != 20_000 {
		t.Fatalf("relayed amount is %d, want 20000", relayed.Amount)
	}
}

// The same turn with a valid in-turn approval also relays, which is the UI path.
func TestPayBill_ApprovalPathRelays(t *testing.T) {
	harness := newHarness(t)

	approval := harness.signApproval(t, 20_000, time.Now().UTC().Add(time.Hour), "nonce-ui")

	if _, err := harness.service.PayBill(context.Background(), agentcore.PayBillInput{
		Account: testAccount, BillID: testBillID, Approval: approval,
	}); err != nil {
		t.Fatalf("PayBill: %v", err)
	}

	if harness.checkout.calls != 1 {
		t.Fatalf("SubmitRelay was called %d times, want 1", harness.checkout.calls)
	}
}

// A grant cannot be created without an owner-signed approval.
func TestCreateGrant_RequiresApproval(t *testing.T) {
	harness := newHarness(t)

	_, err := harness.service.CreateGrant(context.Background(), agentsvc.PaymentGrantInput{
		Account: testAccount, BillID: testBillID, Cap: 20_000, ExpiresAt: time.Now().UTC().Add(time.Hour),
	})

	if code := appCode(err); code != "approval_required" {
		t.Fatalf("code is %q, want approval_required", code)
	}
}

// A grant created with a valid approval over {account, billId, cap, expiresAt}
// then authorizes the model's path.
func TestCreateGrant_ValidApprovalThenAuthorizes(t *testing.T) {
	harness := newHarness(t)
	expiresAt := time.Now().UTC().Add(24 * time.Hour).Truncate(time.Second)

	approval := harness.signApproval(t, 20_000, expiresAt, "nonce-grant")

	grant, err := harness.service.CreateGrant(context.Background(), agentsvc.PaymentGrantInput{
		Account: testAccount, BillID: testBillID, Cap: 20_000, ExpiresAt: expiresAt, Approval: approval,
	})
	if err != nil {
		t.Fatalf("CreateGrant: %v", err)
	}

	if grant.ID == 0 {
		t.Fatal("the created grant has no id")
	}

	consent, err := harness.service.Authorize(context.Background(), agentsvc.AuthorizeInput{
		Account: testAccount, BillID: testBillID, Amount: 20_000,
	})
	if err != nil {
		t.Fatalf("Authorize: %v", err)
	}

	if !consent.Granted || consent.Source != "grant" {
		t.Fatalf("the created grant gave %+v, want Source grant", consent)
	}
}

// G-17: tool separation. The supervisor has no payer and the executor has no
// router reader or writer.
func TestRoles_ToolSeparation(t *testing.T) {
	// The tool slices are built from a nil-safe port, so no chain is needed here.
	supervisorTools, err := agentsvc.SupervisorTools(nil)
	if err != nil {
		t.Fatalf("SupervisorTools: %v", err)
	}

	analyzerTools, err := agentsvc.AnalyzerTools(nil, nil, nil)
	if err != nil {
		t.Fatalf("AnalyzerTools: %v", err)
	}

	executorTools, err := agentsvc.ExecutorTools(nil)
	if err != nil {
		t.Fatalf("ExecutorTools: %v", err)
	}

	assertNames(t, "supervisor", supervisorTools, []string{"route", "ask_user", "get_account_summary"})
	assertNames(t, "analyzer", analyzerTools, []string{
		"get_transfers", "get_receipts", "get_bills", "get_session", "detect_subscriptions", "persist_finding",
	})
	assertNames(t, "executor", executorTools, []string{"preflight_payment", "submit_bill_payment"})

	for _, forbidden := range []string{"preflight_payment", "submit_bill_payment", "submit_trade"} {
		if hasTool(supervisorTools, forbidden) {
			t.Fatalf("the supervisor has a money tool: %s", forbidden)
		}
	}

	if hasTool(executorTools, "persist_finding") {
		t.Fatal("the executor can write findings")
	}

	if hasTool(executorTools, "get_receipts") {
		t.Fatal("the executor can read receipts: its only data is preflight_payment")
	}
}

func defaultPreflightInput(now time.Time, keyHash string) agentsvc.PreflightInput {
	return agentsvc.PreflightInput{
		Bill: model.Bill{
			ID: testBillID, Account: testAccount, MerchantID: testMerchant, Name: "Any merchant",
			Amount: 20_000, PayTo: testPayTo, Category: 1, Status: "active",
		},
		Amount: 20_000,
		Session: external.Session{
			Active: true, PerPaymentCap: 60_000, DailyCap: 100_000, TotalCap: 300_000,
			SpentTotal: 85_000, SpentToday: 0, Day: uint64(now.Unix() / 86400),
			CategoryMask: 1 << 1, ExpiresAt: now.Add(30 * 24 * time.Hour),
			SessionKey: keyHash, Merchants: []string{"1234"},
		},
		KeyHash: keyHash, DecisionID: 7, Now: now,
	}
}

// forgedSignature is a well-formed abi.encode(bytes, bytes) payload that no key
// produced, which is exactly what a forged approval looks like.
func forgedSignature(t *testing.T) string {
	t.Helper()

	encoded, err := agentsvc.EncodeMLDSASignature([]byte("not-a-key"), []byte("not-a-signature"))
	if err != nil {
		t.Fatalf("EncodeMLDSASignature: %v", err)
	}

	return encoded
}

func liveGrant() *model.PaymentGrant {
	return &model.PaymentGrant{
		ID: 1, Account: testAccount, BillID: testBillID, Cap: 20_000,
		ExpiresAt: time.Now().UTC().Add(24 * time.Hour), CreatedAt: time.Now().UTC(),
	}
}

func boolPtr(value bool) *bool {
	return &value
}

func contains(values []string, wanted string) bool {
	for _, value := range values {
		if value == wanted {
			return true
		}
	}

	return false
}

func hasTool(tools []toolBase, name string) bool {
	for _, registered := range tools {
		info, err := registered.Info(context.Background())
		if err != nil || info == nil {
			continue
		}

		if info.Name == name {
			return true
		}
	}

	return false
}

func assertNames(t *testing.T, role string, tools []toolBase, want []string) {
	t.Helper()

	if len(tools) != len(want) {
		t.Fatalf("%s has %d tools, want %d", role, len(tools), len(want))
	}

	for _, name := range want {
		if !hasTool(tools, name) {
			t.Fatalf("%s is missing the %s tool", role, name)
		}
	}
}

