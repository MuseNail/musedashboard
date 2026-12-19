// ── Turns: rotation grid, drag-drop, tech status, turn classification ───────
import { getState } from '../store.js';
import { dispatch } from '../sync.js';
import { showToast, todayStr, byName, localDateStr, formatElapsed, partyLetterMap, statusTimeHtml, escHtml, escAttrJs, dateBtnLabel, money } from '../utils.js';
import { GROUP_COLORS } from '../config.js';
import { canDo, getActiveUser } from '../session.js';
import { getAssignmentStatus, isPaidStatus, entryStatusSince, applyAssignmentStatus, serviceLineStyle, effectiveServiceStatus, effectiveEntryStatus, isTechPriced } from './status.js';
import { renderQueue, showGroupAssignModal, blockIfTicketOpenElsewhere } from './queue.js';
import { serviceTimeInfo, liveAssignmentMs } from './servicetime.js';
import { floorTimingAbbrev, floorSeatAnchor } from './floor-v2-core.js';
import { getBubblePrefs, toggleBubblePref } from './bubble-prefs.js';
import { cardNotePreview, preferredTechIdFor, preferredTechBadgeHtml } from './square-customers.js';
import { normalizeNotesList, NOTE_MAX } from '../staff-notes-util.js';
import { reportError } from '../reporter.js';

const cfg = () => getState().config;
const q   = () => getState().queue;
const svc = id => cfg().services.find(s => s.id === id);
const staffById = id => cfg().staff.find(s => s.id === id);
const isStaffActive = id => !cfg().inactive_staff.includes(id);
const activeStaff = () => cfg().staff.filter(s => isStaffActive(s.id));

const setOrder = order => dispatch('config.set', { key: 'turns_order', value: order });
const setBreak = arr   => dispatch('config.set', { key: 'turns_break', value: arr });
const setOff   = arr   => dispatch('config.set', { key: 'turns_off',   value: arr });

let turnsViewingHistory = null;
let turnsHistory = JSON.parse(localStorage.getItem('muse_turns_history') || '{}');
function saveTurnsHistory() { try { localStorage.setItem('muse_turns_history', JSON.stringify(turnsHistory)); } catch (e) { console.warn('[turns] history save failed (quota?)', e); } }

// ── Turn config + classification (formerly in app.js) ─────────────────────────
export function getTurnConfig() {
  // Each category is its own independent "$X or less" cutoff: a service is a BONUS turn if its
  // price ≤ bonusMax, a HALF turn if ≤ halfMax (and above the bonus cutoff), else a FULL turn. Half
  // and bonus toggle on/off independently; bonus always uses its own cutoff even when half is off.
  const defaults = {
    bonusMax: 11, halfMax: 27,
    halfEnabled: true, bonusEnabled: true,
    halfByCost: true, halfByService: false,
    bonusByCost: true, bonusByService: true,
    precedence: 'bonusFirst',
    countOnAssign: true,   // count a turn as soon as a customer is assigned (any status), via the base price
    dedicatedBonusCounters: false,   // v5.91: show the first ≤3 always-bonus services as their own per-tech counters
  };
  const stored = cfg().turn_config || {};
  const merged = { ...defaults, ...stored };
  // Migrate pre-v5.80 installs ({fullMin, halfMin}: old bonus was < halfMin, half was [halfMin, fullMin))
  // to the new "$X or less" cutoffs, unless the new keys were set explicitly.
  if (stored.bonusMax == null && stored.halfMin != null) merged.bonusMax = Math.max(1, stored.halfMin - 1);
  if (stored.halfMax == null && stored.fullMin != null) merged.halfMax = Math.max(merged.bonusMax + 1, stored.fullMin - 1);
  return merged;
}
// Merge a partial patch over the stored turn_config so a single-setting save never wipes the other
// turn keys (the key is stored whole). Pure → unit-tested; every writer must pass a PARTIAL patch.
export function _mergeTurnConfig(stored, patch) { return { ...(stored || {}), ...patch }; }
export function saveTurnConfig(patch) { dispatch('config.set', { key: 'turn_config', value: _mergeTurnConfig(cfg().turn_config, patch) }); }
export function isAlwaysBonusService(serviceId) { return (cfg().bonus_services || []).includes(serviceId); }
export function saveBonusServices(ids) { dispatch('config.set', { key: 'bonus_services', value: ids }); }
// v5.91: the first ≤3 always-bonus services (deduped, live-only, bonus_services order) that get their
// own dedicated per-tech counter. Deduped so a repeated id can never double-count the display subtraction.
export function getDedicatedBonusServices() {
  const svcById = new Map((cfg().services || []).map(s => [s.id, s]));
  const out = [];
  for (const id of new Set(cfg().bonus_services || [])) {
    const s = svcById.get(id); if (!s) continue;
    // Prefer the service's own abbr; a service with none (legacy — new ones require it) falls back to a
    // short 4-char code from the label rather than a truncated long name.
    const abbr = (s.abbr || '').trim() || (s.label || '').trim().slice(0, 4) || '?';
    out.push({ id, abbr, label: s.label || s.abbr || id });
    if (out.length === 3) break;
  }
  return out;
}
// The general "+Nb" bonus a tech shows when dedicated counters are on: all bonus MINUS the dedicated
// add-ons. One source of truth so the turns board and the floor roster can never drift. dedSum ≤ bonus
// by construction (deduped ids), so the clamp is defensive, never load-bearing.
export function generalBonusCount(techTurns, dedServices) {
  const ded = techTurns.dedicated || {};   // harden against a caller that passes a non-live-tally object
  const dedSum = (dedServices || []).reduce((s, x) => s + (ded[x.id] || 0), 0);
  return Math.max(0, (techTurns.bonus || 0) - dedSum);
}
// Pure decision for the per-tech dedicated-counter display (v6.08). On iPad (≤1194) ONE service counter
// folds into the main turn box; the rest roll into +Nb. `merge` = show that inline line (and the caller
// subtracts ONLY techDed[0] from +Nb so the others don't vanish); `showColumn` = the desktop separate
// column. A tech who does none of the dedicated services (techDedLen 0) gets neither.
export function turnsDedDisplayPlan(onTablet, showDedicated, techDedLen) {
  const merge = !!onTablet && !!showDedicated && techDedLen > 0;
  return { merge, showColumn: !!showDedicated && !onTablet };
}
export function isHalfService(serviceId) { return (cfg().half_services || []).includes(serviceId); }
export function saveHalfServices(ids) { dispatch('config.set', { key: 'half_services', value: ids }); }

// Pure turn classifier (Item D). Honors the half/bonus on-off toggles, the by-cost / by-service
// methods (both may be active → OR'd), and the owner-selectable precedence. A service-list match
// classifies even when UNPRICED (so an always-bonus service reads 'bonus' at $0, as before);
// amount<=0 with no service match → 'unpriced' (not counted). Flags are injected (isBonusSvc/
// isHalfSvc) so it's testable without app state.
export function classifyAmount(amount, serviceId, c, flags) {
  const isBonusSvc = !!(flags && flags.isBonusSvc);
  const isHalfSvc  = !!(flags && flags.isHalfSvc);
  const svcBonus  = c.bonusEnabled && c.bonusByService && isBonusSvc;
  const svcHalf   = c.halfEnabled  && c.halfByService  && isHalfSvc;
  // "$X or less" cutoffs. The bands are NON-overlapping (half sits strictly above the bonus cutoff),
  // so bonus always wins the low end and half is "above bonus, up to its own cutoff".
  const bonusByCostOn = c.bonusEnabled && c.bonusByCost;
  const costBonus = bonusByCostOn && amount > 0 && amount <= c.bonusMax;
  const halfLo    = bonusByCostOn ? c.bonusMax : 0;
  const costHalf  = c.halfEnabled && c.halfByCost && amount > halfLo && amount <= c.halfMax;
  const costFull  = amount > 0 && !costBonus && !costHalf;   // priced, above the active cutoffs
  if (amount <= 0 && !svcBonus && !svcHalf) return 'unpriced';
  const bonus = svcBonus || costBonus;
  const half  = svcHalf  || costHalf;
  if (c.precedence === 'highestValue') {
    if (costFull) return 'full';
    if (half) return 'half';
    if (bonus) return 'bonus';
    return 'full';
  }
  if (c.precedence === 'costWins') {
    if (amount > 0) {
      if (costBonus) return 'bonus';
      if (costHalf) return 'half';
      return 'full';
    }
    if (svcBonus) return 'bonus';
    if (svcHalf) return 'half';
    return 'unpriced';
  }
  // 'bonusFirst' (default): bonus beats half beats full
  if (bonus) return 'bonus';
  if (half) return 'half';
  return 'full';
}

export function classifyTurn(cost, serviceId) {
  return classifyAmount(cost || 0, serviceId, getTurnConfig(), {
    isBonusSvc: isAlwaysBonusService(serviceId),
    isHalfSvc: isHalfService(serviceId),
  });
}

// Status-aware class: an unpriced service counts via its EXPECTED price (baseCost) — reclassified to
// the real value once a price is entered. WHEN it starts counting depends on config.countOnAssign:
//   on  (default) → as soon as it's assigned, at ANY status (waiting / in service / done)
//   off           → only once it's DONE ('complete') — the earlier count-at-Done behavior
// Either way, no base price + no entered price → 'unpriced' (not counted; the board shows a "?").
// A comp keeps its real a.cost, so it classifies by that. This NEVER writes a.cost.
export function turnClassOf(a) {
  if (!a) return 'unpriced';
  const c = getTurnConfig();
  const priced = (a.cost || 0) > 0;
  const countEarly = c.countOnAssign || a.status === 'complete';
  const expected = priced ? a.cost : (countEarly ? (svc(a.serviceId)?.baseCost || 0) : 0);
  return classifyAmount(expected || 0, a.serviceId || '', c, {
    isBonusSvc: isAlwaysBonusService(a.serviceId),
    isHalfSvc: isHalfService(a.serviceId),
  });
}

// The grey "~N" provisional cue applies ONLY to a number-bearing (full/half) turn counted from the
// expected price on a done/awaiting-price service that isn't priced yet — the number may shift when a
// real price lands. A 'bonus' shows the word "Bonus" (keeps its teal pill), and 'unpriced' shows '?'.
export function isEstimatedTurn(a, tt) {
  const countEarly = getTurnConfig().countOnAssign || a.status === 'complete';
  return (a.cost || 0) === 0 && countEarly && (tt === 'full' || tt === 'half');
}

// The rotation, excluding any ids that are blank or belong to deactivated staff
// (a tech deactivated after being added to the rotation must not linger on the
// grid / in suggestions). turns_order self-heals on the next roster edit.
export function getActiveTurnsOrder() { return cfg().turns_order.filter(id => id && typeof id === 'string' && isStaffActive(id)); }

export function getActiveTechEntries(staffId) {
  return q().filter(e => e.status === 'inservice' && (e.assignments||[]).some(a => a.techId === staffId && getAssignmentStatus(e, a) === 'inservice'));
}

export function getTechAllAssignments(techId) {
  const today = new Date(); today.setHours(0,0,0,0);
  const result = [];
  q().forEach(e => {
    const d = new Date(e.checkinTime);
    if (d < today) return;
    (e.assignments||[]).forEach(a => { if (a.techId === techId) result.push({ entry: e, assignment: a }); });
  });
  result.sort((a, b) => {
    const ta = a.assignment.assignedAt || new Date(a.entry.checkinTime).getTime();
    const tb = b.assignment.assignedAt || new Date(b.entry.checkinTime).getTime();
    return ta - tb;
  });
  return result;
}

// Manual "skip a turn": records a phantom full turn for a tech (no customer) so the
// rotation advances past them. Stored per-day in config.turns_skips, counted like a full
// turn, and shown as a removable greyed slot in the grid.
export const todaySkips = techId => (cfg().turns_skips || []).filter(s => s.techId === techId && localDateStr(new Date(s.at)) === todayStr());
export function skipTurnForTech(techId) {
  if (!techId) return;
  const kept = (cfg().turns_skips || []).filter(s => localDateStr(new Date(s.at)) === todayStr());   // prune older days
  dispatch('config.set', { key: 'turns_skips', value: [...kept, { id: 'skip-' + Date.now(), techId, at: new Date().toISOString() }] });
  renderTurns(); showToast('Turn skipped');
}
export function skipTurnFromModal() { const id = turnsAssignTarget?.techId; closeTurnsAssignModal(); skipTurnForTech(id); }
export function removeTurnSkip(skipId) {
  dispatch('config.set', { key: 'turns_skips', value: (cfg().turns_skips || []).filter(s => s.id !== skipId) });
  renderTurns();
}

export function getTechTurns(techId) {
  let full = 0, half = 0, bonus = 0, unknown = 0;
  // Per-serviceId tally of bonus turns, set-agnostic (every bonus turn keyed by its service). The
  // display reads only the ≤3 dedicated services out of this; keeping it uncapped decouples the count
  // from the "which 3" logic and keeps Σ(dedicated over the 3) ≤ bonus by construction.
  const dedicated = {};
  getTechAllAssignments(techId).forEach(({ assignment: a }) => {
    const t = turnClassOf(a);
    if (t === 'full') full++;
    else if (t === 'half') half += 0.5;
    else if (t === 'bonus') { bonus++; if (a.serviceId) dedicated[a.serviceId] = (dedicated[a.serviceId] || 0) + 1; }
    else if (t === 'unpriced') unknown++;   // assigned but can't be counted yet (no base/typed price) → "?" on the board
  });
  full += todaySkips(techId).length;   // each manual skip counts as a full turn
  return { full, half, bonus, total: full + half, unknown, dedicated };
}

// Billed today = a tech's assignment costs for work PERFORMED (Complete OR Paid): the tech earns the
// turn when the work is done, regardless of payment. ONE helper so the technician cell and the
// sidebar's "Services billed today" bar can never disagree.
export function billedFromAssignments(items) {
  return (items || []).reduce((sum, it) => { const ast = getAssignmentStatus(it.entry, it.assignment); return sum + ((ast === 'complete' || isPaidStatus(ast)) ? (it.assignment.cost || 0) : 0); }, 0);
}
export function techBilledToday(techId) { return billedFromAssignments(getTechAllAssignments(techId)); }
// The sidebar's "Services billed today": every rostered technician (Off / On-break included), summed from
// their ASSIGNMENTS — never from rendered rows — so hiding Off technicians on the board can't shrink it.
export function turnsBilledTodayTotal() { return getActiveTurnsOrder().reduce((s, id) => s + techBilledToday(id), 0); }
// Renders NOTHING when Totals is off (a privacy state: the amount must not even sit in the DOM). No amount
// in any title / aria-label either — those surface on hover and to screen readers.
export function turnsBilledBarHtml(total, { show = true } = {}) {
  if (!show) return '';
  return `<div class="turns-billed turns-billed-panel"><span class="turns-billed-label">Services billed today</span><span class="turns-billed-amt">${escHtml(money(total))}</span></div>`;
}
// Sidebar column width (device-local). One column now, so the range is narrower than the old two-column
// panel (260–680): a width saved by the old layout clamps instead of swallowing the board.
export const TURNS_SIDE_W = { def: 300, min: 240, max: 460 };
export function clampTurnsSideW(v) {
  const n = Math.round(parseFloat(v));
  if (!Number.isFinite(n)) return TURNS_SIDE_W.def;
  return Math.max(TURNS_SIDE_W.min, Math.min(TURNS_SIDE_W.max, n));
}

// ── Item 3: don't recommend a tech holding a still-waiting (assigned, not-started) customer ──
// A tech reads "Available" while a customer is assigned-but-waiting; these keep such a tech out of the
// suggestions AND the "Next up" badge — but if EVERY available tech is holding someone, the pool falls
// back to the full set so there's always a who's-next (owner's rule).
export function _hasPendingAssignment(statuses) { return (statuses || []).some(s => s === 'waiting'); }
export function techHasPendingAssignment(techId) {
  return _hasPendingAssignment(getTechAllAssignments(techId).map(({ entry, assignment }) => getAssignmentStatus(entry, assignment)));
}
export function _dropHolders(ids, holdsFn) {
  const kept = (ids || []).filter(id => !holdsFn(id));
  return kept.length ? kept : (ids || []);
}
// Who the "Next" badge names: the Available/Assigned tech with the fewest turns; a tie goes to the higher row
// (strictly-fewer scan top-down); techs holding a still-waiting customer are skipped unless that would leave
// nobody. This drives the Turns board badge. The "Assign to" button's regular-service ranking in
// suggestTechsForEntry (`pick`) and floorplan.js's roster accent (off-limits) are separate copies of the same
// rule; test/turn-assign-follows-next.test.js pins that all three agree — change one, change them all.
export function nextUpTechId(order = getActiveTurnsOrder()) {
  const avail = _dropHolders((order || []).filter(sid => { const l = getTechStatusColor(sid).label; return l === 'Available' || l === 'Assigned'; }), techHasPendingAssignment);
  let nextId = null, fewest = Infinity;
  for (const sid of avail) { const tt = getTechTurns(sid).total; if (tt < fewest) { fewest = tt; nextId = sid; } }
  return nextId;
}

export function getTechStatusColor(staffId) {
  if (cfg().turns_off.includes(staffId))   return { bg: '#f3f4f6', text: '#9ca3af', label: 'Off' };
  if (cfg().turns_break.includes(staffId)) return { bg: '#f5c870', text: '#3a2800', label: 'On Break' };
  if (getActiveTechEntries(staffId).length > 0) return { bg: '#fa746f', text: '#fff', label: 'In Service' };
  // Assigned but not started: the tech holds a waiting customer (given a customer, hasn't begun) — shown
  // distinct from a truly idle "Available" tech. The rotation math still treats them as a Next-up candidate
  // (the candidate filters accept 'Assigned'); this label only changes the roster chip.
  if (techHasPendingAssignment(staffId)) return { bg: '#3b7dd8', text: '#fff', label: 'Assigned' };
  return { bg: '#2a7a4f', text: '#fff', label: 'Available' };
}

// ── Suggestion engine ─────────────────────────────
// Can this tech perform this service? An empty (or absent) service menu = does everything.
export function _techDoesService(st, serviceId) {
  if (!st) return false;
  const list = st.services;
  return !list || list.length === 0 || list.includes(serviceId);
}
// Split the service catalog into what this tech CAN vs CAN'T do (for the tech-status popup's two columns).
// Empty/absent menu = does everything, so unavailable is empty. Catalog order is preserved in both lists.
export function _techServiceSplit(st, catalog) {
  const all = (catalog || []).filter(s => s && s.id);
  const list = st && st.services;
  if (!list || list.length === 0) return { available: all, unavailable: [] };
  const set = new Set(list);
  return { available: all.filter(s => set.has(s.id)), unavailable: all.filter(s => !set.has(s.id)) };
}
export function suggestTechForService(serviceId) {
  const order = getActiveTurnsOrder();
  if (order.length === 0) return null;
  const isBonus = isAlwaysBonusService(serviceId);
  const eligible = order.filter(id => {
    const st = staffById(id);
    if (!st) return false;
    if (cfg().turns_break.includes(id) || cfg().turns_off.includes(id)) return false;
    if (!_techDoesService(st, serviceId)) return false;   // skills checked FIRST — never suggest a tech who can't do it
    return getActiveTechEntries(id).length === 0;
  });
  if (eligible.length === 0) return null;
  const pool = _dropHolders(eligible, techHasPendingAssignment);   // skip techs holding a waiting customer (fallback if all are)
  // Fewest turns → (for a bonus service) fewest bonus turns → rotation order.
  pool.sort((a, b) => {
    const ta = getTechTurns(a), tb = getTechTurns(b);
    if (ta.total !== tb.total) return ta.total - tb.total;
    if (isBonus && ta.bonus !== tb.bonus) return ta.bonus - tb.bonus;
    return order.indexOf(a) - order.indexOf(b);
  });
  const best = pool[0];
  return { techId: best, techName: staffById(best)?.name || '?' };
}
// ── Coordinated per-customer suggestions (one tech per service) ───────────────
// Preference ranking for regular services — most preferred (largest) first. The
// most-preferred service is handed to the next-up (fewest-turns) tech, so for a regular service the
// button names whoever the "Next" badge names. Wax / add-on are bonus: handed out FIRST, to the free tech
// who can do them with the fewest turns → fewest add-ons (v5.81). Since 2026-12-10 regular work is pure
// rotation — wax-capable techs are no longer kept off it (that reserve starved them of turns while the
// badge kept pointing at them).
const SERVICE_PREF_ORDER = ['fullset','fill','dip','manicure','pedicure','polishchange','kidpedicure'];
const servicePrefRank = id => { const i = SERVICE_PREF_ORDER.indexOf(id); return i === -1 ? SERVICE_PREF_ORDER.length : i; };
// A limited bonus tech = a RESTRICTED menu that includes a bonus service (a wax-capable specialist; a tech
// with an empty menu does everything and is not flagged). Only the ★ preferred-tech nudge uses this now —
// regular suggestions no longer keep these techs off regular work.
function isLimitedBonusTech(id) {
  const st = staffById(id); if (!st) return false;
  const list = st.services || [];
  return list.length > 0 && list.some(s => isAlwaysBonusService(s));
}

