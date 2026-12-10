package external

import (
	"math/big"
	"reflect"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
)

// §3.2: the grant calldata has the router's own shape — the tuple, the allowlist
// and the signature — and the tuple's merchantIdsHash is keccak256 of the encoded
// allowlist, which is what the router recomputes before it stores the session.
func TestPackSessionGrant_MatchesTheRouterShape(t *testing.T) {
	client := NewClient("", "0xf8db2c7da10482612ebb3f1938a802d3b1e642f8", "", "")

	merchantIDs := []*big.Int{big.NewInt(4), big.NewInt(9)}

	grant := SessionGrant{
		Account:       common.HexToAddress("0x1111111111111111111111111111111111111111"),
		Key:           common.HexToHash("0x" + strings.Repeat("33", 32)),
		AgentID:       common.HexToHash("0x" + strings.Repeat("33", 32)),
		PerPaymentCap: big.NewInt(60_000),
		DailyCap:      big.NewInt(100_000),
		TotalCap:      big.NewInt(300_000),
		CategoryMask:  1 << 1,
		ExpiresAt:     1_800_000_000,
		Nonce:         big.NewInt(1_766_000_000_000),
		Deadline:      1_766_000_600,
		MerchantIDs:   merchantIDs,
	}

	data, err := client.packSessionGrant(grant, []byte{0xde, 0xad})
	if err != nil {
		t.Fatalf("packSessionGrant: %v", err)
	}

	method, found := client.routerABI.Methods["setSessionBySig"]
	if !found {
		t.Fatal("the embedded router ABI has no setSessionBySig")
	}

	if got := common.Bytes2Hex(data[:4]); got != common.Bytes2Hex(method.ID) {
		t.Fatalf("selector = %s, want %s", got, common.Bytes2Hex(method.ID))
	}

	values, err := method.Inputs.Unpack(data[4:])
	if err != nil {
		t.Fatalf("unpack: %v", err)
	}

	if len(values) != 3 {
		t.Fatalf("setSessionBySig decodes %d arguments, want the tuple, the allowlist and the signature", len(values))
	}

	merchants, ok := values[1].([]*big.Int)
	if !ok {
		t.Fatalf("argument 1 is %T, want uint256[]", values[1])
	}

	if len(merchants) != 2 || merchants[0].Int64() != 4 || merchants[1].Int64() != 9 {
		t.Fatalf("merchantIds = %v, want 4 and 9", merchants)
	}

	if signature, ok := values[2].([]byte); !ok || len(signature) != 2 || signature[0] != 0xde {
		t.Fatalf("signature = %v, want the two signed bytes", values[2])
	}

	arrayType, err := abi.NewType("uint256[]", "", nil)
	if err != nil {
		t.Fatalf("uint256[] type: %v", err)
	}

	encoded, err := abi.Arguments{{Type: arrayType}}.Pack(merchantIDs)
	if err != nil {
		t.Fatalf("encode the allowlist: %v", err)
	}

	expected := crypto.Keccak256Hash(encoded)
	if hash := grantHashOf(t, values[0]); hash != expected {
		t.Fatalf("merchantIdsHash = %s, want keccak256(abi.encode(merchantIds)) = %s", hash.Hex(), expected.Hex())
	}
}

// grantHashOf reads merchantIdsHash off the decoded tuple, which the ABI decoder
// returns as an anonymous struct.
func grantHashOf(t *testing.T, value any) common.Hash {
	t.Helper()

	field := reflect.ValueOf(value)
	if field.Kind() == reflect.Pointer {
		field = field.Elem()
	}

	if field.Kind() != reflect.Struct {
		t.Fatalf("the grant tuple decodes to %T, want a struct", value)
	}

	hash := field.FieldByName("MerchantIdsHash")
	if !hash.IsValid() {
		t.Fatalf("the decoded grant tuple has no MerchantIdsHash field")
	}

	if address, ok := hash.Interface().(common.Hash); ok {
		return address
	}

	bytes, ok := hash.Interface().([32]byte)
	if !ok {
		t.Fatalf("MerchantIDsHash decodes to %T, want [32]byte", hash.Interface())
	}

	return common.BytesToHash(bytes[:])
}
