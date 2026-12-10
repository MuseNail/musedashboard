# Live "Floor → Turns" screen — exhaustive inventory (as of v6.33, commit `97023b4`, branch `claude/giftcards-glass-columns-e6cf0e`)

Read-only research. Nothing in the repo was changed. Everything below was read from source; nothing was run in a browser, so anything marked "not verified on a device" is a reading of the code, not an observation.

**File key** (all paths are relative to the repo root):
`turns.js` = `js/app/features/turns.js` · `index.html` · `styles.css` = `css/styles.css` · `main.js` = `js/app/main.js` · `queue.js`, `status.js`, `calendar.js`, `settings.js`, `floorplan.js`, `reports.js`, `bubble-prefs.js`, `square-customers.js`, `servicetime.js`, `staff.js` (features folder) · `staff-app` = `js/app/staff.js` · `utils.js`, `store.js`, `sync.js`, `session.js`, `config.js` = `js/app/*.js`.

**How the screen is built (one paragraph, plain English):** the toolbar, the appointments strip shell and the two side-list shells are fixed markup in `index.html`. Everything inside the technician grid and inside the Waiting/Active lists is thrown away and rebuilt as an HTML string on every data change (`renderTurns`, turns.js:411). So no listener can be attached to a card directly — taps work through inline `onclick=` names that `main.js` copies onto `window`, and drag-and-drop works through document-level listeners that find cards by CSS class / `data-` attribute. That is why the class names and `data-` attributes in the "Selector contract" at the end are load-bearing.

Risk scale: **LOW** = cosmetic or self-contained · **MED** = works through an id/class a rebuild could rename · **HIGH** = money/rotation logic, or invisible wiring that fails silently.

---

