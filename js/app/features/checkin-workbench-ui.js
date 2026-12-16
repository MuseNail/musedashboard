// ── Check-In Workbench — UI layer (v6.45, behind the `checkin_workbench` fallback flag) ─────────────
// The 4-column front-desk workbench (Technicians · Services · Guests · Notes & history) + the station
// floor-picker, display-only price details, and phone numpad pop-ups. Renders into the static shell in
// index.html (#cwb-*). Holds an explicit in-memory party-state object and converts it to queue entries
// via the pure core (checkin-workbench.js) — no DOM scraping. Inline on* handlers are the cwb* exports
// (window-glued in main.js). The live #manual-modal is untouched; showManualAdd delegates here only
// when the flag is on. Kept separate from the pure core so that core stays DOM-free + unit-testable.
import { getState } from '../store.js';
import { newEntryId, money, showToast, escHtml, escAttrJs } from '../utils.js';
import { getTechTurns, nextUpTechId, isAlwaysBonusService, getDedicatedBonusServices, getTechStatusColor, turnsTechPalette, getActiveTurnsOrder } from './turns.js';
import { stationDefs, stationCategories, categoryMaxTechs, finalizeCheckinEntries, nextGroupColor } from './queue.js';
import { stationLayouts } from './floorplan.js';
import { isPaidStatus } from './status.js';
import { lastVisitsCompact, buildCombinedRecords } from './reports.js';
import { filterCustomers, customerNote, preferredRolesFor, persistCustomerNote } from './square-customers.js';
import { waiverActive } from '../waiver-util.js';
import { checkinCounterCells, workbenchValidate, workbenchStateToEntries, workbenchNotesToFlush, workbenchWaiverChrome, floorPickerModel, fmtPhoneDisplay, acNextIndex, techAssignTargets, MAX_PARTY, canAddPartyGuest, sortTechsAlpha } from './checkin-workbench.js';

const cfg = () => getState().config || {};
const svcById = id => (cfg().services || []).find(s => s.id === id);
const staffById = id => (cfg().staff || []).find(s => s.id === id);
// ALL active techs, alphabetical — the preferred-tech picker is customer-level, not today's turn order.
const _allTechsAlpha = () => sortTechsAlpha((cfg().staff || []).filter(s => !(cfg().inactive_staff || []).includes(s.id)));
const qState = () => getState().queue || [];
const $ = id => document.getElementById(id);

const _AV = ['#7c5cbf', '#1a7aa8', '#2a7a4f', '#b0612a', '#8f1a5c', '#1a5252', '#7a4f1a'];
function _avColor(t) { let h = 0; for (const ch of String((t && (t.id || t.name)) || '')) h = (h * 31 + ch.charCodeAt(0)) % 9973; return _AV[h % _AV.length]; }
// The dedicated bonus service that drives the 3rd ("wax") counter cell. Data-driven: the first live
// always-bonus service whose abbr/label reads as wax; null when none is configured (cell shows 0).
function _waxServiceId() { const m = getDedicatedBonusServices().find(d => /wax/i.test(d.abbr || '') || /wax/i.test(d.label || '')); return m ? m.id : null; }
// Base price → label, null-guarded (this salon is heavily tech-priced, so baseCost is often null).
function _priceLabel(s) { return (s && s.baseCost != null && s.baseCost !== '') ? money(s.baseCost) : '—'; }
// Checked-in techs IN TURN-BOARD ORDER (getActiveTurnsOrder = the exact sequence the Turns board shows),
// not alphabetical — so the Technicians column mirrors the rotation order the front desk already reads.
function _checkedInTechs() { return getActiveTurnsOrder().map(id => staffById(id)).filter(Boolean); }

// In-memory party state. Guests keep a numeric id (1..N). prefHand/prefPedi hold the two role tech IDs.
// custNoteLoaded/custNoteTouched drive the data-safety flush guard (workbenchNotesToFlush).
let state = null;
let _acResults = [];   // last returning-customer autocomplete matches (one dropdown open at a time)
let _acIndex = -1;     // keyboard-highlighted row in the open autocomplete list (-1 = focus in the input)
function _blankGuest(id, phone) { return { id, first: '', last: '', phone: phone || '', prefHand: '', prefPedi: '', prefTouched: false, custNote: '', custNoteLoaded: false, custNoteTouched: false, visitNote: '', svcs: [] }; }
function _active() { return state.guests.find(g => g.id === state.active); }
// <option> list for a preferred-tech select, selecting the stored id.
function _techOpts(selId) { return `<option value="">— none —</option>` + _allTechsAlpha().map(t => `<option value="${escAttrJs(t.id)}"${selId === t.id ? ' selected' : ''}>${escHtml(t.name || '')}</option>`).join(''); }

