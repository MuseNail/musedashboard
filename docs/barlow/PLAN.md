# R1 — Barlow, app-wide (plan v2 — BUILT in v6.35; see "As built" at the end)

Status: built and reviewed (commits d9f8f92, eff2f56 + release commit). The text below is the signed-off plan; deviations are listed under "As built". v1 was reviewed by three read-only reviewers (technical, visual/data,
rollout/offline); this v2 applies their findings (triage at the bottom). Owner approved "Barlow app-wide, own
release" earlier (`docs/turns-overhaul/CHECKLIST.md` N4/S18) and said "start on Barlow" on 2026-12-09.

## 1. What changes, in plain English
Every letter and number in the app (dashboard, kiosk, staff phone app, reports page) switches from Inter (body) +
Manrope (headings) to ONE font, **Barlow** — the font Gemini's mockups used. No colours, layout, behaviour or stored
data change. The printed price menu, the App Guide, receipts, the cash-drawer slip and the PDF/print windows are
separate documents with their own fonts (Jost/Cormorant, Arial, Courier) and stay exactly as they are.

## 2. Facts (measured in the app's own browser engine, or read from the code)
- Fonts load from a Google `<link>` in `index.html`, `staff.html`, `reports.html` + a Tailwind-CDN config
  (`headline: Manrope`, `body: Inter`) in each (three differently formatted copies). `css/styles.css` names the
  families ~20 times, five of them as `var(--font-x, 'Inter'|'Manrope')` fallbacks (the vars are never defined).
  Two hard-coded `Inter` strings live in JS: `utils.js:622` (amount tape popup), `appt-reminders.js:97` (reminder bar).
- Tailwind classes: `font-headline` ×531, `font-body` ×1108. Weights: semibold 563, bold 359, extrabold 45, normal 10,
  medium 8, light 4 (all four on kiosk/queue text inputs). → load Barlow 300/400/500/600/700/800.
- **Barlow vs today** (same font-size): ~12% narrower (name 113 vs 128 px, sentence 137 vs 157); lowercase height
  0.51 vs 0.55 em; capital/digit height 0.70 vs 0.74 em → looks ~4–7% smaller. Nothing gets wider except bold (below).
- **Weights**: today's Inter is loaded only up to 600, so every 700/800 in an Inter context renders at 600
  (buttons, Sales amounts, table headers, Turns counters). Barlow's 700/800 are real, so those get visibly heavier.
- `tabular-nums` works in Barlow (1111 = 0000 = 30.14 px). Default digits are proportional in Barlow, Inter AND
  Manrope (measured), so places that are not tabular today stay as they are — no regression.
- Barlow: static weights, subsets latin / latin-ext / **vietnamese** (checked), OFL licence, no Reserved Font Name.
  Real size: 15 files (5 weights) = **151 KB unhinted** (what an iPad/Mac gets) or 225 KB hinted (what Windows gets).
  Today's Inter+Manrope latin = 39 KB. The `tnum` feature is present in the shipped latin files (reviewer parsed
  the GSUB tables).
- Kiosk brand is the uploaded logo image; the "MUSE / NAILS & SPA" text is only the fallback if no logo is set.
- Form controls (`button/input/select/textarea`) inherit the font via Tailwind preflight. **They do NOT inherit
  `font-size-adjust`** (tested) — which is why v1's global `font-size-adjust` idea was dropped (it would have left
  all 337 buttons, incl. every Turns card, un-scaled; my first "size-matched" screenshot silently showed exactly that).
- The service worker ignores cross-origin requests, and Pages sends `max-age=600`. The Tailwind CDN script and the
  Material Symbols icon font stay cross-origin in all three HTML files, so "offline" is NOT fully solved by this release.

## 3. Decisions for the owner
| # | Question | Recommendation |
|---|---|---|
| **D1 size** | Barlow is smaller than today's lettering at the same px. The scale is set ONCE inside the font's own `@font-face` (`size-adjust`, so it applies to buttons, inputs and everything; no side effects on icons/emoji). **A = 100%** (as Gemini drew it; compact, 9–10 px text gets smaller). **B = 104%** (capitals and digits exactly as tall as today's; lowercase 3.6% shorter; ~9% narrower). **C = 108%** (lowercase as tall as today; digits/caps 4% taller; ~5% narrower). | **B (104%)** — an app of numbers and initials, and your rule "keep our current text formatting". I will show A/B/C on the real Turns board before building. |
| **D2 hosting** | Keep Google's `<link>` for lettering, or **self-host** (files in the repo, cached by the app's service worker, loaded from your own site; a fixed font version; one fewer thing that can break lettering). Offline is only *improved* (icons + Tailwind stay on CDNs). ~120 KB precached. | **Self-host.** |
| **D3 iPadOS** | The size match needs iPadOS **17+** (Safari ignores `size-adjust` before that and shows compact A — harmless). | Tell me the iPad's version (Settings → General → About). |
| **D4 price menu** | Customer price-menu print uses its own Jost/Cormorant window and does **not** change with this release (v1 said it would — wrong). | Leave it. Ask later if you want it changed. |
| FYI | Bold text gets truly bold (see §2 Weights). I will screenshot Sales and the buttons; if any single rule is too heavy I tone just that rule down. | — |

