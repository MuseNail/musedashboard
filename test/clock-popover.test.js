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
    style: {}, innerHTML: '',
    classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c) },
    contains(t) { return t === this || !!(t && t.parent === this); },
    getBoundingClientRect: () => extra.rect || box(0, 0, 0, 0),
    ...extra.props,
  };
}
const popover = fakeEl({ classes: ['hidden'] });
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

const { showClockPopover, toggleClockPopover, dismissClockNudge } = await import('../js/app/features/timeclock.js');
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
