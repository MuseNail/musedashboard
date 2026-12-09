// The time-clock pop-up (features/timeclock.js), exercised through its real code with a tiny fake DOM.
// Bug this guards (v6.31): the bell's "Time-clock station changed" row did nothing, because
//   (1) the pop-up was placed from #clock-btn — a row inside the account menu, hidden when the tap
//       comes from the bell, so it measured as an all-zero box and the pop-up landed off-screen; and
//   (2) the very tap that opened it went on to the "tap outside closes it" listener, which closed it.
// Run: node --test-force-exit --test test/clock-popover.test.js
import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';

// Load timeclock.js's dependencies first, against setup-globals' inert document, so the only
// document-level click listener the fake below captures is timeclock.js's own.
await import('../js/app/utils.js');
await import('../js/app/sync.js');

const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
function fakeEl(extra = {}) {
  const cls = new Set(extra.classes || []);
  return {
    style: {}, dataset: {}, innerHTML: '',
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) },
    contains(t) { return t === this || !!(t && t.parent === this); },
    getBoundingClientRect: () => extra.rect || box(0, 0, 0, 0),
    ...extra.props,
  };
}
const popover = fakeEl({ classes: ['hidden'] });
let popoverHtml = '', popoverRepaints = 0;   // count every time the pop-up's contents are replaced
Object.defineProperty(popover, 'innerHTML', { get: () => popoverHtml, set: (v) => { popoverHtml = v; popoverRepaints++; } });
const els = {
  'clock-popover': popover,
  'logged-in-user-btn': fakeEl({ rect: box(1168, 21, 116, 34) }),   // the account button — always on screen
  'clock-btn': fakeEl({ rect: box(0, 0, 0, 0) }),                    // inside the CLOSED account menu → all zeros
};
const clickListeners = [];
globalThis.document = {
  getElementById: (id) => els[id] || null,
  addEventListener: (type, fn) => { if (type === 'click') clickListeners.push(fn); },
  removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
};
globalThis.innerWidth = 1440;
let bellRefreshes = 0;
globalThis.refreshNotifBell = () => { bellRefreshes++; };   // window === globalThis under setup-globals

const { showClockPopover, toggleClockPopover, dismissClockNudge, renderClockButton, clockNeedsAttention, openClockStationSetting } = await import('../js/app/features/timeclock.js');
const { setActiveUser } = await import('../js/app/session.js');
const { applyChange } = await import('../js/app/store.js');
const isOpen = () => !popover.classList.contains('hidden');
const documentTap = (target) => clickListeners.forEach(fn => fn({ target }));
const tapIsOver = () => new Promise(r => setTimeout(r, 5));
const somewhereElse = { id: 'elsewhere' };

test('timeclock.js registers exactly one tap-outside listener', () => {
  assert.equal(clickListeners.length, 1);
});

test('opened from the bell: the pop-up hangs under the account button, not off-screen', () => {
  popover.classList.add('hidden');
  showClockPopover();
  assert.equal(isOpen(), true);
  assert.equal(popover.style.top, '63px');     // account button bottom (55) + 8
  assert.equal(popover.style.right, '156px');  // 1440 − button right edge (1284): right edges aligned
  assert.match(popover.innerHTML, /Clock-in/);  // it was filled with the notice
});

test('the tap that opens the pop-up cannot close it — but the next tap outside does', async () => {
  popover.classList.add('hidden');
  showClockPopover();            // the bell row's handler runs…
  documentTap(somewhereElse);    // …then that same tap reaches the document listener
  assert.equal(isOpen(), true, 'the opening tap must not close the pop-up');
  await tapIsOver();
  documentTap({ parent: popover });   // a tap on something inside the pop-up
  assert.equal(isOpen(), true, 'a tap inside keeps it open');
  documentTap(somewhereElse);
  assert.equal(isOpen(), false, 'a later tap outside closes it — the guard must not stick');
});

test('toggle (the account menu\'s "Time clock" row): opens, survives its own tap, closes on the second press', async () => {
  popover.classList.add('hidden');
  toggleClockPopover(); documentTap(els['clock-btn']);
  assert.equal(isOpen(), true);
  await tapIsOver();
  toggleClockPopover(); documentTap(els['clock-btn']);
  assert.equal(isOpen(), false);
});

test('Dismiss closes the pop-up and repaints the bell right away', () => {
  popover.classList.remove('hidden');
  bellRefreshes = 0;
  dismissClockNudge();
  assert.equal(isOpen(), false);
  assert.equal(bellRefreshes, 1, 'the bell row must clear now, not on the next 60-second tick');
});

