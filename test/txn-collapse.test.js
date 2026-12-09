import './setup-globals.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Regression guard for the v6.30 party-collapse bug: renderTransactions tags party
// CHILD rows with class `txn-hidden` and togglePartyRows toggles that class to
// expand/collapse. If the CSS rule that actually hides them is missing, party rows
// render permanently expanded and the "tap to expand" interaction is dead — exactly
// the bug that shipped in the WIP build. The app has no DOM in the test harness, so we
// pin the two halves of the contract statically: the render EMITS the class AND the
// stylesheet DEFINES it as hidden.
const root = fileURLToPath(new URL('..', import.meta.url));
const reports = readFileSync(root + 'js/app/features/reports.js', 'utf8');
const css = readFileSync(root + 'css/styles.css', 'utf8');

test('renderTransactions still tags party child rows with txn-hidden', () => {
  assert.match(reports, /txn-hidden/, 'reports.js must emit the txn-hidden class on party child rows');
});

test('styles.css defines .txn-hidden as display:none so party rows actually collapse', () => {
  // Match a `.txn-hidden` selector whose block sets display:none (allow other selectors in the group).
  const re = /\.txn-hidden[^{]*\{[^}]*display\s*:\s*none[^}]*\}/i;
  assert.match(css, re, '.txn-hidden must resolve to display:none or party rows never collapse');
});
