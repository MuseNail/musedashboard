import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { getState } from '../js/app/store.js';
import { salesSummaryTotals } from '../js/app/features/reports.js';

// The Sales → Transactions summary must agree with the Reports tab's money math:
//   Net Total = Total Billed (bill only, refund-netted) = Σ totalCost.
//   Total Collected = grossIncome = billed + gift-card cash (net of promo discount)
//                     − redemptions + tips.
// These tests pin that formula so the two tabs can never drift apart.

function seed({ records = [], queue = [], deletions = [], giftcards = [] }) {
  const s = getState();
  s.records = records; s.queue = queue; s.deletions = deletions; s.giftcards = giftcards;
}

// Local-day window so the gift-card date-string compares line up with localDateStr().
const FROM = new Date(2026, 4, 20, 0, 0, 0);
const TO = new Date(2026, 4, 20, 23, 59, 59, 999);
const inDay = new Date(2026, 4, 20, 15, 0, 0).toISOString();
const nextDay = new Date(2026, 4, 21, 15, 0, 0).toISOString();

test('salesSummaryTotals: Net = billed (refund-netted); Collected = grossIncome formula', () => {
  seed({
    records: [
      { id: 1, status: 'paid', checkinTime: inDay, assignments: [{ cost: 100 }], totalCost: 100, tip: 10 },
      { id: 2, status: 'paid', checkinTime: inDay, assignments: [{ cost: 50 }], totalCost: 50 },
      { id: 3, status: 'refund', checkinTime: inDay, totalCost: -20 },
      { id: 4, status: 'paid', checkinTime: nextDay, assignments: [{ cost: 999 }], totalCost: 999 }, // out of window
    ],
    giftcards: [
      { id: 'g1', datePurchased: '2026-05-20', amount: 100, saleDiscount: 15, redemptions: [] },
      { id: 'g2', datePurchased: '2026-05-21', amount: 200, saleDiscount: 0, redemptions: [] }, // out of window
      { id: 'g3', datePurchased: '2026-05-10', amount: 50, redemptions: [{ date: '2026-05-20', amount: 30 }] },
    ],
  });
  const t = salesSummaryTotals({ from: FROM, to: TO });
  assert.equal(t.net, 130, 'net/billed = 100 + 50 − 20');
  assert.equal(t.billed, 130);
  assert.equal(t.tipsTotal, 10);
  assert.equal(t.gcSoldValue, 100, 'only g1 sold in-window');
  assert.equal(t.gcSoldDiscount, 15);
  assert.equal(t.gcRedeemed, 30, 'g3 redemption falls in-window');
  assert.equal(t.collected, 130 + 100 - 15 - 30 + 10, 'grossIncome = 195');
  assert.equal(t.refundsTotal, 20);
});

test('salesSummaryTotals: collected == net when there are no gift cards or tips', () => {
  seed({ records: [{ id: 1, status: 'paid', checkinTime: inDay, assignments: [{ cost: 80 }], totalCost: 80 }], giftcards: [] });
  const t = salesSummaryTotals({ from: FROM, to: TO });
  assert.equal(t.net, 80);
  assert.equal(t.collected, 80, 'no gc/tips → collected equals net');
});
