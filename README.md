<div align="center">

# PhilaePay

### Stablecoin payments you and your AI agent can actually read, on QDay Aevum

[![Solidity](https://img.shields.io/badge/Solidity-0.8.24-363636?logo=solidity)](https://soliditylang.org/)
[![Foundry](https://img.shields.io/badge/Foundry-Framework-yellow)](https://book.getfoundry.sh/)
[![Go](https://img.shields.io/badge/Go-Gin-00ADD8?logo=go)](https://go.dev/)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)](https://nextjs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-GORM-4169E1?logo=postgresql)](https://www.postgresql.org/)

**PhilaePay turns tUSD8 transfers into a readable statement. Every payment carries a merchant-signed receipt bound to the transfer on-chain, and an agent pays your bills inside limits the contract enforces.**

[Frontend](./frontend) · [Backend](./backend) · [Smart Contracts](./smart-contract) · [Design](./docs/design) · [Plans](./docs/plans)

<br/>

<img src="https://img.shields.io/badge/Chain-Aevum%20Testnet%2044005-c8102e?style=for-the-badge" alt="Aevum Testnet"/>
<img src="https://img.shields.io/badge/Token-tUSD8-16110e?style=for-the-badge" alt="tUSD8"/>
<img src="https://img.shields.io/badge/Agent-Capped%20Session-1f7a4b?style=for-the-badge" alt="Capped Session"/>
<img src="https://img.shields.io/badge/Receipts-on--chain%20digest-ff007a?style=for-the-badge" alt="Receipt Digest"/>

</div>

---

## Overview

A normal stablecoin transfer tells you an address and an amount. PhilaePay turns the same transfer into a row you can read: merchant, category, amount, time, and a receipt you can verify.

Each payment is a `Pay` authorisation signed by the wallet and submitted by a relayer, so the user never holds gas. The router pulls tUSD8 under that signature and an allowance, recomputes the receipt digest on-chain with `abi.encode`, and emits it. The backend verifies the digest and the merchant signature with the merchant key that was active at the payment block, so a row is only shown as `verified` when it really is.

The agent is not a chatbot with a wallet. It reads verified receipts and asks the owner a question before it acts. Its authority is a session on the router: an allowlist of merchant payouts, per-payment, daily and total caps, a category mask, an expiry, and a gasless revoke. If the owner says stop, the next executor payment is rejected on-chain.

The product surface:

- **Onboarding** — email or recovery phrase, browser-generated key, device password, import and multi-account switch.
- **Home** — balance, agent card with session usage, recent activity with `Verified` and `No receipt` tags.
- **Pay** — scan a merchant QR, paste an address, or pay a merchant you already paid.
- **Receive** — your address as a QR, faucet for test tUSD8.
- **Bills** — subscriptions and utilities, autopay per bill, last three verified charges.
- **Statement** — in, out, net, categories, and who paid: you or the agent.
- **Receipt** — items, digest, merchant key, transaction on Aevum.
- **Agent** — findings, caps, revoke, and a chat that asks before it pays.

## Architecture

```mermaid
flowchart TB
  User[User Wallet] --> Frontend[Next.js App Router]
  Frontend --> API[Go API<br/>Gin + GORM]

  API --> DB[(PostgreSQL)]
  API --> Chain[Aevum Testnet RPC<br/>HTTPS only]
  API --> Indexer[Indexer<br/>1,000-block chunks]
  Indexer --> Chain
  Indexer --> DB

  Frontend --> Wallet[viem + EIP-6963]
  Wallet --> Router[PhilaePayRouter]
  Router --> Registry[MerchantRegistry]
  Router --> Token[tUSD8 ERC-20]

  Relayer[Backend Relayer] --> Router
  Session[Agent Session] --> Router
```

## Flow

```mermaid
sequenceDiagram
  participant U as User
  participant F as Frontend
  participant B as Backend
  participant R as PhilaePayRouter
  participant M as Merchant
  participant A as Agent

  U->>F: sign Pay (EIP-712)
  F->>B: submit signed payment
  B->>R: payWithPermit(Pay, signature, permit)
  R->>M: tUSD8 transfer to pinned payout
  R-->>B: ReceiptPaid(digest)
  B->>B: verify digest and merchant key at block
  M-->>B: signed receipt
  A->>B: read verified receipts and bills
  A-->>U: asks before paying a renewal
  U->>B: stop
  B->>B: decision recorded, no transaction
  A->>R: pay(renewal, decisionHash) inside caps
```

## Agent system

The agent has no key to your funds beyond the session you grant it. That session is enforced by `PhilaePayRouter`, not by the backend:

- only merchants on the allowlist, each with a payout pinned at grant time,
- per-payment cap, daily cap and total cap,
- category mask and expiry,
- revoke by signature, with no gas.

The backend analyzer reads verified receipts and asks one question at a time. A stop is an off-chain decision: it records a decision hash and refuses future renewals. Only an executor payment puts `decisionHash` on-chain, and only after the owner answers.

## Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, viem, TanStack Query, Tailwind |
| Backend | Go 1.26, Gin, GORM, PostgreSQL, go-ethereum |
| Smart contracts | Solidity 0.8.24, Foundry, OpenZeppelin, `evm_version = shanghai` |
| Data | Aevum testnet indexer, merchant registry events, tUSD8 transfers |
| Network | QDay Aevum Testnet, chain `44005` |

## Repository

```text
frontend/        Next.js App Router: onboarding, home, pay, receive, bills, statement, receipt, agent
  app/app/                 authenticated routes under the /app group
  components/              screen, cards, sheets, nav, pay flow
  hooks/                   TanStack Query reads and mutations
  lib/                     API client, chain signing, vault, QR, types
backend/         Go API: auth, account, activity, statement, bills, checkout, agent
  src/http/handlers/       one file per module, matching route scopes
  src/http/routes/         public, customer and agent routers
  src/service/             business workflows, by scope
  src/service/external/    outbound chain client
  src/repository/          the only code that touches the database
  src/model/               one entity per file
  src/indexer/             transfer and receipt event poller
  src/tests/               the only place mocks and test data live
smart-contract/  Foundry project: PhilaePayRouter, MerchantRegistry, mocks, tests
docs/            design reference and implementation plans
```

## Contracts

| Contract | Purpose |
|---|---|
| `PhilaePayRouter` | Enforces the signed `Pay`, session policy, merchant binding, allowance and receipt digest. Holds no funds. |
| `MerchantRegistry` | Merchant payout, allowed categories, and `keccak256` of the merchant signing key. |

Deployed on Aevum Testnet behind `ROUTER_ADDRESS` and `REGISTRY_ADDRESS`. Addresses and deploy block are recorded in `backend/.env`.

## Quick Start

```bash
cd smart-contract
forge build
forge test
```

```bash
cd backend
cp .env.example .env      # RPC, token, router, registry, database
go run .
```

```bash
cd frontend
cp .env.example .env.local  # NEXT_PUBLIC_API_URL, router and token addresses
npm install
npm run dev
```

The API is served under `/api/v1/<scope>/<endpoint>`, with the scopes `public`, `customer` and `agent`. The frontend calls it through `lib/api.ts` only; no component fetches directly.

## Notes

- The account is an EOA. The router pulls from it under a signed `Pay` and an allowance; it never takes custody.
- Aevum has no WebSocket RPC. The indexer polls over HTTPS and chunks `eth_getLogs` at 1,000 blocks.
- Contracts are compiled for Shanghai. Cancun opcodes do not exist on Aevum.
- Receipts are post-quantum signed by the merchant with ML-DSA-65. The payment account stays ECDSA.
- Implementation plans are in [`docs/plans/`](./docs/plans).

## License

MIT
