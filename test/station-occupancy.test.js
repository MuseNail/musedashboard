// Unit tests for stationOccupancy — the committed-chair counter behind the Assign & Price floor picker.
// Regression guard for the "cleared chair still shows occupied" bug: the floor picker counts committed
// queue stations, but the entry OPEN in the modal has its live seat in the DOM buffer (a just-cleared
// chair isn't saved yet). Counting that entry's own committed chair made the picker show it as "in use."
// The fix: exclude the modal's open party from the committed count — their live seats come from the DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stationOccupancy } from '../js/app/features/checkin-workbench.js';

const paid = s => s === 'paid';

test('counts one per unpaid assignment that holds a station', () => {
  const entries = [
    { id: 'A', status: 'waiting', assignments: [{ serviceId: 's1', station: 'M3' }] },
    { id: 'B', status: 'in-service', assignments: [{ serviceId: 's1', station: 'P1' }] },
  ];
  assert.deepEqual(stationOccupancy(entries, { isPaid: paid }), { M3: 1, P1: 1 });
});

test('sums multiple holders of the same chair', () => {
  const entries = [
    { id: 'A', status: 'waiting', assignments: [{ serviceId: 's1', station: 'M3' }] },
    { id: 'B', status: 'waiting', assignments: [{ serviceId: 's1', station: 'M3' }] },
  ];
  assert.deepEqual(stationOccupancy(entries, { isPaid: paid }), { M3: 2 });
});

test('skips paid entries (their chair is free)', () => {
  const entries = [
    { id: 'A', status: 'paid', assignments: [{ serviceId: 's1', station: 'M3' }] },
  ];
  assert.deepEqual(stationOccupancy(entries, { isPaid: paid }), {});
});

test('skips assignments with no station', () => {
  const entries = [
    { id: 'A', status: 'waiting', assignments: [{ serviceId: 's1', station: '' }, { serviceId: 's2' }] },
  ];
  assert.deepEqual(stationOccupancy(entries, { isPaid: paid }), {});
});

test('THE BUG: excludes the entry open in the modal so its own just-cleared chair reads free', () => {
  const entries = [
    { id: 'EDIT', status: 'waiting', assignments: [{ serviceId: 's1', station: 'M3' }] },  // committed M3, but cleared in the modal buffer
    { id: 'OTHER', status: 'waiting', assignments: [{ serviceId: 's1', station: 'P1' }] },  // a different salon guest, really on P1
  ];
  const occ = stationOccupancy(entries, { exclude: ['EDIT'], isPaid: paid });
  assert.equal(occ.M3, undefined, 'the modal entry\'s own committed chair must not count against it');
  assert.equal(occ.P1, 1, 'other guests\' real seats still count');
});

test('exclude matches by string id (numeric entry id vs string exclude list)', () => {
  const entries = [{ id: 42, status: 'waiting', assignments: [{ serviceId: 's1', station: 'M3' }] }];
  assert.deepEqual(stationOccupancy(entries, { exclude: ['42'], isPaid: paid }), {});
  assert.deepEqual(stationOccupancy(entries, { exclude: [42], isPaid: paid }), {});
});

test('tolerates missing/empty inputs', () => {
  assert.deepEqual(stationOccupancy(), {});
  assert.deepEqual(stationOccupancy([], {}), {});
  assert.deepEqual(stationOccupancy([null, { id: 'A' }], { isPaid: paid }), {});
});
