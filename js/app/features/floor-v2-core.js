// ── Floor Plan v2 — pure cores (DOM-free, unit-tested) ───────────────────────
// The container layout engine's heart: a flag resolver, a binary split-tree partition,
// a container/cell model, the uniform tile-size cap, Way-B customer grouping, and the
// derive-on-read migration builder. No imports from the store/DOM so test/floor-v2-core
// can exercise it directly. The render + Layout Studio modules wire these to the page.
//
// Split-tree shape: a LEAF is `{ leaf: '<containerId>' }`; an internal NODE is
// `{ dir:'v'|'h', ratio, a, b }`. dir 'v' = a VERTICAL divider → children side by side
// (a = left gets `ratio` of the width, b = right the rest). dir 'h' = a HORIZONTAL
// divider → children stacked (a = top gets `ratio` of the height, b = bottom the rest).
// This is the one structure that guarantees edge-to-edge (no gaps) + clean shared-divider
// resize; a flat list of rects can't.

// ── Flag resolver (salon default OFF; mirrors ap_parity's persist-both device shape) ──
export function floorV2Enabled(configVal, deviceFlag) {
  if (deviceFlag === '1') return true;
  if (deviceFlag === '0') return false;
  return configVal === true;            // salon default OFF — ships dark until the owner flips it
}
export function floorV2UrlOverride(search) {
  const m = /[?&]floorv2=([01])(?=&|$)/.exec(String(search || ''));
  return m ? m[1] : null;
}

// ── Floor chair card helpers (v6.55) — pure, so they unit-test without the DOM ──
// A chair tile reads from across the room, so the per-service timing is the smallest
// legible form of "worked ▸ expected": shared unit when both are plain minutes
// ("18▸25m"), elapsed alone when the tech has no benchmark yet ("18m"), full h/m forms
// once either side crosses an hour.
function _fmtMins(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return '<1m';
  if (m < 60) return m + 'm';
  return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm';
}
export function floorTimingAbbrev(elapsedMs, avgMs) {
  if (elapsedMs == null || !(elapsedMs >= 0)) return '';
  const e = _fmtMins(elapsedMs);
  if (avgMs == null || !(avgMs > 0)) return e;                 // no benchmark → elapsed alone
  const a = _fmtMins(avgMs);
  if (elapsedMs < 3600000 && avgMs < 3600000) return e.replace(/m$/, '') + '▸' + a;  // share the "m"
  return e + '▸' + a;
}

// "In chair Xm" anchors on the earliest service that is actually In Service (when the
// guest first sat and work began). svcStartedAt is 0 for waiting/completed services, so
// a fully-waiting or all-done ticket falls back to the caller's status-since timestamp.
// (Owner chose this derive-only anchor over a stored seatedAt — see the chair-card plan.)
export function floorSeatAnchor(entry, fallbackTs) {
  let min = Infinity;
  for (const a of (entry && entry.assignments) || []) {
    if (a && a.status === 'inservice' && a.svcStartedAt > 0 && a.svcStartedAt < min) min = a.svcStartedAt;
  }
  return min === Infinity ? fallbackTs : min;
}

// ── Binary split tree ────────────────────────────────────────────────────────
const isLeaf = n => !!n && typeof n.leaf === 'string';

// Resolve each container's rect from the region and the node ratios (full-bleed: the
// container-gap is applied visually at render, never here, so area is conserved).
export function layoutRects(node, rect, out = {}) {
  if (!node) return out;
  if (isLeaf(node)) { out[node.leaf] = { x: rect.x, y: rect.y, w: rect.w, h: rect.h }; return out; }
  const r = clampRatio(node.ratio);
  if (node.dir === 'h') {
    const ah = rect.h * r;
    layoutRects(node.a, { x: rect.x, y: rect.y, w: rect.w, h: ah }, out);
    layoutRects(node.b, { x: rect.x, y: rect.y + ah, w: rect.w, h: rect.h - ah }, out);
  } else {
    const aw = rect.w * r;
    layoutRects(node.a, { x: rect.x, y: rect.y, w: aw, h: rect.h }, out);
    layoutRects(node.b, { x: rect.x + aw, y: rect.y, w: rect.w - aw, h: rect.h }, out);
  }
  return out;
}

