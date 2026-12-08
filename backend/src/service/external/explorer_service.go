package external

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/common"
)

// The deployed account must be readable on the explorer, not only on chain.
// The explorer wants the exact source and compiler settings, so both are pinned
// here next to the bytecode they describe.
//
//go:embed source/PhilaeAccount.sol
var accountSource string

const (
	accountContractPath = "src/accounts/PhilaeAccount.sol"
	accountContractName = accountContractPath + ":PhilaeAccount"
	accountCompiler     = "v0.8.24+commit.e11b9ed9"
	accountLicense      = "3" // MIT
)

type Explorer struct {
	baseURL string
	client  *http.Client
}

func NewExplorer() *Explorer {
	base := strings.TrimSuffix(envOr("EXPLORER_URL", "https://explorer-test.qday.info"), "/")

	return &Explorer{
		baseURL: base,
		client:  &http.Client{Timeout: 60 * time.Second},
	}
}

func (explorer *Explorer) Configured() bool {
	return explorer != nil && explorer.baseURL != ""
}

// VerifyAccount publishes the source for an account and waits for the verdict.
// It is best effort: a failure is logged by the caller and never blocks a
// wallet from being used.
func (explorer *Explorer) VerifyAccount(ctx context.Context, account string, verifier string, pkHash common.Hash) error {
	if !explorer.Configured() {
		return fmt.Errorf("explorer: not configured")
	}

	constructorArgs, err := encodeConstructorArgs(verifier, pkHash)
	if err != nil {
		return err
	}

	standardJSON, err := json.Marshal(map[string]any{
		"language": "Solidity",
		"sources": map[string]any{
			accountContractPath: map[string]any{"content": accountSource},
		},
		"settings": map[string]any{
			"optimizer":  map[string]any{"enabled": true, "runs": 200},
			"viaIR":      true,
			"evmVersion": "shanghai",
			"outputSelection": map[string]any{
				"*": map[string]any{"*": []string{"abi", "evm.bytecode", "evm.deployedBytecode", "metadata"}},
			},
		},
	})
	if err != nil {
		return err
	}

	form := url.Values{
		"contractaddress":       {account},
		"sourceCode":            {string(standardJSON)},
		"codeformat":            {"solidity-standard-json-input"},
		"contractname":          {accountContractName},
		"compilerversion":       {accountCompiler},
		"constructorArguements": {strings.TrimPrefix(constructorArgs, "0x")},
		"licenseType":           {accountLicense},
	}

	guid, err := explorer.submit(ctx, form)
	if err != nil {
		return err
	}

	return explorer.wait(ctx, guid)
}

func (explorer *Explorer) submit(ctx context.Context, form url.Values) (string, error) {
	endpoint := explorer.baseURL + "/api?module=contract&action=verifysourcecode"

	request, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	request.Header.Set("content-type", "application/x-www-form-urlencoded")

	body, err := explorer.do(request)
	if err != nil {
		return "", err
	}

	var response struct {
		Status  string `json:"status"`
		Message string `json:"message"`
		Result  string `json:"result"`
	}
	if err := json.Unmarshal(body, &response); err != nil {
		return "", fmt.Errorf("explorer: unexpected submit response: %s", truncate(string(body)))
	}

	if response.Status != "1" {
		// Already verified is not a failure.
		if strings.Contains(strings.ToLower(response.Result+response.Message), "already verified") {
			return "", nil
		}

		return "", fmt.Errorf("explorer: submit failed: %s %s", response.Message, truncate(response.Result))
	}

	return response.Result, nil
}

func (explorer *Explorer) wait(ctx context.Context, guid string) error {
	if guid == "" {
		return nil
	}

	endpoint := fmt.Sprintf("%s/api?module=contract&action=checkverifystatus&guid=%s", explorer.baseURL, url.QueryEscape(guid))

	for attempt := 0; attempt < 20; attempt++ {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(3 * time.Second):
		}

		request, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
		if err != nil {
			return err
		}

		body, err := explorer.do(request)
		if err != nil {
			return err
		}

		var response struct {
			Result string `json:"result"`
		}
		if err := json.Unmarshal(body, &response); err != nil {
			return fmt.Errorf("explorer: unexpected status response: %s", truncate(string(body)))
		}

		switch {
		case strings.Contains(response.Result, "Pass - Verified"):
			return nil
		case strings.Contains(response.Result, "Fail"):
			return fmt.Errorf("explorer: verification failed: %s", truncate(response.Result))
		}
	}

	return fmt.Errorf("explorer: verification still pending")
}

func (explorer *Explorer) do(request *http.Request) ([]byte, error) {
	request.Header.Set("user-agent", "philaepay-backend/1.0")
	request.Header.Set("accept", "application/json")

	response, err := explorer.client.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()

	body, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	if err != nil {
		return nil, err
	}

	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("explorer: http %d: %s", response.StatusCode, truncate(string(body)))
	}

	return body, nil
}

func encodeConstructorArgs(verifier string, pkHash common.Hash) (string, error) {
	// address is left-padded to 32 bytes, pkHash is already 32 bytes
	address := common.HexToAddress(verifier)

	return "0x" + strings.Repeat("0", 24) + strings.TrimPrefix(address.Hex(), "0x") +
		strings.TrimPrefix(pkHash.Hex(), "0x"), nil
}

func truncate(value string) string {
	if len(value) > 200 {
		return value[:200] + "…"
	}

	return value
}
