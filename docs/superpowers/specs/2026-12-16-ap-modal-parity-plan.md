# Assign & Price modal — parity with the check-in workbench (PLAN, rev.2)

**Date:** 2026-12-16 · **Branch:** off `origin/main` (HEAD `d692ad2`, v6.45) · **Process:** rigorous-build
**Rev.2 folds in:** owner corrections (2026-12-16) + the 4-lens adversarial plan review (`wf_ab3a46a5-1ce`).

## Owner corrections that reshaped rev.1
1. **#4 preferred tech is DROPPED.** "It's literally just a note, does NOT affect A&P." → no editable
   pref picker, no customer-entity write from A&P. (All four reviewers had independently flagged this
   slice as the single riskiest piece — removing it is a clean win.)
2. **Technicians must look AND work EXACTLY like the check-in workbench** — reuse the code we just
   wrote. So this is the **status-card rotation picker + tap-to-assign**, NOT the rev.1 "status words
   in a `<select>`" lite version.
3. **Flag-gate the rollout like the workbench — yes.**

---

## Goal
**Plain English:** make the A&P modal assign a technician the same way the new check-in screen does —
a Technicians column that shows each tech in turn order with their live status (Available / Working
now / On break / Off / Assigned) and a "Next" marker, where you tap a service's Tech button then tap
the tech. Also lay the notes column out like check-in (customer note is the big field) and use the
same font. All behind a flag so nothing changes for the salon until you flip it.

**Hard rule:** tech-picker UI + notes layout + visual polish ONLY. **No** change to pricing/checkout
money logic (`ticketTotal`, items/fees/discount/tip/gift cards, `_finalizeTerminalPaid`), the
`edit_locks` cross-device lock, or the §14 per-assignment field-merge.

## The safety spine (why "exactly like check-in" is money-safe here)
A&P assigns a tech through a per-service control whose **value** the money path reads. Verified in code:
- Save: `_applyRowToAssignment` reads `row.querySelector('.assign-tech').value` (queue.js:1380).
- Open-time snapshot: `_snapshotAssignFields` captures from the **stored** `a.techId`, NOT the DOM
  (queue.js:1362-1369) — independent of the control entirely.
- Live cross-device heal: `refreshOpenAssignFields` touches only `.assign-cost` (queue.js:1410-1430).
- Suggestion accept: `acceptAssignSuggestion` sets `.assign-tech`.value (queue.js:1628-1632).

⇒ **Bridge:** replace the per-service tech `<select class="assign-tech">` with a **Tech bubble button
+ a hidden `<input type="hidden" class="assign-tech">`** holding the techId. A `<select>` and a hidden
`<input>` both expose `.value`, and the snapshot reads the store, so **the save / snapshot / §14
merge / edit_locks / lock-heartbeat code is byte-for-byte untouched.** Only `acceptAssignSuggestion`
gains a bubble-label refresh in parity mode (it already sets `.value`).

---

## Verified anchors (corrected; rev.1 had +2000 typos)
- `_renderAssignOneList()` queue.js **2043** (the only live layout; `ASSIGN_ONELIST = true` at **1725**;
  tabbed path 1727-1990 is dead — leave untouched).
