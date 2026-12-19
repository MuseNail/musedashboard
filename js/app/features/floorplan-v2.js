// ── Floor Plan v2 — container layout engine (flag-gated, client-only) ────────
// The live render, floor interactions, and the Layout Studio editor for the redesigned
// floor. Gated behind floorV2Active(): salon-wide config.floor_plan_v2 (default OFF) with
// a per-device ?floorv2=1|0 opt-in (sticky in localStorage muse_floorv2). When the flag is
// OFF this module does nothing and the classic floorplan.js render is byte-identical.
// Pure cores live in floor-v2-core.js (unit-tested); this module wires them to the DOM.
import { floorV2Enabled, floorV2UrlOverride, layoutRects, treeLeaves, dockSplit,
  categoryTileSizes, collectFloorV2, buildDefaultContainers, musePresetContainers, reconcileContainers, normalizeCells,
  clampRatio, removeLeaf, resizeDivider, matchDimension, resizeGrid, canShrinkGrid, placeStation,
  clearCell, newContainer, nodeAtPath, DEFAULT_CONTAINER_GAP } from './floor-v2-core.js';
import { getState } from '../store.js';
import { dispatch } from '../sync.js';
import { escHtml, todayStr, localDateStr, showToast } from '../utils.js';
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
    if (v === '1') { localStorage.setItem('muse_floorv2', '1'); showToast('New Floor Plan ON for this browser'); }
    else if (v === '0') { localStorage.setItem('muse_floorv2', '0'); showToast('New Floor Plan OFF for this browser'); }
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
    // Default = the owner's fixed Gemini preset (Left/Right pedi wings, Drying/Waiting, Manicure,
    // Wax); fall back to the free-position-derived layout for a salon the preset doesn't fit.
    base = musePresetContainers(defs, cats) || buildDefaultContainers(defs, cats, CFG().station_layout || {});
  }
  const containers = reconcileContainers(base.containers, defs, cats);
  const tree = graftMissingLeaves(base.tree, containers);
  const gap = base.gap && typeof base.gap.h === 'number' ? base.gap : { ...DEFAULT_CONTAINER_GAP };
  return { tree, containers, gap };
}
// Reconcile the split tree with the live container list: drop any leaf whose container is gone
// (otherwise layoutRects still reserves it a rect → a visible empty gap), then add any container not
// yet in the tree (reconcile appended it) as a bottom split of the first leaf so it gets a rect.
function graftMissingLeaves(tree, containers) {
  let t = tree || null;
  const live = new Set(containers.map(c => c.id));
  for (const leaf of treeLeaves(t || {})) {
    if (!live.has(leaf)) t = removeLeaf(t, leaf);   // orphaned leaf (container deleted out-of-band)
  }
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
  if (_studioOpen) { renderFloorStudio(host); return; }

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
  renderV2Sidebar(host.querySelector('#fpv2-sidebar'), byStation);
  renderV2Floor(model, floorEl, byStation, bodyH);
}

function renderV2Roster(el) {
  if (!el) return;
  const cells = turnsRosterCells();
  const title = `<div class="fpv2-roster-h"><span class="fpv2-roster-title">Rotation</span><span class="fpv2-roster-n">${cells.length}</span></div>`;
  if (!cells.length) { el.innerHTML = title + '<div class="fpv2-roster-empty">No technicians in the rotation.</div>'; return; }
  // Each Turns tech cell wrapped so the floor drag engine can lift it onto a station (slice 4).
  const body = `<div class="fpv2-roster-list">${cells.map(c => `<div class="floor-tech fpv2-tech" data-tech-id="${escHtml(c.staffId)}" title="Tap for status · drag onto a chair to assign">${c.html}</div>`).join('')}</div>`;
  el.innerHTML = title + '<div class="fpv2-roster-hint">Tap for status · drag onto a chair</div>' + body;
}

function renderV2Sidebar(el, byStation) {
  if (!el) return;
  const { waiting, inservice, complete } = turnsSidebarMembers(q());
  // Waiting section = guests NOT yet on a chair (the ones to seat — mockup intent). A waiting guest
  // already seated at a chair shows on the floor, not here. In Service / Done stay status-based
  // (they also show on the floor, but the sidebar lists them for the Pay / Set-price action).
  const seated = new Set(Object.values(byStation || {}).map(e => String(e.id)));
  const waitingUnseated = waiting.filter(e => !seated.has(String(e.id)));
  const ctx = turnsSidebarCtx(() => ({ cls: '', attrs: '' }));   // floor cards: no hover/spotlight engine
  el.innerHTML =
    turnsSideSectionHtml('waiting', 'Waiting', waitingUnseated.length + ' waiting', waitingUnseated, 'Everyone is seated', ctx) +
    turnsSideSectionHtml('inservice', 'In Service', inservice.length + ' in service', inservice, 'No one in service', ctx) +
    turnsSideSectionHtml('done', 'Done &amp; Awaiting Price', complete.length + ' to pay', complete, 'No one to pay', ctx);
}

