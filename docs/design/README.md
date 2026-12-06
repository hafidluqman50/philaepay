# PhilaePay design: FOLLOW THIS DESIGN 1:1

> **Ikuti desain ini 1:1.** This folder is the single source of truth for every pixel of the PhilaePay frontend.
> Do not redesign or "improve" it. Do not use a component library's default look (no shadcn defaults, no Tailwind
> default palette, no rounded-2xl, no gradients, no emoji icons). If something is not specified here, **copy
> it from `prototype/Prototype.dc.html`**. If it is not there either, ask. Never invent.

## What is in this folder

| Path | What it is | How to use it |
|---|---|---|
| `screens/*.png` | 24 reference screenshots at 390×844 (@2x) plus the full static board | The visual target. Your build must match these when screenshotted at the same size. |
| `prototype/Prototype.dc.html` | The clickable prototype: every screen, every state, every animation | **Source of truth.** Read its `<style>` block and markup for exact values. |
| `prototype/Main.dc.html` | The static board (5 key screens + token header) | Secondary reference. It matches `screens/00-main-board.png`. |
| `prototype/support.js` | Runtime that makes the `.dc.html` files run in a browser | Do not edit and do not ship. It is only for viewing the prototype. |
| `prototype/fonts/` | IBM Plex Sans 300/400/600 and Plex Mono 400 (woff2, OFL) | Self-host these, or use `next/font/google` with the same weights. |
| `tokens.css` | Every color, radius, size and type style used | Import as-is. These are the only allowed values. |
| `motion.css` | Every keyframe and animation class, copied verbatim from the prototype | Import as-is. Same names, same timings. |
| `reference/ferrari-DESIGN.md`, `reference/ibm-DESIGN.md` | The getdesign.md systems this is built from | Read only if a token's intent is unclear. |

Live canvas (owner access): https://claude.ai/artifact/4KkZLoZ5jL8MhN22z5WFg3

### Run the prototype locally

```bash
cd docs/design/prototype
python3 -m http.server 8000
# open http://localhost:8000/Prototype.dc.html  (390x844 window, or DevTools device "iPhone 12 Pro")
```

Click through it before you write any component. Every interaction you need to build is in it.

## Hard rules

1. **Colors.** Only the values in `tokens.css`. Red `#da291c` is for primary actions, the active tab icon, progress bars and
   the agent card. Text red `#ff6b5e` is for agent warnings. Green `#03904a` / `#5fd28f` only means *verified* or *money in*.
   Nothing else is colored.
2. **Fonts.** IBM Plex Sans only (300, 400, 600). IBM Plex Mono 400 only for addresses, hashes, session ids and seed word
   numbers. No other font, no 500/700 weights. Big numbers (balance, amounts on hero) are **300**.
3. **Radii.** 4px buttons/inputs/tags/chips, 8px cards, 12px for the three debit cards and the sheet's top corners,
   9999px only for dots, switches and the nav pill. Nothing else.
4. **No shadows** except the 1px inset rings already in the prototype (`box-shadow: inset 0 0 0 1px #666` and similar).
5. **Layout.** Screen 390 wide, 22px side gutter, 48px buttons, 80px bottom nav. Eyebrow labels are 12px/600/uppercase/.6px tracking/`#969696`.
6. **Copy.** Use the exact English strings from the prototype (they are written to be read by judges). Do not rewrite them.
7. **Icons.** The 4 tab icons are inline SVG paths, stroke 1.8, round caps/joins, 22×22, viewBox 24 (paths below). No icon library.
8. **Motion.** Use `motion.css`. One easing curve: `cubic-bezier(.65,0,.35,1)`. Everything is disabled under `prefers-reduced-motion`.

## Screen map

Each screen = one route or view state. File name = reference screenshot.

