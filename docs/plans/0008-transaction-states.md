# PhilaePay — Transaction and Page State Model

| | |
|---|---|
| **Version** | 1.0 |
| **Status** | Draft for review |
| **Date Created** | 2026-12-08 |
| **Last Updated** | 2026-12-08 |

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-08 | Initial plan. Fixes the two complaints recorded on 2026-12-08: pages with no loading/empty/error state ("semua page minim state, kebingungan") and a payment flow that shows nothing between the local signature and the transaction hash ("setelah sign kok gak ada info apa apa ternyata nunggu tx hash"). Also fixes the amount rendering that printed `3.000`, read as three thousand in Indonesian. |

---

## 1. Problem Statement

Three defects, all verified in code on this branch.

**1.1 After signing, the user is told nothing, and the progress that is shown is fabricated.**

`components/pay/PayConfirmSheet.tsx:92-98` starts three timers when the confirm button is pressed:

```ts
const startedAt = Date.now();
setPhase('signing');
setStep(0);
later(() => setStep(1), 800);
later(() => setStep(2), 1700);
later(() => setStep(3), 2600);
```

The steps advance on wall-clock time, not on work. `SEND_STEPS` (`:23`) is `['Signing on this device', 'Relayer submits to Aevum', 'Confirmed on Aevum']`, so after 2.6 s the UI asserts the transfer is confirmed while the request may still be in flight. Between the local ML-DSA signature and the HTTP response there is no information at all: no state change, no hash, no elapsed time. The hash only appears in the `done` phase (`:204-206`), after everything finished. The user's report is literal: they signed, saw nothing, and the app was silently waiting for a transaction hash.

**1.2 Every page renders blank while loading, and most pages have no empty or error state.**

Twelve call sites across ten files return `null` while their data is loading, which is a blank screen with no layout, no skeleton, no message:

```text
app/app/receipts/[digest]/page.tsx:26    app/app/home/page.tsx:58
app/app/pay/amount/page.tsx:54           app/app/pay/scan/page.tsx:132
app/app/pay/page.tsx:51                  app/app/statement/page.tsx:18
app/app/agent/chat/page.tsx:486,584,610  app/app/agent/page.tsx:53
app/app/receive/page.tsx:39              app/app/bills/page.tsx:54
```

Measured state coverage (grep counts per page): `statement` has 0 pending, 0 error, 0 empty; `bills` has 0 pending and 0 error; `agent` has 0 pending and 0 error; `home` has 3 pending mentions and 0 error. A failed query is indistinguishable from a slow one, and an account with no transfers is indistinguishable from a broken page.

**1.3 One amount, two formatters, two meanings.**

The receipt renders `3.000` for three tokens: `app/app/receipts/[digest]/page.tsx:59` calls `formatAmount(data.amount, 3)`, and `lib/format.ts:7` is `(amount / 1_000_000).toFixed(decimals)`, so the third decimal is always padded. In Indonesian notation a dot is a thousands separator, so `3.000` reads as three thousand. The same number on the pay sheet goes through `formatMicros` (`components/pay/money.ts:10`) which produces two decimals — a different string for the same value. There are 14 call sites of `formatAmount` and 6 of `formatMicros`.

Chain state is unambiguous and was verified: the account held `3,000,000` base units with 6 decimals, tUSD8 has 6 decimals, so the transfer was 3.00 tUSD8. The UI, not the amount, was wrong.

## 2. Definition of Done