const V2_FRAME_PAD = 12;    // inset all containers inside the master floor frame
function renderV2Floor(model, floorEl, byStation, bodyH) {
  if (!floorEl) return;
  const floorW = floorEl.clientWidth || 720;
  const floorH = bodyH;
  const rects = layoutRects(model.tree, { x: V2_FRAME_PAD, y: V2_FRAME_PAD,
    w: Math.max(0, floorW - V2_FRAME_PAD * 2), h: Math.max(0, floorH - V2_FRAME_PAD * 2) });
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
    const cellW = w / cols, cellH = h / rows;                     // no header strip on the live floor (owner: banks read by chair code + colour)
    const ts = tiles[c.categoryId] || { w: cellW, h: cellH };
    let cellsHtml = '';
    cells.forEach((sid, i) => {
      const cr = Math.floor(i / cols), cc = i % cols;
      const tileW = Math.max(16, Math.min(ts.w, cellW - (c.stationPadH || 0) * 2));
      const tileH = Math.max(16, Math.min(ts.h, cellH - (c.stationPadV || 0) * 2));
      const tx = cc * cellW + (cellW - tileW) / 2, ty = cr * cellH + (cellH - tileH) / 2;
      cellsHtml += renderV2Cell(sid, byStation, accent, tileW, tileH, tx, ty, ctx);
    });
    html += `<div class="fpv2-container" data-container="${escHtml(c.id)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;--fpv2-accent:${accent}">${cellsHtml}</div>`;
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
  return `<div class="fpv2-chair fpv2-seated" data-station="${escHtml(sid)}" style="${pos};--fpv2-accent:${accent}">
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

// Per-station rects in a nominal coordinate space, derived from the SAME container geometry the floor
// draws — so the check-in / A&P chair picker (floorPickerModel, which scales stationLayouts()) mirrors
// the v2 floor instead of the old free-position layout. Shape matches V1 stationLayouts().
export function floorV2StationRects() {
  const model = resolveModel();
  const REGION = { x: 0, y: 0, w: 1000, h: 640 };
  const rects = layoutRects(model.tree, REGION);
  const tiles = categoryTileSizes(model.containers, rects);
  const gap = model.gap;
  const out = [];
  for (const c of model.containers) {
    const r = rects[c.id]; if (!r) continue;
    const x0 = r.x + gap.h / 2, y0 = r.y + gap.v / 2;
    const w = Math.max(0, r.w - gap.h), h = Math.max(0, r.h - gap.v);
    const cells = normalizeCells(c), rows = Math.max(1, c.rows || 1), cols = Math.max(1, c.cols || 1);
    const cellW = w / cols, cellH = h / rows;
    const ts = tiles[c.categoryId] || { w: cellW, h: cellH };
    const accent = categoryDef(c.categoryId)?.color || '#1a5c7a';
    cells.forEach((sid, i) => {
      if (!sid) return;
      const cr = Math.floor(i / cols), cc = i % cols;
      const tw = Math.max(16, Math.min(ts.w, cellW - (c.stationPadH || 0) * 2));
      const th = Math.max(16, Math.min(ts.h, cellH - (c.stationPadV || 0) * 2));
      out.push({ id: sid, label: stationLabel(sid), type: stationType(sid),
        x: x0 + cc * cellW + (cellW - tw) / 2, y: y0 + cr * cellH + (cellH - th) / 2, w: tw, h: th,
        color: accent, shape: 'rounded' });
    });
  }
  return out;
}

// ── Layout Studio (container-geometry editor) ────────────────────────────────
// Edits a WORKING COPY of EVERYTHING — the container partition / rows-cols / paddings / gap AND the
// stations + categories — that stays private to this device until Save. Cancel discards it all;
// Save commits config.stations + station_categories (only if changed) + floor_containers together,
// so nothing touches the live salon mid-edit. Seated-chair removal is still guarded against the live queue.
let _studioOpen = false;
let _studioModel = null;        // { tree, containers, gap, stations, categories } working copy — EVERYTHING is deferred to Save
let _studioSel = null;          // selected container id
let _studioBaseline = null;     // JSON of config.floor_containers at open (overwrite-guard on Save)
let _studioStationsBase = null; // JSON of config.stations at open — commit only if the working copy changed it
let _studioCatsBase = null;     // JSON of config.station_categories at open
let _placingCat = null;         // category id while docking a new container
let _matchMode = null;          // { selId, axis } while picking a container to match size against
const CATEGORY_PALETTE = ['#1a5c7a','#785a1a','#5c3d8f','#2a7a4f','#7a2a1a','#1a5252','#7a1a5c']; // mirrors queue.js (private there)

export function toggleFloorStudio() { _studioOpen ? closeFloorStudio(false) : openFloorStudio(); }

export function openFloorStudio() {
  const m = resolveModel();
  // Deep-clone stations + categories into the working copy too, so station add/remove and category
  // recolour/capacity are held locally and committed only on Save (Cancel discards them).
  _studioModel = {
    tree: JSON.parse(JSON.stringify(m.tree)), containers: JSON.parse(JSON.stringify(m.containers)), gap: { ...m.gap },
    stations: stationDefs().map(s => ({ ...s })), categories: stationCategories().map(c => ({ ...c })),
  };
  _studioBaseline = JSON.stringify(CFG().floor_containers || null);
  _studioStationsBase = JSON.stringify(_studioModel.stations);
  _studioCatsBase = JSON.stringify(_studioModel.categories);
  _studioSel = _studioModel.containers[0]?.id || null;
  _placingCat = null;
  _studioOpen = true;
  renderFloorPlanV2();
}
export function closeFloorStudio(save) {
  if (save) {
    // Overwrite-guard: if floor_containers changed under us since open (another device saved), confirm.
    const now = JSON.stringify(CFG().floor_containers || null);
    if (now !== _studioBaseline && !confirm('The saved layout changed on another device since you opened the Studio. Overwrite it with your version?')) return;
    // Commit stations + categories FIRST (only if this session changed them), then the arrangement,
    // so the saved floor_containers reconciles against the stations/categories that ship with it.
    const stationsNow = JSON.stringify(_studioModel.stations);
    if (stationsNow !== _studioStationsBase) dispatch('config.set', { key: 'stations', value: _studioModel.stations });
    const catsNow = JSON.stringify(_studioModel.categories);
    if (catsNow !== _studioCatsBase) dispatch('config.set', { key: 'station_categories', value: _studioModel.categories });
    // gap lives inside floor_containers (what resolveModel reads) — one key, one write.
    const clean = { tree: _studioModel.tree, containers: _studioModel.containers.map(c => ({ ...c, cells: normalizeCells(c) })), gap: _studioModel.gap };
    dispatch('config.set', { key: 'floor_containers', value: clean });
    showToast('Floor layout saved');
  }
  _studioOpen = false; _studioModel = null; _studioSel = null; _placingCat = null; _matchMode = null;
  _studioBaseline = _studioStationsBase = _studioCatsBase = null;
  renderFloorPlanV2();
}
export function resetFloorStudio() {
  if (!confirm('Reset to the default Floor Plan layout? Your container arrangement is discarded (your stations and category styles are kept).')) return;
  // Rebuild only the ARRANGEMENT from the working-copy stations/categories (keep this session's pending
  // station/category edits). Target = the Gemini preset, with the derived layout as a fallback.
  const base = musePresetContainers(_studioModel.stations, _studioModel.categories)
    || buildDefaultContainers(_studioModel.stations, _studioModel.categories, CFG().station_layout || {});
  // Reconcile + graft like resolveModel so an orphan-typed station (type matching no category) still
  // lands in a cell instead of vanishing from the working copy (and a Save) until the next read.
  const containers = reconcileContainers(base.containers, _studioModel.stations, _studioModel.categories);
  _studioModel.tree = JSON.parse(JSON.stringify(graftMissingLeaves(base.tree, containers)));
  _studioModel.containers = JSON.parse(JSON.stringify(containers));
  _studioModel.gap = { ...base.gap };
  _studioSel = _studioModel.containers[0]?.id || null;
  _placingCat = _matchMode = null;
  renderFloorPlanV2();
}

const _studioCont = id => _studioModel?.containers.find(c => c.id === id) || null;
const _contLabel = id => { const c = _studioCont(id); return c ? (c.name || _sCatDef(c.categoryId)?.label || c.id) : id; };
// Studio-local reads of the WORKING COPY (fall back to live config when the Studio is closed).
const _sCats = () => _studioModel?.categories || stationCategories();
const _sStations = () => _studioModel?.stations || stationDefs();
const _sCatDef = id => { const cs = _sCats(); return cs.find(c => c.id === id) || cs[0]; };
const _sLabel = sid => { const d = _sStations().find(s => s.id === sid); return d ? (d.label || d.id) : sid; };
// Every station a non-paid guest sits at OR has an assignment at — can't be removed or dropped by a
// shrink (mirrors queue.js deleteStation; broader than the host-only floor display, so a customer's
// SECOND chair, e.g. a pedi+mani guest, is protected too and never leaves an orphaned assignment ref).
function _occupiedStationSet() {
  const set = new Set();
  for (const e of q()) {
    if (isPaidStatus(e.status)) continue;
    if (e.station) set.add(String(e.station));
    (e.assignments || []).forEach(a => { if (a.station) set.add(String(a.station)); });
  }
  return set;
}

function renderFloorStudio(host) {
  if (!_studioModel) { _studioOpen = false; renderFloorPlanV2(); return; }
  const cats = _sCats();
  const addBtns = cats.map(c => `<button type="button" class="fps-add" onclick="floorStudioStartPlace('${c.id}')"><span class="fps-dot" style="background:${_sCatDef(c.id)?.color || '#1a5c7a'}"></span>＋ ${escHtml(c.label || c.id)}</button>`).join('');
  const placing = _placingCat ? `<span class="fps-placing">Click a container to add a ${escHtml(_sCatDef(_placingCat)?.label || _placingCat)} zone · <button type="button" class="fps-link" onclick="floorStudioCancelPlace()">cancel</button></span>` : '';
  const matching = _matchMode ? `<span class="fps-placing">Tap a container to match its ${_matchMode.axis === 'w' ? 'width' : 'height'} · <button type="button" class="fps-link" onclick="floorStudioCancelMatch()">cancel</button></span>` : '';
  host.innerHTML = `<div class="fpv2-studio${_placingCat ? ' fps-is-placing' : ''}${_matchMode ? ' fps-is-matching' : ''}">
    <div class="fps-bar">
      <span class="fps-title"><span class="material-symbols-outlined" aria-hidden="true" style="font-size:17px">dashboard_customize</span> Layout Studio</span>
      ${addBtns}
      <button type="button" class="fps-add fps-add-cat" onclick="floorStudioAddCategory()">＋ Category</button>
      ${placing}${matching}
      <span class="fps-bar-right">
        <span class="fps-warn" id="fps-warn" hidden></span>
        <button type="button" class="fps-btn" onclick="resetFloorStudio()">↺ Reset</button>
        <button type="button" class="fps-btn" onclick="closeFloorStudio(false)">Cancel</button>
        <button type="button" class="fps-btn fps-save" onclick="closeFloorStudio(true)">Save layout</button>
      </span>
    </div>
    <div class="fps-note"><span class="material-symbols-outlined" aria-hidden="true" style="font-size:15px">groups</span><span>Category and chair names are the salon\u2019s real names \u2014 saving renames them on the Queue, Settings and Assign screens too, on every device (even ones with this preview off).</span></div>
    <div class="fpv2-wrap fps-wrap">
      <div class="fpv2-roster" id="fpv2-roster"></div>
      <div class="fpv2-floor fps-floor" id="fps-floor"></div>
      <div class="fps-insp" id="fps-insp"></div>
    </div>`;
  const wrap = host.querySelector('.fpv2-wrap');
  const top = wrap.getBoundingClientRect().top;
  const bodyH = Math.max(320, Math.round(window.innerHeight - top - 16));
  wrap.style.height = bodyH + 'px';
  renderV2Roster(host.querySelector('#fpv2-roster'));
  renderStudioFloor(host.querySelector('#fps-floor'), bodyH);
  renderStudioInspector(host.querySelector('#fps-insp'));
}

// Recursive walk → container rects + divider handles (with their tree paths), matching layoutRects.
function studioGeometry(node, rect, path, conts, divs) {
  if (!node) return;
  if (typeof node.leaf === 'string') { conts.push({ id: node.leaf, rect }); return; }
  const r = clampRatio(node.ratio);
  if (node.dir === 'h') {
    const ah = rect.h * r;
    divs.push({ path: path.slice(), dir: 'h', x: rect.x, y: rect.y + ah, len: rect.w, rect: { ...rect } });
    studioGeometry(node.a, { x: rect.x, y: rect.y, w: rect.w, h: ah }, path.concat('a'), conts, divs);
    studioGeometry(node.b, { x: rect.x, y: rect.y + ah, w: rect.w, h: rect.h - ah }, path.concat('b'), conts, divs);
  } else {
    const aw = rect.w * r;
    divs.push({ path: path.slice(), dir: 'v', x: rect.x + aw, y: rect.y, len: rect.h, rect: { ...rect } });
    studioGeometry(node.a, { x: rect.x, y: rect.y, w: aw, h: rect.h }, path.concat('a'), conts, divs);
    studioGeometry(node.b, { x: rect.x + aw, y: rect.y, w: rect.w - aw, h: rect.h }, path.concat('b'), conts, divs);
  }
}

function renderStudioFloor(el, bodyH) {
  if (!el) return;
  const floorW = el.clientWidth || 720;
  const conts = [], divs = [];
  studioGeometry(_studioModel.tree, { x: 0, y: 0, w: floorW, h: bodyH }, [], conts, divs);
  const occupied = _occupiedStationSet();
  const { byStation } = collectFloorV2(q(), { isPaid: isPaidStatus, assignmentStatus: getAssignmentStatus, stationIds: _sStations().map(s => s.id), isToday: _isTodayEntry });
  let html = '';
  for (const g of conts) {
    const c = _studioCont(g.id); if (!c) continue;
    const accent = _sCatDef(c.categoryId)?.color || '#1a5c7a';
    const r = g.rect, gap = _studioModel.gap;
    const x = r.x + gap.h / 2, y = r.y + gap.v / 2, w = Math.max(10, r.w - gap.h), h = Math.max(10, r.h - gap.v);
    const rows = Math.max(1, c.rows || 1), cols = Math.max(1, c.cols || 1);
    const cells = normalizeCells(c);
    const sel = c.id === _studioSel;
    const empty = cells.every(v => !v);
    let cg = '';
    cells.forEach((sid, i) => {
      if (!sid) { cg += `<div class="fps-cell fps-cell-add" data-cont="${escHtml(c.id)}" data-idx="${i}" data-cat="${escHtml(c.categoryId)}" onclick="event.stopPropagation();floorStudioAddStationCell('${c.id}',${i})" title="Add a station here"><span class="material-symbols-outlined" aria-hidden="true" style="font-size:18px">add</span></div>`; return; }
      const occ = byStation[sid];                 // host guest (for the name) — one bubble per customer
      const locked = occupied.has(sid);           // sat at OR assigned to by any non-paid guest → can't remove
      cg += `<div class="fps-cell fps-cell-occ" data-sid="${escHtml(sid)}" data-cont="${escHtml(c.id)}" data-idx="${i}" data-cat="${escHtml(c.categoryId)}" title="Drag to an empty tile to move this chair" style="--fps-accent:${accent}">
        <span class="fps-grip material-symbols-outlined" aria-hidden="true">drag_indicator</span>
        <span class="fps-cid">${escHtml(_sLabel(sid))}</span>
        ${occ ? `<span class="fps-occ">${escHtml((occ.name || '').split(' ')[0] || 'Guest')}</span>` : `<span class="fps-cell-cat">${escHtml(_sCatDef(c.categoryId)?.label || c.categoryId)}</span>`}
        <button type="button" class="fps-cell-x" aria-label="${locked ? 'Station in use' : 'Remove station ' + escHtml(sid)}" title="${locked ? 'In use' : 'Remove station'}" ${locked ? 'disabled' : ''} onclick="event.stopPropagation();floorStudioRemoveStation('${c.id}',${i},'${escHtml(sid)}')"><span class="material-symbols-outlined" aria-hidden="true" style="font-size:14px">${locked ? 'lock' : 'close'}</span></button>
      </div>`;
    });
    html += `<div class="fps-cont${sel ? ' fps-sel' : ''}${empty ? ' fps-cont-empty' : ''}" data-container="${escHtml(c.id)}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;--fps-accent:${accent}" onclick="floorStudioSelect('${c.id}',event)">
      <div class="fps-cont-h"><span class="fps-swatch" style="background:${accent}"></span><span class="fps-cont-name">${escHtml(c.name || _sCatDef(c.categoryId)?.label || c.id)}</span><span class="fps-dims">${rows}×${cols}</span></div>
      <div class="fps-cells" style="grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr)">${cg}</div>
    </div>`;
  }
  // Divider handles on top.
  for (const d of divs) {
    if (d.dir === 'v') html += `<div class="fps-div fps-div-v" data-path="${d.path.join('')}" style="left:${d.x}px;top:${d.y}px;height:${d.len}px"></div>`;
    else html += `<div class="fps-div fps-div-h" data-path="${d.path.join('')}" style="left:${d.x}px;top:${d.y}px;width:${d.len}px"></div>`;
  }
  el.innerHTML = html;
  el.dataset.w = floorW; el.dataset.h = bodyH;
  _studioCrampedWarn(conts);
}

// Warn (never block, §2.3 #4) when a category's uniform tile gets too small to read a card.
const FPS_CRAMPED = 46;   // px — below this a station code + a line of name is unreadable
function _studioCrampedWarn(conts) {
  const warn = document.getElementById('fps-warn'); if (!warn) return;
  const rects = {}; for (const g of conts) rects[g.id] = g.rect;
  const tiles = categoryTileSizes(_studioModel.containers, rects);
  const tight = _studioModel.containers
    .filter((c, i, arr) => arr.findIndex(x => x.categoryId === c.categoryId) === i)
    .map(c => c.categoryId)
    .filter(cat => { const t = tiles[cat]; return t && Math.min(t.w, t.h) < FPS_CRAMPED && _studioModel.containers.some(c => c.categoryId === cat && normalizeCells(c).some(Boolean)); })
    .map(cat => _sCatDef(cat)?.label || cat);
  if (tight.length) { warn.hidden = false; warn.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true" style="font-size:14px">warning</span> ${escHtml(tight.join(', '))} tiles are getting small`; }
  else { warn.hidden = true; warn.innerHTML = ''; }
}

