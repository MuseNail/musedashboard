// Pure helpers behind the unified notification bell.
import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildNotifItems, clockStateNeedsAttention, clockPopoverPosition } from '../js/app/notif-util.js';
import { tasksOverdueCount } from '../js/app/utils.js';

// ── buildNotifItems: role-gating + severity order + badge color ──────────────
const FULL = { failedWrites: 1, supportNew: 2, supportReply: 1, chat: 3, tasks: 4, clock: 1, update: 1 };

test('buildNotifItems: admin sees every source, danger-first order, summed total', () => {
  const r = buildNotifItems(FULL, { isAdmin: true, isManager: true });
  assert.deepEqual(r.items.map(i => i.id), ['failedWrites', 'supportNew', 'supportReply', 'chat', 'tasks', 'clock', 'update']);
  assert.equal(r.total, 1 + 2 + 1 + 3 + 4 + 1 + 1);
  assert.equal(r.hasDanger, true);
});

test('buildNotifItems: a plain staffer never sees failed-writes, new-tickets, or clock', () => {
  const r = buildNotifItems(FULL, { isAdmin: false, isManager: false });
  assert.deepEqual(r.items.map(i => i.id), ['supportReply', 'chat', 'tasks', 'update']);
  assert.equal(r.hasDanger, false, 'no danger item for a non-admin/manager');
  assert.equal(r.total, 1 + 3 + 4 + 1); // supportReply + chat + tasks + update
});

test('buildNotifItems: a manager sees failed-writes + new-tickets but NOT the admin-only clock', () => {
  const r = buildNotifItems(FULL, { isAdmin: false, isManager: true });
  assert.ok(r.items.some(i => i.id === 'failedWrites'));
  assert.ok(r.items.some(i => i.id === 'supportNew'));
  assert.ok(!r.items.some(i => i.id === 'clock'), 'clock is admin-only');
  assert.equal(r.hasDanger, true);
});

test('buildNotifItems: zero counts yield an empty, danger-free result', () => {
  const r = buildNotifItems({}, { isAdmin: true, isManager: true });
  assert.deepEqual(r.items, []);
  assert.equal(r.total, 0);
  assert.equal(r.hasDanger, false);
});

test('buildNotifItems: badge is non-danger when only non-failed items are present', () => {
  const r = buildNotifItems({ chat: 2, tasks: 1 }, { isAdmin: true, isManager: true });
  assert.equal(r.hasDanger, false);
  assert.equal(r.total, 3);
});

test('buildNotifItems: fdDraft (unpublished FD schedule) is admin-only and non-danger', () => {
  const admin = buildNotifItems({ fdDraft: 1 }, { isAdmin: true, isManager: true });
  assert.ok(admin.items.some(i => i.id === 'fdDraft'), 'admin sees the unpublished-schedule nudge');
  assert.equal(admin.hasDanger, false, 'an unpublished draft is not a danger');
  const mgr = buildNotifItems({ fdDraft: 1 }, { isAdmin: false, isManager: true });
  assert.ok(!mgr.items.some(i => i.id === 'fdDraft'), 'a non-admin manager (no access to the FD builder) does not see it');
  const staff = buildNotifItems({ fdDraft: 1 }, { isAdmin: false, isManager: false });
  assert.ok(!staff.items.some(i => i.id === 'fdDraft'), 'a plain staffer does not see it');
});

// ── clockStateNeedsAttention: only the actionable 'warn' state ───────────────
test('clockStateNeedsAttention: only warn is actionable (notice is a permanent, non-clearable state)', () => {
  assert.equal(clockStateNeedsAttention('warn'), true);
  assert.equal(clockStateNeedsAttention('notice'), false);
  assert.equal(clockStateNeedsAttention('clock'), false);
  assert.equal(clockStateNeedsAttention('hidden'), false);
  assert.equal(clockStateNeedsAttention(undefined), false);
});

