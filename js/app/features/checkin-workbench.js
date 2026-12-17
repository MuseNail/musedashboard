// ── Check-In Workbench — pure core ────────────────────────────────────────────────
// The front-desk "Check In Guest / Party" workbench keeps an explicit in-memory party-state
// model (see queue.js) instead of scraping ~13 DOM ids per guest. This module is the PURE,
// DOM-free half: validate the party and convert it to finished queue-entry objects. No browser
// imports → directly unit-testable (test/checkin-workbench.test.js).
//
// The entry shape here is the fixed contract shared with the old collect path + the kiosk:
//   { id, name, phone, services[], status:'waiting', checkinTime, isNew:false, skipSquare, isAppointment,
//     txnNote?, preferredTechId?, preferredTechIds?, preferredHandTechId?, preferredPediTechId?,
//     assignments?, groupId?, groupColor?, groupLabel? }

// W2-7 assign-at-check-in core (moved here from queue.js, verbatim). One assignment per selected
// service that HAS a tech chosen — a blank service contributes nothing, so an unassigned walk-in keeps
// today's no-assignments-array shape (an all-blank array would strand the entry in Waiting). Station is
// only meaningful with a tech; assignedAt offsets by index so a multi-service party sorts stably.
export function buildCheckinAssignments(selectedServiceIds, picks, nowBase) {
  const out = [];
  let i = 0;
  (selectedServiceIds || []).forEach(sid => {
    const p = (picks && picks[sid]) || {};
    if (!p.techId) return;
    out.push({ serviceId: sid, techId: p.techId, station: p.station || '', status: 'waiting', cost: 0, assignedAt: nowBase + (i++) });
  });
  return out;
}

// The technicians column's horizontal 3-cell turn tracker: turns · bonus · wax, same slots for EVERY
// tech so rows align (a tech who does no wax still shows the wax slot, at 0, dimmed by the renderer).
// Pure reshape of getTechTurns(techId) → cells; waxServiceId is the live dedicated-bonus service used as
// the 3rd counter (null when none is configured → wax cell stays 0). turns = total (half folded in).
export function checkinCounterCells(turns, waxServiceId) {
  const t = turns || {};
  const ded = t.dedicated || {};
  return [
    { key: 'turns', n: t.total || 0 },
    { key: 'bonus', n: t.bonus || 0 },
    { key: 'wax', n: waxServiceId ? (ded[waxServiceId] || 0) : 0 },
  ];
}

// Station floor-picker grouping: one zone per station category (in `categories` order), each tile marked
// capacity-aware. `occupancy` maps stationId → in-use count (live non-paid assignments + seats already
// picked by other rows in this workbench). full = count >= the category's maxTechs (pedicure holds 3, so
// 1/3 is `partial` and still selectable — soft override, matching today's "(occupied)" label). The
// pedicure left/right-wing split and the Dry/Waiting placeholder are pure presentation done in the render;
// this stays a simple, testable grouping.
export function stationZones(stations, categories, occupancy) {
  const maxFor = {}, labelFor = {};
  (categories || []).forEach(c => { maxFor[c.id] = Math.max(1, parseInt(c.maxTechs, 10) || 1); labelFor[c.id] = c.label || c.id; });
  const occ = occupancy || {};
  const order = [];
  const byType = new Map();
  (stations || []).forEach(s => {
    if (!byType.has(s.type)) { byType.set(s.type, []); order.push(s.type); }
    const max = maxFor[s.type] || 1;
    const count = occ[s.id] || 0;
    byType.get(s.type).push({ id: s.id, label: s.label || s.id, type: s.type, count, max, full: count >= max, partial: count > 0 && count < max });
  });
  return order.map(type => ({ type, label: labelFor[type] || type, tiles: byType.get(type) }));
}

