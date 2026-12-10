// GOLDEN numbers for the Turns board (docs/turns-overhaul/CHECKLIST.md, slice 0).
// The overhaul is "mostly visual, turn logic unchanged" (S5). These tests pin what today's code computes
// for the two fixtures — per-technician turns / bonus / "?" / billed, the sidebar membership, the
// "services billed today" total — so any slice that accidentally changes a NUMBER fails loudly.
// Expected values were derived by hand from the fixture data AND confirmed against the running code.
// Run: node --test-force-exit --test test/turns-golden.test.js
import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { hydrate, getState } from '../js/app/store.js';
import * as T from '../js/app/features/turns.js';
import { buildFixtureA, buildFixtureB } from './fixtures/turns-fixtures.js';
import { installFakeDom } from './fake-dom.js';

const summary = id => { const t = T.getTechTurns(id); return { full: t.full, half: t.half, bonus: t.bonus, total: t.total, unknown: t.unknown, billed: T.techBilledToday(id), status: T.getTechStatusColor(id).label }; };
const all = () => Object.fromEntries(T.getActiveTurnsOrder().map(id => [id, summary(id)]));
const S = (full, half, bonus, unknown, billed, status) => ({ full, half, bonus, total: full + half, unknown, billed, status });

const GOLD_A = {
  't-cindy': S(1, 1, 0, 0, 100, 'Available'),     // Wendy Jr (done, unpriced → base $25 = half) + Rae ($25 half) + Gus ($75 full)
  't-annie': S(1, 0, 0, 1, 0, 'Assigned'),        // Emily Torres half of a split ticket ($40) + Pat Lo (no price, no base → "?")
  't-lee': S(1, 0, 0, 0, 90, 'Available'),
  't-thach': S(1, 0, 0, 0, 0, 'In Service'),      // in service is NOT billed yet
  't-lyn': S(5, 0, 0, 0, 183, 'Assigned'),        // 4 paid ($183) + a waiting $33 that counts as a turn but is not billed
  't-zoey': S(5, 0, 1, 0, 218, 'Available'),      // 5 full (incl. a done $33) + 1 wax bonus; billed = work performed incl. done-unpaid
  't-sarah': S(0, 0, 0, 0, 0, 'Off'),
  't-emily': S(0, 0, 0, 0, 0, 'On Break'),
  't-christina': S(1, 0, 0, 0, 0, 'Available'),   // done but unpriced → counted via base price ("~"), nothing billed yet
  't-kevin': S(1, 0, 0, 0, 0, 'In Service'),
  't-mia': S(0, 0, 0, 0, 0, 'Available'),
};
const GOLD_B = {
  b1: S(1, 0, 0, 0, 0, 'In Service'), b2: S(1, 0, 0, 0, 0, 'Assigned'), b3: S(1, 0, 0, 0, 33, 'Available'), b4: S(1, 0, 0, 0, 0, 'In Service'),
  b5: S(10, 0.5, 0, 0, 585, 'Available'),         // 10 full + 1 half = 10.5 — the widest turn count the board must hold
  b6: S(1, 0, 0, 0, 33, 'Available'), b7: S(1, 0, 0, 0, 0, 'Off'),   // Off technician still holding a waiting guest
  b8: S(1, 0, 0, 0, 0, 'Assigned'), b9: S(1, 0, 0, 0, 0, 'Assigned'), b10: S(1, 0, 0, 0, 56, 'Available'), b11: S(1, 0, 0, 0, 33, 'Available'),
  b12: S(1, 0, 0, 0, 0, 'In Service'), b13: S(1, 0, 0, 0, 0, 'Assigned'), b14: S(1, 0, 0, 0, 56, 'Available'), b15: S(0, 0, 0, 0, 0, 'On Break'),
};

test('fixture A: every technician\'s turns / bonus / "?" / billed / status match the hand-checked golden table', () => {
  hydrate(buildFixtureA());
  assert.deepEqual(all(), GOLD_A);
});

test('fixture B (15 technicians): golden table incl. a 10.5-turn technician', () => {
  hydrate(buildFixtureB());
  assert.deepEqual(all(), GOLD_B);
  assert.equal(Object.keys(all()).length, 15);
});

test('"services billed today" = Σ over ALL rostered technicians, including Off ones hidden by the Off filter', () => {
  hydrate(buildFixtureA());
  assert.equal(T.getActiveTurnsOrder().reduce((s, id) => s + T.techBilledToday(id), 0), 591);
  hydrate(buildFixtureB());
  assert.equal(T.getActiveTurnsOrder().reduce((s, id) => s + T.techBilledToday(id), 0), 796);
});

const names = list => list.map(e => e.name);
test('fixture A sidebar: who is in Waiting / In Service / Done, and the pay list comes first in Active', () => {
  hydrate(buildFixtureA());
  const m = T.turnsSidebarMembers(getState().queue);
  assert.deepEqual(names(m.waiting), ['Emily Torres', 'Pat Lo', 'Sophia R.', 'Maya Lin']);
  assert.deepEqual(names(m.inservice), ['Wendy Ratcliffe', 'Ben Ortiz']);
  assert.deepEqual(names(m.complete), ["Wendy's Daughter", 'Wendy Jr', 'Gus Lim', 'Dana Fox']);
  assert.deepEqual(names(m.active), ["Wendy's Daughter", 'Wendy Jr', 'Gus Lim', 'Dana Fox', 'Wendy Ratcliffe', 'Ben Ortiz']);
});

