// ── Bootstrap ────────────────────────────────────────────────────────────────
// Wires the modular app: attaches handler functions to window (so the existing
// inline onclick= markup keeps working), defines navigation, subscribes the
// store to re-render on remote changes, and runs startup.

import './apptoken.js';   // §13 backend auth — installs the bearer-token fetch wrapper; keep FIRST
import * as reporter from './reporter.js';   // automatic error reporting — arm early so it catches boot-time throws
import './modal-guard.js';   // global backdrop-close guard (drag-select in a field no longer closes popups)
import * as store from './store.js';
import * as sync from './sync.js';
import * as session from './session.js';
import { APP_VERSION } from './config.js';
import * as utils from './utils.js';
import * as auth from './features/auth.js';
import * as photos from './features/photos.js';
import * as catalog from './features/catalog.js';
import * as sqCust from './features/square-customers.js';
import * as sqCat from './features/square-catalog.js';
import * as sqPos from './features/square-pos.js';
import * as staff from './features/staff.js';
import * as checkin from './features/checkin.js';
import * as statusMod from './features/status.js';
import * as queue from './features/queue.js';
import * as turns from './features/turns.js';
import * as reports from './features/reports.js';
import * as giftcards from './features/giftcards.js';
import * as settings from './features/settings.js';
import * as calendar from './features/calendar.js';
import * as floorplan from './features/floorplan.js';
import * as floorV2 from './features/floorplan-v2.js';   // v2 container layout engine (flag-gated, default OFF)
import * as theme from './features/theme.js';
import { applyGlassTheme, savedThemeId } from './features/theme.js';
import * as servicetime from './features/servicetime.js';
import * as chat from './features/chat.js';
import * as apptReminders from './features/appt-reminders.js';
import * as recovery from './features/recovery.js';
import * as audit from './features/audit.js';
import * as cashdrawer from './features/cashdrawer.js';
import * as sms from './features/sms.js';
import * as timeclock from './features/timeclock.js';
import * as fdSchedule from './features/fd-schedule.js';
import * as helcim from './features/helcim.js';
import * as quicksale from './features/quicksale.js';
import * as search from './features/search.js';
import * as boSync from './features/backoffice-sync.js';
import * as guide from './features/guide.js';
import * as receipt from './features/receipt.js';
import * as diagnostics from './features/diagnostics.js';
import * as waiver from './features/waiver.js';
import * as pricemenuEditor from './features/pricemenu-editor.js';
import * as support from './features/support.js';
import * as bubblePrefs from './features/bubble-prefs.js';
import * as notifications from './features/notifications.js';
import * as rebook from './features/rebook.js';
import * as checkinWb from './features/checkin-workbench-ui.js';   // v6.45 4-column check-in workbench (flag-gated)
import { syncBannerModel, syncBannerIcon, syncPillModel, makeSyncPillPainter } from './features/sync-banner.js';

// Expose every module's exports for inline onclick= handlers + cross-module glue.
[utils, auth, photos, catalog, sqCust, sqCat, sqPos, staff, checkin, statusMod, queue, turns, reports, giftcards, settings, calendar, floorplan, floorV2, theme, servicetime, chat, apptReminders, recovery, audit, cashdrawer, sms, timeclock, fdSchedule, helcim, quicksale, search, boSync, guide, receipt, diagnostics, waiver, pricemenuEditor, support, bubblePrefs, notifications, rebook, checkinWb]
  .forEach(ns => Object.assign(window, ns));
window.dispatch     = sync.dispatch;
window.calEventsFor = calendar.getCalEvents;

// Liquid-Glass theme (v6.29): apply the saved palette synchronously at module eval,
// before any await, so a non-default theme paints with the first frame (no flash of the
// Warm-Travertine defaults baked into :root). Guarded so a theme error never blocks boot.
try { applyGlassTheme(savedThemeId()); } catch (e) { try { reporter.reportError?.(e); } catch {} }
window.reportError  = reporter.reportError;   // so any module/inline code can log a silent failure
window.breadcrumb   = reporter.breadcrumb;

// ── Modal registry ────────────────────────────────
// Single source of truth for every dismissible modal/overlay + its close fn. Drives BOTH the
// Escape key (close the first open one) AND closeAllModals() on navigation (so a screen change
// never leaves an orphaned modal floating over the new screen / silently eating nav taps).
// `pin-modal` is handled separately in the Esc handler.
const MODAL_CLOSERS = [
  ['dup-guard-modal', queue.dupGuardCancel],   // sits ABOVE manual-modal — must close first on Esc
  ['tech-status-menu', turns.closeTechStatusMenu], ['group-assign-modal', queue.closeGroupAssignModal],
  ['manual-modal', queue.closeManualAdd], ['warn-modal', queue.closeWarnModal],
  ['turns-assign-modal', turns.closeTurnsAssignModal], ['turns-tech-modal', turns.closeTurnsTechModal],
  ['split-merge-modal', queue.closeSplitMergeModal], ['edit-services-modal', queue.closeEditServicesModal],
  ['staff-modal', staff.closeStaffModal],
  ['staff-photo-modal', photos.closeStaffPhotoModal], ['schedule-picker', staff.closeSchedulePicker], ['week-fill-modal', staff.closeWeekFill],
  ['edit-checkin-modal', queue.closeEditCheckin], ['customer-dir-modal', sqCust.closeCustomerDir],
  ['edit-customer-modal', sqCust.closeEditCustomer], ['photo-crop-modal', photos.closePhotoCrop],
  ['delete-txn-modal', reports.closeDeleteTxnModal], ['refund-modal', reports.closeRefundModal],
  ['gc-modal', giftcards.closeGcModal], ['fduser-modal', auth.closeFdUserModal],
  ['appt-modal', calendar.closeApptModal], ['historical-modal', reports.closeHistoricalModal],
  ['square-confirm-modal', sqPos.closeSquareConfirm], ['admin-code-modal', auth.closeAdminCode],
  ['date-picker-modal', reports.closeDatePicker], ['compare-menu', reports.closeCompareMenu],
  ['day-picker-modal', reports.closeDayPicker], ['txn-merge-modal', reports.closeTxnMergeModal],
  ['rpt-drill-modal', reports.closeDrillDown], ['cash-register-modal', cashdrawer.closeCashRegister],
  ['square-modal', () => { const m = document.getElementById('square-modal'); m.classList.add('hidden'); m.style.display = ''; }],
  ['global-search-modal', search.closeGlobalSearch],
  ['whatsnew-modal', () => closeWhatsNew()],
  ['numpad-modal', utils.numpadConfirm],
  ['bubble-info-popover', bubblePrefs.closeBubbleInfoPopover],   // W2-6: dismiss on nav/Esc so it never floats mis-anchored
  ['turns-display-pop', turns.closeTurnsDisplay], ['turns-export-pop', turns.closeTurnsExport],   // Turns toolbar pop-ups (Slice 4)
  ['floor-more-pop', turns.closeFloorMore],   // Floor Plan ⋯ menu (v6.56) — Edit layout
];
// NOTE: the Assign & Price parity chair picker (#ap-floor-ov) is deliberately NOT in MODAL_CLOSERS — it
// shows via the `.on` class, not `.hidden`, so the generic loop can't see it. Esc is routed through
// queue.apEscapeHandled() (below) and navigation force-clears it in closeAllModals().
// Generic force-hide on navigation (does NOT invoke each modal's close fn, so a programmatic/
// back nav isn't gated). User-initiated closes (Esc, backdrop tap, the X button) still run the
// per-modal logic, including the Edit Customer unsaved-changes guard.
function closeAllModals() {
  for (const [id] of MODAL_CLOSERS) {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden')) { el.classList.add('hidden'); el.style.display = ''; }
  }
  queue.apCloseFloor?.();   // the `.on`-toggled parity chair picker isn't in MODAL_CLOSERS — clear it here
  queue.apCloseTechAssign?.();   // same for the parity "tap a tech → pick guest/service" popup (#8)
}

// ── Navigation ────────────────────────────────────
// In-app back handling: the OS/browser back gesture used to reload the PWA
// (losing state). Instead we track screen history and return to the previous
// screen; back never unloads the page (we always keep a history entry to pop).
let _screenStack = [];
let _navBack = false;
function setupBackHandler() {
  history.pushState({ muse: true }, '');
  window.addEventListener('popstate', () => {
    const prev = _screenStack.pop();
    if (prev) { _navBack = true; goTo(prev); _navBack = false; }
    history.pushState({ muse: true }, '');
  });
}
function goTo(screenId, param) {
  // Unsaved-changes guard (price-menu editor) — a screen change (incl. the OS back gesture) while editing.
  if (window.pmEditorHasUnsaved?.() && window.pmGuardLeave) { window.pmGuardLeave(() => goTo(screenId, param)); return; }
  if (window.catalogHasUnsaved?.() && window.catalogGuardLeave) { window.catalogGuardLeave(() => goTo(screenId, param)); return; }
  closeAllModals();   // a screen change never leaves a modal orphaned over the new screen
  // The check-in workbench modal is intentionally OUTSIDE MODAL_CLOSERS (so showDashPanel's
  // closeAllModals can't close it on open, and Esc never closes the builder). A real screen change
  // (incl. the OS back gesture) must still tear it down — flushing notes + removing its document listeners.
  { const wb = document.getElementById('cwb-modal'); if (wb && !wb.classList.contains('hidden')) window.cwbClose?.(); }
  const prevScreen = document.querySelector('.screen.active')?.id;
  if (prevScreen && prevScreen !== screenId && !_navBack) {
    _screenStack.push(prevScreen);
    if (_screenStack.length > 30) _screenStack.shift();
  }
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId)?.classList.add('active');
  if (screenId !== 'screen-desk') chat.closeChat?.();   // chat is a dashboard overlay — never leave it open over the sign-in/kiosk screens
  window.scrollTo(0, 0);
  if (screenId === 'screen-checkin') {
    session.ui.currentCheckinType = param === 'appointment' ? 'appointment' : 'walkin';
    checkin.renderGuestsContainer();
    const label = document.getElementById('checkin-type-label');
    if (label) label.innerHTML = param === 'appointment'
      ? '<span class="inline-flex items-center gap-1"><span class="material-symbols-outlined" style="font-size:14px;color:#785a1a">calendar_today</span> Appointment Check-In</span>'
      : 'Walk-In Check-In';
  }
  if (screenId === 'screen-desk') { utils.updateDeskDate(); settings.initCalHoursSelectors(); maybeShowWhatsNew(); }
  if (screenId !== 'screen-checkin') checkin.renderKioskHandoff?.();   // a handoff deferred during a self-check-in re-shows once that screen closes
}

