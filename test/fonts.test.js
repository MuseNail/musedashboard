// R1 — Barlow app-wide (docs/barlow/PLAN.md). Tripwires for the self-hosted font switch:
//  - nothing still names Inter/Manrope (CSS, the three HTML entry points, or any js/app string);
//  - ONE variable (--font-sans) drives every face, the Tailwind config points at it, form controls inherit it;
//  - the 18 woff2 files are real, intact (magic + declared length + SHA-256 in fonts/README.md), carry the
//    `tnum` feature the app's tabular-nums relies on, and the licence text ships with them;
//  - preload / precache / @font-face all name the same files, and the offline cache can actually serve them.
// R2 — Plus Jakarta Sans, modal-only (check-in workbench): its own tripwires live further down (3 variable
//  subset files, Google's ranges, the OFL licence, and the --font-modal variable that feeds .muse-modal-typography).
// Run: node --test-force-exit --test test/fonts.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { brotliDecompressSync } from 'node:zlib';
import { join } from 'node:path';

const root = new URL('../', import.meta.url);
const rootPath = decodeURIComponent(root.pathname).replace(/^\/([A-Za-z]:)/, '$1');
const raw = p => readFileSync(new URL(p, root));
const read = p => raw(p).toString('utf8').replace(/\r\n/g, '\n');
const stripCssComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
const HTML = ['index.html', 'staff.html', 'reports.html'];
const WEIGHTS = [300, 400, 500, 600, 700, 800];
const SUBSETS = ['latin', 'latin-ext', 'vietnamese'];
const SIZE_ADJUST = '104%';
const fileName = (subset, w) => `barlow-${subset}-${w}.woff2`;

function walk(dir, exts, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, exts, out);
    else if (exts.some(e => name.endsWith(e))) out.push(full);
  }
  return out;
}

// ── woff2 reader: just enough to prove the shipped files are intact and keep `tnum` ──────────
const KNOWN_TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];
function parseWoff2(buf) {
  let p = 0;
  const u8 = () => buf[p++];
  const u16 = (b, o) => (b[o] << 8) | b[o + 1];
  const base128 = () => { let v = 0; for (let i = 0; i < 5; i++) { const b = u8(); v = (v * 128) + (b & 0x7f); if (!(b & 0x80)) return v; } throw new Error('bad UIntBase128'); };
  const info = { magic: buf.subarray(0, 4).toString('latin1'), length: buf.readUInt32BE(8), numTables: buf.readUInt16BE(12), compressed: buf.readUInt32BE(20) };
  p = 48;
  const tables = [];
  for (let i = 0; i < info.numTables; i++) {
    const flags = u8();
    const idx = flags & 0x3f, xform = flags >> 6;
    const tag = idx === 63 ? buf.subarray(p, (p += 4)).toString('latin1') : KNOWN_TAGS[idx];
    const orig = base128();
    const transformed = (tag === 'glyf' || tag === 'loca') ? xform === 0 : xform !== 0;
    const len = transformed ? base128() : orig;
    tables.push({ tag, len });
  }
  const data = brotliDecompressSync(buf.subarray(p, p + info.compressed));
  let off = 0;
  for (const t of tables) { t.off = off; off += t.len; }
  info.table = tag => { const t = tables.find(x => x.tag === tag); return t ? data.subarray(t.off, t.off + t.len) : null; };
  info.gsubFeatures = () => {
    const g = info.table('GSUB');
    if (!g) return [];
    const fl = u16(g, 6), n = u16(g, fl), out = [];
    for (let i = 0; i < n; i++) out.push(g.subarray(fl + 2 + i * 6, fl + 6 + i * 6).toString('latin1'));
    return out;
  };
  info.copyright = () => {
    const n = info.table('name');
    if (!n) return '';
    const count = u16(n, 2), so = u16(n, 4);
    for (let i = 0; i < count; i++) {
      const r = 6 + i * 12;
      if (u16(n, r + 6) !== 0) continue;
      const len = u16(n, r + 8), o = u16(n, r + 10), s = n.subarray(so + o, so + o + len);
      return u16(n, r) === 3 ? Buffer.from(s).swap16().toString('utf16le') : s.toString('latin1');
    }
    return '';
  };
  return info;
}

