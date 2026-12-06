# PhilaePay — Contracts: Merchant Registry and Payment Router

| | |
|---|---|
| **Version** | 1.6 |
| **Status** | Approved |
| **Date Created** | 2026-11-30 |
| **Last Updated** | 2026-12-02 |

| Version | Date | Change |
|---|---|---|
| 1.0 | 2026-11-30 | Initial draft, submitted together with `0001` v1.3 |
| 1.1 | 2026-11-30 | EOA account model; `PhilaePayRouter`; on-chain `abi.encode` digest; `decisionHash`; allowance via permit; no deposit/withdraw |
| 1.2 | 2026-11-30 | Review round 5: gasless session grant/revoke by signature; `decisionHash` removed from the receipt digest and domain-separated; session merchant allowlist; `totalCap`; permit front-running handled; `IERC20` + SafeERC20; custody and token-movement invariants reworded; Slither + Solhint audit added; submitted with `0001` v1.8 |
| 1.3 | 2026-11-30 | Status set to awaiting approval; no content change |
| 1.4 | 2026-11-30 | Referenced invariants C-1…C-21 in `0001` v1.8; no contract change |
| 1.5 | 2026-12-02 | Payout pinning at session grant (F1); registry events are the key-at-block source (F2); submitted with `0001` v1.9 |
| 1.6 | 2026-12-02 | Final review: C-O-1 reworded; all three EIP-712 type strings written out; allowlist max 10; re-grant after expiry; `sessionMerchants` view; revoke-by-signature trust note; A4 session in the deploy script. Approved |

---

## 1. Problem Statement

The user's account is an **EOA**. Their funds never leave their wallet. A contract, `PhilaePayRouter`, pulls a payment from that EOA only when a signed `Pay` passes the policy and the receipt digest recomputed on-chain matches the one in the message.

The router takes **no custody in any of its own flows**. It exists to enforce three things in one transaction: the payment policy, the merchant binding, and the receipt digest. The merchant registry commits the merchant payout, its allowed categories, and the hash of its ML-DSA public key.

No ERC-4337, no bundler, no paymaster, no proxy, no custody. The relayer pays gas; the user signs EIP-712 only.

## 2. Definition of Done

1. `MerchantRegistry` and `PhilaePayRouter` compile with solc `0.8.24`, `evm_version = "shanghai"`.
2. `forge test` covers every invariant in §8.1 and passes.
3. The `abi.encode` receipt digest matches the Go implementation byte for byte on a shared vector.
4. Both contracts are deployed to Aevum; addresses and deploy block are recorded.
5. A fork test runs against the real tUSD8.
6. `forge fmt` is clean and the Shanghai opcode check passes.
7. Session grants and revocations work **without gas**: `setSessionBySig` and `revokeSessionBySig` are tested, including replay and expiry.
8. Slither and Solhint run in `make audit`; no unresolved high or medium finding; every finding is triaged in `docs/AUDIT.md`.
9. The router takes no custody in any flow; after every external function its token balance is unchanged.
10. Smart-contract wallets are supported through `SignatureChecker`; one mock ERC-1271 owner is tested.

## 3. Feature Description

### 3.1 MerchantRegistry

```solidity
struct Merchant {
    address owner;
    address payout;
    bytes32 publicKeyHash;
    string metadataURI;
    uint8 defaultCategory;
    uint32 categoryMask;
    bool active;
}
```

- `register` mints an incrementing `merchantId`; `owner = msg.sender`.
- `update` and `deactivate` are owner-only per merchant.
- `publicKeyHash = keccak256(publicKey)`. The 1,952-byte key is served at `metadataURI` by the backend at `https://<backend-host>/merchants/{id}.json`.
- Income issuers are ordinary entries whose `categoryMask` includes `income_salary` or `income_transfer`.
- The registry is permissionless by design. A session must therefore carry its own merchant allowlist (§3.3).

### 3.2 PhilaePayRouter