export function checkinWorkbenchOpen() {
  window.floorClearPendingSeat?.();   // retire any stale floor-plan chair target, like showManualAdd
  state = { guests: [_blankGuest(1, '')], active: 1, selecting: null, stationFor: null, techAssignFor: null, isAppointment: false };
  _acIndex = -1;
  const m = $('cwb-modal'); if (!m) { showToast('Check-in workbench unavailable'); return; }
  m.classList.remove('hidden'); m.style.display = 'flex';
  document.addEventListener('keydown', _cwbKeydown, true);
  document.addEventListener('click', _cwbClickAway);
  renderAll();
}
export function cwbClose() {
  // Persist phone-keyed customer notes (kept-on-file, independent of whether they checked in). The pure
  // core applies the guard so an empty, never-seen note can't wipe a saved one.
  if (state) workbenchNotesToFlush(state.guests).forEach(n => persistCustomerNote(n.phone, n.text));
  document.removeEventListener('keydown', _cwbKeydown, true);
  document.removeEventListener('click', _cwbClickAway);
  const m = $('cwb-modal'); if (m) { m.classList.add('hidden'); m.style.display = ''; }
  state = null;
}

// Esc priority (desktop): close the topmost open pop-up (numpad #6 / station #13 / price / tech-assign
// #15) → else close the autocomplete dropdown (#7) → else cancel a pending tech-select (#12b). Never
// closes the whole workbench on Esc. Capture phase so it beats field-level handlers.
function _cwbKeydown(ev) {
  if (!state || ev.key !== 'Escape') return;
  const pop = ['cwb-np-ov', 'cwb-floor-ov', 'cwb-price-ov', 'cwb-techassign-ov'].map($).find(el => el && el.classList.contains('on'));
  if (pop) { ev.preventDefault(); ev.stopPropagation(); pop.classList.remove('on'); if (pop.id === 'cwb-techassign-ov') state.techAssignFor = null; return; }
  const acOpen = document.querySelector('#cwb-guestlist .cwb-ac:not(.hidden)');
  if (acOpen) { ev.preventDefault(); _acIndex = -1; document.querySelectorAll('#cwb-guestlist .cwb-ac').forEach(d => { d.innerHTML = ''; d.classList.add('hidden'); }); return; }
  if (state.selecting != null) { ev.preventDefault(); cwbCancelSelect(); }
}
// Click anywhere that isn't a technician card (or the service "Tech" button that started/switches it)
// while a per-service tech-select is pending → cancel the select (#12b). Bubble phase (NOT capture) so
// the clicked control's own onclick runs FIRST and isn't swallowed; a click on a .cwb-tech assigns via
// its own onclick, and the exemption excludes the Station button (.cwb-bub.station) so picking a station
// cancels the pending tech-select instead of leaving both modes active.
function _cwbClickAway(ev) {
  if (!state || state.selecting == null || !ev.target.closest) return;
  if (ev.target.closest('.cwb-tech') || ev.target.closest('.cwb-bub:not(.station)')) return;
  cwbCancelSelect();
}

// ── render ──────────────────────────────────────────────────────────────────────
function renderAll() { if (!state) return; renderHead(); renderTechs(); renderSvcs($('cwb-svcsearch')?.value || ''); renderGuests(); renderNotes(); }

function renderHead() {
  const n = state.guests.length;
  const sub = $('cwb-sub'); if (sub) sub.textContent = n > 1 ? `· Party of ${n}` : '· Single guest';
  $('cwb-appt')?.classList.toggle('on', state.isAppointment);
}

