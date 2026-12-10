import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { syncBannerModel, syncPillState, syncPillModel } from '../js/app/features/sync-banner.js';

const m = (o, surface) => syncBannerModel(o, surface);

test('hidden when connected, nothing pending or failed', () => {
  const r = m({ connected: true, pendingCount: 0, failedCount: 0, authNeeded: false });
  assert.equal(r.kind, 'hidden');
  assert.equal(r.pulse, false);
});

test('offline with pending: counts, pulse, retry, and the "do not re-enter" warning', () => {
  const r = m({ connected: false, pendingCount: 3 });
  assert.equal(r.kind, 'offline');
  assert.equal(r.pulse, true);
  assert.equal(r.action, 'retry');
  assert.match(r.title, /3 changes/);
  assert.match(r.sub, /re-enter/i);
});

test('offline with ZERO pending: distinct copy, no "0 changes", still pulses', () => {
  const r = m({ connected: false, pendingCount: 0 });
  assert.equal(r.kind, 'offline');
  assert.equal(r.pulse, true);
  assert.doesNotMatch(r.title + r.sub, /0 change/);
  assert.match(r.sub, /safe/i);
});

test('singular "1 change" wording', () => {
  assert.match(m({ connected: false, pendingCount: 1 }).title, /\b1 change\b/);
});

test('connected with pending → syncing (blue, no pulse)', () => {
  const r = m({ connected: true, pendingCount: 2 });
  assert.equal(r.kind, 'syncing');
  assert.equal(r.pulse, false);
  assert.match(r.title, /2 changes/);
});

test('failed — desk points to Data Recovery; tech is informational (no recovery action)', () => {
  const desk = m({ connected: true, failedCount: 1 }, 'desk');
  assert.equal(desk.kind, 'failed');
  assert.equal(desk.action, 'recovery');
  assert.match(desk.sub, /recovery/i);
  assert.equal(desk.pulse, true);   // a failed write must be at least as loud as offline
  const tech = m({ connected: true, failedCount: 1 }, 'tech');
  assert.equal(tech.kind, 'failed');
  assert.equal(tech.action, '');
  assert.match(tech.sub, /front desk/i);
});

test('authNeeded beats failed beats offline; action differs by surface', () => {
  const r = m({ connected: false, pendingCount: 5, failedCount: 2, authNeeded: true }, 'desk');
  assert.equal(r.kind, 'authNeeded');
  assert.equal(r.action, 'pin');
  assert.equal(m({ authNeeded: true }, 'tech').action, 'signin');
  // failed beats offline when not authNeeded
  assert.equal(m({ connected: false, pendingCount: 5, failedCount: 2 }).kind, 'failed');
});

// ── Header pill (v6.31) — same priority ladder as the banner, and the same colour per state ──
test('syncPillState: live only when connected with nothing pending or failed', () => {
  assert.equal(syncPillState({ connected: true, pendingCount: 0, failedCount: 0 }), 'live');
  assert.equal(syncPillState({ connected: true, pendingCount: 2 }), 'syncing');
  assert.equal(syncPillState({ connected: false, pendingCount: 0 }), 'offline');
  assert.equal(syncPillState({ connected: false, pendingCount: 4 }), 'offline');
});

test('syncPillState: authNeeded beats failed beats connection — never "live" while a write is failed', () => {
  assert.equal(syncPillState({ connected: true, failedCount: 1 }), 'failed');
  assert.equal(syncPillState({ connected: true, failedCount: 1, authNeeded: true }), 'auth');
  assert.equal(syncPillState({ connected: false, pendingCount: 3, failedCount: 2 }), 'failed');
  assert.equal(syncPillState({}), 'offline');   // unknown/empty state must not read as healthy
});

