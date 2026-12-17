// Check-in workbench pure core: state-model → queue-entry conversion (+ validation).
// Pure module, no DOM — no setup-globals needed.
// Run: node --test-force-exit --test test/checkin-workbench.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCheckinAssignments, workbenchValidate, workbenchStateToEntries, checkinCounterCells, stationZones, workbenchNotesToFlush, workbenchWaiverChrome, floorPickerModel, checkinWbUrlOverride, fmtPhoneDisplay, acNextIndex, techAssignTargets, MAX_PARTY, canAddPartyGuest, sortTechsAlpha, checkinWorkbenchEnabled, waxBonusServiceId } from '../js/app/features/checkin-workbench.js';

// ── waxBonusServiceId: the ONE wax-detection rule, shared by check-in + Assign & Price (no drift) ──
test('waxBonusServiceId: first dedicated-bonus service whose abbr or label reads as wax', () => {
  assert.equal(waxBonusServiceId([{ id: 'a', abbr: 'GEL' }, { id: 'w', abbr: 'WAX' }, { id: 'w2', label: 'Eyebrow Wax' }]), 'w');  // abbr match, first wins
  assert.equal(waxBonusServiceId([{ id: 'x', label: 'Waxing' }]), 'x');   // label match, case-insensitive
  assert.equal(waxBonusServiceId([{ id: 'a', abbr: 'GEL' }]), null);      // no wax service
  assert.equal(waxBonusServiceId([]), null);
  assert.equal(waxBonusServiceId(undefined), null);                       // defensive: no list
});

// ── checkinWorkbenchEnabled: v6.45 go-live — workbench is the DEFAULT check-in surface ──
test('checkinWorkbenchEnabled: salon default is ON; config false is the instant rollback', () => {
  assert.equal(checkinWorkbenchEnabled(undefined, null), true);   // fresh device, no opt-in → ON
  assert.equal(checkinWorkbenchEnabled(true, null), true);
  assert.equal(checkinWorkbenchEnabled(false, null), false);      // salon-wide rollback
});
test('checkinWorkbenchEnabled: a device opt-in/out ("1"/"0") overrides the salon setting', () => {
  assert.equal(checkinWorkbenchEnabled(false, '1'), true);        // this device forced ON despite rollback
  assert.equal(checkinWorkbenchEnabled(true, '0'), false);        // this device opted OUT despite salon ON
  assert.equal(checkinWorkbenchEnabled(undefined, '0'), false);
});

// ── MAX_PARTY / canAddPartyGuest: a check-in holds at most 4 people ──
test('canAddPartyGuest: allows up to MAX_PARTY (4), blocks the 5th', () => {
  assert.equal(MAX_PARTY, 4);
  assert.equal(canAddPartyGuest(0), true);
  assert.equal(canAddPartyGuest(undefined), true);   // (count||0) fallback
  assert.equal(canAddPartyGuest(1), true);
  assert.equal(canAddPartyGuest(3), true);
  assert.equal(canAddPartyGuest(4), false);   // already at the cap
  assert.equal(canAddPartyGuest(5), false);
});

// ── sortTechsAlpha: preferred-tech list is customer-level → ALL techs, alphabetical (not turn order) ──
test('sortTechsAlpha: sorts by name case-insensitively, leaves input unmutated', () => {
  const techs = [{ id: 't1', name: 'Bao' }, { id: 't2', name: 'anna' }, { id: 't3', name: 'Carmen' }];
  const out = sortTechsAlpha(techs);
  assert.deepEqual(out.map(t => t.name), ['anna', 'Bao', 'Carmen']);
  assert.deepEqual(techs.map(t => t.name), ['Bao', 'anna', 'Carmen']);   // original untouched
});
test('sortTechsAlpha: missing/blank names sort last; empty input → []', () => {
  const out = sortTechsAlpha([{ id: 'a', name: 'Zoe' }, { id: 'b' }, { id: 'c', name: 'Amy' }]);
  assert.deepEqual(out.map(t => t.id), ['c', 'a', 'b']);
  assert.deepEqual(sortTechsAlpha([]), []);
});

