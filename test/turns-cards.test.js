// Slice 3 of the Turns overhaul (docs/turns-overhaul/CHECKLIST.md): the turn cards, empty / skipped / appointment
// slots, and the past-day view. Owner approved the mockup 2026-12-09 on one condition — keep the CURRENT text
// sizes and weights — so these tests pin colours / classes / labels / safety, never font sizes.
// Run: node --test-force-exit --test test/turns-cards.test.js
import './setup-globals.js';
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { hydrate } from '../js/app/store.js';
import * as T from '../js/app/features/turns.js';
import { buildFixtureA, buildFixtureB } from './fixtures/turns-fixtures.js';
import { installFakeDom } from './fake-dom.js';
import { freezeTime } from './freeze-time.js';

const css = fs.readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');
const turnsSrc = fs.readFileSync(new URL('../js/app/features/turns.js', import.meta.url), 'utf8');
const count = (s, re) => (s.match(re) || []).length;
const render = snap => {
  hydrate(snap);
  const dom = installFakeDom(['turns-tech-grid', 'turns-date-btn-val', 'panel-turns']);
  try { T.renderTurnsTechGrid(); return dom.el('turns-tech-grid').innerHTML; } finally { dom.restore(); }
};
const cards = html => html.split('turns-filled-slot"').slice(1);
const cardOf = (html, name) => cards(html).find(c => c.includes('>' + name + '</span>') || c.includes('title="' + name + '"')) || '';

// ── pure helpers ──
test('turnsCardKey: paid / awaiting / done / in service / waiting → one key each (awaiting beats done)', () => {
  assert.equal(T.turnsCardKey('paid'), 'paid');
  assert.equal(T.turnsCardKey('awaiting'), 'await');
  assert.equal(T.turnsCardKey('complete'), 'done');
  assert.equal(T.turnsCardKey('inservice'), 'service');
  assert.equal(T.turnsCardKey('waiting'), 'wait');
  assert.equal(T.turnsCardKey(undefined), 'wait', 'unknown degrades to waiting, never throws');
});

test('turnsBadgeKind keeps the old pill precedence: estimate · half · bonus · "?" · counted', () => {
  assert.equal(T.turnsBadgeKind('full', '~3', true), 'est');
  assert.equal(T.turnsBadgeKind('half', '2.5', true), 'est', 'an estimate wins over half');
  assert.equal(T.turnsBadgeKind('half', '2.5', false), 'half');
  assert.equal(T.turnsBadgeKind('bonus', 'Bonus', false), 'bonus');
  assert.equal(T.turnsBadgeKind('unpriced', '?', false), 'q');
  assert.equal(T.turnsBadgeKind('full', '3', false), 'count');
});

test('turnsActionLabel: short words, never buttons — Assigned / Pay / Price / Paid; nothing while in service', () => {
  assert.deepEqual(['wait', 'service', 'done', 'await', 'paid'].map(T.turnsActionLabel), ['Assigned', '', 'Pay', 'Price', 'Paid']);
});

test('turnsTimerColor maps the shared timer colours to darker, contrast-safe ones and passes unknown colours through', () => {
  assert.equal(T.turnsTimerColor('#2a7a4f'), '#166534');
  assert.equal(T.turnsTimerColor('#b07a1a'), '#8a4b00');
  assert.equal(T.turnsTimerColor('#c0392b'), '#b91c1c');
  assert.equal(T.turnsTimerColor('#6b7280'), '#4b5563');
  assert.equal(T.turnsTimerColor('#123456'), '#123456');
});

test('turnsLinkLabel: "n/total" by assignment order, only when the ticket has 2+ assigned services', () => {
  const e = { assignments: [{ id: 'x', techId: 'a', assignedAt: 200 }, { id: 'y', techId: 'b', assignedAt: 100 }, { id: 'z', techId: null }] };
  assert.equal(T.turnsLinkLabel(e, e.assignments[1]), '1/2', 'earliest assignment is 1');
  assert.equal(T.turnsLinkLabel(e, e.assignments[0]), '2/2');
  assert.equal(T.turnsLinkLabel({ assignments: [{ techId: 'a' }] }, { techId: 'a' }), '', 'a single service shows no link');
  assert.equal(T.turnsLinkLabel({}, {}), '', 'garbage never throws');
});