function _stepField(label, val, oninc, min) {
  return `<div class="fps-fld"><label>${label}</label><div class="fps-step"><button type="button" onclick="${oninc}(-1)"${val <= (min ?? 1) ? ' disabled' : ''}>−</button><b>${val}</b><button type="button" onclick="${oninc}(1)">+</button></div></div>`;
}

function renderStudioInspector(el) {
  if (!el) return;
  const c = _studioCont(_studioSel);
  const cats = _sCats();
  if (!c) { el.innerHTML = `<div class="fps-insp-h">Inspector</div><p class="fps-hint">Select a container on the floor to edit it, or add one with the ＋ buttons above.</p>`; return; }
  const accent = _sCatDef(c.categoryId)?.color || '#1a5c7a';
  const catChips = cats.map(k => `<button type="button" class="fps-chip${k.id === c.categoryId ? ' on' : ''}" onclick="floorStudioSetCategory('${c.id}','${k.id}')"><span class="fps-dot" style="background:${k.color || '#1a5c7a'}"></span>${escHtml(k.label || k.id)}</button>`).join('');
  const bulk = cats.map(k => `<div class="fps-catrow"><input type="color" value="${k.color || '#1a5c7a'}" title="Floor colour for ${escHtml(k.label || k.id)}" oninput="floorStudioCatColor('${k.id}',this.value)"><input id="fps-catname-${escHtml(k.id)}" class="fps-catname-inp" value="${escHtml(k.label || k.id)}" aria-label="Category name" onchange="floorStudioCatName('${k.id}',this.value)"><label class="fps-cap" title="Max techs at one ${escHtml(k.label || k.id)} station">techs<input type="number" min="1" max="9" value="${k.maxTechs || 1}" onchange="floorStudioCatTechs('${k.id}',this.value)"></label><button type="button" class="fps-catdel" aria-label="Delete category ${escHtml(k.label || k.id)}" title="Delete this category" onclick="floorStudioDeleteCategory('${k.id}')"><span class="material-symbols-outlined" aria-hidden="true" style="font-size:15px">delete</span></button></div>`).join('');
  // Stations in THIS container — rename inline (oninput sets the working-copy label with NO re-render so
  // focus survives typing, like floorStudioName; onchange commits/trims + a soft duplicate-label warning).
  const stnList = normalizeCells(c).filter(Boolean);
  const stnRows = stnList.length
    ? stnList.map(sid => `<div class="fps-stnrow"><span class="fps-stn-dot" style="background:${accent}"></span><input class="fps-stn-inp" value="${escHtml(_sLabel(sid))}" aria-label="Rename station" oninput="floorStudioRenameStation('${escHtml(sid)}',this.value)" onchange="floorStudioCommitStationLabel('${escHtml(sid)}')"></div>`).join('')
    : `<p class="fps-hint">No chairs yet — tap a ＋ tile on this container to add one.</p>`;
  const g = _studioModel.gap;
  el.innerHTML = `<div class="fps-insp-h">Inspector<span class="fps-insp-sub">${escHtml(c.name || _sCatDef(c.categoryId)?.label || c.id)}</span></div>
    <div class="fps-sec">
      <div class="fps-seclbl">Container</div>
      <div class="fps-fld fps-fld-wide"><label>Name</label><input class="fps-inp" value="${escHtml(c.name || '')}" placeholder="${escHtml(_sCatDef(c.categoryId)?.label || c.id)}" oninput="floorStudioName('${c.id}',this.value)"></div>
      <div class="fps-fld fps-fld-wide"><label>Category</label><div class="fps-chips">${catChips}</div></div>
      <div class="fps-pair">${_stepField('Rows', Math.max(1, c.rows || 1), 'floorStudioRows')}${_stepField('Columns', Math.max(1, c.cols || 1), 'floorStudioCols')}</div>
    </div>
    <div class="fps-sec">
      <div class="fps-seclbl">Chairs in this container · rename<span class="fps-shared" title="These names show across the salon's normal screens, on every device">shared</span></div>
      <div class="fps-stnlist">${stnRows}</div>
    </div>
    <div class="fps-sec">
      <div class="fps-seclbl">Match size · tap another container</div>
      <div class="fps-row2"><button type="button" class="fps-mini" onclick="floorStudioStartMatch('${c.id}','w')" title="Make this as wide as another container — then tap that container">⇆ Match width</button><button type="button" class="fps-mini" onclick="floorStudioStartMatch('${c.id}','h')" title="Make this as tall as another container — then tap that container">⇅ Match height</button></div>
    </div>
    <div class="fps-sec">
      <div class="fps-seclbl">Station padding (inside cell)</div>
      <div class="fps-pair">${_stepField('Horizontal', Math.max(0, c.stationPadH || 0), 'floorStudioPadH', 0)}${_stepField('Vertical', Math.max(0, c.stationPadV || 0), 'floorStudioPadV', 0)}</div>
    </div>
    <div class="fps-sec">
      <div class="fps-seclbl">Container gap (between, floor-wide)</div>
      <div class="fps-pair">${_stepField('Horizontal', Math.max(0, g.h || 0), 'floorStudioGapH', 0)}${_stepField('Vertical', Math.max(0, g.v || 0), 'floorStudioGapV', 0)}</div>
    </div>
    <div class="fps-sec">
      <div class="fps-seclbl">Categories · name, colour, techs<span class="fps-shared" title="These names show across the salon's normal screens, on every device">shared</span></div>
      ${bulk}
    </div>
    <div class="fps-sec">
      <div class="fps-row2"><button type="button" class="fps-mini" onclick="floorStudioDuplicate('${c.id}')">⧉ Duplicate</button><button type="button" class="fps-mini fps-danger" onclick="floorStudioDeleteContainer('${c.id}')">🗑 Delete</button></div>
    </div>
    <div class="fps-tip">Nothing changes the live salon until you tap <b>Save layout</b> — stations, names, category colours, and the whole arrangement. <b>Cancel</b> discards everything.</div>`;
}

