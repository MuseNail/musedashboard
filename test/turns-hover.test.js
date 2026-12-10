// Turns card hover (v6.40 — docs/turns-overhaul/HOVER-PLAN.md): every customer card lifts under a mouse, and resting on a
// party / linked-services card spotlights the rest of that group (other board cards fade, matching ones zoom + outline,
// matching sidebar cards get the outline). Mouse only; no board hooks and no spotlight on a past day; never while
// dragging; it stays as long as the pointer rests on the card (owner, 2026-12-10). The fake DOM proves the MARKUP and the state machine; how it looks,
// clips and feels is checked in the preview.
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

// One rendered surface: every board slot / sidebar card as { cls, attrs } parsed from the generated markup.
const attrsOf = tag => Object.fromEntries([...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(m => [m[1], m[2]]));
const boardSlots = html => [...html.matchAll(/<div class="[^"]*turns-filled-slot"[^>]*>/g)].map(m => attrsOf(m[0]));
const sideCards = html => [...html.matchAll(/<div class="turns-side-card[^"]*"[^>]*>/g)].map(m => attrsOf(m[0]));
const hasCls = (a, c) => (' ' + a.class + ' ').includes(' ' + c + ' ');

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
const elFor = a => ({ dataset: { hk: a['data-hk'], party: a['data-party'], link: a['data-link'], techId: a['data-tech-id'], entryId: a['data-entry-id'] }, closest() { return this; } });
const over = (a, pointerType = 'mouse') => T.turnsHoverOver({ pointerType, target: elFor(a) });
const out = (a, onto = null, pointerType = 'mouse') => T.turnsHoverOut({ pointerType, target: elFor(a), relatedTarget: onto ? elFor(onto) : null });
const NOT_A_CARD = { closest: () => null };
const entryIdOf = (snap, name) => String(snap.state.queue.find(e => e.name === name).id);
const slotOf = (s, snap, name) => s.board.find(a => a['data-entry-id'] === entryIdOf(snap, name));

// ── pure rules ──
test('turnsSpotFor: party first, else linked services, else nothing', () => {
  assert.deepEqual(T.turnsSpotFor({ party: 'grp-1', link: 'e1' }), { kind: 'party', id: 'grp-1' });
  assert.deepEqual(T.turnsSpotFor({ link: 'e1' }), { kind: 'link', id: 'e1' });
  assert.equal(T.turnsSpotFor({}), null);
});

test('turnsSpotMatches compares the group, never builds a selector', () => {
  assert.ok(T.turnsSpotMatches({ kind: 'party', id: 'g' }, { party: 'g' }));
  assert.ok(!T.turnsSpotMatches({ kind: 'party', id: 'g' }, { link: 'g' }), 'a party spot never matches a link value');
  assert.ok(T.turnsSpotMatches({ kind: 'link', id: 'e"]x' }, { link: 'e"]x' }), 'odd characters are just compared');
  assert.ok(!T.turnsSpotMatches(null, { party: 'g' }));
});

test('turnsHoverFlags: a match is "worth showing" in ANOTHER lane (board) / on another card — from the board, another customer (sidebar)', () => {
  const spot = { kind: 'party', id: 'g', src: 'board', lane: 't1', hk: 'b:1', entry: 'E1' };
  assert.deepEqual(T.turnsHoverFlags({ hk: 'b:1', party: 'g', lane: 't1' }, 'b:1', spot), { hover: true, spot: true, useful: false });
  assert.equal(T.turnsHoverFlags({ hk: 'b:2', party: 'g', lane: 't1' }, 'b:1', spot).useful, false, 'same lane: the outline already shows it');
  assert.equal(T.turnsHoverFlags({ hk: 'b:3', party: 'g', lane: 't2' }, 'b:1', spot).useful, true);
  assert.equal(T.turnsHoverFlags({ hk: 's:waiting:9', party: 'g', entry: '9' }, 'b:1', spot).useful, true, 'a sidebar member of the party');
  assert.equal(T.turnsHoverFlags({ hk: 's:waiting:E1', party: 'g', entry: 'E1' }, 'b:1', spot).useful, false, 'the hovered customer\'s own sidebar card shows nothing new');
  const side = { kind: 'party', id: 'g', src: 'side', lane: null, hk: 's:done:5', entry: '5' };
  assert.equal(T.turnsHoverFlags({ hk: 'b:3', party: 'g', lane: 't2' }, 's:done:5', side).useful, true, 'from the sidebar any board match counts');
  assert.equal(T.turnsHoverFlags({ hk: 's:done:5', party: 'g', entry: '5' }, 's:done:5', side).useful, false, 'the hovered sidebar card itself does not');
  assert.equal(T.turnsHoverFlags({ hk: 's:waiting:9', party: 'g', entry: '9' }, 's:done:5', side).useful, true, 'another sidebar card of the party does');
  assert.equal(T.turnsHoverFlags({ hk: 'b:4', lane: 't2' }, 'b:1', spot).spot, false);
});

// ── markup ──
test('board slots carry a unique hover key, plus their party / link group — and keep the frozen drag contract', () => {
  const snap = setup();
  try {
    const s = paint();
    assert.ok(s.board.length >= 15);
    const keys = s.board.map(a => a['data-hk']);
    assert.ok(keys.every(k => k && k.startsWith('b:')), 'every filled slot has a board hover key');
    assert.equal(new Set(keys).size, keys.length, 'hover keys are unique');
    for (const name of ['Wendy Ratcliffe', "Wendy's Daughter", 'Wendy Jr']) assert.equal(slotOf(s, snap, name)['data-party'], 'grp-A', name);
    const emily = s.board.filter(a => a['data-entry-id'] === entryIdOf(snap, 'Emily Torres'));
    assert.equal(emily.length, 2);
    assert.ok(emily.every(a => a['data-link'] === entryIdOf(snap, 'Emily Torres') && !a['data-party']));
    assert.equal(emily[0].style, emily[1].style, 'both halves share one outline colour');
    assert.equal(emily[0].style, `--spot-c:${T.turnsSplitColors(snap.state.queue).get(String(entryIdOf(snap, 'Emily Torres')))}`);
    const plain = slotOf(s, snap, 'Gus Lim');
    assert.ok(!plain['data-party'] && !plain['data-link'] && !plain.style, 'a lone customer carries no group');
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
    const jr = s.cards.find(a => a['data-entry-id'] === entryIdOf(snap, 'Wendy Jr'));
    assert.equal(jr['data-party'], 'grp-A');
    assert.equal(jr.style, '--spot-c:#0f766e', 'a party card rings in its party colour');
    assert.ok(/e\.groupId \? \(e\.groupColor \|\| '#e8a230'\) : splitTags\.get\(String\(e\.id\)\), sideSeen/.test(src), 'no party colour: the sidebar falls back to the board\'s party-outline amber');
    const emily = s.cards.find(a => a['data-entry-id'] === entryIdOf(snap, 'Emily Torres'));
    assert.equal(emily['data-link'], String(entryIdOf(snap, 'Emily Torres')), 'the link colour reaches the sidebar too');
  } finally { teardown(); }
});

test('turnsSplitColors is the board\'s link-chip colour source (one colour per linked customer)', () => {
  const snap = buildFixtureA();
  const tags = T.turnsSplitColors(snap.state.queue);
  assert.deepEqual([...tags.keys()], [String(entryIdOf(snap, 'Emily Torres'))]);
  assert.ok(/splitTags = turnsSplitColors\(q\(\)\)/.test(src), 'the grid uses the shared helper');
});

// ── state machine (mouse only) ──
test('a finger or pen never lifts or spotlights anything', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const wendy = slotOf(paint(), snap, 'Wendy Ratcliffe');
    over(wendy, 'touch'); over(wendy, 'pen'); mock.timers.tick(1000);
    const s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover') || hasCls(a, 'is-spot')));
    assert.ok(!s.panel.contains('turns-spot-board'));
  } finally { mock.timers.reset(); teardown(); }
});

test('mouse: the lift is immediate; the party spotlight waits for the pointer to rest (180 ms)', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const wendy = slotOf(paint(), snap, 'Wendy Ratcliffe');
    over(wendy);
    let s = paint();
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), [wendy['data-hk']], 'exactly the hovered card lifts');
    assert.ok(!s.board.some(a => hasCls(a, 'is-spot')) && !s.panel.contains('turns-spot-board'), 'no spotlight yet');
    mock.timers.tick(179); s = paint();
    assert.ok(!s.panel.contains('turns-spot-board'));
    mock.timers.tick(1); s = paint();
    assert.equal(s.board.filter(a => hasCls(a, 'is-spot')).length, 3, 'the whole party is spotlit');
    assert.ok(s.board.filter(a => hasCls(a, 'is-spot')).every(a => a['data-party'] === 'grp-A'));
    assert.ok(s.panel.contains('turns-spot-board'), 'other board cards fade');
    assert.ok(!s.panel.contains('turns-spot-link'), 'party cards keep their own party outline');
    assert.ok(s.cards.filter(a => hasCls(a, 'is-spot')).length >= 2, 'party members in the sidebar match too');
    assert.ok(s.panel.contains('turns-spot-side'));
  } finally { mock.timers.reset(); teardown(); }
});

