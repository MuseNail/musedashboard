// ── Floor Plan v2 — container layout engine (flag-gated, client-only) ────────
// The live render, floor interactions, and the Layout Studio editor for the redesigned
// floor. Gated behind floorV2Active(): salon-wide config.floor_plan_v2 (default OFF) with
// a per-device ?floorv2=1|0 opt-in (sticky in localStorage muse_floorv2). When the flag is
// OFF this module does nothing and the classic floorplan.js render is byte-identical.
// Pure cores live in floor-v2-core.js (unit-tested); this module wires them to the DOM.
import { floorV2Enabled, floorV2UrlOverride, layoutRects, treeLeaves, dockSplit,
  categoryTileSizes, collectFloorV2, buildDefaultContainers, reconcileContainers, normalizeCells,
  DEFAULT_CONTAINER_GAP } from './floor-v2-core.js';
import { getState } from '../store.js';
import { escHtml, todayStr, localDateStr } from '../utils.js';
import { getAssignmentStatus, isPaidStatus } from './status.js';
import { stationDefs, stationCategories, getStations, stationType, stationLabel, categoryDef } from './queue.js';
import { turnsSideCardHtml, turnsSideSectionHtml, turnsSidebarCtx, turnsSidebarMembers, turnsRosterCells } from './turns.js';

// Is V2 the active floor surface for THIS device? config.floor_plan_v2 (salon-wide, default
// OFF) with a device override. Guarded so a read error can never knock out the classic floor.
export function floorV2Active() {
  try { return floorV2Enabled(getState().config?.floor_plan_v2, localStorage.getItem('muse_floorv2')); }
  catch { return false; }
}

// Run once at boot: ?floorv2=1 opts THIS browser in (sticky), ?floorv2=0 opts out. Stores BOTH
// '1' and '0' (like ap_parity) so a device can opt OUT after the owner flips the salon-wide flag.
export function applyFloorV2UrlFlag() {
  try {
    const v = floorV2UrlOverride(window.location?.search);
    if (v === '1') { localStorage.setItem('muse_floorv2', '1'); window.toast?.('New Floor Plan ON for this browser'); }
    else if (v === '0') { localStorage.setItem('muse_floorv2', '0'); window.toast?.('New Floor Plan OFF for this browser'); }
  } catch {}
}

// ── Model resolution (derive-on-read, reconcile, graft) ──────────────────────
const CFG = () => getState().config;
const q = () => getState().queue;

// Resolve the container model for rendering: the saved config.floor_containers, else a default
// derived from today's free-position layout (buildDefaultContainers). Then reconcile in memory so
// every real station lands in a cell (a station added salon-wide mid-test, a deleted one cleared),
// and graft any reconcile-added container into the tree so it gets a rect. Nothing is persisted here
// — a pure look-at-V2 writes no shared config (D1). The Studio persists on an explicit edit.
export function resolveModel() {
  const defs = stationDefs(), cats = stationCategories();
  const saved = CFG().floor_containers;
  let base;
  if (saved && saved.tree && Array.isArray(saved.containers) && saved.containers.length) {
    base = { tree: saved.tree, containers: saved.containers, gap: saved.gap || { ...DEFAULT_CONTAINER_GAP } };
  } else {
    base = buildDefaultContainers(defs, cats, CFG().station_layout || {});
  }
  const containers = reconcileContainers(base.containers, defs, cats);
  const tree = graftMissingLeaves(base.tree, containers);
  const gap = base.gap && typeof base.gap.h === 'number' ? base.gap : { ...DEFAULT_CONTAINER_GAP };
  return { tree, containers, gap };
}
// Add any container not yet in the tree (reconcile appended it) as a bottom split of the first leaf,
// so it receives a rect and renders. A tree leaf whose container is gone simply draws no tile.
function graftMissingLeaves(tree, containers) {
  let t = tree || null;
  const leaves = new Set(treeLeaves(t || {}));
  for (const c of containers) {
    if (leaves.has(c.id)) continue;
    const anchor = treeLeaves(t || {})[0];
    t = anchor ? dockSplit(t, anchor, c.id, 'bottom') : { leaf: c.id };
    leaves.add(c.id);
  }
  return t;
}

// ── Live render ──────────────────────────────────────────────────────────────
const V2_ROSTER_W = 176;              // left tech column (narrower than the Turns board's 224)
const V2_SIDEBAR_W = 300;             // right Waiting / In Service / Done column (the one scroller)
let _resizeWired = false, _resizeRaf = 0;

// Is this entry on the floor today (not paid, checked in today)? Mirrors collectFloor's gate.
function _isTodayEntry(e) {
  try { return localDateStr(new Date(e.checkinTime)) === todayStr(); } catch { return true; }
}

export function renderFloorPlanV2() {
  const host = document.getElementById('floorplan-v2');
  if (!host) return;
  host.classList.remove('hidden');
  _wireResize();

  const model = resolveModel();
  const stationIds = getStations();
  const { byStation } = collectFloorV2(q(), {
    isPaid: isPaidStatus, assignmentStatus: getAssignmentStatus, stationIds, isToday: _isTodayEntry,
  });

  // Skeleton first so the floor region can be measured, then fill each region.
  host.innerHTML = `<div class="fpv2-wrap">
      <div class="fpv2-roster" id="fpv2-roster"></div>
      <div class="fpv2-floor" id="fpv2-floor"></div>
      <div class="fpv2-sidebar" id="fpv2-sidebar"></div>
    </div>`;
  const wrap = host.querySelector('.fpv2-wrap');
  const floorEl = host.querySelector('#fpv2-floor');
  // Height: fill the viewport below the floor's top; the FLOOR never scrolls (desktop or iPad), only
  // the sidebar does. A sane floor of 320px keeps it usable on a short window.
  const top = wrap.getBoundingClientRect().top;
  const bodyH = Math.max(320, Math.round(window.innerHeight - top - 16));
  wrap.style.height = bodyH + 'px';

  renderV2Roster(host.querySelector('#fpv2-roster'));
  renderV2Sidebar(host.querySelector('#fpv2-sidebar'));
  renderV2Floor(model, floorEl, byStation, bodyH);
}

