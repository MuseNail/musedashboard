// Slice 4 of the Turns overhaul (docs/turns-overhaul/SLICE4-PLAN.md): the toolbar becomes one glass row —
// switcher (with a Queue count) · date · Display ▾ · ⋯ · Technicians · Quick Sale. The five old toggle buttons
// and the iPad "⋯ More" menu are replaced by the Display pop-up; CSV/PDF move into ⋯; the Upcoming strip gets
// one-line chips. These tests pin the helpers, the generated markup, the wiring and the deletions.
// Run: node --test-force-exit --test test/turns-toolbar.test.js
import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hydrate } from '../js/app/store.js';
import * as T from '../js/app/features/turns.js';
import { buildFixtureA, buildFixtureB } from './fixtures/turns-fixtures.js';
import { installFakeDom } from './fake-dom.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
const html = read('index.html'), css = read('css/styles.css'), main = read('js/app/main.js'), turnsSrc = read('js/app/features/turns.js');
const settingsSrc = read('js/app/features/settings.js');
const between = (src, a, b) => { const i = src.indexOf(a); const j = src.indexOf(b, i + 1); assert.ok(i >= 0 && j > i, 'markers not found: ' + a); return src.slice(i, j); };
const turnsPanel = between(html, 'id="panel-turns"', 'id="turns-board-row"');
const attr = (tag, name) => { const m = tag.match(new RegExp('\\b' + name + '="([^"]*)"')); return m ? m[1] : null; };
const rowsOf = h => [...h.matchAll(/<button[^>]*role="switch"[^>]*>[\s\S]*?<\/button>/g)].map(m => m[0]);
const rowFor = (h, key) => rowsOf(h).find(r => r.includes("toggleTurnsDisplayPref('" + key + "')"));

// ── Display: how many settings are silently hiding something ─────────────────
test('Display count: hidden Off techs and hidden card details, one each; totals, strip and text size never count', () => {
  const none = { hideTime: false, hideTech: false, hideSvc: false };
  assert.equal(T.turnsDisplayHiddenCount({ totalsShow: true, offHidden: 0, bubble: none }), 0, 'all defaults → nothing to flag');
  // Owner 2026-12-10: tech $ totals are often kept hidden all day, so counting them would leave a permanent "1"
  // that staff learn to ignore; the missing $ on the cells is its own cue.
  assert.equal(T.turnsDisplayHiddenCount({ totalsShow: false, offHidden: 0, bubble: none }), 0, 'hidden tech $ totals are not counted');
  assert.equal(T.turnsDisplayHiddenCount({ totalsShow: true, offHidden: 2, bubble: none }), 1, 'Off techs actually hidden (counts once)');
  assert.equal(T.turnsDisplayHiddenCount({ totalsShow: true, hideOff: true, offHidden: 0, bubble: none }), 0, 'Hide Off on but nobody is Off (or a past day) → nothing hidden');
  assert.equal(T.turnsDisplayHiddenCount({ totalsShow: true, offHidden: 0, bubble: { hideTime: true, hideTech: true, hideSvc: true } }), 1, 'card info counts ONCE however many boxes are off');
  assert.equal(T.turnsDisplayHiddenCount({ totalsShow: false, offHidden: 1, bubble: { hideTime: false, hideTech: true, hideSvc: false } }), 2, 'Off techs + card details; totals add nothing');
  assert.equal(T.turnsDisplayHiddenCount({ totalsShow: true, offHidden: 0, bubble: none, apptShow: true, large: true }), 0, 'strip on / Large are visible choices, not hidden information');
  // A past day's cards never show service time and the sidebar has none, so "Service time" off hides nothing there.
  assert.equal(T.turnsDisplayHiddenCount({ totalsShow: true, offHidden: 0, past: true, bubble: { hideTime: true, hideTech: false, hideSvc: false } }), 0, 'past day: Service time off hides nothing');
  assert.equal(T.turnsDisplayHiddenCount({ totalsShow: true, offHidden: 0, past: true, bubble: { hideTime: true, hideTech: false, hideSvc: true } }), 1, 'past day: Service off still hides it in the (today) sidebar');
});

