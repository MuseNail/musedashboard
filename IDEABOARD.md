# Muse Dashboard — Ideaboard

Parked ideas the owner wants to revisit later (not scheduled). The active pipeline is `PRIORITIES.md`. Cleaned 2026-06-11 — shipped/obsolete entries pruned (R5/R6 shipped long ago; R7 Square Path B and the Square-customer-loading fixes became moot when Helcim went live and customers moved into the Durable Object).

---

## Owner-flagged "revisit later" (from the 2026-06-10 UX audit)

### B6 — Checkout screen redesign
Owner rejected the tip-presets/card-first proposal but wants the checkout looked at again later. **Hard constraints learned:** tips are CUSTOMER-CHOSEN dollar amounts — manual entry every time, never percentage presets; no customer-facing display planned.

### B7 — Collapse the kiosk Walk-In vs Pre-Booked buttons into one Check In
**Constraint:** the `isAppointment` flag is load-bearing — the owner wants walk-in vs appointment counts in reports, so any single-button design must still capture it. Kiosk polish is LOW priority (front desk mostly drives the kiosk).

---

## Parked (re-review deliberately)

### R1 — Pre-fill the service price from `baseCost`
**Deferred (2026-05-26):** most customers don't pay base price (add-ons change it almost every time), so pre-fill would create more correction taps. If revisited, only pre-fill genuinely fixed-price services.

### R4 — Unified "search name OR phone" check-in
Collapse the two near-duplicate check-in paths (kiosk + Manual Add) into one search-first box (like Vagaro/Boulevard). Touches the highest-traffic flow — revisit deliberately. (The privacy piece shipped: kiosk autocomplete masks phones.)

### Explicit calendar ↔ staff mapping
Day-off greying maps a Google calendar to a staff member by **exact name match** — "John" vs "Jon" silently fails. A small Settings picker linking each calendar to a staff member would remove the spelling dependency. Owner is considering.

### Turns board — whole technician row as a drop target
**Parked (2026-12-09, owner: "we'll do that in the future"):** today only a technician's card slots (filled or empty "+") accept a dragged customer; dropping on the technician's name/avatar or in the gap between cards does nothing. Making the whole row (`[data-tech-row]`) the target — with a row highlight while hovering — suits drag-first iPad use. Behaviour change (not part of the Gemini restyle), so NOT built in the Turns overhaul. Hooks already there: `dragTick` hit test + `dragDropToTech` in `turns.js`.

### Settings "What's new" link
The version badge already reopens the changelog popup (`window.showWhatsNew()`, v4.81); a labeled link in Settings would make it more discoverable. Tiny.

---

## Infra / hardening

### Port BackOffice's IndexedDB state-cache fix (localStorage-quota)
Muse, BackOffice, and TurnDesk share the ONE ~10 MB `musenail.github.io` localStorage. BackOffice's `bo_state_cache_<biz>` mirror (7.4 MB) filled it and blocked sign-in with a mislabeled "can't reach the server". BackOffice fixed it (LIVE 2026-09): **Option 1** `safeSetItem` evict-and-retry so a full cache never blocks sign-in (v0.71.19), then **Option 2** moving the big snapshot mirror (`muse_state_cache`) to IndexedDB via `js/app/lib/idb-cache.js` — timeout-bounded/never-reject, localStorage fallback, lazy migrate-then-delete, async `openBusiness` read (v0.71.21). **Port both to Muse** (same architecture; Muse's cache key is the suffix-less `muse_state_cache`). Do Option 1 first (cheap; protects sign-in) — Muse's staff app + front desk both write the cache. Reference: BackOffice `STORAGE-QUOTA-PLAN.md` + the shipped `idb-cache.js`/`ls-quota.js`/`session.js safeSetItem`.

## Growth candidates
The bigger competitive features (automated SMS reminders, review requests, card-on-file/deposits, online booking) are tracked in `PRIORITIES.md` §5 — they're pipeline candidates, not parked.
