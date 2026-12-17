// ── Queue: live queue render, status flow, modals (assign/pricing, split/merge) ─
// Reads the queue from the store; persists every change via dispatch('queue.upsert'
// | 'queue.remove'). Modal editing mutates the in-store entry as a local buffer and
// commits with a dispatch on save (matching the original "edit then save" UX).

import { getState } from '../store.js';
import { dispatch, DEVICE_ID } from '../sync.js';
import { showToast, formatElapsed, byName, todayStr, localDateStr, openNumpad, commitNumpad, partyLetterMap, newEntryId, ticketTotal, lineCharge, escHtml, escAttrJs, dateBtnLabel } from '../utils.js';
import { GROUP_COLORS, DUP_PAID_WINDOW_MS } from '../config.js';
import { findDuplicateCheckins } from './dup-guard.js';
import { ui, canDo, getActiveUser } from '../session.js';
import { getAssignmentStatus, applyEntryStatus, applyAssignmentStatus, setAssignmentStatus, isPaidStatus, serviceLineStyle, effectiveServiceStatus, isAwaitingPrice, isTechPriced } from './status.js';
import { isServiceVisibleOnDash } from './catalog.js';
import { serviceTimeInfo } from './servicetime.js';
import { getBubblePrefs } from './bubble-prefs.js';
import { staffOnBreakNow } from './breaks.js';
import { squareUpsertCustomer, upsertPartyCustomers, showEditCustomer, customerDirectory, customerNeedsUpdate, customerNote, notePhoneKey, cardNotePreview, flushAllManualCustNotes, preferredTechIdFor, preferredTechBadgeHtml, preferredTechName, preferredRolesFor } from './square-customers.js';
import { lastVisitsCompact, buildCombinedRecords } from './reports.js';
import { waiverActive } from '../waiver-util.js';
import { HANDOFF_TTL_MS, handoffNonce, handoffEntryId, buildHandoff, handoffTombstone, handoffIsTombstone, handoffResult, handoffPrimaryName, handoffMultiGuest } from './checkin-handoff.js';
import { buildCheckinAssignments, checkinWbUrlOverride, checkinWorkbenchEnabled, apParityEnabled, apParityUrlOverride, checkinCounterCells, floorPickerModel, stationOccupancy, waxBonusServiceId, apTechAssignTargets } from './checkin-workbench.js';
import { techCardHtml, floorTilesHtml, techAvatarColor, svcCatalogRowHtml, colHeadHtml, svcSearchHtml, notesPillHtml, prefRoleHtml, guestCardHeadHtml } from './pickers-shared.js';

const cfg   = () => getState().config;
const q     = () => getState().queue;
const svc   = id => cfg().services.find(s => s.id === id);
const staffById = id => cfg().staff.find(s => s.id === id);
const activeStaff = () => cfg().staff.filter(s => !cfg().inactive_staff.includes(s.id));
// ── Station categories + stations (editable in Settings; synced as config) ────
// A CATEGORY = { id, label, color, w, h } stored in config.station_categories.
//   id    = STABLE key referenced by station.type (renaming only changes label).
//   color = floor-plan accent; w/h = default tile size for that category's stations.
// A STATION = { id, type, label } in config.stations. id is the STABLE key (used as
// the a.station value + station_layout key), so renaming only changes the label and
// never breaks seated customers, floor layout, or historical records. When either
// list is empty we fall back to the original Pedicure/Manicure defaults, so existing
// installs behave identically until the operator edits them.
export const DEFAULT_CATEGORIES = [
  { id: 'P', label: 'Pedicure', color: '#1a5c7a', w: 152, h: 116, maxTechs: 3 },
  { id: 'M', label: 'Manicure', color: '#785a1a', w: 108, h: 70,  maxTechs: 1 },
];
export const DEFAULT_STATIONS = [
  ...Array.from({length:12}, (_,i)=>({ id:`P${i+1}`, type:'P', label:`P${i+1}` })),
  ...Array.from({length:15}, (_,i)=>({ id:`M${i+1}`, type:'M', label:`M${i+1}` })),
];
const CATEGORY_PALETTE = ['#1a5c7a','#785a1a','#5c3d8f','#2a7a4f','#7a2a1a','#1a5252','#7a1a5c'];
export function stationCategories() { const c = cfg().station_categories; return Array.isArray(c) && c.length ? c : DEFAULT_CATEGORIES; }
export function categoryDef(typeId) { const cats = stationCategories(); return cats.find(c => c.id === typeId) || cats[0]; }
export function stationDefs() { const s = cfg().stations; return Array.isArray(s) && s.length ? s : DEFAULT_STATIONS; }
export function getStations()  { return stationDefs().map(s => s.id); }
export function stationType(id) { const d = stationDefs().find(s => s.id === id); return d ? d.type : (id && id[0] === 'M' ? 'M' : 'P'); }
export function stationLabel(id){ const d = stationDefs().find(s => s.id === id); return d ? (d.label || d.id) : id; }
function commitStations(next) { dispatch('config.set', { key: 'stations', value: next }); }
function commitCategories(next) { dispatch('config.set', { key: 'station_categories', value: next }); }

// ── Category CRUD ─────────────────────────────────────────────────────────────
export function addStationCategory() {
  const cats = stationCategories().map(c => ({ ...c }));
  const ids = new Set(cats.map(c => c.id));
  let id = '';
  for (let i = 0; i < 26; i++) { const ch = String.fromCharCode(65 + i); if (!ids.has(ch)) { id = ch; break; } }
  if (!id) { let n = 1; while (ids.has(`C${n}`)) n++; id = `C${n}`; }
  cats.push({ id, label: 'New Category', color: CATEGORY_PALETTE[cats.length % CATEGORY_PALETTE.length], w: 130, h: 90, maxTechs: 1 });
  commitCategories(cats);
  return id;
}
export function renameStationCategory(id, label) {
  commitCategories(stationCategories().map(c => c.id === id ? { ...c, label: (label || '').trim() || c.id } : { ...c }));
}
export function setStationCategoryColor(id, color) {
  commitCategories(stationCategories().map(c => c.id === id ? { ...c, color: color || c.color } : { ...c }));
}
// Max concurrent techs a station of this category can hold (e.g. pedicure 3, manicure 1).
// Drives the floor-plan capacity check on tech-drag + how many avatars a tile shows.
export function setStationCategoryMaxTechs(id, n) {
  const v = Math.max(1, Math.min(9, parseInt(n, 10) || 1));
  commitCategories(stationCategories().map(c => c.id === id ? { ...c, maxTechs: v } : { ...c }));
}
export function categoryMaxTechs(typeId) { return Math.max(1, parseInt(categoryDef(typeId)?.maxTechs, 10) || 1); }
export function deleteStationCategory(id) {
  if (stationCategories().length <= 1) { showToast('Keep at least one category'); return false; }
  const used = stationDefs().some(s => s.type === id);
  if (used) { showToast(`Move or remove this category's stations first`); return false; }
  commitCategories(stationCategories().filter(c => c.id !== id).map(c => ({ ...c })));
  return true;
}
export function confirmDeleteStationCategory(id) {
  const cat = categoryDef(id);
  const doDel = () => { if (deleteStationCategory(id)) renderStationsSettings(); };
  if (window.showWarnModal) window.showWarnModal('Delete category?', `Remove the "${cat?.label || id}" category?`, doDel);
  else if (confirm(`Delete category ${cat?.label || id}?`)) doDel();
}

// ── Station CRUD ──────────────────────────────────────────────────────────────
export function addStation(type) {
  const cats = stationCategories();
  const t = cats.some(c => c.id === type) ? type : cats[0].id;
  const defs = stationDefs().map(s => ({ ...s }));
  const ids = new Set(defs.map(s => s.id));
  let n = 1; while (ids.has(`${t}${n}`)) n++;
  const id = `${t}${n}`;
  defs.push({ id, type: t, label: id });
  commitStations(defs);
  return id;
}
export function renameStation(id, label) {
  commitStations(stationDefs().map(s => s.id === id ? { ...s, label: (label || '').trim() || s.id } : { ...s }));
}
export function setStationType(id, type) {
  const t = stationCategories().some(c => c.id === type) ? type : stationCategories()[0].id;
  commitStations(stationDefs().map(s => s.id === id ? { ...s, type: t } : { ...s }));
}
export function deleteStation(id) {
  const seated = q().some(e => !isPaidStatus(e.status) && (e.station === id || (e.assignments || []).some(a => a.station === id)));
  if (seated) { showToast(`Can't delete ${stationLabel(id)} — a customer is seated there`); return false; }
  commitStations(stationDefs().filter(s => s.id !== id).map(s => ({ ...s })));
  return true;
}
export function confirmDeleteStation(id) {
  const doDel = () => { if (deleteStation(id)) renderStationsSettings(); };
  if (window.showWarnModal) window.showWarnModal('Delete station?', `Remove ${stationLabel(id)} from the floor plan and the station picker?`, doDel);
  else if (confirm(`Delete ${stationLabel(id)}?`)) doDel();
}
export function renderStationsSettings() {
  const el = document.getElementById('settings-stations-section'); if (!el) return;
  const defs = stationDefs();
  const cats = stationCategories();
  const typeOpts = sel => cats.map(c => `<option value="${c.id}" ${sel===c.id?'selected':''}>${(c.label||c.id).replace(/"/g,'&quot;')}</option>`).join('');
  const group = cat => {
    const list = defs.filter(s => s.type === cat.id);
    const rows = list.map(s => `
      <div class="flex items-center gap-2 bg-surface-container-lowest rounded-xl px-3 py-2 border border-surface-container-high">
        <input value="${(s.label || s.id).replace(/"/g,'&quot;')}" onchange="renameStation('${s.id}',this.value);renderStationsSettings()"
          class="flex-1 bg-transparent border-b border-surface-container-high py-1 text-sm font-headline focus:border-primary outline-none">
        <select onchange="setStationType('${s.id}',this.value);renderStationsSettings()" class="text-xs font-body border border-surface-container-high rounded-lg px-1.5 py-1 bg-transparent">
          ${typeOpts(s.type)}
        </select>
        <button onclick="confirmDeleteStation('${s.id}')" class="w-8 h-8 rounded-lg text-outline hover:text-error hover:bg-error/10 flex items-center justify-center flex-shrink-0"><span class="material-symbols-outlined" style="font-size:18px">delete</span></button>
      </div>`).join('');
    return `<div class="mb-4 border border-surface-container-high rounded-2xl p-3">
      <div class="flex items-center gap-2 mb-2">
        <input type="color" value="${cat.color || '#1a5c7a'}" onchange="setStationCategoryColor('${cat.id}',this.value);renderStationsSettings()" title="Floor-plan color"
          class="w-7 h-7 rounded-lg border border-surface-container-high bg-transparent cursor-pointer flex-shrink-0 p-0">
        <input value="${(cat.label || cat.id).replace(/"/g,'&quot;')}" onchange="renameStationCategory('${cat.id}',this.value);renderStationsSettings()"
          class="flex-1 bg-transparent border-b border-surface-container-high py-1 text-sm font-headline font-semibold focus:border-primary outline-none">
        <label class="text-[11px] font-body text-on-surface-variant flex items-center gap-1 flex-shrink-0" title="Max techs that can work one customer at this kind of station at once">techs
          <input type="number" min="1" max="9" value="${cat.maxTechs || 1}" onchange="setStationCategoryMaxTechs('${cat.id}',this.value);renderStationsSettings()"
            class="w-11 bg-transparent border border-surface-container-high rounded-lg px-1 py-1 text-xs font-body text-center focus:border-primary outline-none"></label>
        <span class="text-xs font-body text-on-surface-variant">(${list.length})</span>
        <button onclick="addStation('${cat.id}');renderStationsSettings()" class="text-xs font-headline font-bold text-primary flex items-center gap-1 hover:opacity-70"><span class="material-symbols-outlined" style="font-size:16px">add</span>Station</button>
        <button onclick="confirmDeleteStationCategory('${cat.id}')" title="Delete category" class="w-8 h-8 rounded-lg text-outline hover:text-error hover:bg-error/10 flex items-center justify-center flex-shrink-0"><span class="material-symbols-outlined" style="font-size:18px">delete_sweep</span></button>
      </div>
      <div class="space-y-1.5">${rows || '<div class="text-xs font-body text-on-surface-variant italic px-1">No stations yet</div>'}</div>
    </div>`;
  };
  el.innerHTML = `
    <p class="text-xs font-body text-on-surface-variant mb-4">Categories group stations on the Floor Plan (each has its own color &amp; zone). Stations appear on the Floor Plan and in the Assign &amp; Price station picker. Renaming keeps history intact; a station can't be deleted while a customer is seated there, and a category can't be deleted while it still has stations.</p>
    ${cats.map(group).join('')}
    <button onclick="addStationCategory();renderStationsSettings()" class="w-full mt-1 py-2.5 rounded-xl border border-dashed border-surface-container-high text-sm font-headline font-bold text-primary flex items-center justify-center gap-1 hover:bg-primary/5"><span class="material-symbols-outlined" style="font-size:18px">add</span>Add category</button>`;
}

// Single write path for queue entries. A FINALIZED (paid) entry mirrors to its record on
// every change — so the record (the source of truth for reports/edits) can never silently
// diverge from the board (the bug behind 3 records losing a $2 fee). saveRecord is
// idempotent (overwrites by id), so the redundant save on already-record-saving paths
// (updateStatus) is harmless. Non-paid edits don't touch records.
const upsert = entry => { dispatch('queue.upsert', { entry }); if (isPaidStatus(entry.status)) window.saveRecord?.(entry); };

// ── Queue history (read-only past-day view) ───────
// Source: the daily turns-history snapshot (turns.js archives q() into
// muse_turns_history each night), so a past day's queue is recoverable without
// any extra storage. View is read-only — actions only make sense on today's live queue.
let queueViewingHistory = null;

