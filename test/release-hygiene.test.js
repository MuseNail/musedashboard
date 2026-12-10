// Release hygiene — the mistakes that ship silently (docs/turns-overhaul/CHECKLIST.md, slice 0).
//  1. The version trio must agree (config.js APP_VERSION · version.json · sw.js CACHE_NAME): a mismatch is a
//     reload loop / a stale-forever cache (incident: version.json left out of a commit).
//  2. Every client JS/CSS file must be in the service-worker PRECACHE, or the iPad breaks the first time it
//     loads offline (a new file that is not precached just 404s with no signal).
//  3. Two modules must never export the same name: main.js does Object.assign(window, ns) for each, so a
//     duplicate silently overrides the earlier one for every inline onclick= handler.
// Run: node --test-force-exit --test test/release-hygiene.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../', import.meta.url);
const read = p => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');

test('version trio agrees: config.js APP_VERSION = version.json = sw.js CACHE_NAME', () => {
  const app = read('js/app/config.js').match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/)?.[1];
  const json = JSON.parse(read('version.json')).version;
  const cache = read('sw.js').match(/CACHE_NAME\s*=\s*['"]muse-v?([^'"]+)['"]/)?.[1];
  assert.ok(app && json && cache, 'could not read all three versions');
  const norm = v => String(v).replace(/^v/, '');
  assert.equal(norm(json), norm(app), 'version.json != APP_VERSION');
  assert.equal(norm(cache), norm(app), 'sw.js CACHE_NAME != APP_VERSION');
});

test('the newest What\'s-new entry is this release (a release without one never tells the staff what changed)', () => {
  const app = read('js/app/config.js').match(/APP_VERSION\s*=\s*['"]([^'"]+)['"]/)?.[1];
  const newest = read('js/app/main.js').match(/const WHATS_NEW = \[\s*\{\s*v:\s*'([^']+)'/)?.[1];
  assert.equal(newest, app, 'WHATS_NEW[0].v must equal APP_VERSION — add a plain-English entry in js/app/main.js');
});

function walk(dirUrl, exts, out = []) {
  const dir = dirUrl.pathname.replace(/^\/([A-Za-z]:)/, '$1');
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(new URL(name + '/', dirUrl), exts, out);
    else if (exts.some(e => name.endsWith(e))) out.push(full.replace(/\\/g, '/'));
  }
  return out;
}
const rootPath = decodeURIComponent(root.pathname.replace(/^\/([A-Za-z]:)/, '$1'));

test('every js/app/**/*.js and css/*.css file is in the service-worker PRECACHE', () => {
  const sw = read('sw.js');
  const listed = new Set([...sw.matchAll(/'\/musedashboard\/([^']+)'/g)].map(m => m[1]));
  const files = [...walk(new URL('js/app/', root), ['.js']), ...walk(new URL('css/', root), ['.css'])]
    .map(f => decodeURIComponent(f).slice(rootPath.length));
  const missing = files.filter(f => !listed.has(f));
  assert.deepEqual(missing, [], 'not precached (breaks offline first load): ' + missing.join(', '));
});

test('the PRECACHE does not list files that do not exist (a 404 there is a silent offline gap)', () => {
  const sw = read('sw.js');
  const listed = [...sw.matchAll(/'\/musedashboard\/([^'/][^']*\.(?:js|css|html|json|woff2))'/g)].map(m => m[1]);
  const gone = listed.filter(f => { try { statSync(new URL(f, root)); return false; } catch { return true; } });
  assert.deepEqual(gone, [], 'precache lists missing files: ' + gone.join(', '));
});

// ── no two window-glued modules may export the same name ──────────────────────
function gluedModules() {
  const main = read('js/app/main.js');
  const imports = new Map([...main.matchAll(/import \* as (\w+) from '(\.\/[^']+)'/g)].map(m => [m[1], m[2]]));
  const arr = main.match(/\[\s*(utils, auth[\s\S]*?)\]\s*\n?\s*\.forEach\(ns => Object\.assign\(window, ns\)\)/)?.[1];
  assert.ok(arr, 'could not find the window-glue list in main.js');
  return arr.split(',').map(s => s.trim()).filter(Boolean).map(n => ({ ns: n, path: imports.get(n) }));
}
function exportsOf(src) {
  const names = new Set();
  for (const m of src.matchAll(/^export (?:async )?(?:function\*?|const|let|var|class) ([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  for (const m of src.matchAll(/^export \{([^}]+)\}/gm)) m[1].split(',').forEach(s => { const p = s.trim().split(/\s+as\s+/); const n = (p[1] || p[0]).trim(); if (n) names.add(n); });
  return names;
}

// Names that already collide today (deliberate or harmless — recorded, not endorsed). The test fails on
// any NEW collision; shrink this list, never grow it.
const KNOWN_DUPLICATES = new Set([]);

test('no two window-glued modules export the same name (Object.assign(window, …) would shadow one)', () => {
  const owner = new Map(); const dups = [];
  for (const { ns, path } of gluedModules()) {
    assert.ok(path, 'no import path for namespace ' + ns);
    for (const n of exportsOf(read('js/app/' + path.replace(/^\.\//, '')))) {
      if (owner.has(n) && !KNOWN_DUPLICATES.has(n)) dups.push(`${n} (${owner.get(n)} + ${ns})`);
      owner.set(n, ns);
    }
  }
  assert.ok(owner.size > 300, 'export scan looks broken (found only ' + owner.size + ' names)');
  assert.deepEqual(dups, [], 'duplicate window exports: ' + dups.join('; '));
});
