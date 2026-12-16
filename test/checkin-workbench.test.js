// Check-in workbench pure core: state-model → queue-entry conversion (+ validation).
// Pure module, no DOM — no setup-globals needed.
// Run: node --test-force-exit --test test/checkin-workbench.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCheckinAssignments, workbenchValidate, workbenchStateToEntries } from '../js/app/features/checkin-workbench.js';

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

test('preferred techs: touched w/ 2 ids → singular first + additive array; untouched → neither key', () => {
  const touched = workbenchStateToEntries({ guests: [{ first: 'A', phone: '5551112222', prefTouched: true, preferredTechIds: ['t5', 't9'], services: [] }] }, mkDeps())[0];
  assert.equal(touched.preferredTechId, 't5');
  assert.deepEqual(touched.preferredTechIds, ['t5', 't9']);
  const untouched = workbenchStateToEntries({ guests: [{ first: 'B', phone: '5553334444', services: [] }] }, mkDeps())[0];
  assert.ok(!('preferredTechId' in untouched));
  assert.ok(!('preferredTechIds' in untouched));
});

test('preferred tech: touched but cleared → preferredTechId null, no array', () => {
  const e = workbenchStateToEntries({ guests: [{ first: 'C', phone: '5550001111', prefTouched: true, preferredTechIds: [], services: [] }] }, mkDeps())[0];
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
