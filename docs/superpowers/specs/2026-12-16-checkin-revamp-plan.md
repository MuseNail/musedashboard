# Front-Desk Check-In Revamp — 4-Column Workbench (plan, rev. 3 — post-mockup)

## rev. 3 deltas (owner-approved via the interactive mockup `mockups/checkin-revamp.html`, 2026-12-16)
These SUPERSEDE anything below that conflicts:
- **"Same contact" RETIRED.** No `manual-same-*` checkbox, no `manual-firstonly-*`, no shared-note path. Every guest has its own Phone/First/Last. (Guest 2+ still inherits the party phone when added, editable.)
- **Phone governs the DIRECTORY SAVE only — never check-in.** EVERY guest is checked in. Map cleanly onto the existing gate: **`entry.skipSquare = !phone`** (no phone → existing `syncCustomersFromEntries`/`ensureCustomerInStore` gate at queue.js:1305 / square-customers.js:795 skips it; any phone, shared included → synced to directory + Square). Zero consumer changes. Mockup shows an amber info note on a phone-less guest; footer count = ALL guests.
- **Preferred tech → up to 2 (a "+" adds the 2nd).** ADDITIVE schema: keep `entry.preferredTechId` = the FIRST id (all existing readers — square-customers `preferredTechIdFor`/`_prefIndex`/dedup/`ensureCustomerInStore`, queue card nudge+prefill, turns ★ — stay working unchanged), ADD `entry.preferredTechIds` = `[id1,id2]`. Customer record likewise gains an optional `preferredTechIds` array alongside `preferredTechId`. Staged as its own slice (persisted-field change → additive, back-compat, no migration needed since old readers use the singular). 2nd-tech READERS (badge/nudge showing both) are a follow-up, not required for v6.45.
- **Turn tracker = horizontal 3-cell row** `turns · bonus · wax`; wax slot reserved for EVERY tech (alignment); 0 dimmed. Check-in now; A&P modal later.
- **Service row = roomy name + equal fixed-width `$price · Tech · Station` buttons** (price moved into the cluster next to Tech).
- **"Waiting queue (no tech)" button REMOVED** — unassigned = waiting by default; select-mode Cancel backs out.
- **Typography:** load **Plus Jakarta Sans** (400–800); scoped `.muse-modal-typography` class on the 4 modal roots (Check-In + A&P + station picker + price details) → `font-family` + `letter-spacing .005em` + `line-height 1.45` + antialiased, with `:not(.msym)` so icon-font buttons keep their glyph; de-squish (drop tight tracking; micro-labels 11px; inputs h≈36 / 14px; headers up). **Rest of app stays Barlow.** New CSS in `css/styles.css`, Google-Fonts `<link>` in `index.html` head.
- **Build-order note:** ship the workbench on the EXISTING single `preferredTechId` first if the 2-tech slice slips; everything else is independent of it.

## What changed from rev. 1 (why)
The adversarial review (4 lenses, grounded in code) killed rev. 1's core safety claim and surfaced ~6 dropped features. Corrections folded in below. **The real fixed contract is `buildCheckinAssignments` + the `entry` object shape + the `dispatch('queue.upsert')` — NOT `collectManualEntries`.** `collectManualEntries` (queue.js:932-968) is a **DOM scraper** bound to ~13 element ids per guest; a new layout cannot keep it "unchanged." We therefore **replace the DOM-scrape with an explicit in-memory party-state model + a pure conversion function** (root-cause, sanctioned by the v2.00 posture), and we must **re-home every live feature the mockup omits.**

## Goal
Redesign the **front-desk "Check In Guest / Party" (manual-add) modal** into the Gemini 4-column workbench (Technicians rotation · Services catalog · stacked Customer cards · Notes & History) + two pop-ups (visual zone station picker, display-only service price details) — **without regressing any current behavior** and **without changing any persisted data, key, DO schema, config shape, or sync path.** Live salon app on a front-desk iPad.

