// The Slice-3 badge-colour table as a test (docs/turns-overhaul/CHECKLIST.md, mockup gate): every text colour a
// turn card prints must be ≥ 4.5:1 on its own fill under ALL FIVE theme palettes. Colours are read from the real
// CSS tokens (:root --turn-*) and the real palettes (features/theme.js), so a later colour or palette edit that
// breaks legibility fails here instead of on the iPad. The fill is composited over the glass row (panel colour
// over the palette's canvas) — an approximation of the page backdrop, but the worst case of its light areas.
// Run: node --test-force-exit --test test/turns-card-contrast.test.js
import './setup-globals.js';
import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../js/app/features/turns.js';

// Normalise CRLF → LF: on a Windows checkout (core.autocrlf) the files have \r\n, and the \n-anchored
// palette split below would otherwise find 0 palettes.
const readLF = u => fs.readFileSync(new URL(u, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = readLF('../css/styles.css');
const themeSrc = readLF('../js/app/features/theme.js');

const tok = {};
for (const m of css.matchAll(/--turn-([a-z0-9-]+):\s*([^;]+);/g)) tok[m[1]] = m[2].trim();

const parse = s => {
  s = s.trim();
  if (s[0] === '#') { let h = s.slice(1); if (h.length === 3) h = [...h].map(c => c + c).join(''); return { c: [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), a: 1 }; }
  const m = s.match(/rgba?\(([^)]+)\)/); assert.ok(m, 'cannot parse colour: ' + s);
  const p = m[1].split(',').map(Number); return { c: p.slice(0, 3), a: p[3] == null ? 1 : p[3] };
};
const over = (top, under) => { const t = parse(top); return t.c.map((v, i) => Math.round(v * t.a + under[i] * (1 - t.a))); };
const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };

const palettes = themeSrc.split(/\n  \{\n    id: '/).slice(1, 6).map(b => {
  const g = k => (b.match(new RegExp(k + ":\\s*'([^']+)'")) || [])[1];
  return { id: b.slice(0, b.indexOf("'")), canvas: g('canvas'), panel: g('glassPanelBg') };
});
const STATES = ['wait', 'service', 'done', 'await', 'paid'];
const MIN = 4.5;

test('the tokens the cards need all exist in :root', () => {
  assert.equal(palettes.length, 5, 'five theme palettes');
  for (const s of [...STATES, 'appt', 'late']) for (const k of ['bg', 'border', 'text', 'sub']) assert.ok(tok[s + '-' + k], '--turn-' + s + '-' + k);
  for (const s of STATES) assert.ok(tok[s + '-badge'], '--turn-' + s + '-badge');
  for (const k of ['t-green', 't-amber', 't-red', 't-grey', 'half-bg', 'half-fg', 'bonus-bg', 'bonus-fg', 'est-bg', 'est-fg', 'pill-appt-bg', 'pill-appt-fg']) assert.ok(tok[k], '--turn-' + k);
});

for (const p of palettes) {
  test(`contrast ≥ ${MIN}:1 on every card state — ${p.id}`, () => {
    const row = over(p.panel, parse(p.canvas).c);
    const fails = [];
    const need = (label, fg, bg) => { const r = ratio(parse(fg).c, bg); if (r < MIN) fails.push(`${label}: ${r.toFixed(2)}`); };
    for (const s of [...STATES, 'appt', 'late']) {
      const fill = over(tok[s + '-bg'], row);
      need(s + ' name text', tok[s + '-text'], fill);
      need(s + ' sub text', tok[s + '-sub'], fill);
      if (s !== 'appt' && s !== 'late') {
        for (const t of ['green', 'amber', 'red', 'grey']) need(s + ' timer ' + t, tok['t-' + t], fill);
        need(s + ' counted badge', '#ffffff', parse(tok[s + '-badge']).c);
        const q = over('rgba(255,255,255,.68)', fill);   // the "?" badge and the action label sit on a white wash
        need(s + ' "?" badge', tok[s + '-text'], q);
      }
    }
    need('half badge', tok['half-fg'], parse(tok['half-bg']).c);
    need('bonus badge', tok['bonus-fg'], parse(tok['bonus-bg']).c);
    need('estimate badge', tok['est-fg'], parse(tok['est-bg']).c);
    need('Appt pill', tok['pill-appt-fg'], parse(tok['pill-appt-bg']).c);
    assert.deepEqual(fails, [], 'low contrast under ' + p.id + ':\n  ' + fails.join('\n  '));
  });
}

// ── Review round 1: the technician cell, counters and sidebar pills (small text → 4.5:1 too) ──
const decl = (sel, prop) => {
  const m = css.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ +/g, '\\s+') + '\\s*\\{([^}]*)\\}'));
  assert.ok(m, 'CSS rule not found: ' + sel);
  const d = m[1].match(new RegExp('(?:^|[;\\s])' + prop + ':\\s*([^;]+)'));
  assert.ok(d, sel + ' has no ' + prop);
  return d[1].trim();
};
for (const p of palettes) {
  test(`contrast ≥ ${MIN}:1 on the technician cell, counters and sidebar pills — ${p.id}`, () => {
    const row = over(p.panel, parse(p.canvas).c);
    const fails = [];
    const need = (label, fg, bg) => { const r = ratio(parse(fg).c, bg); if (r < MIN) fails.push(`${label}: ${r.toFixed(2)}`); };
    for (const k of ['Available', 'In Service', 'On Break', 'Off', 'Assigned']) {
      const pal = T.turnsTechPalette(k);
      need('status chip ' + k, pal.text, over(pal.chip, row));
      need('avatar initials ' + k, pal.text, over(pal.fill, row));   // .turns-av uses var(--tp-text)
    }
    for (const sec of ['waiting', 'inservice', 'done']) need('sidebar pill ' + sec, decl('.turns-sec-' + sec + ' .turns-sec-pill', 'color'), over(decl('.turns-sec-' + sec + ' .turns-sec-pill', 'background'), row));
    need('bonus cell', decl('.turns-ctr-bonus', 'color'), over(decl('.turns-ctr-bonus', 'background'), row));
    need('add-on cell', decl('.turns-ctr-addon', 'color'), over(decl('.turns-ctr-addon', 'background'), row));
    need('"?" mark', decl('.turns-ctr-q', 'color'), row);
    need('Next badge', decl('.turns-next-badge', 'color'), row);
    assert.deepEqual(fails, [], 'low contrast under ' + p.id + ':\n  ' + fails.join('\n  '));
  });
}

test('the timer colours the board really prints (turnsTimerColor) are the tokens the contrast test checks', () => {
  assert.equal(T.turnsTimerColor('#2a7a4f'), tok['t-green']);
  assert.equal(T.turnsTimerColor('#b07a1a'), tok['t-amber']);
  assert.equal(T.turnsTimerColor('#c0392b'), tok['t-red']);
  assert.equal(T.turnsTimerColor('#6b7280'), tok['t-grey']);
});
