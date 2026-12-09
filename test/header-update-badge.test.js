// Regression guard for the header's version label + the "update available" route (v6.31).
// The version label moved INSIDE the account button. Rule: the WHOLE account button always opens the
// account menu — on a tablet the label is most of that button, and the menu is the only way to Chat,
// Customer screen, Clock in/out and Log out, so the label must never swallow the tap (an update can
// stay pending all day after "Later"). The manual update route (CLAUDE.md → Deployment Rules) is
// therefore a row at the top of that menu, shown only while a newer version is live.
// No jsdom here, so this is a source-invariant tripwire (same idea as assign-notes-save-scope.test.js).
// Run: node --test-force-exit --test test/header-update-badge.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const html = read('index.html');
const css = read('css/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');   // rules only — comments can't satisfy a check
const main = read('js/app/main.js');

// The opening tag of the element with this id (its attributes), or '' when absent.
const openTag = (id) => (html.match(new RegExp(`<[a-z]+[^>]*\\bid="${id}"[^>]*>`)) || [''])[0];

// checkAppVersion()'s source with // comments stripped, so commented-out code can't satisfy a check.
function checkAppVersionCode() {
  const start = main.indexOf('async function checkAppVersion()');
  assert.ok(start >= 0, 'checkAppVersion() not found in main.js (did it move/rename?)');
  const end = main.indexOf('\nfunction ', start + 10);
  return main.slice(start, end > start ? end : start + 3000).replace(/\/\/[^\n]*/g, '');
}

test('the version label lives inside the account button', () => {
  const start = html.indexOf('id="logged-in-user-btn"');
  assert.ok(start >= 0, 'account button #logged-in-user-btn not found in index.html');
  const button = html.slice(start, html.indexOf('</button>', start));
  assert.match(button, /id="app-version-badge"/, '#app-version-badge is expected inside #logged-in-user-btn');
});

test('the version label never takes the tap — the whole account button opens the menu, in every state', () => {
  // Every rule whose selector mentions the label (base, .update-pulse, pseudo-elements, media blocks).
  const rules = [...css.matchAll(/([^{}]*#app-version-badge[^{}]*)\{([^}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2] }));
  assert.ok(rules.some(r => r.sel === '#app-version-badge' && /pointer-events:\s*none/.test(r.body)),
    'base rule: #app-version-badge { pointer-events: none }');
  for (const r of rules) {
    assert.doesNotMatch(r.body, /pointer-events:\s*(auto|all)/, `"${r.sel}" must not make the label tappable again`);
  }
  assert.doesNotMatch(checkAppVersionCode(), /badge\.onclick\s*=\s*(?!null)/, 'no tap handler on the label — the update route is the menu row');
});

test('the account menu carries an update row that is hidden until an update is live', () => {
  const menuStart = html.indexOf('id="user-menu"');
  const btnStart = html.indexOf('id="user-menu-update"');
  assert.ok(menuStart >= 0 && btnStart > menuStart, '#user-menu-update is expected inside #user-menu');
  assert.ok(btnStart < html.indexOf('logout()', menuStart), '#user-menu-update must sit inside the menu, above Log out');
  const tag = openTag('user-menu-update');
  assert.match(tag, /^<button\b/, 'the update row is a real <button> (keyboard + screen-reader reachable)');
  assert.match(tag, /style="[^"]*display:\s*none/, 'hidden by default — it must not show while the app is up to date');
  assert.match(tag, /onclick="[^"]*showUpdatePopup\(\s*updateAvailableVersion\(\)\s*\)/, 'the row opens the update prompt for the live version');
  assert.match(tag, /onclick="[^"]*closeUserMenu\(\)/, 'the row closes the menu it sits in');
});

test('checkAppVersion shows the row when a newer version is live and hides it again when up to date', () => {
  const code = checkAppVersionCode();
  const reset = code.indexOf('setUpdateMenuRow(null)');
  const fetchAt = code.indexOf('fetch(');
  const show = code.indexOf('setUpdateMenuRow(data.version)');
  assert.ok(reset >= 0 && reset < fetchAt, 'the row is hidden up front, so a failed/older check can never leave it showing');
  assert.ok(show > fetchAt, 'the update branch shows the row with the live version');
  assert.match(code, /classList\.add\('update-pulse'\)/, 'the label still pulses so the pending update is discoverable');
  // The helper must actually toggle the row + put the version in its label.
  const helper = main.slice(main.indexOf('function setUpdateMenuRow('));
  assert.ok(main.includes('function setUpdateMenuRow('), 'setUpdateMenuRow() not found in main.js');
  const body = helper.slice(0, helper.indexOf('\n}') + 2);
  assert.match(body, /user-menu-update/, 'it targets the menu row');
  assert.match(body, /style\.display/, 'it shows/hides the row');
  assert.match(body, /user-menu-update-label/, 'it writes the version into the row label');
});
