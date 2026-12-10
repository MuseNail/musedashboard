# Slice 4 — Turns toolbar (plan v2, 2026-12-10 — after two adversarial reviews)

Owner request (2026-12-10, selecting the Turns toolbar): "this part still doesn't match the new design."
Slice 4 of the owner-approved Turns overhaul (`CHECKLIST.md`, release R3). Gemini's reference: shots 01 and 02,
spec rows G-021…G-064 and G-282…G-303 in `inventory-gemini-design.md`. Release: **v6.37**, client-only.

## 1. Today (v6.36, measured in the preview at 1440 px)
Two rows of flat buttons. Row 1: switcher, Card info, date arrows + picker, CSV, PDF. Row 2: Technicians, Appointments, Totals,
Off techs, Quick Sale, New Entry. Active toggles turn solid brown. At iPad width five of them vanish into "⋯ More". Not glass.

## 2. Target — one calm row at ≥1194 px (wraps cleanly at 834 px)

`[ Turns | Floor Plan | Queue ⑤ ]  ‹ Today · Thu, Dec 10 ›  ………  [ Display ② ▾ ] [ ⋯ ] [ Technicians ] [ Quick Sale ]`

| Piece | Behaviour |
|---|---|
| Switcher | Glass tray, raised selected tab, **Queue count badge** = guests who are Waiting or In Service. |
| Date nav | ‹ date picker › as glass buttons. Same handlers and past-day view. |
| **Display ▾** | One popover replaces Card info, Appointments, Totals, Off techs and the iPad More menu (§4). |
| **⋯** | Export CSV, Export PDF (same functions). |
| Technicians · Quick Sale | Same functions. Technicians takes the slot Gemini gave "Before / After". |
| New Entry | Removed from Turns (D6, header "+ Check In" covers it). Floor Plan keeps "Check in", Queue keeps "Add Guest" — approved, called out so it isn't a surprise. |
| Next-up strip | Glass strip with one-line chips (§6). Per-device on/off, default off (D7). |

## 3. Blast radius — the reviewers' blocker, fixed in the design
`.subnav-seg` / `.subnav-btn` / `.btn-secondary` / `.dash-head` are shared by Calendar Day/Week, Payroll, Sales, Reports, Gift Cards,
`reports.html` and the Customers fallback row. **None of those global classes is edited** (CHECKLIST §5.9). Instead:
- `renderDashSubnav` adds a modifier `subnav-seg--floor` only when `grp === 'floor'` (Turns / Floor Plan / Queue switcher).
- The three floor-group toolbars (`.dash-head` in `#panel-turns`, `#panel-floorplan`, `#panel-queue`) get a new class `tb-glass`; all glass rules are
  `.tb-glass …`. Floor Plan and Queue get **markup classes and CSS only** — `floorplan.js` is not touched, no behaviour changes.
- Evidence: before/after screenshots of Floor Plan and Queue (1440×900 and 1194×834) **and** of Calendar, Payroll, Sales, Reports,
  Gift Cards showing they are unchanged.
- Controls unify to 40 px high on desktop and 44 px at `(max-width:1194px),(pointer:coarse)` (date arrows, tray tabs, ⋯, size
  segments, strip chips) — built now, not left to Slice 5. No `backdrop-filter` on toolbar buttons on touch (kept on the popover).

## 4. Display popover and ⋯ menu
New body-level elements **`#turns-display-pop`** and **`#turns-export-pop`**, created with class `hidden`, registered in `MODAL_CLOSERS`
(Esc / tab change close them), outside tap closes, opening one closes the other, ⋯ closes after a choice. Ids avoid the retired
substrings (`turns-more`, `tmore-`). Reuse `.glass-modal` and the existing `.switch` (role="switch") — no new switch CSS. Rows are
44 px tall and the whole row is the tap target. `max-height: calc(100dvh − …)` with scroll, right-anchored and clamped to the
viewport, repositioned/closed on resize and orientation change. The Display button carries `aria-haspopup` / `aria-expanded`.

Heading "Board display", then two groups (plain words instead of a suffix on every row):

- **Saved to you (any iPad):** Show on cards → Service time · Technician · Service (existing synced `toggleBubblePref`; helper exports from `bubble-prefs.js`: `bubbleRows()`, `bubblePrefsAnyHidden()`).
- **This iPad only:** **Tech $ totals** (`muse_turns_totals`) · **Hide Off techs** (`muse_turns_hide_off`; helper line "A tech with a customer stays visible") · **Upcoming appointments** (`muse_turns_appts_show`) · **Text size** Standard | Large.

On a past day the strip, Off techs and Totals rows are dimmed "today only" (they are ignored there today too).
**The Display button shows a count** of states that silently hide information — Tech $ totals hidden, Off techs hidden, any card info hidden
("Display ②") — repainted from the store-change path (Card info syncs from other devices). "Strip on" and "Large" do not count.
Because hidden Off techs vanish silently, the board says so: when the filter hides anyone, a muted line "N Off techs hidden · Show" appears,
and the all-hidden empty state is reworded (today it tells staff to "Tap **Off techs**", a button that will no longer exist) with a one-tap "Show Off techs".

## 5. Text size (Compact deferred)
Display offers **Standard | Large** now. New key `muse_turns_size` (`standard`|`large`; `compact` reserved) with a pure resolver that also
honours `muse_turns_large` and its revert edge case (`if ((large==='1') !== (size==='large'))` derive from `muse_turns_large`);
`muse_turns_large` keeps being written (`'1'` only for Large) so a revert preserves the choice. **Compact (approved D8) is deliberately
not in this slice:** card width is hard-coded 150 px in five places, the owner's Slice-3 condition froze the text formatting, and a card
needs ≥59 px. It needs its own mockup + measurement with fixtures A/B — proposed as its own step.

