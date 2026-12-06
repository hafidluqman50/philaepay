# PhilaePay — Go Backend

| | |
|---|---|
| **Version** | 1.2 |
| **Status** | Approved |
| **Date Created** | 2026-12-02 |
| **Last Updated** | 2026-12-02 |

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-02 | Initial backend plan, written against `0001` v2.1 and `0002` v1.6 |
| 1.1 | 2026-12-02 | Review X1–X5 and B1–B6: 0.085 dataset; session lifecycle; real seed; transfer/activity indexer; one decision path; key ordering by `(block, log index)`; wallet auth; renewal worker; mock routes; gas price; single executor key. Coding style applied. Approved |
| 1.2 | 2026-12-02 | Patch P1–P5, B7–B9: top-ups 0.48; block-time statement; categories 0.15/0.10; demo-day bills; `DEMO_MNEMONIC` seed-only; address labels; checkout auth; no log-order linking; `DEV_OTP`. Approved |

---

## 1. Problem Statement

The contracts move tUSD8 and emit a receipt digest, but nothing turns that into a product. The merchant's ML-DSA receipt is not verified, the usage attestation is not verified, there is no statement, no bills, no analyzer, no executor, no onboarding, no activity feed and no API for the app.

The backend indexes Aevum, verifies signatures against the key active at the signature position, stores readable receipts and transfers, and exposes the statement, bills, analyzer, executor, session and onboarding endpoints. It holds **no user key and no user funds**.

## 2. Definition of Done

1. `go test ./...` and `go vet ./...` pass; `go build` produces one binary.
2. Layout is exactly PulsarFi: `main.go` calls `app.Run()`; code under `src/{app,config,http,service,repository,model,contracts,abi,logger}`; `migrations/`; `test/`. No `cmd/`, no `internal/`.
3. Every endpoint in §3.8 is implemented with the documented shape.
4. A real tUSD8 payment on Aevum is submitted as a **legacy type-0** transaction and stored `verified` only after the digest and ML-DSA signature both pass.
5. A receipt is verified with the key active at `(block_number, log_index)`, rebuilt from `MerchantRegistered` / `MerchantUpdated`; a same-block rotation before the payment wins, and a later key does not verify an old receipt.
6. A usage attestation is verified with the key active at **`issuedAt`**; without one the analyzer makes no usage claim.
7. The statement In/Out comes from indexed tUSD8 transfers; categories come from verified receipts; "No receipt" is an outgoing transfer with no router receipt.
8. `GET /activity` and `GET /account` feed Home; the frontend never calls the RPC for the balance.
9. The analyzer persists one pending decision per finding, idempotent on `kind + merchantId + cycle`, and returns `decisionId`.
10. One stop path only: `POST /agent/decisions/{id}` with `action=stop` performs the stop side effects; `POST /executor/stop` does not exist.
11. Stop is off-chain: decision record, mock cancel, executor refuses future renewals, no transaction.
12. A due autopay bill is paid by the renewal worker through the executor; a dev-only mock renewal drives the over-cap refusal.
13. Session creation and revoke are real: `GET /agent/session` reads chain, `POST /agent/session` relays `setSessionBySig` plus the tUSD8 permit for `totalCap`, `POST /agent/session/revoke` relays `revokeSessionBySig`.
14. Wallet-only users can authenticate through `POST /auth/nonce` + `POST /auth/wallet`; every account-scoped endpoint checks token address = account.
15. The server stores only `email ↔ address`; no private key, seed, password or plaintext key material in logs.
16. The demo dataset in §3.10 matches `0001` §6.5 exactly.
17. `docs/RECEIPT_SPEC.md` matches the Go verifier and the Solidity `abi.encode` digest; one shared Go/Solidity vector passes.
18. The faucet is once per address per 24 hours, with no balance-based refusal; the seed does not claim it within 24 hours before Demo Day.

## 3. Feature Description

### 3.1 Stack, layout and style

- Go 1.23, Gin, GORM + SQLite, go-ethereum.
- ML-DSA-65 behind `service/external.MLDSA` (QDay PQC SDK, pure-Go fallback).
- Email behind `service/external.Email` (Resend or SES; dev OTP fallback).