// ── checkinWbUrlOverride: ?checkinwb=1|0 → opt this browser in/out of the workbench (device-local) ──
test('checkinWbUrlOverride reads ?checkinwb=1 / =0 and ignores everything else', () => {
  assert.equal(checkinWbUrlOverride('?checkinwb=1'), '1');
  assert.equal(checkinWbUrlOverride('?checkinwb=0'), '0');
  assert.equal(checkinWbUrlOverride('?foo=bar&checkinwb=1'), '1', 'works when not the first param');
  assert.equal(checkinWbUrlOverride('?checkinwb=1&foo=bar'), '1', 'works when not the last param');
  assert.equal(checkinWbUrlOverride('?checkinwb=2'), null, 'only 0 or 1 count');
  assert.equal(checkinWbUrlOverride('?checkinwbx=1'), null, 'must be the exact key, not a prefix');
  assert.equal(checkinWbUrlOverride('?xcheckinwb=1'), null, 'must be the exact key, not a suffix');
  assert.equal(checkinWbUrlOverride(''), null, 'no query string');
  assert.equal(checkinWbUrlOverride(undefined), null, 'undefined is safe');
});

// deterministic deps
const mkDeps = (over = {}) => {
  let n = 0;
  return { newEntryId: () => `id${++n}`, now: 1000, groupColor: '#abc', ...over };
};

// ── buildCheckinAssignments stays identical to the old queue.js core (moved here) ──
test('buildCheckinAssignments: no tech → empty; teched → one assignment with offsets', () => {
  assert.deepEqual(buildCheckinAssignments(['gel', 'pedi'], {}, 1000), []);
  assert.deepEqual(buildCheckinAssignments(['gel'], { gel: { techId: 't1', station: 'A3' } }, 1000),
    [{ serviceId: 'gel', techId: 't1', station: 'A3', status: 'waiting', cost: 0, assignedAt: 1000 }]);
  const r = buildCheckinAssignments(['gel', 'pedi', 'wax'], { gel: { techId: 't1' }, wax: { techId: 't2', station: 'B1' } }, 5000);
  assert.deepEqual(r.map(a => a.assignedAt), [5000, 5001]);
});

// ── workbenchValidate: first name required for every guest (parity w/ old collectManualEntries) ──
test('workbenchValidate: empty party → error', () => {
  assert.equal(workbenchValidate({ guests: [] }), 'Add at least one guest.');
});
test('workbenchValidate: a guest missing a first name → error', () => {
  assert.equal(workbenchValidate({ guests: [{ first: 'Ann' }, { first: '  ' }] }), 'Please enter a first name for each guest.');
});
test('workbenchValidate: all guests have a first name → null', () => {
  assert.equal(workbenchValidate({ guests: [{ first: 'Ann' }, { first: 'Bo' }] }), null);
});

// ── workbenchStateToEntries: the real entry contract shape ──
test('single guest: name/phone/services/status/skipSquare + assignments', () => {
  const state = { isAppointment: false, guests: [
    { first: 'Maria', last: 'Lopez', phone: '(909) 555-0100', services: [{ sid: 'gel', techId: 't1', station: 'A3' }] },
  ] };
  const [e] = workbenchStateToEntries(state, mkDeps());
  assert.equal(e.id, 'id1');
  assert.equal(e.name, 'Maria Lopez');
  assert.equal(e.phone, '(909) 555-0100');
  assert.deepEqual(e.services, ['gel']);
  assert.equal(e.status, 'waiting');
  assert.equal(e.isNew, false);
  assert.equal(e.isAppointment, false);
  assert.equal(e.skipSquare, false);                       // has a phone → saved to directory
  assert.equal(typeof e.checkinTime, 'string');
  assert.deepEqual(e.assignments, [{ serviceId: 'gel', techId: 't1', station: 'A3', status: 'waiting', cost: 0, assignedAt: 1000 }]);
});

test('no phone → still an entry, but skipSquare true (checked in, not saved to directory)', () => {
  const [e] = workbenchStateToEntries({ guests: [{ first: 'Walkin', phone: '', services: [] }] }, mkDeps());
  assert.equal(e.skipSquare, true);
  assert.equal(e.name, 'Walkin');
  assert.ok(!('assignments' in e));                        // no services/techs → no assignments key
});

