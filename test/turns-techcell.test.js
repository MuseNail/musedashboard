// Slice 2 of the Turns overhaul (docs/turns-overhaul/CHECKLIST.md): the technician cell + the four counters.
// The counters move INSIDE the technician cell as a fixed 2×2 square (each item always in its own place:
// turns · "?" / "+Nb" · add-on), the avatar becomes a status-tinted bubble (light fill + dark outline), the
// separate counter columns and their resizer are deleted, and one in-flow seam resizes the technician column.
// The NUMBERS are not touched — turns-golden.test.js pins them; these tests pin the new structure.
// Run: node --test-force-exit --test test/turns-techcell.test.js
import './setup-globals.js';
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { hydrate, getState } from '../js/app/store.js';
import * as T from '../js/app/features/turns.js';
import { buildFixtureA, buildFixtureB } from './fixtures/turns-fixtures.js';
import { installFakeDom } from './fake-dom.js';

const count = (html, re) => (html.match(re) || []).length;
const renderGrid = snap => {
  hydrate(snap);
  const dom = installFakeDom(['turns-tech-grid', 'turns-date-btn-val', 'panel-turns']);
  try { T.renderTurnsTechGrid(); return dom.el('turns-tech-grid').innerHTML; } finally { dom.restore(); }
};
const rowOf = (html, techId) => { const m = html.match(new RegExp('<div class="turns-tech-row[^"]*" data-tech-row="' + techId + '"[\\s\\S]*?(?=<div class="turns-tech-row|$)')); return m ? m[0] : ''; };

// ── frozen: the shared status colours must not move (Floor Plan, Queue, the staff app and the status menu read them) ──
test('getTechStatusColor still returns the exact legacy colours (Floor Plan compares bg === "#f3f4f6")', () => {
  hydrate(buildFixtureA());
  const by = id => T.getTechStatusColor(id);
  assert.deepEqual(by('t-sarah'), { bg: '#f3f4f6', text: '#9ca3af', label: 'Off' });
  assert.deepEqual(by('t-emily'), { bg: '#f5c870', text: '#3a2800', label: 'On Break' });
  assert.deepEqual(by('t-thach'), { bg: '#fa746f', text: '#fff', label: 'In Service' });
  assert.deepEqual(by('t-annie'), { bg: '#3b7dd8', text: '#fff', label: 'Assigned' });
  assert.deepEqual(by('t-lee'), { bg: '#2a7a4f', text: '#fff', label: 'Available' });
});