// ── "What's new" — one-time popup after a device loads a new version ──────────
// Shown on the staff dashboard (never the customer kiosk) when this device's last-seen version
// differs from the loaded APP_VERSION. Brand-new devices are recorded silently (no popup). Plain-
// English; add an entry (newest first) each release. To re-read it: window.showWhatsNew().
const WHATS_NEW = [
  { v: 'v6.61', items: [
    { icon: 'payments', t: 'Payroll preview — easier to read', d: 'In the off-by-default Payroll dashboard preview, each technician row now shows both the short name and the full (legal) name on one line, the type is a bit larger, and the table is tighter so there\u2019s less empty space.' },
  ] },
  { v: 'v6.60', items: [
    { icon: 'dashboard', t: 'Reports preview — small tweak', d: 'In the off-by-default Reports dashboard preview, the \u201CAsk about your data\u201D box is hidden for now while we keep refining the layout.' },
  ] },
  { v: 'v6.59', items: [
    { icon: 'payments', t: 'New Payroll dashboard (preview)', d: 'The redesigned Reports preview now includes Payroll: a row of key figures (total payroll, cash needed, checks, deductions, service billed), a clean one-row-per-technician table (billed, check, cash, total paid), the front-desk hourly table, a cash-vs-checks payout split, and who\u2019s clocked in. Right-click or double-click a Check or Cash cell to override, same as before. It\u2019s part of the same off-by-default Reports preview.' },
  ] },
  { v: 'v6.58', items: [
    { icon: 'dashboard', t: 'New Reports dashboard (preview)', d: 'A redesigned Reports tab is being tested behind the scenes: the same numbers in a compact single-screen dashboard \u2014 a row of key figures on top, then the revenue chart, payment tenders and drawer on the left, the staff breakdown in the middle, and services, gift cards and retail/fees on the right. It is off by default while we try it out.' },
  ] },
  { v: 'v6.57', items: [
    { icon: 'view_week', t: 'Floor Plan — wider technician column', d: 'The technician rotation column on the left of the Floor Plan is now wider, so the technician cards are easier to read at a glance.' },
  ] },
  { v: 'v6.56', items: [
    { icon: 'timer', t: 'Technician cards show a live service timer', d: 'Each technician\u2019s card on the Turns board and the Floor Plan roster now shows how long they\u2019ve been on their current service versus their usual time for it (green when on pace, red when running long) — the same timer the customer cards already show.' },
    { icon: 'dashboard_customize', t: 'Floor Plan toolbar matches the Turns toolbar', d: 'The buttons along the top of the Floor Plan now sit in the same places as the Turns tab: Display, a \u2022\u2022\u2022 menu, Technicians, and Quick Sale. \u201CEdit layout\u201D moved into the \u2022\u2022\u2022 menu. Check in a walk-in by tapping an empty chair, or with the \u201C+ Check In\u201D button up top.' },
  ] },
  { v: 'v6.55', items: [
    { icon: 'chair', t: 'Floor plan — clearer chair cards', d: 'The card on each chair in the floor plan now reads from across the room: a bigger guest name, each service shown with its technician in its status colour (green = in service, amber = waiting) instead of a small pill, and two quick timers — how long the guest has been in that chair, and how long each service has run versus the technician\u2019s usual time (it turns red when it\u2019s running long). The waiting list on the right is unchanged.' },
  ] },
  { v: 'v6.54', items: [
    { icon: 'view_agenda', t: 'Waiting list — a cleaner look', d: 'The waiting list no longer shows a small coloured circle with the guest\u2019s initial next to their name. The card already shows the guest\u2019s status by its own colour and the pills on each service, so the extra bubble wasn\u2019t adding anything — the list just reads a little cleaner now. Nothing else about the card changed.' },
  ] },
  { v: 'v6.53', items: [
    { icon: 'dashboard_customize', t: 'Floor Plan preview — the Layout Studio is easier to arrange', d: 'More control while you set up the new Floor Plan (still an opt-in preview, off until we turn it on for the salon). In “Edit layout” you can now rename a category and give a brand-new category its own name, rename each chair from a list in the panel, and resize a zone to match any other zone — tap “Match width” or “Match height”, then tap the zone you want it to match. Drag a chair onto an empty spot to move it (now with a little grip handle so it’s easy to spot), change a zone’s category to convert its chairs to that type, and delete a category you no longer need. In the preview’s floor view the zone title bars are gone for a cleaner look — each chair still shows its own code and colour.' },
  ] },
  { v: 'v6.51', items: [
    { icon: 'dashboard_customize', t: 'New Floor Plan (opt-in preview) — a tidier, self-arranging floor', d: 'A redesigned Floor Plan is now available to try. Instead of free-floating chairs, stations sit in neat zones (a Pedicure block, a Manicure block, and so on) that tile the screen with no gaps and never scroll, so the whole floor is always in view. Each guest shows as one card on their chair — the same card you see on the Turns board, with all their services stacked — and down the left is your technician roster, with a Waiting / In Service / Done list on the right. You still check a walk-in in by tapping an empty chair, drag a technician onto a chair to assign them, and drag a guest’s card to move them. “Edit layout” opens a Layout Studio where you can set each zone’s rows and columns, drag the dividers between zones, add or remove zones, and recolour categories — your arrangement is saved to the device you set it on. This is a preview, off by default: to try it on one device, add ?floorv2=1 to the web address on that device (and ?floorv2=0 to turn it back off). Nothing changes for anyone else until we turn it on for the whole salon.' },
  ] },
  { v: 'v6.49', items: [
    { icon: 'notifications_active', t: 'Appointment reminders are now a tidy toast', d: 'When several appointment reminders come due close together, they no longer fill the screen. You’ll see one compact card in the top-right corner — the soonest appointment — with the next few stacked neatly behind it and a small “+N more · Click to expand” tag. Tap the card to expand the full list and clear reminders one at a time, or use “Close all” to clear them all at once. Nothing disappears on its own: each reminder waits for you, and as you clear the front one the next-soonest slides forward.' },
  ] },
  { v: 'v6.46', items: [
    { icon: 'point_of_sale', t: 'New Assign & Price screen — matches the check-in screen', d: 'Assigning a technician and pricing a ticket now opens the same clean layout as the new check-in screen. Your technicians run down the left in turn order with the next-up tech marked — tap a technician to assign them, or tap a chair to seat someone. The service menu is next, each guest’s services and pricing sit in the middle, and the notes panel is on the right. From that notes panel you can now update the customer’s first name, last name and phone, set a preferred hand or pedi tech, read and add their customer note, and see their last three visits. Tap a service’s price to see its details. Everything about how a ticket is priced and paid works exactly as before — only the layout changed. If you ever want the old Assign & Price box back on one device, add ?apparity=0 to the web address on that device.' },
  ] },
  { v: 'v6.45', items: [
    { icon: 'groups', t: 'New check-in screen — handle a whole party on one page', d: 'Checking a guest in (or a group) now opens a single “Check In Guest / Party” screen with everything in one place: your technicians down the left in turn order (the next-up tech is marked), the service menu, each guest’s details in the middle, and a wider notes panel on the right. You can check in up to four people on one ticket, with a tab across the top for each person. The notes panel gives the customer note the most room, shows this visit’s note, and lists their last three visits, and the “preferred tech” pickers list your whole team in alphabetical order since that’s a lasting preference. If you ever want the old check-in box back on a device, add ?checkinwb=0 to the web address on that device.' },
  ] },
  { v: 'v6.44', items: [
    { icon: 'admin_panel_settings', t: 'Settings is now the “Admin” hub — pick a category, then the setting', d: 'The Settings tab is now called Admin and is laid out in three columns: the list of categories on the left, the menu for the category you pick in the middle, and the setting itself on the right. Only the right-hand side scrolls, so the menus never slide off the screen on a long list. Your customer directory now lives inside Admin as its first category. Nothing from the old Settings was taken away — every tool is still here, just easier to find. Admin reopens to wherever you were last, and the search box up top jumps to any setting across every category.' },
  ] },
  { v: 'v6.43', items: [
    { icon: 'calendar_month', t: 'The calendar now has a clean white background', d: 'The appointment grid used to sit on the same warm stone colour as the rest of the app, which made bookings and the empty spaces harder to pick out. The bookable area is now a clean white sheet, so your appointments stand out and it’s clearer where to tap to start a new one. The time column down the side and the technician names across the top keep their warm tint to frame it.' },
  ] },
  { v: 'v6.42', items: [
    { icon: 'mouse', t: 'Rest the mouse on any Turns card to find that customer', d: 'On the desk computer, keep the mouse on any Turns card — on the board or in the list on the right — and that customer, or their whole party, stands out wherever their cards are while the rest of the board fades. It works for one service or several, with one technician or several. One exception: a customer on their own whose only service is already paid has left the list, so their card just lifts.' },
  ] },
  { v: 'v6.40', items: [
    { icon: 'mouse', t: 'Point at a Turns card to find its group', d: 'On the desk computer (with a mouse), a Turns card lifts a little when you point at it. Keep the mouse on a card with a party letter (A, B…) or a 1/2 chip: the rest of that group stands out and the other cards on the board fade. This works from the list on the right too. Move the mouse away and the board goes back to normal. Tapping with a finger works as before.' },
  ] },
  { v: 'v6.39', items: [
    { icon: 'sync', t: 'The top bar stays still when you save', d: 'Saving a change — like a Card info switch in Display — briefly turned the “Live” sign into “Syncing · 1”, which nudged the whole top bar sideways for a moment. An everyday save now leaves the bar alone; “Syncing” appears only if a save is still going after about a second. Offline and save problems still show straight away.' },
  ] },
  { v: 'v6.38', items: [
    { icon: 'tune', t: 'Display: no more number, nothing cut off', d: 'The number on the Turns Display button is gone — it wasn’t clear what it meant. The board still shows what is hidden: “2 Off techs hidden” under the last row, and missing $ totals or card details. The Display pop-up also no longer cuts off the Hide Off techs switch: a longer description now wraps onto a second line.' },
  ] },
  { v: 'v6.37', items: [
    { icon: 'tune', t: 'A calmer Turns toolbar', d: 'On the iPad (landscape) and the desk screen the Turns toolbar is now one row: the switcher and the date on the left, then Display, ⋯, Technicians and Quick Sale. On Turns, the Card info, Appointments, Totals and Off techs buttons are now switches inside Display (Totals is called “Tech $ totals”, Appointments “Upcoming appointments”), and text size moved there from Settings. A number on Display means a setting is hiding something right now. CSV and PDF are under ⋯. The New Entry button is gone: to add a guest, use the “+ Check In” button at the top. Floor Plan and Queue get the same look and keep their Card info button.' },
    { icon: 'event_upcoming', t: 'Upcoming appointments on one line', d: 'The Upcoming row shows each booking on one line: time, guest, technician and a tag (red “Late · 12m”, blue “Soon · 8m”, otherwise the service). Tap one to open the appointment. The number beside “Upcoming” says how many are left today.' },
    { icon: 'counter_5', t: 'A count on the Queue tab', d: 'The Queue tab in the switcher shows how many guests are waiting or in service (guests waiting to pay are not counted). You see it on Turns, Floor Plan and Queue.' },
    { icon: 'visibility_off', t: 'You always know when Off techs are hidden', d: 'When Display hides Off techs, the board says “2 Off techs hidden” under the last row, with a one-tap Show. The “recessed lane” look was retired, so every iPad now shows the divider line.' },
  ] },
  { v: 'v6.36', items: [
    { icon: 'groups', t: '“Assign to” now follows “Next”', d: 'On the Turns board, the “Assign to” button on a waiting customer now names the technician who carries the “Next” mark, so the two finally agree. Before, regular services skipped technicians who have waxing on their service list, so “Next” kept pointing at someone the button never picked. Those technicians now take regular customers in turn like everyone else — so a wax customer may now wait a little longer when all the waxing technicians are busy. Several waiting customers can show the same name: that is whoever is Next, and as soon as you assign one, the others move on to the next technician. The button still names someone else when the customer’s preferred technician is free, when the “Next” technician doesn’t do that service, for a customer’s second and later services (each gets a different technician), and for waxing and other add-ons (the free technician who can do it with the fewest turns, then the fewest add-ons). You can always change it in the Assign & Price window.' },
    { icon: 'star', t: 'A gold ★ on the button means a preferred technician', d: 'When the button is naming the customer’s preferred technician it now reads “Assign to ★ Sarah H”, with the same gold ★ you see beside their name on the card.' },
  ] },
  { v: 'v6.35', items: [
    { icon: 'text_fields', t: 'One new typeface everywhere', d: 'The whole app — the dashboard, the check-in screen, the technician phone app and the reports page — now uses one font, Barlow, instead of two. Capital letters and numbers are the same height as before; the lowercase letters are a little narrower, so there is more room on each line, and bold text (buttons, dollar amounts, column headings) is now a true bold. Receipts, the printed price menu and PDFs look exactly the same.' },
    { icon: 'font_download', t: 'The font now ships with the app', d: 'Barlow is saved with the app instead of being fetched from Google each time. The first screen after updating can flicker for a moment while it loads; after that it opens instantly. The small icons still need the internet, as before.' },
    { icon: 'info', t: 'Works best on iPadOS 17 or newer', d: 'On an older iPad the text can look about 4% smaller than intended. If anything looks too small, too light or cut off, tell us which screen.' },
  ] },
  { v: 'v6.34', items: [
    { icon: 'groups', t: 'A new look for the Turns board', d: 'Each technician is now one tidy row. The round picture shows their status — green for available, red for working now, amber for on a break, grey for off, blue for assigned — and tapping it still opens the status menu. Their turn count, a “?” when a service has no price yet (or “+b” bonus turns) and the add-on count sit in a small square beside their name, always in the same spot. The technician who is up next carries a “Next” mark, and you can drag the line beside the names to make that column wider or narrower.' },
    { icon: 'view_list', t: 'One list of customers on the right', d: 'Waiting, In Service, and Done & Awaiting price now sit in a single list that scrolls together, with the amount billed today at the bottom. Press “Assign to” and a technician’s name to give a waiting customer to the suggested technician (the Assign & Price window opens right after), or drag the customer onto a technician’s box. Dragging near the top or bottom edge now scrolls the board for you, which helps when you have many technicians.' },
    { icon: 'style', t: 'Clearer customer cards', d: 'Cards take their color from the service status, with a short word at the bottom right — Assigned, Pay, Price or Paid — so you can see the next step at a glance. Past days look the same way. Everything is explained under your name → Color key.' },
  ] },
  { v: 'v6.33', items: [
    { icon: 'verified_user', t: 'A safety question before the time-clock station is replaced', d: 'In Settings → Pay Period, “Make this device the station” now asks you to confirm when a different device is already saved as the station — because replacing it means staff can clock in and out only on the new device. It also tells you if anyone is clocked in right now. Setting a station for the first time works exactly as before, with no extra step.' },
  ] },
  { v: 'v6.32', items: [
    { icon: 'schedule', t: 'Admins: a shortcut on the time-clock notice', d: 'If you’re signed in as an admin on a device that isn’t the time-clock station, the “Time clock” notice (in your name menu) used to tell you to “ask an admin.” It now gives you an “Open Settings” button that goes straight to Settings → Pay Period, where the station is set. Only make a device the station if it really is the salon’s front-desk device — doing so replaces the current station. Front-desk staff and managers see the same notice as before, and nothing about clocking in or out has changed.' },
  ] },
  { v: 'v6.31', items: [
    { icon: 'web_asset', t: 'A cleaner top bar — and the connection light now matches the banner', d: 'The top bar is now its own floating glass strip, with each page lined up neatly underneath it — the white band that used to sit behind the tabs and toolbars is gone. Nothing was removed: the tabs, search, bell, chat and your name button all work the same, and “+ Check In” now sits at the far right. The small connection light next to the search button also uses the same colors as the banner above it: green = live, blue = sending your changes, amber = working offline (or a sign-in is needed), and red ONLY when a change failed to save. Before, the light turned red whenever the internet dropped while the banner stayed amber, which made a normal offline moment look like an error. On the iPad, “+ Check In” keeps its label in landscape. The Floor Plan is unchanged in this update.' },
    { icon: 'system_update', t: 'The version number moved onto your name button', d: 'The app version now sits on your name button at the top right. Tapping that button opens your menu exactly as before. When an update is ready, the version shows a ↻ and gently pulses, and the first row of the menu becomes “Update to v…” — tap it to update. The automatic “Update available” prompt and the bell entry still work too.' },
    { icon: 'schedule', t: 'Fixed: the bell’s “Time-clock station changed” alert', d: 'Tapping that alert in the bell used to do nothing. It now opens the time-clock notice right under your name button, with its “Fix in Settings” and “Dismiss” buttons.' },
  ] },
  { v: 'v6.30', items: [
    { icon: 'point_of_sale', t: 'Sales: transactions as a clean table', d: 'Sales → Transactions is now a table, like a spreadsheet: one row per ticket with the guest, their services, how they paid and the amount lined up in columns. A group that checked out together shows as a single “Party of N” row — tap it to see each person. A bar above the table shows the day’s Net Total and Total Collected, using the same math as the Reports tab. The app also now sits in one fixed frame, so the top bar always stays in view while the content scrolls underneath it.' },
  ] },
  { v: 'v6.29', items: [
    { icon: 'palette', t: 'A fresh look for the Sales screen — and color themes you can choose', d: 'The Sales screen (Transactions + Gift Cards) has a new “liquid glass” look: soft frosted panels and buttons over a warm background, with the work area centered instead of stretched edge-to-edge on a wide screen. Nothing moved or changed what it does — it’s the same buttons in the same places, just easier on the eyes. You can also pick the whole app’s color palette yourself: go to Settings → Business → “Color Palette & Glass” and choose from five looks (Warm Travertine is the new default). Your choice is remembered on that device. Your status colors — amber Waiting, green In Service, and so on — are untouched. This is the first screen in a gradual refresh; the other tabs keep their current look until we get to them.' },
  ] },
  { v: 'v6.28', items: [
    { icon: 'card_giftcard', t: 'Clearer Gift Cards page', d: 'The Gift Cards page is easier to read: the original value and the current balance each sit in their own column (with the amount used shown right under the balance), instead of being crammed together — and dollar amounts show proper commas (e.g. $1,500) with no more stray “-$0.00.” There’s also a new “Hide $0” switch at the top to tuck away fully-used cards so only active balances show.' },
  ] },
  { v: 'v6.27', items: [
    { icon: 'sticky_note_2', t: 'Fixed: notes typed in Assign & Price now save', d: 'A bug from v6.24 meant that when the front desk typed a customer note (allergies, preferences) or a “note for this visit” directly in the Assign & Price window, the text looked accepted but was quietly dropped when the window closed. Those notes now save correctly again. (Notes added at check-in or from Edit Customer were never affected.) If you entered any Assign & Price notes over the last few days and they went missing, you’ll need to re-enter them.' },
  ] },
  { v: 'v6.26', items: [
    { icon: 'touch_app', t: 'Dragging a tech on the floor no longer starts the service', d: 'When you drag a technician onto a waiting customer on the floor plan, it now just seats the tech next to them — the service stays “Waiting” (amber) instead of jumping straight to “In Service.” The front desk starts the service when the work actually begins: open the ticket and tap the status pill (or the ▶ on the queue row). The turn still counts toward the tech’s rotation the moment you drop them in. This also means a technician can no longer start a service from their own phone — starting is now a front-desk action for every customer, however they were assigned. And a tech who’s been given a customer but hasn’t started yet now shows a blue “Assigned” tag (instead of green “Available”) on the floor and turns board, so it’s clear at a glance they already have someone.' },
  ] },
  { v: 'v6.25', items: [
    { icon: 'event_repeat', t: 'Book next appointment — the same setup, prefilled', d: 'When you book a customer’s next visit (from the checkout prompt or the calendar button on a queue card), the New Appointment form now opens already filled in with the same setup they just finished — the whole group, each person’s services, and the same technician for each service. For a rebook of the identical visit you usually just pick the day and time and save. Everything stays editable: change a service, swap a technician, or remove a guest. Tapping the button on any member of a group books the whole group together, with the main customer on top. Heads-up: the appointment length still starts at 60 minutes, so widen it if the party needs a longer block.' },
  ] },
  { v: 'v6.23', items: [
    { icon: 'view_column', t: 'Less scrolling on multi-customer tickets + roomier check-in notes', d: 'In Assign & Price, each customer’s note and visit history now sit to the RIGHT of their services (instead of below), so a multi-person ticket takes far less scrolling on a desktop. And when checking in 3–4 people at once, the notes panel is now wide enough to show up to four people side by side before it needs to scroll. (Both are tuned for desktop first; on a narrow screen or iPad they stack as before.)' },
  ] },
  { v: 'v6.22', items: [
    { icon: 'sell', t: 'Gift-card promos: sell a gift card at a discount', d: 'You can now run a gift-card promo — e.g. sell a $100 card for $90. When you ring up a gift card on the Gift Cards page or in Quick Sale, there’s a new Discount field (enter a dollar amount or a percent). The card still loads its full value for the customer; you just collect the discounted price. Everything counts correctly: the payment screen, the cash drawer, the receipt, and the reports (a new “Gift discounts given” line shows what you gave away, while “Gift Cards Sold” stays at full value). For a truly free card, use the “No charge — just register the card” option as before.' },
  ] },
  { v: 'v6.21', items: [
    { icon: 'event_upcoming', t: 'Book next appointment — bigger prompt + a button on every queue card', d: 'The “Book next appointment” prompt at checkout now appears large and centered on the screen (over a dimmed background) so it’s easy to see — tap “Not now” or anywhere outside it to dismiss. You can also start a booking any time: every customer card in the Queue now has a calendar button that jumps straight to the Calendar to book that customer’s next visit, with their name and phone filled in.' },
  ] },
  { v: 'v6.20', items: [
    { icon: 'edit_calendar', t: 'Front-desk schedule: build it, then publish when it’s ready', d: 'The front-desk schedule now works like a draft. You can edit next week (and the week after — you see two weeks at once) without staff seeing it change; a “N unpublished changes” badge shows what’s pending, and your edits only go live to staff when you tap “Publish changes.” Tap “What staff see” to preview the published version any time, or “Discard” to throw away the draft. Staff now see the next 4 weeks of their schedule on their phone. Heads-up: the old “Every week” button is now “Repeat next 4 weeks” — instead of setting a permanent repeating pattern, it fills in the next four weeks, so re-run it when you want to extend further. If you ever leave edits unpublished, the notification bell reminds you.' },
  ] },
  { v: 'v6.19', items: [
    { icon: 'event_upcoming', t: 'Book the next appointment right at checkout', d: 'After a service is paid, a prompt now offers to book that customer’s next visit while they’re still at the desk. Tap “Book next appointment” and it jumps to the Calendar with a banner showing who you’re booking — click any open time and the New Appointment form opens with their name and phone already filled in; you just pick the service and time. The banner stays until you save the booking or close it (if they changed their mind). Gift-card, retail, and Quick Sales never prompt. You can turn the prompt off in Settings → Workflow → Checkout Rebooking.' },
  ] },
  { v: 'v6.18', items: [
    { icon: 'notifications', t: 'One notification bell for everything', d: 'A new bell in the top bar gathers every pending thing in one place — new support tickets, replies to your tickets, unread chat, overdue tasks, a time-clock heads-up, and app updates — each in plain language and tappable straight to where it lives. It also surfaces two things that used to be silent: overdue tasks, and a red alert if a sale or change didn’t save to the cloud (so it never slips by). The old mystery red dot on Settings is gone — the bell explains itself. Managers now also see the “didn’t save” alert and can open Data Recovery.' },
  ] },
  { v: 'v6.17', items: [
    { icon: 'point_of_sale', t: 'Quick Sale is now on every board view', d: 'The Quick Sale button (for selling a retail item or gift card with no service) used to live only on the Queue view. It now also sits on the Turns and Floor Plan views — next to “New Entry” / “Check in” — so you can ring up a retail sale from whichever board you’re on.' },
  ] },
  { v: 'v6.16', items: [
    { icon: 'redeem', t: 'Gift-card sales from the Gift Cards page now get counted', d: 'When you sell a gift card from the Gift Cards page and take payment (cash, card, or Zelle), it now goes through the normal checkout — so the money lands in the cash drawer, shows on your sales reports, and card payments reconcile. Before, a gift-card sale made this way wasn’t being recorded. (Quick Sale already worked correctly.)' },
  ] },
  { v: 'v6.15', items: [
    { icon: 'sticky_note_2', t: 'Fixed editing & deleting technician notes', d: 'On a technician’s Notes / Preferences, tapping the edit (pencil) or remove (✕) button would just close the popup without saving. Those buttons now work — you can edit a note in place or remove it.' },
  ] },
  { v: 'v6.14', items: [
    { icon: 'notifications', t: 'Fixed the notification icon on Android', d: 'Push notifications were showing a blank white box on some Android phones. The small notification icon is now a clear Muse badge — an “M” on a green badge.' },
  ] },
  { v: 'v6.11', items: [
    { icon: 'help', t: 'Help screen for turning on notifications', d: 'When notifications are blocked on a phone, the staff app now pops up clear step-by-step instructions for switching them back on — tailored to whether it’s installed as an app or opened in Chrome, and it flags the Android/Samsung “remove permissions if unused” setting that silently turns alerts off for apps that haven’t been opened in a while.' },
  ] },
  { v: 'v6.10', items: [
    { icon: 'lock_open', t: 'Fixed staff-app sign-in (especially on Android)', d: 'Some devices could get stuck on “Incorrect PIN” even with the right PIN, when the device’s saved staff list had fallen out of date. Sign-in now always double-checks with the server, so a valid PIN always gets in.' },
    { icon: 'notifications_active', t: 'Technician notifications register more reliably', d: 'When a technician signs in, the app now sets up push notifications after their session is confirmed — so assignment and chat alerts reliably turn on instead of silently failing to register on some phones.' },
  ] },
  { v: 'v6.09', items: [
    { icon: 'confirmation_number', t: 'Support tickets now have a number', d: 'Every Help & Feedback ticket now shows a number like #261105-01 in the ticket list, the conversation, and the manager’s Support inbox — so a ticket is easy to recognize, even after a reply bumps it to the top of the list.' },
    { icon: 'done_all', t: 'No more duplicate support tickets', d: 'Sending a help ticket can no longer accidentally create two if the Send button gets tapped twice or the connection is slow — each ticket is filed once. (Replying to a ticket never created a new one; a duplicate that already existed was just being bumped to the top with today’s date, which looked new.)' },
  ] },
  { v: 'v6.08', items: [
    { icon: 'view_sidebar', t: 'Tidier turn counters on iPad', d: 'On tablets, each technician’s per-service turn counter now sits inside the main turn box instead of a separate column, and only the first one is shown to save space. The other services are still counted — they roll into the “+Nb” bonus number so your turn totals stay accurate — and the full per-service breakdown still shows on a desktop or laptop.' },
  ] },
  { v: 'v6.07', items: [
    { icon: 'view_sidebar', t: 'Hide the Active list on iPad for a bigger board', d: 'The Turns “⋯ More” menu now has an “Active list” toggle. Hide it and the side panel shrinks so the technician board gets more room; show it to bring the in-service list back. Per device, iPad only.' },
    { icon: 'more_horiz', t: 'Clearer settings in the Turns “⋯ More” menu', d: 'The Appointments / Totals / Off-techs options in the iPad Turns “⋯ More” menu now show their “Shown” setting in bold teal so you can tell at a glance what’s on, and the menu scrolls if it ever runs past the screen on a small window.' },
  ] },
  { v: 'v6.06', items: [
    { icon: 'more_horiz', t: 'A tidier Turns toolbar on iPad', d: 'On tablets, the Turns tab toolbar is now a single clean row. The view switcher, date arrows, Technicians, and New Entry stay out front; Appointments, Totals, Off-techs, and the CSV/PDF exports moved into a “⋯ More” menu (the three view options show “Shown/Hidden” so you can tell their setting at a glance). The board also tucks up flush under the slimmer header. Nothing changes on a desktop or laptop.' },
  ] },
  { v: 'v6.05', items: [
    { icon: 'tablet', t: 'A cleaner, shorter header on iPad', d: 'On tablets the top bar is now slimmer and less crowded, so the main tabs no longer get cut off. Chat, Help, and the Customer-screen button moved into the menu behind your profile photo — and if you have unread chats or help replies, a small red number shows on your photo so you never miss them. Search, your tabs, the sync dot, and the version/reload badge all stay right where they were. Nothing changes on a desktop or laptop.' },
  ] },
  { v: 'v6.04', items: [
    { icon: 'sync', t: 'A device that truly needs sign-in now stops cleanly', d: 'Building on the last update: the server can now tell the difference between a real sign-out (a staffer was removed, or a sign-in expired) and a brief connection hiccup on our end. When it’s a real sign-out, the device stops its reconnect loop and shows “Sign in needed” — no more quiet retrying in the background — and reconnects the instant you enter your PIN. When it’s just a hiccup, the device keeps trying and heals itself on its own, so a working device is never wrongly signed out over a momentary blip.' },
  ] },
  { v: 'v6.03', items: [
    { icon: 'sync', t: 'Signed-out devices stop hammering the connection', d: 'When a device needs sign-in — a staffer was removed, or the connection dropped — it no longer keeps retrying every few seconds without end. It settles into a quiet background check, recovers on its own if it was only a short hiccup, and reconnects instantly the moment you enter your PIN.' },
  ] },
  { v: 'v6.02', items: [
    { icon: 'lock_person', t: 'Removing staff now fully cuts off their access', d: 'When you deactivate or remove a technician, or delete a front-desk user, their access is severed immediately: their phone stops getting chat and assignment notifications, their sign-in is revoked, and if the app is open on their device its live feed is cut off right away. Before, a removed person could keep receiving message notifications and, if their app stayed open, keep seeing live updates until it happened to disconnect. Their device now simply shows “Sign in needed.”' },
  ] },
  { v: 'v6.01', items: [
    { icon: 'spellcheck', t: 'Consistent wording: finished services say “Done”', d: 'A finished service now reads “Done” everywhere — the Queue group, the Assign & Price status, the Turns board, the tech app, and the Calendar — instead of saying “Complete” in some places and “Done” in others. Same status, just one word for it. (Appointments still say “Completed,” and the check-in waiver button is unchanged.)' },
  ] },
  { v: 'v6.00', items: [
    { icon: 'event_seat', t: 'Assign a tech & seat right at check-in', d: 'When you check someone in, each service you pick for them now has its own “tech” and “seat” picker. Choose a tech and that service arrives already assigned to them (and to a seat, if you pick one) — it counts their turn right away, just like assigning in Assign & Price. Leave it blank and it’s unassigned exactly like before, so nothing changes for a normal walk-in. A few touches: the seat picker turns on once you pick a tech, a seat that’s already taken shows “(occupied)” (you can still override), and the tech list is your checked-in technicians. This replaces the old single “Appointment → one tech” picker with a per-service one that works for every check-in.' },
  ] },
  { v: 'v5.99', items: [
    { icon: 'star', t: 'Set a customer’s preferred technician', d: 'When you check a customer in, there’s now a “Preferred tech” picker in their box. Pick who they like and it’s saved to that customer — so next time it’s already filled in, and a “★ Prefers Anna” badge shows on their queue card, the Assign & Price screen, and the Turns board. When you’re assigning, the turn suggestion puts their preferred tech forward first — but only if that tech is free, not on break, and can do the service; otherwise it quietly falls back to the normal fair rotation. It never forces an assignment and never changes anyone’s turn count. A couple of nice touches: it still shows your existing “usually with…” hint when it’s a different tech, and if two guests check in on the same phone number they share one preference (shown read-only on the second guest).' },
  ] },
  { v: 'v5.98', items: [
    { icon: 'sticky_note_2', t: 'Assign & Price notes now match the check-in — one box per guest', d: 'The Notes area in Assign & Price now looks like the check-in box, with three sections for each guest on the ticket: their saved Customer note, their Last 3 visits, and a Note for this visit. On a party of 2–3 everyone gets their own box, so a note you type for the second guest is saved to that person (not the first). The customer note follows them everywhere (check-in, Edit Customer, the Customers tab), the visit note rides along to the receipt and reports, and if a guest has no phone on file the customer-note box tells you to add a number first (so a note can’t quietly go nowhere). If two guests share the same phone, the second shows the shared note read-only so they can’t fight each other.' },
  ] },
  { v: 'v5.97', items: [
    { icon: 'view_agenda', t: 'Hide card details you don’t need (your own setting)', d: 'There’s a new “Card info” button on the Turns, Floor Plan, and Queue toolbar (same spot on all three). Tap it and you can uncheck Service time, Technician, and/or Service to hide those bits from the customer cards and declutter the board. It’s your own setting — it follows you to any device you sign in on and doesn’t change what anyone else sees. Everything is shown by default until you turn something off, and the customer’s name, wait time, status color, price, and station always stay. (Heads-up: “Service time” has nothing to hide on the Turns waiting/active cards, since those don’t show a per-service time — it affects the Floor tiles, the tech columns on the Turns board, and the Queue rows.)' },
    { icon: 'swap_vert', t: 'Turns / Floor Plan / Queue switcher is in one consistent spot', d: 'The three-way switcher at the top of the Floor tab now sits in the exact same place and size on all three views (Turns, Floor Plan, Queue), instead of drifting to the center on the Floor plan. Small thing — it just makes hopping between the three feel steady.' },
  ] },
  { v: 'v5.96', items: [
    { icon: 'swap_vert', t: 'Turns board polish', d: 'A few front-desk tweaks: (1) a tech who’s “Next up” now keeps their real status showing (Available / On break / Working now) with a small ↑ flag + teal highlight, instead of the status being hidden. (2) New “Off techs” button in the Turns toolbar hides technicians who’ve clocked out, so the board shows just who’s working — per device, tap again to show them (and anyone still finishing a customer always stays visible). (3) The general bonus counter and the per-service bonus counters are always the same width and resize together. (4) Tapping a tech’s photo opens a wider menu that lists what they can/can’t do in two columns, so long service lists don’t scroll.' },
  ] },
  { v: 'v5.95', items: [
    { icon: 'sort', t: 'Paid customers sort by checkout time', d: 'In the Queue tab, the “Paid Today” list now shows customers in the order they checked out — the most recent checkout on top — instead of by when they checked in. So whoever you just rang up sits right at the top. The other groups (Waiting, In Service, Complete) are unchanged.' },
  ] },
  { v: 'v5.94', items: [
    { icon: 'drag_pan', t: 'Smarter drag-to-assign on the Turns board', d: 'Drag a waiting guest onto a tech and you now pick which of THAT guest’s services goes to them — so when two people in the same party both have “Manicure,” picking one no longer fills in the other. If the guest has only one service it just assigns. Drag a guest who’s already with one tech onto another tech to MOVE a service over (it asks which one). You get a quick heads-up if the tech is on break, doesn’t usually do that service, or it’s already done — all in one confirm. Already-paid services stay put. Reordering a tech’s own turns is unchanged.' },
  ] },
  { v: 'v5.93', items: [
    { icon: 'palette', t: 'Color key moved to your account menu', d: 'The color legend that used to sit at the top of the Turns board is gone, giving the board more room. You can still look up what every color and badge means anytime: tap your name (top-right) → “Color key.”' },
    { icon: 'receipt_long', t: 'Transactions: filters & totals stay pinned', d: 'On the Transactions screen, the date/controls row and the “Showing… tickets · Net Total” bar now stay fixed at the top while only the list of sales scrolls — so you never lose the filters or the running total as you scroll.' },
    { icon: 'person_add', t: 'Check-in: the Add to Queue button stays put', d: 'When you’re adding a big group, the “Add Guest” title and the “Add to Queue” button now stay fixed while the list of guests scrolls between them — the button is always one tap away. (The “no signed waiver” warning moved up next to the button so it can’t scroll out of view.)' },
    { icon: 'notifications_off', t: 'No appointment reminders on the kiosk screen', d: 'Appointment reminders no longer linger on the public check-in screen after you sign out, and a device set as your dedicated kiosk won’t show staff reminders at all.' },
  ] },
  { v: 'v5.92', items: [
    { icon: 'tag', t: 'Add-on counters only show for techs who do that service', d: 'The per-service add-on counters now appear on a tech’s row only for the services that tech actually does (based on their service menu). A tech who doesn’t do a service won’t show a counter for it — a tech with no menu set still shows all of them. If a tech is ever assigned an add-on they don’t normally do, it still counts in their “+b” total so nothing is missed.' },
  ] },
  { v: 'v5.91', items: [
    { icon: 'tag', t: 'Separate counters for your top add-ons', d: 'Give your busiest add-ons (like wax or lashes) their own tally next to each tech’s turn count on the turns board, so you can see at a glance who’s done how many. Turn it on in Settings → Turn Rules → “Separate counters for always-bonus add-ons.” It shows your first 3 always-bonus services; their bonus turns move out of the “+b” total into their own column (the floor plan matches). Your turn counts don’t change, and the printed turn reports still total all bonus the same as before.' },
  ] },
  { v: 'v5.90', items: [
    { icon: 'save', t: 'Edit your whole Services (and Retail Items) list, then Save once', d: 'In Settings → Services and Settings → Retail Items, every row is now editable at the same time. Change names, prices, abbreviations and descriptions across as many as you like, then tap one “Save” button for the whole list instead of saving each row. The button shows how many changes are waiting (e.g. “Save 3 changes”), and if you try to leave with unsaved edits it asks first.' },
    { icon: 'swap_vert', t: 'Reorder your services and items', d: 'Drag the handle on the right of a row, or use the up/down arrows, to put your services and retail items in whatever order you want — then Save. The order you set is what shows elsewhere in the app.' },
    { icon: 'delete', t: 'Deleting now asks before it’s permanent', d: 'Removing a service or item holds the change with your other edits until you Save, and the Save step lists exactly what will be permanently removed so nothing disappears by accident.' },
  ] },
  { v: 'v5.89', items: [
    { icon: 'person_search', t: 'Turn suggestions skip a tech already holding a waiting customer', d: 'When the app suggests who takes the next customer (the "Assign" buttons and the "Next up" highlight), it now skips any tech who already has a customer assigned to them but still waiting (they haven’t started yet) — so work spreads out. If everyone available is already holding someone, it still shows the fewest-turns tech so there’s always a suggestion.' },
    { icon: 'event_upcoming', t: 'Tech app shows your next appointment on the main screen', d: 'On the technician app’s "Now" screen, your next upcoming appointment now shows at the top (time, name, service) — tap it to see your full appointment list.' },
  ] },
  { v: 'v5.88', items: [
    { icon: 'swap_vert', t: 'Turns can count the moment a customer is assigned', d: 'New setting (Settings → Turn Rules → “Count a turn when assigned”, on by default): a turn now counts as soon as you assign a customer to a tech — waiting, in service, or done — using the service’s base price. Turn it off to go back to only counting once a service is marked Done. Either way, a service with no base price and no price typed yet shows a “?” after the tech’s turn count (e.g. 1t?) so you can see there’s still unpriced work — the number isn’t changed.' },
  ] },
  { v: 'v5.87', items: [
    { icon: 'notes', t: 'Roomier note boxes + fuller visit history', d: 'The customer and visit note boxes in the Assign & Price panel and the front-desk check-in now show about 6 lines, so there’s room to read and write more. And in the check-in box, each past visit can now wrap to a few lines instead of getting cut off with a “…”, so long service lists and notes stay readable.' },
  ] },
  { v: 'v5.86', items: [
    { icon: 'contacts', t: 'Front-desk check-in: see each guest’s notes and recent visits', d: 'When you add guests from the dashboard, each guest now gets their own box showing their Customer note, their last 3 visits (date, services, tech, price, and the note from that visit), and a Note for this visit. The box fills in as you type a guest’s phone or pick them from the list — so you can see everyone at a glance. The boxes sit beside the check-in and scroll sideways when you’re checking in a big group (and drop below the form on a narrow screen).' },
  ] },
  { v: 'v5.85', items: [
    { icon: 'edit_note', t: 'Services: edit everything right in the list, with a Save button', d: 'Services now edit inline like Retail Items — name, abbreviation, base price, and a new Description, all in one tap, no pop-up. When you change something a Save button appears; if you try to switch to another service or leave the page with unsaved edits, you’ll be asked to Save, Discard, or keep editing — so a half-typed change can’t quietly vanish or quietly save. Retail Items got the same Save button and prompt.' },
    { icon: 'badge', t: 'Floor plan: waiting guests show their full card', d: 'Guests in the “Not seated” strip at the top of the floor now show the full bubble — name, how long they’ve waited, and each of their services — instead of just a name, so you can read everyone at a glance. A guest with lots of services shows the first couple plus “+N more”.' },
    { icon: 'search', t: 'Search now finds Settings', d: 'The search box in the header also searches Settings now — type “waiver”, “turn rules”, “receipt”, etc., and tap a result to jump straight to that settings screen.' },
    { icon: 'width', t: 'Price menu: the list column can be made wider', d: 'In the price-menu editor you can now drag the list column out to a bigger share of the screen (up to 60%), starting at 40%. (This resets any custom width you’d set to the new 40% starting point once.)' },
    { icon: 'payments', t: 'Turns board: each tech’s $ billed sits under their name', d: 'A technician’s billed-today total now shows right under their name and status, instead of under the turn count.' },
  ] },
  { v: 'v5.84', items: [
    { icon: 'contrast', t: 'Turns board: next-up no longer nudges the row, and the $ total sits with the turns', d: 'The highlighted “next up” row keeps its green bar but no longer shifts a few pixels to the right, so every row lines up. Each tech’s billed total now sits right under their bonus count in the turn-count column (the separate column on the far right is gone), and that column is a touch wider so the numbers never crowd.' },
    { icon: 'badge', t: 'Tech popup: see what each tech can and can’t do', d: 'Tapping a technician now shows three columns — Available (green ✓), Not available (red ✗), and Notes — so you can see at a glance which services they’re set up for. The Available / On break / Off buttons moved to a neat stack beside their photo.' },
    { icon: 'low_priority', t: 'Price menu: moving or deleting a section keeps its services together', d: 'Fixed: moving a section with a subheading inside it (or deleting one) used to leave some services behind and attach them to the wrong section. Now a section carries all of its subheadings and services with it, and the delete prompt tells you exactly what will be removed.' },
    { icon: 'view_sidebar', t: 'Floor plan: the technician column lines up with the floor', d: 'The technicians on the left now start at the top of the drawn floor and spread down to match its height, instead of sitting higher and bunched at the top.' },
    { icon: 'notifications_active', t: 'Appointment reminders: bigger, and never more than three at once', d: 'Reminder pop-ups are wider and easier to read, show the three soonest appointments at a time (scroll for any more), and no longer sit on top of the buttons underneath.' },
  ] },
  { v: 'v5.83', items: [
    { icon: 'price_change', t: 'Price-menu editor: resizable columns + tidier layout', d: 'In the price-menu editor, the “+ Service / + Subheader / + Section” buttons always stay on one line now, and you can drag the divider between the list and the detail panel to make the list column wider or narrower. The “Page settings & footer” row for each page now sits right under the page name — above that page’s services instead of buried at the bottom — and is sized to match the other rows while keeping its white highlight.' },
  ] },
  { v: 'v5.82', items: [
    { icon: 'view_sidebar', t: 'Floor plan: technicians moved to a resizable left column', d: 'The technicians are now listed in a column down the left side of the floor plan — photo, name, status, turn count and bonus, just like the Turns grid — instead of a row across the bottom, with the floor to the right. Drag the column’s edge to make it wider or narrower. Everything still works: drag a tech onto a chair to assign, tap for the status menu, and the next-up tech is highlighted.' },
  ] },
  { v: 'v5.81', items: [
    { icon: 'balance', t: 'Fairer bonus rotation + skill-aware suggestions', d: 'When the app suggests who takes a bonus service (wax, add-ons, etc.), it now rotates fairly: the tech with the fewest turns is next, ties broken by whoever has the fewest bonus turns, then by rotation order — and only among techs who can actually do that service. Also fixed: tapping a tech’s “next turn” slot no longer offers services that tech doesn’t do.' },
    { icon: 'format_size', t: 'Bonus count easier to read', d: 'On the Turns board, each tech’s bonus-turn number (+Nb) is now the same size as their turn count.' },
  ] },
  { v: 'v5.80', items: [
    { icon: 'view_column', t: 'Turns board: the turn count in its own resizable column', d: 'Each tech’s turn count now sits in its own column right next to the tech (just left of the turn bubbles), lined up at the same spot for everyone regardless of name length. Drag its edge to resize it, just like the technician column. The billed total stays at the far right.' },
    { icon: 'tune', t: 'Bonus and half turns: clearer, independent cutoffs', d: 'In Settings → Turn Rules, half turns and bonus turns each now have their own simple “$X or less” cutoff. Bonus is fully independent of half — set “bonus = $X or less” and “half = $Y or less,” and anything above the half cutoff is a full turn. If a price qualifies for both, bonus wins. Your existing thresholds carry over automatically.' },
  ] },
  { v: 'v5.79', items: [
    { icon: 'view_week', t: 'Floor plan: steady waiting bar + a timer on each tech', d: 'The “not seated” strip at the top of the Floor Plan is now a fixed height — it no longer grows and pushes the floor down as guests arrive. When there are more waiting guests than fit, they scroll sideways (tap the ‹ › arrows or swipe). And each technician’s card now shows their current service timer — how long the service has been going and the average — the same badge you see on the customer cards.' },
    { icon: 'receipt_long', t: 'Customer history shows a full price breakdown', d: 'In a customer’s profile, each past visit now itemizes what was charged — every service with its price, plus any items, fees, and discount — adding up to that visit’s total.' },
    { icon: 'sticky_note_2', t: 'Tech notes: a cleaner popup with individual notes', d: 'The technician status popup is wider, with the photo and full name on top and the services beside the notes. Notes are now a list you can add to, edit, and remove one at a time (managers only), instead of a single text box — and two people editing the same tech’s notes at once no longer overwrite each other. Tip: give every device a moment to refresh after this update.' },
  ] },
  { v: 'v5.78', items: [
    { icon: 'tune', t: 'Set up how turns are counted — Turn Rules', d: 'New in Settings → Workflow → Turn Rules: you control what counts as a full, half, or bonus turn. Switch half turns and bonus turns on or off; decide each one by price, by specific services, or both; set the dollar cutoffs; and pick which rule wins when a service matches more than one. If you don’t change anything, turns count exactly like they do today. Note: after you change Turn Rules, reload the app on every device (front desk + techs’ phones) so they all count by the new rules.' },
    { icon: 'schedule', t: 'A finished service counts its turn right away', d: 'When a service is marked Done / “awaiting price,” its turn now shows up immediately using the service’s Base cost as an estimate (shown greyed with a “~”), instead of sitting as a “?” until someone types the price. Once a real price is entered, it updates to the real amount. Services with no Base cost still wait for a price, just like before — so set a Base cost on a service if you want it to count the moment it’s done.' },
    { icon: 'view_column', t: 'Turns board: turn count in its own column', d: 'Each technician’s turn count now has its own column pinned at the right edge of the Turns board, so it’s easy to read straight down the list, with the money total beside it when totals are turned on.' },
    { icon: 'add_circle', t: 'Bonus turns shown on the Floor Plan', d: 'Each tech’s card on the Floor Plan now shows their bonus-turn count (a small “+N” badge), matching the Turns board.' },
  ] },
  { v: 'v5.77', items: [
    { icon: 'notifications_active', t: 'Chat notifications now work from the front desk', d: 'Front-desk users (including managers/admins, who don’t use the technician app) now get phone/tablet notifications for chat messages sent to them. The first time you sign in, the device asks to allow notifications; after that it just works, and follows whoever’s signed in on that iPad. You can turn it on or off anytime from your account menu (tap your name → “Chat notifications”). Tip: on the front-desk iPad, sign in and tap Allow when prompted so you catch DMs and @mentions. Also: the chat window now closes automatically when you sign out or the app returns to the sign-in screen, instead of staying open.' },
  ] },
  { v: 'v5.76', items: [
    { icon: 'notifications_active', t: 'A heads-up when a new support ticket comes in', d: 'When a staff member sends a Help & Feedback ticket, managers now get a pop-up notice in the app the moment it arrives — so you don’t have to be watching the Settings tab to catch it. The unread dot on Settings and the optional phone push are still there too. (Email notifications are on the list for later.)' },
    { icon: 'receipt_long', t: 'Printed price menu fits the page better', d: 'Tightened up the printed menu so it fits the sheet without running long: the logo is a bit smaller and now sits on the left with the page title centered beside it, and the top and bottom margins are trimmed for more breathing room before the footer. Tap Preview to see it.' },
  ] },
  { v: 'v5.75', items: [
    { icon: 'receipt_long', t: 'Price menu: polish to the editor and the printed layout', d: 'A handful of refinements to the Price Menu. The Add buttons (Service / Subheader / Section) are now docked at the top of the list, so they’re always within reach no matter how far you’ve scrolled. In a price box you now get the normal keyboard, so you can type plus and minus signs — and typing a plain number still fills in the “$” for you. A description can now run two lines: just press Enter in the box where you want the break. On the printed menu, all prices are now the same size (the main price was a little bigger than the options/add-ons — now they match), the logo is a touch smaller, and the top is tightened up so there’s more breathing room before the footer.' },
  ] },
  { v: 'v5.74', items: [
    { icon: 'receipt_long', t: 'Price-menu editor: subheaders, collapsible sections, and easier editing', d: 'More improvements to Settings → Business → Price Menu. You can now add a subheader — a smaller heading under a section (like “Gel options” under Manicures) — with the new “+ Subheader” button; it prints on the menu as a secondary heading above its services. Section headings are collapsible now: tap the little arrow to fold a section away while you work on another, and it stays folded. The left list also shows each service’s description and its options/add-ons right under the name, so you can see everything at a glance, and the list no longer jumps back to the top when you pick a service. In a price box, typing a plain number (like 29) now fills in the “$” for you automatically — it leaves anything fancier (“from $7”, “56 / 46”) alone. And the “choose one” line above variants has been removed from the printed menu.' },
  ] },
  { v: 'v5.73', items: [
    { icon: 'receipt_long', t: 'The price-menu editor is cleaner and easier to use', d: 'Settings → Business → Price Menu got a redesign. Instead of a wall of boxes, you now see a tidy list of every service on the left (grouped by section, one line each) and edit the one you tap on the right — its name, price, description, options and add-ons, all in a focused panel with nothing else in the way. Type to filter the list, drag a row by its handle to reorder, and use the “Prints in” menu to move a service to the other page or column. It’s the same menu and the same prices as before — just much less cluttered to work in. On an iPad the list and editor stack so it fits the screen, and Save stays put at the top. (Nothing goes live until you tap Save, same as before.)' },
  ] },
  { v: 'v5.72', items: [
    { icon: 'support_agent', t: 'Help & Feedback — send the manager a tracked message', d: 'There’s a new “Help & Feedback” button at the top of the dashboard (next to chat). Front-desk staff can tap it to send the manager a Problem, Question, or Request — and it stays as a real back-and-forth thread that’s tracked until it’s resolved, not lost like a chat message at the end of the day. A little red dot on the button tells the staffer when the manager has replied. Managers (and the owner) answer from Settings → Support: there’s an inbox of every ticket with Open / Replied / Resolved / Archived filters, you reply right in the thread, mark it resolved or archive it (archived ones can be brought back), and a red dot on the Settings tab shows when a new one comes in. You can optionally turn on a phone push for new tickets. It’s separate from the automatic error log in Diagnostics — this one is for messages people actually write. Quick guide: Chat is for right-now talk, Tasks are to-dos you check off, and Support is for issues/requests you want tracked and answered.' },
  ] },
  { v: 'v5.71', items: [
    { icon: 'receipt_long', t: 'Edit your printed price menu yourself', d: 'The customer price menu is now yours to edit — Settings → Business → Price Menu (managers only). Change any price or name, add or remove services, and rearrange them either with the up/down and “Move to” buttons or by dragging a card to wherever you want it. You can also give a service tiers: pick-one options (like Full set / Fill) and stackable add-ons (like + French tip), and they show indented on the menu. While you’re editing, the Save button only lights up once you’ve actually changed something, there’s a Preview to see the printed menu before you commit, and if you try to leave with unsaved changes the app asks first (Save and leave / Discard / Keep editing) so you can never lose work by accident. Nothing goes live until you tap Save. (This is the printed display menu only — it’s separate from the service prices used at checkout.)' },
    { icon: 'sell', t: 'Look up any price from the top search', d: 'Type a service name into the search box at the top (the magnifier) and you’ll now get a “Prices” section showing the menu price for it — including a service’s tier options and add-ons — so you can answer “how much is X?” in a second without opening the full menu. Tap a result to open the full printed menu.' },
  ] },
  { v: 'v5.70', items: [
    { icon: 'verified_user', t: 'Signed waivers now show who signed and how', d: 'Opening a customer’s signed waiver (from Reports) now shows a clear record block above it: who signed, when, how (at the kiosk, sent from the front desk, etc.), what they consented to, and a document checksum — for both typed and uploaded-PDF waivers (PDF waivers used to show no signer details at all). If a waiver was bypassed — recorded without a customer signature — it’s now clearly marked as such instead of looking like it was signed.' },
  ] },
  { v: 'v5.69', items: [
    { icon: 'assignment_ind', t: 'Assign tasks to a person — front desk and technicians', d: 'Tasks can now be given to a specific person. On the dashboard, a manager can assign a task when adding it (there’s a proper add-task box now) or tap a task’s name-tag to reassign it; front-desk staff see their own tasks plus “Anyone” tasks, and only managers can delete. Technicians now have a “Tasks” button in the top corner of their staff app with a count badge — it shows the tasks assigned to them, which they can check off, and it updates on their phone the moment you assign something.' },
  ] },
  { v: 'v5.68', items: [
    { icon: 'sticky_note_2', t: 'Notes & preferences on each technician', d: 'Tap a technician’s photo (on the Turns grid or the Floor Plan) and you’ll see a new “Notes / Preferences” box — jot things like “prefers pedicures,” “leaves at 5,” or “no fumes.” Managers can edit it; everyone else can read it. It saves automatically and shows up wherever that tech’s status popup opens. (Notes are visible to anyone at the front desk, so keep sensitive personal info out of them.)' },
  ] },
  { v: 'v5.67', items: [
    { icon: 'event_seat', t: 'Check in a walk-in right from the Floor Plan', d: 'You can now start a check-in without leaving the Floor Plan. Tap any open chair and the check-in window opens aimed at that seat — finish it and the walk-in is seated right there. There’s also a “Check in” button on the Floor Plan toolbar for a quick add (that guest lands in the “not seated” tray to drag wherever). On desktop, hovering an open chair shows a faint ＋ so you can see it’s tappable. The waiver, duplicate-check-in, and appointment prompts all still work exactly as before.' },
  ] },
  { v: 'v5.66', items: [
    { icon: 'how_to_reg', t: 'Check in a customer straight from their profile', d: 'When you look up a customer — on the Customers tab or in their profile — there’s now a “Check in” button. Tap it and the normal check-in builder opens with their name and phone already filled in, so you just pick the service(s) and go. Everything still works the same from there: the waiver prompt, the duplicate-check-in warning, and the appointment match all still apply.' },
  ] },
  { v: 'v5.65', items: [
    { icon: 'volunteer_activism', t: 'Comps: the customer pays $0, but the tech still gets paid', d: 'When you mark a service as a Comp, it now works the way you’d expect: the price you enter stays (you can set it in both Assign & Price and the tech app), the customer is charged $0 for that line, but the technician is still paid in full on it (their billed amount and commission include it). The business simply absorbs it as a giveaway. A new “Comped” total on the Reports tab shows how much you gave away over the date range. (Previously, checking Comp wiped the price, so the tech earned nothing on it.)' },
  ] },
  { v: 'v5.64', items: [
    { icon: 'tune', t: 'A batch of front-desk improvements', d: 'Several quick upgrades: the Floor tab’s buttons are now ordered Turns · Floor Plan · Queue. On the Turns board the turn number is now a bold, easy-to-see badge, and you can drag the technician column wider or narrower (handy when a long name gets cut off — it remembers your size on this device). On the Floor plan, dragging a seated customer to a new station now shows a clean card instead of a stretched see-through strip. In a customer’s visit history you can now see which technician did which service. And on the Calendar, each appointment now shows who booked it and when.' },
  ] },
  { v: 'v5.63', items: [
    { icon: 'functions', t: 'Payroll: a running total across all technicians', d: 'The Payroll tab’s technician table now has a “All techs” total column pinned on the left. For every line — billed, commission, check, cash, total paid, and each day — it shows the whole-salon total across all your techs, next to last period for comparison. It stays put while you scroll across technicians, and it always matches what’s on screen: if you override a tech’s amount, the total updates with it. It’s read-only (you can’t edit the total itself).' },
  ] },
  { v: 'v5.62', items: [
    { icon: 'sync', t: 'Fixed: a phone left open could miss a newly-assigned customer', d: 'When a tech left the app open and the phone went to sleep, the screen could quietly fall out of sync — so a customer assigned to them at the front desk wouldn’t show up until they manually refreshed. The app now notices when the phone wakes up (or the moment the tech taps the screen) and reconnects on its own, so new assignments appear without a refresh. Nothing changes in how you use the app.' },
  ] },
  { v: 'v5.61', items: [
    { icon: 'calculate', t: 'One-tap price entry on the tech app', d: 'In the technician app, the calculator’s “Use this total” button now sends the price straight through in one tap — the front desk sees it immediately, with no separate approve step. The price box and calculator also now appear only after a service is started: tap Start first, then price it while or after you do the work.' },
  ] },
  { v: 'v5.60', items: [
    { icon: 'price_check', t: 'Techs can enter a price early without ending the service', d: 'When a technician types in the charge before they’re actually finished, the service no longer flips to “done” — so the front desk won’t think a tech is free when they’re still working. The tech app now has one button that moves forward a step at a time (Start → Save price → Complete), and only the front desk marks a service finished. A small “Price in ✓” tag shows the front desk when a tech has already entered the charge.' },
  ] },
  { v: 'v5.59', items: [
    { icon: 'palette', t: 'Turns board: finished-but-unpriced tickets stand out', d: 'On the Turns board, a ticket where service is done but no price is set yet now shows in violet ("Awaiting price"), so it’s no longer mistaken for a ready-to-pay "Done" ticket. Long service/tech names also trim cleanly instead of overflowing the card.' },
    { icon: 'restore', t: 'Data Recovery can now restore gift cards and customers', d: 'Settings → Data Recovery could already bring back a lost queue entry or transaction; it now also restores a gift card or a customer record that the server had rejected — so nothing recoverable is left stranded.' },
  ] },
  { v: 'v5.58', items: [
    { icon: 'memory', t: 'Fixed: a device that couldn’t open the app (“not enough memory”)', d: 'On a device that had hit the earlier chat freeze, the app could keep a huge backlog of tiny leftover changes and choke on it every time it started — the browser would say it ran out of memory and refuse to open the page. The app now clears that harmless backlog on startup and opens normally. Your data is safe; nothing was lost.' },
  ] },
  { v: 'v5.57', items: [
    { icon: 'chat', t: 'Fixed: opening a chat could freeze the app', d: 'Opening a staff chat conversation that had no messages yet — which happens first thing every morning, since chat clears overnight — could lock up the whole app. That’s fixed. Nothing changes in how you use chat.' },
  ] },
  { v: 'v5.41', items: [
    { icon: 'hard_drive', t: 'More storage headroom + a storage gauge', d: 'Behind the scenes, the app now keeps its offline copy of your data in a much larger place, so a busy salon won’t bump into the old on-device size limit as the years pile up — reloads and offline mode keep working. You can watch it yourself in Settings → Data & System → Diagnostics: a new “On-device storage” gauge shows how much space your data uses and roughly how much runway you have. Also a behind-the-scenes reliability fix so a tech’s just-tapped Start/Complete or a typed price can’t be lost when two devices’ clocks disagree. Nothing changes in how you use Muse.' },
  ] },
  { v: 'v5.39', items: [
    { icon: 'bug_report', t: 'The app now tells you when something quietly breaks', d: 'Muse now captures errors automatically — even ones that don’t freeze the screen — so a failure you didn’t happen to notice isn’t lost. See them in Settings → Data & System → Diagnostics (newest first, with how many times each happened). Turn on “Bug alerts” there to get a push the moment something new or serious fails (like a card charge or a save that couldn’t reach the server) — deduped so one glitch can’t spam you. Nothing here changes your data; it’s just a safety net so problems surface instead of hiding.' },
  ] },
  { v: 'v5.38', items: [
    { icon: 'login', t: '“Sign in needed” is now clear, not a mystery “Offline”', d: 'If a device can’t sync because it needs a sign-in — a manager/fallback code that can’t sync, an expired session, or a removed user — it now shows “Sign in needed” (tap it to enter your PIN) instead of looking like a network problem. And if you unlock the app with a code that can’t sync, it tells you to sign in with your front-desk PIN.' },
  ] },
  { v: 'v5.37', items: [
    { icon: 'sticky_note_2', t: 'Customer note now shows in Assign & Price', d: 'When you open Assign & Price for a checked-in customer, the notes panel now shows the customer’s saved note (allergies, preferences) right above today’s visit note — so you see both while you price the ticket.' },
  ] },
  { v: 'v5.36', items: [
    { icon: 'sticky_note_2', t: 'Customer + visit notes in the Staff app', d: 'On the Staff app, a tech’s assigned-customer card can now show two notes: a Customer note that stays with the customer every visit (allergies, preferences), and a note for just today’s visit. Tap to edit in a pop-up. You control this per tech in Settings → Staff — view or edit the customer note, view or edit the visit note. Everyone starts able to see the visit note only; turn the rest on per tech.' },
  ] },
  { v: 'v5.33', items: [
    { icon: 'point_of_sale', t: 'Phone Reports app: drawer shows bill counts, hides cash-outs', d: 'In the phone Reports app, the Drawer view now lists the opening and closing bill counts for each drawer, and no longer shows cash-out entries. The main dashboard drawer view is unchanged.' },
  ] },
  { v: 'v5.31', items: [
    { icon: 'point_of_sale', t: 'Cash drawer in Reports, plus a counts-only print', d: 'You can now see the current cash drawer and past drawer history right in the Reports tab — and in the phone Reports app — with print buttons. Each closed drawer can print the full report, or just the opening and closing bill counts (no cash in/out or reconciliation).' },
  ] },
  { v: 'v5.30', items: [
    { icon: 'print', t: 'Cash drawer report prints clearly on the receipt printer', d: 'The printable cash drawer report now uses the same large, bold receipt-roll format as customer receipts, so it comes out crisp and readable on the 80mm receipt printer instead of tiny.' },
  ] },
  { v: 'v5.29', items: [
    { icon: 'receipt_long', t: 'Customer receipts now show the total only', d: 'Customer receipts no longer print the per-service / item breakdown by default — they show the grand total and how the customer paid (card, cash, tip). If you ever want the itemized lines back, turn on “Show charge breakdown on receipts” in Settings → Business → Receipt & Reviews.' },
    { icon: 'insights', t: 'Sales report is cleaner and easier to scan', d: 'The Sales report now puts the numbers you check most — money collected, guests, and card vs cash — right at the top, with the rest grouped tighter underneath. Each box shows its up/down change right next to the amount, and tips, retail, fees and gift cards sit in a compact grid.' },
  ] },
  { v: 'v5.28', items: [
    { icon: 'density_medium', t: 'Turns board fits more techs on busy days', d: 'The technician rows on the Turns board are now more compact, so more of your team fits on one screen when it’s busy. Each tech’s turn count sits right next to their name, and the cards size themselves to how many techs are working — roomier with a few, tighter with many. The technician who’s up next now shows a single “Next up” tag in place of the “Available” tag.' },
  ] },
  { v: 'v5.27', items: [
    { icon: 'desktop_windows', t: 'Desktop notifications for new chat messages', d: 'The front-desk computer can now pop a desktop notification when a new chat message comes in — so you see it even when you’re in another window. Open Chat and tap “Turn on desktop notifications,” then allow it in the browser. It won’t show while the customer check-in screen is up.' },
  ] },
  { v: 'v5.26', items: [
    { icon: 'auto_awesome', t: 'Bonus services stand out on the Turns board', d: 'A “Bonus” service now gets its own muted teal badge — the same kind of highlight a half-turn gets — so bonus work is easy to spot at a glance instead of blending in.' },
    { icon: 'mood', t: 'Emojis in chat', d: 'The staff chat composer now has an emoji button — tap the smiley to drop an emoji into your message. Works in the Team chat, Front Desk chat, and direct messages.' },
  ] },
  { v: 'v5.25', items: [
    { icon: 'event_available', t: 'Calendar: past days show who came in vs no-showed', d: 'On previous days, appointments no longer all look the same. Each one is checked against your sales records: if that customer was rung up that day it shows blue “Completed”; if they had a phone/check-in on file but no record, it shows red “No Show.” Bookings with no way to match (no phone, never checked in) stay neutral so a walk-in is never wrongly flagged. Today is unchanged — it still shows live status.' },
  ] },
  { v: 'v5.24', items: [
    { icon: 'visibility_off', t: 'Receipts: no last name or phone', d: 'Printed customer receipts now show only the customer’s first name — never their last name or phone number — for privacy.' },
    { icon: 'tune', t: 'Toggle the charge breakdown on receipts', d: 'New setting in Settings → Business → Receipt & Reviews: “Show charge breakdown on receipts.” Leave it on to print every service/item line, or turn it off to print just the total.' },
  ] },
  { v: 'v5.23', items: [
    { icon: 'format_size', t: 'Receipts print larger & darker', d: 'The detail lines on printed receipts (services, technician names, payment breakdown, footer) were too faint and small on the thermal printer. Receipt text is now bigger and bolder — both the customer receipt and the staff “80mm roll” — so everything is easy to read.' },
  ] },
  { v: 'v5.22', items: [
    { icon: 'print', t: 'Print receipts on a receipt-roll printer', d: 'You can now print on an 80mm thermal receipt printer. In Sales → a transaction, tap “Print” for a customer receipt (shop info, services, items, totals, tip, how they paid, and a thank-you). In Payroll → “Print staff receipts” there’s a new “80mm roll” button to print each tech’s billing on the roll to hand out. The old “Receipt” button still reprints the card slip on the Helcim terminal.' },
    { icon: 'qr_code_2', t: 'Review QR on receipts you can re-point any time', d: 'Customer receipts can show a “Leave us a review” QR code. It’s permanent — you never reprint it — but you decide where it sends people. Go to Settings → Business → Receipt & Reviews and paste your Google review link (or any link); change it whenever you want and even already-printed receipts follow the new link. The QR only prints once you’ve set a link.' },
  ] },
  { v: 'v5.21', items: [
    { icon: 'keyboard', t: 'Chat: keyboard no longer closes while typing', d: 'On the staff app, typing a message no longer gets interrupted — incoming messages now update the conversation without closing your keyboard or losing what you’ve typed.' },
  ] },
  { v: 'v5.20', items: [
    { icon: 'vertical_align_bottom', t: 'Chat: auto-scroll fixed + no more iPhone zoom', d: 'Opening a chat now scrolls straight to the newest message, and on iPhone the chat no longer zooms in when you open it.' },
  ] },
  { v: 'v5.19', items: [
    { icon: 'chat', t: 'Chat polish: live updates, auto-scroll, no double pings', d: 'The chat now updates in real time — a new message shows up without closing and reopening the window — and it scrolls straight to the latest message. Also fixed chat push notifications arriving twice on the same phone.' },
  ] },
  { v: 'v5.18', items: [
    { icon: 'notifications_off', t: 'Fix: chat button no longer shows a phantom “0”', d: 'On the staff app the chat button was always showing a red badge (even with no messages) and the count didn’t clear after reading — a styling bug kept it stuck on. It now shows only a real unread count and disappears once you’ve read your messages.' },
  ] },
  { v: 'v5.17', items: [
    { icon: 'mark_chat_read', t: 'Chat fixes: unread badge & turning on notifications', d: 'Opening the chat now clears the group unread badge (it would get stuck before), and a stale count clears when you reopen the app. Turning on notifications now tells you exactly what to do if it doesn’t work — most often it’s that notifications were blocked and need to be re-enabled in your phone’s Settings for the Muse Staff app.' },
  ] },
  { v: 'v5.16', items: [
    { icon: 'support_agent', t: 'Front Desk team chat', d: 'Chat now has a dedicated “Front Desk” channel that only front-desk staff see. Every message there pings all front-desk members’ phones — so it works as a real team-alert channel. The all-staff “Team” chat and direct messages are unchanged.' },
    { icon: 'notifications_active', t: 'Chat notifications reach phones reliably', d: 'Fixed chat push so a tagged or direct message reaches a technician’s phone right away (it now uses the same notification channel as assignment alerts). Reminder: each person needs the Muse Staff app installed on their phone with notifications turned on — on iPhone it must be added to the Home Screen first.' },
  ] },
  { v: 'v5.15', items: [
    { icon: 'forum', t: 'Staff chat — now with direct messages & @mentions', d: 'The chat is redesigned: a “Team” group plus private 1:1 messages to any staff member, each conversation with its own unread count. Type @ to tag someone in the Team chat. Bigger window with a maximize button, and the chat button is easier to tap.' },
    { icon: 'smartphone', t: 'Chat on the staff app + phone notifications', d: 'Technicians and front desk can open the same chat from the staff app (the chat button, bottom-right). When you’re @mentioned or sent a direct message, your phone gets a notification — so you don’t have to be watching the screen. The staff app now asks to turn on notifications.' },
  ] },
  { v: 'v5.14', items: [
    { icon: 'animation', t: 'Fix: the “bounce” when toggling a service', d: 'In Settings → Services, tapping a Check-in/Dashboard toggle made the whole row jump, and the switch knob over-sprang. The row no longer animates when you tap a control inside it, and the toggle slides smoothly — no more bounce.' },
  ] },
  { v: 'v5.13', items: [
    { icon: 'toggle_on', t: 'Fix: service toggles & buttons tap reliably again', d: 'A recent fix that stopped popups closing while you select text was too aggressive — it could swallow taps on buttons with small parts inside, like the Check-in / Dashboard toggles in Settings → Services (they’d “bounce” and not switch). Taps now register normally; only an actual drag still counts as “clicking outside”.' },
  ] },
  { v: 'v5.12', items: [
    { icon: 'sell', t: 'Fix: “Awaiting price” no longer looks Done on the Turns board', d: 'A service the front desk marked “Done — tech will price” was showing the blue “Done” color on the Turns board even though it still needs a price. It now shows a violet “Awaiting price” color (added to the legend), so it’s clear which finished services still need pricing.' },
  ] },
  { v: 'v5.11', items: [
    { icon: 'highlight_alt', t: 'Fix: selecting text in a popup no longer closes it', d: 'When you dragged to select text in a field (like a name) and let go over the dimmed area, the popup would close. Now popups only close on a real click outside — dragging to select text keeps them open. Applies everywhere across the app.' },
  ] },
  { v: 'v5.10', items: [
    { icon: 'event', t: 'Appointment marker on the Turns board', d: 'Customers who came from a booked appointment now show a small lavender “Appt” tag on their turn card (on the time/status line), so you can tell appointments from walk-ins at a glance — the same info the Queue already shows.' },
  ] },
  { v: 'v5.09', items: [
    { icon: 'design_services', t: 'Fix: unselecting a technician’s services', d: 'In Staff → edit a technician, tapping a service to turn it off now visibly clears it (it had stayed highlighted even though it was actually being removed). Selecting and unselecting services now shows the right on/off state every time.' },
  ] },
  { v: 'v5.08', items: [
    { icon: 'visibility', t: 'Turns board polish', d: 'The “Totals” button now shows an eye icon that closes when totals are hidden. Also fixed a half-turn count (like 4.5t) that could overlap the divider between a tech and their turns on some screens — it now tucks neatly under the status instead.' },
  ] },
  { v: 'v5.07', items: [
    { icon: 'attach_money', t: 'Hide tech dollar totals on the Turns board', d: 'The Turns board has a new “Totals” button in the toolbar. Tap it to hide the “$ billed” line under each technician — handy on a shared screen so staff aren’t comparing earnings. Turn counts stay visible. It’s set per device, so each iPad or computer remembers its own choice.' },
  ] },
  { v: 'v5.06', items: [
    { icon: 'view_week', t: 'Turns board — clearer split between tech and turns', d: 'On the Turns board the turn bubbles used to butt right up against each technician’s box. You can now add a little separation: go to Settings → Workflow → Turns Board Display and pick “Divider line” (a thin rule) or “Recessed lane” (the bubbles sit in a soft tinted track). It’s set per device, so each iPad or computer remembers its own choice.' },
  ] },
  { v: 'v5.05', items: [
    { icon: 'event_available', t: 'Past days no longer show false “No Show”', d: 'Earlier appointments were getting marked “No Show” automatically when a guest was checked in without being linked to their booking — so previous days filled up with no-shows that never happened. The app no longer auto-marks no-shows; only the “Mark No Show” button does. Past days now show calmly instead of all in red. To clean up the ones already marked, go to Settings → Data Recovery → “Calendar — past no-shows,” pick a start date, and tap “Clear past no-shows.”' },
  ] },
  { v: 'v5.04', items: [
    { icon: 'price_change', t: 'Customer Price Menu in the app', d: 'Tap your name (top-right) → “Price Menu” to pull up the full customer price list on the iPad, or tap “Print / Save as PDF” to print a fresh elegant copy. It includes the new Gel Manicure and notes the $2 cash discount.' },
    { icon: 'schedule', t: 'The queue shows who has waited too long', d: 'Each waiting guest now has a wait timer that turns amber after about 15 minutes and red after 25, so it’s obvious at a glance who needs attention. You can also tap anywhere on a guest’s card to open Assign & Price, and the filter tabs (Waiting, In Service, Done, Paid) show live counts.' },
    { icon: 'swap_vert', t: 'Turns board — who’s next, at a glance', d: 'The available technician due for the next walk-in is now flagged “Next up.” Turn counts are a little bigger, the boxes line up evenly, and the colors are clearer: green now always means “in service,” with Available, Working now, On break and Off easy to tell apart.' },
    { icon: 'grid_view', t: 'Clearer floor plan', d: 'On the floor plan, each technician’s photo or initial shows their status as a clean colored outline, and the next tech up for a walk-in gets a “Next” arrow.' },
    { icon: 'search', t: 'Search your Settings', d: 'Settings now has a search box at the top — type “turn,” “pay period,” “stations,” etc. to jump straight to any setting instead of hunting through the categories. Every setting also has an icon now.' },
  ] },
  { v: 'v5.03', items: [
    { icon: 'update', t: 'Apps update themselves', d: 'A device left open all day (like the front-desk iPad) now checks for new versions on its own every so often, so the “Update available” prompt shows up without anyone needing to close and reopen the app first.' },
  ] },
  { v: 'v5.02', items: [
    { icon: 'pending', t: 'Done now, price later', d: 'A tech can be finished with a service but still working on the same customer and not ready to give a price. Tap a service’s status in Assign & Price and choose “Done — tech will price”: it shows as “Awaiting price” (purple) and the tech enters the amount from their app — they get a notification and a reminder on their phone. Payment stays locked until it’s priced, and you can always type the price yourself to fill it in.' },
    { icon: 'lock_clock', t: 'Tech prices never get lost', d: 'If a ticket’s Assign & Price window was left open at the front desk while a tech updated a price on their app, that price could quietly get overwritten. It no longer does — the tech’s amount is kept, and the open window now updates to show it. A ticket left untouched for a few minutes also frees itself so another device can open it.' },
  ] },
  { v: 'v5.01', items: [
    { icon: 'system_update', t: 'Update prompts you won’t miss', d: 'When a new version is published, the app now pops up an “Update available” message with an Update button — instead of only a small ↻ on the version number that was easy to overlook. Tap Update to load the newest version; your data is never affected. The same prompt is now in every app (front desk, the tech app, Reports, and Back Office).' },
  ] },
  { v: 'v4.98', items: [
    { icon: 'menu_book', t: 'Help is in your account menu', d: 'Tap your name (top-right) for an App guide and a 1-page Quick reference — what each screen and button does and the front-desk flow. Open either one and tap “Print / Save as PDF” to print it or save a PDF. “What’s new” lives there too.' },
  ] },
  { v: 'v4.97', items: [
    { icon: 'undo', t: 'Refunds go back through Helcim', d: 'The Refund button now sends the card portion back through Helcim instead of Square. When you issue a refund, tick “Also refund to the card (Helcim)” and the money returns to the customer’s card; cash/Zelle and gift-card portions are recorded/returned as before. It’s safe to retry — the same refund won’t be sent twice.' },
  ] },
  { v: 'v4.96', items: [
    { icon: 'receipt_long', t: 'Receipt button works with Helcim', d: 'The transaction “Receipt” button no longer tries to use Square. Since Helcim doesn’t let apps trigger the terminal’s printer, for a Helcim card sale it now shows you how to reprint a copy on the terminal itself — open the terminal’s menu (≡) → Transactions, find the sale by its transaction number, and tap Reprint.' },
  ] },
  { v: 'v4.95', items: [
    { icon: 'savings', t: 'Cash drawer over/short syncs to the books', d: 'When you push a day’s sales to the Back Office books app, the cash drawer’s over/short (what you counted minus what was expected) now goes too — so the books reflect the cash you actually had, not just recorded sales. In Back Office, map “Cash drawer — over/short” to a Cash over/short account.' },
  ] },
  { v: 'v4.94', items: [
    { icon: 'dialpad', t: 'Cleaner phone keypad', d: 'When you tap a phone field at check-in, the on-screen keypad no longer shows the “AC” clear button that was covering the number on the iPad — the full phone number stays visible as you type. Use the backspace key to fix a digit.' },
  ] },
  { v: 'v4.93', items: [
    { icon: 'chair', t: 'Techs see the station', d: 'Each customer card in the tech app now shows which station they’re at, and the new-customer alert names the station too — so a tech knows exactly where to go.' },
    { icon: 'swap_horiz', t: 'Floor switcher stays put', d: 'The Turns / Queue / Floor Plan switcher now sits at the far left on all three tabs, so it stops jumping to a different spot when you switch between them.' },
    { icon: 'swipe_vertical', t: 'Checkout scrolls on the iPad', d: 'The Confirm Payment screen now scrolls properly — you can always see the services at the top and reach the “Already paid — record without charging” button at the bottom, even on a busy ticket.' },
  ] },
  { v: 'v4.92', items: [
    { icon: 'price_check', t: '“Already paid — record without charging” fixed', d: 'On the pay screen, the manager option to record a ticket as already paid (no card charge) now opens its confirmation properly instead of doing nothing.' },
  ] },
  { v: 'v4.91', items: [
    { icon: 'groups', t: 'Smarter tech suggestions', d: 'When a customer has more than one service, the Turns suggestions now spread the work across different techs instead of piling it on whoever’s next: the next-up tech gets the bigger service (full set → fill → dip → manicure → pedicure → polish change → kid pedicure), and wax / add-ons go first to the techs who can do them, keeping those specialists free for wax. Tip: set each tech’s services in Settings → Staff so this knows who can do what.' },
  ] },
  { v: 'v4.89', items: [
    { icon: 'view_column', t: 'Payroll header tidied up', d: 'On the Payroll tab the Reports/Payroll switch now sits in the center with the “clocked in now” box to its left, the pay-period arrows centered just below, and the Technicians/Front Desk switch beside them — less crowded and easier to find.' },
  ] },
  { v: 'v4.88', items: [
    { icon: 'badge', t: 'New “Reviewer” role', d: 'A role with the same limits as Front Desk but with Reports & Payroll access — for someone who reviews the numbers without running the register. Pick it when adding/editing a front-desk user; fine-tune any role under Settings → Staff & Access → Role Permissions.' },
    { icon: 'calendar_view_day', t: 'Unassigned view spreads out', d: 'Tapping “Unassigned” on the Calendar now widens the appointment cards to fill the column, so they’re actually easier to read.' },
    { icon: 'how_to_reg', t: 'Quick check-in stays put', d: 'Checking a guest in from the Turns upcoming-appointments strip no longer jumps you to the Queue tab — you stay on Turns.' },
    { icon: 'pin', t: 'See PINs inline', d: 'In Settings → Staff & Access, “View Login PINs” now reveals each front-desk PIN right next to the name instead of opening a separate list.' },
    { icon: 'contrast', t: 'Half turns stand out', d: 'A half-turn customer’s turn number (top-right of their card in the Turns tab) now sits in a small amber box, so you can spot half turns at a glance.' },
    { icon: 'more_time', t: 'Faster manual punches', d: 'Adding a punch to a timecard now defaults to today, 9:00 AM in and 5:00 PM out — less to change.' },
  ] },
  { v: 'v4.87', items: [
    { icon: 'schedule', t: 'Clock in/out moved', d: 'Your clock in / clock out button now lives inside your account menu (tap your name, top-right) so it’s harder to hit by accident.' },
  ] },
  { v: 'v4.86', items: [
    { icon: 'verified_user', t: 'Server lock — sign in with your PIN', d: 'The salon server can now require a sign-in before it hands out any data. Nothing new to learn: the first time you use a browser, enter your usual PIN and it stays signed in (~30 days). Works on any device or browser; wrong guesses get slowed down automatically. Nothing changes until the owner turns enforcement on.' },
    { icon: 'account_balance', t: 'Back Office sync', d: 'Push a day’s sales (and locked payroll periods) to the Back Office books app from Settings → Integrations → Back Office sync. Rows wait for approval over there — the books can never change anything here.' },
  ] },
  { v: 'v4.85', items: [
    { icon: 'event_available', t: 'Booking status on every column', d: 'A checked-in or paid appointment with multiple staff now shows its status on ALL of its calendar columns (including Unassigned) — no more “not checked in” on a paid booking.' },
  ] },
  { v: 'v4.84', items: [
    { icon: 'smartphone',   t: 'Muse Reports — on your phone', d: 'A new installable app at /reports.html: the full Reports + Payroll numbers, phone-sized and read-only. Front-desk PIN login; only roles with “View Reports & Payroll” can get in.' },
    { icon: 'payments',     t: 'Payroll page reworked',        d: 'Switch between Technicians and Front Desk pay; Front Desk now has a Check / Cash split (right-click to adjust) and is included when you lock a pay period. Only the table scrolls sideways now, and the period arrows moved up next to the clocked-in box.' },
    { icon: 'point_of_sale', t: 'Drawer tip payouts fixed',    d: 'Tips covered by Zelle or a gift card now record a drawer cash-out automatically when you pay the tech from the drawer — the drawer no longer comes up short on those.' },
    { icon: 'event_repeat', t: 'Cleaner appointment edits',    d: 'Editing an appointment — especially with multiple staff — no longer briefly shows duplicates or the old version on the calendar.' },
    { icon: 'tune',         t: 'Staff app controls per tech',  d: 'In the technician editor you can now switch off the PDF download, the History tab, or customer names in history for each tech’s Muse Staff app.' },
  ] },
  { v: 'v4.83', items: [
    { icon: 'palette',    t: 'Staff color key on week view', d: 'The weekly calendar now shows a color key above the grid, so you can tell whose appointments are whose at a glance.' },
    { icon: 'swap_horiz', t: 'Browse past updates',          d: 'Use the ‹ › arrows at the top of this popup to look back through earlier update notes (and a clearer Day | Week switch on the Calendar).' },
  ] },
  { v: 'v4.82', items: [
    { icon: 'calendar_view_week', t: 'Calendar week view',          d: 'A new Day | Week toggle on the Calendar. Week shows all 7 days side by side, colored by tech — tap a day to jump into it, tap a booking for the usual popup.' },
    { icon: 'event',              t: 'Techs see their appointments', d: 'The Muse Staff app has a new “Appts” tab — each tech sees their own upcoming appointments for the week, with services and notes.' },
    { icon: 'notifications_active', t: 'New-booking alerts for techs', d: 'When the front desk books an appointment for a tech, their phone gets a notification with the customer and time (uses the same alerts switch as assignment pings).' },
    { icon: 'badge',              t: 'Pick who to print',            d: 'Staff PDF now asks which staff receipts to print — check just the ones you need, with Select all / Deselect all.' },
    { icon: 'picture_as_pdf',     t: 'Payroll PDF fits the page',    d: 'The payroll PDF now prints 4 staff per page with headers repeated — nothing gets cut off on the right anymore.' },
    { icon: 'table_view',         t: 'Excel payroll export',         d: 'The CSV button is now Excel: a Totals tab plus a tab per staff with their pay summary, day-by-day numbers, and every service line itemized.' },
    { icon: 'lock_person',        t: 'Role permissions are live',    d: 'The toggles in Settings → Role Permissions now really control access — View Reports & Payroll, Manage Staff, Manage Services, and Mark Paid without charging.' },
  ] },
  { v: 'v4.80', items: [
    { icon: 'palette',       t: 'Clearer status colors',     d: 'In Service is now green and Done (waiting to pay) is now blue — easy to tell apart at a glance on the Turns and Queue boards.' },
    { icon: 'calculate',     t: 'Calculator in money fields', d: 'Type math right in any price/amount box — e.g. 40+5+10. On the iPad keypad use the + − × ÷ keys; on a computer just type it. A running tape shows the total; press Enter to confirm the number, Enter again to save.' },
    { icon: 'groups',        t: 'Per-person subtotals',      d: 'Assign & Price now shows each guest’s subtotal just above the Party Total.' },
    { icon: 'receipt_long',  t: 'Payment Mix counts',        d: 'Reports now shows how many tickets per payment type (e.g. Card · 16 tickets · $1,004).' },
    { icon: 'sync_alt',      t: 'Clearer reconcile',         d: 'Reconcile with Helcim now spells out the Fee Saver surcharge, so the app total and the Helcim total line up.' },
    { icon: 'history',       t: 'Better historical entries', d: 'Adding a past sale now lets you pick the payment method (and a reference/transaction #), and the customer name auto-fills as you type.' },
    { icon: 'price_check',   t: 'Record an outside payment', d: 'Managers can mark a ticket paid without charging — for a payment taken another way, like keyed straight on the terminal. Two-step confirm on the pay screen.' },
    { icon: 'verified',      t: 'Missed-charge safety net',  d: 'If a card charge went through but the ticket wasn’t marked paid, the app now finds the matching charge and offers to fix it — never charges again.' },
  ] },
];
let _whatsNewChecked = false;
function maybeShowWhatsNew() {
  if (_whatsNewChecked) return;
  // Staff dashboard only (never the customer kiosk). Don't mark checked until the desk is actually
  // active — so an early call while still on the welcome screen retries later instead of blocking.
  if (!document.getElementById('screen-desk')?.classList.contains('active')) return;
  _whatsNewChecked = true;
  let seen = null; try { seen = localStorage.getItem('muse_whatsnew_seen'); } catch {}
  if (seen === APP_VERSION) return;                                   // already saw this version
  const usedBefore = (() => { try { return !!(localStorage.getItem('muse_device_id') || localStorage.getItem('muse_state_cache')); } catch { return false; } })();
  const markSeen = () => { try { localStorage.setItem('muse_whatsnew_seen', APP_VERSION); } catch {} };
  if (seen == null && !usedBefore) { markSeen(); return; }            // brand-new device → record silently
  const idx = WHATS_NEW.findIndex(e => e.v === seen);
  const entries = idx > 0 ? WHATS_NEW.slice(0, idx) : (idx === 0 ? [] : [WHATS_NEW[0]]);   // everything newer than seen (or the latest)
  if (!entries.length) { markSeen(); return; }
  showWhatsNew(entries);
}
function showWhatsNew(entries) {
  _wnIdx = 0;
  _renderWhatsNew(entries || [WHATS_NEW[0]]);
  const m = document.getElementById('whatsnew-modal'); if (m) { m.classList.remove('hidden'); m.style.display = 'flex'; }
}
// ‹ › in the popup header page one release at a time, up to 5 releases back.
const WHATSNEW_MAX_BACK = 5;
let _wnIdx = 0;   // 0 = newest release
function whatsNewNav(delta) {   // +1 = older, -1 = newer
  const maxIdx = Math.min(WHATS_NEW.length, WHATSNEW_MAX_BACK) - 1;
  _wnIdx = Math.max(0, Math.min(maxIdx, _wnIdx + delta));
  _renderWhatsNew([WHATS_NEW[_wnIdx]]);
}
function _renderWhatsNew(list) {
  const body = document.getElementById('whatsnew-body'); if (!body) return;
  const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  body.innerHTML = list.flatMap(e => e.items).map(it => `
    <div class="flex items-start gap-3">
      <span class="material-symbols-outlined text-primary flex-shrink-0" style="font-size:20px;margin-top:1px">${esc(it.icon)}</span>
      <div class="min-w-0"><div class="font-headline font-bold text-on-surface text-sm">${esc(it.t)}</div>
        <div class="text-[13px] font-body text-on-surface-variant leading-snug">${esc(it.d)}</div></div>
    </div>`).join('');
  body.scrollTop = 0;
  const vEl = document.getElementById('whatsnew-version'); if (vEl) vEl.textContent = '· ' + (list[0]?.v || APP_VERSION);
  const maxIdx = Math.min(WHATS_NEW.length, WHATSNEW_MAX_BACK) - 1;
  const prev = document.getElementById('whatsnew-prev'), next = document.getElementById('whatsnew-next');
  if (prev) prev.disabled = _wnIdx >= maxIdx;
  if (next) next.disabled = _wnIdx <= 0;
  const wrap = prev?.parentElement; if (wrap) wrap.style.display = maxIdx <= 0 ? 'none' : '';   // nothing to browse yet
}
function closeWhatsNew() {
  try { localStorage.setItem('muse_whatsnew_seen', APP_VERSION); } catch {}
  const m = document.getElementById('whatsnew-modal'); if (m) { m.classList.add('hidden'); m.style.display = ''; }
}
function openColorKey() { const m = document.getElementById('color-key-modal'); if (m) { const host = document.getElementById('color-key-turns'); if (host) host.innerHTML = window.turnsColorKeyHtml ? window.turnsColorKeyHtml() : ''; m.classList.remove('hidden'); m.style.display = 'flex'; } }
function closeColorKey() { const m = document.getElementById('color-key-modal'); if (m) { m.classList.add('hidden'); m.style.display = ''; } }
Object.assign(window, { showWhatsNew, closeWhatsNew, whatsNewNav, openColorKey, closeColorKey });
// ── Grouped top nav (v4.74) ──────────────────────
// 5 tabs; grouped panels switch via the subnav segments under the header. The Reports group
// (Reports | Payroll) is gated by the viewReports role permission (Settings → Role
// Permissions) — the tab is hidden and direct opens are blocked.
const NAV_GROUPS = {
  floor:      { navId: 'nav-floor',      panels: [['turns','swap_vert','Turns'], ['floorplan','grid_view','Floor Plan'], ['queue','queue','Queue']] },
  money:      { navId: 'nav-money',      panels: [['transactions','receipt_long','Transactions'], ['giftcards','card_giftcard','Gift Cards']] },
  reportsgrp: { navId: 'nav-reportsgrp', panels: [['reports','bar_chart','Reports'], ['payroll','payments','Payroll']] },
  // Admin isn't a real group (its tab always opens the Admin hub). Customers folded INTO the hub (v6.44),
  // so there is no longer a separate Customers panel nor a Settings|Customers subnav.
  admin:      { navId: 'nav-settings',   panels: [['settings','admin_panel_settings','Admin']] },
};
const groupOf = p => Object.keys(NAV_GROUPS).find(g => NAV_GROUPS[g].panels.some(t => t[0] === p));
// Device-local (NOT synced): remembers the last sub-tab per group so a reload — and the header
// "+ Check In" jump to the Floor group — lands on the sub-tab the user last had open.
const lastGroupView = (() => { try { return JSON.parse(localStorage.getItem('muse_last_group_view') || '{}') || {}; } catch { return {}; } })();
const canViewReportsGroup = () => session.canDo('viewReports');
function showDashGroup(g) { showDashPanel(lastGroupView[g] || NAV_GROUPS[g].panels[0][0]); }
// Header "+ Check In": jump to the Floor group (restoring its last sub-tab) and open the walk-in
// New Entry flow. Respects the editor unsaved-guards (open New Entry only AFTER the nav completes,
// since showDashPanel → closeAllModals would otherwise close the modal we just opened).
function headerCheckIn() {
  const go = () => { showDashGroup('floor'); window.showManualAdd?.(); };
  if (window.pmEditorHasUnsaved?.() && window.pmGuardLeave) { window.pmGuardLeave(go); return; }
  if (window.catalogHasUnsaved?.() && window.catalogGuardLeave) { window.catalogGuardLeave(go); return; }
  go();
}
function syncNavForRole() {
  const btn = document.getElementById('nav-reportsgrp');
  if (btn) btn.style.display = canViewReportsGroup() ? '' : 'none';
}
function renderDashSubnav(grp, activePanel) {
  document.querySelectorAll('.subnav-slot').forEach(s => { if (s.innerHTML) s.innerHTML = ''; });
  const global = document.getElementById('dash-subnav');
  if (!grp) { if (global) { global.classList.add('hidden'); global.innerHTML = ''; } return; }
  // The floor group (Turns / Floor Plan / Queue) wears its own glass tray (subnav-seg--floor) and a Queue count;
  // every other switcher keeps the shared look.
  const floor = grp === 'floor';
  const seg = `<div class="subnav-seg${floor ? ' subnav-seg--floor' : ''}">` + NAV_GROUPS[grp].panels.map(([id, icon, label]) =>
    `<button class="subnav-btn${id === activePanel ? ' on' : ''}"${floor ? ` aria-label="${label}" title="${label}"${id === activePanel ? ' aria-current="page"' : ''}` : ''} onclick="showDashPanel('${id}')"><span class="material-symbols-outlined" style="font-size:17px"${floor ? ' aria-hidden="true"' : ''}>${icon}</span><span class="subnav-label">${label}</span>${floor && id === 'queue' ? '<span class="subnav-qbadge" hidden></span>' : ''}</button>`).join('') + '</div>';
  // The "Card info" button rides the switcher only on Queue (its toolbar has no Display button). Turns and
  // Floor Plan (v6.56) both carry a Display pop-up that holds the Card-info switches, so they don't repeat it.
  const html = floor && activePanel === 'queue'
    ? `<div class="flex items-center gap-2 flex-wrap">${seg}${bubblePrefs.bubbleInfoButtonHtml()}</div>`
    : seg;
  const slot = document.getElementById('subnav-slot-' + activePanel);
  if (slot) { slot.innerHTML = html; if (global) { global.classList.add('hidden'); global.innerHTML = ''; } }
  else if (global) { global.classList.remove('hidden'); global.innerHTML = html; }   // fallback row (Customers)
  updateFloorQueueBadge();
}
// Queue count on the Turns / Floor Plan / Queue switcher: guests waiting or in service (the Turns sidebar's
// two lists). Only the badge's text is written — the switcher itself is rebuilt on a tab change, not per op.
function updateFloorQueueBadge() {
  try {
    const b = document.querySelector('.subnav-qbadge'); if (!b) return;
    const n = turns.turnsQueueBadgeCount(store.getState().queue);
    b.textContent = String(n); b.hidden = n === 0;
    b.closest('.subnav-btn')?.setAttribute('aria-label', n ? `Queue, ${n} waiting or in service` : 'Queue');
  } catch (e) { reporter.reportError?.('floor:qbadge', e); }   // cosmetic — never let it abort a render or a tab switch
}

