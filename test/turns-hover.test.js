// Turns card hover (v6.40; every card since v6.42 — docs/turns-overhaul/HOVER-PLAN.md): every customer card lifts under
// a mouse, and resting on a card focuses its group — its party, else the customer (all their services) — from the board
// or the sidebar, whatever the party size, services or technicians, also when none of it is on the board: the other
// board cards fade, the group's board cards zoom (a customer's are outlined too) and its sidebar cards are outlined,
// the hovered one included. The one exception (owner): a lone customer's only service once paid — it has left the
// sidebar, nothing to match — just lifts. Mouse only; no board hooks and no focus on a past day; never while dragging;
// it stays as long as the pointer rests on the card (owner, 2026-12-10). The fake DOM proves the MARKUP and the state
// machine; how it looks, clips and feels is checked in the preview.
// Run: node --test-force-exit --test test/turns-hover.test.js
import './setup-globals.js';
import fs from 'node:fs';
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { hydrate } from '../js/app/store.js';
import * as T from '../js/app/features/turns.js';
import { buildFixtureA } from './fixtures/turns-fixtures.js';
import { installFakeDom } from './fake-dom.js';

const css = fs.readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8').replace(/\r/g, '');
const src = fs.readFileSync(new URL('../js/app/features/turns.js', import.meta.url), 'utf8').replace(/\r/g, '');
const IDS = ['turns-tech-grid', 'turns-date-btn-val', 'panel-turns', 'turns-waiting-list', 'turns-active-list', 'turns-billed-bar', 'turns-side-panel'];
const WAIT = 150, GRACE = 120;   // owner: 0.15 s to focus; the short grace after leaving is unchanged

