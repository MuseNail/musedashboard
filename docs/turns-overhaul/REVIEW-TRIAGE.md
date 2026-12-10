# Plan review triage — Turns-board overhaul

Three read-only reviewers (2026-12-09) checked `CHECKLIST.md` v1 against the real code:

- **A — layout / drag / touch / sidebar restructure:** 27 findings (0 blocker, 6 high, 14 medium, 7 low).
- **B — data safety / rollout / rollback / Floor Plan coupling:** 20 findings (1 blocker, 6 high, 11 medium, 2 low).
- **C — completeness vs the design, treatments, decision consistency, verification:** 46 findings (1 blocker, ~8 high, ~12 medium), plus per-slice acceptance criteria and 8 owner questions.

Every finding was triaged. Where a reviewer was wrong, over-reached, or the fix was too big for a "visual only" job, that is recorded here too. Line numbers in the reviews are from v6.33.

## Verified before relying on it

- `acceptSuggestion` (`turns.js:390-403`) writes the whole ticket with `queue.upsert` and only afterwards opens Assign & Price, which is where the other-device lock is checked (`queue.js:1473-1475`). A prominent "Assign to" button therefore needs a lock pre-check first. **Confirmed.**
- `sync.js:16-19`: on `localhost` the app talks to `http://localhost:8787`; on any other host it talks to the production Worker. So a fixture that dispatches, or ships in `js/app/`, could write fake technicians to the live salon. **Confirmed → fixture rule (slice 0 item 6).**

## Accepted (changed the plan)

| Finding(s) | What changed |
|---|---|
| B1 (blocker) fixture can reach production | Fixtures live in `test/fixtures/`, hydrate-only, never `dispatch`, never precached, never in `js/app/`. |
| B2, A13/14, C17 rollout & rollback | Three releases (R0 safety net + v6.33, R1 Barlow, R2 board, R3 toolbar + iPad); stable list-host ids in every slice; null-safe per-region renders; rollback = revert shipped under a NEW higher version; deploy after closing. |
| A1, C17 (selectors across seven sites) | Keep `#turns-waiting-list` and `#turns-active-list` as hosts; one shared class; contract test checks the JS selector equals the CSS selectors, not just that ids exist. |
| A2, B4, C17 (dead iPad "Active list" toggle) | Retired in slice 1 together with its code, CSS rule and More-menu row. |
| A3, C5, B3 (pay list below the fold, drawer badge) | N2: pinned section headers + guaranteed minimum heights; "N to pay" wording; membership = today's predicates verbatim, including a ticket legitimately in both Waiting and In Service. |
| A4, B11, C13 (saved split width, `width:380px` rules) | `--turns-side-w`, range 240–460, clamp on read, the three literal rules deleted in slice 1. |
| A5, B10, C-9 (`MODAL_CLOSERS`) | New popovers are separate body-level wrappers that are `.hidden` when closed; never the always-present element. |
| A6, C16 (drawer vs drag) | N1 asks how the iPad is held; the portrait pattern waits for the answer; scrim never over drop targets. |
| A9, C4 (15 technicians, density) | Automatic density kept, 4th tier for 12+ technicians, edge auto-scroll, throttled hit test, verified WHILE dragging with fixture B. |
| A10, C13 (tech seam arithmetic) | In-flow per-row seam, one delegated listener. |
| A11, A15, C18, B5 (shared colour code) | `getTechStatusColor` and `serviceLineStyle` frozen; Turns-local palette; tokens on `:root`; drag clone gets an explicit class. |
| A12, C6 (counter geometry, add-ons) | Cell widths in `em`/`ch`; amber half-turn tint kept; first add-on shown, extras roll into "+Nb" (documented); `turnsDedDisplayPlan` and its test kept. |
| A13 (resizer deletion set) | Full list in slice 2 incl. `wave1-helpers.test.js` edit in the same commit. |
| A14, B8, C11 (Floor Total) | Renamed "Services billed today"; one shared helper over ALL rostered technicians; `.turns-billed` on the whole bar; renders '' when hidden; no `$` in titles; hidden on past day. |
| A16, C39 (spotlight) | Desktop only; class on the grid, never inline; off while dragging. iPad tap-chip dropped. |
| A17, B9, C10 (text size) | New key `muse_turns_size` (compact/standard/large), reads `muse_turns_large` as fallback and still writes it; Large still scales the sidebar; Settings leaf, search entry and stale What's New wording removed. |
| A18 (iPad portrait badge bug) | Baseline screenshot of v6.33 at 834×1194 in slice 0 to confirm or refute it before blaming the redesign. |
| A19, C33 (tooltips on touch) | Every former `title=` gets a touch-visible equivalent; legend replaces the ring key. |
| A20, C36 (backdrop-filter) | No blur on rows/cards on touch devices. |
| A21, A22, C9 (Display / ⋯ / Card info) | New ids; ≤1194 hide rules deleted in the same commit; `aria-checked` switches; scope labels; Card info only moved on Turns; dot on Display; "Hide Off techs" keeps Muse's logic. |
| A25, C12 (Queue badge) | Store-change hook, unique tickets, switcher restyle called out to the owner. |
| A26, C8 (past day) | New slice 3b built from shared CSS only, with negative assertions. |
| A27, B13, B14 (testing, throwing renders) | Contract test with `required[]` / `retired[]`; release-hygiene tests (trio equal, precache coverage — four files are missing from precache today); per-region try/catch. |
| B7, C20 ("Seat w/") | Renamed "Assign to Lyn" (N3), pre-check lock first, same pointer-events triple as the ✓ chip. |
| C1 (blocker, card content) | Slice 3 starts with a one-card mockup gate using real data; four lines kept by default; short non-button labels. |
| C2, C3, C19, C22, C23, C25, C29, C30, C31, C32 | Badge-colour table; ≥5 placeholder slots kept; assigned-not-started reads "Assigned"; reminder card indigo/red never amber; short labels; contrast sweep under five palettes. |
| B15, C35 (Barlow scope) | Own release R1, app-wide, before slice 2 picks widths (N4 confirms). |
| B16, A28 (slice 0 must be zero-visual) | Slice 0 contains only tests, fixtures, verbatim extractions, variables with today's values. |
| C14 (wording) | "N waiting / N in service / N to pay"; "Working now" kept; "Hide Off techs". |