// ── Studio actions (window-glued; called from inline handlers) ────────────────
export function floorStudioSelect(id, ev) {
  if (_placingCat) return floorStudioDockAt(id, ev);
  if (_matchMode) return floorStudioMatchAt(id);
  _studioSel = id; renderFloorPlanV2();
}
export function floorStudioName(id, v) { const c = _studioCont(id); if (c) c.name = v; /* no re-render: keep input focus */ }
export function floorStudioRows(d) { _studioResize(0, d); }
export function floorStudioCols(d) { _studioResize(d, 0); }
function _studioResize(dCols, dRows) {
  const c = _studioCont(_studioSel); if (!c) return;
  const rows = Math.max(1, (c.rows || 1) + dRows), cols = Math.max(1, (c.cols || 1) + dCols);
  if (rows === c.rows && cols === c.cols) return;
  if (rows < (c.rows || 1) || cols < (c.cols || 1)) {
    const res = canShrinkGrid(c, rows, cols, { seated: _occupiedStationSet() });
    if (!res.ok) { showToast(`Remove the station${res.dropped.length > 1 ? 's' : ''} ${res.dropped.map(_sLabel).join(', ')} first`); return; }
  }
  Object.assign(c, resizeGrid(c, rows, cols));
  renderFloorPlanV2();
}
export function floorStudioPadH(d) { const c = _studioCont(_studioSel); if (c) { c.stationPadH = Math.max(0, Math.min(40, (c.stationPadH || 0) + d)); renderFloorPlanV2(); } }
export function floorStudioPadV(d) { const c = _studioCont(_studioSel); if (c) { c.stationPadV = Math.max(0, Math.min(40, (c.stationPadV || 0) + d)); renderFloorPlanV2(); } }
export function floorStudioGapH(d) { _studioModel.gap.h = Math.max(0, Math.min(40, (_studioModel.gap.h || 0) + d)); renderFloorPlanV2(); }
export function floorStudioGapV(d) { _studioModel.gap.v = Math.max(0, Math.min(40, (_studioModel.gap.v || 0) + d)); renderFloorPlanV2(); }
export function floorStudioSetCategory(id, catId) {
  const c = _studioCont(id); if (!c || c.categoryId === catId) return;
  // Owner choice: changing an occupied container's category CONVERTS the bank — its chairs are re-typed
  // to the new category (ids/labels unchanged). Working-copy only, so Cancel reverts until Save.
  const placed = normalizeCells(c).filter(Boolean);
  const seated = placed.filter(sid => _occupiedStationSet().has(sid)).length;
  placed.forEach(sid => { const s = _studioModel.stations.find(x => x.id === sid); if (s) s.type = catId; });
  c.categoryId = catId;
  renderFloorPlanV2();
  const nm = _sCatDef(catId)?.label || catId;
  const base = placed.length ? `Changed to ${nm} — ${placed.length} chair${placed.length > 1 ? 's' : ''} converted` : `Changed to ${nm}`;
  // A seated guest's chair keeps its id, so nothing breaks — but warn, since the bank changes under them (reverts on Cancel).
  if (seated) showToast(`${base} · ${seated} with a seated guest (reverts on Cancel)`, 4200);
  else showToast(base);
}
// Match size: arm a pick, then the next container tap sets this container's width/height equal to it.
export function floorStudioStartMatch(id, axis) { _matchMode = { selId: id, axis }; _placingCat = null; renderFloorPlanV2(); }
export function floorStudioCancelMatch() { _matchMode = null; renderFloorPlanV2(); }
function floorStudioMatchAt(targetId) {
  const { selId, axis } = _matchMode; _matchMode = null;
  if (targetId === selId) { renderFloorPlanV2(); return; }   // tapped itself → just cancel
  const dim = axis === 'w' ? 'width' : 'height';
  const res = matchDimension(_studioModel.tree, selId, targetId, axis);
  if (res.changed) {
    _studioModel.tree = res.tree;
    showToast(`Matched ${dim} to ${_contLabel(targetId)}${res.saturated ? ' — as close as the layout allows' : ''}`);
  } else if (res.reason === 'impossible') {
    showToast(`Can't match ${dim} to ${_contLabel(targetId)} — these containers aren't ${axis === 'w' ? 'side by side' : 'stacked'}.`, 4200);
  }
  renderFloorPlanV2();
}
export function floorStudioDuplicate(id) {
  const c = _studioCont(id); if (!c) return;
  const nid = 'ctr-dup-' + Date.now();
  _studioModel.containers.push(newContainer(c.categoryId, nid, { rows: c.rows, cols: c.cols, cells: null }));
  _studioModel.tree = dockSplit(_studioModel.tree, id, nid, 'right');
  _studioSel = nid; renderFloorPlanV2();
}
export function floorStudioDeleteContainer(id) {
  const c = _studioCont(id); if (!c) return;
  if (normalizeCells(c).some(v => v)) { showToast('Remove this container\u2019s stations first'); return; }
  if (_studioModel.containers.length <= 1) { showToast('Keep at least one container'); return; }
  _studioModel.tree = removeLeaf(_studioModel.tree, id);
  _studioModel.containers = _studioModel.containers.filter(x => x.id !== id);
  _studioSel = _studioModel.containers[0]?.id || null;
  renderFloorPlanV2();
}
// Add-container dock-to-split: ＋Cat arms placing; next container click docks a new zone on its nearest edge.
export function floorStudioStartPlace(catId) { _placingCat = catId; _matchMode = null; renderFloorPlanV2(); }
export function floorStudioCancelPlace() { _placingCat = null; renderFloorPlanV2(); }
export function floorStudioDockAt(targetId, ev) {
  const cat = _placingCat; _placingCat = null;
  if (!cat) return;
  // Nearest edge of the clicked container → which side the new zone docks on.
  let edge = 'right';
  const contEl = ev && (ev.currentTarget || (ev.target && ev.target.closest && ev.target.closest('.fps-cont')));
  if (contEl && contEl.getBoundingClientRect) {
    const b = contEl.getBoundingClientRect();
    const lx = (ev.clientX - b.left) / (b.width || 1), ly = (ev.clientY - b.top) / (b.height || 1);
    const d = { left: lx, right: 1 - lx, top: ly, bottom: 1 - ly };
    edge = Object.keys(d).reduce((a, k) => (d[k] < d[a] ? k : a), 'left');
  }
  const nid = 'ctr-new-' + Date.now();
  _studioModel.containers.push(newContainer(cat, nid, { rows: 1, cols: 1 }));
  _studioModel.tree = dockSplit(_studioModel.tree, targetId, nid, edge);
  _studioSel = nid; renderFloorPlanV2();
}
// Fill an empty cell → mint a station of the container's category in the WORKING COPY and place it.
// Nothing is written to shared config until Save (closeFloorStudio(true)).
export function floorStudioAddStationCell(id, index) {
  const c = _studioCont(id); if (!c) return;
  const sid = _mintStationId(c.categoryId);
  _studioModel.stations.push({ id: sid, type: c.categoryId, label: sid });
  Object.assign(c, placeStation(c, index, sid));
  renderFloorPlanV2();
}
// Empty a cell → drop the station from the working copy and clear the cell (seated chair is guarded).
export function floorStudioRemoveStation(id, index, sid) {
  const c = _studioCont(id); if (!c) return;
  if (_occupiedStationSet().has(sid)) { showToast(`Can't remove ${_sLabel(sid)} — a customer is seated or assigned there`); return; }
  _studioModel.stations = _studioModel.stations.filter(s => s.id !== sid);
  Object.assign(c, clearCell(c, index));
  renderFloorPlanV2();
}
// Rename a station — oninput sets the working-copy label with NO re-render (focus survives typing);
// onchange (blur) trims, falls back to the id when blank, warns on a duplicate label, and re-renders.
export function floorStudioRenameStation(sid, v) { const s = _studioModel.stations.find(x => x.id === sid); if (s) s.label = v; }
export function floorStudioCommitStationLabel(sid) {
  const s = _studioModel.stations.find(x => x.id === sid); if (!s) return;
  const t = (s.label || '').trim(); s.label = t || s.id;
  if (t && _studioModel.stations.some(x => x.id !== sid && (x.label || x.id).trim() === t)) showToast(`Two chairs now read “${t}”`);
  renderFloorPlanV2();
}
export function floorStudioAddCategory() {
  const cats = _studioModel.categories;
  const ids = new Set(cats.map(c => c.id));
  let id = '';
  for (let i = 0; i < 26; i++) { const ch = String.fromCharCode(65 + i); if (!ids.has(ch)) { id = ch; break; } }
  if (!id) { let n = 1; while (ids.has(`C${n}`)) n++; id = `C${n}`; }
  cats.push({ id, label: 'New Category', color: CATEGORY_PALETTE[cats.length % CATEGORY_PALETTE.length], w: 130, h: 90, maxTechs: 1 });
  renderFloorPlanV2();
  requestAnimationFrame(() => { const el = document.getElementById(`fps-catname-${id}`); if (el) { el.focus(); el.select(); } });
}
// Rename a category (label only; ids stable). onchange (blur) → trim, ignore empty, re-render.
export function floorStudioCatName(catId, v) {
  const k = _studioModel.categories.find(c => c.id === catId); if (!k) return;
  const t = (v || '').trim(); if (t) k.label = t;
  renderFloorPlanV2();
}
// Delete a category — guarded: refuse if any station is typed to it or any container uses it.
export function floorStudioDeleteCategory(catId) {
  if (_studioModel.categories.length <= 1) { showToast('Keep at least one category'); return; }
  const used = _studioModel.stations.some(s => s.type === catId) || _studioModel.containers.some(c => c.categoryId === catId);
  if (used) { showToast('Remove this category’s chairs and containers before deleting it'); return; }
  _studioModel.categories = _studioModel.categories.filter(c => c.id !== catId);
  renderFloorPlanV2();
}
export function floorStudioCatColor(catId, color) {
  const k = _studioModel.categories.find(c => c.id === catId); if (k && color) k.color = color;
  renderFloorPlanV2();
}
export function floorStudioCatTechs(catId, n) {
  const k = _studioModel.categories.find(c => c.id === catId); if (k) k.maxTechs = Math.max(1, Math.min(9, parseInt(n, 10) || 1));
  renderFloorPlanV2();
}
// First free "<cat><n>" id against the WORKING-COPY stations (mirrors queue.js addStation's scheme).
function _mintStationId(catId) {
  const ids = new Set(_studioModel.stations.map(s => s.id));
  let n = 1; while (ids.has(`${catId}${n}`)) n++;
  return `${catId}${n}`;
}