## 4. Technical design (v2)
1. **`fonts/`** (new): `barlow-{latin,latin-ext,vietnamese}-{300,400,500,600,700,800}.woff2` (18 files, ~180 KB),
   `OFL.txt` (byte-for-byte from google/fonts `ofl/barlow`), `README.md` (CSS URL, user-agent used — an **iPad/Mac Safari
   UA so we get the unhinted files** —, date, every gstatic URL, SHA-256 of each file). `.gitattributes`: `*.woff2 binary`.
   Files are untrusted downloads: fetched into a scratch folder, `wOF2` header + declared length + `tnum` checked, then copied.
2. **`css/fonts.css`** (new, no BOM; linked BEFORE `styles.css` in all three HTML files; precached): 18 `@font-face`
   blocks in Google's order (vietnamese, latin-ext, latin) with `font-display: swap`, `unicode-range`, `size-adjust: <D1>%`;
   `:root { --font-sans: 'Barlow', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
   --font-body: var(--font-sans); --font-headline: var(--font-sans); }`. (A separate file because `styles.css` starts with
   a BOM — prepending to it would bury the BOM mid-file and can kill its first rule, the palette `:root`.)
3. **`css/styles.css`**: replace every named `'Inter'`/`'Manrope'` (≈20 rules, including the five `var(--font-x,'…')`
   fallbacks) with `var(--font-sans)`; add explicit `button,input,select,textarea,optgroup { font-family: inherit }`.
4. **JS** (two strings only): `utils.js:622` and `appt-reminders.js:97` → `var(--font-sans)`. No logic change.
5. **Three HTML files**: Tailwind config → `headline: "var(--font-sans)", body: "var(--font-sans)"` (three exact edits;
   BOTH keys stay — 1,600 class uses depend on them); Google `<link>` loses Manrope/Inter (Material Symbols link stays);
   `<link rel="stylesheet" href="css/fonts.css">` + `<link rel="preload" as="font" type="font/woff2" crossorigin
   href="fonts/barlow-latin-{400,600,700}.woff2">` before the blocking Tailwind script (same relative URL as the
   `@font-face`, else the preload is wasted).
6. **`sw.js`**: precache `css/fonts.css` + the latin and vietnamese woff2 (12 files, ~123 KB); a small cache-first branch
   for `/musedashboard/fonts/` (files never change under one name; network-first would re-request them every 10 min).
   `release-hygiene.test.js` precache regex extended to `.woff2`. Version trio bump at release.
7. **Local preview**: `.claude/serve.ps1` gets `.woff2 → font/woff2`. For the offline/SW test only, a throw-away Node
   static server in the scratchpad mounts the repo at `/musedashboard/` (the preview server serves `/`, so the SW never
   registers there).
8. **Untouched on purpose**: receipts, cash-drawer slip, report/turns/staff print windows, the App Guide + price-menu window,
   the emergency error screen, monospace id boxes, Material Symbols. Floor Plan layout untouched (only its lettering changes).

## 5. Tests (TDD — each written first and watched failing)
- T1 No `Inter`/`Manrope` family left in `css/styles.css` (comments stripped), the three HTML files, or `js/app/**`.
- T2 Every `font-family:` in `styles.css` is `var(--font-*)`, `inherit`, the icon font, or a monospace stack; no
  `var(--font-*, '<quoted family>')` fallback.
- T3 `--font-sans/-body/-headline` defined; each Tailwind config keeps `headline` and `body`.
- T4 `@font-face` parse: every `src` file exists, starts `wOF2`, declared length = size, SHA-256 = README; weights are
  exactly 300…800; each block has `unicode-range`, `swap`, the same `size-adjust`; the latin files carry `tnum`.
- T5 Preload links: `type="font/woff2"`, `crossorigin`, relative href resolving to the same file as the CSS.
- T6 `sw.js` precache lists `fonts.css` + latin/vietnamese files; cache-first fonts branch present; hygiene test covers woff2.
- T7 HTML: link order (`fonts.css` before `styles.css`), no Manrope/Inter in the Google link, Material Symbols link kept.
- T8 BOM only at byte 0 of `styles.css`; `fonts.css` has none.
- Full per-file suite (87/87 now) stays green. Preview: before/after screenshots + `scrollWidth > clientWidth` scan on every
  `truncate`/fixed-width element; digits aligned; Vietnamese names ("Nguyễn Thị Hằng", "Ệ…") in header chip, tech name, cards;
  initials centred in their circles; offline reload via the `/musedashboard/` server; no "preloaded but not used" warnings.