export function treeLeaves(node, out = []) {
  if (!node) return out;
  if (isLeaf(node)) { out.push(node.leaf); return out; }
  treeLeaves(node.a, out); treeLeaves(node.b, out);
  return out;
}

// Replace the leaf `targetId` with an internal node holding the old leaf + a new empty
// container, split 50/50 toward the cursor's nearest edge. Immutable.
export function dockSplit(node, targetId, newId, edge) {
  if (!node) return node;
  if (isLeaf(node)) {
    if (node.leaf !== targetId) return node;
    const dir = (edge === 'left' || edge === 'right') ? 'v' : 'h';
    const old = { leaf: node.leaf }, fresh = { leaf: newId };
    const first = (edge === 'left' || edge === 'top') ? fresh : old;
    const second = first === old ? fresh : old;
    return { dir, ratio: 0.5, a: first, b: second };
  }
  return { ...node, a: dockSplit(node.a, targetId, newId, edge), b: dockSplit(node.b, targetId, newId, edge) };
}

// Remove a leaf → promote its sibling into the parent's slot (no gap). Immutable.
// Removing the only container returns null.
export function removeLeaf(node, id) {
  if (!node) return node;
  if (isLeaf(node)) return node.leaf === id ? null : node;
  if (isLeaf(node.a) && node.a.leaf === id) return node.b;
  if (isLeaf(node.b) && node.b.leaf === id) return node.a;
  const a = removeLeaf(node.a, id), b = removeLeaf(node.b, id);
  if (a === null) return b;                // the removed leaf was deep inside a
  if (b === null) return a;
  return { ...node, a, b };
}

// Walk a path of 'a'/'b' to an internal node (for resize/equalize). Returns null off-path.
export function nodeAtPath(node, path) {
  let n = node;
  for (const step of (path || [])) { if (!n || isLeaf(n)) return null; n = n[step]; }
  return n && !isLeaf(n) ? n : null;
}
export function clampRatio(r) {
  const n = Number(r);
  if (!Number.isFinite(n)) return 0.5;
  return Math.max(0.05, Math.min(0.95, n));
}
export function resizeDivider(node, path, ratio) {
  if (!node || isLeaf(node)) return node;
  if (!path || path.length === 0) return { ...node, ratio: clampRatio(ratio) };
  const [head, ...rest] = path;
  return { ...node, [head]: resizeDivider(node[head], rest, ratio) };
}
export function equalizeNode(node, path) { return resizeDivider(node, path, 0.5); }

