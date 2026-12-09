package agent

import (
	"context"
	"crypto/mldsa"
	"encoding/hex"
	"strings"
	"testing"
	"time"

	"github.com/cloudwego/eino/schema"
	"github.com/ethereum/go-ethereum/crypto"

	"philaepay/backend/src/config"
	"philaepay/backend/src/model"
	agentsvc "philaepay/backend/src/service/agent"
)

// G-1: an ML-DSA-65 signer round-trips: sign a digest, verify it with the stdlib.
func TestMLDSAAgentSigner_RoundTrip(t *testing.T) {
	seed := strings.Repeat("11", 32)

	signer, err := agentsvc.NewAgentSigner(seed, "")
	if err != nil {
		t.Fatalf("NewAgentSigner: %v", err)
	}

	digest := crypto.Keccak256([]byte("payment digest"))

	signature, err := signer.Sign(context.Background(), digest)
	if err != nil {
		t.Fatalf("Sign: %v", err)
	}

	publicKey, err := signer.PublicKey(context.Background())
	if err != nil {
		t.Fatalf("PublicKey: %v", err)
	}

	if len(publicKey) != mldsa.MLDSA65PublicKeySize {
		t.Fatalf("public key is %d bytes, want %d", len(publicKey), mldsa.MLDSA65PublicKeySize)
	}

	parsed, err := mldsa.NewPublicKey(mldsa.MLDSA65(), publicKey)
	if err != nil {
		t.Fatalf("NewPublicKey: %v", err)
	}

	if err := mldsa.Verify(parsed, digest, signature, nil); err != nil {
		t.Fatalf("Verify: %v", err)
	}
}

// G-2: the encoded signature decodes as abi.decode(..., (bytes, bytes)) and
// keccak256(publicKey) equals KeyHash.
func TestEncodeMLDSASignature_AbiShape(t *testing.T) {
	signer, err := agentsvc.NewAgentSigner(strings.Repeat("22", 32), "")
	if err != nil {
		t.Fatalf("NewAgentSigner: %v", err)
	}

	digest := crypto.Keccak256([]byte("shape"))

	signature, err := signer.Sign(context.Background(), digest)
	if err != nil {
		t.Fatalf("Sign: %v", err)
	}

	publicKey, err := signer.PublicKey(context.Background())
	if err != nil {
		t.Fatalf("PublicKey: %v", err)
	}

	encoded, err := agentsvc.EncodeMLDSASignature(publicKey, signature)
	if err != nil {
		t.Fatalf("EncodeMLDSASignature: %v", err)
	}

	decodedKey, decodedSignature, err := agentsvc.DecodeMLDSASignature(encoded)
	if err != nil {
		t.Fatalf("DecodeMLDSASignature: %v", err)
	}

	if hex.EncodeToString(decodedKey) != hex.EncodeToString(publicKey) {
		t.Fatal("the public key did not survive the abi round trip")
	}

	if hex.EncodeToString(decodedSignature) != hex.EncodeToString(signature) {
		t.Fatal("the signature did not survive the abi round trip")
	}

	keyHash, err := signer.KeyHash(context.Background())
	if err != nil {
		t.Fatalf("KeyHash: %v", err)
	}

	if keyHash != crypto.Keccak256Hash(publicKey).Hex() {
		t.Fatalf("KeyHash is %s, want keccak256(publicKey)", keyHash)
	}
}

// G-3: the unconfigured signer refuses with agent_key_missing and never a signature.
func TestUnconfiguredSigner_Refuses(t *testing.T) {
	signer, err := agentsvc.NewAgentSigner("", "")
	if err != nil {
		t.Fatalf("NewAgentSigner: %v", err)
	}

	if _, ok := signer.(*agentsvc.UnconfiguredSigner); !ok {
		t.Fatalf("an empty seed returned %T, want *agentsvc.UnconfiguredSigner", signer)
	}

	signature, err := signer.Sign(context.Background(), crypto.Keccak256([]byte("x")))
	if err == nil {
		t.Fatal("Sign returned no error")
	}

	if signature != nil {
		t.Fatal("Sign returned bytes for an unconfigured signer")
	}

	if code := appCode(err); code != "agent_key_missing" {
		t.Fatalf("code is %q, want agent_key_missing", code)
	}

	if _, err := signer.KeyHash(context.Background()); appCode(err) != "agent_key_missing" {
		t.Fatal("KeyHash did not refuse with agent_key_missing")
	}

	if _, err := signer.PublicKey(context.Background()); appCode(err) != "agent_key_missing" {
		t.Fatal("PublicKey did not refuse with agent_key_missing")
	}
}