// Divider-drag + dock-click pointer engine for the Studio floor.
(function initStudioPointer() {
  let dragPath = null, floorEl = null, frect = null;
  const closest = (el, sel) => { while (el && el !== document.body) { if (el.matches && el.matches(sel)) return el; el = el.parentElement; } return null; };
  function onDown(e) {
    if (!_studioOpen || e.button) return;
    const div = closest(e.target, '.fps-div[data-path]');
    if (!div) return;
    floorEl = document.getElementById('fps-floor'); if (!floorEl) return;
    frect = floorEl.getBoundingClientRect();
    dragPath = div.dataset.path.split('');
    e.preventDefault();
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  }
  function onMove(e) {
    if (dragPath == null) return;
    const w = Number(floorEl.dataset.w) || frect.width, h = Number(floorEl.dataset.h) || frect.height;
    const node = nodeAtPath(_studioModel.tree, dragPath);
    if (!node) return;
    const ratio = node.dir === 'h' ? (e.clientY - frect.top) / h : (e.clientX - frect.left) / w;
    _studioModel.tree = resizeDivider(_studioModel.tree, dragPath, ratio);
    renderStudioFloor(floorEl, Number(floorEl.dataset.h) || frect.height);
  }
  function onUp() {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    dragPath = null; renderFloorPlanV2();
  }
  document.addEventListener('pointerdown', onDown);
})();

