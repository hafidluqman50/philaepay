# PhilaePay — stablecoin payments that you and your AI agent can actually read

| | |
|---|---|
| **Version** | 2.3 |
| **Status** | Approved |
| **Date Created** | 2026-11-30 |
| **Last Updated** | 2026-12-02 |

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-11-28 | Initial draft |
| 1.1 | 2026-11-30 | Review round 1: agent to P0; on-chain policy; facts re-sourced; MCC replaced by internal enum; name Philae |
| 1.2 | 2026-11-30 | Review round 2: analyzer + executor; innovation reframed; 0002 separate; PQ corrected; digest restored; unverified receipts; executor custody |
| 1.3 | 2026-11-30 | Review round 3: PulsarFi backend layout; no `cmd/` or `internal/` |
| 1.4 | 2026-11-30 | Workplanning paused at the owner's request |
| 1.5 | 2026-11-30 | Owner resumed; submitted for approval with `0002` |
| 1.6 | 2026-11-30 | PhilaePay, EOA + `PhilaePayRouter`, on-chain `abi.encode` digest, `decisionHash`, payment-only analyzer |
| 1.7 | 2026-11-30 | Onboarding final: BIP-39 + viem; password + KDF; 3-word confirmation; key material stays in the browser; EIP-712 only; legacy relayer; S-4 removed |
| 1.8 | 2026-11-30 | Contracts review: gasless session grant/revoke; `decisionHash` out of the receipt digest; allowlist and total cap; permit front-running; Slither + Solhint |
| 1.9 | 2026-12-02 | Usage attestations; agent asks then acts; schedule from 2 Dec; payout pinning; key-at-payment-block; Ferrari/IBM design; new demo; receipt spec |
| 2.0 | 2026-12-02 | FINAL: Stop off-chain; exact Usage.v1; canonical dataset; exact tokens; prototype routes and full lo-fi; 0002 v1.6. **Approved** |
| 2.1 | 2026-12-02 | Design handoff: `docs/design/` (prototype, screens, `tokens.css`, `motion.css`) is the 1:1 UI source; **Tailwind required** with those tokens; Bills "Next 7 days" 0.035; Receive and Receipt carry the bottom nav. Approved |
| 2.2 | 2026-12-02 | Review X1/X3: agent spent 0.085 (Lumen 0.050 + CloudBox 0.020 + News+ 0.015); you 0.275; Lumen recent −0.05; Orbit has no tag; demo profile Unlock; December data-driven statement; no app evidence page; faucet 24 h only. Approved |
| 2.3 | 2026-12-02 | Patch P1–P3/F13: top-ups 0.48 = balance 0.42; statement by block time; categories 0.15/0.10/0.06/0.05; demo-day dates; Unlock order fixed. Approved |

---

## 0. Review resolution (final)

| Item | Resolution |
|---|---|
| A1 Stop is off-chain | Stop = owner taps Stop → decision record (hash in app) → mock merchant cancel → backend refuses future renewals. No chain transaction. `decisionHash` reaches the chain only on executor payments. `TestExecutor_RefusesRenewalAfterStop` |
| A2 Usage.v1 | Exact type string in §5.2 and `RECEIPT_SPEC.md`; key at `issuedAt` is the key active at that timestamp, resolved from registry event block timestamps |
| A3 wording | §3.4 reads "reads verified receipts and verified usage attestations only" |
| A4 dataset | Canonical values in §6.5; used by UI, demo, seed fixtures and tests |
| A5 tokens | Exact Ferrari/IBM tokens in §6.1; no other fonts or colours |
| A6 routes | Exact routes in §6.2; Pay and Revoke are bottom sheets; bottom nav only on app routes |
| B prototype | §6.3–6.4 replace the old lo-fi with the prototype screens and motion spec. The prototype (canvas "PhilaePay", board "Clickable prototype") is the UI source of truth; where the plan and the prototype differ, the prototype wins |
| C contracts | `0002` v1.6: C-O-1 reworded, all three EIP-712 type strings, allowlist max 10, re-grant after expiry, `sessionMerchants`, revoke-by-signature trust note, A4 session in the deploy script |
| Approval | `0001` v2.0 and `0002` v1.6 are approved. Any later change is a short changelog entry only. `0003` and `0004` are written and approved before their code; `0004` references the prototype as the UI source of truth and copies §6 verbatim |

---

## 1. Problem Statement

A stablecoin transfer records an amount and two addresses. It does not record **economic intent**: who the merchant was, what category the purchase belongs to, what was bought. A bank statement says `Supermarket X — groceries`; a wallet says `sent 5 USDT to 0x8f3a…`. Without merchant and category data there is no real statement, no budget, and no spending analysis — only a list of hashes.

BCG, *Stablecoin Payments: The Truth Behind the Numbers* (Jan 2026), makes the same point: on-chain data does not explicitly encode economic intent, while off-chain transactions carry merchant category codes. The source is verified by review.

This build makes every payment carry a **merchant-signed receipt**. The human gets a bank-grade statement; the agent gets the same readable records plus a **usage attestation**, which is what lets it ask a useful question instead of guessing.

## 2. Definition of Done