export function openQueueHistoryPicker(ev) {
  const today = new Date();
  const presets = [0, 1, 2, 3, 4, 5, 6].map(n => {
    const d = new Date(today); d.setDate(d.getDate() - n);
    return { label: n === 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`, date: localDateStr(d) };
  });
  window.openDayPicker?.(ev, { value: (queueViewingHistory && queueViewingHistory.date) || todayStr(), onPick: loadQueueHistory, presets });
}
export function loadQueueHistory(dateStr) {
  if (!dateStr || dateStr === todayStr()) { clearQueueHistory(); return; }
  const hist = JSON.parse(localStorage.getItem('muse_turns_history') || '{}')[dateStr];
  queueViewingHistory = { date: dateStr, snapshot: (hist && hist.snapshot) || [] };
  const btn = document.getElementById('queue-date-btn-val'); if (btn) btn.textContent = dateBtnLabel(dateStr);
  renderQueue();
}
export function clearQueueHistory() {
  queueViewingHistory = null;
  const btn = document.getElementById('queue-date-btn-val'); if (btn) btn.textContent = dateBtnLabel(null);
  renderQueue();
}
// Prev/next-day arrows on the Date bubble. Stepping to today (or a future day) returns
// to the live view; you can't go past today (no future queue history).
export function shiftQueueDate(dir) {
  const cur = queueViewingHistory ? new Date(queueViewingHistory.date + 'T12:00:00') : new Date();
  cur.setDate(cur.getDate() + dir);
  const today = new Date(); today.setHours(0,0,0,0); cur.setHours(0,0,0,0);
  if (cur >= today) { clearQueueHistory(); return; }
  loadQueueHistory(localDateStr(cur));
}

function renderQueueHistoryView(list, empty) {
  const { date, snapshot } = queueViewingHistory;
  empty?.classList.add('hidden');
  const dateLabel = new Date(date + 'T12:00:00').toLocaleDateString('en-US', { weekday:'long', month:'short', day:'numeric' });
  const banner = `<div class="bg-secondary-container/30 rounded-xl px-4 py-2 mb-3 text-sm font-body text-on-surface-variant flex items-center gap-2"><span class="material-symbols-outlined" style="font-size:16px">history</span> Viewing ${dateLabel} — read only</div>`;
  // Source from synced transaction records for the day (reliable + cross-device — the
  // same source Reports & Turns history use). The device-local snapshot was unreliable
  // (only written if archiveTurnsForToday ran on THIS device), so it's just a fallback.
  const recs = (window.buildCombinedRecords?.() || [])
    .filter(r => isPaidStatus(r.status) && localDateStr(new Date(r.checkinTime)) === date)
    .map(r => ({ id: r.id, name: r.name, phone: r.phone || '', services: r.services || [], assignments: r.assignments || [], totalCost: r.totalCost || 0, status: r.status, checkinTime: r.checkinTime }));
  const entries = recs.length ? recs : (snapshot || []);
  if (entries.length === 0) { list.innerHTML = banner + '<div class="text-center py-12 text-on-surface-variant text-sm font-body">No queue records saved for this day.</div>'; return; }
  const badge = { waiting:'badge-waiting', inservice:'badge-inservice', complete:'badge-complete', paid:'badge-done', done:'badge-done' };
  const groups = [ { key:'waiting', label:'Waiting' }, { key:'inservice', label:'In Service' }, { key:'complete', label:'Done' }, { key:'paid', label:'Paid' } ];
  const row = e => {
    const techs = [...new Set((e.assignments||[]).filter(a=>a.techId).map(a=>staffById(a.techId)?.name).filter(Boolean))].join(', ');
    const svcs = (e.services||[]).map(sid => svc(sid)?.label || sid).join(', ') || '—';
    const time = new Date(e.checkinTime).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' });
    return `<div class="bg-surface-container-lowest rounded-xl px-5 py-3 border border-surface-container-high flex items-center justify-between opacity-90">
      <div class="min-w-0"><div class="flex items-center gap-2 flex-wrap"><span class="font-headline font-semibold text-on-surface text-sm">${e.name}</span><span class="text-[11px] px-2 py-0.5 rounded-full font-body font-semibold ${badge[e.status]||'badge-done'}">${e.status}</span></div>
        <div class="text-xs font-body text-on-surface-variant">${svcs}${techs ? ' · ' + techs : ''}</div>
        <div class="text-[11px] font-body text-outline">${time}</div></div>
      <div class="font-headline font-bold text-on-surface flex-shrink-0 ml-3">$${(e.totalCost||0).toFixed(2)}</div></div>`;
  };
  list.innerHTML = banner + groups.map(g => {
    const inGroup = entries.filter(e => g.key === 'paid' ? isPaidStatus(e.status) : e.status === g.key);
    if (!inGroup.length) return '';
    return `<div class="mb-4"><div class="flex items-center gap-2 mb-2"><span class="text-[11px] font-headline font-bold uppercase tracking-widest text-on-surface-variant">${g.label}</span><span class="text-[11px] font-body text-on-surface-variant opacity-60">(${inGroup.length})</span><div class="flex-grow h-px bg-surface-container-high ml-1"></div></div><div class="space-y-2">${inGroup.map(row).join('')}</div></div>`;
  }).join('');
}

// ── Render ────────────────────────────────────────
// Queue display order: by status group, then WITHIN the Paid group by checkout time (paidAt) MOST-RECENT
// first (N1 — the just-checked-out guest sits on top); every other group stays oldest-check-in first.
// Pure + unit-tested. paidAt falls back to checkinTime for tickets paid before paidAt was stamped.
export function queueDisplayCmp(a, b, order, isPaidStatus) {
  const g = (order[a.status] ?? 9) - (order[b.status] ?? 9);
  if (g) return g;
  if (isPaidStatus(a.status)) return (b.paidAt || +new Date(b.checkinTime)) - (a.paidAt || +new Date(a.checkinTime));
  return new Date(a.checkinTime) - new Date(b.checkinTime);
}
let _partyLetters = new Map();   // groupId → A/B/C tag for the current queue render
export function renderQueue() {
  const list = document.getElementById('queue-list');
  const empty = document.getElementById('queue-empty');
  if (!list) return;
  healLoneGroups();   // a 1-person "group" auto-ungroups (e.g. a split that left one behind)
  _partyLetters = partyLetterMap(q());   // assign party letters across the whole queue (stable across status sections)
  if (queueViewingHistory) { renderQueueHistoryView(list, empty); return; }
  const _qd = document.getElementById('queue-date-btn-val'); if (_qd) _qd.textContent = dateBtnLabel(null);
  let filtered = ui.currentFilter === 'all' ? [...q()] : q().filter(e => ui.currentFilter === 'paid' ? isPaidStatus(e.status) : e.status === ui.currentFilter);
  if (ui.currentFilter === 'all' && !ui.showDoneInQueue) filtered = filtered.filter(e => !isPaidStatus(e.status));
  const order = { waiting: 0, inservice: 1, complete: 2, paid: 3, done: 3 };
  filtered.sort((a, b) => queueDisplayCmp(a, b, order, isPaidStatus));

  if (filtered.length === 0) { list.innerHTML = ''; empty?.classList.remove('hidden'); return; }
  empty?.classList.add('hidden');

  if (ui.currentFilter === 'all') {
    const groups = [
      { key: 'waiting',   label: 'Waiting',    color: 'text-secondary' },
      { key: 'inservice', label: 'In Service', color: 'text-primary' },
      { key: 'complete',  label: 'Done',       color: 'text-primary' },
      { key: 'paid',      label: 'Paid Today', color: 'text-outline' },
    ];
    list.innerHTML = groups.map(g => {
      // "Paid Today" shows only today's paid tickets, so the board self-cleans at midnight
      // even before the rollover clears yesterday's finished entries from storage.
      const entries = filtered.filter(e => g.key === 'paid' ? (isPaidStatus(e.status) && localDateStr(new Date(e.checkinTime)) === todayStr()) : e.status === g.key);
      if (entries.length === 0) return '';
      return `<div class="mb-4">
        <div class="flex items-center gap-2 mb-2">
          <span class="text-[11px] font-headline font-bold uppercase tracking-widest ${g.color}">${g.label}</span>
          <span class="text-[11px] font-body ${g.color} opacity-60">(${entries.length})</span>
          <div class="flex-grow h-px bg-surface-container-high ml-1"></div>
        </div>
        <div class="space-y-2">${entries.map(buildQueueRow).join('')}</div>
      </div>`;
    }).join('');
  } else {
    list.innerHTML = `<div class="space-y-2">${filtered.map(buildQueueRow).join('')}</div>`;
  }
}

// 1→1st, 2→2nd, 3→3rd, 11→11th, 12→12th, 21→21st …
function _ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

function buildQueueRow(e) {
  const { hideTime, hideTech, hideSvc } = getBubblePrefs();   // W2-6 per-user bubble-info toggles
  const prefId = preferredTechIdFor(e.phone);          // W2-4 explicit preferred tech (for de-duping the auto "usually w/")
  const prefBadge = preferredTechBadgeHtml(e.phone);   // "★ Prefers X" — shown even on a first visit
  const t = new Date(e.checkinTime);
  const timeStr = t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const serviceLabels = e.services.map(sid => svc(sid)?.label || sid).join(', ') || '—';
  const apptBadge = e.isAppointment ? `<span class="badge-appointment text-[10px] px-1.5 py-0.5 rounded-full font-body font-semibold">Appt</span>` : '';
  // R5: returning-customer badge (visit #, lifetime spend, usual tech) derived from transaction
  // records via reports.js (called on window to avoid a circular import). Only shown from the
  // 2nd visit on, so first-timers stay clean. A paid entry is already counted in records; a
  // not-yet-paid one is this upcoming visit, so add 1.
  const _vh = window.customerVisitSummary?.(e.phone, e.name);
  let visitBadge = '', visitSub = '';
  if (_vh) {
    const visitNum = _vh.visits + (isPaidStatus(e.status) ? 0 : 1);
    if (visitNum >= 2) {
      visitBadge = `<span class="text-[10px] px-1.5 py-0.5 rounded-full font-body font-semibold" style="background:#8fd4d3;color:#0f3d3d" title="Returning customer">★ ${_ordinal(visitNum)} visit</span>`;
      // Drop the auto "usually w/" name only when the explicit "★ Prefers" badge is ACTUALLY showing for
      // the same tech (owner wants BOTH when they differ); keep the $ lifetime bit regardless. Gating on
      // prefBadge (not prefId) means a deactivated preferred tech — whose ★ badge is hidden — still shows
      // "usually w/", so the card never loses both.
      const techName = (_vh.usualTechId && !(prefBadge && _vh.usualTechId === prefId)) ? (staffById(_vh.usualTechId)?.name || '') : '';
      const bits = [];
      if (_vh.totalSpent > 0) bits.push(`$${_vh.totalSpent.toFixed(0)} lifetime`);
      if (techName) bits.push(`usually w/ ${techName}`);
      if (bits.length) visitSub = `<div class="text-[10px] font-body font-semibold" style="color:#1a5252">${bits.join(' · ')}</div>`;
    }
  }
  // Per-service ROWS (not a joined string): each carries its own status glyph + pill, and only
  // the in-service row gets the bold green bar+tint — so a mixed-status customer reads at a glance.
  const assignSummary = (e.assignments || []).filter(a => a.techId || a.cost).map(a => {
    const tech = staffById(a.techId), s = svc(a.serviceId);
    const ls = serviceLineStyle(effectiveServiceStatus(e, a));
    const hot = ls.key === 'inservice';
    const sti = serviceTimeInfo(a);
    const tip = (sti && !hideTime) ? `<span class="flex-shrink-0" style="color:${sti.color};font-weight:700;margin-left:auto">${sti.text}</span>` : '';
    const stn = a.station ? '@' + escHtml(String(a.station)) : '';   // @station is a LOCATION, not the technician — it survives hideTech
    const arrow = hideSvc ? '' : '→ ';   // no leading arrow when the service label it points from is hidden (matches the Turns cards)
    const rowStyle = `border-left:${hot ? 3 : 2}px solid ${ls.bar};padding-left:5px;${ls.tint ? `background:${ls.tint};` : ''}${ls.rowOpacity < 1 ? `opacity:${ls.rowOpacity};` : ''}`;
    return `<div class="flex items-center gap-1 leading-tight rounded-r" style="${rowStyle}">
      <span style="display:inline-block;width:.8em;height:.8em;border-radius:50%;box-sizing:border-box;flex-shrink:0;${ls.dot}"></span>
      ${hideSvc ? '' : `<span class="${hot ? 'font-bold' : 'font-semibold'} text-on-surface">${escHtml(s ? s.label : 'Service')}</span>`}
      ${(tech && !hideTech) ? `<span class="text-on-surface-variant">${arrow}${escHtml(tech.name)}${stn ? ' ' + stn : ''}</span>` : (stn ? `<span class="text-on-surface-variant">${stn}</span>` : '')}
      ${a.comped ? `<span class="font-semibold" style="color:#7a5a00">${escHtml(a.compReason || 'Comp')}</span>` : (isAwaitingPrice(a) ? `<span class="font-semibold" style="color:#6b4fb0">Pending</span>` : (a.cost ? `<span class="font-semibold text-primary">$${Number(a.cost).toFixed(2)}</span>` : ''))}
      ${tip}
      ${isTechPriced(a) ? `<span class="text-[9px] font-bold px-1.5 rounded-full flex-shrink-0 ${tip ? '' : 'ml-auto'}" style="background:#e1efe9;color:var(--primary,#1a5252)" title="Price entered by the tech">Price in ✓</span>` : ''}
      <span class="text-[9px] font-bold px-1.5 rounded-full flex-shrink-0 ${(tip || isTechPriced(a)) ? '' : 'ml-auto'}" style="background:${ls.pill.bg};color:${ls.pill.fg}">${ls.pill.label}</span>
    </div>`;
  }).join('');
  // W2-7: a mixed entry can have some services teched at check-in and some left blank — those blank
  // services have no assignment row above, so they'd vanish from the board until A&P is opened. List
  // them (only when there IS an assignSummary; the all-unassigned case already shows serviceLabels below).
  const _coveredSids = new Set((e.assignments || []).filter(a => a.techId || a.cost).map(a => String(a.serviceId)));
  const _uncoveredLabels = (e.services || []).filter(sid => !_coveredSids.has(String(sid))).map(sid => svc(sid)?.label || sid).join(', ');
  const totalDisplay = e.totalCost ? `<span class="font-semibold text-primary ml-1">$${e.totalCost.toFixed(2)}</span>` : '';
  const cardBg = isPaidStatus(e.status)
    ? 'bg-surface-container-high border-surface-container-highest opacity-70'
    : `bg-surface-container-lowest ${e.isAppointment ? 'border-primary/40' : 'border-surface-container-high'}`;
  // One status cue per card: a colored left edge. For a party the group color wins (group
  // identity matters more than the status, which the per-service pills already carry).
  const statusEdgeColor = { waiting: '#f5c870', inservice: '#2a7a4f', complete: '#1a5c7a', paid: '#5b6166', done: '#5b6166' }[e.status] || '#c2cacd';
  const leftEdge = e.groupId ? `border-left:5px solid ${e.groupColor};` : `border-left:4px solid ${statusEdgeColor};`;
  const groupDot = e.groupId ? `<span style="display:inline-flex;align-items:center;justify-content:center;width:17px;height:17px;border-radius:5px;background:${e.groupColor};color:#fff;font-size:10px;font-weight:800;flex-shrink:0;margin-right:1px">${_partyLetters.get(e.groupId) || '•'}</span>` : '';
  const groupTag = e.groupLabel ? `<span class="text-[10px] font-body italic" style="color:${e.groupColor}">${e.groupLabel}</span>` : '';
  // Wait timer = the front desk's #1 triage signal. For a WAITING guest it's a pill that
  // escalates amber (≥15m) → red (≥25m); pill color only, no card outline. The number stays
  // live because updateElapsedTimes rewrites the inner data-checkin-ts span's text (the icon
  // is a sibling, so it survives). In-service shows a muted "Xm in service"; others a plain time.
  const waitMins = Math.floor((Date.now() - t.getTime()) / 60000);
  let timeEl;
  if (e.status === 'waiting') {
    const esc = waitMins >= 25 ? 'background:#f7d4d4;color:#a32d2d' : waitMins >= 15 ? 'background:#faedcf;color:#9a6b00' : 'background:var(--surface-container);color:var(--on-surface-variant)';
    timeEl = `<span class="ml-auto inline-flex items-center gap-1" style="font-size:12px;font-weight:600;padding:2px 9px;border-radius:999px;${esc}"><span class="material-symbols-outlined" style="font-size:13px">schedule</span><span data-checkin-ts="${t.getTime()}">${formatElapsed(e.checkinTime)}</span></span>`;
  } else if (e.status === 'inservice') {
    timeEl = `<span class="ml-auto inline-flex items-center gap-1 text-on-surface-variant" style="font-size:11px"><span class="material-symbols-outlined" style="font-size:13px">schedule</span><span data-checkin-ts="${t.getTime()}">${formatElapsed(e.checkinTime)}</span> in service</span>`;
  } else {
    timeEl = `<span class="text-[10px] font-body text-outline ml-auto" data-checkin-ts="${t.getTime()}">${formatElapsed(e.checkinTime)}</span>`;
  }
  // Soft-outline action buttons, all one size. Neutral tools + Remove use theme tokens so
  // they adapt to dark mode; the advance actions keep a soft tint of their meaning color.
  const btnCls = `flex items-center justify-center self-stretch rounded-xl transition-all active:scale-95 cursor-pointer`;
  const sTool = 'width:44px;background:var(--surface);border:1px solid var(--surface-container-high);color:var(--on-surface-variant)';
  const sRemove = 'width:44px;background:var(--surface);border:1px solid #e7a3a3;color:#a32d2d';
  const sStart = 'width:44px;background:#e1f3f2;border:1px solid #6fb8b6;color:#0f3d3d';
  const sBackWait = 'width:44px;background:#faedcf;border:1px solid #e0c074;color:#9a6b00';
  const sComplete = 'width:44px;background:#dfeaf1;border:1px solid #6f9fbb;color:#14506e';
  const sBackSvc = 'width:44px;background:#e0eeec;border:1px solid #8fbdb8;color:#134a45';
  const sPay = 'width:44px;background:#e3f0e8;border:1px solid #7bb394;color:#1b5e3b';
  const id = e.id;
  const hasSquare = !!cfg().square_config;
  return `
    <div class="queue-row ${cardBg} rounded-xl py-1.5 px-3 border flex items-stretch gap-1.5" data-id="${id}" style="${leftEdge}">
      <div class="flex-grow min-w-0 py-1 cursor-pointer" onclick="showGroupAssignModal('${id}')" title="Assign & Price">
        <div class="flex items-center gap-1 flex-wrap leading-tight">
          ${groupDot}<span class="font-headline font-semibold text-on-surface text-sm">${e.name}</span>${prefBadge}${visitBadge}${groupTag ? ' ' + groupTag : ''}
          ${apptBadge}${totalDisplay}
          ${timeEl}
        </div>
        ${(assignSummary || hideSvc) ? '' : `<div class="text-[11px] font-body text-on-surface-variant truncate">${serviceLabels}</div>`}
        ${assignSummary ? `<div class="text-[11px] font-body mt-0.5 space-y-0.5">${assignSummary}</div>` : ''}
        ${(assignSummary && !hideSvc && _uncoveredLabels) ? `<div class="text-[11px] font-body text-on-surface-variant truncate" title="Not yet assigned to a tech">+ ${escHtml(_uncoveredLabels)} · needs a tech</div>` : ''}
        ${visitSub}
        ${cardNotePreview(e.phone, e.txnNote)}
        <div class="text-[10px] font-body text-outline">${timeStr}${e.phone ? ' · ' + e.phone : ''}</div>
      </div>
      <div class="flex items-stretch gap-1 flex-shrink-0">
        <button onclick="showEditCheckin('${id}')" title="Edit check-in info" class="${btnCls}" style="${sTool}"><span class="material-symbols-outlined" style="font-size:19px">edit_note</span></button>
        ${e.name ? `<button onclick="rebookFromQueue('${id}')" title="Book next appointment" class="${btnCls}" style="${sTool}"><span class="material-symbols-outlined" style="font-size:19px">event_upcoming</span></button>` : ''}
        ${e.groupId
          ? `<button onclick="showSplitMergeModal('${id}')" title="Split/Merge" class="${btnCls}" style="${sTool}"><span class="material-symbols-outlined" style="font-size:19px">call_split</span></button>`
          : `<button onclick="showMergeSelectModal('${id}')" title="Merge" class="${btnCls}" style="${sTool}"><span class="material-symbols-outlined" style="font-size:19px">merge</span></button>`}
        ${e.status === 'waiting' ? `<button onclick="tryAdvanceStatus('${id}','inservice')" title="In Service" class="${btnCls}" style="${sStart}"><span class="material-symbols-outlined" style="font-size:19px">play_circle</span></button>` : ''}
        ${e.status === 'inservice' ? `
          <button onclick="updateStatus('${id}','waiting')" title="Back to Waiting" class="${btnCls}" style="${sBackWait}"><span class="material-symbols-outlined" style="font-size:19px">arrow_back</span></button>
          <button onclick="tryAdvanceStatus('${id}','complete')" title="Done" class="${btnCls}" style="${sComplete}"><span class="material-symbols-outlined" style="font-size:19px">task_alt</span></button>` : ''}
        ${e.status === 'complete' ? `
          <button onclick="updateStatus('${id}','inservice')" title="Back to In Service" class="${btnCls}" style="${sBackSvc}"><span class="material-symbols-outlined" style="font-size:19px">arrow_back</span></button>
          ${ticketTotal(e) > 0
            ? `<button onclick="openSquarePOS('${id}')" title="Take payment" class="${btnCls}" style="${sPay}"><span class="material-symbols-outlined" style="font-size:19px">point_of_sale</span></button>`
            : `<button onclick="tryAdvanceStatus('${id}','paid')" title="Mark Paid (no charge)" class="${btnCls}" style="${sPay}"><span class="material-symbols-outlined" style="font-size:19px">paid</span></button>`}` : ''}
        ${isPaidStatus(e.status) ? `<button onclick="confirmReopen('${id}')" title="Reopen" class="${btnCls}" style="${sTool}"><span class="material-symbols-outlined" style="font-size:19px">undo</span></button>` : ''}
        <button onclick="removeFromQueue('${id}')" title="Remove" class="${btnCls}" style="${sRemove}"><span class="material-symbols-outlined" style="font-size:17px">close</span></button>
      </div>
    </div>`;
}

export function updateStatus(id, status) {
  const entry = q().find(e => String(e.id) === String(id));
  if (!entry) return;
  const wasPaid = isPaidStatus(entry.status);
  if (entry.assignments && entry.assignments.length > 0) {
    if (status === 'inservice') entry.assignments.forEach(a => { if (a.techId && (getAssignmentStatus(entry, a) === 'waiting' || getAssignmentStatus(entry, a) === 'complete')) applyAssignmentStatus(a, 'inservice'); });
    else if (status === 'waiting') entry.assignments.forEach(a => { if (getAssignmentStatus(entry, a) === 'inservice') applyAssignmentStatus(a, 'waiting'); });
    else if (status === 'complete') entry.assignments.forEach(a => { if (a.techId) applyAssignmentStatus(a, 'complete'); });
    else if (status === 'paid') entry.assignments.forEach(a => { if (a.techId) applyAssignmentStatus(a, 'paid'); });
    applyEntryStatus(entry);
  } else { if (entry.status !== status) entry.statusSince = Date.now(); entry.status = status; }
  if (entry.status === 'paid') window.saveRecord?.(entry);
  if (entry.status === 'paid' && !wasPaid) { window.logAudit?.('Payment', `${entry.name || '—'} · $${ticketTotal(entry).toFixed(2)}`); entry.paidAt = Date.now(); }   // N1: checkout time → orders the queue's Paid group
  // R6: when a ticket is paid, commit any recorded gift-card use (log the redemption + draw down
  // the app balance, tied to this ticket). Idempotent. The Square charge is unaffected.
  if (entry.status === 'paid' && entry.giftcardRedemptions && entry.giftcardRedemptions.length) window.gcSyncTicket?.(String(entry.id), entry.giftcardRedemptions);
  // Gift cards SOLD on this ticket → create their ledger entries (Gift Cards Sold, redeemable), tied to the ticket.
  if (entry.status === 'paid' && entry.giftcardSales && entry.giftcardSales.length) window.gcCreateSalesFromTicket?.(String(entry.id), entry.giftcardSales);
  upsert(entry);
  renderQueue(); updateStats(); window.renderTurns?.(); window.renderFloorPlan?.();
}

export function removeFromQueue(id) { window.initiateDeleteTransaction?.(id); }

export function filterQueue(filter) {
  ui.currentFilter = filter;
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('fchip-on'));
  document.getElementById(`tab-${filter}`)?.classList.add('fchip-on');
  renderQueue();
}

export function updateStats() {
  const all = q();
  const counts = {
    all: all.length,
    waiting: all.filter(e => e.status === 'waiting').length,
    inservice: all.filter(e => e.status === 'inservice').length,
    complete: all.filter(e => e.status === 'complete').length,
    paid: all.filter(e => isPaidStatus(e.status)).length,
  };
  const w = document.getElementById('stat-waiting'), s = document.getElementById('stat-inservice'), cmp = document.getElementById('stat-complete'), d = document.getElementById('stat-done');
  if (w) w.textContent = counts.waiting;
  if (s) s.textContent = counts.inservice;
  if (cmp) cmp.textContent = counts.complete;
  if (d) d.textContent = counts.paid;
  // Live counts on the filter chips (All / Waiting / In Service / Done / Paid).
  for (const k of ['all', 'waiting', 'inservice', 'complete', 'paid']) {
    const el = document.getElementById('tab-count-' + k);
    if (el) el.textContent = counts[k];
  }
}

export function validateAssignments(entry) {
  if (!entry.assignments || entry.assignments.length === 0) return false;
  return entry.assignments.every(a => a.techId && (a.cost > 0 || a.comped));
}

// Pay-path consolidation (v4.55): a ticket with a real total (> $0) ALWAYS goes through the Pay
// screen so the tender (cash / card / zelle / gift) is recorded — no more no-tender quick "mark
// paid" that's invisible to the drawer + tender reports. $0 / comp tickets (nothing to tender)
// still pass straight through. Returns true if it redirected (caller should stop).
function _blockDirectPaid(entryId) {
  const entry = q().find(e => String(e.id) === String(entryId));
  if (!entry) return false;
  if (ticketTotal(entry) <= 0) return false;   // $0 / comp — nothing to record
  window.openSquarePOS?.(String(entryId));
  return true;
}

export function tryAdvanceStatus(id, targetStatus) {
  const entry = q().find(e => String(e.id) === String(id));
  if (!entry) return;
  if ((targetStatus === 'complete' || targetStatus === 'paid') && !validateAssignments(entry)) {
    showToast('Assign a technician and cost first.');
    showGroupAssignModal(id);
    return;
  }
  if (targetStatus === 'paid' && _blockDirectPaid(id)) return;
  updateStatus(id, targetStatus);
}

// ── Manual Add modal ──────────────────────────────
let manualGuestCount = 0;
let groupColorIndex = 0;

function serviceButtonsHtml(idx) {
  return cfg().services.map(s => `
    <button type="button" onclick="toggleManualService(this, ${idx})" data-service="${s.id}"
      class="service-btn flex flex-col items-center justify-center py-2 rounded-lg bg-surface-container text-on-surface-variant border border-outline-variant/30 hover:bg-primary/10 hover:text-primary transition-all text-xs">
      <span class="font-headline font-bold">${s.abbr}</span>
      <span class="text-[9px] font-body mt-0.5 uppercase tracking-tighter text-center leading-tight">${s.label}</span>
    </button>`).join('');
}

// ── W2-7: assign tech + station at check-in (per service) ─────────────────────────
// The pure core now lives in checkin-workbench.js (shared with the new workbench state→entries
// conversion). Re-exported here so the inline collect path + the existing test import path keep working.
export { buildCheckinAssignments };
// Tech options mirror the A&P picker — CHECKED-IN techs only (turns_order), appending an off-rotation
// tech only when one is already selected — so assigning at check-in books a turn for someone on the floor.
function _checkinTechOptions(sel) {
  const checkedIn = activeStaff().filter(s => cfg().turns_order.includes(s.id)).sort(byName);
  let opts = checkedIn;
  if (sel && !checkedIn.some(s => s.id === sel)) { const a = staffById(sel); if (a) opts = [...checkedIn, a]; }
  return '<option value="">— Unassigned —</option>' + (opts.length
    ? opts.map(st => `<option value="${st.id}"${sel === st.id ? ' selected' : ''}>${escHtml(st.name)}</option>`).join('')
    : '<option value="" disabled>No techs checked in</option>');
}
// Station options label an already-held seat "(occupied)" (soft — the FD can still override) so a party
// isn't silently double-booked onto one chair.
function _checkinStationOptions(sel) {
  const occupied = new Set();
  q().forEach(e => { if (!isPaidStatus(e.status)) (e.assignments || []).forEach(a => { if (a.station) occupied.add(String(a.station)); }); });
  // Also count seats already picked for OTHER rows in THIS open check-in (same-party double-book),
  // not just customers already on the board.
  document.querySelectorAll('[id^="manual-asn-stn-"]').forEach(s => { if (s.value) occupied.add(String(s.value)); });
  return '<option value="">— No seat —</option>' + stationDefs().map(s => {
    const occ = occupied.has(String(s.id)) && String(s.id) !== String(sel);
    return `<option value="${s.id}"${String(sel) === String(s.id) ? ' selected' : ''}>${escHtml(s.label || s.id)}${occ ? ' (occupied)' : ''}</option>`;
  }).join('');
}
const _asnSel = 'bg-surface-container border border-surface-container-high rounded-lg px-2 py-1.5 text-xs font-body text-on-surface focus:outline-none focus:border-primary';
function _assignRowHtml(idx, sid) {
  const s = svc(sid);
  return `<div class="flex items-center gap-2" id="manual-asn-row-${idx}-${sid}">
    <span class="font-body font-semibold text-on-surface-variant flex-shrink-0 truncate" style="width:70px;font-size:11px" title="${escHtml(s?.label || sid)}">${escHtml(s?.abbr || s?.label || sid)}</span>
    <select id="manual-asn-tech-${idx}-${sid}" onchange="manualAssignTechChange(${idx},'${escAttrJs(sid)}')" class="flex-1 min-w-0 ${_asnSel}">${_checkinTechOptions('')}</select>
    <select id="manual-asn-stn-${idx}-${sid}" disabled class="flex-1 min-w-0 ${_asnSel} disabled:opacity-50">${_checkinStationOptions('')}</select>
  </div>`;
}
// Incrementally add/remove just the toggled service's row — never a full re-render, so sibling rows keep
// their picks and an open <select> isn't clobbered. A re-selected service starts blank (its row was removed).
export function toggleManualService(btn, idx) {
  const sid = btn.dataset.service;
  const nowSelected = !btn.classList.contains('selected');
  btn.classList.toggle('selected');
  const cont = document.getElementById(`manual-assign-${idx}`); if (!cont) return;
  const row = document.getElementById(`manual-asn-row-${idx}-${sid}`);
  if (nowSelected) { if (!row) cont.insertAdjacentHTML('beforeend', _assignRowHtml(idx, sid)); }
  else row?.remove();
  document.getElementById(`manual-assign-hint-${idx}`)?.classList.toggle('hidden', cont.children.length === 0);
}
export function manualAssignTechChange(idx, sid) {
  const tech = document.getElementById(`manual-asn-tech-${idx}-${sid}`);
  const stn = document.getElementById(`manual-asn-stn-${idx}-${sid}`);
  if (stn) { const on = !!tech?.value; stn.disabled = !on; if (!on) stn.value = ''; }
}

function renderManualGuestCard(idx) {
  const isPrimary = idx === 1;
  const container = document.getElementById('manual-guests-container');
  const card = document.createElement('div');
  card.id = `manual-guest-${idx}`;
  card.className = 'bg-surface-container-low rounded-xl p-4 border border-surface-container-high space-y-3';
  card.innerHTML = `
    <div class="flex items-center justify-between">
      <span class="text-xs font-headline font-bold tracking-widest text-primary uppercase">${isPrimary ? 'Primary Guest' : 'Guest ' + idx}</span>
      ${!isPrimary ? `<button onclick="removeManualGuest(${idx})" class="text-xs font-body text-outline hover:text-error transition-colors flex items-center gap-1"><span class="material-symbols-outlined" style="font-size:14px">remove_circle</span> Remove</button>` : ''}
    </div>
    ${!isPrimary ? `
    <label class="flex items-center gap-2 cursor-pointer" onclick="toggleManualSameContact(${idx})">
      <div id="manual-same-box-${idx}" class="w-6 h-6 rounded border-2 border-outline-variant flex items-center justify-center flex-shrink-0 transition-all" style="background:transparent">
        <span class="material-symbols-outlined hidden" id="manual-check-icon-${idx}" style="font-size:14px;color:#fff;font-variation-settings:'FILL' 1,'wght' 700">check</span>
      </div>
      <input type="checkbox" id="manual-same-${idx}" class="hidden">
      <span class="text-sm font-body text-on-surface-variant">Same contact info as primary guest</span>
    </label>` : ''}
    <div id="manual-contact-fields-${idx}" class="space-y-3">
      <div class="ac-input-wrap">
        <label class="text-[11px] font-body font-semibold text-outline-variant uppercase tracking-widest block mb-1">Phone Number</label>
        <input id="manual-phone-${idx}" type="tel" placeholder="(555) 000-0000" autocomplete="off" onfocus="openPhoneNumpad(this)" oninput="acSearchManual(this, ${idx}, 'phone')"
          class="w-full border-b border-surface-container-high bg-transparent py-2 text-base font-headline font-light focus:border-primary transition-colors placeholder:text-surface-container-highest">
        <div id="mac-phone-${idx}" class="autocomplete-list hidden"></div>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div class="ac-input-wrap">
          <label class="text-[11px] font-body font-semibold text-outline-variant uppercase tracking-widest block mb-1">First Name</label>
          <input id="manual-first-${idx}" type="text" placeholder="First" autocomplete="off" oninput="acSearchManual(this, ${idx}, 'first'); autoCapitalize(this)"
            class="w-full border-b border-surface-container-high bg-transparent py-2 text-base font-headline focus:border-primary transition-colors placeholder:text-surface-container-highest">
          <div id="mac-first-${idx}" class="autocomplete-list hidden"></div>
        </div>
        <div>
          <label class="text-[11px] font-body font-semibold text-outline-variant uppercase tracking-widest block mb-1">Last Name</label>
          <input id="manual-last-${idx}" type="text" placeholder="Last" oninput="autoCapitalize(this)"
            class="w-full border-b border-surface-container-high bg-transparent py-2 text-base font-headline focus:border-primary transition-colors placeholder:text-surface-container-highest">
        </div>
      </div>
    </div>
    ${!isPrimary ? `
    <div id="manual-firstonly-fields-${idx}" class="hidden">
      <label class="text-[11px] font-body font-semibold text-outline-variant uppercase tracking-widest block mb-1">First Name</label>
      <input id="manual-firstonly-${idx}" type="text" placeholder="First" oninput="autoCapitalize(this)"
        class="w-full border-b border-surface-container-high bg-transparent py-2 text-base font-headline focus:border-primary transition-colors placeholder:text-surface-container-highest">
    </div>` : ''}
    <div>
      <label class="text-[11px] font-body font-semibold text-outline-variant uppercase tracking-widest block mb-2">Services</label>
      <div class="grid grid-cols-4 gap-2" id="manual-services-${idx}">${serviceButtonsHtml(idx)}</div>
      <div id="manual-assign-hint-${idx}" class="hidden text-[10px] font-body text-outline-variant mt-2">Assign a tech &amp; seat now · optional</div>
      <div id="manual-assign-${idx}" class="space-y-1.5 mt-1"></div>
    </div>`;
  // The per-visit note + customer note + visit history now live in this guest's box in the
  // notes+history strip (one box per guest), not inline in the card.
  container.appendChild(card);
}

// ── Front-desk notes + history strip (one box per guest, scrolls sideways) ────
// Each guest gets a fixed-height box: customer note (editable, phone-keyed) · last 3 visits
// (read-only) · note for this visit (editable → entry.txnNote). The box stays in sync with the
// guest's phone/name as it's typed or a returning customer is picked. Replaces the old single
// side panel so several guests' notes + history are visible at once.
const _fmtPhone = p => { const d = (p || '').replace(/\D/g, '').replace(/^1(\d{10})$/, '$1'); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : (p || ''); };
function _manualGuestContact(idx) {
  const same = idx > 1 && document.getElementById(`manual-same-${idx}`)?.checked;
  if (same) return { first: document.getElementById(`manual-firstonly-${idx}`)?.value.trim() || '', last: '', phone: document.getElementById('manual-phone-1')?.value.trim() || '' };
  return { first: document.getElementById(`manual-first-${idx}`)?.value.trim() || '', last: document.getElementById(`manual-last-${idx}`)?.value.trim() || '', phone: document.getElementById(`manual-phone-${idx}`)?.value.trim() || '' };
}
const _MANUAL_TA = 'w-full bg-surface-container rounded-lg border border-surface-container-high px-2.5 py-1.5 text-sm font-body text-on-surface focus:outline-none focus:border-primary resize-none';
const _NOTE6_H = 'height:134px';   // ~6 visible lines at text-sm (owner wants roomy note boxes)
const _CLAMP3 = 'display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden';   // let a long visit line wrap to 3 lines instead of "…"
const _custNoteEditableHtml = idx => `<textarea id="manual-cust-note-${idx}" oninput="manualCustNoteInput(${idx})" placeholder="Allergies, preferences…" class="${_MANUAL_TA}" style="${_NOTE6_H}"></textarea>`;
// A same-contact guest shares the primary's phone, so the phone-keyed note is the SAME one — show it
// read-only here (editing happens on the primary) instead of a second editor that would collide.
function _custNoteSharedHtml(phone) {
  const note = (customerNote(phone) || '').trim();
  return `<div class="w-full rounded-lg border border-dashed border-surface-container-high px-2.5 py-1.5 text-sm font-body text-on-surface-variant overflow-hidden" style="${_NOTE6_H}">${note ? escHtml(note) : '<span class="italic">Shared with the primary guest</span>'}</div>`;
}
// Visit history source = buildCombinedRecords() (reconciled totals + any paid live-queue visit),
// so the box agrees with Edit Customer / Reports — never a stale cached totalCost. `records` lets a
// multi-box refresh fetch it once.
function _manualHistoryHtml(phone, name, records) {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits && !(name || '').trim()) return `<div class="h-full flex items-center justify-center text-center px-2 text-[11px] font-body text-on-surface-variant">Add a phone number to see notes and visit history</div>`;
  const visits = lastVisitsCompact(records || buildCombinedRecords(), phone, name, 3, sid => svc(sid)?.label, tid => staffById(tid)?.name);
  if (!visits.length) return `<div class="h-full flex items-center justify-center text-[11px] font-body text-on-surface-variant italic">No visits on record yet</div>`;
  return visits.map(v => {
    const d = new Date(v.dateMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const amt = (v.isRefund ? '-$' : '$') + Math.abs(v.amount).toFixed(0);
    return `<div class="py-1 border-b border-surface-container-high last:border-0">
      <div class="text-xs font-body text-on-surface leading-tight" style="${_CLAMP3}"><span class="text-on-surface-variant">${d}</span> · ${escHtml(v.services)}${v.tech ? ' · ' + escHtml(v.tech) : ''} · <span class="font-semibold">${amt}</span>${v.isRefund ? ' · refund' : ''}</div>
      ${v.note ? `<div class="text-[11px] font-body italic text-on-surface-variant leading-tight" style="${_CLAMP3}">“${escHtml(v.note)}”</div>` : ''}
    </div>`;
  }).join('');
}
// NL1: per-guest notes box inside the A&P one-list (one per party member), mirroring the check-in
// box's three sections. `recs` is buildCombinedRecords() computed ONCE per render and threaded in
// (a party would otherwise rebuild it per guest). `seenKeys` tracks phone keys already given an
// editable box so a second party member sharing a phone gets a read-only shared view (no collision).
function _assignGuestNotesHtml(e, recs, seenKeys, apOn) {
  // Styled to look EXACTLY like the check-in notes box (manualGuestBoxHtml): same 248px column, the
  // same _MANUAL_TA / _NOTE6_H textareas, a borderless history, and margin-top label spacing.
  // Parity (apOn): spread the fields like the check-in Notes column — customer note flex:1 (dominant)
  // with a protective min-height so it only ever GROWS, never collapses below today's size; history a
  // fixed box; visit note ~3 lines. The .ga-note-box.ap-spread CSS bounds the box height. The SAVE
  // hooks are untouched: .ga-custnote / .ga-visitnote / [data-assign-entry] / .ga-phone all preserved.
  const lab = 'text-[11px] font-body font-semibold text-primary uppercase tracking-widest block mb-1';
  const noteStyle = apOn ? 'flex:1 1 auto;min-height:134px' : _NOTE6_H;
  const histStyle = apOn ? 'height:132px' : 'height:124px';
  const visitStyle = apOn ? 'height:84px' : _NOTE6_H;
  const pk = notePhoneKey(e.phone);
  const dupe = !!pk && seenKeys.has(pk);
  if (pk) seenKeys.add(pk);
  const note = customerNote(e.phone);
  let custBox;
  if (!pk) {
    // No phone on file → no key to save under. Disable the box so a typed note isn't silently dropped
    // (the FD adds a phone, then the note field enables on the next re-render), mirroring the old panel.
    custBox = `<textarea class="${_MANUAL_TA} opacity-60" disabled placeholder="Add a phone number to save a customer note" style="${noteStyle}"></textarea>`;
  } else if (dupe) {
    custBox = `<div class="w-full rounded-lg border border-dashed border-surface-container-high bg-surface-container-lowest px-2.5 py-1.5 text-sm font-body text-on-surface-variant overflow-hidden" style="${noteStyle}"><span class="text-[10px] uppercase tracking-widest text-outline block mb-0.5">Shared · read-only</span>${note ? escHtml(note) : '<span class="italic">Shared with another guest on this ticket</span>'}</div>`;
  } else {
    custBox = `<textarea class="ga-custnote ${_MANUAL_TA}" oninput="assignGuestCustNoteInput('${e.id}')" placeholder="Allergies, preferences…" style="${noteStyle}">${escHtml(note)}</textarea>`;
  }
  return `<div class="ga-note-box${apOn ? ' ap-spread' : ''} flex-shrink-0 flex flex-col bg-surface-container-low rounded-xl border border-surface-container-high p-3" data-assign-entry="${e.id}" style="width:248px">
    <div class="flex items-baseline justify-between gap-2 mb-1" style="height:20px">
      <span class="font-headline font-semibold text-on-surface text-sm truncate">${escHtml((e.name || '').trim() || 'Guest')}</span>
      <span class="text-[11px] font-body text-on-surface-variant flex-shrink-0">${escHtml(_fmtPhone(e.phone))}</span>
    </div>
    <label class="${lab}">Customer note</label>
    ${custBox}
    <label class="${lab}" style="margin-top:11px">Last 3 visits</label>
    <div id="ga-hist-${e.id}" class="overflow-y-auto" style="${histStyle}">${_manualHistoryHtml(e.phone, (e.name || '').trim(), recs)}</div>
    <label class="${lab}" style="margin-top:11px">Note for this visit <span class="text-outline normal-case tracking-normal">· optional</span></label>
    <textarea class="ga-visitnote ${_MANUAL_TA}" oninput="assignGuestVisitNoteInput('${e.id}')" placeholder="e.g., design on ring fingers…" style="${visitStyle}">${escHtml(e.txnNote || '')}</textarea>
  </div>`;
}
// W2-4: "— None —" + active staff, for the per-guest preferred-tech picker.
const _prefTechOptions = sel => '<option value="">— None —</option>' + activeStaff().slice().sort(byName).map(s => `<option value="${s.id}"${sel === s.id ? ' selected' : ''}>${escHtml(s.name)}</option>`).join('');
const _prefTechSelectHtml = idx => `<select id="manual-preftech-${idx}" onchange="manualPrefTechInput(${idx})" class="${_MANUAL_TA}" style="padding:8px 10px">${_prefTechOptions('')}</select>`;
// Same-contact guest shares the primary's phone → one customer, one preference. Show it read-only here
// (editing happens on the primary) so the picker never contradicts the "★ Prefers" badge on the card.
function _prefTechSharedHtml(phone) {
  const nm = preferredTechName(phone);
  return `<div class="w-full rounded-lg border border-dashed border-surface-container-high px-2.5 text-sm font-body text-on-surface-variant" style="padding:8px 10px">${nm ? '★ Prefers ' + escHtml(nm) : 'No preference'} <span class="italic text-outline">· shared with primary</span></div>`;
}
function manualGuestBoxHtml(idx) {
  const lab = 'text-[11px] font-body font-semibold text-primary uppercase tracking-widest block mb-1';
  return `<div id="manual-box-${idx}" class="manual-note-box flex-shrink-0 flex flex-col bg-surface-container-low rounded-xl border border-surface-container-high p-3" style="width:248px">
    <div class="flex items-baseline justify-between gap-2" style="height:20px">
      <span id="manual-box-name-${idx}" class="font-headline font-semibold text-on-surface text-sm truncate">Guest ${idx}</span>
      <span id="manual-box-phone-${idx}" class="text-[11px] font-body text-on-surface-variant flex-shrink-0"></span>
    </div>
    <label class="${lab}" style="margin-top:10px">Preferred tech <span class="text-outline normal-case tracking-normal">· optional</span></label>
    <div id="manual-preftech-slot-${idx}" data-same="0">${_prefTechSelectHtml(idx)}</div>
    <label class="${lab}" style="margin-top:11px">Customer note</label>
    <div id="manual-custnote-slot-${idx}" data-same="0">${_custNoteEditableHtml(idx)}</div>
    <label class="${lab}" style="margin-top:11px">Last 3 visits</label>
    <div id="manual-history-${idx}" class="overflow-y-auto" style="height:124px"></div>
    <label class="${lab}" style="margin-top:11px">Note for this visit <span class="text-outline normal-case tracking-normal">· optional</span></label>
    <textarea id="manual-visit-note-${idx}" placeholder="e.g., design on ring fingers…" class="${_MANUAL_TA}" style="${_NOTE6_H}"></textarea>
  </div>`;
}
function appendManualGuestBox(idx) {
  const row = document.getElementById('manual-notes-row'); if (!row) return;
  row.insertAdjacentHTML('beforeend', manualGuestBoxHtml(idx));
  updateManualGuestBox(idx);
}
// Update a box's header + history (and, only when the same-contact STATE changes, its note slot — so a
// live phone/name edit never wipes a note being typed). `records` is passed by updateAllManualBoxes to
// avoid rebuilding the combined records once per box.
export function updateManualGuestBox(idx, records) {
  if (!document.getElementById(`manual-box-${idx}`)) return;
  const c = _manualGuestContact(idx);
  const nm = document.getElementById(`manual-box-name-${idx}`); if (nm) nm.textContent = [c.first, c.last].filter(Boolean).join(' ') || `Guest ${idx}`;
  const ph = document.getElementById(`manual-box-phone-${idx}`); if (ph) ph.textContent = c.phone ? _fmtPhone(c.phone) : '';
  const same = idx > 1 && document.getElementById(`manual-same-${idx}`)?.checked;
  const slot = document.getElementById(`manual-custnote-slot-${idx}`);
  if (slot) {
    const want = same ? '1' : '0';
    if (slot.dataset.same !== want) {
      if (want === '1') window.flushManualCustNote?.(idx);   // persist a just-typed note before swapping the editor to read-only
      slot.dataset.same = want;
      slot.innerHTML = same ? _custNoteSharedHtml(c.phone) : _custNoteEditableHtml(idx);
    } else if (same) {
      slot.innerHTML = _custNoteSharedHtml(c.phone);   // keep the shared read-only view current
    }
    // Editable + untouched → reflect the saved note for the CURRENT phone, so the front desk SEES a
    // known customer's note on phone entry (not just on autocomplete pick) and an empty hand-typed box
    // can never delete a saved note on flush (the box is loaded, so flush writes it back).
    if (!same) {
      const nt = document.getElementById(`manual-cust-note-${idx}`);
      if (nt && nt.dataset.touched !== '1') {
        const saved = c.phone ? customerNote(c.phone) : '';
        nt.value = saved;
        nt.dataset.phoneKey = notePhoneKey(c.phone) || '';
        if (saved) nt.dataset.loaded = '1'; else delete nt.dataset.loaded;
      }
    }
  }
  const h = document.getElementById(`manual-history-${idx}`); if (h) h.innerHTML = _manualHistoryHtml(c.phone, [c.first, c.last].filter(Boolean).join(' '), records);
  // W2-4 preferred-tech picker: same-contact guest → read-only (the preference is the primary's, keyed
  // to the shared phone). Otherwise pre-fill from the saved preference WHILE UNTOUCHED, so a known
  // customer's pick shows on phone entry without stomping a manual choice. An inactive saved tech isn't
  // an option → shows blank, but the touched gate means an untouched picker never writes, so it's kept.
  const ptSlot = document.getElementById(`manual-preftech-slot-${idx}`);
  if (ptSlot) {
    const want = same ? '1' : '0';
    if (ptSlot.dataset.same !== want) { ptSlot.dataset.same = want; ptSlot.innerHTML = same ? _prefTechSharedHtml(c.phone) : _prefTechSelectHtml(idx); }
    else if (same) { ptSlot.innerHTML = _prefTechSharedHtml(c.phone); }   // keep the shared view current as the primary's pref resolves
    if (!same) {
      const pt = document.getElementById(`manual-preftech-${idx}`);
      if (pt && pt.dataset.touched !== '1') pt.value = (c.phone ? (preferredTechIdFor(c.phone) || '') : '');
    }
  }
}
export function manualPrefTechInput(idx) { const el = document.getElementById(`manual-preftech-${idx}`); if (el) el.dataset.touched = '1'; }
// Refresh every open box from ONE combined-records pass (so same-contact boxes track the primary too).
function updateAllManualBoxes() {
  const recs = buildCombinedRecords();
  document.querySelectorAll('#manual-notes-row .manual-note-box').forEach(b => {
    const m = b.id.match(/manual-box-(\d+)/); if (m) updateManualGuestBox(+m[1], recs);
  });
}
// Size the strip to fit up to ~4 boxes then scroll (desktop-first), clamped to the viewport so the
// modal + strip never overflow the screen. On a narrow/portrait viewport the strip stacks BELOW the
// card (CSS) and fills the width — so there it's full-width + scrolls inside.
function _syncManualStrip() {
  const row = document.getElementById('manual-notes-row'), panel = document.getElementById('manual-notes-strip');
  if (!row || !panel) return;
  const n = row.querySelectorAll('.manual-note-box').length || 1;
  const stacked = window.matchMedia('(max-width:1023px)').matches;
  const wantPx = n * 248 + (n - 1) * 12 + 32;                       // width to show all n boxes
  const fourBoxPx = 4 * 248 + 3 * 12 + 32;                          // cap: at least 4 before a horizontal scroll
  const roomPx = Math.max(540, window.innerWidth - 540);           // leave ~540px for the manual card + gutters
  panel.style.width = stacked ? '100%' : Math.min(wantPx, fourBoxPx, roomPx) + 'px';
  requestAnimationFrame(() => {
    const hint = document.getElementById('manual-notes-scrollhint');
    if (hint) hint.style.display = (row.scrollWidth > row.clientWidth + 2) ? '' : 'none';
  });
}
// A&P notes strip — same sizing as the check-in strip: fit up to ~4 guest columns then scroll,
// clamped so the assign card (max-w-2xl, 672px) + strip never overflow. Stacks full-width under lg.
function _syncAssignNotesStrip() {
  const row = document.getElementById('ga-notes-row'), panel = document.getElementById('assign-notes-panel');
  if (!row || !panel) return;
  const n = row.querySelectorAll('.ga-note-box').length || 1;
  const stacked = window.matchMedia('(max-width:1023px)').matches;
  const wantPx = n * 248 + (n - 1) * 12 + 32;
  const roomPx = Math.max(280, window.innerWidth - 712);   // leave room for the assign card + gutters
  panel.style.width = stacked ? '100%' : Math.min(wantPx, 4 * 248 + 3 * 12 + 32, roomPx) + 'px';
  requestAnimationFrame(() => {
    const hint = document.getElementById('ga-notes-scrollhint');
    if (hint) hint.style.display = (row.scrollWidth > row.clientWidth + 2) ? '' : 'none';
  });
}
// Wire the resize re-sync once, lazily (called from renderGroupAssignContent at runtime — NOT at
// module load, so importing queue.js in a node test never touches window.addEventListener).
function _wireAssignStripResize() {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function' || window._gaStripResizeWired) return;
  window._gaStripResizeWired = true;
  let _gt = null;
  window.addEventListener('resize', () => { clearTimeout(_gt); _gt = setTimeout(() => { if (document.getElementById('group-assign-modal')?.offsetParent) _syncAssignNotesStrip(); }, 150); });
}
// Live-sync the boxes as contact fields are typed (debounced; refreshes ALL boxes so a same-contact
// box tracks the primary). Re-fit the strip on resize/orientation while the modal is open.
function _wireManualStripInput() {
  const container = document.getElementById('manual-guests-container');
  if (!container || container._boxSyncWired) return;
  container._boxSyncWired = true;
  let t = null;
  container.addEventListener('input', e => {
    if (!/^manual-(?:phone|first|last|firstonly)-\d+$/.test(e.target.id || '')) return;
    clearTimeout(t); t = setTimeout(updateAllManualBoxes, 250);
  });
  if (!window._manualStripResizeWired) {
    window._manualStripResizeWired = true;
    let rt = null;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (document.getElementById('manual-modal')?.offsetParent) _syncManualStrip(); }, 150); });
  }
}

export function toggleManualSameContact(idx) {
  const cb = document.getElementById(`manual-same-${idx}`);
  const box = document.getElementById(`manual-same-box-${idx}`);
  const checkIcon = document.getElementById(`manual-check-icon-${idx}`);
  const contactFields = document.getElementById(`manual-contact-fields-${idx}`);
  const firstOnlyFields = document.getElementById(`manual-firstonly-fields-${idx}`);
  cb.checked = !cb.checked;
  const fn = document.getElementById(`manual-first-${idx}`), fo = document.getElementById(`manual-firstonly-${idx}`);
  if (cb.checked) {
    if (box) { box.style.background = '#1a5252'; box.style.borderColor = '#1a5252'; }
    checkIcon?.classList.remove('hidden');
    contactFields?.classList.add('hidden'); firstOnlyFields?.classList.remove('hidden');
    if (fn && fo && fn.value.trim()) fo.value = fn.value.trim();   // carry the typed first name forward
  } else {
    if (box) { box.style.background = 'transparent'; box.style.borderColor = '#7a858a'; }
    checkIcon?.classList.add('hidden');
    contactFields?.classList.remove('hidden'); firstOnlyFields?.classList.add('hidden');
    if (fn && fo && fo.value.trim()) fn.value = fo.value.trim();   // carry it back
  }
  updateManualGuestBox(idx);   // same-contact changes which fields feed this guest's box
}

// The 4-column check-in workbench is the DEFAULT check-in surface (v6.45 go-live). A single device can
// opt out with ?checkinwb=0 (stored 'muse_checkin_wb'='0') or in with =1; instant salon-wide rollback =
// set synced config.checkin_workbench = false. Predicate is pure + unit-tested (checkinWorkbenchEnabled).
function _checkinWorkbenchOn() {
  try { return checkinWorkbenchEnabled(getState().config?.checkin_workbench, localStorage.getItem('muse_checkin_wb')); }
  catch { return true; }
}
// Run once at boot: a `?checkinwb=1` link opts THIS browser in (sticky, device-local); `?checkinwb=0` opts out.
// Lets the owner flip the workbench on one desktop for a real-use pass without a console or a synced-config change.
export function applyCheckinWbUrlFlag() {
  try {
    const v = checkinWbUrlOverride(window.location?.search);
    if (v === '1') { localStorage.setItem('muse_checkin_wb', '1'); window.toast?.('New check-in workbench ON for this browser'); }
    else if (v === '0') { localStorage.removeItem('muse_checkin_wb'); window.toast?.('New check-in workbench OFF for this browser'); }
  } catch {}
}

// ── Assign & Price parity picker (flag-gated) ─────────────────────────────────
// The reskinned A&P tech/station pickers (turn-board tech cards + chair picker + notes spread) that
// mirror the check-in workbench. Default OFF (money modal): ships dark until config.ap_parity=true, with
// a per-device ?apparity=1|0 opt-in. Latched ONCE at modal open (_apParityActive) so a mid-session
// config flip can't half-skin an open modal. Predicate is pure + unit-tested (apParityEnabled).
let _apParityActive = false;
let _apSelecting = null;    // {entryId, serviceId} — a service row awaiting a tech pick (column tap-to-assign)
let _apStationFor = null;   // {entryId, serviceId} — a service row whose chair picker is open
let _apActive = null;       // CI-match: the active guest entry id (drives Services ✓ + the Notes column)
let _apTechAssignFor = null; // techId awaiting a guest+service pick (tap a tech card in the column — #8)
let _apHoldTimer = null;    // hold-to-remove timer for a service row's × (#4)
const _apPrefEditedIds = new Set();   // CI-match: entries whose preferred Hand/Pedi was edited here → persist on Save
function _apParityOn() {
  try { return apParityEnabled(getState().config?.ap_parity, localStorage.getItem('muse_ap_parity')); }
  catch { return false; }
}
export function applyApParityUrlFlag() {
  try {
    const v = apParityUrlOverride(window.location?.search);
    // Store BOTH '1' and '0' (unlike the workbench's remove-on-0): A&P defaults OFF, so a device opt-OUT
    // must persist '0' to override a salon-wide config.ap_parity=true after go-live.
    if (v === '1') { localStorage.setItem('muse_ap_parity', '1'); window.toast?.('New Assign & Price picker ON for this browser'); }
    else if (v === '0') { localStorage.setItem('muse_ap_parity', '0'); window.toast?.('New Assign & Price picker OFF for this browser'); }
  } catch {}
}
// The dedicated bonus service that drives the tech card's 3rd ("wax") counter — the SAME shared rule the
// check-in workbench uses (waxBonusServiceId), so the two counters can never drift.
function _apWaxServiceId() {
  try { return waxBonusServiceId(window.getDedicatedBonusServices?.() || []); }
  catch { return null; }
}
// Live-queue seat counts (one bump per seated, non-paid assignment) — the chair picker's "in use" source.
// Exclude the party currently OPEN in the modal (groupAssignEntries): their live seats come from the DOM
// (_apRenderFloor's `cur` + `party`), so counting their committed chair would show a just-cleared chair as
// still occupied until a full save. Other guests' committed seats still count.
function _apQueueOccupancy() {
  return stationOccupancy(q(), { exclude: groupAssignEntries, isPaid: isPaidStatus });
}
export function showManualAdd() {
  if (_checkinWorkbenchOn() && window.checkinWorkbenchOpen) { window.checkinWorkbenchOpen(); return; }
  window.floorClearPendingSeat?.();   // any builder open retires a stale floor-plan chair target (Wave 2 #3)
  manualGuestCount = 0;
  document.getElementById('manual-guests-container').innerHTML = '';
  const notesRow = document.getElementById('manual-notes-row'); if (notesRow) notesRow.innerHTML = '';   // reset the per-guest notes+history strip
  _wireManualStripInput();
  addManualGuest();
  const appt = document.getElementById('manual-is-appointment'); if (appt) appt.checked = false;
  // (The party-wide appt-tech picker was retired in v6.00 — superseded by the per-service assigner;
  //  no reset needed for the permanently-hidden element.)
  const m = document.getElementById('manual-modal'); m.classList.remove('hidden'); m.style.display = 'flex';
  document.getElementById('manual-waiting-overlay')?.remove();   // clear any stale waiting scrim
  refreshManualAddChrome();
  setTimeout(() => document.getElementById('manual-phone-1')?.focus(), 100);
}

// Set the primary-button label + the secondary "skip waiver" button + the bypass banner based on
// the current waiver/kiosk/bypass config. The primary button always calls submitManualAdd (which
// routes); this only reflects what WILL happen so staff aren't surprised.
export function refreshManualAddChrome() {
  const c = cfg();
  const btn = document.getElementById('manual-primary-btn');
  const skip = document.getElementById('manual-skip-btn');
  const banner = document.getElementById('manual-bypass-banner');
  const active = waiverActive(c);
  const bypass = !!c.checkin_bypass_mode;
  const kioskSet = !!(c.kiosk_device_id || '').trim();
  // Warn whenever a check-in will be recorded WITHOUT a signed waiver — both when bypass mode is on
  // and (owner's no-kiosk ruling) when the waiver is active but no kiosk is designated, so it's never silent.
  if (banner) {
    if (active && bypass) { banner.innerHTML = '⚠️ Bypass mode is on — this check-in will be added <strong>without</strong> a signed waiver.'; banner.classList.remove('hidden'); }
    else if (active && !kioskSet) { banner.innerHTML = '⚠️ No check-in kiosk is set — this check-in will be added <strong>without</strong> a signed waiver. Set a kiosk in Settings to have customers sign.'; banner.classList.remove('hidden'); }
    else banner.classList.add('hidden');
  }
  if (btn) {
    if (!active || bypass || !kioskSet) btn.textContent = 'Add to Queue';   // straight to queue (plain or bypassed)
    else btn.textContent = 'Send to kiosk';                                  // customer signs at the kiosk
  }
  // The explicit "skip waiver" escape hatch only matters when the waiver is active AND a kiosk
  // would otherwise be used — otherwise the primary button already queues directly.
  if (skip) skip.classList.toggle('hidden', !(active && !bypass && kioskSet));
}
// Retired no-op (v6.00): the party-wide appointment tech picker was superseded by the per-service
// tech+station assigner. The "Appointment" checkbox still calls this via its inline onchange, so the
// function stays (a ReferenceError otherwise) but does nothing — the checkbox only marks isAppointment.
export function toggleManualApptTech() {}
export function addManualGuest() { manualGuestCount++; renderManualGuestCard(manualGuestCount); appendManualGuestBox(manualGuestCount); _syncManualStrip(); }
export function removeManualGuest(idx) { document.getElementById(`manual-guest-${idx}`)?.remove(); document.getElementById(`manual-box-${idx}`)?.remove(); _syncManualStrip(); }
export function closeManualAdd() {
  flushAllManualCustNotes(manualGuestCount);   // persist any pending per-guest customer-note edits
  const m = document.getElementById('manual-modal'); m.classList.add('hidden'); m.style.display = '';
  manualGuestCount = 0;
  const c = document.getElementById('manual-guests-container'); if (c) c.innerHTML = '';
  const row = document.getElementById('manual-notes-row'); if (row) row.innerHTML = '';
}

// Collect + validate + group-tag the manual-add party from the DOM. Returns the finished
// entry objects (full queue-entry shape, group-tagged for party>1) or null on a validation miss.
function collectManualEntries() {
  const newEntries = [];
  const isAppointment = document.getElementById('manual-is-appointment')?.checked || false;
  for (let i = 1; i <= manualGuestCount; i++) {
    const card = document.getElementById(`manual-guest-${i}`);
    if (!card) continue;
    const sameContact = i > 1 && document.getElementById(`manual-same-${i}`)?.checked;
    let phone, first, last;
    if (sameContact) { first = document.getElementById(`manual-firstonly-${i}`)?.value.trim() || ''; phone = document.getElementById('manual-phone-1')?.value.trim() || ''; last = ''; }
    else { phone = document.getElementById(`manual-phone-${i}`)?.value.trim() || ''; first = document.getElementById(`manual-first-${i}`)?.value.trim() || ''; last = document.getElementById(`manual-last-${i}`)?.value.trim() || ''; }
    if (!first) { showToast('Please enter a first name for each guest.'); return null; }
    const services = Array.from(card.querySelectorAll('.service-btn.selected')).map(b => b.dataset.service);
    const visitNote = document.getElementById(`manual-visit-note-${i}`)?.value.trim() || '';
    const entry = { id: newEntryId(), name: first + (last ? ' ' + last : ''), phone, services, status: 'waiting', checkinTime: new Date().toISOString(), isNew: false, skipSquare: sameContact, isAppointment };
    if (visitNote) entry.txnNote = visitNote;   // per-visit note → carried to the record + history
    // W2-4: stamp the preferred-tech TRI-STATE on the entry (so it survives the kiosk hand-off
    // serialization; ensureCustomerInStore reads it). Only when the picker was explicitly touched:
    // a tech id = set, '' ("— None —") = clear (null); untouched = leave (key absent). Same-contact
    // guests have a disabled picker → never stamped (one preference per shared phone).
    const ptEl = document.getElementById(`manual-preftech-${i}`);
    if (ptEl && !ptEl.disabled && ptEl.dataset.touched === '1') entry.preferredTechId = ptEl.value || null;
    // W2-7: per-service tech+station picks → hard assignments. Only a service WITH a tech becomes an
    // assignment; a blank service contributes nothing, so an unassigned walk-in keeps today's shape
    // (no assignments array → the queue/floor/A&P paths behave exactly as before).
    const picks = {};
    services.forEach(sid => { const t = document.getElementById(`manual-asn-tech-${i}-${sid}`)?.value || ''; if (t) picks[sid] = { techId: t, station: document.getElementById(`manual-asn-stn-${i}-${sid}`)?.value || '' }; });
    const asn = buildCheckinAssignments(services, picks, Date.now());
    if (asn.length) entry.assignments = asn;   // ⚠️ keep CONDITIONAL — an all-blank assignments array strands the entry in Waiting (updateStatus/deriveEntryStatus)
    newEntries.push(entry);
  }
  if (newEntries.length === 0) return null;
  if (newEntries.length > 1) {
    const groupId = `grp-${Date.now()}`, groupColor = GROUP_COLORS[groupColorIndex++ % GROUP_COLORS.length], primaryName = newEntries[0].name;
    newEntries.forEach((e, i) => { e.groupId = groupId; e.groupColor = groupColor; e.groupLabel = i === 0 ? `${e.name} (primary)` : `${primaryName} — ${e.name}`; });
  }
  return newEntries;
}

// Shared finalize for an already-built party of entries. Both the old DOM collector (submitManualAdd)
// and the new check-in workbench build entries their own way, then hand off here for the SAME routing:
// the appointment guard (desk-only — offer to check in FROM today's appointment) then the duplicate
// guard, then routeManualCheckin (which itself sends to the kiosk or straight to the queue per waiver
// config). One path so the two front-ends can never drift.
export function finalizeCheckinEntries(entries, { skipApptGuard, skipWaiver, noKiosk } = {}) {
  if (!entries || !entries.length) return;
  // skipWaiver = the deliberate front-desk escape hatch (records a bypassed waiver), same path as
  // submitManualAddSkip; otherwise routeManualCheckin decides plain-queue / bypass / send-to-kiosk.
  // noKiosk = caller (the workbench) can't do a kiosk hand-off, so a designated kiosk is skipped.
  const route = skipWaiver
    ? () => finalizeManualBypass(entries, 'front-desk-bypass', getActiveUser()?.name || null)
    : () => routeManualCheckin(entries, { noKiosk });
  const proceed = () => checkDuplicatesThenRoute(entries, route);
  if (skipApptGuard !== true && window.checkinApptGuard?.(entries.map(e => ({ name: e.name, phone: e.phone })), proceed)) return;
  proceed();
}
// The party color for the next multi-guest group (rotates through GROUP_COLORS). Exported so the
// workbench's pure state→entries conversion can be handed the same color source the collector uses.
export function nextGroupColor() { return GROUP_COLORS[groupColorIndex++ % GROUP_COLORS.length]; }
export function submitManualAdd(skipApptGuard) {
  flushAllManualCustNotes(manualGuestCount);   // persist any customer-note edit still inside the debounce window
  const entries = collectManualEntries();
  if (!entries) return;
  finalizeCheckinEntries(entries, { skipApptGuard });
}
// Deliberate escape hatch: skip the waiver for THIS check-in (records a bypassed waiver).
export function submitManualAddSkip() {
  const entries = collectManualEntries();
  if (!entries) return;
  const proceed = () => checkDuplicatesThenRoute(entries, () => finalizeManualBypass(entries, 'front-desk-bypass', getActiveUser()?.name || null));
  if (window.checkinApptGuard?.(entries.map(e => ({ name: e.name, phone: e.phone })), proceed)) return;
  proceed();
}

// ── Duplicate check-in guard (desk side) ──────────────────────────────────────
// Warn before adding a customer whose phone is already on today's board (open) or was paid in the
// last DUP_PAID_WINDOW_MS. Soft + non-blocking. Reads the live queue only (works offline).
let _dupProceed = null;
export function checkDuplicatesThenRoute(entries, proceedFn) {
  const q = getState().queue || [];
  const now = Date.now();
  const ids = entries.map(e => String(e.id));
  const seen = new Set(), openM = [], paidM = [];
  for (const e of entries) {
    const key = notePhoneKey(e.phone || '');
    if (!key) continue;   // blank/short phone → skip (no false positives on phone-less walk-ins)
    const { open, recentlyPaid } = findDuplicateCheckins({ phoneKey: key, queue: q, nowMs: now, paidWindowMs: DUP_PAID_WINDOW_MS, excludeIds: ids, normalize: notePhoneKey });
    open.forEach(m => { if (!seen.has(String(m.id))) { seen.add(String(m.id)); openM.push(m); } });
    recentlyPaid.forEach(m => { if (!seen.has(String(m.id))) { seen.add(String(m.id)); paidM.push(m); } });
  }
  if (!openM.length && !paidM.length) { proceedFn(); return; }
  _dupProceed = proceedFn;
  showDupGuardModal(openM, paidM);
}

const _dupPill = status => { const p = serviceLineStyle(status).pill; return `<span style="background:${p.bg};color:${p.fg};border-radius:12px;padding:2px 9px;font-size:11px;font-weight:600">${escHtml(p.label)}</span>`; };
const _dupMins = t => { const at = typeof t === 'number' ? t : Date.parse(t); if (Number.isNaN(at)) return 'recently'; const m = Math.max(0, Math.round((Date.now() - at) / 60000)); return m < 1 ? 'just now' : `${m} min ago`; };
const _dupTechs = ids => (ids || []).map(id => (cfg().staff || []).find(s => s.id === id)?.name).filter(Boolean).join(', ');

function showDupGuardModal(openM, paidM) {
  const host = document.getElementById('dup-guard-modal');
  if (!host) { _dupProceed?.(); _dupProceed = null; return; }   // fail-open: never block a check-in on a missing modal
  const sect = label => `<div class="text-[11px] font-body font-semibold text-outline uppercase tracking-widest mt-2 mb-1">${label}</div>`;
  const openRows = !openM.length ? '' : sect('On the board now') + openM.map(m => `
    <button onclick="dupGuardGoTo('${escAttrJs(String(m.id))}')" class="w-full text-left mb-2 p-3 rounded-xl border border-surface-container-high hover:bg-surface-container transition-colors">
      <div class="flex items-center justify-between gap-2">
        <span class="font-body font-semibold text-on-surface">${escHtml(m.name || '—')}</span>
        <span class="text-xs font-body text-primary font-semibold flex items-center gap-0.5">Tap to open <span class="material-symbols-outlined" style="font-size:16px">arrow_forward</span></span>
      </div>
      <div class="text-xs font-body text-on-surface-variant mt-1 flex items-center gap-1.5 flex-wrap">${_dupPill(m.status)} <span>${_dupMins(m.checkinTime)}${_dupTechs(m.techIds) ? ` · ${escHtml(_dupTechs(m.techIds))}` : ''}</span></div>
    </button>`).join('');
  const paidRows = !paidM.length ? '' : sect('Just checked out') + paidM.map(m => `
    <div class="mb-2 p-3 rounded-xl border border-surface-container-high" style="opacity:.9">
      <div class="font-body font-semibold text-on-surface">${escHtml(m.name || '—')}</div>
      <div class="text-xs font-body text-on-surface-variant mt-1">Paid ${_dupMins(m.paidAt)}${_dupTechs(m.techIds) ? ` · ${escHtml(_dupTechs(m.techIds))}` : ''}</div>
    </div>`).join('');
  host.innerHTML = `
    <div class="bg-surface-container-lowest rounded-2xl p-6 w-full max-w-md shadow-2xl fade-up max-h-[90vh] overflow-y-auto">
      <div class="flex items-center gap-2 mb-1">
        <span class="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style="background:#fef3c7;color:#854f0b"><span class="material-symbols-outlined" style="font-size:19px">warning</span></span>
        <h2 class="text-lg font-headline font-bold text-on-surface">Someone with this phone is already on the board</h2>
      </div>
      <p class="text-sm font-body text-on-surface-variant mb-2 ml-10">Add them again only if this is a separate visit.</p>
      ${openRows}${paidRows}
      <div class="flex gap-2 mt-3">
        <button onclick="dupGuardCancel()" class="flex-1 py-3 rounded-xl border border-surface-container-high text-on-surface font-body font-semibold hover:bg-surface-container transition-colors">Cancel</button>
        <button onclick="dupGuardAddAnyway()" class="flex-1 py-3 rounded-xl border border-surface-container-high text-on-surface-variant font-body font-semibold hover:bg-surface-container transition-colors">Add anyway</button>
      </div>
    </div>`;
  host.classList.remove('hidden'); host.style.display = 'flex';
  host.onclick = e => { if (e.target === host) dupGuardCancel(); };   // backdrop tap = cancel (matches apptGuard)
}
function closeDupGuard() { const m = document.getElementById('dup-guard-modal'); if (m) { m.classList.add('hidden'); m.style.display = ''; m.innerHTML = ''; } }
export function dupGuardAddAnyway() { const p = _dupProceed; _dupProceed = null; closeDupGuard(); p?.(); }
export function dupGuardCancel() { _dupProceed = null; closeDupGuard(); }   // leave the builder open
export function dupGuardGoTo(id) {
  _dupProceed = null; closeDupGuard(); closeManualAdd();
  window.showDashPanel?.('queue');   // switches to + re-renders the queue panel (front desk is on screen-desk)
  setTimeout(() => {
    const row = document.querySelector(`.queue-row[data-id="${(window.CSS && CSS.escape) ? CSS.escape(String(id)) : String(id)}"]`);
    if (!row) return;
    row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    row.style.transition = 'box-shadow .3s'; row.style.boxShadow = '0 0 0 3px var(--primary,#1a5252)';
    setTimeout(() => { row.style.boxShadow = ''; }, 2200);
  }, 80);
}

// Decide what a manual check-in does, in priority order. Waiver-inactive keeps today's exact
// behavior; bypass/no-kiosk record a bypassed waiver (owner-chosen); a designated kiosk gets the
// handoff (the customer signs there).
function routeManualCheckin(entries, { noKiosk } = {}) {
  const c = cfg();
  const byUser = getActiveUser()?.name || null;
  if (!waiverActive(c)) { finalizeManual(entries); return; }                    // (0) nothing to sign → plain queue
  if (c.checkin_bypass_mode) { finalizeManualBypass(entries, 'front-desk-bypass', byUser); return; }  // (1) bypass mode
  const kioskId = noKiosk ? '' : (c.kiosk_device_id || '').trim();              // noKiosk caller skips the kiosk hand-off
  if (kioskId) { sendManualToKiosk(entries, kioskId, byUser); return; }         // (2/3) designated kiosk (this device or another)
  finalizeManualBypass(entries, 'front-desk-bypass', byUser);                    // (4) no kiosk → owner chose skip
}

// Self-releasing guard so a bounced double-tap on the desk finalize paths (which now also write a
// waiver record) can't create the party + waiver twice before closeManualAdd clears the form.
let _manualFinalizing = false;
function finalizeManual(entries) {
  if (_manualFinalizing) return; _manualFinalizing = true; setTimeout(() => { _manualFinalizing = false; }, 1500);
  entries.forEach(e => upsert(e));
  upsertPartyCustomers(entries);
  window.logAudit?.('Check-in', `${entries.map(e => e.name).join(' & ')} added (manual)`);
  afterManualFinalize(entries);
}
function finalizeManualBypass(entries, method, byUser) {
  if (_manualFinalizing) return; _manualFinalizing = true; setTimeout(() => { _manualFinalizing = false; }, 1500);
  window.acceptWaiverForHandoff?.(entries, { bypassed: true, method, byUser });   // save+stamp a bypassed record (audited in waiver.js)
  entries.forEach(e => upsert(e));
  upsertPartyCustomers(entries);
  window.logAudit?.('Check-in', `${entries.map(e => e.name).join(' & ')} added (manual, waiver ${method === 'front-desk-takeover' ? 'taken over' : 'bypassed'})`);
  afterManualFinalize(entries);
}
function afterManualFinalize(entries) {
  window.floorSeatPending?.(entries);   // auto-seat at the tapped floor chair, if any (before close) — Wave 2 #3
  renderQueue(); updateStats(); window.renderTurns?.();
  closeManualAdd();
  window.cwbClose?.();   // close the workbench front-end too (no-op if the old modal was used)
  showToast(`${entries.map(e => e.name).join(' & ')} added to queue`);
}

// ── Front-desk → kiosk handoff (desk side) ────────────────────────────────────
// The desk ships FINISHED entries with deterministic ids (idempotent finalize) as a synced
// config signal, then waits. It never queues the party itself unless it takes over.
let _deskWaiting = null;         // { nonce, entries } while THIS desk is waiting on the kiosk
let _deskWaitTimer = null;
function sendManualToKiosk(entries, kioskId, byUser) {
  const nonce = handoffNonce(Date.now(), Math.random().toString(36).slice(2, 8));
  entries.forEach((e, i) => { e.id = handoffEntryId(nonce, i); });   // deterministic → a re-Confirm/replay collapses onto the same rows
  const h = buildHandoff(entries, kioskId, byUser, DEVICE_ID, nonce, Date.now());
  dispatch('config.set', { key: 'kiosk_handoff', value: h });
  if (kioskId === DEVICE_ID) { closeManualAdd(); window.cwbClose?.(); return; }   // single device: the kiosk ack opens here via onStateChange; no waiting scrim
  _deskWaiting = { nonce, entries };
  showManualWaitingView(h);
  clearTimeout(_deskWaitTimer);
  _deskWaitTimer = setTimeout(() => {   // desk-side TTL: if the customer never acts, expire it ourselves
    if (_deskWaiting && _deskWaiting.nonce === nonce) {
      dispatch('config.set', { key: 'kiosk_handoff', value: handoffTombstone(nonce, 'expired', Date.now()) });
    }
  }, HANDOFF_TTL_MS);
}

function showManualWaitingView(h) {
  document.getElementById('manual-waiting-overlay')?.remove();
  const el = document.createElement('div');
  el.id = 'manual-waiting-overlay';
  el.className = 'absolute inset-0 z-10 flex items-center justify-center rounded-2xl';
  el.style.cssText = 'position:absolute;inset:0;background:var(--surface-container-lowest,#fff);border-radius:1rem;display:flex;align-items:center;justify-content:center;padding:24px;overflow-y:auto';
  el.innerHTML = renderWaitingBody(h);
  const card = document.getElementById('manual-card');   // explicit id — the note panel shares the same class
  if (card) { card.style.position = 'relative'; card.appendChild(el); }
}
function renderWaitingBody(h) {
  const guests = h.entries || [];
  const rows = guests.map((e, i) => {
    const parts = String(e.name || '').trim().split(/\s+/);
    const first = parts[0] || '', last = parts.slice(1).join(' ');
    return `<div class="mb-3 p-3 rounded-xl border border-surface-container-high">
      <div class="flex gap-2 mb-2">
        <input value="${escHtml(first)}" oninput="deskEditHandoffName(${i},'first',this.value)" placeholder="First" class="flex-1 bg-surface-container rounded-lg border border-surface-container-high px-3 py-2 text-sm font-body text-on-surface focus:outline-none focus:border-primary">
        <input value="${escHtml(last)}" oninput="deskEditHandoffName(${i},'last',this.value)" placeholder="Last" class="flex-1 bg-surface-container rounded-lg border border-surface-container-high px-3 py-2 text-sm font-body text-on-surface focus:outline-none focus:border-primary">
      </div>
      <div class="text-xs font-body text-on-surface-variant">${escHtml(e.phone || '—')}${(e.services||[]).length?` · ${e.services.length} service${e.services.length>1?'s':''}`:''}${e.txnNote?` · ${escHtml(e.txnNote)}`:''}</div>
    </div>`;
  }).join('');
  return `<div class="w-full max-w-md text-center">
    <div class="text-3xl mb-2">📲</div>
    <div class="text-lg font-headline font-bold text-on-surface mb-1">Waiting for ${escHtml(handoffPrimaryName(h))} at the kiosk</div>
    <div class="text-sm font-body text-on-surface-variant mb-4">${handoffMultiGuest(h) ? 'The primary reviews the details and signs for the group.' : 'The customer reviews their details and signs the waiver.'} You can fix a name here; a wrong phone number means you'll need to cancel and start over.</div>
    <div class="text-left">${rows}</div>
    <div class="flex gap-3 mt-4">
      <button onclick="deskCancelHandoff()" class="flex-1 py-3 rounded-xl border border-surface-container-high text-on-surface font-body font-semibold hover:bg-surface-container transition-colors">Cancel</button>
      <button onclick="deskTakeoverHandoff()" class="flex-1 py-3 rounded-xl bg-primary text-on-primary font-headline font-bold hover:bg-primary-dim transition-colors active:scale-95">Take over here</button>
    </div>
    <div class="text-[11px] font-body text-on-surface-variant mt-2">“Take over” checks them in now without a customer signature (recorded as bypassed).</div>
  </div>`;
}
let _deskNameTimer = null;
export function deskEditHandoffName(idx, which, value) {
  if (!_deskWaiting) return;
  const e = _deskWaiting.entries[idx]; if (!e) return;
  const parts = String(e.name || '').trim().split(/\s+/);
  let first = parts[0] || '', last = parts.slice(1).join(' ');
  if (which === 'first') first = value.trim(); else last = value.trim();
  e.name = first + (last ? ' ' + last : '');
  // re-derive the primary's group label so the queue card reads correctly for a party
  if (_deskWaiting.entries.length > 1) {
    const primaryName = _deskWaiting.entries[0].name;
    _deskWaiting.entries.forEach((g, i) => { g.groupLabel = i === 0 ? `${g.name} (primary)` : `${primaryName} — ${g.name}`; });
  }
  clearTimeout(_deskNameTimer);
  _deskNameTimer = setTimeout(() => {
    if (!_deskWaiting) return;
    const h = buildHandoff(_deskWaiting.entries, (cfg().kiosk_device_id || '').trim(), getActiveUser()?.name || null, DEVICE_ID, _deskWaiting.nonce, Date.now());
    dispatch('config.set', { key: 'kiosk_handoff', value: h });   // fresh ts → survives the per-key stale guard; kiosk re-gates its box
  }, 400);
}
// Did the kiosk already confirm this nonce? Check both the tombstone AND the actual queue row
// (deterministic id) — either signal may land first across the network, and this closes the
// race where the operator acts in the sub-second before the confirmed broadcast arrives.
function _kioskAlreadyConfirmed(nonce) {
  const cur = cfg().kiosk_handoff;
  if (handoffIsTombstone(cur) && cur.done === nonce && handoffResult(cur) === 'confirmed') return true;
  return getState().queue.some(e => e.id === handoffEntryId(nonce, 0));
}
export function deskCancelHandoff() {
  if (!_deskWaiting) return;
  const nonce = _deskWaiting.nonce;
  if (_kioskAlreadyConfirmed(nonce)) {   // don't tell staff it cancelled — the customer is already queued
    _deskWaiting = null; clearTimeout(_deskWaitTimer);
    document.getElementById('manual-waiting-overlay')?.remove();
    closeManualAdd(); renderQueue(); updateStats(); window.renderTurns?.();
    showToast('Already checked in at the kiosk'); return;
  }
  _deskWaiting = null; clearTimeout(_deskWaitTimer);
  dispatch('config.set', { key: 'kiosk_handoff', value: handoffTombstone(nonce, 'cancelled', Date.now()) });
  document.getElementById('manual-waiting-overlay')?.remove();
  showToast('Kiosk check-in cancelled');
}
export function deskTakeoverHandoff() {
  if (!_deskWaiting) return;
  const { nonce, entries } = _deskWaiting;
  if (_kioskAlreadyConfirmed(nonce)) {   // kiosk beat us — don't double-create or overwrite the signed waiver
    _deskWaiting = null; clearTimeout(_deskWaitTimer);
    document.getElementById('manual-waiting-overlay')?.remove();
    closeManualAdd(); renderQueue(); updateStats(); window.renderTurns?.();
    showToast('Already checked in at the kiosk'); return;
  }
  _deskWaiting = null; clearTimeout(_deskWaitTimer);
  dispatch('config.set', { key: 'kiosk_handoff', value: handoffTombstone(nonce, 'takeover', Date.now()) });
  document.getElementById('manual-waiting-overlay')?.remove();
  // The queue row is idempotent (deterministic id), so the true sub-second take-over-vs-confirm race
  // yields ONE party. The bypassed waiver here keeps a RANDOM id on purpose: if the kiosk also just
  // signed (wv-<nonce>), we keep both records rather than let this bypassed one overwrite the signed one.
  finalizeManualBypass(entries, 'front-desk-takeover', getActiveUser()?.name || null);
}
// Called from onStateChange on every config change — resolve this desk's waiting view when the
// kiosk (or another desk / a timeout) settles the handoff.
export function onDeskHandoffState() {
  if (!_deskWaiting) return;
  const cur = cfg().kiosk_handoff;
  if (handoffIsTombstone(cur) && cur.done === _deskWaiting.nonce) {
    const r = handoffResult(cur), entries = _deskWaiting.entries;
    _deskWaiting = null; clearTimeout(_deskWaitTimer);
    document.getElementById('manual-waiting-overlay')?.remove();
    if (r === 'confirmed') { window.floorSeatPending?.(entries); closeManualAdd(); renderQueue(); updateStats(); window.renderTurns?.(); showToast(`${entries.map(e => e.name).join(' & ')} checked in ✓`); }
    else if (r === 'cancelled') showToast('Customer cancelled at the kiosk — check the details and resend');
    else if (r === 'expired') showToast('Kiosk timed out — try again');
    return;
  }
  // Same-nonce pending update (the kiosk edited a name) → keep our copy in sync (so a take-over uses
  // the latest names) and refresh the waiting view, unless the operator is mid-edit in it.
  if (cur && !cur.done && cur.nonce === _deskWaiting.nonce && Array.isArray(cur.entries)) {
    const overlay = document.getElementById('manual-waiting-overlay');
    const editingHere = document.activeElement?.tagName === 'INPUT' && overlay?.contains(document.activeElement);
    // Only adopt the incoming names when the operator is NOT mid-edit here — otherwise an unrelated
    // config.set landing during the debounce would revert their uncommitted keystrokes on the legal name.
    if (overlay && !editingHere) { _deskWaiting.entries = cur.entries; overlay.innerHTML = renderWaitingBody(cur); }
    return;
  }
  // Another desk's Send replaced our pending handoff (nonce changed, still pending).
  if (cur && !cur.done && cur.nonce && cur.nonce !== _deskWaiting.nonce) {
    _deskWaiting = null; clearTimeout(_deskWaitTimer);
    document.getElementById('manual-waiting-overlay')?.remove();
    showToast('Another check-in took the kiosk — please resend');
  }
}

// ── Edit Check-In ─────────────────────────────────
let _editCheckinId = null, _editCheckinOpenedAt = 0;
export function showEditCheckin(entryId) {
  const entry = q().find(e => String(e.id) === String(entryId));
  if (!entry) return;
  _editCheckinId = entryId;
  _editCheckinOpenedAt = entry.updatedAt || 0;
  const parts = (entry.name || '').trim().split(' ');
  const firstName = parts[0] || '', lastName = parts.slice(1).join(' ') || '';
  document.getElementById('edit-checkin-content').innerHTML = `
    <div class="grid grid-cols-2 gap-3">
      <div><label class="text-[11px] font-body font-semibold text-outline uppercase tracking-widest block mb-1">First Name</label>
        <input id="eci-first" type="text" value="${firstName}" oninput="autoCapitalize(this)" class="w-full border-2 border-surface-container-high bg-transparent rounded-xl px-4 py-2 text-base font-headline focus:border-primary outline-none"></div>
      <div><label class="text-[11px] font-body font-semibold text-outline uppercase tracking-widest block mb-1">Last Name</label>
        <input id="eci-last" type="text" value="${lastName}" oninput="autoCapitalize(this)" class="w-full border-2 border-surface-container-high bg-transparent rounded-xl px-4 py-2 text-base font-headline focus:border-primary outline-none"></div>
    </div>
    <div><label class="text-[11px] font-body font-semibold text-outline uppercase tracking-widest block mb-1">Phone</label>
      <input id="eci-phone" type="tel" value="${entry.phone || ''}" class="w-full border-2 border-surface-container-high bg-transparent rounded-xl px-4 py-2 text-base font-headline focus:border-primary outline-none"></div>
    <div><label class="text-[11px] font-body font-semibold text-outline uppercase tracking-widest block mb-1">Services</label>
      <div class="grid grid-cols-3 gap-2">
        ${cfg().services.map(s => `
          <label class="flex items-center gap-2 p-2 rounded-lg cursor-pointer hover:bg-surface-container border ${entry.services.includes(s.id) ? 'border-primary bg-primary/10' : 'border-transparent'}">
            <input type="checkbox" class="eci-svc accent-primary" value="${s.id}" ${entry.services.includes(s.id) ? 'checked' : ''}>
            <span class="text-xs font-body">${s.label}</span>
          </label>`).join('')}
      </div></div>`;
  const m = document.getElementById('edit-checkin-modal'); m.classList.remove('hidden'); m.style.display = 'flex';
}
export function closeEditCheckin() {
  const m = document.getElementById('edit-checkin-modal'); m.classList.add('hidden'); m.style.display = '';
  _editCheckinId = null;
}
export function saveEditCheckin(force) {
  const entry = q().find(e => String(e.id) === String(_editCheckinId));
  if (!entry) return;
  if (force !== true && (entry.updatedAt || 0) > (_editCheckinOpenedAt || 0) && entry.updatedBy && entry.updatedBy !== DEVICE_ID) {
    showWarnModal('Changed on another device', `${(entry.name || 'This check-in').split(' ')[0]} was updated on another device since you opened it. Saving now overwrites that change. Save anyway?`, () => saveEditCheckin(true), 'Save anyway'); return;
  }
  const first = document.getElementById('eci-first')?.value.trim();
  const last  = document.getElementById('eci-last')?.value.trim();
  const phone = document.getElementById('eci-phone')?.value.trim();
  const svcs  = [...document.querySelectorAll('.eci-svc:checked')].map(cb => cb.value);
  if (!first) { showToast('First name is required.'); return; }
  if (svcs.length === 0) { showToast('Select at least one service.'); return; }
  entry.name = last ? `${first} ${last}` : first;
  entry.phone = phone;
  entry.services = svcs;
  if (entry.assignments) entry.assignments = entry.assignments.filter(a => svcs.includes(a.serviceId));
  applyEntryStatus(entry);
  upsert(entry);
  closeEditCheckin();
  renderQueue(); window.renderTurns?.();
  showToast('Check-in updated ✓');
  // Create/mirror the customer; if the entered name differs from a saved record on
  // this phone, ask before changing the directory (shared-phone safe). Runs after the
  // edit modal closes so the prompt isn't buried.
  if (!entry.skipSquare) syncCustomersFromEntries([entry]);
}

// Sync customer edits from check-in back to the directory + Square. New or unchanged
// customers flow through silently; an entry whose name/email DIFFERS from the saved
// record on its phone is only written after an explicit "Update saved info?" confirm,
// so a shared-phone record is never overwritten by accident. One combined prompt when
// several differ (no modal stacking).
function syncCustomersFromEntries(entries) {
  const diffs = [];
  entries.forEach(e => {
    const d = customerNeedsUpdate(e);
    if (d) diffs.push({ e, d });
    else squareUpsertCustomer(e);   // new customer or no change → silent create/mirror
  });
  if (!diffs.length) return;
  const apply = () => diffs.forEach(({ e }) => squareUpsertCustomer(e, { updateName: true }));
  const body = diffs.length === 1
    ? `This number is saved as “${diffs[0].d.oldName}”. Update the saved customer to “${diffs[0].d.newName}”? This changes the directory record.`
    : `Update ${diffs.length} saved customers? ${diffs.map(({ d }) => `“${d.oldName}” → “${d.newName}”`).join('; ')}. This changes the directory records.`;
  showWarnModal('Update saved info?', body, apply, diffs.length === 1 ? 'Update saved info' : 'Update all');
}

// ── Group Assign / Price modal ────────────────────
let groupAssignEntries = [];
let activeGroupTab = 0;
let _assignOpenedAt = {};           // entryId → updatedAt at open (stale-write guard)
const _custEditedIds = new Set();   // entries whose name/phone were edited here → sync to Square on Save

// Per-assignment open-time field snapshot: entryId → serviceId → {techId,station,cost(cents),comped,compReason}.
// Captured from the STORE on every modal render so a save writes ONLY the fields the front desk
// actually changed — leaving an untouched field alone lets a tech's concurrent per-assignment patch
// (staff app) survive the whole-entry queue.upsert (see store.js mergeNewerAssignments). Reset on close.
let _assignFieldSnapshot = {};
const _costCents = v => Math.round((parseFloat(v) || 0) * 100);
function _snapshotAssignFields() {
  _assignFieldSnapshot = {};
  groupAssignEntries.forEach(id => {
    const e = q().find(x => String(x.id) === id); if (!e) return;
    const m = {};
    (e.assignments || []).forEach(a => { m[a.serviceId] = { techId: a.techId || '', station: a.station || '', cost: _costCents(a.cost), comped: !!a.comped, compReason: a.compReason || '' }; });
    _assignFieldSnapshot[String(id)] = m;
  });
}
// Write a DOM row's per-assignment fields onto `a`, but ONLY those the front desk actually changed
// vs the open-time snapshot — so an untouched field keeps a tech's concurrent change. Stamps
// a.updatedAt only when the FD changed something (so the §14 merge in store.js/worker.js orders it
// correctly: a genuine FD edit is strictly newer and wins; an untouched field carries no fresh
// stamp and the tech's assignment is preserved). A brand-new assignment (no snapshot) is written
// in full, as the original save did.
function _applyRowToAssignment(entryId, a, row, isNew) {
  const snap = isNew ? null : (_assignFieldSnapshot[String(entryId)] || {})[a.serviceId];
  const prevTech = a.techId;
  const domTech = row.querySelector('.assign-tech')?.value || '';
  const domStation = row.querySelector('.assign-station')?.value || '';
  const domComped = !!row.querySelector('.assign-comp')?.checked;
  const domCompReason = domComped ? (row.querySelector('.assign-comp-reason')?.value || 'Comp') : '';
  const domCost = parseFloat(row.querySelector('.assign-cost')?.value) || 0;   // a comp KEEPS its price (the tech earns on it); comped only zeroes the CUSTOMER charge (lineCharge)
  if (!snap) {   // new (or un-snapshotted) row → write everything, as the original save did
    a.techId = domTech; a.station = domStation; a.comped = domComped; a.compReason = domCompReason; a.cost = domCost;
    a.techPriced = false;   // this price was set by the front desk, not a tech
    if (a.techId && !prevTech) a.assignedAt = Date.now();
    a.updatedAt = Date.now();
    return;
  }
  let changed = false;
  if (domTech !== snap.techId) { a.techId = domTech; changed = true; }
  if (domStation !== snap.station) { a.station = domStation; changed = true; }
  if (domComped !== snap.comped) { a.comped = domComped; changed = true; }   // comp is a pure flag now (keeps the price); techPriced provenance is unchanged by comping
  if (domCompReason !== snap.compReason) { a.compReason = domCompReason; changed = true; }
  if (_costCents(domCost) !== snap.cost) { a.cost = domCost; a.techPriced = false; changed = true; }   // FD set this price → no longer tech-entered
  // Front-desk override: entering a real price (or comping) on an awaiting-price service resolves it.
  if (a.awaitingPrice && ((a.cost || 0) > 0 || a.comped)) { a.awaitingPrice = false; changed = true; }
  if (a.techId && !prevTech) a.assignedAt = Date.now();
  if (changed) a.updatedAt = Date.now();
}

// Guardrail: when a tech's per-assignment change syncs in while the Assign & Price modal is open,
// reflect a changed cost in the field — so the front desk SEES the tech's price instead of the
// stale open-time value (and won't overwrite it on save). Only touches a cost field that the FD
// isn't focused in AND still equals its snapshot (FD hasn't typed there); advances the snapshot so
// the changed-field-only save doesn't mistake the refreshed value for an FD edit. Called from the
// store subscription (main.js onStateChange) on every sync.
export function refreshOpenAssignFields() {
  const m = document.getElementById('group-assign-modal');
  if (!m || m.classList.contains('hidden') || !groupAssignEntries.length) return;
  groupAssignEntries.forEach(id => {
    const e = q().find(x => String(x.id) === id); if (!e) return;
    const snapEntry = _assignFieldSnapshot[String(id)] || {};
    (e.assignments || []).forEach(a => {
      const snap = snapEntry[a.serviceId]; if (!snap) return;
      const row = document.querySelector(`#group-assign-content [data-assign-entry="${id}"] [data-service-id="${a.serviceId}"]`)
               || document.querySelector(`#group-assign-content [data-service-id="${a.serviceId}"]`);
      const costEl = row && row.querySelector('.assign-cost');
      if (!costEl || costEl === document.activeElement) return;   // never clobber a field the FD is editing
      const storeCents = _costCents(a.cost);
      if (storeCents !== snap.cost && _costCents(costEl.value) === snap.cost) {   // comped rows now hold a live price too, so heal them like any other
        costEl.value = (a.cost != null && a.cost !== 0) ? a.cost : '';
        snap.cost = storeCents;       // advance the baseline so a later save won't read this as an FD change
        updateGroupTotal();
      }
    });
  });
}