// Path of 'a'/'b' steps down to a leaf id (null if absent). Local twin of the studio helper.
function _pathToLeafId(node, id, path = []) {
  if (!node) return null;
  if (isLeaf(node)) return node.leaf === id ? path : null;
  return _pathToLeafId(node.a, id, path.concat('a')) || _pathToLeafId(node.b, id, path.concat('b'));
}
function _applyMatchRatio(tree, path, rawRatio) {
  const clamped = clampRatio(rawRatio);
  return { tree: resizeDivider(tree, path, clamped), changed: true, saturated: Math.abs(clamped - rawRatio) > 1e-9, reason: 'ok' };
}
// Adjust ONE divider so `selId`'s width (axis 'w') or height (axis 'h') equals `targetId`'s.
// Width is set only by 'v' ancestors, height only by 'h'. Three regimes:
//   A — a matching-axis divider in sel's own branch (below the LCA) scales sel alone → simple ratio.
//   B — sel & target sit on opposite sides of their shared (LCA) matching-axis divider, so moving it
//       trades size between them → closed form newSelShare = tMul/(1+tMul).
//   C — they share the axis-column with no divider to trade → impossible.
// Returns { tree, changed, saturated, reason:'ok'|'impossible'|'noop'|'missing' }. Never fails open.
export function matchDimension(tree, selId, targetId, axis) {
  const unchanged = reason => ({ tree, changed: false, saturated: false, reason });
  if (selId === targetId) return unchanged('noop');
  const axisDir = axis === 'w' ? 'v' : 'h';
  const rects = layoutRects(tree, { x: 0, y: 0, w: 1000, h: 1000 });   // scale-invariant: only ratios matter
  const selR = rects[selId], tgtR = rects[targetId];
  if (!selR || !tgtR) return unchanged('missing');
  const sz = r => (axis === 'w' ? r.w : r.h);
  const selSize = sz(selR), tgtSize = sz(tgtR);
  if (!(selSize > 0) || !(tgtSize > 0)) return unchanged('missing');
  const selPath = _pathToLeafId(tree, selId), tgtPath = _pathToLeafId(tree, targetId);
  if (!selPath || !tgtPath) return unchanged('missing');
  let lca = 0;
  while (lca < selPath.length && lca < tgtPath.length && selPath[lca] === tgtPath[lca]) lca++;
  // Case A — deepest matching-axis node in sel's own branch (strictly below the LCA).
  for (let i = selPath.length - 1; i > lca; i--) {
    const node = nodeAtPath(tree, selPath.slice(0, i));
    if (node && node.dir === axisDir) {
      const side = selPath[i], r = clampRatio(node.ratio);
      const oldShare = side === 'a' ? r : 1 - r;
      const newShare = oldShare * (tgtSize / selSize);
      return _applyMatchRatio(tree, selPath.slice(0, i), side === 'a' ? newShare : 1 - newShare);
    }
  }
  // Case B — shared matching-axis divider at the LCA (sel & target on opposite sides).
  const lcaNode = nodeAtPath(tree, selPath.slice(0, lca));
  if (lcaNode && lcaNode.dir === axisDir) {
    const side = selPath[lca], r = clampRatio(lcaNode.ratio);
    const selShare = side === 'a' ? r : 1 - r;
    const tMul = (tgtSize * selShare) / ((1 - selShare) * selSize);   // target's fixed size ÷ its side's allocation
    const newSelShare = tMul / (1 + tMul);
    return _applyMatchRatio(tree, selPath.slice(0, lca), side === 'a' ? newSelShare : 1 - newSelShare);
  }
  return unchanged('impossible');   // Case C — no divider on this axis trades size between them
}

// ── Container / cell model ──────────────────────────────────────────────────
export function cellCount(c) { return Math.max(1, (c.rows || 1)) * Math.max(1, (c.cols || 1)); }
// Row-major cells of length rows*cols (pads with null / truncates extras).
export function normalizeCells(c) {
  const n = cellCount(c);
  const cells = Array.isArray(c.cells) ? c.cells.slice(0, n) : [];
  while (cells.length < n) cells.push(null);
  return cells.map(v => (v == null ? null : v));
}
export function placeStation(c, index, stationId) {
  const cells = normalizeCells(c);
  cells[index] = stationId;
  return { ...c, cells };
}
export function clearCell(c, index) {
  const cells = normalizeCells(c);
  cells[index] = null;
  return { ...c, cells };
}
// Grow/shrink a grid, keeping stations by (row,col). Shrinking drops the cells outside the
// new rows×cols — only legal when every dropped cell is empty (and never holds a seated guest).
export function resizeGrid(c, rows, cols) {
  const oldCols = Math.max(1, c.cols || 1), oldRows = Math.max(1, c.rows || 1);
  const old = normalizeCells(c);
  const next = [];
  for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) {
    next.push(r < oldRows && col < oldCols ? (old[r * oldCols + col] ?? null) : null);
  }
  return { ...c, rows, cols, cells: next };
}
export function canShrinkGrid(c, rows, cols, { seated } = {}) {
  const oldCols = Math.max(1, c.cols || 1), oldRows = Math.max(1, c.rows || 1);
  const old = normalizeCells(c);
  const seatedSet = seated instanceof Set ? seated : new Set(seated || []);
  const dropped = [];
  for (let r = 0; r < oldRows; r++) for (let col = 0; col < oldCols; col++) {
    if (r < rows && col < cols) continue;                 // kept
    const v = old[r * oldCols + col];
    if (v) dropped.push(v);                                 // a station would be dropped
  }
  if (dropped.length) {
    const seatedDropped = dropped.filter(id => seatedSet.has(id));
    return { ok: false, dropped, seatedDropped };
  }
  return { ok: true, dropped: [] };
}

