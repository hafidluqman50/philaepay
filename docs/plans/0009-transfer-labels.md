# PhilaePay — Transfer Labels and the Bills They Create

| | |
|---|---|
| **Version** | 1.10 |
| **Status** | Draft for review |
| **Date Created** | 2026-12-09 |
| **Last Updated** | 2026-12-09 |

| Version | Date | Change |
|---|---|---|
| 1.10 | 2026-12-09 | Owner correction: the label is set, not created. `PUT` replaces `POST` on `/customer/transfers/:id/label`, matching the idempotent replace rule in §3.3 and §5. No code changed. |
| 1.9 | 2026-12-09 | Owner decision: the label is an operation on a transfer, so it belongs to a transfer service. New `service/customer/transfer_service.go` and `handlers/customer/transfer.go`; endpoints move under `/customer/transfers/:id/label`; §4 and §5 follow. No code changed. |
| 1.8 | 2026-12-09 | Owner decision: no dedicated label file. The two handlers go into the existing `bills.go` and the two methods onto the existing `BillsService`, which already owns bills. §4, §5 and the reuse checks follow; no code changed. |
| 1.7 | 2026-12-09 | Consistency pass over the decisions already made. §3.3 keys the label by `transfers.id`; §4 no longer lists label model/repository/service files and points the relay at the Transfer log; §5 uses `Transfer`/`TransferRepository` with no `PeriodEnd`; D-1 answers `transfers.id`. No code changed. |
| 1.6 | 2026-12-09 | Owner correction: the relay reads the log from the receipt it already waits for, so `log_index` is always known at write time. The NULL placeholder and the partial index are gone; identity is `UNIQUE (tx_hash, log_index)` for every row. |
| 1.5 | 2026-12-09 | Owner correction: the relay may write. The rule is one row per payment, not one writer. §3.0 replaces "indexer is the only writer" with the merge order: the relay inserts immediately after confirmation, the indexer completes the same row instead of inserting a second one, and the unique indexes make a duplicate impossible. |
| 1.4 | 2026-12-09 | Owner decision, planned and not yet implemented: the one table is `transfers`, not a new `payments` table, and there is no new repository. The indexer is the only writer of rows; the relay only returns a view; `ReceiptRepository` is deleted and a receipt becomes `transfer.Receipt()`. No code is written until this version is approved. |
| 1.3 | 2026-12-09 | Owner decision: a payment is either `recurring` or `one_time`; the prepaid kind is removed from the schema, the UI, the DoD and the open decisions. |
| 1.2 | 2026-12-09 | Owner decision: no separate label table and no new repository. The label lives on the payment row, and the payment repository carries the two label methods. §3.2, §3.3, §3.4, §4, §5 and §2 follow. |
| 1.1 | 2026-12-09 | Owner decision: one payments table, not `receipts` + `transfers`, and Supabase migrated too. §3.0 adds the schema, the merge rule for the two writers, the backfill and the rollback; D-1 resolves to the payment row id; §4 and §2 follow. |
| 1.0 | 2026-12-09 | Initial plan. Moved here from `0007` §10.5, where it did not belong: this is a payments and bills feature, not an agent feature. |

---

## 1. Problem Statement

A bill cannot be created today except by accepting a detected subscription (`POST /agent/subscriptions/accept`), and detection needs two verified receipts 20–45 days apart. A new account therefore has an empty Bills page and no way to fill it, while the owner already knows after the first payment whether it recurs or was a one-time purchase.

Two things are missing:

1. A place to record the owner's own classification of a payment.
2. A path from that classification to a bill, without inventing a bill that has no payment behind it.

## 2. Definition of Done