1. `0001` and `0002` are approved before production code. Spikes S-1/S-2/S-6/S-7 are approved as throwaway code under `smart-contract/test/spike/` and `backend/test/spike/`.
2. Public repository with a README that states the registry and router addresses, backend and frontend URLs, and reproduction steps.
3. Both contracts are deployed on Aevum and the addresses are in the README.
4. **Email path**: sign in with email, generate a BIP-39 key in the browser with `viem/accounts`, confirm three words, set a password, pay a mock merchant.
5. **Wallet path**: connect an injected wallet, add Aevum if missing, pay a mock merchant.
6. One human payment and one executor payment run end to end, each with a merchant-signed receipt.
7. The analyzer produces two recommendations: **spending above income** (from receipts) and **one unused subscription** (from a verified usage attestation).
8. **Usage attestation is P0**: a mock merchant signs `Usage.v1`; the backend verifies it against the key active at `issuedAt`; the analyzer uses it only when verified.
9. **The agent asks before stopping**: "CloudBox renews in 2 days, not opened in 26 days. Stop it?" The stop itself is **off-chain**: decision record, mock cancel, backend refuses future renewals. No chain transaction.
10. **Autopay is per subscription**: on renews automatically; off waits for owner approval. The price-increase alert ends in a question, never an automatic stop.
11. The executor pays a scheduled bill with a session key that holds **no funds**; an over-cap payment is refused **by the router**; after `revokeSession` or `revokeSessionBySig` the next payment fails on-chain.
12. At least 14 real transactions are listed with explorer links, including one over-cap refusal, one revoked session, one tampered receipt and one unverified receipt.
13. `go test ./...`, `forge test` and the frontend build pass; `JUDGING.md`, the threat model, `ONBOARDING.md`, `RECEIPT_SPEC.md` and the gas table exist; the demo video exists; one team member attends Demo Day live.
14. `make audit` runs Slither and Solhint; no unresolved high or medium finding; every finding is triaged in `docs/AUDIT.md`.

## 3. Feature Description

### 3.1 One-liner and supporting lines

**PhilaePay — stablecoin payments that you and your AI agent can actually read.**

- Every payment carries a merchant-signed receipt, so your history reads like a mobile banking app, not a list of addresses.
- Your AI agent reads the same receipts and a signed usage attestation, so it can ask the right question and act only after you answer.
- Receipts are signed post-quantum, so the record stays trustworthy for as long as you keep it.

Name: Rosetta made hieroglyphs readable from orbit; Philae is the lander that goes down to the surface and reads the records up close. PhilaePay is the lander.

### 3.2 Why receipts are post-quantum, and the account is not

A receipt and a statement are long-lived financial records. If they are signed only with ECDSA, a future quantum computer can forge a signature over an old record and rewrite someone's financial history. That is the harvest-now-forge-later risk, and it applies to records far more than to one live transfer.

So the merchant signs each receipt and each usage attestation with **ML-DSA-65** (FIPS 204), and the public key hash is committed on-chain. The payment account stays an EOA because Aevum has **no native PQ signing and no PQ precompile**; contract-level ML-DSA verification works today but costs about 3.71M gas per check (reported by another entrant; reproduced in S-3). Verifying every payment on-chain at that cost is not viable; verifying the record off-chain is free, and one demo verification on-chain is a P2 option.

### 3.3 Facts, sources and status

| Fact | Value | Source type | Status |
|---|---|---|---|
| Aevum testnet chain id | `44005` | Starter kit; session command | `UNVERIFIED` until recorded in `EVIDENCE.md` |
| RPC | `https://rpc-test.qday.info` | Starter kit | Verified source |
| tUSD8 | `0x456569838f1d43009A91ebA4263147Afd7233483`, 6 decimals | Starter kit; session calls | `UNVERIFIED` until recorded |
| tUSD8 standard | Circle FiatToken v2.2: EIP-2612, EIP-3009, ERC-1271 signers | Starter kit; another entrant's recorded tx | Reported; reproduced in S-1 |
| ERC-4337 | Site lists agent wallets and session keys; starter kit says no supported bundler/paymaster; another entrant uses `bundler.qday.info` | Three sources disagree | `CONFLICTING`; not a dependency |
| Stablecoin paymaster | Site lists it in Phase 1.5; starter kit says none accepts tUSD8 | Two sources disagree | `CONFLICTING`; this build uses its own relayer |
| Native PQ / precompile | No native PQ signing; contract-level ML-DSA verification works at ~3.71M gas | QDay site; another entrant | Reported; S-3 reproduces the gas |
| PQC roadmap | Wiki: foundation 2026 H2, execution 2027 H1, hybrid 2027 H2. Site: hybrid in progress on testnet, native 2027 | QDay wiki and QDay site | `CONFLICTING`; resolve in Discord; not a dependency |
| BCG intent gap | On-chain data lacks economic intent; off-chain records MCC | BCG white paper, Jan 2026 | Verified by review |
| x402 facilitator on Aevum | Docs say live; no endpoint published | Docs | `UNVERIFIED` |
| WebSocket RPC | No WebSocket RPC; indexer polls over HTTPS | Another entrant's README; starter kit says HTTPS only | Reported; not a dependency |
| ERC-8004 registry | Not open; keep the mapping in your own contract | Starter kit docs | Verified source |
| Deadline / Demo Day | `2026-12-11 08:00 UTC` / `2026-12-15 06:00 UTC` | Official page | Verified |
| Transaction type | Legacy (type 0) | Starter kit; another entrant | Reported |
| Scoring | Innovation 20, UX 15, utility 15, safety 15, technical 15, demo 10, docs 10 | Official page | Verified |

### 3.4 Product rules

- One chain, one asset: Aevum and tUSD8. No fiat ramp, no card issuing.
- The account is an **EOA**. Funds never leave the user's wallet. `PhilaePayRouter` holds no funds; it pulls from the EOA under an allowance and a signed `Pay`.
- No ERC-4337, no bundler, no paymaster, no proxy, no custody.
- The executor holds a **session key with no funds**. It signs `Pay`; the router pulls from the account within caps.
- **Payout pinning (F1):** a session pins each merchant's payout at grant time. A later payout change needs a new grant; the router refuses the old session.
- The analyzer **reads verified receipts and verified usage attestations only**; never balances or investments, and never signs.
- Receipts and usage attestations are merchant-signed with ML-DSA-65. The registry commits `keccak256(publicKey)`; the full 1,952-byte key is served in `metadataURI`.
- **Key at payment time (F2):** the backend rebuilds the merchant key history from `MerchantRegistered`/`MerchantUpdated` and verifies against the key active at the signature's block, never the current key.
- The receipt digest is computed on-chain with `abi.encode`, domain-separated by a type tag and the router address, and covers the sale only; `decisionHash` is bound by the signer's `Pay` signature, not by the merchant.
- A session carries a merchant allowlist (max 10) and a lifetime total cap; a permissionless registry cannot be used to drain a stolen session.
- Smart-contract wallets are supported through `SignatureChecker`; one mock ERC-1271 owner is tested.
- Session payments require a non-zero `decisionHash`, so the agent's action is bound to a decision record.
- A payment without a matching merchant receipt is stored as **unverified**, never shown as verified.
- **Usage is never inferred from payments.** "Not used since X" requires a verified usage attestation; otherwise the analyzer says nothing about usage.
- The agent **asks before stopping**. Stop is off-chain; autopay is per subscription; off means the renewal waits for approval.
- Categories are an internal enum. No MCC is claimed.
- Onboarding never receives, stores or derives a private key or seed phrase. No Privy, no third-party key custody.
- Key material and the mnemonic never leave the browser: no logs, analytics, error reports or network requests may contain them.
- Users sign only EIP-712 (tUSD8 permit, `Pay`, session grants). The relayer submits all transactions as legacy (type 0).
- Demo merchants, the income issuer, usage attestations and the faucet are mock/test entities built by this project, labelled everywhere.
- No escrow, crowdfunding, betting, lending, netting, resale or shared subscriptions.

