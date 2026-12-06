# Backend

Clearing service for Kliring. It stores co-signed IOUs off-chain, exposes pool state, and submits the settlement transaction.

Stack: Express + TypeScript + SQLite (`better-sqlite3`) + viem.

Layering, fixed by `AGENTS.md`:

```
handlers -> services -> repositories
```

Endpoints, fixed by `docs/plans/0003-backend-settlement.md`:

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/ious` | Verify both signatures, store one IOU |
| `GET` | `/pool` | Members, collateral, lines, stored IOUs, previewed net positions |
| `POST` | `/settle` | Build and submit `settle(ious, signatures)` |
| `GET` | `/settlements/:hash` | Settlement status and transaction hash |

No code is written here until plan `0003` is approved.
