# Floor → Turns — exhaustive inventory of the design hand-off

**Scope:** everything the hand-off specifies for the Turns board only (global header skipped — already built).

**Sources read**
- **Brief** = `CLAUDE_HANDOFF_PROMPT.md` (§1, §3 A–H, §8).
- **Code** = `MUSE_REFERENCE_CODE.md`; line numbers (`L####`) are lines of that Markdown file. Components: `FloorView` (L2370–4346), `App.tsx` (L923–1816), `turnsLogic.ts` (L726–921), `index.css` (L95–434), `Controls.tsx` (L1818–1993), `CheckInModal` (L4348–4646), `QuickCheckoutModal` (L4648–4866), `TurnsBeforeAfter` (L9245–9541), `seedData.ts` (L9833+).
- **Shots** = `01-floor-turns.png`, `02-…display-menu.png`, `03-…scrolled-spotlight.png`, `04-…before-after.png`, `07-checkin-modal.png` (all 1440×900). A few colours were confirmed by sampling pixels.

**Conventions**
- Tailwind → px: `rounded`=4, `rounded-md`=6, `rounded-lg`=8, `rounded-xl`=12, `rounded-2xl`=16; spacing unit 1 = 4px (`px-2`=8px, `py-1.5`=6px, `gap-1.5`=6px); `text-xs`=12px, `text-sm`=14px; `shadow-xs` = `0 1px 2px rgb(0 0 0 / .05)`; breakpoints `sm`=640, `lg`=1024, `xl`=1280.
- **Kind**: LOOK (visual only) · LAYOUT (position/scroll/size) · BEHAVIOUR (changes what a tap/drag/hover does, or adds an action) · DATA (needs data/logic the app must supply) · MOCKUP-ONLY (review scaffolding / hard-coded sample).
- "Derived" = my reading of the code or pixels, not stated in words by the brief.
- Nothing in the reference was executed; behaviour descriptions come from reading the code.

---