### 3.5 Categories

| Value | Category | Income? |
|---|---|---|
| 0 | `groceries` | no |
| 1 | `subscriptions` | no |
| 2 | `digital_goods` | no |
| 3 | `restaurants` | no |
| 4 | `utilities` | no |
| 5 | `income_salary` | yes |
| 6 | `income_transfer` | yes |
| 7 | `other` | no |

The registry stores a `uint32` category mask and a default category. Each receipt carries the actual category; the router refuses a category outside the merchant mask and the session mask; the statement uses the receipt category.

### 3.6 Agent roles

| Role | Priority | What it does | What it can touch |
|---|---|---|---|
| **Analyzer** | P0 | Reads verified receipts and verified usage attestations. Finds: price increase from two receipts of the same merchant; a renewal within 3 days where the last verified use is older than the last payment; spending above income. Returns questions with receipt/usage IDs | Nothing. Read-only |
| **Executor** | P0 | Pays a renewal when autopay is **on**. When autopay is off, it waits for approval. Executes a stop only after the owner taps Stop. **Stop is off-chain:** decision record, mock cancel, backend refuses future renewals. `decisionHash` reaches the chain only on executor payments | The session key and the router policy |
| **Reminders** | P1 | Stores "if I spend more than I earn, remind me in 3 days" and notifies the owner | Nothing |

The agent's output is a **question**, not an action: "CloudBox renews in 2 days, not opened in 26 days. Stop it?" The owner answers Stop or Keep. Only Stop triggers the stop flow. Approval and decline are both recorded.

### 3.7 Priority

| Priority | Feature |
|---|---|
| P0 | Contracts; payout pinning; email onboarding; wallet onboarding; demo faucet; merchant receipts; **usage attestations**; backend verification at the signature block; statement; human payment; analyzer questions; **executor stop after approval (off-chain)**; **price-increase alert**; **per-subscription autopay**; over-cap refusal by the router; revoke by signature; mobile UI; docs |
| P1 | Income labels; standing instructions and reminders; monthly comparison; browser demo wallet if email path slips |
| P2 | One on-chain receipt verification; MCP; card-ready roadmap line (not code) |

### 3.8 Demo script (3 minutes)

| Time | What happens | What the judges see |
|---|---|---|
| 0:00–0:20 | Problem | "A wallet says you sent 5 to an address. A bank statement says where and for what." |
| 0:20–0:40 | Fresh onboarding | A fresh browser profile runs email, seed, 3-word quiz, password, and ends at Ready |
| 0:40–0:55 | Demo profile | Restored once with the recovery phrase; Unlock screen, then Home; balance 0.42 |
| 0:55–1:10 | Receive | Faucet +0.10 appears as "No receipt" |
| 1:10–1:30 | Pay Pasar Segar | Sheet up, sign, receipt verified with the PQ badge; balance 0.38 |
| 1:30–1:50 | Bills | News+ price rise visible from receipts; CloudBox shows "not opened in 26 days" from a usage attestation |
| 1:50–2:10 | Agent asks | "CloudBox renews in 2 days. Stop it?" → Stop → decision recorded in the app (no chain tx) → mock merchant cancel |
| 2:10–2:25 | Renewal over cap | Executor renewal over the session cap → router reverts on-chain |
| 2:25–2:40 | Revoke | Revoke the agent card (gasless) → next executor payment fails on-chain |
| 2:40–3:00 | Proof | Explorer links and hashes in the submission README; no app evidence page |

### 3.9 Onboarding: non-custodial, two paths, one account

**Principle:** PhilaePay never receives, stores or derives a user's private key or seed phrase, in any form. No Privy; no third-party key custody.

#### 3.9.1 Email path (P0)

1. Sign in with email (magic link or OTP). Email is the account identity and the notification channel, **not a key**.
2. First sign-in on a device with no wallet: generate a **BIP-39 mnemonic and account in the browser** with `viem/accounts` (`generateMnemonic(english)`, `mnemonicToAccount`). No hand-written cryptography.
3. Show the seed phrase once; the user confirms **3 random words** before continuing.
4. Encrypt the key on-device with a user **password** (minimum length enforced; no 6-digit PIN) using PBKDF2 or Argon2 with iterations per current OWASP guidance (cited in `THREAT_MODEL.md`), AES-GCM via Web Crypto. Store only the ciphertext locally.
5. The server stores only `email ↔ wallet address` (public data).
6. New device: email sign-in shows balance, statement and analyzer output for the bound address (read-only). To pay, the user restores the key with the seed phrase once on that device.
7. Lost device + lost seed phrase = funds lost. Stated in the README and in onboarding.

#### 3.9.2 Wallet path (P0)

Connect an injected / EIP-6963 wallet. The app prompts adding Aevum (chain `44005`) with `wallet_addEthereumChain` if missing. Optionally bind an email for notifications.

