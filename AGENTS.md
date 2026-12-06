# PhilaePay — Agent Context & Repository Rules

> Single source of truth for AI agents and developers in this repository. Adapted from DuckWek `AGENTS.md`.

PhilaePay is a stablecoin payment app for humans and AI agents on QDay Aevum testnet (`44005`) with tUSD8. Every payment carries a merchant-signed ML-DSA-65 receipt, so the transaction history reads like a mobile banking statement instead of a list of addresses. The agent is an **analyzer + executor**: it reads verified receipts and verified usage attestations, asks the owner a question, and executes a renewal only after approval. Submission build for Aevum Builder Challenge #1 (DoraHacks).

---

## 1. Working Rules

1. **Plan first, code later.** Every feature is written in `docs/plans/` first and waits for explicit approval. Coding before approval is the main past failure.
2. **Ask before starting.** Change nothing that was not requested.
3. **No assumptions.** No "I think" / "probably". Verify against a primary source (the chain, the EIP, the vendor page) or measure. Facts that are not verified are marked `UNVERIFIED` in the plan.
4. **Pragmatic.** One end-to-end flow beats five half-flows. Scope is frozen by `0001` §3.11.
5. **Answer the question asked, directly.** Do not widen into options nobody asked for.
6. **Language.** Chat with the owner in Indonesian. Plans, UI copy, code and comments are English.
7. **No artifacts outside the repo** unless asked. Plans live in `docs/plans/`.
8. **No proxy, no custody.** Contracts are immutable; the router holds no funds.

## 2. Planning Mode Rules

1. **No code in Planning Mode.** No code edits until the plan that owns the change is approved.
2. **Version every plan edit, zero tolerance.** Every edit bumps the version and adds a changelog row naming the section and what changed. MINOR for content revisions; MAJOR only when the approach or scope invalidates the prior plan.
3. **English only.**
4. **Required sections:** Problem Statement, Definition of Done, Feature Description, Impacted Files, Code Shape (whenever code changes), UI/UX Changes, Flowchart, Verification Plan, Open Decisions.
5. **Header**, immediately followed by the changelog table (from `1.0` onward).
6. **Code Shape** shows the code after the change: Before/After for every modified function or type, **New** types and functions with full signatures and a one-line responsibility, the **Call flow**, and **Deleted** symbols. Anything not verified against library source or a running test is marked `UNVERIFIED`, and the Verification Plan names the test that resolves it.
7. **Reuse check** for every `[NEW]` item in Impacted Files: state what existing code was read and why it could not serve. Follow sibling file naming and layout.

## 3. Directory Boundaries

### 3.1 Smart Contract (`smart-contract/`, Foundry)

- Solidity `0.8.24`, `evm_version = "shanghai"`. Cancun opcodes do not exist on Aevum.
- Two contracts: `src/MerchantRegistry.sol` and `src/PhilaePayRouter.sol`. Mocks in `src/mocks/`; all tests in `test/`.
- **The router takes no custody.** Funds stay in the user's EOA; the router pulls under an allowance and a signed `Pay`.
- **The account is an EOA.** No ERC-4337, no bundler, no paymaster, no proxy, no deposit/withdraw.
- Session keys hold no funds. Sessions carry per-payment, daily and total caps, a category mask, a merchant allowlist (max 10), a pinned payout per merchant, and expiry.
- Receipt digest is computed on-chain with `abi.encode`; `decisionHash` is bound by the EIP-712 `Pay` signature and emitted, never inside the receipt digest.
- Comments: none, except a docblock listing parameter names. `// SPDX-License-Identifier` and section banners are allowed.
- Errors: one custom error per case, at file scope, carrying the offending values. No `require` with a string.
- Layout follows `solidity-style`: constants, structs, immutables and state, mappings with named keys, events, constructor, feature sections, internal functions last.
- `forge fmt` before every commit; `make audit` runs Slither + Solhint; no unresolved high or medium finding.
- Never edit `smart-contract/lib/**`.

### 3.2 Backend (`backend/`, Go)

- **Go only.** Layout exactly PulsarFi: `main.go` at the root calls `app.Run()`; code under `src/{app,config,http,service,repository,model,contracts,abi,logger}`; `migrations/`; `test/`. **No `cmd/`, no `internal/`.**
- Layer order: `http/handlers -> service -> repository`. Handlers parse and respond; services own the workflow; repositories are the only code that touches the database.
- Database: SQLite via GORM. Merchants, receipts, usage attestations, bills, decisions, account bindings.
- Merchant ids are `uint256` on-chain and `uint64` in Go; the chain client rejects values above `math.MaxUint64`.
- Money is `uint64` base units, never `float64` and never a decimal string in transport.
- The backend verifies every receipt and usage attestation with the merchant key **active at the signature block**, rebuilt from `MerchantRegistered` / `MerchantUpdated` events. Never the current key.
- The backend stores only `email ↔ address` for onboarding. It never receives, stores or derives a private key or seed phrase.
- No WebSocket. Poll over HTTPS; `eth_getLogs` is capped at 1,000 blocks, so chunk and store the deploy block.
- Test keys live in `backend/.env` only. They never reach the frontend and are never logged.