## 1. Layout & scrolling

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-001 | Viewport lock applies only to Floor → Turns | Outer shell gets `min-h-screen lg:h-dvh lg:overflow-hidden` only when main tab = Floor AND sub-tab = Turns AND compare mode is off (`isPinnedTurnsView`). Floor Plan, Queue and all other tabs keep normal page scroll (`min-h-screen`). | Brief §3A, §8.3; App.tsx L1510, L1550–1553 | LAYOUT |
| G-002 | `<main>` becomes a flex column when pinned | `flex-1` always; plus `lg:min-h-0 lg:flex lg:flex-col` when pinned. | Brief §8.3; App.tsx L1600–1603 | LAYOUT |
| G-003 | Turns view root padding and gaps | `px-3 lg:px-4 pt-1 pb-2 flex flex-col gap-2 lg:flex-1 lg:min-h-0` → side padding 12px (<1024) / 16px (≥1024), 4px top, 8px bottom, 8px between toolbar / Next Up strip / board region. | FloorView L2915–2918 | LAYOUT |
| G-004 | Pinned stack (never scrolls on ≥1024) | Top→bottom: global header (sticky, 74px = 10 + 56 + 8) → sub-toolbar (`shrink-0`) → Next Up strip (`shrink-0`) → board + sidebar region (fills remaining height). | Brief §3A.1; FloorView L2923, L3134, L3219; TopNav L2086–2093; Shots 01, 03 | LAYOUT |
| G-005 | Board + sidebar wrapper | `flex flex-col xl:flex-row gap-2 xl:gap-0 items-stretch lg:flex-1 lg:min-h-0` (side-by-side only ≥1280). | FloorView L3219 | LAYOUT |
| G-006 | Board pane = its own vertical scroller | `data-testid="turns-board-scroll"`; `flex-1 min-w-0 min-h-0 w-full overflow-y-auto overflow-x-hidden muse-scroll-y pr-1 space-y-1.5`. 4px right padding leaves room for the scrollbar. | Brief §3A.2, §8.3; FloorView L3220–3223 | LAYOUT |
| G-007 | Board pane never scrolls sideways as a whole | `overflow-x-hidden` on the pane; horizontal overflow is handled per tech row only. | FloorView L3222 | LAYOUT |
| G-008 | Sidebar pane = its own vertical scroller | `data-testid="sidebar-queue-scroll"`; `w-full xl:w-auto shrink-0 min-h-0 overflow-y-auto overflow-x-hidden muse-scroll-y pr-1 space-y-2`. | Brief §3A.3, §8.3; FloorView L3402–3406; Shot 03 (sidebar scrolled, board not) | LAYOUT |
| G-009 | Each tech's turn lane scrolls horizontally by itself | Lane: `flex-1 min-w-0 pl-0.5 pr-2 py-1.5 flex flex-nowrap gap-1.5 items-center overflow-x-auto muse-scroll-x`. A busy tech never widens other rows or pushes the sidebar. | Brief §3A.4; FloorView L3352; Shot 01 (Annie's 7th card clipped at lane edge) | LAYOUT |
| G-010 | Scrolling one pane must not move the other or the header | Board scroll leaves header + sidebar still; sidebar scroll leaves header + board still ("zero-shift"). | Brief §3A; Shot 03 | LAYOUT |
| G-011 | Vertical scrollbar style `.muse-scroll-y` | `scrollbar-width: thin; scrollbar-color: rgba(120,113,108,.36) transparent`; WebKit: width 6px, transparent track, thumb `rgba(120,113,108,.34)` radius 9999px, thumb hover `rgba(120,113,108,.54)`. | Brief §8.1; index.css L412–432 | LOOK |
| G-012 | Horizontal scrollbar style `.muse-scroll-x` | `scrollbar-width: thin; scrollbar-color: rgba(120,113,108,.28) transparent`; WebKit: height 5px, transparent track, thumb `rgba(120,113,108,.26)` radius 9999px, hover `.45`. | Brief §8.1; index.css L390–410 | LOOK |
| G-013 | Gap between tech rows | 6px (`space-y-1.5`). | Brief §3C; FloorView L3222 | LAYOUT |
| G-014 | Gap between sidebar sections | 8px (`space-y-2`). | FloorView L3405 | LAYOUT |
| G-015 | Gap between board and sidebar | ≥1280: exactly the 8px-wide resize-handle column (`xl:gap-0` + `w-2` separator). <1280: 8px vertical gap (`gap-2`), sidebar below board. | FloorView L3219, L3396 | LAYOUT |
| G-016 | Content gutter is narrower than the header's | Header wrapper `px-4 lg:px-6` (24px) vs Floor content `lg:px-4` (16px): toolbar/strip/board extend 8px wider than the header bubble on each side. | TopNav L2086; FloorView L2916; Shot 01 (header x≈24–1416, content x≈16–1424) | LAYOUT |
| G-017 | Page backdrop | `.muse-ambient-bg`: `background-color: var(--canvas)` (#ebe3d9) + `--backdrop-image` (4 radial gradients) with `background-attachment: fixed`. | Brief §1; index.css L303–308 | LOOK |
| G-018 | Row density at 1440×900, Standard size (derived) | Row ≈ 84px tall (70 card + 2×6 lane padding + 2 border), pitch ≈ 90px → 8 tech rows in view (the 8th partly cut), the other 3 seed techs need board scroll. | Shot 01 (row tops at y≈186, 276, 366, 456, 546, 636, 726, 816) | LAYOUT |
| G-019 | Stacking order | Header `z-40`; Display / ⋯ / Assign popovers, modals and toast `z-50`. | TopNav L2086; FloorView L2975, L3087, L4154, L4187 | LAYOUT |
| G-020 | Toast used for every action confirmation | `fixed bottom-5 right-5 z-50 bg-zinc-900/92 backdrop-blur-md text-white text-sm font-medium px-4 py-2.5 rounded-xl border border-white/25 shadow-2xl`; `role="status" aria-live="polite"`; auto-dismiss after 3200ms; one at a time. | App.tsx L1081–1085, L1804–1812 | BEHAVIOUR |

## 2. Sub-toolbar

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-021 | Toolbar container | `shrink-0 flex flex-wrap items-center justify-between gap-2` — one row at 1440; wraps to two lines when narrow. | FloorView L2923; Shot 01 | LAYOUT |
| G-022 | Left cluster contents and order | `flex flex-wrap items-center gap-2`: (1) sub-tab segmented control, (2) date navigator. | FloorView L2924–2954; Shot 01 | LAYOUT |
| G-023 | Right cluster contents and order | `flex flex-wrap items-center gap-2`: Display ▾ → ⋯ → Before / After → Quick Sale (right-most). | FloorView L2956–3129; Shot 01 | LAYOUT |
| G-024 | Sub-tab segmented control shell | `glass-tray inline-flex items-center gap-1 p-1 rounded-xl`; `role="tablist"`, `aria-label="Floor workspace views"`. Tabs: "Turns", "Floor Plan", "Queue". | Controls L1885–1928; FloorView L2926–2940 | LOOK |
| G-025 | Sub-tab button geometry | `inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-sm whitespace-nowrap shrink-0 transition-all duration-150`; `role="tab"`, `aria-selected`. | Controls L1900–1911 | LOOK |
| G-026 | Selected sub-tab | bg `--glass-tray-active-bg` (rgba(255,253,250,.95)), text `--text-primary`, weight 600, shadow `0 2px 8px rgba(15,23,42,.10), inset 0 1px 0 rgba(255,255,255,.4)`. | Controls L1907–1908; Shot 01 | LOOK |
| G-027 | Unselected sub-tab | text `--text-muted`, weight 500; hover → `--text-primary` + bg `--glass-btn-sec-bg`. | Controls L1909 | LOOK |
| G-028 | Sub-tab icons | 16px lucide icons before label: `List` (Turns), `LayoutGrid` (Floor Plan), `Users` (Queue). | FloorView L2931–2937; Shot 01 | LOOK |
| G-029 | Count badge on the Queue sub-tab | `ml-0.5 px-1.5 py-0.5 rounded-md text-xs tabular-nums`; unselected: `bg-white/25` + `--text-secondary`; selected: `bg-black/8` + `--text-primary`. Shows "5" in the shots. Turns and Floor Plan have no badge. | Controls L1914–1922; Shots 01–03 | LOOK |
| G-030 | What the Queue badge counts | `waitingGuests.length + inServiceGuests.length` (3 + 2 = 5). Excludes done, awaiting-price and paid guests. Counts guests, not services. | FloorView L2936 | DATA |
| G-031 | Date navigator group | `hidden sm:flex items-center gap-1` (hidden below 640px): ‹ button, date label, › button. | FloorView L2943–2953; Shot 01 | LAYOUT |
| G-032 | Prev / Next day buttons | Secondary icon buttons 36×36 (`h-9 w-9`, `rounded-xl`), `ChevronLeft` / `ChevronRight` 16px; `aria-label` "Previous day" / "Next day". | FloorView L2944–2952 | LOOK |
| G-033 | Date label | Non-interactive `div`: `glass-btn-secondary h-9 px-3 inline-flex items-center rounded-xl text-sm font-medium tabular-nums`; text format "Today · Mon, Dec 7". | FloorView L2947–2949; Shot 01 | LOOK |
| G-034 | Day navigation on the Turns board is implied but inert | Prev/Next have no `onClick`; label is a hard-coded string. Whether the board can show another day (and what is editable there) is undefined. | FloorView L2944–2952 | BEHAVIOUR |
| G-035 | "Display" button | Secondary `md` button (`h-10 px-3.5 text-sm font-medium rounded-xl gap-2`): `SlidersHorizontal` 16px + "Display" + `ChevronDown` 14px in `--text-muted`; `aria-expanded`. Rendered only on the Turns sub-tab. No visual pressed state while open. | Brief §3H; FloorView L2957–2972; Shots 01, 02 | LOOK |
| G-036 | "⋯" overflow button | Secondary icon button 36×36, `MoreHorizontal` 16px, `aria-label="Export turns and more options"`, `aria-expanded`. Sits immediately right of Display; Turns sub-tab only. | Brief §3H; FloorView L3072–3084; Shot 01 | LOOK |
| G-037 | "Before / After" button | Secondary `md`, `Columns2` 16px + "Before / After". Opens the comparison page. | Brief §3H; FloorView L3119–3124; Shots 01, 04 | MOCKUP-ONLY |
| G-038 | "Quick Sale" button placement | Secondary `md`, text only (no icon), last item on the right; shown on all three Floor sub-tabs (not gated to Turns). | FloorView L3126–3128; Shot 01 | LAYOUT |
| G-039 | Control heights are not uniform | Segmented control ≈ 42px (32px tabs + 2×4px padding + border); date controls 36px; Display / Before-After / Quick Sale 40px; ⋯ 36px. All vertically centred. | Controls L1846–1849, L1895, L1906; FloorView L2944–2947; Shot 01 | LOOK |
| G-040 | `.glass-tray` skin (segmented control, size selector) | bg `--glass-tray-bg` (rgba(41,27,18,.06)), `backdrop-filter: blur(12px)`, 1px border `--glass-tray-border` (rgba(255,255,255,.55)), `box-shadow: inset 0 1px 2px rgba(15,23,42,.06)`. | index.css L336–342 | LOOK |
| G-041 | Shared secondary-button skin | `.glass-btn-secondary`: bg `--glass-btn-sec-bg`, `backdrop-filter: blur(10px)`, 1px border `--glass-btn-sec-border`, shadow `0 2px 6px -1px rgba(15,23,42,.08), inset 0 1px 0 rgba(255,255,255,.35)`; hover bg `--glass-btn-sec-hover`; `active:translate-y-px`; focus-visible 2px outline `--brand`, offset 2px. | Controls L1832–1865; index.css L375–388 | LOOK |
| G-042 | Controls consolidated out of the toolbar | Card info, Totals, Hide off/on-break techs, Next-up strip toggle, text size and ring legend move into Display; CSV/PDF move into ⋯. No standalone buttons for these remain. | Brief §3H; Shot 04 (Before vs After) | LAYOUT |
| G-043 | No check-in / new-entry button in this toolbar | The only entry point for a new guest is the header's "+ Check In" (plus the per-row Assign / Skip slot). | FloorView L2956–3129; Shot 01 | LAYOUT |
| G-044 | Opening one menu closes the other | Display `onClick` sets the ⋯ menu closed and vice-versa; both close on any outside `mousedown`. No Escape-key handling. | FloorView L2534–2550, L2964–2967, L3078–3081 | BEHAVIOUR |

## 3. Next Up strip

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-045 | KPI banners above the board are removed | No "Up Next in Rotation", "Open Chairs 32 of 34" or "Floor Sales Today" cards; the strip is the only thing between toolbar and board. | Brief §3B | LAYOUT |
| G-046 | Strip container | `glass-panel shrink-0 rounded-2xl px-3 py-1.5 flex items-center gap-2.5 overflow-hidden` (≈50px tall incl. border). Pinned (does not scroll with the board). | Brief §3B; FloorView L3134; Shot 01 | LAYOUT |
| G-047 | Strip label block | `flex items-center gap-1.5 shrink-0 pr-2 border-r border-[var(--divider)]`: `CalendarClock` icon 14px coloured `--status-indigo-text` + "Next Up" (`text-xs font-bold`, `--text-primary`, no wrap). | FloorView L3135–3143; Shot 01 | LOOK |
| G-048 | Chip scroller | `flex-1 min-w-0 flex items-center gap-2 overflow-x-auto muse-scroll-x pb-0.5` — single row, never wraps, scrolls sideways when chips overflow. | Brief §3B; FloorView L3145 | LAYOUT |
| G-049 | Chip size and skin | `<button>`: `glass-card-inner w-[248px] h-[34px] shrink-0 rounded-xl px-2.5 flex items-center justify-between gap-2 text-xs text-left transition-all`. All chips identical size. | Brief §3B; FloorView L3150–3162; Shot 01 | LOOK |
| G-050 | `.glass-card-inner` skin (chips) | bg `--glass-card-bg` (rgba(255,252,248,.68)), `backdrop-filter: blur(12px) saturate(130%)`, 1px border `--glass-card-border` (rgba(255,255,255,.84)), shadow `0 2px 8px -2px rgba(15,23,42,.06), inset 0 1px 0 rgba(255,255,255,.25)`. | index.css L326–334 | LOOK |
| G-051 | Chip hover | bg → `--glass-btn-sec-hover`, border → `--brand-tint-border`. | FloorView L3161 | LOOK |
| G-052 | Chip left content | `min-w-0 flex items-center gap-1.5 truncate`: time (`font-bold`, tabular, `shrink-0`, e.g. "6:15 PM") · guest name (`font-semibold truncate`) · "· {tech}" (`text-[11px]`, `--text-muted`, `truncate`). | Brief §3B; FloorView L3163–3173; Shot 01 | LOOK |
| G-053 | "Late" tag | `px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 shrink-0 leading-none`; bg `--status-danger-bg` (rgba(239,68,68,.12)), text `--status-danger-text` (#b91c1c), no border; `Clock` icon 10px + label e.g. "Late · 12m" (falls back to "Late"). | Brief §3B; FloorView L3175–3185; Shot 01 (pixels #B91C1C on #FDE4E1) | LOOK |
| G-054 | "Soon" tag | Same shape + 1px border; bg `--status-indigo-bg`, text `--status-indigo-text` (#4338ca), border `--status-indigo-border`; `Clock` 10px + e.g. "Soon · 8m" (falls back to "Soon"). | Brief §3B; FloorView L3186–3197; Shot 01 | LOOK |
| G-055 | Default tag = service code | When neither late nor soon: indigo bordered chip (`font-semibold`) showing the appointment's service code, e.g. "WPed". | Brief §3B; FloorView L3198–3208; Shot 01 | LOOK |
| G-056 | No "Check In" button inside a chip | The whole chip is the click target. | Brief §3B; FloorView L3150 | LAYOUT |
| G-057 | Tapping a chip opens Check-In pre-filled | Calls `onOpenCheckIn({clientName, techId, apptId})` → Check-In modal with guest name filled, the appointment's tech selected, "Appointment arrival" ticked; service is NOT pre-filled (defaults to first service) and station defaults to first open. | Brief §3B; FloorView L3154–3160; CheckInModal L4399–4409 | BEHAVIOUR |
| G-058 | Chip tooltip | `title="Click to check in {guest} with {tech}"`. | FloorView L3153 | LOOK |
| G-059 | Which appointments appear | `status === 'booked'` only, sorted by start time ascending. No time window, no cap on count. | FloorView L2603–2605 | DATA |
| G-060 | Chip disappears after check-in | Submitting Check-In from a chip sets that appointment to `checked_in`, removing it from the strip. | App.tsx L1119–1123 | BEHAVIOUR |
| G-061 | Late/soon classification and minutes | Supplied as pre-computed fields `urgency: 'late' / 'soon'` and `urgencyLabel` ("Late · 12m", "Soon · 8m"). The thresholds (how many minutes counts as "soon", when "late" starts) are not defined anywhere. | Types L551–552; seedData L10798–10799 | DATA |
| G-062 | Strip is hidden when empty | Rendered only if Turns view AND "Upcoming Next up strip" toggle is on AND at least one booked appointment exists. No empty-state text; the board simply moves up. | FloorView L3133 | LAYOUT |
| G-063 | Time format | 12-hour with AM/PM, no leading zero ("6:15 PM", "7:00 PM"). | seedData L10798–10800; Shot 01 | LOOK |
| G-064 | Strip in the shots | Three chips, left-aligned, rest of the strip empty: "6:15 PM Maya Lin · Lyn [Late · 12m]", "6:35 PM Hannah Park · Lee [Soon · 8m]", "7:00 PM Camille Ortega · Zoey [WPed]". | Shot 01 | MOCKUP-ONLY |

## 4. Technician cell

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-065 | One glass row per technician | Each tech = `glass-panel rounded-2xl overflow-hidden transition-all`; no table, no shared column dividers. | Brief §3C; FloorView L3229–3231; Shot 01 | LOOK |
| G-066 | `.glass-panel` skin | bg `--glass-panel-bg` (rgba(255,251,246,.75)), `backdrop-filter: blur(22px) saturate(145%)`, 1px border `--glass-panel-border` (rgba(255,255,255,.88)), shadow `--glass-panel-shadow` (`0 8px 28px -6px rgba(41,27,18,.08), 0 1px 2px rgba(41,27,18,.04), inset 0 1px 0 rgba(255,255,255,.95)`). | Brief §1; index.css L310–316 | LOOK |
| G-067 | Row inner structure | `flex items-stretch`: tech cell (fixed width) → 4px resize seam → turn lane (`flex-1`). | FloorView L3242–3352 | LAYOUT |
| G-068 | Next-up row highlight | Row gets a flat teal wash: `background-image: linear-gradient(90deg, var(--turn-next-row-bg), var(--turn-next-row-bg))` (rgba(13,148,136,.085)) over the glass bg, and `border-color: var(--turn-next-accent)` (#0f766e). The whole row, including the lane, is tinted. | Brief §3D; FloorView L3232–3240; Shot 01 (Lee) | LOOK |
| G-069 | Only one tech is "Next" at a time | `isNextUp = tech.id === nextUpTechId` (single id). | FloorView L3226; App.tsx L1087 | DATA |
| G-070 | Next-up selection rule | Eligible = active AND status `available` or `in_service`. If any are `available`, pick among those only; otherwise among in-service. Sort by fewest regular turns, tie-break by lowest dollar total, then roster order. On-break and off techs never qualify. | Brief §8.2; turnsLogic L780–802 | DATA |
| G-071 | Row order = roster order, not rotation order | Rows render in the technicians array order; the Next tech is highlighted in place, not moved to the top. | FloorView L3224; Shot 01 (Lee is 3rd) | DATA |
| G-072 | Which techs are listed | Default: all `active` techs (including Off and On Break). Inactive techs never shown. | FloorView L2588–2592 | DATA |
| G-073 | Tech cell box | `style={{width: techColWidth}}` (default 160px); `shrink-0 pl-2.5 pr-0.5 py-1.5 flex items-center justify-between gap-1` (10px left, 2px right, 6px top/bottom). | Brief §3C; FloorView L3244–3247 | LAYOUT |
| G-074 | Avatar | `w-7 h-7` (28px) circle, `bg-zinc-900` (neutral black) for every tech, white initials `text-[11px] font-bold`, centred, `shadow-xs`. | Brief §3C; FloorView L3250–3256; Shot 01 | LOOK |
| G-075 | Avatar shows initials only | `tech.initials` (1–2 letters: C, A, L, T, Ly, Z, SH, E, CM, KT, MN). No photo support; the per-tech `avatarColor` field exists in the data but is unused. | FloorView L3255; seedData L10257–10535 | DATA |
| G-076 | Status ring geometry | `ring-[2.5px]` + `ring-offset-2` with offset colour `--turn-active-bg` (rgba(255,253,250,.96)) → 2px light gap then 2.5px coloured ring; total ≈ 37px diameter. | FloorView L2448–2453 | LOOK |
| G-077 | Ring colour — Available | `ring-emerald-500` (#10b981). | Brief §3D; FloorView L2449 | LOOK |
| G-078 | Ring colour — In Service | `ring-rose-600` (#e11d48). | Brief §3D; FloorView L2450 | LOOK |
| G-079 | Ring colour — On Break | `ring-amber-500` (#f59e0b). Amber is reserved for On Break within the tech group. | Brief §3D; FloorView L2451 | LOOK |
| G-080 | Ring colour — Off | `ring-zinc-400` (#a1a1aa). | Brief §3D; FloorView L2452 | LOOK |
| G-081 | Next does not change the ring | The Next tech keeps its status ring (emerald when available); "Next" is shown by the badge + row tint only. | FloorView L3253; Shot 01 | LOOK |
| G-082 | Avatar tooltip / accessible name | `title="{name} · {status}"`, `aria-label="{name}, {status}"`. | FloorView L3251–3252 | LOOK |
| G-083 | Top block alignment | `flex items-end gap-2 min-w-0`: avatar left; right a column (`min-w-0 flex-1 flex flex-col justify-center`) with [Next badge] / status text / dollar total. `items-end` pins the avatar to the bottom of that block. | Brief §3C; FloorView L3249–3281 | LAYOUT |
| G-084 | "↑ Next" badge | Only on the next-up tech, above the status text: `inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded text-[9px] font-bold shadow-xs w-fit mb-0.5 leading-tight`; bg `--turn-next-badge-bg` (#0f766e), text `--turn-next-badge-text` (#fff); `ArrowUp` icon 10px, stroke 2.75, then "Next". No star. | Brief §3C, §3D; FloorView L3259–3269; Shot 01 (pixel #0F766E) | LOOK |
| G-085 | Status text | `text-[10.5px] font-bold truncate leading-tight`; copy: "Available", "In Service", "On Break", "Off". | Brief §3C; FloorView L2455–2460, L3270–3275 | LOOK |
| G-086 | Status text colours | Available `--tech-avail-text` #047857 · In Service `--tech-service-text` #be123c · On Break `--tech-break-text` #b45309 · Off `--tech-off-text` #71717a. | Brief §3D; FloorView L2462–2467; index.css L210–213 | LOOK |
| G-087 | Tech status is a 4-value field | `available / in_service / on_break / off`, supplied per tech — not derived from that tech's cards in the reference. | Types L455; seedData | DATA |
| G-088 | Dollar total | Under the status text: `text-[11px] font-semibold tabular-nums leading-tight mt-0.5`, `--text-secondary`; whole dollars, no cents ("$263"). Shown only when "Tech dollar totals" is on. | Brief §3C; FloorView L3276–3280; Shot 01 | LOOK |
| G-089 | What the dollar total sums | Sum of `price` over ALL of the tech's cards — paid, done, in service and still-waiting alike; awaiting-price cards add 0. | turnsLogic L759 | DATA |
| G-090 | Full name under the avatar | `mt-1.5 text-[13px] font-bold truncate leading-tight`, `--text-primary`, left-aligned, spans the cell width minus the counters column. | Brief §3C; FloorView L3284–3286; Shot 01 | LOOK |
| G-091 | Uniform avatar-to-name gap | Exactly 6px (`mt-1.5`) below the avatar on every row, including the Next row with its extra badge line. | Brief §3C, §9 (shot 01 note); Shot 01 | LAYOUT |
| G-092 | Tech cell is not interactive | No click/tap on avatar, name, status or total (no status change, no tech menu, no drag handle). | FloorView L3244–3336 | BEHAVIOUR |
| G-093 | Resize seam look | Between tech cell and lane: `w-1` (4px) `shrink-0 cursor-col-resize` strip; centred hairline `w-[1.5px] h-7 rounded-full bg-[var(--divider)] opacity-45`; on hover hairline → `h-10`, opacity 100, colour `--brand`. | Brief §3C; FloorView L3339–3349 | LOOK |
| G-094 | Resize seam semantics | `role="separator" aria-orientation="vertical" aria-label="Resize technician column"`, `title="Drag to resize technician column (double-click to reset)"`. | FloorView L3340–3343 | LOOK |
| G-095 | Drag to resize the tech column | Pointer drag: width = clamp(start + Δx, 138, 260) px. `user-select: none` on `<body>` while dragging. | Brief §3C, §8.3; FloorView L2552–2568 | BEHAVIOUR |
| G-096 | Double-click resets tech column | Back to 160px. | Brief §3C, §8.3; FloorView L3345 | BEHAVIOUR |
| G-097 | One width for all rows | A single `techColWidth` state drives every row; dragging any row's seam resizes all. | FloorView L2510, L3245 | BEHAVIOUR |
| G-098 | Tech column width is not remembered | Plain component state: resets to 160 on reload and whenever the Floor view unmounts (e.g. switching main tab). | FloorView L2510 | BEHAVIOUR |

## 5. Turn counters

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-099 | Counters column | Right side of the tech cell: `w-[40px] shrink-0 tabular-nums flex flex-col items-end gap-0.5`; vertically centred in the cell. | Brief §3C; FloorView L3290; Shot 01 | LAYOUT |
| G-100 | Top line layout | `flex items-center justify-end gap-0.5`: regular-turn badge + fixed 15px "?" slot. | FloorView L3291–3317 | LAYOUT |
| G-101 | Regular-turn badge | `w-[22px] text-center py-0.5 rounded text-xs font-bold leading-none`; bg `--glass-tray-bg` (rgba(41,27,18,.06)), text `--text-primary`; text `{n}t` (e.g. "6t"); `title="Regular turns"`. | Brief §3C; FloorView L3292–3301; Shot 01 | LOOK |
| G-102 | Regular-turn count definition | Number of the tech's cards that are neither bonus nor wax — regardless of state (waiting, in service, done, awaiting price, paid) and including skipped-turn slots. | turnsLogic L756; App.tsx L1297–1311 | DATA |
| G-103 | Reserved "?" slot | Always-present `w-[15px] h-[15px]` box right of the badge so the badge never shifts sideways. | Brief §3C; FloorView L3302 | LAYOUT |
| G-104 | "?" marker | Shown in the slot when the tech has any unpriced turn: `w-[15px] h-[15px] rounded text-[10px] font-bold border leading-none`; bg `--status-violet-bg`, text `--status-violet-text` (#6d28d9), border `--status-violet-border`; `title="Contains turn awaiting price"`. | Brief §3C; FloorView L3303–3315; Shot 01 (Annie) | LOOK |
| G-105 | "Has unpriced" definition | Any non-skipped card with `price <= 0` OR status `awaiting_price`. | turnsLogic L760–762 | DATA |
| G-106 | Bottom line layout | `flex items-center justify-end gap-0.5 text-[10px] font-bold leading-none h-[12px]`: bonus slot then wax slot; line height is reserved even when both are empty. | Brief §3C; FloorView L3319 | LAYOUT |
| G-107 | Bonus-turn slot | `w-[20px] text-right`, colour `--status-teal-text` (#0f766e); text `+{n}b` when n > 0, otherwise empty; `title="{n} bonus turns"`. | Brief §3C; FloorView L3320–3326; Shot 01 ("+1b") | LOOK |
| G-108 | Bonus count definition | Cards flagged bonus + a per-tech manual extra `tech.bonusTurns` (e.g. Zoey and Sarah H show "+1b" with no bonus card in their row). | turnsLogic L757; seedData L10440, L10474 | DATA |
| G-109 | Wax-turn slot | `w-[17px] text-right`, colour `--status-wax-text` (#9d174d); text `{n}w` when n > 0, otherwise empty; `title="{n} wax turns"`. | Brief §3C; FloorView L3327–3333; Shot 01 ("1w") | LOOK |
| G-110 | Wax count definition | Cards flagged wax + optional per-tech `tech.waxTurns`. Wax and bonus are counted separately from regular turns and do not affect Next-up order. | Brief §3C; turnsLogic L758, L789–799 | DATA |
| G-111 | Which service is bonus / wax | Wax = service code "W" or name containing "wax". Bonus = not wax AND (service marked always-bonus, or price ≤ threshold) when bonus turns are enabled. | App.tsx L1116–1117; turnsLogic L766–774 | DATA |
| G-112 | Counting logic kept in pure, shared functions | Brief asks for one summary function returning `fullTurns`, `bonusTurns`, `waxTurns`, `totalRevenue`, `hasUnpriced` and one next-up function, unit-tested and shared by Floor, Sales and Check-In. | Brief §8.2; turnsLogic L749–802 | DATA |
| G-113 | Half turns / "count when assigned" are not represented | The counters only do whole numbers and count a card the moment it exists; the `halfTurns` and `countWhenAssigned` settings exist in the reference but the board logic never reads them. | turnsLogic L749–764; Types L661–668 | DATA |

## 6. Turn card (per state)

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-114 | Card size — Standard (default) | 134×70px; name `text-xs` (12px), detail line 11px, footer 10px. | Brief §3E; FloorView L2608–2613 | LAYOUT |
| G-115 | Card size — Compact | 122×64px; name 11px, detail 10px, footer 10px. | Brief §3E; FloorView L2610 | LAYOUT |
| G-116 | Card size — Large | 148×80px; name 13px, detail 12px, footer 11px. | Brief §3E; FloorView L2612 | LAYOUT |
| G-117 | Every tile in a lane is the same size | Turn cards, the Assign / Skip slot and skipped-turn slots all use the same `tileSpec.box`. | Brief §3E; FloorView L2607, L2620, L2721, L3372 | LAYOUT |
| G-118 | Card frame | `shrink-0 overflow-hidden rounded-xl border px-2 py-1.5 flex flex-col justify-between transition-all duration-150`; `shadow-xs` on every state except Paid. | FloorView L2721–2726 | LOOK |
| G-119 | Full-fill rule | The entire card is filled with its state colour (bg + border + text), not just a dot or stripe. | Brief §3D | LOOK |
| G-120 | Card top row layout | `flex items-start justify-between gap-1 min-w-0`: left text column (`min-w-0 flex-1`) + one top-right badge. | FloorView L2728–2824 | LAYOUT |
| G-121 | Name line | `flex items-center gap-1 min-w-0`: [link chip] [party badge] guest name (`font-semibold truncate leading-tight`). | FloorView L2730–2757 | LOOK |
| G-122 | Detail line | `font-medium mt-0.5 tabular-nums truncate leading-tight`: `{service name} · {station} · {price}` e.g. "WPedi · P1 · $56"; price in whole dollars; shows "Price?" instead of a price when unpriced. Uses the service NAME (WPedi, WMani Gel, Full Set, Kid Pedi, Nail Art), not the short code. | FloorView L2758–2764; Shot 01 | LOOK |
| G-123 | Top-right badge precedence | Exactly one of, in this order: "?" (awaiting price) → "Wax" → "Bonus" → turn number. So bonus/wax cards never show a turn number. | FloorView L2767–2823; Shot 01 | LOOK |
| G-124 | Turn-number badge shape | `px-1.5 py-0.5 rounded text-[10px] font-bold tabular-nums leading-none`. | FloorView L2806–2822 | LOOK |
| G-125 | Turn-number badge colour by state | In Service: bg #047857 / white · Done: bg #1d4ed8 / white · Waiting: bg #b45309 / white · Paid: bg `--glass-tray-bg` / `--text-muted`. (Hard-coded hexes, not tokens.) | FloorView L2808–2819; Shot 01 (pixels confirmed) | LOOK |
| G-126 | Turn number value | `turn.turnNumber` stored on the card (new cards get regular-turn count + 1; bonus/wax cards get the current count without incrementing). | App.tsx L1153–1166 | DATA |
| G-127 | Footer row | Only when "Card info & action buttons" is on: `pt-1 border-t flex items-center justify-between gap-1 tabular-nums leading-none`; divider `rgba(15,23,42,.10)` (Paid: `--divider`); text in the state's sub colour (Paid: `--text-muted`). | FloorView L2826–2833 | LOOK |
| G-128 | Footer-left timer | For every non-waiting state: `{durationMins}m · ~{estimatedMins}m` e.g. "48m · ~64m" (elapsed or actual minutes, then expected minutes with "~"); `truncate`. | FloorView L2834–2840; Shot 01 | LOOK |
| G-129 | Timer data | Each card needs minutes-so-far (or final minutes once finished) and an expected duration for that service. Values are static numbers in the reference; no ticking clock is implemented. | Types L465–466; seedData | DATA |
| G-130 | Station shown on every card | Each card prints a station code — including cards still WAITING ("Fill · M4 · $46", "WPedi · P8 · $33"), so a station is assumed to be known before service starts. | FloorView L2762; seedData L10329, L10417; Shot 01 | DATA |
| G-131 | Price shown from the start | Waiting and in-service cards already print a dollar price (menu price) before the service is finished; "Price?" appears only when the price is 0 / awaiting. | FloorView L2763; Shot 01 | DATA |
| G-132 | Per-card flags the card needs | `isAppt` (appointment), `isBonus`, `isWax`, `requestedTech` (guest asked for THIS tech), plus link and party fields. | Types L469–479 | DATA |
| G-133 | No over-time emphasis | A card over its estimate (e.g. "85m · ~73m", "93m · ~73m") looks the same as one under it. | FloorView L2834–2840; Shot 01 (Lee row) | LOOK |
| G-134 | Card body is not clickable | No handler on the card itself; only the footer button acts. No card menu, no drag, no reassign, no edit. | FloorView L2711–2726 | BEHAVIOUR |
| G-135 | Card order in a lane | Array order of the tech's cards, left→right; the reference does not sort. | FloorView L3353 | DATA |
| G-136 | PAID — fill | bg `--turn-paid-bg` (rgba(28,25,23,.055)), border `--turn-paid-border` (rgba(28,25,23,.09)); card text `--text-muted`, name `--text-secondary`; no shadow. | Brief §3D; FloorView L2689–2692, L2724, L2751–2753 | LOOK |
| G-137 | PAID — footer right | `✓ Paid`: `Check` icon 10px + "Paid", `--text-muted`, `inline-flex items-center gap-0.5`. | FloorView L2894–2898; Shot 01 | LOOK |
| G-138 | PAID appointment — footer right | "Appt" chip replaces "✓ Paid": `px-1 py-0.5 rounded font-semibold border leading-none opacity-75`; indigo tokens (`--status-indigo-bg/text/border`). | Brief §3D; FloorView L2883–2893; Shot 01 | LOOK |
| G-139 | WAITING — fill | bg `--turn-wait-bg` (rgba(254,243,199,.90)), border `--turn-wait-border` (rgba(217,119,6,.44)), text `--turn-wait-text` (#78350f), sub text `--turn-wait-sub` (#92400e). | Brief §3D; FloorView L2683–2688, L2707–2708 | LOOK |
| G-140 | WAITING — footer left | "Req · Waiting" when the guest requested this tech (`requestedTech`), otherwise "Waiting". No wait-minutes shown on the card. | Brief §3D; FloorView L2835–2838; Shot 01 | LOOK |
| G-141 | WAITING — footer right | Non-interactive "Queue" chip: `px-1 py-0.5 rounded font-semibold leading-none`, bg `rgba(255,255,255,.68)`, text `--turn-wait-text`, no border. | Brief §3D; FloorView L2873–2882; Shot 01 | LOOK |
| G-142 | WAITING cards live in the tech's lane | A waiting guest already assigned to a tech appears as an amber card in that tech's row (and counts as a turn) while also listed in the sidebar Waiting Queue. | seedData L10323–10340, L10411–10428; Shot 01 | DATA |
| G-143 | IN SERVICE — fill | bg `--turn-service-bg` (rgba(209,250,229,.88)), border `--turn-service-border` (rgba(5,150,105,.44)), text `--turn-service-text` (#064e3b), sub `--turn-service-sub` (#065f46). | Brief §3D; FloorView L2677–2682 | LOOK |
| G-144 | IN SERVICE — footer | Left: timer. Right: "Finish & Pay" button — `px-1.5 py-0.5 rounded font-semibold border leading-none hover:opacity-90`, bg `rgba(255,255,255,.82)`, text `--turn-service-text`, border `--turn-service-border`. | Brief §3D; FloorView L2858–2872; Shot 01 (Thach) | LOOK |
| G-145 | DONE (priced, unpaid) — fill | bg `--turn-done-bg` (rgba(219,234,254,.92)), border `--turn-done-border` (rgba(37,99,235,.42)), text `--turn-done-text` (#1e3a8a), sub `--turn-done-sub` (#1d4ed8). | Brief §3D; FloorView L2671–2676 | LOOK |
| G-146 | DONE — footer | Left: timer. Right: "Finish & Pay" button, same shape, text `--turn-done-text`, border `--turn-done-border`. | Brief §3D; FloorView L2858–2872; Shot 01 (Cindy, Zoey) | LOOK |
| G-147 | DONE · AWAITING PRICE — fill | bg `--turn-await-bg` (rgba(237,233,254,.92)), border `--turn-await-border` (rgba(124,58,237,.44)), text `--turn-await-text` (#4c1d95), sub `--turn-await-sub` (#6d28d9). | Brief §3D; FloorView L2665–2670 | LOOK |
| G-148 | AWAITING PRICE — "?" badge | Top-right: `px-1.5 py-0.5 rounded text-[10px] font-bold border leading-none`, bg `rgba(255,255,255,.68)`, text `--turn-await-text`, border `--turn-await-border`; `title="Awaiting price"`. | Brief §3D; FloorView L2767–2778; Shot 01 | LOOK |
| G-149 | AWAITING PRICE — detail line | Price replaced by the literal "Price?" ("Fill · M5 · Price?"). | FloorView L2763; Shot 01 | LOOK |
| G-150 | AWAITING PRICE — footer | Left: timer. Right: "Set Price" button — bg `rgba(255,255,255,.78)`, text `--turn-await-text`, border `--turn-await-border`. No Finish & Pay until priced. | Brief §3D; FloorView L2842–2857; Shot 01 | LOOK |
| G-151 | "Awaiting price" trigger | `status === 'awaiting_price'` OR `price <= 0` — checked before every other state, so any $0 card renders violet whatever its status. | FloorView L2653 | DATA |
| G-152 | "Bonus" tag | Top-right: `px-1 py-0.5 rounded text-[10px] font-semibold border leading-none`; `--status-teal-bg/text/border`; 75% opacity on paid cards. | Brief §3D; FloorView L2792–2804; Shot 01 | LOOK |
| G-153 | "Wax" tag | Same shape; `--status-wax-bg/text/border`; 75% opacity on paid cards. | Brief §3D; FloorView L2779–2791; Shot 01 | LOOK |
| G-154 | "Appt" tag only exists on paid cards | The Appt chip lives in the footer-right slot, which is occupied by the action button / Queue chip in every other state — an in-service or waiting appointment shows no Appt marker. | FloorView L2842–2899; Shot 01 | LOOK |
| G-155 | "Finish & Pay" action | Tap → opens the pay modal for that single card (see Behaviours list). Available directly from In Service (no separate "mark done" step). | FloorView L2859–2861; App.tsx L1227–1245 | BEHAVIOUR |
| G-156 | "Set Price" action | Tap → opens the Set Price modal for that card; input pre-set to 35. | FloorView L2843–2848 | BEHAVIOUR |
| G-157 | Set Price modal — frame | Overlay `fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/35 backdrop-blur-xs p-4`; dialog `glass-modal w-full max-w-sm (384px) rounded-2xl overflow-hidden`; `role="dialog" aria-modal aria-label="Set Service Price"`. | Brief §3D, §3G; FloorView L4185–4192 | LOOK |
| G-158 | Set Price modal — header | Violet "?" chip (`px-1.5 py-0.5 rounded-md text-xs font-bold border`, violet status tokens) + title "Set Service Price" (`text-sm font-bold`) + ghost ✕ button (`aria-label="Close price modal"`); `px-5 py-3.5`, bottom border `--divider`. | FloorView L4193–4217 | LOOK |
| G-159 | Set Price modal — context card | `glass-card-inner rounded-xl p-3 text-xs space-y-1`: guest name (semibold) and "{service} · {tech} @ {station}" (`--text-muted`). | FloorView L4229–4237 | LOOK |
| G-160 | Set Price modal — input | Label "Final Service Price ($)"; number input `min=1 step=0.01 required autoFocus`, `h-10 px-3 text-sm font-bold tabular-nums rounded-xl`, bg `--input-bg`, border `--input-border`, focus border `--brand`. | FloorView L4239–4256 | LOOK |
| G-161 | Set Price modal — quick amounts | Four preset chips "$25", "$35", "$50", "$65" (`px-2.5 py-1 rounded-lg text-xs font-semibold tabular-nums glass-btn-secondary`) that fill the input. Fixed list, not per service. | FloorView L4257–4268 | MOCKUP-ONLY |
| G-162 | Set Price modal — buttons | "Cancel" (secondary) and "Confirm Price & Unlock Pay" (primary), right-aligned. Submit ignored if value is not a number or ≤ 0. Overlay click and Esc do not close it. | FloorView L4219–4283 | BEHAVIOUR |
| G-163 | After a price is set | Card becomes Done (blue) with the price; the sidebar card's matching line is priced; sidebar card turns blue with "Pay" once no line is unpriced; toast "Price set to $X.XX — Finish & Pay unlocked". | Brief §3G; App.tsx L1247–1286 | BEHAVIOUR |

## 7. "+ Assign / Skip" slot & popover

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-164 | Slot position | One dashed slot at the END of each tech's lane, after the last card (scrolls with the lane). | Brief §3E; FloorView L3353–3380; Shot 01 | LAYOUT |
| G-165 | Slot shown for | Every listed tech whose status is not `off` — including On Break and In Service techs. Off techs get no slot. | FloorView L3355; Shot 01 (Sarah H has none, Emily has one) | BEHAVIOUR |
| G-166 | Slot look | Same box as cards; `rounded-xl border border-dashed border-[var(--input-border)] bg-[var(--empty-slot-bg)] text-[var(--text-muted)] flex flex-col items-center justify-center gap-1 px-2 text-center transition-all`. | Brief §3E; FloorView L3372 | LOOK |
| G-167 | Slot content | `Plus` icon 14px above the label "Assign / Skip" (`text-[11px] font-semibold leading-tight`; 11px at every card size). | FloorView L3374–3377; Shot 01 | LOOK |
| G-168 | Slot hover | bg `--brand-tint`, border `--brand`, text `--brand-text`. | FloorView L3372 | LOOK |
| G-169 | Slot accessible name | `aria-label="Assign guest or skip turn for {tech}"`. | FloorView L3371 | LOOK |
| G-170 | Tap opens a 2-item popover | Tap toggles the popover for that tech (second tap on the same slot closes it; tapping another tech's slot moves it). | Brief §3E; FloorView L3359–3370 | BEHAVIOUR |
| G-171 | Popover position | `position: fixed`, 176px wide (`w-44`); top = min(slot bottom + 6, viewport height − 100); left = min(slot left, viewport width − 180). Fixed so the lane's horizontal scroll cannot clip it; it does not follow if the board is scrolled afterwards. | FloorView L3360–3368, L4150–4155 | LAYOUT |
| G-172 | Popover skin | `glass-modal rounded-xl p-1.5 z-50` (bg `--glass-modal-bg`, blur 28px saturate 165%, border `--glass-modal-border`, shadow `0 24px 60px -12px rgba(15,23,42,.28), inset 0 1px 0 rgba(255,255,255,.35)`). | FloorView L4154; index.css L344–352 | LOOK |
| G-173 | Popover item 1 — "Assign Guest" | `w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2`, `--text-primary`, `Plus` 14px; hover bg `--glass-btn-sec-hover`. | Brief §3E; FloorView L4157–4168 | LOOK |
| G-174 | Popover item 2 — "Skip Turn" | Same shape, `--text-secondary`, `SkipForward` 14px. | Brief §3E; FloorView L4169–4180 | LOOK |
| G-175 | "Assign Guest" action | Closes popover, opens the Check-In modal with that tech pre-selected (`onOpenCheckIn({techId})`). | Brief §3E; FloorView L4159–4163 | BEHAVIOUR |
| G-176 | "Skip Turn" action | Closes popover and immediately inserts a skipped-turn slot for that tech — no confirmation, no reason, no undo. Toast: "Skipped turn for {tech} — rotation updated". | Brief §3E; FloorView L4171–4175; App.tsx L1288–1319 | BEHAVIOUR |
| G-177 | Popover dismissal | Closes on `mousedown` anywhere outside a slot or the popover. No Escape handling. | FloorView L2543–2546 | BEHAVIOUR |
| G-178 | Check-In modal opened by "Assign Guest" — frame and copy | `glass-modal w-full max-w-2xl (672px) rounded-2xl` centred on a `bg-zinc-900/35 backdrop-blur-xs` overlay; title "Check In Guest"; subtitle "Next-up rotation is pre-selected. Choose a service and seat or add to the waiting list."; ✕ top-right. | CheckInModal L4435–4455; Shot 07 | LOOK |
| G-179 | Check-In modal — fields | "Guest Name" (placeholder "e.g. Maya Lin", autofocus, required: "Enter the guest's name before checking in."), "Phone (optional)" (placeholder "(909) 555-0199"). Single guest only. | CheckInModal L4458–4491; Shot 07 | BEHAVIOUR |
| G-180 | Check-In modal — service picker | Header "Service" with the selected price right-aligned ("$33.00", plus " · Counts as Bonus Turn" when applicable); 3-column grid of one-line tiles (name left, "$price" right, "★" suffix on bonus services); exactly ONE service selectable. | CheckInModal L4494–4530; Shot 07 | BEHAVIOUR |
| G-181 | Check-In modal — technician picker | Header "Assign Technician" + text link "Leave in Waiting Queue"; 4-column grid of tiles (24px black initials circle, name, "{n}t" or "↑ Next Up"); lists active techs that are not Off; pre-selected = the passed tech, else the next-up tech. | CheckInModal L4533–4584; Shot 07 | BEHAVIOUR |
| G-182 | Check-In modal — station picker | Header "Station" + "{n} open chairs"; wrap of open-station chips (first 18 only), first open one pre-selected; hidden when "Leave in Waiting Queue" is chosen. | CheckInModal L4587–4613; Shot 07 ("31 open chairs", P2 selected) | BEHAVIOUR |
| G-183 | Check-In modal — footer | Checkbox "Appointment arrival"; "Cancel"; primary button "Seat & Start Turn" (tech chosen) or "Add to Waiting Queue" with clock icon (no tech). | CheckInModal L4615–4640; Shot 07 | BEHAVIOUR |
| G-184 | What "Seat & Start Turn" does | Appends an IN SERVICE (green) card to that tech, sets the tech to In Service, marks the station occupied, adds an in-service sidebar entry; toast "{guest} seated with {tech} @ {station}". Service starts immediately — there is no assigned-but-waiting result from this path. | App.tsx L1107–1225 | BEHAVIOUR |
| G-185 | What "Add to Waiting Queue" does | Adds a sidebar Waiting card with tech "Unassigned" and no station; no card appears on the board; toast "{guest} added to Waiting Queue". | App.tsx L1125–1147 | BEHAVIOUR |

## 8. Skipped-turn slot

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-186 | Where it appears | Appended as the last tile in the tech's lane (before the Assign / Skip slot) at the moment of skipping. | App.tsx L1292–1316; FloorView L3353 | LAYOUT |
| G-187 | Frame | Same box as cards; `overflow-hidden rounded-xl border border-dashed border-[var(--divider)] px-2 py-1.5 flex flex-col justify-between bg-[var(--empty-slot-bg)] text-[var(--text-muted)]`. | Brief §3E; FloorView L2616–2621 | LOOK |
| G-188 | Title and subtitle | "Turn Skipped" (card name size, `font-semibold truncate`) over "Passed rotation" (detail size, `mt-0.5`). | Brief §3E; FloorView L2624–2629 | LOOK |
| G-189 | Number badge | Top-right `px-1 py-0.5 rounded text-[10px] font-semibold tabular-nums`, bg `--glass-tray-bg`, text `--text-muted`, showing the turn number it consumed. | FloorView L2631–2639 | LOOK |
| G-190 | Footer | When card info is on: divider `--divider`; left = `timeRange` ("Skipped"), right = "Skipped" — i.e. the word appears twice; no time of skip is shown. | FloorView L2641–2648; App.tsx L1309 | LOOK |
| G-191 | A skip consumes a regular turn | The slot is stored as a normal non-bonus card (`isSkipped`, price 0, status paid): the tech's "{n}t" goes up by one, which moves them back in Next-up order. | App.tsx L1288–1319; turnsLogic L756 | DATA |
| G-192 | Skipped slot is excluded from pricing flags | Not counted as unpriced (no "?"), adds $0 to the tech total. | turnsLogic L760–762 | DATA |
| G-193 | Skipped slot is static | No hover spotlight, no dimming, no button, cannot be undone or removed. | FloorView L2616–2651 | BEHAVIOUR |

## 9. Multi-service links

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-194 | Concept | One guest with several services split across techs = one card per service in each tech's row, tied together by a shared link id. | Brief §3F; Types L474–477 | DATA |
| G-195 | Link chip on turn cards | First item in the name line: `shrink-0 inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] font-bold text-white leading-none`; `Link2` icon 10px + "{index}/{total}" (e.g. "1/2", "2/2"). | Brief §3F; FloorView L2731–2740; Shots 01, 03 | LOOK |
| G-196 | Link chip colour | Background = that link's own colour (`linkColor`); fallback #7c3aed. In the shots Kim Nelson's chain is violet #7c3aed and Emily Torres's chain is amber-brown #b45309. | FloorView L2735; seedData L10284, L10337; Shot 01 (pixels confirmed) | LOOK |
| G-197 | Link chip tooltip | `title="Linked multi-service guest ({i}/{n}) — hover to spotlight"`. | FloorView L2733 | LOOK |
| G-198 | Each linked card keeps its own state | Kim Nelson: "1/2" on Annie is violet (awaiting price) while "2/2" on Cindy is blue (done); each has its own number / "?" badge, price and button. | FloorView L2665–2692; Shot 01 | LOOK |
| G-199 | Link numbering | `linkIndex` / `linkTotal` supplied per card; the ordering rule (which service is 1) is not defined. | Types L476–477; seedData | DATA |
| G-200 | Link colour assignment | A distinct colour per linked guest is needed so two chains on the board can be told apart; the palette and assignment rule are not defined (only two examples). | seedData L10284, L10337 | DATA |
| G-201 | Sidebar — Waiting card of a linked guest | No chip; instead one line per service: "{service} → {tech}" left, "${price}" right (`flex justify-between text-[11px] font-medium tabular-nums`, `--turn-wait-sub`). No station and no wait time on these lines. | Brief §3F, §3G; FloorView L3500–3516; Shot 01 (Emily Torres) | LOOK |
| G-202 | Sidebar — Done card of a linked guest | Violet chip with `Link2` 10px + the NUMBER of services ("2"), fixed #7c3aed, shown when there are 2+ lines; then one line per service "{service} → {tech} @ {station}" with "Price?" or "${price}" right (`font-semibold`). | Brief §3F, §3G; FloorView L3698–3706, L3755–3779; Shots 01, 03 | LOOK |
| G-203 | Sidebar — per-line colour inside a Done card | Unpriced line in `--turn-await-sub` (violet), priced line in `--turn-done-sub` (blue), inside the same card. | FloorView L3761–3766; Shot 03 | LOOK |
| G-204 | Sidebar — In Service card has no multi-service layout | Always one line "{tech} @ {station} · {code} · ${price}". | FloorView L3601–3607 | LOOK |
| G-205 | One sidebar card per guest | A linked guest is one card in the sidebar (stacked lines) but N cards on the board. | Brief §3F; seedData L10592–10616 | DATA |
| G-206 | Sidebar status of a linked guest | Awaiting price while ANY of its lines is unpriced; Done once all are priced. | App.tsx L1271–1280 | DATA |

## 10. Party groups

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-207 | Concept | Guests who checked in together and pay together share a letter code (e.g. "A"). | Brief §3F; Types L478–479, L524 | DATA |
| G-208 | Party badge on turn cards | In the name line after any link chip, before the name: `shrink-0 w-3.5 h-3.5` (14×14) `rounded text-[9px] font-extrabold text-white`, centred letter; bg = the group's colour (fallback #0f766e teal). | Brief §3F; FloorView L2741–2749; Shot 01 (pixel #0F766E) | LOOK |
| G-209 | Party inset border on turn cards | `box-shadow: inset 0 0 0 1px {groupColor}` on every card of the party (replaces the default card shadow), giving a teal outline inside the state-coloured border. | Brief §3F; FloorView L2697–2699; Shot 01 (Wendy Ratcliffe, Wendy's Daughter) | LOOK |
| G-210 | Party badge tooltip | `title="Shared check-in Group {code} (paying together) — hover to spotlight"`. | FloorView L2743 | LOOK |
| G-211 | Party badge — sidebar In Service and Done cards | Same 14×14 teal badge BEFORE the guest name; colour hard-coded #0f766e. | Brief §3F, §3G; FloorView L3586–3593, L3690–3697; Shot 01 | LOOK |
| G-212 | Party badge — sidebar Waiting cards | AFTER the guest name, `px-1 py-0.5 rounded text-[9px] font-extrabold text-white` (not fixed 14×14), #0f766e. | FloorView L3467–3474 | LOOK |
| G-213 | No inset border on sidebar cards | Sidebar cards of party members get the badge only. | FloorView L3453–3457, L3578–3582, L3675–3686 | LOOK |
| G-214 | Members keep their own state | Party members can sit in different sections at once (Wendy Ratcliffe in service / green, Wendy's Daughter done / blue). | Shot 01; seedData L10656–10732 | LOOK |
| G-215 | Letter and colour assignment | Letters (A, B, C…) and a colour per party must be supplied; only party "A" in teal is shown, so colours for further parties are undefined. | seedData L10391–10392, L10459–10460 | DATA |
| G-216 | Link beats party on a card that has both | Hover uses the link relation first; halo colour prefers link colour. | FloorView L2714–2716, L2695 | BEHAVIOUR |

## 11. Hover spotlight

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-217 | Trigger — turn card | Mouse-enter on a card with a link id spotlights that link; else on a card with a party code spotlights that party. Mouse-leave clears it. Cards with neither do nothing. | Brief §3F; FloorView L2714–2720 | BEHAVIOUR |
| G-218 | Trigger — sidebar Waiting card | Party code first; otherwise the link of any board card with the same guest name. | Brief §3F; FloorView L3438–3452 | BEHAVIOUR |
| G-219 | Trigger — sidebar In Service card | Party code only (no link spotlight from this section). | FloorView L3572–3577 | BEHAVIOUR |
| G-220 | Trigger — sidebar Done card | Party code first; otherwise, if the card has linked services, the link. | Brief §3F; FloorView L3667–3674 | BEHAVIOUR |
| G-221 | Matching cards | `scale-[1.02] z-10` + `box-shadow: 0 0 0 2px {link colour or party colour or var(--brand)}, 0 6px 14px -4px rgba(15,23,42,.18)`. | Brief §3F; FloorView L2694–2696, L2722; Shot 03 (2px #7C3AED halo) | LOOK |
| G-222 | Non-matching cards | Every other turn card on the board drops to `opacity-40`. | Brief §3F; FloorView L2663, L2723; Shot 03 | LOOK |
| G-223 | Animation | 150ms `transition-all` on cards (scale, shadow, opacity). | FloorView L2721 | LOOK |
| G-224 | What is NOT dimmed or highlighted | Tech cells, counters, Assign / Skip slots, skipped-turn slots, Next Up chips and all sidebar cards stay unchanged. | FloorView L2616–2651, L3372, L3453–3790; Shot 03 (pixel comparison with Shot 01) | LOOK |
| G-225 | One spotlight at a time | A single `{kind, id}` state; the latest hover wins. | FloorView L2515–2518 | BEHAVIOUR |
| G-226 | Hover is the only way in | No tap, click, focus or keyboard equivalent; nothing persists after the pointer leaves. | FloorView L2714–2720 | BEHAVIOUR |
| G-227 | Cards off-screen stay off-screen | Spotlight does not scroll a matching card into view (e.g. a linked card far right in a long lane or in a row below the fold). | FloorView L2659–2663 | BEHAVIOUR |

## 12. Sidebar frame & resize

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-228 | Sidebar position | Right of the board on ≥1280; one `<aside>` holding 3 stacked sections + Floor Total. | Brief §3G; FloorView L3402–3804; Shot 01 | LAYOUT |
| G-229 | Default width | 264px (inline style; includes the 4px `pr-1`). Applied only at ≥1280. | Brief §3G, §8.3; FloorView L2511, L3404 | LAYOUT |
| G-230 | Resizable range | 224–390px. | Brief §3G; FloorView L2576 | BEHAVIOUR |
| G-231 | Resize handle look | Between board and sidebar: `hidden xl:flex w-2` (8px) `self-stretch cursor-col-resize`; centred pill `w-[3px] h-16 rounded-full bg-[var(--divider)]`; hover → `h-24` + `--brand`. | FloorView L3389–3399; Shot 01 (small pill at x≈1157, y≈507–571) | LOOK |
| G-232 | Resize handle semantics | `role="separator" aria-orientation="vertical" aria-label="Resize queue and active sidebar"`, `title="Drag to resize Waiting & Active sidebar (double-click to reset)"`. | FloorView L3390–3393 | LOOK |
| G-233 | Drag behaviour | Dragging LEFT widens: width = clamp(start − Δx, 224, 390); body text selection disabled during drag. | Brief §8.3; FloorView L2570–2586 | BEHAVIOUR |
| G-234 | Double-click resets | Back to 264px. | Brief §8.3; FloorView L3395 | BEHAVIOUR |
| G-235 | Width is not remembered | Plain component state; resets on reload / view unmount. | FloorView L2511 | BEHAVIOUR |
| G-236 | Section order | 1 Waiting Queue → 2 In Service → 3 Done & Awaiting Price → Floor Total. Fixed; sections cannot be collapsed or reordered. | Brief §3G; FloorView L3407–3803 | LAYOUT |
| G-237 | Section panel | Each section `glass-panel rounded-2xl p-2.5` (10px padding). | FloorView L3408, L3548, L3628 | LOOK |
| G-238 | Section header | `flex items-center justify-between mb-2`: title `text-xs font-bold uppercase tracking-wide` (`--text-primary`) + count pill `px-2 py-0.5 rounded-md text-[11px] font-semibold tabular-nums`. | FloorView L3409–3422; Shot 01 | LOOK |
| G-239 | Card spacing in a section | `space-y-1.5` (6px). | FloorView L3428, L3568, L3648 | LAYOUT |
| G-240 | Section headers scroll away | Headers are not sticky; in Shot 03 "Waiting Queue" has scrolled out of view. | FloorView L3402–3412; Shot 03 | LAYOUT |
| G-241 | No Paid section | Paid guests are not listed in the sidebar (only in the Queue sub-tab). | FloorView L2594–2600 | LAYOUT |

## 13. Sidebar: Waiting Queue

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-242 | Title and count pill | "WAITING QUEUE" + pill "{n} waiting" in `--status-warn-bg` (rgba(245,158,11,.16)) / `--status-warn-text` (#92400e). | Brief §3G; FloorView L3410–3421; Shot 01 ("3 waiting") | LOOK |
| G-243 | Card fill | `p-2 rounded-xl border space-y-1.5 shadow-xs`; bg `--turn-wait-bg`, border `--turn-wait-border` (full amber, same tokens as waiting turn cards). | Brief §3G; FloorView L3453–3457 | LOOK |
| G-244 | Row 1 — guest name | `text-xs font-bold truncate`, `--turn-wait-text`; optional party badge after it. | FloorView L3459–3475 | LOOK |
| G-245 | Row 1 right — "Req: {Tech}" | When the guest requested a tech: `shrink-0 px-1.5 py-0.5 rounded text-[10px] font-bold border leading-none`, bg `rgba(255,255,255,.78)`, text `--turn-wait-text`, border `--turn-wait-border`. | Brief §3G; FloorView L3476–3486; Shot 01 ("Req: Lyn", "Req: Annie") | LOOK |
| G-246 | Row 1 right — "Pref: {Tech}" | When no request but a usual tech is known (and not "Any"): plain text `text-[10px] font-semibold`, `--turn-wait-sub`, no box. | Brief §3G; FloorView L3487–3497; Shot 01 ("Pref: Lee") | LOOK |
| G-247 | Requested vs preferred tech data | Two distinct per-guest facts: an explicit request for this visit, and the customer's usual tech. | Types L522–523 | DATA |
| G-248 | Row 2 — single-service guest | "{service name} · ${price} · {wait text}" e.g. "WPedi · $33 · 4m waiting"; `text-[11px] font-medium tabular-nums`, `--turn-wait-sub`. | FloorView L3517–3525; Shot 01 | LOOK |
| G-249 | Minutes waiting | "{n}m waiting" per guest (pre-formatted string in the reference; must be computed and kept current). Not shown for multi-service guests. | Types L534; seedData L10612, L10631, L10651; Shot 01 | DATA |
| G-250 | Row 2 — multi-service guest | Stacked "{service} → {tech}" / "${price}" lines (see Multi-service links). | FloorView L3500–3516 | LOOK |
| G-251 | Seat button look | Full-width primary button, 28px tall (`w-full h-7 text-[11px]`), `rounded-xl`, `UserCheck` icon 12px + "Seat w/ {Tech} @ {Station}"; `.glass-btn-primary` (bg `--brand` #4a3228 with white gloss gradient, border `color-mix(in srgb, var(--brand) 82%, white)`, shadow `0 4px 14px -2px var(--brand-glow), inset 0 1px 0 rgba(255,255,255,.34)`; hover `--brand-hover`), white text. | Brief §3G; FloorView L3527–3539; index.css L354–373; Shot 01 | LOOK |
| G-252 | Seat button — which tech | Requested tech if any; otherwise the current next-up tech; otherwise the first tech in the roster. The "Pref" tech is not used. | Brief §3G; FloorView L3430–3436 | DATA |
| G-253 | Seat button — which station | The first unoccupied station in the station list (same code on every card — "P2" on all three in the shot); literal "P2" if none is free. Not matched to service type. | Brief §3G; FloorView L2601, L3537; Shot 01 | DATA |
| G-254 | Seat button action (one tap) | Immediately: guest → In Service with that tech and station; a new green card is appended to that tech; tech → In Service; station marked occupied; toast "Seated {guest} with {tech} @ {station}". No confirmation, no chooser. | Brief §3G; FloorView L3531–3533; App.tsx L1441–1497 | BEHAVIOUR |
| G-255 | Order of waiting cards | Queue array order; not sorted by wait time (shot order: 2m, 4m, 3m). | FloorView L2594, L3429; Shot 01 | DATA |
| G-256 | Not present on a waiting card | No phone, visit count, notes, check-in time, remove/cancel button or alternative-tech chooser. | FloorView L3443–3541 | LAYOUT |

## 14. Sidebar: In Service

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-257 | Title and count pill | "IN SERVICE" + pill "{n} active" in `--status-success-bg` (rgba(16,185,129,.14)) / `--status-success-text` (#047857). | Brief §3G; FloorView L3549–3561; Shot 01 ("2 active") | LOOK |
| G-258 | Card fill and layout | `p-2 rounded-xl border flex items-center justify-between gap-2`; bg `--turn-service-bg`, border `--turn-service-border` (full green). Text block left, Pay button right. | Brief §3G; FloorView L3578–3582 | LOOK |
| G-259 | Line 1 | [party badge] guest name `text-xs font-bold truncate`, `--turn-service-text`. | FloorView L3585–3600 | LOOK |
| G-260 | Line 2 | "{tech} @ {station} · {service CODE} · ${price}" e.g. "Thach @ M11 · FS · $80"; `text-[11px] font-medium truncate tabular-nums mt-0.5`, `--turn-service-sub`. Uses the short service code here (cards use the service name). | Brief §3G; FloorView L3601–3607; Shot 01 | LOOK |
| G-261 | "Pay" button | `px-2 py-1 rounded-lg text-[11px] font-semibold border shrink-0 hover:opacity-90`; bg `rgba(255,255,255,.82)`, text `--turn-service-text`, border `--turn-service-border`. | Brief §3G; FloorView L3609–3620; Shot 01 | LOOK |
| G-262 | "Pay" action | Opens the pay modal for that guest's active card (see Behaviours list). | FloorView L3611; App.tsx L1321–1347 | BEHAVIOUR |
| G-263 | Not shown | No elapsed / expected minutes, no multi-service lines, no "mark done" control. | FloorView L3569–3622 | LAYOUT |
| G-264 | What counts as "in service" here | Sidebar guest entries with status `in_service` (2 in the shot) — a separate list from the board cards. | FloorView L2595 | DATA |

## 15. Sidebar: Done & Awaiting Price

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-265 | Title and count pill | "DONE & AWAITING PRICE" + pill "{n} ready" in `--status-blue-bg` (rgba(37,99,235,.12)) / `--status-blue-text` (#1d4ed8). | Brief §3G; FloorView L3629–3641; Shot 01 ("2 ready") | LOOK |
| G-266 | What the pill counts | Guests that are done OR awaiting price — the word "ready" also covers tickets that cannot be paid yet. | FloorView L2597–2599, L3640 | DATA |
| G-267 | Card frame | `p-2 rounded-xl border space-y-1.5`. | FloorView L3675 | LOOK |
| G-268 | Awaiting-price card fill | bg `--turn-await-bg`, border `--turn-await-border` (full violet); name in `--turn-await-text`. | Brief §3G; FloorView L3676–3681 | LOOK |
| G-269 | Priced / ready card fill | bg `--turn-done-bg`, border `--turn-done-border` (full blue); name in `--turn-done-text`. | Brief §3G; FloorView L3682–3686 | LOOK |
| G-270 | Row 1 | [party badge] [link-count chip] guest name (`text-xs font-bold truncate`) … action button right. | FloorView L3688–3753; Shots 01, 03 | LAYOUT |
| G-271 | "Set Price" button | On awaiting-price cards: `px-2 py-0.5 rounded-lg text-[10px] font-bold border shrink-0`; bg `rgba(255,255,255,.84)`, text `--turn-await-text`, border `--turn-await-border`. Opens the Set Price modal for that guest's unpriced card. | Brief §3G; FloorView L3719–3738; Shot 01 | BEHAVIOUR |
| G-272 | "Pay" button | On priced cards: same shape; text `--turn-done-text`, border `--turn-done-border`. Opens the pay modal. | Brief §3G; FloorView L3739–3751; Shot 03 | BEHAVIOUR |
| G-273 | Row 2 — single service | "{service name} · {tech} @ {station} · ${price}" e.g. "Kid Pedi · Zoey @ P5 · $33"; `text-[11px] font-medium truncate tabular-nums`, `--turn-done-sub`. | FloorView L3780–3788; Shot 03 | LOOK |
| G-274 | Row 2 — multi-service | One line per service with "Price?" or price (see Multi-service links). No combined total is displayed. | Brief §3G; FloorView L3755–3779; Shot 03 | LOOK |
| G-275 | Violet → blue change | When the last missing price is set the same card switches to the blue style and its button becomes "Pay"; no animation is coded on sidebar cards. | Brief §3G; App.tsx L1262–1283; FloorView L3675 | LOOK |
| G-276 | Only one unpriced service can be targeted | "Set Price" opens the modal for the first unpriced card found for that guest name; a guest with two unpriced services is priced one at a time. | FloorView L3651–3662 | BEHAVIOUR |

## 16. Floor Total

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-277 | Bar look | `glass-panel rounded-2xl px-3 py-2 flex items-center justify-between text-xs`: label "Floor Total" (`font-medium`, `--text-muted`) left; amount (`font-bold tabular-nums`, `--brand-text` #4a3228) right. | Brief §3G; FloorView L3796–3803; Shot 03 | LOOK |
| G-278 | Amount format | Dollars WITH cents and thousands separator ("$2,731.00"), unlike tech totals and cards. | FloorView L3800; Shot 03 | LOOK |
| G-279 | Placement | Last child inside the scrolling `<aside>` — it scrolls with the sidebar and is below the fold at 900px until the sidebar is scrolled (not in Shot 01, visible in Shot 03). | FloorView L3796; Shots 01, 03 | LAYOUT |
| G-280 | Visibility | Hidden when "Tech dollar totals" is off. | FloorView L3796 | BEHAVIOUR |
| G-281 | What it sums | Sum of the price of every card of every technician (all states, all techs including off / on break). Excludes Quick Sale / retail, tips, gift cards, discounts and fees. | Brief §3G ("live"); App.tsx L1088–1095 | DATA |

## 17. Display menu

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-282 | Popover frame | `glass-modal absolute right-0 top-11 w-72 (288px) rounded-2xl p-3.5 space-y-3 z-50`; right edge aligned to the Display button, 4px below it; overlays the Next Up strip and first rows. | Brief §3H; FloorView L2974–2975; Shot 02 | LAYOUT |
| G-283 | Heading | "BOARD DISPLAY OPTIONS" — `text-[11px] font-bold uppercase tracking-wider`, `--text-muted`. | FloorView L2976–2978; Shot 02 | LOOK |
| G-284 | Toggle rows | `space-y-2.5`; each `flex items-center justify-between gap-2`, label `text-xs font-medium` `--text-primary`, switch right. | FloorView L2979–3020 | LAYOUT |
| G-285 | Switch control | Track 44×24 (`h-6 w-11`, `rounded-full p-0.5`, inset shadow `0 1px 2px rgba(0,0,0,.12)`): on = `--brand`, off = `zinc-400` at 70%; knob 20×20 white with `0 1px 3px rgba(0,0,0,.2)`, slides 20px; 150ms; `role="switch" aria-checked` (the reference passes an empty `aria-label`; the visible text is a separate span). | Controls L1937–1965; FloorView L2984–2988; Shot 02 | LOOK |
| G-286 | Toggle 1 — "Card info & action buttons" | Default ON. Off hides the footer row of every card (timer, Paid / Appt / Queue markers, and the Finish & Pay / Set Price buttons) and the skipped-slot footer. Card size does not change. | Brief §3H; FloorView L2491, L2826, L2641, L2980–2989 | BEHAVIOUR |
| G-287 | Toggle 2 — "Tech dollar totals" | Default ON. Off hides each tech's dollar total and the Floor Total bar. Card prices stay. | Brief §3H; FloorView L2492, L3276, L3796, L2990–2999 | BEHAVIOUR |
| G-288 | Toggle 3 — "Hide off / on-break techs" | Default OFF. On removes rows whose tech is Off or On Break. | Brief §3H; FloorView L2493, L2588–2592, L3000–3009 | BEHAVIOUR |
| G-289 | Toggle 4 — "Upcoming “Next up” strip" | Default ON (curly quotes in the label). Off removes the Next Up strip. | Brief §3H; FloorView L2494, L3133, L3010–3019 | BEHAVIOUR |
| G-290 | Section divider | Each lower section: `pt-2.5 border-t border-[var(--divider)] space-y-1.5`. | FloorView L3022, L3044 | LOOK |
| G-291 | "Card Text Size" heading | `text-[11px] font-semibold`, `--text-muted`. | FloorView L3023–3025; Shot 02 | LOOK |
| G-292 | Size selector | 3-segment control `glass-tray p-0.5 rounded-xl grid grid-cols-3 gap-0.5`; buttons `py-1 rounded-lg text-xs font-semibold capitalize`: "Compact", "Standard", "Large"; active = bg `--glass-tray-active-bg`, `--text-primary`, `shadow-xs`; inactive `--text-muted`. Default Standard. | Brief §3H; FloorView L3026–3041; Shot 02 | LOOK |
| G-293 | Size selector effect | Changes card BOX size as well as text (122×64 / 134×70 / 148×80) for cards, Assign / Skip and skipped slots. Tech cell, counters, sidebar and Next Up strip are unaffected. | Brief §3E; FloorView L2608–2613 | BEHAVIOUR |
| G-294 | "Avatar Ring Key" heading | `text-[11px] font-semibold`, `--text-muted`. | FloorView L3045–3047; Shot 02 | LOOK |
| G-295 | Ring key content | 2-column grid, `gap-1.5 text-[11px]` `--text-secondary`; each item = 10px hollow circle (`w-2.5 h-2.5 rounded-full border-2`) + label: emerald-500 "Available", rose-600 "In Service", amber-500 "On Break", zinc-400 "Off". No entry for "Next". | Brief §3H; FloorView L3048–3065; Shot 02 | LOOK |
| G-296 | Display settings are not remembered | All five settings are component state: reset to defaults on reload and when leaving the Floor tab. | FloorView L2491–2495 | BEHAVIOUR |
| G-297 | Menu stays open while toggling | Changing a toggle or size does not close the popover; outside `mousedown` does. | FloorView L2534–2542 | BEHAVIOUR |

## 18. Overflow (⋯) menu

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-298 | Popover frame | `glass-modal absolute right-0 top-11 w-48 (192px) rounded-xl p-1.5 z-50`, right-aligned under the ⋯ button. | Brief §3H; FloorView L3086–3087 | LAYOUT |
| G-299 | Heading | "EXPORT TURN LOG" — `px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider`, `--text-muted`. | FloorView L3088–3090 | LOOK |
| G-300 | Item "Export CSV" | `w-full text-left px-2.5 py-2 rounded-lg text-xs font-medium flex items-center gap-2`, `--text-primary`; `FileSpreadsheet` icon 14px `--text-muted`; hover bg `--glass-btn-sec-hover`. | Brief §3H; FloorView L3091–3101 | LOOK |
| G-301 | Item "Export PDF" | Same; `FileText` icon 14px. | Brief §3H; FloorView L3102–3112 | LOOK |
| G-302 | Export action | Closes the menu and calls `onExportTurns('csv' / 'pdf')`. In the reference this only shows the toast "Exported Today's Turn Board (CSV/PDF)"; no file format or content is defined. | FloorView L3093–3106; App.tsx L1542–1544 | BEHAVIOUR |
| G-303 | Only two items | Nothing else lives in ⋯ (the aria-label says "and more options" but none exist). | FloorView L3086–3113 | LAYOUT |

## 19. Colour / status tokens

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-304 | Rule: one colour per state within each group | Tech states (ring + status text) and guest/card states are two separate colour groups; a colour means one thing inside its group. | Brief §3D | LOOK |
| G-305 | `--turn-wait-*` (Waiting) | Light: bg rgba(254,243,199,.90) · border rgba(217,119,6,.44) · text #78350f · sub #92400e. Dark: bg rgba(180,83,9,.30) · border rgba(251,191,36,.45) · text #fef3c7 · sub #fcd34d. | Brief §3D, §8.1; index.css L194–197, L260–263 | LOOK |
| G-306 | `--turn-service-*` (In Service) | Light: bg rgba(209,250,229,.88) · border rgba(5,150,105,.44) · text #064e3b · sub #065f46. Dark: bg rgba(4,120,87,.32) · border rgba(52,211,153,.45) · text #d1fae5 · sub #6ee7b7. | Brief §3D, §8.1; index.css L198–201, L264–267 | LOOK |
| G-307 | `--turn-done-*` (Done, priced) | Light: bg rgba(219,234,254,.92) · border rgba(37,99,235,.42) · text #1e3a8a · sub #1d4ed8. Dark: bg rgba(29,78,216,.30) · border rgba(96,165,250,.45) · text #dbeafe · sub #93c5fd. | Brief §3D, §8.1; index.css L202–205, L268–271 | LOOK |
| G-308 | `--turn-await-*` (Awaiting price) | Light: bg rgba(237,233,254,.92) · border rgba(124,58,237,.44) · text #4c1d95 · sub #6d28d9. Dark: bg rgba(109,40,217,.32) · border rgba(167,139,250,.48) · text #ede9fe · sub #ddd6fe. | Brief §3D, §8.1; index.css L206–209, L272–275 | LOOK |
| G-309 | `--turn-paid-*` (Paid) | Light: bg rgba(28,25,23,.055) · border rgba(28,25,23,.09). Dark: bg rgba(255,255,255,.045) · border rgba(255,255,255,.09). No paid text token (uses `--text-muted` / `--text-secondary`). | Brief §3D, §8.1; index.css L192–193, L258–259 | LOOK |
| G-310 | `--turn-next-*` (Next tech) | Light: row-bg rgba(13,148,136,.085) · col-bg rgba(232,248,245,.92) · badge-bg #0f766e · badge-text #fff · accent #0f766e. Dark: row-bg rgba(20,184,166,.10) · col-bg rgba(15,58,56,.90) · badge-bg #0d9488 · badge-text #fff · accent #5eead4. (`col-bg` is not used on the Turns board.) | Brief §3D, §8.1; index.css L172–176, L238–242 | LOOK |
| G-311 | `--tech-*-text` (status words) | Light: avail #047857 · service #be123c · break #b45309 · off #71717a. Dark: #6ee7b7 · #fda4af · #fcd34d · #a1a1aa. | Brief §3D, §8.1; index.css L210–213, L276–279 | LOOK |
| G-312 | Avatar ring colours are Tailwind classes, not tokens | emerald-500 #10b981, rose-600 #e11d48, amber-500 #f59e0b, zinc-400 #a1a1aa; avatar fill zinc-900 #18181b. Same in light and dark. | FloorView L2448–2453, L3253 | LOOK |
| G-313 | `--status-indigo-*` (Appt tag, Soon tag, service-code tag, strip icon) | Light: bg rgba(79,70,229,.11) · border rgba(79,70,229,.28) · text #4338ca. Dark: bg rgba(129,140,248,.20) · border rgba(165,180,252,.34) · text #c7d2fe. | Brief §3D, §8.1; index.css L180–182, L246–248 | LOOK |
| G-314 | `--status-teal-*` (Bonus tag, "+nb" counter) | Light: bg rgba(13,148,136,.13) · border rgba(13,148,136,.30) · text #0f766e. Dark: bg rgba(20,184,166,.20) · border rgba(45,212,191,.36) · text #5eead4. | Brief §3D, §8.1; index.css L186–188, L252–254 | LOOK |
| G-315 | `--status-wax-*` (Wax tag, "nw" counter) | Light: bg rgba(190,24,93,.11) · border rgba(190,24,93,.28) · text #9d174d. Dark: bg rgba(244,114,182,.18) · border rgba(244,114,182,.36) · text #f9a8d4. | Brief §3D, §8.1; index.css L189–191, L255–257 | LOOK |
| G-316 | `--status-violet-*` (tech "?" marker, Set Price modal chip) | Light: bg rgba(124,58,237,.12) · border rgba(124,58,237,.32) · text #6d28d9. Dark: bg rgba(139,92,246,.22) · border rgba(167,139,250,.38) · text #ddd6fe. | index.css L183–185, L249–251 | LOOK |
| G-317 | `--status-blue-*` (Done section pill) | Light: bg rgba(37,99,235,.12) · border rgba(37,99,235,.34) · text #1d4ed8. Dark: bg rgba(59,130,246,.20) · border rgba(96,165,250,.38) · text #93c5fd. | index.css L177–179, L243–245 | LOOK |
| G-318 | `--status-success-*` (In Service pill) | Light: bg rgba(16,185,129,.14) · text #047857 · border rgba(16,185,129,.30). Dark: bg rgba(16,185,129,.20) · text #6ee7b7 · border rgba(52,211,153,.35). | index.css L151–153, L217–219 | LOOK |
| G-319 | `--status-warn-*` (Waiting pill) | Light: bg rgba(245,158,11,.16) · text #92400e. Dark: bg rgba(245,158,11,.22) · text #fcd34d. | index.css L156–157, L222–223 | LOOK |
| G-320 | `--status-danger-*` (Late tag) | Light: bg rgba(239,68,68,.12) · text #b91c1c. Dark: bg rgba(239,68,68,.22) · text #fca5a5. | index.css L154–155, L220–221 | LOOK |
| G-321 | Hard-coded hexes on this screen | Turn-number fills #047857 / #1d4ed8 / #b45309; link default #7c3aed; party default #0f766e; white translucent button / chip fills rgba(255,255,255,.68 / .78 / .82 / .84); card footer divider rgba(15,23,42,.10). These do not change in dark mode. | FloorView L2735, L2745, L2772, L2810–2814, L2830, L2851, L2864 | LOOK |
| G-322 | Surface tokens the screen relies on | `--glass-panel-bg/border/shadow`, `--glass-card-bg/border`, `--glass-tray-bg/border/active-bg`, `--glass-modal-bg/border`, `--glass-btn-sec-bg/hover/border`, `--empty-slot-bg` rgba(255,252,247,.28), `--input-bg`, `--input-border` rgba(41,27,18,.16), `--divider` rgba(28,25,23,.08), `--turn-active-bg`, `--brand` #4a3228 / `-text` / `-hover` #38251d / `-tint` rgba(74,50,40,.10) / `-tint-border` rgba(74,50,40,.28) / `-glow`, `--text-primary` #1c1917, `--text-secondary` #44403c, `--text-muted` #57534e. | index.css L100–150 | LOOK |
| G-323 | Status / turn tokens are per light-or-dark mode, not per palette | Theme switching rewrites only brand + glass variables; turn/tech/status tokens come from `:root` or `:root[data-theme-mode="dark"]`. | Brief §8.1; App.tsx L1026–1075; index.css L216–280 | LOOK |
| G-324 | Tokens defined but unused on the Turns board | `--sticky-col-bg`, `--sticky-next-col-bg`, `--next-row-bg`, `--next-accent-*` (amber "next" — still used by the Check-In modal), `--turn-idle-*`, `--waiting-card-*`, `--turn-next-col-bg`. | index.css L135–148, L173 | LOOK |

## 20. Typography & numerals

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-325 | Font family | Barlow everywhere: `font-family: 'Barlow', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif` on `html, body`; antialiased. No separate display/serif face. | Brief §1, §8.1; index.css L282–290 | LOOK |
| G-326 | Font loading | Google Fonts `<link>` for `Barlow:wght@400;500;600;700` with preconnects (network-loaded, not bundled). | Brief §1, §8.1; index.html L42–44 | LOOK |
| G-327 | Tabular numerals | `.tabular-nums { font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1; }` on prices, totals, turn counts, timers, timestamps. | Brief §1; index.css L298–301 | LOOK |
| G-328 | Where tabular numerals are applied on this screen | Queue tab count, date label, Next Up time, tech total, counters column, card detail line, card footer, turn-number badges, section count pills, all sidebar detail lines, Floor Total, Set Price input and presets. | FloorView (class `tabular-nums` throughout) | LOOK |
| G-329 | Size scale used | 9px: link chip, party badge, Next badge · 10px: card footers (Std), badges/tags, bonus/wax counters, Req chip, Done-section buttons, tag chips · 10.5px: tech status · 11px: tech total, avatar initials, card detail (Std), sidebar lines, count pills, Seat / Pay buttons, Assign / Skip label, menu sub-heads · 12px: card name (Std), regular-turn badge, section titles, Next Up chips, menu items · 13px: tech name · 14px: toolbar buttons and sub-tabs. | FloorView; Controls | LOOK |
| G-330 | Weights used | 500 (detail lines, buttons, labels), 600 (card names, totals, tags), 700 (tech name, status, counters, section titles, numbers), plus `font-extrabold` (800) requested for party badges. | FloorView L2744, L3284 | LOOK |
| G-331 | Line heights | `leading-tight` (1.25) for names / detail lines / status; `leading-none` (1) for badges, chips and footers. | FloorView | LOOK |
| G-332 | Uppercase labels | Sidebar section titles (`uppercase tracking-wide` = .025em) and popover headings (`uppercase tracking-wider` = .05em). | FloorView L2976, L3088, L3410 | LOOK |
| G-333 | Money formats | Whole dollars on cards, tech totals and sidebar lines ("$56"); cents only on Floor Total ("$2,731.00"); "Price?" when unknown. | turnsLogic L739–747; FloorView L2763, L3278, L3800 | LOOK |
| G-334 | Separators and glyphs | Middle dot " · " between facts; "→" service-to-tech; "@" before station; "~" before the estimate; "✓" icon before Paid; "↑" icon before Next; "Req:" / "Pref:" prefixes. | FloorView; Shot 01 | LOOK |
| G-335 | Truncation | Single-line ellipsis (`truncate`) on names, detail lines, footer-left text and sidebar lines; nothing wraps to a second line. | FloorView | LOOK |

## 21. Responsive / tablet behaviour

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-336 | No tablet or touch design is specified | The brief, code and all shots describe desktop only (1440×900). There is no iPad layout, no touch-specific interaction and no mobile mock. The rows below are just what the reference's breakpoint classes would do. | Brief §8.4, §9; Shots | LAYOUT |
| G-337 | ≥1280px (`xl`) | Full design: locked viewport, board left, 8px handle, sidebar right at its set width. | FloorView L3219, L3396, L3404 | LAYOUT |
| G-338 | 1024–1279px (`lg` only) | Viewport is still locked (`lg:h-dvh lg:overflow-hidden`) but the sidebar drops BELOW the board (`flex-col`), full width, handle hidden, inline width not applied. The sidebar is `shrink-0`, so it takes its full content height and the board gets what is left (derived: likely little or nothing, with overflow clipped). Covers most iPads in landscape. | App.tsx L1552; FloorView L3219, L3396, L3404–3405 | LAYOUT |
| G-339 | <1024px | No viewport lock: the whole page scrolls; sidebar stacked under the board; header still sticky. | App.tsx L1552; FloorView L3219 | LAYOUT |
| G-340 | <640px | Date navigator hidden (`hidden sm:flex`). | FloorView L2943 | LAYOUT |
| G-341 | Toolbar wrapping | `flex-wrap` on the toolbar and both clusters — buttons wrap to extra lines instead of collapsing into a menu. | FloorView L2923–2956 | LAYOUT |
| G-342 | Desktop check for sidebar width | `window.innerWidth >= 1280`, re-evaluated on window resize. | FloorView L2512–2532 | LAYOUT |
| G-343 | Dynamic viewport height | Uses `h-dvh` (not `100vh`). | App.tsx L1552 | LAYOUT |
| G-344 | Hover-only features have no touch path | Spotlight, tooltips (`title`), handle hover growth and button hover colours rely on a mouse. | FloorView L2714, L3343, L3398 | BEHAVIOUR |
| G-345 | Small hit targets | Resize seams are 4px and 8px wide; card buttons are 10px text with 2px vertical padding (~16px tall); Pay ≈ 24px; Seat 28px; switches 24px. Nothing is sized for fingers. | FloorView L2849, L3346, L3396, L3530, L3612 | LAYOUT |
| G-346 | Card size is manual only | Compact / Standard / Large is a user choice; nothing auto-scales with viewport width. | FloorView L2495, L2608 | LAYOUT |

## 22. Empty / edge states

| ID | What | Exact spec | Source | Kind |
|---|---|---|---|---|
| G-347 | 0 waiting | Pill "0 waiting"; text "No guests waiting right now." (`text-xs`, `--text-muted`, `py-1`). | FloorView L3423–3426 | LOOK |
| G-348 | 0 in service | Pill "0 active"; text "No guests currently in chairs." | FloorView L3563–3566 | LOOK |
| G-349 | 0 done / awaiting | Pill "0 ready"; text "All completed tickets settled." | FloorView L3643–3646 | LOOK |
| G-350 | 0 upcoming appointments | The whole Next Up strip is omitted (no placeholder). | FloorView L3133 | LAYOUT |
| G-351 | Tech with no turns | Lane shows only the Assign / Skip slot; an Off tech with no turns has an empty lane (derived: row then shrinks to the tech cell's height). Not illustrated. | FloorView L3352–3381 | LAYOUT |
| G-352 | Tech with many turns (7–10+) | Lane scrolls sideways; cards never wrap or shrink. No auto-scroll to the newest card, no fade or arrow hinting at more; the active card and the Assign / Skip slot can be off-screen (Annie in Shot 01: 7th card cut off, 8th card and slot hidden). | Brief §3A.4; FloorView L3352; Shot 01 | LAYOUT |
| G-353 | Turn counts of 10 or more | Not handled: the regular badge is a fixed 22px, the bonus slot 20px, the wax slot 17px — "10t" / "+10b" would overflow. | FloorView L3293, L3321, L3328 | LOOK |
| G-354 | Long guest names | Truncated with "…" on one line; chips take priority (with a link chip only ~8 characters show at Standard: "Kim Nels…", "Emily To…"). No tooltip carries the full name. | FloorView L2750–2756; Shot 01 | LOOK |
| G-355 | Long tech names | Truncated in the tech cell; the column can be widened to 260px. "Christina M." / "Kevin Tran" / "Mia Nguyen" are the longest examples. | FloorView L3284; seedData | LOOK |
| G-356 | Long service text | Detail line truncates from the right, so the PRICE is the first thing lost (Bonus card in Shot 01 shows "Nail Art · M5 · …"). The Wax / Bonus tag narrows both text lines. | FloorView L2729, L2759; Shot 01 | LOOK |
| G-357 | Timer next to a button | At Standard size the estimate is cut off beside "Finish & Pay" ("32m · ~6…", "22m · ~7…", "32m · ~3…"); it fits beside "Set Price" ("28m · ~45m"). | Shot 01 | LOOK |
| G-358 | $0 / comped service | Any card with price ≤ 0 is drawn as Awaiting Price (violet, "?", "Set Price") in every status, including paid, and keeps the tech's "?" lit. | FloorView L2653; turnsLogic L760–762 | DATA |
| G-359 | Awaiting-price bonus or wax card | Shows only "?" (the Wax / Bonus tag and number are suppressed). | FloorView L2767–2804 | LOOK |
| G-360 | Off technician | Still listed (unless hidden by the toggle), grey ring, grey "Off", no Assign / Skip slot; row is not dimmed. | FloorView L3355; Shot 01 (Sarah H) | LOOK |
| G-361 | On-break technician | Amber ring and text, keeps an Assign / Skip slot, never Next. | FloorView L3355; turnsLogic L781–783; Shot 01 (Emily) | LOOK |
| G-362 | Nobody eligible for Next | No row highlighted; Seat buttons fall back to the first roster tech; Check-In opens with no tech selected. | turnsLogic L784; FloorView L3433–3436; CheckInModal L4404 | DATA |
| G-363 | No open station | Seat buttons show the literal fallback "P2". | FloorView L2601 | DATA |
| G-364 | Card info off | Cards keep their height with an empty lower half; no pay / price buttons on the board (sidebar only); Appt markers vanish. | FloorView L2826 | LAYOUT |
| G-365 | Long sidebar lists | No per-section max height or collapse; a long Waiting list pushes In Service and Done further down the single scroll. | FloorView L3402–3804 | LAYOUT |
| G-366 | Popover near viewport edge | Assign popover is clamped to stay ≥100px from the bottom and ≥180px from the right; Display / ⋯ popovers are not clamped. | FloorView L3366–3367 | LAYOUT |
| G-367 | Offline / sync states on the board | None specified for this screen (only the header pill). | Brief §2 | LAYOUT |
| G-368 | Loading / error states | None specified. | — | LAYOUT |

---

## Appendix 1 — Contradictions (brief vs reference code vs screenshots)

1. **Link chip colour.** Brief §3F: "Numbered **violet** chain pill (`🔗 1/2`, `2/2`)". Code: `style={{ backgroundColor: turn.linkColor ?? '#7c3aed' }}` with seed `linkColor: '#b45309'` for Emily Torres. Shot 01: Kim Nelson's chips are violet (#7C3AED), Emily Torres's are amber-brown (#B45309).
2. **What the sidebar link chip says.** Brief §3F: "`🔗 1/2`, `2/2` on each linked turn card and stacked multi-service breakdown card in the sidebar". Code/Shots: sidebar Done card chip shows the count only ("🔗 2"), fixed violet; sidebar Waiting cards have no chip at all.
3. **Spotlight scope.** Brief §3F: hovering "spotlights every matching turn … and **dims unrelated cards**". Code: only board turn cards dim or glow; sidebar cards, Assign / Skip and skipped slots never change (confirmed in Shot 03). Sidebar cards are triggers only.
4. **Party inset border.** Brief §3F: "Teal letter-code badge (`A`) + subtle inset border across all party members' turns **and sidebar cards**". Code: inset `box-shadow` only on turn cards; sidebar cards get just the badge.
5. **"Paying together".** Brief §3F: "Shared Check-In Group (Party Paying Together)". Code: each party member has an individual Pay / Finish & Pay that opens checkout for that single card's price only (`baseAmount: turn.price`); nothing pays the party as one.
6. **Combined price.** Brief §3G: Done cards display "**combined price**/missing price across linked services". Code/Shots: per-line prices only ("Price?" and "$56"); no combined total on the card.
7. **Seat button tech.** Brief §3G: "`Seat w/ [Requested or Next-Up Tech]`". Shot 01: Sophia R. shows "Pref: Lee" and "Seat w/ Lee" — which looks like the preferred tech is used, but the code ignores `usualTech`; Lee simply is the next-up tech in the sample.
8. **Floor Total placement.** Brief §3G: "**Bottom summary bar** displays live `Floor Total`". Code: last item inside the scrolling `<aside>`; Shot 01 does not show it at all, Shot 03 shows it only after scrolling. It also disappears with "Tech dollar totals" off.
9. **Finish & Pay button colour.** Brief §3D: "green `Finish & Pay` button" / "blue `Finish & Pay` button". Code/Shots: near-white translucent fill (`rgba(255,255,255,.82)`) with green or blue text and border.
10. **Waiting card wording.** Brief §3D: "`Req · Waiting` / `Queue`" (reads as alternatives). Code/Shots: both appear together — left text "Req · Waiting" (or plain "Waiting" when not requested) and a right-hand "Queue" chip always.
11. **Late tag colour.** Brief §3B: "`Late · 12m` in **rose**". Code/Shot: `--status-danger-*` red (#b91c1c on rgba(239,68,68,.12)).
12. **Next-up rule.** Brief §8.2: "choosing eligible `available` tech with fewest `fullTurns`". Code: falls back to in-service techs when nobody is available, and tie-breaks by lowest revenue then roster order (the code comment says "lowest full-turn count, breaking ties by lowest revenue then roster order").
13. **Amber "reserved exclusively for On Break among technicians".** Brief §3D. But the Check-In modal that "Assign Guest" opens marks the next-up tech with amber text and an amber tile (`--next-accent-text`, `--waiting-card-bg`) — Shot 07 shows "↑ Next Up" in amber-brown — while the board uses teal for Next.
14. **Turn counts disagree between board and Check-In modal.** Board: Annie "6t", Zoey "5t" (excludes bonus AND wax). Check-In modal (Shot 07): Annie "7t", Zoey "6t" (code counts `!t.isBonus` only, so wax is included).
15. **Turn numbers vs counter.** Seed numbers Annie's cards 1…8 (bonus and wax positions consume numbers 3 and 4) while her counter says "6t"; `handleCheckInSubmit` numbers new cards by regular-turn count instead; `handleSkipTurn` and `handleSeatWaitingGuest` number by non-bonus count (wax included). Three different numbering rules.
16. **"Card Text Size".** Brief §3E says the Display menu sets card dimensions (134×70 / 122×64 / 148×80); the menu label (brief §3H, code, Shot 02) calls it "Card Text Size".
17. **"2 ready".** Section is "Done & Awaiting Price" (brief §3G), but the pill reads "{n} ready" and counts awaiting-price tickets that cannot be paid yet.
18. **Skipped slot text.** Brief §3E: "dashed `Turn Skipped · Passed rotation` slot" (one line). Code: two lines ("Turn Skipped" / "Passed rotation") plus a footer reading "Skipped … Skipped".
19. **Font weight.** Brief §1 / index.html load Barlow 400–700 only; party badges ask for `font-extrabold` (800).
20. **Breakpoint for the layout.** Brief §3A: "On desktop (`lg+`) … right sidebar scrolls independently". Code: the side-by-side sidebar and its width only exist at `xl` (≥1280); between 1024 and 1279 the viewport is locked but the sidebar is stacked under the board.
21. **Wax stations.** Brief §4: "`Wax W1–W2`". Seed data and cards use a single station "W" (cards read "Wax · W · $15"); Shot 07 says "31 open chairs" of 34.
22. **Banners "removed".** Brief §3B removes "Up Next in Rotation / Open Chairs 32 of 34 / Floor Sales Today" banners; the "Before · Current Live Floor" image in Shot 04 does not appear to contain such banners (they belong to an earlier mockup).
23. **Smooth transition.** Brief §3G: priced cards "transition smoothly to Blue `Pay`". Code: sidebar cards have no transition classes (instant swap); only board cards animate (150ms).

## Appendix 2 — Screenshot-only details

Visible in the PNGs but not put into words by the brief (code reference given where the code happens to produce it):

1. **Queue sub-tab shows a "5" badge**; Turns and Floor Plan have none (Shots 01–03). The rule (waiting + in service) is only in code.
2. **"Quick Sale" is the right-most toolbar item**, after "Before / After", and has no icon (Shot 01). The brief never mentions Quick Sale on this screen.
3. **A date navigator "‹ Today · Mon, Dec 7 ›"** sits right of the sub-tabs (Shot 01). Not in brief §3.
4. **Toolbar/board are 8px wider than the header bubble** on each side (Shot 01).
5. **Next Up chips are fixed-width and left-aligned**, leaving most of the strip empty with three appointments (Shot 01).
6. **Tech rows are in roster order**; the Next tech (Lee) is third, tinted in place (Shot 01).
7. **The Next row has a teal border as well as the tint** (Shot 01) — the brief mentions only the tint and pill.
8. **Timers read "48m · ~64m"** (minutes so far / actual, then "~" expected) on every non-waiting card, including paid ones (Shot 01).
9. **Timer is clipped beside "Finish & Pay"**: "32m · ~6…", "22m · ~7…", "32m · ~3…" (Shot 01).
10. **Names clip hard when chips are present**: "Kim Nels…", "Emily To…", "Wendy Ratcli…", "Wendy's Dau…" (Shot 01).
11. **Price can be clipped**: the Bonus card reads "Nail Art · M5 · …" (Shot 01).
12. **"Appt" appears only on paid cards**, bottom-right, replacing "✓ Paid" (Shot 01).
13. **Waiting cards show "Req · Waiting" left and a white "Queue" chip right**; the number badge is amber-brown (Shot 01).
14. **Number badges are solid colour blocks** for active states (green 6, blue 6, amber-brown 5/6) and pale grey for paid (Shot 01).
15. **Annie's lane is cut off mid-card** at the right edge with no scrollbar or "more" hint visible (Shot 01).
16. **Off tech (Sarah H) has no Assign / Skip slot; On-Break tech (Emily) does** (Shot 01).
17. **All three Seat buttons name the same station "@ P2"** (Shot 01).
18. **The multi-service waiting guest shows no wait time**, the single-service ones do ("4m waiting", "3m waiting") (Shot 01).
19. **Waiting list is not in wait-time order** (Shot 01).
20. **In Service cards use short codes ("FS", "F")** while board cards use names ("Full Set", "Fill") (Shot 01).
21. **Inside the violet Kim Nelson card the priced line is blue** ("WPedi → Cindy @ P1 $56") and the unpriced line violet (Shots 01, 03).
22. **Floor Total is below the fold** in Shot 01 and reads "$2,731.00" with cents in Shot 03.
23. **A small pill handle** sits in the gap between board and sidebar at mid-height (Shots 01–03).
24. **Display popover** overlaps the Next Up strip and the first three rows, right-aligned to the Display button; the button shows no pressed state (Shot 02).
25. **Ring key has no "Next" entry** (Shot 02).
26. **During spotlight only turn cards fade**; tech cells, Assign / Skip slots and the sidebar keep full strength (Shot 03).
27. **Sidebar scrolled while the board stays at the top** (Shot 03).
28. **Check-In modal** (Shot 07): one service only; "★" on bonus-priced services (WMani $25 ★, MMani $25 ★, Wax $15 ★, Extension Polish Change $25 ★); 10 tech tiles (Off tech omitted); "31 open chairs" with 18 chips (P2–P12, D1–D6, M1); "Leave in Waiting Queue" as a text link; "Appointment arrival" checkbox; primary button "Seat & Start Turn".
29. **Before/After page** (Shot 04): the "Before · Current Live Floor" image shows a two-row toolbar with separate buttons (appears to read: Card info, CSV, PDF, Technicians, Appointments, Off techs, Totals, Quick Sale, New Entry) and a two-column "Waiting / Active" sidebar. "Technicians", "Appointments" and "New Entry" have no direct counterpart named in the redesign.

## Appendix 3 — Behaviours the mockup invents (what the reference code actually does)

| # | Control | What happens in the reference code |
|---|---|---|
| 1 | **Next Up chip** (tap) | Opens Check-In with guest name, the appointment's tech and "Appointment arrival" pre-set. Service is not carried over. On submit the appointment is marked checked-in and leaves the strip. |
| 2 | **‹ / › day buttons** | Nothing (no handler). |
| 3 | **Display ▾** | Opens a popover; four switches and a size selector change the board instantly; nothing is saved. |
| 4 | **⋯ → Export CSV / Export PDF** | Shows a toast "Exported Today's Turn Board (CSV)" / "(PDF)". No file is produced. |
| 5 | **Before / After** | Replaces the board with a comparison page (static "before" image + scaled live "after"), with "Current App / Travertine v1 / Legacy App" and "Side-by-Side / Stacked 1:1" switches and "Open Live Interactive Board" to return. |
| 6 | **Quick Sale** | Opens the pay modal in quick-sale mode pre-filled "Walk-in Guest", "$35", tech "Front Desk", station "POS". Collecting adds a paid transaction. |
| 7 | **Tech-column seam** (drag / double-click) | Resizes all tech cells 138–260px; double-click → 160px. Not saved. |
| 8 | **Sidebar handle** (drag / double-click) | Resizes sidebar 224–390px; double-click → 264px. ≥1280 only. Not saved. |
| 9 | **Assign / Skip slot** (tap) | Opens a 2-item popover anchored under the slot. |
| 10 | **Assign Guest** | Opens Check-In with that tech pre-selected. "Seat & Start Turn" appends an **in-service** card, sets the tech to In Service, occupies the station and adds a sidebar In Service entry. Choosing "Leave in Waiting Queue" instead adds only a sidebar Waiting card (tech "Unassigned"). |
| 11 | **Skip Turn** | Immediately appends a "Turn Skipped" slot that counts as one regular turn (so the tech moves back in rotation); toast "Skipped turn for {tech} — rotation updated". No confirm, reason or undo. |
| 12 | **Card "Finish & Pay"** (green in-service or blue done card) | If the card is unpriced: toast "Set final service price for {guest} before checkout". Otherwise opens the pay modal ("Complete & Pay": Card / Cash / Zelle / Gift Card, tip presets No tip / $5 / $10 / 20%, "Collect $X") for **that one card's price**. On collect: card → Paid, tech → Available (even if they have other active cards), station freed, sidebar entries with the same guest name → Paid, one transaction added. |
| 13 | **Card "Set Price"** | Opens the Set Price modal (default 35, presets $25/$35/$50/$65). Confirm sets the price, turns the card blue (Done), updates the sidebar line, toast "Price set to $X.XX — Finish & Pay unlocked". |
| 14 | **Hover on linked / party card or sidebar card** | Spotlights matching board cards and fades the rest until the pointer leaves. |
| 15 | **Sidebar "Seat w/ {Tech} @ {Station}"** | One tap, no confirmation: sidebar guest → In Service; a **new** in-service card is appended to that tech (existing waiting cards for the same guest are not converted); tech → In Service; station occupied; toast "Seated {guest} with {tech} @ {station}". Tech availability, skills and station type are not checked. |
| 16 | **Sidebar In Service "Pay"** | Finds the tech whose name equals the guest's tech name and that guest's in-service/done card by guest name, then behaves like #12 (single card). |
| 17 | **Sidebar Done "Set Price"** | Opens the Set Price modal for the first unpriced card found for that guest name. |
| 18 | **Sidebar Done "Pay"** | If still awaiting price: toast "Set final price for {guest} before checkout". Single-service guest: as #12 for that card. Multi-service guest: the sidebar entry's tech is a combined string ("Cindy · Annie") that matches no tech, so the code falls through to a ticket-level checkout for the guest's stored total (sum of its lines) and, on collect, marks every in-service/done card with that guest name Paid. |
| 18a | **Paying one linked card from the board** | "Finish & Pay" on a single linked card (e.g. Kim Nelson 2/2) charges only that card but marks the whole sidebar ticket for that guest name Paid, leaving the other linked card (still violet / unpriced) on the board. |
| 19 | **Waiting card "Queue" chip** | Nothing (not a button). |
| 20 | **Tech avatar / name / status** | Nothing. |

**Actions the mockup does not provide at all** (so the rebuild must decide where they live): start a waiting card's service from the board; mark a service done without paying; edit, move, reassign or remove a card; add a manual bonus turn; change a tech's status (break / off / back); reorder techs or the rotation; add a second service or second guest at check-in; undo a skip; pay a party or a multi-service ticket as one; change the day.

## Appendix 4 — Sample-data assumptions

Things that only work because the mockup's data is hand-written:

1. **Date** — "Today · Mon, Dec 7" is a literal string; day buttons are inert.
2. **Appointment urgency** — `urgency` and `urgencyLabel` ("Late · 12m", "Soon · 8m") are typed in, not computed from the clock.
3. **Timers** — `durationMins` / `estimatedMins` are fixed numbers; nothing ticks. New cards are created with "1m · ~45m" (45 hard-coded for every service).
4. **Wait time** — `elapsedText` ("4m waiting") is a typed string.
5. **Two parallel data sets joined by guest NAME** — board cards (`technicians[].turns`) and sidebar guests (`queue`) are separate lists matched with `clientName ===`. Two guests with the same name, or a renamed guest, break pay / price / spotlight links. (In the seed the same guest name already appears on two techs' rows with no link chip — Annica, Toni Miranda, Vicky Allen, Kristin Mana, Sarah Stevenson.)
6. **Links** — `linkId`, `linkColor`, `linkIndex`, `linkTotal` are hand-set on each card; the sidebar's `linkedServices` is authored separately and must agree by hand.
7. **Done-section spotlight** — hovering any sidebar Done card with linked services spotlights the hard-coded id `'lnk-kim'`.
8. **Party** — only one party ("A", #0f766e); sidebar badge colour is a literal, not the group's colour.
9. **Open station** — the first station without an occupant in a P→D→M→W list, for every guest and every service; fallback literal "P2". Only P1, M11 and M8 are marked occupied in the seed.
10. **Seat button for Emily Torres** — says "Seat w/ Lyn @ P2" although her waiting cards already carry stations P8 (Lyn) and M4 (Annie), and seating adds a third card instead of starting those two.
11. **"Pref: Lee" → "Seat w/ Lee"** — coincidence: Lee is the next-up tech.
12. **Tech statuses** — hand-set, not derived: Cindy is "In Service" with only a done (blue) card; Annie and Lyn are "Available" while holding waiting cards; Zoey is "Available" with an unpaid done card.
13. **Tech totals and Floor Total** — sum every card's price, including guests still waiting or unpaid, so "$2,731.00" is not money collected.
14. **Turn numbers** — typed per card (see Contradiction 15); Annie's cards are not in time order (a 1:37 PM and an 11:03 AM card sit after the current ones).
15. **Manual bonus** — Zoey's and Sarah H's "+1b" come from a `bonusTurns: 1` field with no matching card.
16. **Initials** — typed ("Ly", "SH", "CM"), not derived from names; `avatarColor` is typed but unused.
17. **Set Price defaults** — input always starts at 35; presets $25/$35/$50/$65 regardless of service.
18. **Checkout** — transaction phone number, "Dec 7 · Just now" timestamp and the single service line are literals.
19. **Export** — toast only.
20. **Before images** — static files under `/assets/aistudio/…`; the "after" frame assumes a 1440×900 canvas.
21. **Turn rules** — `countWhenAssigned`, `halfTurns` exist as settings but the board counts every card as one whole turn immediately.
22. **Service catalogue / codes** — WPed, WMaG, F, FS, KP, W, Misc etc. and station codes P1–P12, D1–D6, M1–M15, W are seed values.