// Scale the REAL floor-plan geometry (stationLayouts() from floorplan.js — same x/y/w/h/colors the
// Floor Plan tab draws) to fit a pop-up, and classify every tile, so the check-in station picker mirrors
// the actual floor plan, simplified (no customer cards). Pure: the UI supplies occupancy/party/selection.
// occupancy = live-queue seat counts by station id; party = stations picked for OTHER rows in this
// check-in; selected = the current row's pick. State: sel › party › full (in use, count≥max) › open.
export function floorPickerModel(layouts, { occupancy = {}, maxByType = {}, selected = null, party = [], maxW = 720, maxH = 440, pad = 12 } = {}) {
  const items = (layouts || []).filter(L => L && Number.isFinite(L.x) && Number.isFinite(L.y) && Number.isFinite(L.w) && Number.isFinite(L.h));
  if (!items.length) return { scale: 1, width: 0, height: 0, tiles: [] };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  items.forEach(L => { minX = Math.min(minX, L.x); minY = Math.min(minY, L.y); maxX = Math.max(maxX, L.x + L.w); maxY = Math.max(maxY, L.y + L.h); });
  const contentW = Math.max(1, maxX - minX), contentH = Math.max(1, maxY - minY);
  const fit = Math.min((maxW - 2 * pad) / contentW, (maxH - 2 * pad) / contentH);
  const scale = Math.max(0.2, Math.min(2, fit));   // fill the box, but don't blow a 1-station floor up huge
  const partySet = new Set(party || []);
  const tiles = items.map(L => {
    const count = occupancy[L.id] || 0, max = maxByType[L.type] || 1;
    const state = selected === L.id ? 'sel' : partySet.has(L.id) ? 'party' : (count >= max ? 'full' : 'open');
    return {
      id: L.id, label: L.label || L.id, color: L.color || null, state,
      left: Math.round(pad + (L.x - minX) * scale), top: Math.round(pad + (L.y - minY) * scale),
      w: Math.round(L.w * scale), h: Math.round(L.h * scale),
    };
  });
  return { scale, width: Math.round(contentW * scale + 2 * pad), height: Math.round(contentH * scale + 2 * pad), tiles };
}

// Committed chair usage → { stationId: count }, over live (unpaid) queue entries. `exclude` drops entries
// whose live seat lives somewhere other than the committed store — namely the party open in the Assign &
// Price modal, whose chairs come from the DOM buffer (party/cur). Counting a modal entry's own committed
// chair made a just-cleared chair still read "occupied" until a full save; excluding it frees it at once.
export function stationOccupancy(entries, { exclude = [], isPaid = () => false } = {}) {
  const occ = {};
  const skip = new Set((exclude || []).map(String));
  (entries || []).forEach(e => {
    if (!e || isPaid(e.status) || skip.has(String(e.id))) return;
    (e.assignments || []).forEach(a => { if (a && a.station) occ[a.station] = (occ[a.station] || 0) + 1; });
  });
  return occ;
}

// Validation parity with the old collectManualEntries: a party needs at least one guest, and every
// guest needs a first name. Returns a toast-ready error string, or null when the party is OK.
export function workbenchValidate(state) {
  const guests = (state && state.guests) || [];
  if (!guests.length) return 'Add at least one guest.';
  for (const g of guests) { if (!((g.first || '').trim())) return 'Please enter a first name for each guest.'; }
  return null;
}

// Pure: workbench state → finished queue-entry objects. Caller injects environment bits so this stays
// DOM-free: newEntryId() (unique id), now (ms; one timestamp for the whole party), groupColor (the
// rotated party color the caller owns). Assumes the state already passed workbenchValidate.
export function workbenchStateToEntries(state, deps) {
  const newEntryId = deps.newEntryId;
  const now = deps.now;
  const groupColor = deps.groupColor || '';
  const iso = deps.isoFromNow || (ms => new Date(ms).toISOString());
  const checkinTime = iso(now);
  const isAppointment = !!(state && state.isAppointment);

  const entries = ((state && state.guests) || []).map(g => {
    const first = (g.first || '').trim();
    const last = (g.last || '').trim();
    const phone = (g.phone || '').trim();
    const svcList = g.services || [];
    const services = svcList.map(s => s.sid);
    // picks: only a service WITH a tech contributes (keeps buildCheckinAssignments' walk-in shape).
    const picks = {};
    svcList.forEach(s => { if (s.techId) picks[s.sid] = { techId: s.techId, station: s.station || '' }; });

    // phone governs the DIRECTORY SAVE only — never check-in. No phone → skipSquare true so the
    // existing customer-sync gate (ensureCustomerInStore / syncCustomersFromEntries) skips it; any
    // phone (a shared one included) → synced.
    const entry = {
      id: newEntryId(),
      name: first + (last ? ' ' + last : ''),
      phone, services, status: 'waiting', checkinTime,
      isNew: false, skipSquare: !phone, isAppointment,
    };

    const vn = (g.visitNote || '').trim();
    if (vn) entry.txnNote = vn;

    // Preferred techs — two explicit roles (Hand / Pedi). Only stamp when the picker was touched
    // (tri-state parity: id = set, cleared = null, untouched = keys absent). The role keys are the
    // additive truth; the legacy `preferredTechId` (= Hand, or Pedi when no Hand) and `preferredTechIds`
    // array are kept populated so every existing reader (badge/nudge, ensureCustomerInStore) works
    // unchanged.
    if (g.prefTouched) {
      const hand = g.preferredHandTechId || null;
      const pedi = g.preferredPediTechId || null;
      entry.preferredHandTechId = hand;
      entry.preferredPediTechId = pedi;
      entry.preferredTechId = hand || pedi || null;
      const list = [hand, pedi].filter(Boolean);
      if (list.length) entry.preferredTechIds = list;
    }

    const asn = buildCheckinAssignments(services, picks, now);
    if (asn.length) entry.assignments = asn;   // keep CONDITIONAL — an all-blank array strands Waiting

    return entry;
  });

  if (entries.length > 1) {
    const groupId = `grp-${now}`;
    const primaryName = entries[0].name;
    entries.forEach((e, i) => {
      e.groupId = groupId;
      e.groupColor = groupColor;
      e.groupLabel = i === 0 ? `${e.name} (primary)` : `${primaryName} — ${e.name}`;
    });
  }

  return entries;
}