// ── What the notice says to someone signed in on a device that is not the station ────────────
// Every real admin is also a front-desk user, so they land in the plain 'notice' state — which
// used to tell them to "ask an admin". An admin can fix it themselves: give them the way in.
// It stays a quiet notice (no bell alert): the app cannot tell a station whose ID was lost from
// an ordinary second device, so alarming every admin laptop would be a false alarm.
const ADMIN = { id: 'u-admin', name: 'Olivia', role: 'admin' };
const DESK  = { id: 'u-desk',  name: 'Dana',   role: 'frontdesk' };
const MANAGER = { id: 'u-mgr', name: 'Mia',    role: 'manager' };   // the station setting is admin-only, so a manager is "not an admin" here
function openClockPopupFor(user, savedStationId) {
  localStorage.setItem('muse_device_id', 'this-device');
  localStorage.removeItem('muse_clock_nudge_dismissed');
  applyChange('config.set', { key: 'fd_users', value: [ADMIN, DESK, MANAGER] });
  applyChange('config.set', { key: 'timeclock_device_id', value: savedStationId });
  setActiveUser(user);
  renderClockButton();   // works out the clock state for this person on this device
  popover.classList.add('hidden');
  showClockPopover();
  return popover.innerHTML;
}
const SETTINGS_BUTTON = /<button onclick="openClockStationSetting\(\)"/;

test('a front-desk admin off the station gets a button to the station setting, not "ask an admin"', () => {
  const html = openClockPopupFor(ADMIN, 'another-device');
  assert.match(html, /Clock-in unavailable here/);
  assert.match(html, SETTINGS_BUTTON);
  assert.doesNotMatch(html, /Ask an admin/);
  assert.doesNotMatch(html, /dismissClockNudge/, 'a notice has nothing to dismiss');
  assert.equal(clockNeedsAttention(), false, 'it is a notice, not an alarm — the bell stays quiet');
});

test('a front-desk admin also gets the button when no station has been set at all', () => {
  const html = openClockPopupFor(ADMIN, '');
  assert.match(html, /Clock-in not set up/);
  assert.match(html, SETTINGS_BUTTON);
  assert.doesNotMatch(html, /Ask an admin/);
});

test('front-desk staff and managers still get the plain notice (no Settings button — the setting is admin-only)', () => {
  for (const user of [DESK, MANAGER]) for (const station of ['another-device', '']) {
    const html = openClockPopupFor(user, station);
    assert.match(html, /Ask an admin/, user.role + ' / station "' + station + '"');
    assert.doesNotMatch(html, /openClockStationSetting/, user.role + ' / station "' + station + '"');
  }
});

test('"Open Settings" closes the pop-up and opens Settings, on the Pay Period page', async () => {
  const went = [];
  globalThis.showDashPanel = (name) => went.push('panel:' + name);
  globalThis.settingsOpenLeaf = (id) => went.push('page:' + id);
  openClockPopupFor(ADMIN, 'another-device');
  openClockStationSetting();
  assert.equal(isOpen(), false);
  await new Promise(r => setTimeout(r, 80));
  assert.deepEqual(went, ['panel:settings', 'page:settings-payperiod-section']);
});

// The header re-renders the clock control on every settings sync (which is frequent on a busy day).
// If that replaced the open pop-up's buttons each time, a tap caught mid-press would be lost.
test('re-rendering with nothing changed leaves the open pop-up alone; a real change repaints it', () => {
  openClockPopupFor(ADMIN, 'another-device');
  const before = popoverRepaints;
  renderClockButton(); renderClockButton();
  assert.equal(popoverRepaints, before, 'identical contents must not be replaced');
  applyChange('config.set', { key: 'timeclock_device_id', value: '' });
  renderClockButton();
  assert.equal(popoverRepaints, before + 1);
  assert.match(popover.innerHTML, /Clock-in not set up/);
  setActiveUser(DESK);
  renderClockButton();
  assert.equal(popoverRepaints, before + 2, 'a different person signed in → repaint');
  assert.doesNotMatch(popover.innerHTML, /openClockStationSetting/);
});

test('unchanged: an admin who is not a front-desk user still gets the "station changed" alert', () => {
  const html = openClockPopupFor({ id: 'owner-only', name: 'Owner', role: 'admin' }, 'another-device');
  assert.match(html, /Time-clock station changed/);
  assert.match(html, SETTINGS_BUTTON);
  assert.match(html, /dismissClockNudge\(\)/);
  assert.equal(clockNeedsAttention(), true);
});