1. A single money formatter exists (`formatToken`) and every page uses it. No page constructs an amount string by hand. `formatAmount` and `formatSignedAmount` are either deleted or delegate to it.
2. `formatToken(3_000_000)` renders `3 tUSD8`, never `3.000`. Trailing zeros are trimmed, thousands are grouped, and the ticker is always present.
3. Every page in §1.2 renders four distinct states: loading (skeleton with the final layout), ready, empty (with the action that would create the first row), and error (message plus retry). No page returns `null` for a loading or failed query.
4. A stale state exists: when a refetch fails but previous data is present, the page shows the data plus a non-blocking "could not refresh" line, rather than replacing data with an error.
5. The payment sheet is driven by observed events, not timers. `setTimeout` is not used to advance a transaction step.
6. The sheet distinguishes, with visible text, these moments: signature created locally (nothing sent yet), request in flight (no hash yet), hash received, confirmed. "Confirmed" is shown only after the backend responds, because `chain_service.go:183` waits for a receipt before returning the hash.
7. While in flight the sheet shows elapsed time from a ticking clock, and the recipient, amount and network fee remain visible.
8. A failure after submission shows the reason and, when a hash exists, the hash with an explorer link. Retry is offered only when nothing was submitted.
9. Unit tests cover the state machine transitions and the formatter; a manual checklist in §8 covers each page's four states in a browser.
10. `npx tsc --noEmit` and `pnpm test` pass, and `git status --short` shows only the files listed in §4.

## 3. Feature Description

### 3.1 One formatter for money

```text
formatToken(micros, { ticker = 'tUSD8' }) -> string
```

Rules, in order: divide by 1e6; render the fraction with up to 6 digits; trim trailing zeros entirely; if a fraction remains, keep at least two digits; group the integer part with commas; append the ticker with a non-breaking space.

| micros | output |
|---|---|
| `3000000` | `3 tUSD8` |
| `3250000` | `3.25 tUSD8` |
| `3000001` | `3.000001 tUSD8` |
| `1234500000` | `1,234.5 tUSD8` |
| `0` | `0 tUSD8` |

The point is that no string is ever padded to a fixed number of decimals, so `3.000` cannot occur, and the ticker is always present so a bare number is never read as a currency of unknown scale.

### 3.2 One page state model

```ts
export type PageState<T> =
    | { kind: 'loading' }
    | { kind: 'ready'; data: T; stale: boolean }
    | { kind: 'empty'; reason: 'no-rows' | 'filtered' }
    | { kind: 'error'; message: string; retry: () => void };
```

Four primitives in `components/state/`:

| Component | Responsibility |
|---|---|
| `PageSkeleton` | renders the page's real layout with grey blocks; takes a `variant` per page so it does not jump |
| `EmptyState` | icon, one sentence, one action button; `reason` decides the sentence |
| `ErrorState` | the message from the API, a retry button, and a "copy details" control |
| `StaleBanner` | one line above the content when `stale` is true; never replaces the data |

A hook, `usePageState(query, { isEmpty })`, maps a TanStack Query result to `PageState`. `isEmpty` is per page, so `statement` decides that zero transfers is empty and `home` decides that zero accounts is empty. The hook is the only place that inspects `isPending`/`isError`/`isStale`, so a page cannot invent a fifth state.

### 3.3 One transaction state machine

```ts
export type TxPhase =
    | { kind: 'confirm' }
    | { kind: 'signing'; startedAt: number }              // producing the ML-DSA signature
    | { kind: 'signed'; startedAt: number; signedAt: number }   // signature exists, nothing sent
    | { kind: 'submitting'; startedAt: number; signedAt: number } // HTTP in flight, no hash yet
    | { kind: 'pending'; startedAt: number; signedAt: number; txHash: string }
    | { kind: 'confirmed'; txHash: string; receipt?: Receipt }
    | { kind: 'failed'; reason: string; txHash?: string; retryable: boolean };
```

| Transition | Trigger | What the sheet shows |
|---|---|---|
| `confirm → signing` | confirm pressed and the wallet is unlocked | "Signing with your ML-DSA key" plus a clock |
| `signing → signed` | the signature exists locally | "Signed on this device. Not sent yet." with the step marked done |
| `signed → submitting` | the request is dispatched | "Sent to the relayer. Waiting for a transaction hash." — no hash is displayed because none exists |
| `submitting → pending` | the backend returns `txHash` | the hash, shortened, with the explorer link, and "Waiting for inclusion" |
| `pending → confirmed` | the backend returns after waiting for the receipt (`chain_service.go:183`) | "Confirmed" plus block and hash |
| any → `failed` | a rejected promise | the message; `retryable` is true only when `txHash` is absent |