// Stale-write guard: which entries in `capturedMap` (id → updatedAt captured when a modal
// opened) has ANOTHER device changed since? Saving those now would silently overwrite the
// other device's change — so we warn first. This device's own intra-modal writes are
// excluded (updatedBy === DEVICE_ID), so it never false-warns on your own edits.
function _staleNames(capturedMap) {
  const out = [];
  Object.keys(capturedMap).forEach(id => {
    const e = q().find(x => String(x.id) === id);
    if (e && (e.updatedAt || 0) > (capturedMap[id] || 0) && e.updatedBy && e.updatedBy !== DEVICE_ID) out.push((e.name || 'a guest').split(' ')[0]);
  });
  return out;
}
export function activeGroupEntryId() { return groupAssignEntries[activeGroupTab]; }

// ── Cross-device hard lock on the Assign & Price modal ────────────────────────
// While a ticket's modal is open on one device, another device opening the SAME ticket
// (or any member of its party) is blocked with a notice. The lock lives in synced config
// (edit_locks); it's refreshed by a heartbeat while open and released on close (closing
// already saves the prices, so the desktop→iPad handoff keeps the work). A lock older than
// LOCK_TTL is treated as released (covers a device that closed/crashed without releasing).
const LOCK_TTL = 180000, LOCK_HB = 90000;
let _lockKey = null, _lockHbTimer = null;
const editLocks   = () => cfg().edit_locks || {};
const _lockKeyFor = entry => entry.groupId ? 'grp:' + entry.groupId : String(entry.id);
function _lockHeldByOther(key) { const l = editLocks()[key]; return (l && l.device !== DEVICE_ID && (Date.now() - (l.at || 0)) < LOCK_TTL) ? l : null; }
// True (after telling the desk why) when this ticket — or any member of its party — is open on another
// device. Callers that WRITE the ticket (e.g. accepting a suggested technician) must ask this FIRST, so a
// blocked ticket is never saved before the block is discovered.
export function blockIfTicketOpenElsewhere(entry) {
  const held = entry ? _lockHeldByOther(_lockKeyFor(entry)) : null;
  if (!held) return false;
  window.showWarnModal?.('Ticket open on another device', `This ticket is being edited on ${held.name ? held.name + "'s device" : 'another device'}. Close it there first, then open it here.`, () => {}, 'OK');
  return true;
}
function _acquireLock(key) { dispatch('config.set', { key: 'edit_locks', value: { ...editLocks(), [key]: { device: DEVICE_ID, name: getActiveUser()?.name || '', at: Date.now() } } }); }
function _releaseLock(key) { const cur = editLocks(); if (!cur[key] || cur[key].device !== DEVICE_ID) return; const next = { ...cur }; delete next[key]; dispatch('config.set', { key: 'edit_locks', value: next }); }
function _stopLockHb() { if (_lockHbTimer) { clearInterval(_lockHbTimer); _lockHbTimer = null; } }
function _startLockHb(key) {
  _stopLockHb();
  _lockHbTimer = setInterval(() => {
    const m = document.getElementById('group-assign-modal');
    if (_lockKey !== key || !m || m.classList.contains('hidden')) { _releaseLock(key); _stopLockHb(); if (_lockKey === key) _lockKey = null; return; }
    _acquireLock(key);   // refresh the timestamp so a long edit doesn't go stale
  }, LOCK_HB);
}