function showDashPanel(panel) {
  // Unsaved-changes guard (price-menu editor) — intercept a tab switch while editing; re-invoke on Save/Discard.
  if (window.pmEditorHasUnsaved?.() && window.pmGuardLeave) { window.pmGuardLeave(() => showDashPanel(panel)); return; }
  if (window.catalogHasUnsaved?.() && window.catalogGuardLeave) { window.catalogGuardLeave(() => showDashPanel(panel)); return; }
  if ((panel === 'reports' || panel === 'payroll') && !canViewReportsGroup()) { utils.showToast('Your role doesn’t have permission to view Reports & Payroll.'); return; }
  closeAllModals();
  ['queue','reports','transactions','payroll','turns','settings','giftcards','calendar','floorplan'].forEach(p => {
    document.getElementById(`panel-${p}`)?.classList.remove('active');
  });
  ['nav-floor','nav-calendar','nav-money','nav-reportsgrp','nav-settings'].forEach(id => { const t = document.getElementById(id); t?.classList.remove('active'); t?.removeAttribute('aria-current'); });
  document.getElementById(`panel-${panel}`)?.classList.add('active');
  const grp = groupOf(panel);
  const navTab = document.getElementById(grp ? NAV_GROUPS[grp].navId : `nav-${panel}`);
  navTab?.classList.add('active'); navTab?.setAttribute('aria-current', 'page');
  if (grp && grp !== 'admin') { lastGroupView[grp] = panel; try { localStorage.setItem('muse_last_group_view', JSON.stringify(lastGroupView)); } catch {} }
  renderDashSubnav(panel === 'settings' ? null : grp, panel);
  syncNavForRole();
  // Re-render the panel being shown so it reflects the latest state. onStateChange only
  // re-renders the ACTIVE panel, so a queue change that landed while another tab was open
  // left the Queue panel stale (a check-in showed in Turns but not Queue until a refresh).
  if (panel === 'queue')        { queue.renderQueue(); queue.updateStats(); }
  if (panel === 'floorplan')    floorplan.renderFloorPlan();
  if (panel === 'reports')      reports.setReportRange('today');
  if (panel === 'transactions') reports.renderTransactions();
  if (panel === 'payroll')      reports.renderPayrollPage();
  if (panel === 'settings')     settings.renderSettingsPanel();
  if (panel === 'giftcards')    giftcards.renderGiftCards();
  if (panel === 'calendar')     calendar.initCalendar();
  if (panel === 'turns') {
    const di = document.getElementById('turns-history-date'); if (di && !di.value) di.value = utils.todayStr();
    turns.renderTurns();
  }
  maybeShowWhatsNew();   // fallback trigger: catches the dashboard being reached by any path (gated to the desk screen)
}
function toggleStaffScheduleView() {
  const listView = document.getElementById('staff-list-view'), scheduleView = document.getElementById('staff-schedule-view'), btn = document.getElementById('schedule-view-btn');
  if (!listView || !scheduleView) return;
  const showingSchedule = !scheduleView.classList.contains('hidden');
  listView.classList.toggle('hidden', !showingSchedule);
  scheduleView.classList.toggle('hidden', showingSchedule);
  if (btn) { btn.style.background = showingSchedule ? '' : 'var(--primary)'; btn.style.color = showingSchedule ? '' : 'var(--on-primary)'; }
  if (!showingSchedule) staff.renderSchedule();
}
function showStaffListView() {
  document.getElementById('staff-list-view')?.classList.remove('hidden');
  document.getElementById('staff-schedule-view')?.classList.add('hidden');
  const btn = document.getElementById('schedule-view-btn'); if (btn) { btn.style.background = ''; btn.style.color = ''; }
}
Object.assign(window, { goTo, showDashPanel, showDashGroup, headerCheckIn, toggleStaffScheduleView, showStaffListView });