// ── Display pop-up markup ─────────────────────────────────────────────────────
const BASE = { totalsShow: true, hideOff: false, apptShow: false, large: false, past: false, bubble: { hideTime: false, hideTech: false, hideSvc: false } };
test('Display pop-up: a real switch per setting, aria-checked follows the state, grouped by where it is saved', () => {
  const h = T.turnsDisplayPopHtml(BASE);
  assert.equal(rowsOf(h).length, 6, 'three card-info rows + totals + Off techs + strip');
  for (const r of rowsOf(h)) { assert.match(r, /type="button"/); assert.match(r, /class="switch tdp-row/); assert.match(r, /data-pref="(time|tech|svc|totals|off|appts)"/); }
  const ck = key => attr(rowFor(h, key), 'aria-checked');
  assert.equal(ck('time'), 'true'); assert.equal(ck('tech'), 'true'); assert.equal(ck('svc'), 'true');
  assert.equal(ck('totals'), 'true'); assert.equal(ck('off'), 'false'); assert.equal(ck('appts'), 'false');
  assert.ok(h.indexOf('Just you · on every device') < h.indexOf("toggleTurnsDisplayPref('time')"), 'card info sits under the per-person group');
  assert.ok(h.indexOf('This device · for everyone') < h.indexOf("toggleTurnsDisplayPref('totals')"), 'device settings sit under the per-device group');
  assert.ok(h.indexOf("toggleTurnsDisplayPref('time')") < h.indexOf('This device · for everyone'));
  assert.ok(!/iPad/.test(h), 'the same pop-up runs on the desk monitor — no "iPad" wording');
  assert.match(rowFor(h, 'off'), /A tech with a waiting or in-service guest still shows/, 'says exactly what keeps an Off tech on the board (a Pay / Price card does not)');
  assert.match(rowFor(h, 'totals'), /Tech \$ totals/);
  assert.match(rowFor(h, 'appts'), /Upcoming appointments/);
});

test('Display pop-up: a hidden card box or hidden totals reads OFF; Off techs hidden reads ON', () => {
  const h = T.turnsDisplayPopHtml({ ...BASE, totalsShow: false, hideOff: true, apptShow: true, bubble: { hideTime: true, hideTech: false, hideSvc: true } });
  const ck = key => attr(rowFor(h, key), 'aria-checked');
  assert.equal(ck('time'), 'false'); assert.equal(ck('tech'), 'true'); assert.equal(ck('svc'), 'false');
  assert.equal(ck('totals'), 'false'); assert.equal(ck('off'), 'true'); assert.equal(ck('appts'), 'true');
});

test('Display pop-up: text size is Standard | Large (no Compact yet), the current one pressed', () => {
  const std = T.turnsDisplayPopHtml(BASE), lg = T.turnsDisplayPopHtml({ ...BASE, large: true });
  const btn = (h, label) => (h.match(new RegExp('<button[^>]*>' + label + '</button>')) || [''])[0];
  assert.equal(attr(btn(std, 'Standard'), 'aria-pressed'), 'true'); assert.equal(attr(btn(std, 'Large'), 'aria-pressed'), 'false');
  assert.equal(attr(btn(lg, 'Standard'), 'aria-pressed'), 'false'); assert.equal(attr(btn(lg, 'Large'), 'aria-pressed'), 'true');
  assert.match(btn(std, 'Large'), /onclick="setTurnsLarge\(true\)"/); assert.match(btn(std, 'Standard'), /onclick="setTurnsLarge\(false\)"/);
  assert.ok(!/Compact/.test(std), 'Compact is deferred to its own step');
});

test('Display pop-up on a past day: the rows that do nothing there are faded and say so; the others are not', () => {
  const h = T.turnsDisplayPopHtml({ ...BASE, past: true });
  // Past-day cards are drawn with service time hidden and the sidebar never shows it; Off filter and strip are today-only.
  for (const k of ['time', 'off', 'appts']) { assert.match(rowFor(h, k), /tdp-dim/); assert.match(rowFor(h, k), /Not used on past days/); }
  // Technician / Service still apply to the (today) sidebar; Totals hides the past-day "$N billed".
  for (const k of ['tech', 'svc', 'totals']) assert.ok(!/tdp-dim/.test(rowFor(h, k)), k + ' still applies on a past day');
  assert.ok(!/tdp-dim/.test(T.turnsDisplayPopHtml(BASE)), 'nothing is dimmed today');
});

test('every handler the new toolbar markup calls is a real export (inline onclick resolves on window)', () => {
  const exportsOf = src => new Set([...src.matchAll(/export (?:async )?function ([A-Za-z_$][\w$]*)/g)].map(m => m[1]));
  const have = new Set([...exportsOf(turnsSrc), ...exportsOf(read('js/app/features/quicksale.js')), ...exportsOf(read('js/app/features/calendar.js'))]);
  const calls = src => [...src.matchAll(/onclick="([^"]*)"/g)].flatMap(m => [...m[1].matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\s*\(/g)].map(c => c[1]));
  const markup = turnsPanel + T.turnsDisplayPopHtml(BASE) + T.turnsExportPopHtml() + T.turnsHiddenOffNoteHtml(2);
  const missing = [...new Set(calls(markup))].filter(n => !have.has(n) && n !== 'event');
  assert.deepEqual(missing, [], 'no window function for: ' + missing.join(', '));
});

// ── ⋯ export menu ─────────────────────────────────────────────────────────────
test('⋯ pop-up: Export CSV and Export PDF as plain buttons in a dialog, each closes it after running', () => {
  const h = T.turnsExportPopHtml();
  assert.ok(!/role="menu/.test(h + turnsSrc), 'no menu roles (no arrow-key menu behaviour exists) — both pop-ups are dialogs');
  assert.match(h, /onclick="turnsExportPick\('csv'\)"[^>]*>[\s\S]*?Export CSV/);
  assert.match(h, /onclick="turnsExportPick\('pdf'\)"[^>]*>[\s\S]*?Export PDF/);
  assert.match(turnsSrc, /export function turnsExportPick\(kind\) \{\s*closeTurnsExport\(\);/, 'the menu closes first, then the export runs');
});

// ── Queue count on the switcher ───────────────────────────────────────────────
test('Queue badge: unique guests waiting or in service (the sidebar lists), paid and done excluded', () => {
  const fx = buildFixtureA();
  const { waiting, inservice } = T.turnsSidebarMembers(fx.state.queue);
  const expected = new Set([...waiting, ...inservice].map(e => e.id)).size;
  assert.ok(expected > 0);
  assert.equal(T.turnsQueueBadgeCount(fx.state.queue), expected);
  const both = { id: 'both', status: 'inservice', checkinTime: new Date().toISOString(), services: ['a', 'b'],
    assignments: [{ serviceId: 'a', techId: 't1', status: 'inservice' }, { serviceId: 'b', techId: 't2', status: 'waiting' }] };
  const paid = { id: 'p', status: 'paid', services: ['a'], assignments: [{ serviceId: 'a', techId: 't1', status: 'paid' }] };
  const done = { id: 'd', status: 'complete', services: ['a'], assignments: [{ serviceId: 'a', techId: 't1', status: 'complete' }] };
  assert.equal(T.turnsQueueBadgeCount([both, paid, done]), 1, 'a guest with one service started and one waiting counts once');
  assert.equal(T.turnsQueueBadgeCount([]), 0); assert.equal(T.turnsQueueBadgeCount(null), 0);
});

test('main.js: the badge refreshes on every data change, before the desk-screen gate (so it updates while on Floor Plan)', () => {
  const fn = between(main, 'function onStateChange(', '\n}\n');
  const hook = fn.indexOf('updateFloorQueueBadge(');
  assert.ok(hook > fn.indexOf("if (changed === 'connection') return;"), 'after the connection-only early return');
  assert.ok(hook < fn.indexOf("getElementById('screen-desk')"), 'before the desk gate');
  assert.match(between(main, 'function renderDashSubnav(', '\n}\n'), /updateFloorQueueBadge\(\)/, 'and once when the switcher is drawn');
  assert.match(between(main, 'function updateFloorQueueBadge(', '\n}\n'), /try \{[\s\S]*\} catch \(e\) \{ reporter\.reportError/, 'a badge failure is reported, never thrown into onStateChange / a tab switch');
});

test('main.js: floor switcher gets its own modifier; Card info leaves the Turns toolbar but stays on Floor Plan / Queue', () => {
  const fn = between(main, 'function renderDashSubnav(', '\n}\n');
  assert.match(fn, /subnav-seg--floor/);
  assert.match(fn, /subnav-qbadge/);
  assert.match(fn, /activePanel !== 'turns'/, 'the Card info button is skipped on Turns only');
  assert.match(fn, /aria-label="\$\{label\}"/, 'floor tabs keep a spoken name when the iPad hides their words');
  assert.match(fn, /aria-current="page"/);
  for (const id of ['turns-display-pop', 'turns-export-pop']) assert.ok(main.includes("['" + id + "'"), id + ' must be in MODAL_CLOSERS (Esc / tab change close it)');
});

// ── Toolbar markup ────────────────────────────────────────────────────────────
test('Turns toolbar: Display, ⋯, Technicians, Quick Sale — and none of the old buttons', () => {
  for (const id of ['turns-display-btn', 'turns-display-count', 'turns-export-btn']) assert.match(turnsPanel, new RegExp('id="' + id + '"'), '#' + id);
  const disp = (turnsPanel.match(/<button[^>]*id="turns-display-btn"[^>]*>/) || [''])[0];
  assert.match(disp, /aria-haspopup="dialog"/); assert.match(disp, /aria-expanded="false"/);
  assert.match((turnsPanel.match(/<button[^>]*id="turns-export-btn"[^>]*>/) || [''])[0], /aria-haspopup="dialog"/);
  assert.match(turnsPanel, /showTurnsTechSelector\(\)/); assert.match(turnsPanel, /openQuickSale\(\)/);
  for (const gone of ['turns-csv-btn', 'turns-pdf-btn', 'turns-appts-toggle', 'turns-totals-toggle', 'turns-hideoff-toggle', 'showManualAdd(', 'New Entry', 'turns-appts-sub'])
    assert.ok(!turnsPanel.includes(gone), 'still in the Turns toolbar: ' + gone);
});

test('the three floor-group toolbars carry the scoped glass class; no global class was restyled for it', () => {
  for (const p of ['panel-turns', 'panel-floorplan', 'panel-queue']) {
    const head = (html.split('id="' + p + '"')[1] || '').match(/<div class="dash-head[^"]*"/);
    assert.ok(head && /\btb-glass\b/.test(head[0]), p + ' toolbar must carry .tb-glass');
  }
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(bare, /\.tb-glass \.btn-secondary/); assert.match(bare, /\.subnav-seg--floor/);
  const globalBtn = (bare.match(/(^|\n)\s*\.btn-secondary \{[^}]*\}/) || [''])[0];
  assert.match(globalBtn, /background-color: var\(--surface-container-lowest/, 'the global .btn-secondary rule is untouched');
});

test('no .tb-glass rule sets display (it would outrank Tailwind .hidden and reveal hidden buttons such as Floor Plan Reset layout)', () => {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const offenders = [...bare.matchAll(/([^{}]*\.tb-glass[^{}]*)\{([^}]*)\}/g)].filter(m => /(^|[;\s])display\s*:/.test(m[2]) && !/:not\(\.hidden\)/.test(m[1])).map(m => m[1].trim());
  assert.deepEqual(offenders, []);
});

test('every selector in the Slice 4 CSS section is scoped to the new classes (other tabs cannot change)', () => {
  const sec = between(css, '/* ── Floor-group toolbars: Turns / Floor Plan / Queue (Slice 4', '/* iPad width: slimmer Queue filter chips').replace(/\/\*[\s\S]*?\*\//g, '');
  const sels = [...sec.matchAll(/([^{}]+)\{/g)].map(m => m[1].trim()).filter(s => s && !s.startsWith('@media')).flatMap(s => s.split(',').map(x => x.trim()));
  assert.ok(sels.length > 40, 'section found');
  const scoped = /tb-glass|\.tb-btn|\.tb-count|subnav-seg--floor|subnav-qbadge|\.turns-|\.tdp-|\.tep-/;
  assert.deepEqual(sels.filter(s => !scoped.test(s)), []);
});

test('the iPad "⋯ More" hide rules and the separation look are gone from the stylesheet', () => {
  for (const gone of ['#turns-csv-btn', '#turns-totals-toggle', '.turns-sep-lane', '#turns-more']) assert.ok(!css.includes(gone), 'styles.css still has ' + gone);
  for (const src of [turnsSrc, html]) assert.ok(!/turns-sep-/.test(src), 'no turns-sep-* markup may remain');
});

test('Settings: the "Turns Board Display" leaf is gone (its controls live in Display now)', () => {
  assert.ok(!settingsSrc.includes('Turns Board Display'));
  assert.ok(!html.includes('settings-turnsdisplay-section'));
  assert.ok(!/export function renderTurnsDisplaySettings/.test(turnsSrc));
});

// ── Off techs hidden: the board says so ───────────────────────────────────────
test('hidden-Off note: nothing when none are hidden, singular / plural, one-tap Show', () => {
  assert.equal(T.turnsHiddenOffNoteHtml(0), '');
  assert.match(T.turnsHiddenOffNoteHtml(1), /1 Off tech hidden/);
  assert.match(T.turnsHiddenOffNoteHtml(3), /3 Off techs hidden/);
  assert.match(T.turnsHiddenOffNoteHtml(2), /<button type="button"[^>]*aria-label="Show Off techs"[^>]*onclick="toggleTurnsHideOff\(\)"[^>]*>Show<\/button>/);
});

test('live board: with Hide Off on, the hidden Off tech is announced; the empty state names the new control', () => {
  hydrate(buildFixtureA());                   // Sarah H is Off and holds nobody → hidden by the filter
  const dom = installFakeDom(['turns-tech-grid', 'turns-date-btn-val', 'turns-active-count', 'panel-turns', 'turns-display-count']);
  const before = localStorage.getItem('muse_turns_hide_off');
  try {
    if (!/turns-hidden-off/.test((T.renderTurnsTechGrid(), dom.el('turns-tech-grid').innerHTML))) T.toggleTurnsHideOff();
    T.renderTurnsTechGrid();
    const g = dom.el('turns-tech-grid').innerHTML;
    assert.match(g, /1 Off tech hidden/);
    assert.ok(!/data-tech-row="t-sarah"/.test(g), 'the Off tech row itself is hidden');
    T.toggleTurnsHideOff(); T.toggleTurnsHideOff();   // repaint Display with Hide Off on
    assert.equal(dom.el('turns-display-count').textContent, '1', 'Display counts the Off filter while it hides someone');
    T.toggleTurnsHideOff();
    assert.ok(!/turns-hidden-off/.test(dom.el('turns-tech-grid').innerHTML), 'showing them again removes the note');
    assert.ok(dom.el('turns-display-count').classList.contains('hidden'), 'and the Display count goes away');
    assert.match(dom.el('turns-tech-grid').innerHTML, /data-tech-row="t-sarah"/);
  } finally { dom.restore(); before == null ? localStorage.removeItem('muse_turns_hide_off') : localStorage.setItem('muse_turns_hide_off', before); }
  assert.ok(!/Tap <strong>Off techs<\/strong>/.test(turnsSrc), 'the empty state no longer points at the removed Off techs button');
  assert.match(turnsSrc, /Show Off techs/, 'the all-hidden empty state offers a one-tap Show Off techs');
});

test('Totals switch flips its saved setting and the privacy class, and never raises the Display count', () => {
  hydrate(buildFixtureA());
  const dom = installFakeDom(['panel-turns', 'turns-display-count', 'turns-billed-bar', 'turns-tech-grid', 'turns-date-btn-val', 'turns-active-count']);
  // Flip only through the toggle and undo every flip, even if an assertion fails part-way.
  const flipStart = localStorage.getItem('muse_turns_totals') === '0';
  let flips = 0;
  try {
    if (flipStart) T.toggleTurnsTotals();   // start from Totals shown
    T.toggleTurnsTotals(); flips++;
    assert.equal(localStorage.getItem('muse_turns_totals'), '0');
    assert.ok(dom.el('panel-turns').classList.contains('turns-hide-totals'), 'privacy class applied');
    assert.equal(dom.el('turns-display-count').textContent, '0');
    assert.ok(dom.el('turns-display-count').classList.contains('hidden'), 'hidden totals do not show a number on Display');
    T.toggleTurnsTotals(); flips++;
    assert.equal(localStorage.getItem('muse_turns_totals'), '1');
    assert.ok(!dom.el('panel-turns').classList.contains('turns-hide-totals'));
    assert.ok(dom.el('turns-display-count').classList.contains('hidden'), 'still no number');
  } finally { if (flips % 2) T.toggleTurnsTotals(); if (flipStart) T.toggleTurnsTotals(); dom.restore(); }
});

test('each Display switch drives its own setting (no cross-wiring); text size sets the Large class', () => {
  hydrate(buildFixtureA());
  const dom = installFakeDom(['panel-turns', 'turns-display-count', 'turns-billed-bar', 'turns-tech-grid', 'turns-date-btn-val', 'turns-active-count', 'turns-appts-strip', 'turns-appts-cards']);
  const keys = ['muse_turns_totals', 'muse_turns_hide_off', 'muse_turns_appts_show', 'muse_turns_large'];
  const saved = Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)]));
  const prevAppts = globalThis.apptsForTurns; globalThis.apptsForTurns = () => [];
  try {
    for (const [pref, key] of [['totals', 'muse_turns_totals'], ['off', 'muse_turns_hide_off'], ['appts', 'muse_turns_appts_show']]) {
      const before = Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)]));
      T.toggleTurnsDisplayPref(pref);
      for (const k of keys) {
        if (k === key) assert.notEqual(localStorage.getItem(k), before[k], pref + ' must change ' + k);
        else assert.equal(localStorage.getItem(k), before[k], pref + ' must not touch ' + k);
      }
      T.toggleTurnsDisplayPref(pref);   // back
    }
    T.setTurnsLarge(true);
    assert.equal(localStorage.getItem('muse_turns_large'), '1'); assert.ok(dom.el('panel-turns').classList.contains('turns-large'));
    T.setTurnsLarge(false);
    assert.equal(localStorage.getItem('muse_turns_large'), '0'); assert.ok(!dom.el('panel-turns').classList.contains('turns-large'));
  } finally {
    dom.restore(); prevAppts === undefined ? delete globalThis.apptsForTurns : (globalThis.apptsForTurns = prevAppts);
    for (const k of keys) saved[k] == null ? localStorage.removeItem(k) : localStorage.setItem(k, saved[k]);
  }
  // Card info (time / tech / svc) goes to the synced per-user setting — checked statically so the test never dispatches.
  assert.match(turnsSrc, /if \(key === 'time' \|\| key === 'tech' \|\| key === 'svc'\) toggleBubblePref\(key\);/);
});

