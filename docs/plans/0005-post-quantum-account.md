# PhilaePay — Post-Quantum Account (SAC + ML-DSA-65)

| | |
|---|---|
| **Version** | 0.1 |
| **Status** | Draft for review |
| **Date Created** | 2026-12-06 |
| **Last Updated** | 2026-12-06 |

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-06 | Initial draft. Places funds in a smart account contract whose owner authorizes by ML-DSA-65, and keeps the agent on a bounded ECDSA session. Supersedes the EOA premise of `0002` §1 and the non-goals in `0001` §3.11. |

---

## 1. Problem Statement

Today the user's funds sit in an **EOA**. Spending is authorized by an ECDSA signature (`0002` §1, §3). That means:

- Whoever can produce an ECDSA signature over the `Pay` digest can move the funds.
- A future quantum computer recovers an ECDSA key from a public key. The owner's address, and every session grant signed by it, becomes forgeable.
- A session key is already ECDSA today. If it is forged, the router still bounds the damage by allowlist, per-payment cap, daily cap, total cap and expiry — but the owner key has **no** such bound.

Receipt signing does not fix this. A receipt is issued after the money moves; it cannot stop a forged owner signature.

The only place a forgery can be refused is where the money leaves. That is a contract, and the contract must check an ML-DSA-65 signature before it transfers.

## 2. Definition of Done

1. User funds live in a smart account contract, not an EOA. Its address is derived from the owner's ML-DSA public key and is known before deployment.
2. An owner spend succeeds only with a valid ML-DSA-65 signature verified **on chain**. No ECDSA path can move owner funds.
3. The agent keeps an ECDSA session that can only pay allowlisted merchant payouts, under per-payment, daily and total caps, until expiry, and can be revoked with one ECDSA call.
4. A forged ECDSA signature can at worst spend the remaining session cap to allowlisted payouts, and can stop the session. It cannot redirect funds to an attacker address.
5. No admin, upgrade or arbitrary-call path exists that can move funds without an owner ML-DSA signature.
6. All contracts compile with `solc 0.8.24`, `evm_version = "shanghai"`, runtime code below 24,576 bytes.
7. ML-DSA-65 verification cost is measured on Aevum with `eth_estimateGas` and a real transaction, recorded in `docs/EVIDENCE.md`. No figure is quoted from a plan or a vendor page.
8. One end-to-end flow works on Aevum testnet: deploy account, fund it, owner pays a merchant, agent pays a bill inside caps, agent payment outside caps reverts, revoke stops the agent.
9. `forge test`, `forge fmt`, Shanghai opcode check and `make audit` pass with no unresolved high or medium finding.
10. `docs/THREAT_MODEL.md` states what is and is not quantum-safe, in the same words the UI uses.

## 3. Feature Description

### 3.1 Roles

Four roles, four authorities. This is the part that decides whether the claim is true.

| Role | Signature | Can move funds | Bounded by |
|---|---|---|---|
| **Owner** | ML-DSA-65 | yes, to any address | nothing but its own signature |
| **Agent** | ECDSA session key | yes | allowlisted payout per merchant, per-payment cap, daily cap, total cap, expiry |
| **Relayer** | ECDSA (transport only) | no | submits `handleOps`; cannot alter a signed operation |
| **Backend** | none | no | holds no key, no seed, no custody |

Rules that make the claim hold:

- The account has **no** ECDSA owner path. `ecrecover` is not used for owner authorization.
- The agent session is installed by an owner ML-DSA signature, so a quantum attacker cannot create one.
- The agent cannot change the allowlist, the payouts, the caps, the expiry or the owner.
- Revoke is ECDSA and cheap: it is a safe action, so it must not need a post-quantum signature.
- Stop is off-chain (decision record), unchanged from `0001` §3.11.

### 3.2 Key derivation

One seed, two keys, domain separated.

```text
BIP39 mnemonic (24 words)
  -> seed
  -> HKDF-SHA256(seed, info = "philaepay/mldsa65/v1", salt = "philaepay")
  -> 32-byte ML-DSA-65 seed
  -> public key (1952 bytes), private key held in the device vault
  -> pkHash = keccak256(publicKey)
  -> account = CREATE2(factory, keccak256(abi.encode(impl, pkHash, salt)), 0)
```

- ECDSA and ML-DSA never share key material.
- The seed is never sent to the backend and never logged.
- Word count is an Open Decision (D-2). 12 words give 128-bit entropy, which caps the claim below ML-DSA-65's level.

### 3.3 Account behaviour

- `validateUserOp` accepts only an owner ML-DSA signature over the EIP-712 `UserOperation` hash.
- `isValidSignature` implements ERC-1271 with the same verification, so dapps can verify the account instead of an EOA.
- `execute(target, value, data)` and `executeBatch` run from the account, so `tUSD8.transfer`, `approve` and router calls all originate from the account address.
- Funds can arrive before deployment: `balanceOf(account)` is a token mapping, so a counterfactual address holds tUSD8. Deployment does not change the address.
- Native tQDAY is held by the account and spends through the same path.

### 3.4 Agent session