test('the spotlight never clears itself while the pointer rests on the card (owner: "if the mouse is on the card, i want that highlighted")', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    over(slotOf(paint(), snap, 'Wendy Ratcliffe')); mock.timers.tick(180);
    mock.timers.tick(10 * 60 * 1000);
    const s = paint();
    assert.ok(s.panel.contains('turns-spot-board') && s.board.some(a => hasCls(a, 'is-hover')));
  } finally { mock.timers.reset(); teardown(); }
});

test('leaving the card: the lift drops at once, the spotlight 120 ms later — unless the pointer comes back', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const wendy = slotOf(paint(), snap, 'Wendy Ratcliffe');
    over(wendy); mock.timers.tick(180);
    out(wendy);
    let s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover')), 'lift gone');
    assert.ok(s.panel.contains('turns-spot-board'), 'spotlight holds for a moment');
    over(wendy); mock.timers.tick(500); s = paint();
    assert.ok(s.panel.contains('turns-spot-board'), 'coming back cancels the clear');
    out(wendy); mock.timers.tick(120); s = paint();
    assert.ok(!s.panel.contains('turns-spot-board') && !s.board.some(a => hasCls(a, 'is-spot')), 'cleared');
  } finally { mock.timers.reset(); teardown(); }
});

test('onto another group: the old spotlight stays until the pointer rests on the new one (no flash back to full strength, no hopping)', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let s = paint();
    const wendy = slotOf(s, snap, 'Wendy Ratcliffe');
    const emily = s.board.find(a => a['data-entry-id'] === entryIdOf(snap, 'Emily Torres'));
    over(wendy); mock.timers.tick(180);
    out(wendy, emily); over(emily);
    s = paint();
    assert.ok(s.panel.contains('turns-spot-board') && !s.panel.contains('turns-spot-link'), 'the party spotlight is still up…');
    assert.ok(s.board.filter(a => hasCls(a, 'is-spot')).every(a => a['data-party'] === 'grp-A'));
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), [emily['data-hk']], '…while the new card already lifts');
    mock.timers.tick(179); s = paint();
    assert.ok(!s.panel.contains('turns-spot-link'));
    mock.timers.tick(1); s = paint();
    assert.ok(s.panel.contains('turns-spot-link') && s.panel.contains('turns-spot-board'), 'then the link spotlight takes over');
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-spot')).map(a => a['data-entry-id']), [emily['data-entry-id'], emily['data-entry-id']]);
    const gus = slotOf(s, snap, 'Gus Lim');
    out(emily, gus); over(gus);
    s = paint();
    assert.ok(s.panel.contains('turns-spot-board'), 'onto a plain card: a short grace first');
    mock.timers.tick(120); s = paint();
    assert.ok(!s.panel.contains('turns-spot-board') && !s.panel.contains('turns-spot-link'));
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), [gus['data-hk']], 'the plain card still lifts');
  } finally { mock.timers.reset(); teardown(); }
});

