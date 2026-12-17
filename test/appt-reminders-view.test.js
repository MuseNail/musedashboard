// The pure core of the bounded reminder stack: reminderView(active, cap) decides which live reminders
// are visible (the soonest `cap`) and how many overflow into the "+N more" chip. Keeping this pure keeps
// the DOM render thin and the cap/sort logic testable.
// Run: node --test-force-exit --test test/appt-reminders-view.test.js
import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { reminderView } from '../js/app/features/appt-reminders.js';

const r = (id, startMs, L = 30) => ({ key: id + '@' + L, a: { id, startMs, name: id }, L });

test('reminderView: empty in → nothing visible, nothing hidden', () => {
  assert.deepEqual(reminderView([], 3), { visible: [], hiddenCount: 0 });
});

test('reminderView: at or under the cap → all visible (soonest first), 0 hidden', () => {
  const a = r('a', 300), b = r('b', 100), c = r('c', 200);
  const v = reminderView([a, b, c], 3);
  assert.deepEqual(v.visible.map(x => x.a.id), ['b', 'c', 'a'], 'sorted by startMs ascending');
  assert.equal(v.hiddenCount, 0);
});

test('reminderView: over the cap → the 3 soonest are visible, the rest counted as hidden', () => {
  const items = [r('a', 500), r('b', 100), r('c', 400), r('d', 200), r('e', 300)];
  const v = reminderView(items, 3);
  assert.deepEqual(v.visible.map(x => x.a.id), ['b', 'd', 'e'], 'the 3 soonest, in order');
  assert.equal(v.hiddenCount, 2);
});

test('reminderView: equal startMs keeps input order (stable), so a re-render does not reshuffle', () => {
  const items = [r('x', 100), r('y', 100), r('z', 100), r('w', 100)];
  const v = reminderView(items, 3);
  assert.deepEqual(v.visible.map(x => x.a.id), ['x', 'y', 'z']);
  assert.equal(v.hiddenCount, 1);
});
