// Choosing the time-clock station (features/timeclock.js setThisClockStation).
// Guard added in v6.33: when a DIFFERENT device is already saved as the station, replacing it stops
// clock-in on that device at once — so the app asks first. (Since v6.32 an admin on their own laptop
// is one tap from this button, via "Open Settings" on the time-clock notice.)
// Run: node --test-force-exit --test test/clock-station.test.js
import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';

// Nothing here may reach the real server. Saving a setting falls back to an HTTP POST when there is
// no live socket, so the network is cut off before any app module loads.
let saveAttempts = 0;
globalThis.fetch = async () => { saveAttempts++; throw new Error('network is off in tests'); };

// Load timeclock.js's dependencies against setup-globals' inert document first, then give the app
// just enough page for a toast (showToast needs its two elements; everything else is "not there").
await import('../js/app/utils.js');
await import('../js/app/sync.js');
const toasts = [];
const toastText = { set textContent(v) { toasts.push(String(v)); } };
const toastBox = { style: {}, classList: { add() {}, remove() {} } };
globalThis.document = {
  getElementById: (id) => (id === 'toast' ? toastBox : id === 'toast-text' ? toastText : null),
  addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
};

const { setThisClockStation, clockStationDeviceId, isClockStation } = await import('../js/app/features/timeclock.js');
const { setActiveUser } = await import('../js/app/session.js');
const { applyChange } = await import('../js/app/store.js');

const THIS_DEVICE = localStorage.getItem('muse_device_id');   // sync.js gives every browser one
const FRONT_DESK_IPAD = 'front-desk-ipad';
const ADMIN = { id: 'u-admin', name: 'Olivia', role: 'admin' };
const DESK  = { id: 'u-desk',  name: 'Dana',   role: 'frontdesk' };

let questions = [];   // every confirm() the app shows
let tapsOk = true;    // what the person answers
globalThis.confirm = (msg) => { questions.push(String(msg)); return tapsOk; };

function given({ signedIn = ADMIN, savedStation = '', clockedIn = [], answer = true } = {}) {
  applyChange('config.set', { key: 'fd_users', value: [ADMIN, DESK] });
  applyChange('config.set', { key: 'timeclock_device_id', value: savedStation });
  for (const u of [ADMIN, DESK]) {
    applyChange('config.set', { key: 'fd_clock_' + u.id, value: clockedIn.includes(u) ? [{ in: Date.now() - 60000, out: null }] : [] });
  }
  setActiveUser(signedIn);
  questions = []; toasts.length = 0; saveAttempts = 0; tapsOk = answer;
}

test('this test file has a device id to work with', () => {
  assert.ok(THIS_DEVICE && THIS_DEVICE !== FRONT_DESK_IPAD);
});

test('no station saved yet → this device becomes the station straight away, no question', () => {
  given({ savedStation: '' });
  setThisClockStation();
  assert.equal(questions.length, 0);
  assert.equal(clockStationDeviceId(), THIS_DEVICE);
  assert.equal(isClockStation(), true);
  assert.ok(saveAttempts >= 1, 'the change is sent to the server');
});

test('another device is the station → the app asks first, and Cancel changes nothing', () => {
  given({ savedStation: FRONT_DESK_IPAD, answer: false });
  setThisClockStation();
  assert.equal(questions.length, 1);
  assert.match(questions[0], /Replace the time-clock station\?/);
  assert.match(questions[0], /ONLY on this device/);
  assert.equal(clockStationDeviceId(), FRONT_DESK_IPAD, 'the saved station must be untouched');
  assert.equal(saveAttempts, 0, 'nothing is sent to the server');
  assert.equal(toasts.length, 0, 'and no "now the station" message');
});

test('another device is the station → OK replaces it', () => {
  given({ savedStation: FRONT_DESK_IPAD, answer: true });
  setThisClockStation();
  assert.equal(questions.length, 1);
  assert.equal(clockStationDeviceId(), THIS_DEVICE);
  assert.ok(saveAttempts >= 1);
  assert.match(toasts.join(' | '), /now the time-clock station/);
});

test('the question says who is affected right now: people currently clocked in', () => {
  given({ savedStation: FRONT_DESK_IPAD, clockedIn: [DESK], answer: false });
  setThisClockStation();
  assert.match(questions[0], /1 person is clocked in right now/);

  given({ savedStation: FRONT_DESK_IPAD, clockedIn: [DESK, ADMIN], answer: false });
  setThisClockStation();
  assert.match(questions[0], /2 people are clocked in right now/);

  given({ savedStation: FRONT_DESK_IPAD, clockedIn: [], answer: false });
  setThisClockStation();
  assert.doesNotMatch(questions[0], /clocked in right now/);
});

test('…and it tells the truth about clocking out: here, or a manager can do it', () => {
  given({ savedStation: FRONT_DESK_IPAD, clockedIn: [DESK], answer: false });
  setThisClockStation();
  assert.match(questions[0], /clock out only on this device/);
  assert.match(questions[0], /a manager can clock them out/);
});

test('a clock-out someone forgot days ago is not counted as "clocked in right now"', () => {
  given({ savedStation: FRONT_DESK_IPAD, clockedIn: [DESK], answer: false });
  const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;
  applyChange('config.set', { key: 'fd_clock_' + ADMIN.id, value: [{ in: threeDaysAgo, out: null }] });
  setThisClockStation();
  assert.match(questions[0], /1 person is clocked in right now/);

  applyChange('config.set', { key: 'fd_clock_' + DESK.id, value: [{ in: threeDaysAgo, out: null }] });
  questions = [];
  setThisClockStation();
  assert.doesNotMatch(questions[0], /clocked in right now/, 'only forgotten punches → nobody is really here');
});

test('a browser with no device id is told to reload — before any question', () => {
  given({ savedStation: FRONT_DESK_IPAD });
  localStorage.setItem('muse_device_id', '');
  try {
    setThisClockStation();
    assert.equal(questions.length, 0);
    assert.equal(clockStationDeviceId(), FRONT_DESK_IPAD);
    assert.match(toasts.join(' | '), /no id yet/);
  } finally { localStorage.setItem('muse_device_id', THIS_DEVICE); }
});

test('this device is already the station → nothing to replace, so no question', () => {
  given({ savedStation: THIS_DEVICE });
  setThisClockStation();
  assert.equal(questions.length, 0);
  assert.equal(clockStationDeviceId(), THIS_DEVICE);
});

test('someone who is not an admin is turned away before any question', () => {
  given({ signedIn: DESK, savedStation: FRONT_DESK_IPAD });
  setThisClockStation();
  assert.equal(questions.length, 0);
  assert.equal(clockStationDeviceId(), FRONT_DESK_IPAD);
  assert.equal(saveAttempts, 0);
  assert.match(toasts.join(' | '), /Only an admin/);
});
