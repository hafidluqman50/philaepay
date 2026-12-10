# PhilaePay — Landing Page Redesign with Motionsites

| | |
|---|---|
| **Version** | 1.4 |
| **Status** | Implemented, not committed |
| **Date Created** | 2026-12-09 |
| **Last Updated** | 2026-12-10 |

| Version | Date | Change |
|---|---|---|
| 1.4 | 2026-12-10 | Implemented by Claude (uncommitted). Checked in the browser at 1440 and 390 wide against the running dev server; typecheck of the changed files passes in a stub project (TS7 binary is missing in the VM). Not done yet: `Landing.dc.html` and screens `25-landing-desktop.png` / `26-landing-mobile.png` (the plan named 29/30 by mistake) still show the old design; `MerchantForm` still offers a "signing key" choice, left untouched as scoped. The phone story is desktop-only; on phones the steps show without the phone. |
| 1.3 | 2026-12-10 | Versions renumbered to start at 1.0. Owner: Claude codes now; in-app false strings fixed in this change. Direction set by the owner: the landing follows the motion language of the PhilaeAd film and carries the PhilaePay logo. No Motionsites code is fetched (no account, no paid plan); sections are our own code, informed by the free designs in §3.4. No new animation library. §4 to §10 filled in. Landing copy corrected to the claim audit in plan 0012. |
| 1.2 | 2026-12-10 | Design mock built from the shortlist (mix and match, own code, PhilaePay tokens): https://claude.ai/artifact/LpCksi1bTDKzyzMJuMhLwN. Sections: Vaultra-style lattice sphere with the metal card (hero), problem panels, Zapline-style red horizon arc with three app screens (how it works), agent limits with the chat screen, Vexor-style smoke card around the merchant form, Solace-style halftone FAQ, footer. Without an account, motionsites.ai allows one prompt copy per visit, so the other designs were used from their public description and preview only. No repo code changed. |
| 1.1 | 2026-12-10 | Source corrected to MotionSites Studio (`studio.motionsites.ai`), not `motionsites.dev`. Owner chose: dark and cinematic, free designs only, no paid plan. §3.4 shortlists free designs found in the Studio gallery. |
| 1.0 | 2026-12-09 | Pre-plan. Records how Motionsites works, what blocks the search today, and the questions that must be answered before any block is named. No block is chosen yet. |

---

## 1. Problem Statement

The owner wants the landing page (`frontend/app/page.tsx`) redesigned from Motionsites components instead of the current hand-built sections. A block may only be named in this plan if it was found by searching the Motionsites library, never invented.

## 2. Scope

In: `/` (landing) only — hero, how it works, agent, merchants (with `MerchantForm`), FAQ, footer.
Out: everything under `/app`, the API, the contracts.

## 3. Feature Description

### 3.1 How Motionsites works (verified from its source repo `kvalen-code/motionsites-dev`, README)

| Tool | Auth | Returns |
|---|---|---|
| `search_prompts` | none | matching blocks: title, description, preview, whether it ships code, tier |
| `get_prompt` | API key + **permanent (lifetime) pass** | prompt body for blocks without code |
| `fetch_blocks` | API key + **permanent pass** | signed download URLs + dependency list |
| `get_scaffold` | API key + **permanent pass** | starter template clone URLs |

A yearly pass returns `{"error":"membership_required","tier":"lifetime"}` on MCP fetch calls. Library: React + TypeScript + Tailwind, with Framer Motion / Motion, GSAP and Lucide.

### 3.2 What blocks this plan today

1. **Network.** `motionsites.dev` and `studio.motionsites.ai` are refused by the network allowlist in both the cloud workspace and the desktop VM (`403 host is not on the allow list`). `claude mcp add motionsites --scope user --transport http https://studio.motionsites.ai/api/mcp` was run; the health check fails for the same reason.
2. **Membership.** Searching is free; downloading any block's code needs a Motionsites API key **and** a lifetime pass (from USD 69 for the Motionsites tier, per the README pricing table — the site is authoritative). `UNVERIFIED` whether the owner has one.
3. **Endpoint.** The README documents `https://motionsites.dev/api/mcp`; the owner gave `https://studio.motionsites.ai/api/mcp`. `UNVERIFIED` that they are the same service.

### 3.4 MotionSites Studio: free designs shortlist (v1.1)

Source: `studio.motionsites.ai` gallery, browsed 2026-12-10 without an account. Studio has about 730 designs; about 330 have no premium crown. Its pricing FAQ says free designs never count against a plan's monthly quota. The MCP (`https://studio.motionsites.ai/api/mcp`) answers `401` without a Studio sign-in (OAuth). Whether a **free account** can download a free design's code is `UNVERIFIED` (§10.1).

