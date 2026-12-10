# PhilaePay — Finishing the Agent

| | |
|---|---|
| **Version** | 1.3 |
| **Status** | Draft for review |
| **Date Created** | 2026-12-09 |
| **Last Updated** | 2026-12-09 |

| Version | Date | Change |
|---|---|---|
| 1.3 | 2026-12-09 | Approved with one correction: the receipt adapter is not reshaped, it is deleted. `AgentData` already implements the receipt read from `transfers`; `SubscriptionService` takes that reader directly, so `receipt_reader.go` has no reason to exist. |
| 1.2 | 2026-12-09 | The renewal loop is not a file inside the role-agent folder. It becomes `service/renewal/renewal_service.go`, its own service package that depends on the executor rather than living beside it. |
| 1.1 | 2026-12-09 | Added the sections a plan needs to be executable: Impacted Files, Code Shape, UI/UX, Flowchart. Problem Statement rewritten without internal references. |
| 1.0 | 2026-12-09 | Initial plan. |

---

## 1. Problem Statement

The agent answers questions about real money and explains what is due, but it cannot act on a bill. The authorization path from the owner to the agent is unreachable at both ends: the session lookup is keyed to a signer that does not match the agent, and the app offers no way to grant a session in the first place. Nothing revisits a bill when its due date arrives, so the promise of an assistant that pays on time has no mechanism behind it. What the agent does read is also weaker than it looks — a bill carries an address where a merchant name belongs, and the payment history it reasons over is truncated without a signal.

The result is an assistant that can describe an account accurately but cannot be entrusted with it.

## 2. Scope

In: the items in §3, their tests, and the routes they need.
Out: chat memory on the server, usage attestations, and the billing side, which is a separate piece of work.

## 3. Feature Description

Each item below is a claim the product makes that the code cannot support yet. The heading states what is wrong; the fix states what has to be true.

### 3.1 The session key comes from the wrong place (P0)

The chain client is constructed with an independently configured session key, and that value is not the agent signer's key hash. `Chain.Session` therefore reads `sessions(account, <wrong key>)`, which can never be active, and `PayBill` rejects at `executor_service.go:536` with `agent_key_mismatch` even when the owner has registered a session for the real key.

**Fix.** The signer is the authority: at boot, read `Signer.KeyHash()` and pass that to the chain client. The independent session-key input is removed; if the signer is unconfigured the chain client gets an empty key and `CanPay` is false.

### 3.2 The owner cannot grant a session (P0)

`setSession` and `setSessionBySig` exist on the router and nothing in the app calls them. Until that exists, the executor refuses every payment for every account.

**Fix.** The same shape as the revoke path that already works: the device reads `sessionGrantDigest` from the contract, signs it with the owner's ML-DSA key, and the server relays `setSessionBySig` with the relayer paying gas. The grant UI lives on `/app/agent`.

### 3.3 Nothing pays "later" (P0)

`PayBill` is reachable only from `POST /agent/executor/pay` and the executor's tool. The renewal flag in config is referenced nowhere.

**Fix.** A worker inside the API process, next to the indexer, that every `RENEWAL_INTERVAL_SECONDS` selects due bills and calls the same `PayBill` with **no** `Approval`. Only a live `payment_grants` row can authorize it, so the consent rule is unchanged. The worker never calls the model.

### 3.4 Bills carry an address instead of a name (P1)

`TransferService.Label` names a bill `Subscription #<id>` or the payee address, because it never reads the registry. The agent then says "0x14B1… renews" to the owner.

**Fix.** `TransferService` takes `Chain`; when `merchant_id` is set it reads `Merchant(id)` for the name and payout. The registry payout replaces `transfer.to` when it differs, because that is the address the router will pay.

### 3.5 The receipts cap is silent (P1)

`AgentData.Receipts` calls `ListReceipts(..., 500)`, and the detector reads through the adapter instead of through `AgentData` itself. An account with more rows loses history with no signal, and subscription detection sees less than it claims.

**Fix.** Delete the adapter and wire the detector to `AgentData`; page through `(block_time, log_index)` until the window is covered, with a named ceiling that logs once when reached.

## 4. Impacted Files

```text
backend/
├── src/config/config.go                        [MODIFY] drop SessionKey; add RenewalInterval, RenewalWindowDays, ReceiptsPageSize
├── src/bootstrap/app.go                        [MODIFY] build the signer before the chain, pass Signer.KeyHash(); start the worker
├── src/service/external/chain_service.go       [MODIFY] SetSessionBySig, SessionGrant type, paged ListReceipts query
├── src/service/agent/session_service.go        [MODIFY] Grant(ctx, account, grant, signature) -> txHash
├── src/http/handlers/agent/session.go          [MODIFY] + GrantSession
├── src/http/routes/agent/router.go             [MODIFY] + POST /session/grant
├── src/service/renewal/renewal_service.go      [NEW] the loop in §3.3, its own package
├── src/service/customer/transfer_service.go    [MODIFY] Chain field; merchant name and payout on the bill
├── src/service/agent/receipt_reader.go         [DELETE] AgentData already reads receipts from transfers
├── src/service/agent/data_service.go           [MODIFY] paged reads; satisfies the detector's receipt reader
└── src/repository/transfer_repository.go       [MODIFY] ListReceiptsAfter(cursor)

frontend/
├── lib/chain.ts                                [MODIFY] sessionGrantDigest + signSessionGrant
├── lib/api.ts                                  [MODIFY] grantAgentSession
├── hooks/queries.ts                            [MODIFY] useGrantAgentSession (invalidates session)
├── lib/types.ts                                [MODIFY] SessionGrantInput, GrantLimits
└── app/app/agent/page.tsx                      [MODIFY] grant sheet: caps, merchants, expiry, sign
```