// ── Tile-size cap (D2): uniform per category, as large as possible, tighter container caps ──
export function categoryTileSizes(containers, rects) {
  const byCat = {};
  for (const c of (containers || [])) {
    const r = rects[c.id]; if (!r) continue;
    const cols = Math.max(1, c.cols || 1), rows = Math.max(1, c.rows || 1);
    const padH = Math.max(0, c.stationPadH || 0), padV = Math.max(0, c.stationPadV || 0);
    const tileW = Math.max(0, r.w / cols - padH * 2);
    const tileH = Math.max(0, r.h / rows - padV * 2);
    const cur = byCat[c.categoryId];
    if (!cur) byCat[c.categoryId] = { w: tileW, h: tileH };
    else { cur.w = Math.min(cur.w, tileW); cur.h = Math.min(cur.h, tileH); }   // tighter container caps
  }
  return byCat;
}

// ── Way-B host station + floor collection ────────────────────────────────────
// §2.4: ONE bubble per customer. Host = the in-service assignment's station → entry.station
// → first assignment with a (known) station → null.
export function hostStation(e, { isPaid, assignmentStatus, stationIds }) {
  const known = id => id && stationIds.includes(id);
  const active = (e.assignments || []).filter(a => !isPaid(assignmentStatus(e, a)));
  const inSvc = active.find(a => known(a.station) && assignmentStatus(e, a) === 'inservice');
  if (inSvc) return inSvc.station;
  if (known(e.station)) return e.station;
  const anyAt = active.find(a => known(a.station));
  return anyAt ? anyAt.station : null;
}
// Mirrors collectFloor: one seated entry per station (first in queue order wins), a
// same-station collision loser + a stationless non-paid guest both go to `unplaced`.
export function collectFloorV2(queue, opts) {
  const { isPaid, isToday } = opts;
  const byStation = {}, unplaced = [];
  for (const e of (queue || [])) {
    if (isPaid(e.status)) continue;                        // paid leaves the floor
    if (isToday && !isToday(e)) continue;
    const station = hostStation(e, opts);
    if (station && !byStation[station]) byStation[station] = e;
    else unplaced.push(e);
  }
  return { byStation, unplaced };
}

// ── Migration builder (derive-on-read) ───────────────────────────────────────
const X_GAP_SPLIT = 220;   // an x-gap this wide between same-category stations = a separate cluster (echoes L/R pedi)

function centroid(ids, layout) {
  let sx = 0, sy = 0, n = 0;
  for (const id of ids) { const L = layout && layout[id]; if (L) { sx += (L.x || 0); sy += (L.y || 0); n++; } }
  return n ? { x: sx / n, y: sy / n } : { x: 0, y: 0 };
}
// Split a category's stations into clusters by a wide horizontal gap in the saved layout.
function clusterByX(ids, layout) {
  const placed = ids.filter(id => layout && layout[id]);
  const unplaced = ids.filter(id => !(layout && layout[id]));
  if (placed.length < 2) return [ids];
  const sorted = placed.slice().sort((a, b) => (layout[a].x || 0) - (layout[b].x || 0));
  const clusters = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = layout[sorted[i - 1]], cur = layout[sorted[i]];
    const gap = (cur.x || 0) - ((prev.x || 0) + (prev.w || 0));
    if (gap > X_GAP_SPLIT) clusters.push([sorted[i]]); else clusters[clusters.length - 1].push(sorted[i]);
  }
  if (unplaced.length) clusters[clusters.length - 1].push(...unplaced);   // layout-less stations ride the last cluster
  return clusters;
}
// Choose rows×cols for a cluster from its saved shape: distinct x's → cols, distinct y's → rows.
// With no usable layout, fall back to a roughly landscape grid (wider than tall) so the tiles are
// not thin full-height slivers.
function gridShape(ids, layout) {
  const placed = ids.filter(id => layout && layout[id]);
  if (placed.length < 2) {
    const n = Math.max(1, ids.length);
    const cols = Math.max(1, Math.min(n, Math.ceil(Math.sqrt(n * 1.6))));
    return { rows: Math.max(1, Math.ceil(n / cols)), cols };
  }
  const round = v => Math.round((v || 0) / 24);                 // bucket to ~24px so near-aligned tiles share a row/col
  const xs = new Set(placed.map(id => round(layout[id].x))), ys = new Set(placed.map(id => round(layout[id].y)));
  let cols = Math.max(1, xs.size), rows = Math.max(1, ys.size);
  while (rows * cols < ids.length) cols++;                      // ensure room for every station (incl. layout-less)
  return { rows, cols };
}
// Order a cluster's stations row-major by saved (y, then x); layout-less stations append in id order.
function orderRowMajor(ids, layout) {
  const placed = ids.filter(id => layout && layout[id]).sort((a, b) =>
    ((layout[a].y || 0) - (layout[b].y || 0)) || ((layout[a].x || 0) - (layout[b].x || 0)));
  const rest = ids.filter(id => !(layout && layout[id]));
  return [...placed, ...rest];
}