Two rules are enforced by the type, not by discipline: there is no `hash` field before `pending`, so the UI cannot print a hash it does not have; and `confirmed` cannot be entered without a `txHash`.

The merchant path additionally carries `Receipt`, and `confirmed` is reached only when `relayPayment` returns the receipt, so "Paid, receipt verified" is only shown with a digest to display.

### 3.4 Per-page state matrix

| Page | Loading | Empty | Error | Stale |
|---|---|---|---|---|
| `home` | balance skeleton, activity skeleton | "No account yet" → create | banner + retry | yes |
| `statement` | row skeleton ×6 | "No transfers yet" → Pay | banner + retry | yes |
| `bills` | row skeleton ×4 | "No bills yet" → create | banner + retry | yes |
| `agent` | thread skeleton | "No findings yet" → analyze | banner + retry | yes |
| `agent/chat` | **owned by `0007`** — its states are specified there because that plan rewrites the file; this plan does not touch it |
| `pay` | payee list skeleton | "No recent payees" → enter address | banner + retry | yes |
| `pay/amount` | skeleton, none of the keypad disabled | — | inline error above the button | — |
| `receive` | address + QR skeleton | — | error replaces the QR | — |
| `receipts/[digest]` | receipt skeleton | — | "Receipt not found" vs network error, distinguished | — |

## 4. Impacted Files

```text
frontend/
├── lib/
│   ├── format.ts                                   [MODIFY] formatToken is the only money formatter
│   ├── format.test.ts                              [NEW] formatter table from §3.1
│   ├── tx.ts                                       [NEW] TxPhase, reducer, guards
│   └── tx.test.ts                                  [NEW] every transition, including illegal ones
├── components/
│   ├── state/
│   │   ├── PageSkeleton.tsx                        [NEW]
│   │   ├── EmptyState.tsx                          [NEW]
│   │   ├── ErrorState.tsx                          [NEW]
│   │   ├── StaleBanner.tsx                         [NEW]
│   │   └── money.tsx                               [NEW] shared amount renderer
│   ├── pay/
│   │   ├── PayConfirmSheet.tsx                     [MODIFY] machine-driven, no timers
│   │   └── money.ts                                [MODIFY] formatMicros delegates to formatToken
│   └── ...
├── hooks/
│   └── usePageState.ts                             [NEW] maps TanStack Query to PageState
└── app/app/
    ├── home/page.tsx                               [MODIFY] four states
    ├── statement/page.tsx                          [MODIFY] four states
    ├── bills/page.tsx                              [MODIFY] four states
    ├── agent/page.tsx                              [MODIFY] four states
    ├── agent/chat/page.tsx                         [MODIFY] loading and error, no null
    ├── pay/page.tsx                                [MODIFY] four states
    ├── pay/amount/page.tsx                         [MODIFY] loading skeleton, inline error
    ├── pay/scan/page.tsx                           [MODIFY] loading and permission error
    ├── receive/page.tsx                            [MODIFY] loading and error
    └── receipts/[digest]/page.tsx                  [MODIFY] not-found vs error, formatToken
```

Reuse check for every `[NEW]` file:

- **`lib/tx.ts`** — read: `components/pay/PayConfirmSheet.tsx` (an ad-hoc `phase` string plus `step` int plus timers), `hooks/queries.ts` (mutations expose `isPending` only, which is a boolean and cannot express "signed but not sent"). Neither can host the distinction: a boolean has no notion of where the request is, and the sheet's state is local to a component that unmounts. A pure reducer is testable without React, which is the point.
- **`hooks/usePageState.ts`** — read: every page in §1.2. Each one re-implements a subset of `isPending`/`isError`/`data.length` differently, and three of them do not implement it at all. A single mapping is the only way to guarantee the four states exist.
- **`components/state/*`** — read: `components/Screen.tsx`, `components/Overlay.tsx` for the surface and motion conventions, and the existing `.b`, `.ey`, `.kv` classes in `app/globals.css`. No skeleton, empty or error component exists anywhere in the tree (verified by search), and the design tokens for muted text and outline already exist, so the components use those instead of new values.
- **`lib/format.test.ts`, `lib/tx.test.ts`** — read: `frontend/package.json` (`test` is `vitest run`, `vitest` is a devDependency). There is no `vitest.config.*` and no existing test file (verified), so tests import `describe/it/expect` from `vitest` explicitly and use relative imports, exactly as `0006` specifies, so `tsc --noEmit` sees them without extra config.