| # | Screenshot | Screen / state | Key elements |
|---|---|---|---|
| 0 | `00-main-board.png` | Static board | Token header + Onboarding, Home, Statement, Receipt, Agent |
| 1 | `01-welcome.png` | Welcome | Receipt printing out of a slot (`slip` 2.4s), headline "Payments you can actually read.", red **Continue with email**, ghost **Connect a wallet**, footnote "Aevum testnet · test money only" |
| 2 | `02-email.png` | Step 1 · Sign in | Back chip, 4-dash progress top right (active dash red), email input, **Send code** pinned at bottom |
| 3 | `03-code.png` | Step 2 · Verify | Six 48px digit boxes, "Paste code from email" fills `482915`, **Verify** |
| 4 | `04-seed-hidden.png` | Step 3 · Your key (hidden) | 12 blurred words, white **Tap to reveal** pill, CTA disabled (40% opacity) |
| 5 | `05-seed-shown.png` | Step 3 · Your key (shown) | 3-col grid, mono index `01`… in `#969696`, **I wrote it down** |
| 6 | `06-quiz.png` | Step 4 · Check | Words #3, #7, #11, 3 chips each; right = `#03904a`, wrong = `#da291c` + red helper text; **Continue** disabled until all right |
| 7 | `07-password.png` | Step 5 · Lock this device | Password input, 4-segment strength bar (green when ≥12), checkbox "If I lose this phone and my recovery phrase…", **Create account** |
| 8 | `08-wallet-list.png` | Connect a wallet | MetaMask / Rabby / OKX rows (letter tile + arrow) |
| 9 | `09-wallet-connecting.png` | Connecting | 3 steps: Waiting for your wallet → Adding Aevum testnet (44005) → Reading your address (900/1800/2500 ms), then → Ready |
| 10 | `10-ready.png` | Account ready | Green check (`pop`), mono address chip `0x7a1c…f09e`, **Open PhilaePay** |
| 11 | `11-home.png` | Home | Card carousel (scroll-snap, 300×186 cards, dots), Pay/Receive/Statement, agent alert card (3px red inset left edge), Recent list with Verified / No receipt tags, bottom nav |
| 12 | `12-home-agent-card.png` | Home, carousel on card 2 | Red agent card: "Spent 0.085 of 0.30", "bills & subscriptions", mono `SESSION 0x5e3b ••• 91a0`, `THRU 12/31`, ACTIVE |
| 13 | `13-pay-confirm.png` | Pay sheet · confirm | Scrim + sheet `#202020`, merchant, amount 0.040, **Confirm and sign** |
| 14 | `14-pay-signing.png` | Pay sheet · processing | 3 steps: Signing on this device / Relayer submits to Aevum / Checking the merchant receipt (800/1700/2600 ms) |
| 15 | `15-pay-done.png` | Pay sheet · done | Green check, "Paid, receipt verified", white **View receipt**; balance odometer 0.42 → 0.38 |
| 16 | `16-receive.png` | Receive | 21×21 QR on white, address + **Copy** (→ "Copied ✓" + toast), Test money card with **Get 0.10 test tUSD8** |
| 17 | `17-bills.png` | Bills | Per month 0.200, Next 7 days 0.035; expandable bill cards with cycle bar, last 3 charges, Autopay switch, **Stop this subscription** |
| 18 | `18-statement.png` | Statement | Headline "You spent 12% more than in October", In/Out/Net (Net card is red), category bar + rows, Who paid |
| 19 | `19-receipt.png` | Receipt | Items card, Verified receipt card (3px green inset edge, Post-quantum tag, digest + merchant key in mono), "View transaction on Aevum ↗" |
| 20 | `20-agent.png` | Agent (background `#000`) | "You spent 0.06 more than you earned.", subscription list, standing instruction, cap bar 0.085 of 0.30, red **Revoke agent access** |
| 21 | `21-agent-revoke-sheet.png` | Revoke sheet | Copy "The agent will stop paying anything for you, right away, on-chain. It costs you no gas.", Cancel / Revoke |
| 22 | `22-agent-revoked.png` | Agent revoked | Status "ADVISE ONLY", note card "Access revoked on Aevum. The agent can still advise, but can no longer pay." |
| 23 | `23-home-revoked.png` | Home after revoke + stop | Agent alert gone, agent card greyscale with REVOKED stamp |
| 24 | `24-unlock.png` | Unlock (returning user, key encrypted) | LOCKED eyebrow, "Welcome back", mono address chip, device password, **Unlock**, ghost **Restore with recovery phrase**. Reached on app open when a keystore exists, after 15 min idle, or by tapping the avatar on Home |

Bottom nav shows on: home, bills, statement, agent, receive, receipt.

### Landing page (web, not the app)

| # | Screenshot | Page | Key elements |
|---|---|---|---|
| 25 | `25-landing-desktop.png` | Landing at 1440 wide | Sticky top bar, hero with the live prototype in a phone frame, "wallet shows vs PhilaePay shows", How it works (3 steps), Agent (caps + two agent questions), **Merchant application form**, FAQ accordion, footer |
| 26 | `26-landing-mobile.png` | Landing at 390 wide | Single column, phone frame hidden, 16px gutter |

Source: `prototype/Landing.dc.html`. Content column max 1200px, side padding 64px (16px under 640px), sections 112px apart (72px on mobile), H1 300 64/68 (40/44 on mobile), H2 300 40/46.
Merchant form fields: business name, website, contact email, payout address (`^0x[0-9a-fA-F]{40}$`), category chips (Subscription / Utility / Groceries / Other), what you sell, signing key mode (signing kit / I have a public key → hex textarea), testnet checkbox. Invalid fields get the red 2px ring; success shows a green check, reference `PP-M-####` and three next steps.

## Components (exact specs)

- **Button** `.b`: 48px min height, 4px radius, 600 14px Plex Sans, .4px tracking. Primary `.bp` red, hover `#b01e0a`. Ghost `.bg`
  transparent + `inset 0 0 0 1px #666`, hover bg `#303030`. White `.bw` `#fff` on `#181818`. Press: `scale(.97)`.
