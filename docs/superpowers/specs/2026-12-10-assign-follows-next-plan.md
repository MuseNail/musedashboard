# "Assign to <tech>" follows the Next badge (regular services) — plan v2

Status: v1 reviewed by two read-only reviewers (code/data-flow; owner-intent/UX). This is v2, rewritten from their findings.
Owner decision already made (2026-12-10): **option 1 — strict rotation for regular services; the ★ preferred tech still wins.**

## 1. Problem (verified)
Owner screenshot (v6.35): all 11 techs at 0 turns; **Annie** carries "Next"; the Waiting buttons read Cindy / Emily / Cindy / Sarah H.
Reproduced with the REAL engine on screenshot-shaped data (`scratchpad/repro-turn-suggest.mjs`) — identical. Not a regression:
v6.34/v6.35 never touched `suggestTechsForEntry`.

Two designed rules made the button disagree with the badge:
- **R-float** — regular services skip "wax-capable" techs (restricted menu that includes an always-bonus service) so they stay free
  for wax. Because wax counts as *bonus*, not *turns* (turns.js:222), those techs' turn totals stayed low, so the badge pointed at
  them permanently while the buttons skipped them. The "W0" tags on Annie/Kat/Rosa/Sarah H/Zoey are exactly those techs.
- **R-pref** (v5.99) — a customer with a ★ preferred tech who is eligible gets that tech one needed service first (the third card).

## 2. Decision and history (honest)
- **Drop R-float for REGULAR services.** Skills still gate. Tie-break = fewest turns → higher row = exactly the badge formula.
- **Keep R-pref**, labelled: `Assign to ★ Sarah H` (gold ★ BEFORE the name so truncation never eats it; the card's existing ★ uses
  the same amber), `title="Preferred technician"`, `aria-label="Assign to Sarah H, preferred technician"` (iPad has no hover).
