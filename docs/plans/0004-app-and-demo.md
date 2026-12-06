# PhilaePay — App and Demo

| | |
|---|---|
| **Version** | 1.2 |
| **Status** | Approved |
| **Date Created** | 2026-12-02 |
| **Last Updated** | 2026-12-02 |

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-12-02 | Initial app plan, written against `0001` v2.1, `0002` v1.6 and `0003` v1.0 |
| 1.1 | 2026-12-02 | Review X1–X5 and F1–F9: 0.085 dataset; Tailwind v4 `--*: initial`; self-hosted fonts; mnemonic lifecycle and `/unlock`; wallet permit; no amber; 24 screens; verbatim §6 wording; CSP nonce; session/activity/decision wiring. Approved |
| 1.2 | 2026-12-02 | Patch P1–P5, F10–F14: top-ups; block-time statement; 0.15/0.10; demo-day dates; `DEMO_MNEMONIC`; address labels; Bills stop one call; CryptoKey sentence; exact Button; Unlock order; clipboard paste. Approved |

---

## 1. Problem Statement

The contracts move tUSD8 and the backend verifies receipts, but there is no app. The user needs a 1:1 mobile banking surface from `docs/design/`, with onboarding, payment, bills, statement, receipt, activity and agent screens, wired to the `0003` API.

This plan wires the app and defines the demo. No code starts until this plan is approved.

## 2. Definition of Done

1. `pnpm build`, `pnpm test` and `pnpm lint` pass.
2. Every route in §3.2 and every state in §3.3 exists.
3. The visual check in §3.10 passes at **390×844**, `deviceScaleFactor 2`, `prefers-reduced-motion: reduce`; every screenshot matches `docs/design/screens/<name>.png` in layout, spacing, colours, weights, radii and copy. Differences are bugs.
4. **Tailwind v4** is used with `@theme inline` and `--*: initial`; no default palette, radii, shadows, fonts, text sizes, weights or breakpoints. No component library defaults.
5. The email path generates a BIP-39 key in a `useRef`, confirms three words, encrypts at step 5, signs a `Pay`, pays a mock merchant; the key never leaves the browser.
6. The wallet path connects an EIP-6963 wallet, adds Aevum (44005) if missing, buys an allowance with a permit (never `approve`), and pays.
7. The pay sheet shows the three progress steps and ends "Paid, receipt verified"; the receipt shows PQ badge, digest and merchant key.
8. Bills shows the five bills, summary 0.200 / 0.035, autopay, price increase, usage attestation and last 3 real verified receipts.
9. The agent screen shows questions with `decisionId`; Stop records the decision and sends no transaction; Revoke is gasless; the next executor payment fails.
10. No private key, seed, password or decrypted key in storage, logs, analytics, error reports or network requests. Only a non-extractable `CryptoKey` may live in memory.
11. The app uses the `0003` endpoints; no direct DB; no backend secret in the bundle.
12. The demo runs under 3 minutes with the canonical dataset (December, data-driven labels).
13. **24** reference screens exist, including `24-unlock.png`; screenshots in `frontend/screenshots/`; mismatches listed.
14. §6 is copied verbatim from `0001` §6; `docs/design/prototype/Prototype.dc.html` wins on any difference.

## 3. Feature Description

### 3.1 Stack and code style