## Confirmed scope decisions (owner, 2026-12-16)
- Pricing popup = **display-only** (no charge-adjusting add-ons; structured add-ons = separate future project).
- **Front-desk modal only** (the self-service kiosk `checkin.js` is not touched) — BUT note the desk-side waiver/kiosk-handoff chrome lives *inside this modal* and must be preserved (see Preservation list).
- Stations = **data-driven picker + render-only 5-zone presentation map**; no durable `station_categories`/`stations` migration; **Floor Plan untouched**. Real stations today: 12 pedi + 15 mani + 1 wax; Dry/Waiting zone rendered defined-but-empty until configured.

## Architecture (the fix for the DOM-scrape blocker)
- **New module `js/app/features/checkin-workbench.js`** owns the new UI + an explicit in-memory **party-state object** (`{ isAppointment, guests:[{ idx, phone, first, last, sameContact, firstOnly, preferredTechId, preferredTouched, services:[{sid, techId, station}], visitNote, custNote… }] }`). Keeps the blast radius off the already-large `queue.js` (which also hosts Assign & Price).
- **Pure conversion `workbenchStateToEntries(state)`** builds the same `entry` objects the old path produced, **reusing `buildCheckinAssignments(picks)`** (queue.js:517, already pure + unit-tested) for the assignments. This replaces `collectManualEntries`'s DOM scrape. It is unit-tested (TDD) to produce byte-identical entries to the old collector for equivalent inputs — assignments **and** `preferredTechId`, `skipSquare`, `txnNote`, `isNew`, `isAppointment`, `groupId/groupColor/groupLabel`, `name`, `phone`, `last:''` on same-contact.
- `showManualAdd` becomes a **thin delegator** gated by a runtime fallback flag (see Rollback): flag OFF → old modal; ON → `checkinWorkbench.open()`.
- Guests stay **numeric-idx keyed (1..N)** so the notes-flush loop and any retained ids keep working.

## HARD PRESERVATION LIST (ids / behaviors that must survive — review-sourced)
Re-home each into the new layout (keep the id, or rewire its handler + add a parity/smoke test):
1. **Preferred-tech tri-state** per guest — `manual-preftech-${i}`, `_prefTechSelectHtml`/`_prefTechOptions`, touched-gate (`manualPrefTechInput`), returning-customer autofill (`preferredTechIdFor(phone)`), same-contact shared read-only variant. Feeds `entry.preferredTechId` (queue.js:951-952), the "★ Prefers" queue badge, and tech-suggestion ranking. **Distinct from the col-2 bonus ★.**
2. **Same-contact-as-primary** — `manual-same-${i}` checkbox + `manual-firstonly-${i}` + `toggleManualSameContact` (queue.js:852-872). Drives `skipSquare` (queue.js:945) → suppresses the customer-directory + Square dual-write for a no-own-phone guest; also shares the note + pref-tech read-only.
3. **Waiver / kiosk-handoff chrome** — `refreshManualAddChrome` (queue.js:893-915) toggling `manual-primary-btn`/`manual-skip-btn`/`manual-bypass-banner`; `showManualWaitingView`/`renderWaitingBody` (append to `#manual-card`); `manual-is-appointment`; `submitManualAddSkip`. Preserve these ids/targets + a send-to-kiosk smoke test.
4. **Phone numpad + returning-customer autocomplete** — `openPhoneNumpad` (iPad input), `acSearchManual` + `mac-phone-${idx}`/`mac-first-${idx}` dropdowns; the autocomplete pick is what triggers the notes + pref-tech autofill the plan promises.
5. **Customer-note persistence (FD family, not kiosk)** — `manualCustNoteInput` / `flushManualCustNote` / `flushAllManualCustNotes` (square-customers.js:316-321), element `manual-cust-note-${idx}` + dataset `touched/loaded/phoneKey` (queue.js:760-768), flush on close + on same-contact toggle + on submit. (rev.1 wrongly cited the kiosk `flushCiCustNote`.)
6. **Floor-plan seat coupling** — `floorClearPendingSeat()` at open (queue.js:875), `floorSeatPending(entries)` at finalize (queue.js:1096); a floor-chair-initiated open should prefill that chair as the first service's station.
7. **Remove-guest** (`removeManualGuest`, >1 guard) + **remove-service** (toggle-off) controls.
8. **Visit note** `manual-visit-note-${i}`; **appointment-arrival** toggle.

