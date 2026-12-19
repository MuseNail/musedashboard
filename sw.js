// ── Service Worker (v4.85 — modular ES-module client) ───────────────────────
// CACHE_NAME must match APP_VERSION (js/app/config.js + version.json). Bump all
// three together on deploy so old caches purge on activation.
const CACHE_NAME = 'muse-v6.53';

const PRECACHE_URLS = [
  '/musedashboard/',
  '/musedashboard/index.html',
  '/musedashboard/staff.html',
  '/musedashboard/reports.html',
  '/musedashboard/css/styles.css',
  '/musedashboard/css/fonts.css',
  '/musedashboard/fonts/barlow-latin-300.woff2',
  '/musedashboard/fonts/barlow-latin-400.woff2',
  '/musedashboard/fonts/barlow-latin-500.woff2',
  '/musedashboard/fonts/barlow-latin-600.woff2',
  '/musedashboard/fonts/barlow-latin-700.woff2',
  '/musedashboard/fonts/barlow-latin-800.woff2',
  '/musedashboard/fonts/barlow-vietnamese-300.woff2',
  '/musedashboard/fonts/barlow-vietnamese-400.woff2',
  '/musedashboard/fonts/barlow-vietnamese-500.woff2',
  '/musedashboard/fonts/barlow-vietnamese-600.woff2',
  '/musedashboard/fonts/barlow-vietnamese-700.woff2',
  '/musedashboard/fonts/barlow-vietnamese-800.woff2',
  '/musedashboard/fonts/plusjakartasans-latin.woff2',
  '/musedashboard/fonts/plusjakartasans-vietnamese.woff2',
  '/musedashboard/manifest.json',
  '/musedashboard/manifest-staff.json',
  '/musedashboard/manifest-reports.json',
  '/musedashboard/icons/icon-192.png',
  '/musedashboard/icons/icon-badge.png',
  // App core
  '/musedashboard/js/app/main.js',
  '/musedashboard/js/app/staff.js',
  '/musedashboard/js/app/reports-app.js',
  '/musedashboard/js/app/store.js',
  '/musedashboard/js/app/staff-notes-util.js',
  '/musedashboard/js/app/apptoken.js',
  '/musedashboard/js/app/waiver-util.js',
  '/musedashboard/js/app/giftcard-sale-util.js',
  '/musedashboard/js/app/notif-util.js',
  '/musedashboard/js/app/rebook-util.js',
  '/musedashboard/js/app/fd-schedule-util.js',
  '/musedashboard/js/app/idbcache.js',
  '/musedashboard/js/app/sync.js',
  '/musedashboard/js/app/config.js',
  '/musedashboard/js/app/modal-guard.js',
  '/musedashboard/js/app/session.js',
  '/musedashboard/js/app/utils.js',
  '/musedashboard/js/app/reporter.js',
  // Feature modules
  '/musedashboard/js/app/features/auth.js',
  '/musedashboard/js/app/features/photos.js',
  '/musedashboard/js/app/features/catalog.js',
  '/musedashboard/js/app/features/square-customers.js',
  '/musedashboard/js/app/features/square-catalog.js',
  '/musedashboard/js/app/features/square-pos.js',
  '/musedashboard/js/app/features/staff.js',
  '/musedashboard/js/app/features/checkin.js',
  '/musedashboard/js/app/features/checkin-handoff.js',
  '/musedashboard/js/app/features/checkin-workbench.js',
  '/musedashboard/js/app/features/checkin-workbench-ui.js',
  '/musedashboard/js/app/features/pickers-shared.js',
  '/musedashboard/js/app/features/dup-guard.js',
  '/musedashboard/js/app/features/sync-banner.js',
  '/musedashboard/js/app/features/status.js',
  '/musedashboard/js/app/features/queue.js',
  '/musedashboard/js/app/features/turns.js',
  '/musedashboard/js/app/features/waiver.js',
  '/musedashboard/js/app/features/backoffice-sync.js',
  '/musedashboard/js/app/features/reports.js',
  '/musedashboard/js/app/features/giftcards.js',
  '/musedashboard/js/app/features/settings.js',
  '/musedashboard/js/app/features/calendar.js',
  '/musedashboard/js/app/features/breaks.js',
  '/musedashboard/js/app/features/floorplan.js',
  '/musedashboard/js/app/features/floor-v2-core.js',
  '/musedashboard/js/app/features/floorplan-v2.js',
  '/musedashboard/js/app/features/theme.js',
  '/musedashboard/js/app/features/servicetime.js',
  '/musedashboard/js/app/features/chat.js',
  '/musedashboard/js/app/features/appt-reminders.js',
  '/musedashboard/js/app/features/staff-appts.js',
  '/musedashboard/js/app/features/recovery.js',
  '/musedashboard/js/app/features/audit.js',
  '/musedashboard/js/app/features/cashdrawer.js',
  '/musedashboard/js/app/features/sms.js',
  '/musedashboard/js/app/features/timeclock.js',
  '/musedashboard/js/app/features/fd-schedule.js',
  '/musedashboard/js/app/features/helcim.js',
  '/musedashboard/js/app/features/quicksale.js',
  '/musedashboard/js/app/features/search.js',
  '/musedashboard/js/app/features/guide.js',
  '/musedashboard/js/app/features/pricemenu-editor.js',
  '/musedashboard/js/app/features/support.js',
  '/musedashboard/js/app/features/notifications.js',
  '/musedashboard/js/app/features/rebook.js',
  '/musedashboard/js/app/features/bubble-prefs.js',
  '/musedashboard/js/app/features/receipt.js',
  '/musedashboard/js/app/features/review-qr.js',
  '/musedashboard/js/app/features/diagnostics.js',
  // Assets
  '/musedashboard/assets/muse-wordmark.png',
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // Use individual puts so one missing file doesn't fail the whole install.
      .then(cache => Promise.all(PRECACHE_URLS.map(u => cache.add(u).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;            // proxies/CDN → network
  if (!url.pathname.startsWith('/musedashboard/')) return;
  if (req.cache === 'no-store' || req.cache === 'no-cache') return;

  // Font files are served cache-first: the bytes behind a filename only change when someone refreshes them,
  // and that always ships with a version bump (CACHE_NAME changes → this cache is rebuilt; see fonts/README.md).
  // (Network-first would add a revalidation every 10 min under Pages' max-age=600 and can hang on flaky Wi-Fi.)
  if (url.pathname.startsWith('/musedashboard/fonts/')) { event.respondWith(cacheFirst(req)); return; }

  // Network-first for EVERYTHING same-origin (shell, JS modules, CSS, assets):
  // when online, always serve the freshly-deployed files so a version bump applies
  // on a single reload (no stale cached modules); fall back to cache only when
  // offline. Keeps the PWA offline-capable without ever serving stale code.
  event.respondWith(networkFirst(req));
});

// A "font" whose body is really an HTML page (captive portal, proxy) must never be served or kept: the browser
// would reject it and the device would sit on system fonts until the next version bump.
const isFontResponse = r => /font|octet-stream/i.test((r && r.headers && r.headers.get('content-type')) || '');

async function cacheFirst(req) {
  const hit = await caches.match(req);
  if (hit && isFontResponse(hit)) return hit;
  return networkFirst(req);
}

async function networkFirst(req) {
  try {
    const res = await fetch(req);
    // Only cache genuine successful same-origin responses — never a transient 404/500
    // (e.g. mid-deploy) or an opaque/redirected response, which would otherwise be
    // served from cache offline and leave a broken module stuck until the next online fetch.
    if (res && res.ok && res.type === 'basic' && !res.redirected && (!new URL(req.url).pathname.startsWith('/musedashboard/fonts/') || isFontResponse(res))) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(req, res.clone());
    }
    return res;
  } catch {
    const cached = await caches.match(req);
    if (cached) return cached;
    // Offline cache-miss: fall back to the app shell for navigations so the user lands
    // in the app instead of a raw browser network error.
    if (req.mode === 'navigate') {
      const shell = await caches.match('/musedashboard/index.html');
      if (shell) return shell;
    }
    return Response.error();
  }
}

// ── Web Push (Muse Staff) ────────────────────────────────────────────────────
// Payload-less pushes show the generic assignment text; encrypted payloads
// ({title, body, tag} — e.g. new-appointment alerts) override it. Distinct tags
// keep an appointment alert from replacing an unread assignment alert.
self.addEventListener('push', event => {
  let title = 'Muse Staff', body = 'New customer assigned — tap to open', tag = 'muse-assign', url = '';
  try {
    if (event.data) {
      const d = event.data.json();
      if (d && d.title) title = d.title;
      if (d && d.body)  body  = d.body;
      if (d && d.tag)   tag   = d.tag;
      if (d && d.url)   url   = d.url;   // where notificationclick should land (support tickets carry this)
    }
  } catch {}
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/musedashboard/icons/icon-192.png',
    badge: '/musedashboard/icons/icon-badge.png',   // monochrome + transparent — Android renders the small icon from its alpha (a color icon shows a white box). Alt glyph ready: icon-badge-bell.png (filled bell) — to switch, point here + add it to PRECACHE below + bump the version.
    tag,
    renotify: true,
    data: { url },   // read back in notificationclick
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  // A payload-carried url (e.g. a support-ticket alert → the dashboard) wins; otherwise the legacy
  // default opens the staff app. Tags alone can't say which app, so the destination rides the payload.
  const target = (event.notification.data && event.notification.data.url) || '/musedashboard/staff.html';
  const matchPath = target.includes('/staff') ? '/musedashboard/staff' : '/musedashboard/index';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) { if ((c.url.includes(matchPath) || (matchPath === '/musedashboard/index' && c.url.includes('/musedashboard/') && !c.url.includes('/staff'))) && 'focus' in c) return c.focus(); }
      return clients.openWindow(target);
    })
  );
});