// ── iPad account-avatar unread badge ────────
// On tablet (≤1194px) the chat + support buttons collapse into the account menu, so their
// unread counts are summed onto one badge on the avatar (plus per-row badges in the menu).
// A main.js local (not auto-glued), so it's attached to window explicitly and the feature
// modules call window.refreshAccountUnread?.() — avoids a main.js↔feature import cycle.
// The avatar badge is display:none on desktop via CSS, so this is a visual no-op there.
function refreshAccountUnread() {
  const chatN = chat.chatUnreadCount?.() || 0;
  const supN  = support.supportUnreadCount?.() || 0;
  const txt = utils.accountUnreadText(chatN, supN);   // still used for the tablet account-button aria-label
  // The avatar combined badge (#acct-unread-badge) and the account-menu support badge (#menu-support-badge)
  // were retired — the notification bell now owns those signals. Only the account-menu CHAT row keeps a badge.
  const cb = document.getElementById('menu-chat-badge');
  if (cb) { cb.textContent = chatN > 9 ? '9+' : String(chatN); cb.classList.toggle('hidden', chatN <= 0); }
  const btn = document.getElementById('logged-in-user-btn');
  // Announce the combined count only where the avatar badge is actually shown (tablet ≤1194px).
  // On desktop the unread lives on the separate chat/support buttons, so attributing it to the
  // account button would mislead a screen-reader user.
  const onTablet = !!window.matchMedia?.('(max-width: 1194px)')?.matches;
  if (btn) {
    if (onTablet) btn.setAttribute('aria-label', txt ? `Account, ${chatN + supN} unread` : 'Account');
    else btn.removeAttribute('aria-label');   // desktop: unchanged — the button keeps announcing the staff name + its title
  }
}
Object.assign(window, { refreshAccountUnread });
// Keep the account-button aria-label correct when a desktop window is dragged across the 1194px
// boundary with no new chat/support event (the visible badge already tracks it via CSS media query).
window.matchMedia?.('(max-width: 1194px)')?.addEventListener?.('change', refreshAccountUnread);