- Installed by owner ML-DSA signature: session key, agent id, per-payment cap, daily cap, total cap, category mask, expiry, and the allowlisted merchant ids with their pinned payouts.
- A session payment is validated against the stored allowlist and caps, then executed by the account to the pinned payout.
- Revoke is a single ECDSA call from the session key or the owner. It only clears the session; it cannot move funds.
- The agent has no path to any address outside the allowlist, even with a valid session signature.

### 3.5 Gas

Verified figures, not estimates:

| Source | Figure | Status |
|---|---|---|
| `eth-act/ml-dsa-fv` README, ML-DSA-65 optimized | 3,509,486 typical, 4,721,203 proved worst case | VERIFIED against the repository README |
| `skalenetwork/mldsa-solidity`, measured locally with `forge test --match-test test_gas_interface_65` | 3,670,790 verify (3,777,334 as a transaction), key precomputed | VERIFIED, measured on this machine |
| Verifier runtime size | 24,049 B (eth-act opt65), fits under EIP-170 | VERIFIED against the README |
| Aevum gas price and real `eth_estimateGas` | unknown | UNVERIFIED |

Budget consequence to state in the pitch, not to hide: an owner payment is roughly an order of magnitude more expensive than an ECDSA transfer. Agent payments stay cheap because they stay ECDSA.

### 3.6 What remains out of scope

- No receipt change. `Receipt.v1` and `Usage.v1` keep their meaning.
- No change to the merchant registry, the router policy, the statement, the bills or the analyzer.
- No ERC-4337 hosted provider. The relayer in `backend/src/service/external/relay.go` stays the only submitter.
- No Privy or third-party custody.

## 4. Impacted Files

Naming follows the repository: file is a module, folder is a scope, one contract per file in `smart-contract/src/`.

```text
smart-contract/
├── lib/mldsa/                              [VENDOR] pinned verifier, never edited
├── src/
│   ├── PhilaeAccount.sol                   [NEW] account: validateUserOp, execute, ERC-1271
│   ├── PhilaeAccountFactory.sol            [NEW] CREATE2 deploy, address derivation
│   ├── PhilaeSession.sol                   [NEW] agent session: allowlist, caps, expiry, revoke
│   └── MLDSAVerifier.sol                   [NEW] thin adapter over the vendored verifier
├── test/PhilaeAccount.t.sol                [NEW]
├── test/PhilaeSession.t.sol                [NEW]
├── test/MLDSAVerifier.t.sol                [NEW] vector + gas
├── test/fork/AevumAccount.t.sol            [NEW] real tUSD8 on a fork
└── foundry.toml                            [MODIFY] remapping for the vendored verifier
backend/
├── src/indexer/indexer.go                  [MODIFY] UserOperationEvent, account transfers
├── src/service/customer/account_service.go  [MODIFY] read balance for an account address
├── src/service/customer/relay_service.go    [MODIFY] submit handleOps
├── src/http/routes/customer/router.go       [MODIFY] account endpoints
├── src/model/account_deployment.go          [NEW] address, deploy tx, deploy block
└── src/repository/account_repository.go     [NEW] lookup by address
frontend/
├── lib/mldsa.ts                            [NEW] derivation, keygen, sign
├── lib/account.ts                          [NEW] counterfactual address, UserOp build
├── lib/vault.ts                            [MODIFY] store ML-DSA seed
├── lib/api.ts                              [MODIFY] account + userop endpoints
├── hooks/queries.ts                        [MODIFY] account queries
└── app/app/unlock/page.tsx                 [MODIFY] unlock the ML-DSA vault
docs/
├── plans/0001-theme-and-scope.md           [MODIFY] §3.11 removes the two non-goals
├── plans/0002-contracts.md                 [MODIFY] EOA premise replaced, version bumped
├── THREAT_MODEL.md                         [MODIFY] quantum section states the four roles
└── EVIDENCE.md                             [MODIFY] gas, vectors, transactions
```

Reuse check for `[NEW]`:

- `0002` `PhilaePayRouter.sol` was read. It pulls from an EOA under an allowance; it cannot authorize an owner spend on its own, so it is not reused as the account.
- `customer/checkout_service.go` and `customer/relay_service.go` already own payment submission; they gain a UserOp path instead of a second relayer.
- `lib/vault.ts` already stores an encrypted seed with PBKDF2 + AES-GCM; the ML-DSA seed goes in the same record rather than a second vault.
- `lib/recovery.ts` already holds the seed and derivation indices; derivation is extended, not duplicated.

## 5. Code Shape

**New** — `PhilaeAccount.sol`

```solidity
function validateUserOp(PackedUserOperation calldata op, bytes32 userOpHash, uint256 missingFunds)
    external returns (uint256 validationData);
function execute(address target, uint256 value, bytes calldata data) external;
function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4);
```
Responsibility: one account, owner authorization by ML-DSA only.

**New** — `PhilaeSession.sol`

```solidity
function install(bytes calldata grant, bytes calldata ownerSignature) external;
function revoke() external;
function validateAndSpend(PackedUserOperation calldata op) internal;
```
Responsibility: agent authority, bounded to allowlisted payouts and caps.

