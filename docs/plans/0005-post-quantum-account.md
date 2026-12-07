# PhilaePay — Post-Quantum Account (SAC + ML-DSA-65)

| | |
|---|---|
| **Version** | 1.5 |
| **Status** | Draft for review |
| **Date Created** | 2026-12-06 |
| **Last Updated** | 2026-12-06 |

| Version | Date | Change |
|---|---|---|
| 1.5 | 2026-12-06 | Contract scope folders: every account-family contract moves to `smart-contract/src/accounts/`, tests mirror it in `test/accounts/`. Shared protocol stays at `src/` root. Records the folder-to-scope mapping. |
| 1.4 | 2026-12-06 | §3.6 final: relayer key (`ECC_SECG_P256K1` / `ECDSA_SHA_256`) and agent key (`ML_DSA_65` / `ML_DSA_SHAKE_256`) both in AWS KMS with a pinned key policy. Owner key stays with the user. States that a stolen relayer key cannot move funds, only spend gas and censor. |
| 1.3 | 2026-12-06 | §3.6 rewritten: all critical keys go to AWS KMS `ML_DSA_65`, with the owner key as the stated exception. Records that a KMS-held owner key makes the account custodial, which contradicts the self-custody claim and `AGENTS.md` §3.2, and asks for an explicit decision if custodial is intended. |
| 1.2 | 2026-12-06 | New §3.6 on key custody. Owner key stays in the device vault. Agent key moves to AWS KMS `ML_DSA_65` (FIPS 140-3 Level 3 HSM), with on-prem PKCS#11 v3.2 and encrypted-at-rest as documented alternatives. States what KMS does and does not fix, and the exact claim the pitch may make. |
| 1.1 | 2026-12-06 | Agent signature is ML-DSA, not ECDSA. Owner signs the grant once; the agent signs each payment against it. Session identity becomes `bytes32 pkHash`. New §3.3a. §3.1 records that the only remaining secp256k1 signature is the relayer's protocol signature, which carries no authority over funds. §3.5 states the gas consequence for agent payments. |
| 1.0 | 2026-12-06 | Initial draft for review. Smart account holds the funds; the owner authorizes with ML-DSA-65 verified on chain through the router's existing ERC-1271 path. Supersedes the EOA premise of `0002` §1 and the non-goals in `0001` §3.11. §3.0 states what is and is not used: no ERC-4337, no EntryPoint, no bundler, no Alto, no `UserOperation`, no paymaster. §3.4 specifies account creation. Records that a contract account cannot produce an EIP-2612 permit, so the owner path is `execute(approve)` then `router.pay`. |

---

## 1. Problem Statement

The user's funds sit in an **EOA**. Spending is authorized by an ECDSA signature. A future quantum computer recovers an ECDSA key from a public key, so the owner's address becomes forgeable. A merchant receipt cannot prevent that: the money has already moved.

The place a forgery can be refused is where the money leaves. That is a contract that checks an ML-DSA-65 signature before it transfers.

**What already exists and does not need to change.** `PhilaePayRouter` was read before this plan was written:

```solidity
} else if (!SignatureChecker.isValidSignatureNow(payment.account, digest, signature)) {
    revert NotAuthorizedSigner(payment.signer);
...
_requireAllowance(payment.account, payment.amount);
asset.safeTransferFrom(payment.account, payment.to, payment.amount);
```

`SignatureChecker` already accepts an ERC-1271 contract account, and the router already pulls funds from `payment.account` with `safeTransferFrom` under an allowance. That means:

- no router change,
- no session change,
- no ERC-4337, no bundler, no EntryPoint, no `UserOperation`,
- the agent session that exists today keeps working unchanged when `payment.account` becomes the smart account.

The only thing missing is the contract account itself, and the fact that today `payment.account` can only be an EOA because the funds live in one.

## 2. Definition of Done