// Waiver-aware footer chrome (pure decision; the UI maps it to DOM). Mirrors queue.js
// refreshManualAddChrome so a kiosk handoff — or a check-in recorded WITHOUT a signed waiver — is never
// a surprise. toKiosk only when the waiver is active, not bypassed, AND a kiosk is designated; otherwise
// the party queues directly, and if that's because of bypass/no-kiosk we flag it (banner) so it's never
// silent. The actual routing still lives in finalizeCheckinEntries/routeManualCheckin.
export function workbenchWaiverChrome({ active, bypass, kioskSet, kioskReady = true, n }) {
  // kioskReady=false means the workbench can't hand off to a kiosk yet (that flow isn't built here),
  // so even a configured kiosk is treated as unavailable: plain "Check in", and the active-waiver
  // warning still fires so a waiver-less check-in is never silent.
  const toKiosk = !!active && !bypass && !!kioskSet && kioskReady !== false;
  const count = n || 0;
  return {
    label: `${toKiosk ? 'Send to kiosk' : 'Check in'} (${count} guest${count === 1 ? '' : 's'})`,
    icon: toKiosk ? 'send' : 'how_to_reg',
    banner: (active && bypass) ? 'bypass' : (active && !toKiosk) ? 'nokiosk' : null,
    showSkip: toKiosk,
  };
}

// Which guests' phone-keyed customer-notes should be written back to the directory, applying the
// data-safety guard that mirrors square-customers.js `_manualNoteShouldSkip`: an EMPTY note that was
// never loaded from the directory (returning-customer autofill) nor typed into must NOT be persisted —
// otherwise hand-typing a known customer's phone, with the note box shown but untouched, would wipe
// their saved note on flush. A phone is required (notes are phone-keyed). A cleared loaded note persists
// as "" so an intentional delete rides through. Returns [{phone, text}] for the UI to dispatch.
export function workbenchNotesToFlush(guests) {
  const out = [];
  (guests || []).forEach(g => {
    const phone = (g.phone || '').trim();
    if (!phone) return;
    const val = (g.custNote || '').trim();
    if (!val && !g.custNoteLoaded && !g.custNoteTouched) return;   // guard: can't wipe an unseen note
    out.push({ phone, text: val });
  });
  return out;
}

// ── Device-local opt-in switch ──────────────────────────────────────────────
// ?checkinwb=1 opts THIS browser into the check-in workbench (device-local, sticky); ?checkinwb=0 opts out.
// Lets the owner flip the workbench on a single desktop from a plain link — no console. Returns '1' | '0' | null.
// Pure so it is unit-tested; the localStorage write (applyCheckinWbUrlFlag) lives in queue.js.
export function checkinWbUrlOverride(search) {
  const m = /[?&]checkinwb=([01])(?=&|$)/.exec(String(search || ''));
  return m ? m[1] : null;
}

// ── Small UI-logic helpers (pure so they are unit-tested; the UI module wires them to the DOM) ──
// Phone display formatter: 10 digits → "(xxx) xxx-xxxx" (leading US "1" stripped); anything shorter
// passes through unchanged so a half-typed number keeps its digits; empty → "" (the field then shows
// its "-" placeholder). Single source of truth for #5 (field blur + the numpad display).
export function fmtPhoneDisplay(raw) {
  const d = String(raw || '').replace(/\D/g, '').replace(/^1(\d{10})$/, '$1').slice(0, 10);
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : String(raw || '');
}

