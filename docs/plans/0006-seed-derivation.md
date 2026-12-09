# PhilaePay — Seed Derivation (BIP39 standard mode + frozen legacy mode)

| | |
|---|---|
| **Version** | 1.3 |
| **Status** | Draft for review |
| **Date Created** | 2026-12-08 |
| **Last Updated** | 2026-12-08 |

| Version | Date | Change |
|---|---|---|
| 1.3 | 2026-12-08 | Review fix. `discoverModes` gains an injectable `specs` parameter, because Definition of Done §9 and §3.5 require a test with a synthetic third mode and the previous signature gave no way to inject one — `DERIVATIONS` is a module constant. §1.2, DoD §3, §8 step 6 and D-2 also record the owner's decision that the `0x194e…` account is not preserved. |
| 1.2 | 2026-12-08 | Third-party adoption made a hard requirement (owner: "kalau MetaMask adopsi, kita harus bisa"). §3.1 frames modes as a registry rather than a two-way branch and explains why the standard mode must consume the BIP39 seed. §3.4 becomes discovery over every registered mode, showing all accounts with evidence instead of only resolving an ambiguity. New §3.5 states the adoption requirement and its bound; old §3.5 and §3.6 renumber to §3.6 and §3.7. §5.2 introduces `DerivationId`/`DerivationSpec`/`DERIVATIONS`, and §5.3 renames `detectMode` to `discoverModes` with a `DiscoveryResult`. §2 adds the registry-extension test. D-1 updated, D-1b added, D-6 reworded. |
| 1.1 | 2026-12-08 | Owner review corrections. §1.1: runtime code is 1,773 bytes (3,548 `eth_getCode` characters including `0x`), replacing the incorrect 1,774 / 3,547 that was marked VERIFIED without being counted. §4.1: `scripts/derive.mjs` no longer claims to work from a checkout with no install; it depends on the frontend dependencies and says so. §1.4 and §9: the `2026-12-07` feature freeze is removed as a gate and D-8 is dropped, since the owner struck the freeze; the former D-9 is renumbered D-8. |
| 1.0 | 2026-12-08 | Initial draft for review. Two derivation modes: `legacy` frozen bit-for-bit for the account that already holds funds, `bip39` as the standard mode built on the BIP39 PBKDF2 seed with an explicit domain string. Records the verified current derivation, auto-detection by on-chain code and `PK_HASH()`, vault recording with backfill, `docs/derivation.md`, `scripts/derive.mjs`, tests, and the open decisions. |

---

## 1. Problem Statement

A 24-word phrase today produces an account that **cannot be reproduced anywhere except this app**, and that silently drops the BIP39 passphrase. That is a promise the product makes in onboarding ("your recovery phrase") and does not keep.

### 1.1 What the code does today (verified by reading the files on this branch)

| Step | Code | Verified |
|---|---|---|
| Phrase → entropy | `mnemonicToEntropy(phrase, english)` on `words.join(' ').trim().toLowerCase()` | `frontend/lib/account.ts:53-61` |
| Entropy → 32-byte ML-DSA seed | `hkdf(sha256, entropy, emptySalt, UTF8(info), 32)` where `info` is `philaepay/mldsa65/v1` for index 0 and `philaepay/mldsa65/v1:<index>` otherwise | `frontend/lib/mldsa.ts:14,21-26` |
| Seed → keypair | `ml_dsa65.keygen(seed32)` (FIPS 204, deterministic) | `frontend/lib/mldsa.ts:25`; `ml_dsa65.lengths.seed === 32` read from `@noble/post-quantum@0.7.1` |
| Public key → `pkHash` | `keccak256(publicKey)` | `frontend/lib/mldsa.ts:28-30` |
| Account salt | `keccak256(UTF8('philaepay/salt/v1:' + phrase + '#' + index))` | `frontend/lib/account.ts:56,63-65` |
| Address | `PhilaeAccountFactory.accountAddress(pkHash, salt)`, factory `0x734AcC20625451CA48b4D32ad08ff5aD2C85b049` | `frontend/lib/account.ts:7,67-74`; `smart-contract/src/accounts/PhilaeAccountFactory.sol:41-59` |

Three consequences:

1. **The BIP39 passphrase is ignored.** `mnemonicToEntropy` strips the phrase down to entropy, so two users with the same 24 words and different passphrases get the same account. A user who set a passphrase in another wallet expects a different account; they get the same one, and a user who relies on the passphrase for separation gets none.
2. **No standard scheme is followed.** The IKM is raw entropy, not the PBKDF2 seed every BIP39 consumer derives. Nothing outside this repository can reproduce these addresses.
3. **The scheme is unversioned in storage.** The vault records `address`, `pkHash`, `salt` and `accountIndex` but not *how* they were derived (`frontend/lib/vault.ts:4-22`), so any future change to derivation silently changes the account a stored phrase maps to.

### 1.2 The account this plan was written around

One live account holds funds. The owner decided on 2026-12-08 that **it does not have to be preserved** — the account is left behind and its 3.00 tUSD8 is abandoned. The facts below stay in the plan as the historical vector proving legacy mode is unchanged, not as a constraint on the design.

| Fact | Value | Status |
|---|---|---|
| Address | `0x194eb560553b7D4A129a8071a820723Ed214ab1d` | given |
| Runtime code present | yes, 1,773 bytes | VERIFIED: `eth_getCode` returns 3,548 characters including the `0x` prefix (3,546 hex digits ÷ 2), chain `44005` |
| On-chain `PK_HASH()` | `0xe171518ef983aa1bd5fd197e62bf9717acd792ddb3f0c7460c7ef1ab1f0e1eaf` | VERIFIED: `cast call 0x194e… "PK_HASH()(bytes32)" --rpc-url https://rpc-test.qday.info` |
| On-chain `VERIFIER()` | `0xC7546a92D8F6511f568Aee2B1C5CC8ea7614296B` | VERIFIED: same RPC |
| tUSD8 balance | `3,000,000` base units = 3.00 tUSD8 (6 decimals) | VERIFIED: `cast call 0x4565… "balanceOf(address)(uint256)" 0x194e…` |
| Factory reachable | `0x734AcC…b049`, 2,943 bytes of code | VERIFIED: `cast codesize` |

The phrase behind that account is not in the repository (grepped for the address and for phrase material: no hit), so the mapping phrase → `0xe171…` can only be confirmed by the owner running one command (§8, step 6). Therefore: **the existing derivation is frozen, not replaced.** The new mode is additive, and the old one is preserved exactly — including the index-0 quirk where the HKDF info has no `:0` suffix.

