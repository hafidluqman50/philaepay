package external

import (
	"context"
	_ "embed"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"os"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient"
)

var ErrSessionCap = errors.New("session cap")
var ErrInsufficientBalance = errors.New("insufficient balance")
var ErrNotConfigured = errors.New("chain: not configured")

type Session struct {
	Active        bool
	PerPaymentCap uint64
	DailyCap      uint64
	TotalCap      uint64
	SpentTotal    uint64
	SpentToday    uint64
	Day           uint64
	AgentID       string
	CategoryMask  uint32
	ExpiresAt     time.Time
	SessionKey    string
	Merchants     []string
}

// SpentTodayMatches reports whether the session's daily counter belongs to the
// same UTC day as now. The router resets spentToday on the first payment of a
// new day, so a stale counter must not be trusted.
func (session Session) SpentTodayMatches(now time.Time) bool {
	return session.Day == uint64(now.UTC().Unix()/86400)
}

type Payment struct {
	Account      string
	To           string
	Amount       uint64
	MerchantID   uint64
	Category     uint8
	DecisionHash string
}

type Client interface {
	Balance(ctx context.Context, address string) (uint64, error)
	Session(ctx context.Context, address string) (Session, error)
	Relay(ctx context.Context, payment RelayPayment) (string, error)
	Merchant(ctx context.Context, merchantID uint64) (Merchant, error)
	MerchantCount(ctx context.Context) (uint64, error)
	Merchants(ctx context.Context, limit uint64) ([]Merchant, error)
	AccountKeyHash(ctx context.Context, account string) (common.Hash, error)
	RevokeSession(ctx context.Context, account string, key string, nonce *big.Int, deadline uint64, signature []byte) (string, error)
	TokenMeta(ctx context.Context) (string, uint8, error)
	PaymentLog(ctx context.Context, txHash string, to string, amount uint64) (string, uint, uint64, time.Time, error)
	AccountVerifier(ctx context.Context, account string) (common.Address, error)
	AccountAddress(ctx context.Context, pkHash string, salt string) (common.Address, error)
	ExecuteAccount(ctx context.Context, call AccountCall) (string, error)
	DeployAccount(ctx context.Context, pkHash string, salt string) (string, error)
}

// DigestReader is the slice of the chain the executor needs to obtain the two
// digests from the contract instead of recomputing them in Go.
type DigestReader interface {
	PayDigest(ctx context.Context, payment RelayPayment) (common.Hash, error)
	ReceiptDigestFor(ctx context.Context, payment RelayPayment) (common.Hash, error)
}

// SessionReader is the slice of the chain the executor reads its allowlist from.
type SessionReader interface {
	SessionMerchant(ctx context.Context, account string, sessionKey string, merchantID uint64) (bool, error)
	SessionPayout(ctx context.Context, account string, sessionKey string, merchantID uint64) (common.Address, error)
}

type RPCClient struct {
	rpcURL       string
	router       string
	tusd8        string
	sessionKey   string
	owner        common.Address
	signer       Signer
	sendMutex    sync.Mutex
	chainID      *big.Int
	routerABI    abi.ABI
	registryABI  abi.ABI
	registry     string
	factory      string
	factoryABI   abi.ABI
	accountABI   abi.ABI
	tusd8ABI     abi.ABI
	eth          *ethclient.Client
	metaOnce     bool
	metaSymbol   string
	metaDecimals uint8
}

func NewClient(rpcURL string, router string, tusd8 string, sessionKey string) *RPCClient {
	client := &RPCClient{
		rpcURL:     rpcURL,
		router:     router,
		tusd8:      tusd8,
		sessionKey: sessionKey,
		owner:      common.HexToAddress(os.Getenv("OWNER_ADDRESS")),
		chainID:    big.NewInt(44005),
	}

	client.signer = NewSigner(client.chainID)

	client.routerABI, _ = loadABI(routerABIJSON)
	client.registry = registryAddress()
	client.factory = os.Getenv("FACTORY_ADDRESS")
	client.factoryABI, _ = abi.JSON(strings.NewReader(factoryABIJSON))
	client.accountABI, _ = abi.JSON(strings.NewReader(accountABIJSON))
	client.registryABI, _ = abi.JSON(strings.NewReader(registryABIJSON))
	client.tusd8ABI, _ = abi.JSON(strings.NewReader(`[
        {"type":"function","name":"transfer","inputs":[{"name":"to","type":"address"},{"name":"amount","type":"uint256"}],"outputs":[{"name":"","type":"bool"}]},
        {"type":"function","name":"balanceOf","inputs":[{"name":"account","type":"address"}],"outputs":[{"name":"","type":"uint256"}]}
    ]`))
	client.eth, _ = ethclient.Dial(rpcURL)

	return client
}