test('nothing new to show ⇒ lift only: a split kept in ONE lane (her own sidebar card included), or a sidebar party with nobody on the board', () => {
  const snap = buildFixtureA();
  const emily = snap.state.queue.find(e => e.name === 'Emily Torres');
  emily.assignments.forEach(a => { a.techId = 't-lyn'; });
  snap.state.queue.find(e => e.name === 'Sophia R.').groupId = 'grp-S';
  snap.state.queue.find(e => e.name === 'Maya Lin').groupId = 'grp-S';
  setup(snap);
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let s = paint();
    over(s.board.find(a => a['data-entry-id'] === String(emily.id))); mock.timers.tick(180); s = paint();
    assert.ok(!s.panel.contains('turns-spot-board'), 'both halves sit in Lyn\'s lane already — no fade');
    assert.ok(!s.panel.contains('turns-spot-side'), 'her own Waiting card shows nothing new — no sidebar outline either');
    T.turnsHoverReset();
    const sophia = s.cards.find(a => a['data-entry-id'] === entryIdOf(snap, 'Sophia R.'));
    over(sophia); mock.timers.tick(180); s = paint();
    assert.ok(!s.panel.contains('turns-spot-board'), 'never fade the board with nothing outlined on it');
    assert.ok(s.panel.contains('turns-spot-side'), 'the other waiting party member is outlined in the sidebar');
  } finally { mock.timers.reset(); teardown(); }
});