## Columns (data-correct spec)
**Service data-field remap (mockup → real):** `name→label`, `code→abbr`, `price→baseCost` (**nullable** — guard null: show "—"/"Price at checkout", never "$null"), `description→desc`; drop `durationLabel/addons/showInCheckIn/alwaysBonus`. Use `money()` (utils), not `formatCurrency`. Search matches label/abbr. (Today's grid renders ALL services — no `showInCheckIn` flag exists; keep that unless owner wants a check-in-visible filter.)

1. **Technicians (left).** "Waiting Queue" (techId:null) + tech bubbles (avatar, name, status / `↑ Next` via `nextUpTechId`). **Counter = a NEW check-in-only renderer** derived from `getTechTurns(techId)` → `{full,half,bonus,total,unknown,dedicated}`. **Do NOT restyle the shared `turnsCountersHtml`/`.turns-ctr*`** (drives the live Turns board turns.js:1167/1820 + floor). **Owner decision 2026-12-16 — HORIZONTAL 3-CELL ROW, not a 2×2 box:** left→right `turns · bonus · wax` (`Nt` amber · `Nb` teal `--turn-bonus` · `Nw` violet). **Every tech always renders all three cells — the wax slot is reserved even for techs who don't do wax — so every row's columns align.** Zero values show the number dimmed (keep the slot). Data: turns=`total` (half folded), bonus=`bonus`, wax=count of the wax always-bonus service for that tech (`dedicated[waxServiceId]`, 0 if not configured — slot still shown). This same row layout later applies to the Assign & Price modal's tracker (deferred). **Highlight-to-assign:** clicking a service row's "Assign Tech" puts this column in "Select for <Service>" mode (brand tint + ring, banner + Cancel), no CSS fade; clicking a tech sets `services[].techId` in state.
2. **Services (catalog).** Search + ★ (`isAlwaysBonusService`) + base-price button (null-guarded) → display-only ServicePriceDetails. Left-tap adds/toggles the service on the ACTIVE guest.
3. **Customers (center).** `guestLayout='stacked'` default (tabs path kept behind a flag). Active card highlighted; Phone→First→Last; per-service row: name, ★, null-guarded price (popup), **Assign Tech** bubble (→ column highlight) + **Assign Station** bubble (→ floor picker); per-service remove; **+ Add another person** (inherits party phone, same-contact affordance, becomes active, scrolls in). Remove-guest control. Appointment-arrival in header.
4. **Notes & History (right).** Active-owner banner + quick-switch pills; `Customer Note · {name}` (FD persistence family), `Last 3 Visits · {name}`, `Note for this visit · {name}`. **Preferred-tech picker re-homed here or on the guest card** (Preservation #1).

## Est. total footer — DECISION NEEDED
Mockup shows "Est. $66.00" summed from base prices, but this salon is heavily **tech-priced** (`baseCost` often null). Options: (A) show "Est. from $NN" summing only priced services, "—" if none; (B) omit the estimate entirely (safest, avoids a misleading $0); (C) sum all, null=0 (NOT recommended — misleading). Keep "Party of N linked together" + "Check In (N guests)" button regardless.

## Helper pop-ups
- **StationFloorPicker (net-new):** 5 zones (presentation map: Pedi P1–P6 Left Wing / P7–P12 Right Wing / Mani Manicure / Wax / Dry-Waiting empty), tiles = code + state only (no customer info). **Tile state is capacity-aware:** a station is "Full/In use" only when its occupant count reaches `categoryMaxTechs` (pedi holds 3!) — below that it stays **selectable (soft override)**, matching today's "(occupied)" soft label; preserve soft-override unless owner wants a hard block. In-use derived from (a) live queue assignments where status≠paid **and** (b) stations already chosen by other rows in the current workbench state (replaces the old DOM-select scan). `Clear / No Station` + `Cancel`.
- **ServicePriceDetails (display-only):** base `baseCost` (null-guarded) + `desc`; NO price math, NO onchange/dispatch (verified display-only in review).

## Data safety / rollback
- **No persisted data / key / DO schema / config shape / sync path touched.** Fixed contract = `buildCheckinAssignments` + entry shape + dispatch, held by the TDD'd `workbenchStateToEntries`. Pricing display-only; zones render-only; Floor Plan untouched.
- **Fallback flag — DECISION (recommend YES):** ship the old modal behind a runtime flag (a `config.set` key defaulting to OLD, or a device-local toggle) so rollback = flip the flag, not another version-trio redeploy (a git revert still needs a trio bump + CACHE_NAME change and hits the stale-SW hazard). Flip the default to NEW only after the real-iPad pass.
- Branch off `origin/main` (v6.44 `35155c0`); local main/dev stale — do NOT base on them.

## Responsive / iPad — HARD GATE
Front desk IS an iPad; the reference is a 1340px desktop 4-col workbench that stacks `<lg`. Add an explicit tablet spec (landscape = 4-col; ~1024/1194px/portrait = defined collapse/scroll order), ≥44px touch targets, empty technicians-column state, focus/ESC/backdrop behavior. **A real-iPad pass is a hard ship gate**, logged like `docs/turns-overhaul/CHECKLIST.md` (memory: prior UI batches shipped UNVERIFIED on iPad — don't repeat).

## Staging (TDD; each slice independently meaningful)
1. **State model + pure conversion (TDD, no UI).** Define the party-state object + `workbenchStateToEntries` reusing `buildCheckinAssignments`; **unit-test parity** vs the old collector's output for: solo, party, same-contact(skipSquare+last''), preferred-tech touched/untouched, appointment, visit note. Also TDD the pure **zone-grouping** (`config.stations`→5 zones, capacity-aware in-use) and the **counter-derivation** (getTechTurns→boxes) helpers. (These are DOM-free — the real test cores.)
2. **Shell + Customer column** wired to the state model + conversion, behind the fallback flag; re-home same-contact, remove-guest/service, phone numpad, autocomplete, visit note. Keep OLD dropdowns for tech/station temporarily so the shell is self-contained.
3. **Technicians column** + highlight-to-assign (replaces the tech dropdown) + the new counter renderer.
4. **Services catalog** (search, ★, add-to-active) + display-only price popup + **preferred-tech re-home** + Notes & History column (banner, pills, FD note persistence).
5. **Station floor-picker** (zone-grouped, capacity-aware, soft-override) replacing the station dropdown; floor-seat coupling preserved.
6. **Waiver/kiosk chrome + footer** (dynamic primary/skip buttons, bypass banner, waiting overlay, Est-footer per decision) in the new shell; send-to-kiosk smoke test.
7. **Verify:** parity unit tests green; add/remove guests+services; tech+station assign parity; preferred-tech + skipSquare + notes persist; soft-override + maxTechs; palette-switch + grep gate (no bad literals / dead tokens); `node --check`; tests per-file (`node --test-force-exit --test <f>`); **real-iPad pass**; version trio → v6.45 + WHATS_NEW. Flip fallback flag default to NEW only after iPad pass.

## Open decisions for the owner (sign-off gate)
1. **Est. total footer:** A "Est. from $NN" (priced only) · B omit · C sum-all-null-0. (Recommend A or B.)
2. **Station tiles:** soft-override + capacity-aware (recommend) vs hard block.
3. **Wax/dedicated counter:** data-driven dedicated counter(s) (recommend) vs a fixed wax box — and confirm whether a wax service is in `bonus_services` live.
4. **Fallback flag** for instant rollback (recommend YES).
5. **Scope acknowledgement:** this is a **meaty build, not a re-skin** — it re-homes ~8 live features + refactors the collector. Confirm go, and whether to ship behind the flag incrementally.

## Process
rigorous-build: plan → adversarial review (done; folded) → **owner sign-off (HERE)** → build in slices w/ TDD → 3 review-only passes → senior review → report. `git push`/`wrangler deploy` need explicit OK each time (client-only; no Worker change expected).