// TokenMeta reads the token's own symbol and decimals, so no number the agent
// quotes has to guess either. Two view calls, cached per client because they
// cannot change for a deployed token.
func (client *RPCClient) TokenMeta(ctx context.Context) (string, uint8, error) {
	if client.metaOnce {
		return client.metaSymbol, client.metaDecimals, nil
	}

	metaABI, err := abi.JSON(strings.NewReader(`[
		{"type":"function","name":"symbol","inputs":[],"outputs":[{"name":"","type":"string"}]},
		{"type":"function","name":"decimals","inputs":[],"outputs":[{"name":"","type":"uint8"}]}
	]`))
	if err != nil {
		return "", 0, err
	}

	symbolData, err := metaABI.Pack("symbol")
	if err != nil {
		return "", 0, err
	}

	symbolRaw, err := client.ethCall(ctx, client.tusd8, symbolData)
	if err != nil {
		return "", 0, err
	}

	var symbol string
	if err := metaABI.UnpackIntoInterface(&symbol, "symbol", mustHex(symbolRaw)); err != nil {
		return "", 0, err
	}

	decimalsData, err := metaABI.Pack("decimals")
	if err != nil {
		return "", 0, err
	}

	decimalsRaw, err := client.ethCall(ctx, client.tusd8, decimalsData)
	if err != nil {
		return "", 0, err
	}

	var decimals uint8
	if err := metaABI.UnpackIntoInterface(&decimals, "decimals", mustHex(decimalsRaw)); err != nil {
		return "", 0, err
	}

	client.metaOnce = true
	client.metaSymbol = symbol
	client.metaDecimals = decimals

	return symbol, decimals, nil
}

func mustHex(value string) []byte {
	body := strings.TrimPrefix(value, "0x")
	decoded, err := hex.DecodeString(body)
	if err != nil {
		return nil
	}
	return decoded
}

func (client *RPCClient) Balance(ctx context.Context, address string) (uint64, error) {
	if client.rpcURL == "" || client.tusd8 == "" {
		return 0, ErrNotConfigured
	}

	data, err := client.tusd8ABI.Pack("balanceOf", common.HexToAddress(address))
	if err != nil {
		return 0, err
	}

	result, err := client.ethCall(ctx, client.tusd8, data)
	if err != nil {
		return 0, err
	}

	value, ok := new(big.Int).SetString(strings.TrimPrefix(result, "0x"), 16)
	if !ok || !value.IsUint64() {
		return 0, fmt.Errorf("chain: invalid balance")
	}

	return value.Uint64(), nil
}

func (client *RPCClient) Session(ctx context.Context, address string) (Session, error) {
	if client.rpcURL == "" || client.router == "" || client.sessionKey == "" {
		return Session{}, ErrNotConfigured
	}

	data, err := client.routerABI.Pack("sessions", common.HexToAddress(address), common.HexToHash(client.sessionKey))
	if err != nil {
		return Session{}, err
	}

	result, err := client.ethCall(ctx, client.router, data)
	if err != nil {
		return Session{}, err
	}

	return decodeSession(result, client.sessionKey)
}

// sendLegacy serialises submission from the relayer. Two concurrent PendingNonceAt
// calls return the same nonce, so both transactions are signed with it and one is
// rejected, which surfaced as an intermittent 500. The mutex covers the nonce
// read, the send and the receipt wait.
func (client *RPCClient) sendLegacy(ctx context.Context, to common.Address, data []byte, gas uint64) (string, error) {
	client.sendMutex.Lock()
	defer client.sendMutex.Unlock()

	from, err := client.signer.Address()
	if err != nil {
		return "", err
	}

	nonce, err := client.eth.PendingNonceAt(ctx, from)
	if err != nil {
		return "", err
	}

	gasPrice, err := client.eth.SuggestGasPrice(ctx)
	if err != nil {
		return "", err
	}

	tx := types.NewTx(&types.LegacyTx{
		Nonce: nonce, GasPrice: gasPrice, Gas: gas, To: &to, Value: big.NewInt(0), Data: data,
	})
	signed, err := client.signer.SignTransaction(tx)
	if err != nil {
		return "", err
	}

	if err := client.eth.SendTransaction(ctx, signed); err != nil {
		return "", err
	}

	for {
		receipt, err := client.eth.TransactionReceipt(ctx, signed.Hash())
		if err == nil {
			if receipt.Status != types.ReceiptStatusSuccessful {
				return "", fmt.Errorf("chain: transaction reverted: %s", signed.Hash().Hex())
			}

			return signed.Hash().Hex(), nil
		}

		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(2 * time.Second):
		}
	}
}

func (client *RPCClient) ethCall(ctx context.Context, to string, data []byte) (string, error) {
	if client.eth == nil {
		return "", ErrNotConfigured
	}

	result, err := client.eth.CallContract(ctx, ethereumCall(to, data), nil)
	if err != nil {
		return "", err
	}

	return "0x" + hex.EncodeToString(result), nil
}

func ethereumCall(to string, data []byte) ethereum.CallMsg {
	address := common.HexToAddress(to)
	return ethereum.CallMsg{To: &address, Data: data}
}

//go:embed abi/PhilaePayRouter.json
var routerABIJSON string

//go:embed abi/MerchantRegistry.json
var registryABIJSON string