#### 3.9.3 Both paths

Same address model, same `PhilaePayRouter` flow, same statement. The account is always an EOA; the router never holds funds.

#### 3.9.4 Demo faucet (testnet only)

New wallets hold no tUSD8. A "Get test tUSD8" button on `/receive` sends a small amount from the project wallet, rate-limited to once per address per 24 hours, so judges can try without Discord. There is no balance-based refusal. The demo seed must not claim the faucet within 24 hours before Demo Day. Gas is paid by the relayer.

#### 3.9.5 Spike S-6

Browser BIP-39 key generation + password/KDF encrypted local storage + permit + EIP-712 `Pay` signed by that key, accepted by the router on testnet.

#### 3.9.6 Threat model additions

- Key in browser storage: protected by password + KDF; weaker than a hardware/extension wallet; acceptable for testnet and stated in the README.
- XSS on the app origin can read the ciphertext and phish the password: strict CSP, no third-party scripts on signing pages.
- Offline brute force of a stolen ciphertext: bounded by password length and KDF cost; parameters in `THREAT_MODEL.md`.
- Server stores `email ↔ address`: links identity to an on-chain address; disclosed in the README.
- Allowance to the router: the router can pull up to the allowance; it has no function other than `pay`/`payWithPermit`, and the owner can revoke by setting the allowance to zero.
- Usage attestation is mock in the demo: a real merchant could lie. The backend verifies the signature and the key at `issuedAt`; it does not verify the truth of `lastUsedAt`.
- A stolen executor key can still pay a stopped merchant until revoke. The stop is off-chain; only revoke is on-chain. The owner can re-grant without that merchant.

#### 3.9.7 Rules

- Key material and the mnemonic never leave the browser: no logs, analytics, error reports or network requests may contain them.
- Users only sign EIP-712 (tUSD8 permit, `Pay`, session grants). The relayer submits every transaction as legacy (type 0), matching Aevum tooling.
- Session grants and revocations are EIP-712 and relayed, so a user with no tQDAY can create and revoke a session.
- Lost device + lost seed phrase = funds lost. Stated in onboarding and the README.

### 3.10 Innovation and safety, separated

| Criterion | Points | Claim |
|---|---|---|
| **Innovation** | 20 | 1. Readable payments: merchant-signed ML-DSA receipts bound to the transfer by an on-chain `abi.encode` digest. 2. An agent that can manage money because it can read it: receipts plus usage attestations, questions instead of guesses, `decisionHash` binding the action to the owner's answer |
| Safety | 15 | The router: owner and session keys, per-payment/daily/total caps, category masks, merchant allowlist, **payout pinning**, expiry, gasless revoke, nonce replay protection, merchant key registry, non-custodial allowance |
| UX | 15 | Mobile banking surface, email onboarding without an extension, statement, bills and receipt detail |
| Utility | 15 | Real statement, agent questions, merchant and executor commerce |
| Technical | 15 | Go layering, contract tests, shared `abi.encode` digest vector and EIP-712 type strings, key-at-block verification, Slither + Solhint |
| Demo | 10 | Onboarding, human payment, usage attestation, agent question, stop, executor renewal, refusal, revoke, all with hashes |
| Docs | 10 | README, `JUDGING.md`, threat model, onboarding, receipt spec, gas table |

The policy account is the most crowded pattern in this challenge — Ratchet, Aevum Flow, AegisPay, Paddy and MandatePay all ship caps, expiry and revoke (reported by review; not independently opened). PhilaePay's router is claimed as safety, never as innovation.

### 3.11 Non-goals

- No post-quantum account, no PQ verifier for every payment.
- No ERC-4337, bundler or paymaster.
- No real card issuing, fiat off-ramp or bank partnership. The physical card is a roadmap tile, not a feature.
- No Privy or any third-party key custody.
- No real merchant integration; mock merchants, usage attestations and the faucet are labelled.
- No escrow, lending or multi-chain.
- No feature added after 7 December.

### 3.12 Roadmap line (pitch only)

"PhilaePay is card-ready by design: a card partner becomes another spender with a spending limit on the user's wallet, and card transactions arrive with merchant data for the statement." One line in the roadmap slide; the physical card tile is marked "Roadmap, not in demo".

### 3.13 Plan set and gates

| Plan | Content | Gate |
|---|---|---|
| `0001-theme-and-scope.md` | This plan | **Approved** |
| `0002-contracts.md` | Registry, router, digest, policy, payout pinning, tests, deploy, audit | **Approved** |
| `0003-go-backend.md` | Layers, endpoints, SQLite, chain client, ML-DSA, key-at-block, onboarding, bills, usage, decisions | **Approved** |
| `0004-app-and-demo.md` | Screens, keystore, hooks, design, deployment, evidence, video | **Approved**; §6 is copied from this plan, and `docs/design/prototype/Prototype.dc.html` wins on any difference |

## 4. Impacted Files