// Idle nudge: if a ticket's Assign & Price modal is left open with NO interaction for ASSIGN_IDLE_MS
// (timer resets on any tap/type/focus, so active pricing never triggers it), free the lock so other
// devices can use the ticket and offer a "Keep editing" to resume. A forgotten-open modal no longer
// holds the ticket hostage; the changed-field-only save keeps a resume safe.
const ASSIGN_IDLE_MS = 180000;   // 3 minutes of no interaction
let _assignIdleTimer = null, _assignIdleBound = false;
function _stopAssignIdle() { if (_assignIdleTimer) { clearTimeout(_assignIdleTimer); _assignIdleTimer = null; } }
function _resetAssignIdle() { if (!_lockKey) return; _stopAssignIdle(); _assignIdleTimer = setTimeout(_assignIdleFired, ASSIGN_IDLE_MS); }
function _assignIdleFired() {
  const key = _lockKey; if (!key) return;
  _releaseLock(key); _stopLockHb();   // free the ticket immediately — don't wait for a response
  window.showWarnModal?.('Still editing this ticket?',
    'This ticket was left open, so it’s been unlocked for other devices. Tap “Keep editing” to keep working here.',
    () => { if (_lockKey === key) { _acquireLock(key); _startLockHb(key); _resetAssignIdle(); } }, 'Keep editing');
}
function _bindAssignIdle() {
  if (_assignIdleBound) return;
  const m = document.getElementById('group-assign-modal'); if (!m) return;
  ['pointerdown', 'keydown', 'input', 'focusin'].forEach(ev => m.addEventListener(ev, _resetAssignIdle, true));
  _assignIdleBound = true;
}

export function showGroupAssignModal(entryId) {
  const entry = q().find(e => String(e.id) === String(entryId));
  if (!entry) return;
  // Hard lock: if this ticket (or its party) is open on another device, don't open — tell the user.
  if (blockIfTicketOpenElsewhere(entry)) return;
  const key = _lockKeyFor(entry);
  _lockKey = key; _acquireLock(key); _startLockHb(key);
  _bindAssignIdle(); _resetAssignIdle();
  groupAssignEntries = entry.groupId ? q().filter(e => e.groupId === entry.groupId).map(e => String(e.id)) : [String(entry.id)];
  const clicked = groupAssignEntries.indexOf(String(entryId));
  activeGroupTab = clicked >= 0 ? clicked : 0;
  _assignOpenedAt = {};
  groupAssignEntries.forEach(id => { const e = q().find(x => String(x.id) === id); _assignOpenedAt[id] = e?.updatedAt || 0; });
  _apParityActive = _apParityOn(); _apSelecting = null; _apStationFor = null;   // latch the parity flag ONCE per open
  _apActive = groupAssignEntries[activeGroupTab] || groupAssignEntries[0] || null;   // CI-match: the clicked guest is active
  _apSvcFilter = '';
  const m = document.getElementById('group-assign-modal');
  m.classList.toggle('ap-ci', _apParityActive);                   // CI-match 4-column shell (flag-ON only)
  document.getElementById('assign-notes-panel')?.classList.toggle('ap-ci-hidenotes', _apParityActive);
  renderGroupAssignTabs();
  renderGroupAssignContent();
  m.classList.remove('hidden'); m.style.display = 'flex';
  m.classList.toggle('muse-modal-typography', _apParityActive);   // Plus Jakarta Sans only when the parity picker is on
  // Smart focus: opening the modal for an in-service customer → jump straight to the
  // price field for the service in progress, since pricing it is the next logical step.
  const ae = q().find(e => String(e.id) === groupAssignEntries[activeGroupTab]);
  const inSvc = ae && (ae.assignments || []).find(a => getAssignmentStatus(ae, a) === 'inservice');
  if (inSvc) setTimeout(() => {
    const el = document.querySelector(`#group-assign-content [data-service-id="${inSvc.serviceId}"] .assign-cost`);
    if (el) { el.focus(); el.select && el.select(); }
  }, 60);
}

function renderGroupAssignTabs() {
  const tabs = document.getElementById('group-assign-tabs');
  if (ASSIGN_ONELIST) { tabs.innerHTML = ''; tabs.classList.add('hidden'); return; }
  tabs.classList.remove('hidden');
  tabs.innerHTML = groupAssignEntries.map((id, i) => {
    const entry = q().find(e => String(e.id) === id);
    if (!entry) return '';
    const isActive = i === activeGroupTab, color = entry.groupColor || '#1a5252';
    return `<div class="flex items-center gap-1">
        <button onclick="switchGroupTab(${i})" class="px-4 py-2 rounded-full text-sm font-body font-semibold transition-all flex items-center gap-2 ${isActive ? 'text-white' : 'bg-surface-container text-on-surface hover:bg-surface-container-high'}" style="${isActive ? `background:${color}` : ''}">
          <span class="w-2 h-2 rounded-full flex-shrink-0" style="background:${color}"></span>${entry.name.split(' ')[0]}
        </button>
        ${isActive ? `<button onclick="openCustomerFromAssign('${id}')" title="Edit customer" class="w-7 h-7 rounded-full hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant transition-colors"><span class="material-symbols-outlined" style="font-size:16px">person_edit</span></button>` : ''}
      </div>`;
  }).join('');
}

export function openCustomerFromAssign(entryId) {
  const entry = q().find(e => String(e.id) === String(entryId));
  if (!entry) return;
  const match = entry.phone ? customerDirectory.find(c => c.phone && c.phone.replace(/\D/g,'').endsWith(entry.phone.replace(/\D/g,''))) : null;
  if (match) showEditCustomer(match.squareId);
  else { closeGroupAssignModal(); showEditCheckin(entryId); }
}

export function switchGroupTab(i) {
  saveCurrentGroupTabInputs();
  activeGroupTab = i;
  renderGroupAssignTabs();
  renderGroupAssignContent();
}

export function cycleServiceStatus(entryId, serviceId, newStatus) {
  if (document.getElementById('group-assign-modal')?.style.display === 'flex') saveCurrentGroupTabInputs();
  const entry = q().find(e => String(e.id) === String(entryId));
  if (!entry) return;
  const a = (entry.assignments || []).find(x => x.serviceId === serviceId);
  if (newStatus === 'inservice' && (!a || !a.techId)) { showToast('Assign a technician before marking In Service.'); return; }
  if (newStatus === 'complete' || newStatus === 'paid') {
    if (!a || !a.techId) { showToast('Assign a technician first.'); return; }
    if ((!a.cost || a.cost <= 0) && !a.comped) {
      // No price yet. Completing a service is fine if the tech will price it later — offer that
      // instead of just blocking. (Paid still needs a real price; you can't finalize a $0 sale.)
      if (newStatus === 'complete') {
        const who = staffById(a.techId)?.name || 'the tech';
        showWarnModal('Mark done — tech will set the price?',
          `${svc(serviceId)?.label || 'This service'} will show as “Awaiting price” until ${who} enters it on their app. You can also enter it here anytime. Payment stays locked until it’s priced.`,
          () => markAwaitingPrice(entryId, serviceId), 'Done — tech will price');
        return;
      }
      showToast('Enter a price first (or mark it Comp / No charge).'); return;
    }
  }
  if (newStatus === 'paid' && _blockDirectPaid(entryId)) return;
  setAssignmentStatus(entry, serviceId, newStatus);
  renderGroupAssignContent();
}

// "Done — tech will price": mark a service complete with NO price yet; the assigned tech enters
// it from the staff app (or the front desk overrides by typing a price in the modal, which clears
// the flag in _applyRowToAssignment). The flag rides on the assignment and gates checkout.
export function markAwaitingPrice(entryId, serviceId) {
  const entry = q().find(e => String(e.id) === String(entryId));
  if (!entry) return;
  const a = (entry.assignments || []).find(x => x.serviceId === serviceId);
  if (!a || !a.techId) { showToast('Assign a technician first.'); return; }
  a.awaitingPrice = true;
  a.comped = false; a.compReason = '';
  a.cost = 0;
  a.techPriced = false;   // zeroing the price drops any "a tech priced it" claim (no stale "Price in ✓" after a later reopen)
  setAssignmentStatus(entry, serviceId, 'complete');   // dispatches queue.upsert; applyAssignmentStatus stamps a.updatedAt
  window.logAudit?.('Awaiting price', `${entry.name || '—'} · ${svc(serviceId)?.label || 'service'} → ${staffById(a.techId)?.name || 'tech'} to price`);
  renderGroupAssignContent();
}