## 6. Next-up strip
Glass strip: label block (icon + "Next up") then a one-row sideways scroller of ≈248×34 chips: time · guest · "· tech(s)" + tag —
**Late · Nm** (red), **Soon · Nm** (indigo, ≤30 min = Muse today), else the **first service label (+N)** (the abbreviation the first draft
assumed is not in the data, and the calendar code stays untouched). Chip tap → existing `calEventClick` pop-up. Empty list keeps today's
"No upcoming appointments today." line (Muse rule). Chips use their own `.turns-strip-*` classes (never `text-[Npx]`, which Large rewrites).
The rebuild preserves `scrollLeft` (or skips when the HTML is unchanged) because it runs on every store change and every 60 s.
`window.renderTurnsApptStrip` stays exported (calendar.js calls it by name) and is added to the contract's required list. Hidden on a past day.

## 7. Queue badge
`new Set([...waiting, ...inservice].map(e => e.id)).size` from `turnsSidebarMembers` (the exact lists the sidebar uses). Updated by a
text-only write to a `.subnav-qbadge` node, memoised on `store.rev`, from `onStateChange` (after the `connection` early-return, before the desk
gate — so it updates while sitting on Floor Plan) and once at the end of `renderDashSubnav`. `aria-label` carries the count.

## 8. Deleted in the same commit (D13)
`#turns-more-wrap/-menu`, `#tmore-*`, `toggleTurnsMoreMenu/renderTurnsMoreMenu/closeTurnsMoreMenu` + the document listener; the ≤1194 hide
rules and `#turns-more-*` rules in `styles.css`; the five old toolbar buttons and New Entry; **Tech/turn separation** — every site:
`turnsSep` (turns.js 716), `setTurnsSep`, `renderTurnsSepSettings`, reads at 871 and 1585, class output at 974 and 1642, `#turns-sep-buttons`,
and the CSS at styles.css 163, 164, 218; the Settings leaf "Turns Board Display". `muse_turns_sep` appears nowhere in `turns.js` afterwards
(not even in a comment — the contract test scans for it). Devices set to "Recessed lane" quietly revert to the divider (**owner heads-up**).
Old What's-new entries are history and stay; a new v6.37 entry is added.

## 9. Files
`index.html` · `js/app/features/turns.js` · `js/app/features/bubble-prefs.js` · `js/app/main.js` (`renderDashSubnav`, `onStateChange`, `MODAL_CLOSERS`,
What's new) · `js/app/features/settings.js` · `css/styles.css` (new `.tb-glass` / `subnav-seg--floor` rules only) · version trio · `CLAUDE.md` row · tests.
**Not touched:** `floorplan.js`, `calendar.js`, the Worker, stored data, assign/drag code. No new module (so no `sw.js` precache change).

## 10. Tests (TDD)
New `test/turns-toolbar.test.js`: size resolver matrix incl. the revert edge; Display state/count helper; badge union (a party with
services both waiting and in service counts once; paid/done excluded); strip chip kind/label/`+N`; behavioural toggles (each of
Tech $ totals / Hide Off / strip / size flips its storage key, its panel class and `aria-checked`) with a fake DOM calling `renderTurns()`;
markup (every row `role="switch"`, every `onclick` resolves on `window`); popover ids registered in `MODAL_CLOSERS` and created `hidden`;
a static check that `main.js` calls the badge hook before the desk gate; past-day render with toggles on; no `turns-sep-` markup anywhere.
Contract test: slice 4 into `DONE_SLICES`; `renderTurnsApptStrip` into the export list. The two source-pinned lines (turns-cards 354-355) stay verbatim.
Preview matrix: Fixture A/B at 1440, 1194, 1180, 1133, 834; toggles survive reload; Esc/tab change close both popovers; other tabs unchanged; console clean.
Not verifiable here: real finger taps (Slice 5).

## 11. Rollback
Client-only → `git revert`. Storage is additive (`muse_turns_size` new; `muse_turns_large` still written; `muse_turns_sep`/others untouched).
If v6.37 ships and is reverted, move forward to v6.38 — never re-ship an older version string.

## 12. Review triage (two reviewers: code/regression, design/owner-intent)
Applied: scoped modifier classes (both BLOCKER); ⋯ ids/closers/mutual-close; dead empty-state text + hidden-Off cue; count dot + store-change repaint;
dot limited to information-hiding states; 40/44 px controls now; popover scroll/clamp/resize; strip data source (first label +N) and scroll preservation;
badge source and hook; size resolver edge case; full separation deletion list; fake-DOM tests; wording ("Tech $ totals", "Upcoming appointments", two groups);
past-day dimming; `aria-*`. **Deferred:** Compact (both reviewers). **Not adopted:** adding `svcAbbr` to calendar.js (scope creep for a tag);
flipping "Hide Off techs" to "Show Off techs" (owner approved the wording; flagged instead); a Settings pointer for the now-unsearchable text size (noted as a follow-up).
Switcher labels on iPad: shown on the floor switcher only if measured to fit at 1194 / 1180 on all three tabs (reviewer A estimates ~900 px — fits); otherwise icons stay.

## 13. Decisions needed from the owner
1. **Skin the other two tabs' toolbars too?** Recommended yes (consistency: Quick Sale/date/switcher look the same on Turns, Floor Plan, Queue; CSS classes only, no Floor Plan code). The alternative is Turns-only, which makes Quick Sale flip from glass to flat when you tap Floor Plan.
2. **Compact size:** defer to its own step (recommended)?
3. **Totals is now two taps** (open Display, then switch) instead of one. It's a privacy control. OK, or do you flip it often enough to want a one-tap eye button next to Display?