//go:embed abi/PhilaeAccountFactory.json
var factoryABIJSON string

//go:embed abi/PhilaeAccount.json
var accountABIJSON string

func loadABI(abiJSON string) (abi.ABI, error) {
	return abi.JSON(strings.NewReader(abiJSON))
}

// DecodeSession is the exported form of the router tuple decode, so the layout
// can be asserted against the contract without a live RPC.
func DecodeSession(result string, sessionKey string) (Session, error) {
	return decodeSession(result, sessionKey)
}

func decodeSession(result string, sessionKey string) (Session, error) {
	raw, err := hex.DecodeString(strings.TrimPrefix(result, "0x"))
	if err != nil || len(raw) < 32 {
		return Session{}, fmt.Errorf("chain: invalid session")
	}

	word := func(index int) *big.Int {
		start := index * 32
		return new(big.Int).SetBytes(raw[start : start+32])
	}

	base := int(word(0).Uint64())
	if base < 0 || base+11*32 > len(raw) {
		return Session{}, fmt.Errorf("chain: invalid session tuple")
	}

	tupleWord := func(index int) *big.Int {
		start := base + index*32
		return new(big.Int).SetBytes(raw[start : start+32])
	}

	arrayOffset := int(tupleWord(10).Uint64())
	arrayStart := base + arrayOffset
	if arrayStart+32 > len(raw) {
		return Session{}, fmt.Errorf("chain: invalid session merchants")
	}

	length := int(new(big.Int).SetBytes(raw[arrayStart : arrayStart+32]).Uint64())
	merchants := make([]string, 0, length)
	for index := 0; index < length; index++ {
		start := arrayStart + 32 + index*32
		if start+32 > len(raw) {
			break
		}
		merchants = append(merchants, new(big.Int).SetBytes(raw[start:start+32]).String())
	}

	return Session{
		Active:        tupleWord(9).Sign() != 0,
		AgentID:       common.BytesToHash(tupleWord(0).Bytes()).Hex(),
		PerPaymentCap: tupleWord(1).Uint64(),
		DailyCap:      tupleWord(2).Uint64(),
		TotalCap:      tupleWord(3).Uint64(),
		SpentTotal:    tupleWord(4).Uint64(),
		CategoryMask:  uint32(tupleWord(5).Uint64()),
		ExpiresAt:     time.Unix(int64(tupleWord(6).Uint64()), 0).UTC(),
		Day:           tupleWord(7).Uint64(),
		SpentToday:    tupleWord(8).Uint64(),
		SessionKey:    sessionKey,
		Merchants:     merchants,
	}, nil
}

var _ Client = (*RPCClient)(nil)

type RelayPayment struct {
	Account       string
	Signer        string
	MerchantID    uint64
	To            string
	Amount        uint64
	Category      uint8
	ItemsHash     string
	IssuedAt      uint64
	ReceiptDigest string
	DecisionHash  string
	Nonce         string
	Deadline      uint64
	Signature     string
}

func (client *RPCClient) Relay(ctx context.Context, payment RelayPayment) (string, error) {
	if client.router == "" || client.eth == nil {
		return "", ErrNotConfigured
	}

	pay, err := payment.payCall()
	if err != nil {
		return "", err
	}

	signature, err := hex.DecodeString(strings.TrimPrefix(payment.Signature, "0x"))
	if err != nil || len(signature) == 0 {
		return "", fmt.Errorf("relay: invalid signature")
	}

	data, err := client.routerABI.Pack("pay", pay, signature)
	if err != nil {
		return "", err
	}

	return client.sendLegacy(ctx, common.HexToAddress(client.router), data, 12_000_000)
}

// payCall builds the Pay tuple the router hashes and verifies. Relay and the two
// digest readers share it so a payment and its digest can never disagree.
func (payment RelayPayment) payCall() (payCall, error) {
	nonce, ok := new(big.Int).SetString(payment.Nonce, 10)
	if !ok {
		return payCall{}, fmt.Errorf("relay: invalid nonce")
	}

	return payCall{
		Account:       common.HexToAddress(payment.Account),
		Signer:        common.HexToHash(payment.Signer),
		MerchantID:    new(big.Int).SetUint64(payment.MerchantID),
		To:            common.HexToAddress(payment.To),
		Amount:        new(big.Int).SetUint64(payment.Amount),
		Category:      payment.Category,
		ItemsHash:     common.HexToHash(payment.ItemsHash),
		IssuedAt:      payment.IssuedAt,
		ReceiptDigest: common.HexToHash(payment.ReceiptDigest),
		DecisionHash:  common.HexToHash(payment.DecisionHash),
		Nonce:         nonce,
		Deadline:      payment.Deadline,
	}, nil
}

// PayDigest asks the router for the EIP-712 digest it will verify. The contract
// is the only source: recomputing it in Go drifted from the deployed domain
// version once already.
func (client *RPCClient) PayDigest(ctx context.Context, payment RelayPayment) (common.Hash, error) {
	return client.tupleDigest(ctx, "payDigest", payment)
}