- **Input** `.in`: 48px, 4px radius, bg `#303030`, `inset 0 -1px 0 #666` underline, focus `inset 0 0 0 2px #da291c`. 16px text.
- **Tags**: `.ok` (Verified) bg `rgba(3,144,74,.2)` text `#5fd28f`; `.no` (No receipt) ring `#666` text `#969696`. 11px/600, 4px radius.
- **List row** `.li`: 14px vertical padding, 1px `#303030` bottom border, hover `#202020`.
- **Debit cards** (Home carousel): 300×186, radius 12, gap so the next card peeks; snap per 312px.
  1. Main: bg `#000`, ring `#303030`, wordmark, "tUSD8 · AEVUM", BALANCE eyebrow, odometer balance, chip `#3a3a3a` 38×28 radius 6, mono `0x7a1c •••• •••• f09e`, MAIN.
  2. Agent: bg `#da291c`, as in screenshot 12. Revoked = `filter: grayscale(1)` + REVOKED stamp. Tap → Agent tab.
  3. Physical card: dashed/hatched tile, "Roadmap · not in demo".
- **Switch** `.sw`: 44×26 pill, knob 20px white; on = `#03904a`.
- **Bottom sheet**: scrim `rgba(0,0,0,.6)`, sheet `#202020`, radius `12px 12px 0 0`, padding `12px 22px 32px`, 40×4 grabber `#666`.
  **The sheet and scrim sit ABOVE the bottom nav** (z-index 3/4; nav tabs are z-index 1).
- **Toast**: white card, `#181818` text, top 16px, radius 8, 2.6s.
- **Bottom nav**: 80px, bg `#0d0d0d`, top border `#303030`; sliding pill `.navi` 44px high, `#303030`, moves with `left .38s`;
  active icon stroke `#da291c` with `bump`; idle icon `#969696`.

Tab icon paths (stroke 1.8, viewBox 0 0 24 24, fill none, round caps/joins):

```
Home       M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10
Bills      M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3
Statement  M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4
Agent      M12 3v3M12 18v3M3 12h3M18 12h3M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z
```

## Motion (see `motion.css`)

| Name | Where | Timing |
|---|---|---|
| `print` (`.scr`) | Every screen enters like paper leaving a printer: clip-path reveal top → bottom | .5s, ease curve |
| `feed` (`.stg > *`) | Children of a screen appear line by line, blurred → sharp, stepped | .35s `steps(6,end)`, delays .12s +.08s each |
| `slip` | Welcome receipt slides out of the slot | 2.4s, .3s delay |
| `deal` (`.card`) | Debit cards dealt in, second card +.12s | .6s |
| `shine` | One light sweep across the main card | 1.6s, .3s delay |
| odometer (`.odo .col`) | Balance digits roll on change | transform .9s |
| `up` / `fade` | Sheet / scrim | .42s / .2s |
| `pop` | Success checks | .45s `cubic-bezier(.2,.8,.2,1)` |
| `ink` (`.cyc span`) / `grow` (`.bar`) | Bill cycle bars / cap and category bars | 1s / .8s |
| `bump` | Active tab icon | .4s |
| `spin` | Spinners in step lists | .8s linear infinite |
| `toast` | Toast in/out | 2.6s |

Do NOT use slide-from-right page transitions, spring bounces, or Framer Motion defaults. Only these.

## Demo dataset (must match the plan)

Balance 0.42 tUSD8 (0.38 after the Harvest Market payment). November: in 0.30, out 0.36, net −0.06.
Agent session: perPayment 0.06, daily 0.10, total 0.30, spent **0.085** (3 payments: Lumen AI 0.050 + CloudBox 0.020 + News+ 0.015 after approval), expiry 31 Dec.
Who paid: you **0.275**, Philae agent **0.085** (sum = out 0.36). Categories (bucketed by block time): subscriptions 0.15, 5 receipts (Lumen 0.050, CloudBox 0.020, News+ 0.010 and 0.015, Tunes 0.055); groceries 0.10, 6 receipts; utilities 0.06, 1 (City Power); no receipt 0.05, 1. Sum 0.36.

| Bill | Price | Next | Autopay |
|---|---|---|---|
| Lumen AI | 0.050 | Renews 18 Dec · in 16 days | on |
| CloudBox | 0.020 | Renews 4 Dec · in 2 days · not opened since 9 Nov | on |
| News+ | 0.015 (was 0.010) | Renews 6 Dec · in 4 days | off (Ask me first) |
| Tunes | 0.055 | Renews 21 Dec · in 19 days | on |
| City Power | 0.060 | Due 10 Dec · in 8 days | on |

Recent: Lumen AI −0.05 (Verified, paid by agent) · 0x8f3a…21c9 −0.05 (No receipt) · Orbit Studio +0.30 (Salary · incoming, **no tag**: an incoming transfer has no merchant receipt).
After paying: Harvest Market −0.04 (Verified). After faucet: Demo faucet +0.10.

## Acceptance check (do this before saying a screen is done)

1. Run your app at a 390×844 viewport, deviceScaleFactor 2, `prefers-reduced-motion: reduce`.
2. Screenshot each screen/state in the table above with the same name.
3. Put yours next to `screens/<same name>.png`. Spacing, sizes, colors, weights, radii and copy must match.
   Differences in real data (addresses, timestamps) are fine; differences in layout or style are bugs.
4. List any screen you could not match and why. Do not silently "simplify".