test('an open Display pop-up is updated in place (never re-rendered under the finger)', () => {
  hydrate(buildFixtureA());
  const dom = installFakeDom(['turns-display-pop', 'turns-display-rows', 'turns-display-count', 'turns-display-btn', 'turns-export-btn',
    'panel-turns', 'turns-billed-bar', 'turns-tech-grid', 'turns-date-btn-val', 'turns-active-count']);
  // Flip only through the toggles and undo every flip, even if an assertion fails part-way.
  const flipStart = localStorage.getItem('muse_turns_totals') === '0';
  let flips = 0;
  try {
    if (flipStart) T.toggleTurnsTotals();   // start from Totals shown
    const host = dom.el('turns-display-rows');
    const row = dom.add('row-totals'); row.dataset.pref = 'totals'; row.setAttribute('aria-checked', 'true');
    const std = dom.add('size-std'); std.dataset.size = 'std'; const lg = dom.add('size-large'); lg.dataset.size = 'large';
    host.querySelectorAll = sel => sel === '[data-pref]' ? [row] : sel === '[data-size]' ? [std, lg] : [];
    host.innerHTML = '<kept/>';
    T.toggleTurnsDisplayPref('totals'); flips++;      // the pop-up (#turns-display-pop, not .hidden) is open
    assert.equal(row.getAttribute('aria-checked'), 'false', 'the switch that was tapped flips in place');
    assert.equal(host.innerHTML, '<kept/>', 'the open pop-up is never re-rendered');
    const large = localStorage.getItem('muse_turns_large') === '1';
    assert.equal(std.getAttribute('aria-pressed'), large ? 'false' : 'true'); assert.equal(lg.getAttribute('aria-pressed'), large ? 'true' : 'false');
    T.toggleTurnsDisplayPref('totals'); flips++;
    assert.equal(row.getAttribute('aria-checked'), 'true');
  } finally { if (flips % 2) T.toggleTurnsTotals(); if (flipStart) T.toggleTurnsTotals(); dom.restore(); }
});