// ReceiptDigestFor asks the router for receiptDigestFor(Pay).
func (client *RPCClient) ReceiptDigestFor(ctx context.Context, payment RelayPayment) (common.Hash, error) {
	return client.tupleDigest(ctx, "receiptDigestFor", payment)
}

func (client *RPCClient) tupleDigest(ctx context.Context, method string, payment RelayPayment) (common.Hash, error) {
	if client.router == "" || client.eth == nil || len(client.routerABI.Methods) == 0 {
		return common.Hash{}, ErrNotConfigured
	}

	pay, err := payment.payCall()
	if err != nil {
		return common.Hash{}, err
	}

	data, err := client.routerABI.Pack(method, pay)
	if err != nil {
		return common.Hash{}, err
	}

	result, err := client.ethCall(ctx, client.router, data)
	if err != nil {
		return common.Hash{}, err
	}

	if len(result) < 66 {
		return common.Hash{}, fmt.Errorf("chain: %s returned no digest", method)
	}

	return common.HexToHash(result[:66]), nil
}

func (client *RPCClient) SessionMerchant(ctx context.Context, account string, sessionKey string, merchantID uint64) (bool, error) {
	if client.router == "" || client.eth == nil || len(client.routerABI.Methods) == 0 {
		return false, ErrNotConfigured
	}

	data, err := client.routerABI.Pack("sessionMerchant", common.HexToAddress(account), common.HexToHash(sessionKey), new(big.Int).SetUint64(merchantID))
	if err != nil {
		return false, err
	}

	result, err := client.ethCall(ctx, client.router, data)
	if err != nil {
		return false, err
	}

	raw := common.FromHex(result)
	if len(raw) < 32 {
		return false, fmt.Errorf("chain: invalid sessionMerchant response")
	}

	return new(big.Int).SetBytes(raw[:32]).Sign() != 0, nil
}

func (client *RPCClient) SessionPayout(ctx context.Context, account string, sessionKey string, merchantID uint64) (common.Address, error) {
	if client.router == "" || client.eth == nil || len(client.routerABI.Methods) == 0 {
		return common.Address{}, ErrNotConfigured
	}

	data, err := client.routerABI.Pack("sessionPayout", common.HexToAddress(account), common.HexToHash(sessionKey), new(big.Int).SetUint64(merchantID))
	if err != nil {
		return common.Address{}, err
	}

	result, err := client.ethCall(ctx, client.router, data)
	if err != nil {
		return common.Address{}, err
	}

	if len(result) < 66 {
		return common.Address{}, fmt.Errorf("chain: invalid sessionPayout response")
	}

	return common.HexToAddress(result[:66]), nil
}

var (
	_ DigestReader  = (*RPCClient)(nil)
	_ SessionReader = (*RPCClient)(nil)
)

type Merchant struct {
	MerchantID      uint64
	Name            string
	Payout          string
	DefaultCategory uint8
	CategoryMask    uint32
	Active          bool
}

// AccountKeyHash reads PK_HASH from the account contract. It binds an address to
// the ML-DSA key that owns it, so a signature alone cannot claim someone else's
// account.
// RevokeSession submits the owner's signed session revoke. The owner signs the
// router's sessionRevokeDigest on their device; the relayer only pays gas, so a
// stolen relayer key still cannot revoke anything the owner did not sign.
func (client *RPCClient) RevokeSession(ctx context.Context, account string, key string, nonce *big.Int, deadline uint64, signature []byte) (string, error) {
	if client.rpcURL == "" || client.router == "" {
		return "", ErrNotConfigured
	}

	type sessionRevoke struct {
		Account  common.Address
		Key      [32]byte
		Nonce    *big.Int
		Deadline uint64
	}

	data, err := client.routerABI.Pack("revokeSessionBySig", sessionRevoke{
		Account:  common.HexToAddress(account),
		Key:      common.HexToHash(key),
		Nonce:    nonce,
		Deadline: deadline,
	}, signature)
	if err != nil {
		return "", err
	}

	return client.sendLegacy(ctx, common.HexToAddress(client.router), data, 300_000)
}

// SessionGrant is the session the owner signs and the router stores. The device
// builds it, signs sessionGrantDigest for it, and the server only relays the
// result: it holds no owner key and cannot produce this signature (0010 §3.2).
type SessionGrant struct {
	Account       common.Address
	Key           [32]byte
	AgentID       [32]byte
	PerPaymentCap *big.Int
	DailyCap      *big.Int
	TotalCap      *big.Int
	CategoryMask  uint32
	ExpiresAt     uint64
	Nonce         *big.Int
	Deadline      uint64
	MerchantIDs   []*big.Int
}

