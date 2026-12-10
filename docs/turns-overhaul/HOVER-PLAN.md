# Turns — card hover (lift + spotlight) — plan v2

Owner, 2026-12-10: "yes add a lift to every card on hover. can we push up the card hover so we work on
that now?" — pulls the Slice 5 hover item (CHECKLIST §2 Slice 5 bullet 3, §4 row G-217–G-227, D11,
hazard 14) forward into its own release, **v6.40**. The rest of Slice 5 (the real-iPad pass) stays.

v1 → v2: three adversarial reviews (correctness/interplay, UX/necessity, completeness), all grounded in
the code. Their findings and what was done with each are in §9.

## 1. What the owner sees (desktop with a mouse only)

1. **Lift — every customer card.** Pointing at a card on the board or in the sidebar raises it 2 px with a
   soft shadow. Nothing else moves or resizes.
2. **Spotlight — related cards.** Resting the pointer on a card whose customer is in a **party** (letter
   chip), or — with no party — has **linked services** across lanes (the "1/2" chip), fades every OTHER
   board card to 40 % so that customer's / party's cards stand out. Linked cards (no party) also get a 2 px
   ring in the link colour (party cards already carry their party-colour outline). Matching SIDEBAR cards
   get the same ring (no fade in the sidebar) — so pointing at a Done card shows the rest of the party
   wherever they are, for "pay together".
3. It only appears when it shows something new: at least one OTHER matching card in a different lane
   (from a board card) or on the board (from a sidebar card). Otherwise: lift only.
4. It never sticks: it clears when the pointer leaves, on any click, when the window loses focus, and by
   itself after ~8 s with no mouse movement (moving the mouse brings it back).
5. iPad / any finger tap: nothing — no lift, no fade, never stuck.

## 2. Rules

- **One trigger rule everywhere: party first, else link.** (DEVIATION from Gemini G-216/G-217 "link first
  on the board": a split customer is one entry, so its cards are a subset of its party's; party-first
  shows the whole group, which is what the desk needs, and one rule for board + sidebar is easier to learn.)
- No `scale` (DEVIATION from G-221): fractional scaling blurs 9–11 px text on Windows and eats the
  anti-clip budget; the fade is the signal.
- Untouched (G-224): tech cells, counters, Assign/Skip tiles, skipped slots, the amber appointment note,
  the Upcoming strip. Sidebar cards are NOT faded (DEVIATION: they get the ring when they match).
- One spotlight at a time, latest wins (G-225); never scrolls anything into view (G-227 — a match
  scrolled out of a lane is simply not visible; the fade still says "not this one" for the rest).
- Hover only (G-226). Keyboard/screen-reader users get nothing new — a known, accepted exclusion (the
  party letter / link chip remain the accessible cue).
- **Intent:** the spotlight starts after the pointer has rested ~180 ms on a card; it clears ~120 ms after
  leaving; moving straight from one relation to another swaps directly (no flash back to full strength).
  The lift is immediate.
- `prefers-reduced-motion: reduce`: no 2 px movement; shadow/ring/fade apply without animation.

## 3. How (code)

### 3.1 Markup (`turns.js`)
- Live board slot `.turns-filled-slot`: new attributes AFTER `data-slot` (contract test keeps
  `data-entry-id`/`data-tech-id` adjacent): `data-party="<groupId>"` (if any), `data-link="<entryId>"`
  (if the entry is split), `data-hk="<entryId>:<assignment id | serviceId>:<techId>"` (hover identity),
  and the colours as CSS variables in a `style` on the WRAPPER: `--spot-link:<link colour>`. New classes
  `is-hover` / `is-spot` are emitted IN THE TEMPLATE from module state, placed BEFORE `turns-filled-slot`
  (contract test needs it last). This makes a redraw keep the lift/spot on the new node — no 2 px bob, no
  replayed transition, no flicker when another device changes something or the 1-minute tick redraws.