function renderTechs() {
  const sel = state.selecting != null;
  $('cwb-techcol')?.classList.toggle('select', sel);
  if (sel) { const g = _active(); const s = g && g.svcs[state.selecting]; const sv = s && svcById(s.sid); const el = $('cwb-selfor'); if (el) el.textContent = sv ? (sv.abbr || sv.label) : '—'; }
  const nextId = nextUpTechId();
  const waxId = _waxServiceId();
  const techs = _checkedInTechs();
  let h = '';
  if (!techs.length) h = `<div class="cwb-empty">No techs checked in.<br>Add from the Turns board.</div>`;
  techs.forEach(t => {
    const cells = checkinCounterCells(getTechTurns(t.id), waxId);
    // #5 status dot/ring/text come from the SAME source as the Turns board (getTechStatusColor →
    // turnsTechPalette): Available = green, Working now = rose, plus On break / Off / Assigned.
    const sc = getTechStatusColor(t.id);
    const pal = turnsTechPalette(sc.label);
    const avail = sc.label === 'Available';
    const isNext = t.id === nextId && avail;   // only an idle, available tech is "next up"
    const dotStyle = `background:${pal.line}`;
    const avRing = avail ? '' : `;box-shadow:0 0 0 2px ${pal.line}`;
    const tr = cells.map((c, i) => `<div class="cwb-tcell cwb-tc-${c.key}${c.n ? '' : ' z'}">${c.n}${['t', 'b', 'w'][i]}</div>`).join('');
    // Tap handler: in per-service select mode → assign to that service; otherwise (#15) open the
    // "which guest + which service" pop-up for this tech.
    const tap = sel ? `cwbAssignTech('${escAttrJs(t.id)}')` : `cwbTechTap('${escAttrJs(t.id)}')`;
    // Status word is ALWAYS the real status (e.g. "Available"); the next-up tech keeps that word and gets
    // a separate "Next" badge BELOW it (mirrors the Turns board, which shows Available + a Next-up badge).
    h += `<div class="cwb-tech${isNext ? ' is-next' : ''}" onclick="${tap}">
      <div class="cwb-av" style="background:${_avColor(t)}${avRing}">${escHtml((t.name || '?').charAt(0).toUpperCase())}<span class="cwb-tdot" style="${dotStyle}"></span></div>
      <div class="cwb-meta"><div class="cwb-nm">${escHtml(t.name || '')}</div><div class="cwb-st" style="color:${pal.line}">${pal.word}</div>${isNext ? '<div class="cwb-nextbadge"><span class="msym">arrow_upward</span>Next</div>' : ''}</div>
      <div class="cwb-ttrack">${tr}</div></div>`;
  });
  const list = $('cwb-techlist'); if (list) list.innerHTML = h;
}

function renderSvcs(f) {
  f = (f || '').toLowerCase().trim();
  const g = _active();
  const has = id => g.svcs.some(s => s.sid === id);
  let h = '';
  (cfg().services || []).forEach(s => {
    const hay = ((s.label || '') + ' ' + (s.abbr || '')).toLowerCase();
    if (f && !hay.includes(f)) return;
    const bonus = isAlwaysBonusService(s.id);
    h += `<div class="cwb-svc ${has(s.id) ? 'on' : ''}">
      <button class="cwb-add" onclick="cwbToggleSvc('${escAttrJs(s.id)}')"><span class="msym">${has(s.id) ? 'check_circle' : 'add_circle'}</span><span class="cwb-svcnm">${escHtml(s.label || s.id)}</span>${bonus ? ' <span class="cwb-star">★</span>' : ''}</button>
      <button class="cwb-price" onclick="cwbOpenPrice('${escAttrJs(s.id)}')">${_priceLabel(s)}</button></div>`;
  });
  if (!h) h = `<div class="cwb-empty">No matching services.</div>`;
  const list = $('cwb-svclist'); if (list) list.innerHTML = h;
}