// Let a mouse wheel scroll the top nav horizontally when it overflows a narrow desktop window
// (touch already pans it; the scrollbar is hidden via .no-scroll). justify-content:safe center
// keeps both ends reachable when it overflows.
(() => {
  const nav = document.getElementById('dash-nav');
  if (!nav) return;
  nav.addEventListener('wheel', (e) => {
    if (!e.deltaY || nav.scrollWidth <= nav.clientWidth) return;   // only hijack a vertical wheel when it actually overflows
    e.preventDefault();
    nav.scrollLeft += e.deltaY;
  }, { passive: false });
})();

// Live-sync status pill: tapping it forces a reconnect + fresh snapshot (catches up any
// changes missed while the socket was asleep), then reports state.
window.forceSyncNow = () => {
  // If the block is a missing sign-in, retrying the sync just 401s again — open the PIN screen instead.
  if (store.getState().authNeeded) { window.showPinModal?.(); return; }
  sync.resync?.(); utils.showToast(store.getState().connected ? 'Live — syncing…' : 'Reconnecting…');
};

// ── Square auto-paid ──────────────────────────────
// The Square return tab writes muse_sq_paid on a successful charge; this (main)
// tab marks those customers Paid. Triggered by the storage event (return tab
// wrote it), regaining focus, and hydrate (covers a reopened app). IDs not yet in
// the hydrated queue are kept for a later pass; degrades to manual Mark Paid.
function applySquarePaidFlag() {
  let flag; try { flag = JSON.parse(localStorage.getItem('muse_sq_paid') || 'null'); } catch (e) { return; }
  if (!flag || !flag.ids || !flag.ids.length) return;
  if (Date.now() - (flag.at || 0) > 10 * 60 * 1000) { localStorage.removeItem('muse_sq_paid'); return; }
  const queue = store.getState().queue, remaining = [];
  flag.ids.forEach(id => {
    const e = queue.find(x => String(x.id) === String(id));
    if (!e) { remaining.push(id); return; }                 // not hydrated yet — retry on a later trigger
    if (!['paid', 'done'].includes(e.status)) window.updateStatus?.(String(id), 'paid');
  });
  if (remaining.length) localStorage.setItem('muse_sq_paid', JSON.stringify({ ids: remaining, at: flag.at }));
  else localStorage.removeItem('muse_sq_paid');
}
window.addEventListener('storage', e => { if (e.key === 'muse_sq_paid' && e.newValue) applySquarePaidFlag(); });
// NB: the day rollover is intentionally NOT triggered straight off visibilitychange — it would run
// on stale cached config before a resync lands (and could wrongly clear the roster). The resync
// fired on tab-visible pulls a fresh snapshot whose hydrate runs runDayRolloverIfNeeded with
// server-confirmed state (see onStateChange 'hydrate').
document.addEventListener('visibilitychange', () => { if (!document.hidden) { applySquarePaidFlag(); checkSquarePending(); checkAppVersion(); helcim.checkUnfinalizedCharges?.(); if (session.getActiveUser?.()) support.pollSupportUnread?.(); } });