## 6. Visual walk-through (riskiest first)
1 Turns board (default + Large: "10.5t", "?" mark, initials, sidebar wraps, status word at 208/224 px; 15 technicians) ·
2 Kiosk welcome / check-in form / confirm (light-weight inputs, PIN pad, fallback text) · 3 Sales → Transactions + Gift Cards
(Amount column weight jump, decimals, 11 px uppercase headers) · 4 Reports / Payroll frozen columns + cash-drawer count ·
5 Assign & Price, Pay / Quick Sale, numpad (input vs button size parity) · then Floor Plan (0.7× and 1.8× text), Queue,
Calendar day/week, Customers, Settings long lists + the price-menu EDITOR, header (account chip with a Vietnamese name, sync
pill, bell, toasts, appointment reminder), `staff.html`, `reports.html`, emoji / ✓ ✕ ↻ glyphs, App Guide + price-menu windows
(no-change check). Turns numbers that were tuned to Manrope (tech column 208/224/280, 38 px "10.5t" cell, +28 px Large) are
re-measured; vertical `line-height: normal` content shrinks (Manrope 1.37 → Barlow 1.20) — card/lane heights re-checked.

## 7. Rollout and rollback
Own release **v6.35**, client-only (no Worker, no stored data), after closing, plain-English "What's new" entry, version trio
committed together, owner's explicit OK before any `git push`. After the push **wait ≥10 minutes before tapping Update**
(Pages caches 10 min → avoid new-HTML/old-CSS mixes). iPad check before the deploy. Rollback: `git revert -n` of the R1
range **but keep the version trio forward (v6.36)** and keep v6.35's What's-new entry, revert R1's tests with the code;
no R1 state survives a revert (no new localStorage; the `muse-v6.35` cache is purged on activate). Per-device manual Update.

## 8. Review triage (v1 → v2)
Applied: font-size-adjust → `size-adjust` in `@font-face` (BLOCKER: controls don't inherit it) · O4 corrected (price menu
separate) · `css/fonts.css` instead of editing the BOM file · two JS `Inter` strings + tripwire over `js/app/**` · five
`var(--font-x,'…')` fallbacks · preload 400/600/700 (not 500) with matching relative URLs · precache latin + vietnamese ·
cache-first fonts branch · unhinted (iPad UA) files + SHA-256 + `tnum` check · honest offline/third-party wording ·
Tailwind config both keys · weights 300 added for the 4 kiosk inputs · rollback procedure · Turns re-measure list ·
`.gitattributes`, `serve.ps1` MIME, offline test server. Rejected/neutral: "O3 wordmark" dropped (logo image, text only a
fallback); `font-light`→400 replaced by loading 300; non-tabular money columns are unchanged vs today (all fonts proportional).

## 9. As built (differences from the plan above)
- **Owner decisions:** D1 = B (104%), D2 = self-host. D3 (iPadOS version) still open; D4 = price menu untouched.
- **18 files / 181 KB** (weights 300–800 × latin, latin-ext, vietnamese; unhinted iPad-UA set), not 15 / 151 KB — weight 300 was added for the
  four light kiosk/queue inputs. Precached: fonts.css + latin + vietnamese (12 files ≈ 123 KB).
- **The `--font-sans` variables live in `css/styles.css`** (not fonts.css) so a missing/blocked fonts.css degrades to system sans, never the
  browser's serif; fonts.css is pure `@font-face`. The 7 legacy `var(--font-body|headline)` uses in styles.css were renamed to `--font-sans`.
- **Service worker:** cache-first for `/fonts/`, only for responses whose content-type is a font. Same-name font refresh is unsafe — the README says
  to use a new filename.
- **Tests:** test/fonts.test.js (16) + test/sw-fonts.test.js (9; fake caches/fetch — the in-app browser pane cannot register a real service worker).
- **Verified in Chromium only** (Turns default + Large, "10.5t", Sales, Assign & Price, kiosk welcome/check-in, Vietnamese name, zero clipped text,
  fewer truncated names than today). **Still owed: the real iPad pass** (WebKit, `size-adjust`, PWA update flow).
- **Not done on purpose:** tabular-nums on Sales amounts (proportional digits, same as today), weight tone-downs (judge on the iPad), preload of 500/800.
- **Known unrelated flake:** test/turns-cards.test.js "badge kind classes" fails for ~40 min after local midnight (fixture clamps times to start-of-day).