### 3.3 Frontend (`frontend/`, Next.js App Router + TypeScript + viem + Tailwind)

- Production code only in `app/`, `components/`, `hooks/`, `lib/`. Components never call `fetch`, `readContract` or `writeContract` directly: hook -> one named function per endpoint in `lib/`.
- Every write is pre-flight simulated with `simulateContract` before `writeContract`. Format the error before any wallet popup.
- **Tailwind is required.** Configure the theme from `docs/design/tokens.css`; use Tailwind utilities with those tokens. **Never use the Tailwind default palette, default radii, default shadows, or a component library's default look.**
- **Design is 1:1.** The source of truth is `docs/design/README.md`, `tokens.css`, `motion.css`, `prototype/Prototype.dc.html` and `screens/*.png`. Do not redesign, "improve", or invent a screen. If it is not in the prototype, ask.
- Four spaces, single quotes, semicolons, strict TypeScript. No `enum`, no `any`.
- Modular components are `const` and exported at the end; only route views use `export default function`.

### 3.4 Docs (`docs/plans/`, `docs/design/`)

- Plans are numbered and sequential: `0001-theme-and-scope.md`, `0002-contracts.md`, `0003-go-backend.md`, `0004-app-and-demo.md`. Each plan covers one partial.
- Every plan edit bumps the version and adds a changelog row.
- Design source (1:1): `docs/design/README.md`, `tokens.css`, `motion.css`, `prototype/Prototype.dc.html`, `screens/*.png`, `reference/ferrari-DESIGN.md`, `reference/ibm-DESIGN.md`. `docs/design/DESIGN.md` and `mercury-reference.md` are archived; do not use them.
- `docs/RECEIPT_SPEC.md` publishes Receipt.v1 and Usage.v1. `docs/THREAT_MODEL.md` and `docs/ONBOARDING.md` are required.

## 4. Design Rules (1:1)

- Fonts: IBM Plex Sans 300/400/600; IBM Plex Mono 400 only for addresses, hashes, session ids and seed word numbers. No other family or weight.
- Colours: only `tokens.css`. Red `#da291c` is for primary actions, the active tab icon, progress and the agent card. Red text `#ff6b5e` is for agent warnings. Green `#03904a` / `#5fd28f` only means verified or money in. Nothing else is coloured.
- Radii: 4 buttons/inputs/tags; 8 cards; 12 debit cards and sheet top; pill only dots, switches and the nav indicator. No shadows except the 1px inset rings in the prototype.
- Layout: 390×844; 22px side gutter; 48px buttons; 80px bottom nav. Eyebrows 12px/600/uppercase/.6px tracking/`#969696`.
- Copy: exact English strings from the prototype. Do not rewrite them.
- Icons: the four tab icons are inline SVG paths, stroke 1.8, round caps/joins, 22×22, viewBox 24. No icon library.
- Motion: `motion.css` only. One easing curve `cubic-bezier(.65,0,.35,1)`; everything off under `prefers-reduced-motion`.
- Acceptance: screenshot at 390×844, deviceScaleFactor 2, reduced motion; compare with `screens/<same name>.png`. Layout or style differences are bugs.

## 5. Chain and Product Rules

- **Aevum testnet only.** Chain `44005`, RPC `https://rpc-test.qday.info`, explorer `https://explorer-test.qday.info`.
- **tUSD8 only.** `0x456569838f1d43009A91ebA4263147Afd7233483`, 6 decimals. No other token, no native asset amounts in the product.
- **No account abstraction dependency.** No supported bundler/paymaster; budgets, limits, expiry and revocation live in the router.
- **No Permit2.** Use tUSD8 `permit` + allowance; no deposit/withdraw.
- **No WebSocket.** Poll over HTTPS. `eth_getLogs` max 1,000 blocks.
- **Legacy transactions** (type 0) are the network norm.
- **Post-quantum is for records, not the account.** Merchant receipts and usage attestations are ML-DSA-65; Aevum has no native PQ signing or precompile. The user account stays an EOA.
- **Usage is never inferred from payments.** "Not used since X" requires a verified usage attestation.
- **The agent asks before acting.** Stop is off-chain: decision record, mock merchant cancel, backend refuses future renewals. Only executor payments put `decisionHash` on-chain.
- **Autopay is per subscription.** New subscriptions default to off; on renews automatically, off waits for the owner.
- Mock merchants, usage attestations and the faucet are labelled as mock/test everywhere.
- No escrow, crowdfunding, betting, lending, netting/clearing, subscription resale, real card issuing or fiat off-ramp.
- Never claim the product is a bank, accounting software, credit bureau or legally enforceable netting.

## 6. Deadline Rules

- Submissions close `2026-12-11 08:00 UTC`.
- Demo Day `2026-12-15 06:00 UTC`; top 5 must attend live. A recording does not replace attendance.
- Feature freeze `2026-12-07`. Scope is frozen by `0001` §3.11. Anything outside it is refused, not squeezed in.