// sessionGrantCall is the tuple setSessionBySig takes. It carries the digest of
// the merchant list, which the router recomputes over the array it is given, so
// the signed allowlist and the stored allowlist are the same list.
type sessionGrantCall struct {
	Account         common.Address `abi:"account"`
	Key             common.Hash    `abi:"key"`
	AgentID         common.Hash    `abi:"agentId"`
	PerPaymentCap   *big.Int       `abi:"perPaymentCap"`
	DailyCap        *big.Int       `abi:"dailyCap"`
	TotalCap        *big.Int       `abi:"totalCap"`
	CategoryMask    uint32         `abi:"categoryMask"`
	ExpiresAt       uint64         `abi:"expiresAt"`
	Nonce           *big.Int       `abi:"nonce"`
	Deadline        uint64         `abi:"deadline"`
	MerchantIDsHash common.Hash    `abi:"merchantIdsHash"`
}

// SetSessionBySig submits setSessionBySig(grant, merchantIds, signature). The
// relayer pays gas; the authorization is the owner's signature over the grant.
func (client *RPCClient) SetSessionBySig(ctx context.Context, grant SessionGrant, signature []byte) (string, error) {
	if client.rpcURL == "" || client.router == "" {
		return "", ErrNotConfigured
	}

	data, err := client.packSessionGrant(grant, signature)
	if err != nil {
		return "", err
	}

	// The grant verifies the owner's ML-DSA signature inside the account, which
	// costs about 9.6M gas on its own. A 1.5M budget makes the verifier run out of
	// gas and the router reports InvalidSessionSignature; use the same budget the
	// payment path uses.
	return client.sendLegacy(ctx, common.HexToAddress(client.router), data, 12_000_000)
}

// packSessionGrant builds the setSessionBySig calldata. The router takes the
// tuple, the allowlist as its own argument and the signature, and checks that the
// tuple's merchantIdsHash is keccak256(abi.encode(merchantIds)), so the device
// signs the same list the call carries.
func (client *RPCClient) packSessionGrant(grant SessionGrant, signature []byte) ([]byte, error) {
	if len(signature) == 0 {
		return nil, fmt.Errorf("session: invalid signature")
	}

	merchantIDsHash, err := sessionMerchantIDsHash(grant.MerchantIDs)
	if err != nil {
		return nil, err
	}

	return client.routerABI.Pack("setSessionBySig", sessionGrantCall{
		Account:         grant.Account,
		Key:             common.BytesToHash(grant.Key[:]),
		AgentID:         common.BytesToHash(grant.AgentID[:]),
		PerPaymentCap:   grant.PerPaymentCap,
		DailyCap:        grant.DailyCap,
		TotalCap:        grant.TotalCap,
		CategoryMask:    grant.CategoryMask,
		ExpiresAt:       grant.ExpiresAt,
		Nonce:           grant.Nonce,
		Deadline:        grant.Deadline,
		MerchantIDsHash: merchantIDsHash,
	}, grant.MerchantIDs, signature)
}

// sessionMerchantIDsHash is keccak256(abi.encode(merchantIds)), exactly the hash
// the router recomputes before it stores the session.
func sessionMerchantIDsHash(merchantIDs []*big.Int) (common.Hash, error) {
	args := abi.Arguments{{Type: typeOf("uint256[]")}}

	packed, err := args.Pack(merchantIDs)
	if err != nil {
		return common.Hash{}, err
	}

	return crypto.Keccak256Hash(packed), nil
}

// PaymentLog finds the token Transfer log inside a transaction's receipt and
// returns where that event lives on chain. The relay uses it so the row it writes
// carries the real log index instead of a placeholder (0009 §3.0).
func (client *RPCClient) PaymentLog(ctx context.Context, txHash string, to string, amount uint64) (string, uint, uint64, time.Time, error) {
	var empty time.Time

	if client.eth == nil {
		return "", 0, 0, empty, ErrNotConfigured
	}

	receipt, err := client.eth.TransactionReceipt(ctx, common.HexToHash(txHash))
	if err != nil {
		return "", 0, 0, empty, err
	}

	token := common.HexToAddress(client.tusd8)
	recipient := common.HexToAddress(to)

	for _, entry := range receipt.Logs {
		if len(entry.Topics) != 3 || entry.Topics[0] != transferTopic {
			continue
		}
		if entry.Address != token {
			continue
		}
		if common.BytesToAddress(entry.Topics[2].Bytes()) != recipient {
			continue
		}

		value := new(big.Int).SetBytes(entry.Data)
		if !value.IsUint64() || value.Uint64() != amount {
			continue
		}

		blockTime := time.Now().UTC()
		if header, headerErr := client.eth.HeaderByNumber(ctx, receipt.BlockNumber); headerErr == nil {
			blockTime = time.Unix(int64(header.Time), 0).UTC()
		}

		return common.BytesToAddress(entry.Topics[1].Bytes()).Hex(), uint(entry.Index), receipt.BlockNumber.Uint64(), blockTime, nil
	}

	return "", 0, 0, empty, fmt.Errorf("chain: no Transfer log of %d to %s in %s", amount, to, txHash)
}

