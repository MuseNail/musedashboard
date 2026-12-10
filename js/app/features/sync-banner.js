// ── Sync banner (pure model) ─────────────────────────────────────────────────
// Maps the app's already-computed sync state → a loud banner shown at the top of the screen when
// offline / syncing a backlog / a write failed / sign-in needed, and hidden when everything is synced.
// It exists because the small header pill (updateSyncIndicator) was too easy to miss during the outage,
// so staff re-entered customers. PURE — no store/sync/DOM imports (keeps node tests from booting the
// socket). The render layer (main.js desk / staff.js tech) maps `action` → the surface's real handler.
//
// One priority ladder for the banner AND the header pill: authNeeded → failed → (connected ?
// pending>0 ? syncing : hidden/live : offline). `surface` ('desk'|'tech') only tailors the
// failed-state copy/action, since the tech app has no Data Recovery UI.

// Shared (pure) — the Material Symbol per state; used by both surfaces' render layers.
export function syncBannerIcon(kind) {
  return kind === 'failed' ? 'error' : kind === 'syncing' ? 'sync' : kind === 'authNeeded' ? 'lock' : 'wifi_off';
}

// The desk header pill's state, on the same ladder as the banner below. css (#sync-pill[data-state])
// gives each state the banner's tone — live green, syncing blue, offline/auth amber, failed red — so
// the pill can never signal something different from the banner right above it. An empty/unknown
// state is 'offline', so the pill never reads healthy before the connection is known.
export function syncPillState(state = {}) {
  if (state.authNeeded) return 'auth';
  if ((state.failedCount || 0) > 0) return 'failed';
  if (!state.connected) return 'offline';
  return (state.pendingCount || 0) > 0 ? 'syncing' : 'live';
}

// Everything the pill shows: its state (→ colour), glyph, short label and full-sentence tooltip.
// The label stays short ("Offline · 12 queued") because the pill shares the header with the nav
// tabs; the tooltip and the banner carry the explanation.
export function syncPillModel(state = {}) {
  const kind = syncPillState(state);
  const n = state.pendingCount || 0, failed = state.failedCount || 0;
  const queued = n === 1 ? '1 change queued' : `${n} changes queued`;
  switch (kind) {
    // "Sign in needed" is NOT "Offline": the server rejected this device for lack of a valid session
    // (wrong/fallback code, expired, or removed user). Say so, so nobody chases a network problem
    // that isn't there. It outranks failed writes: signing in is the prerequisite to recovering anything.
    case 'auth': return { state: kind, icon: 'lock', text: 'Sign in needed',
      title: 'This device needs a sign-in — enter your front-desk PIN to reconnect. Tap to sign in.' };
    // A server-rejected write is the next most urgent — never a green "Live" while one is outstanding.
    case 'failed': return { state: kind, icon: 'error', text: `${failed} failed`,
      title: 'A change failed to save — open Settings → Data Recovery' };
    case 'syncing': return { state: kind, icon: 'sync', text: `Syncing · ${n}`,
      title: `${queued} — sending now. Tap to force a sync.` };
    case 'live': return { state: kind, icon: 'wifi', text: 'Live',
      title: 'Connected — everything saved. Tap to force a sync.' };
    default: return { state: 'offline', icon: 'wifi_off', text: n > 0 ? `Offline · ${n} queued` : 'Offline',
      title: n > 0 ? `${queued} — they'll send automatically when the connection returns. Tap to retry now.`
        : 'No connection — changes will queue and send when it returns. Tap to retry.' };
  }
}

// The header pill, held on routine saves. A normal save is answered in well under a second; flipping the
// pill from "Live" to "Syncing · 1" for that blink resized it and nudged the whole desktop header on every
// save (owner, v6.39). So from Live the pill turns to Syncing only if a write is STILL pending after the
// hold — one hold, armed by the first write and never restarted, so a stalled backlog always shows within
// it; when it ends the pill paints the state at that moment. Anything else (offline, failed, sign-in,
// back to Live, a count change while already Syncing) paints at once. 800 ms = the banner's own delay for
// "syncing" (main.js renderSyncBanner); the banner's timer restarts on every change and this one never
// does, so the pill can never still read Live while the banner already says it is syncing.
export const SYNC_PILL_HOLD_MS = 800;
export function makeSyncPillPainter(paint, readModel, { setTimer = setTimeout, clearTimer = clearTimeout, holdMs = SYNC_PILL_HOLD_MS } = {}) {
  let shown = null, timer = null;
  const show = m => { shown = m.state; paint(m); };
  return function update(m) {
    if (m.state === 'syncing' && shown === 'live') {
      if (timer == null) timer = setTimer(() => { timer = null; show(readModel()); }, holdMs);
      return;
    }
    if (timer != null) { clearTimer(timer); timer = null; }
    show(m);
  };
}

export function syncBannerModel(state = {}, surface = 'desk') {
  const connected = !!state.connected;
  const n = state.pendingCount || 0;
  const failed = state.failedCount || 0;
  const changes = n === 1 ? '1 change' : `${n} changes`;

  if (state.authNeeded) {
    return { kind: 'authNeeded', tone: 'amber', title: 'This device needs sign-in',
      sub: 'Sign in to reconnect and keep everything in sync.',
      action: surface === 'tech' ? 'signin' : 'pin', actionLabel: 'Sign in', pulse: false };
  }
  if (failed > 0) {
    const f = failed === 1 ? "A change didn't save" : `${failed} changes didn't save`;
    // Highest-priority state after sign-in → loud (saturated red + pulse), never softer than "offline".
    return { kind: 'failed', tone: 'red', title: f,
      sub: surface === 'tech' ? 'Let the front desk know so it can be recovered.' : 'Open Data Recovery to resend it.',
      action: surface === 'tech' ? '' : 'recovery', actionLabel: 'Data Recovery', pulse: true };
  }
  if (connected) {
    if (n > 0) return { kind: 'syncing', tone: 'blue', title: `Back online — syncing ${changes}…`,
      sub: 'Almost done — no need to do anything.', action: '', actionLabel: '', pulse: false };
    return { kind: 'hidden', tone: '', title: '', sub: '', action: '', actionLabel: '', pulse: false };
  }
  // offline → AMBER (attention, but the work is safe). Intentionally not red: red is reserved for a
  // write that actually FAILED. The header pill follows the same rule (amber offline, red failed).
  if (n > 0) return { kind: 'offline', tone: 'amber',
    title: `Working offline — ${changes} saved on this device`,
    sub: "They'll sync automatically when the internet's back. Don't re-enter these customers.",
    action: 'retry', actionLabel: 'Retry', pulse: true };
  return { kind: 'offline', tone: 'amber', title: 'Working offline',
    sub: "Your saved work is safe — new changes will sync when you're back.",
    action: 'retry', actionLabel: 'Retry', pulse: true };
}