## 5. Code Shape

### 5.1 `lib/format.ts` [MODIFY]

**Before**

```ts
export function formatAmount(amount: number, decimals = 2): string {
    return (amount / 1_000_000).toFixed(decimals);
}
export function formatSignedAmount(amount: number, decimals = 2): string
```

**After**

```ts
export function formatToken(micros: number, options?: { ticker?: string }): string;
export function formatTokenShort(micros: number): string;   // abbreviated for charts only
export function formatSignedToken(micros: number, options?: { ticker?: string }): string;
export function formatAmount(amount: number, decimals?: number): string; // delegates, kept for call sites that need fixed decimals in charts
```

`formatToken` is the only implementation of the rounding rule; `formatAmount` becomes a thin wrapper so the 14 existing call sites do not each grow their own logic.

### 5.2 `lib/tx.ts` [NEW]

```ts
export type TxPhase = /* §3.3 */;
export type TxEvent =
    | { type: 'start' }
    | { type: 'signed'; at: number }
    | { type: 'submitted' }
    | { type: 'hash'; txHash: string }
    | { type: 'confirmed'; receipt?: Receipt }
    | { type: 'failed'; reason: string; txHash?: string }
    | { type: 'reset' };

export function reduceTx(phase: TxPhase, event: TxEvent): TxPhase;   // ignores illegal transitions, never throws
export function canRetry(phase: TxPhase): boolean;                   // true only when no hash exists
export function isInFlight(phase: TxPhase): boolean;
export function hashOf(phase: TxPhase): string | null;
```

`reduceTx` returns the same phase for an event that does not apply, so a late promise cannot move a confirmed payment back to signing.

**Call flow**

```text
confirm press
  -> dispatch start                (phase: signing, t0 recorded)
  -> await signature               (local, no network)
  -> dispatch signed               (phase: signed - "not sent yet")
  -> await transfer.mutateAsync    (phase: submitting, dispatched before the await)
  -> dispatch hash(txHash)         (phase: pending, hash visible + explorer)
  -> dispatch confirmed            (phase: confirmed, backend already waited for the receipt)
  on rejection -> dispatch failed  (retryable = no hash)
```

### 5.3 `components/pay/PayConfirmSheet.tsx` [MODIFY]

**Deleted:** `step` state, `timers` ref, `later()`, `stopTimers()`, `MERCHANT_STEPS`, `SEND_STEPS`, and the three `later(() => setStep(...))` calls.

**New:** `const [phase, dispatch] = useReducer(reduceTx, { kind: 'confirm' })`, a `useElapsed(startedAt)` hook for the clock, and a `TxProgress` block that renders the phase kind, the elapsed time, the recipient, the amount through `formatToken`, and the hash when `hashOf(phase)` is non-null.

Every phase renders the same header — recipient, amount, fee — so the user never loses the context of what is being paid.

### 5.4 Pages [MODIFY]

Pattern for each page in §3.4:

```tsx
const state = usePageState(query, { isEmpty: (data) => data.length === 0 });
if (state.kind === 'loading') return <PageSkeleton variant="statement" />;
if (state.kind === 'error') return <ErrorState message={state.message} onRetry={state.retry} />;
if (state.kind === 'empty') return <EmptyState reason={state.reason} action={<Link href="/app/pay">Send</Link>} />;
return <>{state.stale ? <StaleBanner /> : null} …content… </>;
```

## 6. UI/UX Changes