// Installed-PWA fallback for the Square charge. On iOS a Home-Screen app is resumed
// after the Square hand-off WITHOUT the callback data, so the muse_sq_paid handoff
// above never fires (there's no return tab). But proceedSquarePayment stashed
// muse_sq_pending in this app's own storage right before launching Square, so on
// resume we ask the operator whether the charge went through — iOS gives us no way to
// know — and mark Paid on confirm. Handled once: the pending flag is cleared the moment
// we prompt, and we skip if the Safari return tab already wrote muse_sq_paid.
function checkSquarePending() {
  let pend; try { pend = JSON.parse(localStorage.getItem('muse_sq_pending') || 'null'); } catch (e) { return; }
  if (!pend || !pend.ids || !pend.ids.length) return;
  if (Date.now() - (pend.at || 0) > 8 * 60 * 1000) { localStorage.removeItem('muse_sq_pending'); return; }
  if (localStorage.getItem('muse_sq_paid')) return;   // Safari return tab is handling it
  localStorage.removeItem('muse_sq_pending');          // handle once
  const ids = pend.ids.map(String);
  const amt = pend.cents ? ` — $${(pend.cents / 100).toFixed(2)}` : '';
  const who = pend.names || 'this customer';
  const markPaid = () => {
    ids.forEach(id => { const e = store.getState().queue.find(x => String(x.id) === id); if (e && !['paid', 'done'].includes(e.status)) window.updateStatus?.(id, 'paid'); });
    utils.showToast('Marked paid');
  };
  if (window.showWarnModal) window.showWarnModal('Square payment complete?', `Mark ${who}${amt} as Paid? Tap Confirm if the charge went through in Square, or Cancel if it was canceled.`, markPaid);
}