// One rendered surface: every board slot / sidebar card as { cls, attrs } parsed from the generated markup.
const attrsOf = tag => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
const boardSlots = html => [...html.matchAll(/<div class="[^"]*turns-filled-slot"[^>]*>/g)].map(m => attrsOf(m[0]));
const sideCards = html => [...html.matchAll(/<div class="turns-side-card[^"]*"[^>]*>/g)].map(m => attrsOf(m[0]));
const hasCls = (a, c) => (' ' + a.class + ' ').includes(' ' + c + ' ');
const spotted = list => list.filter(a => hasCls(a, 'is-spot'));

let dom = null;
function setup(snap = buildFixtureA()) {
  T.turnsHoverReset();
  hydrate(snap);
  dom = installFakeDom(IDS);
  dom.el('panel-turns').classList.add('active');
  return snap;
}
function teardown() { T.turnsHoverReset(); dom?.restore(); dom = null; }
function paint() {
  T.renderTurnsTechGrid(); T.renderTurnsQueue();
  const grid = dom.el('turns-tech-grid').innerHTML;
  const side = dom.el('turns-waiting-list').innerHTML + dom.el('turns-active-list').innerHTML;
  return { grid, side, board: boardSlots(grid), cards: sideCards(side), panel: dom.el('panel-turns').classList };
}
// A pointer event on a card the way the browser would deliver it (target inside the card; closest() finds the card).
const elFor = a => ({ dataset: { hk: a['data-hk'], group: a['data-group'], techId: a['data-tech-id'], entryId: a['data-entry-id'] }, closest() { return this; } });
const over = (a, pointerType = 'mouse') => T.turnsHoverOver({ pointerType, target: elFor(a) });
const out = (a, onto = null, pointerType = 'mouse') => T.turnsHoverOut({ pointerType, target: elFor(a), relatedTarget: onto ? elFor(onto) : null });
const NOT_A_CARD = { closest: () => null };
const entryIdOf = (snap, name) => String(snap.state.queue.find(e => e.name === name).id);
const slotOf = (s, snap, name) => s.board.find(a => a['data-entry-id'] === entryIdOf(snap, name));
const cardOf = (s, snap, name) => s.cards.find(a => a['data-entry-id'] === entryIdOf(snap, name));
const idsOf = list => list.map(a => a['data-entry-id']).sort();

// ── pure rules ──
test('turnsSpotGroup: the party, else the customer — except a lone customer\'s only service once paid (owner: nothing left to match)', () => {
  assert.equal(T.turnsSpotGroup({ id: 5, groupId: 'grp-A', status: 'paid', assignments: [{}] }), 'p:grp-A', 'a party, paid or not');
  assert.equal(T.turnsSpotGroup({ id: 5, status: 'waiting', assignments: [{}] }), 'c:5', 'one person, one service, waiting');
  assert.equal(T.turnsSpotGroup({ id: 5, status: 'inservice', assignments: [{}] }), 'c:5', 'in service');
  assert.equal(T.turnsSpotGroup({ id: 5, status: 'complete', assignments: [{}] }), 'c:5', 'done, payment still to take');
  assert.equal(T.turnsSpotGroup({ id: 5, status: 'waiting', assignments: [] }), 'c:5', 'no service picked yet');
  assert.equal(T.turnsSpotGroup({ id: 5, status: 'paid', assignments: [{ techId: 'a' }, { techId: 'a' }] }), 'c:5', 'paid with two services: still matched');
  assert.equal(T.turnsSpotGroup({ id: 5, status: 'paid', assignments: [{ techId: 'a' }] }), null, 'the one exception');
  assert.equal(T.turnsSpotGroup({ id: 5, status: 'done', assignments: [{ techId: 'a' }] }), null, '"done" is paid too (isPaidStatus)');
  assert.equal(T.turnsSpotGroup({ id: 5, status: 'paid', assignments: [{ techId: 'a' }, { stationId: 's1' }] }), null, 'a service with no technician has no board card: one card, still the exception');
});

test('the exception is exactly "no longer in the list on the right" — tied to the sidebar\'s own rule, so the two cannot drift apart', () => {
  const queue = structuredClone(buildFixtureA().state.queue);
  const odd = structuredClone(queue.find(e => e.name === 'Rae Park'));   // paid, yet a stale staff-app write left its service "in service"
  odd.id = 99; odd.assignments[0].status = 'inservice';
  queue.push(odd);
  const m = T.turnsSidebarMembers(queue);
  const listed = new Set([...m.waiting, ...m.inservice, ...m.complete].map(e => e.id));
  assert.ok(listed.has(99), 'the sidebar does list it');
  for (const e of queue) {
    if (e.groupId || (e.assignments || []).filter(a => a.techId).length > 1) continue;   // parties / several services always focus
    assert.equal(T.turnsSpotGroup(e) === null, !listed.has(e.id), e.name + (e.id === 99 ? ' (in service again)' : ''));
  }
});

test('turnsHoverFlags: the card under the pointer, and every card of the group on show — nothing else decides', () => {
  assert.deepEqual(T.turnsHoverFlags({ hk: 'b:1', group: 'p:g' }, 'b:1', 'p:g'), { hover: true, spot: true });
  assert.deepEqual(T.turnsHoverFlags({ hk: 'b:2', group: 'p:g' }, 'b:1', 'p:g'), { hover: false, spot: true }, 'any lane');
  assert.deepEqual(T.turnsHoverFlags({ hk: 's:waiting:9', group: 'p:g' }, 'b:1', 'p:g'), { hover: false, spot: true }, 'the sidebar');
  assert.deepEqual(T.turnsHoverFlags({ hk: 'b:4', group: 'c:4' }, 'b:1', 'p:g'), { hover: false, spot: false });
  assert.deepEqual(T.turnsHoverFlags({ hk: 'b:5', group: null }, 'b:5', null), { hover: true, spot: false }, 'the exception: lift only');
  assert.deepEqual(T.turnsHoverFlags({ hk: 'b:6', group: null }, 'b:5', null), { hover: false, spot: false }, '"no group" never matches "no focus"');
});

// ── markup ──
test('board slots carry a unique hover key and their group — and keep the frozen drag contract', () => {
  const snap = setup();
  try {
    const s = paint();
    assert.ok(s.board.length >= 15);
    const keys = s.board.map(a => a['data-hk']);
    assert.ok(keys.every(k => k && k.startsWith('b:')), 'every filled slot has a board hover key (every card lifts)');
    assert.equal(new Set(keys).size, keys.length, 'hover keys are unique');
    for (const name of ['Wendy Ratcliffe', "Wendy's Daughter", 'Wendy Jr']) assert.equal(slotOf(s, snap, name)['data-group'], 'p:grp-A', name);
    const emilyId = entryIdOf(snap, 'Emily Torres');
    const emily = s.board.filter(a => a['data-entry-id'] === emilyId);
    assert.equal(emily.length, 2);
    assert.ok(emily.every(a => a['data-group'] === 'c:' + emilyId), 'both services: one customer');
    assert.equal(emily[0].style, emily[1].style, 'both halves share one outline colour');
    assert.equal(emily[0].style, `--spot-c:${T.turnsSplitColors(snap.state.queue).get(emilyId)}`, 'the 1/2 chips\' colour');
    const gus = slotOf(s, snap, 'Gus Lim');
    assert.equal(gus['data-group'], 'c:' + entryIdOf(snap, 'Gus Lim'), 'one person, one service, payment still to take');
    assert.ok(!gus.style, 'no colour of its own: the CSS falls back to the theme colour');
    const rae = slotOf(s, snap, 'Rae Park');
    assert.ok(rae['data-hk'] && !rae['data-group'] && !rae.style, 'paid, alone, one service: lifts, never focuses');
    assert.ok(!s.grid.includes('data-party') && !s.grid.includes('data-link'), 'the v6.40 attributes are gone');
    assert.match(src, /data-entry-id="\$\{e\.id\}" data-tech-id="\$\{staffId\}"/, 'contract: entry + tech ids stay adjacent');
    assert.match(src, /class="[^"]*turns-filled-slot"[^>]*>\s*<button /, 'contract: turns-filled-slot stays the last class, the card its first child');
  } finally { teardown(); }
});

test('sidebar cards carry a sidebar hover key (one per section) and their group', () => {
  const snap = setup();
  try {
    const s = paint();
    const keys = s.cards.map(a => a['data-hk']);
    assert.ok(keys.length >= 5 && keys.every(k => /^s:(waiting|inservice|done):/.test(k)));
    assert.equal(new Set(keys).size, keys.length);
    assert.ok(s.cards.every(a => a['data-group']), 'everyone in the sidebar is still here: every card has a group');
    const jr = cardOf(s, snap, 'Wendy Jr');
    assert.equal(jr['data-group'], 'p:grp-A');
    assert.equal(jr.style, '--spot-c:#0f766e', 'a party card rings in its party colour');
    assert.ok(/e\.groupId \? \(e\.groupColor \|\| '#e8a230'\) : splitTags\.get\(String\(e\.id\)\), sideSeen/.test(src), 'no party colour: the sidebar falls back to the board\'s party-outline amber');
    const emily = cardOf(s, snap, 'Emily Torres');
    assert.equal(emily['data-group'], 'c:' + entryIdOf(snap, 'Emily Torres'));
    assert.ok(emily.style.startsWith('--spot-c:'), 'the link colour reaches the sidebar too');
    assert.equal(cardOf(s, snap, 'Pat Lo')['data-group'], 'c:' + entryIdOf(snap, 'Pat Lo'));
  } finally { teardown(); }
});

test('turnsSplitColors is the board\'s link-chip colour source (one colour per linked customer)', () => {
  const snap = buildFixtureA();
  const tags = T.turnsSplitColors(snap.state.queue);
  assert.deepEqual([...tags.keys()], [String(entryIdOf(snap, 'Emily Torres'))]);
  assert.ok(/splitTags = turnsSplitColors\(q\(\)\);   \/\/ entryId -> color/.test(src), 'the grid uses the shared helper');
});

// ── who focuses (owner, v6.42) ──
test('every customer still here focuses — one service or several, one technician or several, board or sidebar, on the board or not', () => {
  const snap = buildFixtureA();
  const emily = snap.state.queue.find(e => e.name === 'Emily Torres');
  emily.assignments.forEach(a => { a.techId = 't-lyn'; });   // both services with ONE technician (the v6.40 complaint)
  setup(snap);
  mock.timers.enable({ apis: ['setTimeout'] });
  const focus = (target) => { T.turnsHoverReset(); over(target); mock.timers.tick(WAIT); return paint(); };
  try {
    let s = paint();
    s = focus(slotOf(s, snap, 'Gus Lim'));
    assert.ok(s.panel.contains('turns-spot') && s.panel.contains('turns-spot-customer'), 'one person, one service, done but unpaid: focuses');
    assert.deepEqual(idsOf(spotted(s.board)), [entryIdOf(snap, 'Gus Lim')]);
    assert.deepEqual(idsOf(spotted(s.cards)), [entryIdOf(snap, 'Gus Lim')], 'his card on the right is outlined: the match');
    s = focus(s.board.find(a => a['data-entry-id'] === String(emily.id)));
    assert.deepEqual(idsOf(spotted(s.board)), [String(emily.id), String(emily.id)], 'two services, one technician: both focus');
    assert.deepEqual(idsOf(spotted(s.cards)), [String(emily.id)]);
    s = focus(cardOf(s, snap, 'Pat Lo'));
    assert.ok(s.panel.contains('turns-spot'), 'from the sidebar');
    assert.deepEqual(idsOf(spotted(s.board)), [entryIdOf(snap, 'Pat Lo')], 'his board card');
    assert.ok(hasCls(cardOf(s, snap, 'Pat Lo'), 'is-spot') && hasCls(cardOf(s, snap, 'Pat Lo'), 'is-hover'), 'the hovered card is outlined too');
    s = focus(cardOf(s, snap, 'Sophia R.'));
    assert.ok(s.panel.contains('turns-spot'), 'nobody on the board yet: the board still fades');
    assert.deepEqual(spotted(s.board), []);
    assert.deepEqual(idsOf(spotted(s.cards)), [entryIdOf(snap, 'Sophia R.')]);
    s = focus(slotOf(s, snap, 'Wendy Jr'));
    assert.ok(s.panel.contains('turns-spot') && !s.panel.contains('turns-spot-customer'), 'a party: party cards keep their own party outline');
    assert.equal(spotted(s.board).length, 3);
  } finally { mock.timers.reset(); teardown(); }
});

test('the one exception: a lone customer\'s only service once paid just lifts — a paid party member or a paid customer with two services still focus', () => {
  const snap = buildFixtureA();
  const carl = snap.state.queue.find(e => e.name === 'Carl Wu');
  carl.assignments.push({ ...carl.assignments[0] });
  const rae = snap.state.queue.find(e => e.name === 'Rae Park');
  rae.groupId = 'grp-R'; rae.groupColor = '#7c3aed';
  snap.state.queue.find(e => e.name === 'Toni Miranda').groupId = 'grp-R';
  setup(snap);
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let s = paint();
    over(slotOf(s, snap, 'Elena Cruz')); mock.timers.tick(10 * WAIT); s = paint();
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-entry-id']), [entryIdOf(snap, 'Elena Cruz')], 'it lifts');
    assert.ok(!s.panel.contains('turns-spot') && spotted(s.board).length === 0, 'it never focuses');
    T.turnsHoverReset();
    over(slotOf(s, snap, 'Rae Park')); mock.timers.tick(WAIT); s = paint();
    assert.ok(s.panel.contains('turns-spot'), 'paid, but in a party');
    assert.deepEqual(idsOf(spotted(s.board)), [entryIdOf(snap, 'Rae Park'), entryIdOf(snap, 'Toni Miranda')].sort());
    T.turnsHoverReset();
    over(slotOf(s, snap, 'Carl Wu')); mock.timers.tick(WAIT); s = paint();
    assert.ok(s.panel.contains('turns-spot-customer'), 'paid, but two services');
    assert.equal(spotted(s.board).length, 2);
  } finally { mock.timers.reset(); teardown(); }
});

// ── state machine (mouse only) ──
test('a finger or pen never lifts or focuses anything', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const wendy = slotOf(paint(), snap, 'Wendy Ratcliffe');
    over(wendy, 'touch'); over(wendy, 'pen'); mock.timers.tick(1000);
    const s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover') || hasCls(a, 'is-spot')));
    assert.ok(!s.panel.contains('turns-spot'));
  } finally { mock.timers.reset(); teardown(); }
});