- Tech source + `techOptions` builder: **2058-2065** (`checkedIn = activeStaff().filter(turns_order).sort(byName)`; off-rotation assigned-tech append `!checkedIn.some(...)`).
- `_assignSvcRowHtml` **2001** (per-service row; the `<select class="assign-tech">` at **2023**, suggestion chip wired to `acceptAssignSuggestion`).
- `_assignGuestNotesHtml` **666** (top-level; called at **2098**); `_syncAssignNotesStrip` **803**.
- `edit_locks` **1446-1476**; `_applyRowToAssignment` **1377**; `refreshOpenAssignFields` **1410**.
- Reuse from turns.js: `getActiveTurnsOrder` (170), `getTechStatusColor` (274 → `{bg,text,label}`),
  `turnsTechPalette` (465 → `{line,fill,word}`; "In Service"→"Working now"), `nextUpTechId` (267).
  From checkin-workbench.js: `sortTechsAlpha` (258, unused now that #4 is gone — skip), `checkinCounterCells`.
  From checkin-workbench-ui.js: the `.cwb-tech` card render (108-128), `_avColor`, select-mode wiring.

---

## Design decisions for sign-off
**Decision 0 — scope:** targeted parity port (this plan), NOT the Dec-15 from-scratch Gemini brief in
`docs/handoff/assign-price-modal/`. (Recommend; keep the brief for a later, separate redesign.)

**Decision F — code reuse mechanism. → CHOSEN: F1 (shared helper).**
Extract a shared `techCardHtml()` (and a shared floor-tiles render helper) used by BOTH check-in and
A&P so they can't drift; pure-refactor the live check-in `renderTechs`/`_renderFloor` to call them
(identical markup, re-verified). Shared pure helpers live in a neutral module (likely turns.js for the
tech card, floorplan.js for the floor tiles) to avoid a queue.js ⇄ checkin-workbench-ui.js import cycle.

**Decision G — Technicians column placement. → CHOSEN: leftmost.**
Add it as the leftmost column inside `#group-assign-content`: **Technicians · Services · Guests ·
Notes** (Notes already the separate right panel). The assign card widens (`58rem` grows); **real-iPad
width check at go-live.**

**Decision H — Station control. → CHOSEN: H2 (port the floor picker too).**
Station ALSO becomes a tap-to-pick chair like check-in. Row becomes: Tech *bubble* + Station *bubble*
+ Cost input. Same safety bridge as Tech: replace the `<select class="assign-station">` with a
`.cwb-bub station` button + hidden `<input class="assign-station">`; tapping opens the SHARED
`#cwb-floor-ov` overlay (check-in + A&P never open at once); picking writes the station id into the
hidden input + updates the bubble. Save (`_applyRowToAssignment` reads `.assign-station`.value) and the
store-based snapshot (`a.station`) are untouched — same spine as Tech. Reuse `floorPickerModel`,
`_queueOccupancy` (live seat counts), `maxByType` from `categoryMaxTechs`; A&P supplies its own
`party` = stations picked on OTHER rows of this ticket, and `selected` = this row's current station.

**Decision I — break indicator meaning (surfaced, not silent).** Today A&P's dropdown flags `· On
Break` from **scheduled** breaks (`staffOnBreakNow`). The check-in cards use the Turns board's
**manual** `turns_break` toggle (`getTechStatusColor`). Reusing the cards = adopting the board's
notion, so a tech on a scheduled-only break (never toggled on the board) will read **Available** — the
same thing the Turns board itself shows. Consistent with "exactly like the board," but a real change
from today's A&P. (Recommend adopt the board's notion = true parity; say so in WHATS_NEW at go-live.)

**Decision E — flag-gate (confirmed yes).** Pure `apParityEnabled(configVal, deviceFlag)` —
**default OFF**: `if(deviceFlag==='1')return true; if(deviceFlag==='0')return false; return configVal
=== true;` (NOT the workbench's default-ON `!== false`). Synced value = `config.ap_parity`
(dispatch `config.set`); device opt-in = `?apparity=1` / `localStorage muse_ap_parity` (mirrors
`_checkinWbOn`). **Latched ONCE on modal open** (`_apParityActive` set in `showGroupAssignModal`); both
the render branch and the typography toggle read the latched value, so a mid-session config flip takes
effect on next open (no half-skinned open modal). Default OFF salon-wide until you verify on a device,
then flip default in a later commit. Instant rollback via `config.ap_parity=false`, no redeploy.

---

## Build (TDD; each slice independently revertable; all flag-gated OFF)

0. **Gate helper (TDD first).** `apParityEnabled` (default-OFF truth table: absent⇒off, config
   true⇒on, `?apparity=1`⇒on, `=0`⇒off). `_apParityOn()` reader; `_apParityActive` latched at open.

1. **Technicians column (reuse check-in).** Per Decision F, render a `.cwb-tech` card per tech from
   `getActiveTurnsOrder().map(staffById).filter(Boolean)` (same active∩turns_order set as today, only
   reordered), with status dot/word via `getTechStatusColor`→`turnsTechPalette`, the teal `↑ Next`
   badge on `nextUpTechId()`, and the `checkinCounterCells` turn/bonus/wax track. Compute
   `nextUpTechId()` + a `id→statusLabel` Map **ONCE** at the top of the render (perf). Column gets the
   `.muse-modal-typography`/glass context so it looks identical.

2. **Per-service Tech + Station bubbles + hidden inputs (the bridge).** In `_assignSvcRowHtml`,
   parity-mode swaps BOTH `<select>`s for `.cwb-bub` buttons + hidden inputs that keep the same
   classes: `.assign-tech` (shows assigned tech name / "Tech") and `.assign-station` (shows station /
   "Station"). OFF mode = the current two `<select>`s, byte-identical. **Preserve the off-rotation/
   assigned tech:** the hidden input carries `a.techId` even if off-rotation/inactive, so no assignment
   silently drops; the bubble shows the name. Cost input + comp row exactly as-is.

3. **Tap-to-assign + tap-to-pick-chair (A&P-local).** New ephemeral UI state (no money):
   `_apSelecting = {entryId, serviceId}|null` for tech select-mode and `_apStationFor =
   {entryId, serviceId}|null` for the chair picker. Tapping a Tech bubble enters select-mode
   (highlights the column `.select`, shows "Assigning to <service> for <guest>"); tapping a tech card
   writes the id into that row's hidden `.assign-tech` + updates the bubble + clears `_apSelecting`.
   Tapping a Station bubble opens the shared `#cwb-floor-ov` overlay via an A&P `_apRenderFloor`
   (reusing the shared floor-tiles helper with A&P `party`/`selected`); picking a tile writes into the
   hidden `.assign-station` + updates the bubble. Esc / tap-away cancels both. Mirrors
   `cwbStartSelect`/`cwbAssignTech` + `cwbOpenFloor`/`cwbPickStation`. `acceptAssignSuggestion` gains a
   parity-mode bubble-label refresh after it sets `.value`.

4. **Live status refresh.** On store change while the modal is open, re-render **only the Technicians
   column** (no editable fields in it) so status/Next/counters stay live like check-in; preserve
   `_apSelecting`. Do NOT re-render the editable service rows / notes (avoids clobbering an in-progress
   edit — matches today's no-heal-for-tech behavior on the rows).

5. **Notes field-spread (candidate 3).** `_assignGuestNotesHtml` (pass the latched flag as a param):
   parity-mode gives `.ga-note-box` a bounded height and a flex column — customer note `flex:1` with
   **`min-height` ≥ 134px** (so it only ever grows, never collapses below today's size), `.ga-hist`
   fixed ~132px own-scroll, visit note fixed ~84px. **Keep every save hook intact:** `.ga-custnote`,
   `.ga-visitnote`, `.ga-hist`, the `[data-assign-entry]` wrapper, and the inline `.ga-phone`.
   `_syncAssignNotesStrip` (width only) unchanged. Verify on a 768px-tall landscape iPad that the
   bottom field is reachable (not clipped by `#ga-notes-row` overflow).

6. **Typography (candidate 5).** Toggle `muse-modal-typography` on `#group-assign-modal` from the
   latched flag at open (OFF ⇒ Barlow). Eyeball cost/subtotal/Party-Total digits under Plus Jakarta
   Sans, both themes, on a real iPad before go-live.

7. **No version bump / WHATS_NEW on the branch.** Those + the default-ON flip land at go-live in one
   commit with the v-trio (config.js + version.json + sw.js) bumped together.

### Out of scope / untouched
Pricing/checkout/`ticketTotal`/fees/tip/gift/comp, `edit_locks`, §14 merge, `refreshOpenAssignFields`
cost-heal, the dead tabbed layout, any customer-entity write (#4 gone). (Station floor-picker is now
IN scope per Decision H2 — tech + station only; Cost stays an input.)

## Test plan
- **TDD pure:** `apParityEnabled` truth table. (No other new pure logic — tap-assign is DOM/state.)
  Win runner: per-file `node --test --test-force-exit <file>` (globs hang).
- **Browser-verify (disconnected preview, NO submit / NO money mutation):** seed a preview queue
  entry + turns state covering Available / Working-now / On-break / Off / Assigned / Next-up so every
  status branch renders. Check, flag ON vs OFF: column = turn order w/ correct status + Next; tap-a-
  service-Tech → highlight → tap-tech assigns, bubble updates, hidden value set; **Save reads the
  right techId** (inspect the entry); an off-rotation assigned tech is preserved + shown; suggestion
  chip still assigns; notes spread (customer note dominant, bottom field reachable) + notes still save;
  typography switches; live status re-render on a simulated sync; `edit_locks` acquire/heartbeat/
  release still fire (the open-time `config.set edit_locks` is a benign local write, not a money
  mutation). Diff-inspect that the money path is untouched.

## Rollback / safety
Default OFF ⇒ salon unaffected until you flip `config.ap_parity=true`; instant rollback via the same
config, no redeploy. Branch off `origin/main`. `git push` and the go-live flip each need your explicit
OK. No Worker deploy.

## Rolled-up sign-off questions
0 scope = targeted port? · F reuse = shared helper (F1) vs duplicate (F2)? · G = Technicians column
leftmost? · H = keep Station select this pass? · I = adopt the Turns-board break notion? · E flag-gate
default-OFF confirmed. (Recommends: 0 yes · F1 · G yes · H yes · I yes.)