// ── rendered cards ──
test('cards: fill + border come from state CLASSES (no inline background colour), one direct <button>', () => {
  const html = render(buildFixtureA());
  assert.ok(cards(html).length >= 15);
  for (const c of cards(html)) {
    assert.match(c, /^[^>]*>\s*<button [^>]*class="[^"]*\bturns-card tc-(wait|service|done|await|paid)\b/, 'every card is a .turns-card with a state class');
    assert.ok(!/<button[^>]*style="[^"]*background:/.test(c), 'no inline fill on the card button');
  }
});

test('cards: state class matches the service state, with the right short label', () => {
  const html = render(buildFixtureA());
  const at = (name, cls, label) => {
    const c = cardOf(html, name);
    assert.ok(c, name + ' card exists');
    assert.ok(c.includes('tc-' + cls), name + ' should be tc-' + cls);
    if (label) assert.ok(new RegExp('turns-card-act[^>]*>' + label + '<').test(c), name + ' label "' + label + '"');
    else assert.ok(!/turns-card-act/.test(c), name + ' has no action label');
  };
  at('Wendy Ratcliffe', 'service', '');
  at("Wendy&#39;s Daughter".replace('&#39;', "'"), 'done', 'Pay');
  at('Wendy Jr', 'await', 'Price');
  at('Emily Torres', 'wait', 'Assigned');
  at('Toni Miranda', 'paid', 'Paid');
});

test('cards: badge kind classes — counted, estimate (~), "?" and bonus', () => {
  const html = render(buildFixtureA());
  assert.ok(/turns-bdg k-count[^>]*>1\.5</.test(cardOf(html, 'Gus Lim')), 'Gus Lim is a counted 1.5 (after Cindy\'s paid half turn)');
  assert.ok(/turns-bdg k-est[^>]*>~1</.test(cardOf(html, 'Dana Fox')), 'Dana Fox is an estimate');
  assert.ok(/turns-bdg k-q[^>]*>\?</.test(cardOf(html, 'Pat Lo')), 'Pat Lo is "?"');
  assert.ok(/turns-bdg k-bonus[^>]*>Bonus</.test(cardOf(html, 'Elena Cruz')), 'Elena Cruz is Bonus');
});

test('cards: the cumulative turn count is wall-clock independent — a tech reads 1.5, not 2, in the hour after midnight', () => {
  // Regression: the old fixture anchored timestamps to Date.now() with a flat "00:01 today" floor, so in
  // the ~hour after local midnight several same-tech assignments collapsed to one identical ms. The tied
  // sort key fell back to insertion order and the cumulative counter mis-added (Gus Lim read 2, not 1.5).
  const restore = freezeTime(new Date(2026, 5, 15, 0, 30, 0));   // 00:30 local — inside the old clamp window
  try {
    assert.ok(/turns-bdg k-count[^>]*>1\.5</.test(cardOf(render(buildFixtureA()), 'Gus Lim')),
      'Gus Lim stays a counted 1.5 even when the suite runs just after midnight');
  } finally { restore(); }
});

test('cards: a customer with two services gets "1/2" and "2/2" link chips; a single service gets none', () => {
  const html = render(buildFixtureA());
  const labels = cards(html).filter(c => c.includes('>Emily Torres</span>')).map(c => (c.match(/turns-link[^>]*>(\d\/\d)</) || [])[1]);
  assert.deepEqual(labels.sort(), ['1/2', '2/2']);
  assert.ok(!/turns-link/.test(cardOf(html, 'Carl Wu')));
});