Reuse check for `[NEW]`:

- **`src/service/renewal/renewal_service.go`** — read: `indexer/indexer.go` (the in-process loop pattern with `Interval`, context cancellation and logging), `service/agent/executor_service.go` (the call it must make), `repository/bill_repository.go` (`ListByAccount` exists, but selection by `next_due` and `payment_id IS NOT NULL` does not). It is a separate package because it is a service, not a role: it depends on the executor instead of living inside the folder that holds the three agents and their tools, which keeps that folder to the agents and nothing else.

No new model and no new table: every column the worker needs already exists (`bills.next_due`, `bills.payment_id`, `bills.status`, `payment_grants`).

## 5. Code Shape

```go
// chain: the grant is built by the device, relayed by the server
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

func (client *RPCClient) SetSessionBySig(ctx context.Context, grant SessionGrant, signature []byte) (string, error)

// session service
func (service *SessionService) Grant(ctx context.Context, account string, grant external.SessionGrant, signature string) (RevokeView, error)

// service/renewal: a service of its own, not a file in the role-agent folder
type RenewalService struct {
    Bills    *repository.BillRepository
    Executor *agentsvc.ExecutorService
    Interval time.Duration
    Window   int
}

func (service *RenewalService) Run(ctx context.Context)

// transfer service gains the registry
func (service *TransferService) merchant(ctx context.Context, merchantID uint64) (name string, payout string, ok bool)

// paging
func (repository *TransferRepository) ListReceiptsAfter(ctx context.Context, account string, afterBlock uint64, afterLog uint, limit int) ([]model.Transfer, error)
```

`RenewalService.Run` selects `bills` with `status='active' AND payment_id IS NOT NULL AND next_due <= now + window`, calls `Executor.PayBill` with `Approval` nil, and logs the refusal code when consent is missing. `NextDue` advances inside `PayBill`, so the same bill leaves the selection after one payment.

`Grant` validates `deadline > now`, `expiresAt > now`, caps non-zero and merchants non-empty, then relays. It does not verify the signature itself: the router does, against the account.

## 6. UI/UX Changes

`/app/agent` gains one sheet, reached from the existing session card:

- **Caps** — per payment, daily, total, in tUSD8, each with the amount the owner types.
- **Merchants** — list from the registry with name, payout and category; the owner ticks the ones the agent may pay.
- **Expiry** — date picker, default 30 days.
- **Sign** — "Allow the agent to pay" reads the digest, signs on the device, posts, and shows the transaction hash. While signing the button is disabled and labelled.

The card that already shows "Agent may pay until … / spent of cap" becomes truthful once a grant exists; before that it says "No session" with a link to the sheet.

## 7. Flowchart

```text
owner taps Allow
  └─ sessionGrantDigest(grant)        [contract]
       └─ sign with ML-DSA            [device]
            └─ POST /agent/session/grant
                 └─ router.setSessionBySig   [relayer pays gas]
                      └─ sessions(account, agentKeyHash).active = true

worker tick
  └─ bills where next_due <= now + window and payment_id is not null
       └─ PayBill(no Approval)
            ├─ no live grant        -> log approval_required, skip
            ├─ cap/allowlist/expiry -> log the code, skip
            └─ granted              -> sign, relay, next_due += interval
```

## 8. Definition of Done

1. With the agent seed configured, the chain client reads sessions with the signer's `PK_HASH`; the independent session-key setting no longer exists in config, `.env` or docs.
2. `POST /agent/session/grant` returns the transaction hash of `setSessionBySig`, and `/app/agent` offers the grant with caps shown before signing.
3. A bill inside the window with a live grant is paid once; the same bill is not paid twice; a bill without a grant is skipped with a log line and no model call.
4. A bill created from a payment with `merchant_id` carries the merchant's name and the registry payout.
5. Receipts are paged, not cut at a fixed number; the ceiling logs when reached.
6. `go build ./...`, `go vet ./...`, `go test ./...`, `npx tsc --noEmit` and `npx next build` pass, with tests for 1, 3 and 5.

## 9. Verification Plan

**Step 1 — unit tests**

```bash
cd backend && go test ./src/tests/... -run 'SessionKey|Worker|Receipts|Label' -count=1
```

Expected: the fake chain records the key it was asked for and it equals the signer's hash; the worker pays a due bill exactly once and skips one without a grant; paging returns more than the page size when the window has more rows.

**Step 2 — grant on chain**

```bash
curl -sX POST localhost:8080/api/v1/agent/session/grant -H "Authorization: Bearer $TOKEN" -d @grant.json
cast call $ROUTER "sessions(address,bytes32)((bytes32,uint128,uint128,uint128,uint128,uint32,uint64,uint64,uint128,bool))" \
  $ACCOUNT $AGENT_KEY_HASH --rpc-url $RPC
```

Expected: `active=true` with the caps and expiry the owner signed, keyed by the agent's hash.

**Step 3 — the worker**

```bash
curl -s localhost:8080/api/v1/customer/bills -H "Authorization: Bearer $TOKEN"
```

Expected: a bill inside the window is paid after one tick when a grant exists, and `nextDue` moves by its interval.

## 10. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| D-1 | Merchant list in the grant sheet: read the registry, or accept typed ids | §6 | Read the registry (it carries name, payout, category) and let the owner filter. |
| D-2 | Worker cadence and due window | §3.3 | Poll every 60 s; window three days, matching the analyzer's existing constant. |
| D-3 | Grant sheet source for the allowlist: the bills the owner already labelled, or the whole registry | §6 | Read the whole registry, because the agent may need a merchant that has no bill yet. |