Dark, cinematic, finance-relevant free designs:

| Section | Design (`/explore/<slug>`) | Why |
|---|---|---|
| Hero | `vaultra-hero`: dark, glowing dot-lattice sphere, crypto finance | The dotted sphere reads as the ML-DSA lattice; recolour violet to `--pp-red` |
| Hero (alternative) | `cobalt-hour`: "Move payments forward together", deep blue, photo-led | Payments copy, cinematic; needs our own image |
| Global / Aevum | `sellix`: "Cross-border finance", dotted globe | Section on paying anyone, anywhere, on Aevum |
| Product | `zapline-cta`: glowing arc over an app dashboard | Frame for the real app screens or the 3D phone |
| Merchant apply | `vexor-cta`: smoke gradient card with email field | Wraps `MerchantForm` |
| FAQ + footer | `solace-faq`: halftone FAQ accordion and footer | Replaces `Faq.tsx` and the footer |

Rejected (light or off-tone): `halo-usd-landing`, `trustflow`, `nuvo-landing`, `vaultshield`, `aurex-finance` (preview did not load).

Every design still has to be restyled to `tokens.css`, IBM Plex and inset rings (§3.3). The film's red/black look and the metal card stay the brand.

### 3.3 Conflicts with AGENTS.md that the redesign must resolve

- §3.3/§4 **Design is 1:1** with `docs/design/prototype/Landing.dc.html`. A redesign therefore changes the design source first; the code follows the approved design.
- §4 allows only IBM Plex 300/400/600, colours from `tokens.css`, radii 4/8/12, **no shadows** except 1px inset rings. Motionsites blocks ship their own type, colour, radii and shadows; every fetched block must be restyled to tokens.
- `framer-motion` / `motion` and `gsap` are not dependencies today (`frontend/package.json`). Adding them is a decision (§10).

## 4. Impacted Files

| File | Change |
|---|---|
| `frontend/components/brand/Logo.tsx` | [NEW] `LogoMark` (red tile, white "P" stroke with five lattice nodes, same geometry as the film) and `Logo` (mark + wordmark). Optional `animate` prop draws the stroke once on mount. |
| `frontend/app/icon.svg` | [NEW] favicon from the mark (Next.js file convention, no config). |
| `frontend/app/apple-icon.png` | [NEW] 180×180 PNG of the mark. |
| `frontend/components/landing/motion/Reveal.tsx` | [NEW] client wrapper: `IntersectionObserver` adds `.in` once; CSS does the rise and fade. |
| `frontend/components/landing/motion/Typed.tsx` | [NEW] client: types a line when it scrolls into view, caret blinks. |
| `frontend/components/landing/motion/Lattice.tsx` | [NEW] client canvas: the ML-DSA dot sphere from the film, slow turn, reacts to scroll; pauses off screen. |
| `frontend/components/landing/motion/Threat.tsx` | [NEW] client: the ECDSA card scramble → "PRIVATE KEY RECOVERED" → "Not on PhilaePay." sequence, played once on view. |
| `frontend/components/landing/motion/PhoneStory.tsx` | [NEW] client: pinned scroll section; one phone, real app screens swap and zoom into the part each step talks about, with a focus ring. |
| `frontend/public/landing/*.webp` | [NEW] real app screens captured from the running app on 2026-12-10 (home, confirm, confirmed, agent session, chat). |
| `frontend/app/motion.css` | [MODIFIED] keyframes for rise, draw, caret, ring; all inside `@media (prefers-reduced-motion: no-preference)`. |
| `frontend/app/page.tsx` | [MODIFIED] new section order (§6), logo in nav and footer, copy fixes (§6.2). |
| `frontend/components/landing/ui.tsx` | [MODIFIED] `wordmark` replaced by `Logo`. |
| `frontend/components/landing/Faq.tsx` | [MODIFIED] answers 12 and 15 reworded (plan 0012 §3.1). |
| `frontend/components/landing/AgentDemo.tsx` | [MODIFIED] line 18 reworded (plan 0012 §3.1). |
| `frontend/app/app/receipts/[digest]/page.tsx`, `frontend/components/pay/PayConfirmSheet.tsx`, `frontend/app/app/welcome/page.tsx` | [MODIFIED] in-app strings that claim a merchant-signed receipt reworded to the on-chain receipt digest (owner chose to fix them in this change). |
| `frontend/components/card/MetalArt.tsx` | [MODIFIED] the "brake key" line removed: no brake or freeze key exists in the code. |
| `docs/design/prototype/Landing.dc.html`, `docs/design/screens/25-landing-desktop.png`, `26-landing-mobile.png` | [MODIFIED] the design source is updated in the same change so code and design stay 1:1. |