1. User funds live in a smart account contract, not an EOA. The address is derived from the owner ML-DSA public key and is known before deployment.
2. An owner spend succeeds only with an ML-DSA-65 signature verified on chain through the router's existing ERC-1271 path.
3. **Account creation is specified end to end**: deterministic address, factory, initcode, when it is deployed, who pays, what happens when funds arrive before deployment, and how a redeploy is rejected.
4. The existing agent session works against the smart account with no contract change, and its bounds still hold: allowlisted payouts, per-payment, daily and total caps, expiry, gasless revoke.
5. No admin, upgrade or arbitrary-call path can move funds without an owner ML-DSA signature.
6. No ERC-4337 component is introduced. The relayer stays the only submitter, exactly as it is today.
7. Contracts compile with `solc 0.8.24`, `evm_version = "shanghai"`, runtime code under 24,576 bytes.
8. ML-DSA-65 verification cost is measured on Aevum with `eth_estimateGas` and a real transaction, recorded in `docs/EVIDENCE.md`.
9. One end-to-end flow works on Aevum: create account, fund it, owner pays a merchant through the router, agent pays a bill inside caps, agent payment outside caps reverts, revoke stops the agent.
10. `forge test`, `forge fmt`, Shanghai opcode check and `make audit` pass with no unresolved high or medium finding.

## 3. Feature Description

### 3.0 What we use, and what we do not

This section exists because two different answers were given earlier. This is the only one that stands.

| Question | Answer |
|---|---|
| Does ML-DSA require ERC-4337? | **No.** ML-DSA is a signature scheme. ERC-4337 is a transaction-entry standard. They are unrelated. |
| Do we deploy an EntryPoint account? | **No.** |
| Do we use a bundler or Alto? | **No.** |
| Do we send `UserOperation` / `handleOps`? | **No.** |
| Is a paymaster involved? | **No.** |
| Where does the ML-DSA key live? | In the device vault, derived from the seed. |
| Where is ML-DSA verified? | **On chain, inside the account contract**, reached by the router through ERC-1271. |
| Who submits the transaction? | The existing relayer, with `RELAYER_PRIVATE_KEY`. |
| Who holds funds? | The account contract. |
| Does the router change? | **No.** It already uses `SignatureChecker` and `safeTransferFrom`. |
| Does the agent session change? | **No.** It already keys on `payment.account`. |

The one technical consequence that must be stated: **a contract account cannot produce an EIP-2612 permit**, because tUSD8's `permit` recovers an ECDSA signer with `ecrecover`. So the owner path for a smart account is:

```text
1. account.execute(tUSD8, 0, approve(router, amount), mlDsaSignature)
2. router.pay(Pay, mlDsaSignature)
```

Step 1 sets the allowance the router requires at `_requireAllowance`. `payWithPermit` is only used by an EOA owner, never by the account.

### 3.1 Roles

Three roles. There is no bundler and no EntryPoint in this design.

| Role | Signature | Signs when | Can move funds | Bounded by |
|---|---|---|---|---|
| **Owner** | ML-DSA-65 | once per grant, and once per direct payment | yes, to any address, and through the router | nothing but its own signature |
| **Agent** | ML-DSA-65 | every agent payment, against a grant the owner signed once | yes, through the router only | allowlisted payout per merchant, per-payment cap, daily cap, total cap, expiry |
| **Relayer** | secp256k1 | every transaction it submits | no | carries bytes it cannot alter; has no admin function and no allowance |

The owner signs **once**. The grant fixes the agent's authority; after that the owner does not appear again until the next grant or a revoke. The agent signs each payment against that grant.

Rules that make the claim hold:

- No ECDSA anywhere in an authorization. Owner is ML-DSA, agent is ML-DSA, session identity is a `bytes32 pkHash`.
- The agent's only spending path is the router, which checks the grant and the pinned payout. The agent cannot call `execute` on the account.
- The relayer has no privilege. It cannot change `to`, `amount`, `merchantId` or any signed field, because all of them are covered by the ML-DSA signature. A compromised relayer costs its own gas and can censor, but cannot move funds.
- Stop stays off-chain, unchanged.

**The one secp256k1 signature that remains:** the protocol-level signature of the transaction the relayer submits. It is the Ethereum wire format, not an authorization over funds. Until Aevum has native PQ transactions there is no alternative, and it grants no custody. A relay-submitted payload is self-contained, so any other relayer can submit the same signed bytes.

### 3.2 Key derivation