```text
philaepay/
├── AGENTS.md                              [REUSE] rules, edited
├── README.md                              [REPLACE]
├── JUDGING.md                             [NEW]
├── docs/
│   ├── plans/0001-theme-and-scope.md      [REPLACE] this plan
│   ├── plans/0002-contracts.md            [APPROVED]
│   ├── plans/0003-go-backend.md           [NEW]
│   ├── plans/0004-app-and-demo.md         [NEW]
│   ├── THREAT_MODEL.md                    [NEW]
│   ├── ONBOARDING.md                      [NEW]
│   ├── RECEIPT_SPEC.md                    [NEW] Receipt.v1 and Usage.v1
│   ├── EVIDENCE.md                        [NEW] generated
│   └── design/
│       ├── README.md                      [NEW] 1:1 rulebook
│       ├── tokens.css                     [NEW] only allowed values
│       ├── motion.css                     [NEW] only allowed motion
│       ├── prototype/Prototype.dc.html    [NEW] UI source
│       ├── screens/                       [NEW] 24 reference screens
│       └── reference/{ferrari-DESIGN.md,ibm-DESIGN.md} [NEW]
├── smart-contract/
│   ├── foundry.toml                       [REUSE]
│   ├── src/MerchantRegistry.sol           [NEW]
│   ├── src/PhilaePayRouter.sol            [NEW]
│   ├── test/                              [NEW] includes spike/S1RouterPay.t.sol
│   ├── slither.config.json                [NEW]
│   ├── .solhint.json                      [NEW]
│   └── script/Deploy.s.sol                [NEW]
├── backend/
│   ├── go.mod
│   ├── main.go                            [NEW] calls app.Run()
│   ├── Dockerfile                         [NEW]
│   ├── migrations/                        [NEW]
│   ├── test/                              [NEW] all Go tests, including spike/ and mock/
│   ├── logs/                              [NEW] gitignored
│   └── src/
│       ├── app/                           [NEW] app.go, bootstrap.go
│       ├── config/                        [NEW]
│       ├── http/
│       │   ├── handlers/                  [NEW]
│       │   ├── middleware/                [NEW]
│       │   ├── request/                   [NEW]
│       │   ├── response/                  [NEW]
│       │   └── routes/                    [NEW]
│       ├── service/                       [NEW] checkout, statement, analyzer, executor, merchant, onboarding, bills, usage, decisions; external (ML-DSA, email); index.go registry
│       ├── repository/                    [NEW] receipt, merchant, usage, bill, decision, account binding; index.go registry
│       ├── model/                         [NEW]
│       ├── contracts/                     [NEW] Aevum clients
│       ├── abi/                           [NEW]
│       └── logger/                        [NEW]
└── frontend/
    ├── app/{welcome,onboarding,page,receive,bills,statement,receipts/[digest],agent}/
    ├── components/  hooks/  lib/
    │   └── keystore.ts, email.ts, router.ts, api.ts
    └── __tests__/
```

### Reuse check

| Item | Read | Why it cannot serve |
|---|---|---|
| `AGENTS.md` | Current rules | Written for clearing; new product rules |
| `foundry.toml` | Current file | Chain, solc and EVM version unchanged |
| `docs/design/DESIGN.md` | Kliring design | Different product and design sources |
| Kliring plans | Read | Abandoned by the owner |
| Express backend note | `backend/README.md` | Wrong stack; Go required |
| No code | — | No application code in the repository |

## 5. Code Shape

Contract detail is owned by `0002`. This section fixes the digests, the interfaces the backend depends on, and the Go and frontend shapes.

### 5.1 Receipt digest, on-chain `abi.encode`

```solidity
bytes32 constant RECEIPT_TYPEHASH = keccak256(
    "PhilaePay.Receipt.v1(uint256 chainId,address router,uint256 merchantId,address account,address to,uint256 amount,uint8 category,bytes32 itemsHash,uint64 issuedAt)"
);

keccak256(abi.encode(
    RECEIPT_TYPEHASH,
    block.chainid,
    address(this),
    merchantId,
    account,
    payout,
    amount,
    category,
    itemsHash,
    issuedAt
))
```

- The merchant signs this digest with ML-DSA-65; it describes the sale only.
- `decisionHash` is excluded from the receipt digest; it is bound by the signer's `Pay` signature and emitted in `ReceiptPaid`.
- The type tag and the router address prevent replay on another deployment or protocol.
- The router recomputes it from `Pay` and requires `payment.receiptDigest == receiptDigestFor(payment)`.
- The backend computes the same `abi.encode` in Go and checks it against the event, the transaction and the merchant signature.

### 5.2 Usage attestation

```text
PhilaePay.Usage.v1(uint256 chainId,address router,uint256 merchantId,address account,uint64 lastUsedAt,uint64 issuedAt)
```

- Signed digest = `keccak256(abi.encode(USAGE_TYPEHASH, chainId, router, merchantId, account, lastUsedAt, issuedAt))`, signed with ML-DSA-65.
- The backend verifies against the merchant key **active at the timestamp `issuedAt`**, resolved from registry event block timestamps (F2). Never the current key.
- Mock merchants serve it at `GET /merchants/{id}/usage`, labelled as mock.
- The analyzer uses `lastUsedAt` only from a verified attestation; otherwise it makes no usage claim.
- Attestations older than 7 days are ignored for the "not used since" question.

### 5.3 Router interfaces the backend depends on

```solidity
function merchantOf(uint256 merchantId) external view returns (Merchant memory);
function sessions(address account, address key) external view returns (Session memory);
function usedNonce(address signer, uint256 nonce) external view returns (bool);
function pay(Pay calldata payment, bytes calldata signature) external;
function payWithPermit(Pay calldata payment, bytes calldata signature, Permit calldata permit) external;
function receiptDigestFor(Pay calldata payment) external view returns (bytes32);
function setSession(address key, bytes32 agentId, uint128 perPaymentCap, uint128 dailyCap, uint128 totalCap, uint32 categoryMask, uint64 expiresAt, uint256[] calldata merchantIds) external;
function setSessionBySig(SessionGrant calldata grant, uint256[] calldata merchantIds, bytes calldata signature) external;
function revokeSession(address key) external;
function revokeSessionBySig(SessionRevoke calldata revoke, bytes calldata signature) external;
function sessionMerchant(address account, address key, uint256 merchantId) external view returns (bool);
function sessionPayout(address account, address key, uint256 merchantId) external view returns (address);
function sessionMerchants(address account, address key) external view returns (uint256[] memory);
function usedSessionNonce(address account, uint256 nonce) external view returns (bool);
```

### 5.4 Go packages