// Comp / No-charge toggle on a service row: marks the service free ON PURPOSE (a Comp or a
// Fix/redo), which is distinct from "not priced yet". A comp now KEEPS its price — the tech still
// earns on it; comp only means the CUSTOMER pays $0. So we leave the cost field enabled + its value
// and just reveal the reason picker, then recompute the (customer) total, which skips comped rows.
export function toggleCompRow(cb) {
  const row = cb.closest('[data-service-id]'); if (!row) return;
  const reason = row.querySelector('.assign-comp-reason');
  if (cb.checked) reason?.classList.remove('hidden'); else reason?.classList.add('hidden');
  updateGroupTotal();
}

// Move a service's status BACK to correct a mistake (e.g. accidentally In Service →
// Waiting). Warns first. Not offered from Paid (use the whole-ticket Reopen instead).
export function revertServiceStatus(entryId, serviceId, prevStatus) {
  if (document.getElementById('group-assign-modal')?.style.display === 'flex') saveCurrentGroupTabInputs();
  const label = { waiting:'Waiting', inservice:'In Service', complete:'Done' }[prevStatus] || prevStatus;
  showWarnModal('Move status back?', `This moves ${svc(serviceId)?.label || 'this service'} back to "${label}". Use this only to correct a mistake.`, () => {
    const e = q().find(x => String(x.id) === String(entryId)); if (!e) return;
    setAssignmentStatus(e, serviceId, prevStatus, true);   // isRevert → restore the pre-mistake status timer
    window.logAudit?.('Status revert', `${e.name || '—'} · ${svc(serviceId)?.label || 'service'} → ${label}`);
    renderGroupAssignContent();
    renderQueue(); updateStats(); window.renderTurns?.(); window.renderFloorPlan?.();
  }, 'Move back');
}

// Accept an in-modal tech suggestion: set that service row's tech dropdown. entryId scopes
// the row to one guest in the one-list layout (two guests can carry the same service).
export function acceptAssignSuggestion(serviceId, techId, entryId) {
  const scope = entryId ? `[data-assign-entry="${entryId}"] ` : '';
  const row = document.querySelector(`#group-assign-content ${scope}[data-service-id="${serviceId}"]`);
  const sel = row?.querySelector('.assign-tech');
  if (sel) { sel.value = techId; _apSyncTechBubble(row); updateGroupTotal(); }   // parity: .assign-tech is a hidden input + a bubble
}

// ── A&P parity picker DOM (flag-gated) ────────────────────────────────────────
// The per-service tech/station controls become check-in-style bubbles backed by a HIDDEN input that
// keeps the save-path class (.assign-tech / .assign-station). So _applyRowToAssignment, the store-based
// snapshot, refreshOpenAssignFields, edit_locks and the §14 merge are ALL untouched — the money path
// still reads the same `.value`; only the control the FD touches changed.
function _apRowFor(entryId, serviceId) {
  return document.querySelector(`#group-assign-content [data-assign-entry="${entryId}"] [data-service-id="${serviceId}"]`)
      || document.querySelector(`#group-assign-content [data-service-id="${serviceId}"]`);
}
function _apTechBubbleHtml(entry, sid, a) {
  const tn = a.techId ? (staffById(a.techId)?.name || 'Tech') : '';
  return `<button type="button" class="cwb-bub ap-techbub${a.techId ? ' set' : ''}" style="width:100%" onclick="apTechBubbleTap('${escAttrJs(String(entry.id))}','${escAttrJs(sid)}')"><span class="msym">${a.techId ? 'person_check' : 'person_add'}</span><span class="cwb-blab">${a.techId ? escHtml(tn) : 'Tech'}</span></button><input type="hidden" class="assign-tech" value="${escHtml(a.techId || '')}">`;
}
function _apStationBubbleHtml(entry, sid, a) {
  // Only surface a station id that is still a REAL station — the old <select> rendered no <option> for a
  // deleted/renamed id and so reported '', and the save-path compares against that. Matching it here keeps
  // a stale id from being promoted onto the assignment on save (floor-occupancy correctness).
  const raw = a.station || entry.station || '';
  const stn = stationDefs().some(s => s.id === raw) ? raw : '';
  return `<button type="button" class="cwb-bub station ap-statbub${stn ? ' set' : ''}" style="width:100%" onclick="apStationBubbleTap('${escAttrJs(String(entry.id))}','${escAttrJs(sid)}')"><span class="msym">chair</span><span class="cwb-blab">${stn ? escHtml(stn) : 'Station'}</span></button><input type="hidden" class="assign-station" value="${escHtml(stn)}">`;
}
// Refresh a row's Tech bubble from its hidden .assign-tech (after a tap-assign or an accepted suggestion).
function _apSyncTechBubble(row) {
  if (!row) return;
  const bub = row.querySelector('.ap-techbub'); if (!bub) return;   // null in non-parity mode (plain <select>)
  const id = row.querySelector('.assign-tech')?.value || '';
  bub.classList.toggle('set', !!id);
  const ic = bub.querySelector('.msym'); if (ic) ic.textContent = id ? 'person_check' : 'person_add';
  const lab = bub.querySelector('.cwb-blab'); if (lab) lab.textContent = id ? (staffById(id)?.name || 'Tech') : 'Tech';
}
// The leftmost Technicians column — turn-board order, the same status cards + ↑ Next badge + counters as
// the check-in workbench (shared techCardHtml). nextUpTechId + per-tech status come from the live board.
function _apTechColumnHtml() {
  const order = (window.getActiveTurnsOrder?.() || []).map(id => staffById(id)).filter(Boolean);
  const nextId = window.nextUpTechId?.() || null;
  const waxId = _apWaxServiceId();
  const sel = !!_apSelecting;
  const cards = order.map(t => {
    const sc = window.getTechStatusColor?.(t.id) || { label: 'Available' };
    const pal = window.turnsTechPalette?.(sc.label) || { line: '#2a7a4f', word: sc.label };
    const avail = sc.label === 'Available';
    const isNext = t.id === nextId && avail;
    const cells = checkinCounterCells(window.getTechTurns?.(t.id), waxId);
    const tap = sel ? `apAssignTech('${escAttrJs(t.id)}')` : `apTechTap('${escAttrJs(t.id)}')`;
    return techCardHtml({ name: t.name, avColor: techAvatarColor(t), palLine: pal.line, palWord: pal.word, isNext, avail, cells, onclick: tap });
  }).join('') || `<div class="cwb-empty">No techs checked in.<br>Add from the Turns board.</div>`;
  let selHasTech = false;
  if (sel) {
    const e = q().find(x => String(x.id) === String(_apSelecting.entryId));
    // Prefer the row's pending hidden input (A&P tech picks live in the DOM until save); fall back to the
    // stored assignment for the very first render before the row exists.
    const row = _apRowFor(_apSelecting.entryId, _apSelecting.serviceId);
    const domTech = row?.querySelector('.assign-tech')?.value;
    selHasTech = domTech != null ? !!domTech : !!(e?.assignments || []).find(x => x.serviceId === _apSelecting.serviceId)?.techId;
  }
  // Select-mode actions ride the Technicians HEADER row (right-aligned), not a reserved banner below it — so
  // the tech cards sit directly under the header with no empty gap when idle. "Clear" restores the plain
  // <select>'s unassign (check-in has no unassign, but the money modal shouldn't lose it); "Cancel" leaves
  // select-mode without touching the tech.
  const clearBtn = selHasTech ? `<button type="button" class="ap-techclear" onclick="apAssignTech('')">Clear</button>` : '';
  const headActions = sel
    ? `<div class="ap-techhead-actions">${clearBtn}<button type="button" onclick="apCancelSelect()">Cancel</button></div>`
    : '';
  // refreshOpenAssignTechColumn swaps this whole #ap-techcol element's outerHTML, so it must stay a single
  // grid cell.
  return `<div id="ap-techcol" class="cwb-col cwb-techcol${sel ? ' select' : ''}">
    <div class="cwb-colhead ap-techhead"><span class="cwb-ct">Technicians</span>${headActions}</div>
    <div id="ap-techlist" class="cwb-colbody">${cards}</div>
  </div>`;
}
// Live re-render of ONLY the Technicians column on store change (status/Next/order can shift). The column
// holds no editable fields, so replacing it never clobbers an in-progress cost/name edit in a service row.
export function refreshOpenAssignTechColumn() {
  if (!_apParityActive) return;
  const m = document.getElementById('group-assign-modal');
  if (!m || m.classList.contains('hidden') || !groupAssignEntries.length) return;
  const col = document.getElementById('ap-techcol'); if (!col) return;
  const sc = document.getElementById('ap-techlist')?.scrollTop || 0;   // keep the FD's place across the rebuild
  col.outerHTML = _apTechColumnHtml();
  const list = document.getElementById('ap-techlist'); if (list) list.scrollTop = sc;
}
export function apTechBubbleTap(entryId, serviceId) {
  // Tapping the same row's Tech button again cancels select-mode (toggle).
  if (_apSelecting && _apSelecting.entryId === String(entryId) && _apSelecting.serviceId === serviceId) { apCancelSelect(); return; }
  _apSelecting = { entryId: String(entryId), serviceId };
  refreshOpenAssignTechColumn();
  showToast('Pick a technician in the left column');
}
// #8 — tap a tech card in the column (outside per-row select mode) → a popup to pick which guest + service
// to assign them to (mirrors the check-in cwbTechTap flow). Reads the live party; picking a row sets that
// row's hidden .assign-tech + bubble (the save-path spine), exactly like apAssignTech does.
export function apTechTap(techId) {
  if (!techId) { showToast('Tap a service’s “Tech” button first, then pick the technician'); return; }
  _apTechAssignFor = String(techId);
  _apRenderTechAssign();
  document.getElementById('ap-techassign-ov')?.classList.add('on');
}
function _apRenderTechAssign() {
  const tid = _apTechAssignFor;
  const lbl = document.getElementById('ap-ta-tech'); if (lbl) lbl.textContent = staffById(tid)?.name || 'tech';
  const body = document.getElementById('ap-ta-body'); if (!body) return;
  const party = groupAssignEntries.map(id => q().find(e => String(e.id) === id)).filter(Boolean);
  if (!party.length) { body.innerHTML = `<div class="cwb-empty">No guests yet.</div>`; return; }
  // One block per guest across the WHOLE party, so a service-less guest shows a hint rather than vanishing.
  let h = '';
  party.forEach(e => {
    const targets = apTechAssignTargets([e]);
    h += `<div class="cwb-ta-guest"><div class="cwb-ta-gname">${escHtml((e.name || 'Guest').trim().split(/\s+/)[0] || 'Guest')}</div>`;
    if (!targets.length) { h += `<div class="cwb-ta-none">No services yet</div>`; }
    else targets.forEach(t => {
      // "Current" prefers the row's pending DOM pick (A&P tech picks live in the DOM until Save); fall back
      // to the stored assignment so the label is right before the row has ever been touched.
      const row = _apRowFor(t.entryId, t.sid);
      const domTech = row?.querySelector('.assign-tech')?.value;
      const curId = domTech != null ? (domTech || null) : t.currentTechId;
      const mine = !!curId && curId === tid;
      const curName = curId ? (staffById(curId)?.name || '') : '';
      h += `<button class="cwb-ta-row${mine ? ' mine' : ''}" onclick="apAssignTechTo('${escAttrJs(t.entryId)}','${escAttrJs(t.sid)}')">
        <span class="cwb-ta-svc">${escHtml(svc(t.sid)?.label || t.sid)}</span>
        <span class="cwb-ta-cur">${mine ? '✓ ' + escHtml(staffById(tid)?.name || '') : (curName ? 'now: ' + escHtml(curName) : 'unassigned')}</span></button>`;
    });
    h += '</div>';
  });
  body.innerHTML = h;
}
export function apAssignTechTo(entryId, serviceId) {
  const tid = _apTechAssignFor;
  const row = _apRowFor(entryId, serviceId);
  if (row) { const inp = row.querySelector('.assign-tech'); if (inp) inp.value = tid || ''; _apSyncTechBubble(row); }
  _apTechAssignFor = null;
  document.getElementById('ap-techassign-ov')?.classList.remove('on');
  apSetActive(entryId);   // surface the guest they just assigned to
  updateGroupTotal();
  if (tid) showToast((staffById(tid)?.name || 'Tech') + ' assigned');
}
export function apCloseTechAssign() { _apTechAssignFor = null; document.getElementById('ap-techassign-ov')?.classList.remove('on'); }

// #4 — hold-to-remove a service's ×: a quick tap does nothing (so a misclick can't drop a service); a
// ~600ms press fills the button then removes. The inline handlers pass `event` + the button element.
export function apHoldRemoveStart(ev, entryId, serviceId, btn) {
  if (ev && ev.cancelable) ev.preventDefault();   // stop a touchstart from also firing a synthetic click
  if (_apHoldTimer) clearTimeout(_apHoldTimer);
  if (btn) btn.classList.add('holding');
  _apHoldTimer = setTimeout(() => {
    _apHoldTimer = null;
    if (btn) btn.classList.remove('holding');
    removeServiceFromGuest(entryId, serviceId);
  }, 600);
}
export function apHoldRemoveCancel(btn) {
  if (_apHoldTimer) { clearTimeout(_apHoldTimer); _apHoldTimer = null; }
  if (btn) btn.classList.remove('holding');
}
export function apAssignTech(techId) {
  if (!_apSelecting) return;
  const row = _apRowFor(_apSelecting.entryId, _apSelecting.serviceId);
  if (row) { const inp = row.querySelector('.assign-tech'); if (inp) inp.value = techId || ''; _apSyncTechBubble(row); }
  _apSelecting = null;
  refreshOpenAssignTechColumn();
  updateGroupTotal();
  if (techId) showToast((staffById(techId)?.name || 'Tech') + ' assigned');
}
export function apCancelSelect() { _apSelecting = null; refreshOpenAssignTechColumn(); }
export function apStationBubbleTap(entryId, serviceId) {
  _apStationFor = { entryId: String(entryId), serviceId };
  if (_apSelecting) { _apSelecting = null; refreshOpenAssignTechColumn(); }   // leave tech select-mode if it was on
  const lbl = document.getElementById('ap-floorfor'); if (lbl) lbl.textContent = svc(serviceId)?.label || '';
  _apRenderFloor();
  document.getElementById('ap-floor-ov')?.classList.add('on');
}
function _apRenderFloor() {
  if (!_apStationFor) return;
  const row = _apRowFor(_apStationFor.entryId, _apStationFor.serviceId);
  const cur = row?.querySelector('.assign-station')?.value || null;
  const party = [];
  document.querySelectorAll('#group-assign-content [data-service-id]').forEach(r => {
    if (r === row) return; const v = r.querySelector('.assign-station')?.value; if (v) party.push(v);
  });
  const maxByType = {};
  try { stationCategories().forEach(c => { maxByType[c.id] = categoryMaxTechs(c.id); }); } catch {}
  const model = floorPickerModel(window.stationLayouts?.() || [], { occupancy: _apQueueOccupancy(), maxByType, selected: cur, party, maxW: 720, maxH: 430 });
  const grid = document.getElementById('ap-floorgrid'); if (!grid) return;
  grid.innerHTML = model.tiles.length ? floorTilesHtml(model, 'apPickStation') : `<div class="cwb-empty">No stations configured.</div>`;
}
export function apPickStation(code) {
  if (_apStationFor) {
    const row = _apRowFor(_apStationFor.entryId, _apStationFor.serviceId);
    if (row) {
      const inp = row.querySelector('.assign-station'); if (inp) inp.value = code || '';
      const bub = row.querySelector('.ap-statbub');
      if (bub) { bub.classList.toggle('set', !!code); const lab = bub.querySelector('.cwb-blab'); if (lab) lab.textContent = code ? code : 'Station'; }
    }
  }
  apCloseFloor();
  if (code) showToast('Chair ' + code + ' selected');
}
export function apCloseFloor() { document.getElementById('ap-floor-ov')?.classList.remove('on'); _apStationFor = null; }
// Esc in the parity picker: the chair-picker overlay shows via the `.on` class (never `.hidden`), so the
// generic MODAL_CLOSERS loop can't see it and would close the whole money modal. main.js calls this FIRST.
// Returns true if it handled Esc: close the open chair picker, else cancel an active tech select-mode.
export function apEscapeHandled() {
  const pd = document.getElementById('cwb-price-ov');   // #8 — the shared service-details popup (reused from check-in)
  if (pd && pd.classList.contains('on')) { pd.classList.remove('on'); return true; }
  const ta = document.getElementById('ap-techassign-ov');
  if (ta && ta.classList.contains('on')) { apCloseTechAssign(); return true; }
  const ov = document.getElementById('ap-floor-ov');
  if (ov && ov.classList.contains('on')) { apCloseFloor(); return true; }
  if (_apParityActive && _apSelecting) { apCancelSelect(); return true; }
  return false;
}

// Mutates the in-store entry as an editing buffer (committed by the save handlers).
export function saveCurrentGroupTabInputs() {
  if (ASSIGN_ONELIST) return _saveAssignOneList();
  const entry = q().find(e => String(e.id) === groupAssignEntries[activeGroupTab]);
  if (!entry) return;
  commitNumpad();   // flush a still-open numpad (a fee/cost typed but not ✓'d) into its field first
  // Per-customer first/last/phone are editable inline in the modal — capture them so
  // EVERY checked-in customer (not just the primary) can be edited here. If name or
  // phone actually changed, flag the entry to sync back to Square on Save.
  const firstEl = document.getElementById('ga-first'), lastEl = document.getElementById('ga-last'), phoneEl = document.getElementById('ga-phone');
  if (firstEl || lastEl || phoneEl) {
    const newName = [firstEl?.value.trim() || '', lastEl?.value.trim() || ''].filter(Boolean).join(' ');
    const newPhone = phoneEl ? phoneEl.value.trim() : (entry.phone || '');
    if ((newName && newName !== entry.name) || newPhone !== (entry.phone || '')) _custEditedIds.add(String(entry.id));
    if (newName) entry.name = newName;
    entry.phone = newPhone;
  }
  const noteEl = document.getElementById('assign-txn-note'); if (noteEl) entry.txnNote = noteEl.value;
  const rows = document.querySelectorAll('#group-assign-content [data-service-id]');
  if (!entry.assignments) entry.assignments = [];
  rows.forEach(row => {
    const sid = row.dataset.serviceId;
    let a = entry.assignments.find(x => x.serviceId === sid);
    const isNew = !a;
    if (!a) { a = { serviceId: sid, status: 'waiting' }; entry.assignments.push(a); }
    _applyRowToAssignment(entry.id, a, row, isNew);   // write only fields the FD changed; stamp updatedAt
  });
  entry.services = entry.assignments.map(a => a.serviceId);

  // ── Whole-ticket items / fees / discount ───────────────────────────────────
  // Items, a fee and a discount apply ONCE to the whole party (not per guest). They're
  // read from the single "Whole ticket" section and consolidated onto the anchor member
  // (the one with the largest service subtotal — most headroom so a whole-ticket discount
  // won't clamp a ticket to $0); every other member carries none. Because reports and the
  // Square charge sum each ticket's parts, the party net is unchanged and no migration is
  // needed — an old per-guest ticket just re-consolidates onto one anchor on first edit.
  const party = groupAssignEntries.map(id => q().find(e => String(e.id) === id)).filter(Boolean);
  const memberSvc = e => (e.assignments || []).reduce((s, a) => s + lineCharge(a), 0);   // customer services subtotal (stored totalCost / fee / discount base): comps $0
  const partySvcSubtotal = party.reduce((s, e) => s + memberSvc(e), 0);

  const partyItems = [];
  document.querySelectorAll('#group-assign-content [data-item-id]').forEach(row => {
    const qty = parseInt(row.querySelector('.item-qty')?.value) || 0;
    const price = parseFloat(row.querySelector('.item-price')?.value) || 0;
    if (price > 0 && qty > 0) partyItems.push({ itemId: row.dataset.itemId, qty, price });
  });
  // Fees are entered at CHECKOUT (Confirm Payment), not here (v4.51). Preserve whatever the ticket
  // already carries (merged across the party) and re-home it on the anchor; recompute a percent fee
  // against the current service subtotal so editing services keeps it accurate.
  const _feeMerge = new Map();
  party.forEach(e => (e.fees || []).forEach(f => {
    const cur = _feeMerge.get(f.feeId);
    if (cur) cur.amount += (f.amount || 0); else _feeMerge.set(f.feeId, { feeId: f.feeId, amount: f.amount || 0, type: f.type });
  }));
  const partyFees = [];
  _feeMerge.forEach(f => {
    const def = cfg().fees.find(x => x.id === f.feeId);
    const amount = (f.type === 'percent' && def) ? Math.round(partySvcSubtotal * (def.value || 0) / 100 * 100) / 100 : f.amount;
    if (amount > 0) partyFees.push({ feeId: f.feeId, amount, type: f.type });
  });
  const partyItemTotal = partyItems.reduce((s, i) => s + i.price * (i.qty || 0), 0);
  const partyFeeTotal  = partyFees.reduce((s, f) => s + (f.amount || 0), 0);
  const discountType  = document.querySelector('#group-assign-content .discount-type-select')?.value || 'flat';
  const discountInput = parseFloat(document.querySelector('#group-assign-content .discount-input')?.value) || 0;
  const discountNote  = document.querySelector('#group-assign-content .discount-note-input')?.value?.trim() || '';
  let partyDiscount = discountType === 'percent' ? Math.round(partySvcSubtotal * discountInput / 100 * 100) / 100 : discountInput;

  // Anchor = largest service subtotal (ties → first). It absorbs all the extras, so the
  // discount it carries can't exceed (its services + the party items + fees) or the ticket
  // would clamp at $0 and quietly drop part of the discount — cap it and say so instead.
  let anchor = party[0] || entry, anchorSub = -1;
  party.forEach(e => { const sub = memberSvc(e); if (sub > anchorSub) { anchorSub = sub; anchor = e; } });
  const anchorBase = anchorSub + partyItemTotal + partyFeeTotal;
  if (partyDiscount > anchorBase) { partyDiscount = Math.max(0, anchorBase); showToast(`Discount capped at $${partyDiscount.toFixed(2)} for this ticket.`); }

  party.forEach(e => {
    const isAnchor = String(e.id) === String(anchor.id);
    e.items        = isAnchor ? partyItems : [];
    e.fees         = isAnchor ? partyFees  : [];
    e.discount     = isAnchor ? partyDiscount : 0;
    e.discountNote = isAnchor ? discountNote  : '';
    e.totalCost    = Math.max(0, memberSvc(e) + (isAnchor ? partyItemTotal + partyFeeTotal - partyDiscount : 0));
  });
  applyEntryStatus(entry);
  setTimeout(updateGroupTotal, 0);
}

// B5 (v4.77): the Assign & Price modal renders ONE list of every guest's lines beside a
// catalog pane — no per-guest tabs. Flip to false to restore the original tabbed layout
// (kept intact below; the owner asked to keep the way back).
const ASSIGN_ONELIST = true;