test('mouse: the lift is immediate; the focus follows once the pointer rests (0.15 s — owner)', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const wendy = slotOf(paint(), snap, 'Wendy Ratcliffe');
    over(wendy);
    let s = paint();
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), [wendy['data-hk']], 'exactly the hovered card lifts');
    assert.ok(!s.board.some(a => hasCls(a, 'is-spot')) && !s.panel.contains('turns-spot'), 'no focus yet');
    mock.timers.tick(WAIT - 1); s = paint();
    assert.ok(!s.panel.contains('turns-spot'));
    mock.timers.tick(1); s = paint();
    assert.equal(spotted(s.board).length, 3, 'the whole party');
    assert.ok(spotted(s.board).every(a => a['data-group'] === 'p:grp-A'));
    assert.ok(s.panel.contains('turns-spot'), 'other board cards fade');
    assert.ok(spotted(s.cards).length >= 2, 'party members in the sidebar match too');
  } finally { mock.timers.reset(); teardown(); }
});

test('the focus never clears itself while the pointer rests on the card (owner: "if the mouse is on the card, i want that highlighted")', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    over(slotOf(paint(), snap, 'Wendy Ratcliffe')); mock.timers.tick(WAIT);
    mock.timers.tick(10 * 60 * 1000);
    const s = paint();
    assert.ok(s.panel.contains('turns-spot') && s.board.some(a => hasCls(a, 'is-hover')));
  } finally { mock.timers.reset(); teardown(); }
});