```go
// src/service/checkout
func (service *Service) CreateIntent(ctx context.Context, input CreateIntentInput) (Intent, error)
func (service *Service) SubmitPayment(ctx context.Context, input SubmitPaymentInput) (Receipt, error)
func (service *Service) VerifyPayment(ctx context.Context, txHash common.Hash, receipt Receipt) error

// src/service/statement
func (service *Service) Monthly(ctx context.Context, account common.Address, month time.Month, year int) (Statement, error)

// src/service/analyzer
func (service *Service) Analyze(ctx context.Context, account common.Address, period Period) (Analysis, error)

// src/service/executor
func (service *Service) PayBill(ctx context.Context, input PayBillInput) (Receipt, error)
func (service *Service) StopSubscription(ctx context.Context, input StopSubscriptionInput) error

// src/service/merchant
func (service *Service) Register(ctx context.Context, input RegisterMerchantInput) (uint64, error)

// src/service/usage
func (service *Service) Get(ctx context.Context, merchantID uint64, account common.Address) (Usage, error)
func (service *Service) Verify(ctx context.Context, usage Usage) error

// src/service/bills
func (service *Service) List(ctx context.Context, account common.Address) ([]Bill, error)
func (service *Service) SetAutopay(ctx context.Context, input SetAutopayInput) error

// src/service/decisions
func (service *Service) Decide(ctx context.Context, input DecisionInput) (Decision, error)

// src/service/onboarding
func (service *Service) RequestEmailCode(ctx context.Context, email string) error
func (service *Service) VerifyEmailCode(ctx context.Context, email string, code string) (Session, error)
func (service *Service) BindAddress(ctx context.Context, email string, address common.Address) error
func (service *Service) ClaimFaucet(ctx context.Context, address common.Address) error

// src/service/reminder (P1)
func (service *Service) Schedule(ctx context.Context, input ReminderInput) (Reminder, error)
```

- Analyzer is read-only: price increase only from two receipts of the same merchant; unused subscription only from a verified usage attestation; spend above income only from receipts.
- It returns **questions**, not actions: `{question, receiptIds, usageId, actions: ["stop", "keep"]}`.
- The executor acts only on an approved decision. Autopay on bypasses the question for renewals; autopay off waits. Stop is off-chain.
- Onboarding stores only `email ↔ address`; it never stores a key or seed. The browser keystore is the only place a key exists.
- Merchant ids are `uint256` on-chain and `uint64` in Go; the chain client rejects values above `math.MaxUint64`.
- Money is `uint64` base units, never `float64`.
- Layout follows PulsarFi: `main.go` calls `app.Run()`; handlers in `src/http/handlers`, routes in `src/http/routes`; services in `src/service/<domain>` with a registry in `src/service/index.go`; the ML-DSA and email clients live in `src/service/external`; repositories in `src/repository` with a registry and GORM `DB *gorm.DB`; models in `src/model`. No `cmd/`, no `internal/`.

### 5.5 Endpoints

| Method | Path | Service |
|---|---|---|
| `POST` | `/onboarding/email/code` | `OnboardingService.RequestEmailCode` |
| `POST` | `/onboarding/email/verify` | `OnboardingService.VerifyEmailCode` |
| `POST` | `/onboarding/bind` | `OnboardingService.BindAddress` |
| `POST` | `/onboarding/faucet` | `OnboardingService.ClaimFaucet` |
| `POST` | `/merchants` | `MerchantService.Register` |
| `GET` | `/merchants/{id}` | `MerchantService.Get` |
| `GET` | `/merchants/{id}/usage` | `UsageService.Get` (mock, signed) |
| `POST` | `/checkout/intent` | `CheckoutService.CreateIntent` |
| `POST` | `/checkout/submit` | `CheckoutService.SubmitPayment` |
| `GET` | `/statement?month=YYYY-MM` | `StatementService.Monthly` |
| `GET` | `/receipts/{digest}` | `ReceiptService.Get` |
| `POST` | `/receipts/{digest}/verify` | `ReceiptService.Verify` |
| `GET` | `/bills` | `BillsService.List` |
| `POST` | `/bills/{id}/autopay` | `BillsService.SetAutopay` |
| `POST` | `/analyzer/run` | `AnalyzerService.Analyze` |
| `POST` | `/executor/pay` | `ExecutorService.PayBill` |
| `POST` | `/executor/stop` | `ExecutorService.StopSubscription` |
| `POST` | `/agent/decisions/{id}` | `DecisionService.Decide` |
| `POST` | `/reminders` | `ReminderService.Schedule` (P1) |

### 5.6 Frontend routes

`/welcome` · `/onboarding/email` · `/onboarding/code` · `/onboarding/seed` · `/onboarding/quiz` · `/onboarding/password` · `/onboarding/wallet` · `/onboarding/ready` · `/unlock` · `/` · `/receive` · `/bills` · `/statement` · `/receipts/[digest]` · `/agent`.

Pay and Revoke are bottom sheets, not routes. Bottom nav only on app routes: Home, Bills, Statement, Agent, Receive, Receipt; active = sliding pill + red icon.

### 5.7 Key custody

| Key | Holder | Funds | Bound | Revoke |
|---|---|---|---|---|
| Email-path owner key | Browser keystore, password + KDF encrypted | Owner EOA | Full account | Seed restore on a new device |
| Wallet-path owner key | Injected wallet | Owner EOA | Full account | Wallet |
| Executor session key | Backend hot key | **None** | Per-payment/daily/total caps, categories, allowlist, pinned payout, expiry; cannot withdraw | `revokeSession` or `revokeSessionBySig` on-chain; any funded address can submit |
| Analyzer | None | None | Read-only | n/a |
| Email ↔ address | Backend database | None | Public mapping | Disclosed in README |

### 5.8 UNVERIFIED

| Claim | Why | Resolved by |
|---|---|---|
| Router allowance + `transferFrom` works from the EOA | Not built | S-1 |
| Session grant/revoke by signature works on Aevum | Not built | S-1 |
| tUSD8 `permit` works on Aevum | Reported, not tested | S-1 |
| Browser key + password/KDF storage + permit + `Pay` works | Not built | S-6 |
| Usage attestation verifies at `issuedAt` block | Not built | S-7 |
| QDay PQC SDK builds with liboqs in the deploy image | CGO risk | S-2 |
| On-chain ML-DSA verification gas | Reported ~3.71M | S-3 |
| EIP-3009 nonce binding for income | Not tested | S-5, P1 |
| AA/paymaster status | Sources conflict | Discord; not a dependency |