function renderGuests() {
  const techName = id => staffById(id)?.name || '';
  let h = '';
  state.guests.forEach(g => {
    const act = g.id === state.active;
    let srows = '';
    g.svcs.forEach((s, i) => {
      const v = svcById(s.sid); if (!v) return;
      const tn = s.tech ? techName(s.tech) : '';
      srows += `<div class="cwb-srow">
        <span class="cwb-snm">${escHtml(v.label || v.id)}${isAlwaysBonusService(v.id) ? ' <span class="cwb-star">★</span>' : ''}</span>
        <div class="cwb-sp-right">
          <button class="cwb-sprice" onclick="cwbOpenPrice('${escAttrJs(s.sid)}')">${_priceLabel(v)}</button>
          <button class="cwb-bub ${tn ? 'set' : ''}" onclick="cwbStartSelect(${i})"><span class="msym">${tn ? 'person_check' : 'person_add'}</span><span class="cwb-blab">${tn ? escHtml(tn) : 'Tech'}</span></button>
          <button class="cwb-bub station ${s.station ? 'set' : ''}" onclick="cwbOpenFloor(${i})"><span class="msym">chair</span><span class="cwb-blab">${s.station ? escHtml(s.station) : 'Station'}</span></button>
          <button class="cwb-srm msym" onclick="cwbRmSvc(${i})" title="Remove service">close</button>
        </div></div>`;
    });
    if (!g.svcs.length) srows = `<div class="cwb-nosvc">No services yet — tap one in the catalog.</div>`;
    // #4 clicking anywhere on an INACTIVE card switches to it (the collapsed body is pointer-events:none,
    // so inner controls never fire); the active card has no card-level click so its focused fields survive.
    h += `<div class="cwb-gcard ${act ? 'active' : ''}"${act ? '' : ` onclick="cwbSetActive(${g.id})"`}>
      <div class="cwb-ghead">
        <span class="cwb-gbadge">GUEST ${g.id}</span>
        <span class="cwb-gname">${escHtml(g.first || ('Guest ' + g.id))}</span>
        ${act ? '<span class="cwb-gactive">Active</span>' : ''}
        ${g.id !== 1 ? `<button class="cwb-grm msym" onclick="event.stopPropagation();cwbRmGuest(${g.id})" title="Remove guest">person_remove</button>` : ''}
      </div>
      <div class="cwb-gbody ${act ? '' : 'collapsed'}">
        <div class="cwb-fields">
          <div class="cwb-fld"><label>Phone</label><div class="cwb-inpwrap"><input value="${escAttrJs(fmtPhoneDisplay(g.phone))}" inputmode="tel" oninput="cwbSetField(${g.id},'phone',this.value)" onkeydown="cwbAcKey(${g.id},'phone',event)" onblur="cwbPhoneBlur(${g.id})" placeholder="-"><button type="button" class="cwb-npbtn msym" tabindex="-1" onclick="cwbOpenNumpad()" title="Open number pad">dialpad</button><div class="cwb-ac hidden" id="cwb-ac-ph-${g.id}"></div></div></div>
          <div class="cwb-fld"><label>First name</label><input value="${escAttrJs(g.first)}" oninput="cwbSetField(${g.id},'first',this.value)" onkeydown="cwbAcKey(${g.id},'first',event)" onblur="cwbAcClose()"><div class="cwb-ac hidden" id="cwb-ac-fn-${g.id}"></div></div>
          <div class="cwb-fld"><label>Last name</label><input value="${escAttrJs(g.last)}" oninput="cwbSetField(${g.id},'last',this.value)"></div>
        </div>
        <div class="cwb-seclbl">Services (${g.svcs.length})</div>
        ${srows}
      </div></div>`;
  });
  h += canAddPartyGuest(state.guests.length)
    ? `<button class="cwb-addperson" onclick="cwbAddGuest()"><span class="msym">group_add</span>Add another person to party</button>`
    : `<div class="cwb-addperson cwb-addperson-max"><span class="msym">group</span>Max ${MAX_PARTY} people per check-in</div>`;
  const list = $('cwb-guestlist'); if (list) list.innerHTML = h;
  // Est. from $NN (owner decision A — priced services only; "—" when none priced)
  let total = 0, any = false;
  state.guests.forEach(g => g.svcs.forEach(s => { const v = svcById(s.sid); if (v && v.baseCost != null && v.baseCost !== '') { total += Number(v.baseCost) || 0; any = true; } }));
  const est = $('cwb-estval'); if (est) est.textContent = any ? ('from ' + money(total)) : '—';
  _renderChrome();
}

// Primary-button label + bypass banner + "skip waiver" button, mirroring queue.js refreshManualAddChrome.
// The actual routing still lives in finalizeCheckinEntries/routeManualCheckin — this only tells staff what
// WILL happen so a kiosk handoff (or a waiver-less check-in) is never a surprise.
// Kiosk hand-off from the workbench is not built yet (the "waiting for signature" view still targets the
// old #manual-modal). Until that slice lands, the workbench never offers or routes to a kiosk — it checks
// in directly (and finalizeCheckinEntries is called with {noKiosk:true} so routing can't reach it either).
const KIOSK_READY = false;
function _renderChrome() {
  const c = cfg();
  const ch = workbenchWaiverChrome({
    active: waiverActive(c), bypass: !!c.checkin_bypass_mode,
    kioskSet: !!(c.kiosk_device_id || '').trim(), kioskReady: KIOSK_READY, n: state.guests.length,
  });
  const lbl = $('cwb-pri-label'); if (lbl) lbl.textContent = ch.label;
  const ic = $('cwb-pri-icon'); if (ic) ic.textContent = ch.icon;
  const ban = $('cwb-bypass-ban');
  if (ban) {
    const txt = ch.banner === 'bypass'
      ? '<span class="msym">warning</span>Bypass mode is on — this check-in is added <strong>without</strong> a signed waiver.'
      : ch.banner === 'nokiosk'
        ? '<span class="msym">warning</span>This check-in is added <strong>without</strong> a signed waiver.'
        : '';
    if (txt) { ban.innerHTML = txt; ban.classList.remove('hidden'); } else ban.classList.add('hidden');
  }
  const skip = $('cwb-skip-btn'); if (skip) skip.classList.toggle('hidden', !ch.showSkip);
}