func (client *RPCClient) AccountKeyHash(ctx context.Context, account string) (common.Hash, error) {
	if client.eth == nil || len(client.accountABI.Methods) == 0 {
		return common.Hash{}, ErrNotConfigured
	}

	data, err := client.accountABI.Pack("PK_HASH")
	if err != nil {
		return common.Hash{}, err
	}

	result, err := client.ethCall(ctx, account, data)
	if err != nil {
		return common.Hash{}, err
	}

	if len(result) < 66 {
		return common.Hash{}, fmt.Errorf("chain: account has no code")
	}

	return common.HexToHash(result[:66]), nil
}

// AccountCall is an account-authorized call, already signed by the owner key.
// The backend only relays it: it cannot produce the signature.
type AccountCall struct {
	Account   string
	Target    string
	Value     *big.Int
	Data      []byte
	Nonce     *big.Int
	Signature []byte
}

func (client *RPCClient) ExecuteAccount(ctx context.Context, call AccountCall) (string, error) {
	if client.eth == nil || len(client.accountABI.Methods) == 0 {
		return "", ErrNotConfigured
	}

	target := common.HexToAddress(call.Target)
	value := call.Value
	if value == nil {
		value = big.NewInt(0)
	}

	data, err := client.accountABI.Pack("execute", target, value, call.Data, call.Nonce, call.Signature)
	if err != nil {
		return "", err
	}

	// execute verifies an ML-DSA signature inside the contract: about 9.6M gas.
	return client.sendLegacy(ctx, common.HexToAddress(call.Account), data, 12_000_000)
}

func (client *RPCClient) AccountAddress(ctx context.Context, pkHash string, salt string) (common.Address, error) {
	if client.eth == nil || client.factory == "" || len(client.factoryABI.Methods) == 0 {
		return common.Address{}, ErrNotConfigured
	}

	data, err := client.factoryABI.Pack("accountAddress", common.HexToHash(pkHash), common.HexToHash(salt))
	if err != nil {
		return common.Address{}, err
	}

	result, err := client.ethCall(ctx, client.factory, data)
	if err != nil {
		return common.Address{}, err
	}

	if len(result) < 66 {
		return common.Address{}, fmt.Errorf("chain: invalid address response")
	}

	return common.HexToAddress(result[:66]), nil
}

func (client *RPCClient) AccountVerifier(ctx context.Context, account string) (common.Address, error) {
	if client.eth == nil || len(client.accountABI.Methods) == 0 {
		return common.Address{}, ErrNotConfigured
	}

	data, err := client.accountABI.Pack("VERIFIER")
	if err != nil {
		return common.Address{}, err
	}

	result, err := client.ethCall(ctx, account, data)
	if err != nil {
		return common.Address{}, err
	}

	if len(result) < 66 {
		return common.Address{}, fmt.Errorf("chain: account has no code")
	}

	return common.HexToAddress(result[:66]), nil
}

// DeployAccount creates the counterfactual account. The address depends only on
// the key hash and the salt, so it is known before this runs and may already
// hold tokens.
func (client *RPCClient) DeployAccount(ctx context.Context, pkHash string, salt string) (string, error) {
	if client.eth == nil || client.factory == "" || len(client.factoryABI.Methods) == 0 {
		return "", ErrNotConfigured
	}

	data, err := client.factoryABI.Pack("createAccount", common.HexToHash(pkHash), common.HexToHash(salt))
	if err != nil {
		return "", err
	}

	return client.sendLegacy(ctx, common.HexToAddress(client.factory), data, 600_000)
}

// MerchantCount reads the registry's running id, so a caller can enumerate it.
func (client *RPCClient) MerchantCount(ctx context.Context) (uint64, error) {
	if client.eth == nil || client.registry == "" {
		return 0, ErrNotConfigured
	}

	data, err := client.registryABI.Pack("merchantCount")
	if err != nil {
		return 0, err
	}

	result, err := client.ethCall(ctx, client.registry, data)
	if err != nil {
		return 0, err
	}

	value, ok := new(big.Int).SetString(strings.TrimPrefix(result, "0x"), 16)
	if !ok || !value.IsUint64() {
		return 0, fmt.Errorf("chain: invalid merchantCount")
	}

	return value.Uint64(), nil
}

// Merchants enumerates the registry. The cap keeps a malformed count from
// turning into an unbounded number of calls.
func (client *RPCClient) Merchants(ctx context.Context, limit uint64) ([]Merchant, error) {
	count, err := client.MerchantCount(ctx)
	if err != nil {
		return nil, err
	}
	if limit > 0 && count > limit {
		count = limit
	}

	merchants := make([]Merchant, 0, count)
	for id := uint64(1); id <= count; id++ {
		merchant, err := client.Merchant(ctx, id)
		if err != nil {
			return nil, err
		}
		merchants = append(merchants, merchant)
	}

	return merchants, nil
}

