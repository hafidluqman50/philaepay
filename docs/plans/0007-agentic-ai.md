# PhilaePay — Agentic AI (Supervisor, Analyzer, Executor)

| | |
|---|---|
| **Version** | 2.3 |
| **Status** | Draft for review |
| **Date Created** | 2026-12-08 |
| **Last Updated** | 2026-12-08 |

| Version | Date | Change |
|---|---|---|
| 2.3 | 2026-12-08 | §10.5 rewritten to the owner's rule: a bill exists only because a payment was labelled recurring. Manual bill creation and `bill_only` are removed from the plan; prepaid produces a subscription record with no bill; relabelling and deleting a label are specified so a wrong label is repairable. |
| 2.2 | 2026-12-08 | Bills can be created by the owner. §10.5 records the gap (only `accept` could create a row, and detection needs two payments a month apart) and the two owner-driven paths, including the payout rule that makes a bill payable by the agent. |
| 2.1 | 2026-12-08 | Two reports from use. §10.4: the summary tool returned raw base units, so the agent quoted `1000000` instead of `1 tUSD8`; it now carries `symbol`, `decimals` and ready-to-quote `*Text` fields read from the token itself. §10.3: each role's reasoning is kept separate, so the analyzer's thinking no longer blends into the supervisor's. |
| 2.0 | 2026-12-08 | The model's own reasoning is now part of the turn. §10.3 records that the provider streams `reasoning_content`, that eino keeps it in the message extra (`GetReasoningContent`), and that it is forwarded as `thinking` frames and stored per message. No static progress sentence remains in the chat surface. |
| 1.9 | 2026-12-08 | Correction to 1.8: `adk.ChatModelAgent` does stream, and the runtime hands over a `MessageStream`; the deltas were missing because `readStream` never forwarded its chunks. §10.2 now states the measured behaviour (6 delta frames for a one-line reply, 22 for a paragraph) instead of the earlier wrong claim. |
| 1.8 | 2026-12-08 | The turn is streamed. §10.2 records the SSE transport, the events the runtime really produces (role phase, the supervisor's route, every tool each role ran) and the one it does not (token deltas, because `adk.ChatModelAgent` returns the assistant message aggregated at this version). |
| 1.7 | 2026-12-08 | Revoking the agent is no longer a stub. `POST /agent/session/revoke` relays `revokeSessionBySig` with an owner-signed digest read from the contract, so the relayer pays gas and the owner remains the only signer. §10 records the guard order and the test that proves nothing is submitted for an expired deadline. |
| 1.6 | 2026-12-08 | Owner report on the chat surface. §5.16 records the decisions the implementation now follows: conversations persist per account on the device (`lib/chatStore.ts`), the welcome is the first stored message instead of a screen, the history list lives on `/app/agent`, and the in-flight indicator names what the agent is doing plus elapsed time. D-6 is closed with its trade-off written down. |
| 1.5 | 2026-12-08 | Review of the implementation. §3.3.1 and §3.4 step 14 no longer claim one database transaction — `SubmitRelay` owns its own write — and instead require an idempotent, monotonic `nextDueAfter`, plus a `billAdvanceFailed` flag so a failed advance cannot turn a completed payment into a retry. |
| 1.4 | 2026-12-08 | Owner question, answered in the plan: how a detected subscription becomes a bill, how the agent reads it, and how it knows a renewal is due. §3.3.1 adds the accept endpoint (idempotent, owner-only), `bills.interval_days`, and the due-date advance after a paid bill; §3.4 gains step 14; §2 gains three tests. |
| 1.3 | 2026-12-08 | Review fix. The consent gate that four sections referred to had no definition: §5.10 now defines `Authorize`, `AuthorizeInput` and the owner-signed `Approval` object, and §5.10.1 defines `payment_grants` as the only standing authorization, with its table, repository, endpoints and the UI toggle. §3.6, §3.7, §4 and §2 are updated accordingly. |
| 1.2 | 2026-12-08 | D-2 resolved by the owner: the executor asks for an explicit approval, and may act only under a standing authorization the owner granted earlier for that bill. §3.0 states the rule, §5.6 removes the model-settable `confirmed` argument so consent is computed server-side in `ExecutorService.Authorize`, and §5.1 says the flag alone never authorizes a payment. |
| 1.1 | 2026-12-08 | Owner review corrections. Preamble and §9: the `2026-12-07` feature freeze is removed as a gate and D-12 is dropped, since the owner struck the freeze. Preamble: the numbering note no longer claims `0006` is absent — it is assigned to the seed-derivation plan on branch `feat/seed-derivation`. |
| 1.0 | 2026-12-08 | Initial plan. Replaces the regex chat reply with a real `eino` + `adk` agent (supervisor / analyzer / executor), makes subscription detection data-driven, adds an ML-DSA agent signer behind `AgentSigner`, and deletes every canned reply. Written against `0003` v1.2, `0004` v1.2, `0005` v1.5. |

Numbering note: `0006` is the seed-derivation plan on branch `feat/seed-derivation`; this plan is `0007` as instructed by the owner.
Date note: written 2026-12-08. No feature freeze gates this plan; the owner struck the `2026-12-07` freeze in `AGENTS.md` §6. The `2026-12-11` submission date affects review sequencing only.

---

## 1. Problem Statement

Two mandatory features are missing, and both of them are currently faked.

**A. There is no agent.** What ships today is a keyword matcher in the browser. `frontend/app/app/agent/chat/page.tsx` builds every answer from a regular expression over the user's text:

```ts
const answer = (text: string, data: ChatData): Reply[] => {
    const value = text.toLowerCase();
    if (/remind|instruction|overspend|earn/.test(value)) { ... }
    if (/\bpay\b/.test(value)) { ... }
    if (/subscri|spend|spent|list/.test(value)) { ... }
    if (/why|flag|stop|evidence/.test(value)) { ... }
    return [{ from: 'agent', text: 'I read your receipts and bills, answer questions about your money, ...' }];
};
```

The backend has no model, no tool calling and no agent runtime: `backend/go.mod` has no `eino` dependency, and `backend/src/service/agent/` is four services (`analyzer_service.go`, `decision_service.go`, `executor_service.go`, `session_service.go`) of which `executor_service.go` is a struct plus one unused helper and no method that pays anything. `frontend/hooks/queries.ts` has no `payBill`, and `backend/src/http/routes/agent/router.go` has no executor route, so pressing "Approve and pay" reaches a hardcoded refusal in the page:

```ts
const approve = async (id: number, bill: Bill) => {
    setApprovals(... error: `${bill.name}: the agent key is not provisioned yet, so nothing was signed.` ...);
};
```

**B. Subscription detection is not driven by data.** `backend/src/service/agent/analyzer_service.go` hardcodes the demo:

```go
if bill.Name != "CloudBox" { continue }      // one subscription, by name
...
if receipt.MerchantID == 4 { ... }           // News+, by id
```

Any account without a bill literally named `CloudBox` and a merchant literally numbered `4` produces zero findings. The `Decision` rows it writes are real, but the trigger behind them is a fixture, so claim B in the pitch is not true today.

**What this plan does.** It puts a real agentic loop in Go on `github.com/cloudwego/eino` + `adk`, with three roles whose powers are structurally separated, and it replaces the fixture-driven analyzer with arithmetic over real rows.

**What already exists and is reused unchanged.** Verified by reading the files named in §4:

- `external.RPCClient.Relay` (`backend/src/service/external/chain_service.go`) already submits `router.pay(Pay, signature)` as a legacy type-0 transaction behind a mutex, and `RelayInput.Signature` is already documented as `abi.encode(bytes publicKey, bytes mlDsaSignature)` (`backend/src/service/customer/relay_service.go`). The executor reuses this path; it does not add a second submitter.
- `PhilaePayRouter` already enforces the whole agent budget on chain (`_requireSessionAuthorized`, `_requireSessionPolicy`, `_applySessionSpend`, `_requirePinnedPayout`). The executor's job is to refuse *before* spending gas, not to re-invent the policy.
- `repository.DecisionRepository` with its unique `finding_key` index is the idempotency mechanism for findings; it does not change.
- `frontend/hooks/queries.ts` is already TanStack Query throughout; every new read and mutation joins it.

## 2. Definition of Done

1. `cd backend && go build ./... && go vet ./...` pass with no output.
2. `cd backend && go test ./... -count=1` passes, including the eighteen new tests in §8.1.
3. `backend/go.mod` pins `github.com/cloudwego/eino v0.9.15` and `github.com/cloudwego/eino-ext/components/model/openai v0.1.13`.
4. Three roles exist as separate `adk.Agent` values built with `adk.NewChatModelAgent`, each with its own instruction and its own tool set: `supervisor`, `analyzer`, `executor`.
5. The supervisor is the only role whose text reaches the user. Analyzer and executor text is never returned in `reply`; it is consumed as a `schema.UserMessage` "System note:" by the supervisor's next iteration.
6. The supervisor has no tool that can move money, and `ExecutorService` is the only code path that calls `Chain.Relay` for a bill.
7. `answer()` is gone from `frontend/app/app/agent/chat/page.tsx`; it is not replaced by a smaller regex, a static string map, or a default string. `grep -c "const answer" frontend/app/app/agent/chat/page.tsx` prints `0`.
8. No canned agent sentence survives in the chat page: the catch-all "I read your receipts and bills…" string, the `approve()` "agent key is not provisioned yet" error, and `CHIP_STATIC` are all deleted.
9. `SubscriptionService.Detect` derives subscriptions from verified receipts in the database only. No merchant name, merchant id, bill id or amount is hardcoded anywhere in `backend/src/service/agent/subscription_service.go`; `grep -rnE '"CloudBox"|"News\+"|MerchantID == 4' backend/src/service/agent/` prints nothing.
10. `POST /api/v1/agent/analyzer/run` writes real `decisions` rows whose `kind` comes from the deterministic rules in §3.3, and every returned finding carries a `decisionId` that exists in the table.
11. `POST /api/v1/agent/executor/pay` refuses with `approval_required` unless `Authorize` returns consent from a **verified** ML-DSA approval or a live `payment_grants` row; a forged approval, a wrong amount, an expired approval or a revoked grant all refuse before any gas is spent. This is asserted by a test that submits a valid signature and by one that tampers with the amount.
12. A grant can only be created with an owner-signed approval over `{account, billId, cap, expiresAt}`, and `DELETE /agent/grants/:id` makes `Authorize` refuse immediately.
13. A detected subscription becomes a bill only through `POST /agent/subscriptions/accept`, idempotent on `(account, merchant_id)`; a second accept returns the same row, and the detector, the model and the executor cannot create bills.
14. A successful bill payment advances `next_due` by at least one `interval_days` from the payment time and sets `last_used_at`; a paid bill leaves the due window immediately, asserted by a test that pays twice and expects one due finding, not two. `nextDueAfter` is idempotent for one payment time and monotonic in the stored due date, asserted by `TestNextDueAfterIsIdempotentAndMonotonic`; a failing advance returns the receipt with `billAdvanceFailed`, asserted by `TestPayBill_AdvanceFailureReturnsReceiptAndFlag`.
15. The analyzer's renewal claim reads `bill.next_due`; a detected merchant with no bill is reported as "not tracked", never with an implied due date.
16. `POST /api/v1/agent/executor/pay` exists and returns either a persisted `receipt` with `status` `verified`|`unverified` or an `AppError` with code `session_cap`, `session_expired`, `session_inactive`, `merchant_not_allowed`, `category_not_allowed`, `agent_key_missing` or `approval_required`. It never returns success without a transaction hash.
17. The executor's signature is `abi.encode(bytes publicKey, bytes mlDsaSignature)` produced by `AgentSigner`, with `signer = keccak256(publicKey)` equal to the `bytes32` session key registered on the router. No secp256k1 authorization is introduced.
18. With no agent key configured the server still boots, `POST /api/v1/agent/executor/pay` returns `503 agent_key_missing`, and the chat reply says the agent cannot pay yet. No fallback to the owner's key, no `RELAYER_PRIVATE_KEY` substitution, and no fabricated receipt.
19. Every frontend read is a `useQuery` and every mutation is a `useMutation` in `frontend/hooks/queries.ts`; `frontend/app/app/agent/**` contains no `fetch` and no direct `lib/api` call inside a component.
20. `cd frontend && npx tsc --noEmit && pnpm test --passWithNoTests` pass.
21. `grep -rn "OPENAI_API_KEY\|AGENT_MLDSA_SEED" backend/src/logger backend/src/service/agent` shows no logging of either value.
22. One real end-to-end run is recorded in `docs/EVIDENCE.md`: a bill paid by the agent key against the on-chain session, plus the router hash.

## 3. Feature Description

### 3.0 What this plan is, and what it is not

| Question | Answer |
|---|---|
| Does the model decide whether a payment is allowed? | **No.** The deterministic `ExecutorService.Preflight` decides. The model chooses *which* bill and *when to ask*, never *whether the cap allows it*. |
| Does the model decide whether a subscription finding exists? | **No.** `SubscriptionService` does the arithmetic. The model phrases the advice and chooses what to lead with. |
| Can the supervisor pay? | **No.** It has no money tool. |
| Can the analyzer pay? | **No.** It has read tools and one write tool that only inserts `decisions`. |
| Can the executor pay without any user act? | Only when the owner has **explicitly granted standing authorization for that bill** and the payment is inside that grant's caps and expiry. No grant means no payment: the executor returns `approval_required` and the supervisor asks. Decided by the owner, 2026-12-08. |
| Do we add eino interrupts and a checkpoint store? | **No.** v1.0 asks questions in the reply text and carries the last turns from the client. See Open Decision D-6. |
| Do we add a new HTTP submitter? | **No.** `external.RPCClient.sendLegacy` stays the only transaction sender. |
| Does the router or any contract change? | **No.** |
| Is a new database table required? | **No.** Findings are `decisions` rows; candidates are computed. Chat history is client-held. |
| Is a new Go dependency other than eino? | **No.** |
| Is ML-DSA taken from a new library? | **No.** Go's stdlib `crypto/mldsa`, already imported by `backend/src/service/public/auth_service.go` and `account_service.go`. |

### 3.1 The model endpoint

Verified by the owner and stated here as fact:

| Item | Value |
|---|---|
| Base URL | `https://api.commandcode.ai/provider/v1` |
| Model | `deepseek/deepseek-v4.1-flash` |
| Tool calling | works: a request with a `function` tool returned `finish_reason: "tool_calls"` with a valid call |
| Path trap | `/v1/chat/completions` on that host returns **404**; `/provider/v1/chat/completions` returns **200** |

Consequence: the base URL must be exactly `https://api.commandcode.ai/provider/v1`, because `eino-ext`'s OpenAI client appends `/chat/completions`. Config comes from `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL`. The key is never logged and never reaches the frontend.

### 3.2 Roles

| Role | eino name | Talks to the user | Reads data | Moves money | Tools |
|---|---|---|---|---|---|
| Supervisor | `supervisor_agent` | **yes, only it** | summary only | **no** | `route`, `ask_user`, `get_account_summary` |
| Analyzer | `analyzer_agent` | no | yes | no | `get_transfers`, `get_receipts`, `get_bills`, `get_session`, `detect_subscriptions`, `persist_finding` |
| Executor | `executor_agent` | no | yes | **yes, only it** | `preflight_payment`, `submit_bill_payment` |

Rules that make the separation real rather than a prompt:

- Tool *registration* is the boundary. The supervisor's tool slice is built by `supervisor.New` and contains no bill payer. Compromising its prompt cannot reach `Chain.Relay`.
- `ExecutorService.PayBill` is the only function in the tree that calls `customer.CheckoutService.SubmitRelay` for a bill, and its only caller is the executor's `submit_bill_payment` tool plus the `POST /agent/executor/pay` handler.
- Analyzer output reaches the supervisor as a plain text "System note", not as a user-visible reply.
- Every tool refuses out-of-order calls with a `tool_error` JSON payload (same pattern as PulsarFi `refusal()`), so a confused model corrects itself instead of the run failing.

### 3.3 Subscription detection (feature B)

Deterministic, over real rows. `SubscriptionService.Detect` takes verified receipts for the account and finds recurrence.

Constants (all in `subscription_service.go`, all named):

| Constant | Value | Meaning |
|---|---|---|
| `detectWindowDays` | 180 | receipts older than this are ignored |
| `minOccurrences` | 2 | a single charge is never a subscription |
| `minIntervalDays` | 20 | below this it is a habit, not a subscription |
| `maxIntervalDays` | 45 | above this it is not a monthly pattern |
| `intervalTolerance` | `0.20` | every gap must be within ±20% of the median gap |
| `dueWindowDays` | 3 | "asks before acting" window for an unused subscription |
| `unusedAfterDays` | 30 | "not opened" threshold |

Algorithm:

1. `ReceiptRepository.ListByAccount(account)`, keep `status == "verified"`, drop `block_time` older than `now - detectWindowDays`.
2. Group by `merchant_id`. Sort each group by `(block_time, log_index)`.
3. Gaps = consecutive `block_time` differences in days. Require `len(group) >= minOccurrences` and `len(gaps) >= 1`.
4. `period = median(gaps)`. Require `minIntervalDays <= period <= maxIntervalDays` and every gap within `period * (1 ± intervalTolerance)`.
5. `nextDue = lastPaidAt + period days`. `amount = last receipt amount`.
6. Attach `BillID` when `bills` has a row with the same `merchant_id` (`Existing = true`). A new subscription has `Existing = false` and a suggested bill.
7. A bill with no receipt at all is not a subscription candidate; it is reported as `bill_only` so the analyzer can say "I have a bill but no receipt for it" instead of inventing history.

Findings written as `decisions` rows, one `finding_key` each, all idempotent:

| Kind | Trigger (all from rows) | Question template (numbers from rows) |
|---|---|---|
| `new_subscription` | candidate with `Existing == false` | "I see N charges from <merchant> every ~P days, last <amount>. Track it as a subscription?" |
| `price_increase` | for one merchant, last two verified receipts, later > earlier | "<merchant> rose from <a> to <b>." |
| `unused_subscription` | bill not stopped, `next_due <= now + dueWindowDays`, `last_used_at` older than `max(lastPaymentAt, now - unusedAfterDays)` | "<bill> renews in D days. Last recorded use M days ago. Stop it?" |
| `renewal_exceeds_cap` | session active and `totalCap - spentTotal < bill.Amount` | "My cap has <r> left and <bill> needs <a> on <date>." |
| `spend_above_income` | month `out > in`, top-ups excluded | "You spent <net> more than you earned." |

The wording above is the deterministic fallback used when the model is unavailable. When the model is available it rewrites the sentence with the same numbers; the *kind* and the *numbers* never come from the model.

`bill.last_used_at` is the only usage signal in this codebase. `0003` §3.5 and `AGENTS.md` §5 require a signed `Usage.v1` attestation for a "not used since" claim, and no `usage_attestations` table exists yet. This plan therefore labels the finding from the recorded last-use date and does not claim an attestation. Open Decision D-4 owns this.

### 3.3.1 From a detected subscription to a tracked bill

Detection alone changes nothing. Three separate questions have three separate answers, and without this section the loop is open: the agent can find a subscription but cannot pay it, and "renews in 3 days" would be a number with no row behind it.

**How it gets into `bills`.** The owner accepts the candidate. `POST /agent/subscriptions/accept` takes the candidate's `merchantId`, `amount`, `intervalDays`, `nextDue` and the merchant's payout, and calls `BillRepository.Create` with `autopay=false`, `status="active"`. The endpoint is idempotent on `(account, merchant_id)`: if a bill already exists it returns that row instead of creating a second one. Nothing creates a bill silently — not the detector, not the model, not the executor — because a bill is a claim on future money and only the owner may make it. The candidate card in chat carries one button, "Track this subscription", which calls this endpoint; the bills page shows the same action for a detected merchant it does not track.

`bills` gains one column, because a due date that never advances is worse than no due date:

```sql
ALTER TABLE bills ADD COLUMN interval_days INTEGER NOT NULL DEFAULT 30;
```

**How the agent reads it.** `get_bills` calls `BillRepository.ListByAccount`, so the analyzer only ever sees real rows with a real `next_due`. A merchant that was detected but not accepted has no bill, and the analyzer must say "detected, not tracked" rather than implying a renewal date it cannot pay.

**How the agent knows it is due, and what happens after it is paid.** Two cases, one source of truth each:

| Case | Due date comes from | Days left |
|---|---|---|
| Bill exists | `bill.next_due`, which is the stored row | `bill.next_due - now` |
| Detected, no bill | `last_paid_at + median interval`, computed per detection | shown with "not tracked yet" |

After a successful payment, `PayBill` advances the row: `next_due = max(next_due, paid_at + interval_days)`, `last_used_at = paid_at`. The rule lives in one pure function, `nextDueAfter`, because it must be **idempotent in `paid_at`** — a retry after a lost response may not push a bill two cycles ahead — and **monotonic in `next_due`** — a bill already scheduled further out is never pulled backwards. It is anchored to the payment time rather than to the old due date, so paying late shifts the cycle instead of shortening it. Without that step the bill stays due forever, the analyzer repeats the same warning every turn, and the executor would happily pay it twice within one cycle. The renewal finding is therefore computed from `bill.next_due` **after** the advance, so a paid bill drops out of the due window immediately.

A payment made outside the app does not advance a bill; the next detection run re-derives the schedule from receipts, and the analyzer reports the mismatch instead of silently rewriting the row.

### 3.4 Executor (feature A, money)

`ExecutorService.PayBill` in order:

1. Load the bill by id; require `bill.Account == account`; require `bill.Status != "stopped"`.
2. `Authorize(ctx, AuthorizeInput{Account, BillID, Amount: bill.Amount, Approval})` — the consent gate of §5.10. `Granted: false` returns `approval_required` here, before signing and before gas.
3. `Chain.Session(account)` → require `Active`, `ExpiresAt.After(now)`.
4. Require `bill.Amount <= session.PerPaymentCap`.
5. Require `bit(bill.Category)` inside `session.CategoryMask`.
6. Require `bill.MerchantID` in `session.Merchants`.
7. Require `session.SpentToday + bill.Amount <= session.DailyCap` (same UTC day as chain `day`) and `session.SpentTotal + bill.Amount <= session.TotalCap`.
8. Require `Chain.SessionMerchant(account, sessionKey, bill.MerchantID) == true` and `Chain.SessionPayout(...) == bill.PayTo`.
9. Require a `decisionHash`: the decision in scope must exist, belong to the account, be `status` `approved` or `decided`, and not be suppressed. An autopay payment with no decision gets an `autopay` decision created first (action 4), so `decisionHash != 0` as the router requires.
10. Require `Signer.KeyHash() == session.SessionKey` (`SESSION_KEY` env). A mismatch is `agent_key_mismatch` and nothing is signed.
11. Build the `Pay` tuple, then read both digests **from the contract** (`payDigest`, `receiptDigestFor` via `eth_call`) instead of recomputing them in Go. Reason in §5.9.
12. `signature = AgentSigner.Sign(digest)`; `signerPayload = abi.encode(bytes publicKey, bytes signature)`.
13. `customer.CheckoutService.SubmitRelay(ctx, account, RelayInput{...})` — the existing relay and receipt write path.
14. Advance the bill: `next_due = max(next_due, paid_at + interval_days)`, `last_used_at = paid_at`, via `nextDueAfter` in the repository. Retry once. If it still fails, **do not fail the call** — the money already moved, and an error would invite a second payment; return the receipt with `billAdvanceFailed: true`, and the next detection run recomputes the schedule from that receipt.
15. Return the receipt plus `txHash`.

Every refusal in 1–10 happens **before** signing and before gas. `Authorize` is called inside `PayBill`, not in the handler, so neither the tool nor the HTTP route can bypass consent.

### 3.5 When no agent key is configured

- `NewAgentSigner(seed, keyHash)` returns `*UnconfiguredSigner` when `AGENT_MLDSA_SEED` is empty.
- `UnconfiguredSigner.Sign` returns `&AppError{Message: "executor: agent signing key is not configured", StatusCode: 503, Code: "agent_key_missing"}`.
- `submit_bill_payment` catches it and returns `{"ok": false, "tool_error": "agent_key_missing", "note": "..."}`; the supervisor then tells the user, in its own words, that it cannot pay yet and that nothing was signed.
- `POST /agent/executor/pay` maps the same error to HTTP 503 with code `agent_key_missing`, so the UI's `ApiError.code` is stable.
- `POST /agent/chat` still works and the analyzer still advises: reading data needs no key.
- Boot logs one line: `agent: signing key not configured, executor disabled`. No secret material in it.
- There is **no** fallback: not to `RELAYER_PRIVATE_KEY`, not to the owner's browser key, not to a mock signature admitted by the backend.

### 3.6 API surface

All under the existing `/api/v1/agent` mount.

| Method | Path | Request | Response |
|---|---|---|---|
| `POST` | `/api/v1/agent/chat` | `{message, history:[{from,text}]}` (Bearer) | `{reply, questions[], cards[], findings[], payment?}` |
| `POST` | `/api/v1/agent/executor/pay` | `{billId, decisionId?, amount?, approval?}` | `{receipt, txHash}` or `AppError` |
| `POST` | `/api/v1/agent/grants` | `{billId, cap, expiresAt, approval}` | `{grant}` or `AppError` |
| `GET` | `/api/v1/agent/grants` | — | `{grants[]}` |
| `DELETE` | `/api/v1/agent/grants/:id` | — | `{ok: true}` |
| `POST` | `/api/v1/agent/subscriptions/detect` | `{windowDays?}` | `{candidates[]}` |
| `POST` | `/api/v1/agent/subscriptions/accept` | `{merchantId, amount, intervalDays, nextDue, name?, category?}` | `{bill}` (idempotent per account+merchant) |
| `POST` | `/api/v1/agent/analyzer/run` | `{month}` (unchanged shape) | `{findings[]}` with `decisionId` and `advice` |
| `GET` | `/api/v1/agent/analyzer/findings` | `month` (unchanged) | same, read-only |

`0003` §3.8 lists the executor as `/executor/pay` at the root; the live router mounts every agent route under `/agent`, so the real path is `/api/v1/agent/executor/pay`. This plan follows the code, and notes the deviation from the table.

### 3.7 Frontend contract

`frontend/lib/api.ts` gains exactly three functions:

```ts
export async function sendAgentMessage(input: AgentChatInput): Promise<AgentReply>
export async function payBill(input: PayBillInput): Promise<PayBillResult>
export async function detectSubscriptions(): Promise<SubscriptionCandidate[]>
export async function acceptSubscription(input: AcceptSubscriptionInput): Promise<Bill>
export async function listGrants(): Promise<PaymentGrant[]>
export async function createGrant(input: CreateGrantInput): Promise<PaymentGrant>
export async function revokeGrant(id: number): Promise<void>
```

`frontend/hooks/queries.ts` gains exactly seven hooks: `useAgentChat`, `usePayBill`, `useDetectSubscriptions`, `useAcceptSubscription`, `useGrants`, `useCreateGrant`, `useRevokeGrant`. `useAcceptSubscription` invalidates both `bills` and `findings`, so the new row appears without a reload. No component calls them through anything else. No component calls them through anything else.

## 4. Impacted Files

```text
backend/
├── go.mod                                                  [MODIFY] + eino v0.9.15, + eino-ext openai v0.1.13
├── .env.example                                            [MODIFY] OPENAI_*, AGENT_*
└── src/
    ├── config/config.go                                    [MODIFY] AgentConfig fields + Agent()
    ├── bootstrap/app.go                                    [MODIFY] build agent runtime, pass to registry
    ├── service/index.go                                    [MODIFY] Registry.Agent field, Analyzer -> Subscription
    ├── service/agent/
    │   ├── runtime_service.go                              [NEW] model, three agents, three runners, graph
    │   ├── chat_service.go                                 [NEW] one turn: state -> graph -> ChatResult
    │   ├── turn_state.go                                   [NEW] TurnState, Route, Card, RunContext
    │   ├── signer_service.go                               [NEW] AgentSigner, MLDSAAgentSigner, UnconfiguredSigner
    │   ├── subscription_service.go                          [NEW] Detect, Analyze, Persist, ListFindings
    │   ├── executor_service.go                             [MODIFY] Preflight + PayBill (today: two helpers)
    │   ├── analyzer_service.go                             [DELETE] replaced by subscription_service.go
    │   ├── supervisor/
    │   │   ├── index.go                                    [NEW] New(), node(), instructions wiring
    │   │   ├── instructions.go                             [NEW] supervisor prompt
    │   │   └── tools_service.go                            [NEW] route, ask_user, get_account_summary
    │   ├── analyzer/
    │   │   ├── index.go                                    [NEW] New()
    │   │   ├── instructions.go                             [NEW] analyzer prompt
    │   │   └── tools_service.go                            [NEW] six read/write tools
    │   └── executor/
    │       ├── index.go                                    [NEW] New()
    │       ├── instructions.go                             [NEW] executor prompt
    │       └── tools_service.go                            [NEW] preflight_payment, submit_bill_payment
    ├── service/external/chain_service.go                   [MODIFY] PayDigest, ReceiptDigestFor, SessionMerchant,
    │                                                       SessionPayout, Session{SpentToday,Day,AgentID};
    │                                                       [DELETE] dead receiptDigest/payDigest
    ├── http/routes/agent/router.go                         [MODIFY] chat, pay, grants, detect, findings
    ├── http/handlers/agent/grants.go                       [NEW] Create, List, Revoke
    ├── http/handlers/agent/subscription.go                 [MODIFY] Detect + Accept
    ├── model/bill.go                                       [MODIFY] IntervalDays column
    ├── model/payment_grant.go                              [NEW] PaymentGrant
    ├── repository/bill_repository.go                       [MODIFY] AdvanceAfterPayment, FindByMerchant
    ├── repository/payment_grant_repository.go              [NEW] Live, Create, Revoke, ListByAccount
    ├── database/migrations/*payment_grants*                [NEW] table + partial index
    ├── database/migrations/*bills_interval*                [NEW] interval_days column
    └── http/handlers/agent/
        ├── chat.go                                         [NEW] Chat
        ├── executor.go                                     [NEW] Pay
        ├── subscription.go                                 [NEW] Detect
        ├── analyzer.go                                     [MODIFY] Analyzer -> Subscription service
        └── dependencies.go                                 [MODIFY] new service fields
frontend/
├── lib/api.ts                                              [MODIFY] three functions
├── lib/types.ts                                            [MODIFY] AgentReply, AgentCard, AgentQuestion, PayBillResult
├── hooks/queries.ts                                        [MODIFY] useAgentChat, usePayBill, useDetectSubscriptions
└── app/app/agent/
    ├── chat/page.tsx                                       [MODIFY] delete answer()/approve() stub, wire hooks
    └── page.tsx                                            [MODIFY] findings advice from the API
docs/
├── plans/0007-agentic-ai.md                                [NEW] this file
└── EVIDENCE.md                                             [MODIFY] end-to-end payment record
```

### Reuse check

| `[NEW]` item | Read before writing it | Why the existing code cannot serve |
|---|---|---|
| `service/agent/runtime_service.go` | `service/index.go`, `bootstrap/app.go`, PulsarFi `orchestrator_service.go` (`buildGraph`, `newRunner`), `service/external/deepseek_service.go` | No model or agent exists in this repo; `go.mod` has no eino. `bootstrap.Run` builds services only, so the runtime needs an owner there. |
| `service/agent/chat_service.go` | `http/handlers/agent/analyzer.go`, `frontend/app/app/agent/chat/page.tsx` (`ask`) | The only "chat" today is the browser-side `answer()`. A handler is not allowed to own a workflow, so the turn lives in a service. |
| `service/agent/turn_state.go` | PulsarFi `app/core/agent/{turn_state,run_context}.go` | Those types carry Tasks, wallets, streams and a Postgres recorder that do not exist here. Copying them would drag in five unused ports. |
| `service/agent/signer_service.go` | `service/public/auth_service.go` (`verifyMlDsaSignature`), `service/external/signer_service.go` | `signer_service.go` is the **relayer** secp256k1 envelope signer and must stay that way (`0005` §3.1). There is no ML-DSA *private* key on the server anywhere; `auth_service` only verifies. |
| `service/agent/subscription_service.go` | `analyzer_service.go`, `repository/{receipt,bill,decision}_repository.go`, `model/{receipt,bill,decision}.go` | `AnalyzerService` hardcodes `CloudBox` and merchantId `4`. The repositories already return everything needed (`ListByAccount`, `ListAll`, `FindByKey`), so only the arithmetic is new. |
| `service/agent/supervisor/*` | PulsarFi `service/agent/supervisor/{index,tools_service,instructions}.go` | PulsarFi's supervisor opens Tasks, arms cards and routes to Nova/Comet. PhilaPay has no Task, no arm card and no chain task, so its tools are different; only the construction pattern is reused. |
| `service/agent/analyzer/*` | PulsarFi `service/agent/analyzer/{index,tools_service}.go` | PulsarFi's analyzer reads news and charts through `publicsvc.PriceService`; PhilaPay reads receipts, transfers, bills and the session. Nothing overlaps but the shape. |
| `service/agent/executor/*` | PulsarFi `service/agent/executor/{index,tools_service}.go`, `service/agent/executor_service.go` | PulsarFi submits swaps to a DEX through `TaskExecutor`. PhilaPay's `ExecutorService` has no `Execute`/`PayBill` at all, so the tool has nothing to call until §5.10 exists. |
| `http/handlers/agent/chat.go` | `handlers/agent/analyzer.go`, `handlers/agent/decision.go` | The existing handlers expose analyzer and decision endpoints only; neither accepts a message nor returns a reply. |
| `http/handlers/agent/executor.go` | same files, `routes/agent/router.go` | No handler or route exists for a payment. `frontend/lib/api.ts` has no caller either, which is why "Approve and pay" is a stub. |
| `http/handlers/agent/subscription.go` | `handlers/agent/analyzer.go` | `Analyze` runs the fixture analyzer; a separate detect endpoint is needed so the demo can show detection without writing decisions. |
| `frontend/lib/types.ts` additions | `frontend/lib/types.ts`, `chat/page.tsx` local `Card`/`Message` types | `Card`/`Message` are declared inside the page and are not exported; the API types must live in `types.ts` so `lib/api.ts` can be typed without importing a route file. |

## 5. Code Shape

### 5.1 Config

**Before** — `backend/src/config/config.go`

```go
type Config struct {
    Port                 string
    DatabaseURL          string
    FrontendOrigin       string
    RenewalWorkerEnabled bool
    SessionKey           string
    RPCURL               string
    TUSD8Address         string
    RouterAddress        string
    IndexerEnabled       bool
    IndexerStartBlock    uint64
    IndexerChunk         uint64
    IndexerMaxBackfill   uint64
    IndexerInterval      time.Duration
}
```

**After** — additive only; no field renamed, so `bootstrap.Run` keeps compiling.

```go
type AgentConfig struct {
    Enabled         bool
    RequireApproval bool
    BaseURL         string
    APIKey          string
    Model           string
    Timeout         time.Duration
    MaxIterations   int
    HistoryTurns    int
    SignerSeed      string
    SignerKeyHash   string
}

type Config struct {
    ... existing fields unchanged ...
    Agent AgentConfig
}

func (config Config) AgentConfig() AgentConfig
```

| Env | Default | Use |
|---|---|---|
| `AGENT_ENABLED` | `true` | builds the runtime; `false` returns `503 agent_disabled` from `/agent/chat` |
| `AGENT_REQUIRE_APPROVAL` | `true` | D-2 (resolved). This flag alone never authorizes a payment; consent is computed in `ExecutorService.Authorize` from an in-turn approval or a recorded owner grant. |
| `OPENAI_BASE_URL` | `https://api.commandcode.ai/provider/v1` | §3.1 |
| `OPENAI_API_KEY` | — | required when enabled; never logged |
| `OPENAI_MODEL` | `deepseek/deepseek-v4.1-flash` | §3.1 |
| `AGENT_MODEL_TIMEOUT_SECONDS` | `90` | one model call; a hung eino-ext client has no default timeout (PulsarFi comment, same library) |
| `AGENT_MAX_ITERATIONS` | `8` | per role |
| `AGENT_HISTORY_TURNS` | `8` | turns carried from the client |
| `AGENT_MLDSA_SEED` | — | 32-byte seed, hex or base64; absent ⇒ `UnconfiguredSigner` |
| `AGENT_PK_HASH` | — | expected `keccak256(publicKey)`; checked against `SESSION_KEY` at boot |

### 5.2 Turn state and routing

```go
type Route string

const (
    RouteNone                Route = "none"
    RouteAnalyzerOnly        Route = "analyzer_only"
    RouteAnalyzerThenExecute Route = "analyzer_then_executor"
    RouteExecutorOnly        Route = "executor_only"
)

type Card struct {
    Kind    string          `json:"kind"`
    BillID  string          `json:"billId,omitempty"`
    Checks  []Check         `json:"checks,omitempty"`
    Rows    []CardRow       `json:"rows,omitempty"`
    Count   int             `json:"count,omitempty"`
    Total   uint64          `json:"total,omitempty"`
    Cap     uint64          `json:"cap,omitempty"`
    Amount  uint64          `json:"amount,omitempty"`
    Reason  string          `json:"reason,omitempty"`
    Receipt *model.Receipt  `json:"receipt,omitempty"`
}

type Check struct {
    Label  string `json:"label"`
    Value  string `json:"value"`
    Passed bool   `json:"passed"`
}

type CardRow struct {
    Name   string `json:"name"`
    Who    string `json:"who"`
    Amount uint64 `json:"amount"`
}

type TurnState struct {
    Account   string
    Messages  []*schema.Message
    Route     Route
    Request   string
    Questions []string
    Reply     string
    Cards     []Card
    Findings  []Finding
    Payment   *PaymentResult
    Refusal   string
    Analyzed  bool
    Executed  bool
}

func (state *TurnState) NeedsAnalyzer() bool
func (state *TurnState) NeedsExecutor() bool
```

`RouteAnalyzerOnly` → analyzer, back to supervisor, end. `RouteAnalyzerThenExecute` → analyzer, supervisor, executor, supervisor. `RouteExecutorOnly` → executor, supervisor. `RouteNone` → end after the supervisor.

The same `RunContext`-by-context-value pattern as PulsarFi is used so tools can reach the account, the state and the finding writer:

```go
type RunContext struct {
    Account string
    State   *TurnState
    Cards   *[]Card
}

func WithRunContext(ctx context.Context, run *RunContext) context.Context
func RunContextFrom(ctx context.Context) (*RunContext, bool)
```

### 5.3 Runtime construction

```go
type Runtime struct {
    Graph      compose.Runnable[*TurnState, *TurnState]
    Supervisor *adk.Runner
    Analyzer   *adk.Runner
    Executor   *adk.Runner
}

func NewRuntime(ctx context.Context, config AgentConfig, deps RuntimeDeps) (*Runtime, error)

type RuntimeDeps struct {
    Summary  SummaryReader
    Data     DataReader
    Findings FindingWriter
    Payer    BillPayer
    Detector *SubscriptionService
}
```

Model builder — one place, one base URL:

```go
func NewChatModel(ctx context.Context, config AgentConfig) (model.ToolCallingChatModel, error) {
    if config.APIKey == "" {
        return nil, fmt.Errorf("agent: OPENAI_API_KEY is empty")
    }

    return einoopenai.NewChatModel(ctx, &einoopenai.ChatModelConfig{
        APIKey:  config.APIKey,
        Model:   config.Model,
        BaseURL: config.BaseURL,
        Timeout: config.Timeout,
    })
}
```

Graph:

```go
graph := compose.NewGraph[*TurnState, *TurnState]()
graph.AddLambdaNode("supervisor", compose.InvokableLambda(service.supervisorNode))
graph.AddLambdaNode("analyzer", compose.InvokableLambda(service.analyzerNode))
graph.AddLambdaNode("executor", compose.InvokableLambda(service.executorNode))
graph.AddEdge(compose.START, "supervisor")
graph.AddBranch("supervisor", compose.NewGraphBranch(func(ctx context.Context, state *TurnState) (string, error) {
    if state.NeedsAnalyzer() {
        return "analyzer", nil
    }

    if state.NeedsExecutor() {
        return "executor", nil
    }

    return compose.END, nil
}, map[string]bool{"analyzer": true, "executor": true, compose.END: true}))
graph.AddEdge("analyzer", "supervisor")
graph.AddEdge("executor", "supervisor")
return graph.Compile(ctx, compose.WithMaxRunSteps(8))
```

Every symbol above (`NewGraph`, `AddLambdaNode`, `InvokableLambda`, `AddEdge`, `AddBranch`, `NewGraphBranch`, `WithMaxRunSteps`, `compose.END`, `compose.START`) is VERIFIED against PulsarFi `service/agent/orchestrator/orchestrator_service.go:335-381`, running eino v0.9.15.

Node implementations mirror PulsarFi's `AgentStep` shape but without a checkpoint store:

```go
func (service *ChatService) runNode(ctx context.Context, runner *adk.Runner, name string, state *TurnState, messages []adk.Message) (*TurnState, error)
func (service *ChatService) readEvents(events *adk.AsyncIterator[*adk.AgentEvent], text *strings.Builder) error
```

`readEvents` is the single loop over `events.Next()`, skipping `event.Action.Interrupted`, ignoring events whose `Output.MessageOutput.Role` is not `schema.Assistant`, and appending the supervisor's text to `text`. VERIFIED against PulsarFi `orchestrator/stream_service.go:212-241`.

### 5.4 Supervisor

```go
func New(ctx context.Context, chatModel model.ToolCallingChatModel, summary SummaryReader) (adk.Agent, error)
```

```go
supervisorAgent, err := adk.NewChatModelAgent(ctx, &adk.ChatModelAgentConfig{
    Name:        "supervisor_agent",
    Description: "Talks to the owner, routes each request, asks the questions the analyzer needs, and never moves money.",
    Instruction: instructions,
    Model:       chatModel,
    ToolsConfig: adk.ToolsConfig{
        ToolsNodeConfig:    compose.ToolsNodeConfig{Tools: []tool.BaseTool{route, askUser, summary}},
        EmitInternalEvents: true,
    },
    MaxIterations: 8,
})
```

Tools, full signatures:

```go
type RouteArgs struct {
    Route   string `json:"route" jsonschema_description:"none | analyzer_only | analyzer_then_executor | executor_only"`
    Request string `json:"request,omitempty" jsonschema_description:"what the analyzer must answer, in plain words, when the route includes the analyzer"`
}

func newRouteTool() (tool.InvokableTool, error)

type AskArgs struct {
    Message   string   `json:"message" jsonschema_description:"one or two sentences in the owner's words saying you need something confirmed and that nothing has moved"`
    Questions []string `json:"questions" jsonschema_description:"the exact questions still open, one per entry"`
}

func newAskUserTool() (tool.InvokableTool, error)

func newAccountSummaryTool(reader SummaryReader) (tool.InvokableTool, error)

type SummaryReader interface {
    AccountSummary(ctx context.Context, account string) (AccountSummary, error)
}

type AccountSummary struct {
    Balance       uint64    `json:"balance"`
    MonthIn       uint64    `json:"monthIn"`
    MonthOut      uint64    `json:"monthOut"`
    SessionActive bool      `json:"sessionActive"`
    PerPaymentCap uint64    `json:"perPaymentCap"`
    DailyCap      uint64    `json:"dailyCap"`
    SpentToday    uint64    `json:"spentToday"`
    TotalCap      uint64    `json:"totalCap"`
    SpentTotal    uint64    `json:"spentTotal"`
    ExpiresAt     time.Time `json:"expiresAt"`
    DueNextSeven  uint64    `json:"dueNextSeven"`
    DueNextThirty uint64    `json:"dueNextThirty"`
    CanPay        bool      `json:"canPay"`
}
```

`route` writes `run.State.Route` and `run.State.Request`. `ask_user` appends to `run.State.Questions`. Neither can spend.

Supervisor instruction, in full, is short on purpose: it is the only role whose text the owner reads.

```text
You are Philae, the owner's payment agent on PhilaePay. You speak; nobody else does.
Two teammates work for you and neither talks to the owner: the analyst, who reads the
owner's real receipts, transfers, bills and session, and the executor, who pays a bill
with its own key inside the owner's on-chain limits. The system runs them for you and
brings you back with a "System note:" message. Never mention them by role name.

Rules:
- Never invent a number. Every amount, date, cap and remaining figure comes from a tool.
- You cannot move money. Never say you paid, will pay, or already paid, unless a
  "System note:" says the executor finished and gives you a receipt.
- If the owner asks something you have no data for, call get_account_summary first and
  say what is missing instead of guessing.
- Ask at most two questions at a time, and only when you truly need the answer to act.
- Reply in the language the owner used. No em dashes. Short sentences.
- Money is written like 0.085 tUSD8, never as wei or an integer.
```

### 5.5 Analyzer

```go
func New(ctx context.Context, chatModel model.ToolCallingChatModel, data DataReader, findings FindingWriter, detector *SubscriptionService) (adk.Agent, error)
```

Tools, full signatures:

```go
type TransfersArgs struct {
    From  string `json:"from" jsonschema_description:"RFC3339 start, inclusive"`
    To    string `json:"to" jsonschema_description:"RFC3339 end, exclusive"`
    Limit int    `json:"limit,omitempty" jsonschema_description:"default 200, max 500"`
}

func newTransfersTool(data DataReader) (tool.InvokableTool, error)

type ReceiptsArgs struct {
    MerchantID uint64 `json:"merchantId,omitempty" jsonschema_description:"0 means every merchant"`
    Limit      int    `json:"limit,omitempty"`
}

func newReceiptsTool(data DataReader) (tool.InvokableTool, error)

func newBillsTool(data DataReader) (tool.InvokableTool, error)

func newSessionTool(data DataReader) (tool.InvokableTool, error)

type DetectArgs struct {
    WindowDays int `json:"windowDays,omitempty" jsonschema_description:"default 180"`
}

func newDetectTool(detector *SubscriptionService) (tool.InvokableTool, error)

type PersistFindingArgs struct {
    Kind       string   `json:"kind" jsonschema_description:"new_subscription | price_increase | unused_subscription | renewal_exceeds_cap | spend_above_income"`
    MerchantID uint64   `json:"merchantId"`
    BillID     string   `json:"billId,omitempty"`
    Cycle      string   `json:"cycle" jsonschema_description:"YYYY-MM"`
    Question   string   `json:"question"`
    Evidence   []string `json:"evidence" jsonschema_description:"the concrete rows behind this finding: digest, amount, date"`
}

func newPersistFindingTool(findings FindingWriter) (tool.InvokableTool, error)

type DataReader interface {
    Transfers(ctx context.Context, account string, from time.Time, to time.Time, limit int) ([]model.Transfer, error)
    Receipts(ctx context.Context, account string) ([]model.Receipt, error)
    Bills(ctx context.Context, account string) ([]model.Bill, error)
    Session(ctx context.Context, account string) (external.Session, error)
    Balance(ctx context.Context, account string) (uint64, error)
}

type FindingWriter interface {
    Persist(ctx context.Context, account string, input PersistFindingInput) (PersistedFinding, error)
}

type PersistFindingInput struct {
    Kind       string
    MerchantID uint64
    BillID     string
    Cycle      string
    Question   string
    Evidence   []string
}

type PersistedFinding struct {
    DecisionID uint   `json:"decisionId"`
    Created    bool   `json:"created"`
    Kind       string `json:"kind"`
}

type Advice struct {
    Kind       string   `json:"kind"`
    Severity   string   `json:"severity"`
    Sentence   string   `json:"sentence"`
    Numbers    []string `json:"numbers"`
    DecisionID uint     `json:"decisionId"`
}
```

`persist_finding` calls `SubscriptionService.Persist`, which is the only writer of `decisions` for analyzer findings. It re-uses the existing `FindingKey` unique index so a second run in the same cycle returns the existing row (`Created: false`) instead of duplicating.

Analyzer instruction, key clauses:

```text
You read real rows, never estimates. Every claim must cite a tool result: a receipt
digest, a transfer, a bill row, a session number. If a tool returns nothing, say so.
You never phrase a reason to stop a subscription that the arithmetic did not produce.
You never talk to the owner; your output is read by Philae, who will restate it.
When the owner's remaining cap cannot cover a renewal you must say the exact figure
and the date, for example: "My cap has 0.045 of 0.30 left until 31 Dec and CloudBox
needs 0.020 on 17 Dec."
```

### 5.6 Executor role

```go
func New(ctx context.Context, chatModel model.ToolCallingChatModel, payer BillPayer) (adk.Agent, error)

type BillPayer interface {
    Preflight(ctx context.Context, account string, billID string, amount uint64) (Preflight, error)
    PayBill(ctx context.Context, input PayBillInput) (PayBillResult, error)
}

type Preflight struct {
    OK             bool      `json:"ok"`
    Amount         uint64    `json:"amount"`
    Reasons        []string  `json:"reasons,omitempty"`
    Checks         []Check   `json:"checks"`
    RemainingTotal uint64    `json:"remainingTotal"`
    RemainingDaily uint64    `json:"remainingDaily"`
    ExpiresAt      time.Time `json:"expiresAt"`
    DecisionID     uint      `json:"decisionId"`
}

type PayBillInput struct {
    Account  string
    BillID   string
    Decision uint
    Amount   uint64
}

type PayBillResult struct {
    Receipt model.Receipt `json:"receipt"`
    TxHash  string        `json:"txHash"`
}
```

Tools, full signatures:

```go
type PreflightArgs struct {
    BillID string `json:"billId" jsonschema_description:"the bill the owner is asking about"`
    Amount uint64 `json:"amount,omitempty" jsonschema_description:"base units; omit to use the bill's amount"`
}

func newPreflightTool(payer BillPayer) (tool.InvokableTool, error)

type SubmitArgs struct {
    BillID         string `json:"billId"`
    DecisionID     uint   `json:"decisionId,omitempty"`
    ExpectedAmount uint64 `json:"expectedAmount" jsonschema_description:"the amount the preflight returned; a mismatch aborts"`
}

func newSubmitTool(payer BillPayer, config AgentConfig) (tool.InvokableTool, error)
```

There is deliberately **no** `confirmed` field the model can set. Consent is computed by the server in `ExecutorService.Authorize` from two sources and nowhere else: an approval the owner clicked in this turn, or a standing authorization the owner granted earlier for that bill, still inside its caps and expiry. The tool signature simply has no way to express "the user said yes", so a model that hallucinates consent produces a refusal rather than a payment.

There are exactly two ways a payment happens, and they must not be confused:

- **Through the model** (`submit_bill_payment`): only a live `payment_grants` row can authorize, because the model has no approval object and cannot obtain one. With no grant the tool returns `approval_required`, the supervisor asks, and the UI renders the approval card.
- **Through the UI** (`POST /agent/executor/pay`): the owner signs the approval with the device key, the body carries `approval`, and `Authorize` accepts it for that single call. This path never passes through the model.

`submit_bill_payment` refuses (`tool_error` with `code: approval_required`) whenever neither source is present, when `ExpectedAmount` differs from the bill, and when preflight said no. It returns `{"ok": true, "txHash": ..., "receipt": {...}}` on success, which the supervisor then quotes. `AGENT_REQUIRE_APPROVAL` stays `true` as the deployment default; the only way past it is a recorded owner grant, never a flag flipped for the demo and never an inferred autopay.

### 5.7 `AgentSigner`

```go
type AgentSigner interface {
    PublicKey(ctx context.Context) ([]byte, error)
    KeyHash(ctx context.Context) (string, error)
    Sign(ctx context.Context, digest []byte) ([]byte, error)
}

func NewAgentSigner(seed string, keyHash string) (AgentSigner, error)

type MLDSAAgentSigner struct {
    privateKey *mldsa.PrivateKey
    publicKey  []byte
    keyHash    string
}

type UnconfiguredSigner struct{}
```

| Method | `MLDSAAgentSigner` | `UnconfiguredSigner` |
|---|---|---|
| `PublicKey` | the 1,952-byte ML-DSA-65 public key | `503 agent_key_missing` |
| `KeyHash` | `0x` + hex `keccak256(publicKey)` | `503 agent_key_missing` |
| `Sign` | ML-DSA-65 signature over the 32-byte digest | `503 agent_key_missing` |

Signature encoding, exactly the router's format (`PhilaePayRouter.sol:547-557` verifies `abi.decode(signature, (bytes, bytes))` and `keccak256(publicKey) == payment.signer`):

```go
func EncodeMLDSASignature(publicKey []byte, signature []byte) (string, error) {
    args := abi.Arguments{{Type: mustType("bytes")}, {Type: mustType("bytes")}}
    packed, err := args.Pack(publicKey, signature)
    if err != nil {
        return "", err
    }

    return "0x" + hex.EncodeToString(packed), nil
}
```

Replacement path, named as `0005` §3.6 requires: `MLDSAAgentSigner` becomes `KMSAgentSigner` implementing the same three methods against AWS KMS `ML_DSA_65` / `ML_DSA_SHAKE_256`, with the key policy pinned to the executor role. Nothing else in this plan changes when that swap happens, because `AgentSigner` is the only seam.

Stdlib calls used (`mldsa.MLDSA65()`, `mldsa.NewPrivateKey`, `PrivateKey.Sign`, `mldsa.NewPublicKey`, `mldsa.Verify`) — `NewPublicKey` and `Verify` are VERIFIED in `service/public/auth_service.go:114-119`. `NewPrivateKey` and `PrivateKey.Sign` are **UNVERIFIED** against Go 1.27 stdlib source; `test/agent/signer_test.go::TestMLDSAAgentSigner_RoundTrip` resolves it before any other work starts.

### 5.8 Detector and analyzer service

**Before** — `backend/src/service/agent/analyzer_service.go` (157 lines): `Analyze` filters `bill.Name != "CloudBox"`, `receipt.MerchantID == 4`, writes decisions inline, and formats questions with `formatAmount`/`daysBetween`.

**After** — `backend/src/service/agent/subscription_service.go`:

```go
type SubscriptionService struct {
    Users     *repository.UserRepository
    Bills     *repository.BillRepository
    Receipts  *repository.ReceiptRepository
    Transfers *repository.TransferRepository
    Decisions *repository.DecisionRepository
    Chain     external.Client
}

type DetectInput struct {
    Account    string
    Now        time.Time
    WindowDays int
}

type SubscriptionCandidate struct {
    MerchantID   uint64    `json:"merchantId"`
    BillID       string    `json:"billId,omitempty"`
    Name         string    `json:"name"`
    Amount       uint64    `json:"amount"`
    IntervalDays int       `json:"intervalDays"`
    Occurrences  int       `json:"occurrences"`
    LastPaidAt   time.Time `json:"lastPaidAt"`
    NextDue      time.Time `json:"nextDue"`
    Existing     bool      `json:"existing"`
    Receipts     []string  `json:"receipts"`
}

func (service *SubscriptionService) Detect(ctx context.Context, input DetectInput) ([]SubscriptionCandidate, error)
func (service *SubscriptionService) Analyze(ctx context.Context, account string, month string) (FindingsView, error)
func (service *SubscriptionService) ListFindings(ctx context.Context, account string, month string) (FindingsView, error)
func (service *SubscriptionService) Persist(ctx context.Context, account string, input PersistFindingInput) (PersistedFinding, error)
```

Private steps, one responsibility each: `verifiedReceipts`, `groupByMerchant`, `medianGapDays`, `isRecurring`, `withBills`, `newSubscriptionFindings`, `priceIncreaseFindings`, `unusedSubscriptionFindings`, `capPressureFindings`, `spendAboveIncomeFindings`, `ensureDecision`.

`Finding` gains two fields (additive, the frontend type is extended in step):

```go
type Finding struct {
    Kind       string   `json:"kind"`
    MerchantID uint64   `json:"merchantId"`
    Question   string   `json:"question"`
    DecisionID uint     `json:"decisionId"`
    Actions    []string `json:"actions"`
    Severity   string   `json:"severity"`
    Numbers    []string `json:"numbers"`
}
```

### 5.9 Contract digest source, and the dead Go helpers

`backend/src/service/external/chain_service.go` contains two unexported digest helpers with **zero callers** (verified by grep over `backend/src`):

- `receiptDigest(...)` — reference only, never called.
- `payDigest(chainID, router, payment)` — never called, and it hardcodes EIP-712 domain version `keccak256("1")` while the deployed router's constructor is `EIP712("PhilaePay", "2")` (`PhilaePayRouter.sol:164`). A future caller would therefore compute a digest the router rejects.

**After:** both are deleted; the executor asks the contract instead.

```go
func (client *RPCClient) PayDigest(ctx context.Context, payment RelayPayment) (common.Hash, error)
func (client *RPCClient) ReceiptDigestFor(ctx context.Context, payment RelayPayment) (common.Hash, error)
func (client *RPCClient) SessionMerchant(ctx context.Context, account string, sessionKey string, merchantID uint64) (bool, error)
func (client *RPCClient) SessionPayout(ctx context.Context, account string, sessionKey string, merchantID uint64) (common.Address, error)
```

`PayDigest` packs the same tuple `Relay` already builds and `eth_call`s `payDigest(Pay)`; `ReceiptDigestFor` does the same for `receiptDigestFor(Pay)`. This is the pattern `frontend/lib/chain.ts:143-156` already uses, and it makes the contract the single source of truth.

`external.Session` gains three decoded fields so the executor can check the daily cap and read the agent id:

```go
type Session struct {
    Active        bool
    PerPaymentCap uint64
    DailyCap      uint64
    TotalCap      uint64
    SpentTotal    uint64
    SpentToday    uint64    // NEW  tuple word 8
    Day           uint64    // NEW  tuple word 7
    AgentID       string    // NEW  tuple word 0
    CategoryMask  uint32    // NEW  tuple word 5
    ExpiresAt     time.Time
    SessionKey    string
    Merchants     []string
}
```

Field order is VERIFIED against `PhilaePayRouter.sol:68-80`. The existing `decodeSession` already reads `tupleWord(1)`, `(2)`, `(3)`, `(4)`, `(6)`, `(9)` and the merchant array at `tupleWord(10)`, so only three new words are added.

### 5.10 `ExecutorService`

**Before** — `backend/src/service/agent/executor_service.go` (23 lines): a struct with `Users`, `Bills`, `Receipts`, `Transfers`, `Chain`, plus a private `digest(string) string` helper used nowhere else.

**After**

```go
type ExecutorService struct {
    Users     *repository.UserRepository
    Bills     *repository.BillRepository
    Receipts  *repository.ReceiptRepository
    Transfers *repository.TransferRepository
    Decisions *repository.DecisionRepository
    Grants    *repository.PaymentGrantRepository   // NEW, see §5.10.1
    Chain     external.Client
    Payments  *customer.CheckoutService
    Signer    AgentSigner
    Verifier  SignatureVerifier                   // narrow seam over public.AuthService
    KeyHash   func(ctx context.Context, account string) (common.Hash, error) // Chain.AccountKeyHash
}

// Consent is the only thing PayBill may act on. It is produced by Authorize,
// never by the model and never by a boolean from the client.
type Consent struct {
    Granted   bool
    Source    string    // "turn" | "grant"
    GrantID   uint
    Amount    uint64    // the amount the owner approved
    ExpiresAt time.Time
}

func (service *ExecutorService) Authorize(ctx context.Context, input AuthorizeInput) (Consent, error)
func (service *ExecutorService) Preflight(ctx context.Context, account string, billID string, amount uint64) (Preflight, error)
func (service *ExecutorService) PayBill(ctx context.Context, input PayBillInput) (PayBillResult, error)
```

`Authorize` is the consent gate the rest of this plan refers to. It takes exactly two inputs and trusts neither by itself:

```go
type AuthorizeInput struct {
    Account    string
    BillID     string
    Amount     uint64
    Approval   *Approval   // present only when the owner just approved in this turn
}

type Approval struct {   // produced by the owner's device, verified by the server
    Account   string
    BillID    string
    Amount    uint64
    Nonce     string
    ExpiresAt time.Time
    Signature string    // ML-DSA over approvalDigest(Approval), 65-byte public key bound to PK_HASH
}
```

`SignatureVerifier` and `KeyHash` are the only two dependencies the gate needs:

```go
type SignatureVerifier interface {
    Verify(publicKey, message, signature string, expectedKeyHash common.Hash) bool
}
```

`public.AuthService` gains one exported method, `Verify`, delegating to the existing private `verifyMlDsaSignature` (`auth_service.go:99`); nothing else in it changes. The expected key hash comes from `Chain.AccountKeyHash(ctx, account)` (`chain_service.go:350`), which already reads `PK_HASH()` from the account contract, so the approval is bound to the same key the account will accept on chain.

Resolution order: a valid `Approval` (signature verified by `public.AuthService`, account matches, amount matches, not expired, nonce unused) yields `Source: "turn"`; otherwise a live row in `payment_grants` for this account and bill, with `Amount <= Cap` and `ExpiresAt > now`, yields `Source: "grant"`. Neither yields `Granted: false`, which `PayBill` turns into `&AppError{Code: "approval_required"}` before any gas is spent.

The approval message is fixed on both sides, because a mismatch here would silently refuse every real approval:

```text
message   = "philaepay:approval:" + account.toLowerCase() + ":" + billID + ":" + amount + ":" + expiresAtUnix + ":" + nonce
signature = ML-DSA-65.sign(UTF8(message), ownerSecretKey)
payload   = abi.encode(bytes publicKey, bytes signature)
```

The server verifies `payload` with `public.AuthService` against the account's on-chain `PK_HASH` (the same binding login uses), then checks `amount == bill.Amount`, `expiresAt > now`, and that `nonce` is unused — the nonce is consumed in `user_nonces`, the table that already exists for login, so there is no second nonce store. A replayed approval therefore fails on the consumed nonce, not on a signature that still looks valid.

The approval object is signed on the device, so the server never takes the client's word for it: a forged `Approval` fails signature verification, and a model cannot construct one because it has no ML-DSA key and no access to the signing call.

`Preflight` returns `OK: false` with reasons rather than an error whenever the refusal is a policy decision, and returns `&AppError{Code: "agent_key_missing"}` only when the signer cannot act at all.

`PayBill` steps 1–15 of §3.4, ending in:

```go
receipt, err := service.Payments.SubmitRelay(ctx, input.Account, relayInput)
if err != nil {
    return PayBillResult{}, err
}

return PayBillResult{Receipt: receipt, TxHash: receipt.TxHash}, nil
```

`SubmitRelay(ctx context.Context, account string, input RelayInput) (model.Receipt, error)` already exists and performs `Chain.Relay` and `Receipts.Insert`, so the executor adds no second write path and no second submitter. The `txHash` comes from the persisted receipt row, not from a second call to the chain.

Decision hash: the existing `decisionHash(decision, at)` in `decision_service.go` produces a `sha256` of `id:account:billID:action:unix`. It goes into `Pay.decisionHash`, which the router only requires to be non-zero for a session payment (`ZeroDecisionHash`, `PhilaePayRouter.sol:486`). The existing function is kept unchanged so a stored `Decision.Hash` always equals the hash that was paid. UNVERIFIED that a `keccak256`-style digest is expected anywhere; the router treats it as an opaque non-zero `bytes32`.

### 5.10.1 `payment_grants`, the only standing authorization

A standing authorization is a row the owner creates by an explicit act, never a flag the agent sets.

```sql
CREATE TABLE payment_grants (
    id          BIGSERIAL PRIMARY KEY,
    account     TEXT        NOT NULL,
    bill_id     TEXT        NOT NULL,
    cap         BIGINT      NOT NULL,     -- per-payment cap in micros
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at  TIMESTAMPTZ
);
CREATE INDEX payment_grants_live ON payment_grants (account, bill_id)
    WHERE revoked_at IS NULL;
```

```go
type PaymentGrant struct {
    ID        uint      `gorm:"primaryKey"`
    Account   string    `gorm:"index"`
    BillID    string
    Cap       uint64
    ExpiresAt time.Time
    CreatedAt time.Time
    RevokedAt *time.Time
}

func (repo *PaymentGrantRepository) Live(ctx context.Context, account, billID string) (*model.PaymentGrant, error)
func (repo *PaymentGrantRepository) Create(ctx context.Context, grant *model.PaymentGrant) error
func (repo *PaymentGrantRepository) Revoke(ctx context.Context, id uint) error
func (repo *PaymentGrantRepository) ListByAccount(ctx context.Context, account string) ([]model.PaymentGrant, error)
```

The row is created only by `POST /agent/grants`, whose handler requires the body to carry an ML-DSA `Approval` signed on the device for exactly `{account, billId, cap, expiresAt}` — the same verification path as a single payment approval. Without that signature the endpoint refuses with `approval_required`. Revoking is `DELETE /agent/grants/:id`, and `Authorize` treats `revoked_at` and `expires_at` as hard stops.

The UI exposes it as one toggle per bill, "Allow this bill to renew automatically", with the cap and the expiry shown before the owner signs. Unchecking writes the revoke. This is what makes "except where the owner has already explicitly granted permission" a real object rather than a sentence in a prompt.

### 5.11 Call flow

```text
POST /api/v1/agent/chat
  handler.Chat -> ChatService.Execute
  -> supervisor runner             (route tool, maybe ask_user)
  -> graph branch
      analyzer runner              (six read/write tools -> SubscriptionService / repositories)
      executor runner              (preflight_payment, submit_bill_payment)
  -> supervisor runner             (states the result in the owner's words)
  -> ChatResult{reply, questions, cards, findings, payment}

POST /api/v1/agent/executor/pay     (deterministic approval, no model)
  handler.Pay -> ExecutorService.PayBill
  -> preflight (chain session, bill, decision)
  -> external.Client.PayDigest / ReceiptDigestFor   (eth_call)
  -> AgentSigner.Sign(digest) -> abi.encode(bytes, bytes)
  -> customer.CheckoutService.SubmitRelay
      -> external.Client.Relay -> legacy tx -> router.pay
      -> ReceiptRepository.Insert
  -> {receipt, txHash}

POST /api/v1/agent/analyzer/run
  handler.Analyze -> SubscriptionService.Analyze
  -> Detect + five rule sets -> decisions rows (idempotent)
  -> FindingsView
```

### 5.12 ChatService

```go
type ChatService struct {
    Config AgentConfig
    Runtime *Runtime
}

type ChatInput struct {
    Account string
    Message string
    History []Turn
}

type Turn struct {
    From string `json:"from"`
    Text string `json:"text"`
}

type ChatResult struct {
    Reply     string          `json:"reply"`
    Questions []string        `json:"questions"`
    Cards     []Card          `json:"cards"`
    Findings  []Finding       `json:"findings"`
    Payment   *PaymentResult  `json:"payment,omitempty"`
    Refusal   string          `json:"refusal,omitempty"`
}

func (service *ChatService) Execute(ctx context.Context, input ChatInput) (ChatResult, error)
```

`Execute` builds the message list (`schema.UserMessage` for the owner's turns, `schema.AssistantMessage` for the agent's, capped at `HistoryTurns`), binds the `RunContext`, invokes the compiled graph, and returns the last supervisor text. If the graph produces no text, `Reply` is empty and the handler answers `502 agent_no_reply` — it never substitutes a canned sentence.

### 5.13 Handlers and routes

```go
func Chat(c *gin.Context)      // POST /agent/chat
func Pay(c *gin.Context)       // POST /agent/executor/pay
func Detect(c *gin.Context)    // POST /agent/subscriptions/detect
```

```go
protected.POST("/chat", agenthandler.Chat)
protected.POST("/subscriptions/detect", agenthandler.Detect)
protected.POST("/executor/pay", agenthandler.Pay)
```

Each handler parses, validates, calls one service method and maps the response — no query, no rule.

### 5.14 Frontend

`frontend/lib/types.ts`:

```ts
export type AgentCard = {
    kind: 'evidence' | 'list' | 'approval' | 'refuse' | 'payment';
    billId?: string;
    checks?: { label: string; value: string; passed: boolean }[];
    rows?: { name: string; who: string; amount: number }[];
    count?: number;
    total?: number;
    cap?: number;
    amount?: number;
    reason?: string;
    receipt?: Receipt;
};

export type AgentReply = {
    reply: string;
    questions: string[];
    cards: AgentCard[];
    findings: Finding[];
    payment?: { receipt: Receipt; txHash: string };
};

export type AgentChatInput = { message: string; history: { from: 'me' | 'agent'; text: string }[] };

export type PayBillResult = { receipt: Receipt; txHash: string };
```

`frontend/hooks/queries.ts`:

```ts
export function useAgentChat() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (input: AgentChatInput) => sendAgentMessage(input),
        onSuccess: () => refreshMoney(queryClient),
    });
}

export function usePayBill() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (input: { billId: string; decisionId?: number; amount?: number }) => payBill(input),
        onSuccess: () => refreshMoney(queryClient),
    });
}

export function useDetectSubscriptions() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: () => detectSubscriptions(),
        onSuccess: () => refreshMoney(queryClient),
    });
}
```

The chat page's `ask()` becomes:

```ts
const ask = async (raw: string) => {
    const clean = raw.trim();
    if (!clean || chat.isPending) {
        return;
    }
    setMessages((current) => [...current, { id: nextId(), from: 'me', text: clean }]);
    setDraft('');
    const reply = await chat.mutateAsync({ message: clean, history: historyOf(messages) });
    setMessages((current) => [...current, ...replyToMessages(reply)]);
};
```

`renderCard` switches on `AgentCard.kind` and reads only backend fields: `checks` for the approval card, `rows`/`count`/`total` for the list card, `cap`/`amount`/`reason` for the refuse card, `receipt` for the paid state. `EvidenceCard` keeps its design but takes `lastOpened` and `evidence` from the card instead of `chargesFor()`.

### 5.15 Deleted symbols

| File | Symbol | Reason |
|---|---|---|
| `frontend/app/app/agent/chat/page.tsx` | `answer()` (lines 336–423) | the regex reply engine this plan replaces |
| same | the `return [{ from: 'agent', text: 'I read your receipts and bills, answer questions about your money, ...' }]` catch-all | canned reply; a real reply now comes from the model or the request fails |
| same | `approve()`'s `error: '... the agent key is not provisioned yet, so nothing was signed.'` | canned refusal replaced by `usePayBill()` and a real `agent_key_missing` error |
| same | `findBillFor()` | only caller was `answer()` |
| same | `approvalChecks()` | backend returns `checks`; recomputing caps in the browser double-counts |
| same | `chargesFor()`, `latestDay()`, `unusedDays()`, `normalize()` | only callers were `answer()`, `approvalChecks()` and `flaggedBill`; the backend answers all three |
| same | `CHIP_STATIC` | replaced by `suggestions[]` from `POST /agent/chat`; the two design strings are preserved verbatim as the backend's suggestion text |
| same | `analyze.mutateAsync()` inside `ask()` | the "if the text matches /why\|flag\|stop\|evidence/" side effect disappears with the regex |
| `backend/src/service/agent/executor_service.go` | `digest(string) string` | unused; sha256 of a string is not a payment digest |
| `backend/src/service/agent/analyzer_service.go` | whole file: `AnalyzerService`, `Analyze`, `ensureDecision`, `daysBetween`, `formatAmount` | replaced by `SubscriptionService`; `daysBetween`/`formatAmount` move unchanged |
| `backend/src/service/external/chain_service.go` | `receiptDigest()`, `payDigest()` | dead code, and `payDigest` uses EIP-712 domain version `1` against a router deployed with `2` |
| `frontend/hooks/queries.ts` | `useRunAnalyzer`'s client-side `setQueryData` fallback | findings now come from the same endpoint that writes them; the cache is invalidated, not patched |

## 6. UI/UX Changes

The design does not change. `docs/design/` stays the source of truth: same Agent screen, same chat route, same cards, same copy for the two suggestion chips and the standing instruction block. What changes is where the words come from.

| Screen | Before | After |
|---|---|---|
| `/app/agent/chat` | every bubble produced by `answer()` from regexes; "Approve and pay" always fails | bubbles produced by `POST /agent/chat`; "Approve and pay" calls `POST /agent/executor/pay` and shows the real receipt or the real refusal |
| `/app/agent/chat` header | `status` from `useSession()` (real) | unchanged |
| `/app/agent/chat` approval card | checks computed in the browser | `checks` from the backend preflight, same three labels and the same pinned-payout row |
| `/app/agent/chat` refuse card | derived from `perPaymentCap` in the browser | `reason` from the backend, one of the six executor codes, rendered in `#ff6b5e` |
| `/app/agent` headline | statement `net` (real) | unchanged |
| `/app/agent` subscription lines | `usedLine()` computes "Not opened since X" from `bill.lastUsedAt` | `GET /agent/analyzer/findings` supplies `numbers[]` and `severity`; the same sentence, one source |
| `/app/agent` standing instruction | static prototype copy, P1 | unchanged (still labelled P1) |

States that must exist and are already styled:

1. **Thinking** — the existing `Typing` dots while `useAgentChat().isPending`.
2. **Questions** — `questions[]` rendered as chips above the input, reusing `.chipq`.
3. **Refusal** — the existing `RefuseCard`, with `reason` in `#ff6b5e` and the two existing buttons.
4. **Paid** — the existing `ApprovalCard` `done` state, with the real digest and tx hash in mono.
5. **Key missing** — the approval card's `Approve and pay` disabled plus the sentence "My signing key is not set up, so I cannot pay this yet." in `#ff6b5e`. No fake progress.

Motion, tokens, radii, fonts and the 390×844 layout are untouched; `motion.css` classes `stg`, `msg`, `pop`, `spin`, `bar` are reused as they already are in the file.

## 7. Flowchart

```mermaid
sequenceDiagram
  autonumber
  participant U as Owner (browser)
  participant H as handlers/agent.Chat
  participant C as ChatService
  participant S as supervisor agent
  participant A as analyzer agent
  participant E as executor agent
  participant X as ExecutorService
  participant R as Relayer (existing)
  participant P as PhilaePayRouter

  U->>H: POST /agent/chat {message, history}
  H->>C: Execute
  C->>S: runner.Run(messages)
  S->>S: route(route=analyzer_then_executor, request="...")
  S->>C: branch
  C->>A: runner.Run(request as UserMessage)
  A->>A: get_receipts / get_bills / get_session / detect_subscriptions
  A->>A: persist_finding(decisionId)
  A-->>C: "System note: <findings + numbers>"
  C->>S: runner.Run(note)
  alt owner approved in this turn or holds a recorded grant for this bill
    S->>C: route(route=executor_only)
    C->>E: runner.Run(note)
    E->>X: preflight_payment(billId)
    X-->>E: {ok, checks, remaining}
    E->>E: submit_bill_payment(billId, decisionId, expectedAmount)
    X->>X: Authorize(account, bill, turn) -> consent or approval_required
    E->>X: PayBill
    X->>X: session caps + expiry + allowlist + payout
    X->>X: PayDigest/receiptDigestFor (eth_call)
    X->>X: AgentSigner.Sign -> abi.encode(bytes,bytes)
    X->>R: SubmitRelay
    R->>P: pay(Pay, signature)
    P-->>X: ReceiptPaid
    X-->>E: {receipt, txHash}
    E-->>C: "System note: paid <bill>, receipt <digest>"
  else no in-turn approval and no recorded grant
    S->>S: ask_user with the approval card; nothing is signed
  end
  C->>S: runner.Run(note)
  S-->>C: final text for the owner
  C-->>H: {reply, questions, cards, findings, payment}
  H-->>U: JSON
```

```mermaid
flowchart TD
  D0[start: receipts for account] --> D1{status == verified?}
  D1 -- no --> D0
  D1 -- yes --> D2[group by merchant_id]
  D2 --> D3{>= 2 receipts in window?}
  D3 -- no --> D9[bill_only / no finding]
  D3 -- yes --> D4[gaps in days, median period]
  D4 --> D5{20 <= period <= 45 and every gap within 20%?}
  D5 -- no --> D9
  D5 -- yes --> D6{candidate exists as a bill?}
  D6 -- yes --> D7[existing subscription]
  D6 -- no --> D8[new_subscription finding]
  D7 --> D10[price_increase / unused_subscription / renewal_exceeds_cap]
  D10 --> D11[persist decisions row, finding_key = kind:merchantId:cycle]
  D8 --> D11
  D11 --> D12[return findings with decisionId]
```

## 8. Verification Plan

No command in this plan has been run yet: it is written in Planning Mode (`AGENTS.md` §2.1). Every expectation below is what the implementation must demonstrate on approval.

### 8.1 Backend tests (`backend/src/tests/`, stdlib `testing`, no testify)

There are **no** `*_test.go` files in `backend/` today (verified with `find backend -name "*_test.go"`, empty). All of the following are new.

| # | Invariant | Test |
|---|---|---|
| G-1 | An ML-DSA signer round-trips: sign a digest, verify with `mldsa.Verify` | `test/agent/signer_test.go::TestMLDSAAgentSigner_RoundTrip` |
| G-2 | The encoded signature decodes as `abi.decode(..., (bytes,bytes))` and `keccak256(publicKey)` equals `KeyHash` | `test/agent/signer_test.go::TestEncodeMLDSASignature_AbiShape` |
| G-3 | `UnconfiguredSigner` returns `agent_key_missing` and never a signature | `test/agent/signer_test.go::TestUnconfiguredSigner_Refuses` |
| G-4 | Recurring receipts produce one candidate with the median interval | `test/agent/subscription_test.go::TestDetect_FindsMonthlyPattern` |
| G-5 | Irregular gaps produce no candidate | `test/agent/subscription_test.go::TestDetect_RejectsIrregularGaps` |
| G-6 | One receipt is never a subscription | `test/agent/subscription_test.go::TestDetect_NeedsTwoReceipts` |
| G-7 | Unverified receipts are ignored | `test/agent/subscription_test.go::TestDetect_IgnoresUnverified` |
| G-8 | A candidate that already has a bill is not a `new_subscription` | `test/agent/subscription_test.go::TestDetect_AttachesExistingBill` |
| G-9 | Two runs in one cycle yield one decision row, same `decisionId` | `test/agent/subscription_test.go::TestAnalyze_DecisionIdempotent` |
| G-10 | Price increase needs two verified receipts for the same merchant | `test/agent/subscription_test.go::TestAnalyze_PriceIncreaseNeedsTwoReceipts` |
| G-11 | No fixture strings: detection works for an arbitrary merchant id and name | `test/agent/subscription_test.go::TestDetect_NoFixtureDependency` |
| G-12 | Each executor refusal returns its code without signing | `test/agent/executor_test.go::TestPreflight_RefusalCodes` |
| G-13 | `PayBill` with an over-cap bill returns `session_cap` and never calls `Relay` | `test/agent/executor_test.go::TestPayBill_OverCapDoesNotRelay` |
| G-14 | `PayBill` with an expired session returns `session_expired` | `test/agent/executor_test.go::TestPayBill_ExpiredSession` |
| G-15 | `PayBill` with no signer returns `agent_key_missing`, HTTP 503 | `test/agent/executor_test.go::TestPayBill_NoSigner` |
| G-16 | A successful path calls `Relay` exactly once with `signer == pkHash` and an `abi.encode(bytes,bytes)` payload | `test/agent/executor_test.go::TestPayBill_RelaysOnceWithEncodedSignature` |
| G-17 | The supervisor tool set contains no payer and the executor tool set contains no router reader | `test/agent/tools_test.go::TestRoles_ToolSeparation` |
| G-18 | `Snapshot`/`Session` decode reads `spentToday`, `day`, `agentId`, `categoryMask` from the router tuple | `test/external/session_test.go::TestDecodeSession_AgentFields` |

Exact commands and expected output:

```bash
cd backend && go build ./... && echo BUILD_OK
# expected: BUILD_OK

cd backend && go vet ./... && echo VET_OK
# expected: VET_OK

cd backend && go test ./src/tests/agent/... -run 'TestMLDSAAgentSigner|TestEncodeMLDSASignature|TestUnconfiguredSigner' -v
# expected: three "--- PASS" lines and "ok  .../src/tests/agent"

cd backend && go test ./src/tests/... -count=1
# expected: "ok" for every package, no FAIL

cd backend && go list -m github.com/cloudwego/eino github.com/cloudwego/eino-ext/components/model/openai
# expected:
# github.com/cloudwego/eino v0.9.15
# github.com/cloudwego/eino-ext/components/model/openai v0.1.13

cd backend && grep -rnE '"CloudBox"|"News\+"|MerchantID == 4' src/service/agent/ ; echo "EXIT=$?"
# expected: no matching lines, EXIT=1
```

### 8.2 Live model check

```bash
cd backend && OPENAI_BASE_URL=https://api.commandcode.ai/provider/v1 \
  OPENAI_MODEL=deepseek/deepseek-v4.1-flash \
  OPENAI_API_KEY="$OPENAI_API_KEY" \
  go test ./src/tests/agent/... -run TestChatModel_ToolCalling -v
# expected: PASS, and the test logs the tool name the model chose
```

The test builds one `ToolCallingChatModel` through the real `NewChatModel` and asks a question whose only correct answer is a tool call; it asserts a non-empty `ToolCalls` slice. This is the test that proves eino's OpenAI component reaches `api.commandcode.ai/provider/v1` — the owner verified the host and tool calling with a raw request, not through eino, so this specific hop is **UNVERIFIED** until this test passes.

Same base-URL trap, asserted negative:

```bash
curl -s -o /dev/null -w '%{http_code}\n' https://api.commandcode.ai/v1/chat/completions
# expected: 404
curl -s -o /dev/null -w '%{http_code}\n' https://api.commandcode.ai/provider/v1/chat/completions
# expected: 200 (with a valid key and body; 401/405 without)
```

### 8.3 HTTP checks

```bash
cd backend && AGENT_ENABLED=true go run . &
# expected: server on :8080, one log line about the signing key (configured or not)

TOKEN=...   # from POST /api/v1/public/auth/wallet

curl -sS -X POST localhost:8080/api/v1/agent/chat \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"message":"How much can my agent still pay, and what renews first?","history":[]}' | jq -r '.reply' | head -3
# expected: 1-4 sentences naming a real cap figure and a real renewal date; no placeholder text;
# the string "I read your receipts and bills" must not appear

curl -sS -X POST localhost:8080/api/v1/agent/subscriptions/detect \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{}' | jq '.candidates | length'
# expected: a number >= 1 for the demo account, 0 for an empty account

curl -sS -X POST localhost:8080/api/v1/agent/analyzer/run \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"month":"2026-12"}' | jq -r '.findings[].kind'
# expected: only kinds from the §3.3 table, at least one for the demo account

curl -sS -o /dev/null -w '%{http_code}\n' -X POST localhost:8080/api/v1/agent/executor/pay \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"billId":"does-not-exist"}'
# expected: 404

# with AGENT_MLDSA_SEED unset:
curl -sS -X POST localhost:8080/api/v1/agent/executor/pay \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"billId":"<a real bill id>"}' | jq -r '.error.code'
# expected: agent_key_missing
```

### 8.4 One real payment (gated, manual)

```bash
cd backend && AEVUM_E2E=1 AGENT_MLDSA_SEED="$AGENT_MLDSA_SEED" SESSION_KEY="$SESSION_KEY" \
  go test ./src/tests/agent/... -run TestPayBill_Live -v
# expected: PASS, printing txHash and receipt digest; the explorer shows router.pay with
# signer == SESSION_KEY and agentId != bytes32(0) in ReceiptPaid
```

Recorded in `docs/EVIDENCE.md`: tx hash, receipt digest, block, `spentTotal` before and after.

### 8.5 Frontend

```bash
cd frontend && npx tsc --noEmit && echo TYPES_OK
# expected: TYPES_OK

cd frontend && pnpm build
# expected: build succeeds, 15 routes, no type error

cd frontend && pnpm test --passWithNoTests
# expected: exit 0
```

There is no `lint` script in `frontend/package.json` (verified: only `dev`, `build`, `start`, `test`), so `npx tsc --noEmit` is the type gate. Whether `vitest run` exits 0 with zero test files is **UNVERIFIED**; `--passWithNoTests` is used for the baseline and the new tests below remove the doubt.

Deletion proof:

```bash
cd frontend && grep -c 'const answer' app/app/agent/chat/page.tsx ; echo "EXIT=$?"
# expected: no output, EXIT=1

cd frontend && grep -c 'not provisioned yet' app/app/agent/chat/page.tsx ; echo "EXIT=$?"
# expected: no output, EXIT=1

cd frontend && grep -c 'I read your receipts and bills' app/app/agent/chat/page.tsx ; echo "EXIT=$?"
# expected: no output, EXIT=1

cd frontend && grep -rn 'fetch(' app/app/agent/ ; echo "EXIT=$?"
# expected: no output, EXIT=1
```

New frontend tests:

| # | Invariant | Test |
|---|---|---|
| F-A-1 | The chat view renders only what the API returned; a canned phrase never appears | `app/app/agent/chat/page.test.tsx::TestChat_RendersBackendReplyOnly` |
| F-A-2 | An empty `reply` renders the error state, not placeholder copy | `TestChat_NoReplyShowsError` |
| F-A-3 | `agent_key_missing` disables Approve and shows the exact sentence | `TestChat_KeyMissingDisablesApprove` |
| F-A-4 | Every agent call goes through TanStack Query hooks, not `fetch` | `hooks/queries.test.ts::TestAgent_UsesQueryHooks` |

### 8.6 Visual acceptance

The Agent and chat screens are re-screenshotted at 390×844, `deviceScaleFactor 2`, `prefers-reduced-motion: reduce`, and compared against `docs/design/screens/`. No layout token, string or animation changes in this plan, so any pixel difference is a defect of the implementation, not of the design.

### 8.7 Static and privacy checks

```bash
cd backend && grep -rn 'OPENAI_API_KEY\|AGENT_MLDSA_SEED' src/logger src/service/agent | grep -v '_test.go' ; echo "EXIT=$?"
# expected: no logging line, EXIT=1 (config reads in config.go are outside these paths)

cd backend && grep -rn 'RELAYER_PRIVATE_KEY' src/service/agent ; echo "EXIT=$?"
# expected: no output, EXIT=1 — the agent never borrows the relayer key

cd backend && grep -rn 'float64' src/service/agent ; echo "EXIT=$?"
# expected: no output, EXIT=1 — money stays uint64
```

## 9. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| D-1 | **How subscription detection defines a subscription.** The plan uses: ≥ 2 verified receipts in 180 days, median gap 20–45 days, every gap within ±20 %. | feature B, the pitch sentence | Adopt as written; expose the five constants so a reviewer can change them without reading the algorithm. |
| D-2 | **May the executor act without an explicit approval for that payment?** | feature A, the demo script | **Resolved by the owner, 2026-12-08: the executor must ask, except where the owner has already explicitly granted permission.** Consent is computed server-side in `ExecutorService.Authorize` from an in-turn approval or a recorded standing authorization for that bill, inside its caps and expiry. `AGENT_REQUIRE_APPROVAL=true` remains the default and is not flipped for the demo. The tool has no `confirmed` argument, so the model cannot grant consent to itself. §3.0 and §5.6 record the rule. |
| D-3 | **Where the agent ML-DSA key lives.** `0005` D-7 says AWS KMS `ML_DSA_65`. v1.0 implements a seed in an env var behind `AgentSigner`. | deploy, `docs/THREAT_MODEL.md` | Env seed for the demo, `KMSAgentSigner` before any real money. The seam exists either way; the claim in the pitch depends on this. |
| D-4 | **Is `bill.last_used_at` an acceptable usage signal?** `0003` §3.5 and `AGENTS.md` §5 require a signed `Usage.v1` attestation, and no `usage_attestations` table exists. | `unused_subscription` finding, the "Not opened in 26 days" line | Two options: (a) implement `Usage.v1` verification (a backend partial, not this plan) and keep the claim; (b) keep `last_used_at` and label the finding "last recorded use", never "verified". Recommend (b) for now, (a) after Demo Day. |
| D-5 | **May the model phrase the advice, or only relay it?** | analyzer, D-1 wording | Model phrases, arithmetic decides. The kind, the numbers and the decision row are deterministic; only the sentence varies. No tool lets the model create a finding the arithmetic did not produce. |
| D-6 | **Chat history: client-held or a table?** No new table is proposed. | `/agent/chat` shape | Client-held for v1.0 (`history[]`, capped at `AGENT_HISTORY_TURNS`); a `agent_messages` table is a separate plan if the demo needs cross-device history. |
| D-7 | **eino interrupts vs plain questions.** PulsarFi pauses a turn with `tool.StatefulInterrupt` and a Postgres checkpoint store; this plan asks in the reply text. | supervisor UX | Plain questions. Interrupts add a checkpoint store and a resume protocol for a chat that already survives on request/response. Revisit only if the demo needs a multi-turn form. |
| D-8 | **Delete or fix the dead Go digest helpers.** `payDigest` uses EIP-712 version `1`; the router is `EIP712("PhilaePay","2")`. | backend hygiene | Delete both; read the digests from the contract via `eth_call`. Fixing them would leave two implementations of the same digest. |
| D-9 | **Model, timeout and cost.** `deepseek/deepseek-v4.1-flash`, 90 s per call, 8 iterations per role, 3 roles per turn. | demo latency | Keep. A worst-case turn is 24 model calls; the demo must show a reply in under ~8 s. Measure in §8.3 and record the number. |
| D-10 | **Session fields to decode.** `external.Session` gains `spentToday`, `day`, `agentId`, `categoryMask`, which also widens `GET /agent/session`. | executor daily-cap check | Add all four; the widening is additive JSON and the Home card already ignores unknown fields. |
| D-11 | **Rollout flag.** `AGENT_ENABLED=false` must degrade to a clear 503, not to the old regex. | demo day | Ship the flag; delete `answer()` in the same commit so there is no silent fallback to fake replies. |

## 10. Chat surface (added in 1.6)

Four things the owner named after using it, and the rule each one follows.

| Requirement | Implementation | Rule it encodes |
|---|---|---|
| A conversation can be resumed | `frontend/lib/chatStore.ts` keeps threads per account in `localStorage`, `title` = the first user message, ordered by `updatedAt` | A chat that disappears on navigation is not a chat. Client-held because the server must not store what the owner asked (§5.10.1 keeps its data; this keeps the conversation) |
| The welcome stays | It is written as message 1 of a new thread, not rendered as a separate screen | Anything shown in the conversation is part of the conversation |
| History is clickable | `/app/agent` lists the last 5 threads with a "New chat" action; `/app/agent/chat?t=<id>` opens one, `?new=1` starts one | The list is the entry point, not a menu hidden behind a gesture |
| The wait is visible | `Thinking` shows "Reading your receipts, bills and session · Ns" while the turn is in flight | It names the work in general and the elapsed time, never a phase the client cannot observe |

The turn itself is still one HTTP call, so the indicator is deliberately not a multi-step animation: the backend is the only thing that knows when the model answered, and it answers once.

Two rules this section also settles: no financial sentence is rendered when `net === 0` (a month with no movement is not news), and no canned sentence is produced in Go — `chat_service.go` returns `agent_no_reply` with HTTP 502 when the model produces no text, rather than inventing a reply.

### 10.1 Revoking the agent

The button used to promise a signature it never asked for. The path now is the same shape as a payment, with the roles unchanged:

```text
device:  sessionRevokeDigest({account, key, nonce, deadline})  <- read from the router
device:  signature = ML-DSA-65.sign(digest)                    <- abi.encode(publicKey, signature)
server:  POST /agent/session/revoke {key, nonce, deadline, signature}
server:  RevokeSession -> router.revokeSessionBySig(...)       <- relayer pays gas only
router:  _isValidAccountSignature(account, digest, signature)  <- the account is the authority
```

Guards, in this order, all before gas: key and signature present, `deadline > now`, nonce is an integer, signature is hex. `TestRevokeRefusesAnExpiredDeadline` asserts no transaction is submitted for a past deadline; `TestRevokeSubmitsTheSignedKey` asserts the signed key is the one revoked. The UI shows "Signing and revoking…" while the mutation runs, then the transaction hash.

### 10.2 Streaming the turn

`POST /agent/chat/stream` runs the same turn as `/agent/chat` and forwards every event the runtime actually produced, as SSE frames:

```text
phase  supervisor
tool   supervisor  route              end
tool   supervisor  get_account_summary end
route  analyzer_only
phase  analyzer
tool   analyzer    detect_subscriptions end
tool   analyzer    get_receipts        end
phase  supervisor
done   { reply, questions, cards, findings }
```

Two rules make this honest:

- **Nothing is invented.** The frames come from `adk.Runner.Run`'s event stream (`MessageVariant.Role`, `MessageVariant.ToolName`) and from `TurnState.Route`. The client renders what arrived; a slow tool produces no frame, and the UI shows the last real one with an elapsed clock.
- **The route is announced once**, from the supervisor's own decision (`TurnState.Route`), not inferred from the reply text.

Token deltas **are** produced. `adk.ChatModelAgent` yields a `MessageStream` when the runner is built with `EnableStreaming: true`, and `readStream` forwards every chunk as a `delta` frame. Measured on the local stack: a one-sentence greeting produced 6 delta frames, a four-sentence answer produced 22. The earlier note in 1.8 claiming otherwise was wrong: the stream was arriving and the loop simply never emitted it.

The client consumes the stream because `EventSource` cannot POST; it reads the body with `fetch` and parses `data:` frames, appending deltas into the live assistant bubble when they exist and otherwise showing the current role and tool.

### 10.3 The model's reasoning, not a label

The provider streams `reasoning_content` alongside the answer. eino keeps it in the message extra rather than the message body, so it is read with `extopenai.GetReasoningContent(message)` and forwarded as a `thinking` frame:

```text
{"type":"thinking","role":"supervisor","text":"The owner asks which subscriptions…"}
{"type":"route","role":"supervisor","route":"analyzer_only","text":"what the analyst must answer"}
{"type":"tool","role":"analyzer","tool":"get_receipts","phase":"end"}
{"type":"delta","role":"supervisor","text":"You are paying two subscriptions…"}
```

Measured on the local stack for one question: **661 thinking frames**, one route frame, seven tool frames, then the answer.

The rule this section fixes: the chat surface shows nothing that a human wrote about the turn. The waiting text is the model's own reasoning; the route line shows the supervisor's decision and the request it handed over; the tool line names a tool that actually ran. If the model produces no reasoning, the block is absent rather than replaced with a sentence. `thinking` and `route` are stored on the message, so reopening a conversation shows the same reasoning that produced that answer.

### 10.4 Money is quoted from the token, not from an integer

`get_account_summary` used to return only base units, so the agent did the honest thing and said "1,000,000 unit dasar token" — correct and useless. The tool now carries the token's own metadata:

```go
symbol, decimals := Chain.TokenMeta(ctx)   // symbol() and decimals() eth_calls, cached
BalanceText  = formatMicrosWith(balance, symbol, decimals)
MonthInText  = …
```

`AccountSummary` exposes `symbol`, `decimals`, `balanceText`, `monthInText`, `monthOutText`, `dueNextSevenText`, `dueNextThirtyText` beside the numbers, and the tool description tells the model to quote the `*Text` fields verbatim and never to restate a raw integer as money. Measured after the change: "Your balance is 0 tUSD8. This month you took in 3.10 tUSD8…" instead of a bare `1000000`.

Reasoning is now grouped by role in the message: `thinking: [{role, text}]`, rendered as labelled sections. The supervisor's thinking explains the route; the analyzer's thinking stays in its own block instead of continuing the supervisor's paragraph.

### 10.5 A bill is born from a labelled payment, and nowhere else

**The rule.** The owner labels a **payment**. A recurring label creates a bill. There is no manual bill creation, no "add bill" form, and no bill without a payment behind it. A bill that cannot point at the payment that justified it is exactly the kind of claim this product must not make.

**Why it has to be the payment.** Detection alone needs two verified receipts 20–45 days apart, so a new account has an empty Bills page and no way to fill it. The owner, however, knows after the first payment whether it is monthly, prepaid, or one-time. That knowledge belongs to the payment row, not to a form that invents an obligation.

**Model.**

```text
payment_labels
  id, account
  ref            -- receipt digest when there is one, else tx hash + log index
  payee, merchant_id?, amount, paid_at
  kind           -- 'recurring' | 'prepaid' | 'one_time'
  interval_days  -- required for recurring (1..366)
  period_end     -- required for prepaid
  source         -- always 'owner'; a detection accept writes 'owner' too
  unique (account, ref)
```

| Label | Produces | Agent can pay? |
|---|---|---|
| `recurring`, interval N | one bill, `next_due = paid_at + N days`, `interval_days = N` | yes, when due and the payee is a smart account |
| `prepaid`, period end E | a subscription record with `period_end = E`; **no bill**, no renewal | no payment to make |
| `one_time` | nothing beyond the label; the payment stays a payment | no |

**Endpoints.**

```text
POST   /customer/payments/:ref/label   { kind, intervalDays?, periodEnd? }
DELETE /customer/payments/:ref/label
GET    /customer/payments/labels
```

`POST` is idempotent on `(account, ref)`: labelling the same payment twice returns the same record, and relabelling replaces the previous label instead of creating a second bill. `DELETE` removes the label and the bill it created, so a wrong label is repairable instead of permanent.

**Interaction with detection.** The detector may still propose a candidate. Accepting it writes a `payment_labels` row with `source: owner` and then the bill — the same path as a hand label, not a separate one. Detection never writes a label by itself, and never changes `kind`, `interval_days` or `next_due` that the owner set.

**Payee rule.** A labelled payment whose payee has no contract code is still stored, but its bill carries `payable: false`, because the router refuses a payout that is not a smart account (`PayoutNotSmartAccount`). The UI says "the agent cannot pay this address" rather than offering a payment that would revert.

**Where it appears.** Bills lists only bills derived from recurring labels. Subscriptions lists labels of kind `recurring` and `prepaid`, with the usage column reading "no usage data" unless an attestation exists. One dataset, two views.

**Definition of Done.**

1. A recurring label on one payment produces exactly one bill with `next_due = paid_at + interval_days`, visible on Bills without a reload after accept.
2. Labelling the same payment twice produces one bill; relabelling changes the existing one; deleting the label deletes its bill.
3. No endpoint and no UI exists that creates a bill without a payment reference.
4. A prepaid label creates no bill and never appears as a renewal.
5. A label whose payee is not a contract is stored and shown as `payable: false`, with no pay action offered.
6. `go test ./...`, `npx tsc --noEmit` and `npx next build` pass; the new tests cover the four cases above.

**Verification.**

```bash
cd backend && go test ./src/tests/... -run 'Label|Bill' -count=1
curl -sX POST localhost:8080/api/v1/customer/payments/$REF/label -d '{"kind":"recurring","intervalDays":30}'
curl -s localhost:8080/api/v1/customer/bills
```