// A visible notice (never a silent fail, §owner-2) explaining why a chair couldn't be dropped.
// showToast is the app's own pop-up: always visible in every context (native alert() is suppressed
// inside embedded/preview panes) and it never blocks the front desk mid-rearrange.
function _studioDropAlert(msg) { showToast(msg, 4200); }

// Move a station from its cell to the dropped-on cell in the WORKING COPY (committed on Save). A chair
// only lands on an EMPTY tile of the SAME category — anything else pops a plain-English explanation.
function _studioFinishDrop(src, under) {
  if (!src) return;
  if (!under) { _studioDropAlert(`To move ${_sLabel(src.sid)}, drop it on an open (empty) tile. There wasn’t one where you let go.`); return; }
  if (under.dataset && under.dataset.cont === src.cont && Number(under.dataset.idx) === src.idx) return;   // dropped on itself
  if (under.classList.contains('fps-cell-occ')) {
    _studioDropAlert(`Chairs can only move onto an open spot — ${_sLabel(under.dataset.sid)} is already on that tile. Drop ${_sLabel(src.sid)} on an empty tile instead.`); return;
  }
  if (!under.classList.contains('fps-cell-add')) {
    _studioDropAlert(`To move ${_sLabel(src.sid)}, drop it on an open (empty) tile.`); return;
  }
  if (under.dataset.cat !== src.cat) {
    const lbl = _sCatDef(src.cat)?.label || src.cat;
    _studioDropAlert(`${_sLabel(src.sid)} is a ${lbl} chair — it can only move onto an empty ${lbl} tile (within the ${lbl} areas).`); return;
  }
  const from = _studioCont(src.cont), to = _studioCont(under.dataset.cont);
  if (!from || !to) return;
  Object.assign(from, clearCell(from, src.idx));                      // same-container move: from===to, cleared first
  Object.assign(to, placeStation(to, Number(under.dataset.idx), src.sid));
  renderFloorPlanV2();
}