// W2-4 preferred-tech NUDGE (pure core). The caller has already confirmed `prefId` is ELIGIBLE
// (checked-in, not off/break, free, passed dropHolders). Given the customer's still-needed services,
// returns the ONE { techId, serviceId } to hand the preferred tech first, or null (no nudge → pure
// fairness). `canDo(sid)` = can the preferred tech do sid. If the preferred tech is a limited-bonus
// specialist and the customer needs a bonus service they can do, hand them THAT (so pre-assigning them
// a regular line doesn't strand a bonus service only they can take); otherwise their highest-preference
// doable service. Never changes turn counts — only which tech is suggested.
export function nudgeDecision(prefId, need, { canDo, isBonusSvc, isLimitedBonus, prefRank }) {
  if (!prefId) return null;
  const doable = (need || []).filter(sid => canDo(sid));
  if (!doable.length) return null;
  const byPref = arr => [...arr].sort((a, b) => prefRank(a) - prefRank(b));
  if (isLimitedBonus) {
    const bonus = doable.filter(isBonusSvc);
    if (bonus.length) return { techId: prefId, serviceId: byPref(bonus)[0] };
  }
  return { techId: prefId, serviceId: byPref(doable)[0] };
}

// For ONE customer: suggest a DIFFERENT tech for each still-waiting, unassigned service. A ★ preferred
// tech (if eligible right now) gets one service first, flagged `preferred`; bonus services then go out
// by fewest turns → fewest add-ons → order; regular services follow in preference order, each to the
// fewest-turns tech (the same ranking nextUpTechId uses for the badge). No tech is reused within the customer,
// so a guest's 2nd/3rd service names the next technician in rotation, not "Next" again.
// Returns { serviceId: { techId, techName, preferred? } }.
export function suggestTechsForEntry(entry) {
  const out = {};
  if (!entry) return out;
  const order = getActiveTurnsOrder();
  if (!order.length) return out;
  const need = (entry.services || []).filter(sid => {
    const a = (entry.assignments || []).find(x => x.serviceId === sid);
    const st = a ? getAssignmentStatus(entry, a) : 'waiting';
    return st === 'waiting' && !(a && a.techId);
  });
  if (!need.length) return out;
  const eligibleBase = _dropHolders(   // skip techs holding a waiting customer (fallback if all are)
    order.filter(id => !cfg().turns_break.includes(id) && !cfg().turns_off.includes(id) && getActiveTechEntries(id).length === 0),
    techHasPendingAssignment);
  const used = new Set();
  const canDo = (id, sid) => _techDoesService(staffById(id), sid);
  // Regular: fewest turns → rotation order (exactly the "Next" badge). Bonus: fewest turns → fewest add-ons → order.
  const pick = (sid, bonus) => {
    const cands = eligibleBase.filter(id => !used.has(id) && canDo(id, sid));
    if (!cands.length) return null;
    cands.sort((a, b) => {
      const ta = getTechTurns(a), tb = getTechTurns(b);
      return ta.total - tb.total || (bonus ? ta.bonus - tb.bonus : 0) || order.indexOf(a) - order.indexOf(b);
    });
    return cands[0];
  };
  const assign = (sid, bonus) => { const id = pick(sid, bonus); if (id) { used.add(id); out[sid] = { techId: id, techName: staffById(id)?.name || '?' }; } };
  // W2-4 nudge: if this customer has an explicit preferred tech who is ELIGIBLE right now, hand them
  // one of the customer's needed services first; the fairness passes below fill the rest. Only reorders
  // suggestions — turn counts are untouched, and an ineligible preferred tech silently falls back.
  let needList = need;
  const prefId = preferredTechIdFor(entry.phone);
  if (prefId && eligibleBase.includes(prefId)) {
    const nd = nudgeDecision(prefId, needList, {
      canDo: sid => canDo(prefId, sid),
      isBonusSvc: isAlwaysBonusService,
      isLimitedBonus: isLimitedBonusTech(prefId),
      prefRank: servicePrefRank,
    });
    if (nd) { used.add(nd.techId); out[nd.serviceId] = { techId: nd.techId, techName: staffById(nd.techId)?.name || '?', preferred: true }; needList = needList.filter(s => s !== nd.serviceId); }
  }
  needList.filter(sid => isAlwaysBonusService(sid)).forEach(sid => assign(sid, true));
  needList.filter(sid => !isAlwaysBonusService(sid))
    .sort((a, b) => servicePrefRank(a) - servicePrefRank(b))
    .forEach(sid => assign(sid, false));
  return out;
}

function buildSuggestions() {
  const suggestions = {};
  q().filter(e => !isPaidStatus(e.status)).forEach(e => { suggestions[e.id] = suggestTechsForEntry(e); });
  return suggestions;
}

// Accept a suggested tech for ONE service: assign it (status stays waiting) and
// open the assign/price modal so the front desk can price it, then advance to
// In Service or just save while still waiting.
export function acceptSuggestion(entryId, serviceId) {
  const entry = q().find(e => String(e.id) === String(entryId));
  if (!entry) return;
  // Check the cross-device lock BEFORE writing: this function saves the whole ticket, and the modal it opens
  // would only discover afterwards that another device has the ticket open.
  if (blockIfTicketOpenElsewhere(entry)) return;
  const sug = suggestTechsForEntry(entry)[serviceId];
  if (!sug) { showToast('No available technician to suggest right now.'); return; }
  if (!entry.assignments) entry.assignments = [];
  let a = entry.assignments.find(x => x.serviceId === serviceId);
  if (!a) { a = { serviceId, status: 'waiting' }; entry.assignments.push(a); }
  a.techId = sug.techId;
  applyAssignmentStatus(a, 'waiting');
  if (!a.assignedAt) a.assignedAt = Date.now();
  dispatch('queue.upsert', { entry });
  showGroupAssignModal(String(entryId));
}
function acceptBtnHtml(entryId, serviceId, techName, preferred) {
  // onpointerdown stop: otherwise the card's drag engine arms pendingEntry on this tap,
  // then hijacks the first scroll gesture inside the modal we open (freezes scrolling).
  // pointer-events:auto: the card body is pointer-events:none so the whole card is one drag/tap target.
  const who = escHtml(techName);
  // A ★ preferred-technician pick says so. The gold ★ (the same amber as the ★ chip beside the guest's name) is the
  // visible cue — it sits BEFORE the name because the button truncates from the right. title (mouse hover) and
  // aria-label (VoiceOver) are extras; a sighted iPad user has neither, so never rely on them.
  const label = preferred ? `Assign to <span class="turns-assign-star" aria-hidden="true">★</span> ${who}` : `Assign to ${who}`;
  const a11y = preferred ? ` title="Preferred technician" aria-label="Assign to ${who}, preferred technician"` : '';
  return ` <button type="button"${a11y} onpointerdown="event.stopPropagation()" onclick="event.stopPropagation();acceptSuggestion('${entryId}','${serviceId}')" style="pointer-events:auto" class="turns-assign-btn">${label}</button>`;
}