## 6. UI/UX Changes

**The design handoff in `docs/design/` is the UI source of truth: `README.md`, `tokens.css`, `motion.css`, `prototype/Prototype.dc.html`, and `screens/*.png`. Where this section and the prototype differ, the prototype wins.** `0004` copies this section verbatim, references the prototype, and implements it 1:1. **Tailwind is required**, configured from `tokens.css`; no Tailwind default palette, no component library defaults.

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
sequenceDiagram
  participant U as User
  participant F as Frontend
  participant B as Backend
  participant R as PhilaePayRouter
  participant M as Merchant
  participant X as Analyzer
  participant E as Executor

  U->>F: email + code
  F->>F: BIP-39 key, seed confirm, password
  F->>B: bind email <-> address
  F->>R: setSessionBySig(executor, allowlist, payout pinned)
  F->>R: payWithPermit(Pay, signature, permit)
  R->>M: safeTransferFrom(owner, pinned payout, amount)
  R-->>F: ReceiptPaid(digest)
  F->>B: submit receipt

  M->>B: Usage.v1 attestation (mock)
  B->>B: verify with key at issuedAt
  X->>B: receipts + usage
  X-->>U: "CloudBox renews in 2 days. Stop it?"

  Note over U,B: Stop is off-chain
  U->>B: Stop
  B->>B: decision record (hash in app)
  B->>M: mock cancel endpoint
  B->>B: refuse future renewals for this merchant

  Note over E,R: Renewal is on-chain
  E->>R: pay(renewal, decisionHash)
  R->>M: transfer or revert