- **Bonus (wax/add-on) services are unchanged**: fewest turns → fewest bonus → order (v5.81, owner's call), and bonus is handed out
  FIRST on a mixed ticket (so wax is never stranded). So the button is NOT always the badge:
  (a) a wax/add-on card can name a tech with fewer add-ons than the Next tech; (b) on a [pedicure + wax] ticket the wax goes first to
  the fewest-turns wax-capable tech (often Next) and the pedicure to the next-fewest — still a different tech per service.
  Today's badge ignores services entirely; a per-service "Next wax" marker is the parked NL2 idea (not built here).
- **This reverses two earlier decisions** — v4.91 "reserve specialists" (2026-06-13, owner-chosen for regular services; v5.81 had
  removed it only for bonus) and N3 (2026-12-09, owner approved that the button "can differ from ↑ Next"). Reason: 5 of 11 techs
  are now wax-capable (not 1–2), so the reserve starves them of regular turns and the badge and buttons permanently disagree.
- Plain English: *for haircut-style (regular) services the button gives the turn to whoever the badge says is next — unless the
  customer prefers someone, or the next person can't do that service. Waxing/add-ons still go to the free wax-capable tech with the
  fewest turns, then fewest add-ons.*

## 3. Changes (exact)
1. `js/app/features/turns.js`
   - `suggestTechsForEntry`: `pick(sid, kind)` → `pick(sid, bonus)`; regular candidates sort `total` → `order.indexOf`; bonus keeps
     `total` → `bonus` → order. `isLimitedBonusTech` stays (the ★ nudge uses it).
   - Nudge result gets `requested: true`. Every consumer ignores extra fields (queue.js reads `techId`/`techName` only).
   - New `export function nextUpTechId(order = getActiveTurnsOrder())` = the badge formula; `renderTurns` calls it (single source).
   - `acceptBtnHtml(entryId, serviceId, techName, requested)`; both call sites (turns.js ~1031 unassigned row, ~1046 assigned-row-without-tech)
     pass `sug.requested`. Name stays HTML-escaped.
   - Fix stale comments (header of "Coordinated per-customer suggestions", `SERVICE_PREF_ORDER` note, the `pick` comments).
2. `js/app/features/guide.js:373`: replace the parenthetical "(it can be different from the Next mark)" with the real rule; KEEP the
   literal `assigns that technician and opens the Assign &amp; Price window` (pinned by test/turns-cards.test.js:406).
3. Docs: `docs/turns-overhaul/inventory-live-screen.md` rows L-353 and the "Suggestion" line (~696) updated to the new rule.
4. **Not touched:** floorplan.js (off-limits; a source-text tripwire test pins that its copy of the formula stays identical), Worker,
   storage, config keys, `getTechTurns`/classification, `nudgeDecision`, the Assign & Price modal chips (they read `techId`/`techName`
   and follow the new rule automatically; the modal header already shows "★ Prefers").
5. Release v6.36 (version trio + `WHATS_NEW` in the SAME release commit — release-hygiene requires it). Client-only.

## 4. Tests (TDD; watched failing for the right reason first)
`test/turn-suggest.test.js` (+ render tests via `renderTurnsQueue` with the fake DOM as in `turns-sidebar-slice1.test.js`;
customers loaded with `hydrate(...)` because `preferredTechIdFor` memoizes on `store.rev`):
- T1 owner's screenshot (11 techs, wax-capable subset restricted incl. wax, all 0 turns): WPedi→Annie, WMan→Cindy, 2nd customer→Annie.
- T2 **property** over enumerated turns/order/holders/break/off/in-service/skips/half-turns/restricted menus: for a NON-bonus,
  single-service, non-★ customer whose service the Next tech can do, suggestion === rendered Next badge (parsed from the rendered
  grid, `turns-next-row`) === `nextUpTechId()`.
- T3 skills gate: Next tech can't do it → next eligible by turns (and that tech is not the badge).
- T4 ★: eligible preferred tech → `requested:true`, others follow rotation; preferred busy/off/break/holder/deactivated/can't-do →
  silent fallback, no flag; ALL techs holders + ★ tech → fallback pool still honours ★; ★ wax-capable tech on [pedicure, wax] gets the
  WAX, pedicure follows rotation (pins the existing quirk).
- T5 bonus unchanged + **T5b wax tie**: Annie (Next) 2 wax, Cindy/Kat 0 wax, equal turns → wax button names Kat, badge still Annie.
- T6 multi-service: different tech per service, never repeated; **T6b** [pedicure, wax] mixed ticket result pinned.
- T7 render: plain button `Assign to X`; requested = gold ★ before name + title + aria-label; `<` in a name escaped; both call sites.
- T8 two waiting customers both show the Next tech until one is tapped (pinned as intended).
- T9 source tripwire: floorplan.js keeps the identical next-up formula lines.
- Existing suites stay green; `turns-cards` "badge kind classes" is a known after-midnight fixture flake.

## 5. Risks / rollback / what the owner should expect
- **The button is NOT always the badge** (honest scope): it matches for a guest's FIRST regular service. A guest's 2nd/3rd service goes to the
  next technician in rotation (never the same tech twice), and on [pedicure + wax] the wax is handed out first (often to Next) so the
  pedicure names the next tech. The guide and What's-new say so.
- **Durable follow-ups:** (1) when the Floor Plan freeze lifts, make floorplan.js import `nextUpTechId` instead of its text copy (the
  tripwire test guards it meanwhile); (2) `suggestTechForService` (single service) is now a third copy of the ordering and is used only by
  tests — fold it into the engine later; (3) the ★ nudge gives a wax-capable preferred tech the WAX line rather than the pedicure — revisit now
  that 5 of 11 techs are wax-capable; (4) a per-service "Next wax" marker (NL2) is the proper cure for the wax cases.
- Wax-capable techs now take regular customers in rotation → more often all five are mid-service when a wax customer arrives;
  wax then waits (front desk can still drag it to anyone). Upside: the badge and the regular buttons finally agree.
- Cheap safeguards NOT built (owner can ask): a Turns setting "reserve wax techs" (default off); a per-service "Next wax" marker (NL2).
- Two waiting customers can both read "Assign to Annie" until one is tapped (suggestions are per customer) — now consistent with the
  badge, but it will look repetitive. Out of scope.
- The ★ nudge hands a wax-capable preferred tech the customer's WAX line, not the pedicure (existing W2-4 rule) — now visible.
- Rollback: `git revert` the commit and bump forward. No data, schema, localStorage or Worker involved.
- TurnDesk parity: owed (note in memory port map).
