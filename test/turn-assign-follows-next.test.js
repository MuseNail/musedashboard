// The Waiting card's "Assign to <tech>" button follows the board's "Next" badge for REGULAR services
// (docs/superpowers/specs/2026-12-10-assign-follows-next-plan.md). Reverses the v4.91 "reserve wax-capable
// techs" rule for regular work. What still (deliberately) differs from the badge: a ★ preferred tech,
// a tech who can't do the service, and wax / add-on services (fewest turns → fewest add-ons, v5.81).
// Run: node --test-force-exit --test test/turn-assign-follows-next.test.js
import './setup-globals.js';
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { hydrate, getState } from '../js/app/store.js';
import * as T from '../js/app/features/turns.js';
import { installFakeDom } from './fake-dom.js';

const SERVICES = [
  { id: 'pedi', label: 'Pedi', baseCost: 40 }, { id: 'mani', label: 'Mani', baseCost: 30 },
  { id: 'fill', label: 'Fill', baseCost: 45 }, { id: 'wax', label: 'Wax', abbr: 'W', baseCost: 10 },
  { id: 'pedicure', label: 'Pedicure', baseCost: 40 }, { id: 'manicure', label: 'Manicure', baseCost: 30 }, { id: 'fullset', label: 'Full Set', baseCost: 80 },
];
const tech = (id, services, name) => ({ id, name: name || id, photo: null, ...(services ? { services } : {}) });
const iso = () => new Date().toISOString();
const waiting = (id, services, phone = '') => ({ id, name: 'Cust ' + id, phone, checkinTime: iso(), statusSince: Date.now(), status: 'waiting', services, assignments: [] });
const done = (id, techId, cost, serviceId = 'pedi') => ({ id, name: 'Done ' + id, phone: '', checkinTime: iso(), status: 'paid', services: [serviceId],
  assignments: [{ techId, serviceId, cost, status: 'paid', assignedAt: Date.now() }] });
const holding = (id, techId) => ({ id, name: 'Hold ' + id, phone: '', checkinTime: iso(), statusSince: Date.now(), status: 'waiting', services: ['mani'],
  assignments: [{ techId, serviceId: 'mani', status: 'waiting', assignedAt: Date.now() }] });
const working = (id, techId) => ({ id, name: 'Work ' + id, phone: '', checkinTime: iso(), statusSince: Date.now(), status: 'inservice', services: ['mani'],
  assignments: [{ techId, serviceId: 'mani', status: 'inservice', cost: 0, assignedAt: Date.now() }] });

