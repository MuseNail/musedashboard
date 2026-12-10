// Slice 1 of the Turns overhaul (docs/turns-overhaul/CHECKLIST.md): the right-hand sidebar becomes ONE
// column of three sections — Waiting · In Service · Done & Awaiting Price — plus a "Services billed today"
// bar. Who is listed where does NOT change (turns-sidebar-members.test.js pins the membership rules);
// these tests pin what is NEW: section headers + count pills, the billed bar, the width clamp, the
// "Assign to <tech>" button and the cross-device lock pre-check on accepting a suggestion.
// Run: node --test-force-exit --test test/turns-sidebar-slice1.test.js
import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { hydrate, getState } from '../js/app/store.js';
import * as T from '../js/app/features/turns.js';
import { buildFixtureA, buildFixtureB } from './fixtures/turns-fixtures.js';
import { installFakeDom } from './fake-dom.js';

const HOSTS = ['turns-waiting-list', 'turns-active-list', 'turns-billed-bar', 'panel-turns'];
const render = snap => {
  hydrate(snap);
  const dom = installFakeDom(HOSTS);
  try { T.renderTurnsQueue(); return { waiting: dom.el('turns-waiting-list').innerHTML, active: dom.el('turns-active-list').innerHTML, bar: dom.el('turns-billed-bar').innerHTML }; }
  finally { dom.restore(); }
};
const count = (html, re) => (html.match(re) || []).length;
const sectionOf = (html, key) => { const m = html.match(new RegExp('<section[^>]*data-sec="' + key + '"[^>]*>[\\s\\S]*?</section>')); return m ? m[0] : ''; };

// ── width of the sidebar column ──
test('sidebar width: default 300, clamped to 240–460, garbage falls back to the default', () => {
  assert.equal(T.clampTurnsSideW(undefined), 300);
  assert.equal(T.clampTurnsSideW(null), 300);
  assert.equal(T.clampTurnsSideW('abc'), 300);
  assert.equal(T.clampTurnsSideW(''), 300);
  assert.equal(T.clampTurnsSideW(100), 240, 'too narrow → minimum');
  assert.equal(T.clampTurnsSideW(560), 460, 'a width saved by the old two-column sidebar clamps to the maximum');
  assert.equal(T.clampTurnsSideW('380'), 380, 'a stored string is read as a number');
  assert.equal(T.clampTurnsSideW(300.6), 301, 'whole pixels');
});

// ── Services billed today ──
test('services billed today = the sum of every rostered technician, Off and On-break included', () => {
  hydrate(buildFixtureA()); assert.equal(T.turnsBilledTodayTotal(), 591);
  hydrate(buildFixtureB()); assert.equal(T.turnsBilledTodayTotal(), 796);
});

test('billed bar: label, whole-bar .turns-billed hook, cents with thousands separator, no $ in any tooltip', () => {
  const html = T.turnsBilledBarHtml(2731);
  assert.ok(html.includes('Services billed today'));
  assert.ok(html.includes('$2,731.00'));
  assert.ok(/class="[^"]*turns-billed/.test(html), 'the Totals toggle hides the whole bar through .turns-billed');
  assert.ok(!/(title|aria-label)="[^"]*\$/.test(html), 'a hover/screen-reader label must never carry the amount');
  assert.ok(T.turnsBilledBarHtml(0).includes('$0.00'));
});

test('billed bar renders NOTHING (not merely hidden) when the Totals toggle is off', () => {
  assert.equal(T.turnsBilledBarHtml(591, { show: false }), '');
});

test('the sidebar fills the billed bar from the roster total', () => {
  const { bar } = render(buildFixtureA());
  assert.ok(bar.includes('$591.00'), 'bar shows the day total, got: ' + bar.slice(0, 120));
});

// ── three sections ──
test('Waiting section: header, "N waiting" pill, one keyed card per waiting ticket', () => {
  const { waiting } = render(buildFixtureA());
  const sec = sectionOf(waiting, 'waiting');
  assert.ok(sec, 'a <section data-sec="waiting"> exists');
  assert.ok(/Waiting/.test(sec.split('data-entry-id')[0]), 'the header precedes the cards');
  assert.ok(sec.includes('4 waiting'));
  assert.equal(count(sec, /data-entry-id="\d+"/g), 4);
  assert.equal(count(waiting, /<section/g), 1, 'the Waiting host holds exactly one section');
});

