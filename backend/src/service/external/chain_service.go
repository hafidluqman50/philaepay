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
	ExpiresAt     time.Time
	SessionKey    string
	Merchants     []string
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
	AccountKeyHash(ctx context.Context, account string) (common.Hash, error)
	AccountVerifier(ctx context.Context, account string) (common.Address, error)
	AccountAddress(ctx context.Context, pkHash string, salt string) (common.Address, error)
	ExecuteAccount(ctx context.Context, call AccountCall) (string, error)
	DeployAccount(ctx context.Context, pkHash string, salt string) (string, error)
}

type RPCClient struct {
	rpcURL      string
	router      string
	tusd8       string
	sessionKey  string
	owner       common.Address
	signer      Signer
	sendMutex   sync.Mutex
	chainID     *big.Int
	routerABI   abi.ABI
	registryABI abi.ABI
	registry    string
	factory     string
	factoryABI  abi.ABI
	accountABI  abi.ABI
	tusd8ABI    abi.ABI
	eth         *ethclient.Client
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

	data, err := client.routerABI.Pack("sessions", common.HexToAddress(address), common.HexToAddress(client.sessionKey))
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
		PerPaymentCap: tupleWord(1).Uint64(),
		DailyCap:      tupleWord(2).Uint64(),
		TotalCap:      tupleWord(3).Uint64(),
		SpentTotal:    tupleWord(4).Uint64(),
		ExpiresAt:     time.Unix(int64(tupleWord(6).Uint64()), 0).UTC(),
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

	nonce, ok := new(big.Int).SetString(payment.Nonce, 10)
	if !ok {
		return "", fmt.Errorf("relay: invalid nonce")
	}

	signature, err := hex.DecodeString(strings.TrimPrefix(payment.Signature, "0x"))
	if err != nil || len(signature) == 0 {
		return "", fmt.Errorf("relay: invalid signature")
	}

	pay := payCall{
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
	}

	data, err := client.routerABI.Pack("pay", pay, signature)
	if err != nil {
		return "", err
	}

	return client.sendLegacy(ctx, common.HexToAddress(client.router), data, 12_000_000)
}

type Merchant struct {
	MerchantID      uint64
	Payout          string
	DefaultCategory uint8
	CategoryMask    uint32
	Active          bool
}

// AccountKeyHash reads PK_HASH from the account contract. It binds an address to
// the ML-DSA key that owns it, so a signature alone cannot claim someone else's
// account.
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
		MerchantID: merchantID, Payout: payout.Hex(),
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

func receiptDigest(
	chainID *big.Int,
	router common.Address,
	merchantID *big.Int,
	account common.Address,
	to common.Address,
	amount *big.Int,
	category uint8,
	itemsHash common.Hash,
	issuedAt uint64,
) (common.Hash, error) {
	typehash := crypto.Keccak256Hash([]byte("PhilaePay.Receipt.v1(uint256 chainId,address router,uint256 merchantId,address account,address to,uint256 amount,uint8 category,bytes32 itemsHash,uint64 issuedAt)"))
	args := abi.Arguments{
		{Type: typeOf("bytes32")}, {Type: typeOf("uint256")}, {Type: typeOf("address")},
		{Type: typeOf("uint256")}, {Type: typeOf("address")}, {Type: typeOf("address")},
		{Type: typeOf("uint256")}, {Type: typeOf("uint8")}, {Type: typeOf("bytes32")},
		{Type: typeOf("uint64")},
	}

	packed, err := args.Pack(typehash, chainID, router, merchantID, account, to, amount, category, itemsHash, issuedAt)
	if err != nil {
		return common.Hash{}, err
	}

	return crypto.Keccak256Hash(packed), nil
}

func payDigest(chainID *big.Int, router common.Address, payment payCall) (common.Hash, error) {
	payTypehash := crypto.Keccak256Hash([]byte("Pay(address account,address signer,uint256 merchantId,address to,uint256 amount,uint8 category,bytes32 itemsHash,uint64 issuedAt,bytes32 receiptDigest,bytes32 decisionHash,uint256 nonce,uint64 deadline)"))
	payArgs := abi.Arguments{
		{Type: typeOf("bytes32")}, {Type: typeOf("address")}, {Type: typeOf("address")},
		{Type: typeOf("uint256")}, {Type: typeOf("address")}, {Type: typeOf("uint256")},
		{Type: typeOf("uint8")}, {Type: typeOf("bytes32")}, {Type: typeOf("uint64")},
		{Type: typeOf("bytes32")}, {Type: typeOf("bytes32")}, {Type: typeOf("uint256")},
		{Type: typeOf("uint64")},
	}

	structPacked, err := payArgs.Pack(
		payTypehash, payment.Account, payment.Signer, payment.MerchantID, payment.To,
		payment.Amount, payment.Category, payment.ItemsHash, payment.IssuedAt,
		payment.ReceiptDigest, payment.DecisionHash, payment.Nonce, payment.Deadline,
	)
	if err != nil {
		return common.Hash{}, err
	}

	domainTypehash := crypto.Keccak256Hash([]byte("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"))
	domainArgs := abi.Arguments{
		{Type: typeOf("bytes32")}, {Type: typeOf("bytes32")}, {Type: typeOf("bytes32")},
		{Type: typeOf("uint256")}, {Type: typeOf("address")},
	}

	domainPacked, err := domainArgs.Pack(
		domainTypehash,
		crypto.Keccak256Hash([]byte("PhilaePay")),
		crypto.Keccak256Hash([]byte("1")),
		chainID,
		router,
	)
	if err != nil {
		return common.Hash{}, err
	}

	domain := crypto.Keccak256Hash(domainPacked)
	payload := append([]byte{0x19, 0x01}, append(domain.Bytes(), crypto.Keccak256Hash(structPacked).Bytes()...)...)

	return crypto.Keccak256Hash(payload), nil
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