- Sidebar cards (`.turns-side-card[data-entry-id]`): same `data-party`, `data-link`, `data-hk`,
  `--spot-link`, and template-emitted `is-hover` / `is-spot`.
- One shared exported `turnsSplitColors(queue)` (today a local `splitTags` loop in `renderTurnsTechGrid`)
  so board and sidebar use the same link colours. Colours are read from the markup at apply time — never
  stored in state (link colours shift when an earlier split is paid).
- Past days: no attributes, no classes, no listeners act (hazard 15). (Lift on past-day cards: no — they
  are a read-out, and the owner's ask is the live board.)

### 3.2 State + events (`turns.js`)
- Module state: `_hoverKey` (the `data-hk` under the mouse) and `_spot = null | { kind: 'party'|'link', id, src: 'board'|'side', lane }`.
- Pure, exported, tested:
  - `turnsSpotFor({ party, link })` → `{kind,id}` (party first) or `null`.
  - `turnsSpotMatches(spot, { party, link })` → boolean (compares values — no selectors, no `CSS.escape`).
  - `turnsSpotUseful(spot, src, lanesOfMatches, hoveredLane)` → board: a match in another lane; side: ≥ 1 board match.
- Listeners bound once on `document` (safe at import, like the drag engine): `pointerover`, `pointerout`,
  `pointerdown`, `pointermove` (idle timer reset only), plus `window` `blur` and `document`
  `visibilitychange`. Every handler ignores `pointerType !== 'mouse'`, and does nothing unless
  `#panel-turns` is `.active`, not `turnsViewingHistory`, and not `.turns-dragging`.
- **Apply / clear** (no re-render): walk the live slots/sidebar cards once, set/remove `is-hover` /
  `is-spot` by comparing `dataset` values, and set/remove `turns-spot` (+ `turns-spot-link` for the ring
  colour variant) on `#turns-tech-grid`. If the spot is not "useful" (§1.3) → no `turns-spot` at all.
- **Redraw:** the template emits the classes from state; at the end of `renderTurnsTechGrid` the match
  count decides `turns-spot` on the grid — **0 useful matches ⇒ clear `_spot` and the grid class** (fixes
  "board faded with nothing outlined"). The early returns (past day, no technicians) clear state too.
- **Drag:** `startDrag` adds `turns-dragging` to `#panel-turns`, clears `_hoverKey`/`_spot` and any
  pending timer (code placed AFTER the `lastPt = …` line — `turns-cards.test.js:380` pins the
  `dragMoved = false;`→`lastPt` window). The class is removed at the TOP of `endDrag` (before its early
  returns) and in the `pointercancel` path. Timer callbacks re-check `turns-dragging`.
- **Clicks:** `pointerdown` clears the spotlight (a click opens a modal over a still pointer, so
  `pointerout` may never fire) — this also covers switching panels; `main.js` is not touched.
- **Idle:** 8 s without `pointermove` clears the spotlight (keeps the lift); the next move re-evaluates.

### 3.3 CSS (`css/styles.css`, one new block; nothing shared edited — hazard 9)
- All rules scoped to `#panel-turns` / `#turns-tech-grid`, inside `@media (hover: hover)`, and keyed on
  the JS classes (NOT `:hover` — `:hover` sticks after a finger tap on a Windows touch laptop, and moving
  the hovered element itself makes its bottom 2 px flicker in and out of `:hover`).
- Lift: `#panel-turns:not(.turns-dragging) .turns-filled-slot.is-hover > .turns-card` and
  `… .turns-side-card.is-hover` → `translate: 0 -2px; box-shadow: 0 4px 8px -4px rgba(15,23,42,.28)`.
  The individual `translate` property composes with Tailwind's `active:scale-95` (`transform`). No new
  `transition` (the cards' Tailwind `transition-all` already animates translate/shadow/opacity at 150 ms;
  a new list would replace it).
- Spotlight: `#turns-tech-grid.turns-spot .turns-filled-slot:not(.is-spot) > .turns-card { opacity: .4 }`;
  link ring: `#turns-tech-grid.turns-spot-link .turns-filled-slot.is-spot > .turns-card` and the matching
  sidebar card → `box-shadow: 0 0 0 2px var(--spot-link), …` (link spots are party-less, so no inline
  outline to fight).
- The existing sidebar `@media (hover: hover) { .turns-side-card:hover { filter: brightness(0.95); } }`
  is replaced by the lift (pinned literal in `turns-cards.test.js:336` updated).
- Reduced motion: `@media (prefers-reduced-motion: reduce)` → `translate: none; transition: none` on these.
- **Not clipped, layout unchanged:** `.turns-slot-row` (overflow-x:auto ⇒ clips vertically) today has 0 px
  above and 2 px (`pb-0.5`) below. New Turns-scoped rule: `padding-block: 4px 8px; margin-block: -4px -6px`
  (net 0 above, net +2 below = today's 2 px). Top budget 4 px = 2 px lift + 2 px ring = the row's own 4 px
  padding, so nothing paints over the row border. Sideways: the shadow has negative spread; the 2 px ring
  fits the wrapper's 4 px `px-1`. Verified by MEASURING every row/slot rect before and after (identical),
  in Standard and Large text, live and past day.
- Sidebar: the same check for the first/last card against the sidebar scroller.

## 4. Files
`js/app/features/turns.js`, `css/styles.css`, `test/turns-hover.test.js` (new),
`test/turns-cards.test.js` (sidebar hover pin), `docs/turns-overhaul/CHECKLIST.md` (§6 log, §4 row
G-217–G-227 → done with deviations, Slice 5 bullet moved), `js/app/features/guide.js` (one Turns line),
`CLAUDE.md` (Turns row mentions the hover), version trio + WHATS_NEW (v6.40). Screenshots →
`docs/turns-overhaul/hover/`. NOT touched: `main.js`, Floor Plan (frozen), Queue, the drag engine's hit
testing/drop logic, shared classes. `DONE_SLICES` stays 1–4 (Slice 5's iPad pass is still pending).

## 5. Tests (TDD; per file: `node --test-force-exit --test test/turns-hover.test.js`)
1. Pure: `turnsSpotFor` (party first, link, neither), `turnsSpotMatches`, `turnsSpotUseful` (same-lane
   split ⇒ not useful; sidebar ⇒ ≥ 1 board match), `turnsSplitColors` matches the grid's old colours.
2. Rendered grid + sidebar (Fixture A/B via `hydrate`, fake DOM innerHTML strings): attributes present
   exactly where expected; past-day cards carry none (added to the history banned list); contract
   adjacency intact.
3. State → template: with `_hoverKey`/`_spot` set, a re-render emits `is-hover`/`is-spot` on exactly the
   matching slots; a spot whose matches vanished clears itself (0 matches ⇒ no `turns-spot`).
4. Handlers (exported for tests, `_resetTurnsHover()` between tests; `mock.timers`): `touch`/`pen`
   events never set anything; `mouse` sets the lift at once and the spot after 180 ms; A→B swaps without
   a clear; `pointerdown`, blur, idle 8 s and `turns-dragging` clear/block.
5. Source tripwires: `startDrag` adds and `endDrag` (top) + `pointercancel` remove `turns-dragging`; the
   new CSS block is inside `@media (hover: hover)`, scoped, uses `translate` (no `transform:` / `scale`),
   adds no `transition:` list, and the slot-row padding/margin pair nets 0 / +2 px.

## 6. Verification (localhost preview, disconnected, fixtures hydrate-only — hazard 16)
1440×900 and 1194×834 with a mouse: lift on every board + sidebar card; party spotlight from board and
sidebar; link spotlight; same-lane split ⇒ lift only; ring visible on linked cards and matching sidebar
cards; nothing clipped at lane top/bottom/ends; **every row/slot/header/toolbar rect identical before vs
after and during a hover** (the v6.38/v6.39 lesson); a remote-style change + the 1-minute redraw under a
still pointer — no bob, no flicker; a click opening Assign & Price clears it; idle 8 s clears; a mouse drag
shows neither and drops/reorders normally; past day: nothing; Large text; all five theme palettes;
reduced motion. Mobile preset: a tap leaves nothing. Floor Plan + Queue screenshots before/after at both
sizes (hazard 9) — expected identical. Then the three review-only passes + the senior pass on the code.

## 7. Release / rollback
Same flow as v6.37–v6.39: commit on this worktree branch, owner pushes the same commit to `dev` and
`main` after closing. Client-only; no data, storage keys or Worker change. Rollback = revert, ship as the
next version.

## 8. Owner decisions
1. **Sidebar cards lift too, and matching sidebar cards get the ring** (replaces today's slight darken). Recommended: yes — "every card" and pay-together.
2. **Spotlight clears itself after ~8 s without mouse movement** (the lift stays). Recommended: yes — a mouse parked on a party card would otherwise leave the board faded all day.
(Fade strength stays Gemini's 40 % — one number to change later if it feels too strong.)

## 9. Review findings → disposition
| Finding (reviewer) | Disposition |
|---|---|
| 0 matches fades the whole board (all three; BLOCKER) | Fixed: "useful" rule + 0 ⇒ clear on every redraw (§1.3, §3.2) |
| Lift bobs / spot flickers on every redraw under a still mouse (UX, correctness) | Fixed: classes emitted in the template from state (§3.1) |
| `:hover` sticks after a touch-laptop tap; hovered card jitters at its bottom edge (all) | Fixed: JS mouse-only classes on the non-moving wrapper (§3.3) |
| Parked mouse dims board all day; modal opened under still pointer (UX, correctness) | Fixed: pointerdown/blur/idle-8 s clear (§1.4) — owner decision 2 |
| Link-first hides the rest of the party; board/side rules differ (UX) | Adopted party-first everywhere (§2) |
| `scale 1.02` blurs small text, eats clip budget (UX, correctness) | Dropped (§2) |
| Link colours shift; sidebar has none (all) | Shared `turnsSplitColors`; colour read from markup, not state (§3.1) |
| Anti-clip margin removed the existing 2 px; budget ignored the ring (correctness, completeness) | Fixed numbers + measured-rect verification (§3.3, §6) |
| New `transition` list would kill `transition-all` (correctness) | No new transition (§3.3) |
| Drag flag stuck via endDrag early returns / pointercancel; timer firing mid-drag (correctness, completeness) | Remove at top of endDrag + pointercancel; startDrag clears timers; callbacks re-check (§3.2) |
| Past day / no-tech early returns skip re-apply; sidebar live on past days (completeness) | Gated on `!turnsViewingHistory`; early returns clear (§3.2) |
| `showDashPanel` edit = undeclared main.js change (correctness, completeness) | Dropped; pointerdown covers it (§3.2) |
| Tests 3/4 impossible with the fake DOM (completeness, correctness) | Template-level classes + exported pure helpers/handlers + `mock.timers` (§5) |
| Contract/test pins (adjacency, last class, startDrag window, sidebar hover literal) | Placement rules in §3.1/§3.2; pin updated (§4) |
| Reduced motion; keyboard exclusion; screenshots, guide, CLAUDE.md, version (completeness, UX) | Added (§2, §3.3, §4, §6) |
| Ring hidden under the party outline (correctness) | Party spots get no ring (outline already there); link spots are party-less (§3.3) |
| Intent 120 ms too short (UX) | 180 ms in, 120 ms out, direct A→B swap (§2) |
| Lane auto-scroll after a redraw can move another card under a still pointer (UX) | Existing behaviour; the lift follows the card's identity, so at worst the lifted card is not the one under the pointer until the mouse moves. Noted, not changed. |
| Windows touch-laptop at 1194 can't be emulated in the preview (completeness) | Covered by handler tests (`pointerType`); iPad-with-trackpad check added to the Slice 5 real-iPad pass |