// The pill sits right under the banner, so the two must never signal different things: each pill
// state maps to the tone the banner uses for that state (css: #sync-pill[data-state] — live green,
// syncing blue, offline/auth amber, failed red). Red is reserved for a write that FAILED.
test('syncPillModel: every non-live state agrees with the banner shown beside it', () => {
  const TONE = { live: '', syncing: 'blue', offline: 'amber', auth: 'amber', failed: 'red' };
  const cases = [
    { connected: true },
    { connected: true, pendingCount: 2 },
    { connected: false },
    { connected: false, pendingCount: 3 },
    { connected: true, failedCount: 1 },
    { connected: false, failedCount: 2, pendingCount: 1 },
    { connected: false, authNeeded: true },
    { connected: true, authNeeded: true, failedCount: 1 },
  ];
  for (const c of cases) {
    const pill = syncPillModel(c), banner = syncBannerModel(c, 'desk');
    assert.equal(pill.state, syncPillState(c));
    assert.equal(TONE[pill.state], banner.tone, `pill "${pill.state}" vs banner tone "${banner.tone}" for ${JSON.stringify(c)}`);
    assert.equal(pill.state === 'live', banner.kind === 'hidden');
  }
});

test('syncPillModel: the glyph names the actual problem — a sign-in or a failed save is not "no wifi"', () => {
  assert.equal(syncPillModel({ connected: true }).icon, 'wifi');
  assert.equal(syncPillModel({ connected: true, pendingCount: 1 }).icon, 'sync');
  assert.equal(syncPillModel({ connected: false }).icon, 'wifi_off');
  assert.equal(syncPillModel({ connected: false, authNeeded: true }).icon, 'lock');
  assert.equal(syncPillModel({ connected: true, failedCount: 1 }).icon, 'error');
});

test('syncPillModel: short label for the pill, full sentence in the tooltip', () => {
  assert.equal(syncPillModel({ connected: true }).text, 'Live');
  assert.equal(syncPillModel({ connected: true, pendingCount: 2 }).text, 'Syncing · 2');
  assert.equal(syncPillModel({ connected: false }).text, 'Offline');
  const off = syncPillModel({ connected: false, pendingCount: 12 });
  assert.equal(off.text, 'Offline · 12 queued');          // short enough to never crowd the nav tabs
  assert.match(off.title, /12 changes queued/);
  assert.match(syncPillModel({ connected: false, pendingCount: 1 }).title, /\b1 change queued\b/);
  assert.equal(syncPillModel({ connected: true, failedCount: 3 }).text, '3 failed');
  assert.match(syncPillModel({ connected: true, failedCount: 3 }).title, /Data Recovery/);
  const auth = syncPillModel({ authNeeded: true, failedCount: 2, pendingCount: 5 });
  assert.equal(auth.text, 'Sign in needed');               // sign-in outranks everything: it is the fix
  assert.match(auth.title, /PIN/);
});

// The model only names a state; css paints it. A state with no rule would leave the pill an
// unexplained neutral grey, and offline/sign-in must share the banner's amber while red stays
// exclusive to a FAILED save.
test('css colours every pill state the model can return — pill and dot — and keeps red for failed only', () => {
  const css = readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // selector → declaration block, for each comma-separated selector of every rule
  const rules = new Map();
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const sel of m[1].split(',')) rules.set(sel.trim().replace(/\s+/g, ' '), m[2]);
  }
  const rule = (sel) => rules.get(sel) ?? null;
  const states = ['live', 'syncing', 'offline', 'auth', 'failed'];
  for (const s of states) {
    assert.ok(rule(`#sync-pill[data-state="${s}"]`), `no pill colour rule for state "${s}"`);
    assert.ok(rule(`#sync-pill[data-state="${s}"] #conn-dot`), `no dot colour rule for state "${s}"`);
  }
  assert.equal(rule('#sync-pill[data-state="offline"]'), rule('#sync-pill[data-state="auth"]'), 'offline and sign-in share one amber rule');
  const red = /239,\s*68,\s*68/;
  assert.match(rule('#sync-pill[data-state="failed"]'), red);
  for (const s of states.filter(x => x !== 'failed')) assert.doesNotMatch(rule(`#sync-pill[data-state="${s}"]`), red, `"${s}" must not be red`);
});

// ── v6.39: a routine save must not flip the header pill (it resized and nudged the whole header) ──
import { makeSyncPillPainter, SYNC_PILL_HOLD_MS } from '../js/app/features/sync-banner.js';