function renderV2Roster(el) {
  if (!el) return;
  const cells = turnsRosterCells();
  if (!cells.length) { el.innerHTML = '<div class="fpv2-roster-empty">No technicians in the rotation.</div>'; return; }
  // Each Turns tech cell wrapped so the floor drag engine can lift it onto a station (slice 4).
  el.innerHTML = cells.map(c => `<div class="floor-tech fpv2-tech" data-tech-id="${escHtml(c.staffId)}" title="Tap for status · drag onto a chair to assign">${c.html}</div>`).join('');
}

function renderV2Sidebar(el) {
  if (!el) return;
  const { waiting, inservice, complete } = turnsSidebarMembers(q());
  const ctx = turnsSidebarCtx(() => ({ cls: '', attrs: '' }));   // floor cards: no hover/spotlight engine
  el.innerHTML =
    turnsSideSectionHtml('waiting', 'Waiting', waiting.length + ' waiting', waiting, 'No one waiting', ctx) +
    turnsSideSectionHtml('inservice', 'In Service', inservice.length + ' in service', inservice, 'No one in service', ctx) +
    turnsSideSectionHtml('done', 'Done &amp; Awaiting Price', complete.length + ' to pay', complete, 'No one to pay', ctx);
}

function renderV2Floor(model, floorEl, byStation, bodyH) {
  if (!floorEl) return;
  const floorW = floorEl.clientWidth || 720;
  const floorH = bodyH;
  const rects = layoutRects(model.tree, { x: 0, y: 0, w: floorW, h: floorH });
  const tiles = categoryTileSizes(model.containers, rects);
  const gap = model.gap;
  const ctx = turnsSidebarCtx(() => ({ cls: '', attrs: '' }));   // identical cards on the chairs
  let html = '';
  for (const c of model.containers) {
    const r = rects[c.id]; if (!r) continue;
    const x = r.x + gap.h / 2, y = r.y + gap.v / 2;
    const w = Math.max(0, r.w - gap.h), h = Math.max(0, r.h - gap.v);
    const accent = categoryDef(c.categoryId)?.color || '#1a5c7a';
    const cells = normalizeCells(c);
    const rows = Math.max(1, c.rows || 1), cols = Math.max(1, c.cols || 1);
    const cellW = w / cols, cellH = h / rows;
    const ts = tiles[c.categoryId] || { w: cellW, h: cellH };
    let cellsHtml = '';
    cells.forEach((sid, i) => {
      const cr = Math.floor(i / cols), cc = i % cols;
      const tileW = Math.max(16, Math.min(ts.w, cellW - (c.stationPadH || 0) * 2));
      const tileH = Math.max(16, Math.min(ts.h, cellH - (c.stationPadV || 0) * 2));
      const tx = cc * cellW + (cellW - tileW) / 2, ty = cr * cellH + (cellH - tileH) / 2;
      cellsHtml += renderV2Cell(sid, byStation, accent, tileW, tileH, tx, ty, ctx);
    });
    html += `<div class="fpv2-container" data-container="${escHtml(c.id)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${cellsHtml}</div>`;
  }
  floorEl.innerHTML = html;
  _flagOverflow(floorEl);
}

// One cell: empty slot (nothing live), an empty chair (tap → walk-in), or a seated Turns card.
function renderV2Cell(sid, byStation, accent, w, h, x, y, ctx) {
  const pos = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  if (!sid) return '';   // a truly empty container cell shows nothing in the live view
  const occ = byStation[sid];
  const label = stationLabel(sid);
  if (!occ) {
    return `<div class="fpv2-chair fpv2-empty fp-empty" data-station="${escHtml(sid)}" style="${pos};--fp-accent:${accent};--fpv2-accent:${accent}" title="Tap to check in a walk-in here">
      <span class="material-symbols-outlined fpv2-chair-add" aria-hidden="true">person_add</span>
      <span class="fpv2-chair-label">${escHtml(label)}</span></div>`;
  }
  const card = turnsSideCardHtml(occ, 'floor', ctx);
  return `<div class="fpv2-chair fpv2-seated" data-station="${escHtml(sid)}" style="${pos}">
    <span class="fpv2-chair-tag">${escHtml(label)}</span>
    <div class="fpv2-card-clip">${card}</div></div>`;
}

// After layout settles, flag any seated tile whose card is taller than its tile with a "more → A&P"
// chip (the whole tile already opens Assign & Price on tap — this just says there's more to see).
function _flagOverflow(floorEl) {
  requestAnimationFrame(() => {
    floorEl.querySelectorAll('.fpv2-seated .fpv2-card-clip').forEach(clip => {
      const over = clip.scrollHeight > clip.clientHeight + 2;
      clip.closest('.fpv2-chair')?.classList.toggle('fpv2-overflow', over);
    });
  });
}

function _wireResize() {
  if (_resizeWired) return;
  _resizeWired = true;
  window.addEventListener('resize', () => {
    if (!floorV2Active()) return;
    if (!document.getElementById('panel-floorplan')?.classList.contains('active')) return;
    cancelAnimationFrame(_resizeRaf);
    _resizeRaf = requestAnimationFrame(() => renderFloorPlanV2());
  });
}