test('Hide Off never hides — or counts — an Off tech who holds a waiting guest', () => {
  hydrate(buildFixtureB());                   // b7 is Off and still holds a waiting customer; nobody else is Off
  const dom = installFakeDom(['turns-tech-grid', 'turns-date-btn-val', 'turns-active-count', 'panel-turns', 'turns-display-count', 'turns-display-btn', 'turns-billed-bar']);
  // Flip only through the toggles (they keep the saved key and the module state in step), and flip back after.
  const flipOff = localStorage.getItem('muse_turns_hide_off') !== '1', flipTotals = localStorage.getItem('muse_turns_totals') === '0';
  try {
    if (flipTotals) T.toggleTurnsTotals();
    if (flipOff) T.toggleTurnsHideOff(); else { T.toggleTurnsHideOff(); T.toggleTurnsHideOff(); }   // on, and Display repainted
    T.renderTurnsTechGrid();
    const g = dom.el('turns-tech-grid').innerHTML;
    assert.match(g, /data-tech-row="b7"/, 'the Off tech holding a guest stays on the board');
    assert.ok(!/turns-hidden-off/.test(g), 'and nothing is announced as hidden');
    assert.ok(dom.el('turns-display-count').classList.contains('hidden'), 'and Display does not count the Off filter');
  } finally { if (flipOff) T.toggleTurnsHideOff(); if (flipTotals) T.toggleTurnsTotals(); dom.restore(); }
});