**New** — `lib/account.ts`

```ts
export function accountAddress(pkHash: Hex): Address;
export function buildOwnerUserOp(input: OwnerSpend): PackedUserOperation;
```
Responsibility: address derivation and UserOp construction, no network calls.

**Before** — `backend/src/service/customer/relay_service.go`

```go
func (service *CheckoutService) SubmitRelay(ctx context.Context, account string, input RelayInput) (model.Receipt, error)
```

**After** — same service, same entry point, one added branch: when `input.UserOperation` is set, submit `handleOps` instead of `payWithPermit`. No second relayer.

**Call flow**

```text
owner spend
  browser: ML-DSA sign(userOpHash)
  -> POST /customer/userop
  -> relayer: EntryPoint.handleOps
  -> PhilaeAccount.validateUserOp  (ML-DSA verify on chain)
  -> PhilaeAccount.execute -> tUSD8.transfer

agent spend
  session key: ECDSA sign(userOpHash)
  -> POST /customer/userop
  -> PhilaeSession.validateAndSpend  (allowlist + caps)
  -> PhilaeAccount.execute -> tUSD8.transfer(pinned payout)
```

**Deleted** — none at this stage. The EOA path stays behind a flag until §8 passes.

## 6. UI/UX Changes

None. Onboarding, unlock, Home, Pay, Receive, Bills, Statement and the agent screens keep the design in `docs/design/`. The visible differences are content only:

- Receive QR encodes the account address.
- Home shows the account address.
- Unlock decrypts the vault and signs with ML-DSA.

Where a screen has to mention security, the copy comes from `docs/THREAT_MODEL.md` and must not claim more than §3.1 supports.

## 7. Flowchart

```mermaid
sequenceDiagram
  participant U as Owner device
  participant R as Relayer
  participant E as EntryPoint
  participant A as PhilaeAccount
  participant V as MLDSAVerifier
  participant T as tUSD8

  U->>U: derive ML-DSA key from seed, unlock vault
  U->>U: build UserOp, sign with ML-DSA
  U->>R: POST /customer/userop
  R->>E: handleOps([op])
  E->>A: validateUserOp
  A->>V: verify(pk, hash, signature)
  V-->>A: true
  E->>A: execute
  A->>T: transfer(merchant, amount)
  T-->>A: ok
  A-->>R: UserOperationEvent
  R-->>U: receipt
```

## 8. Verification Plan

| Invariant | Test |
|---|---|
| Funds sit in the account contract, not an EOA | `TestAccount_HoldsFunds` |
| A valid owner ML-DSA signature authorizes a spend | `TestAccount_OwnerSpend` |
| A flipped signature bit is rejected | `TestAccount_RejectsTamperedSignature` |
| A signature replayed with a different nonce is rejected | `TestAccount_RejectsReplay` |
| No ECDSA signature can authorize an owner spend | `TestAccount_RejectsEcdsaOwner` |
| Agent payment to an address outside the allowlist reverts | `TestSession_RejectsUnlistedPayout` |
| Agent payment above per-payment cap reverts | `TestSession_RejectsAbovePerPayment` |
| Agent payment above daily cap reverts | `TestSession_RejectsAboveDaily` |
| Agent payment above total cap reverts | `TestSession_RejectsAboveTotal` |
| Agent payment after expiry reverts | `TestSession_RejectsExpired` |
| Agent cannot change allowlist, payout, cap or owner | `TestSession_RejectsSelfEscalation` |
| Revoke stops the agent and moves no funds | `TestSession_RevokeIsSafe` |
| No function moves funds without an ML-DSA owner signature | `TestAccount_NoFundPathWithoutOwner` |
| Verifier accepts a SHA-256 test vector and rejects a tampered one | `TestVerifier_Vectors` |
| Verifier fits under 24,576 bytes and is Shanghai-clean | `TestVerifier_SizeAndOpcodes` |
| Real tUSD8 payment on a fork | `AevumAccount.t.sol` |
| Gas measured on Aevum | recorded in `docs/EVIDENCE.md` |

Gate order is deliberate: §8 vectors and size first, because a verifier that does not deploy makes the rest moot.

## 9. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| D-1 | Verifier: `eth-act/ml-dsa-fv` (Lean 4, bytecode, opt65) or `skalenetwork/mldsa-solidity` | contracts, gas | `eth-act` for the proved gas bound; fall back to `skalenetwork` if the bytecode cannot run on Shanghai |
| D-2 | Seed length: 12 or 24 words | onboarding, claim wording | 24 words, so the claim is not capped at 128-bit |
| D-3 | Account standard: minimal custom account or an existing account implementation | contracts | minimal custom account, so there is no module or upgrade surface |
| D-4 | Recovery when the seed is lost | onboarding copy | not in this plan; state it as unavailable rather than imply support |
| D-5 | Whether the EOA path is removed or kept behind a flag | rollout | keep behind a flag until §8 is fully green, then remove |
| D-6 | Gas sponsorship: relayer pays, no paymaster | backend | relayer pays; paymaster is out of scope |