// ── Store subscription → re-render the active panel on (remote) changes ───────
// All wording/priority lives in the pure syncPillModel (tested); the colours live in css, keyed off
// data-state — so the pill and the banner can't drift apart. Painted through makeSyncPillPainter, which
// holds a routine save's brief "Syncing" back so the header doesn't jump on every save (v6.39).
function syncPillModelFor(state) {
  return syncPillModel({
    connected: state.connected, pendingCount: state.pendingCount,
    failedCount: (sync.failedOps?.() || []).length, authNeeded: state.authNeeded,
  });
}
const paintSyncPill = makeSyncPillPainter(m => {
  const pill = document.getElementById('sync-pill'); if (!pill) return;
  pill.dataset.state = m.state;
  pill.title = m.title;
  const ico = document.getElementById('conn-ico'); if (ico) ico.textContent = m.icon;
  const text = document.getElementById('conn-text'); if (text) text.textContent = m.text;
}, () => syncPillModelFor(store.getState()));
function updateSyncIndicator(state) {
  if (!document.getElementById('sync-pill')) return;
  paintSyncPill(syncPillModelFor(state));
}
// ── Loud offline / unsynced banner (safeguard #2) ────────────────────────────
// A bar above the header, shown when offline / syncing a backlog / a write failed / sign-in
// needed, so staff KNOW their work is saved and don't re-enter customers. Debounced so a write burst or
// a brief wifi blip can't flicker it or jump the board (the pill holds a routine save's "Syncing" for the
// same 800 ms — makeSyncPillPainter — and shows every other state at once). Reads the same
// state as updateSyncIndicator via the pure syncBannerModel.
let _sbTimer = null;
function renderSyncBanner(state) {
  const model = syncBannerModel({
    connected: state.connected, pendingCount: state.pendingCount,
    failedCount: (sync.failedOps?.() || []).length, authNeeded: state.authNeeded,
  }, 'desk');
  clearTimeout(_sbTimer);
  _sbTimer = setTimeout(() => applySyncBanner(model), model.kind === 'hidden' ? 400 : 800);
}
function applySyncBanner(model) {
  const el = document.getElementById('sync-banner'); if (!el) return;
  // The banner is a flex child of #screen-desk above the header bubble, so showing it displaces the
  // header + content area automatically — no height var needed.
  if (model.kind === 'hidden') { el.className = 'sync-banner hidden'; el.innerHTML = ''; return; }
  el.className = `sync-banner sync-banner--${model.tone}${model.pulse ? ' sync-banner--pulse' : ''}`;
  el.innerHTML = `<span class="sync-banner__icon material-symbols-outlined" aria-hidden="true">${syncBannerIcon(model.kind)}</span><div class="sync-banner__text"><div class="sync-banner__title">${utils.escHtml(model.title)}</div><div class="sync-banner__sub">${utils.escHtml(model.sub)}</div></div>`;
  if (model.action) { const b = document.createElement('button'); b.className = 'sync-banner__btn'; b.textContent = model.actionLabel; b.onclick = () => syncBannerDo(model.action); el.appendChild(b); }
}
function syncBannerDo(action) {
  if (action === 'retry' || action === 'pin') { window.forceSyncNow?.(); return; }
  if (action === 'recovery') {
    if (session.getActiveUser?.()?.role !== 'admin') { utils.showToast('A change needs recovery — ask an admin (Settings → Data Recovery).'); return; }
    showDashPanel('settings'); setTimeout(() => settings.settingsOpenLeaf?.('settings-recovery-section'), 60);
  }
}