test('last name optional; a service with no tech → no assignments key', () => {
  const [e] = workbenchStateToEntries({ guests: [{ first: 'Jo', phone: '5551234567', services: [{ sid: 'pedi' }] }] }, mkDeps());
  assert.equal(e.name, 'Jo');
  assert.deepEqual(e.services, ['pedi']);
  assert.ok(!('assignments' in e));
});

// ── preferred Hand/Pedi techs (#10): two role slots → role keys + legacy keys for old readers ──
test('preferred hand/pedi: touched w/ both → role keys + legacy primary(hand) + legacy array', () => {
  const e = workbenchStateToEntries({ guests: [{ first: 'A', phone: '5551112222', prefTouched: true, preferredHandTechId: 't5', preferredPediTechId: 't9', services: [] }] }, mkDeps())[0];
  assert.equal(e.preferredHandTechId, 't5');
  assert.equal(e.preferredPediTechId, 't9');
  assert.equal(e.preferredTechId, 't5');                   // legacy primary = hand (back-compat readers)
  assert.deepEqual(e.preferredTechIds, ['t5', 't9']);      // legacy array
});
test('preferred hand/pedi: pedi only (hand empty) → legacy primary falls back to pedi', () => {
  const e = workbenchStateToEntries({ guests: [{ first: 'A', phone: '5551112222', prefTouched: true, preferredHandTechId: '', preferredPediTechId: 't9', services: [] }] }, mkDeps())[0];
  assert.equal(e.preferredHandTechId, null);
  assert.equal(e.preferredPediTechId, 't9');
  assert.equal(e.preferredTechId, 't9');
  assert.deepEqual(e.preferredTechIds, ['t9']);
});
test('preferred hand/pedi: untouched → NONE of the keys present (tri-state parity)', () => {
  const e = workbenchStateToEntries({ guests: [{ first: 'B', phone: '5553334444', services: [] }] }, mkDeps())[0];
  assert.ok(!('preferredHandTechId' in e));
  assert.ok(!('preferredPediTechId' in e));
  assert.ok(!('preferredTechId' in e));
  assert.ok(!('preferredTechIds' in e));
});
test('preferred hand/pedi: touched but both cleared → role keys null, legacy primary null, no array', () => {
  const e = workbenchStateToEntries({ guests: [{ first: 'C', phone: '5550001111', prefTouched: true, preferredHandTechId: '', preferredPediTechId: '', services: [] }] }, mkDeps())[0];
  assert.equal(e.preferredHandTechId, null);
  assert.equal(e.preferredPediTechId, null);
  assert.equal(e.preferredTechId, null);
  assert.ok(!('preferredTechIds' in e));
});

test('visit note → txnNote (only when non-empty)', () => {
  const withNote = workbenchStateToEntries({ guests: [{ first: 'D', phone: '5551212121', visitNote: ' ring fingers ', services: [] }] }, mkDeps())[0];
  assert.equal(withNote.txnNote, 'ring fingers');
  const noNote = workbenchStateToEntries({ guests: [{ first: 'E', phone: '5552323232', visitNote: '   ', services: [] }] }, mkDeps())[0];
  assert.ok(!('txnNote' in noNote));
});

test('party of 2 → group fields stamped (primary labelled)', () => {
  const es = workbenchStateToEntries({ guests: [
    { first: 'Ann', phone: '5550000001', services: [] },
    { first: 'Bo', phone: '5550000002', services: [] },
  ] }, mkDeps());
  assert.equal(es.length, 2);
  assert.ok(es[0].groupId && es[0].groupId === es[1].groupId);
  assert.equal(es[0].groupColor, '#abc');
  assert.equal(es[0].groupLabel, 'Ann (primary)');
  assert.equal(es[1].groupLabel, 'Ann — Bo');
});

test('solo guest → no group fields', () => {
  const [e] = workbenchStateToEntries({ guests: [{ first: 'Solo', phone: '5559998888', services: [] }] }, mkDeps());
  assert.ok(!('groupId' in e));
});

