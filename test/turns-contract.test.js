// Turns-board CONTRACT (docs/turns-overhaul/CHECKLIST.md, slice 0).
// The live Turns screen has no markup / CSS / drag tests, and it is held together by names: ids, class
// names, `data-entry-id` / `data-tech-id`, inline handler names and a handful of CSS selectors the drag
// engine, Floor Plan and the ticker depend on. This test is a STATIC scan of the source (index.html,
// turns.js, styles.css, main.js, floorplan.js, utils.js) — no DOM — that fails the moment any frozen name
// disappears or the drag selectors drift apart from the CSS that makes touch-drag work.
//
// REQUIRED = frozen for the whole overhaul. RETIRED = deliberately removed in a named slice; once that
// slice is listed in DONE_SLICES the test asserts nothing references the retired item any more
// (so a half-deleted setting can never survive in code or CSS).
// Run: node --test-force-exit --test test/turns-contract.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = read('index.html');
const turns = read('js/app/features/turns.js');
const css = read('css/styles.css');
const main = read('js/app/main.js');
const floor = read('js/app/features/floorplan.js');
const utils = read('js/app/utils.js');

// Slices already shipped in this branch. Add a number here in the SAME commit that finishes a slice.
const DONE_SLICES = new Set([1, 2, 3, 4]);

// ── FROZEN: static ids in index.html ─────────────────────────────────────────
const REQUIRED_IDS = [
  'panel-turns', 'turns-board-row', 'turns-tech-grid', 'turns-side-panel', 'turns-split-handle',
  'turns-waiting-list', 'turns-active-list', 'turns-billed-bar',
  'turns-appts-strip', 'turns-appts-cards', 'turns-date-btn-val', 'subnav-slot-turns',
  'tech-status-menu', 'turns-tech-modal', 'turns-assign-modal',
];
const countId = (src, id) => (src.match(new RegExp('id="' + id + '"', 'g')) || []).length;

test('every frozen Turns id exists exactly once in index.html', () => {
  for (const id of REQUIRED_IDS) assert.equal(countId(html, id), 1, '#' + id + ' must exist exactly once');
});

test('Turns pop-ups stay registered for Esc / tab-change close (MODAL_CLOSERS)', () => {
  for (const id of ['tech-status-menu', 'turns-assign-modal', 'turns-tech-modal', 'day-picker-modal', 'bubble-info-popover', 'turns-display-pop', 'turns-export-pop']) {
    assert.ok(main.includes("['" + id + "'"), id + ' missing from MODAL_CLOSERS');
  }
});

