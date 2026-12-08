// Liquid-Glass theme system (v6.29). setup-globals shims localStorage + document;
// we add a documentElement stub here (theme.js touches it only inside functions, not
// at import), so applyGlassTheme/savedThemeId are exercised for real.
import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, themeVars, applyGlassTheme, savedThemeId, DEFAULT_THEME_ID } from '../js/app/features/theme.js';

const _props = new Map(), _attrs = new Map();
globalThis.document.documentElement = {
  style: {
    setProperty: (k, v) => _props.set(k, v),
    removeProperty: (k) => _props.delete(k),
    getPropertyValue: (k) => (_props.has(k) ? _props.get(k) : ''),
  },
  setAttribute: (k, v) => _attrs.set(k, v),
  removeAttribute: (k) => _attrs.delete(k),
  getAttribute: (k) => (_attrs.has(k) ? _attrs.get(k) : null),
};

test('ships exactly the 5 true-light palettes — dark-canvas themes are deferred', () => {
  assert.equal(THEMES.length, 5);
  assert.ok(THEMES.every(t => t.mode === 'light'), 'all shipped themes are light');
  assert.ok(!THEMES.some(t => t.id === 'twilight-smoked'), 'no dark theme shipped yet');
  // Deep Canopy has a DARK canvas (needs the deferred canvas-text audit) — not shipped yet.
  assert.ok(!THEMES.some(t => t.id === 'deep-canopy'), 'dark-canvas Deep Canopy is deferred');
  const ids = THEMES.map(t => t.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  assert.equal(DEFAULT_THEME_ID, 'warm-travertine');
  assert.ok(ids.includes(DEFAULT_THEME_ID), 'default id is one of the themes');
});

test('themeVars: every theme emits the IDENTICAL key set (no cross-theme var leakage)', () => {
  const keysOf = id => Object.keys(themeVars(id)).sort();
  const base = keysOf(THEMES[0].id);
  for (const t of THEMES) {
    assert.deepEqual(keysOf(t.id), base, `theme ${t.id} has the same var keys as ${THEMES[0].id}`);
  }
  // sanity: the set carries BOTH the Muse semantic layer and the glass layer
  assert.ok(base.includes('--surface') && base.includes('--on-surface') && base.includes('--primary'));
  assert.ok(base.includes('--brand') && base.includes('--glass-panel-bg') && base.includes('--canvas'));
});

test('themeVars: surface is a real surface, never the (possibly dark) ambient canvas', () => {
  for (const t of THEMES) {
    const v = themeVars(t.id);
    assert.notEqual(v['--surface'], v['--canvas'], `${t.id}: --surface must not equal --canvas`);
    assert.equal(v['--on-primary'], '#ffffff', `${t.id}: brand buttons use white ink`);
  }
});

test('themeVars: unknown id falls back to the default theme', () => {
  assert.deepEqual(themeVars('does-not-exist'), themeVars(DEFAULT_THEME_ID));
});

test('themeVars: Warm Travertine carries its known brand values', () => {
  const v = themeVars('warm-travertine');
  assert.equal(v['--brand'], '#4a3228');
  assert.equal(v['--primary'], '#4a3228');
  assert.equal(v['--canvas'], '#ebe3d9');
});

test('applyGlassTheme: writes every var to :root, stamps attrs, and persists', () => {
  _props.clear(); _attrs.clear();
  const id = applyGlassTheme('botanical-mist');
  assert.equal(id, 'botanical-mist');
  const vars = themeVars('botanical-mist');
  for (const [k, val] of Object.entries(vars)) {
    assert.equal(_props.get(k), val, `root var ${k} applied`);
  }
  assert.equal(_attrs.get('data-theme-id'), 'botanical-mist');
  assert.equal(_attrs.get('data-theme-mode'), 'light');
  assert.equal(savedThemeId(), 'botanical-mist');
});

test('applyGlassTheme: light themes never leave the dark appearance flag on', () => {
  _attrs.set('data-appearance', 'dark');          // simulate a stale flag
  applyGlassTheme('glacier-slate');
  assert.equal(_attrs.get('data-appearance') ?? null, null, 'dark flag cleared for a light theme');
});

test('savedThemeId: validates — unknown or empty stored value resolves to the default', () => {
  localStorage.setItem('muse_glass_theme_id', 'bogus-id');
  assert.equal(savedThemeId(), DEFAULT_THEME_ID, 'an unknown stored id is not trusted');
  localStorage.setItem('muse_glass_theme_id', 'rosewater-pearl');
  assert.equal(savedThemeId(), 'rosewater-pearl', 'a known stored id is returned');
  localStorage.removeItem('muse_glass_theme_id');
  assert.equal(savedThemeId(), DEFAULT_THEME_ID, 'absent → default');
});