- Loading is a skeleton with the page's real layout, not a spinner and not a blank screen.
- Empty states always name the next action, and the action navigates.
- Errors show the API message verbatim plus a retry; network errors say "connection" rather than "something went wrong".
- Stale data stays visible with a single muted line, so a failed refresh never erases a balance the user was reading.
- Payment progress becomes four named moments with an elapsed clock; no step is marked complete before the work completes.
- The hash is a link to `https://explorer-test.qday.info/tx/<hash>` as soon as it exists, and never before.
- Amounts always carry their ticker and never pad decimals, so `3.000` cannot appear.
- Failure after submission keeps the hash and disables retry, because retrying would send twice.

## 7. Flowchart

```mermaid
stateDiagram-v2
    [*] --> confirm
    confirm --> signing: confirm pressed, wallet unlocked
    confirm --> [*]: unlock required
    signing --> signed: ML-DSA signature created
    signed --> submitting: request dispatched
    submitting --> pending: txHash returned
    pending --> confirmed: backend returned after receipt wait
    submitting --> failed: rejection (no hash)
    signing --> failed: signing error
    failed --> confirm: retry (only when no hash)
    confirmed --> [*]
```

```text
page render
  query pending  -> PageSkeleton
  query error    -> ErrorState(retry)
  data empty     -> EmptyState(action)
  data ready     -> content (+ StaleBanner if stale)
```

## 8. Verification Plan

**Step 1 — formatter table**

```bash
cd frontend && npx vitest run lib/format.test.ts
```

Expected: the five rows of §3.1 pass, including `3000000 -> '3 tUSD8'`.

**Step 2 — state machine, including illegal events**

```bash
cd frontend && npx vitest run lib/tx.test.ts
```

Expected: `confirmed` + `signed` stays `confirmed`; `failed` after `confirmed` is ignored; `canRetry` is false once a hash exists.

**Step 3 — no timers left in the payment path**

```bash
grep -rn "setTimeout" frontend/components/pay frontend/app/app/pay
```

Expected: no match.

**Step 4 — no blank pages**

```bash
grep -rn "return null" frontend/app/app --include='*.tsx'
```

Expected: no match for a data-loading guard; only legitimate null returns that render nothing by design, each with a comment saying why.

**Step 5 — typecheck and tests**

```bash
cd frontend && npx tsc --noEmit && pnpm test
```

Expected: zero errors.

**Step 6 — browser, per page**

For each page in §3.4, with the network throttled to Slow 3G and then blocked:

| Check | Expected |
|---|---|
| Slow 3G, first load | skeleton with the final layout, no blank frame |
| Blocked network with cached data | data stays, one stale line appears |
| Blocked network, cold | ErrorState with a retry that works when the network returns |
| Fresh account | EmptyState with a working action |

**Step 7 — browser, payment**

1. Unlock, open Pay, enter 3 tUSD8, confirm.
2. Observe: "Signing", then "Signed on this device. Not sent yet.", then "Sent to the relayer. Waiting for a transaction hash." with a clock and no hash, then the hash with an explorer link, then "Confirmed".
3. Throttle the network to 20 s latency and confirm the third moment persists for 20 s with the clock advancing and the recipient and amount still visible.
4. Force a 500 from the relay and confirm the error names the reason, shows no retry when a hash exists, and offers retry when none does.
5. Open the receipt page and confirm the amount reads `3 tUSD8`, not `3.000`.

**Step 8 — nothing else moved**

```bash
git status --short
```

Expected: only the files in §4.

## 9. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| D-1 | Grouping style for amounts: `1,234.5` (English) or `1.234,5` (Indonesian) | formatter, every page | **English**, matching the rest of the app copy, since the defect is padding, not grouping. Revisit if the product ships Indonesian copy. |
| D-2 | Whether micro amounts under 0.01 show six decimals | formatter | Show them exactly, trimmed: `0.000001 tUSD8`. Hiding a non-zero amount is worse than showing it. |
| D-3 | Whether the client should also poll the explorer after the backend returns | payment sheet | **No.** The backend already waits for a receipt before returning, so a second wait is redundant and adds a failure mode. |
| D-4 | Whether the press on `Confirm` should be disabled while the sheet reopens | payment sheet | Yes; one press creates one signature, and the reducer ignores repeated `start`. |