## Rejected or reduced (with reasons)

| Finding | Decision |
|---|---|
| C-37.3 "extract a full view-model (`buildTechRowModel`, `buildCardModel`, …)" | **Reduced.** A rewrite of the render layer on a money-adjacent screen contradicts "visual only". Targeted verbatim extractions only (drop resolution, billed total, membership predicates). |
| C17 "ship in two drops" | **Adjusted** to three: R0 (invisible), R1 (Barlow), R2 (board), R3 (toolbar + iPad). Keeps the live board from being half-new without bundling the font swap with it. |
| A28.6 "version trio bump per slice" | **Adjusted** to per release (a slice is not shipped on its own). |
| A hazard #8 "never rename `muse_turns_split`" is over-cautious | **Partly accepted:** key not renamed, but its value is clamped on read, and the three literal rules are replaced. |
| C-21 "keep a visible 14 px handle" | **Accepted as hit area only**; the visible pill stays Gemini's thin one. |
| C11 "label tooltip 'excludes tips, retail, fees'" | **Reduced:** tooltips are touch-invisible; the label says "Services billed today" instead. |
| A8 flex-height chain "verified OK" | No change needed; recorded as a verified assumption. |
| Reviewer C "keep the Gemini label 'Seat w/' ⇒ 'Assign to…'" | Accepted but left as an owner decision (N3), because S1 literally says Gemini's button equals Muse's tap. |

## Still open (not blocking until the slice that needs them)

- **N1–N5** in `CHECKLIST.md` section 3 — owner.
- **Q5** — has anything else changed in Gemini's design since the export? (Needed before slice 2.)
- Real-iPad checks (drag out of a bottom bar, WebKit blur, 44 px targets) cannot be proven from here; slice 5 requires a real-iPad pass.
- Live `bonus_services` / `dedicatedBonusCounters` configuration was not read; the owner says there is exactly one add-on, which the plan relies on.