// ── Upcoming strip chips ──────────────────────────────────────────────────────
test('strip chip: Late · Nm, Soon · Nm (≤30 min), Due now, else the first service (+N)', () => {
  const now = Date.UTC(2026, 11, 10, 18, 0);
  const a = (min, svc = 'Gel Pedicure') => ({ startMs: now + min * 60000, name: 'Maya Lin', svc, techs: new Set(['Lyn']), apptId: 'ap1' });
  assert.deepEqual([T.turnsStripTag(a(-12), now).kind, T.turnsStripTag(a(-12), now).label], ['late', 'Late · 12m']);
  assert.deepEqual([T.turnsStripTag(a(8), now).kind, T.turnsStripTag(a(8), now).label], ['soon', 'Soon · 8m']);
  assert.deepEqual([T.turnsStripTag(a(30), now).kind, T.turnsStripTag(a(30), now).label], ['soon', 'Soon · 30m']);
  assert.deepEqual([T.turnsStripTag(a(0), now).kind, T.turnsStripTag(a(0), now).label], ['soon', 'Due now']);
  assert.deepEqual([T.turnsStripTag(a(31), now).kind, T.turnsStripTag(a(31), now).label], ['svc', 'Gel Pedicure']);
  assert.equal(T.turnsStripTag(a(45, 'Gel Pedicure, Gel Manicure, Wax'), now).label, 'Gel Pedicure +2');
  assert.deepEqual([T.turnsStripTag(a(45, 'Gel Pedicure, Wax'), now).text, T.turnsStripTag(a(45, 'Gel Pedicure, Wax'), now).more], ['Gel Pedicure', '+1'], 'the +N renders apart so an ellipsis never eats it');
  assert.equal(T.turnsStripTag(a(45, ''), now).label, 'Appointment');
});

