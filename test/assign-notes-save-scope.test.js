// Regression guard for the A&P notes SAVE PATH (the bug Muse shipped in its v6.24: the note boxes were
// moved to the sibling #ga-notes-row strip but the save selectors still scoped to #group-assign-content,
// so A&P customer + visit notes silently never persisted). The CI-match restyle (ap_parity) adds a SECOND
// place the boxes can live — the Notes column inside #group-assign-modal, keyed by data-entry on the
// textarea — so the read path is now mode-aware through _apNoteBox(). This source-invariant tripwire (no
// jsdom) fails the build if either mode loses its anchor or a reader points at the wrong container again.
// Run: node --test-force-exit --test test/assign-notes-save-scope.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'js/app/features/queue.js'), 'utf8');

// Isolate a function body (signature → the next COLUMN-0 declaration) so a match elsewhere in the
// file can't give a false pass, and so the whole body is covered regardless of length.
function body(sig) {
  const i = src.indexOf(sig);
  assert.ok(i >= 0, `function not found (did it move/rename?): ${sig}`);
  const rest = src.slice(i + sig.length);
  const m = rest.match(/\n(?:export function |function |const |let )\w/);   // next top-level decl (indented ones have leading spaces, so ignored)
  return src.slice(i, i + sig.length + (m ? m.index : 2500));
}

test('OFF: the side-strip note box is anchored with data-assign-entry (phone-key + per-entry save need it)', () => {
  const b = body('function _assignGuestNotesHtml(');
  assert.match(b, /class="ga-note-box[^"]*"[^>]*data-assign-entry="\$\{e\.id\}"/, 'ga-note-box must carry data-assign-entry="${e.id}"');
});

test('CI-match: the Notes-column boxes are anchored with data-entry on the textarea itself', () => {
  const b = body('function _apCiNotesColHtml(');
  assert.match(b, /class="ga-custnote[^"]*"[^>]*data-entry="\$\{active\.id\}"/, 'cust-note textarea must carry data-entry="${active.id}"');
  assert.match(b, /class="ga-visitnote[^"]*"[^>]*data-entry="\$\{active\.id\}"/, 'visit-note textarea must carry data-entry="${active.id}"');
});

test('_apNoteBox resolves OFF from the strip and CI-match from the modal — both keyed to the entry', () => {
  const b = body('function _apNoteBox(');
  assert.match(b, /_apParityActive/, '_apNoteBox must branch on the latched parity flag');
  assert.match(b, /#ga-notes-row \[data-assign-entry="\$\{entryId\}"\] \.\$\{cls\}/, 'OFF: read the strip box by data-assign-entry');
  assert.match(b, /#group-assign-modal \.\$\{cls\}\[data-entry="\$\{entryId\}"\]/, 'CI-match: read the modal box by data-entry');
});

test('the input handlers read through _apNoteBox (never a hardcoded wrong container)', () => {
  const vis = body('export function assignGuestVisitNoteInput(');
  assert.match(vis, /_apNoteBox\(entryId, 'ga-visitnote'\)/, 'visit-note input must resolve via _apNoteBox');
  const cust = body('export function assignGuestCustNoteInput(');
  assert.match(cust, /_apNoteBox\(entryId, 'ga-custnote'\)/, 'cust-note input must resolve via _apNoteBox');
});

test('the customer-note flush reads the right container per mode and keys off the LIVE inline phone', () => {
  const b = body('function _flushAssignGuestCustNotes(');
  assert.match(b, /_apParityActive/, 'flush must branch on the parity flag');
  assert.match(b, /#ga-notes-row \.ga-custnote/, 'OFF: flush reads #ga-notes-row .ga-custnote');
  assert.match(b, /#group-assign-modal \.ga-custnote/, 'CI-match: flush reads #group-assign-modal .ga-custnote');
  assert.doesNotMatch(b, /querySelectorAll\([^)]*#group-assign-content \.ga-custnote/, 'flush must NOT read the bare #group-assign-content .ga-custnote (empty in OFF mode → notes silently dropped — the v6.24 bug)');
  // In CI-match the box has no ancestor [data-assign-entry]; its own data-entry carries the id.
  assert.match(b, /ta\.dataset\.entry/, 'CI-match: the box id comes from its own data-entry');
  // The note key comes from the LIVE typed phone: OFF reads the inline card field; CI-match reads the banner
  // field (the phone moved out of the card to the Notes banner — b3 #6/#7). Fall back to entry.phone if absent.
  assert.match(b, /#group-assign-content \[data-assign-entry="\$\{id\}"\] \.ga-phone/, 'OFF: flush resolves the phone key from the inline card phone by entry id');
  assert.match(b, /#ap-notescol-body \.ga-phone\[data-entry="\$\{id\}"\]/, 'CI-match: flush resolves the phone key from the banner phone by entry id (card field removed)');
});

test('_saveAssignOneList captures the visit note through _apNoteBox (mode-aware, guarded on presence)', () => {
  const b = body('function _saveAssignOneList(');
  assert.match(b, /_apNoteBox\(entry\.id, 'ga-visitnote'\)/, 'save must read the visit note via _apNoteBox');
  assert.match(b, /if \(vn\) entry\.txnNote = vn\.value/, 'save must leave txnNote intact when the box is absent (non-active CI-match guest)');
});

// ── b3 #6/#7: editable First/Last/Phone moved from the guest card to the Notes-column owner banner ──
test('CI-match: the guest card no longer renders inline First/Last/Phone (moved to the banner)', () => {
  const b = body('function _apCiGuestCardHtml(');
  assert.doesNotMatch(b, /ga-first|ga-last|ga-phone/, 'the guest card must NOT carry the contact fields — they live in the owner banner now');
});

test('CI-match: the owner banner carries editable First/Last/Phone keyed to the active guest', () => {
  const b = body('function _apCiNotesColHtml(');
  assert.match(b, /class="ga-first" data-entry="\$\{active\.id\}"/, 'banner First input keyed to active.id');
  assert.match(b, /class="ga-last" data-entry="\$\{active\.id\}"/, 'banner Last input keyed to active.id');
  assert.match(b, /class="ga-phone" data-entry="\$\{active\.id\}"/, 'banner Phone input keyed to active.id');
});

test('the banner contact is flushed into the entry before every re-render/save (no lost edit on active-switch)', () => {
  const flush = body('function _apFlushBannerContact(');
  assert.match(flush, /ap-notescol-body/, 'flush must read the banner container, not the card');
  assert.match(flush, /\.ga-first/, 'flush must read the First field');
  assert.match(flush, /\.ga-phone/, 'flush must read the Phone field');
  assert.match(flush, /if \(newName\) entry\.name = newName/, 'a cleared name must NOT overwrite the stored name (blank-name guard, same as the old card capture)');
  assert.match(flush, /_custEditedIds\.add/, 'a real change must flag the entry for the customer-directory sync');
  const save = body('function _saveAssignOneList(');
  assert.match(save, /_apFlushBannerContact\(\)/, '_saveAssignOneList must call the banner flush (runs on active-switch via saveCurrentGroupTabInputs)');
});
