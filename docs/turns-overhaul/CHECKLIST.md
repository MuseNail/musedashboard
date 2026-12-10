# Turns-board overhaul — the checklist (the contract)

Status: **v2 — rewritten after three adversarial plan reviews (93 findings; triage in `REVIEW-TRIAGE.md`). SIGNED OFF by the owner 2026-12-09 (S15–S19 below: N1–N5 answered, Q5 = nothing else changed). Build may start, slice by slice.**
Sources: `inventory-gemini-design.md` (368 rows, `G-001…G-368`) and `inventory-live-screen.md` (367 rows, `L-001…L-367`), both in this folder.

**How this file is used.** Every inventory row belongs to exactly one line of the coverage map (section 4). A slice is "done" only when every line it owns is ticked with proof (screenshot, test, or a recorded click-through). Anything not built is either marked DROP here with a reason, or deferred by the owner in writing. Nothing is silently skipped.

Plain English: this is the shopping list for the rebuild. The two big lists say what Gemini drew and what the live screen does today; this file says, for each group of items, "keep", "restyle", "build new", "Muse's rule wins" or "needs your call".

---

## 1. Decisions already made (owner, chat 2026-12-09)

| # | Decision |
|---|---|
| S1 | Gemini's one-tap "Seat w/ Lyn" = Muse's existing click-to-assign-the-next-tech. No new behaviour. |
| S2 | "Pay / Set Price / Finish & Pay" are mostly text labels: the whole card is already one button into Assign & Price. |
| S3 | Accept Gemini's technician colours: Available emerald · In Service rose-red · On Break amber · Off grey · Next-up teal row. |
| S4 | "Before / After" is not part of this. Ignore completely. |
| S5 | Mostly visual. Turn logic unchanged. |
| S6 | An iPad layout may be proposed AND built: sidebar beside the board, finger-sized buttons, tap in place of hover. |
| S7 | Muse's rules stay wherever Gemini's mockup disagrees; uncertainties come to the owner (section 3). |
| S8 | **Technicians** button moves into the slot where Gemini's "Before / After" button sat (right group, between ⋯ and Quick Sale), in Gemini's button look. Behaviour unchanged. (owner, 2nd round) |
| S9 | **Technician photo:** tapping it keeps opening the status menu (unchanged); only the visual changes to Gemini's avatar-with-status-ring style. (owner, 2nd round) |
| S10 | **Every recommendation in section 3 is approved EXCEPT D2 (detail), D9 and D10, which are reopened below.** (owner, 2nd round: "all other assumptions are correct") |
| S11 | **Q1:** photo when the technician has one, initials when not. (owner, 3rd round) |
| S12 | **Q2:** the counter-column resizer is DROPPED. (owner, 3rd round) |
| S13 | **Q3:** the salon uses exactly ONE add-on counter (so Gemini's single add-on cell is enough). A half turn shows as "10.5t"-style text in the top-left cell; that cell is made wide enough for up to 3 digits (e.g. 10.5t) and then stays a **constant width** (never resizes). Default of mine accepted: a waiting guest whose services are all assigned shows no "Seat w/" button (the whole card opens Assign & Price). (owner, 3rd round) |
| S14 | **Avatar = status indicator (new, owner changed it in the design):** instead of a black circle, the whole icon is tinted by status — e.g. Available = light-green fill with a dark-green outline. Applies to the initials avatar; a photo keeps the photo and gets the dark status-colour outline (a photo cannot be tinted). The status word under it stays, so colour is never the only cue. Replaces Gemini's black-avatar + coloured-ring (G-074–G-081). (owner, 3rd round) |
| S15 | **N1 (owner):** the iPad is ALWAYS held in landscape, and **dragging is the owner's main way to make assignments** → NO portrait drawer is built; portrait only has to be "usable, nothing breaks"; touch drag (hold-to-drag, edge auto-scroll, finger-sized targets) is the top iPad priority. |
| S16 | **N2 (owner):** the sidebar does NOT pin or reserve space for any section. Lists stay full (never truncated) and the **entire column is ONE vertical scroll**; section headers scroll with the content. Order = Gemini's (Waiting · In Service · Done & Awaiting Price). (Supersedes the pinned-headers / minimum-height idea.) |
| S17 | **N3 (owner):** the button is labelled **"Assign to Lyn"**. |
| S18 | **N4 (owner):** new colours on the Turns board only (Color key gets a separate Turns section); Barlow app-wide as its own release R1. |
| S19 | **N5 (owner):** three releases after closing time (R0, R1, R2, R3 as in section 2). **Q5 (owner):** nothing else has changed in Gemini's design. |
| — | Floor Plan untouched. Up to 15 technicians. Barlow font is its own step. v6.33 (station-replace confirm) rides with the first Turns release. |

## 2. Release plan and build slices (v2 — rewritten after the three plan reviews)

**Rules for every release:** built and verified slice by slice, but released only in the three drops below, after closing time (never mid-service); version trio bumped together and all three files committed; a "What's New" entry; Color key and in-app Guide updated in the same release as any colour change; every new JS/CSS file added to `sw.js` precache in the same commit; **rollback = a revert commit shipped under a NEW, higher version number** (never reuse a number: devices on the bad build would get no update prompt). Turns commits stay separate from the version-bump commit and from v6.33.

| Release | Contents | Visible change? |
|---|---|---|
| **R0** | v6.33 (station-replace confirm) + the **safety net** (slice 0 below) | none on the Turns board |
| **R1** | **Barlow font**, app-wide, own release (see N4) | lettering only |
| **R2 "the board"** | Slices 1 → 3b: sidebar, technician cell + counters, turn cards, past-day view. One release so the live board is never half old / half new. | the big one |
| **R3 "toolbar + iPad"** | Slices 4 → 5: Display popover, ⋯, Next-up strip, Queue badge, retire the iPad More menu, iPad pass | toolbar + iPad |

### Slice 0 — safety net (no visual change)
1. **Contract test v2** (static scan of `index.html`, `turns.js`, `styles.css`): a `required[]` list (FROZEN: window handler names, `data-entry-id` / `data-tech-id`, the exact drag selector, `.turns-col-resizer` rule shared with Floor Plan, `[data-checkin-ts]`, list/grid host ids, exports used by Floor Plan / Settings / Reports / tests) and a `retired[]` list (each entry names the slice that retires it; test asserts nothing references it). Assertions go beyond "id exists": the drag selector in `turns.js` (3 places) equals the CSS touch-action / no-select / compact-padding selectors; no CSS `display:none !important` rule targets a required id; no un-prefixed edits to `.dash-head`, `.subnav-*`, `.btn-*`, `.dash-panel`.
2. **Release hygiene tests:** version trio equal; every `js/app/**/*.js` and `css/*.css` present in `sw.js` PRECACHE (the four existing misses listed and fixed); export-name uniqueness across feature modules; every inline handler name resolves to a window-glued export.
3. **Golden numbers** captured from today's code and compared after every slice: `getTechTurns` per fixture tech at ≤1194 and >1194, for 0/1/2/3 dedicated add-ons, count-on-assign on/off, skips, comps, `~N`, `?`, half turns.
4. **Verbatim, tested extractions (pure moves, no behaviour change):** drop resolution out of `endDrag` (reorder / assign / move / none), `techBilledToday`, the sidebar membership predicates. *(Reviewer C also asked for a full view-model rewrite; rejected — too big a change on money-adjacent code for a "visual only" project. Targeted extraction only.)*
5. **Null-safety:** `renderTurnsQueue` and each region of `renderTurns` (grid, side lists, strip, popover state) guarded individually with try/catch + the existing error reporter; no layout measuring during render; no new top-level DOM access in `turns.js` that is not null-safe (eight test files import it).
6. **Fixtures — off the wire:** A = Gemini's sample board expressed in Muse's data model (so side-by-side is fair), B = a 15-technician stress board (one technician with 10+ turns and a 10.5 total, a party of 3, a split ticket, a reminder at 29 min and one late, an Off technician holding a customer, long names, a nameless staff record and a null photo). They live under `test/fixtures/`, are NOT in `js/app/`, NOT in precache, and are loaded **only** with `hydrate()` in the localhost preview or by Node tests — never `dispatch`, never on the production origin (the app auto-connects to the live server).
7. **Baselines:** "before" screenshots of v6.33 for both fixtures at 1440×900, 1194×834, 834×1194; today's visible-row count at 15 technicians; confirm or refute the suspected iPad-portrait bug where the turn badge becomes 130 px wide at ≤1024 px (`styles.css:191-194`).
8. **Variables defined once, with today's values:** `--turns-card-w`, `--turns-card-h`, text-scale variables; colour tokens defined on `:root` (not `#panel-turns`, so the drag clone on `<body>` gets them).

### Slice 1 — sidebar (one column, three sections)
- Keep `#turns-waiting-list` and `#turns-active-list` as the two list hosts (so every drag/touch/CSS selector keeps matching); In Service and Done & Awaiting Price are children of the active host. One shared class on all hosts for future selectors. Membership = today's `renderTurnsQueue` predicates verbatim (a ticket can legitimately be in Waiting AND In Service); "complete first" ordering written into the spec.
- Section headers with count pills that scroll with the content; the whole column is ONE vertical scroll, lists never truncated, no pinned headers and no reserved heights (S16). Wording: "N waiting", "N in service", "N to pay".
- **Services billed today** bar: computed from assignments of ALL rostered technicians (not from rendered rows), same helper as the technician cell, `.turns-billed` on the whole bar, renders '' (not just CSS-hidden) when Totals is off, no `$` in any `title` / `aria-label`, hidden on a past day.
- Width via CSS variable on `#panel-turns` (`--turns-side-w`), default 300 px, range 240–460, saved key unchanged and **clamped on read** (a saved 560 → 460); the three `style*="width:380px"` rules deleted in the same commit; thicker invisible hit area on the handle.
- **Same commit** retires the iPad "Active list" hide: `applyTurnsHideActive`, `toggleTurnsActive`, `tmore-active-state`, the More-menu row, and CSS 273-277 (a stored `muse_turns_hide_active='1'` is then ignored AND has no code left to act on it).
- "Assign to Lyn" button (see N3): same triple as the ✓ chip (`onpointerdown` stop + `pointer-events:auto` + click stop) because it sits in a card that is also a drag source; **plus a lock pre-check at the top of `acceptSuggestion`** (today it saves the whole ticket and only afterwards discovers another device has it open) — a safety fix, shown to the owner for approval (N6).
- Sidebar content Gemini lacks stays: party letter/label, preferred-technician star, note preview, "✓ price entered by tech" chip, per-service lines + status pill, unassigned-service rows with "→ Name? ✓". Paid tickets still leave the sidebar on payment (no Paid section).

### Slice 2 — technician cell + counters
- Status-tinted avatar (S14) and photo-with-outline; colours live ONLY in a Turns-local map (replaces `avPres`); **`getTechStatusColor` and `serviceLineStyle` return values are frozen** (Floor Plan, Queue, the staff app and the status-menu read them; Floor Plan even compares `bg === '#f3f4f6'`). The status menu keeps working from both screens; when opened from Turns its big photo ring uses the Turns palette (optional parameter, signature compatible).
- Status words unchanged ("Working now" stays; it never shares a word with the green card state "In Service"). Avatar tap area ≥44 px around avatar + status word, with the onclick on the same element (menu positioning reads `event.currentTarget`).
- Fixed 4-cell counter square INSIDE the technician cell: turn cell sized in `em`/`ch` for "10.5t" and constant; "?" cell; "+Nb" cell; one add-on cell. `turnsDedDisplayPlan` and `generalBonusCount` stay byte-identical (with 1 add-on configured, desktop and tablet agree; if a 2nd is ever enabled the rest roll into "+Nb", as on tablet today — a deliberate, documented difference from the old desktop column). Amber tint kept behind half turns; "?" keeps its Muse meaning in orange/neutral, not Gemini's violet.
- Tech seam becomes an in-flow per-row element with one delegated pointer listener (no pixel arithmetic), double-click resets to 155, ≥28 px hit area, minimum column width raised to fit the counters. **Deletion set for the dropped counter resizer:** `_applyTurnsTotalColW`, `setTurnsTotalColW`, `turnsTotalColW`, `_clampTotalColW` (+ its 4 tests in `wave1-helpers.test.js`, edited in the same commit), `--turns-totalcol-w`, `thandle`, the `+8+…` arithmetic, the `muse_turns_totalcol_w` read (key left in storage, harmless).
- Automatic row density kept (76 / 66 / 56) plus a 4th tier for ≥12 technicians (~48 px cards); Compact / Standard / Large set the ceiling. Touch drag gets edge auto-scroll on the grid, and the per-move all-slot rectangle loop is replaced by a throttled `elementFromPoint`, verified with fixture B WHILE dragging.

### Slice 3 — turn cards, slots, links, party, skip  (starts with a mockup gate)
- **Gate:** before any card code, one approved mockup (`ui-mockup` rule) using Muse's REAL data in its worst case (party + link chip + "4.5" badge + Appt + station + price + timer + waiting time) at Compact / Standard / Large, with the badge-colour table (kinds: counted · half · bonus · ~estimate · "?" × states: waiting · in service · done · awaiting · paid, each ≥4.5:1 contrast under all five theme palettes, timer colours re-derived for the new fills).
- Default direction (recommended, mockup decides): keep all four Muse lines (name row; service · station · price; colour-coded service timer; check-in time + ticking time in status + Appt pill), card ≈150 px wide at Standard, short non-button labels ("Pay" / "Price" / "Paid"; an assigned-not-started service in a lane reads "Assigned"); the card stays ONE direct `<button>` child of `.turns-filled-slot`, so labels are `<span>`s, never nested buttons; the "waiting" suffix lives outside the `[data-checkin-ts]` span.
- Empty slots: keep ≥5 placeholder tiles (so a lightly loaded lane remains a drop zone); only the FIRST empty one shows "+ Assign / Skip", the rest are plain dashed. Skipped card keeps its ✕ undo and time. Appointment reminder card: indigo while upcoming, red when late (never amber — amber is the Waiting fill).
- Links "1/2": n = services on the ticket, index = assignment order. Party letter + outline keep Muse's group colours. Fills use translucent colour + border + shadow, **no `backdrop-filter` on rows/cards on touch devices** (blur stays on modals/popovers).
- Card kinds and the drag clone read the shared variables; the clone gets an explicit `turns-drag-clone` class (it lives on `<body>`).

### Slice 3b — past-day view
Rebuilt on the new technician cell and card look from SHARED CSS ONLY — never the live card builder's classes or attributes (no `turns-filled-slot`, `turns-drop-zone`, `turns-empty-slot`, `data-entry-id`, `data-tech-id`, resizer, status-menu, assign or skip handlers; negative assertions in the contract test). Still price-only classification, role-gated edit; "Services billed" bar hidden; the sidebar beside it is labelled "Today".

### Slice 4 — toolbar
- **Display** popover (and ⋯) use NEW ids and are registered in `MODAL_CLOSERS` as separate body-level elements that are `.hidden` when closed (an always-present element in that list would stop Esc closing every modal after it). Switch rows drive `aria-checked` (not Tailwind colour classes); each row says its scope ("this device" / "your account"); "Hide Off techs" (Muse logic — an Off technician holding a customer stays visible); a dot on the Display button whenever anything non-default is on (Totals hidden is a privacy state, hidden Off techs removes rows silently).
- **Card info** moves into Display on Turns ONLY; Floor Plan and Queue keep their own button (a per-panel branch in `renderDashSubnav`, reusing `toggleBubblePref`).
- **Text size:** new key `muse_turns_size` = compact | standard | large, reading `muse_turns_large` as fallback and also writing it (`'1'` only for large) so a revert keeps the choice; Large still scales the sidebar. The Settings leaf "Turns Board Display" (and its search entry and the stale What's New wording) is removed with the separation setting.
- **Same commit** deletes `#turns-more-*`, `#tmore-*`, the ≤1194 hide rules (`styles.css` 208-211, 269-277) and rewrites the `_apply*` helpers.
- **Queue badge:** unique tickets in Waiting ∪ In Service, refreshed from a store-change hook (the switcher is only rebuilt on tab changes today); the switcher restyle is visible on Floor Plan and Queue too — shown to the owner.
- Next-up strip: chips keep the service abbreviation and multi-technician label; tap opens the appointment pop-up; Soon ≤30 min / Late after, per Muse today.
- Technicians button in Before/After's old slot; the "No technicians added today — click Technicians" hint keeps its wording; toolbar wraps cleanly at 834 px.

### Slice 5 — iPad pass
- Finger sizing keyed to `(max-width:1194px), (pointer:coarse)`; hover effects inside `@media (hover:hover)`; every former `title=` gets a touch-visible equivalent (Next up, "~", both "?", link chip, "price entered by tech", resize hints) — the Display popover carries a one-screen legend that also replaces the "ring key".
- Landscape (the only orientation the owner uses, S15): sidebar beside the board; DRAG is the main way to assign, so hold-to-drag, edge auto-scroll and finger-sized targets are the priority. Portrait: no drawer — the same layout just has to be usable and break nothing (the sidebar narrows to its clamped minimum).
- Hover spotlight: **desktop only** (class on the grid, never inline styles; suppressed while dragging; halo not clipped by the lane). The iPad tap-the-chip toggle is dropped (tiny target inside a card that is a button and a drag source).
- A real-iPad pass with fixture B (scroll and drag smoothness) before R3 ships.

### Acceptance per slice (all must be checkable)
- **0:** all new tests green; fixtures load in the preview; baselines stored.
- **1:** member lists identical to old Waiting / Active on fixtures A and B; drags from all lists to empty slot and filled card behave as before; the whole sidebar column is one scroller and no list is truncated; saved 560 clamps; handle works by finger; Floor-total equals the per-technician sum; `[data-checkin-ts]` still tick; Large enlarges the sidebar; no dead iPad toggle.
- **2:** golden numbers identical (or the documented add-on roll-up); "10.5t" fits without growing the cell; `getTechStatusColor` output byte-identical; Floor Plan screenshot unchanged; status menu opens from both screens; exactly one Next row.
- **3:** measured card/slot sizes per size; hit-test at centre and corners of every tile; scripted drag walk (3 sources × 2 targets + reorder + blocked cases + touch hold + scroll-vs-hold); click-swallow after drag; auto-scroll to next open slot after redraw; reminder at 29 / 30 / 31 min and late; contrast sweep.
- **3b:** read-only on a past day (no drag / "+" / resizer / skip); role-gated edit.
- **4:** every old control reaches the same function; Display switches reflect storage across reload; Esc and tab change close the new popovers; badge updates while on Floor Plan; toolbar one row at ≥1194, clean wrap at 834, no horizontal page overflow.
- **5:** script lists every touch target under 44×44 px (only listed exceptions); real-iPad pass.

## 3. Decisions (v2)

### Settled (see section 1: S1–S19). The earlier D1–D13 are approved as recommended, with these refinements from the reviews:
D1 Assigned = blue (Turns-local palette only) · D2 photo/initials (S11) · D3 total = billed Done+Paid, **renamed "Services billed today"** (default, see below) · D4 button without a station · D5 "Pref:" only · D6 New Entry removed from the Turns toolbar · D7 strip: Muse's destination, per-device on/off, default off · D8 Compact added, new additive storage key · D9 counter resizer dropped (S12) · D10 4-cell counters (S13) · D11 hover spotlight **desktop only** (iPad tap-chip dropped on review) · D12 portrait drawer → NOT built (S15) · D13 retire "Tech/turn separation" and the iPad "Active list" hide, **with their code and CSS deleted in the same release**.

### Owner answers (all five ANSWERED 2026-12-09 — recorded as S15–S19 in section 1)

| # | Question | Recommendation |
|---|---|---|
| **N1** | **How is the front-desk iPad normally held, and do you drag waiting guests onto technicians on it?** A slide-in drawer would cover the very board you drop onto. | If sideways: no drawer at all, just make portrait usable. If upright: a small bottom "waiting" bar showing the first guests (draggable) that expands, not a full slide-over. |
| **N2** | **The "who has to pay" list.** Today Waiting and Active are two side-by-side lists, so finished guests are always visible. One column with Gemini's order (Waiting, In Service, Done) pushes the pay list below the fold when 10 guests wait. | Keep Gemini's order, but pin the three section titles and guarantee each section a minimum height, so Done & Awaiting Price and its first card are always on screen. (Alternative: put Done first, as today.) |
| **N3** | **The "Seat w/ Lyn" button.** In Muse that tap assigns the suggested technician, the service stays Waiting, and the Assign & Price window opens (you decided in v6.26 that assigning never starts a service). The technician it names comes from the suggestion engine (skills, who is free, preferred tech), so it can differ from the "↑ Next" technician on the board (for example Next is Lee but pedicures go to Lyn). | Label it **"Assign to Lyn"** (honest), and keep "↑ Next" as the rotation marker. Button states: suggestion exists → button; no suggestion → none; 2+ unassigned services → per-line ✓ only; all assigned → none (card opens Assign & Price). **⚠️ Superseded 2026-12-10:** the owner reversed this for regular services — the button now follows the Next badge (a ★ preferred technician, a tech who can't do the service, a guest's 2nd+ service and wax/add-ons are the only exceptions). See docs/superpowers/specs/2026-12-10-assign-follows-next-plan.md. |
| **N4** | **Colours on one screen only, and the font.** The new card/technician colours will appear only on Turns; Queue, Floor Plan and the technician phone app keep their current colours until their turn (they share the same colour code, which I will not edit). The Color key gets a separate Turns section. Separately, Barlow app-wide (approved earlier) will change the lettering on Floor Plan too. | Yes to both, Barlow as its own release (R1) before the board work. |
| **N5** | **Release plan.** Three drops after closing time instead of five small ones: R0 (v6.33 + invisible safety net), R1 (Barlow), R2 (sidebar + technician cell + cards + past day together), R3 (toolbar + iPad). | Yes. A half-new board in front of staff is worse than waiting. |

### Defaults I will apply unless you object (each came out of the reviews)
1. **Services billed today** (not "Floor Total"): sum of the service prices Done + Paid for ALL rostered technicians, including ones hidden by the Off filter; hidden together with the Totals switch and on a past day. It will not equal Reports (Reports includes discounts, fees, retail, comps at $0), so the name says what it is.
2. **Cards keep all four lines** (name · service/station/price · service timer · check-in time + wait), about today's 150 px width at Standard; labels "Pay" / "Price" / "Paid" / "Assigned" are short non-button words. A one-card mockup with your real data is shown for approval before any card code.
3. **Automatic row density stays** (76 / 66 / 56 px) with a 4th tier for 12+ technicians; Compact / Standard / Large set the ceiling; Large still enlarges the sidebar text.
4. **Half turns keep the amber tint**; the technician "?" keeps today's meaning (cannot be counted yet) in orange, not violet; add-on counter: first one only, extras roll into "+Nb".
5. Word **"Working now"** stays for the red state; the switch is "Hide Off techs" (today's logic); Display shows a dot when anything non-default is on.
6. **A safety fix with the new button:** accepting a suggestion today saves the whole ticket and only afterwards finds out another device has it open; I add the existing "Ticket open on another device" check first. No new behaviour — it prevents an overwrite.
7. Saved widths keep their keys, clamp on read; sidebar default 300 px (range 240–460).
8. Technician initials: first letter of first and last name when there are two words (Lee and Lyn are both "L" today); 28 px avatar, 44 px tap area.
9. "+" slots: five placeholders stay (a lightly loaded lane remains a drop zone); label on the first only. Appointment reminder card indigo / red, never amber.
10. Section wording: "N waiting", "N in service", "N to pay" (Gemini's "N ready" also counts tickets that can't be paid yet).
11. No blur effect on rows and cards on touch devices (iPad performance); blur stays on pop-ups.

## 3b. Controls Gemini's mockup has no place for (where each goes)

| Control (live) | Suggested home |
|---|---|
| **Technicians** (build today's rotation; blank every morning) | Decided (S8): the slot where Gemini's "Before / After" button sat, between ⋯ and Quick Sale. |
| **Tap a technician's photo** → Available / Break / Off + service list + notes | Unchanged: avatar tap (Gemini's mockup made it inert). |
| **New Entry** | Removed from toolbar, header "+ Check In" covers it (D6). |
| **Date ‹ › + day picker + past-day view** | Same place (Gemini's arrows were inert). Past-day grid rebuilt in the same look in **slice 3b**, still read-only; the sidebar beside it is labelled "Today". |
| **Card info** (3 boxes, per user, synced) | Inside Display on Turns ONLY; Floor Plan and Queue keep their own button. |
| **Totals / Off techs / Appointments** | Switches inside Display (replaces the iPad More menu). |
| **CSV / PDF** | Inside ⋯. |
| **Quick Sale** | Right end of the toolbar (as Gemini). |
| **Appointment reminder card in a tech's row** ("Next appt · in 12m", turns red when late) | Stays in the lane, glass look, same size as a card. |
| **Skipped-turn card with ✕ to undo** | Kept (Gemini's skip had no undo). |
| **Suggested technician "→ Name? ✓"** on a service line | Kept per service; the single "Assign to Name" button is for a guest with ONE unassigned service (N3). |
| **Drag-and-drop (assign, move, reorder) + hold-to-drag on iPad** | Unchanged; every listed drag selector stays. |
| **Resize: technician column, sidebar** | Kept; saved widths clamped on read; technician seam becomes an in-flow per-row element; double-click resets (Gemini). |
| **Color key** (account menu) and **in-app Guide** text | Updated in the SAME release as any colour/word change; the Color key gets a separate "Turns board" section (other screens keep their colours). |

## 3c. Review status

Q1–Q3 answered (S11–S13). Q4 and Q5 became N4 and the design-change question below. Q5 (anything else changed in Gemini since export) is still open and not blocking until Slice 2.

Three adversarial reviews (layout/drag, data-safety/rollback, completeness) produced 93 findings; triage is in `REVIEW-TRIAGE.md`.

## 4. Coverage map — every inventory row is in exactly one line

Treatments: **KEEP** works unchanged · **RESTYLE** same behaviour, new look · **NEW** new visual (data already exists) · **MUSE** Muse's rule beats the mockup · **DROP** not built (reason) · **D#** owner decision above. Slice in brackets.

### Gemini rows

| IDs | Area | Treatment |
|---|---|---|
| G-001–G-015, G-017–G-019 | Layout & scroll (pinned header, two scrollers, per-row scroll) | RESTYLE [0/1]; verify frame, no page scroll |
| G-016 | Gutter 8 px wider than header | RESTYLE [4] (match header) |
| G-020 | Toast | KEEP |
| G-021–G-023 | Toolbar structure | RESTYLE [4] |
| G-024–G-029 | View switcher pill | RESTYLE [4] |
| G-030 | Queue count badge (unique tickets in Waiting ∪ In Service) | NEW [4]; refreshed from a store-change hook, not only on tab change |
| G-031–G-034 | Date navigator | MUSE [4] (real, not inert) |
| G-035–G-036, G-040–G-042, G-044 | Display button + popover mechanics, ⋯ | NEW [4] (new ids; separate `.hidden` wrapper registered in `MODAL_CLOSERS`; dot on Display when non-default) |
| G-037 | Before / After | DROP (S4); its slot is taken by the **Technicians** button (S8) |
| G-038 | Quick Sale placement | RESTYLE [4] |
| G-039, G-043 | Control heights; no New Entry | RESTYLE [4]; D6 |
| G-045–G-052, G-056, G-058, G-063–G-064 | Next-up strip look | RESTYLE [4] |
| G-053–G-055, G-061 | Late / Soon / code tags | RESTYLE [4], thresholds = Muse's (due ≤30 min, late after) |
| G-057, G-059–G-060, G-062 | Chip tap target, which appointments, hide when empty | MUSE [4]; D7 |
| G-065–G-073, G-082–G-091 | Tech row, avatar, ring, status text, total, name | RESTYLE [2]; D1, D2, D3-privacy |
| G-074–G-081 | Avatar (black circle + ring) | REPLACED by S14: status-tinted fill + dark outline for initials, status-colour outline for photos [2]; colours per S3/D1 |
| G-092 | Avatar "not interactive" | MUSE [2] (tap opens status menu) |
| G-093–G-098 | Tech column seam | RESTYLE [2]; in-flow per-row seam, one delegated listener; keep Muse key, clamp on read; double-click reset |
| G-099–G-111 | Counters: 4 fixed cells (turns · "?" · bonus · add-on) | RESTYLE [2]; D10/S13 (half turn as "10.5t", constant width) |
| G-112–G-113 | Turn-count logic | MUSE (S5: half-turns, ~, ?, count-on-assign stay) |
| G-114–G-121, G-127–G-129 | Card size / frame / footer timers | RESTYLE [3] after the **mockup gate** (four Muse lines kept; ~150 px Standard); automatic row density (76/66/56 + 12+ techs tier) kept; Compact/Large via variables |
| G-122–G-126, G-130–G-133, G-135 | Detail line, badge precedence, station/price | MUSE [3] (Muse badges: N, N.5, ~N, Bonus, ?) with a **badge-colour table** (kind × card state, ≥4.5:1) in the mockup |
| G-134 | "Card body not clickable" | MUSE [3] (whole card = Assign & Price) |
| G-136–G-143, G-145, G-147–G-149, G-152–G-153 | State fills: Paid, Waiting, In Service, Done, Awaiting, tags | RESTYLE [3] (Gemini fills adopted) |
| G-144, G-146, G-150, G-155–G-156 | "Finish & Pay" / "Set Price" | RESTYLE as SHORT label spans (S2): "Pay" / "Price" / "Paid" / "Assigned" — never nested buttons |
| G-151, G-358 | $0 shows as awaiting price (any status) | MUSE (status decides, not price) |
| G-154 | "Appt" only on paid cards | MUSE (Appt pill on any card that came from an appointment) |
| G-157–G-163 | Set Price modal | DROP (Assign & Price prices) |
| G-164–G-169 | "+ Assign / Skip" slot look | RESTYLE [3]; ≥5 placeholders kept (lane stays a drop zone), label on the FIRST only; hover styles inside `@media (hover:hover)` |
| G-170–G-177 | Slot popover | MUSE [3] ("+" opens the waiting-service picker; "Skip a turn" stays there) |
| G-178–G-185 | Check-In modal from the slot | DROP (separate check-in revamp) |
| G-186–G-193 | Skipped slot | RESTYLE [3]; MUSE (✕ undo, time shown) |
| G-194–G-206 | Multi-service links | RESTYLE [3]; "1/2" numbers by assignment order |
| G-207–G-216 | Party letter + outline | RESTYLE [3] (colours = Muse's GROUP_COLORS) |
| G-217–G-227 | Hover spotlight | NEW [5]; D11 — desktop hover only (class on the grid, never inline style); iPad tap-chip dropped |
| G-228–G-241 | Sidebar frame, resize, section order | NEW [1]; one scroller for the whole column, headers scroll with content (S16); width = `--turns-side-w` 240–460, key kept and clamped; D12/N1 for portrait |
| G-242–G-256 | Waiting section | RESTYLE [1]; D4, D5; keep party letter, star, note preview, timer, service lines (Gemini lacks them) |
| G-257–G-264 | In Service section | NEW [1]; keep per-service lines |
| G-265–G-276 | Done & Awaiting section | NEW [1]; "Set Price/Pay" are labels (S2) |
| G-277–G-281 | Floor Total | NEW [1]; D3 — renamed "Services billed today", Σ over ALL rostered techs via one shared helper, `.turns-billed` on the whole bar, hidden on past day |
| G-282–G-297 | Display popover | NEW [4]; Card info stays 3 boxes (MUSE, Turns only); settings stay remembered (MUSE); scope labelled per row; "ring key" replaced by a legend (S14 removed the rings) |
| G-298–G-303 | ⋯ overflow (CSV, PDF) | RESTYLE [4] |
| G-304–G-324 | Colour/status tokens | NEW — tokens defined on `:root` in slice 0 with TODAY's values; Turns-local palette flips in slices 2–3; `getTechStatusColor` / `serviceLineStyle` FROZEN; Color key + Guide updated with the release |
| G-325–G-335 | Typography, numerals | Barlow = own release R1 (before slice 2 picks widths); tabular numerals RESTYLE; counter widths in `em`/`ch`, offline fallback tested |
| G-336–G-346 | Responsive | NEW [5] iPad plan (S6, S15 — landscape only, no drawer); finger sizing keyed to `(max-width:1194px), (pointer:coarse)` |
| G-347–G-357, G-359–G-368 | Empty/edge states | RESTYLE; auto-scroll to next open slot = KEEP (L-124); widen counters for "10t"; names/long text truncation + title |

### Live rows (every one must still work)

| IDs | Area | What the rebuild must prove |
|---|---|---|
| L-001–L-026 | Sub-nav & toolbar | Every button reachable at desktop AND iPad; toggles show state (switch in Display); ids still exist or are replaced in the contract test |
| L-027–L-046 | Date & past-day view | Past day opens, edit rules by role, export works; restyled in slice 3b with NO live drag/edit classes |
| L-047–L-062 | Appointments strip + in-row reminder | Strip tap → pop-up; reminder appears at ≤30 min / red when late |
| L-063–L-082 | Technician cell | Status order (Off→Break→Working→Assigned→Available), Next-up, $ billed hides with Totals, Off tech holding a customer stays |
| L-083–L-105 | Counters & classification | Numbers identical before/after on the same data (golden test) |
| L-106–L-128 | Turn cards | Every line (service, station, price, timer, check-in time, Appt, links, party) present — settled by the slice-3 mockup gate; Large text works |
| L-129–L-146 | "+" slots and skip | Picker, Assign & Price pre-fill, skip + ✕ |
| L-147–L-172 | Drag-and-drop | All sources/targets, hold-to-drag on iPad, drop rules, "anyway?" warnings, reorder |
| L-173–L-214 | Sidebar lists | Same members/order/status wording; ✓ accept; note preview; star; timers tick |
| L-215–L-219, L-223–L-226 | Resize handles (sidebar, technician column) | Saved widths still read (clamped); handles placed correctly; finger-sized hit area |
| L-220–L-222 | Counter-column resizer + its pixel arithmetic | **DROP (S12)** — full deletion set in slice 2 |
| L-227–L-249 | Tech status menu & notes | Opens from avatar on Turns and Floor Plan; notes save |
| L-250–L-268 | Technicians selector / rotation | Unchanged |
| L-269–L-278 | iPad More menu | Replaced by Display/⋯ in slice 4 (Active-list row already gone in slice 1); every function still reachable; ≤1194 hide rules deleted in the same commit |
| L-279–L-292 | Display settings | Saved values honoured; new `muse_turns_size` key with fallback to `muse_turns_large` (also written for rollback); Settings leaf + search entry removed |
| L-293–L-306 | CSV / PDF | Same files |
| L-307–L-317 | Rollover/archive | Untouched |
| L-318–L-333 | Keyboard / touch | Esc closes, 0.4 s hold-to-drag, drag clone styling unaffected by panel-scoped glass |
| L-334–L-345 | Permissions | Role checks unchanged |
| L-346–L-367 | Live refresh, suggestions, sync | `window.renderTurns` name kept; `#panel-turns.active` redraw works; exports used by Floor Plan/Settings/Reports kept |

## 5. Hazards the rebuild must not trip (v2)

1. The drag system = class names + `data-entry-id` / `data-tech-id` + `elementFromPoint`; the selector string appears in `turns.js` three times and in `styles.css` (touch-action, no-select, compact padding). They must always list the same hosts. A glass overlay above a tile breaks drops.
2. A card is ONE direct `<button>` child of `.turns-filled-slot` (`.turns-reorder-target > button` depends on it). Nothing clickable nests inside it without `pointer-events:auto` + `onpointerdown` stop + click stop (the ✓ chip and the new Assign button).
3. Large text keys on the literal Tailwind classes `text-[9/10/11px]` until the text-scale variables from slice 0 replace them everywhere at once.
4. Tablet CSS matches the literal inline text `width:380px`; replaced by `--turns-side-w` in slice 1.
5. Totals privacy: `.turns-billed` class pair. The new bar carries it, renders '' when hidden, has no `$` in `title`/`aria-label`; the portrait pattern and the Display popover stay inside `#panel-turns` or show state words only. (CSV/PDF always include billed dollars — the toggle is visual only; unchanged.)
6. The tech status menu width 760 is hard-coded twice (`turns.js:1234` and the markup).
7. The drag clone lives on `<body>`: tokens on `:root`, explicit `turns-drag-clone` class, nothing scoped to `#panel-turns` that the clone needs.
8. **Frozen shared code:** `getTechStatusColor`, `serviceLineStyle` (return values, labels), `.turns-col-resizer` CSS (Floor Plan's resizer reuses it), `showTechStatusMenu(event, id)` signature, every export Floor Plan / Settings / Reports / tests import from `turns.js`, `window.renderTurns`, `#panel-turns.active`.
9. Global classes are never edited for Turns: new rules are prefixed `#panel-turns` (or a new class). A before/after screenshot of Floor Plan and Queue at 1440×900 and 1194×834 accompanies every release.
10. Keys: never rename `muse_turns_split`, `_techcol_w`, `_totalcol_w`, `_large`, `_hide_active`, `_sep`; new keys are additive and read the old as fallback.
11. Half-updated devices: list hosts keep their ids in every release; every render is null-safe per region; new files in precache; rollback ships under a new version number.
12. `renderTurns` is called from checkout, status, check-in, calendar and photo code and while Turns is hidden; it must never throw and never measure layout.
13. Any element in `MODAL_CLOSERS` must be `.hidden` when closed; no id-level `display:` rule on such elements.
14. Spotlight is a class on the grid (never inline style — the drag engine wipes inline opacity on drop and the grid redraws every 60 s); suppressed while dragging; desktop (`hover:hover`) only.
15. History cards never carry live drag/edit classes or attributes.
16. Fixtures never touch the production server: `hydrate()` only, in the localhost preview or Node tests.

---

## 6. Build log (what was actually built, and where it differs from the plan above)

**Slice 0 — done** (`d16a81f` tests / fixtures / verbatim extractions / null-safe renders, `d23b087` baselines). Deviation: the CSS variables item (slice 0 item 8) was NOT done in slice 0 — each variable is defined in the slice that first uses it (the `--turn-*` status tokens in slice 1; card-size / text-scale variables arrive with slice 3). Nothing consumed them earlier, and unused variables rot.

**Slice 1 — done (branch, not released; ships in R2).** Screenshots in `slice1/`.
- Sidebar = ONE scroller (`#turns-side-panel`, `overflow-y:auto`), three `<section data-sec>` blocks rendered by `renderTurnsQueue` into the two existing hosts (Waiting host holds 1 section; active host holds In Service then Done & Awaiting Price), pills "N waiting / N in service / N to pay", "Services billed today" bar last (`turnsBilledTodayTotal` = Σ `techBilledToday` over every rostered technician; renders empty when Totals is off or on a past day; cents + thousands separator). The ids `turns-waiting-label` / `turns-active-label` / `turns-active-col` are gone; `turns-billed-bar` is new and frozen.
- `turnsSidebarMembers` no longer returns `active` (the old "complete first" merge) — the two sections replace it; nothing else read it.
- Width: `--turns-side-w` on `#panel-turns`, default 300, clamp 240–460 on every read (`clampTurnsSideW`), key `muse_turns_split` unchanged; handle is 24 px wide (same footprint via −5 px margins), drag is relative to the grab point, double-click resets to 300. All four literal `[style*="width:380px|300px"]` tablet rules deleted; a 260 px default below 768 px.
- iPad "Active list" hide fully retired (`applyTurnsHideActive`, `toggleTurnsActive`, More-menu row, CSS). A stored `muse_turns_hide_active` is simply ignored.
- "Assign to Lyn": labelled button on its own full-width line under the service row (the row wraps) — a long name never squeezes the service label; the "→ Lyn?" text it duplicated is gone. Same `onpointerdown`-stop / `pointer-events:auto` / click-stop triple as the old ✓. **Safety fix (N6):** `acceptSuggestion` now asks `blockIfTicketOpenElsewhere(entry)` (new export in `queue.js`, shared with `showGroupAssignModal`, identical wording) BEFORE it saves the ticket; unit-tested with a held lock (nothing written, nothing sent, desk told why).
- Card shell: `.turns-side-card` + status class using the new `--turn-wait|service|done|await-*` tokens (Gemini light values, on `:root`). Card content, `serviceLineStyle` pills and every drag/touch hook are untouched.
- Verified in the preview: fixtures A and B at 1440×900 / 1194×834 / 834×1194; drag from a sidebar card to a lane opens Assign & Price with that technician; "Assign to Mia Nguyen" opens the modal; Totals off empties the bar; past day empties it; saved 560 → 460; touch-style pointer drag +90 px → 390, clamps 240/460, double-click → 300; Large text scales the sidebar.
- Not verifiable without hardware: real finger drag / scroll feel (slice 5 real-iPad pass).

**Slice 2 — done (branch, not released; ships in R2).** Screenshots in `slice2/`.
- Each technician is one glass row `[cell | seam | cards]` (`.turns-tech-row`, `data-tech-row`). The cell = status-tinted avatar (36 px; light fill + dark outline; a photo keeps the outline; initials otherwise via `turnsInitials`) + "↑ Next" badge + status word chip + billed $ — the avatar/word/$ block is ONE `<button>` (44 px tall tap target) carrying `showTechStatusMenu(event,id,'turns')` — then the name, and the counter square on the right.
- Turns-local palette `turnsTechPalette(label)` replaces the inline `avPres`. `getTechStatusColor` is untouched and a test pins its five return values (Floor Plan compares `bg === '#f3f4f6'`). `showTechStatusMenu` gained an OPTIONAL third parameter; from the Turns board the big ring uses the Turns colour, every other caller is byte-identical.
- Counter square = `turnsCountersHtml`: ALWAYS four cells (turns · "?" / "+Nb" · add-on), each in its own place; "10.5t" fits the constant 38 px turn cell (measured, no overflow in fixture B); every row's square sits at the same x and is 65 px wide. Half total = amber cell; "?" = orange; add-on zero stays visible but muted. With dedicated counters ON the first add-on the technician does shows in the add-on cell and any others roll into "+Nb" (the old iPad rule, now the only rule — a documented difference from the old desktop column; the owner has one add-on).
- Width: default 216 (was 155), clamp 176–280 (was 120–280) so the cell always holds the avatar + "Working now" + the square; older saved widths clamp on read. Large text adds +28 px so the status word still fits. The in-flow seam (`.turns-seam`, 24 px hit area overlapping only padding) is driven by ONE delegated pointer listener; drag, release-saves, `pointercancel`, double-click-reset all verified with a real mouse (45 px drag → 261, saved '261'; double-click → 216).
- Deleted: the counter-column resizer set (`_clampTotalColW`, `turnsTotalColW`, `_applyTurnsTotalColW`, `setTurnsTotalColW`, `--turns-totalcol-w`, `thandle`, the `+8+…` arithmetic), the two absolute `.turns-col-resizer` strips on the Turns board, the `onTablet` matchMedia state and its re-render listener (a tablet-only layout no longer exists). `.turns-col-resizer` CSS stays for Floor Plan. `turnsSep()` is still honoured: divider = the seam line, lane = the recessed track behind the cards.
- Drag: pointermove no longer measures every slot — one `elementFromPoint` per animation frame, plus edge auto-scroll (`turnsEdgeScrollDelta`: 56 px band, ≤16 px/frame) so a held finger near the top/bottom scrolls the board. Verified with fixture B and synthetic pointer events: hold at bottom edge → scrolled 336 px; hold at top → back to 0; exactly one highlighted slot and it is the one under the pointer; release opens Assign & Price with that technician.
- Not done on purpose: the planned 4th row-density tier for ≥12 technicians. A card's own content (name, service, timer, time line) already needs ~59 px, so shrinking `min-height` to ~48 changes nothing; it belongs to slice 3 (the card redesign). Measured pitch: 8 fully visible rows at 1440×900 (was 7), 7 at 1194×834 (was 7), 10 at 834×1194 (was 11 — portrait only has to be usable; the cell takes 216 of 464 px, the owner can drag the seam to 176; revisit in the slice-5 iPad pass).
- Suggestion for the owner (NOT built): dropping a customer on the technician's name/avatar does nothing today (only the card slots accept drops). Making the whole row a drop target would suit drag-first iPad use. **Owner 2026-12-09: good idea, but FUTURE — parked in `IDEABOARD.md`, do not build in this overhaul.**
- **Slice 3 mockup gate — APPROVED 2026-12-09 with one condition: KEEP THE CURRENT TEXT FORMATTING** (name 11 px semibold, detail 10 px, timer 10 px bold, meta 9 px, Appt 8 px, badge 11 px bold) — the larger/bolder text in the mockup "does not fit as well". So Slice 3 changes colours, labels, link chip and spacing only; card stays ≈150 × current height at every size. Darker timer colours (#166534 / #8a4b00 / #b91c1c / #4b5563) and the Gemini state fills are approved.

**Slice 3 + 3b — done (branch, not released; ships in R2).**
- Cards: fill / border / text come from state CLASSES (`.turns-card` + `.tc-wait|service|done|await|paid`) reading the `:root --turn-*` tokens — no inline colour on the card button any more, so the five themes and the drag clone (on `<body>`, now tagged `turns-drag-clone`) read the same values. **Text sizes/weights are the CURRENT ones** (owner condition): name 11 semibold, detail 10, timer 10 bold, meta 9, Appt 8, badge 11 bold — still set by the Tailwind `text-[Npx]` classes, so Large text and Card info toggles behave exactly as before (verified: Large → 13/12/11 px, no clipping; Card info hide-service + hide-time leaves "Pay").
- Pure helpers (all exported + tested): `turnsCardKey`, `turnsBadgeKind` (same precedence as the old pill: estimate · half · bonus · "?" · counted), `turnsActionLabel` ("Assigned" / "Pay" / "Price" / "Paid", nothing in service), `turnsTimerColor`, `turnsLinkLabel` ("1/2" by assignment order, only when 2+ services have a technician). One shared inner-markup builder `turnsCardInnerHtml` is used by BOTH the live grid and the past-day view so they cannot drift.
- Timer colours are mapped to darker ones **inside turns.js only** (`servicetime.js` untouched — other screens use it): #2a7a4f→#166534, #b07a1a→#8a4b00, #c0392b→#b91c1c, #6b7280→#4b5563. The old ones were 2.9–3.3:1 on the new fills; all text now ≥4.5:1 under all five palettes (`test/turns-card-contrast.test.js` reads the real CSS tokens + `theme.js` palettes, so a later colour edit fails the test, not the iPad).
- Empty slots: still 5+ dashed drop tiles per lane; only the FIRST says "Assign / Skip", the rest are a plain "+". Hover styles sit in `@media (hover:hover)` (no stuck hover after a touch). Skipped card restyled (✕ undo + time kept). Appointment reminder card (`turnsDueNoteCard`, now exported): indigo while upcoming, red when late — never the amber Waiting colour.
- Fixed in passing: customer name, service label and station were put into `innerHTML` unescaped (a kiosk-typed name reached the board) — now `escHtml`; the full name is also the card's tooltip.
- **Bug fixed (confirmed on the iPad-portrait width):** the ≤1024 px rule `.turns-slot-row .flex-shrink-0 {width:130px !important}` matched every descendant, so the turn badge and party chip were forced 130 px wide. It is now a direct-child selector (`.turns-slot-row > .flex-shrink-0`). Measured at 834×1194: wrappers 130, badges 16–43 px, party chips 14 px.
- Slice 3b (past-day view): rebuilt from SHARED classes only — technician cell (static, no status button / seam), `turns-card tc-paid` cards, the same party outline / "1/2" chip; no `turns-filled-slot`, `turns-drop-zone`, `turns-empty-slot`, `data-entry-id`, `data-tech-id`, status-menu, assign or skip handlers (negative assertions in the tests, mutation-checked). Still price-only classification and role-gated edit; "Services billed" bar hidden; the sidebar gets a "Today" tag so it is clear it shows the live queue.
- Deleted: `turnPillStyle`, the inline card fills, the amber reminder colours, the descendant 130 px rule (listed under RETIRED slice 3 in the contract test; `DONE_SLICES` now 1·2·3).
- Verified in the preview (fixtures A/B, localhost, disconnected): 20 live cards, no clipped card at 1440/1194/834; drag clone keeps the card's state colour and the drop target highlights; cancel leaves no clone / highlight; past day (yesterday's records) renders 4 rows / 11 cards with none of the live hooks; `<b>` in a name shows as text; skipped + both reminder cards look right; the skipped card no longer makes its lane taller.
- Not done on purpose: the whole-row drop target (parked in IDEABOARD.md by the owner's decision) and any change to text size/weight.
- Not verifiable without hardware: real finger drag / scroll feel (slice 5 real-iPad pass).

**R2 review round 1 (Slices 1→3b + Color key / guide) — three read-only reviewers, 2026-12-09.** Correctness, necessity and cosmetics each reported; every finding was triaged against the real code.
- **Applied — safety:** the kiosk-typed party label (`groupLabel`), the "+" slot picker (customer name, service label, tech name) and the technician-order modal were put into `innerHTML` unescaped (stored-XSS shape, same family as the card fix in slice 3) → all `escHtml`; the sidebar avatar is null-safe (a nameless entry no longer blanks the whole sidebar). Failing-first tests for each.
- **Applied — drag:** edge auto-scroll fires only while the pointer is over the board (`turnsEdgeScrollDelta` takes optional x/left/right) — lifting the lowest sidebar card used to scroll the lanes away.
- **Applied — technician cell:** the status word is its own span that ellipsizes (`text-overflow` does nothing on a flex container). Measured in the preview: default width 216→**224**, minimum 176→**208** (first non-clipping width is 216, so the default has 8 px to spare; at the minimum only "Working now" truncates). A plain click on the seam no longer writes the saved width (`turnsSeamResult`). Seam is `touch-action: pan-y` (a vertical swipe still scrolls the board) with a wider invisible hit area on coarse pointers.
- **Applied — contrast (≥4.5:1 on all five palettes, now test-enforced):** status text Available #047857→#065f46, Working now #be123c→#9f1239, On break #b45309→#92400e; avatar initials use the same darker text colour; sidebar in-service pill → #065f46; bonus / add-on cells → #115e59; "?" → #9a3412. `test/turns-card-contrast.test.js` now covers chip, avatar, sidebar pills, counters, Next badge, and asserts the printed timer colours equal the `--turn-t-*` tokens. Mutation-checked: restoring the old colours fails the test.
- **Applied — touch / hover:** Assign button ≥40 px on coarse pointers; skip ✕ padded (6 → 10 px on touch) and labelled; every `:hover` on the board (assign button, ✕, seam, sidebar card) is inside `@media (hover:hover)` (the Tailwind `hover:brightness-95` on the sidebar card is now a media-query rule) so nothing stays "stuck" after a tap.
- **Applied — Large text / crowding / clipping:** link chip, party letter, Appt pill and "?" now scale in Large mode (the Appt pill moved from inline styles to the `.turns-appt` class); when a card has BOTH a party letter and a "1/2" chip the chip moves to the meta line so the customer name keeps its room; counter cells clip instead of overflowing.
- **Applied — wording:** Color key rows now say the card word ("Assigned" / "Pay" / "Price" / "Paid"), explain the counter square, the Next mark, "Assigned — has a waiting customer" and the Skipped card; the "?" legend badge sits in a state class; close button labelled. Guide: drag lands on one of a technician's *boxes* (not the whole row), "Assign to name" gives the customer to the technician *named on the button* (the suggestion, which can differ from Next) and opens Assign & Price; past day is a record that managers can still edit; the false "identical on Queue, Turns and Floor" line corrected; "colored" / "red" spellings. 
- **Applied — tests tightened:** Totals-off wiring on the live bar, drag-clone / escaping / past-day assertions that previously over-promised, JS ↔ token drift.
- **Rejected / noted:** none of the correctness findings were false; two cosmetics suggestions (re-theme the Floor-style appointment strip now; role/tabindex on every "+" tile) are deferred — the strip is R3 slice 4, keyboard roles are an a11y pass of their own.
- **Deferred:** at iPad-1194 the wider technician cell leaves ~2.3 cards per lane → tune in Slice 5 with the real iPad; dead `showColumn` branch of `turnsDedDisplayPlan`; unused `TURNS_TECH_PALETTE.key`.
- **Owner decision raised (not built):** each unassigned service line in the sidebar's Waiting card gets its own full-width "Assign to <Name>" button (Maya Lin shows two). The plan (§3b) intended ONE button for a one-unassigned-service guest and a compact per-line choice for 2+. Stacked buttons make tall Waiting cards that push the pay list down. Screenshot: `slice3/after-board-desktop.jpg`.
- Results: full per-file suite **87/87**; preview (fixtures A/B, disconnected localhost) — 20 live cards, 0 clipped at default and Large, party+link cards move the chip, escaped party label renders as text, Color key renders from the real palette/classes (`slice3/after-color-key.png`, re-shot).

**R2 final senior-engineer review — verdict "SHIP AFTER FIXES", 2026-12-09.** Read-only reviewer over the whole `d16a81f..HEAD` range. Confirmed: turn logic byte-identical to d16a81f (render / CSS / drag hit-test / seam code only), no persisted-data shape change and no new localStorage keys (old saved widths just clamp), all user text escaped, no production dispatch from tests, every CSS token defined where read, Floor Plan / Worker untouched, version trio consistent and unmodified, plain `git revert` of the range is safe. Test results (each file run alone): golden 11/11, cards, contrast 12/12, techcell 19/19, contract 17 pass + 2 intentional slice-4 skips, wave1-helpers 18/18.
- **Applied:** edge auto-scroll waits for the first real pointer move (a long-press pick-up near the top/bottom of the board used to scroll it by itself); the technician button's label says ", next up" (the visible Next badge was swallowed by `aria-label`); the mouse-only resize seam is `aria-hidden` instead of a labelled separator that is not focusable; the status-menu big avatar escapes the photo URL and the initial (pre-existing); skip ✕ touch target 35→39 px; guide wording — "Assign to name" assigns FIRST and then opens Assign & Price (the modal does not wait for a confirm); Settings copy for "Separate counters for always-bonus add-ons" now says what the board shows (the first add-on a technician does gets the cell; the rest are counted in "+b").
- **Owner decision raised:** the board has ONE add-on cell (owner's Slice-2 answer: "I only have 1 add-on"); Settings used to promise up to three, and desktop used to stack all of them (iPad has merged since v6.08). Counts are never lost — add-ons 2 and 3 roll into "+Nb". Confirm the live `bonus_services` count; if more than one add-on is really used, the cell needs a design call.
- **Required before release (not code):** the real-iPad pass — long-press drag, edge scroll, the seam, the split handle (already Slice 5's pass).
- **Deferred / noted:** dead `turnsDedDisplayPlan` `showColumn` branch + its pinned test, `TURNS_TECH_PALETTE.key`, `_kind` vs `turnsCardKey` duplication, hard-coded teal / seam / lane colours outside the tokens (tidy-up for R3); "Services billed today" sums the rostered technicians in today's order (same concept as before slice 1; may differ from Reports if a technician was removed mid-day); the "N to pay" pill counts awaiting-price tickets that cannot be paid yet; 21 images (~1.8 MB) under `docs/turns-overhaul/` are published by GitHub Pages (harmless fixture/screenshots; can be moved out of the Pages root later).

**Slice 4 — done (branch, v6.37; plan `SLICE4-PLAN.md` v2, owner-approved 2026-12-10 "yes to all three": glass on Floor Plan + Queue too · Compact deferred · Totals stays a switch inside Display, no extra eye button).** Screenshots in `slice4/` (before = v6.36 HEAD served side by side, after = this build; 1440×900 and 1194×834, plus the Display pop-up and Floor Plan edit mode).
- Turns toolbar = ONE row at 1440 / 1194 / 1180 (wraps cleanly to two at 834): floor switcher · ‹ date › · Display ▾ · ⋯ · Technicians · Quick Sale. Glass look = scoped classes only (`.tb-glass` on the three dash-heads, `.tb-btn`, `.subnav-seg--floor`); the shared `.btn-secondary` / `.subnav-seg` / `.subnav-btn` rules are untouched (the `.btn-secondary` background is test-pinned; a tripwire test fails if any selector inside the Slice 4 CSS section is not scoped to the new classes — it does not watch the shared rules elsewhere in the file). A one-off selector audit of the whole diff (every added selector scoped, every removed rule Turns-only) stands in for screenshots of Calendar / Sales / Reports / Payroll / Gift Cards. Controls 40 px on desktop, 44 px on touch / ≤1194.
- **Display ▾** = body-level dialog (`#turns-display-pop`, in `MODAL_CLOSERS`; Esc / tab change / outside tap / the other pop-up close it; focus moves in on open and back to the button on close). "Just you · on every device": Service time · Technician · Service (synced `toggleBubblePref`). "This device · for everyone": Tech $ totals · Hide Off techs ("A tech with a waiting or in-service guest still shows" — the existing rule: a Pay / Price card does NOT keep an Off tech on the board) · Upcoming appointments · Text size Standard | Large. Switches are `role=switch` + `aria-checked`, updated IN PLACE while open (a synced change never swaps a switch out from under a finger). On a past day Service time, Hide Off techs and Upcoming fade and say "Not used on past days" (past-day cards never show service time; the Off filter and strip are today-only). The number on Display = Off techs actually hidden today (one shared filter `_turnsOffHidden` with the grid) + any card box off (Service time not counted on a past day). **Hidden Totals are NOT counted** (shipped in **v6.38** — v6.37 `2b888ab` went live first with Totals counted; owner, 2026-12-10, after the senior review: Totals stays two taps with no eye button, and since it is often kept hidden all day a permanent "1" would teach staff to ignore the number; the missing $ is its own cue). Focus moves into a pop-up only when it was opened from the keyboard (a tap leaves no focus ring on the iPad) and returns to its button on close.
- **⋯** = dialog with Export CSV / Export PDF (closes, then runs the export).
- **Upcoming strip** (was "Appointments"): one-line 272×34 chips (44 on touch) — time · guest · tech(s) · tag. Tag = red "Late · Nm", indigo "Soon · Nm" (≤30 min), "Due now", else the first service with "+N" kept outside the ellipsis. One chip per booking (grouped by `apptId`; the calendar's "Unassigned" placeholder reads "No tech"); count beside the label; tap opens the appointment; the sideways scroll survives the minute refresh; hidden on a past day.
- **Hidden Off techs are announced:** "N Off tech(s) hidden — Show" under the last row; the all-Off empty state offers "Show Off techs".
- **Queue count** on the floor switcher (Turns / Floor Plan / Queue): unique guests waiting or in service (= the Turns sidebar's two lists; guests waiting to pay excluded), written from `onStateChange` after the connection return and before the desk gate, wrapped so a failure is reported, never thrown. Floor tabs get `aria-label` / `title` (words are hidden ≤1280 px) and `aria-current`.
- Card info: inside Display on Turns only; Floor Plan / Queue keep their button (now same 18 px icon as the other toolbar buttons).
- Deleted: the ⋯ More menu + its document listener + the ≤1194 hide rules, the five old toggle buttons, New Entry (header "+ Check In" covers it), the Settings leaf "Turns Board Display" (`renderTurnsDisplaySettings`), the tech/turn separation setting (`turnsSep`, `turns-sep-*`, recessed lane — every iPad now shows the divider; a stored `muse_turns_sep` is ignored). Listed under RETIRED slice 4 in the contract test; `DONE_SLICES` = 1·2·3·4.
- **Deviations from the plan (and why):** (1) no `muse_turns_size` key / resolver — with Compact deferred, Standard | Large maps 1:1 onto the existing `muse_turns_large`, so a new key would only add a migration; it arrives with Compact. (2) no `bubbleRows()` / `bubblePrefsAnyHidden()` exports — `getBubblePrefs()` already returns what Display needs. (3) Totals is NOT dimmed on a past day — the plan was wrong: the past-day cells show "$N billed" and the Totals switch hides it there. (4) no `store.rev` memo on the badge — the count is a single pass over today's queue and writes text only. (5) chips 272 px (plan ≈248) so a typical name + tech fit; hover title carries the full text. (6) "Due now" added for minute 0 (the plan's tags had no wording for it). (7) group labels "Just you · on every device" / "This device · for everyone" (plan: "Saved to you (any iPad)" / "This iPad only") — the same pop-up runs on the desk monitor. (8) strip label "Upcoming" + count (plan: "Next up") — "Next up" already means the technician rotation on this board.
- **Bugs found while building (both fixed, failing-first tests):** the scoped glass rule set `display`, which outranked Tailwind `.hidden` and revealed Floor Plan's "Reset layout" outside edit mode (display now lives on the single-class `.tb-btn` only; test forbids `display` in any `.tb-glass` rule). Stepping to a past day left the Upcoming strip visible (also true in v6.36: `loadTurnsHistory` re-rendered only grid + sidebar) — it now calls `renderTurns()`.
- **Review round 1** (correctness / necessity / cosmetics, read-only): no blockers. Applied — in-place switch updates; badge try/catch; ⋯ `aria-expanded` repaint; real tag ellipsis; Off counted only when someone is hidden; chips grouped by `apptId` + "No tech"; both pop-ups are plain dialogs with focus in/out; touch tray padding 2 px (38 px tabs fit a 44 px tray); text-size buttons 44 px on touch; device-neutral labels; table-driven routing test for every Display switch; guide bullets in both Turns sections; What's New names New Entry → "+ Check In", the renamed labels and the Queue-count rule; stale "⋯ More" comments; `_tEsc` → shared `escHtml`; past-day rows fade the switch only and say "Not used on past days"; Queue filter chips 40/44 px and slimmer at ≤1194 (Hide Paid back on row 1 — Quick Sale / Add Guest wrap to row 2 exactly as in v6.36); quieter Display count; tokens for the strip tag / Queue badge colours; focus rings on the new controls; `.tdp-row` switch outline at `--outline`; "Show Off techs" accessible name. Rejected / deferred — flipping "Hide Off techs" to "Show Off techs" (kept the approved wording; offered to the owner); restyling the Card info pop-up and the Floor Plan edit-mode zoom box (follow-ups); strip tag wording vs the in-grid "12m late" (kept the approved mockup); splitting service labels on ", " is the calendar's data shape (calendar.js untouched).
- **Known, left on purpose:** Floor Plan's "Edit layout" icon stays 16 px — `floorplan.js` rewrites that button on every render and the file is frozen; one-line fix once the freeze lifts.
- **Final senior-engineer review — "SHIP AFTER FIXES", no blockers.** Confirmed: floorplan.js byte-identical, version trio + What's New consistent, every inline handler resolves, no shared CSS rule changed, no `.tb-glass` display leak, touch sizes, the Off filter identical to the old logic, pop-up lifecycle (incl. `closeAllModals`), badge hook placement, no dispatch / network from tests. **Applied:** "Service time" faded and not counted on a past day (it did nothing there, yet counted — the test had asserted the opposite); the Hide Off help text now says exactly what keeps an Off tech visible; a set-B test that an Off tech holding a waiting guest is neither hidden nor counted (mutation-checked: dropping the keep-visible condition fails it); the in-place update test now runs the real code against fake switch nodes (was source-text only) and undoes its own toggles even when it fails; keyboard-only focus move (the reviewer's iPad focus-ring concern, fixed rather than deferred); leftover "Next-up" names; What's New says one row "on the iPad (landscape) and the desk screen" (portrait 834 wraps) and "the + Check In button" (≤840 px it shows only "+"); this log's "test-pinned" over-claim. **Left, noted:** the pop-ups block taps but not Tab (no `aria-modal` / focus wrap — fine for a small pop-up; a later a11y pass); with many technicians the "N Off techs hidden" note can sit below the fold (the Display number still shows it); `toggleTurnsDisplayPref` repaints twice for the device switches (harmless).
- Plan §10 preview matrix: 1133 px — one row, 44 px controls (checked during the build); fixture B — Hide Off keeps the Off tech who holds a waiting guest, no note, count 0; toggles survive a reload (Hide Off + Upcoming still on after reload). Plan §12 follow-up carried forward: text size is no longer reachable from Settings or Settings search (it lives in Display; the guide says so) — a Settings pointer is a follow-up.
- Results: `test/turns-toolbar.test.js` 25/25, contract / cards / release-hygiene / bubble-prefs green, full per-file suite **91/91**. Preview (fixture A + sample appointments, disconnected localhost): one row at 1440 / 1194 / 1180, no overflow; Display opens under its button, switches update in place (same DOM node), count 0→1→0, Esc / outside tap / other pop-up / tab change close it, focus returns to the button; ⋯ shows both exports (export not triggered, to avoid a download); past day fades the two switches, hides the strip, count 0; back to today restores both; Floor Plan "Reset layout" hidden outside edit mode; no script errors.
- Not verifiable without hardware: real finger taps on the 38 px switcher tabs and the strip's sideways swipe (slice 5 real-iPad pass).
