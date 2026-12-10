# Turns-board overhaul — the checklist (the contract)

Status: **DRAFT for owner sign-off. No Turns-board code is written until this is approved.**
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
| — | Floor Plan untouched. Up to 15 technicians. Barlow font is its own step. v6.33 (station-replace confirm) rides with the first Turns release. |

## 2. Build slices (each a shippable release; one at a time)

| Slice | What | Why this order |
|---|---|---|
| 0 | Safety net: an automated "selector contract" test (fails if any id/class listed in the live inventory's selector contract disappears) + a 15-technician preview fixture. Barlow font as its own step. | The live screen has no test for markup, CSS or drag (L-366). Build the net before changing it. |
| 1 | **Right sidebar → one column, three sections** (Waiting · In Service · Done & Awaiting Price) + Floor Total + resize handle. | What the owner asked about first. Contained (own panel). |
| 2 | Technician cell + counters + status colours (S3). | Self-contained left column; drag targets unaffected. |
| 3 | Turn cards (full-fill states, tags, geometry), skipped / "+" slots, links and party markers. | The densest part; drag-and-drop lives here — HIGH risk. |
| 4 | Toolbar: **Display** popover, **⋯** overflow, Next-up strip, Queue count badge. Retires the iPad More menu. | Needs the settled card/sidebar look first. |
| 5 | iPad pass (S6) + hover-spotlight (desktop) + tooltip replacements. | Verified on the finished layout. |

Every slice: side-by-side screenshots against Gemini's at 1440×900, 1194×834 (iPad landscape) and 834×1194 (iPad portrait), with 15 technicians; click-through of every HIGH-risk live row the slice touches; full test suite; three review-only agents + senior pass; owner approval before any push.

## 3. Needs your call (everything else defaults to "Muse's current behaviour")

Each has my recommendation. Say "go with your recommendations" or change any.

| # | Question | Recommendation |
|---|---|---|
| D1 | Muse has a 5th technician state, **Assigned** (holds a customer not yet started; blue ring today). Gemini has only four colours. | Keep a blue ring + the word "Assigned". Blue is not used for any other technician state, so no clash. |
| D2 | Photo vs initials in the avatar | **Settled (S11, S14).** |
| D3 | **Floor Total** is new (Muse has none). Gemini sums every card including guests still waiting. | Show the sum of the technicians' "$ billed" (Done + Paid only), pinned at the bottom of the sidebar, hidden together with the Totals privacy toggle (L-016). |
| D4 | Gemini's button says "Seat w/ Lyn **@ P2**" (a station). Muse never suggests a station. | Button reads "Seat w/ Lyn" with no station. Suggesting stations would be new logic, against S5. |
| D5 | Gemini shows "**Req:** Lyn" (guest asked for Lyn). I found no "requested technician" field in the check-in data; Muse has only the customer's **preferred** technician (star). | Show "Pref: Name" from the customer record. "Req:" waits until the check-in revamp adds the field. |
| D6 | **New Entry** button: Gemini's toolbar has none. The header's "+ Check In" opens the same walk-in builder (L-024). | Remove it from the Turns toolbar (duplicate). |
| D7 | **Appointments strip** default: Gemini on, Muse off per device. Tapping a chip: Gemini → check-in form, Muse → the appointment pop-up (confirm, no-show, notes, edit, quick check-in). | Keep Muse's destination and each device's saved on/off; default stays off. |
| D8 | **Text size**: Muse has Standard/Large in Settings; Gemini has Compact/Standard/Large in Display. | Move it into Display, same saved setting; add Compact (helps a 15-technician day). |
| D9 | Counter-column resizer | **Settled: dropped (S12).** The saved width key `muse_turns_totalcol_w` is simply no longer read (harmless; not deleted). |
| D10 | Counters: a fixed 4-cell square (turns · "?" · bonus · add-on), each cell in its own constant position | **Settled (S13).** Turn cell fixed-width for "10.5t"; the counters column grows from Gemini's 40 px to about 52 px; add-on = the single add-on counter. |
| D11 | **Hover spotlight** (hover a linked/party card → others dim). Touch has no hover. | Desktop hover first. iPad: tap the small link/party chip toggles it (later slice). |
| D12 | iPad **portrait** (834 wide): sidebar beside the board leaves ~500 px for turns. | Landscape: sidebar beside the board. Portrait: sidebar becomes a slide-in drawer with a count badge. |
| D13 | **Retire** two settings the new look makes meaningless: "Tech/turn separation" (each technician becomes its own glass row) and the iPad-only "Active list" hide (three stacked sections replace it). | Retire both (stored values left alone, harmless). |

## 3b. Controls Gemini's mockup has no place for (where each goes)

| Control (live) | Suggested home |
|---|---|
| **Technicians** (build today's rotation; blank every morning) | Decided (S8): the slot where Gemini's "Before / After" button sat, between ⋯ and Quick Sale. |
| **Tap a technician's photo** → Available / Break / Off + service list + notes | Unchanged: avatar tap (Gemini's mockup made it inert). |
| **New Entry** | Removed from toolbar, header "+ Check In" covers it (D6). |
| **Date ‹ › + day picker + past-day view** | Same place (Gemini's arrows were inert). Past-day grid rebuilt in the same look, still read-only. |
| **Card info** (3 boxes, per user, synced) | Inside Display. |
| **Totals / Off techs / Appointments** | Switches inside Display (replaces the iPad More menu). |
| **CSV / PDF** | Inside ⋯. |
| **Quick Sale** | Right end of the toolbar (as Gemini). |
| **Appointment reminder card in a tech's row** ("Next appt · in 12m", turns red when late) | Stays in the lane, glass look, same size as a card. |
| **Skipped-turn card with ✕ to undo** | Kept (Gemini's skip had no undo). |
| **Suggested technician "→ Name? ✓"** on a service line | Kept per service; the single "Seat w/ Name" button is for one-service guests. |
| **Drag-and-drop (assign, move, reorder) + hold-to-drag on iPad** | Unchanged; every listed drag selector stays. |
| **Resize: technician column, sidebar** | Kept (Gemini adds double-click reset). |
| **Color key** (account menu) and **in-app Guide** text | Updated to the new colours/words in the same slice. |

## 3c. Open questions

All Q1–Q3 answered (S11–S13). Still open:

| # | Question | Owner |
|---|---|---|
| Q4 | Colour mismatch with Floor Plan: today Turns tech colours deliberately match the Floor Plan (L-065). Floor Plan is untouched for now, so after S3/S14 the two screens will show DIFFERENT status colours until Floor Plan's own turn. Accept? | pending |
| Q5 | Is the "status-coloured avatar" (S14) the only change since the hand-off was exported? If anything else changed in the design, send the updated screenshot/code. | pending |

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
| G-030 | Queue count badge (waiting + in service) | NEW [4] |
| G-031–G-034 | Date navigator | MUSE [4] (real, not inert) |
| G-035–G-036, G-040–G-042, G-044 | Display button + popover mechanics, ⋯ | NEW [4] (+ Esc to close) |
| G-037 | Before / After | DROP (S4); its slot is taken by the **Technicians** button (S8) |
| G-038 | Quick Sale placement | RESTYLE [4] |
| G-039, G-043 | Control heights; no New Entry | RESTYLE [4]; D6 |
| G-045–G-052, G-056, G-058, G-063–G-064 | Next-up strip look | RESTYLE [4] |
| G-053–G-055, G-061 | Late / Soon / code tags | RESTYLE [4], thresholds = Muse's (due ≤30 min, late after) |
| G-057, G-059–G-060, G-062 | Chip tap target, which appointments, hide when empty | MUSE [4]; D7 |
| G-065–G-073, G-082–G-091 | Tech row, avatar, ring, status text, total, name | RESTYLE [2]; D1, D2, D3-privacy |
| G-074–G-081 | Avatar (black circle + ring) | REPLACED by S14: status-tinted fill + dark outline for initials, status-colour outline for photos [2]; colours per S3/D1 |
| G-092 | Avatar "not interactive" | MUSE [2] (tap opens status menu) |
| G-093–G-098 | Tech column seam | RESTYLE [2]; keep Muse range/key; add double-click reset |
| G-099–G-111 | Counters: 4 fixed cells (turns · "?" · bonus · add-on) | RESTYLE [2]; D10/S13 (half turn as "10.5t", constant width) |
| G-112–G-113 | Turn-count logic | MUSE (S5: half-turns, ~, ?, count-on-assign stay) |
| G-114–G-121, G-127–G-129 | Card size / frame / footer timers | RESTYLE [3]; sizes follow D8 |
| G-122–G-126, G-130–G-133, G-135 | Detail line, badge precedence, station/price | MUSE [3] (Muse badges: N, N.5, ~N, Bonus, ?) |
| G-134 | "Card body not clickable" | MUSE [3] (whole card = Assign & Price) |
| G-136–G-143, G-145, G-147–G-149, G-152–G-153 | State fills: Paid, Waiting, In Service, Done, Awaiting, tags | RESTYLE [3] (Gemini fills adopted) |
| G-144, G-146, G-150, G-155–G-156 | "Finish & Pay" / "Set Price" | RESTYLE as labels (S2) |
| G-151, G-358 | $0 shows as awaiting price (any status) | MUSE (status decides, not price) |
| G-154 | "Appt" only on paid cards | MUSE (Appt pill on any card that came from an appointment) |
| G-157–G-163 | Set Price modal | DROP (Assign & Price prices) |
| G-164–G-169 | "+ Assign / Skip" slot look | RESTYLE [3] |
| G-170–G-177 | Slot popover | MUSE [3] ("+" opens the waiting-service picker; "Skip a turn" stays there) |
| G-178–G-185 | Check-In modal from the slot | DROP (separate check-in revamp) |
| G-186–G-193 | Skipped slot | RESTYLE [3]; MUSE (✕ undo, time shown) |
| G-194–G-206 | Multi-service links | RESTYLE [3]; "1/2" numbers by assignment order |
| G-207–G-216 | Party letter + outline | RESTYLE [3] (colours = Muse's GROUP_COLORS) |
| G-217–G-227 | Hover spotlight | NEW [5]; D11 |
| G-228–G-241 | Sidebar frame, resize, section order | NEW [1]; D12 (width range: keep Muse's saved key) |
| G-242–G-256 | Waiting section | RESTYLE [1]; D4, D5; keep party letter, star, note preview, timer, service lines (Gemini lacks them) |
| G-257–G-264 | In Service section | NEW [1]; keep per-service lines |
| G-265–G-276 | Done & Awaiting section | NEW [1]; "Set Price/Pay" are labels (S2) |
| G-277–G-281 | Floor Total | NEW [1]; D3 |
| G-282–G-297 | Display popover | NEW [4]; Card info stays 3 boxes (MUSE); settings stay remembered (MUSE) |
| G-298–G-303 | ⋯ overflow (CSV, PDF) | RESTYLE [4] |
| G-304–G-324 | Colour/status tokens | NEW [0/2/3] (tokenise the hard-coded colours; update Color key) |
| G-325–G-335 | Typography, numerals | Barlow [0]; tabular numerals RESTYLE |
| G-336–G-346 | Responsive | NEW [5] iPad plan (S6, D12) |
| G-347–G-357, G-359–G-368 | Empty/edge states | RESTYLE; auto-scroll to next open slot = KEEP (L-124); widen counters for "10t"; names/long text truncation + title |

### Live rows (every one must still work)

| IDs | Area | What the rebuild must prove |
|---|---|---|
| L-001–L-026 | Sub-nav & toolbar | Every button reachable at desktop AND iPad; toggles show state (switch in Display); ids still exist or are replaced in the contract test |
| L-027–L-046 | Date & past-day view | Past day opens, edit rules by role, export works |
| L-047–L-062 | Appointments strip + in-row reminder | Strip tap → pop-up; reminder appears at ≤30 min / red when late |
| L-063–L-082 | Technician cell | Status order (Off→Break→Working→Assigned→Available), Next-up, $ billed hides with Totals, Off tech holding a customer stays |
| L-083–L-105 | Counters & classification | Numbers identical before/after on the same data (golden test) |
| L-106–L-128 | Turn cards | Every line (service, station, price, timer, check-in time, Appt, links, party) present; Large text works |
| L-129–L-146 | "+" slots and skip | Picker, Assign & Price pre-fill, skip + ✕ |
| L-147–L-172 | Drag-and-drop | All sources/targets, hold-to-drag on iPad, drop rules, "anyway?" warnings, reorder |
| L-173–L-214 | Sidebar lists | Same members/order/status wording; ✓ accept; note preview; star; timers tick |
| L-215–L-226 | Resize handles | Saved widths still read; handles placed correctly |
| L-227–L-249 | Tech status menu & notes | Opens from avatar on Turns and Floor Plan; notes save |
| L-250–L-268 | Technicians selector / rotation | Unchanged |
| L-269–L-278 | iPad More menu | Replaced by Display/⋯; every function still reachable |
| L-279–L-292 | Display settings | Saved values honoured; D8/D13 handled |
| L-293–L-306 | CSV / PDF | Same files |
| L-307–L-317 | Rollover/archive | Untouched |
| L-318–L-333 | Keyboard / touch | Esc closes, 0.4 s hold-to-drag, drag clone styling unaffected by panel-scoped glass |
| L-334–L-345 | Permissions | Role checks unchanged |
| L-346–L-367 | Live refresh, suggestions, sync | `window.renderTurns` name kept; `#panel-turns.active` redraw works; exports used by Floor Plan/Settings/Reports kept |

## 5. Hazards from the live inventory that this rebuild must not trip

1. The drag system is driven only by class names + `data-entry-id` / `data-tech-id` + `elementFromPoint`; a glass overlay above a slot breaks drops (L-147, L-154).
2. Large-text mode keys on the literal Tailwind classes `text-[9px]/[10px]/[11px]` (L-126) — switch to tokens or it silently dies.
3. Tablet CSS matches the literal inline text `width:380px` (inventory §5 item 13) — replace with a CSS variable.
4. The Totals privacy hide is one class pair; Floor Total must join it (L-016).
5. Accept ✓ sits inside a pointer-events-none card (L-193, L-197).
6. The tech status menu width 760 is hard-coded in two places (§5 item 25).
7. The drag clone lives on `<body>`; styles scoped to `#panel-turns` do not reach it (L-333).
8. `muse_turns_split` / `_techcol_w` / `_totalcol_w` keys: do not rename (resets every device).
