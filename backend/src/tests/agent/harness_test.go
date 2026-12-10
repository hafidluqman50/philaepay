package agent

import (
	"context"
	"math/big"
	"crypto/mldsa"
	"strings"
	"testing"
	"time"

	"github.com/cloudwego/eino/components/tool"
	"github.com/ethereum/go-ethereum/common"

	apperror "philaepay/backend/src/app"
	agentcore "philaepay/backend/src/app/core/agent"
	"philaepay/backend/src/model"
	"philaepay/backend/src/service/customer"
	agentsvc "philaepay/backend/src/service/agent"
	"philaepay/backend/src/service/external"
)

type toolBase = tool.BaseTool

// harness wires a real ExecutorService over fakes, so a test exercises the same
// code production runs without a database or a chain.
type harness struct {
	service   *agentsvc.ExecutorService
	chain     *fakeChain
	checkout  *fakeCheckout
	decisions *fakeDecisions
	grants    *fakeGrants
	bills     *fakeBills
	signer   agentsvc.AgentSigner
	keyHash  string
	ownerKey *mldsa.PrivateKey
}

func newHarness(t *testing.T) *harness {
	t.Helper()

	ownerKey, err := mldsa.NewPrivateKey(mldsa.MLDSA65(), []byte(strings.Repeat("5", 32)))
	if err != nil {
		t.Fatalf("owner key: %v", err)
	}

	agentKey, err := agentsvc.NewAgentSigner(strings.Repeat("44", 32), "")
	if err != nil {
		t.Fatalf("agent signer: %v", err)
	}

	agentHash, err := agentKey.KeyHash(context.Background())
	if err != nil {
		t.Fatalf("agent key hash: %v", err)
	}

	ownerHash := common.HexToHash(agentsvc.HashPublicKey(ownerKey.PublicKey().Bytes()))

	chain := &fakeChain{session: external.Session{
		Active: true, PerPaymentCap: 60_000, DailyCap: 100_000, TotalCap: 300_000,
		SpentTotal: 85_000, SpentToday: 0, Day: uint64(time.Now().UTC().Unix() / 86400),
		CategoryMask: 1 << 1, ExpiresAt: time.Now().UTC().Add(30 * 24 * time.Hour),
		SessionKey: agentHash, Merchants: []string{"1234"},
	}}

	checkout := &fakeCheckout{chain: chain}
	decisions := &fakeDecisions{}
	grants := &fakeGrants{}

	bills := &fakeBills{bill: model.Bill{
		ID: testBillID, Account: testAccount, MerchantID: testMerchant, Name: "Any merchant",
		Amount: 20_000, PayTo: testPayTo, Category: 1, Status: "active",
		NextDue: time.Now().UTC().Add(72 * time.Hour), IntervalDays: 30,
	}}

	service := &agentsvc.ExecutorService{
		Users:  fakeUsers{},
		Bills: bills,
		Decisions: decisions,
		Grants:    grants,
		Chain:     chain,
		Digests:   chain,
		SessionOn: chain,
		Signer:    agentKey,
		Verifier:  fakeVerifier{},
		KeyHash: func(ctx context.Context, account string) (common.Hash, error) {
			return ownerHash, nil
		},
		Nonces:   &fakeNonces{used: map[string]bool{}},
		Payments: checkout,
	}

	return &harness{
		service: service, chain: chain, checkout: checkout, decisions: decisions, grants: grants,
		bills: bills, signer: agentKey, keyHash: agentHash, ownerKey: ownerKey,
	}
}

func (harness *harness) signApproval(t *testing.T, amount uint64, expiresAt time.Time, nonce string) *agentcore.Approval {
	t.Helper()

	message := agentsvc.ApprovalMessage(testAccount, testBillID, amount, expiresAt.Unix(), nonce)

	signature, err := harness.ownerKey.Sign(nil, []byte(message), nil)
	if err != nil {
		t.Fatalf("sign approval: %v", err)
	}

	encoded, err := agentsvc.EncodeMLDSASignature(harness.ownerKey.PublicKey().Bytes(), signature)
	if err != nil {
		t.Fatalf("encode approval: %v", err)
	}

	return &agentcore.Approval{
		Account: testAccount, BillID: testBillID, Amount: amount,
		Nonce: nonce, ExpiresAt: expiresAt, Signature: encoded,
	}
}

// fakeBills is a BillStore over one row: the executor's advance and the
// subscription accept path both go through it, so a test can see the due date
// move after a payment.
type fakeBills struct {
	bill       model.Bill
	creates    int
	advanceErr error
}

func (bills *fakeBills) Find(ctx context.Context, id string) (model.Bill, bool, error) {
	if id != bills.bill.ID {
		return model.Bill{}, false, nil
	}

	return bills.bill, true, nil
}

func (bills *fakeBills) ListByAccount(ctx context.Context, account string) ([]model.Bill, error) {
	return []model.Bill{bills.bill}, nil
}