**Coding style is mandatory** (owner's `coding-style-skill`):

- Four spaces, never tabs; do not run `gofmt` in the loop (it rewrites to tabs); run it only when asked.
- Imports: stdlib + own module in group one, a blank line, third-party in group two.
- `ctx context.Context` first; receivers are `service`, `repository`, `handler`; loop variables are descriptive (`merchantIndex`, not `i`).
- One service per workflow; the public method is the only entry point; steps are private methods in the same service; guard clauses at the top, one nesting level; extract at the third use.
- Handler parses and validates, calls **one** service, and maps the response. No query, no business rule, no transaction.
- Repository is the only code that touches the database; the service owns transactions.
- One `AppError` type with `Message`, `StatusCode` and an optional `Code`; message `"<scope>: <what failed>"`, lowercase, no trailing period; the cause is wrapped; no per-failure constructors.
- No comments except a parameter docblock; no `Debug` logs; no helpers/utils package.
- Tests use stdlib `testing` in `test/`, no testify; fakes are handwritten; names state the guarantee.
- Money is `uint64` base units in the domain and a decimal string in JSON; never `float64`.
- Config: `DEMO_MNEMONIC` (seed subcommand only), `SEED_FUNDER_ADDRESS`, `RENEWAL_WORKER_ENABLED`, `DEV_OTP`, `MOCK_MERCHANTS`, `MOCK_BILLS`, `GAS_PRICE_FLOOR_WEI`.

```text
backend/
├── main.go
├── go.mod
├── Dockerfile
├── .env.example
├── migrations/0001_init.sql
├── test/
│   ├── mock/merchants.json
│   ├── mock/keys/
│   └── integration/
└── src/
    ├── app/app.go, bootstrap.go
    ├── config/config.go
    ├── http/
    │   ├── handlers/
    │   │   ├── onboarding_handler.go
    │   │   ├── auth_handler.go
    │   │   ├── checkout_handler.go
    │   │   ├── statement_handler.go
    │   │   ├── receipt_handler.go
    │   │   ├── bills_handler.go
    │   │   ├── analyzer_handler.go
    │   │   ├── executor_handler.go
    │   │   ├── decision_handler.go
    │   │   ├── session_handler.go
    │   │   ├── activity_handler.go
    │   │   ├── account_handler.go
    │   │   └── mock_handler.go
    │   ├── middleware/auth_middleware.go, logging_middleware.go, recovery_middleware.go
    │   ├── request/
    │   ├── response/response.go, errors.go
    │   └── routes/routes.go
    ├── service/
    │   ├── service_registry.go
    │   ├── auth/request_nonce_service.go, wallet_login_service.go
    │   ├── checkout/create_intent_service.go, submit_payment_service.go, verify_payment_service.go
    │   ├── statement/monthly_service.go
    │   ├── analyzer/analyze_service.go
    │   ├── executor/pay_bill_service.go, renewal_worker.go
    │   ├── session/get_session_service.go, create_session_service.go, revoke_session_service.go
    │   ├── merchant/register_service.go, key_at_service.go
    │   ├── onboarding/request_code_service.go, verify_code_service.go, bind_address_service.go, claim_faucet_service.go
    │   ├── bills/list_service.go, set_autopay_service.go
    │   ├── usage/get_service.go, verify_service.go
    │   ├── decisions/decide_service.go, create_decision_service.go
    │   ├── activity/list_service.go
    │   ├── account/get_service.go
    │   └── external/mldsa.go, email.go
    ├── repository/
    │   ├── repository_registry.go
    │   ├── account_repository.go
    │   ├── merchant_repository.go
    │   ├── receipt_repository.go
    │   ├── transfer_repository.go
    │   ├── usage_repository.go
    │   ├── bill_repository.go
    │   ├── decision_repository.go
    │   ├── reminder_repository.go
    │   └── auth_nonce_repository.go
    ├── model/
    ├── contracts/chain_client.go, chain_indexer.go, relayer.go, events.go
    ├── abi/router_abi.go, registry_abi.go, erc20_abi.go
    └── logger/logger.go
```

### 3.2 Data model (SQLite via GORM)

| Table | Key columns | Purpose |
|---|---|---|
| `accounts` | `email`, `address`, `created_at`, `last_login_at` | Email ↔ public address only |
| `email_codes` | `email`, `code_hash`, `expires_at`, `consumed` | One-time login code |
| `auth_nonces` | `address`, `nonce`, `issued_at`, `expires_at`, `consumed` | Wallet EIP-712 login |
| `merchants` | `merchant_id`, `owner`, `payout`, `public_key_hash`, `metadata_uri`, `default_category`, `category_mask`, `active`, `updated_block` | Chain registry cache |
| `merchant_keys` | `merchant_id`, `public_key`, `key_hash`, `valid_from_block`, `valid_from_log_index`, `valid_from_time`, `valid_to_block`, `valid_to_log_index`, `valid_to_time` | Key history for at-position and at-time |
| `receipts` | `digest`, `tx_hash`, `block_number`, `log_index`, `block_time`, `account`, `signer`, `agent_id`, `merchant_id`, `to`, `amount`, `category`, `items_hash`, `issued_at`, `decision_hash`, `status`, `key_hash` | Verified/unverified readable payments |
| `receipt_items` | `digest`, `name`, `quantity`, `unit_amount`, `line_amount` | Off-chain line items |
| `transfers` | `tx_hash`, `log_index`, `block_number`, `block_time`, `from`, `to`, `amount`, `receipt_digest`, `kind` | Statement In/Out, activity, top-ups, no-receipt rows |
| `usage_attestations` | `id`, `merchant_id`, `account`, `last_used_at`, `issued_at`, `signature`, `public_key`, `status` | Verified "last used" evidence |
| `address_labels` | `address`, `label` | Orbit Studio, Demo faucet, funder |
| `bills` | `id`, `account`, `merchant_id`, `name`, `amount`, `next_due`, `autopay`, `category`, `status`, `last_used_at` | Subscriptions, utilities, income |
| `decisions` | `id`, `account`, `kind`, `merchant_id`, `cycle`, `finding_key`, `question`, `action`, `hash`, `status`, `suppressed_until`, `created_at`, `decided_at` | One pending decision per finding |
| `reminders` | `id`, `account`, `instruction`, `next_check`, `status` | P1 |
| `faucet_claims` | `address`, `amount`, `claimed_at` | 24 h rate limit |
| `seed_runs` | `name`, `demo_day`, `completed_at` | Idempotent `seed` |
| `indexer_state` | `name`, `last_block` | Deploy block and cursor |

- Money is `uint64` base units. JSON amounts are decimal strings. No `float64`.
- Times are UTC. Statement months are UTC calendar months.
- `receipts.status` is `verified`, `unverified` or `invalid`; only `verified` renders green.
- `transfers.receipt_digest` is null for salary, faucet and 0x8f3a; those rows have no receipt route.

### 3.3 Chain indexer, key history and transfers

`contracts/chain_indexer.go` polls HTTPS (no WebSocket), chunks `eth_getLogs` to at most 1,000 blocks, and starts at the recorded deploy block. Every event carries `block_number`, `block_time` and `log_index`.

| Event | Effect |
|---|---|
| `MerchantRegistered` | Insert merchant; open a key row at `(block, log index, time)` |
| `MerchantUpdated` | Close the current key row at `(block, log index, time)`; open a new one; update the cache |
| `MerchantDeactivated` | `active = false` |
| `SessionSet` / `SessionRevoked` | Cache for `GET /agent/session`; the chain is the source |
| `ReceiptPaid` | Store the digest, `block_number`, `log_index`, `block_time`, `decision_hash`, `agent_id` |
| tUSD8 `Transfer` where `from` or `to` is a known account | Store the transfer; classify `topup` when the sender is the faucet or `SEED_FUNDER_ADDRESS`; link a receipt by `(tx_hash, to, amount)` |

- When an account binds after a transfer happened, backfill that account's transfers from the deploy block in 1,000-block chunks.
- A `ReceiptPaid` is not trusted alone; §3.4 verifies it.
- `receipt_digest` linking: match `(tx_hash, to, amount)` regardless of `log_index`; do not rely on log order. Two candidates means unlinked plus a log line.
- Top-ups (`kind=topup`) are excluded from statement In/Out and categories; activity shows them as "Top up", and the faucet row keeps "Demo faucet". Activity `counterparty` resolves merchant name → `address_labels` → shortened address.

**Key at a payment position (B1):**

`KeyAtPosition(merchantID, blockNumber, logIndex)` selects the key row with the greatest `(valid_from_block, valid_from_log_index) <= (blockNumber, logIndex)`, and rejects if `(valid_to_block, valid_to_log_index) <= (blockNumber, logIndex)`.

- A `MerchantUpdated` before the payment in the same block wins because its `log_index` is lower.
- Time is not used for receipt verification.
- `KeyAtTime(merchantID, issuedAt)` is used **only** for usage attestations: greatest `valid_from_time <= issuedAt`, not closed before `issuedAt`.
- The full 1,952-byte key comes from `metadataURI`; `keccak256(publicKey)` must equal the hash active at that position.
- If no key is valid, the record is `invalid`; never fall back to the current key.

### 3.4 Receipt verification

`VerifyPaymentService.Execute(ctx, txHash, input)`:

1. Fetch the transaction and receipt; require success.
2. Parse `ReceiptPaid`; require exactly one event for this tx.
3. Recompute the digest in Go with `abi.Encode` and the exact `RECEIPT_TYPEHASH` from `0002`.
4. Require event digest = Go digest = `input.digest`.
5. Require the input fields to equal the event fields.
6. `KeyAtPosition(merchantID, blockNumber, logIndex)`; require `keccak256(publicKey) == keyHash` and the merchant active at that position.
7. Verify the ML-DSA-65 signature over the digest.
8. Store `verified` only when all pass; `invalid` on mismatch/tamper; `unverified` when no merchant receipt was supplied.
9. Reject a duplicate digest.

- The merchant receipt comes from the mock merchant in the demo; in production from the merchant server.
- The router does not verify ML-DSA; the backend is the verifier and the UI never upgrades a row without it.

### 3.5 Usage attestation

```text
PhilaePay.Usage.v1(uint256 chainId,address router,uint256 merchantId,address account,uint64 lastUsedAt,uint64 issuedAt)
```

- Digest: `keccak256(abi.encode(USAGE_TYPEHASH, chainId, router, merchantId, account, lastUsedAt, issuedAt))`.
- Verify with `KeyAtTime(merchantID, issuedAt)`.
- Reject an attestation older than **7 days** for a "not used since" claim.
- `lastUsedAt` is a signed claim and may be any past time; `issuedAt` is fresh.
- `verified` only after signature and key hash pass; otherwise no usage finding.

### 3.6 Checkout, relayer, session, executor and gas

**Checkout:** `POST /checkout/intent` and `POST /checkout/submit` require a token; `token.address == pay.account`. They create the intent and return the EIP-712 `Pay` typed data + digest. The user signs `Pay` and optionally a permit; `POST /checkout/submit` receives `pay`, `signature`, optional `permit`, and the merchant receipt. The relayer sends `pay` or `payWithPermit` as a legacy type-0 transaction, waits, then calls §3.4. `POST /merchants` is dev-only behind `MOCK_MERCHANTS`.

**Relayer:** one serialized worker; `PendingNonceAt`; retry only on `nonce too low`; `eth_gasPrice` with `GAS_PRICE_FLOOR_WEI`, never a hardcoded 1 gwei; simulate gas first. On revert, decode the custom error (`AmountAboveSessionCap`, `TotalCapExceeded`, `PinnedPayoutMismatch`, …) into a stable `AppError`.

**Session (X2):**

- `GET /agent/session` reads `sessions(account, sessionKey)` and `sessionMerchants` from chain and returns `{active, perPaymentCap, dailyCap, totalCap, spentTotal, expiresAt, sessionKey, merchants[]}`.
- `POST /agent/session` takes `{grant, merchantIds, signature, permit}`; fields of `grant` match `0002` exactly; the backend checks `token.address == grant.account`, relays the tUSD8 `permit(account, router, totalCap, …)` as legacy, then relays `setSessionBySig(grant, merchantIds, signature)`. Two legacy transactions; no `approve` transaction; the user holds no gas. The allowance must cover `totalCap`.
- `POST /agent/session/revoke` takes `{revoke, signature}` with `SessionRevoke` fields matching `0002`; relays `revokeSessionBySig`.
- The grant screen is **P1** and not in the design. In P0 the demo account's session is created by the seed; `GET` feeds the red card.
- One executor session key serves the single demo account in P0; per-account keys are P1. Executor and decision endpoints require the owner's token.

**Executor:** `POST /executor/pay` `{billId, decisionId?}`. Stopped → `409 stopped`; autopay off and no approved decision → `409 approval_required`; over cap → the router reverts, return the decoded error and do not retry. Build `Pay` with the pinned payout, `decisionHash`, nonce, deadline and computed digest; sign with the session key; relay; verify. There is no withdraw endpoint.

### 3.7 Analyzer, decisions, renewal worker

**Analyzer** reads verified receipts, verified usage attestations, transfers and bills. Rules:

1. **Spend above income**: non-income out > income for the month. Question only.
2. **Price increase**: two most recent verified receipts for the same merchant, current > previous. Question with both receipt IDs.
3. **Unused subscription**: bill renews within 3 days, autopay on, and a verified usage attestation says `lastUsedAt` is older than the last payment (or 30 days). Question only; no attestation → no finding.
4. **Reminders (P1)**.

Findings are persisted as a **pending decision**, idempotent on `kind + merchantId + cycle`; each finding returns `decisionId`. `GET /analyzer/findings?month=` returns the last stored run; Home reads it. Only the Agent screen calls `POST /analyzer/run`.

**Decision hash** (executor payments only):

```text
DECISION_TYPEHASH = keccak256("PhilaePay.Decision.v1(uint256 chainId,address router,address account,uint256 decisionId,uint256 merchantId,uint8 action,uint64 decidedAt)")
```

`action`: `1=stop`, `2=keep`, `3=approve`, `4=autopay`. Hash = `keccak256(abi.encode(DECISION_TYPEHASH, chainId, router, account, decisionId, merchantId, action, decidedAt))`.

**One stop path (X5):**

- `POST /agent/decisions/{id}` with `action=stop` performs the side effects: bill stopped, mock cancel, no tx, `decisionHash` stored.
- `POST /agent/decisions` `{billId, action}` creates a decision for Bills → "Stop this subscription" when no finding exists; action stop has the same side effects.
- `keep` suppresses the finding until the next cycle; toast "Kept. I will ask again next month."
- `POST /executor/stop` does not exist.
- An autopay decision is created by the backend when the per-bill switch is on; its hash goes into the renewal `Pay`.

**Renewal worker (B3):** `Start(ctx)`/`Stop()` with a ticker; every minute it lists due bills with autopay on and not stopped, and calls `PayBillService.Execute`; serialized. `RENEWAL_WORKER_ENABLED=false` for the demo account until after Demo Day, so it does not pay CloudBox before the stage. A labelled dev-only `POST /mock/bills/{id}/renew` `{amount?}` sets the next amount (0.080) and triggers the executor, so the stage sees the router revert; disabled in production.

### 3.8 API

| Method | Path | Request | Response |
|---|---|---|---|
| `POST` | `/auth/nonce` | `{address}` | `{nonce, issuedAt, typedData}` |
| `POST` | `/auth/wallet` | `{address, nonce, issuedAt, signature}` | `{token}` |
| `POST` | `/onboarding/email/code` | `{email}` | `204` |
| `POST` | `/onboarding/email/verify` | `{email, code}` | `{token}` |
| `POST` | `/onboarding/bind` | `{email, address, nonce, deadline, signature}` (EIP-712 `Bind`, token required) | `{address}` |
| `POST` | `/onboarding/faucet` | `{address}` (token) | `{txHash, amount}` |
| `GET` | `/account` | token | `{address, balance}` |
| `GET` | `/activity?limit=20` | token | `{items: [{kind: in|out|topup, counterparty, amount, time, digest?, status?}]}` |
| `POST` | `/merchants` | dev only (`MOCK_MERCHANTS`); `{publicKeyHash, metadataURI, defaultCategory, categoryMask, payout}` | `{merchantId}` |
| `GET` | `/merchants/{id}` | — | merchant + metadata URL |
| `POST` | `/checkout/intent` | token; `{merchantId, items[], category}` | `{intentId, pay, digest, typedData, merchantReceipt}` |
| `POST` | `/checkout/submit` | token; `{pay, signature, permit?, merchantReceipt}` | `{txHash, receipt}` |
| `GET` | `/statement?month=YYYY-MM` | token; top-ups excluded from in/out and categories | `{month, in, out, net, categories[], paidBy}` |
| `GET` | `/receipts/{digest}` | token | receipt + items + status |
| `POST` | `/receipts/{digest}/verify` | token | `{status}` |
| `GET` | `/bills` | token | bills + summary (per month, next 7 days) |
| `POST` | `/bills/{id}/autopay` | `{enabled}` | bill |
| `GET` | `/agent/session` | token | session read from chain |
| `POST` | `/agent/session` | `{grant, merchantIds, signature, permit}` | `{txHashes}` |
| `POST` | `/agent/session/revoke` | `{revoke, signature}` | `{txHash}` |
| `POST` | `/analyzer/run` | `{month}` | findings with `decisionId` |
| `GET` | `/analyzer/findings?month=` | token | last stored findings |
| `POST` | `/executor/pay` | `{billId, decisionId?}` | receipt |
| `POST` | `/agent/decisions` | `{billId, action}`; action stop performs the side effects | decision |
| `POST` | `/agent/decisions/{id}` | `{action}`; action stop performs the side effects | decision |
| `POST` | `/reminders` | P1 | reminder |
| `POST` | `/mock/merchants/{id}/receipt` | `{digest}` | signed receipt (labelled, dev only) |
| `GET` | `/mock/merchants/{id}/usage?account=0x…` | query parameter | signed `Usage.v1` (labelled, dev only) |
| `POST` | `/mock/merchants/{id}/cancel` | — | `{cancelled:true}` (labelled, dev only) |
| `POST` | `/mock/bills/{id}/renew` | `{amount?}` | executor result or router error (dev only) |

- `GET /merchants/{id}/usage` and `POST /executor/stop` are removed.
- `POST /merchants` and every `/mock/…` route are dev-only and 404 in production.
- Auth: opaque token (32 random bytes, SHA-256 at rest, 24 h) from email verify or wallet login; Bearer. Checkout requires a token and `token.address == pay.account`.
- Every account-scoped endpoint checks `token.address` against the path/body account; 403 otherwise.
- Errors: one `AppError`; JSON `{error:{code,message}}`; codes include `approval_required`, `stopped`, `session_cap`, `digest_mismatch`, `unverified`, `rate_limited`.
- CORS: `FRONTEND_ORIGIN` only.

### 3.9 Onboarding, wallet auth and faucet

- Email code: 6 digits, hashed, 10-minute TTL, one use, 5 attempts, rate-limited by email and IP. With `DEV_OTP=482915`, development and demo always use 482915; production uses Resend.
- Email verify returns an opaque token; no password reaches the server.
- Wallet login (B2): `POST /auth/nonce` stores a nonce (hashed, 10 min); `POST /auth/wallet` verifies EIP-712 `Login(address account,uint256 nonce,uint64 issuedAt)` and returns the same token kind.
- `/onboarding/bind` requires a token; the browser signs EIP-712 `Bind(address account,string email,uint256 nonce,uint64 deadline)` with the generated key; the server verifies and stores `email ↔ address`. No key material is sent.
- The server never stores a private key, seed or password; no key material in logs.
- Faucet: dedicated key, ≤0.10 tUSD8, once per address per 24 h, legacy type 0; **no balance-based refusal**. The faucet transfer is a `topup`, excluded from statement In/Out. The seed must not claim it within 24 h before Demo Day.
- `DEMO_MNEMONIC` is read only inside the seed subcommand; the HTTP server never reads it.

### 3.10 Seed and canonical dataset

`go run . seed --demo-day=2026-12-15` is dispatched in `app.Run()` (no `cmd/`). It is idempotent via `seed_runs`; `--force` reruns. `DEMO_MNEMONIC` is read **only inside the seed subcommand**; the seed signs the owner's `Pay`, permits and `setSessionBySig` grant, then exits. The HTTP server never reads it (`TestServer_DoesNotLoadDemoMnemonic`). The demo browser profile is restored once with the same words.

Real Aevum transactions for one demo account:

- Top-ups 0.48 (faucet 0.10 + `SEED_FUNDER_ADDRESS` 0.38); top-ups are excluded from statement In/Out and categories.
- Salary 0.30.
- Six groceries: 0.040, 0.020, 0.015, 0.010, 0.010, 0.005 = 0.100.
- Tunes 0.055 and PLN 0.060 paid by the owner.
- Two News+ receipts 0.010 + 0.015, both December, `issuedAt=now`.
- 0x8f3a transfer 0.05 with no receipt.
- Session created with `setSessionBySig` + the tUSD8 permit for `totalCap`; three executor payments Lumen 0.050 + CloudBox 0.020 + News+ 0.015 = **0.085**.
- Bills relative to Demo Day D: CloudBox D+2, News+ D+4, PLN D+8, Lumen D+16, Tunes D+19; CloudBox `lastUsedAt` = D−26; standing instruction next check D+3. `RENEWAL_WORKER_ENABLED=false` for the demo account until after Demo Day. Session expiry 31 Dec.
- `address_labels`: Orbit Studio, Demo faucet, funder.

Canonical values (match `0001` §6.5):

- Balance 0.42 = top-ups 0.48 + salary 0.30 − out 0.36. The live faucet is a top-up (+0.10), not In.
- Statement by **block time**: in 0.30, out 0.36, net −0.06. Categories: subscriptions **0.15, 5** (Lumen 0.050, CloudBox 0.020, News+ 0.010 + 0.015, Tunes 0.055); groceries **0.10, 6**; utilities 0.06, 1; no receipt 0.05, 1.
- Who paid: you **0.275** (News+ 0.010 + Tunes 0.055 + PLN 0.060 + groceries 0.100 + 0x8f3a 0.050); agent **0.085**.
- Session: perPayment 0.06, daily 0.10, total 0.30, spentTotal **0.085**, expires 31 Dec, mask subscriptions + utilities, allowlist Lumen AI, CloudBox, News+, Tunes, PLN Listrik. Card "Spent 0.085 of 0.30"; cap bar 28%.
- Bills summary: per month 0.200, next 7 days 0.035.
- Recent: Lumen **−0.05**; Orbit Studio **+0.30** with no tag; 0x8f3a −0.05 no receipt; Pasar Segar −0.04.
- Headline = `round((out_m − out_{m−1}) / out_{m−1} × 100)`; November has no outflow, so the demo headline is "You spent 0.06 more than you earned."
- Over-cap: Tunes 0.080 > 0.06 → revert.
- New subscriptions: autopay **off**.

`lastUsedAt` is a signed claim and may be any past time; `issuedAt` is `now`; statement rows never bucket by `issuedAt`.

## 4. Impacted Files

All `[NEW]` under `backend/` per §3.1. `[REUSE]`: router ABI and type strings from `0002`; endpoints and dataset from `0001`; PulsarFi layout.

### Reuse check

| Item | Read | Why it cannot serve |
|---|---|---|
| `smart-contract` router and registry | Yes | Moves funds; cannot verify ML-DSA, index transfers or build a statement |
| `0002` EIP-712 type strings | Yes | Reused verbatim in Go |
| `docs/design` prototype | Yes | Needs API data; cannot verify receipts |
| PulsarFi backend | Read | Layout reused; domain code is new |
| No existing Go code | — | First backend |

## 5. Code Shape

### 5.1 Models

```go
type ReceiptStatus string

const (
    ReceiptVerified   ReceiptStatus = "verified"
    ReceiptUnverified ReceiptStatus = "unverified"
    ReceiptInvalid    ReceiptStatus = "invalid"
)

type Receipt struct {
    Digest       string
    TxHash       string
    BlockNumber  uint64
    LogIndex     uint
    BlockTime    time.Time
    Account      string
    Signer       string
    AgentID      string
    MerchantID   uint64
    To           string
    Amount       uint64
    Category     uint8
    ItemsHash    string
    IssuedAt     time.Time
    DecisionHash string
    Status       ReceiptStatus
    KeyHash      string
}

type Transfer struct {
    TxHash        string
    LogIndex      uint
    BlockNumber   uint64
    BlockTime     time.Time
    From          string
    To            string
    Amount        uint64
    ReceiptDigest *string
    Kind          string
}

type Finding struct {
    Kind       string
    MerchantID uint64
    Question   string
    ReceiptIDs []string
    UsageID    *uint64
    DecisionID uint64
    Actions    []string
}
```

### 5.2 Services

```go
func (service *CreateIntentService) Execute(ctx context.Context, input CreateIntentInput) (Intent, error)
func (service *SubmitPaymentService) Execute(ctx context.Context, input SubmitPaymentInput) (Receipt, error)
func (service *VerifyPaymentService) Execute(ctx context.Context, txHash common.Hash, input ReceiptInput) (Receipt, error)

func (service *MonthlyStatementService) Execute(ctx context.Context, account common.Address, month time.Time) (Statement, error)
func (service *AnalyzeService) Execute(ctx context.Context, account common.Address, month time.Time) (Analysis, error)
func (service *PayBillService) Execute(ctx context.Context, input PayBillInput) (Receipt, error)

func (service *GetSessionService) Execute(ctx context.Context, account common.Address) (SessionView, error)
func (service *CreateSessionService) Execute(ctx context.Context, input CreateSessionInput) ([]common.Hash, error)
func (service *RevokeSessionService) Execute(ctx context.Context, input RevokeSessionInput) (common.Hash, error)

func (service *RegisterMerchantService) Execute(ctx context.Context, input RegisterMerchantInput) (uint64, error)
func (service *KeyAtService) AtPosition(ctx context.Context, merchantID uint64, blockNumber uint64, logIndex uint) (PublicKey, error)
func (service *KeyAtService) AtTime(ctx context.Context, merchantID uint64, at time.Time) (PublicKey, error)

func (service *VerifyUsageService) Execute(ctx context.Context, usage Usage) error
func (service *ListBillsService) Execute(ctx context.Context, account common.Address) ([]Bill, error)
func (service *SetAutopayService) Execute(ctx context.Context, input SetAutopayInput) error
func (service *DecideService) Execute(ctx context.Context, input DecisionInput) (Decision, error)
func (service *CreateDecisionService) Execute(ctx context.Context, input CreateDecisionInput) (Decision, error)

func (service *RequestEmailCodeService) Execute(ctx context.Context, email string) error
func (service *VerifyEmailCodeService) Execute(ctx context.Context, email string, code string) (Session, error)
func (service *BindAddressService) Execute(ctx context.Context, input BindInput) error
func (service *ClaimFaucetService) Execute(ctx context.Context, address common.Address) (common.Hash, error)

func (service *RequestNonceService) Execute(ctx context.Context, address common.Address) (Nonce, error)
func (service *WalletLoginService) Execute(ctx context.Context, input WalletLoginInput) (Session, error)
func (service *ListActivityService) Execute(ctx context.Context, account common.Address, limit int) ([]ActivityItem, error)
func (service *GetAccountService) Execute(ctx context.Context, account common.Address) (Account, error)
```

- Receivers are full words; no `s`.
- Each `Execute` is one workflow; private steps are methods of the same service.
- `PayBillService` is called by the executor handler and by `RenewalWorker`; no query.
- `KeyAtService.AtPosition` and `.AtTime` are two explicit methods; no boolean flag.

### 5.3 Errors

```go
type AppError struct {
    Message    string
    StatusCode int
    Code       string
    Cause      error
}

func (appError *AppError) Error() string { return appError.Message }
func (appError *AppError) Unwrap() error { return appError.Cause }
```

- Constructed directly at the failure site: `&AppError{Message: "checkout: receipt digest mismatch", StatusCode: http.StatusConflict, Code: "digest_mismatch"}`.
- No `NewXxxError` constructors, no kind enum.

### 5.4 Call flow

```text
handler -> one service.Execute
service -> repository (only DB) -> SQLite
service -> contracts.Client / Relayer / MLDSA / Email (infra)
service owns the transaction; repository never starts one
```

## 6. UI/UX Changes

None. The backend exposes JSON only; `0004` owns the UI.

## 7. Flowchart

```mermaid
sequenceDiagram
  participant F as Frontend
  participant B as Backend
  participant R as Relayer
  participant C as Aevum
  participant M as Mock merchant

  F->>B: POST /checkout/intent
  B-->>F: Pay typed data + digest
  F->>F: sign Pay (and permit)
  F->>B: POST /checkout/submit
  B->>R: legacy pay
  R->>C: pay / payWithPermit
  C-->>B: ReceiptPaid(digest)
  B->>M: mock receipt (ML-DSA)
  B->>B: KeyAtPosition(block, log index) + verify
  B-->>F: verified receipt

  M->>B: Usage.v1
  B->>B: KeyAtTime(issuedAt) + verify
  B-->>F: usage finding only if verified

  F->>B: Decision stop
  B->>M: mock cancel
  B->>B: bill stopped, no tx
```

## 8. Verification Plan

### 8.1 Tests

| # | Invariant | Test |
|---|---|---|
| B-1 | Digest and every field match the event | `TestVerifyPayment_RejectsMismatch` |
| B-2 | Tampered receipt fails ML-DSA | `TestSigner_RejectsTamperedDigest` |
| B-3 | Receipt verifies with key at payment position, not current | `TestVerifyPayment_VerifiesWithKeyAtPosition` |
| B-4 | Same-block rotation before payment wins; after does not | `TestKeyAt_SameBlockRotation` |
| B-5 | Usage verifies with key at `issuedAt` | `TestVerifyUsage_VerifiesWithKeyAtIssuedAt` |
| B-6 | Unknown key hash rejected | `TestVerifyPayment_RejectsUnknownMerchantKey` |
| B-7 | Duplicate digest rejected | `TestReceiptRepository_RejectsDuplicateDigest` |
| B-8 | Payment without merchant receipt is unverified | `TestStatement_MarksUnverifiedDigest` |
| B-9 | No usage claim without attestation | `TestAnalyzer_NoUsageClaimWithoutAttestation` |
| B-10 | Price increase needs two verified receipts | `TestAnalyzer_PriceIncreaseNeedsTwoReceipts` |
| B-11 | Analyzer returns questions and a decision id | `TestAnalyzer_ReturnsQuestionAndDecision` |
| B-12 | Stop only after owner decision; side effects; no tx | `TestDecideService_StopHasNoTransaction` |
| B-13 | Renewal after stop is refused | `TestExecutor_RefusesRenewalAfterStop` |
| B-14 | Autopay off waits for approval | `TestExecutor_AutopayOffWaits` |
| B-15 | Over-cap renewal returns the router error | `TestExecutor_OverCapReturnsRouterError` |
| B-16 | No withdraw path | `TestExecutor_NoWithdrawPath` |
| B-17 | Server stores no key material | `TestOnboarding_NoKeyMaterial` |
| B-18 | No key material in logs | `TestOnboarding_NoKeyMaterialInLogs` |
| B-19 | Canonical dataset across fixtures | `TestFixtures_CanonicalDataset` |
| B-20 | Faucet once per address per 24 h | `TestFaucet_RateLimit` |
| B-21 | Go digest matches the Solidity vector | `TestReceiptDigestMatchesSolidityVector` |
| B-22 | Stale usage (>7 days) not used | `TestVerifyUsage_RejectsStaleAttestation` |
| B-23 | Relayer sends legacy type 0 | `TestRelayer_SendsLegacyTransactions` |
| B-24 | Wallet login returns a token; account scope enforced | `TestAuth_WalletLoginAndScope` |
| B-25 | Statement matches the canonical dataset (0.36 out; 0.15/0.10/0.06/0.05 categories; 0.275 you; 0.085 agent/spend) | `TestStatement_CanonicalDataset` |
| B-26 | Session read matches chain; create relays permit + grant; revoke relays | `TestSession_ReadCreateRevoke` |
| B-27 | Transfers index In/Out and link receipts | `TestIndexer_IndexesTransfers` |
| B-28 | Activity returns no-receipt rows without a digest | `TestActivity_NoReceiptRows` |
| B-29 | Decision idempotent per kind + merchantId + cycle | `TestAnalyzer_DecisionIdempotent` |
| B-30 | Keep suppresses until next cycle | `TestDecideService_KeepSuppresses` |
| B-31 | Renewal worker pays a due autopay bill | `TestRenewalWorker_PaysDueAutopay` |
| B-32 | Statement buckets every row by block time | `TestStatement_BucketsByBlockTime` |
| B-33 | One executor key only for the demo account | `TestExecutor_SingleDemoSession` |
| B-34 | `GET /account` balance comes from chain | `TestAccount_BalanceFromChain` |
| B-35 | Top-ups are excluded from statement In/Out and categories | `TestStatement_ExcludesTopups` |
| B-36 | Activity returns top-ups as `topup`; label resolution merchant → label → short address | `TestActivity_TopupAndLabels` |
| B-37 | The HTTP server never loads `DEMO_MNEMONIC` | `TestServer_DoesNotLoadDemoMnemonic` |
| B-38 | Checkout requires a token and `token.address == pay.account` | `TestCheckout_RequiresAuth` |
| B-39 | `POST /merchants` is dev-only | `TestMerchants_DevOnly` |
| B-40 | Mock usage takes `?account=` as a query parameter | `TestMockUsage_QueryAccount` |
| B-41 | Receipt-to-transfer linking does not rely on log order | `TestTransferLink_NoLogOrder` |
| B-42 | Seed sets bill dates relative to `--demo-day` | `TestSeed_DemoDayDates` |
| B-43 | Headline falls back when the previous month has no outflow | `TestStatement_HeadlineFallback` |
| B-44 | Bind requires a token | `TestBind_RequiresToken` |

### 8.2 Static checks

- `go vet ./...`; `golangci-lint` if available.
- No `float64` in money paths; no `i`/`s` receiver; no `data`/`info` names; no `//` comments except parameter docblocks.
- Four spaces; `gofmt` not run in the loop.
- No `PRIVATE_KEY`, `SEED`, `PASSWORD` in logs; logger redaction test.

### 8.3 Acceptance

- One real tUSD8 payment with a verified receipt.
- One session created by the seed; one revoke by signature; the next executor payment fails.
- One stop decision with no transaction; next renewal refused.
- One over-cap renewal rejected by the router.
- Statement 0.36 out, 0.275 you / 0.085 agent; 0.085 session spend.
- The evidence is in the submission README, not the app.

## 9. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| B-O-1 | Email provider | deploy | Resend; dev OTP fallback |
| B-O-2 | ML-DSA library | deploy | QDay PQC SDK; pure-Go fallback |
| B-O-3 | Bind signature | `0004` | EIP-712 `Bind(address account,string email,uint256 nonce,uint64 deadline)` |
| B-O-4 | Decision actions | `0004` | `1 stop`, `2 keep`, `3 approve`, `4 autopay` |
| B-O-5 | Mock routes | demo | `/mock/merchants/*` and `/mock/bills/*`, labelled, 404 in production |
| B-O-6 | Executor key | demo | One key for the demo account; per-account P1 |
| B-O-7 | Relayer nonce | deploy | One serialized worker; retry only `nonce too low` |
| B-O-8 | Statement month | `0004` | UTC; every row by block time |
| B-O-9 | Usage freshness | `0004` | 7 days |
| B-O-10 | Faucet amount | demo | 0.10 tUSD8, 24 h, no balance refusal |
| B-O-11 | Receipt status | `0004` | `verified` / `unverified` / `invalid` |
| B-O-12 | Session/relayer keys | deploy | Separate; the session key never holds gas |
| B-O-13 | Auth token | deploy | Opaque 32 bytes, SHA-256 at rest, 24 h |
| B-O-14 | Demo day | demo | `--demo-day=2026-12-15`; bills relative; worker off until after |
| B-O-15 | Top-ups | `0004` | Faucet/funder transfers; excluded from statement and categories |
| B-O-16 | Dev OTP | demo | `DEV_OTP=482915`; production Resend |
| B-O-17 | Address labels | `0004` | `address_labels`; merchant → label → short address |