// Build a balanced split tree from an ordered list of container descriptors, alternating
// divider direction so the partition stays compact.
function buildBalancedTree(descs, dir = 'v') {
  if (descs.length === 1) return { leaf: descs[0].id };
  const mid = Math.ceil(descs.length / 2);
  const next = dir === 'v' ? 'h' : 'v';
  return { dir, ratio: 0.5, a: buildBalancedTree(descs.slice(0, mid), next), b: buildBalancedTree(descs.slice(mid), next) };
}

export const DEFAULT_STATION_PAD = { h: 9, v: 9 };
export const DEFAULT_CONTAINER_GAP = { h: 8, v: 8 };

// Compute a default container tree in memory from the resolved stations/categories +
// today's free-position layout. Every station lands in exactly one cell. Pure.
export function buildDefaultContainers(stationDefs, categories, stationLayout) {
  const cats = (categories || []).map(c => c.id);
  const layout = stationLayout || {};
  const byCat = {};
  for (const s of (stationDefs || [])) {
    const cat = cats.includes(s.type) ? s.type : (cats[0] || 'P');   // orphan type → first category (catch-all)
    (byCat[cat] = byCat[cat] || []).push(s.id);
  }
  // Preserve category order, then any orphan buckets.
  const orderedCats = [...cats.filter(c => byCat[c]), ...Object.keys(byCat).filter(c => !cats.includes(c))];
  const descs = [];
  let seq = 0;
  for (const cat of orderedCats) {
    const clusters = clusterByX(byCat[cat], layout);
    clusters.forEach((cluster, i) => {
      const ordered = orderRowMajor(cluster, layout);
      const { rows, cols } = gridShape(cluster, layout);
      const cells = ordered.slice();
      while (cells.length < rows * cols) cells.push(null);
      const id = 'ctr-' + cat + '-' + (i + 1) + '-' + (seq++);
      const c0 = centroid(cluster, layout);
      descs.push({ id, categoryId: cat, rows, cols, stationPadH: DEFAULT_STATION_PAD.h, stationPadV: DEFAULT_STATION_PAD.v,
        cells, name: '', _cx: c0.x, _cy: c0.y });
    });
  }
  if (descs.length === 0) {
    // No stations at all — a single empty container keyed to the first category.
    descs.push({ id: 'ctr-' + (cats[0] || 'P') + '-1-0', categoryId: cats[0] || 'P', rows: 1, cols: 1,
      stationPadH: DEFAULT_STATION_PAD.h, stationPadV: DEFAULT_STATION_PAD.v, cells: [null], name: '', _cx: 0, _cy: 0 });
  }
  // Spatial order left→right (by centroid x) so the tree roughly echoes the floor.
  const ordered = descs.slice().sort((a, b) => (a._cx - b._cx) || (a._cy - b._cy));
  const tree = buildBalancedTree(ordered, 'v');
  const containers = descs.map(({ _cx, _cy, ...c }) => c);
  return { tree, containers, gap: { ...DEFAULT_CONTAINER_GAP } };
}

// Nest a weighted list into a split tree. Each item is { id } (a leaf) or { node } (a sub-tree)
// plus a weight; ratio at each level = the first item's share, so widths/heights echo the weights.
function weightedTree(items, dir) {
  const nodeOf = it => (it.node ? it.node : { leaf: it.id });
  if (items.length === 1) return nodeOf(items[0]);
  const total = items.reduce((s, it) => s + it.weight, 0) || 1;
  return { dir, ratio: items[0].weight / total, a: nodeOf(items[0]), b: weightedTree(items.slice(1), dir) };
}

