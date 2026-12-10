package external_test

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ethereum/go-ethereum/common"

	agentsvc "philaepay/backend/src/service/agent"
	"philaepay/backend/src/service/external"
)

// §3.1: the chain reads sessions(account, key) with the key it was constructed
// with, and bootstrap constructs it with Signer.KeyHash(). This test drives the
// real client against an RPC that records the eth_call, so a session key that is
// not the signer's hash cannot pass unnoticed.
func TestSession_AsksForTheSignerKeyHash(t *testing.T) {
	var captured []string

	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		var call struct {
			ID     json.RawMessage   `json:"id"`
			Method string            `json:"method"`
			Params []json.RawMessage `json:"params"`
		}
		_ = json.NewDecoder(request.Body).Decode(&call)

		if call.Method == "eth_call" && len(call.Params) > 0 {
			var argument struct {
				Data  string `json:"data"`
				Input string `json:"input"`
			}
			_ = json.Unmarshal(call.Params[0], &argument)
			if argument.Input == "" {
				argument.Input = argument.Data
			}
			captured = append(captured, argument.Input)
		}

		// An empty session tuple: the decode only has to succeed for the read to
		// return, the calldata is what this test is about.
		_ = json.NewEncoder(writer).Encode(map[string]any{
			"jsonrpc": "2.0", "id": call.ID, "result": "0x" + strings.Repeat("00", 11*32),
		})
	}))
	defer server.Close()

	signer, err := agentsvc.NewAgentSigner(strings.Repeat("44", 32), "")
	if err != nil {
		t.Fatalf("agent signer: %v", err)
	}

	keyHash, err := signer.KeyHash(context.Background())
	if err != nil {
		t.Fatalf("key hash: %v", err)
	}

	client := external.NewClient(server.URL, "0xf8db2c7da10482612ebb3f1938a802d3b1e642f8",
		"0x456569838f1d43009A91ebA4263147Afd7233483", keyHash)

	if _, err := client.Session(context.Background(), "0x1111111111111111111111111111111111111111"); err != nil {
		t.Fatalf("Session: %v", err)
	}

	if len(captured) != 1 {
		t.Fatalf("the client made %d eth_call requests, want 1", len(captured))
	}

	data, err := hex.DecodeString(strings.TrimPrefix(captured[0], "0x"))
	if err != nil {
		t.Fatalf("calldata: %v", err)
	}

	if len(data) < 4+64 {
		t.Fatalf("calldata is %d bytes, want a selector and two words", len(data))
	}

	asked := common.BytesToHash(data[4+32 : 4+64]).Hex()
	if !strings.EqualFold(asked, keyHash) {
		t.Fatalf("sessions() was keyed by %s, want the signer's hash %s", asked, keyHash)
	}

	// An unconfigured signer yields no key, and the read refuses instead of asking
	// the router for a session nobody can sign for.
	unconfigured, err := agentsvc.NewAgentSigner("", "")
	if err != nil {
		t.Fatalf("unconfigured signer: %v", err)
	}

	emptyKey, _ := unconfigured.KeyHash(context.Background())
	if emptyKey != "" {
		t.Fatalf("the unconfigured signer returned key %q, want empty", emptyKey)
	}
}