func (bills *fakeBills) FindByMerchant(ctx context.Context, account string, merchantID uint64) (model.Bill, bool, error) {
	if bills.bill.ID == "" || bills.bill.MerchantID != merchantID || bills.bill.Account != account {
		return model.Bill{}, false, nil
	}

	return bills.bill, true, nil
}

func (bills *fakeBills) Create(ctx context.Context, bill model.Bill) error {
	bills.creates++
	bills.bill = bill

	return nil
}

// AdvanceAfterPayment mirrors repository.nextDueAfter: the later of the stored
// due date and `at + interval`, so the same payment time cannot advance twice.
func (bills *fakeBills) AdvanceAfterPayment(ctx context.Context, id string, at time.Time) (model.Bill, bool, error) {
	if bills.bill.ID != id {
		return model.Bill{}, false, nil
	}
	if bills.advanceErr != nil {
		return model.Bill{}, true, bills.advanceErr
	}

	days := bills.bill.IntervalDays
	if days <= 0 {
		days = 30
	}

	if candidate := at.UTC().AddDate(0, 0, days); candidate.After(bills.bill.NextDue) {
		bills.bill.NextDue = candidate
	}
	bills.bill.LastUsedAt = &at

	return bills.bill, true, nil
}

type fakeUsers struct{}

func (fakeUsers) EnsureByAddress(ctx context.Context, address string) (model.User, error) {
	return model.User{ID: 1, Address: address}, nil
}

type fakeDecisions struct {
	rows []model.Decision
}

func (store *fakeDecisions) FindByKey(ctx context.Context, key string) (model.Decision, bool, error) {
	for _, row := range store.rows {
		if row.FindingKey == key {
			return row, true, nil
		}
	}

	return model.Decision{}, false, nil
}

func (store *fakeDecisions) Get(ctx context.Context, id uint) (model.Decision, bool, error) {
	for _, row := range store.rows {
		if row.ID == id {
			return row, true, nil
		}
	}

	return model.Decision{}, false, nil
}

func (store *fakeDecisions) Create(ctx context.Context, decision model.Decision) (model.Decision, error) {
	decision.ID = uint(len(store.rows) + 1)
	store.rows = append(store.rows, decision)

	return decision, nil
}

func (store *fakeDecisions) Update(ctx context.Context, decision model.Decision) error {
	for index := range store.rows {
		if store.rows[index].ID == decision.ID {
			store.rows[index] = decision
		}
	}

	return nil
}

func (store *fakeDecisions) ListByBill(ctx context.Context, account string, billID string) ([]model.Decision, error) {
	out := make([]model.Decision, 0)
	for _, row := range store.rows {
		if row.Account == account && row.BillID == billID {
			out = append(out, row)
		}
	}

	return out, nil
}

type fakeGrants struct {
	grant *model.PaymentGrant
}

func (store *fakeGrants) Live(ctx context.Context, account string, billID string, now time.Time) (*model.PaymentGrant, error) {
	if store.grant == nil {
		return nil, nil
	}

	if store.grant.Account != account || store.grant.BillID != billID || !store.grant.ExpiresAt.After(now) {
		return nil, nil
	}

	return store.grant, nil
}

func (store *fakeGrants) Create(ctx context.Context, grant *model.PaymentGrant) error {
	grant.ID = 1
	store.grant = grant

	return nil
}

func (store *fakeGrants) Revoke(ctx context.Context, account string, id uint, now time.Time) (bool, error) {
	if store.grant == nil {
		return false, nil
	}

	store.grant = nil

	return true, nil
}

func (store *fakeGrants) ListByAccount(ctx context.Context, account string) ([]model.PaymentGrant, error) {
	if store.grant == nil {
		return nil, nil
	}

	return []model.PaymentGrant{*store.grant}, nil
}

type fakeVerifier struct{}

func (fakeVerifier) Verify(publicKey, message, signature string, expectedKeyHash common.Hash) bool {
	keyBytes := common.FromHex(publicKey)
	if common.HexToHash(agentsvc.HashPublicKey(keyBytes)) != expectedKeyHash {
		return false
	}

	parsed, err := mldsa.NewPublicKey(mldsa.MLDSA65(), keyBytes)
	if err != nil {
		return false
	}

	return mldsa.Verify(parsed, []byte(message), common.FromHex(signature), nil) == nil
}

type fakeNonces struct {
	used map[string]bool
}

func (nonces *fakeNonces) ConsumeNonce(ctx context.Context, address string, nonce string, now time.Time) (bool, error) {
	if nonces.used[nonce] {
		return false, nil
	}

	nonces.used[nonce] = true

	return true, nil
}

// fakeChain implements external.Client, external.DigestReader and
// external.SessionReader, and counts every Relay.
type fakeChain struct {
	session    external.Session
	relays     int
	last       external.RelayPayment
	dailySpend uint64
	revoked    []string
	granted            []external.SessionGrant
	lastGrant          external.SessionGrant
	lastGrantSignature []byte
}