function board({ techs, queue = [], customers = [], cfg = {} }) {
  hydrate({ state: { config: { staff: techs, services: SERVICES, inactive_staff: [], turns_order: techs.map(t => t.id), turns_off: [], turns_break: [],
    turns_skips: [], bonus_services: ['wax'], half_services: [], ...cfg }, queue, customers } });
}
const ids = e => Object.fromEntries(Object.entries(T.suggestTechsForEntry(e)).map(([k, v]) => [k, v.techId]));
const renderedNext = () => {
  const dom = installFakeDom(['turns-tech-grid', 'turns-date-btn-val', 'panel-turns']);
  try { T.renderTurnsTechGrid(); return (dom.el('turns-tech-grid').innerHTML.match(/turns-tech-row turns-next-row[^"]*" data-tech-row="([^"]+)"/) || [])[1] || null; }
  finally { dom.restore(); }
};
const renderedButtons = () => {
  const dom = installFakeDom(['turns-waiting-list', 'turns-active-list', 'turns-billed-bar', 'panel-turns']);
  try { T.renderTurnsQueue(); return [...dom.el('turns-waiting-list').innerHTML.matchAll(/<button[^>]*acceptSuggestion\([^)]*\)[^>]*>[\s\S]*?<\/button>/g)].map(m => m[0]); }
  finally { dom.restore(); }
};
const text = html => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

// ── the owner's screenshot (2026-12-10) ───────────────────────────────────────
// 11 techs, all at 0 turns. The five with a "W0" counter are wax-capable (restricted menu that includes wax).
const NAMES = ['annie', 'cindy', 'emily', 'kat', 'lee', 'lyn', 'mary', 'rosa', 'sarah', 'thach', 'zoey'];
const WAXY = new Set(['annie', 'kat', 'rosa', 'sarah', 'zoey']);
const screenshotBoard = (extra = {}) => board({
  techs: NAMES.map(n => tech(n, WAXY.has(n) ? ['pedi', 'mani', 'fill', 'wax'] : ['pedi', 'mani'], n === 'sarah' ? 'Sarah H' : n[0].toUpperCase() + n.slice(1))),
  queue: [waiting('c1', ['pedi', 'mani']), waiting('c2', ['mani']), waiting('c3', ['fill'], '5551230003')],
  ...extra,
});

test('screenshot: the first waiting service goes to the Next technician (Annie), not past her to Cindy', () => {
  screenshotBoard();
  assert.equal(renderedNext(), 'annie', 'the badge is on Annie (0 turns, first row)');
  const q = getState().queue;
  assert.deepEqual(ids(q[0]), { pedi: 'annie', mani: 'cindy' }, 'service 1 → Next; service 2 → the next technician in rotation');
});

test('current behaviour (not a requirement): suggestions are per guest, so two waiting guests can both read the Next technician until one is tapped', () => {
  screenshotBoard();
  const q = getState().queue;
  assert.equal(ids(q[0]).pedi, 'annie');
  assert.equal(ids(q[1]).mani, 'annie');
});

test('with the stock service ids the most-preferred service goes to Next (manicure outranks pedicure), the other to the next technician', () => {
  board({ techs: ['annie', 'cindy', 'emily'].map(i => tech(i)), queue: [waiting('w', ['pedicure', 'manicure'])] });
  assert.deepEqual(ids({ id: 'w', services: ['pedicure', 'manicure'], assignments: [] }), { manicure: 'annie', pedicure: 'cindy' });
});

test('screenshot: the rendered buttons name Annie first', () => {
  screenshotBoard();
  const labels = renderedButtons().map(text);
  assert.ok(labels.length >= 3, 'three waiting cards have suggestions: ' + labels.join(' | '));
  assert.equal(labels[0], 'Assign to Annie');
});

// ── nextUpTechId is the one source for the badge ──────────────────────────────
test('nextUpTechId() equals the rendered "Next" row', () => {
  screenshotBoard();
  assert.equal(T.nextUpTechId(), 'annie');
  assert.equal(T.nextUpTechId(), renderedNext());
});

// ── the property: for a regular, single-service, non-★ customer the button IS the badge ──
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
test('property: regular service, single, no ★ → suggestion === Next badge whenever the Next tech can do it (300 random boards)', () => {
  const r = rng(20261210), pick = a => a[Math.floor(r() * a.length)];
  let withNext = 0, nextCannot = 0;
  for (let n = 0; n < 300; n++) {
    const techs = Array.from({ length: 6 }, (_, i) => tech('t' + i, r() < 0.45 ? undefined : pick([['pedi', 'mani'], ['pedi', 'mani', 'wax'], ['mani', 'wax'], ['pedi'], ['fill', 'wax']])));
    const queue = [waiting('w', ['pedi'])];
    const off = [], brk = [];
    techs.forEach((t, i) => {
      const roll = r();
      if (roll < 0.10) off.push(t.id); else if (roll < 0.20) brk.push(t.id);
      else if (roll < 0.30) queue.push(working('wk' + i, t.id));
      else if (roll < 0.45) queue.push(holding('h' + i, t.id));
      const turns = Math.floor(r() * 4);
      for (let k = 0; k < turns; k++) queue.push(done('p' + i + '_' + k, t.id, pick([8, 20, 25, 40, 80, 95])));
    });
    const skips = r() < 0.3 ? [{ techId: pick(techs).id, at: iso() }] : [];
    board({ techs, queue, cfg: { turns_off: off, turns_break: brk, turns_skips: skips } });
    const nextId = renderedNext();
    assert.equal(T.nextUpTechId(), nextId, `board ${n}: helper === rendered badge`);
    const sug = T.suggestTechsForEntry(queue[0]).pedi || null;
    if (!nextId) { assert.equal(sug, null, `board ${n}: nobody Next → nobody suggested`); continue; }
    withNext++;
    const nextTech = techs.find(t => t.id === nextId);
    const can = T._techDoesService(nextTech, 'pedi');
    if (can) assert.equal(sug && sug.techId, nextId, `board ${n}: Next tech ${nextId} can do it → the button names them (got ${sug && sug.techId})`);
    else { nextCannot++; if (sug) assert.ok(sug.techId !== nextId && T._techDoesService(techs.find(t => t.id === sug.techId), 'pedi'), `board ${n}: Next tech can't do it → someone else who can`); }
  }
  assert.ok(withNext > 100 && nextCannot > 5, `property exercised both branches (${withNext} boards with a Next, ${nextCannot} where Next lacked the skill)`);
});

test('nobody available (Off / on break / working) → no Next badge and no suggestion', () => {
  board({ techs: [tech('a'), tech('b'), tech('c')], queue: [working('k', 'c'), waiting('w', ['pedi'])], cfg: { turns_off: ['a'], turns_break: ['b'] } });
  assert.equal(renderedNext(), null);
  assert.equal(T.nextUpTechId(), null);
  assert.deepEqual(ids({ id: 'w', services: ['pedi'], assignments: [] }), {});
});

test('skills still gate: the Next technician lacks the service → the next eligible technician by turns', () => {
  board({ techs: [tech('a', ['mani']), tech('b', ['pedi', 'mani']), tech('c', ['pedi'])], queue: [waiting('w', ['pedi'])] });
  assert.equal(renderedNext(), 'a');
  assert.deepEqual(ids({ id: 'w', services: ['pedi'], assignments: [] }), { pedi: 'b' });
});

// ── bonus (wax / add-on) is unchanged: fewest turns → fewest bonus → order ───────
test('wax tie: Annie is Next but has 2 add-ons; the wax button names the tech with fewer add-ons', () => {
  board({
    techs: [tech('annie', ['pedi', 'wax']), tech('cindy', ['pedi', 'wax']), tech('kat', ['pedi', 'wax'])],
    queue: [done('x1', 'annie', 10, 'wax'), done('x2', 'annie', 10, 'wax'), waiting('w', ['wax'])],
  });
  assert.equal(renderedNext(), 'annie', 'add-ons never count as turns, so Annie is still Next');
  assert.deepEqual(ids({ id: 'w', services: ['wax'], assignments: [] }), { wax: 'cindy' }, 'wax: fewest turns → fewest add-ons → order');
});

test('mixed ticket [pedicure + wax]: wax is handed out first to the wax-capable tech with the fewest turns, pedicure to the next', () => {
  board({ techs: [tech('annie', ['pedi', 'wax']), tech('cindy', ['pedi', 'mani']), tech('kat', ['pedi', 'wax'])], queue: [waiting('w', ['pedi', 'wax'])] });
  assert.deepEqual(ids({ id: 'w', services: ['pedi', 'wax'], assignments: [] }), { wax: 'annie', pedi: 'cindy' });
});

test('one customer never gets the same technician twice', () => {
  board({ techs: ['a', 'b', 'c'].map(i => tech(i)), queue: [waiting('w', ['pedi', 'mani', 'fill'])] });
  const got = Object.values(ids({ id: 'w', services: ['pedi', 'mani', 'fill'], assignments: [] }));
  assert.equal(new Set(got).size, 3);
  assert.deepEqual([...got].sort(), ['a', 'b', 'c']);
});

// ── ★ preferred technician ────────────────────────────────────────────────────
const PH = '5551230001';
const star = (prefId, extra = {}) => ({ techs: extra.techs, queue: extra.queue, customers: [{ id: 'cu1', name: 'Cust', phone: PH, preferredTechId: prefId }], cfg: extra.cfg || {} });
const cust = (services) => ({ id: 'w', name: 'Cust w', phone: PH, checkinTime: iso(), statusSince: Date.now(), status: 'waiting', services, assignments: [] });

test('★ request: an eligible preferred technician is suggested for one service and flagged; the rest follow rotation', () => {
  const techs = NAMES.map(n => tech(n, ['pedi', 'mani', 'fill', 'wax']));
  board(star('sarah', { techs, queue: [cust(['pedi', 'mani'])] }));
  const e = cust(['pedi', 'mani']);
  const got = T.suggestTechsForEntry(e);
  const flagged = Object.entries(got).filter(([, v]) => v.preferred);
  assert.equal(flagged.length, 1, 'exactly one service carries the request');
  assert.equal(flagged[0][1].techId, 'sarah');
  const other = Object.entries(got).find(([, v]) => !v.preferred)[1];
  assert.equal(other.techId, 'annie', 'the other service goes to the Next technician');
});

test('★ request ignored (silently, no flag) when the preferred technician is off / on break / working / holding / can\'t do it / deactivated', () => {
  const base = () => NAMES.map(n => tech(n, ['pedi', 'mani']));
  const cases = {
    off: { techs: base(), queue: [cust(['pedi'])], cfg: { turns_off: ['sarah'] } },
    break: { techs: base(), queue: [cust(['pedi'])], cfg: { turns_break: ['sarah'] } },
    working: { techs: base(), queue: [cust(['pedi']), working('k', 'sarah')] },
    holding: { techs: base(), queue: [cust(['pedi']), holding('h', 'sarah')] },
    cant: { techs: NAMES.map(n => tech(n, n === 'sarah' ? ['mani'] : ['pedi', 'mani'])), queue: [cust(['pedi'])] },
    deactivated: { techs: base(), queue: [cust(['pedi'])], cfg: { inactive_staff: ['sarah'] } },
  };
  for (const [name, c] of Object.entries(cases)) {
    board(star('sarah', c));
    const e = c.queue[0], got = T.suggestTechsForEntry(e).pedi;
    assert.ok(got, name + ': still gets a suggestion');
    assert.notEqual(got.techId, 'sarah', name + ': not the preferred technician');
    assert.ok(!got.preferred, name + ': no ★ flag');
  }
});

test('★ request survives the "everyone is holding someone" fallback pool', () => {
  const techs = ['a', 'b', 'c'].map(i => tech(i));
  board(star('b', { techs, queue: [holding('h1', 'a'), holding('h2', 'b'), holding('h3', 'c'), cust(['pedi'])] }));
  const got = T.suggestTechsForEntry(cust(['pedi'])).pedi;
  assert.equal(got.techId, 'b');
  assert.equal(got.preferred, true);
});

test('current behaviour (not a requirement): a ★ wax-capable technician on [pedicure + wax] is handed the WAX; the pedicure follows rotation (W2-4 nudge rule, now visible)', () => {
  const techs = [tech('annie', ['pedi', 'wax']), tech('cindy', ['pedi']), tech('sarah', ['pedi', 'wax'])];
  board(star('sarah', { techs, queue: [cust(['pedi', 'wax'])] }));
  const got = T.suggestTechsForEntry(cust(['pedi', 'wax']));
  assert.equal(got.wax.techId, 'sarah'); assert.equal(got.wax.preferred, true);
  assert.equal(got.pedi.techId, 'annie'); assert.ok(!got.pedi.preferred);
});

// ── the button's label ────────────────────────────────────────────────────────
test('button: plain suggestion reads "Assign to <name>" with no star', () => {
  board({ techs: [tech('annie', undefined, 'Annie')], queue: [waiting('w', ['pedi'])] });
  const [b] = renderedButtons();
  assert.equal(text(b), 'Assign to Annie');
  assert.ok(!/★|aria-label|title=/.test(b));
});

test('button: ★ request shows a gold ★ BEFORE the name, a title, and a spoken label (iPad has no hover)', () => {
  board(star('sarah', { techs: [tech('annie'), tech('sarah', undefined, 'Sarah H')], queue: [cust(['pedi'])] }));
  const [b] = renderedButtons();
  assert.equal(text(b), 'Assign to ★ Sarah H');
  assert.ok(/title="Preferred technician"/.test(b));
  assert.ok(/aria-label="Assign to Sarah H, preferred technician"/.test(b));
  assert.ok(/<span class="turns-assign-star" aria-hidden="true">★<\/span>/.test(b), 'the glyph is decorative for screen readers (the aria-label carries the meaning)');
});

test('button: names are HTML-escaped in the text and the aria-label', () => {
  board(star('x', { techs: [tech('x', undefined, 'A<b>"Z')], queue: [cust(['pedi'])] }));
  const [b] = renderedButtons();
  assert.ok(!/<b>/.test(b), 'no raw tag from the name: ' + b);
  assert.ok(/A&lt;b&gt;/.test(b));
  assert.ok(/aria-label="Assign to A&lt;b&gt;&quot;Z, preferred technician"/.test(b), 'the attribute context escapes quotes too: ' + b);
});

test('button, second call site (a service row that has an assignment but no technician yet): the ★ label shows there too', () => {
  const e = { ...cust(['pedi']), assignments: [{ serviceId: 'pedi', status: 'waiting' }] };
  board(star('sarah', { techs: [tech('annie'), tech('sarah', undefined, 'Sarah H')], queue: [e] }));
  const [b] = renderedButtons();
  assert.equal(text(b), 'Assign to ★ Sarah H');
});

// ── tripwire: the Floor Plan keeps a text copy of the badge formula and is off-limits ──
test('the Floor Plan roster and the Turns board use the same "Next" formula (drift tripwire)', () => {
  const fp = fs.readFileSync(new URL('../js/app/features/floorplan.js', import.meta.url), 'utf8');
  const tu = fs.readFileSync(new URL('../js/app/features/turns.js', import.meta.url), 'utf8');
  const start = tu.indexOf('export function nextUpTechId');
  const fn = tu.slice(start, tu.indexOf('\nexport ', start + 10));
  for (const [name, src] of [['floorplan.js', fp], ['turns.js nextUpTechId', fn]]) {
    assert.ok(/l === 'Available' \|\| l === 'Assigned'/.test(src), name + ': candidates are Available or Assigned');
    assert.ok(/techHasPendingAssignment/.test(src), name + ': techs holding a waiting customer are dropped (with fallback)');
    assert.ok(/getTechTurns\(\w+\)\.total/.test(src), name + ': ranked by total turns');
    assert.ok(/tt < \w+/.test(src), name + ': strictly fewer wins, so a tie keeps the higher row');
  }
});