export function renderGroupAssignContent() {
  _snapshotAssignFields();   // baseline for the changed-field-only save (re-taken on every render)
  if (ASSIGN_ONELIST) return _renderAssignOneList();
  const entry = q().find(e => String(e.id) === groupAssignEntries[activeGroupTab]);
  if (!entry) return;
  const color = entry.groupColor || '#1a5252';
  const content = document.getElementById('group-assign-content');
  // Whole-ticket items / fees / discount: gathered (summed) across ALL party members so
  // the single section below shows the party's combined extras regardless of which member
  // they're stored on — and an old per-guest ticket shows its combined totals here. The
  // same section renders on every guest tab (it's whole-ticket), labelled accordingly.
  const party = groupAssignEntries.map(id => q().find(e => String(e.id) === id)).filter(Boolean);
  const isParty = party.length > 1;
  const gItems = new Map(); let gDiscount = 0, gNote = '';   // fees moved to checkout (v4.51) — not gathered here
  party.forEach(e => {
    (e.items || []).forEach(it => { const c = gItems.get(it.itemId); if (c) c.qty += (it.qty || 0); else gItems.set(it.itemId, { qty: it.qty || 0, price: it.price || 0 }); });
    gDiscount += e.discount || 0;
    if (!gNote && e.discountNote) gNote = e.discountNote;
  });
  const checkedIn = activeStaff().filter(s => cfg().turns_order.includes(s.id)).sort(byName);
  const techOptions = sel => {
    // Include the currently-assigned tech even if inactive / not in today's
    // rotation, so an existing assignment shows correctly instead of falsely as
    // "Unassigned" (lets the user see it and reassign to an active tech).
    let opts = checkedIn;
    if (sel && !checkedIn.some(s => s.id === sel)) {
      const assigned = staffById(sel);
      if (assigned) opts = [...checkedIn, assigned];
    }
    return opts.length > 0
      ? opts.map(st => `<option value="${st.id}" ${sel === st.id ? 'selected' : ''}>${st.name}${cfg().inactive_staff.includes(st.id) ? ' (inactive)' : ''}${staffOnBreakNow(cfg().breaks, cfg().break_rules, st.id) ? ' · On Break' : ''}</option>`).join('')
      : `<option value="" disabled>No techs checked in — add in Turns tab</option>`;
  };
  const stationOptions = sel => stationDefs().map(s => `<option value="${s.id}" ${sel === s.id ? 'selected' : ''}>${s.label || s.id}</option>`).join('');

  const _sugMap = window.suggestTechsForEntry?.(entry) || {};
  const serviceRows = entry.services.map(sid => {
    const s = svc(sid) || { id: sid, label: sid };
    const a = (entry.assignments || []).find(x => x.serviceId === sid) || {};
    const st = getAssignmentStatus(entry, a);
    const est = isAwaitingPrice(a) ? 'awaiting' : st;
    const sug = !a.techId ? (_sugMap[sid] || null) : null;
    const statusBtnStyle = { waiting:'background:#f5c870;color:#3a2800', inservice:'background:#2a7a4f;color:#fff', complete:'background:#1a5c7a;color:#fff', awaiting:'background:#6b4fb0;color:#fff', paid:'background:#5b6166;color:#fff', done:'background:#5b6166;color:#fff' }[est] || 'background:#f5c870;color:#3a2800';
    const statusLabel = { waiting:'Waiting', inservice:'In Service', complete:'Done', awaiting:'Awaiting price', paid:'Paid', done:'Paid' }[est] || 'Waiting';
    const nextStatus = { waiting:'inservice', inservice:'complete', complete:'paid', awaiting:'paid', paid:'waiting', done:'waiting' }[est];
    // Correct an accidental status change (e.g. marked In Service by mistake). Not offered
    // from Paid — un-doing a finalized sale goes through the whole-ticket Reopen flow.
    const prevStatus = { inservice:'waiting', complete:'inservice', awaiting:'inservice' }[est];
    return `
      <div class="bg-surface-container-low rounded-xl p-4 border border-surface-container-high mb-3" data-service-id="${sid}">
        <div class="flex items-center justify-between mb-3">
          <div class="font-headline font-semibold text-on-surface flex items-center gap-2 flex-wrap">${s.label}${sug ? `<button onclick="acceptAssignSuggestion('${sid}','${sug.techId}')" title="Assign ${sug.techName}" class="text-[10px] px-2 py-0.5 rounded-full font-body font-semibold hover:opacity-80" style="background:#1a525218;color:#1a5252">→ ${sug.techName} ✓</button>` : ''}</div>
          <div class="flex items-center gap-1.5 flex-shrink-0">
            ${prevStatus ? `<button onclick="revertServiceStatus('${entry.id}','${sid}','${prevStatus}')" title="Move status back (fix a mistake)" class="w-7 h-7 rounded-full font-body font-semibold transition-all hover:opacity-80 flex items-center justify-center" style="background:#f3f4f6;color:#6b7280"><span class="material-symbols-outlined" style="font-size:16px">undo</span></button>` : ''}
            <button onclick="cycleServiceStatus('${entry.id}','${sid}','${nextStatus}')" class="text-[11px] px-3 py-1 rounded-full font-body font-semibold transition-all hover:opacity-80" style="${statusBtnStyle}">${statusLabel} ›</button>
          </div>
        </div>
        <div class="grid grid-cols-3 gap-3">
          <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-1">Technician</label>
            <select class="assign-tech w-full bg-surface-container border border-surface-container-high rounded-lg px-3 py-2 text-sm font-body text-on-surface focus:outline-none focus:border-primary" onchange="updateGroupTotal()"><option value="">— Unassigned —</option>${techOptions(a.techId)}</select></div>
          <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-1">Station</label>
            <select class="assign-station w-full bg-surface-container border border-surface-container-high rounded-lg px-3 py-2 text-sm font-body text-on-surface focus:outline-none focus:border-primary"><option value="">— None —</option>${stationOptions(a.station || entry.station)}</select></div>
          <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-1">Cost ($)</label>
            <input type="text" inputmode="none" placeholder="${s.baseCost != null ? Number(s.baseCost).toFixed(2) : '0.00'}" value="${a.cost != null && a.cost !== 0 ? a.cost : ''}"
              class="assign-cost w-full bg-surface-container border border-surface-container-high rounded-lg px-3 py-2 text-sm font-body text-on-surface focus:outline-none focus:border-primary cursor-pointer"
              onfocus="openNumpad(this,'Cost — ${escAttrJs(s.label)}')" onclick="openNumpad(this,'Cost — ${escAttrJs(s.label)}')" oninput="updateGroupTotal()"></div>
        </div>
        <div class="flex items-center gap-2 mt-2">
          <label class="flex items-center gap-1.5 text-[11px] font-body text-on-surface-variant cursor-pointer select-none">
            <input type="checkbox" class="assign-comp" ${a.comped ? 'checked' : ''} onchange="toggleCompRow(this)" style="accent-color:#1a5252;width:15px;height:15px;flex-shrink:0"> Comp / No charge
          </label>
          <select class="assign-comp-reason bg-surface-container border border-surface-container-high rounded-lg px-2 py-1 text-[11px] font-body text-on-surface focus:outline-none focus:border-primary${a.comped ? '' : ' hidden'}" onchange="updateGroupTotal()">
            <option value="Comp"${a.compReason === 'Comp' ? ' selected' : ''}>Comp</option>
            <option value="Fix"${a.compReason === 'Fix' ? ' selected' : ''}>Fix / Redo</option>
          </select>
        </div>
      </div>`;
  }).join('');

  const svcPicker = cfg().services.filter(s => isServiceVisibleOnDash(s.id)).map(s => {
    const selected = entry.services.includes(s.id);
    return `<button type="button" onclick="toggleGroupService('${s.id}')" class="service-btn flex flex-col items-center justify-center py-2 rounded-lg border transition-all text-xs ${selected ? 'text-white border-transparent selected' : 'bg-surface-container text-on-surface-variant border-outline-variant/30'}" style="${selected ? `background:${color};border-color:${color}` : ''}">
      <span class="font-headline font-bold">${s.abbr}</span><span class="text-[9px] font-body mt-0.5 uppercase tracking-tighter leading-tight text-center">${s.label}</span></button>`;
  }).join('');

  const itemRows = cfg().items.map(item => {
    const existing = gItems.get(item.id) || {};
    return `<div class="bg-surface-container-low rounded-xl p-4 border border-surface-container-high mb-3" data-item-id="${item.id}">
        <div class="flex items-center justify-between">
          <div class="font-headline font-semibold text-on-surface text-sm">${item.label}<span class="ml-2 text-[10px] font-body text-outline-variant uppercase tracking-widest">Retail Item</span></div>
          <div class="flex items-center gap-2">
            <label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest">Qty</label>
            <div class="flex items-center rounded-lg border border-surface-container-high overflow-hidden bg-surface-container">
              <button type="button" onclick="stepItemQty(this,-1)" aria-label="Decrease quantity" class="px-2.5 py-1.5 text-on-surface-variant font-headline font-bold text-base leading-none active:bg-surface-container-high">−</button>
              <input type="text" inputmode="none" readonly value="${existing.qty || 0}" class="item-qty w-8 bg-transparent border-0 px-0 py-1.5 text-sm font-body text-center focus:outline-none pointer-events-none">
              <button type="button" onclick="stepItemQty(this,1)" aria-label="Increase quantity" class="px-2.5 py-1.5 text-on-surface-variant font-headline font-bold text-base leading-none active:bg-surface-container-high">＋</button>
            </div>
            <label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest">$</label>
            <input type="text" inputmode="none" value="${existing.price != null && existing.price !== 0 ? existing.price : ''}" placeholder="${item.price || '0.00'}" class="item-price w-16 bg-surface-container border border-surface-container-high rounded-lg px-2 py-1.5 text-sm font-body focus:outline-none focus:border-primary text-right cursor-pointer" onfocus="openNumpad(this,'${escAttrJs(item.label)}')" onclick="openNumpad(this,'${escAttrJs(item.label)}')" oninput="updateGroupTotal()">
          </div></div></div>`;
  }).join('');

  const hasSupplement = cfg().items.length > 0;   // fees moved to checkout (v4.51)
  const _nm = (entry.name||'').trim().split(/\s+/), _first = _nm[0] || '', _last = _nm.slice(1).join(' ') || '';
  content.innerHTML = `
    <div class="flex items-center gap-2 mb-3 flex-wrap"><span class="w-3 h-3 rounded-full flex-shrink-0" style="background:${color}"></span>
      <input id="ga-first" type="text" value="${_first.replace(/"/g,'&quot;')}" oninput="autoCapitalize(this)" placeholder="First"
        class="font-headline font-bold text-on-surface bg-transparent border-b border-surface-container-high focus:border-primary outline-none px-1 py-0.5 w-24 flex-shrink-0">
      <input id="ga-last" type="text" value="${_last.replace(/"/g,'&quot;')}" oninput="autoCapitalize(this)" placeholder="Last"
        class="font-headline font-semibold text-on-surface bg-transparent border-b border-surface-container-high focus:border-primary outline-none px-1 py-0.5 w-24 flex-shrink-0">
      <input id="ga-phone" type="tel" value="${(entry.phone||'').replace(/"/g,'&quot;')}" onfocus="openPhoneNumpad(this)" placeholder="Phone"
        class="text-sm font-body text-on-surface-variant bg-transparent border-b border-surface-container-high focus:border-primary outline-none px-1 py-0.5 w-36 flex-shrink-0">
      ${entry.groupLabel ? `<span class="text-[10px] font-body italic flex-shrink-0" style="color:${color}">${entry.groupLabel}</span>` : ''}</div>
    <div class="mb-1"><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-2">Services</label>
      <div class="grid grid-cols-4 gap-2 mb-4">${svcPicker}</div></div>
    ${serviceRows}
    ${isParty ? `<div class="border-t border-surface-container-high mt-2 pt-2 -mb-1 flex items-center gap-1.5 text-[11px] font-body text-on-surface-variant"><span class="material-symbols-outlined" style="font-size:14px;color:${color}">receipt_long</span>The items &amp; discount below apply to the <strong>whole party</strong> (entered once). The service fee is added at checkout.</div>` : ''}
    ${hasSupplement ? `<div class="border-t border-surface-container-high mt-2 pt-3 mb-2"><div class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest mb-3">${isParty ? 'Whole-ticket ' : ''}Items</div>${itemRows}</div>` : ''}
    <div class="border-t border-surface-container-high pt-3 mb-2">
      <button type="button" onclick="assignToggleGcForm()" class="flex items-center gap-1.5 text-sm font-body font-semibold text-primary hover:underline"><span class="material-symbols-outlined" style="font-size:18px">card_giftcard</span> + Gift Card</button>
      <div id="ga-gc-form" class="hidden mt-2 p-3 rounded-xl border border-primary/40 bg-primary/5 space-y-2">
        <div class="grid grid-cols-2 gap-2">
          <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">Amount</label><input id="ga-gc-amount" type="text" inputmode="decimal" onfocus="openNumpad(this,'Gift card amount')" placeholder="0.00" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-headline focus:border-primary outline-none"></div>
          <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">Serial <span class="normal-case tracking-normal text-on-surface-variant">(optional)</span></label><input id="ga-gc-serial" type="text" placeholder="#00000000" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-headline focus:border-primary outline-none"></div>
        </div>
        <div class="grid grid-cols-2 gap-2">
          <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">To (recipient)</label><input id="ga-gc-to" type="text" oninput="autoCapitalize(this)" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-body focus:border-primary outline-none"></div>
          <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">Recipient phone</label><input id="ga-gc-phone" type="tel" placeholder="(000) 000-0000" oninput="formatPhone(this)" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-body focus:border-primary outline-none"></div>
        </div>
        <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">From <span class="normal-case tracking-normal text-on-surface-variant">(note)</span></label><input id="ga-gc-from" type="text" oninput="autoCapitalize(this)" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-body focus:border-primary outline-none"></div>
        <button type="button" onclick="assignAddGiftCard()" class="w-full py-2 rounded-lg bg-primary text-on-primary font-body font-bold text-sm hover:bg-primary-dim transition-colors">Add gift card to ticket</button>
      </div>
      ${(entry.giftcardSales || []).map((g, i) => `<div class="flex items-center gap-2 py-1.5 mt-1 border-t border-surface-container first:border-t-0"><span class="material-symbols-outlined text-primary flex-shrink-0" style="font-size:18px">card_giftcard</span><span class="flex-1 min-w-0 truncate font-body text-on-surface text-sm">Gift Card${g.serial ? ' #' + String(g.serial).replace(/[<>&"]/g, '') : ''}${g.to ? ' → ' + String(g.to).replace(/[<>&"]/g, '') : ''}</span><button type="button" onclick="assignRemoveGiftCard(${i})" class="text-on-surface-variant hover:text-error flex-shrink-0"><span class="material-symbols-outlined" style="font-size:16px">close</span></button><span class="font-headline font-bold text-primary text-sm flex-shrink-0">$${(+g.amount).toFixed(2)}</span></div>`).join('')}
    </div>
    <div class="border-t border-surface-container-high pt-3 mb-2"><div class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest mb-2">${isParty ? 'Whole-ticket ' : ''}Discount</div>
      <div class="bg-surface-container-low rounded-xl p-3 border border-surface-container-high">
        <div class="flex items-center gap-2 mb-2">
          <select class="discount-type-select bg-surface-container border border-surface-container-high rounded-lg px-2 py-1.5 text-xs font-body focus:outline-none focus:border-primary" onchange="updateGroupTotal()"><option value="flat">$ Off</option><option value="percent">% Off</option></select>
          <input type="text" inputmode="none" class="discount-input flex-1 bg-surface-container border border-surface-container-high rounded-lg px-3 py-1.5 text-sm font-body text-right focus:outline-none focus:border-primary cursor-pointer" value="${gDiscount && gDiscount > 0 ? gDiscount : ''}" placeholder="0" onfocus="openDiscountNumpad(this)" onclick="openDiscountNumpad(this)" oninput="updateGroupTotal()">
        </div>
        <input type="text" maxlength="60" class="discount-note-input w-full bg-surface-container border border-surface-container-high rounded-lg px-3 py-1.5 text-xs font-body focus:outline-none focus:border-primary" value="${gNote || ''}" placeholder="Reason (optional)">
      </div></div>
    <div class="border-t border-surface-container-high pt-3 flex items-center justify-between">
      <span class="font-body font-semibold text-on-surface text-sm">${isParty ? "This guest's services" : 'Subtotal'}</span>
      <span id="group-subtotal" class="font-headline font-bold text-primary">$0.00</span></div>`;
  updateGroupTotal();
  document.getElementById('group-split-btn')?.classList.toggle('hidden', !isParty);   // Split only shown for a party
  // Load this tab's transaction note into the side notes panel (per active entry).
  const noteEl = document.getElementById('assign-txn-note'); if (noteEl) noteEl.value = entry.txnNote || '';
  _setAssignCustNote(entry.phone);   // + the customer's saved note (persistent, read-only)
}

// Today's-transaction note (the side panel) — saves to the active entry as you type.
export function saveAssignTxnNote() {
  const entry = q().find(e => String(e.id) === groupAssignEntries[activeGroupTab]);
  const el = document.getElementById('assign-txn-note');
  if (entry && el) entry.txnNote = el.value;
}

// ── NL1: per-guest notes in the A&P one-list ─────────────────────────────────────
// Each guest section carries its own Customer-note / Last-3-visits / This-visit-note box. Because the
// one-list rebuilds its whole innerHTML on nearly every interaction, notes are flushed BEFORE each
// rebuild (via _saveAssignOneList → _flushAssignGuestCustNotes) and captured in the save loop; a 600ms
// debounce covers a nav-force-hide that bypasses _saveAssignOneList.
// The note boxes live in the SEPARATE #ga-notes-row strip (a sibling of #group-assign-content), each
// tagged data-assign-entry. Scope the reads to the strip (not #group-assign-content, where the boxes no
// longer are) so the notes actually persist.
// Note touchpoints are mode-aware: OFF the boxes live in the side strip (#ga-notes-row, keyed by the
// box's own [data-assign-entry]); in CI-match they live in the Notes column inside #group-assign-modal,
// keyed by data-entry on the textarea itself. _apNoteBox returns the right one so OFF stays byte-identical.
function _apNoteBox(entryId, cls) {
  return _apParityActive
    ? document.querySelector(`#group-assign-modal .${cls}[data-entry="${entryId}"]`)
    : document.querySelector(`#ga-notes-row [data-assign-entry="${entryId}"] .${cls}`);
}
export function assignGuestVisitNoteInput(entryId) {
  const ta = _apNoteBox(entryId, 'ga-visitnote');
  const entry = q().find(e => String(e.id) === String(entryId));
  if (entry && ta) entry.txnNote = ta.value;   // local (persisted on the next queue.upsert at pay/save)
}
let _assignNoteTimer = null;
export function assignGuestCustNoteInput(entryId) {
  const ta = _apNoteBox(entryId, 'ga-custnote');
  if (ta) ta.dataset.touched = '1';
  clearTimeout(_assignNoteTimer);
  _assignNoteTimer = setTimeout(_flushAssignGuestCustNotes, 600);
}
// Persist every TOUCHED per-guest customer note to the synced phone-keyed store in ONE dispatch.
// GATE on `touched` only (never write an untouched box) so an Edit-Customer edit (person_edit) or a
// cross-device sync echo is never clobbered by a stale box. The strip box has no phone input, so key off
// the LIVE inline phone field in #group-assign-content (matched by entry id — a number changed inline keys
// correctly), falling back to the entry's stored phone only if that field is absent. Dispatches only when
// something actually changed (no write-amplification).
function _flushAssignGuestCustNotes() {
  clearTimeout(_assignNoteTimer); _assignNoteTimer = null;
  // OFF: every guest's note box is in #ga-notes-row. CI-match: only the ACTIVE guest's box is rendered
  // (switching active flushes the outgoing box first), keyed by data-entry on the textarea.
  const boxes = _apParityActive
    ? document.querySelectorAll('#group-assign-modal .ga-custnote')
    : document.querySelectorAll('#ga-notes-row .ga-custnote');
  if (!boxes.length) return;
  const notes = { ...(cfg().customer_notes || {}) };
  let changed = false;
  boxes.forEach(ta => {
    if (ta.dataset.touched !== '1') return;
    const id = _apParityActive ? ta.dataset.entry : ta.closest('[data-assign-entry]')?.dataset.assignEntry;
    // CI-match (b3 #6/#7): the live phone moved to the Notes-column banner (keyed by data-entry); OFF: still
    // the inline card field. Read the live typed value either way so the note keys to the phone on screen,
    // not the stale stored one; fall back to entry.phone if the field isn't rendered.
    const phoneEl = _apParityActive
      ? document.querySelector(`#ap-notescol-body .ga-phone[data-entry="${id}"]`)
      : document.querySelector(`#group-assign-content [data-assign-entry="${id}"] .ga-phone`);
    const rawPhone = phoneEl ? phoneEl.value : (q().find(e => String(e.id) === String(id))?.phone || '');
    const key = notePhoneKey(rawPhone || '');
    if (!key) return;
    const val = ta.value.trim();
    if (val === (notes[key] || '')) return;
    if (val) notes[key] = val; else delete notes[key];
    changed = true;
  });
  if (changed) dispatch('config.set', { key: 'customer_notes', value: notes });
}

// Load the editable "Customer note" field in the assign/price notes panel from the
// customer's saved (phone-keyed) note. No phone on file → disabled with a hint.
function _setAssignCustNote(phone) {
  const el = document.getElementById('assign-cust-note');
  if (!el) return;
  const key = notePhoneKey(phone);
  el.value = key ? (customerNote(phone) || '') : '';
  el.disabled = !key;
  el.placeholder = key ? 'Add allergies, preferences, anything that should follow this customer…'
                       : 'Add a phone number to save a customer note';
}
// Editable customer note in the assign/price panel — debounced save to the synced,
// phone-keyed config.customer_notes (the same store the check-in popup + Customers
// tab use), so an edit here follows the customer everywhere.
let _assignCustNoteTimer = null;
export function saveAssignCustNote() {
  clearTimeout(_assignCustNoteTimer);
  _assignCustNoteTimer = setTimeout(_persistAssignCustNote, 600);
}
function _persistAssignCustNote() {
  const entry = q().find(e => String(e.id) === groupAssignEntries[activeGroupTab]);
  const el = document.getElementById('assign-cust-note');
  if (!entry || !el) return;
  const key = notePhoneKey(entry.phone);
  if (!key) return;                                  // no phone → nothing to key the note by
  const val = el.value.trim();
  const notes = { ...(cfg().customer_notes || {}) };
  if (val) notes[key] = val; else delete notes[key];
  dispatch('config.set', { key: 'customer_notes', value: notes });
}

// ── Gift card sold on a service ticket (Phase 3 "B") — same liability-line model as Quick Sale.
export function assignToggleGcForm() {
  const f = document.getElementById('ga-gc-form'); if (!f) return;
  f.classList.toggle('hidden');
  if (!f.classList.contains('hidden')) setTimeout(() => document.getElementById('ga-gc-amount')?.focus(), 60);
}
export function assignAddGiftCard() {
  // One-list has no active tab — the gift-card form is a whole-party extra, so anchor new
  // cards on the first party member deterministically (tabbed mode keeps the active tab).
  const targetId = ASSIGN_ONELIST ? groupAssignEntries[0] : groupAssignEntries[activeGroupTab];
  const entry = q().find(e => String(e.id) === targetId); if (!entry) return;
  const amount = parseFloat(document.getElementById('ga-gc-amount')?.value) || 0;
  if (!(amount > 0)) { showToast('Enter the gift card amount.'); return; }
  entry.giftcardSales = [...(entry.giftcardSales || []), {
    amount,
    serial: (document.getElementById('ga-gc-serial')?.value || '').trim(),
    to:     (document.getElementById('ga-gc-to')?.value || '').trim(),
    phone:  (document.getElementById('ga-gc-phone')?.value || '').trim(),
    from:   (document.getElementById('ga-gc-from')?.value || '').trim(),
  }];
  saveCurrentGroupTabInputs();      // keep the other typed inputs
  renderGroupAssignContent();       // re-render: shows the new line + updated Party Total
}
export function assignRemoveGiftCard(idx) {
  const entry = q().find(e => String(e.id) === groupAssignEntries[activeGroupTab]); if (!entry) return;
  if (entry.giftcardSales && idx >= 0 && idx < entry.giftcardSales.length) { entry.giftcardSales.splice(idx, 1); saveCurrentGroupTabInputs(); renderGroupAssignContent(); }
}
// One-list: remove a card from a SPECIFIC party member's array (the rendered line carries
// its owner id + local index), so multi-member parties remove the right card.
export function assignRemoveGiftCardFor(entryId, idx) {
  const entry = q().find(e => String(e.id) === String(entryId)); if (!entry) return;
  if (entry.giftcardSales && idx >= 0 && idx < entry.giftcardSales.length) { entry.giftcardSales.splice(idx, 1); saveCurrentGroupTabInputs(); renderGroupAssignContent(); }
}

// ── B5 one-list renderer: catalog pane left, every guest's lines right ────────
function _assignSvcRowHtml(entry, sid, techOptions, stationOptions, allowRemove, apOn) {
  const s = svc(sid) || { id: sid, label: sid };
  const a = (entry.assignments || []).find(x => x.serviceId === sid) || {};
  const st = getAssignmentStatus(entry, a);
  const est = isAwaitingPrice(a) ? 'awaiting' : st;
  const sug = !a.techId ? (window.suggestTechsForEntry?.(entry)?.[sid] || null) : null;
  const statusBtnStyle = { waiting:'background:#f5c870;color:#3a2800', inservice:'background:#2a7a4f;color:#fff', complete:'background:#1a5c7a;color:#fff', awaiting:'background:#6b4fb0;color:#fff', paid:'background:#5b6166;color:#fff', done:'background:#5b6166;color:#fff' }[est] || 'background:#f5c870;color:#3a2800';
  const statusLabel = { waiting:'Waiting', inservice:'In Service', complete:'Done', awaiting:'Awaiting price', paid:'Paid', done:'Paid' }[est] || 'Waiting';
  const nextStatus = { waiting:'inservice', inservice:'complete', complete:'paid', awaiting:'paid', paid:'waiting', done:'waiting' }[est];
  const prevStatus = { inservice:'waiting', complete:'inservice', awaiting:'inservice' }[est];
  // apOn → the compact CI-match row: name LEFT, a right-anchored controls cluster (fixed-width status, a
  // suggestion chip to its left, a hold-to-remove ×), then Tech/Station/Cost/Comp on ONE line. All the
  // MONEY-critical hooks are byte-identical to the flag-OFF row below: data-service-id on the wrapper,
  // the hidden .assign-tech/.assign-station (via the bubble builders), .assign-cost, .assign-comp +
  // .assign-comp-reason, and the same status/suggestion handlers — only the layout moves.
  if (apOn) {
    const undo = prevStatus ? `<button onclick="revertServiceStatus('${entry.id}','${sid}','${prevStatus}')" title="Move status back (fix a mistake)" class="ap-svc-undo"><span class="material-symbols-outlined" style="font-size:15px">undo</span></button>` : '';
    const sugChip = sug ? `<button onclick="acceptAssignSuggestion('${sid}','${sug.techId}','${entry.id}')" title="Assign ${escAttrJs(sug.techName)}" class="ap-svc-sug">→ ${escHtml(sug.techName)} ✓</button>` : '';
    const rm = allowRemove ? `<button type="button" class="ap-svc-rm" title="Hold to remove this service" onmousedown="apHoldRemoveStart(event,'${entry.id}','${sid}',this)" onmouseup="apHoldRemoveCancel(this)" onmouseleave="apHoldRemoveCancel(this)" ontouchstart="apHoldRemoveStart(event,'${entry.id}','${sid}',this)" ontouchend="apHoldRemoveCancel(this)" ontouchmove="apHoldRemoveCancel(this)" ontouchcancel="apHoldRemoveCancel(this)"><span class="ap-rm-fill"></span><span class="material-symbols-outlined" style="font-size:15px">close</span></button>` : '';
    return `
    <div class="ap-svc" data-service-id="${sid}">
      <div class="ap-svc-head">
        <span class="ap-svc-nm">${s.label}</span>
        <div class="ap-svc-ctrls">
          ${sugChip}${undo}
          <button onclick="cycleServiceStatus('${entry.id}','${sid}','${nextStatus}')" class="ap-svc-status" style="${statusBtnStyle}">${statusLabel} ›</button>
          ${rm}
        </div>
      </div>
      <div class="ap-svc-grid">
        <div class="ap-svc-cell">${_apTechBubbleHtml(entry, sid, a)}</div>
        <div class="ap-svc-cell">${_apStationBubbleHtml(entry, sid, a)}</div>
        <div class="ap-svc-cell">
          <input type="text" inputmode="none" placeholder="${s.baseCost != null ? Number(s.baseCost).toFixed(2) : '0.00'}" value="${a.cost != null && a.cost !== 0 ? a.cost : ''}"
            class="assign-cost ap-svc-cost" onfocus="openNumpad(this,'Cost — ${escAttrJs(s.label)}')" onclick="openNumpad(this,'Cost — ${escAttrJs(s.label)}')" oninput="updateGroupTotal()"></div>
        <label class="ap-svc-comp" title="Comp / No charge">
          <input type="checkbox" class="assign-comp" ${a.comped ? 'checked' : ''} onchange="toggleCompRow(this)">Comp</label>
      </div>
      <select class="assign-comp-reason ap-svc-compreason${a.comped ? '' : ' hidden'}" onchange="updateGroupTotal()">
        <option value="Comp"${a.compReason === 'Comp' ? ' selected' : ''}>Comp</option>
        <option value="Fix"${a.compReason === 'Fix' ? ' selected' : ''}>Fix / Redo</option>
      </select>
    </div>`;
  }
  return `
    <div class="bg-surface-container-low rounded-xl p-3.5 border border-surface-container-high mb-2.5" data-service-id="${sid}">
      <div class="flex items-center justify-between mb-2.5">
        <div class="font-headline font-semibold text-on-surface flex items-center gap-2 flex-wrap">${s.label}${sug ? `<button onclick="acceptAssignSuggestion('${sid}','${sug.techId}','${entry.id}')" title="Assign ${sug.techName}" class="text-[10px] px-2 py-0.5 rounded-full font-body font-semibold hover:opacity-80" style="background:#1a525218;color:#1a5252">→ ${sug.techName} ✓</button>` : ''}</div>
        <div class="flex items-center gap-1.5 flex-shrink-0">
          ${prevStatus ? `<button onclick="revertServiceStatus('${entry.id}','${sid}','${prevStatus}')" title="Move status back (fix a mistake)" class="w-7 h-7 rounded-full font-body font-semibold transition-all hover:opacity-80 flex items-center justify-center" style="background:#f3f4f6;color:#6b7280"><span class="material-symbols-outlined" style="font-size:16px">undo</span></button>` : ''}
          <button onclick="cycleServiceStatus('${entry.id}','${sid}','${nextStatus}')" class="text-[11px] px-3 py-1 rounded-full font-body font-semibold transition-all hover:opacity-80" style="${statusBtnStyle}">${statusLabel} ›</button>
          ${allowRemove ? `<button onclick="removeServiceFromGuest('${entry.id}','${sid}')" title="Remove this service" class="w-7 h-7 rounded-full flex items-center justify-center text-outline-variant hover:text-error hover:bg-error/10 transition-colors"><span class="material-symbols-outlined" style="font-size:15px">close</span></button>` : ''}
        </div>
      </div>
      <div class="grid grid-cols-3 gap-3">
        <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-1">Technician</label>
          ${apOn ? _apTechBubbleHtml(entry, sid, a) : `<select class="assign-tech w-full bg-surface-container border border-surface-container-high rounded-lg px-3 py-2 text-sm font-body text-on-surface focus:outline-none focus:border-primary" onchange="updateGroupTotal()"><option value="">— Unassigned —</option>${techOptions(a.techId)}</select>`}</div>
        <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-1">Station</label>
          ${apOn ? _apStationBubbleHtml(entry, sid, a) : `<select class="assign-station w-full bg-surface-container border border-surface-container-high rounded-lg px-3 py-2 text-sm font-body text-on-surface focus:outline-none focus:border-primary"><option value="">— None —</option>${stationOptions(a.station || entry.station)}</select>`}</div>
        <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-1">Cost ($)</label>
          <input type="text" inputmode="none" placeholder="${s.baseCost != null ? Number(s.baseCost).toFixed(2) : '0.00'}" value="${a.cost != null && a.cost !== 0 ? a.cost : ''}"
            class="assign-cost w-full bg-surface-container border border-surface-container-high rounded-lg px-3 py-2 text-sm font-body text-on-surface focus:outline-none focus:border-primary cursor-pointer"
            onfocus="openNumpad(this,'Cost — ${escAttrJs(s.label)}')" onclick="openNumpad(this,'Cost — ${escAttrJs(s.label)}')" oninput="updateGroupTotal()"></div>
      </div>
      <div class="flex items-center gap-2 mt-2">
        <label class="flex items-center gap-1.5 text-[11px] font-body text-on-surface-variant cursor-pointer select-none">
          <input type="checkbox" class="assign-comp" ${a.comped ? 'checked' : ''} onchange="toggleCompRow(this)" style="accent-color:#1a5252;width:15px;height:15px;flex-shrink:0"> Comp / No charge
        </label>
        <select class="assign-comp-reason bg-surface-container border border-surface-container-high rounded-lg px-2 py-1 text-[11px] font-body text-on-surface focus:outline-none focus:border-primary${a.comped ? '' : ' hidden'}" onchange="updateGroupTotal()">
          <option value="Comp"${a.compReason === 'Comp' ? ' selected' : ''}>Comp</option>
          <option value="Fix"${a.compReason === 'Fix' ? ' selected' : ''}>Fix / Redo</option>
        </select>
      </div>
    </div>`;
}