test('leaving the card: the lift drops at once, the focus 120 ms later — unless the pointer comes back', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const wendy = slotOf(paint(), snap, 'Wendy Ratcliffe');
    over(wendy); mock.timers.tick(WAIT);
    out(wendy);
    let s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover')), 'lift gone');
    assert.ok(s.panel.contains('turns-spot'), 'focus holds for a moment');
    over(wendy); mock.timers.tick(500); s = paint();
    assert.ok(s.panel.contains('turns-spot'), 'coming back cancels the clear');
    out(wendy); mock.timers.tick(GRACE); s = paint();
    assert.ok(!s.panel.contains('turns-spot') && !s.board.some(a => hasCls(a, 'is-spot')), 'cleared');
  } finally { mock.timers.reset(); teardown(); }
});

test('onto another group: the old focus stays until the pointer rests on the new one (no flash back to full strength, no hopping)', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let s = paint();
    const wendy = slotOf(s, snap, 'Wendy Ratcliffe');
    const emily = slotOf(s, snap, 'Emily Torres');
    over(wendy); mock.timers.tick(WAIT);
    out(wendy, emily); over(emily);
    s = paint();
    assert.ok(s.panel.contains('turns-spot') && !s.panel.contains('turns-spot-customer'), 'the party focus is still up…');
    assert.ok(spotted(s.board).every(a => a['data-group'] === 'p:grp-A'));
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), [emily['data-hk']], '…while the new card already lifts');
    mock.timers.tick(WAIT - 1); s = paint();
    assert.ok(!s.panel.contains('turns-spot-customer'));
    mock.timers.tick(1); s = paint();
    assert.ok(s.panel.contains('turns-spot-customer') && s.panel.contains('turns-spot'), 'then her focus takes over');
    assert.deepEqual(idsOf(spotted(s.board)), [emily['data-entry-id'], emily['data-entry-id']]);
    const rae = slotOf(s, snap, 'Rae Park');
    out(emily, rae); over(rae);
    s = paint();
    assert.ok(s.panel.contains('turns-spot'), 'onto the paid single: a short grace first');
    mock.timers.tick(GRACE); s = paint();
    assert.ok(!s.panel.contains('turns-spot') && !s.panel.contains('turns-spot-customer'));
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), [rae['data-hk']], 'and it still lifts');
  } finally { mock.timers.reset(); teardown(); }
});