function renderNotes() {
  const g = _active();
  const nm = g.first || ('Guest ' + g.id);
  const pills = state.guests.map(x => `<button class="cwb-pill ${x.id === state.active ? 'on' : ''}" onclick="cwbSetActive(${x.id})">${escHtml(x.first || ('Guest ' + x.id))}</button>`).join('');
  const col = $('cwb-notescol'); if (!col) return;
  col.innerHTML = `
    <div class="cwb-ownerban"><div class="ob-g">GUEST ${g.id}</div><div class="ob-nm">${escHtml(nm)}</div><div class="ob-ph">${escHtml(fmtPhoneDisplay(g.phone) || 'no phone yet')}</div><div class="cwb-pills">${pills}</div></div>
    <div class="cwb-nlbl">Preferred techs</div>
    <div class="cwb-prefnotes">
      <label class="cwb-prefrole"><span>Hand</span><select onchange="cwbSetPrefRole(${g.id},'hand',this.value)">${_techOpts(g.prefHand)}</select></label>
      <label class="cwb-prefrole"><span>Pedi</span><select onchange="cwbSetPrefRole(${g.id},'pedi',this.value)">${_techOpts(g.prefPedi)}</select></label>
    </div>
    <div class="cwb-nlbl">Customer note</div>
    <textarea class="cwb-narea cwb-narea--cust" placeholder="Allergies, preferences…" oninput="cwbSetField(${g.id},'custNote',this.value)">${escHtml(g.custNote || '')}</textarea>
    <div class="cwb-nlbl">Last 3 visits</div>
    <div class="cwb-hist">${_visitHistory(g.phone, g.first)}</div>
    <div class="cwb-nlbl">Note for this visit</div>
    <textarea class="cwb-narea cwb-narea--visit" placeholder="e.g. design on ring fingers…" oninput="cwbSetField(${g.id},'visitNote',this.value)">${escHtml(g.visitNote || '')}</textarea>`;
}
// Real last-3 visit lines (date · services · tech · amount + note), reusing the same lastVisitsCompact
// helper the old modal + A&P box use — parity, not a count placeholder.
function _visitHistory(phone, name) {
  if (!(phone || '').replace(/\D/g, '') && !(name || '').trim()) return '<div class="cwb-hist-empty">Add a phone number to see visit history</div>';
  const visits = lastVisitsCompact(buildCombinedRecords(), phone, name, 3, sid => svcById(sid)?.label, tid => staffById(tid)?.name);
  if (!visits.length) return '<div class="cwb-hist-empty">No visits on record yet</div>';
  return visits.map(v => {
    const d = new Date(v.dateMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const amt = (v.isRefund ? '-$' : '$') + Math.abs(v.amount).toFixed(0);
    return `<div class="cwb-hist-row"><div class="cwb-hist-line"><span class="cwb-hist-d">${d}</span> · ${escHtml(v.services)}${v.tech ? ' · ' + escHtml(v.tech) : ''} · <b>${amt}</b>${v.isRefund ? ' · refund' : ''}</div>${v.note ? `<div class="cwb-hist-note">“${escHtml(v.note)}”</div>` : ''}</div>`;
  }).join('');
}

// ── state mutations (inline handlers) ─────────────────────────────────────────────
export function cwbSetActive(id) { if (state.active === id) return; state.active = id; state.selecting = null; renderAll(); }
// Text fields: update state + ONLY the derived chrome — never re-render the guest list on a keystroke,
// or the focused input (and the open autocomplete dropdown under it) would be destroyed mid-type.
export function cwbSetField(id, k, v) {
  const g = state.guests.find(x => x.id === id); if (!g) return;
  g[k] = v;
  if (k === 'custNote') { g.custNoteTouched = true; return; }   // textarea keeps its own value
  if (k === 'visitNote') return;
  if (k === 'phone') {
    cwbAcSearch(id, 'phone', v);
    renderNotes();   // banner phone + visit history (notes column — not the focused input)
  } else if (k === 'first') {
    const nm = $('cwb-guestlist')?.querySelector('.cwb-gcard.active .cwb-gname');
    if (nm) nm.textContent = v || ('Guest ' + id);
    cwbAcSearch(id, 'first', v);
    renderNotes();   // banner name + guest pills
  }
}

// ── returning-customer autocomplete (re-homed from the old modal's acSearchManual) ─────────────────
export function cwbAcSearch(id, field, val) {
  const key = field === 'phone' ? 'ph' : 'fn';
  const drop = $(`cwb-ac-${key}-${id}`);
  // Close EVERY other dropdown (not just the sibling) so only one is ever open — _acResults is a single
  // shared buffer, so a dropdown left open on another guest could otherwise pick against the wrong data.
  document.querySelectorAll('#cwb-guestlist .cwb-ac').forEach(d => { if (d !== drop) { d.innerHTML = ''; d.classList.add('hidden'); } });
  if (!drop) return;
  const results = filterCustomers(val || '', field === 'phone' ? 'phone' : 'first');
  _acResults = results;
  _acIndex = -1;   // a fresh result set starts with focus in the input (not on any row)
  if (!results.length) { drop.innerHTML = ''; drop.classList.add('hidden'); return; }
  drop.innerHTML = results.map((c, i) =>
    `<div class="cwb-aci" data-i="${i}" onmousedown="cwbAcPick(${id},${i})">
      <div class="cwb-acnm">${escHtml(c.display) || '—'}</div>
      <div class="cwb-acph">${escHtml(fmtPhoneDisplay(c.phone)) || 'No phone'}</div>
    </div>`).join('');
  drop.classList.remove('hidden');
}
export function cwbAcClose() { setTimeout(() => { if (!state) return; _acIndex = -1; document.querySelectorAll('#cwb-guestlist .cwb-ac').forEach(d => { d.innerHTML = ''; d.classList.add('hidden'); }); }, 120); }
// Keyboard nav over the open suggestion list (#7): Down enters/advances, Up walks back to the input,
// Enter/Space select the highlighted row (Space only WHILE a row is highlighted, so a space mid-name
// still types). Pure acNextIndex owns the index math; this only moves the highlight + fires the pick.
export function cwbAcKey(id, field, ev) {
  const key = field === 'phone' ? 'ph' : 'fn';
  const drop = $(`cwb-ac-${key}-${id}`);
  if (!drop || drop.classList.contains('hidden')) return;
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    _acIndex = acNextIndex(_acIndex, ev.key, _acResults.length);
    drop.querySelectorAll('.cwb-aci').forEach(el => el.classList.toggle('active', +el.dataset.i === _acIndex));
    const act = drop.querySelector('.cwb-aci.active'); if (act) act.scrollIntoView({ block: 'nearest' });
  } else if ((ev.key === 'Enter' || ev.key === ' ') && _acIndex >= 0) {
    ev.preventDefault();
    cwbAcPick(id, _acIndex);
  }
}
export function cwbAcPick(id, i) {
  const c = _acResults[i]; if (!c) return;
  const g = state.guests.find(x => x.id === id); if (!g) return;
  g.phone = fmtPhoneDisplay(c.phone);
  g.first = c.given_name || '';
  g.last = c.family_name || '';
  // Load this returning customer's saved note (phone-keyed) and mark it loaded, so a later flush is
  // allowed to write it back; an autofill that leaves it untouched re-persists the same value (harmless).
  g.custNote = customerNote(c.phone); g.custNoteLoaded = true; g.custNoteTouched = false;
  // Show their stored preferred Hand/Pedi techs (display only; prefTouched stays false → the entry
  // doesn't re-stamp a preference the directory already holds).
  const roles = preferredRolesFor(c.phone); g.prefHand = roles.hand || ''; g.prefPedi = roles.pedi || '';
  _acResults = []; _acIndex = -1;
  document.querySelectorAll('#cwb-guestlist .cwb-ac').forEach(d => { d.innerHTML = ''; d.classList.add('hidden'); });
  renderGuests(); renderNotes();
}
// Format the phone on blur (#5): 10 digits → (xxx) xxx-xxxx; empty stays empty so the "-" placeholder
// shows. Then close the autocomplete (its onmousedown pick already ran, guarded by cwbAcClose's delay).
export function cwbPhoneBlur(id) {
  const g = state.guests.find(x => x.id === id);
  if (g) { g.phone = fmtPhoneDisplay(g.phone); const inp = $('cwb-guestlist')?.querySelector('.cwb-gcard.active input[inputmode="tel"]'); if (inp) inp.value = g.phone; }
  cwbAcClose();
}
export function cwbToggleSvc(sid) { const g = _active(); const i = g.svcs.findIndex(s => s.sid === sid); if (i >= 0) g.svcs.splice(i, 1); else g.svcs.push({ sid, tech: null, station: null }); state.selecting = null; renderAll(); }
export function cwbRmSvc(i) { _active().svcs.splice(i, 1); state.selecting = null; renderAll(); }
// Preferred tech is a plain front-desk note (#10): two role slots, remembered on the customer. Set a
// role, flag touched so the entry re-stamps it; no re-render (the <select> keeps its own value).
export function cwbSetPrefRole(id, role, v) { const g = state.guests.find(x => x.id === id); if (!g) return; if (role === 'hand') g.prefHand = v; else g.prefPedi = v; g.prefTouched = true; }
export function cwbAddGuest() { if (!canAddPartyGuest(state.guests.length)) return; const id = state.guests.length + 1; state.guests.push(_blankGuest(id, '')); state.active = id; renderAll(); }
export function cwbRmGuest(id) {
  // Track the active guest by object identity across the id reindex — removing a guest BEFORE the active
  // one shifts later ids down, so a plain clamp would silently move "Active" to the wrong card.
  const activeGuest = state.guests.find(g => g.id === state.active);
  state.guests = state.guests.filter(g => g.id !== id);
  state.guests.forEach((g, i) => g.id = i + 1);
  state.active = (activeGuest && state.guests.includes(activeGuest)) ? activeGuest.id : Math.min(state.active, state.guests.length) || 1;
  state.selecting = null;
  renderAll();
}