function fakeTimers() {
  const pending = new Map(); let id = 0, cleared = 0;
  return {
    setTimer: (fn, ms) => { pending.set(++id, { fn, ms }); return id; },
    clearTimer: t => { if (pending.delete(t)) cleared++; },
    fire: () => { const all = [...pending.entries()]; pending.clear(); all.forEach(([, t]) => t.fn()); },
    get armed() { return pending.size; }, get cleared() { return cleared; }, ms: () => [...pending.values()].map(t => t.ms),
  };
}
const pm = (connected, pendingCount, extra = {}) => syncPillModel({ connected, pendingCount, failedCount: 0, authNeeded: false, ...extra });

test('pill: a save that finishes within the hold never leaves Live (no resize, no colour blink)', () => {
  const t = fakeTimers(), painted = [];
  let now = pm(true, 0);
  const update = makeSyncPillPainter(m => painted.push(m.state), () => now, t);
  update(pm(true, 0));                       // Live
  now = pm(true, 1); update(now);            // a card-info tap: one write queued
  assert.deepEqual(painted, ['live'], 'Syncing is held back, not painted');
  assert.equal(t.armed, 1); assert.deepEqual(t.ms(), [SYNC_PILL_HOLD_MS]);
  now = pm(true, 0); update(now);            // the server answers
  assert.equal(t.armed, 0, 'the hold is cancelled');
  assert.deepEqual(painted, ['live', 'live'], 'the pill never showed Syncing');
  assert.ok(SYNC_PILL_HOLD_MS > 0 && SYNC_PILL_HOLD_MS <= 800, 'never longer than the banner’s 800 ms, or the two would disagree');
});

test('pill: a save still pending after the hold shows Syncing, with the count at that moment', () => {
  const t = fakeTimers(), painted = [];
  let now = pm(true, 0);
  const update = makeSyncPillPainter(m => painted.push(m.text), () => now, t);
  update(now);
  now = pm(true, 1); update(now);
  now = pm(true, 3); update(now);            // more writes while held: the hold is NOT restarted
  assert.equal(t.armed, 1, 'one hold, armed by the first write');
  assert.equal(t.cleared, 0, 'and never cancelled and re-armed (a burst of writes cannot postpone it)');
  t.fire();
  assert.deepEqual(painted, ['Live', 'Syncing · 3'], 'shows the current count when the hold ends');
  now = pm(true, 2); update(now);            // already showing Syncing: count updates at once
  now = pm(true, 0); update(now);            // done: back to Live at once
  assert.deepEqual(painted, ['Live', 'Syncing · 3', 'Syncing · 2', 'Live']);
});

test('pill: offline, failed and sign-in show at once, and cancel a held Syncing', () => {
  const t = fakeTimers(), painted = [];
  let now = pm(true, 0);
  const update = makeSyncPillPainter(m => painted.push(m.state), () => now, t);
  update(now);
  now = pm(true, 1); update(now);
  now = pm(false, 1); update(now);           // the connection drops mid-save
  assert.equal(t.cleared, 1, 'held Syncing cancelled');
  assert.deepEqual(painted, ['live', 'offline'], 'Offline is never delayed');
  now = pm(true, 1); update(now);            // back online with a backlog: Syncing at once (not from Live)
  assert.deepEqual(painted, ['live', 'offline', 'syncing']);
  now = pm(true, 0, { failedCount: 1 }); update(now);
  now = pm(true, 0, { authNeeded: true }); update(now);
  assert.deepEqual(painted, ['live', 'offline', 'syncing', 'failed', 'auth']);
  assert.equal(t.armed, 0);
});

test('pill: the first paint is never held (boot shows the real state at once)', () => {
  const t = fakeTimers(), painted = [];
  const update = makeSyncPillPainter(m => painted.push(m.state), () => pm(true, 2), t);
  update(pm(true, 2));
  assert.deepEqual(painted, ['syncing']); assert.equal(t.armed, 0);
});

test('main.js paints the header pill through the hold (not directly on every store change)', () => {
  const src = readFileSync(new URL('../js/app/main.js', import.meta.url), 'utf8');
  assert.match(src, /makeSyncPillPainter\(/, 'main.js builds the held painter');
  const fn = (src.match(/function updateSyncIndicator\(state\) \{[\s\S]*?\n\}/) || [''])[0];
  assert.ok(fn, 'updateSyncIndicator exists');
  assert.ok(!/dataset\.state\s*=/.test(fn), 'it no longer writes the pill directly');
});