// Keyboard nav over the returning-customer autocomplete list (#7). `current` is the highlighted row
// index (-1 = focus still in the input). ArrowDown enters the list and advances, clamped at the last
// row; ArrowUp walks back and releases to the input at -1; any other key leaves the index unchanged.
export function acNextIndex(current, key, len) {
  const n = len | 0;
  if (key === 'ArrowDown') return n ? Math.min((current < 0 ? -1 : current) + 1, n - 1) : -1;
  if (key === 'ArrowUp') return current <= 0 ? -1 : current - 1;
  return current;
}

// Flatten the open party into one row per guest-service for the "tap a tech → which guest + service"
// pop-up (#15). A guest with no services contributes nothing. guestName falls back to "Guest N".
export function techAssignTargets(guests) {
  const out = [];
  (guests || []).forEach(g => {
    (g.svcs || []).forEach((s, i) => {
      out.push({ guestId: g.id, guestName: g.first || ('Guest ' + g.id), svcIndex: i, sid: s.sid, currentTech: s.tech || null });
    });
  });
  return out;
}

// A&P equivalent of techAssignTargets for the "tap a tech → which guest + service?" popup (item #8).
// Reads the money-modal party shape ({ id, name, services:[sid], assignments:[{serviceId, techId}] }) and
// returns one target per service in order. entryId is String-normalized so it matches the DOM's
// data-assign-entry lookups; guestName is the first word (falls back to 'Guest'). currentTechId is the
// stored assignment's tech (a baseline for the popup label — the renderer may overlay the row's pending
// .assign-tech). Pure/DOM-free so it's node-testable.
export function apTechAssignTargets(party) {
  const out = [];
  (party || []).forEach(e => {
    const name = (e.name || '').trim().split(/\s+/)[0] || 'Guest';
    (e.services || []).forEach(sid => {
      const a = (e.assignments || []).find(x => x.serviceId === sid);
      out.push({ entryId: String(e.id), guestName: name, sid, currentTechId: (a && a.techId) || null });
    });
  });
  return out;
}

// Is the 4-column workbench the active check-in surface? (v6.45 go-live: default ON salon-wide.)
// A device opt-in/out via ?checkinwb=1|0 (stored '1'/'0') wins; otherwise the salon setting applies, and
// its default is ON — only an explicit config.checkin_workbench === false (instant rollback) turns it off.
export function checkinWorkbenchEnabled(configVal, deviceFlag) {
  if (deviceFlag === '1') return true;
  if (deviceFlag === '0') return false;
  return configVal !== false;
}

// Is the reskinned Assign & Price picker (turn-board tech cards + chair picker + notes spread) active?
// Mirrors checkinWorkbenchEnabled's device-override shape BUT defaults OFF: A&P is the money modal on
// every ticket, so the parity reskin ships dark until the owner flips config.ap_parity=true salon-wide
// (and a device can force it on/off via ?apparity=1|0 for verification). Default: only an explicit
// config.ap_parity === true turns it on.
export function apParityEnabled(configVal, deviceFlag) {
  if (deviceFlag === '1') return true;
  if (deviceFlag === '0') return false;
  return configVal === true;
}
// Device opt-in/out for the A&P parity picker via ?apparity=1|0 (mirrors checkinWbUrlOverride).
export function apParityUrlOverride(search) {
  const m = /[?&]apparity=([01])(?=&|$)/.exec(String(search || ''));
  return m ? m[1] : null;
}
// The ONE wax-detection rule (first dedicated-bonus service whose abbr/label reads as wax), shared by
// the check-in workbench AND Assign & Price so the 3rd counter cell can never drift between them. Pure:
// callers pass getDedicatedBonusServices() — this module stays DOM/turns-free.
export function waxBonusServiceId(dedicatedBonusServices) {
  const m = (dedicatedBonusServices || []).find(d => /wax/i.test(d.abbr || '') || /wax/i.test(d.label || ''));
  return m ? m.id : null;
}

// A single check-in/ticket holds at most 4 people (front-desk cap; keeps the party tabs to one row).
export const MAX_PARTY = 4;
export function canAddPartyGuest(count) { return (count || 0) < MAX_PARTY; }

// Preferred tech is a CUSTOMER-level note (persists with the person, not this visit), so its picker lists
// every (active) tech alphabetically — unlike the Technicians column, which follows today's turn order.
// Blank names sort last. Returns a new array; never mutates the input.
export function sortTechsAlpha(techs) {
  return (techs || []).slice().sort((a, b) => {
    const an = (a && a.name || '').trim(), bn = (b && b.name || '').trim();
    if (!an && !bn) return 0;
    if (!an) return 1;
    if (!bn) return -1;
    return an.localeCompare(bn, undefined, { sensitivity: 'base' });
  });
}
