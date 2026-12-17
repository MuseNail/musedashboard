// Unit tests for the appointment-reminder collapsed-stack model (pure, DOM-free).
// collapsedStack(active, maxPeek) decides what the top-right toast shows:
//   front           = the single soonest reminder (the visible card), or null when none
//   behind          = up to `maxPeek` of the next-soonest (the cards that peek behind the front)
//   extraBehindCount= how many reminders sit behind the front in total (total − 1) → the "+N more" text
//   totalCount      = all active reminders
//   all             = every reminder, soonest-first (the expanded list)
import './setup-globals.js';   // FIRST — shims localStorage/document so the app modules import under Node
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collapsedStack } from '../js/app/features/appt-reminders.js';

const mk = (id, startMs) => ({ key: id + '@30', a: { id, startMs, name: id }, L: 30 });

test('empty → no front, nothing behind', () => {
  const s = collapsedStack([], 3);
  assert.equal(s.front, null);
  assert.deepEqual(s.behind, []);
  assert.equal(s.extraBehindCount, 0);
  assert.equal(s.totalCount, 0);
  assert.deepEqual(s.all, []);
});

test('one → it is the front, nothing behind', () => {
  const only = mk('a', 100);
  const s = collapsedStack([only], 3);
  assert.equal(s.front, only);
  assert.deepEqual(s.behind, []);
  assert.equal(s.extraBehindCount, 0);
  assert.equal(s.totalCount, 1);
});

test('within peek budget → all extras peek, none overflow', () => {
  const items = [mk('a', 300), mk('b', 100), mk('c', 200)]; // 3 total, maxPeek 3
  const s = collapsedStack(items, 3);
  assert.equal(s.front.a.id, 'b');                     // soonest is the front
  assert.deepEqual(s.behind.map(x => x.a.id), ['c', 'a']); // next two peek, soonest-first
  assert.equal(s.extraBehindCount, 2);                 // total − 1
  assert.equal(s.totalCount, 3);
});

test('over peek budget → peek caps at maxPeek, count reflects ALL behind the front', () => {
  const items = [mk('a', 500), mk('b', 100), mk('c', 400), mk('d', 200), mk('e', 300)]; // 5 total
  const s = collapsedStack(items, 3);
  assert.equal(s.front.a.id, 'b');                          // soonest
  assert.deepEqual(s.behind.map(x => x.a.id), ['d', 'e', 'c']); // only 3 peek (next-soonest)
  assert.equal(s.extraBehindCount, 4);                     // total − 1, NOT total − 1 − peek (matches the spec "+4 more")
  assert.equal(s.totalCount, 5);
  assert.deepEqual(s.all.map(x => x.a.id), ['b', 'd', 'e', 'c', 'a']); // full list, soonest-first
});

test('ties keep input order (stable sort)', () => {
  const items = [mk('a', 100), mk('b', 100), mk('c', 100)];
  const s = collapsedStack(items, 3);
  assert.equal(s.front.a.id, 'a');
  assert.deepEqual(s.all.map(x => x.a.id), ['a', 'b', 'c']);
});