export function cwbStartSelect(i) { state.selecting = i; renderAll(); showToast('Pick a technician in the left column'); }
export function cwbCancelSelect() { state.selecting = null; renderAll(); }
export function cwbAssignTech(tid) { const g = _active(); if (state.selecting == null || !g.svcs[state.selecting]) return; g.svcs[state.selecting].tech = tid; state.selecting = null; renderAll(); showToast((staffById(tid)?.name || 'Tech') + ' assigned'); }

// ── Tap a tech directly in column 1 (#15): a pop-up to pick which guest + which service ──
// Opens when a tech card is tapped outside per-service select mode. Lists every guest-service row in
// the party; picking one assigns the tapped tech to that service (mirrors the Assign & Price idea).
export function cwbTechTap(tid) {
  state.techAssignFor = tid;
  _renderTechAssign();
  $('cwb-techassign-ov')?.classList.add('on');
}
function _renderTechAssign() {
  const tid = state.techAssignFor;
  const lbl = $('cwb-ta-tech'); if (lbl) lbl.textContent = staffById(tid)?.name || 'tech';
  const body = $('cwb-ta-body'); if (!body) return;
  const targets = techAssignTargets(state.guests);
  if (!state.guests.length) { body.innerHTML = `<div class="cwb-empty">No guests yet.</div>`; return; }
  // One block per guest (the WHOLE party) so a service-less guest shows a hint instead of silently
  // vanishing from the list — reads as "Ann: Gel · Pedi" / "Bea: No services yet".
  let h = '';
  state.guests.forEach(g => {
    const rows = targets.filter(t => t.guestId === g.id);
    h += `<div class="cwb-ta-guest"><div class="cwb-ta-gname">${escHtml(g.first || ('Guest ' + g.id))}</div>`;
    if (!rows.length) { h += `<div class="cwb-ta-none">No services yet</div>`; }
    else rows.forEach(t => {
      const v = svcById(t.sid); const curName = t.currentTech ? (staffById(t.currentTech)?.name || '') : '';
      const mine = t.currentTech === tid;
      h += `<button class="cwb-ta-row${mine ? ' mine' : ''}" onclick="cwbAssignTechTo(${t.guestId},${t.svcIndex})">
        <span class="cwb-ta-svc">${escHtml(v ? (v.label || v.id) : t.sid)}</span>
        <span class="cwb-ta-cur">${mine ? '✓ ' + escHtml(staffById(tid)?.name || '') : (curName ? 'now: ' + escHtml(curName) : 'unassigned')}</span></button>`;
    });
    h += '</div>';
  });
  body.innerHTML = h;
}
export function cwbAssignTechTo(guestId, svcIndex) {
  const tid = state.techAssignFor;
  const g = state.guests.find(x => x.id === guestId);
  if (g && g.svcs[svcIndex]) { g.svcs[svcIndex].tech = tid; showToast((staffById(tid)?.name || 'Tech') + ' assigned'); }
  state.techAssignFor = null;
  $('cwb-techassign-ov')?.classList.remove('on');
  state.active = guestId;   // surface the guest they just assigned
  renderAll();
}