test('cards: the party letter keeps its group colour; the Appt pill appears on ANY card from an appointment', () => {
  const snap = buildFixtureA();
  snap.state.queue.find(e => e.name === 'Wendy Ratcliffe').isAppointment = true;
  const html = render(snap);
  assert.ok(/turns-party[^>]*>A</.test(cardOf(html, 'Wendy Ratcliffe')), 'party letter A');
  assert.ok(/turns-appt[^-][^>]*>[^<]*<[^>]*>[^<]*<\/span>Appt|Appt<\/span>/.test(cardOf(html, 'Wendy Ratcliffe')), 'in-service appointment card shows Appt');
  assert.ok(!/Appt/.test(cardOf(html, 'Carl Wu')), 'non-appointment card has none');
});

test('cards: a customer name, service label and station are ESCAPED (kiosk-typed names reach innerHTML)', () => {
  const snap = buildFixtureA();
  const e = snap.state.queue.find(x => x.name === 'Carl Wu');
  e.name = '<img src=x onerror=alert(1)>';
  e.assignments[0].station = '<b>M1</b>';
  const html = render(snap);
  assert.ok(!html.includes('<img src=x'), 'raw name markup must not reach the grid');
  assert.ok(!html.includes('<b>M1</b>'), 'raw station markup must not reach the grid');
});

// ── empty slots ──
test('empty slots: every lane keeps 5+ dashed drop zones, and ONLY the first one shows the "Assign / Skip" label', () => {
  const html = render(buildFixtureA());
  const rows = html.split('<div class="turns-tech-row').slice(1);
  for (const r of rows) {
    const zones = count(r, /turns-drop-zone/g);
    assert.ok(zones >= 1);
    assert.ok(count(r, /turns-empty-slot/g) === zones, 'each drop zone holds one empty slot');
    assert.ok(count(r, /Assign \/ Skip/g) <= 1, 'label only on the first empty slot');
    assert.ok(count(r, /Assign \/ Skip/g) === 1, 'the first empty slot is labelled');
    assert.ok(count(r, /turns-filled-slot|turns-drop-zone|turns-skip-card/g) >= 5 - count(r, /turns-appt-card/g), 'lane is still a drop zone: 5+ tiles');
  }
});

test('skipped turn card: restyled, keeps its undo ✕ and the time', () => {
  const snap = buildFixtureA();
  snap.state.config.turns_skips = [{ id: 'skip-1', techId: 't-lee', at: new Date().toISOString() }];
  const html = render(snap);
  assert.equal(count(html, /turns-skip-card/g), 1);
  assert.ok(/removeTurnSkip\('skip-1'\)/.test(html));
  assert.ok(/Turn passed · no customer/.test(html));
});