test('a redraw keeps the lift + focus on the same card; a vanished card clears both', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const wendy = slotOf(paint(), snap, 'Wendy Ratcliffe');
    over(wendy); mock.timers.tick(WAIT);
    let s = paint(); s = paint();
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), [wendy['data-hk']], 'still the same card after two redraws');
    assert.ok(s.panel.contains('turns-spot'));
    const next = structuredClone(snap); next.state.queue = next.state.queue.filter(e => e.name !== 'Wendy Ratcliffe');
    hydrate(next); s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover')), 'the hovered card is gone: nothing stays lifted');
    assert.ok(!s.panel.contains('turns-spot'), '…and the focus is off (left-over is-spot marks are inert without the gate; a browser strips them at once)');
    s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-spot')) && !s.cards.some(a => hasCls(a, 'is-spot')), 'the next redraw carries no marks at all');
  } finally { mock.timers.reset(); teardown(); }
});

test('paid on another device under a resting pointer: the card is read again at the redraw and the focus ends by itself', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let s = paint();
    const gus = slotOf(s, snap, 'Gus Lim');
    over(gus); mock.timers.tick(WAIT);
    assert.ok(paint().panel.contains('turns-spot'), 'Gus (done, unpaid) is in focus');
    const next = structuredClone(snap);
    const g = next.state.queue.find(e => e.name === 'Gus Lim');
    g.status = 'paid'; g.assignments.forEach(a => { a.status = 'paid'; });
    hydrate(next); s = paint();
    assert.ok(s.board.some(a => a['data-hk'] === gus['data-hk'] && hasCls(a, 'is-hover') && !a['data-group']), 'still there, still lifted — now the exception');
    mock.timers.tick(GRACE); s = paint();
    assert.ok(!s.panel.contains('turns-spot') && !s.panel.contains('turns-spot-customer'), 'the board is not left faded with nothing lit');
  } finally { mock.timers.reset(); teardown(); }
});

test('landing on anything that is not a card ends the hover — also after a redraw under a resting pointer, whose pointerout never arrives', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    over(slotOf(paint(), snap, 'Wendy Ratcliffe')); mock.timers.tick(WAIT);
    paint();   // the 1-minute tick: the card under the pointer is a new element now
    T.turnsHoverOver({ pointerType: 'mouse', target: NOT_A_CARD });
    let s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover')), 'the lift drops at once');
    assert.ok(s.panel.contains('turns-spot'), 'the usual short grace for the focus');
    mock.timers.tick(GRACE); s = paint();
    assert.ok(!s.panel.contains('turns-spot'), 'not stuck');
    over(slotOf(s, snap, 'Wendy Ratcliffe')); mock.timers.tick(WAIT);
    T.turnsHoverOut({ pointerType: 'mouse', target: NOT_A_CARD, relatedTarget: null });   // straight out of the window
    mock.timers.tick(GRACE); s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover')) && !s.panel.contains('turns-spot'), 'leaving the window ends it from anywhere');
  } finally { mock.timers.reset(); teardown(); }
});

// The cards as the browser holds them between redraws: a hover change re-marks these in place (no re-render).
function liveCards(s) {
  const mk = a => {
    const set = new Set(a.class.split(/\s+/).filter(Boolean));
    return { dataset: elFor(a).dataset, classList: { contains: c => set.has(c), toggle: (c, on) => { on ? set.add(c) : set.delete(c); return on; } }, closest() { return this; } };
  };
  const board = s.board.map(mk), side = s.cards.map(mk);
  dom.el('turns-tech-grid').querySelectorAll = sel => (sel === '[data-hk]' ? board : []);
  dom.el('turns-waiting-list').querySelectorAll = sel => (sel === '[data-hk]' ? side : []);
  return { board, side };
}
const marked = (els, c) => els.filter(el => el.classList.contains(c)).map(el => el.dataset.hk);

