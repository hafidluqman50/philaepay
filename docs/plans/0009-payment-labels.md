# PhilaePay — Payment Labels and the Bills They Create

| | |
|---|---|
| **Version** | 1.0 |
| **Status** | Draft for review |
| **Date Created** | 2026-12-09 |
| **Last Updated** | 2026-12-09 |

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-09 | Initial plan. Moved here from `0007` §10.5, where it did not belong: this is a payments and bills feature, not an agent feature. |

---

## 1. Problem Statement

A bill cannot be created today except by accepting a detected subscription (`POST /agent/subscriptions/accept`), and detection needs two verified receipts 20–45 days apart. A new account therefore has an empty Bills page and no way to fill it, while the owner already knows after the first payment whether it is monthly, prepaid, or one-time.

Two things are missing:

1. A place to record the owner's own classification of a payment.
2. A path from that classification to a bill, without inventing a bill that has no payment behind it.

## 2. Definition of Done

1. A `recurring` label on one payment produces exactly one bill with `next_due = paid_at + interval_days`, visible on Bills.
2. Labelling the same payment twice produces one bill. Relabelling replaces the existing bill's terms instead of creating a second one. Deleting the label deletes the bill it created.
3. No endpoint and no UI exists that creates a bill without a payment reference.
4. A `prepaid` label creates a subscription record with `period_end` and **no** bill, and never appears as a renewal.
5. A `one_time` label creates nothing beyond the label itself.
6. A label whose payee has no contract code is stored, and its bill is marked `payable: false`; no pay action is offered for it.
7. `go test ./...`, `npx tsc --noEmit` and `npx next build` pass, and the new tests cover the cases above.

## 3. Feature Description

### 3.1 The rule

The owner labels a **payment**. A recurring label creates a bill. Nothing else creates a bill.

### 3.2 Model

```text
payment_labels
  id, account
  ref            -- receipt digest where one exists, else tx hash + log index
  payee, merchant_id?, amount, paid_at
  kind           -- 'recurring' | 'prepaid' | 'one_time'
  interval_days  -- required for recurring (1..366)
  period_end     -- required for prepaid
  source         -- 'owner'
  unique (account, ref)
```

| Label | Produces | Payable by the agent |
|---|---|---|
| `recurring`, interval N | one bill: `next_due = paid_at + N days`, `interval_days = N`, `source = owner` | yes, when due and the payee is a smart account |
| `prepaid`, period end E | a subscription record with `period_end = E`; no bill, no renewal | no payment to make |
| `one_time` | nothing beyond the label | no |

### 3.3 Endpoints

```text
POST   /customer/payments/:ref/label   { kind, intervalDays?, periodEnd? }
DELETE /customer/payments/:ref/label
GET    /customer/payments/labels
```

`POST` is idempotent on `(account, ref)`. `DELETE` removes the label and the bill it created, so a wrong label is repairable instead of permanent.

### 3.4 Interaction with detection

The detector may propose a candidate. Accepting it writes a `payment_labels` row with `source: owner` through this same endpoint, not a parallel path. Detection never writes a label by itself and never changes a `kind`, `interval_days` or `next_due` the owner set.

### 3.5 Payee rule

A labelled payment whose payee has no contract code is stored, but its bill carries `payable: false`, because the router refuses a payout that is not a smart account (`PayoutNotSmartAccount`). The UI says "the agent cannot pay this address" instead of offering a payment that would revert.

### 3.6 Where it appears

Bills lists only bills derived from recurring labels. Subscriptions lists labels of kind `recurring` and `prepaid`, with the usage column reading "no usage data" unless an attestation exists.

## 4. Impacted Files

```text
backend/
├── src/model/payment_label.go                          [NEW] PaymentLabel
├── src/repository/payment_label_repository.go          [NEW] FindByRef, ListByAccount, Upsert, Delete
├── src/service/customer/payment_label_service.go       [NEW] Label, Unlabel, List
├── src/http/handlers/customer/payment_label.go         [NEW] Label, Unlabel, Labels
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
// model
type PaymentLabel struct {
    ID           uint      `gorm:"primaryKey"`
    Account      string    `gorm:"column:account;index"`
    Ref          string    `gorm:"column:ref;index"`
    Payee        string    `gorm:"column:pay_to"`
    MerchantID   uint64    `gorm:"column:merchant_id"`
    Amount       uint64    `gorm:"column:amount"`
    PaidAt       time.Time `gorm:"column:paid_at"`
    Kind         string    `gorm:"column:kind"`
    IntervalDays int       `gorm:"column:interval_days"`
    PeriodEnd    *time.Time `gorm:"column:period_end"`
    Source       string    `gorm:"column:source"`
}

// service
type LabelInput struct {
    Ref          string
    Kind         string     // recurring | prepaid | one_time
    IntervalDays int
    PeriodEnd    *time.Time
}

func (service *LabelService) Label(ctx context.Context, account string, input LabelInput) (LabelView, error)
func (service *LabelService) Unlabel(ctx context.Context, account string, ref string) error
func (service *LabelService) List(ctx context.Context, account string) ([]LabelView, error)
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
| D-1 | What identifies a payment: receipt digest, or `txHash:logIndex` for a plain transfer | `ref` format, indexes | Use the digest when a receipt exists, otherwise `txHash:logIndex`. One `ref` column, documented in the API. |
| D-2 | Relabel: replace the existing terms, or refuse and require unlabel first | the POST contract | Replace. A wrong label should be one action to fix. |
| D-3 | Should a `prepaid` label create a bill with `next_due = period_end` so it appears in Bills? | Bills view | No. A prepaid subscription has no next charge; showing it as a bill invites the agent to pay twice. |