function _renderAssignOneList() {
  const party = groupAssignEntries.map(id => q().find(e => String(e.id) === id)).filter(Boolean);
  if (!party.length) return;
  if (_apParityActive) return _renderAssignCiMatch();   // flag-ON → full check-in-match 4-column shell
  const content = document.getElementById('group-assign-content');
  const isParty = party.length > 1;
  // NOTE: the line above early-returns when parity is on, so apOn is ALWAYS false below — this is the
  // flag-OFF renderer only. The apOn branches here are vestigial (the old v6.45 in-modal picker, now
  // superseded by _renderAssignCiMatch); don't edit them expecting to change the flag-ON look.
  const apOn = _apParityActive;
  // Widen the shell for the two panes (the tabbed layout's max-w-2xl is too narrow); the parity picker
  // adds a leftmost Technicians column, so it needs a touch more room.
  const shell = content.closest('.max-w-2xl'); if (shell) shell.style.maxWidth = apOn ? '66rem' : '58rem';
  // Whole-ticket extras gathered across the party (same consolidation as the tabbed layout).
  const gItems = new Map(); let gDiscount = 0, gNote = '', gcCount = 0;
  party.forEach(e => {
    (e.items || []).forEach(it => { const c = gItems.get(it.itemId); if (c) c.qty += (it.qty || 0); else gItems.set(it.itemId, { qty: it.qty || 0, price: it.price || 0 }); });
    gDiscount += e.discount || 0;
    if (!gNote && e.discountNote) gNote = e.discountNote;
    gcCount += (e.giftcardSales || []).length;
  });
  const checkedIn = activeStaff().filter(s => cfg().turns_order.includes(s.id)).sort(byName);
  const techOptions = sel => {
    let opts = checkedIn;
    if (sel && !checkedIn.some(s => s.id === sel)) { const assigned = staffById(sel); if (assigned) opts = [...checkedIn, assigned]; }
    return opts.length > 0
      ? opts.map(st => `<option value="${st.id}" ${sel === st.id ? 'selected' : ''}>${st.name}${cfg().inactive_staff.includes(st.id) ? ' (inactive)' : ''}${staffOnBreakNow(cfg().breaks, cfg().break_rules, st.id) ? ' · On Break' : ''}</option>`).join('')
      : `<option value="" disabled>No techs checked in — add in Turns tab</option>`;
  };
  const stationOptions = sel => stationDefs().map(s => `<option value="${s.id}" ${sel === s.id ? 'selected' : ''}>${s.label || s.id}</option>`).join('');

  const catalog = cfg().services.filter(s => isServiceVisibleOnDash(s.id)).map(s =>
    `<button type="button" onclick="assignCatalogTap('${s.id}')" class="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-surface-container-high bg-surface-container-lowest hover:border-primary hover:bg-primary/5 transition-colors text-left mb-1.5">
      <span class="text-sm font-body font-semibold text-on-surface">${s.label}</span>
      <span class="text-xs font-headline font-bold text-outline">${s.baseCost != null ? '$' + Number(s.baseCost).toFixed(0) : ''}</span></button>`).join('');

  const recs = buildCombinedRecords();   // NL1: computed ONCE, threaded to every guest's history box
  const _seenNoteKeys = new Set();        // NL1: dedupe same-phone party members to a read-only shared note
  const guestSections = party.map(e => {
    const color = e.groupColor || '#1a5252';
    const nm = (e.name || '').trim().split(/\s+/), first = nm[0] || '', last = nm.slice(1).join(' ') || '';
    const rows = e.services.map(sid => _assignSvcRowHtml(e, sid, techOptions, stationOptions, e.services.length > 1, apOn)).join('')
      || `<div class="text-xs font-body text-on-surface-variant py-2 px-1 opacity-70">No services — tap one in the catalog.</div>`;
    return `<div data-assign-entry="${e.id}" class="mb-4">
      <div class="flex items-center gap-2 mb-2 flex-wrap">
        <span class="w-3 h-3 rounded-full flex-shrink-0" style="background:${color}"></span>
        <input type="text" value="${first.replace(/"/g,'&quot;')}" oninput="autoCapitalize(this)" placeholder="First"
          class="ga-first font-headline font-bold text-on-surface bg-transparent border-b border-surface-container-high focus:border-primary outline-none px-1 py-0.5 w-24 flex-shrink-0">
        <input type="text" value="${last.replace(/"/g,'&quot;')}" oninput="autoCapitalize(this)" placeholder="Last"
          class="ga-last font-headline font-semibold text-on-surface bg-transparent border-b border-surface-container-high focus:border-primary outline-none px-1 py-0.5 w-24 flex-shrink-0">
        <input type="tel" value="${(e.phone||'').replace(/"/g,'&quot;')}" onfocus="openPhoneNumpad(this)" placeholder="Phone"
          class="ga-phone text-sm font-body text-on-surface-variant bg-transparent border-b border-surface-container-high focus:border-primary outline-none px-1 py-0.5 w-36 flex-shrink-0">
        <button onclick="openCustomerFromAssign('${e.id}')" title="Edit customer" class="w-7 h-7 rounded-full hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant transition-colors flex-shrink-0"><span class="material-symbols-outlined" style="font-size:16px">person_edit</span></button>
        ${preferredTechBadgeHtml(e.phone, { fontSize: 11 })}
        ${isParty ? `<span class="ml-auto text-sm font-headline font-bold text-primary flex-shrink-0" id="ga-sub-${e.id}">$0.00</span>` : ''}
      </div>
      ${rows}
    </div>`;
  }).join('');
  // Notes + history live in the SEPARATE side strip (#ga-notes-row), one column per guest — NOT inline
  // per guest (that stacked tall boxes and left big vertical gaps). Built after content, below.
  const notesColumns = party.map(e => _assignGuestNotesHtml(e, recs, _seenNoteKeys, apOn)).join('');
  const techCol = apOn ? _apTechColumnHtml() : '';   // leftmost turn-board Technicians column (parity)

  const itemRows = cfg().items.map(item => {
    const existing = gItems.get(item.id) || {};
    return `<div class="bg-surface-container-low rounded-xl p-3.5 border border-surface-container-high mb-2.5" data-item-id="${item.id}">
        <div class="flex items-center justify-between">
          <div class="font-headline font-semibold text-on-surface text-sm">${item.label}<span class="ml-2 text-[10px] font-body text-outline-variant uppercase tracking-widest">Retail Item</span></div>
          <div class="flex items-center gap-2">
            <label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest">Qty</label>
            <div class="flex items-center rounded-lg border border-surface-container-high overflow-hidden bg-surface-container">
              <button type="button" onclick="stepItemQty(this,-1)" aria-label="Decrease quantity" class="px-2.5 py-1.5 text-on-surface-variant font-headline font-bold text-base leading-none active:bg-surface-container-high">−</button>
              <input type="text" inputmode="none" readonly value="${existing.qty || 0}" class="item-qty w-8 bg-transparent border-0 px-0 py-1.5 text-sm font-body text-center focus:outline-none pointer-events-none">
              <button type="button" onclick="stepItemQty(this,1)" aria-label="Increase quantity" class="px-2.5 py-1.5 text-on-surface-variant font-headline font-bold text-base leading-none active:bg-surface-container-high">＋</button>
            </div>
            <label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest">$</label>
            <input type="text" inputmode="none" value="${existing.price != null && existing.price !== 0 ? existing.price : ''}" placeholder="${item.price || '0.00'}" class="item-price w-16 bg-surface-container border border-surface-container-high rounded-lg px-2 py-1.5 text-sm font-body focus:outline-none focus:border-primary text-right cursor-pointer" onfocus="openNumpad(this,'${escAttrJs(item.label)}')" onclick="openNumpad(this,'${escAttrJs(item.label)}')" oninput="updateGroupTotal()">
          </div></div></div>`;
  }).join('');

  // Each gift-card line carries its OWNING entry id + that entry's local index, so the ✕
  // removes the right card on a party where cards sit on more than one member (a flat
  // party-wide index would address the wrong guest's array).
  const anyGc = party.flatMap(e => (e.giftcardSales || []).map((g, gi) => ({ g, ownerId: e.id, gi })));
  const extrasOpen = gDiscount > 0 || gcCount > 0 || [...gItems.values()].some(i => (i.qty || 0) > 0);
  const extrasSummary = [
    [...gItems.values()].reduce((s,i)=>s+(i.qty||0),0) ? `${[...gItems.values()].reduce((s,i)=>s+(i.qty||0),0)} item(s)` : '',
    gcCount ? `${gcCount} gift card(s)` : '',
    gDiscount > 0 ? `$${gDiscount.toFixed(2)} off` : '',
  ].filter(Boolean).join(' · ');

  content.innerHTML = `
    <div class="flex gap-4 items-start">
      ${techCol}
      <div class="w-44 flex-shrink-0" style="position:sticky;top:0">
        <div class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest mb-2">Services</div>
        <div style="max-height:56vh;overflow-y:auto" class="no-scroll pr-0.5">${catalog}</div>
      </div>
      <div class="flex-1 min-w-0">
        ${guestSections}
        <div class="border-t border-surface-container-high pt-2.5">
          <button type="button" onclick="assignToggleExtras()" class="flex items-center gap-1.5 text-sm font-body font-semibold text-primary hover:underline">
            <span class="material-symbols-outlined" style="font-size:18px" id="ga-extras-chev">${extrasOpen ? 'expand_more' : 'chevron_right'}</span>
            Items, gift cards &amp; discount${extrasSummary ? ` <span class="text-xs font-normal text-on-surface-variant">— ${extrasSummary}</span>` : ''}
          </button>
          <div id="ga-extras" class="${extrasOpen ? '' : 'hidden'} mt-2">
            ${isParty ? `<div class="-mt-1 mb-2 flex items-center gap-1.5 text-[11px] font-body text-on-surface-variant"><span class="material-symbols-outlined" style="font-size:14px">receipt_long</span>These apply to the <strong>whole party</strong> (entered once). The service fee is added at checkout.</div>` : ''}
            ${itemRows}
            <div class="pt-1 mb-2">
              <button type="button" onclick="assignToggleGcForm()" class="flex items-center gap-1.5 text-sm font-body font-semibold text-primary hover:underline"><span class="material-symbols-outlined" style="font-size:18px">card_giftcard</span> + Gift Card</button>
              <div id="ga-gc-form" class="hidden mt-2 p-3 rounded-xl border border-primary/40 bg-primary/5 space-y-2">
                <div class="grid grid-cols-2 gap-2">
                  <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">Amount</label><input id="ga-gc-amount" type="text" inputmode="decimal" onfocus="openNumpad(this,'Gift card amount')" placeholder="0.00" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-headline focus:border-primary outline-none"></div>
                  <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">Serial <span class="normal-case tracking-normal text-on-surface-variant">(optional)</span></label><input id="ga-gc-serial" type="text" placeholder="#00000000" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-headline focus:border-primary outline-none"></div>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">To (recipient)</label><input id="ga-gc-to" type="text" oninput="autoCapitalize(this)" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-body focus:border-primary outline-none"></div>
                  <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">Recipient phone</label><input id="ga-gc-phone" type="tel" placeholder="(000) 000-0000" oninput="formatPhone(this)" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-body focus:border-primary outline-none"></div>
                </div>
                <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">From <span class="normal-case tracking-normal text-on-surface-variant">(note)</span></label><input id="ga-gc-from" type="text" oninput="autoCapitalize(this)" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-body focus:border-primary outline-none"></div>
                <button type="button" onclick="assignAddGiftCard()" class="w-full py-2 rounded-lg bg-primary text-on-primary font-body font-bold text-sm hover:bg-primary-dim transition-colors">Add gift card to ticket</button>
              </div>
              ${anyGc.map(({ g, ownerId, gi }) => `<div class="flex items-center gap-2 py-1.5 mt-1 border-t border-surface-container first:border-t-0"><span class="material-symbols-outlined text-primary flex-shrink-0" style="font-size:18px">card_giftcard</span><span class="flex-1 min-w-0 truncate font-body text-on-surface text-sm">Gift Card${g.serial ? ' #' + escHtml(g.serial) : ''}${g.to ? ' → ' + escHtml(g.to) : ''}</span><button type="button" onclick="assignRemoveGiftCardFor('${escAttrJs(String(ownerId))}',${gi})" class="text-on-surface-variant hover:text-error flex-shrink-0"><span class="material-symbols-outlined" style="font-size:16px">close</span></button><span class="font-headline font-bold text-primary text-sm flex-shrink-0">$${(+g.amount).toFixed(2)}</span></div>`).join('')}
            </div>
            <div class="pt-1"><div class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest mb-2">Discount</div>
              <div class="bg-surface-container-low rounded-xl p-3 border border-surface-container-high">
                <div class="flex items-center gap-2 mb-2">
                  <select class="discount-type-select bg-surface-container border border-surface-container-high rounded-lg px-2 py-1.5 text-xs font-body focus:outline-none focus:border-primary" onchange="updateGroupTotal()"><option value="flat">$ Off</option><option value="percent">% Off</option></select>
                  <input type="text" inputmode="none" class="discount-input flex-1 bg-surface-container border border-surface-container-high rounded-lg px-3 py-1.5 text-sm font-body text-right focus:outline-none focus:border-primary cursor-pointer" value="${gDiscount && gDiscount > 0 ? gDiscount : ''}" placeholder="0" onfocus="openDiscountNumpad(this)" onclick="openDiscountNumpad(this)" oninput="updateGroupTotal()">
                </div>
                <input type="text" maxlength="60" class="discount-note-input w-full bg-surface-container border border-surface-container-high rounded-lg px-3 py-1.5 text-xs font-body focus:outline-none focus:border-primary" value="${(gNote || '').replace(/"/g,'&quot;')}" placeholder="Reason (optional)">
              </div></div>
          </div>
        </div>
      </div>
    </div>`;
  updateGroupTotal();
  document.getElementById('group-split-btn')?.classList.toggle('hidden', !isParty);
  // Notes + history side strip beside the card: one column per guest (mirrors the check-in strip),
  // so a multi-customer ticket doesn't grow tall with inline note boxes.
  const notesRow = document.getElementById('ga-notes-row');
  const notesPanel = document.getElementById('assign-notes-panel');
  if (notesRow) notesRow.innerHTML = notesColumns;
  if (notesPanel) notesPanel.style.removeProperty('display');
  _wireAssignStripResize();
  _syncAssignNotesStrip();
}

export function assignToggleExtras() {
  const x = document.getElementById('ga-extras'), chev = document.getElementById('ga-extras-chev');
  if (!x) return;
  x.classList.toggle('hidden');
  if (chev) chev.textContent = x.classList.contains('hidden') ? 'chevron_right' : 'expand_more';
}

// ── A&P full check-in match (CI-match, flag-gated) ─────────────────────────────
// Flag-ON renders the modal as the check-in workbench's 4-column glass shell: Technicians · Services ·
// Guests · Notes. Shared columns use the pickers-shared leaf builders so A&P ↔ check-in can't drift; the
// MONEY-critical per-service row is _assignSvcRowHtml AS-IS (its hidden .assign-tech/.assign-station +
// .assign-cost/.assign-comp are the save-path spine — untouched). An active guest (_apActive) drives the
// Services ✓ and the Notes column; guest cards stay EXPANDED (all pricing visible), and only a card
// header click switches active. This whole path is behind _apParityActive; flag-OFF never reaches it.
let _apSvcFilter = '';

// Services column: catalog rows (shared svcCatalogRowHtml), ✓ reflects the ACTIVE guest, price a static
// label (A&P has no price-details popup). The list lives in its own #ga-svclist so a filter keystroke
// re-renders only the list (keeps search focus + any typed costs in the guest cards).
function _apCiCatalogListHtml(active) {
  const f = (_apSvcFilter || '').trim().toLowerCase();
  const list = cfg().services.filter(s => isServiceVisibleOnDash(s.id))
    .filter(s => !f || (s.label || '').toLowerCase().includes(f) || (s.abbr || '').toLowerCase().includes(f));
  if (!list.length) return `<div class="cwb-nosvc">No matching services.</div>`;
  const has = active ? new Set(active.services) : new Set();
  return list.map(s => svcCatalogRowHtml({
    on: has.has(s.id),
    bonus: !!window.isAlwaysBonusService?.(s.id),   // star EVERY configured bonus service (matches check-in's renderSvcs), not just wax
    name: s.label || s.id,
    priceLabel: s.baseCost != null ? '$' + Number(s.baseCost).toFixed(2) : '—',
    onToggle: `assignCatalogTap('${escAttrJs(s.id)}')`,
    onPrice: `cwbOpenPrice('${escAttrJs(s.id)}')`,   // #8 — tap the price for the shared service-details popup, exactly like check-in
  })).join('');
}
function _apCiCatalogColHtml(active) {
  return `<div class="cwb-col">${colHeadHtml('Services')}`
    + svcSearchHtml({ id: 'ga-svcsearch', oninput: 'refreshOpenAssignCatalog(this.value)', value: _apSvcFilter })
    + `<div class="cwb-colbody"><div id="ga-svclist">${_apCiCatalogListHtml(active)}</div></div></div>`;
}
// Isolated catalog re-render (filter change or active-guest ✓ update) — never triggers a full modal rebuild.
export function refreshOpenAssignCatalog(filter) {
  if (filter !== undefined) _apSvcFilter = filter;
  const list = document.getElementById('ga-svclist'); if (!list) return;
  const active = q().find(e => String(e.id) === String(_apActive));
  list.innerHTML = _apCiCatalogListHtml(active);
}

// One guest card: a stripped header (badge + name + a fixed "N svcs" count + per-guest subtotal — no
// Active pill, no edit-person button), then just the money-critical compact service rows (_assignSvcRowHtml
// AS-IS). The editable First/Last/Phone moved to the Notes-column owner banner (owner b3 #6/#7), captured by
// _apFlushBannerContact. The card carries .ga-guest-card so updateGroupTotal/_saveAssignOneList can scope
// guest iteration to it (the Notes-column boxes also carry data-* but are NOT .ga-guest-card).
function _apCiGuestCardHtml(e, isParty) {
  const active = String(e.id) === String(_apActive);
  const gi = groupAssignEntries.indexOf(String(e.id));
  const n = e.services.length;
  // Header meta: a FIXED-position service count (never shifts as the subtotal grows — owner note #1) +
  // the per-guest subtotal in its own right-anchored slot. No ACTIVE badge, no edit-person button
  // (owner note #6 — the active guest reads from the brown card border). The whole card switches active
  // (note #2), so the header gets NO onclick of its own and renders no Active pill.
  const meta = `<span class="ap-ci-ghead-count">${n} svc${n === 1 ? '' : 's'}</span><span class="ap-ci-ghead-sub" id="ga-sub-${e.id}">$0.00</span>`;
  const head = guestCardHeadHtml({ badge: `GUEST ${gi >= 0 ? gi + 1 : 1}`, name: (e.name || '').trim() || 'Guest', active: false, extraHtml: meta, onclick: '' });
  // apOn=true → _assignSvcRowHtml renders the Tech/Station BUBBLES (hidden .assign-tech/.assign-station),
  // so the <select> option builders are not used here — pass null, don't compute them.
  const rows = e.services.map(sid => _assignSvcRowHtml(e, sid, null, null, e.services.length > 1, true)).join('')
    || `<div class="ap-ci-nosvc">No services — tap one in the Services column.</div>`;
  // onclick switches active from ANYWHERE on the card (note #2); onfocusin still covers the case where a
  // field gains focus without a bubbling click (e.g. tab/numpad), so the Services ✓, the Notes column, and
  // a catalog add always follow the guest being edited. apSetActive is idempotent (no-op if already active).
  return `<div class="cwb-gcard ga-guest-card${active ? ' active' : ''}" data-assign-entry="${e.id}" onclick="apSetActive('${escAttrJs(String(e.id))}')" onfocusin="apSetActive('${escAttrJs(String(e.id))}')">
    ${head}
    <div class="ap-ci-gbody">
      <div class="ap-ci-seclbl">Services</div>
      ${rows}
    </div>
  </div>`;
}