```text
BIP39 mnemonic (24 words)
  -> seed
  -> HKDF-SHA256(seed, info = "philaepay/mldsa65/v1", salt = "philaepay")
  -> 32-byte ML-DSA-65 seed
  -> public key (1952 bytes); private key stays in the device vault
  -> pkHash = keccak256(publicKey)
  -> account = CREATE2(factory, keccak256(abi.encode(impl, pkHash, ownerSalt)), 0)
```

- ECDSA and ML-DSA never share key material.
- The seed is never sent to the backend and never logged.
- Word count is Open Decision D-2.

### 3.3 Account behaviour

Only two external capabilities are needed:

- `isValidSignature(bytes32 hash, bytes signature)` — ERC-1271. The router calls this once per payment through `SignatureChecker`. It returns the ERC-1271 magic value only if the ML-DSA signature verifies.
- `execute(address target, uint256 value, bytes data, bytes ownerSignature)` — lets the account call `tUSD8.transfer`, `approve(router, amount)` and the router's `pay` **as the account**, which is what `safeTransferFrom` requires.

Everything else the router already does. The account does not need `validateUserOp`, `handleOps`, an EntryPoint, or a paymaster deposit.

### 3.3a Agent grant

The owner signs the grant once. Everything the agent may do is fixed there:

```text
grant {
  account, agentPkHash, agentId,
  perPaymentCap, dailyCap, totalCap,
  categoryMask, expiresAt, nonce, deadline,
  merchantIdsHash
}
signed once by the owner's ML-DSA key
```

- `agentPkHash` is a `bytes32`, not an `address`. The router stores the session keyed by `pkHash`, checks the agent's ML-DSA signature against it on every payment, and never calls `ecrecover` for an agent.
- The agent key is generated on the backend and stored there. This is stated plainly: **a compromised backend can spend up to the remaining cap, to allowlisted payouts only, never to an attacker address.**
- The grant is a single owner signature, not a signature per payment.
- The allowance the router checks is `tUSD8.allowance(account, router)`, set once by `execute(approve(router, totalCap))`, also signed by the owner. A contract account cannot produce an EIP-2612 permit, so `payWithPermit` is not used for it.
- Revoke clears the session. It is a safe action, so it may be submitted by the owner or by any funded address using the signed revoke payload.

### 3.4 Account creation

This is the part the previous draft only gestured at.

**Address is fixed before deployment.**

```text
salt     = keccak256(abi.encode(impl, pkHash, ownerSalt))
initCode = abi.encodePacked(factory, factory.createAccount(impl, pkHash, ownerSalt))
address  = CREATE2(factory, salt, keccak256(initCode))
```

- Same seed and same `ownerSalt` always produce the same address on Aevum.
- `ownerSalt` defaults to `bytes32(0)`; a second account from one seed uses `1`, `2`, … so the account switcher keeps working.

**Who deploys, and when.**

- Deployment is bundled with the first owner action, not done at signup. The first session grant or the first payment includes `factory.createAccount(...)`, so the user pays one transaction through the relayer instead of two.
- The relayer submits. The user holds no tQDAY, same as today.
- The factory stores `pkHash` in the account's storage at creation, so the account is never initialized by a second call that could be front-run.

**Funds before deployment.**

- `balanceOf(accountAddress)` is an ERC-20 mapping entry, so tUSD8 can be sent to the counterfactual address before any bytecode exists.
- Deployment does not change the address, so the balance is available immediately after `CREATE2`.
- Native tQDAY sent to a counterfactual address is held by that account and becomes spendable after deployment.

**Redeploy protection.**

- `CREATE2` reverts if code already exists at the address.
- `isDeployed(account)` is a `getCode` check the backend and frontend both use, so neither builds deploy initCode for an account that already exists.

**Failure modes.**

| Case | Behaviour |
|---|---|
| Factory called twice with the same salt | reverts; the account already exists |
| First payment submitted before deploy | relayer includes the deploy in the same transaction |
| Funds sent after the address is known but before deploy | held by the token mapping; available after deploy |
| Wrong `impl` used in derivation | different address; the impl address is a constant in the frontend |
| Seed lost | no recovery in this plan (D-4) |

### 3.5 Gas