// One-time cleanup of a stray inert config key ('x') left by an ops probe on 2026-07-02.
// Nothing reads it; neutralize it to null once per session (self-heals across devices).
let _cfgXPurged = false;
function _purgeStrayConfigX() {
  if (_cfgXPurged) return;
  const c = store.getState().config || {};
  if (c.x != null) { _cfgXPurged = true; sync.dispatch('config.set', { key: 'x', value: null }); }
}
function onStateChange(state, changed) {
  updateSyncIndicator(state);
  renderSyncBanner(state);   // loud banner on the same triggers (incl. connection) — debounced inside
  notifications.refreshNotifBell?.();   // bell recompute on EVERY op incl. connection/task/chat (debounced inside)
  if (changed === 'connection') return;
  updateFloorQueueBadge();   // before the desk gate: the count stays right while Floor Plan / Queue is showing
  if (changed === 'chat.append') chat.onChatSync();   // a new chat message — refresh the open panel + badge (its own op, not 'config')
  if (changed === 'hydrate') { applySquarePaidFlag(); runDayRolloverIfNeeded(); helcim.checkUnfinalizedCharges?.(); _purgeStrayConfigX(); }   // apply pending Square auto-paid + roll over the day; catch any unfinalized Helcim charge (throttled)
  if (changed === 'hydrate' || (changed && changed.startsWith('config'))) {
    photos.setLogo(); auth.updateLoggedInDisplay(); chat.onChatSync(); timeclock.renderClockButton(); helcim.syncProcessorClass();
    checkin.renderKioskHandoff?.();     // kiosk side: show/update/hide the pushed check-in window
    queue.onDeskHandoffState?.();        // desk side: resolve a waiting "sent to kiosk" view
    queue.refreshManualAddChrome?.();    // keep the manual-add footer label/banner in sync if config changed elsewhere
    syncNavForRole();   // a role_permissions toggle (any device) can show/hide the Reports tab
    // The customer directory is now a DO entity — it hydrates from the snapshot like records,
    // so no Square auto-pull on boot. (A one-time "Import from Square" seeds it; see the
    // Customers tab.) square-customers.js rebuilds its directory caches on every store change.
  }
  const desk = document.getElementById('screen-desk');
  if (!desk || !desk.classList.contains('active')) return;
  queue.refreshOpenAssignFields?.();   // reflect a tech's synced price into an open Assign & Price modal
  queue.refreshOpenAssignTechColumn?.();   // keep the parity Technicians column's status/Next/order live
  const active = document.querySelector('.dash-panel.active'); if (!active) return;
  switch (active.id) {
    case 'panel-turns':        turns.renderTurns(); break;
    case 'panel-floorplan':    floorplan.renderFloorPlan(); break;
    case 'panel-queue':        queue.renderQueue(); queue.updateStats(); break;
    case 'panel-reports':      reports.runReport(); break;
    case 'panel-transactions': reports.renderTransactions(); break;
    case 'panel-payroll':      reports.renderPayrollPage(); break;
    case 'panel-giftcards':    giftcards.renderGiftCards(); break;
  }
}

// ── Version check (display + tap for a HARD reload; no auto-reload loop) ───────
// The version label sits inside the header's account button and never takes the tap itself: the
// whole button opens the account menu (on a tablet the label IS most of that button, and the menu
// is the only way to Clock out / Log out). When a newer version is live the label shows "vX ↻" and
// pulses, the menu's first row becomes "Update to vX", the bell lists it, and a prompt pops once per
// version. On an installed iPad app a plain reload can keep serving the cached version, so that
// prompt unregisters the service worker + clears the cache and reloads. Data is untouched.
let _autoPromptedVersion = null;   // newest version we've already auto-popped this session
let _updateAvailableVersion = null;   // the newer version string when an update is live, else null
window.updateAvailableVersion = () => _updateAvailableVersion;   // read by the notification bell + the account-menu row
// The account menu's "Update to vX" row — shown only while a newer version is live.
function setUpdateMenuRow(version) {
  const row = document.getElementById('user-menu-update');
  if (!row) return;
  row.style.display = version ? 'flex' : 'none';
  const divider = document.getElementById('user-menu-update-divider'); if (divider) divider.style.display = version ? 'block' : 'none';
  const label = document.getElementById('user-menu-update-label'); if (label) label.textContent = version ? `Update to ${version}` : 'Update the app';
}
async function checkAppVersion() {
  const badge = document.getElementById('app-version-badge');
  if (!badge) return;
  badge.textContent = APP_VERSION;
  badge.classList.remove('update-pulse');
  setUpdateMenuRow(null);
  _updateAvailableVersion = null;
  try {
    const res = await fetch('/musedashboard/version.json?_=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data.version && data.version !== APP_VERSION) {
      badge.textContent = data.version + ' ↻';
      badge.classList.add('update-pulse');   // E2: make the pending update discoverable
      setUpdateMenuRow(data.version);
      _updateAvailableVersion = data.version;
      // The badge alone kept getting missed — pop a prominent prompt once per new version
      // (on boot and on every tab-resume until they update).
      if (_autoPromptedVersion !== data.version) { _autoPromptedVersion = data.version; utils.showUpdatePopup(data.version); }
    }
  } catch (e) {}
  notifications.refreshNotifBell?.();   // reflect the update row in the bell
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('/musedashboard/sw.js').catch(e => console.warn('[SW] registration failed:', e));
}

// ── Daily rollover (self-healing, midnight boundary) ──────────────────────────
// Replaces the old fragile 4 AM `setTimeout` reset. The day boundary no longer affects data
// integrity (records are the source of truth — see buildCombinedRecords), so this is just
// board hygiene + new-day housekeeping. Runs on hydrate, on tab-visible, and on a timer
// armed to the next local midnight; idempotent, so running it repeatedly is safe.
function runDayRolloverIfNeeded() {
  const today = utils.todayStr();
  const st = store.getState();
  const recIds = new Set((st.records || []).filter(r => r.status !== 'deleted').map(r => String(r.id)));
  // Finished tickets from a previous day that are ALREADY saved as a record — safe to drop
  // from the live board (the record is the permanent copy). Computed BEFORE we clear, so the
  // archive below still sees them. Active or unrecorded entries are never auto-removed.
  const stale = (st.queue || []).filter(e =>
    (e.status === 'paid' || e.status === 'done') &&
    recIds.has(String(e.id)) &&
    utils.localDateStr(new Date(e.checkinTime)) < today);
  // New-day housekeeping — once per day GLOBALLY (gated on the SHARED, synced last_rollover_date,
  // not a per-device marker). This is the fix for "my selected technicians disappeared mid-day":
  // the housekeeping CLEARS the roster (rolloverTurns → setOrder([])), and that clear broadcasts to
  // every device. With the old per-device gate, any device first opened mid-day (its local marker
  // still on yesterday) would think it was a new day, run the clear, and wipe the roster everyone
  // was using. Reading the marker from synced config means a device that shows up mid-day sees
  // "already rolled over today" and leaves the roster alone. Only callers with FRESH server state
  // run this (hydrate + the midnight timer) — NOT the raw visibilitychange path, which can fire on
  // stale cached config before a resync lands.
  const globalLast = st.config?.last_rollover_date || '';
  const action = utils.rolloverAction(globalLast, today);
  let didRollover = false;
  if (action === 'seed') {
    // Marker absent (fresh DO, or upgrading from the per-device scheme): seed to today WITHOUT
    // clearing anything, so the upgrade itself can never wipe a live roster.
    sync.dispatch('config.set', { key: 'last_rollover_date', value: today });
  } else if (action === 'rollover') {
    sync.dispatch('config.set', { key: 'last_rollover_date', value: today });   // claim first (synced) so other devices skip
    try { turns.rolloverTurns(globalLast); } catch (e) {}                        // archive closed day + clear the rotation
    sync.dispatch('config.set', { key: 'turns_break', value: [] });
    sync.dispatch('config.set', { key: 'chat_log', value: [] });                 // staff chat starts fresh each day
    utils.showToast("New day — yesterday's history saved");
    didRollover = true;
  }
  // Safe board cleanup — runs every time (idempotent); also self-heals a stale entry that a
  // still-connected device re-pushed from its outbox after a clear.
  if (stale.length) {
    stale.forEach(e => sync.dispatch('queue.remove', { id: e.id }));
    window.logAudit?.('Day rollover', `Cleared ${stale.length} finished ticket(s) from a prior day`);
  }
  if (stale.length || didRollover) { queue.renderQueue(); queue.updateStats(); turns.renderTurns(); chat.renderChat(); chat.updateChatBadge(); }
  settings.checkinBypassDailyReminder?.();   // once-a-day nudge while waiver bypass mode is left on
}
// Arm a one-shot timer to the next local midnight (+30s); it re-arms itself after firing.
// Hydrate + visibilitychange are the real safety net (cover device sleep / clock changes);
// this timer only handles a device left open across midnight.
function armMidnightRollover() {
  const now = new Date();
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 30);
  setTimeout(() => { runDayRolloverIfNeeded(); armMidnightRollover(); }, nextMidnight - now);
}

// ── PWA install ───────────────────────────────────
let _pwaInstallEvent = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); _pwaInstallEvent = e; document.getElementById('pwa-install-banner')?.classList.remove('hidden'); });
window.addEventListener('appinstalled', () => { _pwaInstallEvent = null; document.getElementById('pwa-install-banner')?.classList.add('hidden'); });
window.promptPwaInstall = () => { if (!_pwaInstallEvent) return; _pwaInstallEvent.prompt(); _pwaInstallEvent.userChoice.then(() => { _pwaInstallEvent = null; document.getElementById('pwa-install-banner')?.classList.add('hidden'); }); };

// ── Keyboard shortcuts ────────────────────────────
function wireKeyboard() {
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      // A calc in progress (an amount field with a typed expression) → Enter CONFIRMS the number and
      // keeps the modal open. A second Enter (now a plain number) falls through to Save below.
      if (utils.commitAmountField(document.activeElement)) { e.preventDefault(); return; }
      const gm = document.getElementById('group-assign-modal');
      if (gm && !gm.classList.contains('hidden')) { e.preventDefault(); queue.saveGroupAssignments(); return; }
      const dg = document.getElementById('dup-guard-modal');
      if (dg && !dg.classList.contains('hidden')) { e.preventDefault(); return; }   // duplicate warning open — Enter must not re-submit behind it
      const mm = document.getElementById('manual-modal');
      if (mm && !mm.classList.contains('hidden')) {
        if (document.getElementById('manual-waiting-overlay')) { e.preventDefault(); return; }   // waiting on the kiosk — Enter must not re-send
        const tag = document.activeElement?.tagName; if (tag !== 'SELECT' && tag !== 'TEXTAREA') { e.preventDefault(); queue.submitManualAdd(); return; }
      }
    }
    if (e.key === 'Escape') {
      if (queue.apEscapeHandled?.()) return;   // parity chair picker / tech select-mode first — before the whole money modal
      for (const [id, fn] of MODAL_CLOSERS) { const el = document.getElementById(id); if (el && !el.classList.contains('hidden')) { fn(); return; } }
      const chatP = document.getElementById('chat-panel');
      if (chatP && !chatP.classList.contains('hidden')) { chat.closeChat(); return; }
      const calDD = document.getElementById('cal-selector-dropdown');
      if (calDD && !calDD.classList.contains('hidden')) { calendar.calSelectorCancel(); return; }
      const checkinScreen = document.getElementById('screen-checkin');
      if (checkinScreen && checkinScreen.classList.contains('active')) { goTo('screen-welcome'); return; }
      const pinModal = document.getElementById('pin-modal');
      if (pinModal && !pinModal.classList.contains('hidden')) { pinModal.classList.add('hidden'); pinModal.style.display = ''; }
    }
  });
}

// ── Square POS return handler ─────────────────────
// Square's mobile-web payment flow returns by opening callback_url in a NEW Safari
// tab — Apple's sandbox won't let an external app reuse an existing tab, so the tab
// itself is unavoidable (confirmed by Square). When we detect that return, show a
// tiny self-closing screen instead of booting a second live dashboard, and try to
// auto-close (best-effort; iOS usually blocks closing a non-script-opened tab).
function handleSquarePosReturn() {
  const fields = (s) => { const o = {}; try { new URLSearchParams(s).forEach((v, k) => { o[k] = v; }); } catch (e) {} return o; };
  const p = { ...fields(location.hash.replace(/^#/, '')), ...fields(location.search.replace(/^\?/, '')) };
  if (p.data) { try { Object.assign(p, JSON.parse(p.data)); } catch (e) {} }
  if (!['status', 'transaction_id', 'client_transaction_id', 'error_code'].some(k => k in p)) return false;

  const errored = p.status === 'error' || !!p.error_code;
  // On a successful charge, hand the stashed party off to the main tab to mark Paid.
  try {
    if (!errored) { const pend = JSON.parse(localStorage.getItem('muse_sq_pending') || 'null'); if (pend && pend.ids && pend.ids.length) localStorage.setItem('muse_sq_paid', JSON.stringify({ ids: pend.ids, at: Date.now() })); }
    localStorage.removeItem('muse_sq_pending');
  } catch (e) {}
  document.title = 'Muse — Payment';
  document.body.innerHTML = `
    <div style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#e8ecee;font-family:-apple-system,system-ui,sans-serif;">
      <div style="text-align:center;padding:32px;max-width:340px;">
        <div style="font-size:56px;line-height:1;margin-bottom:16px;">${errored ? '⚠️' : '✓'}</div>
        <div style="font-size:22px;font-weight:800;color:#1a5252;margin-bottom:8px;">${errored ? 'Payment not completed' : 'Payment complete'}</div>
        <div style="font-size:15px;color:#555;margin-bottom:24px;">You can close this tab and return to the Muse dashboard.</div>
        <button onclick="window.close()" style="background:#1a5252;color:#fff;border:none;padding:14px 28px;border-radius:14px;font-size:16px;font-weight:700;">Close tab</button>
      </div>
    </div>`;
  try { window.close(); } catch (e) {}
  setTimeout(() => { try { window.close(); } catch (e) {} }, 300);
  return true;
}

// ── Global error surface ──────────────────────────
// On a headless front-desk iPad nobody watches the console — an uncaught error/rejection
// would otherwise leave a frozen screen with no signal. Best-effort: log + a throttled toast.
let _lastErrToast = 0;
function _errToast() {
  const now = Date.now();
  if (now - _lastErrToast < 15000) return;   // don't spam if errors cascade
  _lastErrToast = now;
  try { utils.showToast('Something went wrong. If the screen seems stuck, close and reopen the app.'); } catch (e) {}
}
window.addEventListener('error', e => { try { console.warn('[error]', e?.error || e?.message); _errToast(); reporter.reportError('window.error', (e && (e.error || e.message)) || 'error'); } catch (x) {} });
window.addEventListener('unhandledrejection', e => { try { console.warn('[unhandledrejection]', e?.reason); reporter.reportError('unhandledrejection', (e && e.reason) || 'rejection'); } catch (x) {} });

// ── Boot ──────────────────────────────────────────
async function boot() {
  if (handleSquarePosReturn()) return; // don't boot a 2nd live app in the Square return tab
  reporter.initReporter();            // flush any queued error reports + re-flush on reconnect
  setupBackHandler();                 // OS back returns to the previous screen, never reloads the PWA
  await sync.start();                 // hydrate from the cache (async — IndexedDB) BEFORE the first render/decisions
  queue.applyCheckinWbUrlFlag();      // ?checkinwb=1|0 opts this browser in/out of the check-in workbench (device-local)
  queue.applyApParityUrlFlag();       // ?apparity=1|0 opts this browser in/out of the Assign & Price parity picker (device-local)
  floorV2.applyFloorV2UrlFlag();      // ?floorv2=1|0 opts this browser in/out of the v2 container floor plan (device-local)
  store.subscribe(onStateChange);
  applyGlassTheme(savedThemeId());    // re-assert the saved Liquid-Glass palette after hydrate

  utils.startClock();
  utils.updateDeskDate();
  utils.startElapsedTimer();
  checkin.renderGuestsContainer();
  photos.setLogo();
  queue.renderQueue();
  auth.updateLoggedInDisplay();
  chat.initChatDeskNotify();   // dashboard opts into desktop notifications for new chat messages
  chat.onChatSync();   // baseline the chat unread badge from cache on load
  apptReminders.startApptReminders();   // appointment reminder banners (30s timer)
  updateSyncIndicator(store.getState());
  renderSyncBanner(store.getState());

  // Confirm screen: tap anywhere to return to welcome
  const confirmScreen = document.getElementById('screen-confirm');
  if (confirmScreen) {
    const reset = () => { clearTimeout(window._confirmResetTimer); goTo('screen-welcome'); };
    confirmScreen.addEventListener('click', reset);
    confirmScreen.addEventListener('touchend', e => { e.preventDefault(); reset(); });
  }

  wireKeyboard();
  armMidnightRollover();
  utils.initAmountFieldCalc();   // desktop: evaluate "40+5" typed into an amount field on blur
  refreshAccountUnread();        // iPad: paint the account-avatar unread badge from the initial counts
  notifications.refreshNotifBell?.();   // notification bell: initial paint
  // Fallback heartbeat so nothing goes stale if a source's own refresh hook is missed (e.g. a failed
  // write cleared outside the store, or a clock change via a direct action). Skipped while hidden.
  setInterval(() => { if (!document.hidden) notifications.refreshNotifBell?.(); }, 60 * 1000);
  checkAppVersion();
  // Also poll periodically so an always-open front-desk iPad (which never fires a fresh
  // launch/visibilitychange) still notices a new deploy and prompts on its own. Skipped while
  // hidden — visibilitychange already covers the return-to-app case.
  setInterval(() => { if (!document.hidden) checkAppVersion(); }, 20 * 60 * 1000);
  // Support-ticket unread signal: paints the dashboard button badge (replies for the staffer) and
  // the Settings-nav dot (new tickets, admin only). Poll is the reliable signal; push is a bonus.
  const pollSupport = () => { if (!document.hidden && session.getActiveUser?.()) support.pollSupportUnread?.(); };
  pollSupport();
  setInterval(pollSupport, 3 * 60 * 1000);
  registerServiceWorker();
  chat.chatPushResync?.();   // silently re-tag this device for the signed-in FD user's chat push (never prompts)
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
