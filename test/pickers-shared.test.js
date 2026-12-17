// Shared tech-card + floor-tile markup builders — the single source of truth so the Assign & Price
// picker renders IDENTICALLY to the check-in workbench. Pure string builders (escHtml/escAttrJs only).
// Run: node --test-force-exit --test test/pickers-shared.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { techCardHtml, floorTilesHtml, techAvatarColor,
  svcCatalogRowHtml, colHeadHtml, svcSearchHtml, ownerBannerHtml, notesPillHtml, prefRoleHtml, guestCardHeadHtml } from '../js/app/features/pickers-shared.js';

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

// ── CI-match leaf builders (A&P ↔ check-in parity) ──────────────────────────────

test('svcCatalogRowHtml: off state → add_circle, no star, price as a button when onPrice given', () => {
  const h = svcCatalogRowHtml({ on: false, bonus: false, name: 'Gel Mani', priceLabel: '$38.00', onToggle: "t('g')", onPrice: "p('g')" });
  assert.match(h, /^<div class="cwb-svc ">/);                     // not on
  assert.match(h, /class="cwb-add" onclick="t\('g'\)">/);
  assert.match(h, /<span class="msym">add_circle<\/span>/);
  assert.match(h, /class="cwb-svcnm">Gel Mani</);
  assert.doesNotMatch(h, /cwb-star/);
  assert.match(h, /<button class="cwb-price" onclick="p\('g'\)">\$38\.00<\/button>/);
});

test('svcCatalogRowHtml: on + bonus → check_circle + star; no onPrice → static price span', () => {
  const h = svcCatalogRowHtml({ on: true, bonus: true, name: 'Wax', priceLabel: '$12.00', onToggle: "t('w')", onPrice: '' });
  assert.match(h, /^<div class="cwb-svc on">/);
  assert.match(h, /<span class="msym">check_circle<\/span>/);
  assert.match(h, /cwb-svcnm">Wax<\/span> <span class="cwb-star">★<\/span>/);
  assert.match(h, /<span class="cwb-price">\$12\.00<\/span>/);     // static, not a button
  assert.doesNotMatch(h, /cwb-price" onclick/);
});

test('svcCatalogRowHtml: escapes the service name', () => {
  const h = svcCatalogRowHtml({ on: false, bonus: false, name: '<x>&"', priceLabel: '—', onToggle: 'a()', onPrice: '' });
  assert.match(h, /cwb-svcnm">&lt;x&gt;&amp;&quot;</);
});

test('colHeadHtml: label in .cwb-ct; optional right icon in .cwb-cr.msym', () => {
  assert.equal(colHeadHtml('Technicians'), '<div class="cwb-colhead"><span class="cwb-ct">Technicians</span></div>');
  assert.match(colHeadHtml('Notes & history', 'sticky_note_2'),
    /<div class="cwb-colhead"><span class="cwb-ct">Notes &amp; history<\/span><span class="cwb-cr msym">sticky_note_2<\/span><\/div>/);
});

test('svcSearchHtml: search glyph + input wired to the given handler', () => {
  const h = svcSearchHtml({ id: 'ga-svcsearch', oninput: 'f(this.value)', value: 'ge' });
  assert.match(h, /<div class="cwb-srch"><span class="msym">search<\/span>/);
  assert.match(h, /id="ga-svcsearch"/);
  assert.match(h, /placeholder="Filter services…"/);
  assert.match(h, /oninput="f\(this\.value\)"/);
  assert.match(h, /value="ge"/);
});

test('ownerBannerHtml: guest label, escaped name + phone, pills slot', () => {
  const h = ownerBannerHtml({ guestLabel: 'GUEST 1', name: 'A&B', phone: '(909) 492-3311', pillsHtml: '<button>x</button>' });
  assert.match(h, /class="cwb-ownerban"><div class="ob-g">GUEST 1<\/div>/);
  assert.match(h, /class="ob-nm">A&amp;B<\/div>/);
  assert.match(h, /class="ob-ph">\(909\) 492-3311<\/div>/);
  assert.match(h, /class="cwb-pills"><button>x<\/button><\/div>/);
});

test('notesPillHtml: on-state class + escaped name + onclick', () => {
  assert.match(notesPillHtml({ name: 'Aria', on: true, onclick: "s(2)" }), /^<button class="cwb-pill on" onclick="s\(2\)">Aria<\/button>$/);
  assert.match(notesPillHtml({ name: '<i>', on: false, onclick: 'z()' }), /class="cwb-pill " onclick="z\(\)">&lt;i&gt;</);
});

test('prefRoleHtml: role label + options slot + onchange', () => {
  const h = prefRoleHtml({ label: 'Hand', optionsHtml: '<option>—</option>', onchange: "r('hand',this.value)" });
  assert.match(h, /<label class="cwb-prefrole"><span>Hand<\/span><select onchange="r\('hand',this\.value\)"><option>—<\/option><\/select><\/label>/);
});

test('guestCardHeadHtml: badge, name, Active pill only when active, extra slot', () => {
  const a = guestCardHeadHtml({ badge: 'GUEST 1', name: 'Aria', active: true, extraHtml: '<i>e</i>' });
  assert.match(a, /class="cwb-gbadge">GUEST 1<\/span><span class="cwb-gname">Aria<\/span><span class="cwb-gactive">Active<\/span><i>e<\/i>/);
  const b = guestCardHeadHtml({ badge: 'GUEST 2', name: '<x>', active: false, extraHtml: '' });
  assert.doesNotMatch(b, /cwb-gactive/);
  assert.match(b, /class="cwb-gname">&lt;x&gt;</);
  assert.doesNotMatch(b, /onclick/);                       // no handler unless given
  const c = guestCardHeadHtml({ badge: 'G', name: 'A', active: false, extraHtml: '', onclick: "s('3')" });
  assert.match(c, /<div class="cwb-ghead" onclick="s\('3'\)">/);
});
