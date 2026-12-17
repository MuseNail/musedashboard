// Pure-logic tests for apTechAssignTargets — the A&P "tap a tech → which guest+service?" popup's
// target list. Mirrors the check-in techAssignTargets but reads the A&P party shape
// ({ id, name, services:[sid], assignments:[{serviceId, techId}] }). DOM-free so it's node-testable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apTechAssignTargets } from '../js/app/features/checkin-workbench.js';

test('empty / null party → no targets', () => {
  assert.deepEqual(apTechAssignTargets([]), []);
  assert.deepEqual(apTechAssignTargets(null), []);
  assert.deepEqual(apTechAssignTargets(undefined), []);
});

test('one target per service, in service order, carrying entryId + first-name + sid', () => {
  const party = [
    { id: 7, name: 'Wendy Johnson', services: ['pedi', 'fill'], assignments: [] },
  ];
  assert.deepEqual(apTechAssignTargets(party), [
    { entryId: '7', guestName: 'Wendy', sid: 'pedi', currentTechId: null },
    { entryId: '7', guestName: 'Wendy', sid: 'fill', currentTechId: null },
  ]);
});

test('currentTechId comes from the matching assignment (by serviceId), else null', () => {
  const party = [
    { id: 'a1', name: 'Bea', services: ['mani', 'wax'], assignments: [{ serviceId: 'mani', techId: 'zoey' }] },
  ];
  const t = apTechAssignTargets(party);
  assert.equal(t[0].currentTechId, 'zoey');   // mani has an assignment
  assert.equal(t[1].currentTechId, null);      // wax has none
});

test('entryId is String-normalized so it matches data-assign-entry lookups', () => {
  const t = apTechAssignTargets([{ id: 42, name: 'Cy', services: ['x'], assignments: [] }]);
  assert.strictEqual(t[0].entryId, '42');
});

test('guestName falls back to "Guest" when the entry has no name', () => {
  const t = apTechAssignTargets([{ id: 1, name: '', services: ['x'], assignments: [] }]);
  assert.equal(t[0].guestName, 'Guest');
});

test('spans the whole party, every guest in order (service-less guest contributes nothing)', () => {
  const party = [
    { id: 1, name: 'Ann', services: ['p'], assignments: [] },
    { id: 2, name: 'Bo', services: [], assignments: [] },
    { id: 3, name: 'Cy', services: ['m', 'w'], assignments: [] },
  ];
  const t = apTechAssignTargets(party);
  assert.deepEqual(t.map(x => x.entryId), ['1', '3', '3']);
  assert.deepEqual(t.map(x => x.sid), ['p', 'm', 'w']);
});

test('tolerates a missing assignments array', () => {
  const t = apTechAssignTargets([{ id: 5, name: 'Dee', services: ['s'] }]);
  assert.equal(t[0].currentTechId, null);
});
