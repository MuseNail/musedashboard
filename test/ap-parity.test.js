// A&P-parity flag gate (pure). Default OFF (opposite of the check-in workbench's default-ON),
// so the reskinned Assign & Price tech/station pickers ship dark until the owner flips config.ap_parity.
// Run: node --test-force-exit --test test/ap-parity.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apParityEnabled, apParityUrlOverride } from '../js/app/features/checkin-workbench.js';

test('apParityEnabled: salon default is OFF (unset config => off)', () => {
  assert.equal(apParityEnabled(undefined, null), false);   // fresh device, no config, no opt-in
  assert.equal(apParityEnabled(null, null), false);
  assert.equal(apParityEnabled(false, null), false);
  assert.equal(apParityEnabled(true, null), true);          // owner flipped it salon-wide
});

test('apParityEnabled: a device opt-in/out ("1"/"0") overrides the salon setting', () => {
  assert.equal(apParityEnabled(undefined, '1'), true);   // this device forced ON for verification
  assert.equal(apParityEnabled(false, '1'), true);
  assert.equal(apParityEnabled(true, '0'), false);       // this device opted OUT despite salon ON
  assert.equal(apParityEnabled(undefined, '0'), false);
});

test('apParityUrlOverride: parses ?apparity=1|0, else null', () => {
  assert.equal(apParityUrlOverride('?apparity=1'), '1');
  assert.equal(apParityUrlOverride('?foo=x&apparity=0'), '0');
  assert.equal(apParityUrlOverride('?apparity=1&z=2'), '1');
  assert.equal(apParityUrlOverride('?apparity=2'), null);   // only 0/1
  assert.equal(apParityUrlOverride('?other=1'), null);
  assert.equal(apParityUrlOverride(''), null);
  assert.equal(apParityUrlOverride(undefined), null);
});