func (client *RPCClient) Merchant(ctx context.Context, merchantID uint64) (Merchant, error) {
	if client.eth == nil || client.registry == "" || len(client.registryABI.Methods) == 0 {
		return Merchant{}, ErrNotConfigured
	}
	data, err := client.registryABI.Pack("merchants", new(big.Int).SetUint64(merchantID))
	if err != nil {
		return Merchant{}, err
	}
	result, err := client.ethCall(ctx, client.registry, data)
	if err != nil {
		return Merchant{}, err
	}
	raw := common.FromHex(result)
	values, err := client.registryABI.Unpack("merchants", raw)
	if err != nil {
		return Merchant{}, err
	}
	if len(values) < 7 {
		return Merchant{}, fmt.Errorf("merchant: unexpected registry response")
	}
	payout, ok := values[1].(common.Address)
	if !ok {
		return Merchant{}, fmt.Errorf("merchant: invalid payout")
	}
	name, ok := values[3].(string)
	if !ok {
		return Merchant{}, fmt.Errorf("merchant: invalid name")
	}
	defaultCategory, ok := values[4].(uint8)
	if !ok {
		return Merchant{}, fmt.Errorf("merchant: invalid category")
	}
	mask, ok := values[5].(uint32)
	if !ok {
		return Merchant{}, fmt.Errorf("merchant: invalid category mask")
	}
	active, ok := values[6].(bool)
	if !ok {
		return Merchant{}, fmt.Errorf("merchant: invalid active flag")
	}
	return Merchant{
		MerchantID: merchantID, Name: name, Payout: payout.Hex(),
		DefaultCategory: defaultCategory, CategoryMask: mask, Active: active,
	}, nil
}

func registryAddress() string {
	return os.Getenv("REGISTRY_ADDRESS")
}

var transferTopic = crypto.Keccak256Hash([]byte("Transfer(address,address,uint256)"))
var receiptPaidTopic = crypto.Keccak256Hash([]byte("ReceiptPaid(address,address,bytes32,uint256,address,uint256,uint8,bytes32,bytes32)"))

type TransferEvent struct {
	TxHash      string
	LogIndex    uint
	BlockNumber uint64
	BlockTime   time.Time
	From        string
	To          string
	Amount      uint64
}

type ReceiptEvent struct {
	TxHash       string
	LogIndex     uint
	BlockNumber  uint64
	BlockTime    time.Time
	Account      string
	Signer       string
	AgentID      string
	MerchantID   uint64
	To           string
	Amount       uint64
	Category     uint8
	Digest       string
	DecisionHash string
}

type IndexerClient interface {
	BlockNumber(ctx context.Context) (uint64, error)
	TransferEvents(ctx context.Context, from uint64, to uint64) ([]TransferEvent, error)
	ReceiptEvents(ctx context.Context, from uint64, to uint64) ([]ReceiptEvent, error)
}

func (client *RPCClient) BlockNumber(ctx context.Context) (uint64, error) {
	if client.eth == nil {
		return 0, ErrNotConfigured
	}
	return client.eth.BlockNumber(ctx)
}

func (client *RPCClient) TransferEvents(ctx context.Context, fromBlock uint64, toBlock uint64) ([]TransferEvent, error) {
	if client.eth == nil || client.tusd8 == "" {
		return nil, ErrNotConfigured
	}

	logs, err := client.eth.FilterLogs(ctx, ethereum.FilterQuery{
		FromBlock: new(big.Int).SetUint64(fromBlock),
		ToBlock:   new(big.Int).SetUint64(toBlock),
		Addresses: []common.Address{common.HexToAddress(client.tusd8)},
		Topics:    [][]common.Hash{{transferTopic}},
	})
	if err != nil {
		return nil, err
	}

	blocks := make(map[uint64]time.Time)
	events := make([]TransferEvent, 0, len(logs))
	for _, log := range logs {
		if log.Removed || len(log.Topics) < 3 {
			continue
		}
		value := new(big.Int).SetBytes(log.Data)
		if !value.IsUint64() {
			continue
		}
		blockTime, found := blocks[log.BlockNumber]
		if !found {
			header, headerErr := client.eth.HeaderByNumber(ctx, new(big.Int).SetUint64(log.BlockNumber))
			if headerErr != nil {
				return nil, headerErr
			}
			blockTime = time.Unix(int64(header.Time), 0).UTC()
			blocks[log.BlockNumber] = blockTime
		}
		events = append(events, TransferEvent{
			TxHash:      log.TxHash.Hex(),
			LogIndex:    log.Index,
			BlockNumber: log.BlockNumber,
			BlockTime:   blockTime,
			From:        common.BytesToAddress(log.Topics[1].Bytes()).Hex(),
			To:          common.BytesToAddress(log.Topics[2].Bytes()).Hex(),
			Amount:      value.Uint64(),
		})
	}

	sort.Slice(events, func(left int, right int) bool {
		if events[left].BlockNumber == events[right].BlockNumber {
			return events[left].LogIndex < events[right].LogIndex
		}
		return events[left].BlockNumber < events[right].BlockNumber
	})

	return events, nil
}

