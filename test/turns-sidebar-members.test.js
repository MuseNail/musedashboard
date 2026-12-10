// Turns sidebar membership + the billed-today total — the rules the right-hand lists and the
// technician cell have always followed, locked BEFORE the board is restyled (docs/turns-overhaul).
// turnsSidebarMembers / techBilledToday are verbatim extractions of what renderTurnsQueue and
// renderTurnsTechGrid used to compute inline.
// Run: node --test-force-exit --test test/turns-sidebar-members.test.js
import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { hydrate } from '../js/app/store.js';
import { turnsSidebarMembers, billedFromAssignments, techBilledToday } from '../js/app/features/turns.js';

const now = () => new Date().toISOString();
const A = (serviceId, techId, status, cost) => ({ serviceId, techId, status, cost });
const ids = list => list.map(e => e.id);

test('Waiting: an entry with no assignments and status waiting', () => {
  const q = [{ id: 1, status: 'waiting', assignments: [] }, { id: 2, status: 'inservice', assignments: [] }];
  assert.deepEqual(ids(turnsSidebarMembers(q).waiting), [1]);
});

test('Waiting: any assignment still waiting keeps the ticket in Waiting (even if another is in service)', () => {
  const q = [{ id: 1, status: 'inservice', assignments: [A('s1', 't1', 'inservice'), A('s2', 't2', 'waiting')] }];
  const m = turnsSidebarMembers(q);
  assert.deepEqual(ids(m.waiting), [1]);
  assert.deepEqual(ids(m.inservice), [1], 'a mixed ticket is legitimately listed in BOTH sections');
});

test('Waiting: a paid ticket never appears, even with a waiting assignment', () => {
  const q = [{ id: 1, status: 'paid', assignments: [A('s1', 't1', 'waiting')] }, { id: 2, status: 'done', assignments: [] }];
  assert.deepEqual(ids(turnsSidebarMembers(q).waiting), []);
});

test('In Service: no assignments + status inservice, or any assignment in service', () => {
  const q = [
    { id: 1, status: 'inservice', assignments: [] },
    { id: 2, status: 'inservice', assignments: [A('s1', 't1', 'inservice')] },
    { id: 3, status: 'waiting', assignments: [A('s1', 't1', 'waiting')] },
  ];
  assert.deepEqual(ids(turnsSidebarMembers(q).inservice), [1, 2]);
});

test('Complete = ticket status complete (done, payment pending); a paid ticket is not', () => {
  const q = [{ id: 1, status: 'complete', assignments: [A('s1', 't1', 'complete', 40)] }, { id: 2, status: 'paid', assignments: [A('s1', 't1', 'paid', 40)] }];
  assert.deepEqual(ids(turnsSidebarMembers(q).complete), [1]);
});

test('in service and done are separate lists; each keeps queue order', () => {
  const q = [
    { id: 1, status: 'inservice', assignments: [A('s1', 't1', 'inservice')] },
    { id: 2, status: 'complete', assignments: [A('s1', 't2', 'complete', 30)] },
    { id: 3, status: 'inservice', assignments: [A('s1', 't3', 'inservice')] },
    { id: 4, status: 'complete', assignments: [A('s1', 't4', 'complete', 55)] },
  ];
  assert.deepEqual(ids(turnsSidebarMembers(q).inservice), [1, 3]);
  assert.deepEqual(ids(turnsSidebarMembers(q).complete), [2, 4]);
});

test('empty / missing queue returns empty lists, never throws', () => {
  for (const bad of [[], null, undefined]) {
    const m = turnsSidebarMembers(bad);
    assert.deepEqual([m.waiting, m.inservice, m.complete], [[], [], []]);
  }
});

// ── billed today = cost of work PERFORMED (complete or paid), regardless of payment ──
test('billedFromAssignments: counts complete + paid costs only; waiting / in-service / no cost add nothing', () => {
  const items = [
    { entry: {}, assignment: A('s1', 't1', 'complete', 40) },
    { entry: {}, assignment: A('s2', 't1', 'paid', 25.5) },
    { entry: {}, assignment: A('s3', 't1', 'done', 10) },       // legacy "done" = paid
    { entry: {}, assignment: A('s4', 't1', 'inservice', 99) },
    { entry: {}, assignment: A('s5', 't1', 'waiting', 99) },
    { entry: {}, assignment: A('s6', 't1', 'complete') },       // no cost yet
  ];
  assert.equal(billedFromAssignments(items), 75.5);
  assert.equal(billedFromAssignments([]), 0);
});

test('techBilledToday sums ONLY that technician, only from today, from the live queue', () => {
  const old = new Date(Date.now() - 3 * 86400000).toISOString();
  hydrate({ state: { config: { staff: [{ id: 't1', name: 'Lyn' }, { id: 't2', name: 'Lee' }], turns_order: ['t1', 't2'] }, queue: [
    { id: 1, status: 'complete', checkinTime: now(), assignments: [A('s1', 't1', 'complete', 40), A('s2', 't2', 'complete', 30)] },
    { id: 2, status: 'paid', checkinTime: now(), assignments: [A('s1', 't1', 'paid', 20)] },
    { id: 3, status: 'paid', checkinTime: old, assignments: [A('s1', 't1', 'paid', 500)] },   // yesterday-or-older: ignored
    { id: 4, status: 'inservice', checkinTime: now(), assignments: [A('s1', 't1', 'inservice', 70)] },
  ] } });
  assert.equal(techBilledToday('t1'), 60);
  assert.equal(techBilledToday('t2'), 30);
  assert.equal(techBilledToday('nobody'), 0);
});

// ── renderTurns must never throw (callers: checkout, status, check-in, calendar, photos) ──
import { renderTurns, renderTurnsQueue } from '../js/app/features/turns.js';

test('renderTurns swallows a failing region instead of aborting its caller', () => {
  const realGet = document.getElementById;
  const realErr = console.error;
  console.error = () => {};                                  // the failure is expected and reported, keep output clean
  document.getElementById = () => { throw new Error('boom: DOM lookup failed'); };
  try { assert.doesNotThrow(() => renderTurns()); }
  finally { document.getElementById = realGet; console.error = realErr; }
});

test('renderTurnsQueue renders each list on its own: one missing host must not blank the other', () => {
  const written = {};
  const mk = id => ({ set innerHTML(v) { written[id] = v; }, get innerHTML() { return written[id] || ''; }, set textContent(v) {} });
  const realGet = document.getElementById;
  const only = { 'turns-active-list': mk('active') };           // Waiting host is "missing"
  document.getElementById = id => only[id] || null;
  hydrate({ state: { config: { staff: [] }, queue: [{ id: 9, name: 'Zed', status: 'inservice', checkinTime: now(), assignments: [], services: [] }] } });
  try { renderTurnsQueue(); } finally { document.getElementById = realGet; }
  assert.ok(String(written.active || '').includes('data-entry-id="9"'), 'the Active list still rendered');
});
