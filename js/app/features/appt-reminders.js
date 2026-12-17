// ── Appointment reminders ───────────────────────────────────────────────────
// Floating top-RIGHT notification toast that fires a configurable lead time before each upcoming
// appointment, persists until the operator taps OK, and never blocks the app (the host is
// pointer-events:none; only the toast is interactive). Collapsed, it shows the soonest reminder as a
// front card with the next few peeking behind it and a "+N more · Click to expand" cue; clicking it
// expands a scrollable list of every reminder (each with its own OK, plus Collapse / Close all).
// Appointments come from the app-native store (calendar.js apptsForReminders). Lead-time choice is a
// synced setting; the "already fired" set is device-local and resets each day.
import { getState } from '../store.js';
import { dispatch } from '../sync.js';
import { getActiveUser } from '../session.js';

const cfg = () => getState().config;
const ALL_LEADS = [5, 15, 30, 60];           // minutes offered in the settings menu
const FIRED_KEY = 'muse_appt_reminded';      // device-local; { day, keys[] }
const _esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function reminderLeads() {
  const v = cfg().appt_reminder_leads;
  return Array.isArray(v) ? ALL_LEADS.filter(n => v.includes(n)) : [30];   // default: 30 min only
}
const _today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function firedSet() {
  try { const r = JSON.parse(localStorage.getItem(FIRED_KEY) || 'null'); if (r && r.day === _today()) return new Set(r.keys || []); } catch (e) {}
  return new Set();
}
function saveFired(set) { try { localStorage.setItem(FIRED_KEY, JSON.stringify({ day: _today(), keys: [...set] })); } catch (e) {} }
const _leadLabel = L => (L >= 60 ? (L / 60) + ' hr' : L + ' min');
const _fmtTime = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const MAX_PEEK = 3;       // most cards that peek behind the front card in the collapsed stack
let _active = [];         // live (un-dismissed) reminders: { key: 'id@lead', a, L }, in fire order
let _expanded = false;    // collapsed front-card stack (false) vs. the full scrollable list (true)
let _timer = null;
export function startApptReminders() {
  if (_timer) clearInterval(_timer);
  checkApptReminders();
  _timer = setInterval(checkApptReminders, 30000);   // every 30s
}

// Remove every visible reminder banner (used on sign-out so the public kiosk screen never shows a
// staff reminder that fired before the operator signed out — the fired-set guard only blocks NEW ones).
export function clearApptReminders() {
  _active = [];
  _expanded = false;
  clearReminderDom();
}

export function checkApptReminders() {
  // Suppress staff reminders when no one is signed in (logout / session-revoke / PIN-cancel) OR on the
  // designated public kiosk device (it stays signed in all day but must never show them over the customer
  // screen). Clearing here self-heals every such state within one 30s tick.
  if (!getActiveUser() || window.isKioskDevice?.()) { clearApptReminders(); return; }
  const leads = reminderLeads(); if (!leads.length) return;
  const appts = (window.apptsForReminders ? window.apptsForReminders() : []);
  if (!appts.length) return;
  const now = Date.now();
  const fired = firedSet(); let changed = false;
  appts.forEach(a => {
    if (!(a.startMs > now)) return;                   // already started / past
    leads.forEach(L => {
      const key = a.id + '@' + L;
      // fire once when we're inside the lead window (catches up if the app opened mid-window)
      if (now >= a.startMs - L * 60000 && now < a.startMs && !fired.has(key)) {
        fired.add(key); changed = true;
        if (!_active.some(x => x.key === key)) _active.push({ key, a, L });
      }
    });
  });
  if (changed) { saveFired(fired); renderReminderToast(); }
}

// ── Top-right notification toast ─────────────────────────────────────────────
// Collapsed: the soonest reminder is the front card; up to MAX_PEEK of the next-soonest peek behind it
// as depth layers, and a "+N more · Click to expand" cue counts the rest. Expanded: a scrollable list
// of every reminder, each with its own OK, plus Collapse / Close all. Nothing auto-dismisses — a card
// stays until OK; dismissing the front promotes the next-soonest. pointer-events live on the toast
// itself (the host is pointer-events:none) so the header/nav underneath stay clickable.

// Pure: the collapsed-stack model. front = soonest; behind = next-soonest up to maxPeek (the peek cards);
// extraBehindCount = everything behind the front (total − 1 → the "+N more" text); all = soonest-first.
export function collapsedStack(active, maxPeek) {
  const sorted = [...active].sort((p, q) => (p.a.startMs || 0) - (q.a.startMs || 0));   // stable → ties keep order
  return {
    front: sorted[0] || null,
    behind: sorted.slice(1, 1 + maxPeek),
    extraBehindCount: Math.max(0, sorted.length - 1),
    totalCount: sorted.length,
    all: sorted,
  };
}

function clearReminderDom() { document.getElementById('appt-reminder-toast')?.remove(); }
function dismissReminder(key) { _active = _active.filter(x => x.key !== key); if (!_active.length) _expanded = false; renderReminderToast(); }
function dismissAllReminders() { _active = []; _expanded = false; renderReminderToast(); }

const _headHtml = (a, L) => `${_esc(a.name)} — appointment in ${_leadLabel(L)}`;
function _subHtml(a) {
  const extra = [a.svc, a.techName].filter(Boolean).join(' · ');
  return `Starts ${_fmtTime(a.startMs)}${extra ? ' · ' + _esc(extra) : ''}`;
}