func (chain *fakeChain) TokenMeta(ctx context.Context) (string, uint8, error) {
	return "tUSD8", 6, nil
}

func (chain *fakeChain) MerchantCount(ctx context.Context) (uint64, error) {
	return 0, nil
}

func (chain *fakeChain) Merchants(ctx context.Context, limit uint64) ([]external.Merchant, error) {
	return nil, nil
}

func (chain *fakeChain) PaymentLog(ctx context.Context, txHash string, to string, amount uint64) (string, uint, uint64, time.Time, error) {
	return "0x00000000000000000000000000000000000000aa", 0, 1, time.Now().UTC(), nil
}

func (chain *fakeChain) RevokeSession(ctx context.Context, account string, key string, nonce *big.Int, deadline uint64, signature []byte) (string, error) {
	chain.revoked = append(chain.revoked, key)
	return "0xfake-revoke", nil
}

func (chain *fakeChain) SetSessionBySig(ctx context.Context, grant external.SessionGrant, signature []byte) (string, error) {
	chain.granted = append(chain.granted, grant)
	chain.lastGrant = grant
	chain.lastGrantSignature = signature

	return "0xfake-grant", nil
}

func (chain *fakeChain) Balance(ctx context.Context, address string) (uint64, error) { return 420_000, nil }

func (chain *fakeChain) Session(ctx context.Context, address string) (external.Session, error) {
	session := chain.session
	session.SpentToday = chain.dailySpend

	return session, nil
}

func (chain *fakeChain) Relay(ctx context.Context, payment external.RelayPayment) (string, error) {
	chain.relays++
	chain.last = payment

	return "0xrelayedtx", nil
}

func (chain *fakeChain) Merchant(ctx context.Context, merchantID uint64) (external.Merchant, error) {
	return external.Merchant{MerchantID: merchantID, Active: true, Payout: testPayTo, DefaultCategory: 1}, nil
}

func (chain *fakeChain) AccountKeyHash(ctx context.Context, account string) (common.Hash, error) {
	return common.Hash{}, nil
}

func (chain *fakeChain) AccountVerifier(ctx context.Context, account string) (common.Address, error) {
	return common.Address{}, nil
}

func (chain *fakeChain) AccountAddress(ctx context.Context, pkHash string, salt string) (common.Address, error) {
	return common.Address{}, nil
}

func (chain *fakeChain) ExecuteAccount(ctx context.Context, call external.AccountCall) (string, error) {
	return "", nil
}

func (chain *fakeChain) DeployAccount(ctx context.Context, pkHash string, salt string) (string, error) {
	return "", nil
}

func (chain *fakeChain) PayDigest(ctx context.Context, payment external.RelayPayment) (common.Hash, error) {
	return common.HexToHash("0x" + strings.Repeat("aa", 32)), nil
}

func (chain *fakeChain) ReceiptDigestFor(ctx context.Context, payment external.RelayPayment) (common.Hash, error) {
	return common.HexToHash("0x" + strings.Repeat("bb", 32)), nil
}

func (chain *fakeChain) SessionMerchant(ctx context.Context, account string, sessionKey string, merchantID uint64) (bool, error) {
	return true, nil
}

func (chain *fakeChain) SessionPayout(ctx context.Context, account string, sessionKey string, merchantID uint64) (common.Address, error) {
	return common.HexToAddress(testPayTo), nil
}

// fakeCheckout is the production subscriber's shape over a fake chain: it calls
// Chain.Relay and returns a receipt, so a test counts real relay attempts.
type fakeCheckout struct {
	chain *fakeChain
	calls int
	last  customer.RelayInput
}

func (checkout *fakeCheckout) SubmitRelay(ctx context.Context, account string, input customer.RelayInput) (model.Receipt, error) {
	checkout.calls++
	checkout.last = input

	txHash, err := checkout.chain.Relay(ctx, external.RelayPayment{
		Account: account, Signer: input.Signer, MerchantID: input.MerchantID, To: input.To,
		Amount: input.Amount, Category: input.Category, ItemsHash: input.ItemsHash, IssuedAt: input.IssuedAt,
		ReceiptDigest: input.ReceiptDigest, DecisionHash: input.DecisionHash, Nonce: input.Nonce,
		Deadline: input.Deadline, Signature: input.Signature,
	})
	if err != nil {
		return model.Receipt{}, err
	}

	return model.Receipt{
		Digest: input.ReceiptDigest, TxHash: txHash, Account: account, Signer: input.Signer,
		MerchantID: input.MerchantID, To: input.To, Amount: input.Amount, Status: "verified",
	}, nil
}

func appStatus(err error) int {
	var appError *apperror.AppError
	if ok := asAppError(err, &appError); ok {
		return appError.StatusCode
	}

	return 0
}

func asAppError(err error, target **apperror.AppError) bool {
	if err == nil {
		return false
	}

	if appError, ok := err.(*apperror.AppError); ok {
		*target = appError
		return true
	}

	return false
}