// The seed may be base64 as well as hex.
func TestNewAgentSigner_Base64Seed(t *testing.T) {
	raw := make([]byte, mldsa.PrivateKeySize)
	for index := range raw {
		raw[index] = byte(index + 1)
	}

	signer, err := agentsvc.NewAgentSigner(base64Of(raw), "")
	if err != nil {
		t.Fatalf("NewAgentSigner: %v", err)
	}

	if _, ok := signer.(*agentsvc.MLDSAAgentSigner); !ok {
		t.Fatalf("a base64 seed returned %T, want *agentsvc.MLDSAAgentSigner", signer)
	}
}

// A hash that does not match the seed is a boot error, not a silent mismatch.
func TestNewAgentSigner_RejectsMismatchedHash(t *testing.T) {
	if _, err := agentsvc.NewAgentSigner(strings.Repeat("33", 32), "0x"+strings.Repeat("00", 32)); err == nil {
		t.Fatal("a mismatched AGENT_PK_HASH was accepted")
	}
}

// G-4 to G-11: detection over real rows, with no fixture dependency.
func TestDetect_FindsMonthlyPattern(t *testing.T) {
	now := time.Date(2026, 12, 15, 0, 0, 0, 0, time.UTC)
	receipts := monthlyReceipts(42, 20_000, now, 3)

	candidates := agentsvc.DetectCandidates(receipts, nil, nil, agentsvc.DetectInput{Now: now})

	if len(candidates) != 1 {
		t.Fatalf("got %d candidates, want 1", len(candidates))
	}

	if candidates[0].IntervalDays != 30 {
		t.Fatalf("interval is %d days, want 30", candidates[0].IntervalDays)
	}

	if candidates[0].Existing {
		t.Fatal("a candidate with no bill was reported as existing")
	}
}

func TestDetect_RejectsIrregularGaps(t *testing.T) {
	now := time.Date(2026, 12, 15, 0, 0, 0, 0, time.UTC)
	receipts := []model.Receipt{
		verifiedReceipt(7, 10_000, now.AddDate(0, 0, -95)),
		verifiedReceipt(7, 10_000, now.AddDate(0, 0, -60)),
		verifiedReceipt(7, 10_000, now.AddDate(0, 0, -5)),
	}

	if candidates := agentsvc.DetectCandidates(receipts, nil, nil, agentsvc.DetectInput{Now: now}); len(candidates) != 0 {
		t.Fatalf("irregular gaps produced %d candidates, want 0", len(candidates))
	}
}

func TestDetect_NeedsTwoReceipts(t *testing.T) {
	now := time.Date(2026, 12, 15, 0, 0, 0, 0, time.UTC)
	receipts := monthlyReceipts(9, 10_000, now, 1)

	if candidates := agentsvc.DetectCandidates(receipts, nil, nil, agentsvc.DetectInput{Now: now}); len(candidates) != 0 {
		t.Fatalf("one receipt produced %d candidates, want 0", len(candidates))
	}
}

func TestDetect_IgnoresUnverified(t *testing.T) {
	now := time.Date(2026, 12, 15, 0, 0, 0, 0, time.UTC)
	receipts := monthlyReceipts(11, 10_000, now, 3)

	for index := range receipts {
		receipts[index].Status = "unverified"
	}

	if candidates := agentsvc.DetectCandidates(receipts, nil, nil, agentsvc.DetectInput{Now: now}); len(candidates) != 0 {
		t.Fatalf("unverified receipts produced %d candidates, want 0", len(candidates))
	}
}

func TestDetect_AttachesExistingBill(t *testing.T) {
	now := time.Date(2026, 12, 15, 0, 0, 0, 0, time.UTC)
	receipts := monthlyReceipts(5, 10_000, now, 3)
	bills := []model.Bill{{ID: "bill-1", MerchantID: 5, Name: "Anything at all", Status: "active", Amount: 10_000}}

	candidates := agentsvc.DetectCandidates(receipts, bills, nil, agentsvc.DetectInput{Now: now})

	if len(candidates) != 1 {
		t.Fatalf("got %d candidates, want 1", len(candidates))
	}

	if !candidates[0].Existing || candidates[0].BillID != "bill-1" {
		t.Fatalf("candidate did not attach the bill: %+v", candidates[0])
	}
}

