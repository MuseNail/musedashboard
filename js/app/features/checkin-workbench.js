// ── Check-In Workbench — pure core ────────────────────────────────────────────────
// The front-desk "Check In Guest / Party" workbench keeps an explicit in-memory party-state
// model (see queue.js) instead of scraping ~13 DOM ids per guest. This module is the PURE,
// DOM-free half: validate the party and convert it to finished queue-entry objects. No browser
// imports → directly unit-testable (test/checkin-workbench.test.js).
//
// The entry shape here is the fixed contract shared with the old collect path + the kiosk:
//   { id, name, phone, services[], status:'waiting', checkinTime, isNew:false, skipSquare, isAppointment,
//     txnNote?, preferredTechId?, preferredTechIds?, assignments?, groupId?, groupColor?, groupLabel? }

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

    // Preferred techs — up to 2. Only stamp when the picker was touched (tri-state parity: id = set,
    // cleared = null, untouched = key absent). `preferredTechId` keeps the legacy singular value (the
    // FIRST id) so every existing reader works unchanged; `preferredTechIds` is the additive array.
    if (g.prefTouched) {
      const prefs = (g.preferredTechIds || []).filter(Boolean).slice(0, 2);
      entry.preferredTechId = prefs[0] || null;
      if (prefs.length) entry.preferredTechIds = prefs;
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