// ── checkinCounterCells: the horizontal 3-cell row turns · bonus · wax ──
test('checkinCounterCells: turns=total, bonus=bonus, wax=dedicated[waxId]', () => {
  const cells = checkinCounterCells({ total: 6, bonus: 2, dedicated: { waxSvc: 1, other: 1 } }, 'waxSvc');
  assert.deepEqual(cells, [
    { key: 'turns', n: 6 },
    { key: 'bonus', n: 2 },
    { key: 'wax', n: 1 },
  ]);
});
test('checkinCounterCells: no wax service configured → wax cell 0 (slot kept)', () => {
  const cells = checkinCounterCells({ total: 4, bonus: 0, dedicated: {} }, null);
  assert.deepEqual(cells.map(c => c.n), [4, 0, 0]);
  assert.equal(cells[2].key, 'wax');
});
test('checkinCounterCells: empty/undefined turns → all zero, three cells', () => {
  const cells = checkinCounterCells(undefined, 'waxSvc');
  assert.deepEqual(cells.map(c => c.n), [0, 0, 0]);
});

// ── stationZones: group by category, capacity-aware tile state ──
const CATS = [{ id: 'P', label: 'Pedicure', maxTechs: 3 }, { id: 'M', label: 'Manicure', maxTechs: 1 }];
test('stationZones: one zone per category, in category order, tiles in station order', () => {
  const st = [{ id: 'P1', type: 'P' }, { id: 'M1', type: 'M' }, { id: 'P2', type: 'P' }];
  const zones = stationZones(st, CATS, {});
  assert.deepEqual(zones.map(z => z.type), ['P', 'M']);
  assert.deepEqual(zones[0].tiles.map(t => t.id), ['P1', 'P2']);
  assert.equal(zones[0].label, 'Pedicure');
});
test('stationZones: capacity-aware — open/partial/full from occupancy vs maxTechs', () => {
  const st = [{ id: 'P1', type: 'P' }, { id: 'P2', type: 'P' }, { id: 'M1', type: 'M' }, { id: 'M2', type: 'M' }];
  const zones = stationZones(st, CATS, { P1: 1, P2: 3, M1: 1 });
  const p = zones[0].tiles, m = zones[1].tiles;
  // pedi max 3: P1 1/3 = partial (still selectable), P2 3/3 = full
  assert.equal(p[0].count, 1); assert.equal(p[0].max, 3); assert.equal(p[0].full, false); assert.equal(p[0].partial, true);
  assert.equal(p[1].full, true); assert.equal(p[1].partial, false);
  // mani max 1: M1 1/1 = full, M2 0 = open
  assert.equal(m[0].full, true);
  assert.equal(m[1].count, 0); assert.equal(m[1].full, false); assert.equal(m[1].partial, false);
});
test('stationZones: label falls back to id; unknown category max defaults to 1', () => {
  const zones = stationZones([{ id: 'W', type: 'WAX', label: 'Wax Room' }], CATS, { W: 1 });
  assert.equal(zones[0].type, 'WAX');
  assert.equal(zones[0].tiles[0].label, 'Wax Room');
  assert.equal(zones[0].tiles[0].full, true); // 1 >= default max 1
});

// ── workbenchNotesToFlush: which guest customer-notes get written back (data-safety guard) ──
test('notes flush: a typed (touched) note with a phone → persisted', () => {
  const out = workbenchNotesToFlush([{ phone: '5551112222', custNote: ' allergic to acetone ', custNoteTouched: true }]);
  assert.deepEqual(out, [{ phone: '5551112222', text: 'allergic to acetone' }]);
});
test('notes flush: a loaded-then-left note → persisted (re-writes same value, harmless)', () => {
  const out = workbenchNotesToFlush([{ phone: '5551112222', custNote: 'VIP', custNoteLoaded: true }]);
  assert.deepEqual(out, [{ phone: '5551112222', text: 'VIP' }]);
});
test('notes flush GUARD: empty + never-loaded + never-touched → SKIP (cannot wipe a saved note)', () => {
  // front desk typed a known customer phone but never opened/edited the note box
  const out = workbenchNotesToFlush([{ phone: '5551112222', custNote: '', custNoteLoaded: false, custNoteTouched: false }]);
  assert.deepEqual(out, []);
});
test('notes flush: cleared a loaded note (empty + loaded) → persisted as deletion ("")', () => {
  const out = workbenchNotesToFlush([{ phone: '5551112222', custNote: '  ', custNoteLoaded: true }]);
  assert.deepEqual(out, [{ phone: '5551112222', text: '' }]);
});
test('notes flush: no phone → never persisted (note is phone-keyed)', () => {
  assert.deepEqual(workbenchNotesToFlush([{ phone: '', custNote: 'x', custNoteTouched: true }]), []);
});
test('notes flush: multiple guests, only the qualifying ones', () => {
  const out = workbenchNotesToFlush([
    { phone: '5550000001', custNote: 'keep', custNoteTouched: true },
    { phone: '5550000002', custNote: '', custNoteLoaded: false, custNoteTouched: false },
    { phone: '', custNote: 'nophone', custNoteTouched: true },
  ]);
  assert.deepEqual(out, [{ phone: '5550000001', text: 'keep' }]);
});