```solidity
IERC20 public immutable asset;                  // tUSD8
MerchantRegistry public immutable registry;
using SafeERC20 for IERC20;

struct Session {
    bytes32 agentId;
    uint128 perPaymentCap;
    uint128 dailyCap;
    uint128 totalCap;
    uint128 spentTotal;
    uint32 categoryMask;
    uint64 expiresAt;
    uint64 day;
    uint128 spentToday;
    bool active;
    uint256[] merchantIds;
}

mapping(address account => mapping(address key => Session)) public sessions;
mapping(address account => mapping(address key => mapping(uint256 merchantId => bool))) public sessionMerchant;
mapping(address account => mapping(address key => mapping(uint256 merchantId => address))) public sessionPayout;
mapping(address signer => mapping(uint256 nonce => bool)) public usedNonce;
mapping(address account => mapping(uint256 nonce => bool)) public usedSessionNonce;
```

The router has no balance and no deposit. It takes no custody in any flow.

### 3.3 Session grants and revocations

```solidity
struct SessionGrant {
    address account;
    address key;
    bytes32 agentId;
    uint128 perPaymentCap;
    uint128 dailyCap;
    uint128 totalCap;
    uint32 categoryMask;
    uint64 expiresAt;
    uint256 nonce;
    uint64 deadline;
    bytes32 merchantIdsHash;
}

struct SessionRevoke {
    address account;
    address key;
    uint256 nonce;
    uint64 deadline;
}
```

```solidity
function setSession(address key, bytes32 agentId, uint128 perPaymentCap, uint128 dailyCap, uint128 totalCap, uint32 categoryMask, uint64 expiresAt, uint256[] calldata merchantIds) external;
function setSessionBySig(SessionGrant calldata grant, uint256[] calldata merchantIds, bytes calldata signature) external;
function revokeSession(address key) external;
function revokeSessionBySig(SessionRevoke calldata revoke, bytes calldata signature) external;
function sessionMerchants(address account, address key) external view returns (uint256[] memory);
```

EIP-712 domain and type strings:

```text
domain = { name: "PhilaePay", version: "1", chainId, verifyingContract: router }

PAY_TYPEHASH = keccak256("Pay(address account,address signer,uint256 merchantId,address to,uint256 amount,uint8 category,bytes32 itemsHash,uint64 issuedAt,bytes32 receiptDigest,bytes32 decisionHash,uint256 nonce,uint64 deadline)")

SESSION_GRANT_TYPEHASH = keccak256("SessionGrant(address account,address key,bytes32 agentId,uint128 perPaymentCap,uint128 dailyCap,uint128 totalCap,uint32 categoryMask,uint64 expiresAt,uint256 nonce,uint64 deadline,bytes32 merchantIdsHash)")

SESSION_REVOKE_TYPEHASH = keccak256("SessionRevoke(address account,address key,uint256 nonce,uint64 deadline)")
```

All three type strings are covered by the Go vector test (C-12).

- `setSession`/`revokeSession` authorize by `msg.sender == account`, for web3 users who hold gas.
- `setSessionBySig`/`revokeSessionBySig` are submitted by the relayer and signed by `account`; they work when the user has no tQDAY. Revoke-by-signature is the emergency path for a stolen executor key.
- `merchantIdsHash = keccak256(abi.encode(merchantIds))`; the call passes the array and the contract checks the hash against the signed grant.
- A session allows at most **10 merchants**. Above that, revert `TooManyMerchants(count, 10)` at grant time.
- **Payout pinning (F1):** at grant time the router reads each merchant's current `payout` from the registry and stores it in `sessionPayout[account][key][merchantId]`. A later `MerchantUpdated` payout change does not affect the session; the owner must grant a new session. This stops a merchant key compromise from redirecting an approved session.
- Re-granting reverts `SessionActive` only when the session is active **and** not expired. An expired session can be re-granted without revoke; the old allowlist is cleared first.
- `revokeSessionBySig` can be submitted by any funded address, not only the PhilaePay relayer. The owner can revoke even if the relayer is down.
- Each grant/revoke has its own nonce and deadline; replay is rejected.