// ── appointment reminder card ──
test('appointment reminder card: indigo while upcoming, red when late — never the amber Waiting colour', () => {
  const soon = T.turnsDueNoteCard({ startMs: Date.now() + 20 * 60000, name: 'Jo <b>Lee</b>', svc: 'WPedi' }, 20, 66);
  assert.ok(/turns-appt-card(?! is-late)/.test(soon) && !/is-late/.test(soon));
  assert.ok(/Next appt/.test(soon) && /in 20m/.test(soon));
  assert.ok(!soon.includes('<b>Lee</b>'), 'name escaped');
  const late = T.turnsDueNoteCard({ startMs: Date.now() - 5 * 60000, name: 'Jo', svc: 'WPedi' }, -5, 66);
  assert.ok(/turns-appt-card is-late/.test(late) && /Late appt/.test(late) && /5m late/.test(late));
  for (const h of [soon, late]) assert.ok(!/#fff7e6|#f5a623|#ffd9d9/i.test(h), 'old inline amber/pink colours are gone');
});

// ── CSS / code tripwires ──
test('≤1024px bug fix: only the slot WRAPPERS shrink to 130px — the turn badge / party chip no longer do', () => {
  assert.ok(!/\.turns-slot-row\s+\.flex-shrink-0\s*\{/.test(css), 'descendant selector (matched the badge) must be gone');
  assert.ok(/\.turns-slot-row\s*>\s*\.flex-shrink-0\s*\{\s*width:\s*130px/.test(css), 'direct-child rule present');
});

test('no backdrop-filter on rows or cards (blur stays on modals/popovers)', () => {
  for (const sel of ['.turns-card', '.turns-tech-row', '.turns-skip-card', '.turns-appt-card', '.turns-empty-slot']) {
    const rules = css.match(new RegExp(sel.replace('.', '\\.') + '[^{]*\\{[^}]*\\}', 'g')) || [];
    for (const r of rules) assert.ok(!/backdrop-filter/.test(r), sel + ' must not blur: ' + r.slice(0, 80));
  }
});

test('the drag clone gets an explicit turns-drag-clone class (it lives on <body>, outside #panel-turns)', () => {
  assert.ok(/dragClone\.classList\.add\('turns-drag-clone'\)|turns-drag-clone/.test(turnsSrc));
});

test('empty-slot hover styles sit inside @media (hover:hover) so a touch never leaves a stuck hover', () => {
  const rule = (css.match(/\.turns-empty-slot:hover[^{]*\{[^}]*\}/) || [''])[0];
  assert.ok(rule, 'a hover rule exists');
  const idx = css.indexOf(rule);
  const before = css.slice(Math.max(0, idx - 400), idx);
  assert.ok(/@media\s*\(hover:\s*hover\)\s*\{[^}]*$/.test(before.replace(/\/\*[\s\S]*?\*\//g, '')) || /@media\s*\(hover:\s*hover\)/.test(before), 'hover rule is inside the media query');
  assert.ok(!/hover:border-primary|hover:bg-primary/.test(turnsSrc.split('turns-empty-slot')[1]?.slice(0, 600) || ''), 'no Tailwind hover: utilities on the empty slot');
});

// ── Slice 3b: the past-day view is built from SHARED classes only ──
// It is a record of what was billed, not a live surface: no drop zones, no drag, no status menu, no assign, no
// skip handlers, no resizer. A leaked live hook here would make a past day look (and behave) draggable.
const yesterdayNoon = () => { const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(12, 0, 0, 0); return d; };
const pastDayHtml = (mutate) => {
  const snap = buildFixtureA();
  const day = yesterdayNoon();
  const recs = snap.state.queue.filter(e => e.status === 'paid').map(e => ({ ...e, checkinTime: day.toISOString() }));
  if (mutate) mutate(recs);
  hydrate(snap);
  const dom = installFakeDom(['turns-tech-grid', 'turns-date-btn-val', 'panel-turns', 'turns-waiting-list', 'turns-active-list', 'turns-billed-bar', 'turns-side-panel']);
  const prev = window.buildCombinedRecords;
  window.buildCombinedRecords = () => recs;
  try {
    const pad = n => String(n).padStart(2, '0');
    T.loadTurnsHistory(`${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`);
    return { grid: dom.el('turns-tech-grid').innerHTML, side: dom.el('turns-waiting-list').innerHTML, bar: dom.el('turns-billed-bar').innerHTML };
  } finally { window.buildCombinedRecords = prev; T.clearTurnsHistory?.call?.(null); dom.restore(); }
};

test('past day: rows use the shared technician cell + paid-grey cards, and NO live-surface hooks leak in', () => {
  const { grid } = pastDayHtml();
  assert.ok(count(grid, /turns-tech-row/g) >= 3, 'tech rows render');
  assert.ok(count(grid, /turns-tech-cell/g) >= 3 && count(grid, /turns-card tc-paid/g) >= 5, 'shared classes used');
  for (const banned of ['turns-filled-slot', 'turns-drop-zone', 'turns-empty-slot', 'data-entry-id', 'data-tech-id', 'turns-seam', 'showTechStatusMenu', 'openTurnsAssign', 'removeTurnSkip', 'turns-skip-card', 'showGroupAssignModal', 'data-hk', 'data-group', 'data-party', 'data-link', 'is-hover', 'is-spot']) {
    assert.ok(!grid.includes(banned), 'past-day markup must not contain ' + banned);
  }
});

test('past day: counters show the day\'s turns, "$N billed" stays under the name, and the time-only meta line has no live timers', () => {
  const { grid } = pastDayHtml();
  assert.ok(/turns-billed[^>]*>\$\d+ billed</.test(grid));
  assert.ok(!/turns-card-act/.test(grid), 'no Pay/Price/Assigned labels on a past day');
  assert.ok(!/turns-appt[ "]/.test(grid.replace(/turns-appt-card/g, '')), 'no live Appt pill on a past day');
});

test('past day: customer names are escaped', () => {
  const { grid } = pastDayHtml(recs => { recs[0].name = '<script>alert(1)</script>'; });
  assert.ok(!grid.includes('<script>alert(1)'), 'raw script tag must not reach the grid');
});

test('past day: the sidebar says "Today" and the Services-billed bar is hidden', () => {
  const { side, bar } = pastDayHtml();
  assert.ok(/<div class="turns-side-today">[^]*?Today<\/div>/.test(side), 'Today tag present');
  assert.equal(bar.replace(/<[^>]*>/g, '').trim(), '', 'billed bar hidden on a past day');
});

// ── Color key / App guide (release rule: any colour or wording change updates both in the SAME release) ──
test('Color key "Turns board" section is built from the real classes + palette, so it cannot drift', () => {
  const html = T.turnsColorKeyHtml();
  for (const w of ['Available', 'Working now', 'On break', 'Off', 'Assigned']) assert.ok(new RegExp('>' + w + '[ <]').test(html), 'technician status "' + w + '"');
  for (const k of ['tc-wait', 'tc-service', 'tc-done', 'tc-await', 'tc-paid']) assert.ok(html.includes(k), 'card state ' + k);
  for (const k of ['k-count', 'k-half', 'k-bonus', 'k-est', 'k-q']) assert.ok(html.includes(k), 'badge kind ' + k);
  for (const w of ['Waiting', 'In service', 'Done', 'Awaiting price', 'Paid']) assert.ok(html.includes(w), 'state word ' + w);
  assert.ok(html.includes('turns-appt-card') && html.includes('is-late'), 'both reminder colours');
  assert.ok(!/id="/.test(html), 'no ids inside the legend (it can be rendered more than once)');
});

test('Color key modal has a host for it and openColorKey fills it', () => {
  const index = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const main = fs.readFileSync(new URL('../js/app/main.js', import.meta.url), 'utf8');
  assert.ok(/id="color-key-turns"/.test(index), 'host div in the modal');
  const open = (main.match(/function openColorKey\(\)[^\n]*/) || [''])[0];
  assert.ok(open.includes('color-key-turns') && open.includes('turnsColorKeyHtml'), 'openColorKey fills the host from turnsColorKeyHtml');
});

test('App guide describes the new Turns board (both the full guide and the quick reference)', () => {
  const guide = fs.readFileSync(new URL('../js/app/features/guide.js', import.meta.url), 'utf8');
  assert.ok((guide.match(/Assign to/g) || []).length >= 1, 'mentions the "Assign to <technician>" button');
  assert.ok((guide.match(/1\/2/g) || []).length >= 2, '"1/2" link chip explained in both guides');
  assert.ok((guide.match(/Done &amp; Awaiting price/g) || []).length >= 1, 'names the three sidebar sections');
});

test('a counted badge is never colourless: the legend wraps it in a state class and the CSS has a fallback', () => {
  assert.ok(/tc-service[^>]*>\s*<span class="turns-bdg k-count/.test(T.turnsColorKeyHtml()), 'legend counted badge sits inside a state class');
  assert.ok(/\.turns-bdg\.k-count\s*\{\s*background:\s*var\(--tc-badge,\s*#/.test(css), 'fallback colour when no card state wraps it');
});

// ── Review round 1 fixes ──
const HOSTILE = '<img src=x onerror=alert(1)>';
const sidebarHtml = snap => {
  hydrate(snap);
  const dom = installFakeDom(['turns-waiting-list', 'turns-active-list', 'turns-billed-bar', 'turns-side-panel', 'turns-date-btn-val']);
  try { T.renderTurnsQueue(); return dom.el('turns-waiting-list').innerHTML + dom.el('turns-active-list').innerHTML; } finally { dom.restore(); }
};

test('sidebar: a kiosk-typed party label / name / service never reaches innerHTML raw', () => {
  const snap = buildFixtureA();
  const e = snap.state.queue.find(x => x.name === 'Emily Torres');
  e.groupId = 'g-x'; e.groupColor = '#0f766e'; e.groupLabel = HOSTILE + ' (primary)';
  e.name = HOSTILE + ' name';
  const html = sidebarHtml(snap);
  assert.ok(!html.includes('<img src=x'), 'raw markup reached the sidebar');
  assert.ok(html.includes('&lt;img'), 'the text is still shown, escaped');
});

test('sidebar: a waiting ticket with a missing name does not blank the whole sidebar', () => {
  const snap = buildFixtureA();
  snap.state.queue.find(x => x.name === 'Pat Lo').name = undefined;
  const html = sidebarHtml(snap);
  assert.ok(html.includes('Emily Torres') && html.includes('Maya Lin'), 'other cards still render');
});

test('"+" slot picker (openTurnsAssign): customer name, service label and technician name are escaped', () => {
  const snap = buildFixtureA();
  const e = snap.state.queue.find(x => x.name === 'Sophia R.');
  e.name = HOSTILE;
  snap.state.config.services.find(s => s.id === 'wped').label = '<b>WPedi</b>';
  snap.state.config.staff.find(s => s.id === 't-lee').name = '<i>Lee</i>';
  hydrate(snap);
  const dom = installFakeDom(['turns-assign-list', 'turns-assign-label', 'turns-assign-modal']);
  const modal = dom.el('turns-assign-modal');
  try {
    T.openTurnsAssign('t-lee', 0);
    const html = dom.el('turns-assign-list').innerHTML + dom.el('turns-assign-label').textContent;
    assert.ok(!html.includes('<img src=x') && !html.includes('<b>WPedi</b>'), 'raw name / service reached the picker');
    assert.ok(html.includes('&lt;img'), 'name shown escaped');
  } finally { dom.restore(); }
});

test('card: with a party letter AND a "1/2" chip the chip moves to the meta line (the name keeps its room); without a party it stays by the name', () => {
  const snap = buildFixtureA();
  const e = snap.state.queue.find(x => x.name === 'Emily Torres');
  const nameRow = c => (c.match(/<div class="flex items-center justify-between gap-0\.5 mb-0\.5">[\s\S]*?<\/span><\/div>/) || [''])[0];
  let html = render(snap);
  const plain = cards(html).find(c => c.includes('>Emily Torres</span>'));
  assert.ok(/turns-link/.test(nameRow(plain)), 'no party: chip stays beside the name');
  e.groupId = 'g-t'; e.groupColor = '#0f766e';
  html = render(snap);
  const both = cards(html).find(c => c.includes('>Emily Torres</span>'));
  assert.ok(/turns-party/.test(nameRow(both)) && !/turns-link/.test(nameRow(both)), 'party letter stays by the name, chip is gone from the name row');
  assert.ok(/turns-link[^>]*>\d\/2</.test(both), 'chip still on the card (meta line)');
});

test('Appt pill is a CLASS (Large text can scale it), not an inline 8px style', () => {
  const snap = buildFixtureA(); snap.state.queue.find(x => x.name === 'Wendy Ratcliffe').isAppointment = true;
  const c = cardOf(render(snap), 'Wendy Ratcliffe');
  assert.ok(/<span class="turns-appt" title="Booked appointment">/.test(c), 'pill carries the class and no inline style');
  assert.ok(!/font-size:8px/.test(c));
});

test('Large text also scales the chips that carry no text-[Npx] class', () => {
  for (const sel of ['.turns-link', '.turns-party', '.turns-appt', '.turns-ctr-q']) assert.ok(new RegExp('#panel-turns\\.turns-large\\s+' + sel.replace('.', '\\.') + '\\s*\\{').test(css), sel + ' has a Large-text rule');
});

test('touch: Assign button is finger-sized on coarse pointers; skip ✕ is labelled and padded; hover styles only on real pointers', () => {
  assert.ok(/@media \(pointer: coarse\) \{ \.turns-assign-btn \{ min-height: (4\d|[5-9]\d)px; \} \}/.test(css), 'assign button ≥40px on touch');
  assert.ok(/@media \(pointer: coarse\) \{ \.turns-skip-x \{ padding: 12px; \} \}/.test(css));
  const snap = buildFixtureA(); snap.state.config.turns_skips = [{ id: 'skip-1', techId: 't-lee', at: new Date().toISOString() }];
  const html = render(snap);
  assert.ok(/class="turns-skip-x"[^>]*>|aria-label="Remove skipped turn" class="turns-skip-x"/.test(html) && /aria-label="Remove skipped turn"/.test(html));
  assert.ok(!/hover:opacity-70/.test(html), 'no Tailwind hover utility on the ✕');
  // v6.40: the sidebar cards' old :hover darken became the JS mouse-only lift (test/turns-hover.test.js) — never a bare :hover.
  assert.ok(!/\.turns-side-card:hover/.test(css), 'sidebar cards lift via .is-hover now, not :hover');
  for (const sel of ['.turns-assign-btn:hover', '.turns-skip-x:hover', '.turns-seam:hover::after']) {
    const re = new RegExp('(^|\\n)\\s*' + sel.replace(/[.:]/g, m => '\\' + m));
    assert.ok(!re.test(css), sel + ' must live inside @media (hover: hover)');
    assert.ok(css.includes('@media (hover: hover) { ' + sel), sel + ' is wrapped in the hover media query');
  }
});

test('the sidebar card no longer uses a Tailwind hover utility (it could stay dimmed after a tap on iOS)', () => {
  assert.ok(!/hover:brightness-95/.test(turnsSrc));
});

test('Totals OFF hides the billed bar on the LIVE board too (privacy wiring, not just the helper)', () => {
  const prev = localStorage.getItem('muse_turns_totals');
  try {
    localStorage.setItem('muse_turns_totals', '0');
    const off = T.turnsBilledBarHtml(591, { show: false });
    assert.equal(off, '');
    const src = turnsSrc.replace(/\r/g, '');
    assert.ok(/turnsBilledBarHtml\(turnsBilledTodayTotal\(\), \{ show: _turnsTotalsShow && !turnsViewingHistory \}\)/.test(src), 'the live bar is gated by the Totals flag AND the past-day flag');
    assert.ok(/let _turnsTotalsShow = localStorage\.getItem\('muse_turns_totals'\) !== '0'/.test(src), 'the flag is read from the saved device setting');
  } finally { prev == null ? localStorage.removeItem('muse_turns_totals') : localStorage.setItem('muse_turns_totals', prev); }
});

test('Color key: card words are in the rows, the counter square and the Next mark are explained, and the "?" chip has a state to read its colours from', () => {
  const html = T.turnsColorKeyHtml();
  for (const w of ['“Assigned”', '“Pay”', '“Price”', '“Paid”', 'has a waiting customer', 'whose turn is next', 'The small square beside a technician', 'Skipped']) assert.ok(html.includes(w), 'legend mentions ' + w);
  assert.ok(/tc-paid[^>]*>\s*<span class="turns-bdg k-q/.test(html), '"?" badge sits inside a state class');
  assert.ok(!/colour/i.test(html), 'American spelling (the dialog is titled "Color key")');
});

test('guide wording: no false promise of dropping on the whole row, no "next technician", American spelling', () => {
  const guide = fs.readFileSync(new URL('../js/app/features/guide.js', import.meta.url), 'utf8');
  assert.ok(!/onto a technician's row/.test(guide), 'only the boxes accept a drop');
  assert.ok(!/to the next technician/.test(guide));
  assert.ok(!/coloured|rose <em>/.test(guide), 'American spelling, and "red" not "rose"');
  assert.ok(!/The same dot\/pill\/accent appears identically on Queue, Turns, and Floor cards/.test(guide));
});

// ── Final senior review: hardening + wording ──
const turnsSrcLF = () => fs.readFileSync(new URL('../js/app/features/turns.js', import.meta.url), 'utf8').replace(/\r/g, '');

test('drag: edge auto-scroll waits for the pointer to actually MOVE (a long-press pick-up near an edge must not scroll the board)', () => {
  const src = turnsSrcLF();
  assert.ok(/let dragMoved = false/.test(src), 'a moved flag exists');
  assert.ok(/dragMoved = false;[\s\S]{0,400}lastPt = \{ x: rect\.left/.test(src), 'startDrag resets it');
  assert.ok(/lastPt = \{ x: e\.clientX, y: e\.clientY \}; *dragMoved = true/.test(src) || /dragMoved = true;[\s\S]{0,120}lastPt = \{ x: e\.clientX/.test(src), 'a real pointermove sets it');
  assert.ok(/if \(grid && dragMoved\)/.test(src), 'dragTick only edge-scrolls after movement');
});

test('status-menu big avatar escapes the photo URL and the initial (pre-existing innerHTML)', () => {
  const src = turnsSrcLF();
  assert.ok(/<img src="\$\{escHtml\(st\.photo\)\}"/.test(src));
  assert.ok(/\$\{escHtml\(String\(st\.name \|\| '\?'\)\.charAt\(0\)\.toUpperCase\(\)\)\}<\/div>/.test(src));
});

test('technician cell: the status-button label says "next up" when it is (the visible Next badge is inside aria-label-overridden content); the resize seam is not announced as a control', () => {
  const snap = buildFixtureA();
  const html = render(snap);
  assert.ok(/aria-label="[^"]*, next up[^"]*"/.test(html), 'the next-up technician announces it');
  assert.equal((html.match(/, next up/g) || []).length, 1, 'only ONE technician is next up');
  assert.ok(!/role="separator"/.test(html) && !/Resize technician column/.test(html), 'a mouse-only handle is aria-hidden, not a labelled separator');
  assert.ok(/class="turns-seam" aria-hidden="true"/.test(html));
});

test('Settings copy matches the board: ONE add-on cell per technician, the rest roll into "+b"', () => {
  const s = fs.readFileSync(new URL('../js/app/features/settings.js', import.meta.url), 'utf8');
  assert.ok(!/Shows the first 3 services in the list above as their own per-tech counters/.test(s));
  assert.ok(/first of these services a technician does as its own counter/.test(s) && /counted in the “\+b” total/.test(s));
});

test('guide: "Assign to <name>" assigns FIRST and then opens Assign & Price (it does not wait for a confirm)', () => {
  const guide = fs.readFileSync(new URL('../js/app/features/guide.js', import.meta.url), 'utf8');
  assert.ok(!/so you can confirm or change it/.test(guide));
  assert.ok(/assigns that technician and opens the Assign &amp; Price window/.test(guide));
});

test('touch: the skip ✕ hit area is >= 39px (15px icon + 12px padding each side)', () => {
  assert.ok(/@media \(pointer: coarse\) \{ \.turns-skip-x \{ padding: 12px; \} \}/.test(css));
});