// ── workbenchWaiverChrome: footer reflects what the check-in WILL do ──
test('waiver chrome: waiver inactive → plain "Check in", no banner, no skip', () => {
  assert.deepEqual(workbenchWaiverChrome({ active: false, bypass: false, kioskSet: true, n: 1 }),
    { label: 'Check in (1 guest)', icon: 'how_to_reg', banner: null, showSkip: false });
});
test('waiver chrome: active + kiosk set + not bypass → "Send to kiosk" + skip offered, no banner', () => {
  assert.deepEqual(workbenchWaiverChrome({ active: true, bypass: false, kioskSet: true, n: 2 }),
    { label: 'Send to kiosk (2 guests)', icon: 'send', banner: null, showSkip: true });
});
test('waiver chrome: active + bypass → warns (banner "bypass"), queues directly, no skip', () => {
  const r = workbenchWaiverChrome({ active: true, bypass: true, kioskSet: true, n: 1 });
  assert.equal(r.banner, 'bypass'); assert.equal(r.showSkip, false); assert.equal(r.label, 'Check in (1 guest)');
});
test('waiver chrome: active + no kiosk → warns (banner "nokiosk"), queues directly, no skip', () => {
  const r = workbenchWaiverChrome({ active: true, bypass: false, kioskSet: false, n: 3 });
  assert.equal(r.banner, 'nokiosk'); assert.equal(r.showSkip, false); assert.equal(r.label, 'Check in (3 guests)');
});
// kioskReady:false (kiosk routing not yet wired into the workbench) suppresses the Send-to-kiosk path
// even when a kiosk IS configured — the workbench must never offer or route to the kiosk until built.
test('waiver chrome: kioskReady false + active + kiosk set → "Check in", no skip, still warns', () => {
  const r = workbenchWaiverChrome({ active: true, bypass: false, kioskSet: true, kioskReady: false, n: 1 });
  assert.equal(r.label, 'Check in (1 guest)'); assert.equal(r.icon, 'how_to_reg');
  assert.equal(r.showSkip, false); assert.equal(r.banner, 'nokiosk');
});
test('waiver chrome: kioskReady false + bypass → bypass banner wins, no skip', () => {
  const r = workbenchWaiverChrome({ active: true, bypass: true, kioskSet: true, kioskReady: false, n: 2 });
  assert.equal(r.label, 'Check in (2 guests)'); assert.equal(r.showSkip, false); assert.equal(r.banner, 'bypass');
});
test('waiver chrome: kioskReady defaults true (back-compat with existing callers/tests)', () => {
  const r = workbenchWaiverChrome({ active: true, bypass: false, kioskSet: true, n: 1 });
  assert.equal(r.label, 'Send to kiosk (1 guest)'); assert.equal(r.showSkip, true);
});

