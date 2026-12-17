// Shared tech-card + floor-tile markup builders — the single source of truth so the Assign & Price
// picker renders IDENTICALLY to the check-in workbench. Pure string builders (escHtml/escAttrJs only).
// Run: node --test-force-exit --test test/pickers-shared.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { techCardHtml, floorTilesHtml, techAvatarColor } from '../js/app/features/pickers-shared.js';

const CELLS = [{ key: 'turns', n: 3 }, { key: 'bonus', n: 0 }, { key: 'wax', n: 1 }];

test('techCardHtml: available tech — no ring, no next-badge, counter suffixes t/b/w', () => {
  const h = techCardHtml({ name: 'Maria', avColor: '#abc', palLine: '#2a7a4f', palWord: 'Available', isNext: false, avail: true, cells: CELLS, onclick: "x('m')" });
  assert.match(h, /class="cwb-tech"/);              // not .is-next
  assert.doesNotMatch(h, /is-next/);
  assert.doesNotMatch(h, /cwb-nextbadge/);
  assert.match(h, /onclick="x\('m'\)"/);
  assert.match(h, /background:#abc"/);              // avatar bg, NO ;box-shadow ring when available
  assert.doesNotMatch(h, /box-shadow/);
  assert.match(h, /<span class="cwb-tdot" style="background:#2a7a4f"><\/span>/);
  assert.match(h, /class="cwb-nm">Maria</);
  assert.match(h, /class="cwb-st" style="color:#2a7a4f">Available</);
  assert.match(h, /cwb-tc-turns[^"]*">3t</);        // turns cell, value 3, suffix t
  assert.match(h, /cwb-tc-bonus z">0b</);           // zero bonus → .z dim class, suffix b
  assert.match(h, /cwb-tc-wax[^"]*">1w</);          // wax cell, suffix w
});

test('techCardHtml: busy tech gets the status ring; next-up adds is-next + the Next badge', () => {
  const h = techCardHtml({ name: 'Jen', avColor: '#111', palLine: '#be123c', palWord: 'Working now', isNext: false, avail: false, cells: CELLS, onclick: "y()" });
  assert.match(h, /background:#111;box-shadow:0 0 0 2px #be123c"/);   // ring when not available
  const n = techCardHtml({ name: 'Ann', avColor: '#111', palLine: '#2a7a4f', palWord: 'Available', isNext: true, avail: true, cells: CELLS, onclick: "y()" });
  assert.match(n, /class="cwb-tech is-next"/);
  assert.match(n, /<div class="cwb-nextbadge"><span class="msym">arrow_upward<\/span>Next<\/div>/);
});

test('techCardHtml: escapes the name', () => {
  const h = techCardHtml({ name: '<b>&', avColor: '#111', palLine: '#111', palWord: 'Off', isNext: false, avail: true, cells: CELLS, onclick: "z()" });
  assert.match(h, /class="cwb-nm">&lt;b&gt;&amp;</);
  assert.match(h, /background:#111">&lt;<span class="cwb-tdot"/);   // avatar initial "<" escaped
});

test('floorTilesHtml: canvas sized from the model; each tile positioned + wired to the pick fn', () => {
  const model = { width: 400, height: 300, tiles: [
    { id: 'P1', label: 'P1', left: 10, top: 20, w: 40, h: 30, state: 'open', color: '#1a5252' },
    { id: "M'2", label: "M'2", left: 60, top: 20, w: 40, h: 30, state: 'full', color: 'x' },
  ] };
  const h = floorTilesHtml(model, 'apPickStation');
  assert.match(h, /<div class="cwb-fp-canvas" style="width:400px;height:300px">/);
  assert.match(h, /class="cwb-fp-tile open"[^>]*left:10px;top:20px;width:40px;height:30px/);
  assert.match(h, /background:#1a52521f;border-color:#1a525299;color:#1a5252/);   // open + valid hex → tint
  assert.match(h, /onclick="apPickStation\('P1'\)"/);
  assert.match(h, /class="cwb-fp-tile full"/);
  assert.doesNotMatch(h, /color:x/);                       // non-hex color ignored
  assert.match(h, /onclick="apPickStation\('M\\'2'\)"/);   // id escaped for the JS string
});

test('floorTilesHtml: empty model yields just the canvas wrapper', () => {
  assert.match(floorTilesHtml({ width: 0, height: 0, tiles: [] }, 'f'), /^<div class="cwb-fp-canvas" style="width:0px;height:0px"><\/div>$/);
});

test('techAvatarColor: deterministic per tech identity, always a hex', () => {
  const a = techAvatarColor({ id: 't1', name: 'A' });
  assert.equal(a, techAvatarColor({ id: 't1', name: 'A' }));   // stable
  assert.match(a, /^#[0-9a-fA-F]{3,8}$/);
});
