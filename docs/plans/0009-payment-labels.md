# PhilaePay — Payment Labels and the Bills They Create

| | |
|---|---|
| **Version** | 1.2 |
| **Status** | Draft for review |
| **Date Created** | 2026-12-09 |
| **Last Updated** | 2026-12-09 |

| Version | Date | Change |
|---|---|---|
| 1.2 | 2026-12-09 | Owner decision: no separate label table and no new repository. The label lives on the payment row, and the payment repository carries the two label methods. §3.2, §3.3, §3.4, §4, §5 and §2 follow. |
| 1.1 | 2026-12-09 | Owner decision: one payments table, not `receipts` + `transfers`, and Supabase migrated too. §3.0 adds the schema, the merge rule for the two writers, the backfill and the rollback; D-1 resolves to the payment row id; §4 and §2 follow. |
| 1.0 | 2026-12-09 | Initial plan. Moved here from `0007` §10.5, where it did not belong: this is a payments and bills feature, not an agent feature. |

---

## 1. Problem Statement

A bill cannot be created today except by accepting a detected subscription (`POST /agent/subscriptions/accept`), and detection needs two verified receipts 20–45 days apart. A new account therefore has an empty Bills page and no way to fill it, while the owner already knows after the first payment whether it is monthly, prepaid, or one-time.

Two things are missing:

1. A place to record the owner's own classification of a payment.
2. A path from that classification to a bill, without inventing a bill that has no payment behind it.

## 2. Definition of Done

1. A `recurring` label on one payment produces exactly one bill with `next_due = paid_at + interval_days`, visible on Bills.
2. Labelling the same payment twice produces one bill. Relabelling rewrites the same columns and replaces the existing bill's terms instead of creating a second one. Deleting the label clears the columns and deletes the bill.
3. No endpoint and no UI exists that creates a bill without a payment reference.
4. A `prepaid` label creates a subscription record with `period_end` and **no** bill, and never appears as a renewal.
5. A `one_time` label creates nothing beyond the label itself.
6. A label whose payee has no contract code is stored, and its bill is marked `payable: false`; no pay action is offered for it.
7. One on-chain payment yields exactly one `payments` row, whether the relay wrote it first, the indexer did, or both did.
8. The indexer never overwrites an attestation column; asserted by a test that runs the indexer upsert over a relay-written row.
9. Statement, activity and receipts read only `payments`; the merge and dedupe code is deleted.
10. The Supabase backfill matches the pre-migration statement counts per account, or the cutover does not happen.
11. `go test ./...`, `npx tsc --noEmit` and `npx next build` pass, and the new tests cover the cases above.

## 3. Feature Description

### 3.0 One payments table

Today a single on-chain payment can exist twice: `transfers` (written by the indexer from `Transfer` logs) and `receipts` (written by the relay for a router payment), joined only by `transfer.receipt_digest`. Statement merges and deduplicates them, which already produced a double-count once. A label needs one stable reference, so the two become one.

```sql
CREATE TABLE payments (
    id             BIGSERIAL PRIMARY KEY,
    user_id        BIGINT      NOT NULL,
    account        TEXT        NOT NULL,          -- the smart account
    tx_hash        TEXT        NOT NULL,
    log_index      INTEGER     NOT NULL,
    block_number   BIGINT      NOT NULL,
    block_time     TIMESTAMPTZ NOT NULL,
    from_address   TEXT        NOT NULL,
    to_address     TEXT        NOT NULL,
    amount         BIGINT      NOT NULL,
    kind           TEXT        NOT NULL,          -- payment | transfer | topup
    -- router attestation, null for a plain transfer
    receipt_digest TEXT,
    merchant_id    BIGINT,
    category       SMALLINT,
    items_hash     TEXT,
    issued_at      TIMESTAMPTZ,
    decision_hash  TEXT,
    signer         TEXT,
    agent_id       TEXT,
    key_hash       TEXT,
    status         TEXT        NOT NULL DEFAULT 'no_receipt',
    -- the owner's label, on the payment itself
    label_kind     TEXT,       -- recurring | prepaid | one_time, null = unlabelled
    interval_days  INTEGER,    -- required when label_kind = recurring
    period_end     TIMESTAMPTZ,-- required when label_kind = prepaid
    labeled_at     TIMESTAMPTZ,
    label_source   TEXT        -- 'owner'
);
CREATE UNIQUE INDEX payments_tx ON payments (tx_hash, log_index);
CREATE UNIQUE INDEX payments_digest ON payments (receipt_digest) WHERE receipt_digest IS NOT NULL;
CREATE INDEX payments_account_time ON payments (account, block_time DESC);
CREATE INDEX payments_to_time ON payments (to_address, block_time DESC);
CREATE INDEX payments_merchant ON payments (merchant_id) WHERE merchant_id IS NOT NULL;
```