// ── floorPickerModel: scale the real floor-plan geometry to fit + classify each tile ──
test('floor picker model: empty layouts → zero canvas', () => {
  assert.deepEqual(floorPickerModel([]), { scale: 1, width: 0, height: 0, tiles: [] });
});
test('floor picker model: states — selected / party / in-use / open', () => {
  const layouts = [
    { id: 'P1', x: 0, y: 0, w: 100, h: 80, type: 'P', label: 'P1', color: '#0b6ea8' },
    { id: 'P2', x: 110, y: 0, w: 100, h: 80, type: 'P', label: 'P2' },
    { id: 'M1', x: 0, y: 90, w: 100, h: 80, type: 'M', label: 'M1' },
    { id: 'M2', x: 110, y: 90, w: 100, h: 80, type: 'M', label: 'M2' },
  ];
  const m = floorPickerModel(layouts, { occupancy: { M2: 1 }, maxByType: { P: 1, M: 1 }, selected: 'P1', party: ['P2'] });
  const byId = Object.fromEntries(m.tiles.map(t => [t.id, t]));
  assert.equal(byId.P1.state, 'sel');
  assert.equal(byId.P2.state, 'party');
  assert.equal(byId.M2.state, 'full');     // occupancy 1 >= max 1 → in use
  assert.equal(byId.M1.state, 'open');
  assert.equal(byId.P1.color, '#0b6ea8');
});
test('floor picker model: positions are relative to the bounding-box origin', () => {
  const m = floorPickerModel([{ id: 'A', x: 50, y: 40, w: 100, h: 80, type: 'P' }], { pad: 10, maxW: 400, maxH: 400 });
  assert.equal(m.tiles[0].left, 10);       // (50,40) origin → (pad,pad)
  assert.equal(m.tiles[0].top, 10);
  assert.ok(m.scale > 0 && m.scale <= 2);
});
test('floor picker model: a large floor scales down to fit inside maxW/maxH', () => {
  const m = floorPickerModel([{ id: 'A', x: 0, y: 0, w: 1600, h: 1200, type: 'P' }], { maxW: 720, maxH: 440, pad: 12 });
  assert.ok(m.scale < 1);
  assert.ok(m.width <= 720 && m.height <= 440);
});

// ── fmtPhoneDisplay (#5): empty → "" (field shows a "-" placeholder); 10 digits → (xxx) xxx-xxxx ──
test('fmtPhoneDisplay: 10 digits formats; leading 1 stripped; already-formatted stays', () => {
  assert.equal(fmtPhoneDisplay('9095550100'), '(909) 555-0100');
  assert.equal(fmtPhoneDisplay('19095550100'), '(909) 555-0100');
  assert.equal(fmtPhoneDisplay('(909) 555-0100'), '(909) 555-0100');
});
test('fmtPhoneDisplay: empty → "" ; partial digits pass through (keep typing)', () => {
  assert.equal(fmtPhoneDisplay(''), '');
  assert.equal(fmtPhoneDisplay(undefined), '');
  assert.equal(fmtPhoneDisplay('909555'), '909555');
});

// ── acNextIndex (#7): keyboard nav over the returning-customer suggestion list ──
test('acNextIndex: ArrowDown enters the list (-1→0) then advances, clamped at the last row', () => {
  assert.equal(acNextIndex(-1, 'ArrowDown', 3), 0);
  assert.equal(acNextIndex(0, 'ArrowDown', 3), 1);
  assert.equal(acNextIndex(2, 'ArrowDown', 3), 2);
});
test('acNextIndex: ArrowUp walks back, then releases to the input (-1)', () => {
  assert.equal(acNextIndex(2, 'ArrowUp', 3), 1);
  assert.equal(acNextIndex(0, 'ArrowUp', 3), -1);
  assert.equal(acNextIndex(-1, 'ArrowUp', 3), -1);
});
test('acNextIndex: empty list stays -1; unknown key leaves the index unchanged', () => {
  assert.equal(acNextIndex(-1, 'ArrowDown', 0), -1);
  assert.equal(acNextIndex(1, 'Enter', 3), 1);
});

// ── techAssignTargets (#15): flat guest×service list for the tap-a-tech assign pop-up ──
test('techAssignTargets: one row per guest service, with current tech + guest name', () => {
  const guests = [
    { id: 1, first: 'Ann', svcs: [{ sid: 'gel', tech: 't1' }, { sid: 'pedi', tech: null }] },
    { id: 2, first: 'Bo', svcs: [] },
  ];
  assert.deepEqual(techAssignTargets(guests), [
    { guestId: 1, guestName: 'Ann', svcIndex: 0, sid: 'gel', currentTech: 't1' },
    { guestId: 1, guestName: 'Ann', svcIndex: 1, sid: 'pedi', currentTech: null },
  ]);
});
test('techAssignTargets: nameless guest → "Guest N"; a guest with no services contributes nothing', () => {
  assert.deepEqual(techAssignTargets([{ id: 3, first: '', svcs: [{ sid: 'x', tech: null }] }]),
    [{ guestId: 3, guestName: 'Guest 3', svcIndex: 0, sid: 'x', currentTech: null }]);
  assert.deepEqual(techAssignTargets([{ id: 4, first: 'Zed', svcs: [] }]), []);
});