// ── Technician cell: status palette, initials, 2×2 counter square ─────────────
// Turns-local palette (light fill + dark outline per status). The avatar bubble IS the status indicator. This
// replaces the old inline avPres; getTechStatusColor (Floor Plan / Queue / staff app / status menu) is untouched.
// The words never change: "Working now" must not share a word with the green card state "In Service".
const TURNS_TECH_PALETTE = {
  'Available':  { key: 'avail',    word: 'Available',   line: '#047857', fill: 'rgba(16,185,129,0.16)',  chip: 'rgba(16,185,129,0.14)',  text: '#065f46' },
  'In Service': { key: 'service',  word: 'Working now', line: '#be123c', fill: 'rgba(225,29,72,0.12)',   chip: 'rgba(225,29,72,0.10)',   text: '#9f1239' },
  'On Break':   { key: 'break',    word: 'On break',    line: '#b45309', fill: 'rgba(245,158,11,0.20)',  chip: 'rgba(245,158,11,0.16)',  text: '#92400e' },
  'Off':        { key: 'off',      word: 'Off',         line: '#71717a', fill: 'rgba(161,161,170,0.20)', chip: 'rgba(161,161,170,0.18)', text: '#52525b' },
  'Assigned':   { key: 'assigned', word: 'Assigned',    line: '#1e5aa8', fill: 'rgba(59,125,216,0.14)',  chip: 'rgba(59,125,216,0.12)',  text: '#1e5aa8' },
};
export function turnsTechPalette(label) { return TURNS_TECH_PALETTE[label] || TURNS_TECH_PALETTE.Available; }
export function turnsInitials(name) {
  const parts = String(name == null ? '' : name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = Array.from(parts[0])[0], last = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : '';
  return (first + last).toUpperCase();
}
// Four cells, each ALWAYS in its own place (so a number never jumps): turns · "?" / "+Nb" · add-on. A half
// total reads "10.5t" in the same cell (sized for 3 digits + .5), tinted amber. An empty cell still occupies
// its place. The add-on cell shows ABBR+count; a zero stays visible (muted) so the desk can see a technician
// who does the add-on but has none yet.
export function turnsCountersHtml({ total = 0, unknown = 0, bonus = 0, addon = null } = {}) {
  const half = !Number.isInteger(total) && total > 0;
  const turn = `<span class="turns-ctr-turn${half ? ' is-half' : ''}${total > 0 ? '' : ' is-zero'}" title="Turns">${total > 0 ? total : 0}t</span>`;
  const q = unknown > 0 ? `<span class="turns-ctr-q" title="Has assigned service(s) with no price yet">?</span>` : `<span class="turns-ctr-q"></span>`;
  const b = bonus > 0 ? `<span class="turns-ctr-bonus" title="Bonus turns">+${bonus}b</span>` : `<span class="turns-ctr-bonus"></span>`;
  const a = addon ? `<span class="turns-ctr-addon${addon.n > 0 ? '' : ' is-zero'}" title="${escHtml(addon.label)} — bonus add-on">${escHtml(addon.abbr)}${addon.n}</span>` : `<span class="turns-ctr-addon"></span>`;
  return `<div class="turns-ctr" role="group" aria-label="Turn counts">${turn}${q}${b}${a}</div>`;
}
// The whole top block (avatar + status word + billed $) is ONE button → a finger-sized target; the status
// menu positions itself from event.currentTarget, so the onclick stays on this same element.
// The service the tech is actively on right now = their longest-running In-Service assignment
// (same pick as the floor's pickTechTimingAssignment, kept local to avoid a turns↔floorplan import cycle).
function techActiveServiceInfo(staffId) {
  let best = null, bestMs = -1;
  for (const e of getActiveTechEntries(staffId)) {
    for (const a of (e.assignments || [])) {
      if (a.techId === staffId && a.status === 'inservice') {
        const ms = liveAssignmentMs(a) || 0;
        if (ms > bestMs) { bestMs = ms; best = a; }
      }
    }
  }
  return best ? serviceTimeInfo(best) : null;
}
export function turnsTechCellHtml({ staffId, st, pal, isNextUp, billed, counters }) {
  const name = escHtml(st.name || '');
  const avatar = st.photo ? `<img src="${escHtml(st.photo)}" class="turns-av-img" alt="">` : `<span class="turns-av-ini">${escHtml(turnsInitials(st.name))}</span>`;
  const nextBadge = isNextUp ? `<span class="turns-next-badge"><span class="material-symbols-outlined">arrow_upward</span>Next</span>` : '';
  // v6.56: the active-service timer (elapsed ▸ ~this tech's usual) on the tech card itself — shown on BOTH
  // the Turns rotation board and the Floor Plan roster (this one renderer feeds both). Nothing when idle.
  const _sti = techActiveServiceInfo(staffId);
  const timerHtml = _sti ? `<span class="turns-tech-timer" title="Time on the current service vs this tech’s usual" style="color:${turnsTimerColor(_sti.color)}">${_sti.text}</span>` : '';
  return `<div class="turns-tech-cell" style="--tp-line:${pal.line};--tp-fill:${pal.fill};--tp-chip:${pal.chip};--tp-text:${pal.text}">
    <button type="button" class="turns-tech-top" onclick="showTechStatusMenu(event,'${staffId}','turns')" aria-label="${name}, ${pal.word}${isNextUp ? ', next up' : ''} — open status menu"><span class="turns-av">${avatar}</span><span class="turns-tech-meta">${nextBadge}<span class="turns-status"><span class="turns-dot"></span><span class="turns-status-word">${pal.word}</span></span><span class="turns-billed turns-tech-billed">$${billed.toFixed(0)}</span>${timerHtml}</span></button>
    <div class="turns-tech-name" title="${name}">${name}</div>
    ${counters}
  </div>`;
}

// ── Turn cards (slice 3): state classes, badge kinds, labels, link chips ───────────────────────────────
// Fill / border / text colours live in CSS classes (.tc-wait|service|done|await|paid on :root --turn-* tokens), never
// inline, so the five themes and the drag clone (which lives on <body>) read the same values. Text sizes are the
// CURRENT ones (owner condition, 2026-12-09): name 11 semibold, detail 10, timer 10 bold, meta 9, Appt 8, badge 11 bold.
export function turnsCardKey(ss) {
  return isPaidStatus(ss) ? 'paid' : ss === 'awaiting' ? 'await' : ss === 'complete' ? 'done' : ss === 'inservice' ? 'service' : 'wait';
}
// Same precedence the old inline pill style had: estimate · half · bonus · "?" · counted.
export function turnsBadgeKind(tt, label, estimated) {
  return estimated ? 'est' : tt === 'half' ? 'half' : tt === 'bonus' ? 'bonus' : label === '?' ? 'q' : 'count';
}
// A short word, never a button (the whole card is the one button → Assign & Price). In service reads nothing.
export function turnsActionLabel(key) { return { wait: 'Assigned', done: 'Pay', await: 'Price', paid: 'Paid' }[key] || ''; }
// servicetime.js owns these colours for other screens and they fail 4.5:1 on the new fills; map them here only.
const TURNS_TIMER_COLORS = { '#2a7a4f': '#166534', '#b07a1a': '#8a4b00', '#c0392b': '#b91c1c', '#6b7280': '#4b5563' };
export const turnsTimerColor = c => TURNS_TIMER_COLORS[c] || c;
// "1/2": n = services on the ticket that have a technician, index = assignment order (assignedAt, then array order).
export function turnsLinkLabel(entry, assignment) {
  const list = ((entry && entry.assignments) || []).filter(x => x && x.techId);
  if (list.length < 2) return '';
  const order = list.map((x, i) => ({ x, i })).sort((p, q) => ((p.x.assignedAt || 0) - (q.x.assignedAt || 0)) || (p.i - q.i));
  const idx = order.findIndex(o => o.x === assignment || (assignment && o.x.id != null && o.x.id === assignment.id));
  return idx < 0 ? '' : (idx + 1) + '/' + list.length;
}
// The inside of a card <button>, shared by the live grid and the past-day view so the two cannot drift. `live` adds
// the timer, the short action label and the Appt pill; the past-day view passes live:false and a plain time as metaHtml.
function turnsCardInnerHtml({ e, a, key, tt, turnLabel, estimated, hideSvc, hideTime, partyLetter, partyColor, splitColor, live, metaHtml }) {
  const s = svc(a.serviceId);
  const svcLabel = s ? s.label : (e.services || []).map(sid => svc(sid)?.label || '?').join(', ');
  const costStr = a.cost ? '$' + Number(a.cost).toFixed(0) : '';
  const party = partyLetter != null ? `<span class="turns-party" style="background:${partyColor || '#888'}">${escHtml(partyLetter)}</span>` : '';
  const linkTxt = splitColor ? turnsLinkLabel(e, a) : '';
  const link = linkTxt ? `<span class="turns-link" title="Same customer — multiple services" style="background:${splitColor}">${linkTxt}</span>` : '';
  const bdg = turnLabel ? `<span class="turns-bdg k-${turnsBadgeKind(tt, turnLabel, estimated)} text-[11px] font-headline font-bold"${estimated ? ' title="Estimated from the service’s expected price — updates when a real price is entered"' : ''}>${turnLabel}</span>` : '';
  const sti = live && !hideTime ? serviceTimeInfo(a) : null;
  const timer = sti ? `<span class="text-[10px] font-bold truncate" style="color:${turnsTimerColor(sti.color)}">${sti.text}</span>` : '';
  const act = live ? turnsActionLabel(key) : '';
  const actHtml = act ? `<span class="turns-card-act text-[10px] font-bold">${act}</span>` : '';
  const r3 = timer || actHtml ? `<div class="flex items-center justify-between gap-1 leading-tight">${timer || '<span></span>'}${actHtml}</div>` : '';
  const appt = live && e.isAppointment ? `<span class="turns-appt" title="Booked appointment"><span class="material-symbols-outlined">event</span>Appt</span>` : '';
  // Worst case (party letter + "1/2" chip + a wide badge) leaves the name ~30px: the link chip then moves to the meta line.
  const linkInMeta = !!(party && link);
  const detail = [hideSvc ? null : svcLabel, a.station || null, costStr || null].filter(Boolean).map(escHtml).join(' · ');
  return `<div class="flex items-center justify-between gap-0.5 mb-0.5"><div class="flex items-center gap-0.5 min-w-0">${party}${linkInMeta ? '' : link}<span class="font-semibold text-[11px] truncate" title="${escHtml(e.name)}">${escHtml(e.name)}</span></div>${bdg}</div>
            <div class="text-[10px] leading-tight">${detail}</div>
            ${r3}
            <div class="flex items-center gap-1">${linkInMeta ? link : ''}<span class="turns-card-sub text-[9px]" style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${metaHtml}</span>${appt}</div>`;
}

// The Turns-board part of the Color key (account menu → Color key). Built from the same classes and palette the
// board uses, so a later colour edit updates the legend with it. No ids (it may be rendered more than once).
export function turnsColorKeyHtml() {
  const head = t => `<div class="text-[11px] font-headline font-bold uppercase tracking-widest text-on-surface-variant mb-2">${t}</div>`;
  const note = t => `<div class="text-[12px] font-body text-on-surface-variant mb-2.5" style="line-height:1.35">${t}</div>`;
  const row = (sw, text) => `<div class="inline-flex items-center gap-2 min-w-0">${sw}<span>${text}</span></div>`;
  const dot = key => { const p = turnsTechPalette(key); return `<span style="width:22px;height:22px;border-radius:50%;box-sizing:border-box;border:2px solid ${p.line};background:${p.fill};display:inline-block;flex-shrink:0"></span>`; };
  const sub = t => ` <span class="text-on-surface-variant" style="font-size:12px">${t}</span>`;
  const techNote = { Assigned: '— has a waiting customer' };
  const tech = ['Available', 'In Service', 'On Break', 'Off', 'Assigned'].map(k => row(dot(k), turnsTechPalette(k).word + (techNote[k] ? sub(techNote[k]) : ''))).join('');
  const chip = (cls, txt) => `<span class="${cls}" style="display:inline-block;flex-shrink:0;min-width:84px;text-align:center;padding:2px 8px;border-radius:8px;font-size:11px;font-weight:600">${txt}</span>`;
  const states = [['tc-wait', 'Waiting', 'not started — the card says “Assigned”'], ['tc-service', 'In service', 'being worked on — a timer runs'], ['tc-done', 'Done', 'finished, not paid — “Pay”'], ['tc-await', 'Awaiting price', 'technician will price — “Price”'], ['tc-paid', 'Paid', 'sale finished — “Paid”']]
    .map(([c, w, m]) => row(chip('turns-card ' + c, w), m)).join('');
  const bdg = (k, txt) => `<span class="turns-bdg k-${k} text-[11px] font-headline font-bold" style="margin-left:0">${txt}</span>`;
  // The counted and "?" badges take their colours from a card state, so the legend wraps them in one.
  const inState = (cls, html) => `<span class="${cls}" style="display:inline-flex">${html}</span>`;
  const badges = [[inState('tc-service', bdg('count', '3')), 'turn number (takes the card’s color)'], [bdg('half', '0.5'), 'half turn'], [bdg('bonus', 'Bonus'), 'bonus service'], [bdg('est', '~2'), 'estimate — no price entered yet'], [inState('tc-paid', bdg('q', '?')), 'needs a price']]
    .map(([b, m]) => row(b, m)).join('');
  const letter = `<span class="turns-party" style="background:#0f766e;margin-right:0">A</span>`;
  const link = `<span class="turns-link" style="background:#b45309;margin-right:0">1/2</span>`;
  const appt = (c, t) => `<span class="turns-appt-card${c}" style="display:inline-block;flex-shrink:0;min-width:84px;text-align:center;padding:2px 8px;border-radius:8px;font-size:11px;font-weight:600">${t}</span>`;
  const extras = [row(letter, 'same party (matching outline)'), row(link, 'same customer, service 1 of 2'),
    row(chip('turns-skip-card', 'Skipped'), 'a turn passed with no customer'),
    row(appt('', 'Next appt'), 'appointment coming up'), row(appt(' is-late', 'Late appt'), 'appointment is late')].join('');
  const next = `<span class="turns-next-badge"><span class="material-symbols-outlined">arrow_upward</span>Next</span>`;
  return `<div class="border-t border-surface-container-high pt-4">${head('Turns board')}
    ${note('The round picture shows the technician’s status — tap it to change it.')}
    <div class="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm font-body text-on-surface mb-3">${tech}</div>
    <div class="grid grid-cols-1 gap-y-2.5 text-sm font-body text-on-surface mb-3">${row(next, 'whose turn is next')}</div>
    ${note('The small square beside a technician’s name: <b>turns</b> · a <b>?</b> when a service has no price yet (or <b>+Nb</b> bonus turns) · the add-on count. Each number always sits in the same spot.')}
    ${note('Customer cards take their color from the service status; the word at the bottom right says where it stands.')}
    <div class="grid grid-cols-1 gap-y-2.5 text-sm font-body text-on-surface mb-4">${states}</div>
    ${note('On a card')}
    <div class="grid grid-cols-1 gap-y-2.5 text-sm font-body text-on-surface mb-4">${badges}</div>
    <div class="grid grid-cols-1 gap-y-2.5 text-sm font-body text-on-surface">${extras}</div></div>`;
}

// ── Render ────────────────────────────────────────
// renderTurns is called from checkout, status, check-in, calendar and photo code (often while this tab is
// hidden), so it must NEVER throw: each region is isolated and a failure is reported, not propagated —
// one broken region must not blank the rest of the board or abort the caller's own work.
function _renderRegion(name, fn) { try { fn(); } catch (err) { console.error('[turns] ' + name + ' failed', err); reportError('turns:' + name, err); } }
export function renderTurns() {
  _renderRegion('prefs', () => { _applyTurnsTextSize(); _applyTurnsTotals(); _applyTurnsTechColW(); _paintTurnsDisplay(); });
  _renderRegion('grid', renderTurnsTechGrid);
  _renderRegion('sidebar', renderTurnsQueue);
  _renderRegion('strip', () => { applyTurnsApptStripVisibility(); startTurnsApptRefresh(); });
}

// ── Per-device "$ billed" totals show/hide (Display pop-up) ───────────────────
// Device-local (like the text size) — hide each tech's billed dollar total on a
// shared screen so staff don't compare earnings. Applied as a panel class; the
// CSS hides .turns-billed. Turn counts stay visible.
let _turnsTotalsShow = localStorage.getItem('muse_turns_totals') !== '0';
function _applyTurnsTotals() {
  document.getElementById('panel-turns')?.classList.toggle('turns-hide-totals', !_turnsTotalsShow);
}
export function toggleTurnsTotals() {
  _turnsTotalsShow = !_turnsTotalsShow;
  localStorage.setItem('muse_turns_totals', _turnsTotalsShow ? '1' : '0');
  _applyTurnsTotals();
  renderTurnsBilledBar();
  _paintTurnsDisplay();
}

// NL5: hide/show clocked-out ("Off") technicians on the board (per device, like Totals/Appointments).
let _turnsHideOff = localStorage.getItem('muse_turns_hide_off') === '1';
export function toggleTurnsHideOff() {
  _turnsHideOff = !_turnsHideOff;
  localStorage.setItem('muse_turns_hide_off', _turnsHideOff ? '1' : '0');
  renderTurnsTechGrid();
  _paintTurnsDisplay();
}

// ── Per-device resizable technician column (desktop) ──────────────────────────
// The tech name/photo column is fixed width; on a wide desktop a long name gets cut off, so the
// right edge is draggable. Clamped so it can't collapse or swallow the board. Device-local (like
// the text size) and applied as a CSS var on #panel-turns so a live resize never rebuilds the grid
// (a rebuild would reset every lane's horizontal scroll).
// Default fits the avatar + "Working now" (88.8px measured at 10.5px) + the 2×2 counter square with ~8px to spare; at the minimum only
// "Working now" truncates (with an ellipsis — the word is the colour-blind backstop for the avatar tint).
const TURNS_TECHCOL_MIN = 208, TURNS_TECHCOL_MAX = 280, TURNS_TECHCOL_DEFAULT = 224;
export function _clampTechColW(px) {
  const n = Math.round(Number(px));
  return Number.isFinite(n) ? Math.max(TURNS_TECHCOL_MIN, Math.min(TURNS_TECHCOL_MAX, n)) : TURNS_TECHCOL_DEFAULT;
}
const turnsTechColW = () => _clampTechColW(parseInt(localStorage.getItem('muse_turns_techcol_w'), 10) || TURNS_TECHCOL_DEFAULT);
function _applyTurnsTechColW() { document.getElementById('panel-turns')?.style.setProperty('--turns-techcol-w', turnsTechColW() + 'px'); }
function setTurnsTechColW(px) { localStorage.setItem('muse_turns_techcol_w', String(_clampTechColW(px))); _applyTurnsTechColW(); }
// One in-flow seam per row (every row's seam resizes the one shared column). A single delegated listener —
// no per-render handlers and no pixel arithmetic. Dragging sets the CSS var live (no grid rebuild, so no
// lane loses its horizontal scroll); release saves; double-click resets.
// What releasing the seam does: no movement → nothing is saved (and the live preview is re-applied from storage);
// a real drag → clamp and save. Pure so it can be tested.
export function turnsSeamResult(startW, moved) {
  if (!Number.isFinite(moved) || moved === 0) return { persist: false, width: _clampTechColW(startW) };
  return { persist: true, width: _clampTechColW(startW + moved) };
}
(function initTurnsSeam() {
  let drag = null;
  document.addEventListener('pointerdown', e => {
    if (!(e.target.closest && e.target.closest('.turns-seam'))) return;
    e.preventDefault(); e.stopPropagation();   // never arm a card drag from here
    drag = { x: e.clientX, w: turnsTechColW() };
    document.body.style.userSelect = 'none';
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    document.getElementById('panel-turns')?.style.setProperty('--turns-techcol-w', _clampTechColW(drag.w + (e.clientX - drag.x)) + 'px');
  });
  const end = e => {   // pointerup OR pointercancel (an interrupted touch) — clean up + persist
    if (!drag) return;
    const moved = Number(e && e.clientX) ? e.clientX - drag.x : 0;
    const startW = drag.w; drag = null; document.body.style.userSelect = '';
    const r = turnsSeamResult(startW, moved);
    if (r.persist) setTurnsTechColW(r.width); else _applyTurnsTechColW();   // a plain click must not freeze today's default into storage
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  document.addEventListener('dblclick', e => { if (e.target.closest && e.target.closest('.turns-seam')) setTurnsTechColW(TURNS_TECHCOL_DEFAULT); });
})();


// ── Per-device Turns text size (C8) ───────────────
// Device-local (like muse_cal_hours) — the front-desk monitor can run Large while the
// iPad stays Standard. Applied as a panel class; the size overrides live in styles.css.
// Chosen in Display (Standard | Large). A smaller "Compact" size is a separate, later step.
const turnsLarge = () => localStorage.getItem('muse_turns_large') === '1';
function _applyTurnsTextSize() { document.getElementById('panel-turns')?.classList.toggle('turns-large', turnsLarge()); }
export function setTurnsLarge(on) {
  localStorage.setItem('muse_turns_large', on ? '1' : '0');
  _applyTurnsTextSize(); _paintTurnsDisplay();
}

// ── Upcoming appointments on the Turns sheet ──────────────────────────────────
// Strip = the "Upcoming" row (switched in Display, device-local).
// In-grid note = an always-on amber card in a tech's next-turn slot when their next
// upcoming appt is ≤30 min away. Data comes from window.apptsForTurns() (calendar.js),
// which already filters to upcoming-only (not passed / no-show / checked-in).
let _turnsApptTimer = null;
let _turnsApptShow = localStorage.getItem('muse_turns_appts_show') === '1';
function turnsUpcomingAppts() { try { return window.apptsForTurns?.() || []; } catch { return []; } }

export function toggleTurnsApptStrip() {
  _turnsApptShow = !_turnsApptShow;
  localStorage.setItem('muse_turns_appts_show', _turnsApptShow ? '1' : '0');
  applyTurnsApptStripVisibility();
  _paintTurnsDisplay();
}
function applyTurnsApptStripVisibility() {
  const strip = document.getElementById('turns-appts-strip');
  const hide = !_turnsApptShow || !!turnsViewingHistory;
  if (strip) strip.classList.toggle('hidden', hide);
  if (!hide) renderTurnsApptStrip();
  // No height bookkeeping here: #panel-turns is a flex column (styles.css), so the board row below
  // absorbs the strip's height on its own and only the grid / side lists scroll.
}


// ── Toolbar pop-ups: Display ▾ and ⋯ (Slice 4) ────────────────────────────────
// Display gathers the board's view settings: what the customer cards show (saved to the signed-in user and
// synced, bubble-prefs.js) and — this device only — tech $ totals, Off techs, the Upcoming strip and the text
// size. ⋯ holds the day exports. Both pop-ups are body-level dialogs, created `hidden`, and listed in main.js
// MODAL_CLOSERS so Esc and a tab change close them; an outside tap closes them; opening one closes the other.
// The switches carry their state in aria-checked / aria-pressed (CSS draws from those), so an open pop-up is
// updated IN PLACE — never re-rendered — or a remote change landing mid-tap would swap the switch out from
// under the finger and drop keyboard focus.

// Off techs the Display filter is hiding: Off, and holding no live guest (a tech with a customer always shows).
function _turnsOffHidden(id, off) {
  return _turnsHideOff && off.includes(id) && !techHasPendingAssignment(id) && getActiveTechEntries(id).length === 0;
}
// The Display button carries no number (v6.38, owner: it was unclear what it meant). The board's own cues
// remain: the "N Off techs hidden" note, the missing $ on the cells, the missing card details.
function _turnsDisplayState() {
  return { totalsShow: _turnsTotalsShow, hideOff: _turnsHideOff, apptShow: _turnsApptShow,
    large: turnsLarge(), past: !!turnsViewingHistory, bubble: getBubblePrefs() };
}
const _tdpOn = s => { const b = s.bubble || {};
  return { time: !b.hideTime, tech: !b.hideTech, svc: !b.hideSvc, totals: !!s.totalsShow, off: !!s.hideOff, appts: !!s.apptShow }; };
const _tdpRow = (key, label, on, { help = '', past = false } = {}) =>
  `<button type="button" class="switch tdp-row${past ? ' tdp-dim' : ''}" role="switch" data-pref="${key}" aria-checked="${on ? 'true' : 'false'}" onclick="toggleTurnsDisplayPref('${key}')"><span class="tdp-label">${label}${help ? `<small>${help}</small>` : ''}${past ? '<small>Not used on past days</small>' : ''}</span><span class="switch-track" aria-hidden="true"></span></button>`;
export function turnsDisplayPopHtml(s) {
  const on = _tdpOn(s);
  return `<p class="turns-pop-head">Board display</p>
    <p class="tdp-group tdp-group-first">Just you · on every device</p>
    <p class="tdp-sub">Show on cards</p>
    ${_tdpRow('time', 'Service time', on.time, { past: s.past })}${_tdpRow('tech', 'Technician', on.tech)}${_tdpRow('svc', 'Service', on.svc)}
    <p class="tdp-group">This device · for everyone</p>
    ${_tdpRow('totals', 'Tech $ totals', on.totals)}
    ${_tdpRow('off', 'Hide Off techs', on.off, { help: 'A tech with a waiting or in-service guest still shows', past: s.past })}
    ${_tdpRow('appts', 'Upcoming appointments', on.appts, { past: s.past })}
    <p class="tdp-sub">Text size</p>
    <div class="tdp-seg" role="group" aria-label="Text size"><button type="button" data-size="std" aria-pressed="${s.large ? 'false' : 'true'}" onclick="setTurnsLarge(false)">Standard</button><button type="button" data-size="large" aria-pressed="${s.large ? 'true' : 'false'}" onclick="setTurnsLarge(true)">Large</button></div>`;
}
export function toggleTurnsDisplayPref(key) {
  if (key === 'time' || key === 'tech' || key === 'svc') toggleBubblePref(key);   // synced per user; the board re-renders from the store
  else if (key === 'totals') toggleTurnsTotals();
  else if (key === 'off') toggleTurnsHideOff();
  else if (key === 'appts') toggleTurnsApptStrip();
  _paintTurnsDisplay();
}
// Both buttons' open state and — while the pop-up is open — its switches. Runs on every board render, so a
// card-info change synced from another device shows too.
function _paintTurnsDisplay() {
  const s = _turnsDisplayState();
  document.getElementById('turns-display-btn')?.setAttribute('aria-expanded', _turnsPopOpen('turns-display-pop') ? 'true' : 'false');
  document.getElementById('turns-export-btn')?.setAttribute('aria-expanded', _turnsPopOpen('turns-export-pop') ? 'true' : 'false');
  const rows = document.getElementById('turns-display-rows');
  if (!rows || !_turnsPopOpen('turns-display-pop')) return;
  const on = _tdpOn(s);
  rows.querySelectorAll?.('[data-pref]').forEach(el => el.setAttribute('aria-checked', on[el.dataset.pref] ? 'true' : 'false'));
  rows.querySelectorAll?.('[data-size]').forEach(el => el.setAttribute('aria-pressed', (el.dataset.size === 'large') === s.large ? 'true' : 'false'));
}

export function turnsExportPopHtml() {
  return `<p class="turns-pop-head">Export this day</p>
    <button type="button" class="tep-item" onclick="turnsExportPick('csv')"><span class="material-symbols-outlined" aria-hidden="true">table_view</span>Export CSV</button>
    <button type="button" class="tep-item" onclick="turnsExportPick('pdf')"><span class="material-symbols-outlined" aria-hidden="true">picture_as_pdf</span>Export PDF</button>`;
}
export function turnsExportPick(kind) {
  closeTurnsExport();
  if (kind === 'pdf') exportTurnsPDF(); else exportTurnsCSV();
}

const _turnsPopOpen = id => { const el = document.getElementById(id); return !!el && !el.classList.contains('hidden'); };
function _turnsPopEl({ id, cardId, cardClass, label }) {
  let el = document.getElementById(id);
  if (el) return el;
  el = document.createElement('div');
  el.id = id; el.className = 'turns-pop hidden';
  el.innerHTML = `<div class="turns-pop-backdrop" data-pop-backdrop></div><div id="${cardId}" class="turns-pop-card glass-modal ${cardClass}" role="dialog" aria-label="${label}"></div>`;
  el.querySelector('[data-pop-backdrop]').addEventListener('click', closeTurnsPopups);
  document.body.appendChild(el);
  return el;
}
// Right-aligned under its button, clamped to the window; scrolls inside when the window is short.
function _placeTurnsPop(el, btn) {
  const card = el.querySelector('.turns-pop-card');
  const b = btn?.getBoundingClientRect?.();
  const top = b ? Math.round(b.bottom + 6) : 64;
  card.style.top = top + 'px';
  card.style.maxHeight = Math.max(160, window.innerHeight - top - 12) + 'px';
  const w = card.offsetWidth || 300;
  const right = b ? b.right : window.innerWidth - 16;
  card.style.left = Math.round(Math.max(8, Math.min(right - w, window.innerWidth - w - 8))) + 'px';
}
function _openTurnsPop(btn, pop, bodyHtml) {
  // Focus follows the keyboard only: a tap or click leaves it alone, so no focus ring is left on the iPad.
  let fromKeyboard = false; try { fromKeyboard = !!btn?.matches?.(':focus-visible'); } catch {}
  const wasOpen = _turnsPopOpen(pop.id);
  closeTurnsPopups();
  if (wasOpen) return;
  const el = _turnsPopEl(pop);
  const card = document.getElementById(pop.cardId);
  card.innerHTML = bodyHtml;
  el.classList.remove('hidden');
  _placeTurnsPop(el, btn);
  btn?.setAttribute?.('aria-expanded', 'true');
  if (fromKeyboard) card.querySelector('button')?.focus?.({ preventScroll: true });   // keyboard users land inside the pop-up
}
export function toggleTurnsDisplay(btn) {
  _openTurnsPop(btn, { id: 'turns-display-pop', cardId: 'turns-display-rows', cardClass: 'tdp-card', label: 'Board display' }, turnsDisplayPopHtml(_turnsDisplayState()));
}
export function toggleTurnsExport(btn) {
  _openTurnsPop(btn, { id: 'turns-export-pop', cardId: 'turns-export-menu', cardClass: 'tep-card', label: 'Export this day' }, turnsExportPopHtml());
}
function _closeTurnsPop(id, btnId) {
  const el = document.getElementById(id);
  const hadFocus = !!el && !el.classList.contains('hidden') && !!el.contains?.(document.activeElement);
  if (el) { el.classList.add('hidden'); el.style.display = ''; }
  const btn = document.getElementById(btnId);
  btn?.setAttribute('aria-expanded', 'false');
  if (hadFocus) btn?.focus?.({ preventScroll: true });   // Esc / a pick hands focus back to the button that opened it
}
export function closeTurnsDisplay() { _closeTurnsPop('turns-display-pop', 'turns-display-btn'); }
export function closeTurnsExport() { _closeTurnsPop('turns-export-pop', 'turns-export-btn'); }
// Floor Plan ⋯ menu (v6.56): same button/position as the Turns ⋯, but it holds the floor's own actions
// (Edit layout → the Layout Studio under v2). Reuses the Turns popover plumbing so Esc / tab / outside-tap close it.
export function floorMorePopHtml() {
  return `<p class="turns-pop-head">Floor plan</p>
    <button type="button" class="tep-item" onclick="floorMorePick('edit')"><span class="material-symbols-outlined" aria-hidden="true">edit</span>Edit layout</button>`;
}
export function toggleFloorMore(btn) {
  _openTurnsPop(btn, { id: 'floor-more-pop', cardId: 'floor-more-menu', cardClass: 'tep-card', label: 'Floor plan options' }, floorMorePopHtml());
}
export function floorMorePick(kind) {
  closeTurnsPopups();
  if (kind === 'edit') window.toggleFloorEdit?.();   // v2 → Layout Studio, v1 → edit mode (toggleFloorEdit routes both)
}
export function closeFloorMore() { _closeTurnsPop('floor-more-pop', 'floor-more-btn'); }
export function closeTurnsPopups() { closeTurnsDisplay(); closeTurnsExport(); closeFloorMore(); }
// A rotation or window resize would leave the card hanging off its (moved) button — close instead.
window.addEventListener?.('resize', () => { if (_turnsPopOpen('turns-display-pop') || _turnsPopOpen('turns-export-pop') || _turnsPopOpen('floor-more-pop')) closeTurnsPopups(); });

// ── Upcoming strip chips ──────────────────────────────────────────────────────
// One line per booking: time · guest · tech(s) and a tag — Late · Nm (red), Soon · Nm within 30 minutes
// (indigo, Muse's threshold), otherwise the first service (+N more). apptsForTurns gives the service
// LABELS joined with ", " (there is no abbreviation in that data). `text` + `more` render apart so a long
// service name is cut with an ellipsis while the "+N" stays readable; `label` is the whole tag in words.
export function turnsStripTag(a, now = Date.now()) {
  const mins = Math.round((a.startMs - now) / 60000);
  const word = text => ({ text, more: '', label: text });
  if (mins < 0) return { kind: 'late', ...word(`Late · ${-mins}m`) };
  if (mins === 0) return { kind: 'soon', ...word('Due now') };
  if (mins <= 30) return { kind: 'soon', ...word(`Soon · ${mins}m`) };
  const svcs = String(a.svc || '').split(', ').filter(Boolean);
  if (!svcs.length) return { kind: 'svc', ...word('Appointment') };
  const more = svcs.length > 1 ? `+${svcs.length - 1}` : '';
  return { kind: 'svc', text: svcs[0], more, label: svcs[0] + (more ? ' ' + more : '') };
}

export function renderTurnsApptStrip() {
  const host = document.getElementById('turns-appts-cards'); if (!host) return;
  // apptsForTurns gives one entry per technician on a booking — collapse them back to one chip per booking.
  const seen = new Map();
  turnsUpcomingAppts().forEach(a => {
    const k = a.apptId || (a.startMs + '|' + a.name);
    if (!seen.has(k)) seen.set(k, { startMs: a.startMs, name: a.name, svc: a.svc, techs: new Set(), apptId: a.apptId, notes: a.notes });
    if (a.techStaffId && a.techName) seen.get(k).techs.add(a.techName);   // the calendar's "Unassigned" placeholder is not a tech
  });
  const cards = [...seen.values()];
  const count = document.getElementById('turns-appts-count');
  if (count) { count.textContent = cards.length ? String(cards.length) : ''; count.hidden = !cards.length; }
  const now = Date.now();
  const html = !cards.length ? '<div class="turns-strip-empty">No upcoming appointments today.</div>' : cards.map(a => {
    const time = new Date(a.startMs).toLocaleTimeString([], { hour:'numeric', minute:'2-digit' });
    const tag = turnsStripTag(a, now);
    const techLbl = [...a.techs].join(', ') || 'No tech';
    const icon = tag.kind === 'svc' ? '' : '<span class="material-symbols-outlined" aria-hidden="true">schedule</span>';
    return `<button type="button" class="turns-strip-chip" title="${escHtml(`${time} · ${a.name} · ${techLbl} · ${tag.label}`)}" onclick="calEventClick(event,'${escAttrJs(a.apptId)}')"><span class="turns-strip-main"><span class="turns-strip-time">${escHtml(time)}</span><span class="turns-strip-name">${escHtml(a.name)}</span><span class="turns-strip-tech">· ${escHtml(techLbl)}</span></span><span class="turns-strip-tag ${tag.kind}">${icon}<span class="turns-strip-tag-txt">${escHtml(tag.text)}</span>${tag.more ? `<span class="turns-strip-tag-more">${tag.more}</span>` : ''}</span></button>`;
  }).join('');
  if (host.innerHTML === html) return;
  // Rebuilt on every store change and every minute: keep the sideways scroll where staff left it.
  const x = host.scrollLeft;
  host.innerHTML = html;
  host.scrollLeft = x;
}
export function turnsDueNoteCard(a, mins, slotH) {
  const time = new Date(a.startMs).toLocaleTimeString([], { hour:'numeric', minute:'2-digit' });
  const late = mins < 0;
  const label = late ? 'Late appt' : 'Next appt', when = late ? `${-mins}m late` : `in ${mins}m`;
  return `<div class="flex-shrink-0 w-[150px] px-1"><div class="turns-appt-card${late ? ' is-late' : ''} w-full rounded-xl px-2 py-1.5 text-left text-xs font-body" style="min-height:${slotH || 66}px">
    <div class="flex items-center justify-between gap-0.5" style="margin-bottom:2px"><div class="flex items-center gap-1 min-w-0"><span class="turns-appt-card-sub material-symbols-outlined" style="font-size:13px">notifications_active</span><span class="turns-appt-card-sub text-[9px] font-bold uppercase tracking-wide">${label}</span></div><span class="turns-appt-card-sub font-bold text-[11px]">${when}</span></div>
    <div class="font-semibold text-[11px] truncate">${escHtml(time)} · ${escHtml(a.name)}</div>
    <div class="turns-appt-card-sub text-[10px] leading-tight truncate">${escHtml(a.svc)}</div>
  </div></div>`;
}
function startTurnsApptRefresh() {
  if (_turnsApptTimer) return;
  _turnsApptTimer = setInterval(() => {
    const p = document.getElementById('panel-turns');
    if (!p || !p.classList.contains('active')) return;
    if (_turnsApptShow && !turnsViewingHistory) renderTurnsApptStrip();
    renderTurnsTechGrid();   // refresh the 30-min in-grid notes + countdowns
  }, 60000);
}

// "N Off techs hidden · Show" under the board while the Display filter hides someone (a filter that removes
// rows must never be silent).
export function turnsHiddenOffNoteHtml(n) {
  if (!(n > 0)) return '';
  return `<div class="turns-hidden-off"><span class="material-symbols-outlined" aria-hidden="true">visibility_off</span><span>${n} Off tech${n === 1 ? '' : 's'} hidden</span><button type="button" class="turns-hidden-off-btn" aria-label="Show Off techs" onclick="toggleTurnsHideOff()">Show</button></div>`;
}
// Queue count on the floor switcher: guests waiting or in service — exactly the Turns sidebar's two lists.
export function turnsQueueBadgeCount(queue) {
  const { waiting, inservice } = turnsSidebarMembers(queue);
  return new Set([...waiting, ...inservice].map(e => e.id)).size;
}

// ── Card hover: lift + focus on the card's party / customer (v6.40; every card since v6.42) ──
// Mouse only (docs/turns-overhaul/HOVER-PLAN.md). The state lives here and is written into the markup on every redraw,
// so another device's change or the 1-minute tick never makes a resting card bob or flicker. Every card lifts; resting
// on one focuses its group (turnsSpotGroup) from the board or the sidebar, wherever the group's cards are, and the focus
// stays while the pointer rests on the card (owner: no timeout). "Focus" here = the spotlight ("spot" in the code), not
// keyboard focus.
const TURNS_SPOT_IN_MS = 150, TURNS_SPOT_OUT_MS = 120;
const _TURNS_HOVER_HOSTS = ['turns-tech-grid', 'turns-waiting-list', 'turns-active-list'];
const _TURNS_HOVER_SEL = _TURNS_HOVER_HOSTS.map(id => `#${id} [data-hk]`).join(', ');
// The card under the pointer · the group in focus ('p:…' / 'c:…') · the timer that will show _turnsSpotPending (null = clear it).
let _turnsHoverKey = null, _turnsSpot = null, _turnsSpotTimer = null, _turnsSpotPending = null;
const _turnsHoverSurface = hk => (String(hk).startsWith('s:') ? 'side' : 'board');

// Every customer with 2+ services handed to technicians gets one link colour — the board's link chips and the
// focus outline (board and sidebar) read the same map.
export function turnsSplitColors(queue) {
  const tags = new Map();
  let n = 0;
  (Array.isArray(queue) ? queue : []).forEach(e => {
    if ((e.assignments || []).filter(a => a.techId).length >= 2) { tags.set(String(e.id), GROUP_COLORS[n % GROUP_COLORS.length]); n++; }
  });
  return tags;
}

// A card's group: its party, else its customer (every service they have). The one exception (owner, v6.42): a lone
// customer's one board service once paid and gone from the sidebar (turnsSidebarMembers) — nothing to match it with —
// only lifts.
export function turnsSpotGroup(e) {
  if (e.groupId) return 'p:' + e.groupId;
  const svc = e.assignments || [];
  const gone = isPaidStatus(e.status) && !svc.some(a => getAssignmentStatus(e, a) === 'inservice');   // a stale write can list a paid ticket again
  if (gone && svc.filter(a => a.techId).length <= 1) return null;   // one service on the board
  return 'c:' + e.id;
}
// card = { hk, group }; hk starts "b:" on the board, "s:" in the sidebar; spot = the group in focus (or null).
export function turnsHoverFlags(card, hoverKey, spot) {
  return { hover: !!card.hk && card.hk === hoverKey, spot: !!spot && card.group === spot };
}

// The classes + data attributes one card is drawn with; `seen.hovered` collects the card under the pointer, if drawn.
function _turnsHoverMarkup(card, color, seen) {
  const f = turnsHoverFlags(card, _turnsHoverKey, _turnsSpot);
  if (f.hover) seen.hovered = card;
  return {
    cls: (f.hover ? 'is-hover ' : '') + (f.spot ? 'is-spot ' : ''),
    attrs: ` data-hk="${escHtml(card.hk)}"` + (card.group ? ` data-group="${escHtml(card.group)}"` : '')
      + (card.group && color ? ` style="--spot-c:${escHtml(String(color))}"` : ''),   // no colour: the CSS uses the theme's
  };
}
// After a surface ('board' | 'side') is redrawn: re-apply the panel gate. If the card under the pointer is gone (paid,
// moved, removed on another device) drop the hover — the next pointer move decides again. If it is still there, read
// its group again: another device may have changed or dissolved it, and a resting pointer sends no new event.
function _turnsHoverFinish(surface, seen) {
  if (_turnsHoverKey && _turnsHoverSurface(_turnsHoverKey) === surface) {
    if (!seen.hovered) { turnsHoverReset(); return; }
    // Unchanged group → nothing (a wait under way keeps running); changed or gone → the usual wait / grace.
    _turnsHoverTo(seen.hovered);
  }
  _turnsHoverGate();
}
// One switch on the panel: on while a group is in focus (the CSS fades the rest of the board and zooms / outlines the
// group; turns-spot-customer outlines a customer's board cards, a party's carry their own) — never on a past day.
function _turnsHoverGate() {
  const panel = document.getElementById('panel-turns');
  if (!panel) return;
  const on = !!_turnsSpot && !turnsViewingHistory;
  panel.classList.toggle('turns-spot', on);
  panel.classList.toggle('turns-spot-customer', on && _turnsSpot.startsWith('c:'));
}
const _turnsHoverCard = el => {
  const d = el.dataset || {};
  return { hk: d.hk || '', group: d.group || null };
};
// A hover change between redraws: re-mark the cards already on screen (no re-render — that would re-scroll the lanes).
function _turnsHoverPaint() {
  _TURNS_HOVER_HOSTS.forEach(id => {
    document.getElementById(id)?.querySelectorAll('[data-hk]').forEach(el => {
      const f = turnsHoverFlags(_turnsHoverCard(el), _turnsHoverKey, _turnsSpot);
      el.classList.toggle('is-hover', f.hover);
      el.classList.toggle('is-spot', f.spot);
    });
  });
  _turnsHoverGate();
}
function _turnsHoverCancelTimer() { clearTimeout(_turnsSpotTimer); _turnsSpotTimer = null; _turnsSpotPending = null; }
export function turnsHoverReset() {
  _turnsHoverCancelTimer();
  _turnsHoverKey = null; _turnsSpot = null;
  _turnsHoverPaint();
}
function _turnsHoverAllowed() {
  const panel = document.getElementById('panel-turns');
  return !!panel && panel.classList.contains('active') && !panel.classList.contains('turns-dragging');
}
// The pointer is now on `card` (null = on no card). The lift follows at once. A focus starts once the pointer rests on a
// card (TURNS_SPOT_IN_MS) and ends a moment after it leaves (TURNS_SPOT_OUT_MS). Another group takes over only once the
// pointer rests on it, the old one staying up meanwhile, so the board does not flash back to full strength between two
// cards. Nearly every card has a group, so a pass across the board can light a card on the way (owner: 0.15 s).
function _turnsHoverTo(card) {
  const key = card ? card.hk : null;
  const repaint = key !== _turnsHoverKey;
  _turnsHoverKey = key;
  const next = card && !turnsViewingHistory ? card.group || null : null;
  if (next === _turnsSpot) {
    _turnsHoverCancelTimer();                                         // already on show (or both none)
  } else if (!_turnsSpotTimer || next !== _turnsSpotPending) {       // not already on its way
    _turnsHoverCancelTimer();
    _turnsSpotPending = next;
    _turnsSpotTimer = setTimeout(() => {
      const pending = _turnsSpotPending;
      _turnsSpotTimer = null; _turnsSpotPending = null;
      if (!_turnsHoverAllowed()) { turnsHoverReset(); return; }
      _turnsSpot = pending && !turnsViewingHistory ? pending : null;
      _turnsHoverPaint();
    }, next ? TURNS_SPOT_IN_MS : TURNS_SPOT_OUT_MS);
  }
  if (repaint) _turnsHoverPaint();
}
// Whatever the pointer lands on decides: off every card ends the hover. That also clears a card that was redrawn under
// a resting pointer — the browser may never send that card a pointerout.
export function turnsHoverOver(ev) {
  if (ev.pointerType !== 'mouse') return;   // a finger or pen never lifts anything (and can never leave it stuck)
  const el = ev.target?.closest?.(_TURNS_HOVER_SEL);
  if (!el) _turnsHoverTo(null);
  else if (_turnsHoverAllowed()) _turnsHoverTo(_turnsHoverCard(el));
}
// Only leaving the window needs this: every other move is followed by a pointerover, which decides.
export function turnsHoverOut(ev) {
  if (ev.pointerType === 'mouse' && !ev.relatedTarget) _turnsHoverTo(null);
}
// A finger or pen on the screen means the mouse is not in use: drop what it left (an iPad with a trackpad, a touch
// laptop), or the board could stay faded under a hidden cursor. A mouse click never clears it (owner).
export function turnsHoverPointerDown(ev) {
  if (ev.pointerType !== 'mouse' && (_turnsHoverKey || _turnsSpot || _turnsSpotTimer)) turnsHoverReset();
}
// The drag engine picks a card up / puts it down. While dragging, nothing lifts or focuses (the CSS keys on it too).
function _turnsHoverDragStart() { document.getElementById('panel-turns')?.classList.add('turns-dragging'); turnsHoverReset(); }
function _turnsHoverDragEnd() { document.getElementById('panel-turns')?.classList.remove('turns-dragging'); }
document.addEventListener('pointerover', turnsHoverOver);
document.addEventListener('pointerout', turnsHoverOut);
document.addEventListener('pointerdown', turnsHoverPointerDown);

// ── Board + sidebar render ───────────────────────────────────────────────────────
export function renderTurnsTechGrid() {
  const grid = document.getElementById('turns-tech-grid');
  if (!grid) return;
  if (turnsViewingHistory) { renderTurnsHistoryView(); _turnsHoverFinish('board', {}); return; }
  const { hideTime, hideSvc } = getBubblePrefs();   // W2-6 (tech is the column header here, so hideTech is N/A)

  const _db = document.getElementById('turns-date-btn-val'); if (_db) _db.textContent = dateBtnLabel(null);

  // NL5: optionally hide clocked-out ("Off") techs from the board (per device) — but NEVER hide one who
  // still holds a live guest (a waiting or in-service customer), or that customer vanishes from the board.
  const _off = cfg().turns_off || [];
  const order = getActiveTurnsOrder().filter(id => !_turnsOffHidden(id, _off));
  const partyLetters = partyLetterMap(q());   // same party letter as the queue/side cards
  // A single customer can show up as several cards in the grid — multiple services, whether
  // with the SAME tech or split across techs. Tag every one of that customer's slots with a
  // matching colored link chip so the front desk sees at a glance it's the same person.
  const splitTags = turnsSplitColors(q());   // entryId -> color
  const hiddenOffN = _turnsHideOff ? getActiveTurnsOrder().length - order.length : 0;   // Off techs the Display filter is hiding
  let activeCount = 0;
  const boardSeen = {};
  if (order.length === 0) {
    const allHiddenByOff = _turnsHideOff && getActiveTurnsOrder().length > 0;   // techs exist but the Off filter hid them all
    grid.innerHTML = allHiddenByOff
      ? '<div class="text-sm font-body text-on-surface-variant py-8 text-center"><span class="material-symbols-outlined text-4xl block mb-2 opacity-60">group</span><span>All technicians are Off right now, and Display is set to hide Off techs.</span><br><button type="button" class="turns-hidden-off-btn mt-3" onclick="toggleTurnsHideOff()">Show Off techs</button></div>'
      : '<div class="text-sm font-body text-on-surface-variant py-8 text-center opacity-60"><span class="material-symbols-outlined text-4xl block mb-2">swap_vert</span>No technicians added today.<br>Click <strong>Technicians</strong> to set up the turn order.</div>';
    const el = document.getElementById('turns-active-count'); if (el) el.textContent = '0';
    _turnsHoverFinish('board', boardSeen);
    return;
  }
  // Next upcoming appt per tech (for the 30-min in-grid note), from the app-native store.
  const _nowMs = Date.now(), _upcoming = turnsUpcomingAppts();
  const nextApptFor = id => _upcoming.filter(a => a.techStaffId === id).sort((a,b) => a.startMs - b.startMs)[0] || null;

  // Who gets the next walk-in (see nextUpTechId; the "Assign to" button mirrors this ranking for a guest's
  // first regular service). Flagged in place — the row order itself never changes.
  const nextUpId = nextUpTechId(order);

  // Dynamic turn-card height: roomier when few techs, denser when many fit on screen
  // (≤5 → 76px, 6–7 → 66px, 8+ → 56px) so a busy day shows more techs without scrolling.
  const slotH = order.length <= 5 ? 76 : order.length <= 7 ? 66 : 56;

  // v5.91: dedicated per-service bonus counters — resolved ONCE per render (not per tech).
  // Gated on bonus-by-service (the rule that makes these services bonus): off → no column, no dead zeros.
  const _tc = getTurnConfig();
  const dedServices = getDedicatedBonusServices();
  const showDedicated = _tc.dedicatedBonusCounters && _tc.bonusEnabled && _tc.bonusByService && dedServices.length > 0;

  const rows = order.map(staffId => {
    const st = staffById(staffId);
    if (!st) return '';
    const turns = getTechTurns(staffId);
    const allAssign = getTechAllAssignments(staffId);
    const billed = billedFromAssignments(allAssign);
    if (allAssign.some(a => getAssignmentStatus(a.entry, a.assignment) === 'inservice')) activeCount++;
    const sc = getTechStatusColor(staffId);
    const isNextUp = staffId === nextUpId;
    // Turns-local status palette (getTechStatusColor stays frozen for Floor Plan / Queue / the staff app). The
    // avatar bubble IS the status indicator: light fill + dark outline in the status colour.
    const pal = turnsTechPalette(sc.label);
    const MIN_SLOTS = 5;
    // Merge real assignments with any manual "skipped turns" for this tech, ordered by time.
    const filled = [
      ...allAssign.map(it => ({ kind: 'a', ...it, _t: it.assignment.assignedAt || new Date(it.entry.checkinTime).getTime() })),
      ...todaySkips(staffId).map(sk => ({ kind: 'skip', skip: sk, _t: new Date(sk.at).getTime() })),
    ].sort((x, y) => x._t - y._t);
    const totalSlots = Math.max(MIN_SLOTS, filled.length + 1);
    let turnCounter = 0;
    const slotArr = Array.from({ length: totalSlots }, (_, slotIdx) => {
      const item = filled[slotIdx];
      if (item && item.kind === 'skip') {
        turnCounter += 1;
        const ts = new Date(item.skip.at).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
        const tl = Number.isInteger(turnCounter) ? turnCounter : turnCounter.toFixed(1);
        return `<div class="flex-shrink-0 w-[150px] px-1"><div class="turns-skip-card w-full h-full rounded-xl px-2 py-1.5 text-left text-xs font-body relative" style="min-height:${slotH}px">
          <button onclick="event.stopPropagation();removeTurnSkip('${item.skip.id}')" title="Remove skipped turn" aria-label="Remove skipped turn" class="turns-skip-x"><span class="material-symbols-outlined" style="font-size:15px">close</span></button>
          <div class="flex items-center gap-1 pr-4"><span class="material-symbols-outlined" style="font-size:14px">skip_next</span><span class="font-semibold text-[11px]">Skipped</span><span class="text-[11px] font-headline font-bold ml-auto">${tl}</span></div>
          <div class="text-[10px] leading-tight" style="margin-top:2px">Turn passed · no customer</div>
          <div class="text-[9px]" style="margin-top:2px">${ts}</div>
        </div></div>`;
      }
      if (item) {
        const { entry: e, assignment: a } = item;
        const tt = turnClassOf(a);
        const estimated = isEstimatedTurn(a, tt);   // grey "~N" only on full/half counted from the expected price
        if (tt === 'full') turnCounter += 1; else if (tt === 'half') turnCounter += 0.5;
        const turnLabelNum = Number.isInteger(turnCounter) ? turnCounter : turnCounter.toFixed(1);
        const turnLabel = tt === 'bonus' ? 'Bonus' : tt === 'unpriced' ? '?' : (estimated ? '~' + turnLabelNum : '' + turnLabelNum);
        // Use the awaiting-price-aware status so a "Done — tech will price" service reads
        // as violet "Awaiting price", not the blue "Done" fill (its raw status is 'complete').
        const ss = effectiveServiceStatus(e, a);
        const key = turnsCardKey(ss);
        const outline = e.groupId ? `;outline:2px solid ${e.groupColor||'#e8a230'};outline-offset:-1px` : '';
        const timeStr = new Date(e.checkinTime).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
        const inner = turnsCardInnerHtml({ e, a, key, tt, turnLabel, estimated, hideSvc, hideTime, live: true,
          partyLetter: e.groupId ? (partyLetters.get(e.groupId) || '•') : null, partyColor: e.groupColor, splitColor: splitTags.get(String(e.id)),
          metaHtml: `${timeStr} · ${statusTimeHtml(entryStatusSince(e), isPaidStatus(ss))}` });
        const hv = _turnsHoverMarkup({ hk: `b:${e.id}:${(e.assignments || []).indexOf(a)}:${staffId}`, group: turnsSpotGroup(e) },
          e.groupId ? (e.groupColor || '#e8a230') : splitTags.get(String(e.id)), boardSeen);
        return `<div class="flex-shrink-0 w-[150px] px-1 ${hv.cls}turns-filled-slot" data-entry-id="${e.id}" data-tech-id="${staffId}" data-slot="${slotIdx}"${hv.attrs}>
          <button onclick="showGroupAssignModal('${e.id}')" class="turns-card tc-${key} w-full h-full rounded-xl px-2 py-1.5 text-left active:scale-95 transition-all text-xs font-body" style="min-height:${slotH}px${outline}">
            ${inner}
          </button></div>`;
      }
      // Empty tiles keep the lane a drop zone (5+ per lane); only the FIRST one carries the words.
      const firstEmpty = slotIdx === filled.length;
      return `<div class="flex-shrink-0 w-[150px] px-1 turns-drop-zone" data-tech-id="${staffId}" data-slot="${slotIdx}">
        <div class="turns-empty-slot w-full h-full" style="min-height:${slotH}px" onclick="openTurnsAssign('${staffId}',${slotIdx})"><span class="material-symbols-outlined" style="font-size:20px">add</span>${firstEmpty ? '<span class="turns-empty-label text-[10px] font-semibold">Assign / Skip</span>' : ''}</div></div>`;
    });
    // 30-min note: drop an amber "next appt" card into this tech's next-turn position
    // (right after their filled slots) when their soonest upcoming appt is ≤30 min out.
    const nextAppt = nextApptFor(staffId);
    if (nextAppt) { const mins = Math.round((nextAppt.startMs - _nowMs) / 60000); if (mins <= 30) slotArr.splice(filled.length, 0, turnsDueNoteCard(nextAppt, mins, slotH)); }
    const slotHtml = slotArr.join('');

    const slotRow = `<div class="turns-slot-row flex gap-1.5 overflow-x-auto pb-0.5" style="min-width:0;flex:1;scrollbar-width:thin">${slotHtml}</div>`;
    // Counters live INSIDE the technician cell as a fixed 2×2 square. Only a service the tech actually does gets
    // the add-on cell; ONE add-on is shown and any others roll into "+Nb" (the old iPad rule, now the only rule),
    // so the cell never changes size. turnsDedDisplayPlan / generalBonusCount are unchanged.
    const techDed = showDedicated ? dedServices.filter(s => _techDoesService(st, s.id)) : [];
    const dedPlan = turnsDedDisplayPlan(true, showDedicated, techDed.length);
    const generalBonus = !showDedicated ? turns.bonus : generalBonusCount(turns, dedPlan.merge ? techDed.slice(0, 1) : techDed);
    const addon = dedPlan.merge ? { abbr: techDed[0].abbr, n: turns.dedicated[techDed[0].id] || 0, label: techDed[0].label } : null;
    const counters = turnsCountersHtml({ total: turns.total, unknown: turns.unknown, bonus: generalBonus, addon });
    const techCell = turnsTechCellHtml({ staffId, st, pal, isNextUp, billed, counters });
    return `<div class="turns-tech-row${isNextUp ? ' turns-next-row' : ''}" data-tech-row="${staffId}">${techCell}<div class="turns-seam" aria-hidden="true" title="Drag to resize (double-click to reset)"></div>${slotRow}</div>`;
  }).filter(Boolean).join('');

  grid.innerHTML = (rows || '<div class="text-sm text-on-surface-variant py-4 text-center">No active technicians.</div>') + turnsHiddenOffNoteHtml(hiddenOffN);
  _turnsHoverFinish('board', boardSeen);
  const el = document.getElementById('turns-active-count'); if (el) el.textContent = activeCount;
  grid.querySelectorAll('.turns-slot-row').forEach(row => {
    row.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && row.scrollWidth > row.clientWidth) { row.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  });
  // Rebuilding innerHTML snaps every row's horizontal scroll back to the first turn.
  // Keep the NEXT open slot (first "+") in view — don't jump to the far end. If the row
  // fits without overflow, don't scroll at all. rAF lets layout settle first (iPad).
  requestAnimationFrame(() => grid.querySelectorAll('.turns-slot-row').forEach(row => {
    if (row.scrollWidth <= row.clientWidth + 1) return;            // fits — no scroll
    const next = row.querySelector('.turns-drop-zone');            // first empty slot
    if (!next) { row.scrollLeft = row.scrollWidth; return; }       // all full — show the end
    const delta = (next.getBoundingClientRect().right - row.getBoundingClientRect().left) - row.clientWidth + 12;
    if (delta > 0) row.scrollLeft += delta;                        // reveal just the next box
  }));
}

// Who is listed where in the right-hand sidebar. A ticket can legitimately appear in BOTH Waiting and
// In Service (one service started, another still waiting). The sidebar shows three sections in this order:
// Waiting · In Service · Done & Awaiting Price (= `complete`).
export function turnsSidebarMembers(queue) {
  const list = Array.isArray(queue) ? queue : [];
  const waiting = list.filter(e => { if (isPaidStatus(e.status)) return false; if (!e.assignments || e.assignments.length === 0) return e.status === 'waiting'; return e.assignments.some(a => getAssignmentStatus(e, a) === 'waiting'); });
  const inservice = list.filter(e => { if (!e.assignments || e.assignments.length === 0) return e.status === 'inservice'; return e.assignments.some(a => getAssignmentStatus(e, a) === 'inservice'); });
  const complete = list.filter(e => e.status === 'complete');   // service done, payment pending
  return { waiting, inservice, complete };
}

// Shared sidebar card + section builders (slice 2 extraction). The Turns sidebar AND the v2 Floor
// Plan sidebar both call these, so the cards are genuinely identical (not lookalikes). ctx = {
// partyLetters, splitTags, suggestions, hideTech, hideSvc, hoverMarkup(card,color) }. hoverMarkup is
// INJECTED — the Turns board passes its real spotlight markup (the hover/spotlight engine stays
// Turns-only, gated on #panel-turns); the floor passes a no-op returning { cls:'', attrs:'' }.
export function turnsSideCardHtml(e, sec, ctx) {
  const { partyLetters, splitTags, suggestions, hideTech, hideSvc, hoverMarkup } = ctx;
  if (sec === 'floor') return floorChairCardHtml(e, ctx);   // v6.55: the chair bubble is its own bigger/simpler layout; sidebars + Turns board keep the markup below
  {
    const timeStr = new Date(e.checkinTime).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
    const groupDot = e.groupId ? `<span style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:5px;background:${e.groupColor||'#888'};color:#fff;font-size:9px;font-weight:800;flex-shrink:0">${partyLetters.get(e.groupId) || '•'}</span>` : '';
    const groupLbl = e.groupLabel ? `<span class="text-[10px] font-body italic ml-0.5" style="color:${e.groupColor||'#888'}">${escHtml(e.groupLabel)}</span>` : '';
    // effectiveEntryStatus maps a complete-but-unpriced ticket to the violet "Awaiting price" cue so the
    // card tint (turns-side-<kind>, below) doesn't look identical to a ready-to-pay "Done" ticket. The
    // per-guest initial avatar bubble was removed (owner request, v6.54) — the card tint + per-service
    // status pills carry status, and party grouping still shows via the small letter badge (groupDot).
    const _es = effectiveEntryStatus(e);
    const assignments = (e.assignments||[]).filter(a => a.techId || a.serviceId);
    const es = suggestions[e.id] || {};
    // Unassigned-service row (shared): used for a fully-unassigned entry AND for the services of a MIXED
    // entry (some teched at check-in via W2-7, some left blank) that have no assignment — otherwise those
    // blank services would vanish from the turns card (the floor already shows the union).
    const _lsW = serviceLineStyle('waiting');
    const _unassignedRow = sid => { const s = svc(sid), sug = es[sid]; return `<div class="flex flex-wrap items-center gap-1 text-[10px] leading-tight rounded-r mt-0.5" style="border-left:2px solid ${_lsW.bar};padding-left:4px;opacity:${_lsW.rowOpacity}">
        <span style="display:inline-block;width:.8em;height:.8em;border-radius:50%;box-sizing:border-box;flex-shrink:0;${_lsW.dot}"></span>
        <span class="min-w-0 flex-1 truncate">
          ${hideSvc ? '' : `<span class="font-semibold text-on-surface">${escHtml(s ? s.label : sid)}</span>`}
        </span>
        <span class="text-[9px] font-bold px-1 rounded-full flex-shrink-0" style="background:${_lsW.pill.bg};color:${_lsW.pill.fg}">${_lsW.pill.label}</span>${sug ? acceptBtnHtml(e.id, sid, sug.techName, sug.preferred) : ''}
      </div>`; };
    let serviceContent;
    if (assignments.length > 0) {
      const _covered = new Set(assignments.map(a => String(a.serviceId)));
      serviceContent = assignments.map(a => {
        const tech = staffById(a.techId), s = svc(a.serviceId);
        const ls = serviceLineStyle(effectiveServiceStatus(e, a));
        const hot = ls.key === 'inservice';
        // hideTech hides the ASSIGNED tech name only; a tech SUGGESTION + its one-tap Accept
        // always stay (hiding a display bit must not kill the accept workflow). The leading
        // "→" is dropped under hideSvc so a tech line never reads as an orphaned arrow.
        const arrow = hideSvc ? '' : '→ ';
        let techHtml = '', accept = '';
        if (tech) { if (!hideTech) techHtml = `<span class="text-on-surface-variant">${arrow}${escHtml(tech.name)}</span>`; }
        else if (es[a.serviceId]) { accept = acceptBtnHtml(e.id, a.serviceId, es[a.serviceId].techName, es[a.serviceId].preferred); }
        const rowStyle = `border-left:${hot ? 3 : 2}px solid ${ls.bar};padding-left:4px;${ls.tint ? `background:${ls.tint};` : ''}${ls.rowOpacity < 1 ? `opacity:${ls.rowOpacity};` : ''}`;
        return `<div class="flex flex-wrap items-center gap-1 text-[10px] leading-tight rounded-r mt-0.5" style="${rowStyle}">
          <span style="display:inline-block;width:.8em;height:.8em;border-radius:50%;box-sizing:border-box;flex-shrink:0;${ls.dot}"></span>
          <span class="min-w-0 flex-1 truncate">
            ${hideSvc ? '' : `<span class="${hot ? 'font-bold' : 'font-semibold'} text-on-surface">${escHtml(s ? s.label : 'Service')}</span>`}
            ${techHtml}${a.cost ? ` <span class="font-semibold text-primary">$${a.cost}</span>` : ''}
          </span>
          ${isTechPriced(a) ? `<span class="flex-shrink-0 text-[9px] font-bold px-1 rounded-full" style="background:#e1efe9;color:var(--primary,#1a5252)" title="Price entered by the tech">✓</span>` : ''}
          <span class="text-[9px] font-bold px-1 rounded-full flex-shrink-0" style="background:${ls.pill.bg};color:${ls.pill.fg}">${ls.pill.label}</span>${accept}
        </div>`;
      }).join('') + (e.services || []).filter(sid => !_covered.has(String(sid))).map(_unassignedRow).join('');   // W2-7: also show blank (un-teched) services
    } else {
      serviceContent = (e.services || []).map(_unassignedRow).join('');
    }
    // In Service = green, Done(complete) = blue, Awaiting price = violet, Waiting = amber — match the
    // status pills rendered inside this same card (and the floor-plan tints). Uses the awaiting-aware
    // status so an unpriced ticket is visually distinct from a ready-to-pay "Done" one.
    const _kind = _es==='inservice' ? 'service' : _es==='awaiting' ? 'await' : _es==='complete' ? 'done' : 'wait';
    const hv = hoverMarkup({ hk: `s:${sec}:${e.id}`, group: turnsSpotGroup(e) },
      e.groupId ? (e.groupColor || '#e8a230') : splitTags.get(String(e.id)));
    return `<div class="turns-side-card turns-side-${_kind} ${hv.cls}px-3 py-2 cursor-grab transition-all select-none" data-entry-id="${e.id}"${hv.attrs} onclick="showGroupAssignModal('${e.id}')">
      <div class="flex items-start gap-2 pointer-events-none">
        <div class="min-w-0 flex-grow"><div class="flex items-center gap-1 flex-wrap leading-tight">${groupDot}<span class="font-headline font-semibold text-on-surface text-sm">${escHtml(e.name)}</span>${preferredTechBadgeHtml(e.phone, { fontSize: 10, iconOnly: true })}${groupLbl}<span class="text-[10px] font-body text-on-surface-variant ml-1">${timeStr} · <span data-checkin-ts="${entryStatusSince(e)}">${formatElapsed(entryStatusSince(e))}</span></span></div>${serviceContent}${cardNotePreview(e.phone, e.txnNote)}</div></div></div>`;
  }
}
// ── Floor Plan v2 CHAIR bubble (sec==='floor' only) ──────────────────────────
// Bigger + simpler than the sidebar card so it reads from across the room: status-inked
// "Service · Tech" rows (NO text pill — the dot + left-bar carry status), a per-service
// worked▸expected timing, and one "in chair" seat timer. The sidebars + Turns board keep
// the standard turnsSideCardHtml layout above — this branch never touches them. The body
// stays pointer-events-none so the whole tile is one drag/tap target (Accept re-enables
// itself). Awaiting-price keeps a small "price" marker so the checkout cue survives. v6.55.
const FLOOR_INK = { inservice: '#1f6b43', complete: '#1a5c7a', awaiting: '#5a3fa0', paid: '#6b7280', waiting: '#9a6a00' };
function floorChairCardHtml(e, ctx) {
  const { partyLetters, splitTags, suggestions, hideTech, hideSvc, hoverMarkup } = ctx;
  const es = suggestions[e.id] || {};
  const _es = effectiveEntryStatus(e);
  const _kind = _es === 'inservice' ? 'service' : _es === 'awaiting' ? 'await' : _es === 'complete' ? 'done' : 'wait';
  const groupDot = e.groupId ? `<span style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:5px;background:${e.groupColor||'#888'};color:#fff;font-size:9px;font-weight:800;flex-shrink:0">${partyLetters.get(e.groupId) || '•'}</span>` : '';
  const groupLbl = e.groupLabel ? `<span class="text-[10px] font-body italic ml-0.5" style="color:${e.groupColor||'#888'}">${escHtml(e.groupLabel)}</span>` : '';

  const row = (ls, ink, text, timing, extra, accept) => `<div class="tfc-row" style="border-left:3px solid ${ls.bar};${ls.tint ? `background:${ls.tint};` : ''}">
      <span class="tfc-dot" style="${ls.dot}"></span>
      <span class="tfc-lbl" style="color:${ink}">${text || '&nbsp;'}</span>
      ${extra}${timing || '<span class="tfc-time tfc-none">—</span>'}${accept}
    </div>`;
  const svcTech = (sLabel, techName) => [hideSvc ? '' : sLabel, (techName && !hideTech) ? techName : ''].filter(Boolean).join(' · ');

  const assignments = (e.assignments || []).filter(a => a.techId || a.serviceId);
  const _covered = new Set(assignments.map(a => String(a.serviceId)));
  let rows = assignments.map(a => {
    const tech = staffById(a.techId), s = svc(a.serviceId);
    const ls = serviceLineStyle(effectiveServiceStatus(e, a));
    const ink = FLOOR_INK[ls.key] || '#1a1f1d';
    const info = tech ? serviceTimeInfo(a) : null;
    const t = info ? floorTimingAbbrev(info.elapsed, info.avgMs) : '';
    const timing = t ? `<span class="tfc-time" style="color:${info.color}">${t}</span>` : '';
    const priced = isTechPriced(a) ? `<span class="tfc-ok" title="Price entered by the tech">✓</span>` : '';
    const needsPrice = ls.key === 'awaiting' ? `<span class="tfc-price" title="Needs a price before pay">price</span>` : '';
    const accept = (!tech && es[a.serviceId]) ? acceptBtnHtml(e.id, a.serviceId, es[a.serviceId].techName, es[a.serviceId].preferred) : '';
    return row(ls, ink, escHtml(svcTech(s ? s.label : 'Service', tech ? tech.name : '')), timing, needsPrice + priced, accept);
  }).join('');
  // Blank (un-teched) services of a MIXED entry — same as the sidebar's W2-7 rows, without the pill.
  (e.services || []).filter(sid => !_covered.has(String(sid))).forEach(sid => {
    const s = svc(sid), sug = es[sid], ls = serviceLineStyle('waiting');
    const accept = sug ? acceptBtnHtml(e.id, sid, sug.techName, sug.preferred) : '';
    rows += row(ls, FLOOR_INK.waiting, escHtml(hideSvc ? '' : (s ? s.label : sid)), '', '', accept);
  });

  const anchor = floorSeatAnchor(e, entryStatusSince(e));
  const seat = `<div class="tfc-seat"><span class="material-symbols-outlined">event_seat</span><span data-checkin-ts="${anchor}">${formatElapsed(anchor)}</span></div>`;

  const hv = hoverMarkup({ hk: `s:floor:${e.id}`, group: turnsSpotGroup(e) }, e.groupId ? (e.groupColor || '#e8a230') : splitTags.get(String(e.id)));
  return `<div class="turns-side-card turns-floor-card turns-side-${_kind} ${hv.cls}cursor-grab transition-all select-none" data-entry-id="${e.id}"${hv.attrs} onclick="showGroupAssignModal('${e.id}')">
    <div class="tfc-body pointer-events-none">
      <div class="tfc-name flex items-center gap-1 flex-wrap">${groupDot}<span class="font-headline">${escHtml(e.name)}</span>${preferredTechBadgeHtml(e.phone, { fontSize: 10, iconOnly: true })}${groupLbl}</div>
      <div class="tfc-rows">${rows}</div>
      ${seat}${cardNotePreview(e.phone, e.txnNote)}
    </div></div>`;
}
// One section = header (title + count pill) + its cards. The headers scroll away with the content (the whole
// sidebar is ONE vertical scroller) and never carry data-entry-id, so the drag engine can only lift cards.
export function turnsSideSectionHtml(key, title, pill, cards, empty, ctx) {
  return `<section class="turns-sec turns-sec-${key}" data-sec="${key}"><div class="turns-sec-head"><span class="turns-sec-title">${title}</span><span class="turns-sec-pill">${pill}</span></div><div class="turns-sec-body">${cards.length ? cards.map(e => turnsSideCardHtml(e, key, ctx)).join('') : `<div class="turns-sec-empty">${empty}</div>`}</div></section>`;
}

// Build the data half of the sidebar ctx (party letters, split tags, suggestions, bubble prefs);
// the caller injects its hoverMarkup. Shared by renderTurnsQueue and the v2 Floor Plan sidebar so
// both read exactly the same source data (keeps buildSuggestions / turnsSplitColors private here).
export function turnsSidebarCtx(hoverMarkup) {
  const { hideTech, hideSvc } = getBubblePrefs();   // W2-6 (no per-service time on these cards)
  return { partyLetters: partyLetterMap(q()), splitTags: turnsSplitColors(q()), suggestions: buildSuggestions(), hideTech, hideSvc, hoverMarkup };
}

// The active turn order as ready-to-place technician cells (the SAME turnsTechCellHtml + counters +
// palette + next-up the board uses), for the v2 Floor Plan roster. Returns [{ staffId, st, html }];
// the floor wraps each html in a .floor-tech[data-tech-id] so a tech can be dragged onto a station.
export function turnsRosterCells() {
  const order = getActiveTurnsOrder();
  const nextUpId = nextUpTechId(order);
  const _tc = getTurnConfig();
  const dedServices = getDedicatedBonusServices();
  const showDedicated = _tc.dedicatedBonusCounters && _tc.bonusEnabled && _tc.bonusByService && dedServices.length > 0;
  return order.map(staffId => {
    const st = staffById(staffId); if (!st) return null;
    const turns = getTechTurns(staffId);
    const allAssign = getTechAllAssignments(staffId);
    const billed = billedFromAssignments(allAssign);
    const pal = turnsTechPalette(getTechStatusColor(staffId).label);
    const isNextUp = staffId === nextUpId;
    const techDed = showDedicated ? dedServices.filter(s => _techDoesService(st, s.id)) : [];
    const dedPlan = turnsDedDisplayPlan(true, showDedicated, techDed.length);
    const generalBonus = !showDedicated ? turns.bonus : generalBonusCount(turns, dedPlan.merge ? techDed.slice(0, 1) : techDed);
    const addon = dedPlan.merge ? { abbr: techDed[0].abbr, n: turns.dedicated[techDed[0].id] || 0, label: techDed[0].label } : null;
    const counters = turnsCountersHtml({ total: turns.total, unknown: turns.unknown, bonus: generalBonus, addon });
    return { staffId, st, html: turnsTechCellHtml({ staffId, st, pal, isNextUp, billed, counters }) };
  }).filter(Boolean);
}

export function renderTurnsQueue() {
  const waitingList = document.getElementById('turns-waiting-list');
  const activeList  = document.getElementById('turns-active-list');
  if (!waitingList && !activeList) return;   // each list renders on its own: a missing host must not blank the other
  const { waiting, inservice, complete } = turnsSidebarMembers(q());
  const sideSeen = {};
  // The board's real spotlight markup (accumulates the hovered card into sideSeen); the floor passes its own no-op.
  const ctx = turnsSidebarCtx((card, color) => _turnsHoverMarkup(card, color, sideSeen));
  const todayTag = turnsViewingHistory ? '<div class="turns-side-today"><span class="material-symbols-outlined" style="font-size:14px">today</span>Today</div>' : '';
  if (waitingList) waitingList.innerHTML = todayTag + turnsSideSectionHtml('waiting', 'Waiting', waiting.length + ' waiting', waiting, 'No one waiting', ctx);
  if (activeList) activeList.innerHTML = turnsSideSectionHtml('inservice', 'In Service', inservice.length + ' in service', inservice, 'No one in service', ctx)
    + turnsSideSectionHtml('done', 'Done &amp; Awaiting Price', complete.length + ' to pay', complete, 'No one to pay', ctx);
  _turnsHoverFinish('side', sideSeen);
  renderTurnsBilledBar();
}
// "Services billed today" bar — hidden (empty, not just CSS-hidden) when Totals is off or on a past day.
function renderTurnsBilledBar() {
  const bar = document.getElementById('turns-billed-bar');
  if (bar) bar.innerHTML = turnsBilledBarHtml(turnsBilledTodayTotal(), { show: _turnsTotalsShow && !turnsViewingHistory });
}

function reorderTurnSlots(techId, moveEntryId, beforeEntryId) {
  const allAssign = getTechAllAssignments(techId);
  const moveItem = allAssign.find(a => String(a.entry.id) === String(moveEntryId));
  const beforeItem = allAssign.find(a => String(a.entry.id) === String(beforeEntryId));
  if (!moveItem || !beforeItem) return;
  const reordered = allAssign.filter(a => String(a.entry.id) !== String(moveEntryId));
  const idx = reordered.findIndex(a => String(a.entry.id) === String(beforeEntryId));
  reordered.splice(idx, 0, moveItem);
  const base = Date.now();
  const touched = new Set();
  reordered.forEach((item, i) => { item.assignment.assignedAt = base + i; touched.add(item.entry); });
  touched.forEach(entry => dispatch('queue.upsert', { entry }));
  renderTurns();
  showToast('Turn order updated ✓');
}

// ── N3 drag→tech: which services a dragged customer can be assigned/moved to a tech (pure cores) ──
// canDo is a FLAG (skills warn, not filter — the owner can override with a warning), never a filter.
export function eligibleWaitingServices(entry, techId, { statusOf, doesService, labelOf }) {
  const out = [];
  (entry.services || []).forEach(sid => {
    const a = (entry.assignments || []).find(x => x.serviceId === sid);
    const status = a ? statusOf(entry, a) : 'waiting';
    if (status !== 'waiting') return;               // only still-waiting work is "assignable"
    if (a && a.techId === techId) return;           // already on this tech
    out.push({ serviceId: sid, svcLabel: labelOf(sid), canDo: !!doesService(sid) });
  });
  return out;
}
// Case (b): the dragged customer's assignments currently on fromTechId that can move to another tech.
// Waiting/in-service move freely; done/paid are offered only to a manager, flagged needsOverride.
export function movableServices(entry, fromTechId, { isManager, doesService, labelOf, statusOf, isPaidStatus }) {
  const out = [];
  (entry.assignments || []).forEach(a => {
    if (a.techId !== fromTechId) return;
    const status = statusOf(entry, a);
    if (isPaidStatus(status)) return;               // a PAID service has a saved record — moving it would
                                                    // desync Reports/Payroll; it can't move from the board
    const free = status === 'waiting' || status === 'inservice';
    if (!free && !isManager) return;                // 'complete' (done, unpaid) → manager only
    out.push({ serviceId: a.serviceId, svcLabel: labelOf(a.serviceId), canDo: !!doesService(a.serviceId), status, needsOverride: !free });
  });
  return out;
}

// ── Assign-to-slot modal ──────────────────────────
let turnsAssignTarget = null;
export function openTurnsAssign(techId, slotIndex) {
  turnsAssignTarget = { techId, slotIndex };
  const tech = staffById(techId);
  document.getElementById('turns-assign-label').textContent = `Assign to ${tech?.name || ''}`;
  const options = [];
  q().forEach(e => {
    if (isPaidStatus(e.status)) return;
    e.services.forEach(sid => {
      const a = (e.assignments || []).find(x => x.serviceId === sid);
      const ss = a ? getAssignmentStatus(e, a) : 'waiting';
      // Only waiting services this tech can actually DO (skills checked) and isn't already on.
      if (ss !== 'waiting' || (a && a.techId === techId) || !_techDoesService(tech, sid)) return;
      options.push({ entry: e, serviceId: sid, svcLabel: svc(sid)?.label || sid });
    });
  });
  const list = document.getElementById('turns-assign-list');
  if (options.length === 0) list.innerHTML = `<div class="text-sm font-body text-on-surface-variant text-center py-4">No waiting services ${escHtml(tech?.name || 'this tech')} can take</div>`;
  else {
    const byCustomer = {};
    options.forEach(o => { const k = String(o.entry.id); if (!byCustomer[k]) byCustomer[k] = { entry: o.entry, svcs: [] }; byCustomer[k].svcs.push(o); });
    list.innerHTML = Object.values(byCustomer).map(({ entry: e, svcs }) => {
      const timeStr = new Date(e.checkinTime).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
      const svcButtons = svcs.map(({ serviceId, svcLabel }) => `<button onclick="assignServiceFromTurns('${e.id}','${serviceId}')" class="w-full flex items-center gap-3 px-4 py-2 hover:bg-surface-container transition-colors text-left border-t border-surface-container-high"><div class="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0"></div><span class="text-sm font-body font-semibold text-on-surface">${escHtml(svcLabel)}</span></button>`).join('');
      return `<div class="border border-surface-container-high rounded-xl mb-2 overflow-hidden"><div class="px-4 py-2 bg-surface-container flex items-center justify-between"><span class="font-headline font-semibold text-on-surface text-sm">${escHtml(e.name)}</span><span class="text-[11px] font-body text-on-surface-variant">${timeStr}</span></div>${svcButtons}</div>`;
    }).join('');
  }
  const m = document.getElementById('turns-assign-modal'); m.classList.remove('hidden'); m.style.display = 'flex';
}
export function assignServiceFromTurns(entryId, serviceId) {
  const techId = turnsAssignTarget?.techId;
  closeTurnsAssignModal();
  showGroupAssignModal(entryId);
  setTimeout(() => {
    // Scope to the dragged customer's rows (a party renders one [data-assign-entry] wrapper per guest),
    // so a shared service name (e.g. two guests both "Manicure") can't pre-fill another guest's row.
    // Fallback to the flat query for a single-customer modal that has no wrapper.
    let rows = document.querySelectorAll(`#group-assign-content [data-assign-entry="${entryId}"] [data-service-id]`);
    if (!rows.length) rows = document.querySelectorAll('#group-assign-content [data-service-id]');
    rows.forEach(row => {
      if (row.dataset.serviceId === serviceId) {
        const techSelect = row.querySelector('.assign-tech');
        if (techSelect && techId) techSelect.value = techId;
        row.style.outline = '2px solid #1a5252';
        row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        setTimeout(() => { row.style.outline = ''; }, 1500);
        window.updateGroupTotal?.();
      }
    });
  }, 250);
}
export function closeTurnsAssignModal() {
  _dragPickState = null;   // drop any pending drag-pick closures when the picker closes (X / backdrop / choice)
  const m = document.getElementById('turns-assign-modal'); m.classList.add('hidden'); m.style.display = '';
}

// ── N3 drag→tech flow (assign a waiting customer, or move an assigned one, scoped to the dragged guest) ──
// (_statusWord is shared with the history view, defined lower in this module.)
// Entry point from the drop handler. fromTech set = already assigned there (a MOVE); null = a waiting
// customer (an ASSIGN). Break/Off is folded into the SAME confirm as the skills/override warnings so a
// drag never stacks two modals. ctx carries everything the warning/copy needs.
function dragDropToTech(entryId, fromTech, targetTech) {
  const entry = q().find(x => String(x.id) === String(entryId)); if (!entry) return;
  const tech = staffById(targetTech), techName = tech?.name || 'this tech';
  const deps = { statusOf: getAssignmentStatus, doesService: sid => _techDoesService(tech, sid), labelOf: sid => svc(sid)?.label || sid };
  const breakOff = (cfg().turns_break || []).includes(targetTech) ? 'Break' : ((cfg().turns_off || []).includes(targetTech) ? 'Off' : null);
  const ctx = { techName, breakOff };
  if (fromTech) _dragMove(entry, fromTech, targetTech, ctx, deps);
  else _dragAssign(entry, targetTech, ctx, deps);
}
function _dragAssign(entry, targetTech, ctx, deps) {
  const options = eligibleWaitingServices(entry, targetTech, deps);
  if (!options.length) { showToast(`No waiting services to assign for ${entry.name}`); return; }
  turnsAssignTarget = { techId: targetTech };
  _pickDragService('assign', `Assign ${entry.name} to ${ctx.techName}`, options, sid => assignServiceFromTurns(entry.id, sid), ctx);
}
function _dragMove(entry, fromTech, targetTech, ctx, deps) {
  const isManager = ['admin', 'manager'].includes(getActiveUser()?.role);
  const options = movableServices(entry, fromTech, { isManager, isPaidStatus, ...deps });
  if (!options.length) { showToast(`Nothing of ${entry.name}’s can move to ${ctx.techName}`); return; }
  _pickDragService('move', `Move which of ${entry.name}’s services to ${ctx.techName}?`, options, sid => _commitDragMove(entry.id, sid, fromTech, targetTech, ctx.techName), ctx);
}
// Re-find the entry at commit time + patch ONLY the moved assignment (queue.assignmentPatch, which the
// store applies to the CURRENT entry by id). This is what keeps the async think-time in the picker/
// confirm from letting a stale whole-entry upsert clobber a concurrent fees/items/discount edit (§14).
function _commitDragMove(entryId, serviceId, fromTech, targetTech, techName) {
  const entry = q().find(x => String(x.id) === String(entryId)); if (!entry) return;
  const a0 = (entry.assignments || []).find(x => x.serviceId === serviceId && x.techId === fromTech);
  if (!a0) { showToast('That service is no longer there to move'); return; }
  const a = JSON.parse(JSON.stringify(a0));            // patch a clone of only this assignment
  a.techId = targetTech; a.assignedAt = Date.now();    // dispatch stamps updatedAt/updatedBy; lands as the new tech's newest turn
  dispatch('queue.assignmentPatch', { entryId, serviceId, techId: fromTech, assignment: a });
  renderQueue(); renderTurns();
  showToast(`Moved ${svc(serviceId)?.label || 'service'} to ${techName}`);
}
// 0 → caller already toasted; 1 → straight through (still confirms if warnings apply); 2+ → picker.
let _dragPickState = null;
function _pickDragService(action, title, options, onPick, ctx) {
  const pick = opt => _confirmThenCommit(action, opt, onPick, ctx);
  if (options.length === 1) { pick(options[0]); return; }
  _dragPickState = { options, pick };
  document.getElementById('turns-assign-label').textContent = title;
  document.getElementById('turns-assign-list').innerHTML = options.map((o, i) => `<button onclick="turnsDragPickChoose(${i})" class="w-full flex items-center gap-3 px-4 py-3 hover:bg-surface-container transition-colors text-left border-t border-surface-container-high">
    <div class="w-2 h-2 rounded-full ${o.canDo ? 'bg-amber-400' : 'bg-outline-variant'} flex-shrink-0"></div>
    <span class="text-sm font-body font-semibold text-on-surface flex-1">${escHtml(o.svcLabel)}</span>
    ${o.needsOverride ? `<span class="text-[10px] font-body text-on-surface-variant flex-shrink-0">${_statusWord(o.status)}</span>` : ''}
    ${!o.canDo ? '<span class="text-[10px] font-body text-on-surface-variant italic flex-shrink-0">not their usual</span>' : ''}
  </button>`).join('');
  const m = document.getElementById('turns-assign-modal'); m.classList.remove('hidden'); m.style.display = 'flex';
}
export function turnsDragPickChoose(i) {
  const st = _dragPickState; _dragPickState = null; closeTurnsAssignModal();
  const opt = st && st.options[i]; if (opt) st.pick(opt);
}
// Break/Off + skills (menu) + done override reasons combine into ONE confirm (never stacked modals),
// phrased with the right verb for the action ('assign' | 'move'). `ctx.techName` is for copy only.
function _confirmThenCommit(action, opt, onPick, ctx) {
  const go = () => onPick(opt.serviceId);
  const verb = action === 'move' ? 'Move' : 'Assign';
  const warns = [];
  if (ctx.breakOff) warns.push(`${ctx.techName} is on ${ctx.breakOff}.`);
  if (!opt.canDo) warns.push(`${ctx.techName} doesn’t normally do ${opt.svcLabel}.`);
  if (opt.needsOverride) warns.push(`${opt.svcLabel} is already ${_statusWord(opt.status)}.`);
  if (warns.length && window.showWarnModal) window.showWarnModal(`${verb} anyway?`, warns.join(' '), go, `Yes, ${verb.toLowerCase()}`);
  else go();
}

// ── Tech status menu ──────────────────────────────
let _techStatusMenuId = null;
export function showTechStatusMenu(event, staffId, from) {
  event.stopPropagation();
  const menu = document.getElementById('tech-status-menu');
  if (_techStatusMenuId === staffId && menu && !menu.classList.contains('hidden')) { closeTechStatusMenu(); return; }
  _techStatusMenuId = staffId;
  _tsmRemovePending = null; _tsmEditingId = null;   // never carry a pending remove/edit from the previous tech
  const st = staffById(staffId);
  if (!menu || !st) return;
  document.getElementById('tech-status-menu-name').textContent = st.name;
  const photoEl = document.getElementById('tech-status-menu-photo');
  if (photoEl) {
    const sc = getTechStatusColor(staffId);
    // Opened from the Turns board → the big ring uses the Turns palette (same colour as the little avatar); from
    // anywhere else (Floor Plan, Queue) it keeps the legacy status colour. `from` is optional: old callers unchanged.
    if (from === 'turns') sc.bg = turnsTechPalette(sc.label).line;
    photoEl.innerHTML = st.photo
      ? `<img src="${escHtml(st.photo)}" style="width:175px;height:175px;border-radius:50%;object-fit:cover;border:6px solid ${sc.bg}">`
      : `<div style="width:175px;height:175px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:${sc.bg}20;border:6px solid ${sc.bg};color:${sc.bg};font-family:var(--font-headline);font-weight:700;font-size:72px">${escHtml(String(st.name || '?').charAt(0).toUpperCase())}</div>`;
  }
  // Highlight the tech's CURRENT state (available / on break / off); dim the other two.
  const cur = cfg().turns_off.includes(staffId) ? 'off' : cfg().turns_break.includes(staffId) ? 'break' : 'available';
  document.getElementById('tsm-available').style.opacity = cur === 'available' ? '1' : '0.4';
  document.getElementById('tsm-break').style.opacity = cur === 'break' ? '1' : '0.4';
  document.getElementById('tsm-off').style.opacity = cur === 'off' ? '1' : '0.4';
  // Services split into what the tech CAN do (green ✓) and CAN'T (red ✗); empty menu = does everything.
  const split = _techServiceSplit(st, cfg().services);
  const svcRow = (s, icon, color) => `<div class="flex items-start gap-1" style="break-inside:avoid;margin-bottom:2px"><span class="material-symbols-outlined" style="font-size:14px;color:${color};flex-shrink:0;line-height:1.35">${icon}</span><span>${escHtml(s.label)}</span></div>`;
  document.getElementById('tech-status-menu-services').innerHTML = split.available.length ? split.available.map(s => svcRow(s, 'check', '#1d9e75')).join('') : '<div class="italic text-outline">None</div>';
  const noEl = document.getElementById('tsm-svc-no'); if (noEl) noEl.innerHTML = split.unavailable.length ? split.unavailable.map(s => svcRow(s, 'close', '#e24b4a')).join('') : '<div class="italic text-outline">—</div>';
  // Notes/preferences: a per-note list (add/edit/remove), editable by managers, read-only for others.
  _tsmCanEdit = canDo('manageStaff');
  renderTechNotesColumn(staffId);
  const rect = event.currentTarget.getBoundingClientRect();
  // Wider popup (available | not-available | notes, 3 columns): clamp left to the viewport, floored at 8 so it never pins off-screen.
  menu.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 776)) + 'px';
  menu.classList.remove('hidden');
  // Content-aware: flip above the tech if it would overflow the bottom of the viewport.
  const menuH = menu.offsetHeight;
  const openAbove = (window.innerHeight - rect.bottom) < (menuH + 16) && rect.top > (menuH + 16);
  menu.style.top = (openAbove ? rect.top - menuH - 8 : rect.bottom + 8) + 'px';
  // Named outside-click handler (not {once:true}) that IGNORES clicks inside the popup, so the notes
  // textarea can be focused/typed without dismissing. addEventListener dedupes the same reference, so
  // re-opening never stacks it; closeTechStatusMenu removes it (the single close path → no leak).
  // CAPTURE phase is REQUIRED: a note edit/remove/add button re-renders the notes column (replaces
  // innerHTML) in its own click handler, detaching the clicked element. In the bubble phase this
  // handler would then see e.target already removed from the DOM → m.contains(e.target) is false →
  // it would wrongly close the popup (edit/remove "silently failed"). Capturing runs the containment
  // check BEFORE the button handler mutates the DOM, so an in-popup click is correctly kept open.
  setTimeout(() => document.addEventListener('click', _tsmOutsideClick, true), 10);
}
function _tsmOutsideClick(e) {
  const m = document.getElementById('tech-status-menu');
  if (m && m.contains(e.target)) return;   // clicks inside the popup keep it open (textarea, etc.)
  closeTechStatusMenu();
}
export function closeTechStatusMenu() {
  flushTechNoteDraft();   // commit a half-typed add-box / open inline edit on EVERY close path (X, Break/Off, outside)
  document.removeEventListener('click', _tsmOutsideClick, true);   // must match the capture flag used to add it
  document.getElementById('tech-status-menu')?.classList.add('hidden');
  _techStatusMenuId = null;
  _tsmRemovePending = null;
  _tsmEditingId = null;
}