// ── The bell's "Time-clock station changed" row → the time-clock pop-up ──────
// The row used to do nothing: the pop-up was placed from #clock-btn, a row INSIDE the account menu,
// which is closed when the tap comes from the bell — a hidden element measures as an all-zero box,
// so the pop-up landed off-screen. And the same tap then reached the "tap outside closes it"
// listener, which closed it again.
const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });

test('clockPopoverPosition: hangs 8px under a visible anchor, right edges aligned', () => {
  // the account button on a 1440px-wide screen
  assert.deepEqual(clockPopoverPosition(box(1168, 21, 116, 34), 1440), { top: 63, right: 156 });
});

test('clockPopoverPosition: a hidden or missing anchor never sends the pop-up off-screen', () => {
  const hidden = box(0, 0, 0, 0);   // what getBoundingClientRect() returns for an element inside a closed menu
  for (const anchor of [hidden, null, undefined]) {
    const pos = clockPopoverPosition(anchor, 1440);
    assert.ok(pos.right >= 8 && pos.right < 400, `right=${pos.right} must keep the 264px pop-up on a 1440px screen`);
    assert.ok(pos.top > 0 && pos.top < 200, `top=${pos.top} must be near the header`);
  }
});

test('clockPopoverPosition: keeps an 8px gutter when the anchor touches the right edge', () => {
  assert.equal(clockPopoverPosition(box(700, 82, 120, 44), 820).right, 8);
});

test("the bell's time-clock row opens the pop-up (it never presses the clock button or toggles)", () => {
  // Behaviour of the pop-up itself (placement, the opening tap, tap-outside) → test/clock-popover.test.js.
  const notif = readFileSync(new URL('../js/app/features/notifications.js', import.meta.url), 'utf8').replace(/\/\/[^\n]*/g, '');
  const start = notif.indexOf('export function openNotifTarget(');
  assert.ok(start >= 0, 'openNotifTarget() not found in notifications.js');
  const body = notif.slice(start, notif.indexOf('\n}', start));
  const bellCase = (body.match(/case 'clock':([^\n]*)/) || [])[1] || '';
  assert.match(bellCase, /showClockPopover\(\)/, "openNotifTarget('clock') must call showClockPopover()");
  assert.doesNotMatch(bellCase, /onClockBtn|toggleClockPopover/);
});

// ── tasksOverdueCount: overdue + visible-to-me, not completed ────────────────
const NOW = new Date('2026-11-11T12:00:00').getTime();
const past = '2026-11-10', future = '2026-12-01';

test('tasksOverdueCount: counts past-due, uncompleted, visible tasks only', () => {
  const tasks = [
    { id: 'a', due: past,   completed: false, assignee: 'fd:me' },   // overdue, mine → count
    { id: 'b', due: past,   completed: true,  assignee: 'fd:me' },   // done → skip
    { id: 'c', due: future, completed: false, assignee: 'fd:me' },   // not due yet → skip
    { id: 'd', due: past,   completed: false, assignee: 'fd:other' },// not mine → skip (non-manager)
    { id: 'e', due: '',     completed: false, assignee: 'fd:me' },   // no due date → skip
  ];
  assert.equal(tasksOverdueCount(tasks, 'fd:me', false, NOW), 1);
});

test('tasksOverdueCount: a manager sees every overdue task; Anyone-tasks count for all', () => {
  const tasks = [
    { id: 'a', due: past, completed: false, assignee: 'fd:other' },
    { id: 'b', due: past, completed: false, assignee: '' },   // Anyone
  ];
  assert.equal(tasksOverdueCount(tasks, 'fd:me', true, NOW), 2, 'manager sees all');
  assert.equal(tasksOverdueCount(tasks, 'fd:me', false, NOW), 1, 'staffer sees own(0) + Anyone(1)');
});

test('tasksOverdueCount: empty / undefined list is zero', () => {
  assert.equal(tasksOverdueCount([], 'fd:me', false, NOW), 0);
  assert.equal(tasksOverdueCount(undefined, 'fd:me', true, NOW), 0);
});
