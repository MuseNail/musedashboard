// R1 — Barlow: the service worker must serve the self-hosted font files cache-FIRST (they never change under one
// filename; network-first would re-request ~12 files per cold load because Pages sends max-age=600), keep every other
// same-origin file network-first, and precache the fonts on install. sw.js is loaded into a vm with a fake `caches`
// and `fetch` — the in-app browser pane cannot register a real service worker, so this is the behaviour check.
// Run: node --test-force-exit --test test/sw-fonts.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://musenail.github.io';
const FONT = `${ORIGIN}/musedashboard/fonts/barlow-latin-600.woff2`;
const CSS = `${ORIGIN}/musedashboard/css/styles.css`;

function boot({ online = true, cached = {} } = {}) {
  const listeners = {}, store = new Map(Object.entries(cached)), net = [];
  const cache = { add: async u => { store.set(`${ORIGIN}${u}`, { precached: u }); }, put: async (req, res) => { store.set(req.url, res); } };
  const caches = {
    open: async () => cache, keys: async () => [], delete: async () => true,
    match: async req => store.get(typeof req === 'string' ? req : req.url),
  };
  const fakeFetch = async req => {
    net.push(req.url);
    if (!online) throw new TypeError('offline');
    const res = { ok: true, type: 'basic', redirected: false, tag: 'network:' + req.url };
    res.clone = () => res;
    return res;
  };
  const self = { location: { origin: ORIGIN }, addEventListener: (t, f) => { listeners[t] = f; }, skipWaiting() {}, clients: { claim() {} } };
  vm.runInNewContext(src, { self, caches, fetch: fakeFetch, URL, Response: { error: () => ({ error: true }) }, console, Promise });
  const request = url => new Promise(resolve => {
    listeners.fetch({ request: { url, mode: 'cors', cache: 'default' }, respondWith: p => resolve(Promise.resolve(p)) });
    setTimeout(() => resolve('NOT-HANDLED'), 50);
  });
  const install = () => new Promise(resolve => listeners.install({ waitUntil: p => resolve(Promise.resolve(p).then(() => store)) }));
  return { request, install, store, net };
}

test('a font that is already cached is served from the cache with NO network request', async () => {
  const cached = { precached: FONT };
  const sw = boot({ cached: { [FONT]: cached } });
  assert.equal(await sw.request(FONT), cached);
  assert.deepEqual(sw.net, []);
});

test('a font that is not cached yet is fetched, then stored for next time', async () => {
  const sw = boot();
  const res = await sw.request(FONT);
  assert.equal(res.tag, 'network:' + FONT);
  assert.deepEqual(sw.net, [FONT]);
  assert.ok(sw.store.has(FONT), 'font response was not cached');
});

test('everything else same-origin stays network-first (a cached stylesheet must NOT beat a fresh deploy)', async () => {
  const sw = boot({ cached: { [CSS]: { stale: true } } });
  const res = await sw.request(CSS);
  assert.equal(res.tag, 'network:' + CSS);
  assert.deepEqual(sw.net, [CSS]);
});

test('offline: a cached font is still served; an uncached one fails cleanly (no hang)', async () => {
  const cached = { precached: FONT };
  const sw = boot({ online: false, cached: { [FONT]: cached } });
  assert.equal(await sw.request(FONT), cached);
  const other = `${ORIGIN}/musedashboard/fonts/barlow-latin-ext-500.woff2`;
  assert.deepEqual(await sw.request(other), { error: true });
});

test('cross-origin requests (Tailwind CDN, Material Symbols, Google) are not intercepted', async () => {
  const sw = boot();
  assert.equal(await sw.request('https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined'), 'NOT-HANDLED');
  assert.equal(await sw.request('https://cdn.tailwindcss.com/'), 'NOT-HANDLED');
});

test('install precaches fonts.css and the latin + vietnamese woff2 files', async () => {
  const sw = boot();
  const store = await sw.install();
  const urls = [...store.values()].map(v => v.precached);
  assert.ok(urls.includes('/musedashboard/css/fonts.css'));
  for (const s of ['latin', 'vietnamese']) for (const w of [300, 400, 500, 600, 700, 800]) assert.ok(urls.includes(`/musedashboard/fonts/barlow-${s}-${w}.woff2`), `${s} ${w}`);
});