### 1.3 Why not simply adopt an existing proposal

Two external proposals derive an ML-DSA key from a BIP39 seed instead of the entropy:

| Proposal | Construction | Status |
|---|---|---|
| `ml-dsa-bip39` | PBKDF2 seed → `SHAKE256(domain ‖ seed ‖ path)` → 32 bytes, path `m/8865'/…` | not a ratified BIP; construction as stated in the task brief, **UNVERIFIED** against upstream source in this session |
| ZKNox `PQBIP39` | BIP32 / SLIP-0010 over the PBKDF2 seed, path `m/44'/9003'/…` | not a ratified BIP; **UNVERIFIED** against upstream source in this session |

Neither is a BIP. Adopting either commits every existing phrase to one vendor's draft, with no standards body behind it and no guarantee the path or the KDF survives review. §9 D-1 asks the owner to decide; this plan's proposal is the middle path: derive from the **BIP39 PBKDF2 seed** (the part that is standard, and the part that fixes the passphrase bug) and then apply a **PhilaePay-owned, published domain string** that the repo can change by version tag rather than by re-implementing someone's draft.

### 1.4 Scope note

No feature freeze gates this plan. The owner struck the `2026-12-07` freeze in `AGENTS.md` §6; what remains is the `2026-12-11` submission date, which affects review sequencing only, not permission.

## 2. Definition of Done

1. `docs/derivation.md` is published: normative formula for both modes, normalisation rules, domain-separation rationale, one fully reproducible vector per mode (every intermediate value in hex), and a statement that neither mode is a ratified BIP.
2. **Legacy mode is bit-for-bit identical to today.** A golden test captured from the current code (§8 step 1) still passes after the refactor, unchanged.
3. Legacy mode reproduces the historical constants recorded in §1.2 (`pkHash = 0xe1715…1e1eaf` and its address) as a regression test. The account itself is **not** required to survive (owner decision, 2026-12-08), and no step of this plan sends a transaction or moves its 3.00 tUSD8.
4. Standard mode (`bip39`) is implemented exactly as specified in §3.2, including the BIP39 passphrase and an explicit domain string.
5. The vault records the mode (`derivation`) in its header, migrates existing records to the new record version without touching ciphertext, and backfills `legacy` for every record written before this change.
6. Import derives **every registered mode** for the phrase and probes the chain for each before the user commits; it uses the one with conclusive evidence, shows all of them when several have evidence, and treats zero evidence as a new phrase. Unlock trusts the recorded mode and never guesses.
7. `scripts/derive.mjs` reproduces both vectors and derives an address for any phrase, with the frontend dependencies installed (`pnpm install` in `frontend/` once) and with no build step.
8. Tests exist and pass for: derivation vectors, legacy goldens, mode separation, detection precedence, vault record migration, doc↔code vector parity, and the registry extension case (§3.5) driven by a fake third-party mode.
9. Adding a third derivation mode (§3.5) requires a registry entry plus a vector — no change to the phrase walk, the vault format, the address computation or any account. A test proves this by registering a synthetic mode at runtime and importing a phrase that has accounts under it.
10. No smart contract changes, no backend changes, no new runtime dependency.
11. `pnpm exec tsc --noEmit` and `pnpm test` pass with no new errors, and `git status --short` shows only the files listed in §4.

## 3. Feature Description

### 3.1 A mode registry, one phrase

Two modes ship. The thing that makes a third one possible is that a mode is a **registry entry**, not a branch: `legacy` and `bip39` are the first two entries, and a mode added later (a ratified BIP, or whatever MetaMask ships if it adopts ML-DSA) is entry three with the same shape.

| | `legacy` | `bip39` (standard) |
|---|---|---|
| Input to the KDF | BIP39 **entropy** (16/32 bytes) | BIP39 **seed** (64 bytes, PBKDF2-HMAC-SHA512, 2048 iterations) |
| Passphrase | **ignored** | honoured |
| KDF to 32 bytes | HKDF-SHA256, salt = empty | HKDF-SHA256, salt = empty |
| HKDF info (index 0) | `philaepay/mldsa65/v1` | `philaepay/mldsa65/bip39/v1` |
| HKDF info (index n > 0) | `philaepay/mldsa65/v1:<n>` | `philaepay/mldsa65/bip39/v1:<n>` |
| Salt tag | `philaepay/salt/v1:` | `philaepay/salt/bip39/v1:` |
| Reproducible outside this repo | no | **yes, by anyone implementing `docs/derivation.md`** |
| Reproducible by an existing third-party wallet | no | **no** (no ratified BIP exists — D-1) |
| Status | frozen for the lifetime of the accounts that use it | current default for new wallets (proposal, D-5) |

The standard mode is deliberately built on the **BIP39 seed**, not the entropy, for one reason that matters more than the passphrase fix: the seed is the only part every wallet already agrees on. Whatever stage a future wallet picks for seed → ML-DSA key, it will start from that same 64 bytes, so our mode and its mode are two functions of one shared input. Building on entropy would make even that impossible.

The honest claim, to be used verbatim in `docs/derivation.md` and in the pitch: **the standard mode removes the passphrase defect and makes the account derivable from a published formula; it does not yet make the account openable by any wallet that exists today.** Overstating this is the failure mode this plan exists to prevent.

### 3.2 Normative derivation

Both modes consume the same normalised phrase string:

```text
phrase = words.join(' ').trim().toLowerCase()      // single spaces, lowercase, no other rewriting
```

**Legacy (frozen, must not change):**

```text
entropy = mnemonicToEntropy(phrase, english)                       // 16 or 32 bytes; checksum enforced
info    = index == 0 ? 'philaepay/mldsa65/v1' : 'philaepay/mldsa65/v1:' + index
seed32  = HKDF-SHA256(ikm = entropy, salt = empty, info = UTF8(info), L = 32)
pkHash  = keccak256(ML-DSA-65.keygen(seed32).publicKey)
salt    = keccak256(UTF8('philaepay/salt/v1:' + phrase + '#' + index))
address = PhilaeAccountFactory.accountAddress(pkHash, salt)
```

**Standard (`bip39`):**

```text
seed64  = PBKDF2-HMAC-SHA512(NFKD(phrase), NFKD('mnemonic' + passphrase), 2048, 64)
info    = index == 0 ? 'philaepay/mldsa65/bip39/v1' : 'philaepay/mldsa65/bip39/v1:' + index
seed32  = HKDF-SHA256(ikm = seed64, salt = empty, info = UTF8(info), L = 32)
pkHash  = keccak256(ML-DSA-65.keygen(seed32).publicKey)
salt    = keccak256(UTF8('philaepay/salt/bip39/v1:' + phrase + '#' + index))
address = PhilaeAccountFactory.accountAddress(pkHash, salt)
```