**Two writers, one row.** The relay parses the `ReceiptPaid` log from the transaction receipt it already waits for, so it knows `(tx_hash, log_index)` and inserts the canonical row with the attestation fields. The indexer upserts on the same key and may only fill columns that are still null — it must never overwrite `receipt_digest`, `merchant_id`, `category`, `decision_hash`, `issued_at`, `signer`, `agent_id` or `status`. A plain transfer has no attestation; the indexer creates the row with `kind='transfer'` and `status='no_receipt'`.

```sql
INSERT INTO payments (…) VALUES (…)
ON CONFLICT (tx_hash, log_index) DO UPDATE
SET from_address = COALESCE(payments.from_address, EXCLUDED.from_address),
    to_address   = COALESCE(payments.to_address,   EXCLUDED.to_address),
    amount       = COALESCE(payments.amount,       EXCLUDED.amount),
    kind         = CASE WHEN payments.kind = '' THEN EXCLUDED.kind ELSE payments.kind END;
```

**Backfill and cutover, in this order.**

1. Create `payments` and the indexes.
2. Backfill from `transfers`, then `UPDATE … FROM receipts` joined on `(tx_hash, log_index)`, filling the attestation columns and setting `kind='payment'`.
3. Compare counts per account and per month against the current statement output; a mismatch stops the cutover.
4. Point statement, activity, payees, receipts and bills at `payments`; delete the merge and dedupe code paths.
5. Keep `receipts` and `transfers` as read-only tables for one release as a rollback path, then drop them.

**Supabase.** The same migration runs there through the application's `bootstrap.Migrate` (deterministic SQL, not dashboard edits), on the session pooler connection. Because production has real rows, step 3 is mandatory before step 5: if the backfill counts disagree, the old tables stay and the release is not cut.

### 3.1 The rule

The owner labels a **payment**. A recurring label creates a bill. Nothing else creates a bill.

### 3.2 Model

There is no label table. The label is five columns on the payment row:

| Column | Meaning |
|---|---|
| `label_kind` | `recurring`, `prepaid`, `one_time`, or null for unlabelled |
| `interval_days` | required when `recurring` (1..366) |
| `period_end` | required when `prepaid` |
| `labeled_at` | when the owner decided |
| `label_source` | `owner`; a detection accept writes the same value |

| Label | Produces |
|---|---|
| `recurring`, interval N | one bill: `next_due = paid_at + N days`, `interval_days = N` |
| `prepaid`, period end E | no bill; the payment carries `period_end` |
| `one_time` | no bill |
| null | nothing; an unlabelled payment is just a payment |

One payment row therefore answers both questions — what happened on chain, and what the owner says it means — without a join.

### 3.3 Endpoints

```text
POST   /customer/payments/:id/label   { kind, intervalDays?, periodEnd? }
DELETE /customer/payments/:id/label
GET    /customer/payments?label=recurring
```

`:id` is `payments.id`. `POST` is idempotent: labelling the same payment twice leaves one label and one bill. `DELETE` clears the five columns and deletes the bill the label created, so a wrong label is repairable instead of permanent.

### 3.4 Interaction with detection

The detector may propose a candidate. Accepting it writes the label columns on the payment row through this same endpoint, not a parallel path. Detection never writes a label by itself and never changes a `kind`, `interval_days` or `next_due` the owner set.

### 3.5 Payee rule

A labelled payment whose payee has no contract code is stored, but its bill carries `payable: false`, because the router refuses a payout that is not a smart account (`PayoutNotSmartAccount`). The UI says "the agent cannot pay this address" instead of offering a payment that would revert.

### 3.6 Where it appears

Bills lists only bills derived from recurring labels. Subscriptions lists labels of kind `recurring` and `prepaid`, with the usage column reading "no usage data" unless an attestation exists.

## 4. Impacted Files

```text
backend/
├── src/model/payment.go                                [NEW] Payment (the merged row)
├── src/model/receipt.go                                [DELETE] superseded by payments
├── src/model/transfer.go                               [DELETE] superseded by payments
├── src/repository/payment_repository.go                [NEW] Upsert, ListBetween, ListByAccount, FindByDigest, SetLabel, ClearLabel
├── src/repository/receipt_repository.go                [DELETE] folded into PaymentRepository
├── src/repository/transfer_repository.go               [DELETE] folded into PaymentRepository
├── src/service/indexer/*                               [MODIFY] writes payments, upsert-only, never overwrites attestation
├── src/service/customer/{statement,activity,receipt,payee}_service.go [MODIFY] read payments
├── src/service/customer/relay_service.go               [MODIFY] insert canonical row from the ReceiptPaid log
├── src/bootstrap/migrate.go                            [MODIFY] create payments, backfill, cutover guard
├── src/http/handlers/customer/payment_label.go         [NEW] Label, Unlabel (thin: parse, one service call)
├── src/http/routes/customer/router.go                  [MODIFY] three routes
└── src/bootstrap/migrate.go                            [MODIFY] table + unique index

frontend/
├── lib/api.ts                                          [MODIFY] labelPayment, unlabelPayment, listLabels
├── lib/types.ts                                        [MODIFY] PaymentLabel, LabelKind
├── hooks/queries.ts                                    [MODIFY] useLabels, useLabelPayment, useUnlabelPayment
├── app/app/statement/page.tsx                          [MODIFY] label action on a payment row
├── components/payments/LabelSheet.tsx                  [NEW] three choices + interval or end date
└── app/app/bills/page.tsx                              [MODIFY] Subscriptions filter reads labels
```