test('between redraws a hover re-marks the cards already on screen — and the next redraw draws exactly the same marks', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const live = liveCards(paint());
    const panel = dom.el('panel-turns').classList;
    const wendy = live.board.find(el => el.dataset.entryId === entryIdOf(snap, 'Wendy Ratcliffe'));
    T.turnsHoverOver({ pointerType: 'mouse', target: wendy });
    assert.deepEqual(marked(live.board, 'is-hover'), [wendy.dataset.hk], 'the lift, with no redraw');
    mock.timers.tick(WAIT);
    assert.equal(marked(live.board, 'is-spot').length, 3, 'the party on the board');
    assert.ok(marked(live.side, 'is-spot').length >= 2, 'the party in the sidebar');
    assert.ok(panel.contains('turns-spot'));
    const s = paint();
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), marked(live.board, 'is-hover'), 'redraw agrees: lift');
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-spot')).map(a => a['data-hk']), marked(live.board, 'is-spot'), 'redraw agrees: board');
    assert.deepEqual(s.cards.filter(a => hasCls(a, 'is-spot')).map(a => a['data-hk']), marked(live.side, 'is-spot'), 'redraw agrees: sidebar');
    T.turnsHoverOver({ pointerType: 'mouse', target: NOT_A_CARD });
    assert.deepEqual(marked(live.board, 'is-hover'), []);
    mock.timers.tick(GRACE);
    assert.deepEqual([...marked(live.board, 'is-spot'), ...marked(live.side, 'is-spot')], []);
    assert.ok(!panel.contains('turns-spot'));
  } finally { mock.timers.reset(); teardown(); }
});

test('A → another group → back to A before it shows: the other group never takes over', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let s = paint();
    const wendy = slotOf(s, snap, 'Wendy Ratcliffe');
    const emily = slotOf(s, snap, 'Emily Torres');
    over(wendy); mock.timers.tick(WAIT);
    over(emily); mock.timers.tick(WAIT - 50); over(wendy); mock.timers.tick(500); s = paint();
    assert.ok(s.panel.contains('turns-spot') && !s.panel.contains('turns-spot-customer'), 'still the party');
    assert.ok(spotted(s.board).every(a => a['data-group'] === 'p:grp-A'));
  } finally { mock.timers.reset(); teardown(); }
});

test('sliding to another card of the same group before the focus shows does not restart the wait', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const s = paint();
    over(slotOf(s, snap, 'Wendy Ratcliffe')); mock.timers.tick(100);
    over(slotOf(s, snap, 'Wendy Jr')); mock.timers.tick(WAIT - 100);
    assert.ok(paint().panel.contains('turns-spot'), '0.15 s after the FIRST card, not after the second');
  } finally { mock.timers.reset(); teardown(); }
});

test('a focus due after the Turns panel was switched away never shows (everything resets)', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    over(slotOf(paint(), snap, 'Wendy Ratcliffe'));
    dom.el('panel-turns').classList.remove('active');
    mock.timers.tick(WAIT);
    dom.el('panel-turns').classList.add('active');
    const s = paint();
    assert.ok(!s.panel.contains('turns-spot') && !s.board.some(a => hasCls(a, 'is-hover') || hasCls(a, 'is-spot')));
  } finally { mock.timers.reset(); teardown(); }
});

test('a pointerout onto another element changes nothing by itself — the pointerover that follows decides', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const s0 = paint();
    const wendy = slotOf(s0, snap, 'Wendy Ratcliffe');
    over(wendy); mock.timers.tick(WAIT);
    out(wendy, slotOf(s0, snap, 'Gus Lim')); mock.timers.tick(500);
    const s = paint();
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), [wendy['data-hk']]);
    assert.ok(s.panel.contains('turns-spot'));
  } finally { mock.timers.reset(); teardown(); }
});

test('a finger or pen touching the screen drops a hover the mouse left (iPad with a trackpad, touch laptop); a mouse click does not', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    over(slotOf(paint(), snap, 'Wendy Ratcliffe')); mock.timers.tick(WAIT);
    T.turnsHoverPointerDown({ pointerType: 'mouse' });
    let s = paint();
    assert.ok(s.panel.contains('turns-spot') && s.board.some(a => hasCls(a, 'is-hover')), 'owner: no clear on a click');
    T.turnsHoverPointerDown({ pointerType: 'touch' });
    s = paint();
    assert.ok(!s.panel.contains('turns-spot'), 'the focus is off at once');
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover') || hasCls(a, 'is-spot')));
    assert.ok(/document\.addEventListener\('pointerdown', turnsHoverPointerDown\)/.test(src));
  } finally { mock.timers.reset(); teardown(); }
});