1. A `recurring` label on one payment produces exactly one bill with `next_due = paid_at + interval_days`, visible on Bills.
2. Labelling the same payment twice produces one bill. Relabelling rewrites the same columns and replaces the existing bill's terms instead of creating a second one. Deleting the label clears the columns and deletes the bill.
3. No endpoint and no UI exists that creates a bill without a payment reference.
4. A `one_time` label creates nothing beyond the label itself.
5. A label whose payee has no contract code is stored, and its bill is marked `payable: false`; no pay action is offered for it.
6. One on-chain payment yields exactly one `transfers` row, whichever writes first: relay-then-indexer, indexer-then-relay, or both.
7. The indexer completes a relay-written row instead of inserting a second one, and never overwrites an attestation column; asserted by tests that run the indexer over a relay row and the relay over an indexed row.
8. Statement, activity and receipts read only `transfers`; the merge and dedupe code is deleted.
9. The Supabase backfill matches the pre-migration statement counts per account, or the cutover does not happen.
10. `go test ./...`, `npx tsc --noEmit` and `npx next build` pass, and the new tests cover the cases above.

## 3. Feature Description

### 3.0 One table: `transfers`

`receipts` and `transfers` described the same on-chain payment twice and the statement had to merge them. `transfers` is now the only row, and the router attestation is a set of nullable columns on it:

```sql
ALTER TABLE transfers
    ADD COLUMN account TEXT, merchant_id BIGINT, category SMALLINT,
    ADD COLUMN items_hash TEXT, issued_at TIMESTAMPTZ, decision_hash TEXT,
    ADD COLUMN signer TEXT, agent_id TEXT, key_hash TEXT,
    ADD COLUMN status TEXT NOT NULL DEFAULT 'no_receipt',
    ADD COLUMN label_kind TEXT, interval_days INTEGER, labeled_at TIMESTAMPTZ, label_source TEXT;
CREATE UNIQUE INDEX transfers_digest ON transfers (receipt_digest) WHERE receipt_digest IS NOT NULL;
```

`receipt_digest` already existed. A plain transfer keeps it null and `status='no_receipt'`; a router payment gets the attestation filled in.

**The relay writes a complete row.** It already waits for the transaction receipt, so it reads the logs of that receipt and takes the `Transfer` log — the one whose `to` and `amount` match the payment — to get `log_index`, `block_number` and `block_time`. Nothing has to be guessed or completed later.

```text
relay, after sendLegacy returns:
  receipt := TransactionReceipt(tx_hash)
  transferLog := the Transfer log in receipt where to == payment.to && amount == payment.amount
  INSERT transfers (
      tx_hash, log_index = transferLog.Index, block_number, block_time,
      from_address = account, to_address = to, amount,
      receipt_digest, account, merchant_id, category, items_hash, issued_at,
      decision_hash, signer, agent_id, key_hash, status='verified', kind='payment')
  ON CONFLICT (tx_hash, log_index) DO UPDATE only the attestation columns

indexer, per Transfer log:
  INSERT ... ON CONFLICT (tx_hash, log_index) DO UPDATE
      only columns that are still null — never receipt_digest or any attestation field

indexer, per ReceiptPaid log:
  FindMatch(tx_hash, account, to, amount) -> attach attestation where receipt_digest IS NULL
```

Identity is plain and total:

```sql
UNIQUE (tx_hash, log_index)
UNIQUE (receipt_digest) WHERE receipt_digest IS NOT NULL
```

The relay's row and the indexer's row are the same key, so whichever arrives first, the second one updates it. A plain transfer never goes through the relay, so the indexer creates that row and there is nothing to merge.

**Backfill.** `bootstrap.Migrate` copies the old `receipts` rows onto their transfers (`UPDATE … FROM receipts` matched on tx hash, recipient and amount, guarded by `receipt_digest IS NULL`) before the unique index is created. The `receipts` table is left in place as a rollback path for one release and is no longer read or written by the application.

### 3.1 The rule

The owner labels a **payment**. A recurring label creates a bill. Nothing else creates a bill.

### 3.2 Model

There is no label table. The label is five columns on the payment row:

| Column | Meaning |
|---|---|
| `label_kind` | `recurring`, `one_time`, or null for unlabelled |
| `interval_days` | required when `recurring` (1..366) |
| `labeled_at` | when the owner decided |
| `label_source` | `owner`; a detection accept writes the same value |