test('strip: one-line chips that open the appointment, the empty line kept, and the sideways scroll survives a refresh', () => {
  const dom = installFakeDom(['turns-appts-cards', 'turns-appts-count']);
  const prev = globalThis.apptsForTurns;
  const now = Date.now();
  try {
    globalThis.apptsForTurns = () => [
      { startMs: now - 12 * 60000, name: 'Maya "Mo" <Lin>', svc: 'WPedi', techStaffId: 't-lyn', techName: 'Lyn', apptId: "ap'1" },
      { startMs: now + 90 * 60000, name: 'Camille', svc: 'Full Set, Wax', techStaffId: 't-zoey', techName: 'Zoey', apptId: 'ap2' },
      { startMs: now + 90 * 60000, name: 'Camille', svc: 'Full Set, Wax', techStaffId: 't-lee', techName: 'Lee', apptId: 'ap2' },
      { startMs: now + 120 * 60000, name: 'Guest', svc: 'Gel Manicure', techStaffId: '', techName: 'Unassigned', apptId: 'ap3' },
      { startMs: now + 120 * 60000, name: 'Guest', svc: 'Spa Pedicure', techStaffId: '', techName: 'Unassigned', apptId: 'ap4' },
    ];
    T.renderTurnsApptStrip();
    const host = dom.el('turns-appts-cards'), h = host.innerHTML;
    const chips = [...h.matchAll(/<button type="button" class="turns-strip-chip"[\s\S]*?<\/button>/g)].map(m => m[0]);
    assert.equal(chips.length, 4, 'one chip per booking: two techs on one booking collapse; two unnamed guests at the same time stay apart');
    assert.equal(dom.el('turns-appts-count').textContent, '4'); assert.equal(dom.el('turns-appts-count').hidden, false);
    assert.match(chips[0], /<span class="turns-strip-name">Maya &quot;Mo&quot; &lt;Lin&gt;<\/span>/, 'names are escaped');
    assert.match(chips[0], /title="[^"]*Maya &quot;Mo&quot; &lt;Lin&gt; · Lyn · Late/, 'the full-text hover title is attribute-safe (quotes escaped)');
    assert.match(chips[0], /onclick="calEventClick\(event,'ap\\'1'\)"/, 'tap opens the appointment pop-up (id JS-escaped)');
    assert.match(chips[0], /turns-strip-tag late/); assert.match(chips[0], /Late · 1[12]m/);
    assert.match(chips[1], /Lee, Zoey|Zoey, Lee/);
    assert.match(chips[1], /<span class="turns-strip-tag-txt">Full Set<\/span><span class="turns-strip-tag-more">\+1<\/span>/);
    assert.match(chips[2], /· No tech</, 'the calendar\'s "Unassigned" placeholder reads "No tech"');
    assert.match(chips[3], /onclick="calEventClick\(event,'ap4'\)"/, 'the second same-time Guest booking still opens its own appointment');
    assert.ok(!/text-\[\d+px\]/.test(h), 'no text-[Npx] classes (Large rewrites them and would break the fixed chip height)');
    host.scrollLeft = 120;
    T.renderTurnsApptStrip();
    assert.equal(host.scrollLeft, 120, 'a refresh keeps the sideways scroll position');
    globalThis.apptsForTurns = () => [];
    T.renderTurnsApptStrip();
    assert.match(host.innerHTML, /No upcoming appointments today\./);
    assert.equal(dom.el('turns-appts-count').hidden, true, 'no count when there is nothing upcoming');
  } finally { dom.restore(); prev === undefined ? delete globalThis.apptsForTurns : (globalThis.apptsForTurns = prev); }
});