- Next.js App Router, React, TypeScript strict, **Tailwind v4**, `viem`, `class-variance-authority`.
- Web Crypto for PBKDF2-SHA256 + AES-GCM; no key in React state.
- No shadcn, no Radix theme, no icon library. Four inline SVG tab icons.
- **Code style (owner's `typescript-style`):**
  - Route views: `export default function Name()` only.
  - Modular components: `const Name = (...) => ...` then `export { Name };` at the end. Never `export const` at the declaration, never a default export outside a view.
  - Variants use `cva`; no `clsx`, no `cn()`, no template-literal composition.
  - Props: `interface NameProps` above the component for more than three props; inline for small local pieces.
  - `strict`; no `enum` (string-literal unions); no `any` (`unknown` + narrowing).
  - Four spaces, single quotes, semicolons; trailing comma on multi-line; a long `className` stays on one line.
  - Loading states are `<Feature>Skeleton`; comments are not prose.
  - Hooks: `use<Thing>`; event props `onX`; handlers imperative verbs.

### 3.2 Routes

| Route | Screen |
|---|---|
| `/welcome` | Receipt printer + two entries |
| `/onboarding/email` | Step 1 email |
| `/onboarding/code` | Step 2 six digits |
| `/onboarding/seed` | Step 3 words in a `useRef` |
| `/onboarding/quiz` | Step 4 words #3/#7/#11 |
| `/onboarding/password` | Step 5 password + encryption |
| `/onboarding/wallet` | Wallet list and connecting |
| `/onboarding/ready` | Address ready |
| `/unlock` | Locked keystore (`24-unlock`) |
| `/` | Home |
| `/receive` | QR, address, faucet |
| `/bills` | Summary and bills |
| `/statement` | Statement |
| `/receipts/[digest]` | Receipt |
| `/agent` | Agent |

Pay and Revoke are **bottom sheets**. Bottom nav on Home, Bills, Statement, Agent, Receive, Receipt. The bottom nav does not show on onboarding or unlock.

### 3.3 Screens and data

1. **Welcome**: receipt slips out; "Payments you can actually read."; red Continue with email; ghost Connect a wallet.
2. **Email**: back chip, progress dots, input, Send code.
3. **Code**: six 48px boxes; "Paste code from email" reads `navigator.clipboard.readText()` and fills; Verify disabled until full. The demo code is 482915 via `DEV_OTP`, not hardcoded in the UI.
4. **Seed hidden**: 12 blurred words; white Tap to reveal; CTA disabled.
5. **Seed shown**: 3-column grid, mono indices; I wrote it down.
6. **Quiz**: words #3/#7/#11; green right, red wrong; Continue only when all right.
7. **Password**: 4-segment strength bar, 12-character minimum, loss checkbox, Create account.
8. **Wallet list**: MetaMask / Rabby / OKX rows.
9. **Wallet connecting**: Waiting → Adding Aevum (44005) → Reading address.
10. **Ready**: green check, mono address, Open PhilaePay.
11. **Unlock**: no Back; `LOCKED` red eyebrow, "Welcome back", helper, mono address chip, "Device password" input, 15-minute idle hint, Unlock, ghost Restore with recovery phrase.
12. **Home**: three cards (0.085 agent card), balance 0.42, Pay/Receive/Statement, agent alert, recent; Recent Lumen **−0.05**, Orbit Studio **+0.30** with no tag.
13. **Pay sheet**: confirm → processing (minimum 800/1700/2600 ms) → done; 0.42 → 0.38.
14. **Receive**: QR, copy, faucet; the faucet is a top-up, not statement In.
15. **Bills**: 0.200 / 0.035; dates relative to D = 15 Dec; CloudBox expanded; autopay; last 3 verified; Stop is one `createDecision` call.
16. **Statement**: In 0.30 / Out 0.36 / Net −0.06; block-time month; categories 0.15 / 0.10 / 0.06 / 0.05; you 0.275 / agent 0.085; headline fallback.
17. **Receipt**: items, verified card, PQ tag, digest + key.
18. **Agent**: "You spent 0.06 more than you earned."; findings with `decisionId`; cap 0.085 of 0.30; Revoke.
19. **Revoke sheet**: Cancel / Revoke; then ADVISE ONLY; Home card grayscale with REVOKED.
20. **No receipt**: grey `.no` tag; tapping opens a toast; no receipt route.
21. **Reduced motion**: `motion.css` disabled.
22. **Dev mock renewal**: a hidden dev action triggers the 0.080 Tunes renewal for step 7.
23. **Top up**: faucet/funder transfers show "Top up", excluded from statement In/Out and categories.

### 3.4 Components

- `Button`, `Input`, `Tag`, `ListRow`, `DebitCard`, `Switch`, `BottomSheet`, `Toast`, `BottomNav`, `Odometer`, `CategoryBar`, `CycleBar`, `StepList`, `ReceiptCard`, `AgentAlert`, `ProgressDots`, `Skeleton`.
- Exact sizes/colours from `tokens.css`; no new variants.
- Sheets/scrim above nav (z 3/4; nav 1).
- Toast white, top 16, radius 8, 2.6s.
- Nav 80px, `#0d0d0d`, top border `#303030`, pill 44px.
- `Button` variants via `cva`: `bp` primary, `bg` ghost, `bw` white; 48px, radius 4, 600 14px.
- `Tag` variants: `ok` (verified), `no` (grey ring); `invalid` uses `no` and a toast.

### 3.5 API, libs and hooks

```ts
// lib/api.ts
export async function requestNonce(address: Address): Promise<NonceResponse>
export async function walletLogin(input: WalletLoginInput): Promise<{ token: string }>
export async function requestEmailCode(email: string): Promise<void>
export async function verifyEmailCode(email: string, code: string): Promise<{ token: string }>
export async function bindAddress(input: BindInput): Promise<{ address: Address }>
export async function claimFaucet(address: Address): Promise<FaucetResult>
export async function getAccount(): Promise<{ address: Address; balance: string }>
export async function getActivity(limit = 20): Promise<ActivityItem[]>
export async function postCheckoutIntent(input: IntentInput): Promise<IntentResponse>
export async function submitPayment(input: SubmitPaymentInput): Promise<PaymentResult>
export async function getStatement(month: string): Promise<Statement>
export async function getBills(): Promise<BillsResponse>
export async function setAutopay(billId: string, enabled: boolean): Promise<Bill>
export async function runAnalyzer(month: string): Promise<Analysis>
export async function getFindings(month: string): Promise<Analysis>
export async function decide(decisionId: string, action: DecisionAction): Promise<Decision>
export async function createDecision(input: CreateDecisionInput): Promise<Decision>
export async function payBill(billId: string, decisionId?: string): Promise<PaymentResult>
export async function getSession(): Promise<SessionView>
export async function createSession(input: CreateSessionInput): Promise<{ txHashes: Hex[] }>
export async function revokeSession(input: RevokeSessionInput): Promise<{ txHash: Hex }>
export async function mockRenewBill(billId: string, amount?: string): Promise<PaymentResult>

// lib/keystore.ts
export async function createKeystore(mnemonic: string, password: string): Promise<{ address: Address }>
export async function unlockKeystore(password: string): Promise<PrivateKeyAccount>
export async function restoreKeystore(mnemonic: string, password: string): Promise<{ address: Address }>
export async function loadKeystore(): Promise<EncryptedKeystore | null>
export async function lockKeystore(): Promise<void>

// lib/pay.ts
export function buildPay(input: PayInput): Pay
export async function signPay(account: PrivateKeyAccount | WalletClient, pay: Pay): Promise<Hex>
export async function signPermit(account: PrivateKeyAccount | WalletClient, spender: Address, value: bigint): Promise<Permit>
export async function readAllowance(owner: Address, spender: Address): Promise<bigint>
export async function readTokenDomain(): Promise<{ name: string; version: string }>

// lib/wallet.ts
export async function discoverWallets(): Promise<EIP6963ProviderDetail[]>
export async function connectWallet(detail: EIP6963ProviderDetail): Promise<Address>
export async function ensureAevum(provider: EIP1193Provider): Promise<void>
```

- No `stopBill()`; stop uses `decide()`/`createDecision()`.
- `signPermit` accepts a `PrivateKeyAccount` or `WalletClient`; wallet users have no gas, so `approve` is never sent.
- Read the allowance first; sign a permit only when `allowance < amount`; read tUSD8 `name()` and `version()`; never hardcode.
- Components never call `fetch`; hooks call `lib/api.ts`; hooks names `use<Thing>`.

### 3.6 Keystore lifecycle

1. `generateMnemonic()` runs at step 3. The mnemonic lives in a `useRef` inside an onboarding provider: not in state, not in storage.
2. Step 5 calls `createKeystore(mnemonic, password)`; the ref is cleared. A reload mid-onboarding restarts at step 3 with a new mnemonic.
3. PBKDF2-SHA256, 600,000 iterations, 16-byte salt; AES-GCM-256 with a 12-byte IV. Store only `{version, address, salt, iv, iterations, ciphertext}` under `philaepay.keystore.v1`.
4. `unlockKeystore` derives a **non-extractable** AES-GCM `CryptoKey`. The non-extractable `CryptoKey` lives in one module-scoped variable in `lib/keystore.ts`. The decrypted mnemonic and the `PrivateKeyAccount` exist only inside a single `sign` call and are never stored in a module, state or context. It locks after 15 minutes idle or when the tab closes.
5. `/unlock` is the locked state (`24-unlock`). "Restore with recovery phrase" goes to the seed + password screens; restore re-encrypts with a new password.
6. Route guard: no keystore and no wallet → `/welcome`; keystore exists but locked → `/unlock`; wallet path → reconnect through EIP-6963.
7. The server never sees the mnemonic, password or key. `Bind` is EIP-712 and sends only a signature.

### 3.7 Wallet path and auth

- EIP-6963 discovery; MetaMask / Rabby / OKX.
- `wallet_addEthereumChain` for 44005 (`https://rpc-test.qday.info`, explorer `https://explorer-test.qday.info`, currency `QDAY`), then switch.
- Wallet-only auth: `POST /auth/nonce` then `POST /auth/wallet` with EIP-712 `Login(address account,uint256 nonce,uint64 issuedAt)`; the returned token is used exactly like the email token.
- Account-scoped calls send the token; the backend checks token address = account.

### 3.8 Wiring

- **Home**: `getAccount`, `getActivity(20)`, `getSession`, `getFindings(month)`; balance from the backend, never the RPC.
- **Bills**: `getBills`; Stop calls **only** `createDecision({billId, action:'stop'})`; the backend performs the side effects. Toast "<name> stopped. No more charges."
- **Agent**: `runAnalyzer(month)`; findings include `decisionId`; Stop/Keep call `decide`; Keep toast "Kept. I will ask again next month."; autopay switch per bill; Revoke calls `revokeSession`.
- **Session**: create is P1 (no design screen); the P0 demo session is created by the seed; the red card reads `getSession()`.
- **Pay**: intent → sign `Pay` → optional permit → submit → poll receipt. Checkout requires the auth token.
- **Activity**: rows with a digest open `/receipts/[digest]`; rows without a digest open a toast, no route; top-ups show "Top up"; labels resolve merchant → address label → short address.
- **Polling**: every 2s while pending, stop after 60s with a clear error; no WebSocket.
- **Mock**: only dev builds call `mockRenewBill`; the control is hidden in production.

### 3.9 Demo script (matches `0001` §3.8)

1. Fresh browser profile: email onboarding to Ready.
2. Demo profile was restored once with the recovery phrase; Unlock (`24-unlock`) → Home; 0.42.
3. Receive → faucet +0.10 → toast; no balance-based refusal.
4. Pay Pasar Segar 0.040 → three steps → verified receipt; 0.38.
5. Bills: News+ 0.010 → 0.015; CloudBox not opened in 26 days; last 3 real receipts.
6. Agent asks: "CloudBox renews in 2 days. Stop it?" → Stop → decision recorded in the app; no chain tx.
7. Dev mock renewal: Tunes 0.080 > 0.06 → router reverts.
8. Revoke agent (gasless) → next executor payment fails on-chain.
9. Explorer links and hashes in the submission README; no app evidence page.

### 3.10 Visual acceptance

- `pnpm screenshots` at 390×844, dsf 2, reduced motion.
- 24 screenshots in `frontend/screenshots/`, including `24-unlock.png`.
- Compare with `docs/design/screens/<name>.png`; `REPORT.md` lists every mismatch.
- Copy matches the prototype.

### 3.11 CSP

- `middleware.ts` generates a per-request nonce and sets:
  `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' ${NEXT_PUBLIC_API_URL}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`.
- Next inline scripts receive the nonce; no third-party scripts or analytics on onboarding/pay routes.

## 4. Impacted Files

```text
frontend/
├── package.json
├── next.config.ts
├── tsconfig.json
├── postcss.config.mjs            @tailwindcss/postcss
├── playwright.config.ts
├── middleware.ts                 CSP nonce
├── app/
│   ├── layout.tsx
│   ├── globals.css               @import tailwindcss + tokens + motion; @theme inline
│   ├── fonts.css                 @font-face exact family names
│   ├── tokens.css                byte-identical to docs/design
│   ├── motion.css                byte-identical to docs/design
│   ├── welcome/page.tsx
│   ├── onboarding/{email,code,seed,quiz,password,wallet,ready}/page.tsx
│   ├── unlock/page.tsx
│   ├── page.tsx                  Home
│   ├── receive/page.tsx
│   ├── bills/page.tsx
│   ├── statement/page.tsx
│   ├── receipts/[digest]/page.tsx
│   └── agent/page.tsx
├── components/
│   ├── Button.tsx  Input.tsx  Tag.tsx  ListRow.tsx
│   ├── DebitCard.tsx  Switch.tsx  BottomSheet.tsx  Toast.tsx
│   ├── BottomNav.tsx  Odometer.tsx  CategoryBar.tsx  CycleBar.tsx
│   ├── StepList.tsx  ReceiptCard.tsx  AgentAlert.tsx  ProgressDots.tsx
│   ├── Skeleton.tsx  icons.tsx
├── hooks/
│   ├── usePay.ts  useBills.ts  useAgent.ts  useOnboarding.ts  useFaucet.ts  useSession.ts  useActivity.ts
├── lib/
│   ├── api.ts  keystore.ts  pay.ts  wallet.ts  format.ts  time.ts  receipt.ts
├── public/fonts/                 IBM Plex woff2
└── screenshots/
```

### Reuse check

| Item | Read | Why it cannot serve |
|---|---|---|
| `docs/design/prototype/Prototype.dc.html` | Yes | Visual/behaviour source; not a Next app, no API |
| `tokens.css`, `motion.css`, screens | Yes | Imported/compared; no new design system |
| `0003` API | Yes | Consumed; no duplicate backend |
| `smart-contract` ABIs | Yes | Used by viem |
| No existing app | — | First frontend |

## 5. Code Shape

### 5.1 Tailwind v4 (no `tailwind.config.ts`)

```css
@import "tailwindcss";
@import "./tokens.css";
@import "./motion.css";

@theme inline {
  --*: initial;
  --spacing: 1px;
  --color-page: var(--pp-page);           --color-canvas: var(--pp-canvas);
  --color-agent: var(--pp-canvas-agent);  --color-surface: var(--pp-surface);
  --color-sheet: var(--pp-sheet);         --color-hairline: var(--pp-hairline);
  --color-outline: var(--pp-outline);     --color-ink: var(--pp-text);
  --color-soft: var(--pp-text-soft);      --color-muted: var(--pp-muted);
  --color-red: var(--pp-red);             --color-red-hover: var(--pp-red-hover);
  --color-red-text: var(--pp-red-text);   --color-green: var(--pp-green);
  --color-green-text: var(--pp-green-text); --color-green-tag: var(--pp-green-tag-bg);
  --color-paper: var(--pp-paper);         --color-paper-ink: var(--pp-paper-ink);
  --color-chip: var(--pp-chip);           --color-white: #fff; --color-black: #000;
  --radius-mini: var(--pp-r-mini);        --radius-button: var(--pp-r-button);
  --radius-chipcard: var(--pp-r-chipcard); --radius-card: var(--pp-r-card);
  --radius-bigcard: var(--pp-r-bigcard);  --radius-pill: var(--pp-r-pill);
  --font-sans: var(--pp-font);            --font-mono: var(--pp-mono);
}
```

- `--*: initial` drops every default color, radius, shadow, font, text size, weight and breakpoint. Use arbitrary values copied from the prototype (`text-[13px]`, `font-[600]`, `tracking-[.4px]`); that is intended.
- `--spacing: 1px` makes `p-22` = 22px and `h-48` = 48px.
- Animation uses `motion.css` classes only (`scr`, `stg`, `card`, `sheet`, …); no duplicated keyframes in the plan.
- `postcss.config.mjs` uses `@tailwindcss/postcss`; Tailwind v4; no `tailwind.config.ts`.

### 5.2 Fonts

```css
@font-face { font-family: 'IBM Plex Sans'; font-weight: 300; font-style: normal; font-display: swap; src: url('/fonts/ibm-plex-sans-latin-300-normal.woff2') format('woff2'); }
@font-face { font-family: 'IBM Plex Sans'; font-weight: 400; font-style: normal; font-display: swap; src: url('/fonts/ibm-plex-sans-latin-400-normal.woff2') format('woff2'); }
@font-face { font-family: 'IBM Plex Sans'; font-weight: 600; font-style: normal; font-display: swap; src: url('/fonts/ibm-plex-sans-latin-600-normal.woff2') format('woff2'); }
@font-face { font-family: 'IBM Plex Mono'; font-weight: 400; font-style: normal; font-display: swap; src: url('/fonts/ibm-plex-mono-latin-400-normal.woff2') format('woff2'); }
```

- Family names exactly `'IBM Plex Sans'` and `'IBM Plex Mono'`; no `next/font` rename.
- Files copied from `docs/design/prototype/fonts/`.

### 5.3 Components

```tsx
interface ButtonProps {
    tone?: 'primary' | 'ghost' | 'white';
    children: React.ReactNode;
    onClick?: () => void;
}

const buttonStyle = cva(
    'min-h-48 px-16 rounded-button font-[600] text-[14px] tracking-[.4px] flex items-center justify-center gap-8 transition active:scale-[.97]',
    {
        variants: {
            tone: {
                primary: 'bg-red text-white hover:bg-red-hover',
                ghost: 'bg-transparent text-ink ring-1 ring-inset ring-outline hover:bg-surface',
                white: 'bg-white text-canvas',
            },
        },
        defaultVariants: { tone: 'primary' },
    },
);

const Button = ({ tone, children, onClick }: ButtonProps) => (
    <button className={buttonStyle({ tone })} onClick={onClick}>{children}</button>
);

export { Button };
```

- Classes are translated from the prototype CSS, never invented.
- Views: `export default function Home(): React.ReactNode`.
- Modular components: `const` + `export { Name };` at the end.
- `cva` for variants; no `clsx`/`cn`.
- Four spaces, single quotes, semicolons; no hard-wrapped `className`.
- No `enum`; `type DecisionAction = 'stop' | 'keep' | 'approve' | 'autopay'`.

### 5.4 Payment

```ts
const intent = await postCheckoutIntent({ merchantId, items, category });
const allowance = await readAllowance(account.address, routerAddress);
const permit = allowance >= intent.pay.amount ? undefined : await signPermit(account, routerAddress, intent.pay.amount);
const signature = await signPay(account, intent.pay);
const result = await submitPayment({ pay: intent.pay, signature, permit, merchantReceipt: intent.merchantReceipt });
```

- The typed data comes from the backend and matches `0002`; no invented fields.
- The three progress steps are UI states; the final state waits for the backend.
- `unverified` renders grey `.no`; `invalid` also `.no` with a toast; never green.
- Wallet users sign the same typed data; no `approve` transaction.

### 5.5 Call flow

```text
/welcome -> onboarding -> /ready -> / -> pay -> /receipts/[digest]
/ -> /unlock (locked keystore) -> /
/ -> /bills -> createDecision(stop) -> toast
/ -> /agent -> runAnalyzer -> decide -> executor pay
```

### 5.6 Deleted symbols

None; first app.

## 6. UI/UX Changes

**§6 is copied verbatim from `0001` §6. `docs/design/prototype/Prototype.dc.html` wins on any difference.** **Tailwind is required**, configured from `tokens.css`; no Tailwind default palette, no component library defaults.

### 6.1 Design tokens

| Token | Value | Use |
|---|---|---|
| Canvas | `#181818` | Page background |
| Surface | `#303030` | Cards, sheets |
| Hairline | `#303030` | Dividers |
| Text | `#FFFFFF` | Primary text |
| Muted | `#969696` | Labels, secondary text |
| Primary | `#DA291C` (Rosso Corsa) | The single primary action per screen |
| Primary pressed | `#B01E0A` | Pressed state |
| Verified | `#03904A` | Only the "verified" badge and state |
| Verified badge tint | `rgba(3,144,74,.2)` | Badge background |
| Verified text | `#5FD28F` | Badge text |
| Error-soft text | `#FF6B5E` | Agent warnings and red copy |
| Page | `#0D0D0D` | Outside the phone; nav bar background |
| Sheet | `#202020` | Bottom sheet; list hover |
| Outline | `#666666` | Ghost ring, input underline, "No receipt" ring |
| Text soft | `#C8C8C8` | Long body copy on cards |
| Receipt paper | `#F4F1EA` / ink `#181818` | Welcome receipt only |
| EMV chip | `#3A3A3A` | Main card chip |

- Canonical implementation: import **`docs/design/tokens.css`** and **`docs/design/motion.css`** as-is. The Tailwind theme extends these CSS variables; no other colours, fonts, radii or shadows.
- Radii: **2** mini glyph boxes; **4** buttons, inputs, tags; **6** EMV chip and receipt slot; **8** cards; **12** debit cards and sheet top; **pill** only dots, switches, nav indicator.
- Type: **IBM Plex Sans 300** for amounts and screen titles; **400** body; **600** labels, buttons, eyebrows, tags. **IBM Plex Mono 400** only for addresses, hashes, session ids and seed word numbers. No 500/700, no other family.
- Source files committed: `docs/design/README.md` is the rulebook; `docs/design/reference/ferrari-DESIGN.md` and `docs/design/reference/ibm-DESIGN.md` are the source systems; `docs/design/tokens.css` and `motion.css` are imported.

### 6.2 Routes and navigation

- Routes: `/welcome`, `/onboarding/email`, `/onboarding/code`, `/onboarding/seed`, `/onboarding/quiz`, `/onboarding/password`, `/onboarding/wallet`, `/onboarding/ready`, `/unlock`, `/`, `/receive`, `/bills`, `/statement`, `/receipts/[digest]`, `/agent`.
- Pay and Revoke are bottom sheets.
- Bottom nav only on app routes: Home, Bills, Statement, Agent, Receive, Receipt, with icons; active = sliding pill + red icon.

### 6.3 Lo-fi (matches the prototype)

Welcome
```text
┌─────────────────────────────┐
│ PhilaePay                   │
│                             │
│   [printer slot]            │
│   ┌───────────────────┐     │
│   │ PASAR SEGAR       │     │  receipt slides out
│   │ Beras 5kg   0.025 │     │
│   │ TOTAL       0.040 │     │
│   │ ✓ SIGNED ML-DSA-65│     │
│   └───────────────────┘     │
│ Payments you can actually   │
│ read.                       │
│ [ Continue with email ]  ●  │  primary
│ [ Connect a wallet ]        │
│ Aevum testnet · test money  │
└─────────────────────────────┘
```

Onboarding (email path, progress dots 1–5, Back on every step)
```text
1 Email      "What's your email?"  [email]  [Send code]
2 Code       6 boxes  [Paste code from email]  [Verify] (disabled until filled)
3 Seed       12 words blurred → [Tap to reveal] → [I wrote it down]
4 Quiz       Word #3 / #7 / #11, 3 choices each; green right, red wrong;
             [Continue] enabled only when all three right
5 Password   [password] + 4-segment strength bar + "N more characters"
             [x] lose phone + phrase = funds gone   [Create account]
```

Wallet path
```text
Connect a wallet: MetaMask / Rabby / OKX (list rows)
→ inline progress: Waiting for wallet → Adding Aevum (44005) → Reading address
```

Ready
```text
✓  Your account is ready
   0x7a1c…f09e   (account number)
   [ Open PhilaePay ]
```

Unlock (screen `24-unlock`, no Back button)
```text
┌─────────────────────────────┐
│ LOCKED                      │  red eyebrow
│ Welcome back                │
│ Your key is on this device. │
│ 0x7a1c…f09e                 │  mono chip
│ Device password             │
│ [ password ]                │
│ Locks again after 15 minutes│
│ idle or when you close the  │
│ tab.                        │
│ [ Unlock ]                  │
│ [ Restore with recovery     │
│   phrase ]                  │  ghost
└─────────────────────────────┘
```

Home
```text
┌─────────────────────────────┐
│ PhilaePay              (L)  │
│ ◀ swipe ▶                   │
│ ┌────────────────────────┐  │  card 1 MAIN (black)
│ │ PhilaePay   tUSD8·AEVUM│  │
│ │ BALANCE 0.42     [chip]│  │  odometer digits
│ │ 0x7a1c •••• f09e  MAIN │  │
│ └────────────────────────┘  │
│  card 2 AGENT (red): spent 0.085/0.30, bills & subscriptions,
│        SESSION 0x5e3b…91a0, THRU 12/31, ACTIVE | REVOKED stamp
│  card 3 PHYSICAL (dashed): "Roadmap · not in demo"
│        • ─ •   (dots)                                     │
│ <month> · out 0.36 · in 0.30 │
│ [ Pay ] [ Receive ] [ Statement ]                         │
│ ┃ FROM YOUR AGENT           │  red left edge
│ ┃ CloudBox renews in 2 days.│
│ ┃ Not opened in 26 days.    │
│ ┃ [ Stop it ]  [ Keep ]     │
│ RECENT                      │
│ Pasar Segar   −0.04 Verified│
│ Lumen AI      −0.05 Verified│
│ 0x8f3a…21c9   −0.05 No rcpt │
│ Orbit Studio  +0.30          │
├─────────────────────────────┤
│ Home  Bills  Statement Agent│
└─────────────────────────────┘
```

Pay sheet (from Home)
```text
confirm: Pasar Segar · 3 items · 0.040  [Confirm and sign]
processing: ◌ Signing on this device
            ◌ Relayer submits to Aevum
            ◌ Checking the merchant receipt   (spinner → ✓ each)
done: ✓ Paid, receipt verified   [View receipt]
```

Receive
```text
← Back                 RECEIVE
Get paid in tUSD8
[ QR ]
Your address 0x7a1c…f09e        [Copy]
Aevum testnet only. Other networks or tokens are lost.
┌ Test money  [Testnet] ────────┐
│ Add 0.10 from the demo faucet │
│ [ Get 0.10 test tUSD8 ]       │  → spinner → toast "+0.10"
└───────────────────────────────┘
```

Bills
```text
Bills                        RUNNING
[Per month 0.200] [Next 7 days 0.035]
┃ CloudBox                 0.020   red edge (≤4 days)
┃ Not opened in 26 days   Autopay
┃ ▓▓▓▓▓▓▓▓▓░  Renews D+2 · in 2 days
┃ (expanded) Last 3 verified receipts (data-driven)
┃            Agent pays automatically  (●─)
┃            [ Stop this subscription ]
┃ News+   0.015  Price rose from 0.010   Ask me first
┃ Lumen AI 0.050 · Tunes 0.055 · PLN Listrik 0.060 (utility)
```
Tap a card to expand; one open at a time. Stopped bills show "Stopped", price "—", empty cycle bar.

Statement
```text
Statement                   NOV 2026
You spent 12% more than in October
[In 0.30] [Out 0.36] [Net −0.06 (red tile)]
▓▓▓▓ ▓▓▓ ▓▓ ▓   (category bar)
Subscriptions, 5  0.15 · Groceries, 6 0.10 · Utilities, 1 0.06
No receipt, 1 0.05
Who paid: You 0.275 · Philae agent 0.085
```

The month label is data-driven; the demo seed is December. Headline = `round((out_m − out_{m−1}) / out_{m−1} × 100)`; if the previous month has no outflow, show "You spent X more than you earned."

Receipt
```text
← Back                 [Demo merchant]
GROCERIES  Pasar Segar
2 Dec 2026, 08:12 · paid by you
0.040 tUSD8
Beras 5 kg 0.025 · Telur 1 kg 0.010 · Minyak 1 L 0.005
┃ ✓ Verified receipt        [Post-quantum]   green edge
┃ Signed with ML-DSA-65, checked against the key registered when you
┃ paid, bound to this transfer on Aevum.
┃ Digest 0x9f2c…e4c2 · Merchant key 0x31d0…88aa @ block
[ View transaction on Aevum ↗ ]
```

Agent
```text
Philae agent                ● Watching | Advise only
You spent 0.06 more than you earned.
Lumen AI   Used yesterday · renews D+16      0.05
CloudBox   Not opened in 26 days · in 2 days  0.02  (red)
News+      Price rose 0.010 → 0.015            0.015 (red)
Tunes      Used 3 days ago · renews D+19     0.055
[Standing instruction] "If I spend more than I earn, remind me in
 3 days…" Next check 5 Dec   (P1)
[Agent may pay until 31 Dec  0.085 of 0.30  ▓▓░░░]
[ Revoke agent access ] → sheet: "stops paying right away, no gas"
                          [Cancel] [Revoke]
After revoke: notice "Access revoked on Aevum…", agent card REVOKED.
```

Feedback: toasts (white, top) for copy, faucet, stop, keep, revoke, autopay change, tapping a "No receipt" row.

### 6.4 Motion

- Screen enter: "receipt print" top-down reveal, 500 ms, ease (0.65,0,0.35,1).
- Rows: staggered feed-in, 80 ms steps.
- Balance: odometer, 900 ms per change.
- Payment cards: dealt in on Home, one light sheen pass.
- Bottom sheet: slide up 420 ms; backdrop fade 200 ms.
- Nav: active pill slides 380 ms; icon bump 400 ms.
- Checkmarks pop; spinners for in-flight steps; bars grow on mount.
- All motion off under `prefers-reduced-motion`.

### 6.5 Canonical dataset

One dataset across UI, demo, seed fixtures and tests:

- Balance 0.42 = top-ups 0.48 (faucet 0.10 + funder 0.38) + salary 0.30 − out 0.36. Top-ups are **excluded** from statement In/Out and categories; the live faucet is a top-up (+0.10 balance), not In.
- Every statement row is bucketed by **block time**. The statement month is December; every date and month label is data-driven. The prototype's "November" and "9 Nov" are sample copy.
- In 0.30 (salary only), out 0.36, net **−0.06**. Headline = `round((out_m − out_{m−1}) / out_{m−1} × 100)`; November has no outflow, so the demo headline is "You spent 0.06 more than you earned." The "12% more than October" screenshot is sample copy.
- Bills summary: per month 0.200, next 7 days **0.035** (CloudBox 0.020 + News+ 0.015).
- Categories: subscriptions **0.15, 5** (Lumen 0.050, CloudBox 0.020, News+ 0.010 + 0.015, Tunes 0.055); groceries **0.10, 6** (0.040, 0.020, 0.015, 0.010, 0.010, 0.005); utilities 0.06, 1; no receipt 0.05, 1. Out is still 0.36.
- Who paid: you **0.275** (News+ 0.010 + Tunes 0.055 + PLN 0.060 + groceries 0.100 + 0x8f3a 0.050); agent **0.085** (Lumen 0.050 + CloudBox 0.020 + News+ 0.015).
- Executor session: perPaymentCap 0.06, dailyCap 0.10, totalCap 0.30, spentTotal **0.085**, expires 31 Dec, categoryMask subscriptions + utilities, allowlist: Lumen AI, CloudBox, News+, Tunes, PLN Listrik (5). Card reads "Spent 0.085 of 0.30"; cap bar 28%.
- Bills relative to Demo Day D = 2026-12-15: CloudBox D+2, News+ D+4, PLN D+8, Lumen D+16, Tunes D+19; CloudBox `lastUsedAt` = D−26. `RENEWAL_WORKER_ENABLED=false` for the demo account until after Demo Day, so nothing is paid before the stage. Session expiry 31 Dec stays.
- Recent: Lumen AI **−0.05**; Orbit Studio **+0.30** with no tag (an incoming transfer has no merchant receipt).
- Seed: `go run . seed --demo-day=2026-12-15` reads `DEMO_MNEMONIC` only inside the seed subcommand, signs the owner `Pay`, permits and `setSessionBySig`, then exits. It creates top-ups 0.48, salary 0.30, six groceries, two News+ 0.010 + 0.015 (both December, `issuedAt=now`), three executor payments 0.085, and the 0x8f3a transfer without a receipt. The HTTP server never reads the mnemonic; the demo browser profile is restored once with the same words.
- `lastUsedAt` is a signed claim and may be any past time; `issuedAt` is `now`; the statement never uses `issuedAt` for month bucketing.
- Faucet: once per address per 24 hours; no balance-based refusal; the seed must not claim the faucet within 24 hours before Demo Day.
- Over-cap demo: Tunes renewal at 0.080 > perPaymentCap 0.06 → revert.
- Autopay default for new subscriptions: **off** (O-17). Seed values above.

## 7. Flowchart

```mermaid
flowchart TD
  W[Welcome] --> E[Email]
  E --> C[Code]
  C --> S[Seed]
  S --> Q[Quiz]
  Q --> P[Password]
  P --> R[Ready]
  R --> H[Home]
  U[Unlock] --> H
  H --> Pay[Pay sheet]
  H --> Rec[Receive]
  H --> B[Bills]
  H --> St[Statement]
  H --> A[Agent]
  Pay --> Receipt[Receipt]
  B -->|stop| B
  A --> Revoke[Revoke sheet]
  Revoke --> H
```

## 8. Verification Plan

### 8.1 Tests

| # | Check | Test |
|---|---|---|
| F-1 | Money formatting never uses floats | `format.test.ts` |
| F-2 | Keystore round-trips; wrong password fails | `keystore.test.ts` |
| F-3 | Quiz accepts only words #3/#7/#11 | `quiz.test.ts` |
| F-4 | `Pay` typed data matches backend/`0002` | `pay.test.ts` |
| F-5 | Permit typed data uses tUSD8 `name()`/`version()` | `permit.test.ts` |
| F-6 | Verified renders green; unverified/invalid render `.no` | `ReceiptCard.test.tsx` |
| F-7 | Agent alert is a question; Stop has no chain write | `useAgent.test.ts` |
| F-8 | Autopay is per bill; new bills default off | `useBills.test.ts` |
| F-9 | Bottom nav hidden on onboarding/unlock | `BottomNav.test.tsx` |
| F-10 | Only encrypted blob in storage; no key material | `keystore.test.ts` |
| F-11 | No default Tailwind palette/radius/shadow | `tailwind-source.test.ts` |
| F-12 | All **24** screens render at 390×844 and screenshot | `playwright` |
| F-13 | Reduced motion disables animation | `playwright` |
| F-14 | Pay flow reaches "Paid, receipt verified" | `pay.e2e.ts` |
| F-15 | Stop is one `createDecision` call; revoke state | `agent.e2e.ts` |
| F-16 | `app/tokens.css` and `app/motion.css` sha256 equal `docs/design/` | `tokens.test.ts` |
| F-17 | Mnemonic reload restarts at step 3; no mnemonic in storage | `onboarding.test.tsx` |
| F-18 | Unlock locks after 15 min idle and on tab close | `keystore.test.ts` |
| F-19 | Permit is signed only when allowance < amount | `permit.test.ts` |
| F-20 | Activity rows without a digest have no receipt route | `ActivityRow.test.tsx` |
| F-21 | CSP nonce header present; connect-src is the API | `middleware.test.ts` |
| F-22 | "Paste code" reads the clipboard and fills six boxes | `CodeInput.test.tsx` |
| F-23 | Top-ups are shown as "Top up" and excluded from statement In/Out | `Statement.test.tsx` |
| F-24 | Bill dates come from `--demo-day`; worker is off before Demo Day | `seed.test.ts` |

### 8.2 Visual acceptance

- `pnpm screenshots` writes 24 images; compare with `docs/design/screens/`.
- `REPORT.md` lists mismatches; no silent simplification.

### 8.3 Build and security

- `pnpm lint`, `pnpm test`, `pnpm build`.
- No secret in the client bundle; only `NEXT_PUBLIC_*`.
- CSP nonce; no analytics on onboarding/pay.

## 9. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| A-O-1 | Hosting | demo | Vercel or static Next behind the backend |
| A-O-2 | Fonts | build | Self-host woff2; no `next/font` |
| A-O-3 | Server data | build | `fetch` in `lib/api.ts`; no state library |
| A-O-4 | Visual regression | demo | Playwright screenshots; manual compare |
| A-O-5 | Wallet list | demo | EIP-6963 |
| A-O-6 | Email code UX | demo | Six boxes; paste `482915` |
| A-O-7 | Demo recording | submission | 3-minute 390×844 recording |
| A-O-8 | Explorer link | demo | `https://explorer-test.qday.info/tx/<hash>` |
| A-O-9 | Toast copy | demo | Exact prototype strings |
| A-O-10 | Unlock screen | demo | `24-unlock.png`; password + restore |
| A-O-11 | Mock renewal | demo | Dev-only hidden action; `mockRenewBill` |
