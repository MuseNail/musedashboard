# Turns — card hover (lift + spotlight) — plan v3 (owner decisions in, 2026-12-10)

> **v6.42:** every card focuses now (one exception). Superseded: §1.2–1.3 (party / link-only groups, the "useful"
> rule), the ~180 ms wait, §9 row 1's fix (a group with no board card fades the board again — the owner's rule), round
> 1's "a split customer's own sidebar card never rings" (it rings now: compare `1440-link-spotlight.jpg` with
> `1440-v642-two-services-one-tech.jpg`) and the `turns-spot-board` / `-side` / `-link` names. See "v6.42" at the end of §10.

Owner, 2026-12-10: "yes add a lift to every card on hover. can we push up the card hover so we work on
that now?" — pulls the Slice 5 hover item (CHECKLIST §2 Slice 5 bullet 3, §4 row G-217–G-227, D11,
hazard 14) forward into its own release, **v6.40**. The rest of Slice 5 (the real-iPad pass) stays.

v1 → v2: three adversarial reviews (correctness/interplay, UX/necessity, completeness), grounded in the
code; findings and dispositions in §9. v2 → v3: the owner's answers (§8) — sidebar cards lift; the
spotlight stays as long as the mouse rests on the card (no self-clearing); Gemini's 2 % zoom on matching
cards is KEPT (the "blurs small text" claim was a reviewer's, unverified — the owner sees no blur in
Gemini's preview; a close-up screenshot verifies it here).

## 1. What the owner sees (desktop with a mouse only)

1. **Lift — every customer card.** Pointing at a card on the board or in the sidebar raises it 2 px with a
   soft shadow. Nothing else moves or resizes.
2. **Spotlight — related cards.** Resting the pointer on a card whose customer is in a **party** (letter
   chip), or — with no party — has **linked services** across lanes (the "1/2" chip), fades every OTHER
   board card to 40 % and zooms the matching board cards 2 % (Gemini G-221/G-222). Linked cards (no party)
   also get a 2 px ring in the link colour (party cards already carry their party-colour outline).
   Matching SIDEBAR cards get the same ring (no fade, no zoom in the sidebar) — pointing at a Done card
   shows where the rest of the party is, for "pay together".
3. It only appears when it shows something new (as built, §10): the board fades when a matching card sits
   in ANOTHER lane (from a board card) or anywhere on the board (from a sidebar card); the sidebar rings when
   it holds another matching card — from a board card, another CUSTOMER. Otherwise: lift only.
4. It stays for as long as the mouse rests on the card (owner) and clears when the pointer leaves the card
   (including leaving the window) or a drag starts. A redraw (another device's change, the 1-minute tick)
   never clears, bobs or flickers it.
5. iPad / any finger tap: nothing — no lift, no fade, never stuck.

## 2. Rules

> Plan text (v3). Where it differs from the build — shadow on matching cards, the lane padding, the
> reduced-motion override, the note cards — **§10 is authoritative**.

- **One trigger rule everywhere: party first, else link.** (DEVIATION from Gemini G-216/G-217 "link first
  on the board": a split customer is one entry, so its cards are a subset of its party's; party-first shows
  the whole group, which is what the desk needs, and one rule for board + sidebar is easier to learn.)
- Matching board cards: `scale 1.02` + raised shadow (G-221, kept by the owner); everything else on the
  board: opacity .4 (G-222). The hovered card also lifts 2 px.
- Untouched (G-224): tech cells, counters, Assign/Skip tiles, the Upcoming strip. (As built, §10: the
  skipped-turn card and the amber appointment note in a lane DO fade with the other cards.) Sidebar cards are NOT faded (DEVIATION: they get the ring when they match).
- One spotlight at a time, latest wins (G-225); never scrolls anything into view (G-227 — a match
  scrolled out of a lane is simply not visible; the fade still says "not this one" for the rest).
- Hover only (G-226). Keyboard/screen-reader users get nothing new — a known, accepted exclusion (the
  party letter / link chip remain the accessible cue).
- **Intent:** the spotlight starts after the pointer has rested ~180 ms on a card; it clears ~120 ms after
  leaving; moving straight from one relation to another swaps directly (no flash back to full strength).
  The lift is immediate.
- `prefers-reduced-motion: reduce`: no movement/zoom; shadow/ring/fade apply without animation.

## 3. How (code)

> Plan text (v3) with working names (`turns-spot` on the grid, `--spot-link`, `turnsSpotUseful`, the
> `reduce` override, `padding-block` 5/8 px …). **§10 is authoritative** for names and mechanics.

### 3.1 Markup (`turns.js`)
- Live board slot `.turns-filled-slot`: new attributes AFTER `data-slot` (the contract test keeps
  `data-entry-id`/`data-tech-id` adjacent): `data-party="<groupId>"` (if any), `data-link="<entryId>"`
  (if the entry is split), `data-hk="<entryId>:<assignment id | serviceId>:<techId>"` (hover identity),
  and the link colour as a CSS variable on the WRAPPER (`--spot-link`). Classes `is-hover` / `is-spot`
  are emitted IN THE TEMPLATE from module state, placed BEFORE `turns-filled-slot` (the contract test
  needs it last). A redraw therefore keeps the lift/spot on the new node — no 2 px bob, no replayed
  transition, no flicker when another device changes something or the 1-minute tick redraws.
- Sidebar cards (`.turns-side-card[data-entry-id]`): same `data-party`, `data-link`, `data-hk`,
  `--spot-link`, and template-emitted `is-hover` / `is-spot`.
- One shared exported `turnsSplitColors(queue)` (today a local `splitTags` loop in `renderTurnsTechGrid`)
  so board and sidebar use the same link colours. Colours are read from the markup at apply time — never
  stored in state (link colours shift when an earlier split is paid).
- Past days: no attributes, no classes, no listeners act (hazard 15).

### 3.2 State + events (`turns.js`)
- Module state: `_hoverKey` (the `data-hk` under the mouse) and
  `_spot = null | { kind: 'party'|'link', id, src: 'board'|'side', lane }`.
- Pure, exported, tested:
  - `turnsSpotFor({ party, link })` → `{kind,id}` (party first) or `null`.
  - `turnsSpotMatches(spot, { party, link })` → boolean (compares values — no selectors, no `CSS.escape`).
  - `turnsSpotUseful(spot, src, lanesOfMatches, hoveredLane)` → board: a match in another lane; side: ≥ 1 board match.
- Listeners bound once on `document` (safe at import, like the drag engine): `pointerover` and
  `pointerout` only. Every handler ignores `pointerType !== 'mouse'`, and does nothing unless
  `#panel-turns` is `.active`, not `turnsViewingHistory`, and not `.turns-dragging`.
- **Apply / clear** (no re-render): walk the live slots/sidebar cards once, set/remove `is-hover` /
  `is-spot` by comparing `dataset` values, and set/remove `turns-spot` (+ `turns-spot-link` for the ring)
  on `#turns-tech-grid` (and the sidebar host for the sidebar ring). Not "useful" (§1.3) ⇒ no `turns-spot`.
- **Redraw:** the template emits the classes from state; at the end of `renderTurnsTechGrid` the match
  count decides `turns-spot` on the grid — **0 useful matches ⇒ clear `_spot` and the grid class** (fixes
  "board faded with nothing outlined"). The early returns (past day, no technicians) clear state too.
- **Drag:** `startDrag` adds `turns-dragging` to `#panel-turns` and clears `_hoverKey`/`_spot` and any
  pending timer (code placed AFTER the `lastPt = …` line — `turns-cards.test.js:380` pins the
  `dragMoved = false;`→`lastPt` window). The class is removed at the TOP of `endDrag` (before its early
  returns) and in the `pointercancel` path. Timer callbacks re-check `turns-dragging`.
- **No self-clearing (owner):** no idle timeout, no clear on click or window blur. A click that opens a
  modal leaves the (covered) board as it was; the first pointer move after the modal closes re-evaluates.
  Switching panels needs a pointer move to the nav, which leaves the card first; `main.js` is not touched.

### 3.3 CSS (`css/styles.css`, one new block; nothing shared edited — hazard 9)
- All rules scoped to `#panel-turns` / `#turns-tech-grid`, inside `@media (hover: hover)`, and keyed on
  the JS classes (NOT `:hover` — `:hover` sticks after a finger tap on a Windows touch laptop, and moving
  the hovered element itself makes its bottom 2 px flicker in and out of `:hover`).
- Lift: `#panel-turns:not(.turns-dragging) .turns-filled-slot.is-hover > .turns-card` and
  `… .turns-side-card.is-hover` → `translate: 0 -2px` + a soft raised shadow. The individual
  `translate`/`scale` properties compose with Tailwind's `active:scale-95` (`transform`). No new
  `transition` (the cards' Tailwind `transition-all` already animates translate/scale/shadow/opacity at
  150 ms; a new list would replace it).
- Spotlight: `#turns-tech-grid.turns-spot .turns-filled-slot:not(.is-spot) > .turns-card { opacity: .4 }`;
  `… .is-spot > .turns-card { scale: 1.02 }` + raised shadow; link ring (grid `turns-spot-link`) on the
  matching board cards and matching sidebar cards → `box-shadow: 0 0 0 2px var(--spot-link), …` (link
  spots are party-less, so no inline party outline to fight).
- The existing sidebar `@media (hover: hover) { .turns-side-card:hover { filter: brightness(0.95); } }`
  is replaced by the lift (the pinned literal in `turns-cards.test.js:336` is updated).
- Reduced motion: `@media (prefers-reduced-motion: reduce)` → `translate: none; scale: none;
  transition: none` on these.
- **Not clipped, layout unchanged:** `.turns-slot-row` (overflow-x:auto ⇒ clips vertically) today has 0 px
  above and 2 px (`pb-0.5`) below. New Turns-scoped rule: `padding-block: 5px 8px; margin-block: -5px -6px`
  (net 0 above, net +2 below = today's 2 px). Worst case = hovered linked card: 2 px lift + ~0.8 px zoom +
  2 px ring ≈ 4.8 px ≤ 5 px (it may touch the row's 1 px border by < 1 px). Sideways: ~1.4 px zoom + 2 px
  ring = 3.4 px < the wrapper's 4 px `px-1`; the shadow has negative spread. Verified by MEASURING every
  row/slot rect before and after (identical), in Standard and Large text.
- Sidebar: the same check for the first/last card against the sidebar scroller.

## 4. Files
`js/app/features/turns.js`, `css/styles.css`, `test/turns-hover.test.js` (new),
`test/turns-cards.test.js` (sidebar hover pin), `docs/turns-overhaul/CHECKLIST.md` (§6 log, §4 row
G-217–G-227 → done with deviations, Slice 5 bullet moved), `js/app/features/guide.js` (one Turns line),
`CLAUDE.md` (Turns row mentions the hover), version trio + WHATS_NEW (v6.40). Screenshots →
`docs/turns-overhaul/hover/`. NOT touched: `main.js` beyond WHATS_NEW, Floor Plan (frozen), Queue, the drag engine's hit
testing/drop logic, shared classes. `DONE_SLICES` stays 1–4 (Slice 5's iPad pass is still pending).

## 5. Tests (TDD; per file: `node --test-force-exit --test test/turns-hover.test.js`)
1. Pure: `turnsSpotFor` (party first, link, neither), `turnsSpotMatches`, `turnsSpotUseful` (same-lane
   split ⇒ not useful; sidebar ⇒ ≥ 1 board match), `turnsSplitColors` = the grid's old colours.
2. Rendered grid + sidebar (Fixture A/B via `hydrate`, fake-DOM innerHTML strings): attributes present
   exactly where expected; past-day cards carry none (added to the history banned list); contract
   adjacency intact.
3. State → template: with `_hoverKey`/`_spot` set, a re-render emits `is-hover`/`is-spot` on exactly the
   matching slots; a spot whose matches vanished clears itself (0 matches ⇒ no `turns-spot`).
4. Handlers (exported for tests, `_resetTurnsHover()` between tests; `mock.timers`): `touch`/`pen`
   events never set anything; `mouse` sets the lift at once and the spot after 180 ms; A→B swaps without
   a clear; leaving clears after 120 ms; a resting pointer is never cleared by time; `turns-dragging` blocks.
5. Source tripwires: `startDrag` adds and `endDrag` (top) + `pointercancel` remove `turns-dragging`; the
   new CSS block is inside `@media (hover: hover)`, scoped, uses the `translate`/`scale` properties (no
   `transform:`), adds no `transition:` list, and the slot-row padding/margin pair nets 0 / +2 px.

## 6. Verification (localhost preview, disconnected, fixtures hydrate-only — hazard 16)
1440×900 and 1194×834 with a mouse: lift on every board + sidebar card; party spotlight from board and
sidebar; link spotlight; same-lane split ⇒ lift only; ring on linked cards and matching sidebar cards;
nothing clipped at lane top/bottom/ends; **every row/slot/header/toolbar rect identical before vs after
and during a hover** (the v6.38/v6.39 lesson); a remote-style change + the 1-minute redraw under a still
pointer — no bob, no flicker; it stays while the pointer rests; a mouse drag shows neither and
drops/reorders normally; past day: nothing; Large text; all five theme palettes; reduced motion; a
close-up screenshot of zoomed cards (sharpness). Mobile preset: a tap leaves nothing. Floor Plan + Queue
screenshots before/after at both sizes (hazard 9) — expected identical. Then the three review-only passes
+ the senior pass on the code.

## 7. Release / rollback
Same flow as v6.37–v6.39: commit on this worktree branch, owner pushes the same commit to `dev` and
`main` after closing. Client-only; no data, storage keys or Worker change. Rollback = revert, ship as the
next version.

## 8. Owner decisions (2026-12-10)
1. **Sidebar cards lift too**, and matching sidebar cards get the ring (replaces today's slight darken) — YES.
2. **No self-clearing:** "if the mouse is on the card, i want that highlighted" — no idle timeout, no clear on click/blur.
3. **Keep Gemini's 2 % zoom** on matching cards — the blur claim was withdrawn (unverified); a close-up screenshot verifies it.
(Fade strength stays Gemini's 40 % — one number to change later if it feels too strong.)

## 9. Review findings → disposition
| Finding (reviewer) | Disposition |
|---|---|
| 0 matches fades the whole board (all three; BLOCKER) | Fixed: "useful" rule + 0 ⇒ clear on every redraw (§1.3, §3.2) |
| Lift bobs / spot flickers on every redraw under a still mouse (UX, correctness) | Fixed: classes emitted in the template from state (§3.1) |
| `:hover` sticks after a touch-laptop tap; hovered card jitters at its bottom edge (all) | Fixed: JS mouse-only classes on the non-moving wrapper (§3.3) |
| Parked mouse dims board all day; modal opened under still pointer (UX, correctness) | Owner REJECTED auto-clearing: it stays while the mouse rests on the card (§1.4, §8.2) |
| Link-first hides the rest of the party; board/side rules differ (UX) | Adopted party-first everywhere (§2) |
| `scale 1.02` blurs small text, eats clip budget (UX, correctness) | Owner kept the zoom; blur claim unverified → close-up check; budget raised to 5 px (§3.3) |
| Link colours shift; sidebar has none (all) | Shared `turnsSplitColors`; colour read from markup, not state (§3.1) |
| Anti-clip margin removed the existing 2 px; budget ignored the ring (correctness, completeness) | Fixed numbers + measured-rect verification (§3.3, §6) |
| New `transition` list would kill `transition-all` (correctness) | No new transition (§3.3) |
| Drag flag stuck via endDrag early returns / pointercancel; timer firing mid-drag (correctness, completeness) | Remove at top of endDrag + pointercancel; startDrag clears timers; callbacks re-check (§3.2) |
| Past day / no-tech early returns skip re-apply; sidebar live on past days (completeness) | Gated on `!turnsViewingHistory`; early returns clear (§3.2) |
| `showDashPanel` edit = undeclared main.js change (correctness, completeness) | Dropped (§3.2) |
| Tests 3/4 impossible with the fake DOM (completeness, correctness) | Template-level classes + exported pure helpers/handlers + `mock.timers` (§5) |
| Contract/test pins (adjacency, last class, startDrag window, sidebar hover literal) | Placement rules in §3.1/§3.2; pin updated (§4) |
| Reduced motion; keyboard exclusion; screenshots, guide, CLAUDE.md, version (completeness, UX) | Added (§2, §3.3, §4, §6) |
| Ring hidden under the party outline (correctness) | Party spots get no ring (outline already there); link spots are party-less (§3.3) |
| Intent 120 ms too short (UX) | 180 ms in, 120 ms out, direct A→B swap (§2) |
| Lane auto-scroll after a redraw can move another card under a still pointer (UX) | Existing behaviour; the lift follows the card's identity, so at worst the lifted card is not the one under the pointer until the mouse moves. Noted, not changed. |
| Windows touch laptop at 1194 can't be emulated in the preview (completeness) | Covered by handler tests (`pointerType`); iPad-with-trackpad check added to the Slice 5 real-iPad pass |

## 10. As built (v6.40)
Differences from v3 above, decided while building (each verified in the preview):
- **No extra shadow on matching, non-hovered cards** — a lane clips at its bottom edge (overflow-x ⇒ overflow-y), and a shadow there is cut off. Matching cards zoom 2 % and linked ones get the 2 px outline; the hovered card has the lift shadow.
- **The ring is an `outline` (2 px, offset −1 px)**, the same style as the party outline, so it needs only 1 px outside the card.
- **Lane room is top-only: `padding-top: 4px; margin-top: -4px`.** A bottom pair would have moved each lane's thin scrollbar down 6 px. Measured: nothing clipped (min. 0.2 px room at Large text).
- **The sidebar keeps its lift on a past day** (it is today's live list); the spotlight is off on a past day.
- **Reduced motion:** no movement and no zoom; the fades still animate (a fade is not motion). The movement lives in a `(prefers-reduced-motion: no-preference)` block — a `reduce` override lost on specificity (review round 1).
- **A hovered card that vanishes in a redraw** (paid / moved / removed elsewhere) drops the hover and the spotlight at once; leftover `is-spot` marks are inert without the panel gate and gone by the next redraw.
- **Names as built** (v3 §3 used working names): gates `turns-spot-board` / `turns-spot-side` / `turns-spot-link` on `#panel-turns` (not `turns-spot` on the grid); colour variable `--spot-c` = party OR link colour (not `--spot-link`); `turnsSpotUseful` → `turnsHoverFlags(...).useful`; the reset is `turnsHoverReset`; hover keys `b:<entry>:<assignment index>:<tech>` and `s:<section>:<entry>`. The body-level drag clone carries copied marks but sits outside the panel, so they do nothing.

### Review round 1 (correctness / necessity / cosmetics) — what changed
- **The pointer's landing spot decides.** Any `pointerover` that is not on a card ends the hover; `pointerout` only matters when the pointer leaves the window. Before, a card redrawn under a resting pointer (the 1-minute tick) could miss its `pointerout` and stay lifted with the board faded.
- **Another group takes over only once the pointer rests on it** (180 ms); the old spotlight stays up meanwhile. Was: an immediate swap, which hopped through every group a sweep crossed. Within the same group it still follows at once; it never flashes back to full strength.
- **The sidebar rings, from a board card, only for another customer.** A split customer's own Waiting card is not news, so it no longer turns the sidebar outline on (a party still rings all its members, the hovered one included).
- **The card under the pointer is never faded** (it can sit outside the spotlit group for the 120 / 180 ms in between).
- **The amber appointment note and the skipped-turn card fade with the other board cards** (they read as part of the group at full strength); 150 ms opacity ease to match. Empty Assign / Skip tiles stay.
- **A lifted sidebar card keeps the strip it rose from** (`::after`, 3 px = 2 px lift + 1 px border): a sidebar card is its own pointer target, so a pointer resting at its bottom edge flickered it up and down. Verified by hit test: the original bottom row hits the card, half a pixel lower hits the list.
- Sidebar party colour fallback = the board's party-outline amber (`#e8a230`).

### Final senior review (round 2) — "ship after fixes", no blockers; what changed
- **A finger or pen touching the screen drops a hover the mouse left** (document `pointerdown`, `turnsHoverPointerDown`): on an iPad with a trackpad, or a touch laptop, the board could otherwise stay faded under a hidden cursor while the user taps with a finger. A mouse click still never clears it (owner). The copy now says "tapping with a finger works as before" (the desk iPad may have a trackpad — real-iPad pass, Slice 5).
- One DOM walk per pointer move (a move within the spotlit group used to repaint twice).
- Tests for: A → other group → back to A before it shows; sliding within a group does not restart the wait; a spotlight due after the panel was switched away never shows; a pointerout onto another element changes nothing by itself; the hover selector names the three hosts that exist in `index.html`.
- Screenshots: `1440-link-spotlight.jpg` re-shot after round 1 (Emily's own sidebar card no longer rings); `1440-party-spotlight-notes-fade.jpg` shows the note cards faded. The others predate round 1 but show nothing it changed (fixture A has no appointments; the party ring includes the hovered member, as before).

### Owner decisions after release (2026-12-10, v6.40 live)
- **A match scrolled out of view still fades the board** (G-227: never scroll into view). With more lanes than fit on screen, a party member below the fold makes the board fade with nothing else lit. **Decided: (a) leave it** — the board may fade even when the other match is scrolled out of view (owner: "okay for the board to still fade").
- **Empty "+ Assign / Skip" tiles stay at full strength** during a board spotlight (G-224), so on a busy board they become the brightest things after the group. Option: fade them a little (~.6). **Owner: fine for now — revisit later** (`PRIORITIES.md` §0).

### v6.42 — every card focuses (owner, 2026-12-10)
- **The detour first:** a v6.41 hotfix (any party / 1/2 card spotlights its group, no exception, 60 ms) was built and reviewed, then the owner, after more use of v6.40, was "no longer sure" and asked to keep it off the live app. It is saved, unshipped, on branch `turns-hover-v641-saved` (`17db4c0`; its version string v6.41 must change before it could ever ship). v6.42 is built fresh from v6.40 + its docs; it reuses v6.41's plumbing (one panel gate, no focus on a past day, the hovered card read again after every redraw) because the new rule needs it.
- **Owner's rule:** "I want the card to always focus on hover regardless of if i hover on the board or the side panel, how many people are in the check in, how many services, and how many techs" — v6.40 never focused a one-person one-service card, nor two services with the same technician. **The ONLY exception:** "one customer, with only one service, whose service is completed and paid (i.e. no longer on the side panel)" — nothing to match it with. Waiting, in service, or done but unpaid still focus ("since I can match the card on the board with the card on the side panel").
- **Wait:** 0.15 s (owner; v6.40 0.18 s, the saved v6.41 0.06 s). Exit grace 120 ms and the 150 ms ease unchanged.
- **As built:** each card carries its group in `data-group` — `p:<party>` / `c:<customer>` / none for the exception (`turnsSpotGroup(e)`: party first; a lone customer with ≤ 1 service on the board (assignments with a technician), paid (`isPaidStatus`) and none of it back "in service" — exactly the entries `turnsSidebarMembers` leaves out, a test ties the two → none). `data-party` / `data-link` and `turnsSpotFor` / `turnsSpotMatches` are gone; the state is the group string. Gates: `turns-spot` (fade + zoom + sidebar outline) and `turns-spot-customer` (outline a customer's board cards; a party's carry their own inline party outline). Outline colour: party colour, else the 1/2 link colour, else the theme colour (`var(--spot-c, var(--primary))`). The exception card still lifts.
- **Consequence to watch (told to the owner):** every card now focuses, so with the mouse resting anywhere on the board the rest is at 40 %, and a pass across the board lights cards on the way. The parked "fade the empty Assign / Skip tiles" item matters more now (`PRIORITIES.md` §0).
- **Also told to the owner (every reviewer raised it):** resting on a customer with no board card — a waiting walk-in before "Assign to", or one whose technician is hidden by "Off techs" — fades the whole board with nothing lit (v6.40's §9 row-1 blocker). Kept on the owner's word ("even if a card is not on the board yet, if I hover over it, still highlight it"; "ONLY ONE exception"). If he changes his mind: no board fade when the group has no board card (sidebar outline only).
- **Review round 1 (correctness / necessity / cosmetics):** no blockers. Applied: the exception counts only services with a technician and needs the ticket off the sidebar (a paid ticket whose service a stale staff-app write set back to "in service" is still listed); copy says "wherever their cards are" (not "both places" — untrue for a customer with no board card or a match scrolled away); "focus" defined once in the code as the spotlight (not keyboard focus); comment wrapping; two tests tightened. Rejected: dropping `turns-spot-customer` (a party's inline outline makes it redundant in effect, but it states the intent and the tests observe it); the 120–150 ms whole-board fade when another device changes the hovered card's group mid-rest (the usual grace).
- **Final senior review:** SHIP, no code fixes (view-only: no dispatch, storage or Worker change). Noted: a paid customer with two services whose other technician is hidden (Off techs) shows one card that still focuses (harmless); check the theme-colour outline on a dark theme at the desk. Its advice for the owner: the board fade for a customer with no board card is a separate effect from the card highlight he asked for — option B (outline in the list only, board at full strength) would keep the board readable while reaching for "Assign to". Owner to choose; as built = A.