// The owner's fixed "Gemini" floor preset: two Pedicure wings (Left/Right, 1×6), a Drying/Waiting
// strip (1×6), a Manicure block (3×5) and a Wax strip (1×3), laid out  Left | [Drying/Mani/Wax] |
// Right. Categories are matched to preset roles by LABEL KEYWORD (ids are arbitrary: A/B/C or P/M).
// Derive-only — it ARRANGES existing stations and never creates any (owner confirmed waiting/wax are
// real categories on the floor). Grids grow to fit so no station is dropped. Any category not in the
// preset is appended as its own strip. Returns null when the core pedi/mani roles aren't found, so
// the caller can fall back to buildDefaultContainers for a salon this layout doesn't fit.
export function musePresetContainers(stationDefs, categories) {
  const cats = categories || [];
  const byCat = {};
  for (const s of (stationDefs || [])) (byCat[s.type] = byCat[s.type] || []).push(s.id);
  const used = new Set();
  const find = rx => { const c = cats.find(c => !used.has(c.id) && rx.test(c.label || c.id)); if (c) used.add(c.id); return c; };
  const pedi = find(/pedi/i), wait = find(/wait|dry/i), mani = find(/mani/i), wax = find(/wax/i);
  if (!pedi || !mani) return null;

  let seq = 0;
  const containers = [];
  const mk = (catId, name, rows, cols, ids) => {
    let r = Math.max(1, rows), co = Math.max(1, cols);
    const need = ids.length;
    if (r === 1) co = Math.max(co, need);          // single-row strip grows across
    else if (co === 1) r = Math.max(r, need);      // single-col wing grows down
    else while (r * co < need) r++;                // block grows by rows
    const cells = ids.slice(); while (cells.length < r * co) cells.push(null);
    const id = 'ctr-preset-' + (seq++);
    containers.push({ id, categoryId: catId, rows: r, cols: co, stationPadH: DEFAULT_STATION_PAD.h,
      stationPadV: DEFAULT_STATION_PAD.v, cells, name });
    return id;
  };

  const pedIds = byCat[pedi.id] || [];
  const half = Math.ceil(pedIds.length / 2);
  const leftId  = mk(pedi.id, 'Left Wing',  6, 1, pedIds.slice(0, half));
  const rightId = mk(pedi.id, 'Right Wing', 6, 1, pedIds.slice(half));
  const waitId  = wait ? mk(wait.id, 'Drying / Waiting', 1, 6, byCat[wait.id] || []) : null;
  const maniId  = mk(mani.id, 'Manicure Tables', 3, 5, byCat[mani.id] || []);
  const waxId   = wax ? mk(wax.id, 'Wax Room', 1, 3, byCat[wax.id] || []) : null;

  // Categories the preset doesn't place → their own appended strips, so no station goes missing.
  const placed = new Set([pedi.id, wait && wait.id, mani.id, wax && wax.id].filter(Boolean));
  const extraIds = [];
  for (const c of cats) {
    if (placed.has(c.id)) continue;
    const ids = byCat[c.id]; if (!ids || !ids.length) continue;
    extraIds.push(mk(c.id, c.label || c.id, 1, ids.length, ids));
  }

  // Center column stacks Drying / Manicure / Wax (+ extras), weighted by row count; the whole floor
  // is Left wing | center | Right wing, weighted by column count so the wings stay narrow.
  const centerItems = [
    waitId && { id: waitId, weight: 1 },
    { id: maniId, weight: 3 },
    waxId && { id: waxId, weight: 1 },
    ...extraIds.map(id => ({ id, weight: 1 })),
  ].filter(Boolean);
  const centerNode = weightedTree(centerItems, 'h');
  const tree = weightedTree([
    { id: leftId, weight: 1 },
    { node: centerNode, weight: 5 },
    { id: rightId, weight: 1 },
  ], 'v');
  return { tree, containers, gap: { ...DEFAULT_CONTAINER_GAP } };
}

