// money(n) — shared currency formatter: thousands commas + never "-$0.00".
// utils.js registers a top-level document listener at import, so the globals shim
// MUST be imported first (same pattern as account-badge.test.js).
import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { money } from '../js/app/utils.js';

test('money: basic positive formatting with thousands commas', () => {
  assert.equal(money(0), '$0.00');
  assert.equal(money(5), '$5.00');
  assert.equal(money(1234.5), '$1,234.50');
  assert.equal(money(1000000), '$1,000,000.00');
  assert.equal(money(61), '$61.00');
});

test('money: negatives keep the sign and commas', () => {
  assert.equal(money(-12), '-$12.00');
  assert.equal(money(-1234.56), '-$1,234.56');
});

test('money: never renders "-$0.00" — a tiny negative floors to $0.00', () => {
  assert.equal(money(-0.0), '$0.00');
  assert.equal(money(-0.001), '$0.00');
  assert.equal(money(-0.004), '$0.00');
  assert.equal(money(-0.005), '$0.00');
  assert.ok(!money(-0.004).startsWith('-'));
});

test('money: garbage/empty coerces to $0.00', () => {
  assert.equal(money(null), '$0.00');
  assert.equal(money(undefined), '$0.00');
  assert.equal(money(NaN), '$0.00');
  assert.equal(money('50'), '$50.00');
  assert.equal(money(''), '$0.00');
});