Notes that are part of the specification:

- **`seed64` is exactly the BIP39 seed.** Verified: `@scure/bip39@2.4.0` `mnemonicToSeedSync` applies NFKD to the phrase and to `'mnemonic' + passphrase`, and calls PBKDF2-HMAC-SHA512 with `c: 2048, dkLen: 64` (`frontend/node_modules/@scure/bip39/index.js:31-45, 226-231, 270-275`). No hand-written PBKDF2.
- The 32-byte HKDF output stays as the ML-DSA seed because FIPS 204 keygen takes a 32-byte seed and `ml_dsa65.lengths.seed === 32` (verified in `@noble/post-quantum@0.7.1`).
- The salt is **not** key material: it only spreads addresses. Both modes therefore include the phrase but never the passphrase.
- The salt tag differs per mode (`/salt/v1:` vs `/salt/bip39/v1:`) so the same phrase cannot produce the same salt under two schemes. Even without this tag the `pkHash` would differ; the tag makes the domain separation legible in the salt itself. Alternative in D-4.
- The index-0 omission of the suffix in `info` is a legacy quirk. Standard mode copies it so that both modes have one rule, not two.

### 3.3 Mode recording and backfill

The vault header (`philaepay.vault`, one JSON string in `localStorage`) already carries plaintext `address`, `pkHash`, `salt` and `version: 2` (`frontend/lib/vault.ts:95-104`). It gains `derivation`:

```json
{ "version": 3, "derivation": "bip39", "address": "0x…", "pkHash": "0x…", "salt": "0x…",
  "saltBytes": "…", "iv": "…", "data": "…" }
```

- `derivation` sits in the **header**, not inside the AES-GCM payload, because detection at unlock must know the mode before the password is available, and because it is not a secret (the address is in the same header in plaintext already).
- **Backfill is safe and needs no password.** A record with no `derivation` can only have been written by a build that predates the `bip39` mode, so `derivation: 'legacy'` is not a guess; it is the only value that build could have produced. The migration rewrites the header and leaves `saltBytes`, `iv` and `data` byte-identical.
- If the passphrase is supported (D-3 = accept-and-store), it goes **inside the encrypted payload** as `passphrase`, because it is input to re-derivation for account indices other than the stored one (`components/AccountSwitcher.tsx:55-61` re-derives indices 0-4 from `vault.words`). The plan states the honest consequence in the UI copy decision: the phrase is stored in the same vault, so a stored passphrase adds no protection beyond the device password.

### 3.4 Discovery: derive every mode, probe every address

Detection runs in two places with different evidence.

**On import (no vault yet).** The user has typed words; no local state says which mode, and there may be more than one legitimate account behind those words. So import derives **one candidate per registered mode** (§3.1) and probes all of them, in parallel, read-only:

| Signal | How | Weight |
|---|---|---|
| Account deployed | `getCode(address) !== '0x'` (existing `isDeployed`) | strong |
| Address belongs to this key | on-chain `PK_HASH()` equals `keccak256(publicKey_candidate)` | **conclusive** |
| Account funded but not deployed | `tUSD8.balanceOf(address) > 0` (token balance is a mapping, so it works before deploy — `docs/plans/0005` §3.4) | strong |
| Backend deployment row | `GET` account status for the address | **not used**: the chain is authoritative and the backend is not reachable in every environment |

Resolution:

1. Exactly one candidate with conclusive `PK_HASH()` evidence → that mode, silently. This is the ordinary case.
2. Otherwise **every** candidate that has any evidence is shown as an account: the deployed one and the funded-but-undeployed one and, once a third mode exists, its address too. The owner picks which one to open; the chosen mode is written to the vault. This is the case that protects a user whose funds sit under a mode they did not expect.
3. No candidate has evidence → no account exists for this phrase: use the default mode for new wallets (D-5), flag `isNew`, and say so before continuing.

Nothing is ever inferred from balance alone and nothing is ever overwritten: showing two accounts and letting the owner choose is the mitigation for divergence between schemes, which is exactly the MetaMask scenario in §3.5.

A deployed account at a candidate address whose `PK_HASH()` does **not** match the candidate key is treated as not-ours evidence and logged; it cannot legitimately happen through the factory unless a salt collided.

**On unlock.** No detection: the vault header says the mode. Records backfilled from `version: 2` are `legacy` by construction (§3.3). The unlock page keeps its existing `vault.address === meta.address` check (`frontend/app/app/unlock/page.tsx:46-49`) as the integrity check. If the recorded mode fails to reproduce the vault address, unlock stops and offers discovery instead of opening a different account.

Cost on import: one `accountAddress`, one `getCode`, one `PK_HASH()` read and one `balanceOf` read per registered mode, issued in parallel — eight read-only RPC calls for the two modes that ship, four more per mode added later, no transaction, no gas.

### 3.5 When a third-party wallet adopts ML-DSA

This is the requirement behind the whole registry, stated as a test rather than a hope.

The scenario: MetaMask, or any wallet, ships ML-DSA-65 and picks its own way to turn the 64-byte BIP39 seed into a key. The user imports the same 24 words there and gets a **different address** than PhilaePay's standard mode. Funds are not lost in the cryptographic sense — the same words still determine the new key — but the user cannot see or reach the old account from that wallet, and cannot reach the new one from ours. That is the failure this section prevents.

The mitigation has three parts, and every part is already in this plan:

1. **Shared input.** Our standard mode consumes the BIP39 seed (§3.1), the same 64 bytes that wallet consumes. The two schemes are therefore two deterministic functions of one phrase, not two unrelated schemes.
2. **Additive registry.** Adopting their scheme is a new entry: an id (e.g. `metamask-mldsa-1`), the seed → 32-byte transformation they document, and its own salt tag. The phrase walk, vault format, address computation and every existing account stay untouched — Definition of Done §9 is the test that proves this with a synthetic third mode.
3. **Discovery surfaces both.** Import derives every registered mode and probes each address (§3.4), so the owner sees *both* accounts — the one PhilaePay created and the one the other wallet created from the same words — and opens whichever holds the funds. Neither is hidden, neither is overwritten, nothing moves without a signature.

What this plan cannot do, stated plainly so nobody promises it: it cannot guess a domain string that does not exist yet. A wallet that ships a scheme is what makes that scheme knowable; until then the commitment is that adding it costs one registry entry and one vector, and that no existing account or address changes when it is added.