### 3.4 The receipt digest, merchant-signed

```solidity
bytes32 constant RECEIPT_TYPEHASH = keccak256(
    "PhilaePay.Receipt.v1(uint256 chainId,address router,uint256 merchantId,address account,address to,uint256 amount,uint8 category,bytes32 itemsHash,uint64 issuedAt)"
);

keccak256(abi.encode(
    RECEIPT_TYPEHASH,
    block.chainid,
    address(this),
    payment.merchantId,
    payment.account,
    payment.to,
    payment.amount,
    payment.category,
    payment.itemsHash,
    payment.issuedAt
))
```

- The digest describes **the sale only**. `decisionHash` is deliberately excluded: it is the agent's record, not the merchant's.
- The type tag and the router address domain-separate the signature, so it cannot be replayed against another deployment or read as another protocol.
- The merchant signs this digest with ML-DSA-65.
- `decisionHash` is bound by the signer's EIP-712 signature over `Pay` and emitted in `ReceiptPaid`; that is sufficient.
- `Pay.receiptDigest` remains as an explicit equality check: the router recomputes `receiptDigestFor(payment)` and requires equality. The signer's `Pay` signature commits to the value.
- The backend recomputes the same `abi.encode` in Go and checks it against the event, the transaction and the merchant signature.
- `itemsHash` commits to the line items; items stay off-chain.

### 3.5 The `Pay` message and policy

```solidity
struct Pay {
    address account;
    address signer;
    uint256 merchantId;
    address to;
    uint256 amount;
    uint8 category;
    bytes32 itemsHash;
    uint64 issuedAt;
    bytes32 receiptDigest;
    bytes32 decisionHash;
    uint256 nonce;
    uint64 deadline;
}

struct Permit {
    uint256 value;
    uint256 deadline;
    uint8 v;
    bytes32 r;
    bytes32 s;
}
```

Checks in `pay`, in order:

1. `payment.deadline >= block.timestamp`.
2. `usedNonce[payment.signer][payment.nonce] == false`.
3. Signer authorization:
   - `payment.signer == payment.account`: `SignatureChecker.isValidSignatureNow(account, digest, signature)`. Smart-contract wallets are supported; one mock ERC-1271 owner is tested.
   - otherwise: `sessions[account][signer]` exists and is active; `ECDSA.recover(digest, signature) == signer`.
4. Session only:
   - `expiresAt >= now`, `amount > 0`, `amount <= perPaymentCap`;
   - category inside the session mask;
   - daily total after payment `<= dailyCap` with a UTC-day reset;
   - total after payment `<= totalCap` (a finite value; `0` is rejected at grant time);
   - `sessionMerchant[account][signer][merchantId] == true`;
   - `decisionHash != 0`.
5. Merchant: active, `payment.to == payout`, category inside the merchant mask.
6. Session only: `payment.to == sessionPayout[account][signer][merchantId]`.
7. `payment.receiptDigest == receiptDigestFor(payment)`.
8. Allowance: `asset.allowance(payment.account, address(this)) >= amount`.

Effects: mark nonce, update session daily and total spend, then `asset.safeTransferFrom(payment.account, payment.to, payment.amount)`, then emit.

`payWithPermit` wraps the permit in `try/catch`: a front-run permit does not revert the payment, and the allowance check decides. If the allowance is already sufficient, the payment proceeds.

### 3.6 Allowance model

- The owner approves the router with a cap via `approve` or `permit`. The cap is the owner's decision and can be revoked by setting it to zero.
- Session payments pull from that allowance, bounded by the session caps and the session total cap.
- The session key never holds funds and cannot withdraw.
- The router is immutable and takes no custody; the allowance is a real risk and is stated in the threat model.
- Loss bound for a stolen session key: `min(totalCap, dailyCap × days until revoke)`, capped by the allowance. `totalCap` makes the bound explicit.

### 3.7 Categories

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

No MCC is claimed. Salary and transfers are income, not merchant categories.

### 3.8 Unverified receipts