// ── Tech notes list (per-note add/edit/remove via the staff.notePatch op) ─────
let _tsmCanEdit = false;        // manager-only edit controls
let _tsmRemovePending = null;   // noteId awaiting a 2nd tap to confirm removal
let _tsmEditingId = null;       // noteId currently being inline-edited
const _noteUid = () => (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : 'n-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);

// Re-reads the tech's current notes from the store and repaints the notes column in place (the popup
// is built imperatively with no store subscription, so each add/edit/remove calls this).
export function renderTechNotesColumn(staffId) {
  const list = document.getElementById('tsm-notes-list'); if (!list) return;
  const notes = normalizeNotesList(staffById(staffId));
  const canEdit = _tsmCanEdit;
  const rows = notes.map(n => `<div class="flex items-start gap-1.5 py-1 border-b border-surface-container-high" data-note-id="${n.id}">
      <span class="flex-1 text-xs font-body text-on-surface" style="white-space:pre-wrap;word-break:break-word">${escHtml(n.text)}</span>
      ${canEdit ? `<button onclick="tsmEditNote('${n.id}')" title="Edit" class="text-outline hover:text-primary flex-shrink-0 p-1 -m-0.5"><span class="material-symbols-outlined" style="font-size:15px">edit</span></button><button onclick="tsmRemoveNote('${n.id}', this)" title="Remove" class="text-outline hover:text-error flex-shrink-0 p-1 -m-0.5"><span class="material-symbols-outlined" style="font-size:15px">close</span></button>` : ''}
    </div>`).join('') || `<div class="text-xs font-body italic text-outline py-1">${canEdit ? 'No notes yet — add one below.' : 'No notes yet.'}</div>`;
  const addBox = canEdit ? `<div class="flex items-center gap-1.5 mt-2">
      <input id="tsm-note-input" type="text" maxlength="${NOTE_MAX}" placeholder="Add a note…" onkeydown="if(event.key==='Enter')tsmAddNote()" class="flex-1 min-w-0 border border-surface-container-high rounded-lg px-2 py-1 text-xs font-body text-on-surface bg-transparent outline-none focus:border-primary">
      <button onclick="tsmAddNote()" class="flex-shrink-0 px-2.5 py-1 rounded-lg text-xs font-body font-semibold" style="background:#2a7a4f;color:#fff">Add</button>
    </div>` : '';
  list.innerHTML = rows + addBox;
}
export function tsmAddNote() {
  const inp = document.getElementById('tsm-note-input'), id = _techStatusMenuId; if (!inp || !id) return;
  const text = (inp.value || '').trim(); if (!text) return;
  dispatch('staff.notePatch', { id, action: 'add', note: { id: _noteUid(), text } });
  renderTechNotesColumn(id);
  document.getElementById('tsm-note-input')?.focus();
}
export function tsmEditNote(noteId) {
  const row = document.querySelector(`#tsm-notes-list [data-note-id="${noteId}"]`), id = _techStatusMenuId; if (!row || !id) return;
  const n = normalizeNotesList(staffById(id)).find(x => x.id === noteId); if (!n) return;
  _tsmEditingId = noteId;
  row.innerHTML = `<input id="tsm-edit-input" type="text" maxlength="${NOTE_MAX}" onkeydown="if(event.key==='Enter')tsmEditSave('${noteId}')" class="flex-1 min-w-0 border border-primary rounded-lg px-2 py-1 text-xs font-body text-on-surface bg-transparent outline-none">
    <button onclick="tsmEditSave('${noteId}')" title="Save" class="text-primary flex-shrink-0"><span class="material-symbols-outlined" style="font-size:16px">check</span></button>`;
  const inp = row.querySelector('#tsm-edit-input'); if (inp) { inp.value = n.text; inp.focus(); }
}
export function tsmEditSave(noteId) {
  const inp = document.getElementById('tsm-edit-input'), id = _techStatusMenuId; if (!id) return;
  _tsmEditingId = null;
  const text = (inp?.value || '').trim();
  dispatch('staff.notePatch', text
    ? { id, action: 'edit', note: { id: noteId, text } }
    : { id, action: 'remove', note: { id: noteId } });   // cleared to empty → remove it
  renderTechNotesColumn(id);
}
export function tsmRemoveNote(noteId, btn) {
  const id = _techStatusMenuId; if (!id) return;
  if (_tsmRemovePending === noteId) {   // 2nd tap confirms
    _tsmRemovePending = null;
    dispatch('staff.notePatch', { id, action: 'remove', note: { id: noteId } });
    renderTechNotesColumn(id);
    return;
  }
  _tsmRemovePending = noteId;
  if (btn) btn.innerHTML = '<span class="text-[10px] font-semibold text-error">Remove?</span>';
  setTimeout(() => { if (_tsmRemovePending === noteId && _techStatusMenuId === id) { _tsmRemovePending = null; renderTechNotesColumn(id); } }, 3000);
}
// On close: commit a pending inline edit, then a non-empty add-box draft, so nothing typed is lost.
export function flushTechNoteDraft() {
  const id = _techStatusMenuId; if (!id) return;
  const draft = (document.getElementById('tsm-note-input')?.value || '').trim();   // snapshot BEFORE edit-save repaints the column
  if (_tsmEditingId && document.getElementById('tsm-edit-input')) tsmEditSave(_tsmEditingId);
  if (draft) dispatch('staff.notePatch', { id, action: 'add', note: { id: _noteUid(), text: draft } });
}
export function setTechBreak(isBreak) {
  if (!_techStatusMenuId) return;
  const id = _techStatusMenuId;
  let brk = cfg().turns_break.filter(x => x !== id);
  if (isBreak) brk.push(id);
  setBreak(brk);
  setOff(cfg().turns_off.filter(x => x !== id));
  closeTechStatusMenu();
  renderTurnsTechGrid();
}
export function setTechOff() {
  if (!_techStatusMenuId) return;
  toggleTurnsOffStaff(_techStatusMenuId);
  closeTechStatusMenu();
}
export function toggleTurnsOffStaff(staffId) {
  const off = cfg().turns_off;
  if (off.includes(staffId)) setOff(off.filter(id => id !== staffId));
  else { setOff([...off, staffId]); setBreak(cfg().turns_break.filter(id => id !== staffId)); }
  renderTurns();
}

// ── Tech selector modal (roster) ──────────────────
export function showTurnsTechSelector() {
  const list = document.getElementById('turns-tech-selector-list');
  const currentOrder = getActiveTurnsOrder();
  const activeOnly = activeStaff();
  if (activeOnly.length === 0) {
    list.innerHTML = `<div class="text-sm font-body text-on-surface-variant py-6 text-center">No staff found. Add staff in <strong>Settings → Staff Management</strong> first.</div>`;
    const m = document.getElementById('turns-tech-modal'); m.classList.remove('hidden'); m.style.display = 'flex'; return;
  }
  const remaining = activeOnly.filter(s => !currentOrder.includes(s.id)).sort(byName);
  const allForDisplay = [...currentOrder.map(id => activeOnly.find(s => s.id === id)).filter(Boolean), ...remaining];
  list.innerHTML = allForDisplay.map(st => {
    const inOrder = currentOrder.includes(st.id), orderIdx = currentOrder.indexOf(st.id);
    const photo = st.photo ? `<img src="${escHtml(st.photo)}" class="w-9 h-9 rounded-full object-cover flex-shrink-0">` : `<div class="w-9 h-9 rounded-full bg-surface-container-high flex items-center justify-center flex-shrink-0"><span class="text-xs font-headline font-bold text-on-surface">${escHtml(String(st.name || '').charAt(0))}</span></div>`;
    return `<div class="flex items-center gap-3 p-3 rounded-xl mb-1 cursor-pointer select-none tech-order-item ${inOrder ? 'bg-primary/10 border border-primary/30' : 'bg-surface-container border border-transparent'}" data-staff-id="${st.id}" data-in-order="${inOrder}" onclick="toggleTurnsTechOrder('${st.id}')">
      <span class="material-symbols-outlined text-outline-variant cursor-grab tech-drag-handle" style="font-size:20px" onpointerdown="startTechReorder(event)">drag_indicator</span>${photo}
      <div class="flex-grow"><div class="font-headline font-semibold text-on-surface text-sm">${escHtml(st.name)}</div>${inOrder ? `<div class="text-[11px] font-body text-primary">Turn order: #${orderIdx+1}</div>` : '<div class="text-[11px] font-body text-on-surface-variant">Not in today\'s rotation</div>'}</div>
      <div class="w-6 h-6 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${inOrder ? 'bg-primary border-primary' : 'border-outline-variant'}">${inOrder ? '<span class="material-symbols-outlined text-on-primary" style="font-size:14px;font-variation-settings:\'FILL\' 1">check</span>' : ''}</div></div>`;
  }).join('');
  const m = document.getElementById('turns-tech-modal'); m.classList.remove('hidden'); m.style.display = 'flex';
}
export function checkAllTechs() { setOrder([...activeStaff()].sort(byName).map(s => s.id)); showTurnsTechSelector(); }
export function uncheckAllTechs() { setOrder([]); showTurnsTechSelector(); }
export function toggleTurnsTechOrder(staffId) {
  const order = getActiveTurnsOrder();
  setOrder(order.includes(staffId) ? order.filter(id => id !== staffId) : [...order, staffId]);
  showTurnsTechSelector();
}
export function saveTurnsTechOrder() {
  closeTurnsTechModal();
  renderTurns();
  showToast(getActiveTurnsOrder().length + ' technician' + (getActiveTurnsOrder().length !== 1 ? 's' : '') + ' in today\'s rotation');
}
export function closeTurnsTechModal() { const m = document.getElementById('turns-tech-modal'); m.classList.add('hidden'); m.style.display = ''; }

// Tech selector drag-reorder
let _reorderDragging = null, _reorderClone = null, _reorderList = null;
export function startTechReorder(e) {
  e.stopPropagation();
  const item = e.currentTarget.closest('.tech-order-item');
  if (!item) return;
  _reorderDragging = item; _reorderList = item.parentNode;
  const rect = item.getBoundingClientRect();
  _reorderClone = item.cloneNode(true);
  _reorderClone.style.cssText = `position:fixed;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;opacity:0.9;pointer-events:none;z-index:9999;border-radius:12px;box-shadow:0 12px 30px rgba(0,0,0,0.28);transform:rotate(-1.5deg) scale(1.02);`;
  document.body.appendChild(_reorderClone);
  item.style.opacity = '0.3';
  document.addEventListener('pointermove', onTechReorderMove);
  document.addEventListener('pointerup', onTechReorderEnd, { once: true });
  e.preventDefault();
}
function onTechReorderMove(e) {
  if (!_reorderClone) return;
  _reorderClone.style.top = (e.clientY - 25) + 'px';
  const items = [..._reorderList.querySelectorAll('.tech-order-item')];
  items.forEach(i => i.classList.remove('drop-above'));
  const hovered = items.find(i => { if (i === _reorderDragging) return false; const r = i.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; });
  if (hovered) hovered.classList.add('drop-above');
}
function onTechReorderEnd(e) {
  document.removeEventListener('pointermove', onTechReorderMove);
  if (_reorderClone) { _reorderClone.remove(); _reorderClone = null; }
  if (!_reorderDragging) return;
  _reorderDragging.style.opacity = '';
  const items = [..._reorderList.querySelectorAll('.tech-order-item')];
  items.forEach(i => i.classList.remove('drop-above'));
  const hovered = items.find(i => { if (i === _reorderDragging) return false; const r = i.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; });
  if (hovered && hovered !== _reorderDragging) {
    _reorderList.insertBefore(_reorderDragging, hovered);
    setOrder([..._reorderList.querySelectorAll('.tech-order-item[data-in-order="true"]')].map(el => el.dataset.staffId));
    showTurnsTechSelector();
  }
  _reorderDragging = null; _reorderList = null;
}


// ── History (device-local archive) ────────────────
// Archive one day's turns snapshot into the device-local history (a fallback for the
// history grids; Reports + turns grids primarily rebuild from synced records). Filtered to
// the given day so the rollover keys the JUST-ENDED day correctly — the old "archive today
// at 4 AM" mis-keyed it, since todayStr() was already the new day by then.
export function archiveTurnsForDay(dateStr) {
  turnsHistory[dateStr] = {
    order: [...cfg().turns_order],
    snapshot: q().filter(e => localDateStr(new Date(e.checkinTime)) === dateStr)
      .map(e => ({ id: String(e.id), name: e.name, phone: e.phone||'', services: e.services, assignments: e.assignments||[], totalCost: e.totalCost||0, status: e.status, checkinTime: e.checkinTime })),
  };
  const keys = Object.keys(turnsHistory).sort().slice(-90);
  const pruned = {}; keys.forEach(k => pruned[k] = turnsHistory[k]);
  turnsHistory = pruned; saveTurnsHistory();
}
// Close out a finished day during the daily rollover: archive it, then clear the rotation
// so the new day starts fresh.
export function rolloverTurns(closedDateStr) { archiveTurnsForDay(closedDateStr); setOrder([]); setOff([]); }
export function openTurnsHistoryPicker(ev) {
  const today = new Date();
  const presets = [0, 1, 2, 3, 4, 5, 6].map(n => {
    const d = new Date(today); d.setDate(d.getDate() - n);
    return { label: n === 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`, date: localDateStr(d) };
  });
  window.openDayPicker?.(ev, { value: turnsViewingHistory || todayStr(), onPick: loadTurnsHistory, presets });
}
export function loadTurnsHistory(dateStr) {
  const today = todayStr();
  if (!dateStr || dateStr === today) { clearTurnsHistory(); return; }
  turnsViewingHistory = dateStr;
  const btn = document.getElementById('turns-date-btn-val'); if (btn) btn.textContent = dateBtnLabel(dateStr);
  renderTurns();   // the whole board: the Upcoming strip hides and Display repaints its past-day state too
}
export function clearTurnsHistory() {
  turnsViewingHistory = null;
  const btn = document.getElementById('turns-date-btn-val'); if (btn) btn.textContent = dateBtnLabel(null);
  renderTurns();
}
// Prev/next-day arrows on the Date bubble. Stepping to today (or a future day) returns
// to the live grid; you can't go past today (no future turns).
export function shiftTurnsDate(dir) {
  const cur = turnsViewingHistory ? new Date(turnsViewingHistory + 'T12:00:00') : new Date();
  cur.setDate(cur.getDate() + dir);
  const today = new Date(); today.setHours(0,0,0,0); cur.setHours(0,0,0,0);
  if (cur >= today) { clearTurnsHistory(); return; }
  loadTurnsHistory(localDateStr(cur));
}
// Past-day grid: built from the synced transaction records for the date (the same
// source Reports uses, so the two always agree), grouped per technician like the
// live grid. The device-local muse_turns_history snapshot is used only as a
// fallback for the tech ordering. Renders IDENTICALLY to the live grid — party
// dots (multiple guests on one ticket), split-tech link chips (one guest under
// 2+ techs), and group outlines — but greyed + read-only so a past day can't be
// changed by accident. Filled bubbles still open the historical edit modal for
// managers (intentional edit), so the look matches the live "paid" bubble exactly.
function histDayRecords(dateStr) {
  return (window.buildCombinedRecords?.() || []).filter(r => isPaidStatus(r.status) && localDateStr(new Date(r.checkinTime)) === dateStr);
}
function histAssignmentsByTech(recs) {
  const byTech = {};
  recs.forEach(r => (r.assignments || []).forEach(a => {
    const tid = a.techId || '__unassigned__';
    (byTech[tid] ||= []).push({ entry: r, assignment: a });
  }));
  Object.values(byTech).forEach(list => list.sort((x, y) =>
    (x.assignment.assignedAt || new Date(x.entry.checkinTime).getTime()) -
    (y.assignment.assignedAt || new Date(y.entry.checkinTime).getTime())));
  return byTech;
}
function renderTurnsHistoryView() {
  const grid = document.getElementById('turns-tech-grid');
  if (!grid) return;
  const dateStr = turnsViewingHistory;
  const dayRecs = histDayRecords(dateStr);
  const byTech = histAssignmentsByTech(dayRecs);
  const snap = turnsHistory[dateStr];

  // Same markers the live grid computes — fed from the day's records instead of q().
  // Party letters tie multiple guests on one ticket together; link chips flag one
  // guest with multiple service cards (same tech or split across techs).
  const partyLetters = partyLetterMap(dayRecs);
  const splitTags = new Map(); let _splitN = 0;
  dayRecs.forEach(r => {
    const assigned = (r.assignments || []).filter(a => a.techId).length;
    if (assigned >= 2) { splitTags.set(String(r.id), GROUP_COLORS[_splitN % GROUP_COLORS.length]); _splitN++; }
  });

  let order = (snap?.order || []).filter(id => id && staffById(id));
  if (order.length === 0) order = getActiveTurnsOrder();
  Object.keys(byTech).forEach(tid => { if (tid !== '__unassigned__' && !order.includes(tid)) order.push(tid); });

  const canAdd = canDo('historicalEntry');
  const addBtn = canAdd
    ? `<button onclick="showHistoricalEntryModal(null,'${dateStr}')" class="ml-auto flex items-center gap-1 bg-primary text-on-primary px-3 py-1.5 rounded-lg text-xs font-headline font-bold active:scale-95 transition-all"><span class="material-symbols-outlined" style="font-size:16px">add</span> Add turn to this day</button>`
    : '';
  const banner = `<div class="bg-secondary-container/30 rounded-xl px-4 py-2 mb-3 text-sm font-body text-on-surface-variant flex items-center gap-2"><span class="material-symbols-outlined" style="font-size:16px">history</span> Past day — built from saved transactions${canAdd ? '. Tap a turn to edit.' : ''}${addBtn}</div>`;

  const hasData = Object.values(byTech).some(l => l.length);
  if (!hasData) {
    grid.innerHTML = banner + `<div class="text-sm font-body text-on-surface-variant py-8 text-center opacity-70">No completed turns recorded for this day.${canAdd ? '<br>Use “Add turn to this day” to recreate them.' : ''}</div>`;
    return;
  }

  const rowFor = (tid) => {
    const items = byTech[tid] || [];
    if (!items.length) return '';
    const isUnassigned = tid === '__unassigned__';
    const st = isUnassigned ? null : staffById(tid);
    if (!isUnassigned && !st) return '';
    const name = isUnassigned ? 'Unassigned' : st.name;
    const accent = isUnassigned ? '#71717a' : '#1a5252';
    const accentFill = isUnassigned ? 'rgba(161,161,170,0.20)' : 'rgba(26,82,82,0.10)';

    let full = 0, half = 0, bonus = 0, billed = 0;
    items.forEach(({ assignment: a }) => {
      const t = classifyTurn(a.cost || 0, a.serviceId || '');
      if (t === 'full') full++; else if (t === 'half') half += 0.5; else if (t === 'bonus') bonus++;
      billed += a.cost || 0;
    });
    // Same technician look as the live board, built ONLY from the shared classes — no status button, no
    // resizer, no drop / drag hooks: a past day is a record, not a live surface.
    const avatar = (!isUnassigned && st.photo) ? `<img src="${escHtml(st.photo)}" class="turns-av-img" alt="">` : `<span class="turns-av-ini">${isUnassigned ? '?' : escHtml(turnsInitials(name))}</span>`;
    const techCell = `<div class="turns-tech-cell" style="--tp-line:${accent};--tp-fill:${accentFill};--tp-text:${isUnassigned ? '#52525b' : '#1a5252'}">
      <div class="turns-tech-top is-static"><span class="turns-av">${avatar}</span><span class="turns-tech-meta"><span class="turns-tech-billed turns-billed">$${billed.toFixed(0)} billed</span></span></div>
      <div class="turns-tech-name" title="${escHtml(name)}">${escHtml(name)}</div>
      ${turnsCountersHtml({ total: full + half, unknown: 0, bonus, addon: null })}
    </div>`;

    let turnCounter = 0;
    const slotHtml = items.map(({ entry: e, assignment: a }) => {
      const cost = a.cost || 0;
      const tt = classifyTurn(cost, a.serviceId || '');
      if (tt === 'full') turnCounter += 1; else if (tt === 'half') turnCounter += 0.5;
      const turnLabelNum = Number.isInteger(turnCounter) ? turnCounter : turnCounter.toFixed(1);
      const turnLabel = tt === 'bonus' ? 'Bonus' : (cost === 0 ? '?' : '' + turnLabelNum);
      const timeStr = new Date(e.checkinTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      // Same group outline + party letter + "1/2" link chip as the live grid.
      const outline = e.groupId ? `;outline:2px solid ${e.groupColor||'#e8a230'};outline-offset:-1px` : '';
      const inner = turnsCardInnerHtml({ e, a, key: 'paid', tt, turnLabel, estimated: false, hideSvc: false, hideTime: true, live: false,
        partyLetter: e.groupId ? (partyLetters.get(e.groupId) || '•') : null, partyColor: e.groupColor, splitColor: splitTags.get(String(e.id)), metaHtml: timeStr });
      const tap = canAdd ? `onclick="showHistoricalEntryModal('${e.id}')"` : '';
      return `<div class="flex-shrink-0 w-[150px] px-1">
        <button ${tap} class="turns-card tc-paid w-full rounded-xl px-2 py-1.5 text-left ${canAdd ? 'active:scale-95 cursor-pointer' : 'cursor-default'} transition-all text-xs font-body" style="min-height:66px${outline}">
          ${inner}
        </button></div>`;
    }).join('');

    return `<div class="turns-tech-row">${techCell}<div class="turns-divider" aria-hidden="true"></div>
      <div class="turns-slot-row flex gap-1.5 overflow-x-auto pb-0.5" style="min-width:0;flex:1;scrollbar-width:thin">${slotHtml}</div></div>`;
  };

  grid.innerHTML = banner + order.map(rowFor).filter(Boolean).join('') + rowFor('__unassigned__');
  // Mouse-wheel → horizontal scroll for each tech's turn row (same as the live grid; the past-day
  // rows were missing this handler, so the wheel didn't scroll them).
  grid.querySelectorAll('.turns-slot-row').forEach(row => {
    row.addEventListener('wheel', e => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && row.scrollWidth > row.clientWidth) { row.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
  });
}

// ── Export (CSV + PDF) — the currently-viewed day (today or a history date) ────
const _statusWord = ss => isPaidStatus(ss) ? 'Paid' : ss === 'complete' ? 'Done' : ss === 'inservice' ? 'In service' : 'Waiting';
// Roll an assignment list (+ today's skips) into a per-tech summary + per-turn detail.
function _turnRowsFromItems(items, skips, isHistory) {
  const merged = [
    ...items.map(it => ({ kind: 'a', it, t: it.assignment.assignedAt || new Date(it.entry.checkinTime).getTime() })),
    ...(skips || []).map(sk => ({ kind: 'skip', sk, t: new Date(sk.at).getTime() })),
  ].sort((a, b) => a.t - b.t);
  let counter = 0, full = 0, half = 0, bonus = 0, billed = 0;
  const detail = [];
  merged.forEach(m => {
    if (m.kind === 'skip') {
      counter += 1; full += 1;
      detail.push({ turn: counter, customer: '(skipped turn)', service: 'Turn passed · no customer', station: '', cost: 0, status: 'Skipped', time: new Date(m.sk.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
      return;
    }
    const { entry: e, assignment: a } = m.it;
    const tt = classifyTurn(a.cost || 0, a.serviceId || '');
    if (tt === 'full') { counter += 1; full += 1; } else if (tt === 'half') { counter += 0.5; half += 0.5; } else if (tt === 'bonus') bonus += 1;
    const ss = getAssignmentStatus(e, a);
    if (isHistory || ss === 'complete' || isPaidStatus(ss)) billed += a.cost || 0;   // earned once the work is done
    const s = svc(a.serviceId);
    detail.push({
      turn: tt === 'bonus' ? 'Bonus' : (a.cost ? (Number.isInteger(counter) ? counter : counter.toFixed(1)) : '?'),
      customer: e.name, service: s ? s.label : (e.services || []).map(sid => svc(sid)?.label || '?').join(', '),
      station: a.station || '', cost: a.cost || 0, status: _statusWord(ss),
      time: new Date(e.checkinTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  });
  return { turnsTotal: full + half, bonus, billed, detail };
}
function turnsExportData() {
  const dateStr = turnsViewingHistory || todayStr();
  const isHistory = !!turnsViewingHistory;
  const rows = [];
  if (isHistory) {
    const byTech = histAssignmentsByTech(histDayRecords(dateStr));
    const snap = turnsHistory[dateStr];
    let order = (snap?.order || []).filter(id => id && staffById(id));
    if (order.length === 0) order = getActiveTurnsOrder();
    Object.keys(byTech).forEach(tid => { if (tid !== '__unassigned__' && !order.includes(tid)) order.push(tid); });
    if (byTech['__unassigned__']) order.push('__unassigned__');
    order.forEach(tid => {
      const items = byTech[tid] || []; if (!items.length) return;
      const name = tid === '__unassigned__' ? 'Unassigned' : staffById(tid)?.name; if (!name) return;
      rows.push({ name, status: '—', ..._turnRowsFromItems(items, [], true) });
    });
  } else {
    getActiveTurnsOrder().forEach(staffId => {
      const st = staffById(staffId); if (!st) return;
      rows.push({ name: st.name, status: getTechStatusColor(staffId).label, ..._turnRowsFromItems(getTechAllAssignments(staffId), todaySkips(staffId), false) });
    });
  }
  return { dateStr, isHistory, rows };
}
export function exportTurnsCSV() {
  const { dateStr, rows } = turnsExportData();
  const m = [];
  m.push(['Technician Turns', new Date(dateStr + 'T12:00:00').toLocaleDateString()]);
  m.push([]); m.push(['SUMMARY']); m.push(['Technician', 'Status', 'Turns', 'Bonus', 'Billed']);
  rows.forEach(r => m.push([r.name, r.status, r.turnsTotal, r.bonus, '$' + r.billed.toFixed(2)]));
  m.push([]); m.push(['DETAIL']); m.push(['Technician', 'Turn', 'Customer', 'Service', 'Station', 'Cost', 'Status', 'Time']);
  rows.forEach(r => r.detail.forEach(d => m.push([r.name, d.turn, d.customer, d.service, d.station, d.cost ? '$' + Number(d.cost).toFixed(2) : '', d.status, d.time])));
  const csv = m.map(line => line.map(c => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a'); a.href = url; a.download = `muse-turns-${dateStr}.csv`; a.click(); URL.revokeObjectURL(url);
  showToast('Turns exported as CSV (opens in Excel)');
}
export function exportTurnsPDF() {
  const { dateStr, rows } = turnsExportData();
  const dt = new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const totalTurns = rows.reduce((s, r) => s + r.turnsTotal, 0), totalBilled = rows.reduce((s, r) => s + r.billed, 0);
  const sumRows = rows.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.status)}</td><td style="text-align:center">${r.turnsTotal}</td><td style="text-align:center">${r.bonus}</td><td style="text-align:right">$${r.billed.toFixed(2)}</td></tr>`).join('');
  const detRows = rows.flatMap(r => r.detail.map(d => `<tr><td>${esc(r.name)}</td><td style="text-align:center">${esc(d.turn)}</td><td>${esc(d.customer)}</td><td>${esc(d.service)}</td><td>${esc(d.station)}</td><td style="text-align:right">${d.cost ? '$' + Number(d.cost).toFixed(2) : ''}</td><td>${esc(d.status)}</td><td>${esc(d.time)}</td></tr>`)).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Muse Turns — ${esc(dt)}</title>
    <style>@page{size:8.5in 11in;margin:0.5in}body{font-family:Arial,Helvetica,sans-serif;color:#1a1a1a}h1{font-size:18px;margin:0 0 2px}h2{font-size:13px;margin:18px 0 6px;border-bottom:2px solid #1a5252;padding-bottom:2px}.sub{color:#666;font-size:12px;margin-bottom:8px}table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #ccc;padding:4px 6px;text-align:left}th{background:#f0f4f4}</style></head>
    <body><h1>Technician Turns</h1><div class="sub">${esc(dt)} · ${rows.length} technician${rows.length !== 1 ? 's' : ''} · ${totalTurns} turns · $${totalBilled.toFixed(2)} billed</div>
    <h2>Summary</h2><table><thead><tr><th>Technician</th><th>Status</th><th style="text-align:center">Turns</th><th style="text-align:center">Bonus</th><th style="text-align:right">Billed</th></tr></thead><tbody>${sumRows || '<tr><td colspan="5">No turns this day.</td></tr>'}</tbody></table>
    <h2>Detail</h2><table><thead><tr><th>Technician</th><th style="text-align:center">Turn</th><th>Customer</th><th>Service</th><th>Station</th><th style="text-align:right">Cost</th><th>Status</th><th>Time</th></tr></thead><tbody>${detRows || '<tr><td colspan="8">No turns this day.</td></tr>'}</tbody></table>
    </body></html>`;
  const u = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const w = window.open(u, '_blank'); if (w) setTimeout(() => w.print(), 600); else showToast('Allow pop-ups to print');
  setTimeout(() => URL.revokeObjectURL(u), 5000);
}

// ── Drag & drop (event delegation) ────────────────
// Pure edge-scroll maths for a live drag: a finger/pointer within 56px of the grid's top or bottom edge scrolls it
// (signed px per frame, faster nearer the edge, capped at 16). With 12–15 technicians the target row is often
// off-screen, and a touch drag can't also scroll the page — so the board must scroll itself.
// x/left/right are optional: when given, the board only scrolls while the pointer is over it — the sidebar shares
// the board's vertical extent, so lifting its lowest card must not scroll the lanes away.
export function turnsEdgeScrollDelta(y, top, bottom, band = 56, max = 16, x, left, right) {
  if (Number.isFinite(x) && Number.isFinite(left) && Number.isFinite(right) && (x < left || x > right)) return 0;
  if (!Number.isFinite(y) || !Number.isFinite(top) || !Number.isFinite(bottom) || bottom - top < band * 2) return 0;
  if (y < top + band) return -Math.min(max, Math.max(1, Math.round(max * (top + band - y) / band)));
  if (y > bottom - band) return Math.min(max, Math.max(1, Math.round(max * (y - (bottom - band)) / band)));
  return 0;
}
(function initTurnsDrag() {
  let dragEntryId = null, dragTechId = null, dragClone = null, isDragging = false;
  // One animation-frame loop while a drag is live: edge auto-scroll + ONE elementFromPoint hit test per frame
  // (instead of measuring every slot on every pointermove, which drops frames with 15 technicians × 5+ slots).
  let lastPt = null, dragRaf = 0, hoverEmpty = null, hoverReorder = null;
  // A long-press pick-up seeds lastPt at the card with no finger movement; near the top/bottom of the board that would
  // scroll it by itself. Edge auto-scroll therefore waits for the first real pointermove.
  let dragMoved = false;
  function dragTick() {
    dragRaf = 0;
    if (!isDragging || !lastPt) return;
    const grid = document.getElementById('turns-tech-grid');
    if (grid && dragMoved) { const r = grid.getBoundingClientRect(); const dy = turnsEdgeScrollDelta(lastPt.y, r.top, r.bottom, undefined, undefined, lastPt.x, r.left, r.right); if (dy) grid.scrollTop += dy; }
    const pt = document.elementFromPoint(lastPt.x, lastPt.y);
    const empty = pt?.closest?.('.turns-empty-slot') || null;
    const filled = pt?.closest?.('.turns-filled-slot') || null;
    const reorder = filled && filled.dataset.techId === dragTechId && filled.dataset.entryId !== dragEntryId ? filled : null;
    if (empty !== hoverEmpty) { hoverEmpty?.classList.remove('turns-drop-highlight'); empty?.classList.add('turns-drop-highlight'); hoverEmpty = empty; }
    if (reorder !== hoverReorder) { hoverReorder?.classList.remove('turns-reorder-target'); reorder?.classList.add('turns-reorder-target'); hoverReorder = reorder; }
    dragRaf = requestAnimationFrame(dragTick);
  }
  function stopDragLoop() { if (dragRaf) cancelAnimationFrame(dragRaf); dragRaf = 0; lastPt = null; hoverEmpty = null; hoverReorder = null; }
  const DRAG_THRESH = 6; let startX = 0, startY = 0, pendingEntry = null;
  let justDragged = false;   // suppress the click that trails a real drag (so a reorder doesn't also open Assign&Price)
  // Touch: a customer bubble only becomes draggable after a tap-and-hold, so a normal
  // swipe scrolls the tech's turn row (overflow-x) / the waiting list instead of grabbing
  // the bubble. Mouse keeps the move-threshold drag (no drag-to-scroll on desktop).
  let longPressTimer = null, longPressArmed = false, pointerKind = 'mouse';
  const LONG_PRESS_MS = 400;   // hold this long before a bubble lifts
  const TOUCH_CANCEL = 10;     // finger travel (px) before the hold fires = "scroll", not "grab"
  function getTarget(e, selector) { let el = e.target; while (el && el !== document.body) { if (el.matches && el.matches(selector)) return el; el = el.parentElement; } return null; }
  function startDrag(card) {
    isDragging = true; dragEntryId = card.dataset.entryId; dragTechId = card.dataset.techId || null;
    const rect = card.getBoundingClientRect();
    dragClone = card.cloneNode(true);
    dragClone.style.cssText = ['position:fixed',`left:${rect.left}px`,`top:${rect.top}px`,`width:${rect.width}px`,'opacity:0.92','pointer-events:none','z-index:9999','border-radius:12px','box-shadow:0 14px 44px rgba(0,0,0,0.28)','transform:rotate(1.5deg) scale(1.03)','transition:none','background:white'].join(';');
    dragClone.classList.add('turns-drag-clone');
    document.body.appendChild(dragClone);
    card.style.opacity = '0.2'; card.style.transform = 'scale(0.97)';
    dragMoved = false;
    lastPt = { x: rect.left + rect.width / 2, y: rect.top + 30 };
    if (!dragRaf) dragRaf = requestAnimationFrame(dragTick);
    _turnsHoverDragStart();
  }
  function endDrag(e) {
    _turnsHoverDragEnd();
    if (!isDragging) { pendingEntry = null; return; }
    isDragging = false; stopDragLoop();
    justDragged = true; setTimeout(() => { justDragged = false; }, 400);
    if (dragClone) { dragClone.remove(); dragClone = null; }
    document.querySelectorAll('#turns-waiting-list [data-entry-id], #turns-active-list [data-entry-id], .turns-filled-slot').forEach(c => { c.style.opacity = ''; c.style.transform = ''; });
    document.querySelectorAll('.turns-empty-slot').forEach(s => s.classList.remove('turns-drop-highlight'));
    document.querySelectorAll('.turns-reorder-target').forEach(s => s.classList.remove('turns-reorder-target'));
    const capturedId = dragEntryId, capturedTech = dragTechId;
    dragEntryId = null; dragTechId = null; pendingEntry = null;
    if (!capturedId) return;
    const pt = document.elementFromPoint(e.clientX, e.clientY);
    const filledTarget = pt?.closest('.turns-filled-slot');
    if (filledTarget && filledTarget.dataset.techId === capturedTech && filledTarget.dataset.entryId !== capturedId) {
      window.showWarnModal?.('Reorder turns?', 'Move this customer before the selected slot? All other turns shift accordingly.', () => reorderTurnSlots(capturedTech, capturedId, filledTarget.dataset.entryId));
      return;
    }
    // Resolve the target tech from anywhere on a tech's row — the empty "+" slot OR a filled slot — so
    // "drop onto this tech" always works, not only on the empty slot.
    const targetTech = pt?.closest('.turns-drop-zone')?.dataset.techId || filledTarget?.dataset.techId;
    if (!targetTech) return;
    // Dropped an assigned customer back on their OWN tech (not a reorder) → nothing to reassign.
    if (capturedTech && capturedTech === targetTech) return;
    // capturedTech set = this customer is already assigned there → a MOVE; null = waiting → an ASSIGN.
    // Both route through the scoped "which service?" flow (only the dragged customer).
    dragDropToTech(capturedId, capturedTech, targetTech);
  }
  document.addEventListener('pointerdown', function(e) {
    if (e.button !== 0) return;
    const card = getTarget(e, '.turns-filled-slot, #turns-waiting-list [data-entry-id], #turns-active-list [data-entry-id]');
    if (!card) return;
    // We don't preventDefault, so a tap still fires the button's click (opens
    // Assign&Price); a drag suppresses the trailing click via justDragged.
    startX = e.clientX; startY = e.clientY; pendingEntry = card; longPressArmed = false;
    pointerKind = e.pointerType || 'mouse';
    clearTimeout(longPressTimer);
    if (pointerKind === 'touch') {
      // Arm the drag only after a stationary hold; a swipe cancels it (below) so the row scrolls.
      longPressTimer = setTimeout(() => {
        if (pendingEntry && !isDragging) { longPressArmed = true; startDrag(pendingEntry); if (navigator.vibrate) navigator.vibrate(12); }
      }, LONG_PRESS_MS);
    }
  });
  document.addEventListener('pointermove', function(e) {
    if (isDragging && dragClone) {
      const w = parseFloat(dragClone.style.width);
      dragClone.style.left = (e.clientX - w/2) + 'px'; dragClone.style.top = (e.clientY - 30) + 'px';
      lastPt = { x: e.clientX, y: e.clientY }; dragMoved = true;   // the per-frame loop (dragTick) does the highlight + edge scroll
      return;
    }
    if (pendingEntry && !isDragging) {
      const dx = e.clientX - startX, dy = e.clientY - startY, dist = Math.sqrt(dx*dx + dy*dy);
      if (pointerKind === 'touch') {
        // Moved before the hold fired → it's a scroll, not a grab: stand down.
        if (dist > TOUCH_CANCEL) { clearTimeout(longPressTimer); pendingEntry = null; }
      } else if (dist > DRAG_THRESH) {
        startDrag(pendingEntry);
      }
    }
  });
  document.addEventListener('pointerup', function(e) { clearTimeout(longPressTimer); if (isDragging) endDrag(e); else pendingEntry = null; isDragging = false; longPressArmed = false; });
  document.addEventListener('pointercancel', function() {
    _turnsHoverDragEnd();
    clearTimeout(longPressTimer); longPressArmed = false;
    isDragging = false; stopDragLoop(); if (dragClone) { dragClone.remove(); dragClone = null; }
    document.querySelectorAll('.turns-filled-slot, #turns-waiting-list [data-entry-id], #turns-active-list [data-entry-id]').forEach(c => { c.style.opacity=''; c.style.transform=''; });
    document.querySelectorAll('.turns-empty-slot').forEach(s => s.classList.remove('turns-drop-highlight'));
    document.querySelectorAll('.turns-reorder-target').forEach(s => s.classList.remove('turns-reorder-target'));
    pendingEntry = null; dragEntryId = null; dragTechId = null;
  });
  // While a touch-drag is live, stop the page/row from scrolling under the clone.
  // Non-passive so preventDefault actually cancels the scroll on iOS Safari.
  document.addEventListener('touchmove', function(e) { if (isDragging) e.preventDefault(); }, { passive: false });
  // After a real drag, swallow the trailing click so a filled slot's onclick
  // (open Assign&Price) doesn't fire on top of the reorder. Capture phase → runs
  // before the inline onclick and stops it reaching the target.
  document.addEventListener('click', function(e) {
    if (justDragged) { justDragged = false; e.stopPropagation(); e.preventDefault(); }
  }, true);
})();

// ── Resizable board / sidebar divider (device-local width) ────────────────────
// Drag #turns-split-handle to widen/narrow the sidebar column; the tech grid (flex-grow) takes the rest.
// The width lives in a CSS variable on #panel-turns (--turns-side-w) so no inline width fights a media
// query, and every read is clamped: a value saved by the old two-column sidebar (260–680) can't swallow the board.
(function initTurnsSplit() {
  const KEY = 'muse_turns_split';
  const host = () => document.getElementById('panel-turns');
  const panel = () => document.getElementById('turns-side-panel');
  const setW = w => host()?.style.setProperty('--turns-side-w', w + 'px');
  function restore() { const raw = localStorage.getItem(KEY); if (raw != null) setW(clampTurnsSideW(raw)); }
  document.addEventListener('DOMContentLoaded', restore); restore();
  let dragging = false, lastW = TURNS_SIDE_W.def, startX = 0, startW = 0;
  document.addEventListener('pointerdown', e => {
    if (!(e.target.closest && e.target.closest('#turns-split-handle'))) return;
    const p = panel(); if (!p) return;
    dragging = true; e.preventDefault(); document.body.style.userSelect = 'none';
    startX = e.clientX; startW = lastW = p.getBoundingClientRect().width;   // relative to the grab point: no jump when the handle is touched off-centre
  });
  document.addEventListener('pointermove', e => {
    if (!dragging) return;
    lastW = clampTurnsSideW(startW + (startX - e.clientX));   // dragging LEFT widens the sidebar
    setW(lastW);
  });
  const end = () => {
    if (!dragging) return; dragging = false; document.body.style.userSelect = '';
    localStorage.setItem(KEY, String(lastW));
  };
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  document.addEventListener('dblclick', e => {   // double-click the handle → back to the default width
    if (!(e.target.closest && e.target.closest('#turns-split-handle'))) return;
    setW(TURNS_SIDE_W.def); localStorage.setItem(KEY, String(TURNS_SIDE_W.def));
  });
})();