// Notes column (active guest only) — owner banner + guest-switch pills + editable Hand/Pedi + customer
// note + last-3-visits + visit note. The .ga-custnote/.ga-visitnote carry data-entry="id" so the
// (mode-aware) note touchpoints resolve them inside the modal instead of #ga-notes-row.
function _apCiNotesColHtml(party, active, recs) {
  const isParty = party.length > 1;
  const idx = party.findIndex(e => String(e.id) === String(active.id));
  const pills = isParty ? party.map(e => notesPillHtml({ name: (e.name || 'Guest').trim().split(/\s+/)[0] || 'Guest', on: String(e.id) === String(active.id), onclick: `apSetActive('${escAttrJs(String(e.id))}')` })).join('') : '';
  // b3 #6/#7 — the owner banner now holds the EDITABLE First/Last/Phone for the active guest (moved out of the
  // guest card). Same .ga-first/.ga-last/.ga-phone classes + data-entry; captured by _apFlushBannerContact
  // before every active-switch re-render and on Save (the banner re-renders on switch, so a naive move would
  // drop a half-typed edit). This is a dedicated A&P banner — the shared ownerBannerHtml (check-in, read-only)
  // is untouched.
  const anm = (active.name || '').trim().split(/\s+/), af = anm[0] || '', al = anm.slice(1).join(' ') || '';
  const q2 = s => (s || '').replace(/"/g, '&quot;');
  const banner = `<div class="cwb-ownerban ap-ci-ownerban"><div class="ob-g">GUEST ${idx + 1}</div>`
    + `<div class="ap-ci-ownfields">`
    + `<div class="cwb-fld"><label>First</label><input type="text" class="ga-first" data-entry="${active.id}" value="${q2(af)}" oninput="autoCapitalize(this)" placeholder="First"></div>`
    + `<div class="cwb-fld"><label>Last</label><input type="text" class="ga-last" data-entry="${active.id}" value="${q2(al)}" oninput="autoCapitalize(this)" placeholder="Last"></div>`
    + `<div class="cwb-fld"><label>Phone</label><input type="tel" class="ga-phone" data-entry="${active.id}" value="${q2(active.phone)}" onfocus="openPhoneNumpad(this)" placeholder="Phone"></div>`
    + `</div>`
    + (isParty ? `<div class="cwb-pills">${pills}</div>` : '')
    + `</div>`;
  const pk = notePhoneKey(active.phone);
  const primaryIdx = pk ? party.findIndex(e => notePhoneKey(e.phone) === pk) : idx;
  const dupe = !!pk && primaryIdx !== idx;   // a 2nd same-phone party guest → read-only (edit on the primary)
  const roles = preferredRolesFor(active.phone);
  let prefBlock;
  if (!pk) prefBlock = `<div class="ap-ci-shared">Add a phone to save a preference</div>`;
  else if (dupe) prefBlock = `<div class="ap-ci-shared">Preferences shared with the primary guest</div>`;
  else prefBlock = `<div style="display:flex;gap:8px">`
    + prefRoleHtml({ label: 'Hand', optionsHtml: _prefTechOptions(roles.hand || ''), onchange: `apSetPrefRole('${escAttrJs(String(active.id))}','hand',this.value)` })
    + prefRoleHtml({ label: 'Pedi', optionsHtml: _prefTechOptions(roles.pedi || ''), onchange: `apSetPrefRole('${escAttrJs(String(active.id))}','pedi',this.value)` })
    + `</div>`;
  const note = customerNote(active.phone);
  let custBox;
  if (!pk) custBox = `<textarea class="cwb-narea cwb-narea--cust" disabled placeholder="Add a phone number to save a customer note"></textarea>`;
  else if (dupe) custBox = `<div class="ap-ci-shared" style="flex:1 1 auto;min-height:90px">${note ? escHtml(note) : 'Shared with the primary guest'}</div>`;
  else custBox = `<textarea class="ga-custnote cwb-narea cwb-narea--cust" data-entry="${active.id}" oninput="assignGuestCustNoteInput('${escAttrJs(String(active.id))}')" placeholder="Allergies, preferences…">${escHtml(note)}</textarea>`;
  return `<div class="ap-ci-notescol">
    ${banner}
    <div class="ap-ci-nlbl">Preferred techs</div>
    ${prefBlock}
    <div class="ap-ci-nlbl">Customer note</div>
    ${custBox}
    <div class="ap-ci-nlbl">Last 3 visits</div>
    <div class="cwb-hist">${_manualHistoryHtml(active.phone, (active.name || '').trim(), recs)}</div>
    <div class="ap-ci-nlbl">Note for this visit</div>
    <textarea class="ga-visitnote cwb-narea cwb-narea--visit" data-entry="${active.id}" oninput="assignGuestVisitNoteInput('${escAttrJs(String(active.id))}')" placeholder="e.g., design on ring fingers…">${escHtml(active.txnNote || '')}</textarea>
  </div>`;
}
// Isolated Notes-column re-render on active-guest switch (after flushing the outgoing note).
function refreshOpenAssignNotesCol() {
  const col = document.getElementById('ap-notescol-body'); if (!col) return;
  const party = groupAssignEntries.map(id => q().find(e => String(e.id) === id)).filter(Boolean);
  const active = party.find(e => String(e.id) === String(_apActive)); if (!active) return;
  col.innerHTML = _apCiNotesColHtml(party, active, buildCombinedRecords());
}
// Set the active guest: flush the outgoing guest's half-typed note FIRST (the custnote save is debounced),
// then re-render the Notes column + the Services ✓ + the card active-highlights in place (no full rebuild,
// so a half-typed cost on any card survives).
export function apSetActive(entryId) {
  const id = String(entryId);
  if (id === String(_apActive)) return;
  saveCurrentGroupTabInputs();        // commits inputs + flushes the debounced customer note
  _apActive = id;
  refreshOpenAssignNotesCol();
  refreshOpenAssignCatalog();
  document.querySelectorAll('#group-assign-content .ga-guest-card').forEach(card => {
    card.classList.toggle('active', card.dataset.assignEntry === id);   // active reads from the brown border only (no Active pill)
    // b3 #6/#7 — a banner name edit just flushed into the entry; reflect it in this card's header without a
    // full card rebuild (textContent is injection-safe and keeps any half-typed cost inputs on the card).
    const ce = q().find(x => String(x.id) === card.dataset.assignEntry), nmEl = card.querySelector('.cwb-gname');
    if (ce && nmEl) nmEl.textContent = (ce.name || '').trim() || 'Guest';
  });
}
// Editable preferred Hand/Pedi: stamp the touched role onto the entry (tri-state — only touched roles get
// a key) and mark it for the customer-directory sync on Save. ensureCustomerInStore reads live `existing`
// at dispatch, so writing at Save is stale-safe; an untouched blank select never writes (so it can't clear
// a saved pref). Notes-only — no money/assignment effect.
export function apSetPrefRole(entryId, role, v) {
  const entry = q().find(e => String(e.id) === String(entryId)); if (!entry) return;
  if (role === 'hand') entry.preferredHandTechId = v || null;
  else entry.preferredPediTechId = v || null;
  _apPrefEditedIds.add(String(entry.id));
}

// Whole-party extras (Items · gift cards · discount) for CI-match — SAME markup + handlers as the
// one-list renderer's extras (UI only; ticketTotal/updateGroupTotal unchanged). Kept as its own builder
// rather than refactoring the OFF renderer, so flag-OFF stays byte-identical.
function _apCiExtrasHtml(party, gItems, gDiscount, gNote, gcCount, isParty) {
  const extrasOpen = gDiscount > 0 || gcCount > 0 || [...gItems.values()].some(i => (i.qty || 0) > 0);
  const extrasSummary = [
    [...gItems.values()].reduce((s, i) => s + (i.qty || 0), 0) ? `${[...gItems.values()].reduce((s, i) => s + (i.qty || 0), 0)} item(s)` : '',
    gcCount ? `${gcCount} gift card(s)` : '',
    gDiscount > 0 ? `$${gDiscount.toFixed(2)} off` : '',
  ].filter(Boolean).join(' · ');
  const itemRows = cfg().items.map(item => {
    const existing = gItems.get(item.id) || {};
    return `<div class="bg-surface-container-low rounded-xl p-3.5 border border-surface-container-high mb-2.5" data-item-id="${item.id}">
        <div class="flex items-center justify-between">
          <div class="font-headline font-semibold text-on-surface text-sm">${item.label}<span class="ml-2 text-[10px] font-body text-outline-variant uppercase tracking-widest">Retail Item</span></div>
          <div class="flex items-center gap-2">
            <label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest">Qty</label>
            <div class="flex items-center rounded-lg border border-surface-container-high overflow-hidden bg-surface-container">
              <button type="button" onclick="stepItemQty(this,-1)" aria-label="Decrease quantity" class="px-2.5 py-1.5 text-on-surface-variant font-headline font-bold text-base leading-none active:bg-surface-container-high">−</button>
              <input type="text" inputmode="none" readonly value="${existing.qty || 0}" class="item-qty w-8 bg-transparent border-0 px-0 py-1.5 text-sm font-body text-center focus:outline-none pointer-events-none">
              <button type="button" onclick="stepItemQty(this,1)" aria-label="Increase quantity" class="px-2.5 py-1.5 text-on-surface-variant font-headline font-bold text-base leading-none active:bg-surface-container-high">＋</button>
            </div>
            <label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest">$</label>
            <input type="text" inputmode="none" value="${existing.price != null && existing.price !== 0 ? existing.price : ''}" placeholder="${item.price || '0.00'}" class="item-price w-16 bg-surface-container border border-surface-container-high rounded-lg px-2 py-1.5 text-sm font-body focus:outline-none focus:border-primary text-right cursor-pointer" onfocus="openNumpad(this,'${escAttrJs(item.label)}')" onclick="openNumpad(this,'${escAttrJs(item.label)}')" oninput="updateGroupTotal()">
          </div></div></div>`;
  }).join('');
  const anyGc = party.flatMap(e => (e.giftcardSales || []).map((g, gi) => ({ g, ownerId: e.id, gi })));
  return `<div class="border-t border-surface-container-high pt-2.5 mt-1">
      <button type="button" onclick="assignToggleExtras()" class="flex items-center gap-1.5 text-sm font-body font-semibold text-primary hover:underline">
        <span class="material-symbols-outlined" style="font-size:18px" id="ga-extras-chev">${extrasOpen ? 'expand_more' : 'chevron_right'}</span>
        Items, gift cards &amp; discount${extrasSummary ? ` <span class="text-xs font-normal text-on-surface-variant">— ${extrasSummary}</span>` : ''}
      </button>
      <div id="ga-extras" class="${extrasOpen ? '' : 'hidden'} mt-2">
        ${isParty ? `<div class="-mt-1 mb-2 flex items-center gap-1.5 text-[11px] font-body text-on-surface-variant"><span class="material-symbols-outlined" style="font-size:14px">receipt_long</span>These apply to the <strong>whole party</strong> (entered once). The service fee is added at checkout.</div>` : ''}
        ${itemRows}
        <div class="pt-1 mb-2">
          <button type="button" onclick="assignToggleGcForm()" class="flex items-center gap-1.5 text-sm font-body font-semibold text-primary hover:underline"><span class="material-symbols-outlined" style="font-size:18px">card_giftcard</span> + Gift Card</button>
          <div id="ga-gc-form" class="hidden mt-2 p-3 rounded-xl border border-primary/40 bg-primary/5 space-y-2">
            <div class="grid grid-cols-2 gap-2">
              <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">Amount</label><input id="ga-gc-amount" type="text" inputmode="decimal" onfocus="openNumpad(this,'Gift card amount')" placeholder="0.00" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-headline focus:border-primary outline-none"></div>
              <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">Serial <span class="normal-case tracking-normal text-on-surface-variant">(optional)</span></label><input id="ga-gc-serial" type="text" placeholder="#00000000" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-headline focus:border-primary outline-none"></div>
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">To (recipient)</label><input id="ga-gc-to" type="text" oninput="autoCapitalize(this)" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-body focus:border-primary outline-none"></div>
              <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">Recipient phone</label><input id="ga-gc-phone" type="tel" placeholder="(000) 000-0000" oninput="formatPhone(this)" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-body focus:border-primary outline-none"></div>
            </div>
            <div><label class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest block mb-0.5">From <span class="normal-case tracking-normal text-on-surface-variant">(note)</span></label><input id="ga-gc-from" type="text" oninput="autoCapitalize(this)" class="w-full border-2 border-surface-container-high bg-transparent rounded-lg px-3 py-1.5 text-sm font-body focus:border-primary outline-none"></div>
            <button type="button" onclick="assignAddGiftCard()" class="w-full py-2 rounded-lg bg-primary text-on-primary font-body font-bold text-sm hover:bg-primary-dim transition-colors">Add gift card to ticket</button>
          </div>
          ${anyGc.map(({ g, ownerId, gi }) => `<div class="flex items-center gap-2 py-1.5 mt-1 border-t border-surface-container first:border-t-0"><span class="material-symbols-outlined text-primary flex-shrink-0" style="font-size:18px">card_giftcard</span><span class="flex-1 min-w-0 truncate font-body text-on-surface text-sm">Gift Card${g.serial ? ' #' + escHtml(g.serial) : ''}${g.to ? ' → ' + escHtml(g.to) : ''}</span><button type="button" onclick="assignRemoveGiftCardFor('${escAttrJs(String(ownerId))}',${gi})" class="text-on-surface-variant hover:text-error flex-shrink-0"><span class="material-symbols-outlined" style="font-size:16px">close</span></button><span class="font-headline font-bold text-primary text-sm flex-shrink-0">$${(+g.amount).toFixed(2)}</span></div>`).join('')}
        </div>
        <div class="pt-1"><div class="text-[10px] font-body font-semibold text-outline uppercase tracking-widest mb-2">Discount</div>
          <div class="bg-surface-container-low rounded-xl p-3 border border-surface-container-high">
            <div class="flex items-center gap-2 mb-2">
              <select class="discount-type-select bg-surface-container border border-surface-container-high rounded-lg px-2 py-1.5 text-xs font-body focus:outline-none focus:border-primary" onchange="updateGroupTotal()"><option value="flat">$ Off</option><option value="percent">% Off</option></select>
              <input type="text" inputmode="none" class="discount-input flex-1 bg-surface-container border border-surface-container-high rounded-lg px-3 py-1.5 text-sm font-body text-right focus:outline-none focus:border-primary cursor-pointer" value="${gDiscount && gDiscount > 0 ? gDiscount : ''}" placeholder="0" onfocus="openDiscountNumpad(this)" onclick="openDiscountNumpad(this)" oninput="updateGroupTotal()">
            </div>
            <input type="text" maxlength="60" class="discount-note-input w-full bg-surface-container border border-surface-container-high rounded-lg px-3 py-1.5 text-xs font-body focus:outline-none focus:border-primary" value="${(gNote || '').replace(/"/g, '&quot;')}" placeholder="Reason (optional)">
          </div></div>
      </div>
    </div>`;
}

function _renderAssignCiMatch() {
  const party = groupAssignEntries.map(id => q().find(e => String(e.id) === id)).filter(Boolean);
  if (!party.length) return;
  const content = document.getElementById('group-assign-content');
  const isParty = party.length > 1;
  if (!_apActive || !party.some(e => String(e.id) === String(_apActive))) _apActive = String(party[0].id);
  const active = party.find(e => String(e.id) === String(_apActive)) || party[0];
  const shell = content.closest('.max-w-2xl'); if (shell) shell.style.maxWidth = '1544px';   // roomy desktop shell: wider Tech (now 300) / Services cols + a generous Guests column (owner is PC-first)
  const sub = document.getElementById('ga-subtitle'); if (sub) sub.textContent = isParty ? `· Party of ${party.length}` : '';

  const gItems = new Map(); let gDiscount = 0, gNote = '', gcCount = 0;
  party.forEach(e => {
    (e.items || []).forEach(it => { const c = gItems.get(it.itemId); if (c) c.qty += (it.qty || 0); else gItems.set(it.itemId, { qty: it.qty || 0, price: it.price || 0 }); });
    gDiscount += e.discount || 0;
    if (!gNote && e.discountNote) gNote = e.discountNote;
    gcCount += (e.giftcardSales || []).length;
  });
  const recs = buildCombinedRecords();

  const guestCards = party.map(e => _apCiGuestCardHtml(e, isParty)).join('');
  const extras = _apCiExtrasHtml(party, gItems, gDiscount, gNote, gcCount, isParty);

  content.innerHTML = `<div class="cwb-cols ap-ci-cols">
    ${_apTechColumnHtml()}
    ${_apCiCatalogColHtml(active)}
    <div class="cwb-col"><div class="cwb-colhead"><span class="cwb-ct">Guests</span></div><div class="cwb-colbody">${guestCards}${extras}</div></div>
    <div class="cwb-col">${colHeadHtml('Notes & history', 'sticky_note_2')}<div class="cwb-colbody" id="ap-notescol-body">${_apCiNotesColHtml(party, active, recs)}</div></div>
  </div>`;
  updateGroupTotal();
  document.getElementById('group-split-btn')?.classList.toggle('hidden', !isParty);
}

// Catalog tap: CI-match → toggle for the ACTIVE guest (the active-guest model replaces the "for whom?"
// popup). OFF: solo → toggle the one guest; party → ask "for whom?".
export function assignCatalogTap(sid) {
  if (_apParityActive) { assignServiceToggleFor(_apActive || groupAssignEntries[0], sid); return; }
  if (groupAssignEntries.length === 1) { assignServiceToggleFor(groupAssignEntries[0], sid); return; }
  saveCurrentGroupTabInputs();
  const s = svc(sid);
  const party = groupAssignEntries.map(id => q().find(e => String(e.id) === id)).filter(Boolean);
  closeAssignGuestPick();
  const pick = document.createElement('div');
  pick.id = 'assign-guest-pick';
  pick.className = 'fixed inset-0 z-[70] flex items-center justify-center bg-on-surface/30 px-4';
  pick.innerHTML = `<div class="bg-surface-container-lowest rounded-2xl p-5 w-full max-w-xs shadow-2xl">
    <div class="font-headline font-bold text-on-surface mb-3">${s ? s.label : 'Service'} — for whom?</div>
    <div class="space-y-2 mb-3">${party.map(e => {
      const has = e.services.includes(sid);
      return `<button onclick="assignServiceToggleFor('${e.id}','${sid}'); this.querySelector('.gp-check').textContent = this.querySelector('.gp-check').textContent ? '' : 'check';"
        class="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl border border-surface-container-high hover:border-primary hover:bg-primary/5 transition-colors text-left">
        <span class="w-2.5 h-2.5 rounded-full flex-shrink-0" style="background:${e.groupColor || '#1a5252'}"></span>
        <span class="flex-1 font-body font-semibold text-sm text-on-surface">${escHtml((e.name || 'Guest').split(' ')[0])}</span>
        <span class="material-symbols-outlined gp-check text-primary" style="font-size:18px">${has ? 'check' : ''}</span></button>`;
    }).join('')}</div>
    <button onclick="closeAssignGuestPick()" class="w-full py-2.5 rounded-xl bg-primary text-on-primary font-headline font-bold text-sm">Done</button></div>`;
  document.body.appendChild(pick);
}
export function closeAssignGuestPick() { document.getElementById('assign-guest-pick')?.remove(); }
export function assignServiceToggleFor(entryId, sid) {
  saveCurrentGroupTabInputs();
  const entry = q().find(e => String(e.id) === String(entryId)); if (!entry) return;
  if (entry.services.includes(sid)) {
    if (entry.services.length === 1 && groupAssignEntries.length === 1) { showToast('At least one service required.'); return; }
    entry.services = entry.services.filter(id => id !== sid);
    if (entry.assignments) entry.assignments = entry.assignments.filter(a => a.serviceId !== sid);
  } else entry.services.push(sid);
  // CI-match rebuilds the whole modal (the guest card gains/loses a row); keep the Services column's
  // scroll position so adding several scattered services doesn't jump the FD back to the top each time.
  const sc = _apParityActive ? (document.getElementById('ga-svclist')?.scrollTop || 0) : 0;
  renderGroupAssignContent();
  if (_apParityActive) { const l = document.getElementById('ga-svclist'); if (l) l.scrollTop = sc; }
}
export function removeServiceFromGuest(entryId, sid) {
  const entry = q().find(e => String(e.id) === String(entryId)); if (!entry) return;
  if (entry.services.includes(sid) && entry.services.length === 1 && groupAssignEntries.length === 1) { showToast('At least one service required.'); return; }
  assignServiceToggleFor(entryId, sid);
}

// b3 #6/#7 — the active guest's First/Last/Phone live in the Notes-column owner banner, which re-renders on
// every active-switch. Capture them into the entry (and flag for the customer-directory sync) BEFORE any such
// re-render or Save — apSetActive flushes via saveCurrentGroupTabInputs→_saveAssignOneList first, so the
// outgoing guest's edit is never lost. Writes to the guest the banner is actually showing (its data-entry),
// and mirrors the old per-card capture exactly (same blank-name guard: a cleared name is NOT saved over).
function _apFlushBannerContact() {
  if (!_apParityActive) return;
  const col = document.getElementById('ap-notescol-body'); if (!col) return;
  const firstEl = col.querySelector('.ga-first'), lastEl = col.querySelector('.ga-last'), phoneEl = col.querySelector('.ga-phone');
  if (!firstEl && !lastEl && !phoneEl) return;
  const id = (firstEl || lastEl || phoneEl).dataset.entry;
  const entry = q().find(e => String(e.id) === String(id)); if (!entry) return;
  const newName = [firstEl?.value.trim() || '', lastEl?.value.trim() || ''].filter(Boolean).join(' ');
  const newPhone = phoneEl ? phoneEl.value.trim() : (entry.phone || '');
  if ((newName && newName !== entry.name) || newPhone !== (entry.phone || '')) _custEditedIds.add(String(entry.id));
  if (newName) entry.name = newName;
  entry.phone = newPhone;
}

// One-list save: every guest's rows are in the DOM under their [data-assign-entry] section.
// Mirrors the tabbed save exactly — per-row reads, then the whole-ticket consolidation.
function _saveAssignOneList() {
  commitNumpad();
  const party = groupAssignEntries.map(id => q().find(e => String(e.id) === id)).filter(Boolean);
  if (!party.length) return;
  _apFlushBannerContact();   // capture the active guest's banner First/Last/Phone (CI-match moves them out of the card)
  party.forEach(entry => {
    const sec = document.querySelector(`#group-assign-content [data-assign-entry="${entry.id}"]`); if (!sec) return;
    const firstEl = sec.querySelector('.ga-first'), lastEl = sec.querySelector('.ga-last'), phoneEl = sec.querySelector('.ga-phone');
    if (firstEl || lastEl || phoneEl) {
      const newName = [firstEl?.value.trim() || '', lastEl?.value.trim() || ''].filter(Boolean).join(' ');
      const newPhone = phoneEl ? phoneEl.value.trim() : (entry.phone || '');
      if ((newName && newName !== entry.name) || newPhone !== (entry.phone || '')) _custEditedIds.add(String(entry.id));
      if (newName) entry.name = newName;
      entry.phone = newPhone;
    }
    if (!entry.assignments) entry.assignments = [];
    sec.querySelectorAll('[data-service-id]').forEach(row => {
      const sid = row.dataset.serviceId;
      let a = entry.assignments.find(x => x.serviceId === sid);
      const isNew = !a;
      if (!a) { a = { serviceId: sid, status: 'waiting' }; entry.assignments.push(a); }
      _applyRowToAssignment(entry.id, a, row, isNew);
    });
    entry.services = entry.assignments.map(a => a.serviceId);
    // Capture THIS guest's visit note from their own box. OFF: the side strip (#ga-notes-row). CI-match:
    // the Notes column, where only the ACTIVE guest's box exists — the `if (vn)` guard leaves a non-active
    // guest's txnNote intact (it's set live on input + flushed on every active-switch).
    const vn = _apNoteBox(entry.id, 'ga-visitnote'); if (vn) entry.txnNote = vn.value;
  });
  _flushAssignGuestCustNotes();   // NL1: persist per-guest customer notes BEFORE the caller rebuilds the DOM

  // Whole-ticket items / fees / discount → consolidated onto the anchor (same as tabbed).
  const memberSvc = e => (e.assignments || []).reduce((s, a) => s + lineCharge(a), 0);   // customer services subtotal (stored totalCost / fee / discount base): comps $0
  const partySvcSubtotal = party.reduce((s, e) => s + memberSvc(e), 0);
  const partyItems = [];
  document.querySelectorAll('#group-assign-content [data-item-id]').forEach(row => {
    const qty = parseInt(row.querySelector('.item-qty')?.value) || 0;
    const price = parseFloat(row.querySelector('.item-price')?.value) || 0;
    if (price > 0 && qty > 0) partyItems.push({ itemId: row.dataset.itemId, qty, price });
  });
  const _feeMerge = new Map();
  party.forEach(e => (e.fees || []).forEach(f => {
    const cur = _feeMerge.get(f.feeId);
    if (cur) cur.amount += (f.amount || 0); else _feeMerge.set(f.feeId, { feeId: f.feeId, amount: f.amount || 0, type: f.type });
  }));
  const partyFees = [];
  _feeMerge.forEach(f => {
    const def = cfg().fees.find(x => x.id === f.feeId);
    const amount = (f.type === 'percent' && def) ? Math.round(partySvcSubtotal * (def.value || 0) / 100 * 100) / 100 : f.amount;
    if (amount > 0) partyFees.push({ feeId: f.feeId, amount, type: f.type });
  });
  const partyItemTotal = partyItems.reduce((s, i) => s + i.price * (i.qty || 0), 0);
  const partyFeeTotal  = partyFees.reduce((s, f) => s + (f.amount || 0), 0);
  const discountType  = document.querySelector('#group-assign-content .discount-type-select')?.value || 'flat';
  const discountInput = parseFloat(document.querySelector('#group-assign-content .discount-input')?.value) || 0;
  const discountNote  = document.querySelector('#group-assign-content .discount-note-input')?.value?.trim() || '';
  let partyDiscount = discountType === 'percent' ? Math.round(partySvcSubtotal * discountInput / 100 * 100) / 100 : discountInput;
  let anchor = party[0], anchorSub = -1;
  party.forEach(e => { const sub = memberSvc(e); if (sub > anchorSub) { anchorSub = sub; anchor = e; } });
  const anchorBase = anchorSub + partyItemTotal + partyFeeTotal;
  if (partyDiscount > anchorBase) { partyDiscount = Math.max(0, anchorBase); showToast(`Discount capped at $${partyDiscount.toFixed(2)} for this ticket.`); }
  party.forEach(e => {
    const isAnchor = String(e.id) === String(anchor.id);
    e.items        = isAnchor ? partyItems : [];
    e.fees         = isAnchor ? partyFees  : [];
    e.discount     = isAnchor ? partyDiscount : 0;
    e.discountNote = isAnchor ? discountNote  : '';
    e.totalCost    = Math.max(0, memberSvc(e) + (isAnchor ? partyItemTotal + partyFeeTotal - partyDiscount : 0));
    applyEntryStatus(e);
  });
  setTimeout(updateGroupTotal, 0);
}

export function toggleGroupService(sid) {
  saveCurrentGroupTabInputs();   // preserve typed name/phone/costs before the re-render
  const entry = q().find(e => String(e.id) === groupAssignEntries[activeGroupTab]);
  if (!entry) return;
  if (entry.services.includes(sid)) {
    if (entry.services.length === 1) { showToast('At least one service required.'); return; }
    entry.services = entry.services.filter(id => id !== sid);
    if (entry.assignments) entry.assignments = entry.assignments.filter(a => a.serviceId !== sid);
  } else entry.services.push(sid);
  renderGroupAssignContent();
}

// Open the touch numpad in the right mode for the discount field: a "% Off"
// discount is a plain percent (20 → 20%), not a dollar/cents amount.
export function openDiscountNumpad(inputEl) {
  const type = document.querySelector('#group-assign-content .discount-type-select')?.value || 'flat';
  openNumpad(inputEl, type === 'percent' ? '% Off' : 'Discount ($)', type === 'percent' ? 'percent' : 'cost');
}

export function updateGroupTotal() {
  // One-list (B5): EVERY guest's rows are in the DOM — sum per section and update each
  // guest's subtotal line. Tabbed: active tab from DOM, the rest from the store.
  let activeSvc = 0, partySvc = 0;
  if (ASSIGN_ONELIST) {
    const _bd = [];
    document.querySelectorAll('#group-assign-content [data-assign-entry]').forEach(sec => {
      // Live PARTY TOTAL = what the customer pays → skip comped rows (their price stays in the field
      // for the tech, but the customer isn't charged). Mirrors lineCharge on the stored side.
      let s = 0; sec.querySelectorAll('.assign-cost').forEach(i => { const row = i.closest('[data-service-id]'); if (row && row.querySelector('.assign-comp')?.checked) return; s += parseFloat(i.value) || 0; });
      partySvc += s;
      const sub = document.getElementById('ga-sub-' + sec.dataset.assignEntry); if (sub) sub.textContent = '$' + s.toFixed(2);
      const e = q().find(x => String(x.id) === sec.dataset.assignEntry);
      _bd.push({ name: ((e?.name || 'Guest').split(' ')[0]) || 'Guest', sub: s });
    });
    activeSvc = partySvc;
    // Per-person service subtotals pinned above Party Total (party only) — visible after scrolling.
    const bdEl = document.getElementById('group-party-breakdown');
    if (bdEl) {
      if (_bd.length > 1) { bdEl.innerHTML = _bd.map(p => `<div class="flex items-center justify-between"><span class="truncate">${escHtml(p.name)}</span><span class="flex-shrink-0 ml-2">$${p.sub.toFixed(2)}</span></div>`).join(''); bdEl.classList.remove('hidden'); }
      else { bdEl.innerHTML = ''; bdEl.classList.add('hidden'); }
    }
  } else {
    activeSvc = [...document.querySelectorAll('#group-assign-content .assign-cost')].reduce((a,i)=>{ const row=i.closest('[data-service-id]'); if (row && row.querySelector('.assign-comp')?.checked) return a; return a+(parseFloat(i.value)||0); },0);
    partySvc = activeSvc;
    groupAssignEntries.forEach((id,i) => { if (i === activeGroupTab) return; const e = q().find(x => String(x.id) === id); if (e) partySvc += (e.assignments||[]).reduce((s,a)=>s+lineCharge(a),0); });
  }
  const itemTotal = [...document.querySelectorAll('#group-assign-content [data-item-id]')].reduce((sum,row)=>{
    const qty = parseInt(row.querySelector('.item-qty')?.value)||0, price = parseFloat(row.querySelector('.item-price')?.value)||0;
    return sum + price*qty;
  },0);
  // Fees are entered at checkout now (v4.51); the live total still reflects any fee already on the
  // ticket — recompute a percent fee against the current service subtotal.
  let feeTotal = 0;
  const _seenFee = new Set();
  groupAssignEntries.forEach(id => { const e = q().find(x => String(x.id) === id); (e?.fees || []).forEach(f => {
    if (_seenFee.has(f.feeId)) return; _seenFee.add(f.feeId);
    const def = cfg().fees.find(x => x.id === f.feeId);
    feeTotal += (f.type === 'percent' && def) ? Math.round(partySvc * (def.value || 0)) / 100 : (f.amount || 0);
  }); });
  const discountType = document.querySelector('#group-assign-content .discount-type-select')?.value || 'flat';
  const discountInput = parseFloat(document.querySelector('#group-assign-content .discount-input')?.value) || 0;
  const discountAmt = discountType === 'percent' ? Math.round(partySvc * discountInput / 100 * 100) / 100 : discountInput;
  // Gift cards sold on any party member ride the charge (liability, not service income — they post to the Gift Cards ledger on paid).
  let gcSaleTotal = 0; const _seenGc = new Set();
  groupAssignEntries.forEach(id => { if (_seenGc.has(id)) return; _seenGc.add(id); const e = q().find(x => String(x.id) === id); (e?.giftcardSales || []).forEach(g => { gcSaleTotal += Math.max(0, (+g.amount || 0) - (+g.discount || 0)); }); });   // net of any gift-sale promo discount (charge side)
  const partyTotal = Math.max(0, partySvc + itemTotal + feeTotal - discountAmt) + gcSaleTotal;
  const isParty = groupAssignEntries.length > 1;
  // Solo: the one line shows the full ticket. Party: it shows just THIS guest's services
  // (the whole-ticket items/fees/discount roll into the Party Total in the footer).
  const el = document.getElementById('group-subtotal'); if (el) el.textContent = `$${(isParty ? activeSvc : partyTotal).toFixed(2)}`;
  const pel = document.getElementById('group-party-total'); if (pel) pel.textContent = `$${partyTotal.toFixed(2)}`;
}

// Retail-item quantity stepper (touch-friendly, no keyboard). Min 0 — an item with a price
// but qty 0 is intentionally NOT counted/saved anywhere (the save and total paths both gate on
// qty > 0), so a set price never rings up until the operator steps the quantity above zero.
export function stepItemQty(btn, delta) {
  const inp = btn.closest('[data-item-id]')?.querySelector('.item-qty');
  if (!inp) return;
  inp.value = Math.max(0, (parseInt(inp.value, 10) || 0) + delta);
  updateGroupTotal();
}

export function closeGroupAssignModal() {
  // Commit whatever's typed (incl. an open numpad) and persist before closing, so a
  // fee/cost/discount added as the "last step" isn't dropped by closing without Save.
  if (groupAssignEntries.length && document.getElementById('group-assign-content')?.children.length) {
    saveCurrentGroupTabInputs();
    groupAssignEntries.forEach(id => { const e = q().find(x => String(x.id) === id); if (e) upsert(e); });
  }
  const m = document.getElementById('group-assign-modal'); m.classList.add('hidden'); m.style.display = '';
  m.classList.remove('muse-modal-typography', 'ap-ci');
  const _subEl = document.getElementById('ga-subtitle'); if (_subEl) _subEl.textContent = '';   // don't leak a stale '· Party of N' into a later OFF open
  document.getElementById('assign-notes-panel')?.classList.remove('ap-ci-hidenotes');
  document.getElementById('ap-floor-ov')?.classList.remove('on');   // in case the chair picker was open
  document.getElementById('ap-techassign-ov')?.classList.remove('on');   // or the tap-a-tech popup (#8)
  document.getElementById('cwb-price-ov')?.classList.remove('on');   // or the shared service-details popup
  _apSelecting = null; _apStationFor = null; _apParityActive = false; _apActive = null; _apSvcFilter = ''; _apTechAssignFor = null;
  groupAssignEntries = []; _custEditedIds.clear(); _apPrefEditedIds.clear(); _assignFieldSnapshot = {};
  _stopAssignIdle();
  if (_lockKey) { _releaseLock(_lockKey); _stopLockHb(); _lockKey = null; }   // free the ticket for the next device (prices already saved above)
}

// Split button inside the Assign & Price modal — splits this party from here (saves + closes
// the modal, then opens the Split Party picker for the active guest's group).
export function splitFromAssignModal() {
  const id = groupAssignEntries[activeGroupTab];
  closeGroupAssignModal();
  if (id) showSplitMergeModal(id);
}

function collectGroupAssignments() { saveCurrentGroupTabInputs(); return groupAssignEntries.map(id => q().find(e => String(e.id) === id)).filter(Boolean); }
function validateGroupAssignments(entries) { return entries.filter(e => !e.assignments || e.assignments.length === 0 || e.assignments.some(a => !a.techId || (a.cost <= 0 && !a.comped))); }

export function saveGroupAssignments(force) {
  if (force !== true) {
    const stale = _staleNames(_assignOpenedAt);
    if (stale.length) { showWarnModal('Changed on another device', `${stale.join(', ')} was updated on another device since you opened this ticket. Saving now overwrites that change. Save anyway?`, () => saveGroupAssignments(true), 'Save anyway'); return; }
  }
  const entries = collectGroupAssignments();
  entries.forEach(e => { applyEntryStatus(e); upsert(e); });
  // Sync customers whose name/phone were edited here. New/unchanged ones sync silently;
  // a name/email that differs from a saved record asks "Update saved info?" first (one
  // combined prompt) so a shared-phone record is never overwritten by accident.
  // Sync name/phone edits AND preferred-tech edits (CI-match): a pref-only edit still carries the
  // tri-state preferredHandTechId/preferredPediTechId on the entry, which ensureCustomerInStore persists.
  syncCustomersFromEntries(entries.filter(e => _custEditedIds.has(String(e.id)) || _apPrefEditedIds.has(String(e.id))));
  closeGroupAssignModal();
  renderQueue(); updateStats(); window.renderTurns?.();
  showToast('Assignments saved');
}

// ── Edit Services modal ───────────────────────────
let editServicesEntryId = null;
export function showEditServicesModal(entryId) {
  const entry = q().find(e => String(e.id) === String(entryId));
  if (!entry) return;
  editServicesEntryId = entryId;
  document.getElementById('edit-services-guest-name').textContent = `Guest: ${entry.name}`;
  document.getElementById('edit-services-grid').innerHTML = cfg().services.map(s => {
    const selected = entry.services.includes(s.id);
    return `<button type="button" onclick="this.classList.toggle('selected')" data-service="${s.id}" class="service-btn flex flex-col items-center justify-center py-3 rounded-lg border transition-all duration-200 ${selected ? 'bg-primary text-on-primary border-primary selected' : 'bg-surface-container text-on-surface-variant border-outline-variant/30 hover:bg-primary/10 hover:text-primary'}">
      <span class="text-xs font-headline font-bold">${s.abbr}</span><span class="text-[9px] font-body mt-0.5 uppercase tracking-tighter leading-tight text-center">${s.label}</span></button>`;
  }).join('');
  const m = document.getElementById('edit-services-modal'); m.classList.remove('hidden'); m.style.display = 'flex';
}
export function closeEditServicesModal() {
  const m = document.getElementById('edit-services-modal'); m.classList.add('hidden'); m.style.display = '';
  editServicesEntryId = null;
}
export function saveEditedServices() {
  const entry = q().find(e => String(e.id) === String(editServicesEntryId));
  if (!entry) return;
  const selected = [...document.querySelectorAll('#edit-services-grid .service-btn.selected')].map(b => b.dataset.service);
  if (selected.length === 0) { showToast('Please select at least one service.'); return; }
  entry.services = selected;
  if (entry.assignments) entry.assignments = entry.assignments.filter(a => selected.includes(a.serviceId));
  upsert(entry);
  closeEditServicesModal();
  renderQueue();
  showToast('Services updated');
}

// ── Split / Merge ─────────────────────────────────
export function showSplitMergeModal(entryId) {
  const entry = q().find(e => String(e.id) === String(entryId));
  if (!entry || !entry.groupId) return;
  const groupMembers = q().filter(e => e.groupId === entry.groupId);
  document.getElementById('split-merge-title').textContent = 'Split Party';
  document.getElementById('split-merge-content').innerHTML = `
    <p class="text-sm font-body text-on-surface-variant mb-4">Select guests to split into a separate ticket. They keep their services but are unlinked from the group.</p>
    <div class="space-y-2 mb-5">
      ${groupMembers.map(m => `<label class="flex items-center gap-3 p-3 rounded-xl bg-surface-container cursor-pointer hover:bg-surface-container-high transition-colors">
        <input type="checkbox" id="split-cb-${m.id}" class="w-4 h-4 accent-primary">
        <span class="w-2.5 h-2.5 rounded-full flex-shrink-0" style="background:${entry.groupColor}"></span>
        <div><div class="font-headline font-semibold text-on-surface text-sm">${m.name}</div>${m.groupLabel ? `<div class="text-[10px] font-body italic text-outline">${m.groupLabel}</div>` : ''}</div></label>`).join('')}
    </div>
    <button onclick="executeSplit()" class="w-full bg-primary hover:bg-primary-dim text-on-primary py-3 rounded-xl font-headline font-bold transition-all active:scale-95">Split Selected</button>`;
  const m = document.getElementById('split-merge-modal'); m.classList.remove('hidden'); m.style.display = 'flex';
}
export function executeSplit() {
  const checked = [...document.querySelectorAll('[id^="split-cb-"]:checked')].map(cb => cb.id.replace('split-cb-', ''));
  if (checked.length === 0) { showToast('Select at least one guest to split.'); return; }
  const groups = new Set();
  checked.forEach(id => { const e = q().find(x => String(x.id) === id); if (e) { if (e.groupId) groups.add(e.groupId); e.groupId = null; e.groupColor = null; e.groupLabel = null; upsert(e); } });
  // A party needs 2+ people — if a split leaves just one member behind, un-group them too.
  groups.forEach(gid => { const left = q().filter(e => e.groupId === gid); if (left.length === 1) { const e = left[0]; e.groupId = null; e.groupColor = null; e.groupLabel = null; upsert(e); } });
  closeSplitMergeModal();
  renderQueue(); window.renderTurns?.(); window.renderFloorPlan?.();
  showToast(`${checked.length} guest${checked.length > 1 ? 's' : ''} split into a separate ticket`);
}

// A single customer left in a "group" isn't a party — un-group them (clears the group dot,
// outline, and "(primary)" label) so it stops looking grouped. Covers EVERY path that can
// strand one member: split, removing/finishing the other guests, etc. — and heals tickets
// already stuck in this state. Deferred so it never mutates the store mid-render.
function healLoneGroups() {
  const counts = {};
  q().forEach(e => { if (e.groupId) counts[e.groupId] = (counts[e.groupId] || 0) + 1; });
  const lone = q().filter(e => e.groupId && counts[e.groupId] === 1);
  if (!lone.length) return;
  setTimeout(() => {
    lone.forEach(e => { const c = q().find(x => String(x.id) === String(e.id)); if (c && c.groupId && q().filter(y => y.groupId === c.groupId).length === 1) { c.groupId = null; c.groupColor = null; c.groupLabel = null; upsert(c); } });
  }, 0);
}
export function closeSplitMergeModal() {
  const m = document.getElementById('split-merge-modal'); m.classList.add('hidden'); m.style.display = '';
}
export function showMergeSelectModal(entryId) {
  const entry = q().find(e => String(e.id) === String(entryId));
  if (!entry) return;
  const candidates = q().filter(e => String(e.id) !== String(entryId) && !isPaidStatus(e.status));
  document.getElementById('split-merge-title').textContent = 'Merge with Guest';
  document.getElementById('split-merge-content').innerHTML = `
    <p class="text-sm font-body text-on-surface-variant mb-4">Select a guest to merge with <strong>${entry.name}</strong>. They become a party with a shared color.</p>
    <div class="space-y-2 mb-5 max-h-64 overflow-y-auto no-scroll">
      ${candidates.length === 0 ? '<p class="text-sm font-body text-on-surface-variant text-center py-4">No other guests in queue.</p>' :
        candidates.map(c => `<label class="flex items-center gap-3 p-3 rounded-xl bg-surface-container cursor-pointer hover:bg-surface-container-high transition-colors">
          <input type="radio" name="merge-pick" value="${c.id}" class="w-4 h-4 accent-primary">
          ${c.groupColor ? `<span class="w-2.5 h-2.5 rounded-full flex-shrink-0" style="background:${c.groupColor}"></span>` : '<span class="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-outline-variant"></span>'}
          <div><div class="font-headline font-semibold text-on-surface text-sm">${c.name}</div><div class="text-[11px] font-body text-on-surface-variant">${c.services.map(sid => svc(sid)?.label||sid).join(', ') || '—'}</div></div></label>`).join('')}
    </div>
    ${candidates.length > 0 ? `<button onclick="executeMerge('${entryId}')" class="w-full bg-primary hover:bg-primary-dim text-on-primary py-3 rounded-xl font-headline font-bold transition-all active:scale-95">Merge</button>` : ''}`;
  const m = document.getElementById('split-merge-modal'); m.classList.remove('hidden'); m.style.display = 'flex';
}
export function executeMerge(entryId) {
  const targetId = document.querySelector('[name="merge-pick"]:checked')?.value;
  if (!targetId) { showToast('Please select a guest to merge with.'); return; }
  const entry = q().find(e => String(e.id) === String(entryId));
  const target = q().find(e => String(e.id) === String(targetId));
  if (!entry || !target) return;
  const groupId = target.groupId || entry.groupId || `grp-${Date.now()}`;
  const groupColor = target.groupColor || entry.groupColor || GROUP_COLORS[groupColorIndex++ % GROUP_COLORS.length];
  const allMembers = q().filter(e => String(e.id) === String(entryId) || String(e.id) === String(targetId) || (e.groupId && (e.groupId === entry.groupId || e.groupId === target.groupId)));
  const primaryName = allMembers[0].name;
  allMembers.forEach((m, i) => { m.groupId = groupId; m.groupColor = groupColor; m.groupLabel = i === 0 ? `${m.name} (primary)` : `${primaryName} — ${m.name}`; upsert(m); });
  closeSplitMergeModal();
  renderQueue();
  showToast(`${entry.name} & ${target.name} merged into a party`);
}

// ── Warn modal + reopen ───────────────────────────
export function showWarnModal(title, body, onConfirm, confirmLabel) {
  document.getElementById('warn-title').textContent = title;
  document.getElementById('warn-body').textContent = body;
  const btn = document.getElementById('warn-confirm-btn');
  btn.textContent = confirmLabel || 'Confirm';
  btn.onclick = () => { closeWarnModal(); onConfirm(); };
  const m = document.getElementById('warn-modal'); m.classList.remove('hidden'); m.style.display = 'flex';
}
export function closeWarnModal() {
  const m = document.getElementById('warn-modal'); m.classList.add('hidden'); m.style.display = '';
}
export function confirmReopen(entryId) {
  const entry = q().find(e => String(e.id) === String(entryId));
  if (!entry) return;
  showWarnModal('Reopen this ticket?', `This will move ${entry.name} back to "In Service."`, () => {
    if (entry.assignments && entry.assignments.length) {
      entry.assignments.forEach(a => { if (isPaidStatus(getAssignmentStatus(entry, a)) || getAssignmentStatus(entry, a) === 'complete') applyAssignmentStatus(a, 'inservice'); });
      applyEntryStatus(entry, true);   // reopen = correction → restore the pre-paid status timer
    } else { if (entry.status !== 'inservice') entry.statusSince = Date.now(); entry.status = 'inservice'; }
    entry.completedAt = null;
    // R6: reopening a paid ticket must restore the gift-card balances it drew down.
    if (entry.giftcardRedemptions && entry.giftcardRedemptions.length) { window.gcReverseTicket?.(String(entry.id)); entry.giftcardRedemptions = []; }
    // Pay-path P0 (v4.55): drop the saved transaction so the sale stops counting until re-paid
    // (reversible — re-paying re-saves it; see voidRecordOnReopen). Do this BEFORE upsert.
    window.voidRecordOnReopen?.(String(entry.id));
    upsert(entry);
    window.logAudit?.('Reopen', `${entry.name || '—'} reopened — sale voided until re-paid`);
    renderQueue(); updateStats(); window.renderTurns?.(); window.renderFloorPlan?.();
    showToast(`${entry.name}'s ticket reopened`);
  });
}