Untouched: `/app/*` logic (only the strings above), `MerchantForm.tsx` logic, the API, the contracts, `package.json`.

## 5. Code Shape

```tsx
// components/brand/Logo.tsx
export function LogoMark({ size = 28, animate = false }: { size?: number; animate?: boolean }) {
    // viewBox 0 0 120 120; rect rx 28 fill var(--pp-red); path "M30 100V20H70A20 20 0 0 1 70 60H30"
    // stroke white 9, round caps; nodes at (30,100) (30,20) (70,20) (90,40) (70,60) (30,60) r 8
}
export function Logo({ size = 28 }) { /* <LogoMark/> + "Philae<span class=text-red>Pay</span>" */ }
```

```tsx
// components/landing/motion/Reveal.tsx  ('use client')
export function Reveal({ children, delay = 0, as: Tag = 'div' }) {
    // ref + IntersectionObserver({ threshold: .2 }); on enter: el.classList.add('in'); observer.disconnect()
}
```

Rules kept: IBM Plex 300/400/600 only; colours only from `tokens.css` (glows are `radial-gradient` of `--pp-red` with `color-mix`, not `box-shadow`); radii 4/8/12 (the logo tile keeps its own radius, it is artwork); no shadows except 1px inset rings; four-space indent, single quotes. Every animation stops under `prefers-reduced-motion: reduce` and the page reads complete without JavaScript.

## 6. UI/UX Changes

### 6.1 Section order (film scene → landing section)

| # | Section | Film scene it follows | Motion |
|---|---|---|---|
| 1 | Nav | brand | Logo mark draws once; nav stays sticky |
| 2 | Hero: "Stablecoin payments you and your AI agent can actually read." | brand + lattice | headline words rise; lattice sphere behind; metal card (existing `MetalArt`) floats and tilts with the cursor |
| 3 | The threat: "Every crypto wallet signs with ECDSA." | attack | typed line, ECDSA card hex scramble, "PRIVATE KEY RECOVERED", balance drains, then "Not on PhilaePay." and the ML-DSA-65 card |
| 4 | How it works (pinned) | product | phone with real screens: send 0.05 → network fee 0, relayer pays gas → signed with your ML-DSA key → confirmed on Aevum; zoom + focus ring per step |
| 5 | The agent | agent | session sheet (0.1 / 0.2 / 0.3, merchant 1 only) → chat; cap chips count up |
| 6 | On-chain proof | explorer | real tx hashes with links: `0x55db…2605` (execute), `0x7464…dfab` (SessionSet), agent pay `0x18c0…c74d`, revert `0xe8c8…0422` |
| 7 | For merchants | smoke card | `MerchantForm` inside the card |
| 8 | FAQ + footer | halftone | FAQ rows reveal; footer logo; wordmark dims at the very end |

### 6.2 Copy corrected to the code (plan 0012 audit)

| Where | Now | After |
|---|---|---|
| hero eyebrow | "Post-quantum receipts" | "Post-quantum account" |
| hero lead | "a receipt signed by the merchant" | "the receipt digest is written on-chain with the payment" |
| how-it-works h2 | "get a signed receipt" | "get a receipt" |
| FAQ 12 / 15, `AgentDemo.tsx:18` | merchant-signed receipts | as plan 0012 §3.1 |

## 7. Flowchart

```
plan 1.3 approved ─▶ Logo.tsx + icon.svg ─▶ motion primitives ─▶ page.tsx sections 1-8
   ─▶ Landing.dc.html + screens 29/30 updated ─▶ pnpm lint, tsc, build ─▶ screenshots 1440 / 390
   ─▶ owner review ─▶ commit
```

## 8. Definition of Done

- Logo mark in the nav, the footer and the browser tab; it matches the film's mark.
- Sections 1-8 as §6.1, each with its motion, and nothing moves with reduced motion.
- No false claim from plan 0012 §3.1 left on the landing.
- AGENTS.md §4 rules hold; `pnpm build` passes; Lighthouse performance ≥ 90 on `/`.

## 9. Verification Plan

- `pnpm lint`, `pnpm tsc --noEmit`, `pnpm build`.
- Screenshots of `/` at 1440 and 390 wide, scrolled through each section, compared with the updated `Landing.dc.html`.
- Reduced-motion check (DevTools emulation): page complete, nothing animates.
- Every tx hash on the page opens a Success (or the expected revert) on `explorer-test.qday.info`.

## 10. Open Decisions

1. Decided: Claude codes this change now (deadline 2026-12-11 08:00 UTC).
2. Decided: the in-app strings (`receipts/[digest]`, `PayConfirmSheet`, welcome, `MetalArt` brake line) are fixed in this change. This closes plan 0012 decision 5 as "reword".