// G-11: detection works for an arbitrary merchant id and name, with no fixture.
func TestDetect_NoFixtureDependency(t *testing.T) {
	now := time.Date(2026, 12, 15, 0, 0, 0, 0, time.UTC)
	receipts := monthlyReceipts(987_654, 333_000, now, 4)

	candidates := agentsvc.DetectCandidates(receipts, nil, map[uint64]string{987_654: "Nothing Like The Demo"}, agentsvc.DetectInput{Now: now})

	if len(candidates) != 1 {
		t.Fatalf("got %d candidates, want 1", len(candidates))
	}

	if candidates[0].MerchantID != 987_654 || candidates[0].Name != "Nothing Like The Demo" {
		t.Fatalf("candidate is %+v", candidates[0])
	}
}

func monthlyReceipts(merchantID uint64, amount uint64, now time.Time, count int) []model.Receipt {
	receipts := make([]model.Receipt, 0, count)
	for index := 0; index < count; index++ {
		receipts = append(receipts, verifiedReceipt(merchantID, amount, now.AddDate(0, 0, -30*(count-1-index))))
	}

	return receipts
}

func verifiedReceipt(merchantID uint64, amount uint64, at time.Time) model.Receipt {
	return model.Receipt{
		Digest:     "0x" + hex.EncodeToString([]byte{byte(merchantID), byte(at.Day())}),
		MerchantID: merchantID, Amount: amount, BlockTime: at, Status: "verified",
	}
}


// Live model check: the only correct answer to the question needs a tool call.
func TestChatModel_ToolCalling(t *testing.T) {
	loadBackendEnv(t)

	cfg := config.Load().AgentConfig()

	if cfg.APIKey == "" {
		t.Skip("OPENAI_API_KEY is empty: skipping the live model check")
	}

	ctx, cancel := context.WithTimeout(context.Background(), cfg.Timeout)
	defer cancel()

	chatModel, err := agentsvc.NewChatModel(ctx, cfg)
	if err != nil {
		t.Fatalf("NewChatModel: %v", err)
	}

	summary := staticSummary{}

	tools, err := agentsvc.SupervisorTools(summary)
	if err != nil {
		t.Fatalf("SupervisorTools: %v", err)
	}

	infos := make([]*schema.ToolInfo, 0, len(tools))
	for _, registered := range tools {
		info, err := registered.Info(ctx)
		if err != nil {
			t.Fatalf("tool info: %v", err)
		}

		infos = append(infos, info)
	}

	toolModel, err := chatModel.WithTools(infos)
	if err != nil {
		t.Fatalf("WithTools: %v", err)
	}

	messages := []*schema.Message{
		schema.SystemMessage("You are a test harness. You must call a tool. Never answer in text."),
		schema.UserMessage("Call the get_account_summary tool right now and nothing else."),
	}

	response, err := toolModel.Generate(ctx, messages)
	if err != nil {
		t.Fatalf("Generate: %v", err)
	}

	if len(response.ToolCalls) == 0 {
		t.Fatalf("the model returned no tool calls: %q", response.Content)
	}

	t.Logf("model chose tool %q", response.ToolCalls[0].Function.Name)
}

func base64Of(raw []byte) string {
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

	var builder strings.Builder
	for index := 0; index < len(raw); index += 3 {
		var chunk [3]byte
		remaining := len(raw) - index
		if remaining > 3 {
			remaining = 3
		}

		copy(chunk[:], raw[index:index+remaining])

		value := uint(chunk[0])<<16 | uint(chunk[1])<<8 | uint(chunk[2])

		builder.WriteByte(alphabet[(value>>18)&63])
		builder.WriteByte(alphabet[(value>>12)&63])

		if remaining > 1 {
			builder.WriteByte(alphabet[(value>>6)&63])
		} else {
			builder.WriteByte('=')
		}

		if remaining > 2 {
			builder.WriteByte(alphabet[value&63])
		} else {
			builder.WriteByte('=')
		}
	}

	return builder.String()
}