func (client *RPCClient) ReceiptEvents(ctx context.Context, fromBlock uint64, toBlock uint64) ([]ReceiptEvent, error) {
	if client.eth == nil || client.router == "" {
		return nil, ErrNotConfigured
	}

	logs, err := client.eth.FilterLogs(ctx, ethereum.FilterQuery{
		FromBlock: new(big.Int).SetUint64(fromBlock),
		ToBlock:   new(big.Int).SetUint64(toBlock),
		Addresses: []common.Address{common.HexToAddress(client.router)},
		Topics:    [][]common.Hash{{receiptPaidTopic}},
	})
	if err != nil {
		return nil, err
	}

	blocks := make(map[uint64]time.Time)
	events := make([]ReceiptEvent, 0, len(logs))
	for _, log := range logs {
		if log.Removed || len(log.Topics) < 4 {
			continue
		}
		values, unpackErr := client.routerABI.Unpack("ReceiptPaid", log.Data)
		if unpackErr != nil || len(values) < 6 {
			continue
		}
		merchantID, ok := values[0].(*big.Int)
		if !ok || !merchantID.IsUint64() {
			continue
		}
		to, ok := values[1].(common.Address)
		if !ok {
			continue
		}
		amount, ok := values[2].(*big.Int)
		if !ok || !amount.IsUint64() {
			continue
		}
		category, ok := values[3].(uint8)
		if !ok {
			continue
		}
		digest, ok := values[4].([32]byte)
		if !ok {
			continue
		}
		decision, ok := values[5].([32]byte)
		if !ok {
			continue
		}
		blockTime, found := blocks[log.BlockNumber]
		if !found {
			header, headerErr := client.eth.HeaderByNumber(ctx, new(big.Int).SetUint64(log.BlockNumber))
			if headerErr != nil {
				return nil, headerErr
			}
			blockTime = time.Unix(int64(header.Time), 0).UTC()
			blocks[log.BlockNumber] = blockTime
		}
		events = append(events, ReceiptEvent{
			TxHash:       log.TxHash.Hex(),
			LogIndex:     log.Index,
			BlockNumber:  log.BlockNumber,
			BlockTime:    blockTime,
			Account:      common.BytesToAddress(log.Topics[1].Bytes()).Hex(),
			Signer:       common.BytesToAddress(log.Topics[2].Bytes()).Hex(),
			AgentID:      log.Topics[3].Hex(),
			MerchantID:   merchantID.Uint64(),
			To:           to.Hex(),
			Amount:       amount.Uint64(),
			Category:     category,
			Digest:       common.BytesToHash(digest[:]).Hex(),
			DecisionHash: common.BytesToHash(decision[:]).Hex(),
		})
	}

	sort.Slice(events, func(left int, right int) bool {
		if events[left].BlockNumber == events[right].BlockNumber {
			return events[left].LogIndex < events[right].LogIndex
		}
		return events[left].BlockNumber < events[right].BlockNumber
	})

	return events, nil
}

func (event TransferEvent) String() string {
	return fmt.Sprintf("%s:%d %s -> %s %d", event.TxHash, event.LogIndex, event.From, event.To, event.Amount)
}

type payCall struct {
	Account       common.Address `abi:"account"`
	Signer        common.Hash    `abi:"signer"`
	MerchantID    *big.Int       `abi:"merchantId"`
	To            common.Address `abi:"to"`
	Amount        *big.Int       `abi:"amount"`
	Category      uint8          `abi:"category"`
	ItemsHash     common.Hash    `abi:"itemsHash"`
	IssuedAt      uint64         `abi:"issuedAt"`
	ReceiptDigest common.Hash    `abi:"receiptDigest"`
	DecisionHash  common.Hash    `abi:"decisionHash"`
	Nonce         *big.Int       `abi:"nonce"`
	Deadline      uint64         `abi:"deadline"`
}

// TransferReceiptDigest is the receipt id for a plain token transfer. It is a
// hash of the transfer itself, so anybody can recompute it from the transaction
// and check that the receipt was not invented.
func TransferReceiptDigest(
	chainID *big.Int,
	token common.Address,
	from common.Address,
	to common.Address,
	amount *big.Int,
	blockNumber uint64,
	logIndex uint32,
) (common.Hash, error) {
	typehash := crypto.Keccak256Hash([]byte("PhilaePay.Transfer.v1(uint256 chainId,address token,address from,address to,uint256 amount,uint64 blockNumber,uint32 logIndex)"))
	args := abi.Arguments{
		{Type: typeOf("bytes32")}, {Type: typeOf("uint256")}, {Type: typeOf("address")},
		{Type: typeOf("address")}, {Type: typeOf("address")}, {Type: typeOf("uint256")},
		{Type: typeOf("uint64")}, {Type: typeOf("uint32")},
	}

	packed, err := args.Pack(typehash, chainID, token, from, to, amount, blockNumber, logIndex)
	if err != nil {
		return common.Hash{}, err
	}

	return crypto.Keccak256Hash(packed), nil
}

func envOr(name string, fallback string) string {
	value := os.Getenv(name)
	if value == "" {
		return fallback
	}

	return value
}

func typeOf(name string) abi.Type {
	value, err := abi.NewType(name, "", nil)
	if err != nil {
		panic(err)
	}

	return value
}