The address, once derived, is permanent: it is `CREATE2(factory, keccak256(pkHash, salt), creationCode(pkHash))`, so it depends only on the key and the salt tag, never on which app computed them.

### 3.6 Why the mode is a parameter, not a branch inside the phrase walk

Every entry point that turns words into an address takes the mode explicitly: `createWallet`, `walletFromWords`, `saltFor`, `AccountSwitcher`. There is no implicit "current mode" global, because the two modes must be able to coexist for one phrase on one device (the legacy account holding 3.00 tUSD8 and a new standard account are both legitimate children of the same words).

### 3.7 Out of scope

- No change to `PhilaeAccount`, `PhilaeAccountFactory`, `MLDSAVerifier` or the router. The factory already exposes `accountAddress(pkHash, salt)` and the account already exposes `PK_HASH()`.
- No backend change. The backend binds `address ↔ pkHash` and verifies the deploy proof (`backend/src/service/public/account_service.go:61-116`); it never derives from a phrase and does not need the mode.
- No key migration, no fund movement, no account re-deployment.
- No change to ML-DSA, `signDigest`, `executeDigest`, receipts or sessions.

## 4. Impacted Files

```text
docs/
├── derivation.md                                  [NEW] published spec + one vector per mode
└── plans/0006-seed-derivation.md                  [NEW] this plan
scripts/
└── derive.mjs                                     [NEW] standalone derivation helper
frontend/
├── lib/
│   ├── mldsa.ts                                   [MODIFY] `deriveKey` split into entropy/seed entry points
│   ├── derivation.ts                              [NEW] pure mode-aware derivation, no RPC
│   ├── derivation.test.ts                         [NEW] vectors, legacy goldens, mode separation
│   ├── vectors.test.ts                            [NEW] docs/derivation.md ↔ code parity
│   ├── detect.test.ts                             [NEW] detection precedence with an injected probe
│   ├── vault.ts                                   [MODIFY] `derivation` in header, record v3, migration
│   ├── vault.test.ts                              [NEW] pure header migration
│   ├── account.ts                                 [MODIFY] mode-aware wallet, `accountAddressFor`, `discoverModes`
│   ├── onboard.ts                                 [MODIFY] `createWallet(words, password, options)`
│   ├── recovery.ts                                [MODIFY] restore mode + passphrase session keys
│   └── chain.ts                                   [MODIFY] export `TOKEN_ADDRESS`, add `balanceOf` to `erc20Abi`
├── components/AccountSwitcher.tsx                 [MODIFY] pass mode + passphrase when re-deriving
└── app/app/onboarding/
    ├── import/page.tsx                            [MODIFY] 12→24 words, detection result, passphrase (D-3)
    └── restore/page.tsx                           [MODIFY] accept 12 or 24 words, forward the mode
```

Reuse check for every `[NEW]` file:

- **`docs/derivation.md`** — read: `AGENTS.md` §3.4 and §4 (docs index), `docs/plans/0005-post-quantum-account.md` §3.2 and §3.4, root `README.md`. `docs/` contains only `design/` and `plans/` (verified by listing), and `AGENTS.md` §3.4 lists `docs/RECEIPT_SPEC.md`, `docs/THREAT_MODEL.md`, `docs/ONBOARDING.md` — none of those exist in the tree, so there is no derivation document to extend. `0005` §3.2 is a four-line sketch that is now out of date (it shows `HKDF(seed, info, salt="philaepay")`, which the code does not do), so it is corrected by reference rather than edited.
- **`scripts/derive.mjs`** — read: `frontend/lib/mldsa.ts`, `frontend/lib/account.ts`, `frontend/package.json`, root listing. There is no `scripts/` directory and no root `package.json` (verified), so nothing existing serves this purpose. It cannot be a vitest test because its audience is a reviewer checking a published vector by running one command. It cannot be self-contained: the repo root has no `package.json`, and it must therefore rely on the frontend dependencies, so a checkout has to run `pnpm install` in `frontend/` once first — the script prints that requirement and exits with a clear message when the modules are absent. It cannot use bare package specifiers from the repo root: verified that `import('viem')` from the repo root fails with `ERR_MODULE_NOT_FOUND` while `import('./frontend/node_modules/@noble/post-quantum/ml-dsa.js')` succeeds, and that `frontend/` as cwd resolves bare specifiers. It therefore uses Node built-ins (`node:crypto` `pbkdf2Sync`) plus relative file imports into `frontend/node_modules`, and duplicates no algorithm — every formula in it must match §3.2 and is asserted by `vectors.test.ts`.
- **`frontend/lib/derivation.ts`** — read: `frontend/lib/mldsa.ts` (crypto primitives only; no phrase, no salt, no mode), `frontend/lib/account.ts` (phrase handling, but it creates a viem public client at module scope and reads `NEXT_PUBLIC_FACTORY_ADDRESS`, so tests importing it would pull RPC configuration into a pure derivation test), `frontend/lib/vault.ts` (storage only). Neither can host the mode logic without either mixing RPC into the crypto module or making the derivation unit-testable only through the client. New module is pure: no `fetch`, no viem client, no DOM.
- **`frontend/lib/derivation.test.ts`, `frontend/lib/vectors.test.ts`, `frontend/lib/detect.test.ts`, `frontend/lib/vault.test.ts`** — read: whole `frontend/` tree for existing tests (`find` returns none), `frontend/package.json` (`"test": "vitest run"` is present and `vitest` is a devDependency), `frontend/tsconfig.json` (`strict: true`, `include: **/*.ts`, alias `@/*`). No `vitest.config.*` exists (verified), so tests import each other's modules by **relative path** (`./derivation`) and import `describe/it/expect` from `vitest` explicitly, so `tsc --noEmit` sees them without adding `vitest/globals` types or a config file. Tests use no network and no jsdom: `detect.test.ts` injects a probe object, and `vault.test.ts` targets the pure header-migration function extracted from `vault.ts`.