test('a redraw keeps the lift + spotlight on the same card; a vanished card clears both', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const wendy = slotOf(paint(), snap, 'Wendy Ratcliffe');
    over(wendy); mock.timers.tick(180);
    let s = paint(); s = paint();
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), [wendy['data-hk']], 'still the same card after two redraws');
    assert.ok(s.panel.contains('turns-spot-board'));
    const next = structuredClone(snap); next.state.queue = next.state.queue.filter(e => e.name !== 'Wendy Ratcliffe');
    hydrate(next); s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover')), 'the hovered card is gone: nothing stays lifted');
    assert.ok(!s.panel.contains('turns-spot-board') && !s.panel.contains('turns-spot-side'), '…and the spotlight is off (left-over is-spot marks are inert without the gate; a browser strips them at once)');
    s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-spot')) && !s.cards.some(a => hasCls(a, 'is-spot')), 'the next redraw carries no marks at all');
  } finally { mock.timers.reset(); teardown(); }
});

test('landing on anything that is not a card ends the hover — also after a redraw under a resting pointer, whose pointerout never arrives', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    over(slotOf(paint(), snap, 'Wendy Ratcliffe')); mock.timers.tick(180);
    paint();   // the 1-minute tick: the card under the pointer is a new element now
    T.turnsHoverOver({ pointerType: 'mouse', target: NOT_A_CARD });
    let s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover')), 'the lift drops at once');
    assert.ok(s.panel.contains('turns-spot-board'), 'the usual short grace for the spotlight');
    mock.timers.tick(120); s = paint();
    assert.ok(!s.panel.contains('turns-spot-board') && !s.panel.contains('turns-spot-side'), 'not stuck');
    over(slotOf(s, snap, 'Wendy Ratcliffe')); mock.timers.tick(180);
    T.turnsHoverOut({ pointerType: 'mouse', target: NOT_A_CARD, relatedTarget: null });   // straight out of the window
    mock.timers.tick(120); s = paint();
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover')) && !s.panel.contains('turns-spot-board'), 'leaving the window ends it from anywhere');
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
    mock.timers.tick(180);
    assert.equal(marked(live.board, 'is-spot').length, 3, 'the party on the board');
    assert.ok(marked(live.side, 'is-spot').length >= 2, 'the party in the sidebar');
    assert.ok(panel.contains('turns-spot-board') && panel.contains('turns-spot-side'));
    const s = paint();
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), marked(live.board, 'is-hover'), 'redraw agrees: lift');
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-spot')).map(a => a['data-hk']), marked(live.board, 'is-spot'), 'redraw agrees: board');
    assert.deepEqual(s.cards.filter(a => hasCls(a, 'is-spot')).map(a => a['data-hk']), marked(live.side, 'is-spot'), 'redraw agrees: sidebar');
    T.turnsHoverOver({ pointerType: 'mouse', target: NOT_A_CARD });
    assert.deepEqual(marked(live.board, 'is-hover'), []);
    mock.timers.tick(120);
    assert.deepEqual([...marked(live.board, 'is-spot'), ...marked(live.side, 'is-spot')], []);
    assert.ok(!panel.contains('turns-spot-board') && !panel.contains('turns-spot-side'));
  } finally { mock.timers.reset(); teardown(); }
});