test('In Service section comes BEFORE Done & Awaiting Price, both inside the active host, with their own pills', () => {
  const { active } = render(buildFixtureA());
  const svc = sectionOf(active, 'inservice'), done = sectionOf(active, 'done');
  assert.ok(svc && done, 'both sections exist');
  assert.ok(active.indexOf('data-sec="inservice"') < active.indexOf('data-sec="done"'), 'Gemini order: In Service first');
  assert.ok(svc.includes('2 in service') && /In Service/.test(svc));
  assert.ok(done.includes('4 to pay') && /Done &amp; Awaiting Price|Done & Awaiting Price/.test(done));
  assert.equal(count(svc, /data-entry-id="\d+"/g), 2);
  assert.equal(count(done, /data-entry-id="\d+"/g), 4);
  assert.equal(count(active, /<section/g), 2);
});

test('section headers carry no data-entry-id (the drag engine must only ever lift cards)', () => {
  const { waiting, active } = render(buildFixtureB());
  for (const html of [waiting, active]) for (const m of html.matchAll(/<(?:header|div)[^>]*turns-sec-head[^>]*>/g)) assert.ok(!/data-entry-id|data-tech-id/.test(m[0]), 'header must not be draggable: ' + m[0]);
});

test('fixture B: counts follow the data (6 waiting · 3 in service · 4 to pay)', () => {
  const { waiting, active } = render(buildFixtureB());
  assert.ok(waiting.includes('6 waiting'));
  assert.ok(active.includes('3 in service') && active.includes('4 to pay'));
});

test('empty day: each section keeps its header and says so in words', () => {
  const snap = buildFixtureA(); snap.state.queue = [];
  const { waiting, active } = render(snap);
  assert.ok(waiting.includes('0 waiting') && waiting.includes('No one waiting'));
  assert.ok(active.includes('0 in service') && active.includes('No one in service'));
  assert.ok(active.includes('0 to pay') && active.includes('No one to pay'));
});

test('the Waiting host can be missing without blanking the active host (and vice versa)', () => {
  hydrate(buildFixtureA());
  const dom = installFakeDom(['turns-active-list']);
  try { T.renderTurnsQueue(); assert.ok(dom.el('turns-active-list').innerHTML.includes('data-sec="inservice"')); } finally { dom.restore(); }
});

// ── "Assign to <tech>" button ──
test('a suggested technician is offered as a labelled "Assign to <name>" button (same safe triple as the old ✓)', () => {
  const { waiting } = render(buildFixtureA());
  const btns = [...waiting.matchAll(/<button[^>]*acceptSuggestion\([^)]*\)[^>]*>[\s\S]*?<\/button>/g)].map(m => m[0]);
  assert.ok(btns.length >= 1, 'fixture A has at least one waiting service with a suggested technician');
  for (const b of btns) {
    assert.ok(/Assign to [^<]+/.test(b), 'button reads "Assign to <name>": ' + b.slice(0, 140));
    assert.ok(/onpointerdown="event\.stopPropagation\(\)"/.test(b), 'pointerdown stop (else the card drag arms and freezes the modal scroll)');
    assert.ok(/event\.stopPropagation\(\);acceptSuggestion/.test(b), 'click stop');
    assert.ok(/pointer-events:\s*auto/.test(b), 'the card ignores pointer events; the button must opt back in');
  }
});

// ── lock pre-check on acceptSuggestion ──
// Today acceptSuggestion saves the whole ticket and only AFTERWARDS discovers (in showGroupAssignModal) that
// another device has it open. It must check first and write nothing.
test('acceptSuggestion writes NOTHING when the ticket is open on another device', async () => {
  const snap = buildFixtureA();
  hydrate(snap);
  const target = T.turnsSidebarMembers(getState().queue).waiting.map(e => ({ e, sug: T.suggestTechsForEntry(e) })).find(x => Object.keys(x.sug).length);
  assert.ok(target, 'fixture A has a waiting ticket with a suggestion');
  const sid = Object.keys(target.sug)[0];
  const key = target.e.groupId ? 'grp:' + target.e.groupId : String(target.e.id);
  snap.state.config.edit_locks = { [key]: { device: 'some-other-ipad', name: 'Front desk 2', at: Date.now() } };
  hydrate(snap);
  const before = JSON.stringify(getState().queue.find(e => String(e.id) === String(target.e.id)));
  let fetched = 0, warned = null;
  const realFetch = globalThis.fetch; globalThis.fetch = async () => { fetched++; throw new Error('network is off in tests'); };
  const realWarn = window.showWarnModal; window.showWarnModal = (title) => { warned = title; };
  try { T.acceptSuggestion(target.e.id, sid); }
  finally { globalThis.fetch = realFetch; window.showWarnModal = realWarn; }
  assert.equal(JSON.stringify(getState().queue.find(e => String(e.id) === String(target.e.id))), before, 'the ticket must be untouched');
  assert.equal(fetched, 0, 'nothing may be sent to the server');
  assert.equal(warned, 'Ticket open on another device', 'the desk is told why');
});