export function cwbToggleAppt() { state.isAppointment = !state.isAppointment; renderHead(); }
export function cwbFilterSvc(v) { renderSvcs(v); }

// station floor-picker
export function cwbOpenFloor(i) { state.stationFor = i; const g = _active(); const v = svcById(g.svcs[i].sid); const el = $('cwb-floorfor'); if (el) el.textContent = v ? (v.label || v.id) : ''; _renderFloor(); $('cwb-floor-ov')?.classList.add('on'); }
// Live-queue seat counts (one bump per seated, non-paid assignment) — the "in use" source.
function _queueOccupancy() {
  const occ = {};
  qState().forEach(e => { if (!isPaidStatus(e.status)) (e.assignments || []).forEach(a => { if (a.station) occ[a.station] = (occ[a.station] || 0) + 1; }); });
  return occ;
}
// Stations already picked for OTHER rows in THIS open check-in (not the row being edited) → shown "Party".
function _partyStations() {
  const out = [];
  state.guests.forEach(g => g.svcs.forEach((s, i) => { if (s.station && !(g.id === state.active && i === state.stationFor)) out.push(s.station); }));
  return out;
}
// Simplified, customer-card-free mirror of the real Floor Plan: the same stations in their actual
// saved positions/colors, scaled to fit the pop-up, each a tappable tile with an occupancy/pick state.
function _renderFloor() {
  const g = _active(); const cur = g.svcs[state.stationFor]?.station || null;
  const maxByType = {}; stationCategories().forEach(c => { maxByType[c.id] = categoryMaxTechs(c.id); });
  const model = floorPickerModel(stationLayouts(), {
    occupancy: _queueOccupancy(), maxByType, selected: cur, party: _partyStations(), maxW: 720, maxH: 430,
  });
  const grid = $('cwb-floorgrid'); if (!grid) return;
  if (!model.tiles.length) { grid.innerHTML = `<div class="cwb-empty">No stations configured.</div>`; return; }
  const hex6 = c => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
  const tiles = model.tiles.map(t => {
    const fs = Math.max(9, Math.min(15, Math.round(t.h * 0.34)));
    let style = `left:${t.left}px;top:${t.top}px;width:${t.w}px;height:${t.h}px;font-size:${fs}px`;
    if (t.state === 'open' && hex6(t.color)) style += `;background:${t.color}1f;border-color:${t.color}99;color:${t.color}`;
    return `<div class="cwb-fp-tile ${t.state}" style="${style}" onclick="cwbPickStation('${escAttrJs(t.id)}')">${escHtml(t.label)}</div>`;
  }).join('');
  grid.innerHTML = `<div class="cwb-fp-canvas" style="width:${model.width}px;height:${model.height}px">${tiles}</div>`;
}
export function cwbPickStation(code) { const g = _active(); if (g.svcs[state.stationFor]) g.svcs[state.stationFor].station = code || null; cwbClosePop('cwb-floor-ov'); renderGuests(); if (code) showToast('Chair ' + code + ' selected'); }