The router cannot verify the merchant's ML-DSA signature, and it does not try. It binds the digest to the fields, but a session key could still pay an allowlisted merchant with a self-made `Pay` and no merchant receipt. Such a row is stored as **unverified** by the backend and never shown as verified. Funds remain bounded by the allowlist, the caps and the allowance.

### 3.9 Events and errors

Events: `SessionSet`, `SessionRevoked`, `ReceiptPaid`, `MerchantRegistered`, `MerchantUpdated`, `MerchantDeactivated`.

`ReceiptPaid(address indexed account, address indexed signer, bytes32 indexed agentId, uint256 merchantId, address to, uint256 amount, uint8 category, bytes32 receiptDigest, bytes32 decisionHash)`.

Errors: `NotAccount`, `NotAuthorizedSigner`, `SessionActive`, `SessionExpired`, `SessionInactive`, `AmountAboveSessionCap`, `DailyCapExceeded`, `TotalCapExceeded`, `TooManyMerchants`, `CategoryNotAllowed`, `MerchantInactive`, `MerchantNotAllowed`, `MerchantPayoutMismatch`, `MerchantCategoryNotAllowed`, `NonceUsed`, `SessionNonceUsed`, `PaymentExpired`, `SessionGrantExpired`, `InvalidSessionSignature`, `InsufficientAllowance`, `DigestMismatch`, `ZeroAmount`, `ZeroTotalCap`, `ZeroDecisionHash`, `EmptyPublicKeyHash`, `EmptyCategoryMask`, `NotMerchantOwner`.

## 4. Impacted Files

| File | Status |
|---|---|
| `smart-contract/src/MerchantRegistry.sol` | `[NEW]` |
| `smart-contract/src/PhilaePayRouter.sol` | `[NEW]` |
| `smart-contract/test/MerchantRegistry.t.sol` | `[NEW]` |
| `smart-contract/test/PhilaePayRouter.t.sol` | `[NEW]` |
| `smart-contract/test/fork/AevumFork.t.sol` | `[NEW]` |
| `smart-contract/script/Deploy.s.sol` | `[NEW]` |
| `smart-contract/slither.config.json` | `[NEW]` |
| `smart-contract/.solhint.json` | `[NEW]` |
| `docs/AUDIT.md` | `[NEW]` |
| `smart-contract/foundry.toml` | `[REUSE]` |

### Reuse check

| Item | Read | Why it cannot serve |
|---|---|---|
| `foundry.toml` | Current file | Chain, solc and EVM version are correct |
| Aevum starter kit `Checkout.sol` | Read | Checkout is an order record; this product needs a router and a registry |
| No other contract | — | Repository has no contract code |

## 5. Code Shape

Internal functions:

```solidity
function _requireAuthorized(Pay calldata payment, bytes32 digest, bytes calldata signature) internal view;
function _requireSessionPolicy(Pay calldata payment, Session storage session, uint64 today) internal view;
function _requireMerchant(uint256 merchantId, address to, uint8 category) internal view;
function _resetDailySpend(Session storage session, uint64 today) internal;
function _clearMerchantAllowlist(address key, uint256[] storage merchantIds) internal;
function _applySession(address key, SessionGrant calldata grant, uint256[] calldata merchantIds) internal;
```

Call flow:

```text
web3 owner -> asset.approve(router, cap)
web3 owner -> setSession(key, ..., merchantIds)
email owner -> sign SessionGrant -> relayer -> setSessionBySig(grant, merchantIds, signature)

human -> sign Pay (EIP-712, signer = account)
relayer -> router.pay(payment, signature)  or  payWithPermit(payment, signature, permit)
        -> digest matches fields
        -> signer == account, signature valid
        -> merchant, category, allowlist, nonce, deadline, allowance
        -> asset.safeTransferFrom(account, merchant.payout, amount)
        -> emit ReceiptPaid

executor -> sign Pay (signer = session key, decisionHash != 0)
relayer -> router.pay(payment, signature)
        -> session active, caps, totalCap, category, allowlist, expiry, decisionHash
        -> asset.safeTransferFrom(account, merchant.payout, amount)
        -> emit ReceiptPaid(agentId, decisionHash)

owner -> sign SessionRevoke -> relayer -> revokeSessionBySig(revoke, signature)
      -> session inactive; the next pay reverts SessionInactive
```