// Drag a station tile (Studio only) onto an empty same-category tile to rearrange it. Working-copy
// only; Save-gated like every other Studio edit. Sits beside initStudioPointer (dividers) and never
// fires on the live floor (it gates on _studioOpen).
(function initStudioStationDrag() {
  const THRESH = 6;
  let startX = 0, startY = 0, src = null, dragging = false, clone = null, suppressClick = false;
  const closest = (el, sel) => { while (el && el !== document.body) { if (el.matches && el.matches(sel)) return el; el = el.parentElement; } return null; };
  function cellUnder(x, y) {
    if (clone) clone.style.display = 'none';
    const el = document.elementFromPoint(x, y);
    if (clone) clone.style.display = '';
    return closest(el, '.fps-cell');
  }
  function clearHints() {
    document.querySelectorAll('.fps-drop-ok, .fps-drop-hot').forEach(c => c.classList.remove('fps-drop-ok', 'fps-drop-hot'));
  }
  function onDown(e) {
    if (!_studioOpen || e.button) return;
    if (closest(e.target, '.fps-cell-x')) return;               // the remove button owns its own click
    const cell = closest(e.target, '.fps-cell-occ[data-sid]');
    if (!cell) return;
    src = { sid: cell.dataset.sid, cont: cell.dataset.cont, idx: Number(cell.dataset.idx), cat: cell.dataset.cat, el: cell };
    startX = e.clientX; startY = e.clientY;
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
  }
  function startDrag() {
    dragging = true;
    const rect = src.el.getBoundingClientRect();
    clone = src.el.cloneNode(true);
    Object.assign(clone.style, { position: 'fixed', zIndex: '9999', pointerEvents: 'none', margin: '0',
      width: rect.width + 'px', height: rect.height + 'px', left: rect.left + 'px', top: rect.top + 'px',
      opacity: '0.9', transform: 'scale(1.04)', boxShadow: '0 6px 20px rgba(0,0,0,.25)' });
    document.body.appendChild(clone);
    src.el.style.opacity = '0.4';
    document.body.classList.add('fps-dragging');
    document.querySelectorAll('.fps-cell-add').forEach(c => { if (c.dataset.cat === src.cat) c.classList.add('fps-drop-ok'); });
  }
  function onMove(e) {
    if (!dragging) { if (Math.hypot(e.clientX - startX, e.clientY - startY) > THRESH) startDrag(); else return; }
    e.preventDefault();
    if (clone) { clone.style.left = (e.clientX - clone.offsetWidth / 2) + 'px'; clone.style.top = (e.clientY - clone.offsetHeight / 2) + 'px'; }
    document.querySelectorAll('.fps-drop-hot').forEach(c => c.classList.remove('fps-drop-hot'));
    const under = cellUnder(e.clientX, e.clientY);
    if (under && under.classList.contains('fps-cell-add') && under.dataset.cat === src.cat) under.classList.add('fps-drop-hot');
  }
  function finish() {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onCancel);
    if (clone) { clone.remove(); clone = null; }
    if (src && src.el) src.el.style.opacity = '';
    document.body.classList.remove('fps-dragging');
    clearHints();
  }
  function onUp(e) {
    const wasDragging = dragging; dragging = false;
    const s = src, under = wasDragging ? cellUnder(e.clientX, e.clientY) : null;
    finish(); src = null;
    if (wasDragging) {
      suppressClick = true; setTimeout(() => { suppressClick = false; }, 0);
      _studioFinishDrop(s, under);
    }
  }
  function onCancel() { dragging = false; finish(); src = null; }
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('click', e => { if (suppressClick) { suppressClick = false; e.stopPropagation(); e.preventDefault(); } }, true);
})();