// price details (display-only)
export function cwbOpenPrice(sid) { const v = svcById(sid); if (!v) return; const n = $('cwb-pd-name'); if (n) n.textContent = v.label || v.id; const p = $('cwb-pd-price'); if (p) p.textContent = _priceLabel(v); const d = $('cwb-pd-desc'); if (d) d.textContent = v.desc || 'No description on file. Final pricing is set by the tech at checkout.'; $('cwb-price-ov')?.classList.add('on'); }

// phone numpad
export function cwbOpenNumpad() { const g = _active(); const el = $('cwb-np-disp'); if (el) el.textContent = fmtPhoneDisplay(g.phone) || '—'; $('cwb-np-ov')?.classList.add('on'); }
// Edit on the DIGITS (so backspace works through a formatted string), then store + show formatted (#5).
export function cwbNumKey(k) {
  const g = _active();
  let d = (g.phone || '').replace(/\D/g, '');
  if (k === 'ac') d = ''; else if (k === 'back') d = d.slice(0, -1); else d = (d + k).slice(0, 11);
  g.phone = fmtPhoneDisplay(d);
  const el = $('cwb-np-disp'); if (el) el.textContent = g.phone || '—';
  renderGuests(); renderNotes();
}
export function cwbClosePop(id) { if (state && id === 'cwb-techassign-ov') state.techAssignFor = null; $(id)?.classList.remove('on'); }

// submit — build entries from the pure core, hand to the shared queue routing
function _wbInput() {
  return {
    isAppointment: state.isAppointment,
    guests: state.guests.map(g => ({
      first: g.first, last: g.last, phone: g.phone,
      services: g.svcs.map(s => ({ sid: s.sid, techId: s.tech, station: s.station })),
      visitNote: g.visitNote || '',
      prefTouched: !!g.prefTouched,
      preferredHandTechId: g.prefHand || '',
      preferredPediTechId: g.prefPedi || '',
    })),
  };
}
// Do NOT close here: finalizeCheckinEntries runs async guards (duplicate / appointment) whose "Cancel"
// is meant to leave the builder open so staff can fix and retry. The shared success paths close the
// workbench (afterManualFinalize / same-device kiosk send → window.cwbClose), so a cancelled guard
// keeps the typed party intact.
export function cwbSubmit() {
  const err = workbenchValidate(_wbInput());
  if (err) { showToast(err); return; }
  const entries = workbenchStateToEntries(_wbInput(), { newEntryId, now: Date.now(), groupColor: nextGroupColor() });
  finalizeCheckinEntries(entries, { noKiosk: !KIOSK_READY });   // workbench can't hand off to a kiosk yet
}
// Deliberate escape hatch (shown only when the party would otherwise go to the kiosk): check in now and
// record a bypassed waiver, same path as the old submitManualAddSkip.
export function cwbSubmitSkip() {
  const err = workbenchValidate(_wbInput());
  if (err) { showToast(err); return; }
  const entries = workbenchStateToEntries(_wbInput(), { newEntryId, now: Date.now(), groupColor: nextGroupColor() });
  finalizeCheckinEntries(entries, { skipWaiver: true });
}