test('A → another group → back to A before it shows: the other group never takes over', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    let s = paint();
    const wendy = slotOf(s, snap, 'Wendy Ratcliffe');
    const emily = s.board.find(a => a['data-entry-id'] === entryIdOf(snap, 'Emily Torres'));
    over(wendy); mock.timers.tick(180);
    over(emily); mock.timers.tick(100); over(wendy); mock.timers.tick(500); s = paint();
    assert.ok(s.panel.contains('turns-spot-board') && !s.panel.contains('turns-spot-link'), 'still the party');
    assert.ok(s.board.filter(a => hasCls(a, 'is-spot')).every(a => a['data-party'] === 'grp-A'));
  } finally { mock.timers.reset(); teardown(); }
});

test('sliding to another card of the same group before the spotlight shows does not restart the wait', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const s = paint();
    over(slotOf(s, snap, 'Wendy Ratcliffe')); mock.timers.tick(100);
    over(slotOf(s, snap, 'Wendy Jr')); mock.timers.tick(80);
    assert.ok(paint().panel.contains('turns-spot-board'), '180 ms after the FIRST card, not 180 ms after the second');
  } finally { mock.timers.reset(); teardown(); }
});

test('a spotlight due after the Turns panel was switched away never shows (everything resets)', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    over(slotOf(paint(), snap, 'Wendy Ratcliffe'));
    dom.el('panel-turns').classList.remove('active');
    mock.timers.tick(180);
    dom.el('panel-turns').classList.add('active');
    const s = paint();
    assert.ok(!s.panel.contains('turns-spot-board') && !s.board.some(a => hasCls(a, 'is-hover') || hasCls(a, 'is-spot')));
  } finally { mock.timers.reset(); teardown(); }
});

test('a pointerout onto another element changes nothing by itself — the pointerover that follows decides', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const s0 = paint();
    const wendy = slotOf(s0, snap, 'Wendy Ratcliffe');
    over(wendy); mock.timers.tick(180);
    out(wendy, slotOf(s0, snap, 'Gus Lim')); mock.timers.tick(500);
    const s = paint();
    assert.deepEqual(s.board.filter(a => hasCls(a, 'is-hover')).map(a => a['data-hk']), [wendy['data-hk']]);
    assert.ok(s.panel.contains('turns-spot-board'));
  } finally { mock.timers.reset(); teardown(); }
});

test('a finger or pen touching the screen drops a hover the mouse left (iPad with a trackpad, touch laptop); a mouse click does not', () => {
  const snap = setup();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    over(slotOf(paint(), snap, 'Wendy Ratcliffe')); mock.timers.tick(180);
    T.turnsHoverPointerDown({ pointerType: 'mouse' });
    let s = paint();
    assert.ok(s.panel.contains('turns-spot-board') && s.board.some(a => hasCls(a, 'is-hover')), 'owner: no clear on a click');
    T.turnsHoverPointerDown({ pointerType: 'touch' });
    s = paint();
    assert.ok(!s.panel.contains('turns-spot-board') && !s.panel.contains('turns-spot-side'), 'the spotlight is off at once');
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
    assert.ok(!s.board.some(a => hasCls(a, 'is-hover') || hasCls(a, 'is-spot')) && !s.panel.contains('turns-spot-board'));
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
    for (const banned of ['data-hk', 'data-party', 'data-link', 'is-hover', 'is-spot']) assert.ok(!grid.includes(banned), banned);
  } finally { window.buildCombinedRecords = prev; T.clearTurnsHistory(); teardown(); }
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

test('CSS: lift + spotlight live inside @media (hover: hover), scoped to the Turns panel, keyed on the JS classes', () => {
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

test('CSS: in a board spotlight the card under the pointer is never faded, and the lane\'s note cards fade with the rest', () => {
  assert.match(ruleWith('.turns-filled-slot:not(.is-spot):not(.is-hover) > .turns-card'), /opacity: \.4/);
  for (const note of ['.turns-appt-card', '.turns-skip-card']) {
    assert.match(ruleWith(`#panel-turns.turns-spot-board .turns-slot-row ${note}`), /opacity: \.4/, note);
    assert.match(ruleWith(`#panel-turns .turns-slot-row ${note}`), /transition: opacity/, note + ' eases like the customer cards');
  }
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