Unchanged, and said explicitly so nobody changes them: `smart-contract/**`, `backend/**`, `frontend/lib/api.ts`, `frontend/app/app/unlock/page.tsx` (no copy change), `docs/plans/0005-post-quantum-account.md` (0005's §3.2 is superseded by `docs/derivation.md`; correcting 0005 is a separate version bump the owner can request).

Pre-existing defects found while reading, fixed only if D-7 says so: `frontend/app/app/onboarding/import/page.tsx:12,29,52,70,97` hardcodes **12** words while `frontend/app/app/onboarding/seed/page.tsx:15` generates **24** and `frontend/app/app/onboarding/restore/page.tsx:39` rejects any array that is not length **24** — so a 12-word import redirects back to import in a loop. Design copy says "12-word recovery phrase" (`docs/design/prototype/Landing.dc.html:320`), which conflicts with the 24-word generator.

## 5. Code Shape

### 5.1 `frontend/lib/mldsa.ts` [MODIFY]

**Before**

```ts
const DOMAIN = 'philaepay/mldsa65/v1';
export function deriveKey(entropy: Uint8Array, index = 0): MlDsaKey
```

**After**

```ts
const DOMAIN_LEGACY = 'philaepay/mldsa65/v1';
const DOMAIN_BIP39 = 'philaepay/mldsa65/bip39/v1';

/** Legacy: 32-byte ML-DSA seed from BIP39 entropy. Byte-for-byte what deriveKey did. */
export function deriveKeyFromEntropy(entropy: Uint8Array, index = 0): MlDsaKey

/** Standard: 32-byte ML-DSA seed from the 64-byte BIP39 seed. */
export function deriveKeyFromSeed(bip39Seed: Uint8Array, index = 0): MlDsaKey
```

Responsibility: turn a mode-specific input into an ML-DSA-65 keypair with the right domain tag. `info` construction, `hkdf(sha256, ikm, empty, UTF8(info), 32)` and `ml_dsa65.keygen` stay identical; only the tag and the IKM source differ.

**Deleted:** `deriveKey` (renamed; its single caller is `lib/account.ts:42`).

### 5.2 `frontend/lib/derivation.ts` [NEW]

```ts
export type DerivationId = string;                  // stable, stored in the vault verbatim, never reused
export type DerivationSpec = {
    id: DerivationId;                               // 'legacy', 'bip39', and any mode added later (§3.5)
    kind: 'frozen' | 'standard' | 'adopted';
    seed32: (words: string[], passphrase: string | undefined, index: number) => Uint8Array;
    saltTag: string;                                // 'philaepay/salt/v1', 'philaepay/salt/bip39/v1', ...
};
export const DERIVATIONS: readonly DerivationSpec[]; // probe order; register here and nothing else changes
export const DEFAULT_ID: DerivationId;               // 'bip39' (D-5)

export type DerivationOptions = { mode: DerivationId; passphrase?: string; index?: number };
export type DerivedWallet = {
    mode: DerivationId;
    index: number;
    key: MlDsaKey;
    publicKey: Hex;
    pkHash: Hex;
    salt: Hex;
};

export function normalizePhrase(words: string[]): string;          // join, trim, lowercase
export function phraseLength(words: string[]): 12 | 24 | 0;        // 0 = not a phrase this app accepts
export function specFor(mode: DerivationId): DerivationSpec;       // throws on unknown id, never guesses
export function saltFor(phrase: string, index: number, mode: DerivationId): Hex;
export function deriveWallet(words: string[], options?: DerivationOptions): DerivedWallet;
```

Responsibilities: `saltFor` — the mode-tagged keccak salt of §3.2, built from `specFor(mode).saltTag`. `discoverModes` derives each candidate from the spec it is iterating (`spec.seed32` plus `spec.saltTag`), never through `specFor`, so an injected synthetic spec does not have to be registered globally; `specFor` stays the lookup for the modes that actually ship. `DerivationSpec.seed32` — entropy + HKDF for `legacy`, `mnemonicToSeedSync` + HKDF for `bip39`, and the equivalent for any mode registered later. `deriveWallet` — the whole §3.2 chain except the factory lookup, so it is pure and testable. No imports from `viem` beyond `keccak256`/`toBytes`; no client, no env.

A mode is data, not control flow: `DERIVATIONS` is the only list, `specFor` is the only lookup, and §3.5's requirement holds because adding an entry is the entire change. The id is a plain `string` on purpose — a union type would force a type edit in every file for a mode that must not touch those files.

### 5.3 `frontend/lib/account.ts` [MODIFY]

**Before**

```ts
export function walletFromEntropy(entropy: Uint8Array, salt: Hex, index = 0): Omit<Wallet, 'address'>
export async function walletFromWords(words: string[], index = 0): Promise<Wallet>
export function saltFromPhrase(phrase: string): Hex
export async function accountAddress(pkHash: Hex, salt: Hex): Promise<Address>
export async function isDeployed(address: Address): Promise<boolean>
```

**After**

```ts
export type ChainProbe = {
    deployed: (address: Address) => Promise<boolean>;
    keyHash: (address: Address) => Promise<Hex>;
    balance: (address: Address) => Promise<bigint>;
};
export type DetectionEvidence = {
    mode: DerivationId;
    address: Address;
    deployed: boolean;
    keyHashMatches: boolean;
    balance: bigint;
};
export type DiscoveryResult = {
    chosen: DerivationId | null;         // set only when exactly one mode has conclusive evidence
    accounts: DetectionEvidence[];       // every registered mode with any evidence, conclusive first
    isNew: boolean;                      // no evidence for any mode
    probed: DerivationId[];              // every registered mode that was checked
};

export async function accountAddressFor(words: string[], options?: DerivationOptions): Promise<Address>;
export async function discoverModes(
    words: string[],
    options?: {
        passphrase?: string;
        index?: number;
        probe?: ChainProbe;
        specs?: readonly DerivationSpec[];   // defaults to DERIVATIONS; tests inject a synthetic mode
    },
): Promise<DiscoveryResult>;
export function saltFromPhrase(phrase: string, mode: DerivationId = 'legacy'): Hex;
```

Responsibilities: `accountAddressFor` — `deriveWallet` then the factory's `accountAddress`. `discoverModes` — the §3.4 resolution over `DERIVATIONS`; the default probe reads `getCode`, `PK_HASH()` and `tUSD8.balanceOf`, and both the probe and the spec list are injectable, which is what makes §3.5 testable: a test passes `specs: [...DERIVATIONS, syntheticSpec]` and asserts that discovery finds the synthetic account without touching the phrase walk.

**Before → After, same call site:** `walletFromWords(words, index)` becomes `walletFromWords(words, options)` returning `DerivedWallet & { words, address }`, i.e. the mode and index travel with the result.

**Before → After:** `saltFromPhrase(phrase)` becomes `saltFromPhrase(phrase, mode)` and delegates to `derivation.saltFor` so the string exists in exactly one place.

**Deleted:** `walletFromEntropy` (its job is now `deriveWallet` in a pure module; keeping it would be a second path to a key). `newMnemonic` and `isMnemonicValid` (`account.ts:33-39`) are untouched: they are already unused by any caller and deleting them is out of scope.

### 5.4 `frontend/lib/vault.ts` [MODIFY]

**Before**

```ts
export type VaultMeta = { address: string; pkHash: string; salt: string };
export type VaultPayload = VaultMeta & { secretKey: string; publicKey: string; words: string[]; accountIndex: number };
export function getVaultMeta(): VaultMeta | null
export async function saveVault(input: VaultPayload & { password: string }): Promise<void>
export async function openVault(password: string): Promise<VaultPayload | null>
```

**After**

```ts
export type VaultMeta = {
    address: string;
    pkHash: string;
    salt: string;
    derivation: DerivationId;
};
export type VaultPayload = VaultMeta & {
    secretKey: string;
    publicKey: string;
    words: string[];
    accountIndex: number;
    passphrase?: string;
};
export const RECORD_VERSION = 3;
export function migrateVaultRecord(raw: string): { record: VaultRecord; changed: boolean };
export function getVaultMeta(): VaultMeta | null;      // migrates the header in place when needed
export async function saveVault(input: VaultPayload & { password: string }): Promise<void>;
export async function openVault(password: string): Promise<VaultPayload | null>;
```

Responsibilities: `migrateVaultRecord` — pure JSON string in/out, fills `version: 3` and `derivation: 'legacy'` when absent, leaves `saltBytes`/`iv`/`data` untouched, idempotent. `getVaultMeta` — unchanged contract plus the header backfill, so the migration happens on the first read after upgrade (unlock already calls it at `app/app/unlock/page.tsx:27`). `saveVault` — persists `derivation` in the header and `passphrase` inside the encrypted payload.

### 5.5 `frontend/lib/onboard.ts` [MODIFY]

**Before**

```ts
export async function createWallet(words: string[], password: string): Promise<Wallet>
```

**After**

```ts
export async function createWallet(
    words: string[],
    password: string,
    options: DerivationOptions = { mode: DEFAULT_ID },
): Promise<Wallet>
```

Responsibility unchanged: derive, deploy if needed, save the vault (now with the mode), log in. Callers to update: `app/app/onboarding/password/page.tsx:49` (passes `{ mode: DEFAULT_ID }`), `app/app/onboarding/restore/page.tsx:55` (passes the detected mode from session storage).

### 5.6 `frontend/lib/chain.ts` [MODIFY]

**Before:** `erc20Abi` has `allowance`, `approve`, `transfer`; `TOKEN_ADDRESS` is module-private; only `ROUTER_ADDRESS` is exported.

**After:** `erc20Abi` gains `balanceOf(address) → uint256`; `export { ROUTER_ADDRESS, TOKEN_ADDRESS }`. No other change; `account.ts` imports both so the token address is not duplicated.

### 5.7 `frontend/lib/recovery.ts` [MODIFY]

Add `RESTORE_MODE_KEY = 'philaepay.restoreMode'` and, if D-3 = accept, `RESTORE_PASSPHRASE_KEY = 'philaepay.restorePassphrase'`, so the import page can hand the detected mode to the restore page without putting it in the URL. Session storage is already the pattern here.

### 5.8 `scripts/derive.mjs` [NEW]

```text
node scripts/derive.mjs --mode <legacy|bip39> --phrase "<24 or 12 words>" [--passphrase <text>] [--index <n>]
                        [--print <bip39Seed|entropy|seed32|pkHash|salt|address|all>] [--rpc <url>] [--offline]
```

Prints one `key<TAB>0x…` line per value; `address` is resolved through the public RPC by default and omitted with `--offline`. Dependencies, verified to resolve from the repo root: `node:crypto` `pbkdf2Sync` (BIP39 seed), `../frontend/node_modules/@noble/hashes/hkdf.js`, `.../sha2.js`, `.../sha3.js` (`keccak_256` — verified byte-identical to viem's `keccak256` for a sample), `.../@noble/post-quantum/ml-dsa.js`, and `../frontend/node_modules/@scure/bip39/index.js` + `.../wordlists/english.js` (that module exports `wordlist`, not `english` — verified).

### 5.9 Call flow

```text
create (new wallet)
  seed page: 24 words -> sessionStorage
  password page: createWallet(words, password, { mode: DEFAULT_ID })
    -> deriveWallet(words, { mode, index: 0 })  -> pkHash, salt
    -> factory.accountAddress(pkHash, salt)     -> address
    -> isDeployed(address) ? skip : deployAccount(...)
    -> saveVault({ ..., derivation: mode })     -> header v3, payload with words

import (phrase from elsewhere)
  import page: words -> walletFromWords candidate per mode (pure)
    -> discoverModes(words, { probe })
    -> evidence: getCode, PK_HASH(), balanceOf  for every registered mode
    -> chosen = the single conclusive match, else null (several accounts or none)
    -> sessionStorage { words, mode, passphrase? }
  restore page: createWallet(words, password, { mode })

unlock (existing device)
  getVaultMeta() -> header (migrated to v3 if v2) -> derivation
  openVault(password) -> payload -> loginWallet(...)   // no derivation, no guess
```

## 6. UI/UX Changes

The design is 1:1 (`AGENTS.md` §4), so anything below that adds or rewrites copy needs explicit owner sign-off. Listed as the minimum set:

| Screen | Change | Needs approval |
|---|---|---|
| `/app/onboarding/import` | Word grid 12 → 24 (`words` initial length, `parts.slice(0, 24)`, the "Paste all 12 words" button, the "N of 12 words" counter). Copy `The 12 words you wrote down, in order.` → `The 24 words you wrote down, in order.` | yes — D-7 |
| `/app/onboarding/import` | One result line under the grid, after detection: `This phrase already owns an account on this device's network.` / `New phrase. A new account will be created.` / `This phrase matches two accounts. Choose one.` with the two mono addresses as selectable rows | yes — new copy, D-6 |
| `/app/onboarding/import` | Optional passphrase input, only if D-3 = accept. Proposed as a single secondary field labelled `BIP39 passphrase (optional)` below the grid | yes — D-3 |
| `/app/onboarding/restore` | Accept 12 **or** 24 words (`restore/page.tsx:39`), forward the mode, and say the mode in the eyebrow: `Restore · Step 2 of 2 · BIP39` / `· Legacy` | yes — D-7 |
| `/app/onboarding/password`, `/app/onboarding/seed` | No visual change; they pass the default mode | no |
| `/app/unlock` | No visual change. A record whose `derivation` is unknown can never occur after backfill; if it does, reuse the existing error slot (`This password does not match the stored wallet.`) rather than adding a string | no |
| `AccountSwitcher` | No visual change; it re-derives indices 0-4 with the stored mode | no |
| Home / Pay / Receive / Bills / Statement / agent | No change. The legacy account keeps showing the same address | no |

No colour, radius, spacing, motion or type change. Word numbers in the grid stay IBM Plex Mono per `AGENTS.md` §4.

## 7. Flowchart

```mermaid
flowchart TD
  A[Words typed on Import] --> B{valid BIP39 phrase<br/>12 or 24 words}
  B -- no --> B1[Show word error<br/>unchanged copy]
  B -- yes --> C[For mode in bip39, legacy:<br/>deriveWallet -> pkHash, salt]
  C --> D[factory.accountAddress<br/>for each candidate]
  D --> E{getCode != 0x?}
  E -- yes --> F{PK_HASH() == keccak publicKey?}
  E -- no --> G{balanceOf > 0?}
  F -- yes --> H[evidence: deployed+key match]
  F -- no --> I[not this mode]
  G -- yes --> J[evidence: funded, undeployed]
  G -- no --> K[no evidence]
  H --> L{evidence count}
  J --> L
  K --> L
  L -- exactly 1 --> M[mode resolved]
  L -- 0 --> N{isNew: phrase unused}
  N --> O[DEFAULT_ID new account]
  L -- 2+ --> P[owner picks one of the discovered accounts]
  M --> Q[sessionStorage words + mode + passphrase]
  N --> Q
  O --> Q
  P --> Q
  Q --> R[Restore page: createWallet words, password, mode]
  R --> S[deploy if needed -> saveVault version 3 with derivation]
  S --> T[loginWallet]
```

```mermaid
sequenceDiagram
  participant U as User device
  participant V as Vault (localStorage)
  participant F as PhilaeAccountFactory
  participant A as PhilaeAccount
  participant T as tUSD8

  U->>V: getVaultMeta()
  V->>V: migrateVaultRecord -> version 3, derivation=legacy
  V-->>U: address, pkHash, salt, derivation
  U->>V: openVault(password)
  V-->>U: payload (secretKey, publicKey, words, accountIndex, passphrase?)
  Note over U: no re-derivation, no guessing<br/>unlock trusts the recorded mode
  U->>F: accountAddress(pkHash, salt)
  F-->>U: same address as vault header
  U->>A: PK_HASH() (import-time detection only)
  A-->>U: 0xe1715…1e1eaf for the legacy account
  U->>T: balanceOf(address)
  T-->>U: 3000000 (3.00 tUSD8)
```

## 8. Verification Plan

Run everything from the repository root `/Users/hafidlh/Documents/project-web/philaepay-seed`, branch `feat/seed-derivation`.

**Step 1 — capture legacy goldens before touching code** (this is what makes "bit-for-bit" provable rather than claimed):

```bash
cd frontend && pnpm vitest run lib/derivation.test.ts
```

Expected at this first run: the test prints `legacy pkHash=0x…`, `legacy salt=0x…`, `legacy entropy=0x…` for the fixed public phrase and passes. Those three constants are then hardcoded in the test as literals. After the refactor the same file must pass **without editing the literals**. Any change to a literal invalidates the whole plan.

**Step 2 — types**

```bash
cd frontend && pnpm exec tsc --noEmit
```

Expected: no output, exit code 0. Baseline is UNVERIFIED (not measured in this session, because builds and typechecks are out of scope in Planning Mode); if the baseline already has errors, only new errors block.

**Step 3 — unit tests**

```bash
cd frontend && pnpm test
```

Expected: all files pass, exit code 0, and stdout contains `Test Files  4 passed (4)` for `derivation.test.ts`, `vectors.test.ts`, `detect.test.ts`, `vault.test.ts`. Exact test counts are UNVERIFIED until written.

**Step 4 — the published spec reproduces itself (legacy)**

```bash
node scripts/derive.mjs --mode legacy --phrase "<V-1 phrase>" --index 0
```

Expected: `entropy`, `seed32`, `pkHash`, `salt` and `address` lines exactly equal to the `V-1` table in `docs/derivation.md`; exit code 0. `vectors.test.ts` asserts the same pairing, so a doc edit that is not matched by a code change fails the suite.

**Step 5 — the published spec reproduces itself (standard, with passphrase)**

```bash
node scripts/derive.mjs --mode bip39 --phrase "<V-1 phrase>" --passphrase TREZOR --index 0
```

Expected: values equal to the `V-2` table in `docs/derivation.md`, and `pkHash` **different** from V-1 for the same words — that difference is the passphrase/domain-separation proof. Also:

```bash
node scripts/derive.mjs --mode bip39 --phrase "<V-1 phrase>" --passphrase TREZOR --print bip39Seed
```

Expected: the 64-byte seed equals the BIP39 reference seed for that vector. The exact reference hex is **UNVERIFIED** in this session and must be cross-checked against the published BIP39 test vectors before the doc is published; the assertion belongs in `derivation.test.ts` as a hardcoded constant.

**Step 6 — legacy regression vector (historical, not a constraint)**

Owner-run, phrase passed through an environment variable so it never reaches shell history of a shared file:

```bash
read -rs PHILAE_PHRASE && PHILAE_PHRASE="$PHILAE_PHRASE" node scripts/derive.mjs --mode legacy --phrase "$PHILAE_PHRASE" --index 0 && unset PHILAE_PHRASE
```

Expected, exactly:

```text
pkHash   0xe171518ef983aa1bd5fd197e62bf9717acd792ddb3f0c7460c7ef1ab1f0e1eaf
address  0x194eb560553b7D4A129a8071a820723Ed214ab1d
```

Both values VERIFIED from the chain today (§1.2). If either line differs, legacy mode was changed and the change is rejected. The address does not have to remain usable: the owner struck it as a constraint on 2026-12-08.

**Step 7 — cross-check the address against the factory, not against our own code**

```bash
cast call 0x734AcC20625451CA48b4D32ad08ff5aD2C85b049 "accountAddress(bytes32,bytes32)(address)" <pkHash> <salt> --rpc-url https://rpc-test.qday.info
```

Expected: the same address `scripts/derive.mjs` printed. The `cast call` form `"NAME(args)(returns)"` is VERIFIED on this RPC (`PK_HASH()(bytes32)`, `balanceOf(address)(uint256)`); this exact factory signature is UNVERIFIED until first run.

**Step 8 — chain state untouched**

```bash
cast call 0x194eb560553b7D4A129a8071a820723Ed214ab1d "PK_HASH()(bytes32)" --rpc-url https://rpc-test.qday.info
cast call 0x456569838f1d43009A91ebA4263147Afd7233483 "balanceOf(address)(uint256)" 0x194eb560553b7D4A129a8071a820723Ed214ab1d --rpc-url https://rpc-test.qday.info
```

Expected today's exact values: `0xe171518ef983aa1bd5fd197e62bf9717acd792ddb3f0c7460c7ef1ab1f0e1eaf` and `3000000 [3e6]`. This plan sends no transaction, so both must be unchanged.

**Step 9 — browser, legacy path**

1. Fresh profile → `/app/onboarding/import` → the 24 words of the funded account → the detector shows the existing address before continuing.
2. Continue → restore → Home shows `0x194e…ab1d` and **3.00 tUSD8**.
3. AccountSwitcher lists exactly the same set of accounts as before the change (the "ghost accounts" fix at `e7d24c0` must still hold).

**Step 10 — browser, standard path**

1. Fresh profile → import the same words plus passphrase `TREZOR` → detector reports a new phrase (no evidence for either candidate), mode `bip39`.
2. Continue → an address equal to `scripts/derive.mjs --mode bip39 --passphrase TREZOR` appears; deploy it; fund it with the faucet.
3. Re-import on a second clean profile with the same words and passphrase → the same address. Re-import **without** the passphrase → a different address, and the UI must show the passphrase field result explicitly (this is the observable that the old code could never produce).

**Step 11 — nothing else moved**

```bash
git status --short
```

Expected: only the files listed in §4, no `smart-contract/` or `backend/` entry.

| Invariant | Test |
|---|---|
| Legacy derivation is unchanged for a fixed phrase | `derivation.test.ts` legacy goldens, literals captured in Step 1 |
| The two modes never produce the same `pkHash`/`salt`/address for one phrase | `derivation.test.ts` mode-separation case |
| The passphrase changes the `bip39` account and changes nothing in `legacy` | `derivation.test.ts` passphrase cases |
| `bip39` seed is the standard BIP39 seed | `derivation.test.ts` BIP39 reference vector |
| Published doc equals implemented code | `vectors.test.ts` parses `docs/derivation.md` |
| Detection prefers a deployed account whose `PK_HASH()` matches | `detect.test.ts` deployed-match case |
| Detection accepts a funded but undeployed account | `detect.test.ts` funded case |
| Detection shows every account, and refuses to choose, when two modes have evidence | `detect.test.ts` several-accounts case |
| A synthetic third mode is discovered with no change to the phrase walk | `detect.test.ts` registry-extension case (§3.5) |
| Detection reports a new phrase when no candidate has evidence | `detect.test.ts` empty case |
| A deployed account with a different `PK_HASH()` is not evidence | `detect.test.ts` mismatch case |
| A `version: 2` vault header becomes `version: 3` with `derivation: legacy` | `vault.test.ts` migration case |
| Migration keeps `saltBytes`, `iv`, `data` byte-identical and is idempotent | `vault.test.ts` round-trip case |
| Only 12 or 24 word phrases are accepted | `derivation.test.ts` phrase-length case |

## 9. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| D-1 | Adopt a third-party ML-DSA/BIP39 scheme (`ml-dsa-bip39` `m/8865'/…`, ZKNox `PQBIP39` `m/44'/9003'/…`) or the PhilaePay-owned standard mode of §3.2 | the whole standard mode, and the interop claim | **Own standard mode for now, and a third-party scheme must be adoptable later without losing anything.** Both external schemes are unratified, and adopting one buys no interop today because no wallet implements it either. The registry in §3.1/§3.5 makes a future adoption a new entry with its own vector: no account moves, no address changes, and import shows every discovered address so the owner picks where the funds are. Revisit the moment a BIP or a shipping wallet exists. |
| D-1b | What makes a third-party adoption safe rather than hopeful | §3.5 and its test | **The registry plus the BIP39 seed.** The standard mode consumes the same 64-byte seed any future wallet will consume, so both are deterministic functions of one phrase; `detect.test.ts` registers a synthetic mode and proves discovery finds its account without touching the phrase walk. Required by the owner, 2026-12-08: "kalau MetaMask adopsi, kita harus bisa." |
| D-2 | What happens to the existing accounts, in particular `0x194e…` holding 3.00 tUSD8 | onboarding copy, sign-off on "permanent account" | **Resolved by the owner, 2026-12-08: the account is not preserved.** Its 3.00 tUSD8 is abandoned — the key that could move it is the ML-DSA key in the device vault, not anything this repo holds. `legacy` stays in the registry so old vaults still open, but nothing is designed around `0x194e…` and no migration is owed. |
| D-3 | BIP39 passphrase: accept and store in the vault, accept and prompt on every derivation, or reject | import UI, vault payload, account switching | **Accept and store** (it is the interoperability point), with the honest note that a passphrase stored beside the phrase adds no protection beyond the device password. Prompting breaks index-0-4 re-derivation in `AccountSwitcher`; rejecting reintroduces the "another wallet shows a different account" complaint. |
| D-4 | Salt tag for standard mode: `philaepay/salt/bip39/v1:` (separate) or reuse `philaepay/salt/v1:` | address derivation, `docs/derivation.md` | **Separate tag.** One extra string, and the mode is visible in the salt; reusing the legacy tag would make the two modes share a salt for one phrase. |
| D-5 | Default mode for a **new** wallet created in the app | `createWallet` default, seed/ready copy | **`bip39`.** A new phrase has no accounts yet, so nothing can be lost, and the standard mode is the one that is reproducible in principle. Existing phrase imports never take the default when evidence exists (§3.4). |
| D-6 | Several modes have evidence for one phrase (the ordinary case once a third mode exists) | import flow, new copy | **Show every discovered account and let the owner pick**, never auto-pick on the basis of balance. The chosen mode is what the vault records. |
| D-7 | Word count: fix import to 24, support both 12 and 24, and reconcile the "12-word recovery phrase" design copy | import/restore screens, `docs/design` copy, sign-off | **Support both, default UI to 24**, and correct the Landing/import copy to 24. The current code is internally inconsistent (12-word import, 24-word restore) and this plan cannot honestly promise "permanent account" while that stands. |
| D-8 | Record the mode server-side (`account_deployments.derivation` column) | backend schema, ops | **Not now.** The chain is authoritative for detection and the backend never derives from a phrase; a column would be a second source of truth with a migration cost. Revisit only if a backend feature needs to know the mode. |