test('the hover listens inside the three Turns hosts that really exist on the page', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const hosts = src.match(/const _TURNS_HOVER_HOSTS = \[([^\]]*)\]/)[1].match(/'([^']+)'/g).map(x => x.slice(1, -1));
  assert.deepEqual(hosts, ['turns-tech-grid', 'turns-waiting-list', 'turns-active-list']);
  for (const id of hosts) assert.ok(html.includes(`id="${id}"`), id);
  assert.ok(src.includes("const _TURNS_HOVER_SEL = _TURNS_HOVER_HOSTS.map(id => `#${id} [data-hk]`).join(', ');"), 'one selector per host, on the hover key');
});

test('while a card is being dragged the hover does nothing', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    dom.el('panel-turns').classList.add('turns-dragging');
    over(slotOf(paint(), snap, 'Wendy Ratcliffe')); mock.timers.tick(500);
    const s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover') || hasCls(a, 'is-spot')) && !s.panel.contains('turns-spot'));
  } finally { mock.timers.reset(); teardown(); }
});

test('a past day: no hover hooks on the board', () => {
  const snap = buildFixtureA();
  const day = new Date(); day.setDate(day.getDate() - 1); day.setHours(12, 0, 0, 0);
  const recs = snap.state.queue.filter(e => e.status === 'paid').map(e => ({ ...e, checkinTime: day.toISOString(), groupId: 'grp-P' }));
  setup(snap);
  const prev = window.buildCombinedRecords;
  window.buildCombinedRecords = () => recs;
  try {
    const pad = n => String(n).padStart(2, '0');
    T.loadTurnsHistory(`${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`);
    const grid = dom.el('turns-tech-grid').innerHTML;
    for (const banned of ['data-hk', 'data-group', 'is-hover', 'is-spot']) assert.ok(!grid.includes(banned), banned);
  } finally { window.buildCombinedRecords = prev; T.clearTurnsHistory(); teardown(); }
});

test('a past day turns the panel gate off — no focus left over from today', () => {
  const snap = setup();
  const prev = window.buildCombinedRecords;
  window.buildCombinedRecords = () => [];
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    over(cardOf(paint(), snap, 'Pat Lo')); mock.timers.tick(WAIT);
    const panel = dom.el('panel-turns').classList;
    assert.ok(panel.contains('turns-spot') && panel.contains('turns-spot-customer'), 'today: on');
    const day = new Date(); day.setDate(day.getDate() - 1);
    const pad = n => String(n).padStart(2, '0');
    T.loadTurnsHistory(`${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`);
    assert.ok(!panel.contains('turns-spot') && !panel.contains('turns-spot-customer'), 'the past day: off');
  } finally { mock.timers.reset(); window.buildCombinedRecords = prev; T.clearTurnsHistory(); teardown(); }
});

