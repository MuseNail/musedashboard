// ── Appointment reminders ───────────────────────────────────────────────────
// Floating top-center banners that fire a configurable lead time before each upcoming
// appointment, persist until the operator taps OK, and never block the app
// (the container is pointer-events:none; only the OK button is interactive). Appointments come
// from the app-native store (calendar.js apptsForReminders). Lead-time choice is a synced setting;
// the "already fired" set is device-local and resets each day.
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

const REMINDER_CAP = 3;   // most reminders shown at once; the rest collapse into a "+N more" chip
let _active = [];         // live (un-dismissed) reminders: { key: 'id@lead', a, L }, in fire order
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
  if (changed) { saveFired(fired); renderReminderStack(); }
}

// ── Bounded stack ────────────────────────────────────────────────────────────
// At most REMINDER_CAP reminders show at once (the SOONEST ones — most time-critical); any beyond that
// collapse into a "+N more" chip. Nothing auto-dismisses: a card stays until the operator taps OK, and
// clearing a visible one promotes the next-soonest from the overflow. pointer-events live on the
// card-sized children (not the full-width host), so the nav underneath stays clickable.

// Pure: which reminders are visible (the soonest `cap`) and how many overflow into the chip.
export function reminderView(active, cap) {
  const sorted = [...active].sort((p, q) => (p.a.startMs || 0) - (q.a.startMs || 0));   // stable → ties keep order
  return { visible: sorted.slice(0, cap), hiddenCount: Math.max(0, sorted.length - cap) };
}

function clearReminderDom() {
  document.getElementById('appt-reminder-stack')?.remove();
  document.getElementById('appt-reminder-more')?.remove();
}
function dismissReminder(key) {
  _active = _active.filter(x => x.key !== key);
  renderReminderStack();
}
function reminderCardEl(a, L) {
  const el = document.createElement('div');
  el.style.cssText = 'pointer-events:auto;display:flex;align-items:center;gap:12px;background:#1a5252;color:#fff;border-radius:12px;padding:10px 14px;box-shadow:0 6px 24px rgba(0,0,0,.28);width:700px;max-width:96vw;box-sizing:border-box;font-family:var(--font-sans);flex-shrink:0';
  el.innerHTML = `<span class="material-symbols-outlined" style="font-size:22px;flex-shrink:0">notifications_active</span>`
    + `<div style="min-width:0;flex:1"><div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${_esc(a.name)} — appointment in ${_leadLabel(L)}</div>`
    + `<div style="font-size:12px;opacity:.85">Starts ${_fmtTime(a.startMs)}</div>`
    + `${(a.svc || a.techName) ? `<div style="font-size:11.5px;opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${_esc([a.svc, a.techName].filter(Boolean).join(' · '))}</div>` : ''}</div>`
    + `<button style="flex-shrink:0;background:#fff;color:#1a5252;border:none;border-radius:8px;padding:7px 16px;font-weight:700;font-size:13px;cursor:pointer">OK</button>`;
  el.querySelector('button').onclick = () => dismissReminder(a.id + '@' + L);
  return el;
}
function renderReminderStack() {
  const host = document.getElementById('appt-reminder-banners'); if (!host) return;
  if (!_active.length) { clearReminderDom(); return; }
  let stack = document.getElementById('appt-reminder-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'appt-reminder-stack';
    stack.style.cssText = 'pointer-events:auto;display:flex;flex-direction:column;gap:8px;max-width:96vw';
    host.appendChild(stack);
  }
  const { visible, hiddenCount } = reminderView(_active, REMINDER_CAP);
  stack.innerHTML = '';
  visible.forEach(({ a, L }) => stack.appendChild(reminderCardEl(a, L)));
  // "+N more" chip below the stack when reminders overflow the cap (re-appended so it stays last).
  let more = document.getElementById('appt-reminder-more');
  if (hiddenCount > 0) {
    if (!more) { more = document.createElement('div'); more.id = 'appt-reminder-more'; more.style.cssText = 'pointer-events:none;font-size:11px;font-weight:700;color:#1a5252;background:#fff;border-radius:999px;padding:3px 12px;box-shadow:0 2px 8px rgba(0,0,0,.22)'; }
    more.textContent = `+${hiddenCount} more reminder${hiddenCount === 1 ? '' : 's'}`;
    host.appendChild(more);
  } else if (more) { more.remove(); }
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