// ── FROZEN: drag + touch selectors must list the SAME sidebar hosts everywhere ─
// The drag engine finds a card by `<host> [data-entry-id]` (3 places in turns.js); iOS only lifts the card
// (instead of selecting text / popping the call-out) because styles.css lists the same hosts in the
// touch-action / no-select rule; compact density pads them via a third rule. Add a host to one and not the
// others and drag breaks ONLY on iPad — invisible on desktop.
const hostsIn = src => new Set([...src.matchAll(/#(turns-[a-z-]+) \[data-entry-id\]/g)].map(m => m[1]));
function cssRulesMentioning(needle) {
  return css.split('}').filter(r => r.includes(needle)).map(r => r.slice(r.lastIndexOf('\n\n') + 1));
}

test('drag selectors in turns.js and the CSS touch / padding rules cover the same list hosts', () => {
  const jsHosts = hostsIn(turns);
  assert.ok(jsHosts.size >= 2, 'turns.js must name at least the waiting and active hosts');
  const rules = cssRulesMentioning('[data-entry-id]').filter(r => /#turns-[a-z-]+ \[data-entry-id\]/.test(r));
  assert.ok(rules.length >= 2, 'expected the touch-action rule AND the compact-padding rule');
  for (const rule of rules) {
    const cssHosts = hostsIn(rule);
    for (const h of jsHosts) assert.ok(cssHosts.has(h), '#' + h + ' is draggable in turns.js but missing from a CSS rule: ' + rule.trim().slice(0, 90));
  }
  for (const h of jsHosts) assert.equal(countId(html, h), 1, 'drag host #' + h + ' must exist in index.html');
});

test('the touch rule still disables selection / call-out so a long-press lifts the card', () => {
  const rule = cssRulesMentioning('#turns-waiting-list [data-entry-id] *').find(r => r.includes('touch-action'));
  assert.ok(rule, 'touch-action rule for the sidebar cards is missing');
  assert.match(rule, /touch-action:\s*pan-x pan-y/);
  assert.match(rule, /user-select:\s*none/);
  assert.match(rule, /-webkit-touch-callout:\s*none/);
});

// ── FROZEN: board hooks ───────────────────────────────────────────────────────
test('slot / card classes the drag engine and CSS rely on are still generated', () => {
  for (const cls of ['turns-filled-slot', 'turns-drop-zone', 'turns-empty-slot', 'turns-slot-row']) assert.ok(turns.includes(cls), cls + ' missing from turns.js');
  assert.match(turns, /data-entry-id="\$\{e\.id\}" data-tech-id="\$\{staffId\}"/, 'a filled slot must carry data-entry-id + data-tech-id');
  assert.match(turns, /turns-drop-zone" data-tech-id="\$\{staffId\}"/, 'a drop zone must carry data-tech-id');
});

test('a filled card stays ONE direct <button> child of .turns-filled-slot (.turns-reorder-target > button)', () => {
  assert.match(turns, /class="[^"]*turns-filled-slot"[^>]*>\s*<button /, 'the card must be the slot wrapper\'s first child <button>');
  assert.ok(css.includes('.turns-reorder-target > button'), 'reorder highlight rule depends on the direct-child button');
});

test('.turns-col-resizer rule still exists (Floor Plan builds its resizer from it)', () => {
  assert.ok(floor.includes('turns-col-resizer'), 'floorplan.js no longer reuses turns-col-resizer — update this test deliberately');
  assert.ok(/\.turns-col-resizer\s*\{/.test(css), '.turns-col-resizer CSS rule is missing');
});

test('Large text keys, Totals privacy hook and the live ticker hook are intact', () => {
  assert.ok(css.includes('#panel-turns.turns-large .text-\\[10px\\]'), 'Large-text selector missing');
  assert.ok(css.includes('#panel-turns.turns-hide-totals .turns-billed'), 'Totals hide rule missing');
  assert.ok(turns.includes('turns-billed'), 'turns.js no longer emits .turns-billed');
  assert.ok(turns.includes('data-checkin-ts'), 'turns.js no longer emits the [data-checkin-ts] ticker hook');
  assert.ok(utils.includes('[data-checkin-ts]'), 'utils.js ticker no longer reads [data-checkin-ts]');
});

test('window.renderTurns and the Floor Plan / staff-app entry points are still exported', () => {
  for (const fn of ['renderTurns', 'renderTurnsApptStrip', 'renderTurnsQueue', 'renderTurnsTechGrid', 'showTechStatusMenu', 'getTechStatusColor', 'getTechTurns', 'getActiveTurnsOrder', 'getTurnConfig', 'acceptSuggestion', 'openTurnsAssign', 'removeTurnSkip', 'showTurnsTechSelector', 'exportTurnsCSV', 'exportTurnsPDF', 'shiftTurnsDate', 'openTurnsHistoryPicker']) {
    assert.match(turns, new RegExp('export (?:async )?function ' + fn + '\\b'), fn + ' must stay exported from turns.js');
  }
});

// ── FROZEN: nothing may hide a required id with display:none !important ──────
test('no CSS rule hides a frozen Turns id with display:none !important', () => {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');   // comments mention ids; only real selectors count
  for (const chunk of bare.split('}')) {
    const open = chunk.lastIndexOf('{');
    if (open < 0 || !/display:\s*none\s*!important/.test(chunk.slice(open))) continue;
    const prelude = chunk.slice(0, open);
    const selectors = prelude.slice(Math.max(prelude.lastIndexOf('{'), prelude.lastIndexOf(';')) + 1);
    // only the element the rule actually targets (the LAST compound of each selector) is hidden
    const targets = selectors.split(',').map(s => s.trim().split(/[\s>+~]+/).pop());
    for (const id of REQUIRED_IDS) for (const tg of targets) assert.ok(!new RegExp('#' + id + '(?![\\w-])').test(tg), '#' + id + ' is hidden by: ' + selectors.trim().slice(0, 100));
  }
});

// ── Inline handlers used by the Turns markup must resolve to real window functions ──
function windowNames() {
  const names = new Set();
  const files = [
    'utils', 'features/auth', 'features/photos', 'features/catalog', 'features/square-customers', 'features/square-catalog', 'features/square-pos',
    'features/staff', 'features/checkin', 'features/status', 'features/queue', 'features/turns', 'features/reports', 'features/giftcards', 'features/settings',
    'features/calendar', 'features/floorplan', 'features/theme', 'features/servicetime', 'features/chat', 'features/appt-reminders', 'features/recovery',
    'features/audit', 'features/cashdrawer', 'features/sms', 'features/timeclock', 'features/fd-schedule', 'features/helcim', 'features/quicksale',
    'features/bubble-prefs', 'features/search', 'features/guide', 'features/notifications', 'features/rebook', 'features/support', 'features/waiver',
  ];
  for (const f of files) {
    let src; try { src = read('js/app/' + f + '.js'); } catch { continue; }
    for (const m of src.matchAll(/export (?:async )?(?:function\*?|const|let|var|class) ([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
    for (const m of src.matchAll(/export \{([^}]+)\}/g)) m[1].split(',').forEach(s => { const p = s.trim().split(/\s+as\s+/); const n = (p[1] || p[0]).trim(); if (n) names.add(n); });
  }
  for (const m of main.matchAll(/Object\.assign\(window, \{([^}]+)\}\)/g)) m[1].split(',').forEach(s => names.add(s.trim().split(':')[0].trim()));
  for (const m of main.matchAll(/window\.([A-Za-z_$][\w$]*)\s*=/g)) names.add(m[1]);
  return names;
}
const JS_GLOBALS = new Set(['event', 'this', 'document', 'window', 'console', 'Math', 'alert', 'confirm', 'setTimeout', 'localStorage', 'navigator', 'location', 'Date', 'Number', 'String', 'parseInt', 'parseFloat', 'JSON', 'if', 'return', 'void', 'new', 'typeof', 'function']);
function handlerCalls(src) {
  const out = new Set();
  for (const m of src.matchAll(/\bon(?:click|input|change|pointerdown|pointerup|keydown|dblclick|mouseenter|mouseleave|submit|focus|blur)="([^"]*)"/g)) {
    const attr = m[1].replace(/\$\{[^}]*\}/g, '');   // template interpolations run at build time, not in the browser handler
    for (const c of attr.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) out.add(c[1]);
  }
  return out;
}
function between(src, startMarker, endMarker) { const a = src.indexOf(startMarker); const b = src.indexOf(endMarker, a + 1); assert.ok(a >= 0 && b > a, 'markers not found: ' + startMarker); return src.slice(a, b); }

test('every inline handler in the Turns panel markup and templates resolves on window', () => {
  const have = windowNames();
  const panel = between(html, 'id="panel-turns"', 'id="panel-calendar"');
  const calls = new Set([...handlerCalls(panel), ...handlerCalls(turns)]);
  const missing = [...calls].filter(n => !have.has(n) && !JS_GLOBALS.has(n));
  assert.deepEqual(missing, [], 'inline handlers with no window function: ' + missing.join(', '));
});

// ── RETIRED: each entry names the slice that removes it ──────────────────────
// patterns are searched in [file label, source]; once the slice is in DONE_SLICES nothing may match.
const RETIRED = [
  { slice: 1, name: 'iPad "Active list" hide', where: { 'turns.js': turns, 'styles.css': css, 'index.html': html }, patterns: [/turns-hide-active/, /toggleTurnsActive/, /tmore-active-state/, /muse_turns_hide_active/] },
  { slice: 1, name: 'literal width:380px tablet rules', where: { 'styles.css': css }, patterns: [/\[style\*="width:380px"\]/, /\[style\*="width:300px"\]/] },
  { slice: 2, name: 'counter-column resizer', where: { 'turns.js': turns, 'styles.css': css }, patterns: [/_applyTurnsTotalColW/, /setTurnsTotalColW/, /turnsTotalColW/, /_clampTotalColW/, /--turns-totalcol-w/, /muse_turns_totalcol_w/] },
  { slice: 3, name: 'inline card fills + inline pill colours + amber reminder + the descendant 130px rule', where: { 'turns.js': turns, 'styles.css': css },
    patterns: [/turnPillStyle/, /background:#ffe9c4/, /background:#d8ecdf/, /#fff7e6/, /\.turns-slot-row \.flex-shrink-0\s*\{/] },
  { slice: 4, name: 'iPad More menu', where: { 'turns.js': turns, 'styles.css': css, 'index.html': html }, patterns: [/turns-more-menu/, /turns-more-wrap/, /toggleTurnsMoreMenu/, /renderTurnsMoreMenu/, /closeTurnsMoreMenu/, /tmore-/] },
  { slice: 4, name: 'Tech/turn separation setting + Settings leaf', where: { 'turns.js': turns, 'index.html': html }, patterns: [/turns-sep-buttons/, /setTurnsSep/, /muse_turns_sep/, /turnsSep\b/, /turns-sep-/, /renderTurnsDisplaySettings/, /settings-turnsdisplay-section/] },
];

for (const r of RETIRED) {
  test(`retired in slice ${r.slice}: ${r.name}`, { skip: DONE_SLICES.has(r.slice) ? false : 'slice ' + r.slice + ' not shipped yet' }, () => {
    for (const [label, src] of Object.entries(r.where)) for (const p of r.patterns) assert.ok(!p.test(src), `${label} still references ${p} (retired in slice ${r.slice})`);
  });
}

test('the retired list names real, current references (so it cannot silently rot)', () => {
  // Until a slice is shipped every retired pattern must still be FOUND somewhere — otherwise the entry
  // is stale (renamed upstream) and would pass vacuously once the slice is marked done.
  for (const r of RETIRED) {
    if (DONE_SLICES.has(r.slice)) continue;
    const any = Object.values(r.where).some(src => r.patterns.some(p => p.test(src)));
    assert.ok(any, `retired entry "${r.name}" matches nothing in the current source — fix the pattern`);
  }
});

// ── Slice 1: the sidebar is ONE vertical scroller (owner S16) ──
test('sidebar: #turns-side-panel is the only scroller — the list hosts add none, and the width comes from --turns-side-w', () => {
  const host = id => (html.match(new RegExp('<div id="' + id + '"[^>]*>')) || [''])[0];
  assert.ok(host('turns-waiting-list') && host('turns-active-list'), 'both hosts exist');
  for (const id of ['turns-waiting-list', 'turns-active-list']) assert.ok(!/overflow/.test(host(id)), '#' + id + ' must not scroll on its own');
  const rule = (css.match(/#turns-side-panel\s*\{[^}]*\}/) || [''])[0];
  assert.ok(/overflow-y:\s*auto/.test(rule), '#turns-side-panel scrolls vertically as one');
  assert.ok(/width:\s*var\(--turns-side-w/.test(rule), 'width is the --turns-side-w variable (no inline / literal widths)');
  assert.ok(!/style="[^"]*width:/.test(host('turns-side-panel')), 'no inline width on the panel');
});