| Label | Produces |
|---|---|
| `recurring`, interval N | one bill: `next_due = paid_at + N days`, `interval_days = N` |
| `one_time` | no bill |
| null | nothing; an unlabelled payment is just a payment |

One payment row therefore answers both questions — what happened on chain, and what the owner says it means — without a join.

### 3.3 Endpoints

```text
PUT    /customer/transfers/:id/label   { kind, intervalDays? }
DELETE /customer/transfers/:id/label
GET    /customer/transfers?label=recurring
```

`:id` is `transfers.id`. `PUT` is idempotent: labelling the same transfer twice leaves one label and one bill. `DELETE` clears the columns and deletes the bill the label created, so a wrong label is repairable instead of permanent.

### 3.4 Interaction with detection

The detector may propose a candidate. Accepting it writes the label columns on the payment row through this same endpoint, not a parallel path. Detection never writes a label by itself and never changes a `kind`, `interval_days` or `next_due` the owner set.

### 3.5 Payee rule

A labelled payment whose payee has no contract code is stored, but its bill carries `payable: false`, because the router refuses a payout that is not a smart account (`PayoutNotSmartAccount`). The UI says "the agent cannot pay this address" instead of offering a payment that would revert.

### 3.6 Where it appears

Bills lists only bills derived from recurring labels. Subscriptions lists payments labelled `recurring`, with the usage column reading "no usage data" unless an attestation exists.

## 4. Impacted Files

```text
backend/
├── src/model/transfer.go                               [MODIFY] attestation + label columns, Receipt() view
├── src/model/receipt.go                                [KEEP] API view only, never written
├── src/repository/transfer_repository.go               [MODIFY] UpsertAttestation, GetByDigest, ListReceipts, SetLabel, ClearLabel
├── src/repository/receipt_repository.go                [DELETE] folded into transfers
├── src/indexer/indexer.go                              [MODIFY] upsert on (tx_hash, log_index), fill only, never overwrite attestation
├── src/service/customer/relay_service.go               [MODIFY] write the row from the Transfer log of its receipt
├── src/service/customer/{statement,activity,receipt}_service.go [MODIFY] read transfers only
├── src/service/customer/transfer_service.go            [NEW] Label, Unlabel over TransferRepository
├── src/service/agent/data_service.go                   [MODIFY] receipts are transfers with an attestation
├── src/service/agent/receipt_reader.go                 [NEW] adapter over TransferRepository
├── src/http/handlers/customer/transfer.go              [NEW] Label, Unlabel (thin: parse, one service call)
├── src/http/routes/customer/router.go                  [MODIFY] three routes
└── src/bootstrap/migrate.go                            [MODIFY] columns, backfill from receipts, unique indexes

frontend/
├── lib/api.ts                                          [MODIFY] labelPayment, unlabelPayment, listPayments
├── lib/types.ts                                        [MODIFY] TransferLabel, LabelKind
├── hooks/queries.ts                                    [MODIFY] usePayments, useLabelPayment, useUnlabelPayment
├── app/app/statement/page.tsx                          [MODIFY] label action on a payment row
├── components/payments/LabelSheet.tsx                  [NEW] two choices: recurring (with interval) or one-time
└── app/app/bills/page.tsx                              [MODIFY] Subscriptions filter reads the label columns
```

No new model and no new repository: the label is four columns on `transfers`, written through two methods on the existing `TransferRepository`. The operation belongs to a transfer service, so `transfer_service.go` and its handler are the only new files.

Reuse check for every `[NEW]` file:

- **`src/service/customer/transfer_service.go`** — read: `service/customer/{statement,activity}_service.go` (both read transfers but neither owns a write), `repository/transfer_repository.go`. Nothing in the tree writes a transfer outside the indexer and the relay, so a service that owns the row is where the label belongs.
- **`handlers/customer/transfer.go`** — read: `handlers/customer/{bills,statement}.go`. Same shape: parse, validate, one service call, map the error.
- **`src/service/agent/receipt_reader.go`** — read: `service/agent/stores.go` (`ReceiptReader`), `repository/transfer_repository.go`. The detector expects `[]model.Receipt`; the adapter keeps that contract while reading the single table, so no detector code changes.
- **`components/payments/LabelSheet.tsx`** — read: `components/Overlay.tsx` (`Sheet`), `components/pay/PayConfirmSheet.tsx` for the sheet anatomy. No existing sheet offers a recurring/one-time choice with an interval input.

## 5. Code Shape

```go
// model: the label is part of the payment row
type Transfer struct {
    // … the fields of §3.0 …
    LabelKind    *string    `gorm:"column:label_kind"`
    IntervalDays *int       `gorm:"column:interval_days"`
    LabeledAt    *time.Time `gorm:"column:labeled_at"`
    LabelSource  *string    `gorm:"column:label_source"`
}

// repository: two methods on the existing one, no new repository
func (repository *TransferRepository) SetLabel(ctx context.Context, account string, id uint, kind string, intervalDays *int) (model.Transfer, error)
func (repository *TransferRepository) ClearLabel(ctx context.Context, account string, id uint) (model.Transfer, error)

// service
type LabelInput struct {
    Kind         string // recurring | one_time
    IntervalDays int    // required when recurring, 1..366
}

// TransferService owns the row, so the label lives here.
type TransferService struct {
    Transfers *repository.TransferRepository
    Bills     *repository.BillRepository
}

func (service *TransferService) Label(ctx context.Context, account string, transferID uint, input LabelInput) (model.Transfer, error)
func (service *TransferService) Unlabel(ctx context.Context, account string, transferID uint) error
```

`Label` loads the transfer by id, rejects one that does not belong to the account, validates `kind` and `intervalDays`, then in one transaction writes the four columns and — only for `recurring` — upserts the derived bill keyed by the payment id. `Unlabel` clears the columns and deletes that bill. No code path creates a bill without a labelled payment.

## 6. UI/UX Changes

- Every payment row in Statement (and activity) gets one more action: **Label**. The sheet offers two choices: **Recurring** (with the interval) or **One-time**.
- Choosing a recurring interval shows exactly what will be created: "A bill of 3 tUSD8 on 8 Jan, then every 30 days".
- A payee that is not a smart account shows a plain warning in the sheet before saving: "Saved, but the agent cannot pay this address."
- Bills shows derived bills only; Subscriptions filters labels.

## 7. Flowchart

```text
payment row (receipt or transfer)
   └── Label → kind?
        ├── recurring(N)  → label + bill(next_due = paid_at + N)
        └── one_time      → label only
   └── Unlabel → delete label + its bill
```

## 8. Verification Plan

**Step 1 — unit tests**

```bash
cd backend && go test ./src/tests/... -run 'Label|Bill' -count=1
```

Expected: recurring creates one bill with the right `next_due`; labelling twice yields one bill; relabel replaces terms; unlabel deletes the bill; one-time creates none; a non-contract payee yields `payable: false`.

**Step 2 — endpoints**

```bash
curl -sX PUT localhost:8080/api/v1/customer/transfers/$ID/label \
  -H "Authorization: Bearer $TOKEN" -d '{"kind":"recurring","intervalDays":30}'
curl -s localhost:8080/api/v1/customer/bills -H "Authorization: Bearer $TOKEN"
curl -sX DELETE localhost:8080/api/v1/customer/transfers/$ID/label -H "Authorization: Bearer $TOKEN"
```

Expected: one bill, then none; no endpoint exists that creates a bill without a transfer id.

**Step 3 — gates**

```bash
cd frontend && npx tsc --noEmit && npx next build
```

## 9. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| D-1 | What identifies a payment | `ref` format, indexes | **Resolved by §3.0: `transfers.id`.** The label is written on that row; the digest and the tx hash stay available beside it. |
| D-2 | Relabel: replace the existing terms, or refuse and require unlabel first | the POST contract | Replace. A wrong label should be one action to fix. |