| Source | Figure | Status |
|---|---|---|
| `eth-act/ml-dsa-fv` README, ML-DSA-65 optimized | 3,509,486 typical, 4,721,203 proved worst case | VERIFIED against the repository README |
| `skalenetwork/mldsa-solidity`, measured locally with `forge test --match-test test_gas_interface_65` | 3,670,790 verify (3,777,334 as a transaction), key precomputed | VERIFIED, measured on this machine |
| Verifier runtime size | 24,049 B (eth-act opt65) | VERIFIED against the README |
| Account factory deploy, per account | unknown | UNVERIFIED |
| Aevum `eth_estimateGas` for owner payment and deploy | unknown | UNVERIFIED |

Every authorization now pays the ML-DSA cost: owner grant, owner payment and agent payment. The agent path is no longer cheap. This is the price of removing ECDSA from authorizations and must be stated in the pitch rather than hidden.

### 3.6 Where the keys live

The split is by who holds the key, not by how important it is.

**Infrastructure keys — all in AWS KMS.**

| Key | Key spec | Who uses it | Why it is in KMS |
|---|---|---|---|
| **Relayer key** | `ECC_SECG_P256K1`, `ECDSA_SHA_256` | The service that submits every transaction | It pays gas and appears as `tx.origin`. Leaking it burns the operator balance and lets an attacker censor; KMS removes key material from disk. |
| **Agent session key** | `ML_DSA_65`, `ML_DSA_SHAKE_256` | The executor, signing each agent payment | Signs while the user is offline. This is the key that authorizes money to move. |

Both are verified against the AWS KMS key spec reference: `ECC_SECG_P256K1` is supported with `ECDSA_SHA_256` and documented as the spec to use for cryptocurrencies; `ML_DSA_65` is supported with `ML_DSA_SHAKE_256`, keys are created and used inside FIPS 140-3 Level 3 validated HSMs, and the private key never leaves KMS.

Key policy for both:

- `Sign` allowed only for the executor role.
- Algorithm pinned: `ECDSA_SHA_256` for the relayer key, `ML_DSA_SHAKE_256` for the agent key.
- `MessageType` pinned: `DIGEST` for the relayer transaction hash, `RAW` or `EXTERNAL_MU` for the agent digest.
- Every call is recorded in CloudTrail with the principal that made it.
- Rotation is a new key: the relayer address changes, or the agent gets a new `pkHash` through a new owner grant.

The relayer still cannot move funds. Its key authorizes only the transaction envelope. It cannot alter `to`, `amount`, `merchantId` or any signed field, because those are covered by the owner's or agent's signature. A compromised relayer key costs gas and can censor. That is all.

**User keys — stay with the user.**

The owner key belongs to the user, so it is not in the operator's infrastructure. Putting it in the operator's KMS would make the product custodial without any security gain:

- It is derived from the seed, held in the device vault, decrypted only for a grant or a direct payment.
- KMS cannot help, because the user is present when it signs; there is no offline signing to protect.
- Moving it to KMS would let the operator sign an owner payment without the device. That contradicts the self-custody claim and `AGENTS.md` §3.2, which says the backend never receives, stores or derives a private key or seed phrase.

If the owner is meant to be custodial too, say so; the pitch claim and `AGENTS.md` §3.2 change with it.

**What KMS fixes, and what it does not.**

- Fixes the failure that actually loses money: private keys in a config file, a database row or a container env var.
- Does **not** remove trust in the executor as an actor: a compromised backend can still ask KMS to sign agent payments, up to the cap.
- The honest claim: **a stolen agent key cannot send funds anywhere except allowlisted payouts, up to the cap, before expiry; a stolen relayer key cannot move funds at all.** That sentence goes in `THREAT_MODEL.md` and in the pitch.

**Rotation and revocation.**

- Rotating the agent key is a new grant signed by the owner. No contract upgrade.
- Revoking clears the session; the old key then signs payloads the router rejects.

### 3.7 Out of scope

- No ERC-4337, no EntryPoint, no `UserOperation`, no bundler, no paymaster. The relayer in `backend/src/service/external/chain_service.go` remains the only submitter.
- The router changes: the session key becomes `bytes32 pkHash`, `_requireSessionAuthorized` verifies ML-DSA instead of `ECDSA.recover`, and the router is redeployed at a new address. The registry is unchanged.
- No receipt change.
- No Privy or third-party custody.