Reuse check for every `[NEW]` file:

- **`model/payment_label.go`** — read: `model/bill.go`, `model/receipt.go`. A label is not a bill: it describes the payment, and one bill is derived from it. Storing it on `bills` would lose the label of a `prepaid` or `one_time` payment, which has no bill.
- **`payment_label_repository.go`** — read: `repository/bill_repository.go`, `receipt_repository.go`. Same GORM conventions; no generic helper exists for an upsert keyed by `(account, ref)`, and a label must be replaceable.
- **`payment_label_service.go`** — read: `service/customer/bills_service.go`. Bills service only lists and toggles autopay; it has no creation path, and this plan deliberately does not add one there.
- **`handlers/customer/payment_label.go`** — read: `handlers/customer/bills.go`. Same shape: parse, validate, one service call, map the error.
- **`components/payments/LabelSheet.tsx`** — read: `components/Overlay.tsx` (`Sheet`), `components/pay/PayConfirmSheet.tsx` for the sheet anatomy. No existing sheet offers a three-way choice with a conditional date or interval input.

## 5. Code Shape

```go
// model: the label is part of the payment row
type Payment struct {
    // … the fields of §3.0 …
    LabelKind    *string    `gorm:"column:label_kind"`
    IntervalDays *int       `gorm:"column:interval_days"`
    PeriodEnd    *time.Time `gorm:"column:period_end"`
    LabeledAt    *time.Time `gorm:"column:labeled_at"`
    LabelSource  *string    `gorm:"column:label_source"`
}

// repository: no new repository, two methods on the existing one
func (repository *PaymentRepository) SetLabel(ctx context.Context, id uint, label LabelFields) (model.Payment, error)
func (repository *PaymentRepository) ClearLabel(ctx context.Context, id uint) (model.Payment, error)

// service
type LabelInput struct {
    Kind         string     // recurring | prepaid | one_time
    IntervalDays int
    PeriodEnd    *time.Time
}

func (service *PaymentService) Label(ctx context.Context, account string, paymentID uint, input LabelInput) (PaymentView, error)
func (service *PaymentService) Unlabel(ctx context.Context, account string, paymentID uint) error
```

`Label` resolves the payment it refers to (receipt by digest, or transfer by `txHash:logIndex`), rejects a ref that does not belong to the account, validates `kind`, then in one transaction upserts the label and — only for `recurring` — upserts the derived bill keyed by the label id. `Unlabel` deletes both. No code path creates a bill without a label.

## 6. UI/UX Changes

- Every payment row in Statement (and activity) gets one more action: **Label**. It opens a sheet with three choices: "Monthly", "Every N days", "One payment until a date", "One-time".
- Choosing a recurring interval shows exactly what will be created: "A bill of 3 tUSD8 on 8 Jan, then every 30 days".
- A payee that is not a smart account shows a plain warning in the sheet before saving: "Saved, but the agent cannot pay this address."
- Bills shows derived bills only; Subscriptions filters labels.

## 7. Flowchart

```text
payment row (receipt or transfer)
   └── Label → kind?
        ├── recurring(N)  → label + bill(next_due = paid_at + N)
        ├── prepaid(E)    → label only (period_end = E)
        └── one_time      → label only
   └── Unlabel → delete label + its bill
```

## 8. Verification Plan

**Step 1 — unit tests**

```bash
cd backend && go test ./src/tests/... -run 'Label|Bill' -count=1
```

Expected: recurring creates one bill with the right `next_due`; labelling twice yields one bill; relabel replaces terms; unlabel deletes the bill; prepaid creates none; a non-contract payee yields `payable: false`.

**Step 2 — endpoints**

```bash
curl -sX POST localhost:8080/api/v1/customer/payments/$REF/label \
  -H "Authorization: Bearer $TOKEN" -d '{"kind":"recurring","intervalDays":30}'
curl -s localhost:8080/api/v1/customer/bills -H "Authorization: Bearer $TOKEN"
curl -sX DELETE localhost:8080/api/v1/customer/payments/$REF/label -H "Authorization: Bearer $TOKEN"
```

Expected: one bill, then none; no endpoint exists that creates a bill without a ref.

**Step 3 — gates**

```bash
cd frontend && npx tsc --noEmit && npx next build
```

## 9. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| D-1 | What identifies a payment | `ref` format, indexes | **Resolved by §3.0: the `payments.id`.** A label stores `payment_id`; the digest and the tx hash stay available on the row. |
| D-2 | Relabel: replace the existing terms, or refuse and require unlabel first | the POST contract | Replace. A wrong label should be one action to fix. |
| D-3 | Should a `prepaid` label create a bill with `next_due = period_end` so it appears in Bills? | Bills view | No. A prepaid subscription has no next charge; showing it as a bill invites the agent to pay twice. |
