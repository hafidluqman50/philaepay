# PhilaePay — Demo Video Matches the Real Code

| | |
|---|---|
| **Version** | 1.1 |
| **Status** | Draft for review |
| **Date Created** | 2026-12-09 |
| **Last Updated** | 2026-12-10 |

| Version | Date | Change |
|---|---|---|
| 1.1 | 2026-12-10 | Row 9 resolved: no merchant receipt signature exists anywhere. New §3.1 lists the app and landing strings that claim one. |
| 1.0 | 2026-12-09 | Audit of every claim in the current demo film against the repository, and the plan to re-record it from the real app. |

---

## 1. Problem Statement

The current demo film (Remotion, 38.5 s) is built from **prototype** captures (`docs/design/screens/*.png`) with prototype data (Harvest Market, Northside Coffee, CloudBox, balance 0.42). Some of what it shows is not what the code does today. A judge who opens the app after watching the film must see the same thing.

## 2. Scope

In: the film's screens, copy and story; the card-back text that is also in the app.
Out: new product features. The film shows what exists; it does not wait for features unless §10.1 says so.

## 3. Feature Description — claim audit

| # | Film shows / says | Code today | Verdict |
|---|---|---|---|
| 1 | "Every payment is signed with a post-quantum key" | Owner pays through `PhilaeAccount.executeDigest`, signed on device with ML-DSA (`frontend/lib/chain.ts` → `lib/mldsa.ts` `signDigest`) | True (owner path) |
| 2 | "ML-DSA-65 · Checked on Aevum" | `PhilaeAccount.isValidSignature` calls `MLDSAVerifier` on chain (`smart-contract/src/accounts/`) | True. Deployed verifier address `UNVERIFIED` in this audit |
| 3 | "No ECDSA key can move this money" | `PhilaeAccount.sol:17` "No ECDSA anywhere"; relayer secp256k1 key has no authority over funds (0005 v1.4) | True |
| 4 | Card back: "Your brake key can freeze it from the app at any time." | No brake / freeze in contracts, backend or app (grep: none). The same line is in `frontend/components/card/MetalArt.tsx:235` | **False** — remove from film and app |
| 5 | Agent "pays your bills inside hard limits", chat shows "City Power paid by agent" | 0010 §3.1–3.3: session key mismatch, no grant UI, no renewal worker → the executor refuses every payment today | **Not true yet** — until 0010 ships |
| 6 | Limits 0.06 / 0.10 / 0.30 until 31 Dec | Values live in landing copy and backend test fixtures (`tests/external/session_test.go`), not in a granted session | Illustrative, not live |
| 7 | "It asks before it stops one" (CloudBox stop) | Stop is enforced (`stopped bill` check in the executor); subscription detection asks to track (`subscription_service.go`). The CloudBox data is prototype | Mechanism true, data prototype |
| 8 | Pay Northside Coffee 0.011, receipt Harvest Market #3 | Merchants come from `MerchantRegistry` on chain; those names exist only in the landing copy and `backend/src/tests/mock/chain.go` | Prototype data. Registered testnet merchants `UNVERIFIED` |
| 9 | Receipt "signed by the shop" (ML-DSA-65) | `MerchantRegistry` stores a `publicKeyHash`, but no code verifies a merchant signature on a receipt. The router only recomputes and compares the digest (`_requireReceiptDigest`). The indexer sets `status = "verified"` whenever `ReceiptPaid` is emitted (`indexer.go:214`). Post-quantum signatures exist for the owner (`PhilaeAccount` → `MLDSAVerifier`), the agent (`_isValidMLDSASignature`), login and account deploy | **False**: the receipt is a digest bound by the payer's PQ signature, not a merchant signature |
| 10 | Physical metal card | Shown as "Roadmap · not in demo" in the app | True as labelled |
| 11 | Screens | Prototype captures, not the running app (no `AccountSwitcher`, prototype numbers) | Replace with real captures |

### 3.1 Strings that claim a merchant signature (same fix as row 9)

| File | Line | Text |
|---|---|---|
| `frontend/app/page.tsx` | 71 | "Post-quantum receipts" |
| `frontend/app/page.tsx` | 77 | "a receipt signed by the merchant" |
| `frontend/app/page.tsx` | ~160 | "Receipts are signed with ML-DSA-65" |
| `frontend/app/app/receipts/[digest]/page.tsx` | 140 | "Signed by the merchant with ML-DSA-65, checked against the key registered when you paid" |
| `frontend/components/pay/PayConfirmSheet.tsx` | 209 | "The shop signs your receipt." |
| `frontend/components/landing/Faq.tsx` | 12, 15 | "no merchant signature to check"; "Merchants sign receipts with ML-DSA-65" |
| `frontend/components/landing/AgentDemo.tsx` | 18 | "a usage record signed by CloudBox" (usage attestations are out of scope in 0010) |

Decision needed (§10.5): reword these to what is true, or implement merchant receipt signatures.

## 4. Impacted Files

- `remotion/src/timeline.ts`, `src/Overlay.tsx`, `public/screens/*` (film, outside the repo) [MODIFIED]
- `frontend/components/card/MetalArt.tsx` [MODIFIED] — remove the brake-key line (row 4)
- A capture script for the real app [NEW] — location to be decided (§10.4)

## 5. Code Shape

`MetalArt.tsx`, `variant === 'back'`:
- **Before:** two lines of copy, the second "Your brake key can freeze it from the app at any time."
- **After:** one line, "Money leaves this account only with your ML-DSA-65 signature, checked on Aevum." The second line is deleted, not reworded.

No other code until approved.

## 6. UI/UX Changes

The film is re-recorded from the real app on Aevum testnet with one demo account that has real activity:
1. Onboarding (email or recovery phrase) → Home with the real balance and the metal card.
2. Pay a registered merchant → ML-DSA signing → confirmed on Aevum → receipt.
3. Statement.
4. Agent: only what works when recorded (§10.1).
Overlay copy changes only where a row in §3 is false or unverified.

## 7. Flowchart

```
fix MetalArt copy ─▶ demo account funded + merchant(s) registered on testnet
  ─▶ app running (frontend + API) ─▶ Playwright capture of each step ─▶ film timeline rebuilt on the real captures
  ─▶ claims re-checked against §3 ─▶ render
```

## 8. Definition of Done

- Every screen in the film is a capture of the running app.
- Every on-screen claim maps to a row in §3 marked True.
- The brake-key line is gone from the film and the app.

## 9. Verification Plan

- Row 2: read the verifier address the account factory uses on testnet.
- Row 8: list `MerchantRegistered` events on testnet.
- Row 9: find (or not) the merchant-signature check; the film says "signed by the shop" only if it exists.
- Watch the film beside the app, step by step.

## 10. Open Decisions

1. **Agent scene:** record after 0010 ships (the agent really pays), or now with only what works (it reads, explains and asks)?
2. **Demo data:** which testnet account and which registered merchants should appear?
3. **Where it runs:** capture against a deployed URL (which?) or against `next dev` + the API on your machine?
4. **Capture script:** inside the repo (e.g. `frontend/scripts/`) or outside it with the film?
5. **Merchant receipts:** reword every string in §3.1 to "receipt digest bound on-chain", or build merchant ML-DSA receipt signing and verification (a new plan)?