test('stepping to a past day hides the Upcoming strip and repaints Display at once; back to today restores it', () => {
  hydrate(buildFixtureA());
  const ids = ['panel-turns', 'turns-tech-grid', 'turns-date-btn-val', 'turns-active-count', 'turns-waiting-list', 'turns-active-list',
    'turns-billed-bar', 'turns-appts-strip', 'turns-appts-cards', 'turns-display-count', 'turns-display-btn', 'turns-side-panel'];
  const dom = installFakeDom(ids);
  const savedAppts = localStorage.getItem('muse_turns_appts_show'), prevFetch = globalThis.fetch, prevAppts = globalThis.apptsForTurns, prevSI = globalThis.setInterval;
  const fetches = [];
  globalThis.fetch = async (...a) => { fetches.push(a); throw new Error('no network in tests'); };   // a failing region would report over the network
  globalThis.apptsForTurns = () => [];
  globalThis.setInterval = () => 0;   // the strip's 1-minute refresh timer is not under test
  try {
    if (localStorage.getItem('muse_turns_appts_show') !== '1') T.toggleTurnsApptStrip();
    const strip = dom.el('turns-appts-strip');
    T.clearTurnsHistory();
    assert.ok(!strip.classList.contains('hidden'), 'today: the strip is showing');
    const d = new Date(); d.setDate(d.getDate() - 2);
    T.loadTurnsHistory(d.toISOString().slice(0, 10));
    assert.ok(strip.classList.contains('hidden'), 'a past day hides the strip straight away (Display marks it "Not used on past days")');
    T.clearTurnsHistory();
    assert.ok(!strip.classList.contains('hidden'), 'back to today shows it again');
    assert.deepEqual(fetches, [], 'no region failed (nothing was reported)');
  } finally {
    dom.restore(); globalThis.fetch = prevFetch; globalThis.setInterval = prevSI;
    prevAppts === undefined ? delete globalThis.apptsForTurns : (globalThis.apptsForTurns = prevAppts);
    savedAppts == null ? localStorage.removeItem('muse_turns_appts_show') : localStorage.setItem('muse_turns_appts_show', savedAppts);
  }
});