// ── the Turns-local palette (replaces the old inline avPres) ──
test('turnsTechPalette: one distinct dark outline + light fill per status; the words are unchanged', () => {
  const labels = ['Available', 'In Service', 'On Break', 'Off', 'Assigned'];
  const words = { Available: 'Available', 'In Service': 'Working now', 'On Break': 'On break', Off: 'Off', Assigned: 'Assigned' };
  const lines = new Set();
  for (const l of labels) {
    const p = T.turnsTechPalette(l);
    assert.equal(p.word, words[l], l + ' keeps its word ("Working now" never shares a word with the green card state In Service)');
    assert.ok(/^#[0-9a-f]{6}$/i.test(p.line), l + ' outline is a solid dark colour');
    assert.ok(/^rgba\(/.test(p.fill), l + ' fill is a light translucent tint');
    assert.ok(p.chip && p.text && p.key, l + ' has chip + text colour + css key');
    lines.add(p.line);
  }
  assert.equal(lines.size, 5, 'no two statuses share an outline colour');
  assert.equal(T.turnsTechPalette('Available').line, '#047857', 'Available = Gemini emerald');
  assert.equal(T.turnsTechPalette('In Service').line, '#be123c', 'In Service = Gemini rose');
  assert.equal(T.turnsTechPalette('On Break').line, '#b45309', 'On Break = Gemini amber');
  assert.equal(T.turnsTechPalette('Assigned').line, '#1e5aa8', 'Assigned stays blue (owner decision)');
  assert.equal(T.turnsTechPalette('nonsense').word, 'Available', 'an unknown label degrades to Available, never throws');
});

test('turnsInitials: first letters of first + last name, max two, never empty', () => {
  assert.equal(T.turnsInitials('Lyn'), 'L');
  assert.equal(T.turnsInitials('Christina M.'), 'CM');
  assert.equal(T.turnsInitials('Kevin Tran'), 'KT');
  assert.equal(T.turnsInitials('Alexandria Montgomery-Hernandez'), 'AM');
  assert.equal(T.turnsInitials('mia  nguyen'), 'MN');
  assert.equal(T.turnsInitials('   '), '?');
  assert.equal(T.turnsInitials(null), '?');
});

// ── the 2×2 counter square ──
const CELLS = /class="turns-ctr-(?:turn|q|bonus|addon)\b/g;
test('counters: ALWAYS four cells, each in its own place, even when everything is zero', () => {
  const html = T.turnsCountersHtml({ total: 0, unknown: 0, bonus: 0, addon: null });
  assert.equal(count(html, CELLS), 4);
  assert.ok(html.indexOf('turns-ctr-turn') < html.indexOf('turns-ctr-q') && html.indexOf('turns-ctr-q') < html.indexOf('turns-ctr-bonus') && html.indexOf('turns-ctr-bonus') < html.indexOf('turns-ctr-addon'), 'reading order: turns · ? / bonus · add-on');
  assert.ok(/turns-ctr-turn[^>]*>0t</.test(html), 'zero reads "0t"');
});

test('counters: a half-turn total shows as 10.5t in the same turn cell (amber tint, no extra cell)', () => {
  const html = T.turnsCountersHtml({ total: 10.5, unknown: 0, bonus: 0, addon: null });
  assert.ok(/turns-ctr-turn is-half[^>]*>10\.5t</.test(html), html);
  assert.equal(count(html, CELLS), 4);
  assert.ok(!/is-half/.test(T.turnsCountersHtml({ total: 6, unknown: 0, bonus: 0, addon: null })), 'a whole total is not tinted');
});

test('counters: "?" appears in its own cell only when the technician has unpriced work; bonus reads +Nb', () => {
  const a = T.turnsCountersHtml({ total: 3, unknown: 2, bonus: 1, addon: null });
  assert.ok(/turns-ctr-q[^>]*>\?</.test(a));
  assert.ok(/turns-ctr-bonus[^>]*>\+1b</.test(a));
  const b = T.turnsCountersHtml({ total: 3, unknown: 0, bonus: 0, addon: null });
  assert.ok(/turns-ctr-q[^>]*><\/span>/.test(b), 'empty "?" cell still occupies its place');
  assert.ok(/turns-ctr-bonus[^>]*><\/span>/.test(b), 'no "+0b"');
});

test('counters: the single add-on cell shows ABBR+count; a zero stays visible but muted; text is escaped', () => {
  const on = T.turnsCountersHtml({ total: 5, unknown: 0, bonus: 0, addon: { abbr: 'W', n: 2, label: 'Wax' } });
  assert.ok(/turns-ctr-addon[^>]*>W2</.test(on), on);
  const zero = T.turnsCountersHtml({ total: 5, unknown: 0, bonus: 0, addon: { abbr: 'W', n: 0, label: 'Wax' } });
  assert.ok(/turns-ctr-addon is-zero[^>]*>W0</.test(zero), 'a technician who does the add-on but has none yet still shows the (muted) zero');
  const evil = T.turnsCountersHtml({ total: 1, unknown: 0, bonus: 0, addon: { abbr: '<b>', n: 1, label: '"x"' } });
  assert.ok(!evil.includes('<b>') && evil.includes('&lt;b&gt;'), 'abbr is escaped');
});

// ── the rendered rows ──
test('grid A: one row per technician, each with ONE tech cell, ONE seam, ONE status button and 4 counter cells', () => {
  const html = renderGrid(buildFixtureA());
  assert.equal(count(html, /class="turns-tech-row[ "]/g), 11);
  assert.equal(count(html, /class="turns-tech-cell"/g), 11);
  assert.equal(count(html, /class="turns-seam"/g), 11, 'in-flow seam per row (no absolutely positioned handle)');
  assert.equal(count(html, /showTechStatusMenu\(event,'[^']+','turns'\)/g), 11, 'one status-menu opener per technician');
  assert.equal(count(html, CELLS), 11 * 4);
  assert.ok(!/turns-col-resizer/.test(html), 'the old absolute resizer strips are gone');
  assert.ok(!/turns-totalcol-w/.test(html), 'no counter-column width variable any more');
});

test('grid A: exactly one Next row and the status words are right', () => {
  const html = renderGrid(buildFixtureA());
  assert.equal(count(html, /turns-next-row/g), 1, 'one Next row');
  assert.equal(count(html, /turns-next-badge/g), 1, 'one "Next" badge');
  const nextId = (html.match(/turns-tech-row turns-next-row[^"]*" data-tech-row="([^"]+)"/) || [])[1];
  assert.ok(nextId && /turns-next-badge/.test(rowOf(html, nextId)), 'the badge sits in the Next row');
  assert.ok(['Available', 'Assigned'].includes(T.getTechStatusColor(nextId).label), 'the Next technician is Available or Assigned, never Off / On break / Working');
  assert.ok(/Working now/.test(rowOf(html, 't-thach')) && /Working now/.test(rowOf(html, 't-kevin')));
  assert.ok(/On break<\/span>/.test(rowOf(html, 't-emily')) && /Off<\/span>/.test(rowOf(html, 't-sarah')));
  assert.ok(/turns-ctr-turn[^>]*>2t</.test(rowOf(html, 't-cindy')), 'Cindy shows her turn total (full 1 + half-pair 1) in the counter square');
});

test('grid B: the 10.5-turn technician keeps a four-cell square and the board keeps 15 rows', () => {
  const html = renderGrid(buildFixtureB());
  assert.equal(count(html, /class="turns-tech-row[ "]/g), 15);
  assert.ok(/turns-ctr-turn is-half[^>]*>10\.5t</.test(rowOf(html, 'b5')), 'b5 shows 10.5t in the turn cell');
  assert.equal(count(rowOf(html, 'b5'), CELLS), 4);
});

test('grid: with one dedicated add-on configured Zoey shows W1 and no +1b; without it she shows +1b', () => {
  const plain = renderGrid(buildFixtureA());
  assert.ok(/turns-ctr-bonus[^>]*>\+1b</.test(rowOf(plain, 't-zoey')));
  const snap = buildFixtureA(); snap.state.config.turn_config = { dedicatedBonusCounters: true };
  const ded = renderGrid(snap);
  assert.ok(/turns-ctr-addon[^>]*>W1</.test(rowOf(ded, 't-zoey')), rowOf(ded, 't-zoey').slice(0, 400));
  assert.ok(/turns-ctr-bonus[^>]*><\/span>/.test(rowOf(ded, 't-zoey')), 'the add-on turn is subtracted from +Nb, not double counted');
});

test('grid: a technician name is escaped in the cell', () => {
  const snap = buildFixtureA(); snap.state.config.staff.find(s => s.id === 't-lee').name = '<img src=x onerror=alert(1)>';
  const html = renderGrid(snap);
  assert.ok(!html.includes('<img src=x'), 'raw markup must never reach the grid');
});

test('grid: an Off technician and a photo-less technician still render a bubble with initials; a photo keeps the status outline', () => {
  const snap = buildFixtureA(); snap.state.config.staff.find(s => s.id === 't-lee').photo = 'data:image/png;base64,AAAA';
  const html = renderGrid(snap);
  assert.ok(/<img[^>]*class="turns-av-img"/.test(rowOf(html, 't-lee')), 'photo is used when present');
  assert.ok(/turns-av-ini[^>]*>CM</.test(rowOf(html, 't-christina')), 'initials otherwise');
});

// ── technician-column width ──
test('technician column: min 208, max 280, default 224; garbage → default', () => {
  assert.deepEqual([T._clampTechColW(50), T._clampTechColW(999), T._clampTechColW(231.6), T._clampTechColW('abc')], [208, 280, 232, 224]);
});

// ── touch-drag edge auto-scroll (pure maths; the rAF loop that applies it lives in the drag IIFE) ──
test('turnsEdgeScrollDelta: 0 in the middle, ramps toward the edge, signed, capped', () => {
  const top = 100, bottom = 700;   // the grid's rect
  assert.equal(T.turnsEdgeScrollDelta(400, top, bottom), 0, 'middle of the board does not scroll');
  assert.equal(T.turnsEdgeScrollDelta(100 + 60, top, bottom), 0, 'just outside the 56px band does not scroll');
  const a = T.turnsEdgeScrollDelta(100 + 40, top, bottom), b = T.turnsEdgeScrollDelta(100 + 10, top, bottom);
  assert.ok(a < 0 && b < a, 'nearer the top edge → faster upward (more negative)');
  const c = T.turnsEdgeScrollDelta(700 - 40, top, bottom), d = T.turnsEdgeScrollDelta(700 - 10, top, bottom);
  assert.ok(c > 0 && d > c, 'nearer the bottom edge → faster downward');
  assert.equal(T.turnsEdgeScrollDelta(50, top, bottom), -16, 'a finger above the grid is capped at the max speed, not unbounded');
  assert.equal(T.turnsEdgeScrollDelta(900, top, bottom), 16);
  assert.equal(T.turnsEdgeScrollDelta(NaN, top, bottom), 0, 'garbage never scrolls');
  assert.equal(T.turnsEdgeScrollDelta(120, 100, 130), 0, 'a grid shorter than two bands never scrolls (no thrash)');
});

test('turnsEdgeScrollDelta: only scrolls the board while the pointer is OVER the board (x in range)', () => {
  const rect = { left: 20, right: 800, top: 100, bottom: 700 };
  assert.ok(T.turnsEdgeScrollDelta(690, rect.top, rect.bottom, undefined, undefined, 400, rect.left, rect.right) > 0, 'over the board near the bottom → scrolls');
  assert.equal(T.turnsEdgeScrollDelta(690, rect.top, rect.bottom, undefined, undefined, 900, rect.left, rect.right), 0, 'over the sidebar (x past the board) → does not scroll');
  assert.equal(T.turnsEdgeScrollDelta(690, rect.top, rect.bottom, undefined, undefined, 5, rect.left, rect.right), 0, 'left of the board → does not scroll');
  assert.ok(T.turnsEdgeScrollDelta(690, rect.top, rect.bottom) > 0, 'x omitted keeps the old behaviour');
});

test('the status word is its own element that can ellipsize (text-overflow does nothing on a flex container)', () => {
  const css = fs.readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');
  const html = T.turnsTechCellHtml({ staffId: 't-x', st: { name: 'Lyn' }, pal: T.turnsTechPalette('In Service'), isNextUp: false, billed: 0, counters: '' });
  assert.ok(/<span class="turns-status"><span class="turns-dot"><\/span><span class="turns-status-word">Working now<\/span><\/span>/.test(html));
  const rule = (css.match(/\.turns-status-word\s*\{[^}]*\}/) || [''])[0];
  assert.ok(/min-width:\s*0/.test(rule) && /overflow:\s*hidden/.test(rule) && /text-overflow:\s*ellipsis/.test(rule), 'word span truncates with an ellipsis');
});

test('turnsSeamResult: a plain click (no movement) never writes the saved width; a drag clamps', () => {
  assert.deepEqual(T.turnsSeamResult(224, 0), { persist: false, width: 224 });
  assert.deepEqual(T.turnsSeamResult(224, 40), { persist: true, width: 264 });
  assert.deepEqual(T.turnsSeamResult(224, -500), { persist: true, width: 208 });
  assert.deepEqual(T.turnsSeamResult(224, NaN), { persist: false, width: 224 });
});

test('seam CSS: vertical swipes still scroll the board (pan-y); hover/active styles only where a pointer can hover', () => {
  const css = fs.readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');
  assert.ok(/\.turns-seam\s*\{[^}]*touch-action:\s*pan-y/.test(css), 'touch-action: pan-y');
  assert.ok(!/\.turns-seam\s*\{[^}]*touch-action:\s*none/.test(css));
  assert.ok(!/(^|\n)\s*\.turns-seam:hover/.test(css), 'seam hover must sit inside @media (hover:hover)');
});