## 4. Impacted Files

```text
smart-contract/
├── lib/mldsa/                              [VENDOR] pinned verifier, never edited
├── src/
│   ├── PhilaePayRouter.sol                 [MODIFY] session key `bytes32 pkHash`, ML-DSA session check
│   ├── MerchantRegistry.sol                [UNCHANGED]
│   └── accounts/                           [NEW] every account-family contract lives here
│       ├── PhilaeAccount.sol               [NEW] ERC-1271 verification and execute
│       ├── PhilaeAccountFactory.sol        [NEW] CREATE2 deploy and address derivation
│       └── MLDSAVerifier.sol               [NEW] adapter over the vendored verifier
├── test/accounts/PhilaeAccount.t.sol       [NEW]
├── test/accounts/PhilaeAccountFactory.t.sol [NEW] address determinism, redeploy, prefunded address
├── test/accounts/MLDSAVerifier.t.sol       [NEW] vector and gas
└── test/fork/AevumAccount.t.sol            [NEW] real tUSD8 on a fork
backend/
├── src/indexer/indexer.go                  [MODIFY] transfers to and from account addresses
├── src/service/customer/account_service.go [MODIFY] balance for an account address
├── src/service/customer/relay_service.go   [MODIFY] submit owner payment, with deploy when needed
├── src/model/account_deployment.go         [NEW] address, deploy tx, deploy block
└── src/repository/account_repository.go    [NEW] lookup by address
frontend/
├── lib/mldsa.ts                            [NEW] derivation, keygen, sign
├── lib/account.ts                          [NEW] counterfactual address, initCode, execute call
├── lib/vault.ts                            [MODIFY] store ML-DSA seed
└── app/app/unlock/page.tsx                 [MODIFY] unlock the ML-DSA vault
docs/
├── plans/0001-theme-and-scope.md           [MODIFY] §3.11 removes the two non-goals
├── plans/0002-contracts.md                 [MODIFY] EOA premise replaced, version bumped
└── EVIDENCE.md                             [MODIFY] gas, vectors, transactions
```

Reuse check for `[NEW]`:

- `PhilaePayRouter.sol` was read. It already accepts ERC-1271 and already pulls under an allowance, so no router change is proposed.
- `service/agent/session_service.go` and the router session code were read. They do not change, because the session already keys on `payment.account`.
- `lib/vault.ts` already stores an encrypted seed; the ML-DSA seed goes in the same record.
- `lib/recovery.ts` already holds seed and derivation indices; derivation is extended, not duplicated.

## 5. Code Shape

**New** — `PhilaeAccount.sol`

```solidity
function isValidSignature(bytes32 hash, bytes calldata signature) external view returns (bytes4);
function execute(address target, uint256 value, bytes calldata data, bytes calldata ownerSignature) external;
```
Responsibility: verify ML-DSA, then execute from the account. Nothing else.

**New** — `PhilaeAccountFactory.sol`

```solidity
function createAccount(address impl, bytes32 pkHash, bytes32 ownerSalt) external returns (address account);
function accountAddress(address impl, bytes32 pkHash, bytes32 ownerSalt) external view returns (address);
function isDeployed(address account) external view returns (bool);
```
Responsibility: deterministic address and one-time deployment.

**Before** — `backend/src/service/external/chain_service.go`

```go
func (client *RPCClient) Send(ctx context.Context, to string, amount uint64) (string, error)
```
It builds `tUSD8.transfer` and sends it from the backend's own key, so the sender is the relayer, not the user's account.

**After** — same responsibility, the call targets the account:

```go
func (client *RPCClient) Send(ctx context.Context, account string, to string, amount uint64) (string, error)
```
It builds `PhilaeAccount.execute(tUSD8, 0, transfer(to, amount), ownerSignature)`. Token movement still comes from the account; the relayer only transports.

**Call flow**