Deleted symbols: `PhilaeAccount`, `deposit`, `withdraw`, `totalDeposited`.

`UNVERIFIED`:

| Claim | Why | Resolved by |
|---|---|---|
| tUSD8 allowance + `safeTransferFrom` works from the EOA | Not tested | S-1 |
| tUSD8 `permit` works on Aevum | Reported | S-1 |
| Permit front-running is handled by try/catch + allowance | Not tested | `TestRouter_PayWithPermitFrontRun` |
| Gas for `pay`, `payWithPermit`, `setSessionBySig`, `revokeSessionBySig` | Not measured | Gas table after deploy |
| Shared `abi.encode` receipt digest between Solidity and Go | Not tested | `TestRouter_ReceiptDigestMatchesGoVector` |
| ERC-1271 owner wallet | Not tested beyond a mock | `TestRouter_OwnerSmartWallet1271` |

## 6. UI/UX Changes

No screens. The router surfaces as states consumed by `0004`.

## 7. Flowchart

```mermaid
sequenceDiagram
  participant O as Owner EOA
  participant R as PhilaePayRouter
  participant E as Executor session key
  participant T as tUSD8
  participant M as Merchant

  O->>R: setSessionBySig(grant, merchantIds, sig) via relayer
  O->>T: approve(router, cap) or permit
  O->>R: pay(payment, signature)
  R->>T: safeTransferFrom(owner, merchant, amount)
  R-->>O: ReceiptPaid(digest)
  E->>R: pay(payment, signature, decisionHash)
  R->>R: caps, totalCap, category, allowlist, expiry
  R->>T: safeTransferFrom(owner, merchant, amount)
  R-->>O: ReceiptPaid(agentId, decisionHash)
  O->>R: revokeSessionBySig(revoke, sig) via relayer
  E->>R: pay(...) reverts SessionInactive
```

## 8. Verification Plan

### 8.1 Invariants and tests

| # | Invariant | Test |
|---|---|---|
| C-1 | The router takes no custody in any flow; its token balance is unchanged after every external function; stray tokens are unrecoverable by design | `TestRouter_NoCustody`, `TestRouter_OnlyPayMovesTokens` |
| C-2 | A session cannot exceed its per-payment cap | `TestRouter_RejectsAbovePerPaymentCap` |
| C-3 | A session cannot exceed its daily cap | `TestRouter_RejectsAboveDailyCap` |
| C-4 | A session cannot exceed its total cap | `TestRouter_RejectsAboveTotalCap` |
| C-5 | A session cannot pay outside its category mask | `TestRouter_RejectsSessionCategory` |
| C-6 | A session cannot pay a merchant outside its allowlist | `TestRouter_RejectsMerchantNotInSession` |
| C-7 | A session cannot pay after expiry | `TestRouter_RejectsExpiredSession` |
| C-8 | A revoked session cannot pay | `TestRouter_RejectsRevokedSession` |
| C-9 | Session payments require a non-zero `decisionHash` | `TestRouter_RejectsZeroDecisionHash` |
| C-10 | The owner pays without session caps; a zero decision hash is allowed | `TestRouter_OwnerPays` |
| C-11 | A receipt digest must equal the on-chain encoding | `TestRouter_RejectsDigestMismatch` |
| C-12 | The receipt digest vector matches Go | `TestRouter_ReceiptDigestMatchesGoVector` |
| C-13 | The receipt digest is domain-separated by type tag and router address | `TestRouter_ReceiptDigestDomainSeparation` |
| C-14 | Merchant payout and category mask are enforced | `TestRouter_RejectsWrongPayout`, `TestRouter_RejectsMerchantCategory` |
| C-15 | A payment nonce cannot be reused | `TestRouter_RejectsReplay` |
| C-16 | The allowance is required and can be revoked | `TestRouter_RejectsWithoutAllowance` |
| C-17 | `payWithPermit` succeeds after a front-run permit | `TestRouter_PayWithPermitFrontRun` |
| C-18 | `setSessionBySig` grants a session without gas; replay and expiry are rejected | `TestRouter_SetSessionBySig`, `TestRouter_RejectsSessionSigReplay`, `TestRouter_RejectsExpiredSessionSig` |
| C-19 | `revokeSessionBySig` works without gas and kills the session | `TestRouter_RevokeSessionBySig` |
| C-20 | Re-granting clears the previous allowlist | `TestRouter_RegrantClearsAllowlist` |
| C-21 | An ERC-1271 owner wallet can pay | `TestRouter_OwnerSmartWallet1271` |
| C-22 | A session payout is pinned at grant; a later payout change fails until a new grant | `TestRouter_PayoutPinnedAtGrant` |
| C-23 | A session rejects more than 10 merchants at grant | `TestRouter_RejectsTooManyMerchants` |
| C-24 | An expired session can be re-granted without revoke | `TestRouter_RegrantAfterExpiry` |
| C-25 | `sessionMerchants` returns the granted list | `TestRouter_SessionMerchantsView` |