// ── Floor interactions (pointer events) ──────────────────────────────────────
// A dedicated engine for the v2 floor (the V1 one keys on .floor-station/.floor-bubble). Reuses the V1
// commit paths (seatCustomer / assignTechToStation / unseatCustomer / floorCheckInAt) so there is ONE
// write path and all the existing guards (capacity, taken-chair, paid, service picker) are preserved.
(function initFloorV2Drag() {
  const THRESH = 6;
  let startX = 0, startY = 0, pending = null, dragging = false, clone = null;
  let mode = null, dragEntryId = null, dragTechId = null, dragStation = null, fromSeated = false, suppressClick = false;
  const closest = (el, sel) => { while (el && el !== document.body) { if (el.matches && el.matches(sel)) return el; el = el.parentElement; } return null; };
  const v2on = () => floorV2Active() && document.getElementById('panel-floorplan')?.classList.contains('active');
  function chairAt(x, y) {
    if (clone) clone.style.display = 'none';
    const el = document.elementFromPoint(x, y);
    if (clone) clone.style.display = '';
    return closest(el, '.fpv2-chair[data-station]');
  }

  function onDown(e) {
    if (!v2on() || _studioOpen || e.button) return;   // the Studio renders its own roster + runs initStudioPointer; the live-floor drag must stay out
    const techEl = closest(e.target, '.fpv2-tech[data-tech-id]');
    if (techEl) { mode = 'tech'; dragTechId = techEl.dataset.techId; pending = techEl; }
    else {
      const card = closest(e.target, '.turns-side-card[data-entry-id]');
      if (card) { mode = 'bubble'; dragEntryId = card.dataset.entryId; pending = card; fromSeated = !!closest(card, '.fpv2-seated'); }
      else {
        const empty = closest(e.target, '.fpv2-empty[data-station]');
        if (empty) { mode = 'checkin'; dragStation = empty.dataset.station; pending = empty; }
        else return;
      }
    }
    startX = e.clientX; startY = e.clientY;
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onCancel);
  }
  function startDrag() {
    dragging = true;
    const src = (mode === 'bubble' && fromSeated) ? (pending.closest('.fpv2-chair') || pending) : pending;
    const rect = src.getBoundingClientRect();
    clone = src.cloneNode(true);
    Object.assign(clone.style, { position: 'fixed', zIndex: '9999', pointerEvents: 'none', margin: '0',
      width: rect.width + 'px', height: rect.height + 'px', left: rect.left + 'px', top: rect.top + 'px',
      opacity: '0.9', transform: 'scale(1.03)', boxShadow: '0 6px 20px rgba(0,0,0,.25)' });
    document.body.appendChild(clone);
    pending.style.opacity = '0.4';
    if (mode === 'tech') {
      const valid = window.validTechStations?.() || new Set();
      document.querySelectorAll('.fpv2-chair[data-station]').forEach(s => { if (valid.has(s.dataset.station)) s.style.outline = '3px dashed #1a5252'; });
    }
  }
  function onMove(e) {
    if (mode === 'checkin') return;                 // empty-chair tap never arms a drag
    if (!dragging) { if (Math.hypot(e.clientX - startX, e.clientY - startY) > THRESH) startDrag(); else return; }
    e.preventDefault();
    if (clone) {
      clone.style.left = (e.clientX - clone.offsetWidth / 2) + 'px';
      clone.style.top = (e.clientY - clone.offsetHeight / 2) + 'px';
      document.querySelectorAll('.fpv2-chair').forEach(s => { s.style.boxShadow = ''; });
      const tgt = chairAt(e.clientX, e.clientY); if (tgt) tgt.style.boxShadow = 'inset 0 0 0 3px #1a5252';
    }
  }
  function onUp(e) {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onCancel);
    const wasDragging = dragging; dragging = false;
    if (clone) { clone.remove(); clone = null; }
    if (pending) pending.style.opacity = '';
    document.querySelectorAll('.fpv2-chair').forEach(s => { s.style.boxShadow = ''; s.style.outline = ''; });
    if (!wasDragging) {
      // Taps: tech → its own button opens the status menu (don't double-fire); card → its onclick opens
      // Assign & Price; empty chair → check in a walk-in right here.
      if (mode === 'checkin' && dragStation) window.floorCheckInAt?.(dragStation);
    } else {
      // A real drag must not also trigger the card's A&P onclick. The browser fires that click
      // synchronously right after this pointerup (before the timer below), so it gets swallowed; if
      // NO click follows (e.g. the re-render replaced the element), the timer clears the flag on the
      // next tick so it can never eat a later, genuine tap.
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
      const tgt = chairAt(e.clientX, e.clientY);
      if (mode === 'tech' && tgt) window.assignTechToStation?.(dragTechId, tgt.dataset.station);
      else if (mode === 'bubble' && tgt) window.seatCustomer?.(dragEntryId, tgt.dataset.station);
      else if (mode === 'bubble' && !tgt && fromSeated) window.unseatCustomer?.(dragEntryId);
      else window.renderFloorPlanV2?.();
    }
    reset();
  }
  function onCancel() {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp);
    document.removeEventListener('pointercancel', onCancel);
    if (clone) { clone.remove(); clone = null; }
    if (pending) pending.style.opacity = '';
    document.querySelectorAll('.fpv2-chair').forEach(s => { s.style.boxShadow = ''; s.style.outline = ''; });
    dragging = false; reset();
  }
  function reset() { pending = null; mode = null; dragEntryId = dragTechId = dragStation = null; fromSeated = false; }

  document.addEventListener('pointerdown', onDown);
  // Swallow the click that follows a real drag (seated/sidebar cards carry onclick=Assign & Price).
  document.addEventListener('click', e => { if (suppressClick) { suppressClick = false; e.stopPropagation(); e.preventDefault(); } }, true);
})();