## A. Sub-nav & toolbar (in on-screen order, left to right)

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-001 | Header tab **Floor** opens the Floor group on whichever of Turns / Floor Plan / Queue this device had open last (Turns the first time) | `showDashGroup` main.js:675; tab markup index.html:216 | localStorage `muse_last_group_view` (read main.js:673, write :718) | `#nav-floor`, `.dash-tab.active`, `NAV_GROUPS.floor` main.js:662 | MED – panel is found by the built id `panel-turns` |
| L-002 | After a PIN sign-in the dashboard always lands on **Turns** | `_finishPinLogin` features/auth.js:86-92 → `showDashPanel('turns')` | none | `#panel-turns`; `.dash-panel.active` is also pre-set on it in the HTML (index.html:785) | MED – Turns is the first thing staff see every login |
| L-003 | **View switcher** pill "Turns / Floor Plan / Queue" at the far left of the toolbar; current view highlighted; a tap switches view (and force-closes any open pop-up) | `renderDashSubnav` main.js:689; `showDashPanel` main.js:704 | writes `muse_last_group_view` | `#subnav-slot-turns` (the pill is injected into it), `.subnav-slot`, `.subnav-seg`, `.subnav-btn.on`, `.subnav-label`; styles.css:126-132 | HIGH – no slot id = pill silently falls back to a separate row under the header |
| L-004 | Switcher shrinks to icons only at window width ≤1280px | styles.css:134-138 | none | `.subnav-btn .subnav-label` | LOW |
| L-005 | **Card info** button beside the switcher (same spot on all 3 Floor views). Opens a small pop-over with 3 checkboxes: Service time, Technician, Service | `bubbleInfoButtonHtml` bubble-prefs.js:45; `openBubbleInfoPopover` :83; injected main.js:696-697 | reads config `bubble_prefs_fd:<userId>` | `#bubble-info-btn`, `#bubble-info-popover` (built on `<body>`, z-90), `#bubble-info-card`, `#bubble-info-rows`; `MODAL_CLOSERS` main.js:95 | MED – lives in main.js, not in the panel markup; easy to drop |
| L-006 | Ticking a Card-info box hides that detail on the customer cards for THIS signed-in user on every device they use | `toggleBubblePref` bubble-prefs.js:101 | `dispatch('config.set', {key:'bubble_prefs_fd:<id>'})` (synced, per user) | inline `onchange="toggleBubblePref('time')"` etc. | MED |
| L-007 | Small dot on the Card-info button whenever anything is hidden | `_repaintDot` bubble-prefs.js:52 | same key | `#bubble-info-dot` | LOW |
| L-008 | What Card info changes on Turns: *Service time* removes the timer line on turn cards; *Service* removes the service name on turn cards and on Waiting/Active rows; *Technician* removes the assigned-tech name on Waiting/Active rows only (a suggested tech + its ✓ Accept always stay) | turns.js:673, 826-827, 949, 976-984, 995-998 | `getBubblePrefs()` bubble-prefs.js:23 | card markup built in `renderTurnsTechGrid` / `renderTurnsQueue` | MED – three conditional bits per card that must survive |
| L-009 | **‹ Previous day** arrow | `shiftTurnsDate(-1)` turns.js:1467; index.html:792 | module var `turnsViewingHistory` | inline onclick | LOW |
| L-010 | **Date button** reads "Today · Tue, Dec 9" on the live day, just "Mon, Dec 8" on a past day; tap opens the day picker | `openTurnsHistoryPicker` turns.js:1445; label via `dateBtnLabel` utils.js:157 | `turnsViewingHistory` | `#turns-date-btn-val`, `.date-pick-val` (min-width 138px, styles.css:1094) | MED – label id written from 3 places (turns.js:675, 1457, 1462) |
| L-011 | **› Next day** arrow; stepping onto today or later returns to the live board (cannot view the future) | `shiftTurnsDate(1)` turns.js:1467-1473 | `turnsViewingHistory` | inline onclick | LOW |
| L-012 | **CSV** button (desktop only) – exports the day on screen | `exportTurnsCSV` turns.js:1650; index.html:798 | reads queue / records | `#turns-csv-btn` (hidden ≤1194 by styles.css:271) | MED – id is how the tablet rule hides it |
| L-013 | **PDF** button (desktop only) – opens a print view of the day on screen | `exportTurnsPDF` turns.js:1663; index.html:799 | same | `#turns-pdf-btn` (hidden ≤1194) | MED |
| L-014 | **Technicians** button – opens "Today's Technicians" (who is in today's rotation, and in what order) | `showTurnsTechSelector` turns.js:1352; index.html:803 | config `turns_order` | `#turns-tech-modal` | HIGH – the only way to build the day's rotation |
| L-015 | **Appointments** toggle – shows/hides the "Next up" appointments strip; button turns solid when on | `toggleTurnsApptStrip` turns.js:544; `applyTurnsApptStripVisibility` :549 | localStorage `muse_turns_appts_show` ('1' = on; default OFF) | `#turns-appts-toggle`, `#turns-appts-strip.hidden` | MED |
| L-016 | **Totals** toggle – shows/hides each tech's "$ billed" line; eye icon opens/closes; tooltip text changes; toast confirms "(this device)" | `toggleTurnsTotals` turns.js:432; `_applyTurnsTotals` :418 | localStorage `muse_turns_totals` ('0' = hidden; default SHOWN) | `#turns-totals-toggle`, `#turns-totals-icon`, panel class `.turns-hide-totals`, `.turns-billed` (styles.css:175) | HIGH – privacy feature (staff must not compare earnings on a shared screen); class-based, fails silently |
| L-017 | **Off techs** toggle – hides/shows technicians marked Off; solid when hiding; toast | `toggleTurnsHideOff` turns.js:452; `_applyTurnsHideOffBtn` :441 | localStorage `muse_turns_hide_off` ('1' = hide; default show) | `#turns-hideoff-toggle` | MED |
| L-018 | **Quick Sale** button – retail / gift-card sale with no service | `openQuickSale` features/quicksale.js:19; index.html:820 | (own flow) | `#quicksale-modal` | MED – mirrored on all 3 Floor views on purpose |
| L-019 | **New Entry** (the one filled/primary button) – opens the walk-in check-in builder | `showManualAdd` queue.js:874; index.html:823 | (own flow) | `#manual-modal` | HIGH – main walk-in entry point from this screen |
| L-020 | **⋯ More** button – tablet only; see section O | `toggleTurnsMoreMenu` turns.js:603; index.html:828-859 | – | `#turns-more-wrap`, `#turns-more-btn`, `#turns-more-menu` | HIGH on iPad (see O) |
| L-021 | The three toggles show their on/off state by JS adding/removing Tailwind classes `bg-primary text-on-primary border-primary` vs `text-on-surface-variant border-surface-container-high` | turns.js:420-427, 445-449, 553-558 | – | the buttons must stay restylable by those utility classes (see the note at styles.css:634-639) | MED – a new button style that out-ranks the utilities = toggles look permanently off |
| L-022 | Toolbar is two groups (left: switcher, date, exports; right: actions) pushed apart; wraps onto a 2nd row when the window is narrow and the board simply gets shorter | index.html:787-801 (`dash-head flex … justify-between flex-wrap`); styles.css:420 | – | `.dash-head` | LOW |
| L-023 | Toolbar never scrolls away: the panel fills the content area and only the grid and the side lists scroll | styles.css:59-62 (`#panel-turns.active`, `#turns-board-row`, `#turns-tech-grid`), :863-864 (`.app-frame`), :852 (`#screen-desk` 100dvh) | – | `#panel-turns`, `#turns-board-row`, `#turns-tech-grid`, `.app-frame > .flex-grow` | HIGH – wrong flex chain = whole page scrolls or board collapses to 0 height |
| L-024 | Header **+ Check In** (global, far right of the top bar) jumps to the Floor group's last view and opens New Entry | `headerCheckIn` main.js:679 | `muse_last_group_view` | `#header-checkin-btn` | LOW (outside the panel) |
| L-025 | **Color key** – the legend for card colours and turn badges was moved off this board into the account menu → "Color key" | `openColorKey` main.js:655; modal index.html:3093-3121 | – | `#color-key-modal` (hard-coded colours) | MED – if the rebuild changes any status colour this legend must change too |
| L-026 | Drop-downs opened from the toolbar (More menu) sit above the board because the toolbar row is its own layer | styles.css:420 (`.dash-head {position:relative; z-index:9}`); resizer z-index 6 (styles.css:317) | – | `.dash-head` z-index > anything in the grid | MED – a glass `backdrop-filter` or new z-index on the board can bury the menu |

## B. Date navigation & history (past-day view)

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-027 | Day-picker pop-up: month calendar plus a left rail of shortcuts – Today, Yesterday, 2…6 days ago | `openTurnsHistoryPicker` turns.js:1445-1452 → `openDayPicker` reports.js:551 | – | `#day-picker-modal`, `#day-picker-panel`, `#day-picker-presets`, `#day-picker-month`, `#day-picker-grid` (index.html:648-658); `window.openDayPicker` | LOW (shared widget) |
| L-028 | Picking a past day switches the grid to a greyed, read-only "past day" view and changes the date label | `loadTurnsHistory` turns.js:1453; `renderTurnsHistoryView` :1496 | `turnsViewingHistory` (memory only) | `#turns-tech-grid`, `#turns-date-btn-val` | MED |
| L-029 | Picking today (or stepping forward to today) returns to the live board | `clearTurnsHistory` turns.js:1460 | clears `turnsViewingHistory` | – | LOW |
| L-030 | Banner at the top of a past day: "Past day — built from saved transactions" (+ ". Tap a turn to edit." for permitted roles) | turns.js:1522 | – | built inside the grid | LOW |
| L-031 | **Add turn to this day** button in that banner (permitted roles only) – opens the historical-entry form pre-set to that date | turns.js:1518-1521 → `showHistoricalEntryModal(null, date)` reports.js:3187 | `canDo('historicalEntry')` | `#historical-modal` | HIGH – how a missed sale is back-filled; touches financial records |
| L-032 | Past-day tech row: photo (not tappable), name, turn total "Nt" (amber box if it ends in .5), "+Nb" bonus count, "$N billed" | turns.js:1530-1556 | records for the date | `.turns-billed` (so the Totals toggle hides it), `--turns-techcol-w` | MED |
| L-033 | Past-day row order: the rotation saved on this device at that night's rollover; if none, today's rotation; then any other tech who has sales that day | turns.js:1514-1516 | localStorage `muse_turns_history[date].order` | – | LOW |
| L-034 | Past-day "Unassigned" row (grey "?" avatar) at the bottom for sales with no technician | turns.js:1533-1537, 1587 | records | – | LOW |
| L-035 | Past-day cards: always grey; show party letter, "same customer" link chip, party outline, name, turn badge, service · station · $price, check-in time | turns.js:1559-1581 | records | – | LOW |
| L-036 | Past-day turn badge uses the ACTUAL price only: number, "Bonus", or "?" when the price is 0 (no "~" estimates) | turns.js:1561-1564 (`classifyTurn`) | config `turn_config`, `bonus_services`, `half_services` | – | MED – different rule from the live board (see E) |
| L-037 | Tap a past turn → opens the Edit Transaction form (permitted roles only; otherwise the card does nothing) | turns.js:1574-1576 → `showHistoricalEntryModal(id)` | `canDo('historicalEntry')` | inline onclick | HIGH – edits a saved sale |
| L-038 | Empty past day: "No completed turns recorded for this day." (+ hint to use Add turn) | turns.js:1524-1528 | – | – | LOW |
| L-039 | A past day is read-only: no drag, no "+" slots, no tech status menu, no column-resize handles, no skipped-turn cards | turns.js:1496-1593 (cards lack `.turns-filled-slot` / `data-` attributes) | – | absence of the drag classes | MED – adding the live classes to history cards would make the past draggable |
| L-040 | While a past day is shown, the Waiting / Active side lists still show TODAY's live customers | `loadTurnsHistory` calls `renderTurnsQueue` turns.js:1458, which has no history branch | live queue | – | LOW (existing quirk; keep or fix deliberately) |
| L-041 | While a past day is shown, the appointments strip is hidden even if toggled on | turns.js:551 | `turnsViewingHistory` | `#turns-appts-strip` | LOW |
| L-042 | The chosen past day sticks if you switch to another tab and come back; it is forgotten on reload | module var turns.js:25; `renderTurns` → :672 | memory only | – | LOW |
| L-043 | Past-day data comes from saved (paid) transactions for that date – the same source Reports uses | `histDayRecords` turns.js:1482 → `window.buildCombinedRecords` reports.js:70 | `records` state | `window.buildCombinedRecords` | HIGH – must keep agreeing with Reports |
| L-044 | Mouse wheel scrolls a past-day row sideways | turns.js:1590-1592 | – | `.turns-slot-row` | LOW |
| L-045 | Saving a historical add/edit refreshes the past-day grid | reports.js:3329 (`window.renderTurns`) | – | `window.renderTurns` | LOW |
| L-046 | CSV / PDF export the day currently on screen, past or live (see Q) | `turnsExportData` turns.js:1626 | `turnsViewingHistory` | – | MED |

## C. Appointments strip ("Next up")

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-047 | A lavender strip between toolbar and board, off by default, switched by the Appointments toggle (or More → Appointments on iPad) | `applyTurnsApptStripVisibility` turns.js:549; shell index.html:864-871 | `muse_turns_appts_show` | `#turns-appts-strip` (class `hidden`), `#turns-appts-toggle` | MED |
| L-048 | Strip header: "Next up · N upcoming" / "· nothing upcoming" | `renderTurnsApptStrip` turns.js:621-629 | `appointments` state | `#turns-appts-sub` | LOW |
| L-049 | One card per booking (a booking split across techs is collapsed to one card listing all the techs) | turns.js:625-627 | – | `#turns-appts-cards` | LOW |
| L-050 | Card: time, guest name, then "services · tech names" (or "Unassigned") | turns.js:634-645 | – | – | LOW |
| L-051 | Card colour: lavender = later today · amber + "Nm" = due within 30 min · red + "Nm late" = past its time | turns.js:636-640 | – | – | MED – the at-a-glance urgency cue |
| L-052 | Tap a card → appointment pop-up | `calEventClick` calendar.js:1040; called turns.js:641 | – | `window.calEventClick`; pop-up is created on `<body>` (z-85) | HIGH – the route from this screen to checking an appointment in |
| L-053 | The pop-up offers: Quick Check-In · Assign & Price (if already checked in) · Mark Confirmed · Mark No Show · Edit Appointment · Cancel/Delete · editable Customer note · editable Visit note | calendar.js:1040-1117 (notes save :1119, :1127) | `appt.upsert`, `appt.delete`, `config.set customer_notes`, `queue.entryPatch` | inline handlers `calQuickCheckin`, `calToggleConfirmed`, `calMarkNoShow`, `showEditApptModal`, `deleteAppt` | MED (lives in calendar.js; untouched unless the strip markup changes its call) |
| L-054 | Quick Check-In from here adds the guest(s) to the queue and KEEPS you on Turns (from any other screen it jumps to Queue); a party gets a "Check in who?" tick list; the waiver gate still applies | `calQuickCheckin` calendar.js:1279; `_finishCalCheckin` :1271-1277 | `queue.upsert` per guest | `#panel-turns.active` is the test (calendar.js:1274) | HIGH – depends on the panel id AND the `.active` class |
| L-055 | Which appointments appear: today only, not marked No Show, not already checked in, and not more than 60 minutes late | `apptsForTurns` calendar.js:198-221 (`STALE_APPT_DROP_MIN` :192) | `appointments`, `queue` | `window.apptsForTurns` (turns.js:542) | MED |
| L-056 | Empty strip: "No upcoming appointments today." | turns.js:629 | – | – | LOW |
| L-057 | Strip scrolls sideways when there are many cards | index.html:870 (`overflow-x-auto`) | – | – | LOW |
| L-058 | Strip and countdowns refresh every 60 s while Turns is open, and immediately when any appointment changes on any device | `startTurnsApptRefresh` turns.js:659-667; calendar.js:325 | – | `#panel-turns.active`; `window.renderTurnsApptStrip` | MED |
| L-059 | **In-grid appointment reminder**: when a tech's next appointment is ≤30 min away, an amber "Next appt · in Nm" card (time · guest, service) is slotted into that tech's row right after their filled turns – always on, regardless of the strip toggle | `turnsDueNoteCard` turns.js:647; inserted :836-837 | `apptsForTurns` | built inside `.turns-slot-row` | HIGH – always-on warning that is easy to miss in a mock-up because it only exists near appointment time |
| L-060 | The reminder turns red "Late appt · Nm late" once the time has passed (until check-in, or 60 min) | turns.js:649-652 | – | – | MED |
| L-061 | The in-grid reminder card cannot be tapped (the strip card can) | turns.js:653 (no onclick) | – | – | LOW |
| L-062 | An appointment with no technician appears in the strip as "Unassigned" but produces no in-grid reminder | calendar.js:216; turns.js:705 | – | – | LOW |

## D. Technician cell (left column of each row)

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-063 | One row per technician in today's rotation, top to bottom in rotation order; the row order never changes by itself | `renderTurnsTechGrid` turns.js:669, rows :730-879 | config `turns_order`, `inactive_staff`, `staff` | `#turns-tech-grid` | HIGH |
| L-064 | Round 40px photo, or a coloured circle with the first initial when there is no photo | turns.js:758-760 | `staff[].photo` | – | LOW |
| L-065 | The photo ring colour shows status: grey Off · gold On break · red Working · blue Assigned · green Available · dark teal when this tech is Next up | turns.js:749-754 | see next rows | hex values in code | MED – deliberately matches the Floor Plan colours |
| L-066 | **Tap the photo** → tech status menu (tap the same photo again closes it) | `showTechStatusMenu(event, id)` turns.js:1203; button :771 | – | the handler reads `event.currentTarget` for position, so the tappable element must be the one carrying the onclick | HIGH – the only route to Break / Off / notes |
| L-067 | Tech name, cut off with "…" if longer than the column | turns.js:773 | `staff[].name` | `--turns-techcol-w` | LOW |
| L-068 | Status chip with a dot: **Off** · **On break** · **Working now** · **Assigned** · **Available** | turns.js:749-753, :774 | `getTechStatusColor` turns.js:237 | – | HIGH – primary "who is free" signal |
| L-069 | How status is decided, first match wins: Off list → Break list → has a customer In Service → holds an assigned-but-not-started customer ("Assigned") → Available | `getTechStatusColor` turns.js:237-246; `getActiveTechEntries` :171; `techHasPendingAssignment` :229 | config `turns_off`, `turns_break`; queue assignments | also imported by floorplan.js:14 | HIGH – shared with Floor Plan and the suggestion engine |
| L-070 | **Next up** marker: a small dark-teal pill with an up-arrow beside the status chip (tooltip "Next up") | turns.js:757, :774 | computed :711-716 | – | HIGH – tells the desk who gets the next walk-in |
| L-071 | The Next-up row also gets a teal bar down its left edge and a pale teal background | turns.js:841 (inset box-shadow, not a border, so columns do not shift) | – | – | MED |
| L-072 | **$ billed today** under the status (bold teal, whole dollars) – money for services that are Done or Paid | turns.js:737, :775 | queue assignment `cost` + status | `.turns-billed` | HIGH – money figure; hidden by the Totals toggle through this class only |
| L-073 | Rows get denser as the team grows: card height 76px for ≤5 techs, 66px for 6–7, 56px for 8+ | turns.js:720 | – | `slotH` passed to every slot as inline `min-height` | MED – what lets a full team fit without scrolling |
| L-074 | No rotation yet: icon + "No technicians added today. Click **Technicians** to set up the turn order." | turns.js:695-701 | `turns_order` empty | – | LOW |
| L-075 | Everyone hidden by the Off filter: "All technicians are Off right now. Tap **Off techs** to show them." | turns.js:696-698 | `_turnsHideOff` | – | LOW |
| L-076 | With Off techs hidden, an Off tech who still has a waiting or in-service customer is kept on the board so the customer does not vanish | turns.js:679-682 | `turns_off`, queue | – | HIGH – safety rule |
| L-077 | A tech who was deactivated (or deleted) drops off the board even if still in the saved rotation | `getActiveTurnsOrder` turns.js:169; staff.js:257 | `inactive_staff` | – | MED |
| L-078 | Separator between tech and turns – **Divider line** (default): a thin vertical rule | turns.js:846 | localStorage `muse_turns_sep` | – | LOW |
| L-079 | Separator – **Recessed lane**: the turn cards sit in a tinted rounded track | turns.js:844-845 | `muse_turns_sep` = 'lane' | – | LOW |
| L-080 | Nothing else in the tech cell is tappable (name, chip, $ are inert); there is no long-press or right-click action | turns.js:770-776 | – | – | LOW |
| L-081 | Tech column width is user-adjustable (default 155px, 120–280) – see section L | turns.js:465-472, :770 | localStorage `muse_turns_techcol_w` | CSS variable `--turns-techcol-w` set on `#panel-turns` | MED |
| L-082 | Thin line under every row; row contents vertically centred | turns.js:878 | – | – | LOW |

## E. Turn counters & turn classification as displayed

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-083 | A fixed **count column** between the tech and the turn cards (same position for every tech, does not scroll with the cards): "3t" in teal, grey "0t" when none | turns.js:765-767, :863-865 | `getTechTurns` turns.js:207 | `--turns-totalcol-w` (default 72px) | HIGH |
| L-084 | A total ending in .5 (e.g. "4.5t") is shown in an amber box | turns.js:761, :766 | – | – | MED |
| L-085 | An orange **?** after the count = this tech has assigned work that cannot be counted yet (no price and no base price); tooltip explains | turns.js:764; `unknown` from :218 | – | – | HIGH – signals a pricing gap |
| L-086 | **+Nb** under the count = bonus turns today (shown only when above 0) | turns.js:858-864 | `getTechTurns().bonus` | – | HIGH |
| L-087 | Optional **dedicated add-on counters** (desktop): a second column listing up to 3 always-bonus services as "ABBR N" (grey when 0), and those are taken OUT of +Nb | turns.js:724-726, :853-877; `getDedicatedBonusServices` :59; `generalBonusCount` :75 | `turn_config.dedicatedBonusCounters` + `bonusEnabled` + `bonusByService`; `bonus_services` | second column shares `--turns-totalcol-w` | HIGH – two numbers that must add up |
| L-088 | On iPad (≤1194px) only the FIRST dedicated counter shows, folded into the main count box; the other dedicated add-ons roll back into +Nb | `turnsDedDisplayPlan` turns.js:84; used :857-862 | `matchMedia('(max-width: 1194px)')` turns.js:728, re-render listener :582 | – | HIGH – tablet and desktop show different numbers by design |
| L-089 | Which services get a dedicated counter: the first 3 in the always-bonus list (duplicates and deleted services skipped); label = the service's abbreviation, else the first 4 letters of its name | `getDedicatedBonusServices` turns.js:59-71 | `bonus_services`, `services[].abbr` | – | MED |
| L-090 | A dedicated counter appears only for a tech who actually does that service (an empty service menu = does everything) | turns.js:853; `_techDoesService` :250 | `staff[].services` | – | MED |
| L-091 | **Full turn** = counts 1. A priced service above the half cutoff | `classifyAmount` turns.js:96-131 | `turn_config.halfMax` (default 27) | – | HIGH |
| L-092 | **Half turn** = counts 0.5. Price above the bonus cutoff and up to the half cutoff ($27 by default), and/or the service is on the half-turn list | turns.js:100-106 | `turn_config.halfEnabled/halfByCost/halfByService/halfMax`, `half_services` | – | HIGH |
| L-093 | **Bonus turn** = does not add to the turn total, counted separately. Price $11 or less by default, and/or the service is on the always-bonus list (counts as bonus even at $0) | turns.js:99-104 | `turn_config.bonusEnabled/bonusByCost/bonusByService/bonusMax`, `bonus_services` | – | HIGH |
| L-094 | When a service matches more than one rule the owner's precedence setting decides: "Bonus → Half → Full" (default) · "Highest value wins" · "Price decides" | turns.js:111-130 | `turn_config.precedence` | – | HIGH |
| L-095 | **Unpriced "?"** = no price entered AND the service has no base price AND it is not on a service list → not counted at all | turns.js:108; `turnClassOf` :146-156 | `services[].baseCost` | – | HIGH |
| L-096 | **Count on assign** (default ON): a turn counts the moment a customer is assigned to a tech, at any status, using the service's base price until a real price is typed. OFF = it only starts counting once the service is Done | `turnClassOf` turns.js:146-156 | `turn_config.countOnAssign` | – | HIGH – changes every number on the board |
| L-097 | A turn counted from the base price (not yet really priced) shows a grey **~N** badge with a tooltip; it becomes a solid number when the real price lands and may change class | `isEstimatedTurn` turns.js:161; label :806; tooltip :825 | – | – | HIGH |
| L-098 | Each **skipped turn** adds 1 full turn to the tech's total | turns.js:220 | `turns_skips` | – | HIGH |
| L-099 | "Today" = live tickets whose check-in time is today (local midnight onward), ordered by the time each service was assigned | `getTechAllAssignments` turns.js:175-189 | `queue[].checkinTime`, `assignment.assignedAt` | – | HIGH |
| L-100 | The number on each card is the tech's running count at that point (1, 1.5, 2 …); bonus cards say "Bonus" and do not advance it; unpriced cards say "?" | turns.js:785-806 | – | – | HIGH |
| L-101 | Badge styles: solid teal = counted turn · amber = half · light teal "Bonus" · grey = "?" or "~N" estimate | `turnPillStyle` turns.js:486-491 | – | hex values; mirrored in the Color key (index.html:3114-3116) | MED |
| L-102 | A comped (free) service keeps its real price for turn purposes, so it still counts normally | turns.js:145 comment, :149-151 | `assignment.cost`, `assignment.comped` | – | HIGH |
| L-103 | Salons upgraded from before v5.80 keep their old thresholds: old `halfMin`/`fullMin` are converted on the fly | turns.js:45-48 | `turn_config.halfMin/fullMin` (legacy) | – | MED – do not "clean up" |
| L-104 | Past-day view, CSV and PDF classify by the ACTUAL price only (no base-price estimate), so an unpriced service is "?" there even if the live board counts it | turns.js:1541, 1561, 1612 (`classifyTurn`) vs live :802 (`turnClassOf`) | – | – | MED – existing mismatch; see "Dead or suspicious" |
| L-105 | The Floor Plan's technician list shows the same turn count, "?" and +Nb from the same functions | floorplan.js:277-312 | – | exports `getTechTurns`, `getTechStatusColor`, `_dropHolders`, `generalBonusCount`, `getDedicatedBonusServices` | HIGH – renaming/moving these breaks Floor Plan |

## F. Turn cards (a filled slot)

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-106 | One card per SERVICE assigned to that tech today (a customer with two services with the same tech = two cards), left to right in the order they were assigned | turns.js:780-783, :799-830 | queue assignments | wrapper `.turns-filled-slot` with `data-entry-id`, `data-tech-id`, `data-slot` | HIGH – wrapper class + data attributes ARE the drag system |
| L-107 | Card width 150px (172px in Large text mode; 130px at window width ≤1024px) | turns.js:823; styles.css:170-171, :193 | – | Tailwind `w-[150px]`, `.turns-slot-row .flex-shrink-0` | MED |
| L-108 | Card colour = that service's status: amber Waiting · green In Service · blue Done · violet Awaiting price · grey Paid | turns.js:809-811 | `effectiveServiceStatus` status.js:38 | hex values in code | HIGH – the whole board is read by colour |
| L-109 | A 2px coloured outline when the customer is part of a party (same colour for the whole party) | turns.js:812 | `entry.groupId`, `entry.groupColor` | – | MED |
| L-110 | Small coloured square with a letter (A, B, C…) – same letter for everyone in the same party, same letters as the Queue | turns.js:817; `partyLetterMap` utils.js:217 | `entry.groupId` | – | MED |
| L-111 | Small coloured "link" chip when the same customer has 2+ assigned services (same tech or split across techs); same colour on all of that customer's cards; tooltip "Same customer — multiple services" | turns.js:687-692, :818-819 | `GROUP_COLORS` config.js:39 | – | MED |
| L-112 | Customer name (cut off with "…") | turns.js:825 | `entry.name` | – | LOW |
| L-113 | Turn badge top-right: number, "~N", "Bonus" or "?" (see E) | turns.js:806, :825 | – | – | HIGH |
| L-114 | Line 2: service name · station (if seated) · $price (if priced) – the service name disappears when Card info → Service is off | turns.js:813-815, :826 | `assignment.station`, `assignment.cost` | – | MED |
| L-115 | Line 3 (only once the service has been started): time in service vs that tech's own average for that service, e.g. "32m ▸ ~45m", green at/under average, amber up to 20% over, red beyond, grey when there is no average yet. Hidden by Card info → Service time | turns.js:827; `serviceTimeInfo` servicetime.js:88 | `assignment.svcStartedAt/serviceMs`, past records | – | MED – easy to lose; it is a conditional line |
| L-116 | Line 4: check-in time · how long the ticket has been in its current status (ticks by itself); once Paid it shows "✓ 3:42 PM" instead | turns.js:816, :828; `statusTimeHtml` utils.js:290; `entryStatusSince` status.js:75 | `entry.statusSince` | `[data-checkin-ts]` (ticked every 10 s by utils.js:230) | HIGH – the ticker finds elements by that attribute |
| L-117 | Lavender "Appt" pill on line 4 when the customer came from a booked appointment | turns.js:822, :828 | `entry.isAppointment` | – | LOW |
| L-118 | **Tap a card** → opens Assign & Price for that customer (and their whole party), where the desk assigns, prices, starts, finishes and takes payment | `showGroupAssignModal(entry.id)` queue.js:1469; card button turns.js:824 | `config.set edit_locks`; later `queue.upsert` etc. | `window.showGroupAssignModal`, `#group-assign-modal` | HIGH – the main action on the board |
| L-119 | If that ticket is open on another device the tap shows "Ticket open on another device" instead | queue.js:1473-1475 | `edit_locks` (3-min expiry) | `#warn-modal` | MED |
| L-120 | Opening a customer who is In Service puts the cursor straight in that service's price box | queue.js:1486-1493 | – | `#group-assign-content [data-service-id] .assign-cost` | LOW |
| L-121 | Paid cards stay on the board (grey) for the rest of the day and can still be tapped (e.g. to reopen) | turns.js:811; rollover main.js:998-1001 | queue | – | MED |
| L-122 | Card is a drag source (see I); cursor shows a grab hand; pressing shrinks it slightly | styles.css:313-314; `active:scale-95` turns.js:824 | – | `.turns-filled-slot` | MED |
| L-123 | Each tech's row scrolls sideways on its own; the scrollbar is hidden | turns.js:842; styles.css:602-603 | – | `.turns-slot-row` | MED |
| L-124 | After every redraw each row auto-scrolls just enough to keep the next empty "+" slot in view (or to the end if there is none) | turns.js:889-895 | – | `.turns-slot-row`, `.turns-drop-zone` | HIGH – without it a busy tech's newest turns are off-screen after every sync |
| L-125 | Mouse wheel over a row scrolls it sideways (desktop) | turns.js:883-885 | – | `.turns-slot-row` | MED |
| L-126 | "Large" text mode enlarges the small text inside cards and side lists | styles.css:167-171; `_applyTurnsTextSize` turns.js:497 | localStorage `muse_turns_large` | panel class `.turns-large` + the exact Tailwind classes `text-[9px]`, `text-[10px]`, `text-[11px]` on the text | HIGH – a rebuild using other font-size classes silently kills Large mode |
| L-127 | Text inside cards cannot be selected and iOS shows no call-out bubble on long-press | styles.css:397-404 | – | `.turns-filled-slot *` | MED – needed for touch drag |
| L-128 | Card content is not HTML-escaped for the customer name / service name on the grid cards (it is escaped on the side-panel cards) | turns.js:825-826 vs :1021 | – | – | LOW (note only) |

## G. Empty "+" slots

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-129 | Every row shows at least 5 slots, and always at least one empty dashed "+" slot after the last filled one | turns.js:778, :784, :831-832 | – | wrapper `.turns-drop-zone` (`data-tech-id`, `data-slot`), inner `.turns-empty-slot` | HIGH – both classes are drop targets |
| L-130 | **Tap "+"** → "Assign to [tech]" pop-up listing every WAITING service that tech is able to do, grouped by customer (name + check-in time) | `openTurnsAssign` turns.js:1075-1102 | queue; `staff[].services` | `#turns-assign-modal`, `#turns-assign-label`, `#turns-assign-list` (index.html:2463-2474) | HIGH – the main way to hand a waiting customer to a tech |
| L-131 | Tapping a service there opens Assign & Price with that tech already chosen on that service's row; the row is outlined for 1.5 s and scrolled into view. Nothing is saved until the desk taps Save | `assignServiceFromTurns` turns.js:1103-1124 | none until Save | `#group-assign-content [data-assign-entry] [data-service-id]`, `.assign-tech`, `window.updateGroupTotal` | HIGH – reaches into the Assign & Price markup after a 250 ms delay |
| L-132 | Nothing to offer: "No waiting services [tech] can take" | turns.js:1091 | – | – | LOW |
| L-133 | The pop-up also has **Skip a turn (no customer)** at the bottom (see H) | index.html:2470 | – | inline `skipTurnFromModal()` | HIGH |
| L-134 | Pop-up closes with the X or the Esc key; tapping the dim background does NOT close it | `closeTurnsAssignModal` turns.js:1125; main.js:78 | – | `MODAL_CLOSERS` | LOW |
| L-135 | Hover (mouse): the "+" turns teal with a faint teal fill | turns.js:832 | – | – | LOW |
| L-136 | While dragging a customer over a "+" it lights up teal and grows slightly | turns.js:1748; styles.css:326-331, :595 | – | `.turns-empty-slot`, `.turns-drop-highlight` | MED |
| L-137 | On touch screens the "+" slot is never shorter than 60px | styles.css:337-338 | – | `.turns-empty-slot` under `(pointer: coarse)` | LOW |

## H. Skip turn

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-138 | "+" → **Skip a turn (no customer)** records a turn for that tech with no customer, so the rotation moves past them; toast "Turn skipped" | `skipTurnFromModal` turns.js:201 → `skipTurnForTech` :195 | `dispatch('config.set', {key:'turns_skips'})` – appends `{id, techId, at}` | `turnsAssignTarget` (set when "+" was tapped) | HIGH – changes rotation fairness |
| L-139 | A skipped turn shows as a grey dashed card: skip icon, "Skipped", the turn number it used, "Turn passed · no customer", time | turns.js:788-798 | `turns_skips` | – | MED |
| L-140 | **X** in the corner of a skipped card removes it immediately (no confirmation) | `removeTurnSkip(id)` turns.js:202; button :793 | `config.set turns_skips` | inline onclick | MED |
| L-141 | A skip counts as one full turn in the tech's total, in Next-up and in tech suggestions | turns.js:220 | – | – | HIGH |
| L-142 | Skipped cards sit in time order among the tech's real turns | turns.js:780-783 | `skip.at` | – | LOW |
| L-143 | Skips are per day; older days are dropped from storage the next time anyone skips a turn | turns.js:194, :197 | – | – | LOW |
| L-144 | In CSV/PDF a live-day skip is a row "(skipped turn) · Turn passed · no customer · Skipped" | `_turnRowsFromItems` turns.js:1606-1609 | – | – | LOW |
| L-145 | Skips are NOT shown when looking at a past day and are not in a past day's export | turns.js:1640 (passes no skips) | – | – | LOW (existing gap) |
| L-146 | A skipped card is not a drop target and cannot be dragged | turns.js:792 (no drag classes) | – | – | LOW |

## I. Drag-and-drop

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-147 | **Sources** (3): a turn card in the grid · a customer card in the Waiting list · a customer card in the Active list | pointerdown listener turns.js:1728-1743 | – | selector `.turns-filled-slot, #turns-waiting-list [data-entry-id], #turns-active-list [data-entry-id]` | HIGH – the selector is the whole contract |
| L-148 | Mouse: the card lifts once the pointer has moved 6px with the button held | turns.js:1684, :1762-1764 | – | – | MED |
| L-149 | Touch: the card lifts only after holding still for 0.4 s (a short buzz on devices that support vibration); moving the finger more than 10px first means "scroll", not "grab" | turns.js:1689-1691, :1737-1742, :1759-1761 | – | CSS `touch-action: pan-x pan-y` on the cards (styles.css:397-404) | HIGH – this is what lets a finger both scroll a row and drag a card on the iPad |
| L-150 | While dragging: a tilted, shadowed copy of the card follows the pointer; the original fades to 20% | `startDrag` turns.js:1693-1700; move :1745-1747 | – | clone is appended to `<body>` at z-9999 | MED |
| L-151 | While a touch drag is live the page and rows do not scroll under the finger | turns.js:1778 (non-passive `touchmove`) | – | – | HIGH on iPad |
| L-152 | After a drag, the click that follows is swallowed so the drop does not also open Assign & Price | turns.js:1685, :1704, :1782-1784 (capture-phase click) | – | – | HIGH – otherwise every drag opens a modal |
| L-153 | A plain tap (no movement / no hold) still opens Assign & Price as normal | turns.js:1732-1733 | – | – | HIGH |
| L-154 | **Drop targets**: anywhere on a tech's empty "+" slot OR on any of that tech's turn cards | `endDrag` turns.js:1712-1721 | – | `.turns-drop-zone[data-tech-id]`, `.turns-filled-slot[data-tech-id]` found via `document.elementFromPoint` | HIGH – an overlay/glass layer above the slots would intercept the hit test |
| L-155 | NOT drop targets: the tech photo/name, the count column, a skipped-turn card, the appointment reminder card, the side lists, the toolbar – dropping there does nothing | turns.js:1720-1721 | – | – | MED – people may expect "drop on the tech's face" to work; it never has |
| L-156 | **Waiting/Active card → a tech** = assign: looks at that customer's still-waiting services not already on that tech | `dragDropToTech` turns.js:1135; `_dragAssign` :1144; `eligibleWaitingServices` :1046 | none yet | – | HIGH |
| L-157 | …no waiting services: toast "No waiting services to assign for [name]" | turns.js:1146 | – | – | LOW |
| L-158 | …one waiting service: goes straight to Assign & Price with that tech pre-selected (after a warning if one applies) | `_pickDragService` turns.js:1171-1173 → `assignServiceFromTurns` | none until Save | as G row 3 | HIGH |
| L-159 | …two or more: a "Assign [name] to [tech]" picker lists them; services the tech does not normally do are greyed with "not their usual" | turns.js:1174-1182; `turnsDragPickChoose` :1184 | – | reuses `#turns-assign-modal` / `#turns-assign-list` | MED |
| L-160 | **Turn card → a different tech** = move that customer's service(s) from the old tech to the new one | `_dragMove` turns.js:1150; `movableServices` :1059 | – | – | HIGH |
| L-161 | Move rules: Waiting or In-Service services move freely · a Done (unpaid) service can be moved only by a Manager/Admin and is flagged · a Paid service can never be moved from the board | `movableServices` turns.js:1059-1071; role check :1151 | `getActiveUser().role` | – | HIGH – protects saved sales / payroll |
| L-162 | Nothing movable: toast "Nothing of [name]'s can move to [tech]" | turns.js:1153 | – | – | LOW |
| L-163 | Two or more movable services: a picker "Move which of [name]'s services to [tech]?" – one service moves per drag; a Done one is labelled with its status, a service the tech does not normally do says "not their usual" | `_pickDragService` turns.js:1171-1183; `turnsDragPickChoose` :1184 | – | reuses `#turns-assign-modal`, `#turns-assign-label`, `#turns-assign-list` | MED |
| L-164 | If the service was changed on another device while the picker/confirmation was open: toast "That service is no longer there to move" and nothing is saved | `_commitDragMove` turns.js:1160-1162 | – | – | MED – protects against acting on stale data |
| L-165 | A move is saved immediately (no Assign & Price step): the service becomes the new tech's newest turn; status, price and station are kept; toast "Moved [service] to [tech]" | `_commitDragMove` turns.js:1159-1168 | `dispatch('queue.assignmentPatch', {entryId, serviceId, techId: fromTech, assignment})` | – | HIGH – uses the narrow patch op on purpose so it cannot overwrite a concurrent fee/discount edit |
| L-166 | One combined "Assign anyway?" / "Move anyway?" confirmation when any of these apply: the target tech is on Break / is Off · the tech does not normally do that service · the service is already Done | `_confirmThenCommit` turns.js:1190-1199 | `turns_break`, `turns_off`, `staff[].services` | `window.showWarnModal`, `#warn-modal` (z-95) | HIGH – skills are a warning the desk can override, never a block |
| L-167 | **Turn card → another customer's card on the SAME tech** = reorder: the target card gets a teal bar on its left while hovering; on drop "Reorder turns? Move this customer before the selected slot?" | turns.js:1713-1716, :1750-1754; `reorderTurnSlots` :1028 | `dispatch('queue.upsert')` for every ticket of that tech (rewrites each `assignedAt`) | `.turns-reorder-target` (styles.css:333-335, :594) | HIGH – rewrites the order (and so the turn numbers) of that tech's whole day |
| L-168 | Dropping a turn card back on its own tech's "+" slot or on itself does nothing | turns.js:1723 | – | – | LOW |
| L-169 | If the system interrupts a touch drag (pointercancel) the copy is removed and everything resets | turns.js:1768-1775 | – | – | MED |
| L-170 | Dragging does not work on a past day | history cards carry no drag classes (turns.js:1575) | – | – | LOW |
| L-171 | There is no drag to UN-assign (grid → Waiting list); un-assigning is done inside Assign & Price | – | – | – | LOW (not a feature today) |
| L-172 | The accept ✓ button on a side card does not start a drag (it stops the pointer event) | `acceptBtnHtml` turns.js:404-408 | – | inline `onpointerdown="event.stopPropagation()"` | HIGH – without it the first scroll inside the modal that opens is hijacked |

## J. Right panel: Waiting column

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-173 | A side panel to the right of the grid, 380px wide by default, holding two equal columns side by side: **Waiting** (amber left edge) and **Active** (green left edge). Each column scrolls on its own | index.html:886-903 | localStorage `muse_turns_split` (width) | `#turns-side-panel`, its class `flex-shrink-0` AND its literal inline `style="width:380px"` (see the comment at index.html:884-885) | HIGH – three tablet CSS rules match on that literal style text (styles.css:192, :292, :305) |
| L-174 | Waiting header: "WAITING" in amber capitals + "N in queue" | index.html:889-892; turns.js:953 | queue | `#turns-waiting-label` | LOW |
| L-175 | Who is listed: every unpaid ticket that has no technician at all, or that has at least one service still Waiting | `renderTurnsQueue` turns.js:945, filter :950 | `queue`, per-service status | `#turns-waiting-list` | HIGH – this is the desk's "who has not been served" list |
| L-176 | A customer who has been given to a tech but not started yet STAYS in Waiting (they are also an amber card on that tech's row, and the tech's chip reads "Assigned") | turns.js:950; `getTechStatusColor` :244 | – | – | HIGH – v6.26 rule: assigning never starts the service |
| L-177 | A customer with one service started and another still waiting appears in BOTH Waiting and Active | turns.js:950-951 | – | – | MED – looks like a duplicate; it is intended |
| L-178 | Cards are in the queue's stored order (check-in order); this screen does not re-sort them | turns.js:1023 | `queue` array order | – | LOW |
| L-179 | Empty list: "No one waiting" | turns.js:1023 | – | – | LOW |
| L-180 | Card edge + faint background tint follow the ticket's overall status: amber Waiting · green In Service · violet Awaiting price · blue Done | turns.js:1017-1019; `effectiveEntryStatus` status.js:35 | – | hex values in code | MED |
| L-181 | Round bubble with the customer's first initial, coloured by the ticket's status (same for every party member) | turns.js:967-969; `serviceLineStyle` status.js:113 | – | – | LOW |
| L-182 | Party letter square (A, B, C…) in the party's colour | turns.js:960; `partyLetterMap` utils.js:217 | `entry.groupId/groupColor` | – | MED |
| L-183 | Customer name | turns.js:1021 | – | – | LOW |
| L-184 | Small star badge after the name when the customer has a preferred technician on file | `preferredTechBadgeHtml(phone, {iconOnly})` square-customers.js:55; turns.js:1021 | `customers` state | – | MED – easy to drop; it is a one-icon cue |
| L-185 | Party label in italics in the party colour (e.g. a group name) | turns.js:961 | `entry.groupLabel` | – | LOW |
| L-186 | Check-in time · how long in the current status (ticks every 10 s by itself) | turns.js:1021; `entryStatusSince` status.js:75; `formatElapsed` utils.js:241 | `entry.statusSince` | `[data-checkin-ts]` (utils.js:232) | HIGH – the wait-time clock |
| L-187 | One line per service that has a tech: coloured status dot · service name · "→ Tech name" · $price · status pill | turns.js:988-1008 | assignments | `serviceLineStyle` | MED |
| L-188 | The status pill words: Waiting · In Service · Done · Awaiting price · Paid | status.js:113-119 | – | – | HIGH – shared vocabulary with Queue and Floor Plan |
| L-189 | A service that is In Service is emphasised: bold name, thicker left bar, green tint | turns.js:991, :999, :1003 | – | – | LOW |
| L-190 | Small green "✓" chip on a service line = the technician has entered the price from their own phone (tooltip "Price entered by the tech") | turns.js:1006; `isTechPriced` status.js:27 | `assignment.techPriced` | – | MED – tells the desk the ticket is ready to finish |
| L-191 | A service with NO tech shows: service name · suggested tech "→ Name?" · a tap-able ✓ accept button · Waiting pill | `_unassignedRow` turns.js:976-984 | computed suggestions | – | HIGH – the one-tap assign path |
| L-192 | A ticket that is only partly assigned also lists its services that still have no tech (so nothing silently disappears) | turns.js:987, :1009 | `entry.services` vs `entry.assignments` | – | HIGH – prevents a "stranded" service |
| L-193 | **Accept ✓**: gives that one service to the suggested tech (still Waiting, not started), saves at once, then opens Assign & Price so the desk can price/start it | `acceptSuggestion` turns.js:390-403; button `acceptBtnHtml` :404 | `dispatch('queue.upsert', {entry})`; stamps `assignedAt` | inline `onclick` + `onpointerdown` stop + `style="pointer-events:auto"` | HIGH – it sits inside a wrapper that has pointer events switched off |
| L-194 | If nobody can be suggested the line simply shows no "→ Name?" and no ✓ (if the situation changed between draw and tap: toast "No available technician to suggest right now.") | turns.js:980-982, :394 | – | – | LOW |
| L-195 | Note preview line under the services (the customer's standing note and/or this visit's note, cut short) | `cardNotePreview(phone, txnNote)` square-customers.js:67; turns.js:1021 | config `customer_notes`, `entry.txnNote` | – | MED – allergy/preference warnings live here |
| L-196 | **Tap anywhere on the card** → Assign & Price for that customer/party | turns.js:1019 → `showGroupAssignModal` queue.js:1469 | – | card root has `data-entry-id` + inline `onclick` | HIGH |
| L-197 | The whole card is one tap/drag target: the inner wrapper ignores pointer events so a touch on any text counts as a touch on the card | turns.js:1020 (`pointer-events-none`) | – | drag code reads `card.dataset.entryId` from the root | HIGH – adding a clickable child without re-enabling pointer events = dead control |
| L-198 | Card can be dragged onto a tech's row to assign (see I) | turns.js:1730 | – | `#turns-waiting-list [data-entry-id]` | HIGH |
| L-199 | Mouse: grab cursor, card dims slightly on hover | turns.js:1019 (`cursor-grab hover:brightness-95`) | – | – | LOW |
| L-200 | The list scrolls up/down with a normal visible scrollbar | index.html:893 | – | – | LOW |
| L-201 | Cards are deliberately compact (6px top/bottom padding forced by CSS) | styles.css:615 | – | `#turns-waiting-list [data-entry-id]` | LOW |
| L-202 | An unfinished ticket left over from an earlier day still shows in these lists (they are not filtered by date) even though it is not on the grid (the grid is today's check-ins only) | turns.js:950-952 vs :175-189 | `queue` | – | MED – the only place such a ticket is visible on this screen |

## K. Right panel: Active column (in service / complete)

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-203 | Active header: "ACTIVE" in green capitals + a count such as "2 complete · 3 in service" (the "complete" part only appears when there is one) | index.html:896-900; turns.js:954 | queue | `#turns-active-label` | LOW |
| L-204 | Who is listed: tickets whose service is finished but not yet paid ("complete") FIRST, then tickets with any service In Service | turns.js:951-952, :1024 | `entry.status`, per-service status | `#turns-active-list` | HIGH – "done first" is the desk's who-still-has-to-pay list |
| L-205 | A finished ticket stays here until it is paid; once paid it leaves the list (it remains on the grid as a grey card) | turns.js:952 | – | – | HIGH |
| L-206 | A finished ticket that still has no price shows violet "Awaiting price" instead of blue "Done" | turns.js:967, :1017-1018; `effectiveEntryStatus` status.js:35 | `assignment.awaitingPrice` | – | HIGH – tells the desk it cannot be paid yet |
| L-207 | Cards are built by the same code as Waiting cards, so every element in section J appears here too (bubble, party letter, star, time + timer, service lines, pills, ✓ chip, suggestions for any still-unassigned service, note preview) | `buildCard` turns.js:958-1022 | – | – | MED – one builder feeds both lists |
| L-208 | Tap a card → Assign & Price, which is where the price is entered and payment is taken | turns.js:1019 → queue.js:1469 → `openSquarePOS` square-pos.js:167 | – | – | HIGH – the path to taking money |
| L-209 | An Active card can be dragged to a tech too; only that customer's still-WAITING services are offered (if there are none: toast "No waiting services to assign for [name]") | turns.js:1730, :1144-1148 | – | `#turns-active-list [data-entry-id]` | MED |
| L-210 | Empty list: "No one active" | turns.js:1025 | – | – | LOW |
| L-211 | iPad only: the whole Active column can be hidden (More → Active list); the side panel then shrinks to 220px so the tech board gets wider | `toggleTurnsActive` turns.js:573; styles.css:275-277 | localStorage `muse_turns_hide_active` | `#turns-active-col`, class `.turns-hide-active` on `#turns-side-panel` | HIGH on iPad – two-id selector written specifically to beat the width rule above it |
| L-212 | On desktop the Active column cannot be hidden (the saved preference has no effect above 1194px) | styles.css:254, :275 (rule only inside the tablet block) | same key | – | LOW |
| L-213 | Both lists redraw on every data change from any device; the timers tick in between without a redraw | main.js:929; utils.js:225-232 | – | `#panel-turns.active` | MED |
| L-214 | There is no Pay / Start / Done button on the cards themselves – every status change goes through Assign & Price | turns.js:1019 | – | – | LOW (note for designers: do not assume card-level actions exist) |

## L. Panel resize handles

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-215 | **Board / side-panel divider**: a 14px strip with a small pill between the grid and the side panel; drag left/right to make the side panel wider or narrower (260–680px) | `initTurnsSplit` turns.js:1790-1810; index.html:881-883 | localStorage `muse_turns_split` | `#turns-split-handle`, `#turns-side-panel` (inline `width`) | HIGH – width is written as an inline style, which is also what the tablet CSS keys on |
| L-216 | The chosen side-panel width is remembered on this device and restored on load | turns.js:1793-1794 | `muse_turns_split` | – | MED |
| L-217 | Hover: the pill turns teal; cursor becomes a left-right arrow; tooltip "Drag to resize" | index.html:881-882 | – | – | LOW |
| L-218 | Works with a finger (the strip does not scroll the page) and text is not selected while dragging | index.html:881 (`touch-action:none`); turns.js:1798 | – | – | MED |
| L-219 | **Technician column resizer**: an invisible 8px strip on the right edge of the tech column running the full height of the grid; a thin teal line appears on hover/press; drag to resize 120–280px (default 155) | turns.js:900-919; styles.css:316-319 | localStorage `muse_turns_techcol_w` | `.turns-col-resizer`; `#turns-tech-grid {position:relative}`; CSS variable `--turns-techcol-w` on `#panel-turns` | HIGH – positioned by pixel arithmetic, invisible until hovered |
| L-220 | **Counter column resizer**: the same kind of strip on the right edge of the turn-count column; drag to resize 44–140px (default 72); when the dedicated add-on column is showing, both counter columns resize together | turns.js:923-941 | localStorage `muse_turns_totalcol_w` | `--turns-totalcol-w` | HIGH |
| L-221 | The columns resize live as you drag and the width is saved when you let go (also if the touch is interrupted) | turns.js:910-917, :932-938 | – | pointer capture on the handle | MED |
| L-222 | The resizer positions are computed as: tech width − 3px, and tech width + 8px (the row's gap) + counter width − 3px | turns.js:904, :926, :932 | – | the row's `gap-2` (8px) and zero left padding at turns.js:878 | HIGH – any change to row padding/gap/column order puts the handles in the wrong place |
| L-223 | Grabbing a resizer never starts a card drag | turns.js:906, :928 (`stopPropagation`) | – | – | MED |
| L-224 | Resizers are rebuilt on every redraw and do not exist on a past day or when the board is empty | turns.js:900 (`if (rows)`), history branch returns before | – | – | LOW |
| L-225 | Width limits are enforced when reading as well as when saving, so a corrupt saved value cannot break the layout | `_clampTechColW` turns.js:466; `_clampTotalColW` :475 | – | unit tests | LOW |
| L-226 | No reset-to-default control and no keyboard way to resize any of the three | – | – | – | LOW |

## M. Tech status menu & notes

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-227 | A floating card (up to 760px wide) that opens just under the tapped tech photo; it flips above the photo when there is no room below and is kept inside the screen edges | `showTechStatusMenu` turns.js:1203-1249; markup index.html:2390-2417 | – | `#tech-status-menu` (fixed, z-60, outside `#panel-turns`); `event.currentTarget` rect; hard-coded 776 at turns.js:1234 | HIGH – position maths assumes the 760px width |
| L-228 | Big 175px photo (or initial) with a ring in the tech's status colour, and the tech's name | turns.js:1211-1218 | `staff[].photo` | `#tech-status-menu-photo`, `#tech-status-menu-name` | LOW |
| L-229 | Three buttons: **Available** (green) · **On Break** (gold) · **Off** (grey). The tech's current state is full strength; the other two are faded to 40% | index.html:2398-2400; turns.js:1220-1223 | `turns_off`, `turns_break` | `#tsm-available`, `#tsm-break`, `#tsm-off` | HIGH |
| L-230 | **Available** – takes the tech off Break and off the Off list; menu closes | `setTechBreak(false)` turns.js:1329 | `config.set turns_break` + `config.set turns_off` | uses the remembered tech id `_techStatusMenuId` | HIGH |
| L-231 | **On Break** – puts the tech on Break (and clears Off); menu closes | `setTechBreak(true)` turns.js:1329 | same two ops | – | HIGH |
| L-232 | **Off** – marks the tech Off (and clears Break); tapping Off on a tech who is already Off switches them back on; menu closes | `setTechOff` turns.js:1339 → `toggleTurnsOffStaff` :1344 | `config.set turns_off` (+ `turns_break`) | – | HIGH – it is a toggle, not a one-way button |
| L-233 | "Working now" and "Assigned" cannot be chosen here – they come from the tech's customers | `getTechStatusColor` turns.js:237 | – | – | LOW |
| L-234 | What Break / Off change elsewhere: the tech is never suggested, cannot be Next up, and dragging a customer to them asks "anyway?" first. Their existing customers are not touched | turns.js:271, :338, :711-716, :1139, :1193 | – | – | HIGH |
| L-235 | A tech marked Off or On Break while still working shows "Off" / "On break" (those win over "Working now") | turns.js:238-240 | – | – | MED |
| L-236 | "AVAILABLE" column: every service this tech does, each with a green tick (a tech with no service menu does everything); "None" if empty | turns.js:1225-1227; `_techServiceSplit` :257 | `staff[].services`, `services` | `#tech-status-menu-services`, `.tsm-hdr-yes` (styles.css:178) | MED |
| L-237 | "NOT AVAILABLE" column: every service this tech does not do, each with a red cross; "—" if none | turns.js:1228 | same | `#tsm-svc-no`, `.tsm-hdr-no` (styles.css:179) | MED |
| L-238 | Both service lists are two-column and scroll on their own when long | index.html:2406, :2410 | – | – | LOW |
| L-239 | "NOTES / PREFERENCES" column: the tech's notes, one per line; "No notes yet." when empty | `renderTechNotesColumn` turns.js:1272 | `staff[].notes` (normalised by `normalizeNotesList`) | `#tsm-notes-list`, rows `[data-note-id]` | MED |
| L-240 | Managers/Admins: an "Add a note…" box (200 characters) with an Add button; pressing Enter also adds; the cursor stays in the box for the next note | `tsmAddNote` turns.js:1286 | `dispatch('staff.notePatch', {action:'add'})` | `#tsm-note-input` | MED |
| L-241 | Managers/Admins: pencil on a note → edit in place; Enter or the tick saves; saving it empty removes the note | `tsmEditNote` turns.js:1293; `tsmEditSave` :1301 | `staff.notePatch` edit / remove | `#tsm-edit-input` | MED |
| L-242 | Managers/Admins: X on a note → the X becomes "Remove?"; a second tap within 3 seconds deletes it, otherwise it resets | `tsmRemoveNote` turns.js:1310 | `staff.notePatch` remove | – | MED |
| L-243 | At most 12 notes per tech | `NOTES_CAP` staff-notes-util.js:7, :27 | – | – | LOW |
| L-244 | Nothing typed is lost: closing the menu by any normal route saves a half-typed new note and an open edit | `flushTechNoteDraft` turns.js:1323; called from `closeTechStatusMenu` :1256 | `staff.notePatch` | – | HIGH – silent data-loss guard |
| L-245 | Ways to close: the X · tapping anywhere outside · tapping the same photo again · Esc · choosing a status | turns.js:1206, :1250-1262; main.js:76 | – | capture-phase document click listener (turns.js:1248) | HIGH – must be capture-phase or note edit/remove buttons close the menu (the v6.15 bug) |
| L-246 | Taps inside the menu never close it (so the note box can be used) | `_tsmOutsideClick` turns.js:1250-1254 | – | `#tech-status-menu` containment test | HIGH |
| L-247 | The menu scrolls inside itself when taller than the screen | index.html:2390 | – | – | LOW |
| L-248 | The same menu opens from the Floor Plan's technician list | floorplan.js:776 (`window.showTechStatusMenu` with a hand-built event object) | – | `window.showTechStatusMenu(event, id)` signature incl. `event.currentTarget` and `event.stopPropagation` | HIGH – a signature change breaks Floor Plan |
| L-249 | The menu is a snapshot: if another device changes that tech's status or notes while it is open, it does not update until reopened | turns.js:1270-1271 comment | – | – | LOW |

## N. Technician selector / reorder / off-staff

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-250 | **Today's Technicians** pop-up: every active staff member – those already in today's rotation first (in rotation order), then everyone else A→Z | `showTurnsTechSelector` turns.js:1352-1371; markup index.html:2443-2460 | `turns_order`, `staff`, `inactive_staff` | `#turns-tech-modal`, `#turns-tech-selector-list` | HIGH – this builds the day's rotation |
| L-251 | Each row: drag handle · photo/initial · name · "Turn order: #N" or "Not in today's rotation" · round tick; rows in the rotation are tinted teal | turns.js:1362-1369 | – | `.tech-order-item`, `data-staff-id`, `data-in-order`, `.tech-drag-handle` | HIGH – the reorder code reads all four |
| L-252 | Tap a row to add/remove that tech; a newly added tech goes to the END of the rotation | `toggleTurnsTechOrder` turns.js:1374 | `dispatch('config.set', {key:'turns_order'})` on every tap | inline onclick | HIGH |
| L-253 | Every tap is saved and sent to all devices immediately – there is no cancel | turns.js:21, :1376 | same | – | MED |
| L-254 | **Check All** – puts every active tech in the rotation in A→Z order (this REPLACES any custom order) | `checkAllTechs` turns.js:1372 | `config.set turns_order` | – | MED – no confirmation |
| L-255 | **Uncheck All** – empties the rotation (the board goes blank for everyone) | `uncheckAllTechs` turns.js:1373 | `config.set turns_order` = [] | – | MED – no confirmation |
| L-256 | Drag a row by its handle to change the order: a tilted copy follows the pointer, the row under it gets a teal line on top, dropping places the dragged tech BEFORE that row; saved at once | `startTechReorder` turns.js:1388; move :1402; end :1410 | `config.set turns_order` | `.drop-above` (styles.css:599); handle `onpointerdown` | HIGH |
| L-257 | The handle works with a finger (it does not scroll the list) | styles.css:371-377 (`touch-action:none`) | – | `.tech-drag-handle` | MED |
| L-258 | Only techs that are ticked are saved in the order; dragging an un-ticked row changes nothing | turns.js:1420 (`[data-in-order="true"]`) | – | – | LOW |
| L-259 | **Save & Sync to All Devices** closes the pop-up and shows "N technician(s) in today's rotation" (the saving already happened on each tap) | `saveTurnsTechOrder` turns.js:1379 | none | – | LOW |
| L-260 | Closes with the X or Esc; tapping the dim background does not close it | `closeTurnsTechModal` turns.js:1384; main.js:78 | – | – | LOW |
| L-261 | No staff set up: "No staff found. Add staff in Settings → Staff Management first." | turns.js:1356-1358 | – | – | LOW |
| L-262 | Deactivated staff are not offered | `activeStaff` turns.js:19 | `inactive_staff` | – | LOW |
| L-263 | The list scrolls when long (max height) | index.html:2455 | – | – | LOW |
| L-264 | Taking a tech out of the rotation while they hold customers removes their whole row from the board; those customers then only show in the Waiting/Active lists | turns.js:676, :730 | `turns_order` | – | HIGH – customers can drop out of sight on the grid |
| L-265 | The rotation is emptied automatically at the start of each day and has to be built again each morning | `rolloverTurns` turns.js:1444; main.js:1020 | `turns_order`, `turns_off`, `turns_break` cleared | – | HIGH (see R) |
| L-266 | Other screens rely on the same rotation list: Assign & Price and check-in only offer checked-in techs; the Floor Plan tech list; staff sorting in Reports | queue.js:530, :1716, :2028; floorplan.js:14; reports.js:652 | `turns_order` | – | HIGH – the rotation is shared data, not just a display setting |
| L-267 | Deleting a staff member in Settings removes them from the rotation | staff.js:257 | `config.set turns_order` | – | LOW |
| L-268 | The **Off techs** toolbar filter only hides rows; it does not change anyone's status | `toggleTurnsHideOff` turns.js:452 | `muse_turns_hide_off` | – | LOW |

## O. More menu (iPad / window ≤1194px wide)

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-269 | A **⋯ More** button appears at the right end of the toolbar only at ≤1194px; on desktop both the button and its menu are force-hidden | index.html:828-831; styles.css:210-211, :270 | – | `#turns-more-wrap` (the wrapper is what gets hidden, so it leaves no gap) | HIGH on iPad |
| L-270 | At the same width five toolbar buttons disappear: CSV, PDF, Appointments, Totals, Off techs – they are reachable only through More | styles.css:271 | – | the five ids `#turns-csv-btn`, `#turns-pdf-btn`, `#turns-appts-toggle`, `#turns-totals-toggle`, `#turns-hideoff-toggle` | HIGH – drop an id and the button either reappears on iPad or the feature becomes unreachable |
| L-271 | Technicians, Quick Sale and New Entry stay on the bar on iPad | index.html:803-825 | – | – | MED |
| L-272 | Menu rows, in order: Appointments · Totals · Off techs · Active list · (line) · Export CSV · Export PDF | index.html:832-858 | – | `#turns-more-menu` | MED |
| L-273 | Each of the four toggle rows shows its current state on the right: "Shown" (teal, semibold) or "Hidden" (muted). For Off techs, "Shown" means they are not being hidden | `renderTurnsMoreMenu` turns.js:589-602 | the four in-memory flags | `#tmore-appts-state`, `#tmore-totals-state`, `#tmore-off-state`, `#tmore-active-state` | HIGH – on iPad this word is the ONLY indication of the toggle states |
| L-274 | Tapping a toggle row flips it and keeps the menu open with the word updated | inline `toggleX();renderTurnsMoreMenu()` index.html:833-845 | – | – | MED |
| L-275 | **Active list** exists only in this menu (iPad-only feature) | index.html:845-848; `toggleTurnsActive` turns.js:573 | `muse_turns_hide_active` | – | HIGH on iPad |
| L-276 | The two export rows run the export and close the menu | index.html:850-857 | – | `closeTurnsMoreMenu` turns.js:608 | LOW |
| L-277 | Tapping More again, or anywhere outside, closes the menu. Esc does not (it is not in the Esc list) | turns.js:603-619 | class `open` on `#turns-more-menu` | document click listener tests `closest('#turns-more-wrap')` | MED |
| L-278 | The menu drops down from the button's right edge, sits above the board, and scrolls inside itself on a short screen | index.html:832 (absolute, `top:44px`, z-61, `max-height:calc(100dvh - 120px)`) | – | the fixed 44px offset assumes the current button height | MED |

## P. Display settings

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-279 | Settings → **Turns Board Display** → Text size: **Standard** / **Large** ("easier to read from a distance"); per device; toast | `setTurnsLarge` turns.js:498; `renderTurnsDisplaySettings` :503; index.html:1449-1454; settings.js:475 | localStorage `muse_turns_large` | `#settings-turnsdisplay-section`, `#turns-display-buttons` | MED |
| L-280 | What Large does: 9/10/11px text becomes 11/12/13px across the whole panel and turn cards widen from 150 to 172px | styles.css:167-171 | – | class `.turns-large` on `#panel-turns` + Tailwind size classes on the text | HIGH – tied to today's exact class names |
| L-281 | Settings → Turns Board Display → Tech / turn separation: **Divider line** / **Recessed lane**; per device; toast; live grid redraws | `setTurnsSep` turns.js:518; `renderTurnsSepSettings` :524 | localStorage `muse_turns_sep` | `#turns-sep-buttons` | LOW |
| L-282 | Settings → **Turn Rules** (applies to every device): "Count a turn when assigned" switch | `renderTurnsSettings` settings.js:130; `toggleTurnFlag` :116 | `config.set turn_config` (`countOnAssign`) | `#turns-thresh-section` (index.html:1130); settings.js:469 | HIGH – changes the numbers, not the look |
| L-283 | Turn Rules: Half turns on/off · by cost and/or by service · dollar cutoff | settings.js:75 (`saveTurnThresholds`), :130-205 | `turn_config.halfEnabled/halfByCost/halfByService/halfMax` | `#thresh-half` | HIGH |
| L-284 | Turn Rules: Bonus turns on/off · by cost and/or by service · dollar cutoff | same | `turn_config.bonusEnabled/bonusByCost/bonusByService/bonusMax` | `#thresh-bonus` | HIGH |
| L-285 | Turn Rules: tick list of **always-bonus services** | `renderBonusServicesList` settings.js:86; `toggleBonusService` :99 | `config.set bonus_services` | – | HIGH |
| L-286 | Turn Rules: tick list of **half-turn services** | `renderHalfServicesList` settings.js:118; `toggleHalfService` :123 | `config.set half_services` | – | HIGH |
| L-287 | Turn Rules: "Separate counters for always-bonus add-ons" switch (the dedicated counters in E) | settings.js:130-205 | `turn_config.dedicatedBonusCounters` | – | HIGH |
| L-288 | Turn Rules: precedence drop-down (which rule wins when several match); toast "Precedence updated ✓" | `setTurnPrecedence` settings.js:117 | `turn_config.precedence` | – | HIGH |
| L-289 | Per-user card detail choices (Card info – see A) follow the signed-in person to any device | bubble-prefs.js:13-23 | config `bubble_prefs_fd:<userId>` | – | MED |
| L-290 | Per-device choices made on the board itself: Appointments strip (default off) · Totals (default shown) · Hide Off techs (default off) · Active list (default shown) · side-panel width (380) · tech column width (155) · counter column width (72) | turns.js:417, :440, :540, :569, :1791, :470, :479 | `muse_turns_appts_show`, `muse_turns_totals`, `muse_turns_hide_off`, `muse_turns_hide_active`, `muse_turns_split`, `muse_turns_techcol_w`, `muse_turns_totalcol_w` | – | HIGH – seven saved preferences, three different "default" conventions; renaming a key resets every device |
| L-291 | The salon's colour theme (Settings → Business) does not change the status colours, turn badges or tech status colours on this board – they are fixed colours in the code | turns.js:237-246, :486-491, :809-811; status.js:113-119 | – | – | MED – a re-skin must decide deliberately whether to tokenise them |
| L-292 | The header search can jump straight to these Settings pages | features/search.js:155 (`settingsOpenLeaf`) | – | leaf labels at settings.js:469, :475 | LOW |

## Q. Export (CSV / PDF)

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-293 | **CSV** downloads `muse-turns-YYYY-MM-DD.csv` for the day on screen and shows "Turns exported as CSV (opens in Excel)" | `exportTurnsCSV` turns.js:1650-1662 | reads queue / records | – | MED |
| L-294 | CSV layout: title + date · SUMMARY (Technician, Status, Turns, Bonus, Billed) · DETAIL (Technician, Turn, Customer, Service, Station, Cost, Status, Time) | turns.js:1653-1657 | – | – | MED – someone may have a spreadsheet built on these columns |
| L-295 | The CSV opens correctly in Excel with accents intact (byte-order mark, every value quoted) | turns.js:1658-1659 | – | – | LOW |
| L-296 | **PDF** opens a new tab with a clean printable page and brings up the print dialog after about half a second | `exportTurnsPDF` turns.js:1663-1679 | – | pop-up permission | MED |
| L-297 | PDF content: "Technician Turns", long date, "N technicians · N turns · $ billed", a Summary table and a Detail table; US Letter with half-inch margins; "No turns this day." when empty | turns.js:1670-1675 | – | – | LOW |
| L-298 | If the browser blocks the new tab: toast "Allow pop-ups to print" | turns.js:1677 | – | – | LOW |
| L-299 | Live day: one summary line per tech in the rotation – including techs hidden by the Off filter and techs with no turns – with their current status word | `turnsExportData` turns.js:1643-1646 | `turns_order` | – | LOW |
| L-300 | Past day: only techs with sales that day, plus "Unassigned"; status shows "—" | turns.js:1630-1641 | records | – | LOW |
| L-301 | Turn column: running number, "Bonus", or "?" for a service with no price; skipped turns appear as their own line | `_turnRowsFromItems` turns.js:1598-1625 | – | – | MED |
| L-302 | Status column words: Paid · Done · In service · Waiting (there is no "Awaiting price" in exports) | `_statusWord` turns.js:1596 | – | – | LOW |
| L-303 | "Billed" = prices of services that are Done or Paid (on a past day: everything) | turns.js:1615 | – | – | HIGH – money figure leaving the app |
| L-304 | The export always includes billed dollars, even when Totals is hidden on screen, and any signed-in user can run it | turns.js:1650, :1663 (no permission check) | – | – | MED – know this before relocating the buttons |
| L-305 | On iPad the exports are reachable only from More | styles.css:271; index.html:850-857 | – | – | HIGH on iPad |
| L-306 | Dedicated add-on counters are not in the export; half turns show only as a ".5" in the total | turns.js:1624 | – | – | LOW |

## R. Day rollover / archive

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-307 | Once per day for the whole salon the board resets itself: toast "New day — yesterday's history saved" | `runDayRolloverIfNeeded` main.js:991-1034 | synced config `last_rollover_date` | `turns.rolloverTurns`, `turns.renderTurns` | HIGH |
| L-308 | When it runs: the first time any device loads fresh data on a new day, or at 30 seconds past midnight on a device left open | main.js:986-990 and :1008-1010 comments; `armMidnightRollover` :1038 | – | – | MED |
| L-309 | What is cleared: today's rotation (everyone must be ticked in again), the Off list, the Break list (and the staff chat) | `rolloverTurns` turns.js:1444; main.js:1019-1022 | `config.set turns_order` = [], `turns_off` = [], `turns_break` = [], `chat_log` = [] | – | HIGH – the board is blank each morning by design |
| L-310 | What is saved first: yesterday's rotation order and a snapshot of yesterday's tickets, on THIS device only, kept for 90 days | `archiveTurnsForDay` turns.js:1432-1441 | localStorage `muse_turns_history` | – | MED – device-local; other devices have no snapshot for that date |
| L-311 | Paid tickets from earlier days that are safely saved as transactions are removed from the live board; anything unfinished or not yet saved is never auto-removed | main.js:998-1001, :1028-1031 | `dispatch('queue.remove')` per ticket | – | HIGH – financial-safety rule |
| L-312 | The very first run on a new or upgraded install only sets the marker and clears nothing | main.js:1014-1017 (`'seed'`); `rolloverAction` utils.js:172 | `config.set last_rollover_date` | – | MED |
| L-313 | A device opened mid-day does NOT wipe the rotation (the "already rolled over today" marker is shared) | main.js:1002-1010 comment | `last_rollover_date` | – | HIGH – past bug: technicians disappearing mid-day |
| L-314 | Skipped turns are not cleared at rollover; they just stop counting (they are per-day) and are tidied away the next time anyone skips a turn | turns.js:194, :197 | `turns_skips` | – | LOW |
| L-315 | The past-day view does not depend on the archive (it reads saved transactions); the archive only supplies the old row order | turns.js:1474-1480 comment, :1514 | – | – | MED |
| L-316 | The same archive feeds the Queue screen's read-only past-day view | queue.js:169-183 | `muse_turns_history` | key name and shape `{order, snapshot}` | HIGH – renaming the key breaks Queue history |
| L-317 | After a rollover the Queue, Turns and chat are redrawn | main.js:1032 | – | – | LOW |

## S. Keyboard / touch specifics

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-318 | **Esc** closes the top-most open pop-up, using each pop-up's own close routine: tech status menu, Assign & Price, New Entry, confirmation box, assign picker, Today's Technicians, day picker, Card-info pop-over | `wireKeyboard` main.js:1051; `MODAL_CLOSERS` main.js:74-96 | – | the pop-up ids in that list | MED – a renamed pop-up id silently loses Esc |
| L-319 | **Enter** in the tech-note box adds the note; Enter in a note being edited saves it | turns.js:1281, :1297 (inline `onkeydown`) | – | – | LOW |
| L-320 | **Enter** saves Assign & Price when it is open | `wireKeyboard` main.js:1051 onward | – | – | LOW (outside the panel) |
| L-321 | Turn cards and toolbar buttons are real buttons (reachable with Tab, activated with Enter/Space); the "+" slots, side-list cards, skipped-turn X and appointment cards are not keyboard-reachable | turns.js:824 vs :832, :1019, :641 | – | – | LOW (existing gap) |
| L-322 | Keyboard focus ring on the view switcher and the standard buttons | styles.css:1016-1020 | – | `.subnav-btn`, `.btn-primary`, `.btn-secondary` | LOW |
| L-323 | Touch: press-and-hold 0.4 s to pick a card up; a swipe scrolls instead (see I) | turns.js:1689-1742 | – | – | HIGH |
| L-324 | Touch: cards allow scrolling in both directions but block text selection and the iOS long-press bubble | styles.css:397-404 | – | `.turns-filled-slot`, `#turns-waiting-list [data-entry-id]`, `#turns-active-list [data-entry-id]` and all their children | HIGH – remove it and iOS long-press selects text instead of dragging |
| L-325 | Touch: every tappable element responds without the double-tap-zoom delay | styles.css:356, :512 (`touch-action: manipulation` on `[onclick]` and buttons) | – | – | MED |
| L-326 | Touch: the three resize handles and the roster drag handle do not scroll the page when dragged | index.html:881; styles.css:317, :371 | – | `touch-action: none` | MED |
| L-327 | Touch screens: "+" slots at least 60px tall | styles.css:337-338 | – | – | LOW |
| L-328 | A short vibration when a card lifts (Android; iPad Safari does not vibrate) | turns.js:1740 | – | – | LOW |
| L-329 | Mouse: wheel scrolls a tech's row sideways; hover highlights on "+" slots, cards and handles | turns.js:884; hover classes | – | – | LOW |
| L-330 | Several explanations exist only as hover tooltips and so are invisible on an iPad: "Next up", the "~" estimate explanation, the "?" explanation, "Same customer — multiple services", "Price entered by the tech", the resize hints | turns.js:757, :764, :819, :825, :1006, :903, :925 | – | `title=` attributes | MED – a rebuild is the moment to surface them |
| L-331 | The "time in status" numbers tick every 10 seconds without redrawing the board | `startElapsedTimer` utils.js:225-232; main.js:1138 | – | `[data-checkin-ts]` holding a millisecond timestamp | HIGH |
| L-332 | Dragging a text selection out of a pop-up field does not close the pop-up | js/app/modal-guard.js | – | – | LOW |
| L-333 | The copy of the card shown while dragging is attached to the page body, so any styling scoped to `#panel-turns` (including Large text, and any future panel-scoped glass styles) does not apply to it | turns.js:1696-1698 | – | – | MED |

## T. Permissions (what differs by role)

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-334 | The board itself has no role check: anyone signed in to the front-desk dashboard sees it and it is the landing screen | main.js:662-675; features/auth.js:92 | – | – | LOW |
| L-335 | **Tech notes**: only roles with "manage staff" (Admin, Manager by default) get the add box, pencil and X; everyone else sees the notes read-only | turns.js:1230, :1275-1283; `canDo` session.js:16; defaults config.js:27 | role permissions | – | HIGH – a rebuilt menu must keep both the edit and the read-only versions |
| L-336 | **Past-day edit**: only roles with "historical entry" (Admin, Manager by default) see "Add turn to this day" and can tap a past turn; for others past cards do nothing | turns.js:1518, :1574; reports.js:3188 (second check) | role permissions | – | HIGH |
| L-337 | **Moving a finished (Done) service** to another tech by drag: Admin or Manager role only; for others that service is simply not offered | turns.js:1151 (`getActiveUser().role`), `movableServices` :1059 | – | – | HIGH – checks the role name directly, not a permission flag |
| L-338 | A **Paid** service cannot be moved by anyone from this board | turns.js:1064-1065 | – | – | HIGH |
| L-339 | NOT restricted (any signed-in user): building/clearing the rotation, reordering it, Break/Off/Available, skipping a turn and removing a skip, drag-assign, drag-move of waiting/in-service work, same-tech reorder, accept suggestion, CSV/PDF export | turns.js (no `canDo` in those paths) | – | – | MED – know the baseline before adding or removing friction |
| L-340 | The Totals ($ billed) hide is a per-device display choice, not a permission: any user can switch it back on | turns.js:432 | `muse_turns_totals` | – | MED |
| L-341 | Card info choices belong to the signed-in user; a shared device shows whichever user is signed in | bubble-prefs.js:13 | `bubble_prefs_fd:<id>` | – | LOW |
| L-342 | Settings → Turn Rules and Turns Board Display have no per-page permission flag of their own in the settings list | settings.js:469, :475 | – | – | LOW (whether the Settings tab as a whole is role-limited was not traced) |
| L-343 | Admin passes every permission check | session.js:16 | – | – | LOW |
| L-344 | Technicians (the separate staff app) have no Turns board and cannot start their own service – a waiting service shows "Front desk starts" on their phone | staff-app js/app/staff.js:131 | – | – | HIGH – the board + Assign & Price is the only place a service can be started |
| L-345 | Assign & Price, New Entry, Quick Sale and the appointment pop-up have their own permission rules (not inventoried here) | queue.js, quicksale.js, calendar.js | – | – | LOW |

## U. Anything else (suggestions, live sync, cross-screen links)

| ID | What the user sees / can do | Code | State | Depends on | Risk if redesigned |
|---|---|---|---|---|---|
| L-346 | **Live updates**: any change from any device (or the tech app) redraws the board at once, but only while Turns is the tab on screen | `onStateChange` main.js:907, case :929 | – | `.dash-panel.active` with id `panel-turns` | HIGH – a renamed panel id or a different "active" mechanism = a board that never refreshes |
| L-347 | Coming back to the Turns tab always redraws it | `showDashPanel` main.js:733-735 | – | – | LOW |
| L-348 | More than a dozen other features redraw the board by calling it by name after they change something (status change, save in Assign & Price, check-in, photo change, gift card, customer edit, floor plan, calendar check-in, historical edit) | status.js:128; queue.js:437, :1097, :1192, :1206, :1226, :1300, :1592, :2393, :2453, :2534; checkin.js:282, :410; photos.js:230, :243; giftcards.js:370; square-customers.js:743; floorplan.js:608; calendar.js:1275; reports.js:3329 | – | `window.renderTurns` must keep existing under that name | HIGH |
| L-349 | **Suggested technician** for each unassigned waiting service, shown as "→ Name?" on side cards | `suggestTechsForEntry` turns.js:326-379; `buildSuggestions` :381 | computed, nothing stored | – | HIGH |
| L-350 | Suggestion rule 1: never a tech who is Off, on Break, or currently working, and never a tech who does not do that service | turns.js:338, :341, :345; `_techDoesService` :250 | `turns_off`, `turns_break`, `staff[].services` | – | HIGH |
| L-351 | Suggestion rule 2: techs already holding a not-yet-started customer are skipped, unless that would leave nobody | `_dropHolders` turns.js:232; :337-339 | – | – | HIGH |
| L-352 | Suggestion rule 3: for a bonus service → fewest turns, then fewest bonus turns, then rotation order | turns.js:354-355, :374 | – | – | HIGH |
| L-353 | Suggestion rule 4: for a regular service → fewest turns, then rotation order (the same technician the "Next" badge names; since 2026-12-10 wax-capable techs are no longer kept off regular work — the old "specialists are kept free" rule was removed); a customer's services are handed out in a fixed preference order (full set, fill, dip, manicure, pedicure, polish change, kid pedicure) | turns.js:349-353, :375-377; `SERVICE_PREF_ORDER` :292; (the old `isLimitedBonusTech` float was removed 2026-12-10; the function now only serves the ★ nudge) | – | hard-coded service ids | HIGH – ids are specific to this salon's catalogue |
| L-354 | Suggestion rule 5: one customer's services are suggested to DIFFERENT techs | `used` set turns.js:340, :345, :359 | – | – | MED |
| L-355 | Suggestion rule 6: if the customer has a preferred tech who is free right now, that tech is suggested for one of their services first | turns.js:363-373; `nudgeDecision` :309 | `customers[].preferredTech` | `preferredTechIdFor` (square-customers.js) | MED |
| L-356 | **Next up** uses: Available or Assigned techs, minus those holding a not-yet-started customer (unless that leaves nobody), fewest turns, ties go to whoever is higher in the rotation | turns.js:711-716 | – | duplicated in floorplan.js:281-283 | HIGH – two copies must stay identical |
| L-357 | The technician's own phone drives the board too: a price they enter shows the "✓" chip; "done, price later" shows Awaiting price; all in real time | staff-app (writes `queue.assignmentPatch` / `queue.entryPatch`); store.js:197, :216 | – | – | MED |
| L-358 | Two devices cannot edit the same ticket at once: the second sees "Ticket open on another device" (lock expires by itself after 3 minutes) | queue.js:1427-1436, :1475 | config `edit_locks` | – | MED |
| L-359 | Everything on the board works offline: changes apply immediately on this device and are sent when the connection returns | `dispatch` sync.js:322-345; outbox | localStorage `muse_outbox`, `muse_state_cache` | – | HIGH – never write state any other way |
| L-360 | Toast messages used by this screen: Turn skipped · Turn order updated ✓ · Moved X to Y · That service is no longer there to move · No waiting services to assign for X · Nothing of X's can move to Y · No available technician to suggest right now. · N technician(s) in today's rotation · Totals shown/hidden · Off techs hidden/shown · Active list hidden/shown · Turns board: large/standard text · Turns board: recessed lane/divider line · Turns exported as CSV · Allow pop-ups to print · New day — yesterday's history saved · Precedence updated ✓ | turns.js (various); `showToast` utils.js | – | – | LOW |
| L-361 | Confirmation boxes used by this screen: "Reorder turns?" · "Assign anyway?" (button "Yes, assign") · "Move anyway?" (button "Yes, move") · "Ticket open on another device" – all through the shared warning box, which is layered above this screen's other pop-ups (z-95 against z-50/60) | `showWarnModal` queue.js:2507; index.html:2330 (z-95) | – | `#warn-modal`, `#warn-title`, `#warn-body`, `#warn-confirm-btn` | MED |
| L-362 | The in-app Guide describes the board in words (the coloured dot, the number top-right of a card, the amber half-turn box, the Turns section) | features/guide.js:316-318, :365-373, :468-472 | – | – | MED – must be rewritten if the visuals change |
| L-363 | The Color key pop-up repeats the board's colours and badge shapes with fixed colours | index.html:3093-3121 | – | – | MED |
| L-364 | The Turns panel is the one panel marked active in the page source, so it is what paints first before the app has finished starting | index.html:785 | – | – | LOW |
| L-365 | Fallback text if the rotation contains only invalid ids: "No active technicians." | turns.js:881 | – | – | LOW |
| L-366 | Automated tests cover only the pure rules (classification, dedicated counters, drag-assign eligibility, holders, suggestions, tablet counter plan, Assigned status, preferred tech, column clamps). No test checks the Turns markup, CSS or drag wiring | test/turn-classify, turn-dedicated-bonus, turn-drag-assign, turn-holders, turn-suggest, turns-ded-display, tech-status-assigned, preferred-tech, wave1-helpers (.test.js) | – | exported helper names | HIGH – a visual rebuild has no safety net; only a manual checklist (this file) |
| L-367 | Functions exported from turns.js that other modules import directly | floorplan.js:14 (`getActiveTurnsOrder, getTechStatusColor, getTechTurns, getActiveTechEntries, _dropHolders, techHasPendingAssignment, getDedicatedBonusServices, getTurnConfig, generalBonusCount, _techDoesService`); settings.js:10 (`getTurnConfig, saveTurnConfig, isAlwaysBonusService, saveBonusServices, isHalfService, saveHalfServices, getDedicatedBonusServices`); reports.js:8 (`classifyTurn`); main.js:24 (whole module) | – | – | HIGH – if the screen is rebuilt in a new file these must still be exported from somewhere |

---

## Row counts

| Area | Rows | IDs |
|---|---|---|
| A. Sub-nav & toolbar (in on-screen order, left to right) | 26 | L-001 – L-026 |
| B. Date navigation & history (past-day view) | 20 | L-027 – L-046 |
| C. Appointments strip ("Next up") | 16 | L-047 – L-062 |
| D. Technician cell (left column of each row) | 20 | L-063 – L-082 |
| E. Turn counters & turn classification as displayed | 23 | L-083 – L-105 |
| F. Turn cards (a filled slot) | 23 | L-106 – L-128 |
| G. Empty "+" slots | 9 | L-129 – L-137 |
| H. Skip turn | 9 | L-138 – L-146 |
| I. Drag-and-drop | 26 | L-147 – L-172 |
| J. Right panel: Waiting column | 30 | L-173 – L-202 |
| K. Right panel: Active column (in service / complete) | 12 | L-203 – L-214 |
| L. Panel resize handles | 12 | L-215 – L-226 |
| M. Tech status menu & notes | 23 | L-227 – L-249 |
| N. Technician selector / reorder / off-staff | 19 | L-250 – L-268 |
| O. More menu (iPad / window ≤1194px wide) | 10 | L-269 – L-278 |
| P. Display settings | 14 | L-279 – L-292 |
| Q. Export (CSV / PDF) | 14 | L-293 – L-306 |
| R. Day rollover / archive | 11 | L-307 – L-317 |
| S. Keyboard / touch specifics | 16 | L-318 – L-333 |
| T. Permissions (what differs by role) | 12 | L-334 – L-345 |
| U. Anything else (suggestions, live sync, cross-screen links) | 22 | L-346 – L-367 |
| **Total** | **367** | L-001 – L-367 |

---

# After the tables

## 1. Selector contract

Everything below is something a script or a stylesheet looks up by name. Renaming or removing any of it breaks a feature without an error message. "Generated" means the element is written by `renderTurnsTechGrid` / `renderTurnsQueue` on every redraw, so the rebuild has to emit it again.

### 1a. Looked up by `turns.js`

| Selector | Static or generated | Used for | Where |
|---|---|---|---|
| `#panel-turns` | static (index.html:785) | gets classes `turns-large`, `turns-hide-totals`; gets CSS variables `--turns-techcol-w`, `--turns-totalcol-w`; `.active` test before the 60 s appointment refresh | turns.js:419, :471, :480, :497, :659-667, :909, :931 |
| `#turns-date-btn-val` | static | date label text | turns.js:675, :1457, :1462 |
| `#turns-totals-toggle`, `#turns-totals-icon` | static | on/off look, eye icon, tooltip | turns.js:418-430 |
| `#turns-hideoff-toggle` | static | on/off look, tooltip | turns.js:441-450 |
| `#turns-appts-toggle` | static | on/off look | turns.js:550-559 |
| `#turns-appts-strip` | static | show/hide (class `hidden`) | turns.js:550-552 |
| `#turns-appts-sub`, `#turns-appts-cards` | static | strip sub-label and cards | turns.js:621-645 |
| `#turns-more-menu` (class `open`), `#turns-more-wrap` | static | tablet menu open/close, outside-tap test | turns.js:603-619 |
| `#tmore-appts-state`, `#tmore-totals-state`, `#tmore-off-state`, `#tmore-active-state` | static | "Shown"/"Hidden" words | turns.js:589-602 |
| `#turns-tech-grid` | static | the grid container; resizers are appended to it | turns.js:669-943, :1496 |
| `#turns-side-panel` (class `turns-hide-active`, inline `width`) | static | Active-list hide; split width | turns.js:571, :1792-1808 |
| `#turns-split-handle` | static | start of the split drag | turns.js:1797 |
| `#turns-waiting-list`, `#turns-active-list` | static | side lists; also drag sources via `[data-entry-id]` children | turns.js:946-947, :1706, :1730, :1771 |
| `#turns-waiting-label`, `#turns-active-label` | static | counts | turns.js:953-954 |
| `.turns-slot-row` | generated | wheel scrolling, auto-scroll to next slot | turns.js:883-895, :1590 |
| `.turns-filled-slot` + `data-entry-id` + `data-tech-id` | generated | drag source, drop target, reorder target, opacity reset | turns.js:1706-1753, :1771 |
| `.turns-drop-zone` + `data-tech-id` | generated | drop target; "first empty slot" for auto-scroll | turns.js:891, :1720 |
| `.turns-empty-slot` | generated | hover highlight while dragging | turns.js:1707, :1748, :1772 |
| classes added by script: `turns-drop-highlight`, `turns-reorder-target` | – | drag feedback | turns.js:1707-1708, :1748-1753 |
| `.turns-col-resizer` | created by script | the two column resizers | turns.js:902, :924 |
| `[data-entry-id]` on side cards (the card ROOT) | generated | drag source id, tap target | turns.js:1019, :1694 |
| `data-slot` on slots | generated | written but never read | turns.js:823, :831 |
| `#turns-active-count` | MISSING from the HTML | harmless no-op | turns.js:700, :882 |
| `#tech-status-menu`, `#tech-status-menu-name`, `#tech-status-menu-photo`, `#tech-status-menu-services`, `#tsm-svc-no`, `#tsm-available`, `#tsm-break`, `#tsm-off`, `#tsm-notes-list`, `#tsm-note-input`, `#tsm-edit-input`, `#tsm-notes-list [data-note-id]` | static shell (index.html:2390-2417) + generated notes | tech status menu | turns.js:1203-1327 |
| `#turns-tech-modal`, `#turns-tech-selector-list`, `.tech-order-item`, `data-staff-id`, `data-in-order`, `.tech-drag-handle`, class `drop-above` | static shell (index.html:2443-2460) + generated rows | roster pop-up and reorder | turns.js:1352-1424 |
| `#turns-assign-modal`, `#turns-assign-label`, `#turns-assign-list` | static (index.html:2463-2474) | "+" picker AND the drag "which service?" picker | turns.js:1075-1127, :1171-1188 |
| `#turns-display-buttons`, `#turns-sep-buttons` | static, in Settings (index.html:1452, :1454) | display settings buttons | turns.js:504, :525 |
| `#group-assign-content [data-assign-entry="…"] [data-service-id="…"]`, `.assign-tech` | belongs to Assign & Price (queue.js) | pre-selecting the tech after "+" / drag-assign | turns.js:1103-1124 |

### 1b. Looked up by other scripts

| Selector | Who | Why |
|---|---|---|
| `#panel-turns` with class `active` (and the `panel-` + name id pattern, class `dash-panel`) | main.js:704-735, :907-929 | showing the panel; deciding whether to redraw on a data change |
| `#panel-turns.active` | calendar.js:325, :1274 | redraw the appointments strip; stay on Turns after Quick Check-In |
| `#subnav-slot-turns` (class `subnav-slot`) | main.js:690, :699 | where the Turns / Floor Plan / Queue switcher and Card info button are injected |
| `#turns-history-date` | main.js:734 | MISSING from the HTML – harmless no-op |
| `[data-checkin-ts]` (value = millisecond timestamp) | utils.js:232 | the 10-second elapsed-time ticker |
| `#bubble-info-btn`, `#bubble-info-dot`, `#bubble-info-popover` | bubble-prefs.js:45-101 | Card info button + pop-over |
| `window.showTechStatusMenu(event, staffId)` | floorplan.js:776 | Floor Plan opens the same tech menu |
| `window.renderTurns`, `window.renderTurnsApptStrip`, `window.apptsForTurns`, `window.showWarnModal`, `window.showGroupAssignModal`, `window.updateGroupTotal`, `window.openDayPicker`, `window.buildCombinedRecords`, `window.calEventClick` | many (see U) | cross-module calls by global name |
| `MODAL_CLOSERS` ids: `tech-status-menu`, `turns-assign-modal`, `turns-tech-modal`, `day-picker-modal`, `bubble-info-popover` | main.js:74-96 | Esc key, and force-hide when changing tab |

### 1c. Targeted by `css/styles.css`

| Selector | Line | Effect |
|---|---|---|
| `#panel-turns.active` | 59 | flex column, full height |
| `#turns-appts-strip` | 60 | never shrinks |
| `#turns-board-row` | 61 | fills the rest; min-height 320px |
| `#turns-tech-grid` | 62, 316 | may shrink; `position: relative` (anchor for the resizers) |
| `.subnav-slot`, `.subnav-slot:empty`, `.subnav-seg`, `.subnav-btn`, `.subnav-btn.on`, `.subnav-label` | 128-137 | view switcher; labels hidden ≤1280px |
| `#panel-turns.turns-large .text-[9px]` / `.text-[10px]` / `.text-[11px]` | 167-169 | Large text |
| `#panel-turns.turns-large .turns-filled-slot`, `.turns-drop-zone` | 170-171 | 172px cards in Large |
| `#panel-turns.turns-hide-totals .turns-billed` | 175 | Totals hide |
| `.tsm-hdr-yes`, `.tsm-hdr-no` (+ `html[data-appearance="dark"]` variants) | 178-181 | tech-menu column headings |
| `#panel-turns .flex-shrink-0[style*="width:380px"]` | 192 (≤1024), 305 (≤768) | side panel 300px / 260px |
| `.turns-slot-row .flex-shrink-0` | 193 (≤1024) | every slot wrapper 130px |
| `#turns-more-wrap`, `#turns-more-menu` | 210-211 | hidden on desktop |
| `#turns-more-wrap`; `#turns-csv-btn, #turns-pdf-btn, #turns-appts-toggle, #turns-totals-toggle, #turns-hideoff-toggle`; `#turns-more-menu.open` | 270-272 (≤1194) | tablet toolbar collapse |
| `#turns-side-panel.turns-hide-active #turns-active-col`; `#panel-turns #turns-side-panel.turns-hide-active` | 275, 277 (≤1194) | Active list hide, panel 220px |
| `#panel-turns .flex-shrink-0[style*="width:300px"]` | 292 (≤820) | side panel 220px |
| `.turns-filled-slot` (+ `:active`) | 313-314 | grab cursor |
| `.turns-col-resizer` (+ `::after`, hover/active) | 317-319 | column resizers |
| `.turns-drop-highlight` | 326, 595 | drop target look (defined twice) |
| `.turns-reorder-target > button` | 333, 594 | reorder target look (defined twice); relies on the card being a direct `<button>` child of the slot wrapper |
| `.turns-empty-slot` under `(pointer: coarse)` | 338 | 60px minimum |
| `[onclick]`, `button` | 356, 512 | `touch-action: manipulation` |
| `.tech-drag-handle` | 371 | `touch-action: none` |
| `.turns-filled-slot` and `*`; `#turns-waiting-list [data-entry-id]` and `*`; `#turns-active-list [data-entry-id]` and `*` | 397-399 | `touch-action: pan-x pan-y`, no selection, no call-out |
| `.dash-panel`, `.dash-panel.active`, `.dash-head` | 411, 412, 420 | panel show/hide; toolbar layer (z-index 9) |
| `.drop-above` | 599 | roster reorder line |
| `.turns-slot-row` | 602-603 | hidden scrollbars |
| `#turns-waiting-list [data-entry-id]`, `#turns-active-list [data-entry-id]` | 615 | compact padding |
| `.btn-primary`, `.btn-secondary` | 648, 656 | toolbar buttons (toggles restyle them with utility classes) |
| `.date-pick-val` | 1094 | fixed-width date label |
| `.turns-draggable`, `.turns-drag-ghost`, `.drop-line`, `.tech-order-item.dragging` | 311-312, 320, 541, 590 | defined but nothing on this screen applies them |

### 1d. Inline handler names (must stay available on `window`)

- **Toolbar (static):** `showDashPanel('turns'|'floor'|'queue')`, `openBubbleInfoPopover(this)`, `shiftTurnsDate(-1|1)`, `openTurnsHistoryPicker(event)`, `exportTurnsCSV()`, `exportTurnsPDF()`, `showTurnsTechSelector()`, `toggleTurnsApptStrip()`, `toggleTurnsTotals()`, `toggleTurnsHideOff()`, `openQuickSale()`, `showManualAdd()`, `toggleTurnsMoreMenu()`, `renderTurnsMoreMenu()`, `toggleTurnsActive()`, `closeTurnsMoreMenu()`.
- **Grid and side lists (generated):** `showTechStatusMenu(event,'id')`, `showGroupAssignModal('entryId')`, `openTurnsAssign('techId', slotIndex)`, `removeTurnSkip('skipId')`, `acceptSuggestion('entryId','serviceId')`, `calEventClick(event,'apptId')`, `showHistoricalEntryModal(...)`.
- **Tech status menu:** `closeTechStatusMenu()`, `setTechBreak(true|false)`, `setTechOff()`, `tsmAddNote()`, `tsmEditNote('id')`, `tsmEditSave('id')`, `tsmRemoveNote('id', this)`.
- **Roster pop-up:** `closeTurnsTechModal()`, `checkAllTechs()`, `uncheckAllTechs()`, `toggleTurnsTechOrder('id')`, `startTechReorder(event)`, `saveTurnsTechOrder()`.
- **Assign picker:** `closeTurnsAssignModal()`, `assignServiceFromTurns('entryId','serviceId')`, `turnsDragPickChoose(i)`, `skipTurnFromModal()`.
- **Settings / Card info:** `setTurnsLarge(bool)`, `setTurnsSep('divider'|'lane')`, `toggleBubblePref('time'|'tech'|'svc')`, plus the Turn Rules handlers in settings.js.

## 2. All `dispatch` ops fired from this screen

| Op | Key / payload | Fired by | Where | Triggered by the user doing… |
|---|---|---|---|---|
| `config.set` | `turns_order` | `setOrder` ← `toggleTurnsTechOrder`, `checkAllTechs`, `uncheckAllTechs`, `onTechReorderEnd`, `rolloverTurns` | turns.js:21, :1372-1376, :1420, :1444 | ticking/unticking/reordering techs; day rollover |
| `config.set` | `turns_break` | `setBreak` ← `setTechBreak`, `toggleTurnsOffStaff`; also main.js rollover | turns.js:22, :1334, :1347; main.js:1021 | Available / On Break / Off; day rollover |
| `config.set` | `turns_off` | `setOff` ← `setTechBreak`, `toggleTurnsOffStaff`, `rolloverTurns` | turns.js:23, :1335, :1346-1347, :1444 | Available / On Break / Off; day rollover |
| `config.set` | `turns_skips` | `skipTurnForTech`, `removeTurnSkip` | turns.js:195-200, :202 | Skip a turn; X on a skipped card |
| `queue.upsert` | whole entry | `acceptSuggestion` | turns.js:401 | ✓ accept on a side card |
| `queue.upsert` | whole entry, once per ticket of that tech | `reorderTurnSlots` | turns.js:1039 | confirming "Reorder turns?" |
| `queue.assignmentPatch` | `{entryId, serviceId, techId: fromTech, assignment}` | `_commitDragMove` | turns.js:1165 | dragging a turn card to another tech |
| `staff.notePatch` | `{id, action:'add', note}` | `tsmAddNote`, `flushTechNoteDraft` | turns.js:1289, :1327 | Add note; closing the menu with a typed draft |
| `staff.notePatch` | `{id, action:'edit', note}` | `tsmEditSave` | turns.js:1305-1306 | saving an edited note |
| `staff.notePatch` | `{id, action:'remove', note}` | `tsmEditSave` (emptied), `tsmRemoveNote` | turns.js:1307, :1314 | second tap on Remove; saving a note empty |
| `config.set` | `bubble_prefs_fd:<userId>` | `toggleBubblePref` | bubble-prefs.js:101 | Card info checkboxes |
| `config.set` | `last_rollover_date`, `chat_log` | `runDayRolloverIfNeeded` | main.js:1017, :1019, :1022 | automatic (new day) |
| `queue.remove` | `{id}` | `runDayRolloverIfNeeded` | main.js:1029 | automatic (prior-day paid tickets already saved) |
| `config.set` | `turn_config`, `bonus_services`, `half_services` | `saveTurnConfig`, `saveBonusServices`, `saveHalfServices` (defined in turns.js, called from Settings) | turns.js:54, :56, :89 | Settings → Turn Rules |

**Fired by pop-ups this screen opens (owned by other modules, not inventoried line by line):** Assign & Price – `config.set edit_locks`, `queue.upsert`, record save at payment (queue.js, square-pos.js); appointment pop-up – `appt.upsert`, `appt.delete`, `config.set customer_notes`, `queue.entryPatch`, `queue.upsert` (calendar.js); New Entry – `queue.upsert` and customer writes (queue.js); Quick Sale – record / gift-card writes (quicksale.js); historical entry – record writes (reports.js).

**Nothing is dispatched by:** the toolbar toggles, column/side-panel resizing, text size and separator (all localStorage only), CSV/PDF, date navigation, tapping "+" or dropping a Waiting card on a tech (nothing is saved until Save in Assign & Price), opening/closing any pop-up (except the ticket lock that Assign & Price takes).

## 3. Device-specific behaviour

**Window ≤1280px**
- View-switcher buttons show icons only (styles.css:134-137).

**Window ≤1194px (the iPad breakpoint – an 11-inch iPad in landscape is 1194 wide)**
- "⋯ More" appears; CSV, PDF, Appointments, Totals, Off techs leave the toolbar (styles.css:270-272). Their on/off highlight is therefore invisible; the More menu's "Shown/Hidden" words replace it.
- "Active list" toggle exists and takes effect only here (styles.css:275-277); hidden → side panel 220px.
- Dedicated add-on counters: the separate column is dropped; only the first one shows, folded into the main count box, and the others roll into "+Nb" (turns.js:84, :728, :857-862). A desktop window resized across 1194 redraws itself (turns.js:582).
- Global: header tab labels hidden and the header slimmed (styles.css:254-268, :976-977) – outside the panel but it changes how much height the board gets.

**Window ≤1024px**
- Side panel 300px – but only while its inline style still literally reads `width:380px` (styles.css:192).
- Every slot wrapper in a tech row 130px instead of 150px (styles.css:193). Large text mode still wins (172px) because its rule is more specific.

**Window ≤820px / ≤768px**
- ≤820: a side panel whose inline style literally reads `width:300px` becomes 220px (styles.css:292) – in practice this never matches the default.
- ≤768: side panel 260px, again only for the literal `width:380px` (styles.css:305).

**Touch (any size)**
- Press-and-hold 0.4 s to drag; a swipe scrolls; 10px of travel cancels the hold (turns.js:1689-1691, :1737-1761).
- `touch-action: pan-x pan-y`, no text selection, no iOS call-out on all three kinds of card (styles.css:397-404).
- Page/row scrolling is blocked only while a drag is live (non-passive `touchmove`, turns.js:1778 – needed for iOS Safari).
- "+" slots min 60px tall under `(pointer: coarse)` (styles.css:337-338). Note: an iPad with a trackpad/Magic Keyboard reports a fine pointer, so this does not apply there (comment at styles.css:351).
- Split handle, both column resizers and the roster drag handle use `touch-action: none`.
- `touch-action: manipulation` on every `[onclick]` and button (styles.css:356, :512).
- Vibration on pick-up where supported (not iOS).
- No hover: tooltips and hover highlights are unavailable (see S).
- Auto-scroll to the next open slot waits one animation frame "for iPad" (turns.js:886-889).

**Mouse / desktop**
- 6px drag threshold, no hold needed (turns.js:1684, :1762).
- Mouse wheel scrolls a tech row sideways (turns.js:884).
- All five secondary toolbar buttons visible with their highlight state; dedicated counters in their own column.

**Installed PWA (home-screen app)**
- Nothing on this screen checks for it: no `display-mode: standalone` rule, no safe-area padding, no install-specific script.
- Indirect only: the frame is `100dvh` with no page scroll (styles.css:852); the service worker caches the files, so a rebuilt screen reaches devices only after the three version files are bumped together and staff tap "Update now".
- The OS back gesture is handled by the app's own back handling (main.js:107 onward), not by this screen.

## 4. Business rules visible on the board (and where each lives)

| Rule | Plain statement | Lives in |
|---|---|---|
| When a turn counts | With "Count a turn when assigned" ON (default): as soon as a service is given to a tech, at any status. OFF: only once the service is Done | `turnClassOf` turns.js:146-156; default at :30-44 |
| What it counts as before a price exists | The service's base price is used; no base price and not on a service list → "?" and not counted | turns.js:146-156, :108 |
| Estimated badge | A turn counted from the base price shows grey "~N" until a real price is entered | `isEstimatedTurn` turns.js:161 |
| Bonus | Price ≤ bonus cutoff ($11 default) and/or service on the always-bonus list; does not add to the turn total; counted as "+Nb" | `classifyAmount` turns.js:96-131; `bonus_services` |
| Half | Price above the bonus cutoff (or simply above $0 when bonus-by-cost is switched off) and ≤ half cutoff ($27 default) and/or service on the half list; counts 0.5 | same (turns.js:105-106); `half_services` |
| Full | Anything priced above the half cutoff; counts 1 | same |
| Conflicts | Precedence setting: Bonus → Half → Full (default), Highest value wins, or Price decides | turns.js:111-130; `turn_config.precedence` |
| Switches | Half and Bonus can each be turned off entirely, and each can be by cost, by service, or both | `turn_config.*Enabled`, `*ByCost`, `*ByService` |
| Turn total | full + half; skips add 1 each; bonus is separate | `getTechTurns` turns.js:207-226 |
| Dedicated add-on counters | Up to 3 always-bonus services get their own counter and are subtracted from "+Nb" (tablet: first one only) | turns.js:59-86, :853-877 |
| Comped service | Keeps its price for turn purposes | turns.js:145-151 |
| "Today" | Tickets checked in since local midnight, in the order services were assigned | `getTechAllAssignments` turns.js:175-189 |
| $ billed | Prices of services that are Done or Paid | turns.js:737 |
| Tech status | Off → On break → Working now (a customer In Service) → Assigned (holds a not-started customer) → Available | `getTechStatusColor` turns.js:237-246 |
| Next up | Available or Assigned techs, minus those holding a not-started customer (unless nobody is left), fewest turns, tie → higher in rotation | `nextUpTechId` in turns.js (identical copy in floorplan.js, pinned by test/turn-assign-follows-next.test.js) |
| Suggestion | Never Off/Break/working/unskilled; skip holders; bonus services by fewest turns then fewest bonus; regular services to the fewest-turns tech (= the Next badge, since 2026-12-10); different tech per service; preferred tech first if free | turns.js:264-379 |
| Assigning never starts a service | "+", drag-assign and ✓ accept all leave the service Waiting; the front desk starts it in Assign & Price; the tech app cannot self-start | turns.js:390-403, :1103-1124; staff-app js/app/staff.js:131; floorplan.js:590 |
| Skills are advice, not a lock | A tech can be given a service they do not normally do after an "anyway?" confirmation; but they are never suggested for it and the "+" picker does not list it | turns.js:1086, :1190-1199, :250 |
| Break / Off | Not suggested, not Next up, confirmation on drag; cleared every morning | turns.js:271, :338; main.js:1020-1021 |
| Moving finished work | Done (unpaid) → Manager/Admin only, with confirmation; Paid → never | `movableServices` turns.js:1059-1071 |
| Off techs filter | Never hides a tech who still holds a waiting or in-service customer | turns.js:679-682 |
| Appointment reminder | In-row card at ≤30 minutes; red when late; dropped 60 minutes after the start time | turns.js:836-837, :647-657; calendar.js:192 |
| Status vocabulary and colours | Waiting amber · In Service green · Done blue · Awaiting price violet · Paid grey | `serviceLineStyle` status.js:113-119; turns.js:809-811, :1017-1018 |
| Rotation resets daily | Once per day for the whole salon; rotation, Off and Break are emptied | main.js:991-1034; turns.js:1444 |
| Past days come from saved sales | The past-day grid and its export are rebuilt from transaction records, classified by actual price | turns.js:1482-1593 |
| One editor per ticket | A ticket open on one device cannot be opened on another for up to 3 minutes | queue.js:1427-1475 |

## 5. Dead or suspicious code (listed only – nothing was changed)

**Dead / unused**
1. `#turns-active-count` is written at turns.js:700 and :882 but does not exist in index.html.
2. `#turns-history-date` is read at main.js:734 but does not exist in index.html.
3. `#turns-hideoff-icon` and `#turns-hideoff-label` (index.html:816) are never touched by any script.
4. CSS never applied on this screen: `.turns-draggable` (311-312), `.turns-drag-ghost` (320-325; the ghost is styled inline instead), `.drop-line` (541-548), `.tech-order-item.dragging` (590).
5. `longPressArmed` (turns.js:1689) is written in three places and never read.
6. `slotIndex` in `openTurnsAssign(techId, slotIndex)` and every `data-slot` attribute are stored but never used.
7. `const cost = a.cost || 0;` at turns.js:801 is unused.
8. `.turns-drop-highlight` and `.turns-reorder-target > button` are each defined twice with different values (styles.css:326/333 and :594/595); the later ones win.
9. `html[data-appearance="dark"] .tsm-hdr-*` (styles.css:180-181) is dormant: only light palettes ship today (features/theme.js:178 sets the attribute only for a dark-mode theme).
10. "Save & Sync to All Devices" (index.html:2456) only closes the pop-up; each tap already saved.
11. `apptsForTurns` returns each appointment's `notes` (calendar.js:216) but neither the strip nor the reminder card shows them; the in-grid reminder card cannot be tapped.
12. A comment in features/staff.js:78-83 says the photo lightbox opens from "the avatar in Turns"; the Turns avatar actually opens the status menu, and `showTechPhoto` is only called from the Staff settings list.

**Suspicious – behaviour a rebuild could trip over**
13. **Tablet side-panel widths depend on the literal text of an inline style.** The rules at styles.css:192, :292, :305 match `[style*="width:380px"]` / `"width:300px"`. As soon as the split handle is used (or a saved width is restored on load, turns.js:1793) the browser rewrites the attribute as `width: NNNpx;` with a space, so none of those rules match any more – even if the saved width is exactly 380. Result: devices that have ever dragged the divider get no automatic narrowing on small screens. The ≤820 rule (`width:300px`) appears never to match at all in normal use.
14. **Dragging the technician-column resizer does not move the counter-column resizer** until the next redraw (turns.js:910 updates only its own handle), so the second invisible handle sits in the wrong place for a moment.
15. **Same-tech reorder works by ticket, not by service** (turns.js:1028-1044). If a customer has two services with the same tech, both are removed from the working list and only one is re-inserted; the other keeps its old time and jumps to the front. Skipped turns are ignored too, so after a reorder every real turn sorts after any skip made earlier that day.
16. **Reorder and ✓ accept change the stored ticket object directly before dispatching** (turns.js:395-401, :1038) and send the whole ticket (`queue.upsert`), unlike drag-move which deliberately sends a narrow patch. A concurrent edit on another device is exposed to the usual whole-entry race (mitigated by the per-assignment guard in store.js, not verified end to end).
17. **The drag "which service?" picker reuses the "+" pop-up**, so its "Skip a turn (no customer)" button is visible there. In the assign case it would skip a turn for the drop-target tech; in the move case it acts on whichever tech was last targeted by "+" or a drag (or on nothing).
18. **Changing tab force-hides the tech status menu without running its close routine** (main.js:100-105): the outside-click listener stays attached, the remembered tech id stays set, and a half-typed note is not saved in that one path.
19. **Past-day view is an older, separate renderer** (turns.js:1496-1593): different row layout (count inside the tech cell, no count column, no resizers), fixed card height, price-only classification, no skips, no Card-info preferences, and the side lists beside it still show today.
20. **Exports classify by actual price only** (turns.js:1612), so with "Count a turn when assigned" on, the CSV/PDF turn numbers for today can be lower than the board's, and unpriced work shows "?" there.
21. **Active list is not de-duplicated** (`[...complete, ...inservice]`, turns.js:1024); a ticket whose overall status is "complete" while one service is still marked in service would appear twice. Not seen to be reachable in normal flow.
22. **Roster drag cannot move a tech to the very last position** (the drop always inserts before the hovered row, turns.js:1417-1420); workaround is untick/re-tick.
23. **Names are not HTML-escaped in several places**: customer and service names on grid cards (turns.js:825-826), customer names in the assign picker (turns.js:1098), staff names in the roster pop-up (turns.js:1367), tech name in the accept button tooltip (turns.js:407). The side cards and the PDF do escape.
24. **CSV cells are quoted but not protected against spreadsheet formulas** (a customer name starting with `=` is exported as-is, turns.js:1658).
25. **Tech status menu left edge is clamped with a hard-coded 776** (turns.js:1234) that mirrors the 760px width in the markup; change one and the other is wrong.
26. **`turns_skips` is only pruned when someone adds a new skip** (turns.js:197); it is not cleared at rollover.
27. **Status, badge and tech-status colours are hard-coded hex values** in turns.js, status.js and index.html (Color key) rather than theme tokens, so the five palettes do not affect them and there are three places to keep in step.
28. **Next-up logic exists twice** (turns.js:711-716 and floorplan.js:281-283).
29. **`SERVICE_PREF_ORDER` hard-codes this salon's service ids** (turns.js:292).
30. **Taking a tech out of the rotation hides their customers' cards from the grid** with no warning (N).
31. **"Check All" silently replaces a hand-built rotation order with A→Z** (turns.js:1372).
32. **`.turns-reorder-target > button` assumes the card is a direct `<button>` child** of the slot wrapper; and Large text mode assumes the exact Tailwind classes `text-[9px]`, `text-[10px]`, `text-[11px]`.
33. **The auto-scroll runs on every redraw**, so a user who has scrolled a busy tech's row back to look at early turns is snapped forward again on the next sync from any device (turns.js:886-895).
34. **The More menu's `top:44px`** (index.html:832) assumes the current button height.

## 6. Could not determine (read-only, no browser)

- How any of this actually looks or feels on a real iPad – nothing was rendered. In particular: whether the two invisible column resizers are discoverable by touch, and whether item 13 above is visible on the salon's devices.
- Whether the Reviewer role can reach the Floor group at all, and whether the Settings tab as a whole is role-limited (only the per-page flags were read).
- The inside of Assign & Price, New Entry, Quick Sale, the appointment pop-up and the historical-entry form – only their entry points from this screen were inventoried.
- Worker / Durable Object handling of the ops listed in section 2 beyond the client reducers.
- styles.css lines 449-530, 677-780 and 1109-1314 were searched for Turns selectors (none found) but not read line by line.