// A fresh empty container keyed to a category.
export function newContainer(categoryId, id, { rows = 1, cols = 1, cells = null } = {}) {
  const n = Math.max(1, rows) * Math.max(1, cols);
  const cc = Array.isArray(cells) ? cells.slice(0, n) : [];
  while (cc.length < n) cc.push(null);
  return { id, categoryId, rows: Math.max(1, rows), cols: Math.max(1, cols),
    stationPadH: DEFAULT_STATION_PAD.h, stationPadV: DEFAULT_STATION_PAD.v, cells: cc, name: '' };
}

// Ensure every station lands in exactly one cell — even a station added salon-wide AFTER the layout
// was saved (the D1 narrow-leak: config.stations is shared; floor_containers is device-private). A
// missing station drops into a free cell of a same-category container, else grows one (single-row →
// one more column; multi-row → one more row), else a brand-new container is appended. In-memory only;
// the caller persists only on an explicit Studio edit. Returns a new containers array (inputs intact).
export function reconcileContainers(containers, stationDefs, categories) {
  const cats = (categories || []).map(c => c.id);
  const out = (containers || []).map(c => ({ ...c, cells: normalizeCells(c) }));
  const placed = new Set();
  for (const c of out) for (const cell of c.cells) if (cell) placed.add(cell);
  const defs = stationDefs || [];
  // Drop stale cell ids that no longer name a real station (deleted station) so they don't ghost.
  const realIds = new Set(defs.map(s => s.id));
  for (const c of out) c.cells = c.cells.map(id => (id && realIds.has(id) ? id : null));
  let seq = 0;
  for (const s of defs) {
    if (placed.has(s.id)) continue;
    const cat = cats.includes(s.type) ? s.type : (cats[0] || 'P');
    let target = out.find(c => c.categoryId === cat && c.cells.includes(null));
    if (target) { target.cells[target.cells.indexOf(null)] = s.id; placed.add(s.id); continue; }
    const grow = out.find(c => c.categoryId === cat);
    if (grow) {
      if ((grow.rows || 1) === 1) { grow.cols = (grow.cols || 1) + 1; grow.cells.push(s.id); }
      else { grow.rows = (grow.rows || 1) + 1; grow.cells.push(s.id); while (grow.cells.length < grow.rows * grow.cols) grow.cells.push(null); }
    } else {
      out.push(newContainer(cat, 'ctr-recon-' + cat + '-' + (seq++), { rows: 1, cols: 1, cells: [s.id] }));
    }
    placed.add(s.id);
  }
  return out;
}

// One-tap "Seat with <tech> @ <station>" target for an unseated waiting guest (§6). Pure so it is
// unit-tested; the UI passes the pieces. Picks the guest's first still-waiting service, then the first
// FREE chair of that service's category (reading order = nearest-ish), and a tech (requested/preferred
// else next-up). Fallback when no chair is free: assign the tech, leave the guest Waiting (no station).
// Returns null when there's nothing to seat (no waiting service / no category chairs at all).
export function pickSeatTarget(entry, {
  serviceCategory,          // (serviceId) -> categoryId
  waitingServiceIds,        // [serviceId] of the entry's still-waiting services, in order
  freeChairsByCategory,     // (categoryId) -> [stationId] free, in reading order
  requestedTechId,          // preferred/requested tech id or null
  nextUpTechId,             // the rotation's next-up tech id or null
} = {}) {
  const svcIds = waitingServiceIds || [];
  if (!svcIds.length) return null;
  const serviceId = svcIds[0];
  const cat = serviceCategory ? serviceCategory(serviceId) : null;
  const free = (cat && freeChairsByCategory) ? (freeChairsByCategory(cat) || []) : [];
  const station = free.length ? free[0] : null;
  const techId = requestedTechId || nextUpTechId || null;
  if (!station && !techId) return null;               // nothing actionable
  return { serviceId, categoryId: cat, station, techId, seated: !!station };
}

// Invariant: the union of all container cells must cover every station id. Reports the gap.
export function everyStationPlaced(containers, stationIds) {
  const placed = new Set();
  for (const c of (containers || [])) for (const cell of normalizeCells(c)) if (cell) placed.add(cell);
  const missing = (stationIds || []).filter(id => !placed.has(id));
  return { ok: missing.length === 0, missing };
}