```text
owner payment
  browser: ML-DSA sign(payDigest)
  -> POST /customer/checkout/relay
  -> relayer: if !isDeployed(account) include factory.createAccount, then router.pay(...)
  -> router: SignatureChecker -> account.isValidSignature  (ML-DSA verify)
  -> router: safeTransferFrom(account, payout, amount)

plain send
  browser: ML-DSA sign(executeHash)
  -> relayer: account.execute(tUSD8, 0, transfer(to, amount), signature)

agent payment
  agent ML-DSA key: sign(payDigest) against the owner-signed grant
  -> relayer: router.pay(...)
  -> router: session policy, pinned payout, caps
  -> router: safeTransferFrom(account, payout, amount)
```

**Deleted** — none. The EOA path stays behind a flag until §8 passes.

## 6. UI/UX Changes

None by design. Onboarding, unlock, Home, Pay, Receive, Bills, Statement and agent screens keep the design in `docs/design/`. Visible differences are content only: Home and the Receive QR show the account contract address.

## 7. Flowchart

```mermaid
sequenceDiagram
  participant U as Owner device
  participant R as Relayer
  participant F as PhilaeAccountFactory
  participant A as PhilaeAccount
  participant P as PhilaePayRouter
  participant T as tUSD8

  U->>U: derive ML-DSA key, unlock vault
  U->>R: signed Pay
  R->>F: createAccount(impl, pkHash, salt) if not deployed
  F->>A: CREATE2
  R->>P: pay(Pay, signature)
  P->>A: isValidSignature(hash, signature)
  A-->>P: ERC-1271 magic value
  P->>T: safeTransferFrom(A, payout, amount)
```

## 8. Verification Plan

| Invariant | Test |
|---|---|
| Address is identical before and after deployment | `TestFactory_DeterministicAddress` |
| Two deploys of the same salt revert | `TestFactory_RejectsRedeploy` |
| tUSD8 sent to the counterfactual address is spendable after deploy | `TestFactory_PrefundedAddress` |
| A valid owner ML-DSA signature authorizes a payment through the router | `TestAccount_OwnerPayment` |
| A tampered signature is rejected by the router | `TestAccount_RejectsTamperedSignature` |
| No ECDSA signature can authorize an owner payment | `TestAccount_RejectsEcdsaOwner` |
| No ECDSA signature can authorize an agent payment | `TestAccount_RejectsEcdsaAgent` |
| Session keyed by `pkHash`, not `address` | `TestSession_KeyedByPkHash` |
| The agent session works against the account with no router change | `TestAccount_SessionUnchanged` |
| Agent payment outside the allowlist reverts | `TestSession_RejectsUnlistedPayout` |
| Agent payment above any cap reverts | `TestSession_RejectsCaps` |
| Revoke stops the agent and moves no funds | `TestSession_RevokeIsSafe` |
| No function moves funds without an ML-DSA owner signature | `TestAccount_NoFundPathWithoutOwner` |
| Verifier passes a vector and rejects a tampered one | `TestVerifier_Vectors` |
| Verifier fits under 24,576 bytes and is Shanghai-clean | `TestVerifier_SizeAndOpcodes` |
| Real tUSD8 payment on a fork | `AevumAccount.t.sol` |
| Gas measured on Aevum | recorded in `docs/EVIDENCE.md` |

## 9. Open Decisions

| ID | Decision | Blocks | Proposal |
|---|---|---|---|
| D-1 | Verifier: `eth-act/ml-dsa-fv` or `skalenetwork/mldsa-solidity` | contracts, gas | `eth-act` for the proved gas bound; fall back to `skalenetwork` if it cannot run on Shanghai |
| D-2 | Seed length: 12 or 24 words | onboarding, claim wording | 24 words |
| D-3 | Deploy at signup or on first action | account creation, gas | on first action, bundled with the first signed payment |
| D-4 | Recovery when the seed is lost | onboarding copy | not in this plan; state it as unavailable |
| D-5 | Whether the EOA path is removed or kept behind a flag | rollout | keep behind a flag until §8 is green, then remove |
| D-6 | Second owner key as recovery signer | account creation | register a second `pkHash` at creation so either key can authorize |
| D-7 | Agent key custody | executor | AWS KMS `ML_DSA_65`; encrypted-at-rest only as fallback |