// One row in the expanded list: details + its own OK.
function reminderRowEl(a, L) {
  const row = document.createElement('div');
  row.className = 'rem-row';
  row.innerHTML = `<span class="material-symbols-outlined rem-row-ico">notifications</span>`
    + `<div class="rem-row-txt"><div class="rem-row-head">${_headHtml(a, L)}</div>`
    + `<div class="rem-row-sub">${_subHtml(a)}</div></div>`
    + `<button class="rem-row-ok" type="button" aria-label="Dismiss reminder for ${_esc(a.name)}">OK</button>`;
  row.querySelector('.rem-row-ok').onclick = () => dismissReminder(a.id + '@' + L);
  return row;
}

// Collapsed view: peek cards behind, the soonest reminder in front.
function buildCollapsed(stack) {
  const expand = () => { _expanded = true; renderReminderToast(); };
  const wrap = document.createElement('div');
  wrap.className = 'rem-collapsed';
  wrap.style.paddingTop = (stack.behind.length * 8) + 'px';
  stack.behind.forEach((_, i) => {
    const peek = document.createElement('div');
    peek.className = 'rem-peek rem-peek-' + i;
    peek.setAttribute('aria-hidden', 'true');
    peek.style.top = (stack.behind.length * 8) + 'px';
    peek.onclick = expand;
    wrap.appendChild(peek);
  });
  const { a, L } = stack.front;
  const n = stack.extraBehindCount;
  const aria = _esc(`${a.name} — appointment in ${_leadLabel(L)}.` + (n > 0 ? ` ${n} more reminders. Click to expand all reminders` : ' Click to view reminder'));
  const cue = n > 0
    ? `<div class="rem-cue">+${n} more reminder${n === 1 ? '' : 's'} · Click to expand<span class="material-symbols-outlined rem-cue-ico">expand_more</span></div>`
    : '';
  const front = document.createElement('div');
  front.className = 'rem-front';
  front.innerHTML = `<button class="rem-expand" type="button" aria-expanded="false" aria-label="${aria}">`
    + `<span class="material-symbols-outlined rem-front-ico">notifications</span>`
    + `<span class="rem-front-txt"><span class="rem-front-head">${_headHtml(a, L)}</span>`
    + `<span class="rem-front-sub">${_subHtml(a)}</span>${cue}</span></button>`
    + `<button class="rem-ok" type="button" aria-label="Dismiss reminder for ${_esc(a.name)}">OK</button>`;
  front.querySelector('.rem-expand').onclick = expand;
  front.querySelector('.rem-ok').onclick = () => dismissReminder(a.id + '@' + L);
  wrap.appendChild(front);
  return wrap;
}

// Expanded view: header (count / Collapse / Close all) + scrollable list of every reminder.
function buildExpanded(stack) {
  const panel = document.createElement('div');
  panel.className = 'rem-expanded';
  const head = document.createElement('div');
  head.className = 'rem-head';
  head.innerHTML = `<div class="rem-head-ttl"><span class="material-symbols-outlined">notifications</span>`
    + `<span>Reminders</span><span class="rem-head-n">(${stack.totalCount})</span></div>`
    + `<div class="rem-head-btns">`
    + `<button class="rem-collapse" type="button" aria-expanded="true"><span class="material-symbols-outlined">expand_less</span>Collapse</button>`
    + `<button class="rem-closeall" type="button"><span class="material-symbols-outlined">close</span>Close all</button></div>`;
  head.querySelector('.rem-collapse').onclick = () => { _expanded = false; renderReminderToast(); };
  head.querySelector('.rem-closeall').onclick = dismissAllReminders;
  panel.appendChild(head);
  const list = document.createElement('div');
  list.className = 'rem-list';
  stack.all.forEach(({ a, L }) => list.appendChild(reminderRowEl(a, L)));
  panel.appendChild(list);
  return panel;
}

function renderReminderToast() {
  const host = document.getElementById('appt-reminder-banners'); if (!host) return;
  clearReminderDom();
  if (!_active.length) return;
  const stack = collapsedStack(_active, MAX_PEEK);
  const root = document.createElement('div');
  root.id = 'appt-reminder-toast';
  root.setAttribute('role', 'region');
  root.setAttribute('aria-label', 'Appointment reminders');
  root.appendChild(_expanded ? buildExpanded(stack) : buildCollapsed(stack));
  host.appendChild(root);
}

// ── Settings: lead-time toggles (rendered into #appt-reminder-settings) ──────────
export function renderApptReminderSettings() {
  const host = document.getElementById('appt-reminder-settings'); if (!host) return;
  const on = reminderLeads();
  host.innerHTML = ALL_LEADS.map(L => {
    const active = on.includes(L);
    return `<button onclick="toggleApptReminderLead(${L})" class="chip${active ? ' chip-on' : ''}">${_leadLabel(L)} before</button>`;
  }).join('');
}
export function toggleApptReminderLead(L) {
  const cur = new Set(reminderLeads());
  if (cur.has(L)) cur.delete(L); else cur.add(L);
  dispatch('config.set', { key: 'appt_reminder_leads', value: ALL_LEADS.filter(x => cur.has(x)) });
  renderApptReminderSettings();
}