```

## 8. Verification Plan

### 8.1 Spikes (day 1, throwaway)

| Spike | Question | Pass | Fallback |
|---|---|---|---|
| S-1 | Router `pay`/`payWithPermit` moves tUSD8 from the EOA and emits the digest | One testnet payment | ERC-1271 pre-approval; approve + transferFrom |
| S-2 | QDay PQC SDK builds, signs, verifies | Local and deploy-image sign/verify | Pure-Go ML-DSA |
| S-3 | One on-chain receipt verification is affordable | One verifier call | Off-chain only |
| S-6 | Browser key + password/KDF storage + permit + `Pay` accepted by the router | One testnet payment | Wallet path only for P0; email path P1 |
| S-7 | Usage.v1 signed by a mock merchant verifies at `issuedAt` block | One attestation accepted, one stale key rejected | Usage moves to P1; analyzer makes no usage claim |

S-4 removed: Aevum has no WebSocket RPC (reported by another entrant); the indexer polls over HTTPS.

### 8.2 Invariants

Contract invariants C-1…C-25 are owned by `0002` §8.1. The backend, onboarding and design add:

| Invariant | Test |
|---|---|
| A receipt is stored only when the digest and every field match the event | `TestCheckoutService_RejectsMismatch` |
| A tampered receipt fails ML-DSA verification | `TestSigner_RejectsTamperedDigest` |
| A receipt and usage attestation verify with the merchant key at that block, not the current key | `TestCheckoutService_VerifiesWithKeyAtPaymentBlock`, `TestUsageService_VerifiesWithKeyAtIssuedAt` |
| A merchant key hash must match the registry | `TestCheckoutService_RejectsUnknownMerchantKey` |
| A duplicate digest cannot be stored | `TestReceiptRepository_RejectsDuplicateDigest` |
| A payment without a matching receipt is stored as unverified | `TestStatement_MarksUnverifiedDigest` |
| The analyzer makes no usage claim without an attestation | `TestAnalyzer_NoUsageClaimWithoutAttestation` |
| A price increase needs two receipts of the same merchant | `TestAnalyzer_PriceIncreaseNeedsTwoReceipts` |
| The analyzer asks; it never stops on its own | `TestAnalyzer_ReturnsQuestionOnly` |
| The executor stops only after owner approval | `TestExecutor_StopsOnlyAfterOwnerApproval` |
| The executor refuses a renewal after a stop | `TestExecutor_RefusesRenewalAfterStop` |
| Autopay off makes a renewal wait for approval | `TestExecutor_AutopayOffWaits` |
| A session pins the merchant payout at grant | `TestRouter_PayoutPinnedAtGrant` |
| The executor has no withdraw path | `TestExecutor_NoWithdrawPath` |
| A session cannot pay a merchant outside its allowlist | `TestRouter_RejectsMerchantNotInSession` |
| A session cannot exceed its total cap | `TestRouter_RejectsAboveTotalCap` |
| A session rejects more than 10 merchants | `TestRouter_RejectsTooManyMerchants` |
| An expired session can be re-granted | `TestRouter_RegrantAfterExpiry` |
| `sessionMerchants` returns the granted list | `TestRouter_SessionMerchantsView` |
| Session grant and revoke work by signature without gas | `TestRouter_SetSessionBySig`, `TestRouter_RevokeSessionBySig` |
| A front-run permit does not block `payWithPermit` | `TestRouter_PayWithPermitFrontRun` |
| Only `pay`/`payWithPermit` move tokens | `TestRouter_OnlyPayMovesTokens` |
| An ERC-1271 owner wallet can pay | `TestRouter_OwnerSmartWallet1271` |
| The server never stores a private key or seed | `TestOnboarding_NoKeyMaterial` |
| No key material appears in logs, analytics or error reports | `TestOnboarding_NoKeyMaterialInLogs` |
| A short password is rejected (minimum length) | `TestOnboarding_RejectsShortPassword` |
| Three random words must be confirmed before the wallet is usable | `TestOnboarding_RequiresThreeWordConfirmation` |
| A new device is read-only without the seed | `TestOnboarding_ReadOnlyDevice` |
| The relayer submits legacy (type 0) transactions | `TestRelayer_SendsLegacyTransactions` |
| The faucet is rate-limited per address | `TestFaucet_RateLimit` |
| One dataset is used across UI, demo and seed | `TestFixtures_ConsistentDataset` |
| Money never uses `float64` | `go vet` and repository review |

### 8.3 Submission checks

- Registry and router addresses, backend and frontend URLs, at least 14 transaction hashes.
- `JUDGING.md` maps every criterion to a file or a transaction.
- Threat model: stolen session key, backend compromise, forged digest, replay, merchant impersonation, payout change after grant, stale merchant key, prompt injection into the analyzer, browser key storage, email↔address mapping, allowance risk, mock usage attestation lying, **stop is off-chain so a stolen executor key can still pay a stopped merchant until revoke**.
- Gas table: `pay`, `payWithPermit`, `setSession`, `setSessionBySig`, `revokeSession`, `revokeSessionBySig`, registry `register`.
- `docs/AUDIT.md` records every Slither and Solhint finding with a verdict; no high or medium finding unresolved.
- `ONBOARDING.md` states the password + KDF, the 3-word confirmation, the email↔address mapping, and the lost-seed consequence.
- `RECEIPT_SPEC.md` publishes Receipt.v1 and Usage.v1 for other wallets and merchants.
- `docs/design/DESIGN.md` is derived from `ferrari-DESIGN.md` and `ibm-DESIGN.md`; no other fonts or colours.
- `0004` references the prototype as the UI source of truth and copies §6 verbatim.
- Demo rehearsed; Demo Day attendance confirmed.

### 8.4 Schedule (from 2 Dec, 11 days)

State on 2 Dec: **no production code; only plans and the repo skeleton.**

| Date | Work |
|---|---|
| 2 Dec | Spikes S-1/S-2/S-6/S-7 |
| 3 Dec | Contracts and tests; deploy registry and router |
| 4 Dec | Go skeleton; email onboarding; usage endpoint |
| 5 Dec | Browser keystore; human payment end to end; receipt verification |
| 6 Dec | Statement; bills; analyzer questions; decision flow; executor stop (off-chain) |
| 7 Dec | Wallet path; faucet; autopay; price alert; P1 income/reminders; **feature freeze**; audit |
| 8 Dec | Evidence, README, `JUDGING.md`, threat model, onboarding, receipt spec, design docs, gas table |
| 9 Dec | Demo video |
| 10 Dec | Buffer; submit |
| 11 Dec 08:00 UTC | **Deadline** |
| 15 Dec | Demo Day, live |

If the spikes slip past 3 Dec: the email path moves to P1 and the wallet path ships first; standing instructions and reminders move to P1. The P0 floor is contracts with payout pinning, wallet onboarding, human payment, receipts, mock usage attestation, statement, analyzer questions with no usage claim without an attestation, executor stop after approval, autopay, and revoke by signature.

### 8.5 Risks

| Risk | Control |
|---|---|
| Schedule after the restart | §8.4 is the plan; P0 floor stated; feature freeze 7 Dec |
| Onboarding scope | S-6 on day 1; if it fails, wallet path first and email path P1 |
| Email provider fails | Provider decision O-13; dev OTP fallback |
| Browser key weaker than a wallet | Password + KDF; strict CSP; explicit warning; testnet only |
| XSS on the signing origin | Strict CSP, no third-party scripts, no analytics on signing pages |
| Offline brute force | Password minimum length and OWASP KDF parameters in `THREAT_MODEL.md` |
| Payout change after grant | Session pins payout; a change needs a new grant |
| Merchant key rotated or compromised | Verify with the key at the signature block, never the current key |
| Mock usage attestation lies | Labelled mock; signature verified; `lastUsedAt` truth not verified |
| Stop is off-chain | Decision record + mock cancel + backend refusal; a stolen executor key can still pay until revoke; owner can re-grant without the merchant |
| Allowance risk | Router has only `pay`/`payWithPermit`; owner can revoke; documented |
| Contract bug | C-1…C-25 tests; Slither + Solhint; testnet rehearsal before UI |
| Backend session key stolen | No funds; caps, total cap, allowlist, pinned payout; gasless revoke by any funded address |
| Unsigned digest stored as verified | Database status `unverified`; UI distinction; test |
| CGO/liboqs blocks deployment | S-2 day 1; pure-Go fallback |
| Scope too wide | Feature freeze 7 Dec; P2 only if P1 green |

## 9. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| O-1 | Name | repo, UI | `PhilaePay` confirmed |
| O-2 | Owner key management | `0004` | Email path: browser keystore; wallet path: injected |
| O-3 | Database | `0003` | SQLite via GORM in the Go binary, PulsarFi pattern |
| O-4 | Router route | `0002` | **Closed: allowance + `Pay` confirmed; owner signatures accept ERC-1271 via `SignatureChecker`** |
| O-5 | ML-DSA implementation | `0003` | QDay SDK; pure-Go fallback |
| O-6 | Analyzer | `0003` | Rule-based, questions only |
| O-7 | On-chain receipt verification | `0002` | Include one if S-3 passes |
| O-8 | Mock merchant | `0003` | Seeded keys under `backend/test/mock/` |
| O-9 | Hosting | `0004` | One Docker image |
| O-10 | Registry shape | `0002` | Simple mapping; ERC-721 P2 |
| O-11 | Executor key custody | `0003` | Backend hot key, no funds, revocable |
| O-12 | Income issuers | `0002` | Same registry, income categories |
| O-13 | Email provider | `0003` | Resend or SES; dev OTP fallback |
| O-14 | Faucet amount and rate | `0003` | Small amount, once per address, relayer pays gas |
| O-15 | Password policy and KDF | `0004` | Min 12 chars; PBKDF2 or Argon2 per OWASP; AES-GCM; device-only |
| O-16 | Card-ready roadmap wording | `0004` | One line, pitch only; physical card tile "Roadmap" |
| O-17 | Autopay default | `0004` | **Off: ask first** (seeded values in §6.5) |
| O-18 | Usage attestation freshness | `0003` | Ignore attestations older than 7 days |
| O-19 | Design source commit | `0004` | `ferrari-DESIGN.md` and `ibm-DESIGN.md` committed; `DESIGN.md` derived |