// Parse fonts.css into [{subset, family, weight, weightRaw, src, display, range, sizeAdjust}]
function fontFaces() {
  const css = read('css/fonts.css');
  return [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)].map(([, subset, body]) => ({
    subset,
    family: body.match(/font-family:\s*'([^']+)'/)?.[1],
    weight: +body.match(/font-weight:\s*(\d+)/)?.[1],
    src: body.match(/url\(([^)]+)\)/)?.[1].replace(/['"]/g, ''),
    display: body.match(/font-display:\s*(\w+)/)?.[1],
    range: body.match(/unicode-range:\s*([^;]+);/)?.[1],
    sizeAdjust: body.match(/size-adjust:\s*([^;]+);/)?.[1].trim(),
    weightRaw: body.match(/font-weight:\s*([^;]+);/)?.[1].trim(),
  }));
}
// The Barlow tests below assert the whole-app face set; Plus Jakarta Sans (modal-only, check-in workbench) has
// its own block further down, so scope the Barlow assertions to Barlow faces.
const barlowFaces = () => fontFaces().filter(f => f.family === 'Barlow');

// ── 1. nothing still names the old families ───────────────────────────────────────────────
test('css/styles.css no longer names Inter or Manrope (comments ignored)', () => {
  const hits = stripCssComments(read('css/styles.css')).split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /\b(Inter|Manrope)\b/.test(l));
  assert.deepEqual(hits.map(([n]) => n), [], 'still names the old fonts on line(s) ' + hits.map(([n]) => n).join(', '));
});

test('the three HTML entry points no longer name Inter or Manrope', () => {
  for (const f of HTML) {
    const hits = read(f).split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /\b(Inter|Manrope)\b/.test(l));
    assert.deepEqual(hits.map(([n]) => n), [], `${f} still names the old fonts on line(s) ${hits.map(([n]) => n).join(', ')}`);
  }
});

test('no js/app string names Inter or Manrope (the tooltip popup and reminder bar used Inter)', () => {
  const bad = [];
  for (const f of walk(join(rootPath, 'js/app'), ['.js'])) {
    read(f.slice(rootPath.length).replace(/\\/g, '/')).split('\n').forEach((l, i) => { if (/\b(Inter|Manrope)\b/.test(l)) bad.push(`${f.slice(rootPath.length)}:${i + 1}`); });
  }
  assert.deepEqual(bad, []);
  assert.match(read('js/app/utils.js'), /font-family:var\(--font-sans\)/, 'amount-tape popup must use the one font variable');
  assert.match(read('css/styles.css'), /#appt-reminder-toast\s*\{[^}]*font-family:\s*var\(--font-sans\)/, 'reminder toast must use the one font variable');
});

// ── 2. one variable drives every face ─────────────────────────────────────────────────────
test('every font-family in styles.css is the variable, inherit, the icon font, or a monospace stack', () => {
  const css = stripCssComments(read('css/styles.css'));
  const bad = [];
  for (const m of css.matchAll(/font-family\s*:\s*([^;}]+)/g)) {
    const v = m[1].trim();
    const ok = /^var\(--font-(sans|body|headline|modal)\)$/.test(v) || v === 'inherit' || /^'Material Symbols Outlined'$/.test(v) || /^(ui-monospace|monospace)\b/.test(v);
    if (!ok) bad.push(v);
  }
  assert.deepEqual(bad, [], 'font-family must be var(--font-sans|body|headline) — a typo\'d variable name silently makes the rule inherit; no quoted fallback families, no var(--x,\'Inter\')');
});

test('styles.css (not fonts.css) defines --font-sans (Barlow first, system fallbacks) and aliases --font-body/--font-headline to it', () => {
  const css = stripCssComments(read('css/styles.css'));
  assert.match(css, /--font-sans:\s*'Barlow'\s*,[^;]*sans-serif/, 'a missing fonts.css must still leave a valid font-family (system sans), never the browser-default serif');
  assert.match(css, /--font-body:\s*var\(--font-sans\)/);
  assert.match(css, /--font-headline:\s*var\(--font-sans\)/);
  assert.doesNotMatch(stripCssComments(read('css/fonts.css')), /:root/, 'fonts.css is pure @font-face — the variables live in styles.css');
});