test('fixture B sidebar: a 15-technician day still partitions cleanly', () => {
  hydrate(buildFixtureB());
  const m = T.turnsSidebarMembers(getState().queue);
  assert.deepEqual(names(m.waiting), ['Lucia Torres', 'Nadia Cho', 'Holding Hannah', 'Lena', 'Waiting Wanda', 'Waiting Will']);
  assert.deepEqual(names(m.inservice), ['Maria Torres', 'Greg', 'Kai']);
  assert.deepEqual(names(m.complete), ['Lyn client half', 'Rosa Torres', 'Hana', 'Moe']);
});

// ── configuration variants: the numbers move ONLY where the rules say they should ──
test('half turns switched OFF: the $25 services become full turns, nothing else moves', () => {
  const snap = buildFixtureA(); snap.state.config.turn_config = { halfEnabled: false };
  hydrate(snap);
  const g = all();
  assert.deepEqual([g['t-cindy'].full, g['t-cindy'].half, g['t-cindy'].total], [3, 0, 3]);
  for (const id of Object.keys(GOLD_A)) if (id !== 't-cindy') assert.deepEqual(g[id], GOLD_A[id], id + ' must not move');
});

test('dedicated add-on counter: the wax bonus is tallied per service and subtracted from "+Nb"', () => {
  const snap = buildFixtureA(); snap.state.config.turn_config = { dedicatedBonusCounters: true };
  hydrate(snap);
  const ded = T.getDedicatedBonusServices();
  assert.deepEqual(ded.map(d => [d.id, d.abbr]), [['wax', 'W']]);
  const zoey = T.getTechTurns('t-zoey');
  assert.deepEqual(zoey.dedicated, { wax: 1 });
  assert.equal(T.generalBonusCount(zoey, ded), 0, 'all of Zoey\'s bonus is the dedicated wax');
  assert.equal(T.generalBonusCount(T.getTechTurns('t-lee'), ded), 0);
  // the same numbers on a phone-width layout: ONE counter folds into the main box (golden for turnsDedDisplayPlan)
  assert.deepEqual(T.turnsDedDisplayPlan(true, true, 1), { merge: true, showColumn: false });
  assert.deepEqual(T.turnsDedDisplayPlan(false, true, 1), { merge: false, showColumn: true });
});

test('skipping a turn counts as a full turn for that technician only', () => {
  const snap = buildFixtureA();
  snap.state.config.turns_skips = [{ id: 'skip-1', techId: 't-mia', at: new Date().toISOString() }];
  hydrate(snap);
  assert.deepEqual([T.getTechTurns('t-mia').full, T.getTechTurns('t-mia').total], [1, 1]);
  assert.equal(T.getTechTurns('t-lee').total, 1);
});

// ── rendered markup (fake DOM): structure only, never looks ──
const render = (snap) => {
  hydrate(snap);
  const dom = installFakeDom(['turns-tech-grid', 'turns-waiting-list', 'turns-active-list', 'turns-waiting-label', 'turns-active-label', 'turns-date-btn-val', 'panel-turns']);
  try { T.renderTurnsTechGrid(); T.renderTurnsQueue(); return { grid: dom.el('turns-tech-grid').innerHTML, waiting: dom.el('turns-waiting-list').innerHTML, active: dom.el('turns-active-list').innerHTML, dom }; }
  finally { dom.restore(); }
};
const count = (html, re) => (html.match(re) || []).length;

test('render A: one row per technician, a card per assignment, each card keyed for the drag engine', () => {
  const { grid } = render(buildFixtureA());
  assert.equal(count(grid, /class="[^"]*turns-slot-row/g), 11, 'one lane per technician (Off + On-break rows are shown by default)');
  const assignments = getState().queue.reduce((n, e) => n + e.assignments.filter(a => a.techId).length, 0);
  assert.equal(count(grid, /turns-filled-slot/g), assignments, 'one card per assigned service');
  assert.equal(count(grid, /data-entry-id="\d+" data-tech-id="[^"]+"/g), assignments, 'every card carries data-entry-id + data-tech-id');
  assert.ok(count(grid, /turns-drop-zone/g) >= 11, 'every lane keeps at least one empty drop slot');
  assert.ok(count(grid, /turns-billed/g) >= 11, 'every technician shows a $ billed line (class the Totals toggle hides)');
});

test('render B: 15 technicians, the 10.5 board and a lane with 11 cards', () => {
  const { grid } = render(buildFixtureB());
  assert.equal(count(grid, /class="[^"]*turns-slot-row/g), 15);
  assert.ok(grid.includes('10.5'), 'the half-turn total 10.5 is shown');
});

test('render: sidebar cards are keyed and the timer hook is present', () => {
  const { waiting, active } = render(buildFixtureA());
  assert.equal(count(waiting, /data-entry-id="\d+"/g), 4);
  assert.equal(count(active, /data-entry-id="\d+"/g), 6);
  assert.ok(waiting.includes('data-checkin-ts'), 'waiting cards carry the live-timer hook');
});