test('drag engine: picking a card up switches the hover off, every way a drag ends switches it back on', () => {
  const start = src.slice(src.indexOf('function startDrag('), src.indexOf('function endDrag('));
  assert.ok(/lastPt = \{ x: rect\.left[^\n]*\n[\s\S]*_turnsHoverDragStart\(\)/.test(start), 'startDrag → _turnsHoverDragStart(), after the pinned lastPt line');
  const end = src.slice(src.indexOf('function endDrag('), src.indexOf("document.addEventListener('pointerdown'", src.indexOf('function endDrag(')));
  assert.ok(/function endDrag\(e\) \{\s*_turnsHoverDragEnd\(\);/.test(end), 'endDrag switches it back first, before any early return');
  const cancelAt = src.indexOf("document.addEventListener('pointercancel', function() {");
  assert.ok(src.slice(cancelAt, src.indexOf('});', cancelAt)).includes('_turnsHoverDragEnd()'), 'a cancelled pointer ends it too');
  assert.ok(/document\.addEventListener\('pointerover', turnsHoverOver\)/.test(src) && /document\.addEventListener\('pointerout', turnsHoverOut\)/.test(src));
});

// ── CSS ──
const hoverBlock = () => { const i = css.indexOf('/* ── Turns card hover'); assert.ok(i > 0, 'hover CSS block exists'); const j = css.indexOf('/* ── end of Turns card hover', i); assert.ok(j > i, 'block end marker'); return css.slice(i, j); };

test('CSS: lift + focus live inside @media (hover: hover), scoped to the Turns panel, keyed on the JS classes', () => {
  const b = hoverBlock();
  assert.ok(/@media \(hover: hover\) \{/.test(b));
  const rules = b.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g).filter(r => !/^\s*@media/.test(r));
  for (const r of rules) {
    const sel = r.slice(0, r.indexOf('{'));
    assert.ok(sel.split(',').every(s => s.trim().startsWith('#panel-turns')), 'scoped: ' + sel.trim());
    assert.ok(!/:hover/.test(sel), 'no :hover (it sticks after a tap on a touch laptop): ' + sel.trim());
  }
  assert.ok(/#panel-turns:not\(\.turns-dragging\) \.turns-filled-slot\.is-hover > \.turns-card/.test(b), 'the lift is off while dragging');
  assert.ok(/translate: 0 -2px/.test(b) && /scale: 1\.02/.test(b), 'individual translate / scale properties');
  assert.ok(!/transform\s*:/.test(b), 'never transform: (it would fight Tailwind active:scale-95)');
  for (const r of rules) if (/transition\s*:/.test(r)) assert.ok(!/\.turns-card\b|\.turns-side-card\b/.test(r.slice(0, r.indexOf('{'))), 'no new transition list on the cards (their transition-all already animates): ' + r.trim());
  assert.ok(/opacity: \.4/.test(b), 'Gemini\'s 40 % fade');
});

test('CSS: the movement (lift + zoom) lives only in a no-preference block, so "reduce motion" switches it off', () => {
  const b = hoverBlock().replace(/\/\*[\s\S]*?\*\//g, '');
  const at = b.indexOf('@media (hover: hover) and (prefers-reduced-motion: no-preference) {');
  assert.ok(at > 0, 'a no-preference block');
  assert.ok(!/translate:|scale:/.test(b.slice(0, at)), 'no movement outside it');
  assert.ok(/translate: 0 -2px/.test(b.slice(at)) && /scale: 1\.02/.test(b.slice(at)));
  assert.ok(!/prefers-reduced-motion: reduce/.test(b), 'nothing left to override (an override lost on specificity before)');
});

const ruleWith = needle => { const b = hoverBlock().replace(/\/\*[\s\S]*?\*\//g, ''); const i = b.indexOf(needle); assert.ok(i > 0, needle); return b.slice(b.lastIndexOf('}', i) + 1, b.indexOf('}', i) + 1); };

test('CSS: in a board focus the card under the pointer is never faded, and the lane\'s note cards fade with the rest', () => {
  assert.match(ruleWith('#panel-turns.turns-spot .turns-filled-slot:not(.is-spot):not(.is-hover) > .turns-card'), /opacity: \.4/);
  for (const note of ['.turns-appt-card', '.turns-skip-card']) {
    assert.match(ruleWith(`#panel-turns.turns-spot .turns-slot-row ${note}`), /opacity: \.4/, note);
    assert.match(ruleWith(`#panel-turns .turns-slot-row ${note}`), /transition: opacity/, note + ' eases like the customer cards');
  }
});

test('CSS: one gate (turns-spot); a customer\'s board cards and every sidebar match are outlined — in the theme colour when the customer has none', () => {
  const b = hoverBlock();
  assert.ok(!/turns-spot-board|turns-spot-side|turns-spot-link/.test(b), 'the v6.40 gates are gone');
  const ring = /outline: 2px solid var\(--spot-c, var\(--primary\)\)/;
  assert.match(ruleWith('#panel-turns.turns-spot .turns-side-card.is-spot'), ring);
  assert.match(ruleWith('#panel-turns.turns-spot.turns-spot-customer .turns-filled-slot.is-spot > .turns-card'), ring);
  assert.match(ruleWith('#panel-turns.turns-spot .turns-filled-slot.is-spot > .turns-card { scale'), /scale: 1\.02/);
  assert.ok(!/is-spot:not\(\.is-hover\)/.test(b), 'nothing leaves the card under the pointer out of the highlight');
});

test('CSS: a lifted sidebar card keeps the strip it rose from (no flicker when the pointer rests at its bottom edge)', () => {
  const r = ruleWith('.turns-side-card.is-hover::after');
  assert.ok(/content: ''/.test(r) && /position: absolute/.test(r) && /top: 100%/.test(r) && /height: 3px/.test(r), r);
  assert.ok(hoverBlock().indexOf('.turns-side-card.is-hover::after') > hoverBlock().indexOf('prefers-reduced-motion: no-preference'), 'only where the card moves');
});

test('CSS: the lanes get room for the lift without moving anything (the top padding is cancelled by an equal margin)', () => {
  const m = hoverBlock().match(/#panel-turns \.turns-slot-row \{ padding-top: (\d+)px; margin-top: -(\d+)px; \}/);
  assert.ok(m, 'slot-row padding/margin pair');
  assert.equal(m[1], m[2], 'net zero: the rows keep their height');
  assert.ok(Number(m[1]) >= 4, 'room for a 2 px lift + zoom + outline');
});