### 8.2 Static analysis and audit

`make audit` runs, in order:

1. `forge fmt --check`
2. `forge build` and the Shanghai opcode check
3. `forge test`
4. `slither . --config-file slither.config.json --json docs/slither.json`
5. `npx solhint 'src/**/*.sol'`

- Slither is Python-based (`pipx install slither-analyzer`); "Slither JS" here means Slither plus the JS linter Solhint, since there is no official Slither JS rewrite.
- `slither.config.json` excludes `lib/`, `test/`, and `script/`, and sets the remappings and solc `0.8.24`.
- Every finding is triaged in `docs/AUDIT.md` with one of: fixed, false positive with reason, or accepted with a stated bound. No high or medium finding may remain unresolved.
- Slither does not understand EIP-712 or EIP-2612 semantics; the manual checks are C-12, C-13, C-17, C-18 and C-19.
- `forge fmt` and the style rules from the owner's `solidity-style` skill are applied: custom errors with values, no prose comments, layout order, one flow per contract.
- `solidity-infra` is applied: the registry exists because something must look up merchants by id; the router is the single flow contract.
- `0001` v2.0 references invariants C-1…C-25; the two plans stay in sync.
- **Key at payment time (F2):** the contract does not verify ML-DSA keys. The backend rebuilds the merchant key history from `MerchantRegistered` and `MerchantUpdated` events and verifies each receipt and usage attestation against the key valid at that block, never the current key. The registry events are the source.

### 8.3 Deploy checks

- Deploy registry, then router with `asset` and `registry`.
- Register three merchants and one income issuer.
- Grant the seeded session exactly as A4: `perPaymentCap 0.06`, `dailyCap 0.10`, `totalCap 0.30`, `expiresAt 31 Dec`, `categoryMask subscriptions + utilities`, allowlist `Lumen AI, CloudBox, News+, Tunes, PLN Listrik`.
- Record addresses, deploy block and deploy transaction.
- Run the fork test against the real tUSD8.
- Compare bytecode with a local rebuild, since the explorer verifier is broken.

## 9. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| C-O-1 | Router route | `0003` | Allowance + `Pay`. No ERC-1271 pre-approval route. Owner signatures accept ERC-1271 via `SignatureChecker` |
| C-O-2 | Registry shape | `0003` | Simple mapping; ERC-721 P2 |
| C-O-3 | Session daily reset basis | none | UTC day |
| C-O-4 | Allowance cap | `0004` | Owner sets the total budget; revocable |
| C-O-5 | Session merchant allowlist | `0003` | Mapping plus stored id array; max 10 per session |
| C-O-6 | Audit tooling | none | Slither + Solhint + forge fmt; triage in `docs/AUDIT.md` |
| C-O-7 | Payout pinning | `0003` | Pin at grant (proposed); a payout change requires a new grant |