test('every Tailwind config keeps BOTH keys (headline, body — ~1,600 class uses) pointed at the variable', () => {
  for (const f of HTML) {
    const h = read(f);
    const fam = h.match(/fontFamily\s*:\s*\{([\s\S]*?)\}/)?.[1] || '';
    assert.match(fam, /headline\s*:\s*["']var\(--font-sans\)["']/, `${f}: headline`);
    assert.match(fam, /body\s*:\s*["']var\(--font-sans\)["']/, `${f}: body`);
  }
});

test('form controls inherit the page font explicitly (no reliance on the unpinned Tailwind CDN preflight)', () => {
  assert.match(stripCssComments(read('css/styles.css')), /button\s*,\s*input\s*,\s*select\s*,\s*textarea\s*,\s*optgroup\s*\{[^}]*font-family\s*:\s*inherit/);
});

// ── 3. the font files ─────────────────────────────────────────────────────────────────────
const RANGES = {   // Google's unicode-range per subset, pinned: a clobbered range silently drops glyphs to the system font
  vietnamese: 'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
  'latin-ext': 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
  latin: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
};
const ORDER = WEIGHTS.flatMap(w => ['vietnamese', 'latin-ext', 'latin'].map(s => `${w} ${s}`));
const REFRESH = ' (re-download per fonts/README.md — never hand-edit a font file)';

test('fonts.css declares 3 subsets x 6 weights in Google\'s exact order, with swap, Google\'s unicode-ranges and one size-adjust', () => {
  const faces = barlowFaces();
  assert.deepEqual(faces.map(f => `${f.weight} ${f.subset}`), ORDER, 'order matters: the ranges overlap (U+0304 U+0308 U+0329) and the face declared LAST wins');
  for (const f of faces) {
    const id = `${f.subset} ${f.weight}`;
    assert.equal(f.family, 'Barlow', id);
    assert.equal(f.display, 'swap', id + ': font-display must stay swap (text must never be invisible)');
    assert.equal(f.range, RANGES[f.subset], id + ': unicode-range differs from Google\'s' + REFRESH);
    assert.equal(f.sizeAdjust, SIZE_ADJUST, id + ': all 18 blocks in css/fonts.css and SIZE_ADJUST in this test must agree. Changing it resizes every word in the app — re-compare screenshots first (docs/barlow/PLAN.md, decision D1)');
    assert.equal(f.src, `../fonts/${fileName(f.subset, f.weight)}`, id + ': src must be relative to css/');
  }
});

test('all 18 woff2 files exist, are real woff2, match their own declared length, and each really is the weight its name says', () => {
  for (const f of barlowFaces()) {
    const p = `fonts/${fileName(f.subset, f.weight)}`;
    assert.ok(existsSync(new URL(p, root)), p + ' missing' + REFRESH);
    const b = raw(p);
    assert.equal(b.subarray(0, 4).toString('latin1'), 'wOF2', p + ' is not woff2' + REFRESH);
    assert.equal(b.readUInt32BE(8), b.length, p + ' declared length != file size (truncated/corrupt)' + REFRESH);
    assert.equal(parseWoff2(b).table('OS/2').readUInt16BE(4), f.weight, p + ': the font inside is a different weight than its filename' + REFRESH);
  }
});

test('fonts/README.md records the source, and each file\'s own table row carries its correct SHA-256', () => {
  const md = read('fonts/README.md');
  assert.match(md, /fonts\.googleapis\.com\/css2\?family=Barlow/, 'README must record the CSS URL');
  assert.match(md, /iPad/i, 'README must record the user agent (iPad -> unhinted files)');
  for (const f of barlowFaces()) {
    const name = fileName(f.subset, f.weight);
    const row = md.split('\n').find(l => l.startsWith(`| \`${name}\``));
    assert.ok(row, `${name}: no row in the README table`);
    const sha = createHash('sha256').update(raw(`fonts/${name}`)).digest('hex');
    assert.ok(row.includes(sha), `${name}: SHA-256 in its README row is missing or stale — after refreshing a font, update the table (fonts/README.md)`);
    assert.ok(/https:\/\/fonts\.gstatic\.com\/s\/barlow\/[^\s|]+\.woff2/.test(row), `${name}: source URL missing from its row`);
  }
});

test('every file carries the Barlow copyright; the latin files keep the tabular-figures feature (tnum) the app\'s tabular-nums relies on', () => {
  for (const f of barlowFaces()) {
    const info = parseWoff2(raw(`fonts/${fileName(f.subset, f.weight)}`));
    assert.match(info.copyright(), /Barlow Project Authors/, `${f.subset} ${f.weight}: copyright`);
    if (f.subset !== 'latin') continue;
    const feats = info.gsubFeatures();
    assert.ok(feats.includes('tnum'), `latin ${f.weight}: tnum missing (font-variant-numeric: tabular-nums would silently stop working); has: ${feats.join(',')}${REFRESH}`);
  }
});


test('the OFL licence ships with the fonts, unmodified', () => {
  const t = read('fonts/OFL.txt');
  assert.match(t, /Copyright 2017 The Barlow Project Authors/);
  assert.match(t, /SIL OPEN FONT LICENSE Version 1\.1/);
  assert.equal(raw('fonts/OFL.txt').length, 4377, 'must be google/fonts ofl/barlow/OFL.txt byte-for-byte');
});

// ── Plus Jakarta Sans (modal-only, self-hosted; VARIABLE font → ONE file per subset, weight range) ──
const pjsFaces = () => fontFaces().filter(f => f.family === 'Plus Jakarta Sans');
const PJS_ORDER = ['vietnamese', 'latin-ext', 'latin'];
const pjsFile = subset => `plusjakartasans-${subset}.woff2`;

test('fonts.css declares Plus Jakarta Sans as 3 variable subsets (vietnamese, latin-ext, latin), swap, Google ranges, no size-adjust', () => {
  const faces = pjsFaces();
  assert.deepEqual(faces.map(f => f.subset), PJS_ORDER, 'order matters: ranges overlap (U+0304 U+0308 U+0329) and the face declared LAST wins');
  for (const f of faces) {
    const id = `PJS ${f.subset}`;
    assert.equal(f.display, 'swap', id + ': font-display must stay swap');
    assert.equal(f.weightRaw, '400 800', id + ': one variable file covers the whole 400–800 range');
    assert.equal(f.range, RANGES[f.subset], id + ': unicode-range differs from Google\'s' + REFRESH);
    assert.equal(f.sizeAdjust, undefined, id + ': no size-adjust (additive modal font, not a swap-in for another face)');
    assert.equal(f.src, `../fonts/${pjsFile(f.subset)}`, id + ': src must be relative to css/');
  }
});

test('the 3 Plus Jakarta Sans files exist, are real woff2, match their declared length, are variable (fvar), and carry its copyright', () => {
  for (const subset of PJS_ORDER) {
    const p = `fonts/${pjsFile(subset)}`;
    assert.ok(existsSync(new URL(p, root)), p + ' missing' + REFRESH);
    const b = raw(p);
    assert.equal(b.subarray(0, 4).toString('latin1'), 'wOF2', p + ' is not woff2' + REFRESH);
    assert.equal(b.readUInt32BE(8), b.length, p + ' declared length != file size (truncated/corrupt)' + REFRESH);
    const info = parseWoff2(b);
    assert.ok(info.table('fvar'), p + ': expected a variable font (fvar table) — Google serves one file for the whole weight range' + REFRESH);
    assert.match(info.copyright(), /Plus Jakarta Sans Project Authors/, p + ': copyright');
  }
});

test('the Plus Jakarta Sans OFL licence ships with the fonts, unmodified', () => {
  const t = read('fonts/OFL-PlusJakartaSans.txt');
  assert.match(t, /Copyright 2020 The Plus Jakarta Sans Project Authors/);
  assert.match(t, /SIL Open Font License, Version 1\.1/i);
  assert.equal(raw('fonts/OFL-PlusJakartaSans.txt').length, 4402, 'must be google/fonts ofl/plusjakartasans/OFL.txt byte-for-byte');
});

test('fonts/README.md records each Plus Jakarta Sans file with its correct SHA-256', () => {
  const md = read('fonts/README.md');
  assert.match(md, /fonts\.googleapis\.com\/css2\?family=Plus\+Jakarta\+Sans/, 'README must record the PJS CSS URL');
  for (const subset of PJS_ORDER) {
    const name = pjsFile(subset);
    const row = md.split('\n').find(l => l.startsWith(`| \`${name}\``));
    assert.ok(row, `${name}: no row in the README table`);
    const sha = createHash('sha256').update(raw(`fonts/${name}`)).digest('hex');
    assert.ok(row.includes(sha), `${name}: SHA-256 in its README row is missing or stale`);
  }
});

test('.gitattributes keeps the Plus Jakarta Sans licence byte-for-byte (no CRLF rewrite)', () => {
  assert.match(read('.gitattributes'), /^fonts\/OFL-PlusJakartaSans\.txt\s+-text\s*$/m);
});

test('.gitattributes marks woff2 binary (core.autocrlf=true must never touch them)', () => {
  assert.match(read('.gitattributes'), /^\*\.woff2\s+binary\s*$/m);
  assert.match(read('.gitattributes'), /^fonts\/OFL\.txt\s+-text\s*$/m, 'the licence must stay byte-for-byte (no CRLF rewrite)');
});

// ── 4. wiring: HTML, preload, offline ─────────────────────────────────────────────────────
test('each HTML entry links fonts.css BEFORE styles.css, keeps the icon font, drops Manrope/Inter from the Google link', () => {
  for (const f of HTML) {
    const h = read(f);
    const iFonts = h.indexOf('href="css/fonts.css"'), iStyles = h.indexOf('href="css/styles.css"');
    assert.ok(iFonts > -1, `${f}: no fonts.css link`);
    assert.ok(iFonts < iStyles, `${f}: fonts.css must come before styles.css`);
    assert.match(h, /fonts\.googleapis\.com\/css2\?family=Material\+Symbols\+Outlined/, `${f}: icon font link must stay`);
    assert.doesNotMatch(h, /fonts\.googleapis\.com\/css2\?family=(Manrope|Inter)/, `${f}: old Google font link still there`);
  }
});

test('preload links are font/woff2 + crossorigin, point at the same relative file the CSS names, and sit before the blocking Tailwind script', () => {
  const faces = new Set(barlowFaces().map(f => `fonts/${fileName(f.subset, f.weight)}`));
  for (const f of HTML) {
    const h = read(f);
    const links = [...h.matchAll(/<link\b[^>]*rel="preload"[^>]*>/g)].map(m => m[0]).filter(l => /as="font"/.test(l));
    assert.deepEqual(links.map(l => l.match(/href="([^"]+)"/)?.[1]).sort(), ['fonts/barlow-latin-400.woff2', 'fonts/barlow-latin-600.woff2', 'fonts/barlow-latin-700.woff2'], `${f}: preload set`);
    for (const l of links) {
      assert.match(l, /type="font\/woff2"/, f);
      assert.match(l, /\bcrossorigin\b/, `${f}: preload needs crossorigin or it is fetched twice`);
      assert.ok(faces.has(l.match(/href="([^"]+)"/)[1]), `${f}: preload href must equal an @font-face file`);
    }
    const lastPreload = h.lastIndexOf('rel="preload"'), tw = h.indexOf('cdn.tailwindcss.com');
    assert.ok(lastPreload > -1 && lastPreload < tw, `${f}: preloads must come before the blocking Tailwind script`);
  }
});

test('styles.css keeps its BOM ONLY at byte 0; fonts.css has none (a mid-file BOM can kill the next rule)', () => {
  const s = raw('css/styles.css');
  assert.deepEqual([...s.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  assert.equal(s.indexOf(Buffer.from([0xef, 0xbb, 0xbf]), 3), -1, 'BOM buried inside styles.css');
  assert.equal(raw('css/fonts.css').includes(Buffer.from([0xef, 0xbb, 0xbf])), false);
});
