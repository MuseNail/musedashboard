// Floor Plan v2 — pure cores (split tree, container/cell model, tile-size cap, migration, Way-B).
// DOM-free; the render/studio modules wire these to the page. Run (Windows, globs hang):
//   node --test-force-exit --test test/floor-v2-core.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  floorV2Enabled, floorV2UrlOverride,
  layoutRects, treeLeaves, dockSplit, removeLeaf, nodeAtPath, resizeDivider, equalizeNode,
  normalizeCells, canShrinkGrid, resizeGrid, placeStation, clearCell,
  categoryTileSizes,
  hostStation, collectFloorV2,
  buildDefaultContainers, everyStationPlaced, reconcileContainers, newContainer, pickSeatTarget,
  musePresetContainers, matchDimension,
  floorTimingAbbrev, floorSeatAnchor,
} from '../js/app/features/floor-v2-core.js';

// ── Flag resolver (default OFF — mirrors ap_parity's persist-both shape) ─────────
test('floorV2Enabled: salon default is OFF', () => {
  assert.equal(floorV2Enabled(undefined, null), false);
  assert.equal(floorV2Enabled(null, null), false);
  assert.equal(floorV2Enabled(false, null), false);
  assert.equal(floorV2Enabled(true, null), true);     // owner flips salon-wide
});
test('floorV2Enabled: device opt-in/out wins over the salon setting', () => {
  assert.equal(floorV2Enabled(undefined, '1'), true);
  assert.equal(floorV2Enabled(false, '1'), true);
  assert.equal(floorV2Enabled(true, '0'), false);
  assert.equal(floorV2Enabled(undefined, '0'), false);
});
test('floorV2UrlOverride: parses ?floorv2=1|0 else null', () => {
  assert.equal(floorV2UrlOverride('?floorv2=1'), '1');
  assert.equal(floorV2UrlOverride('?x=1&floorv2=0'), '0');
  assert.equal(floorV2UrlOverride('?floorv2=1&z=2'), '1');
  assert.equal(floorV2UrlOverride('?floorv2=2'), null);
  assert.equal(floorV2UrlOverride('?other=1'), null);
  assert.equal(floorV2UrlOverride(''), null);
  assert.equal(floorV2UrlOverride(undefined), null);
});

// ── Binary split tree ────────────────────────────────────────────────────────
const REGION = { x: 0, y: 0, w: 1000, h: 600 };
function totalArea(rects) { return Object.values(rects).reduce((s, r) => s + r.w * r.h, 0); }
function noOverlap(rects) {
  const ids = Object.keys(rects);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const a = rects[ids[i]], b = rects[ids[j]];
    const overlap = a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    assert.ok(!overlap, `${ids[i]} overlaps ${ids[j]}`);
  }
}

test('layoutRects: single leaf fills the region', () => {
  const rects = layoutRects({ leaf: 'c1' }, REGION);
  assert.deepEqual(rects.c1, REGION);
  assert.equal(totalArea(rects), REGION.w * REGION.h);
});
test('layoutRects: vertical divider splits width by ratio; no gaps, no overlap', () => {
  const tree = { dir: 'v', ratio: 0.3, a: { leaf: 'L' }, b: { leaf: 'R' } };
  const rects = layoutRects(tree, REGION);
  assert.deepEqual(rects.L, { x: 0, y: 0, w: 300, h: 600 });
  assert.deepEqual(rects.R, { x: 300, y: 0, w: 700, h: 600 });
  assert.equal(totalArea(rects), REGION.w * REGION.h);   // edge-to-edge, no gaps
  noOverlap(rects);
});
test('layoutRects: horizontal divider splits height by ratio', () => {
  const tree = { dir: 'h', ratio: 0.5, a: { leaf: 'T' }, b: { leaf: 'B' } };
  const rects = layoutRects(tree, REGION);
  assert.deepEqual(rects.T, { x: 0, y: 0, w: 1000, h: 300 });
  assert.deepEqual(rects.B, { x: 0, y: 300, w: 1000, h: 300 });
});
test('layoutRects: nested tree conserves total area (no gaps) and never overlaps', () => {
  const tree = { dir: 'v', ratio: 0.5,
    a: { dir: 'h', ratio: 0.4, a: { leaf: 'a' }, b: { leaf: 'b' } },
    b: { dir: 'h', ratio: 0.6, a: { leaf: 'c' }, b: { leaf: 'd' } } };
  const rects = layoutRects(tree, REGION);
  assert.equal(Object.keys(rects).length, 4);
  assert.equal(totalArea(rects), REGION.w * REGION.h);
  noOverlap(rects);
});
test('treeLeaves: lists every container id in order', () => {
  const tree = { dir: 'v', ratio: 0.5, a: { leaf: 'a' }, b: { dir: 'h', ratio: 0.5, a: { leaf: 'b' }, b: { leaf: 'c' } } };
  assert.deepEqual(treeLeaves(tree), ['a', 'b', 'c']);
});

test('dockSplit: right edge → old leaf then new, dir v, ratio 0.5', () => {
  const next = dockSplit({ leaf: 'c1' }, 'c1', 'c2', 'right');
  assert.deepEqual(next, { dir: 'v', ratio: 0.5, a: { leaf: 'c1' }, b: { leaf: 'c2' } });
});
test('dockSplit: left edge → new then old', () => {
  const next = dockSplit({ leaf: 'c1' }, 'c1', 'c2', 'left');
  assert.deepEqual(next, { dir: 'v', ratio: 0.5, a: { leaf: 'c2' }, b: { leaf: 'c1' } });
});
test('dockSplit: top/bottom → dir h', () => {
  assert.equal(dockSplit({ leaf: 'c1' }, 'c1', 'c2', 'top').dir, 'h');
  assert.equal(dockSplit({ leaf: 'c1' }, 'c1', 'c2', 'bottom').dir, 'h');
  assert.deepEqual(dockSplit({ leaf: 'c1' }, 'c1', 'c2', 'bottom').b, { leaf: 'c2' });
});
test('dockSplit: splits a nested leaf and keeps the rest; area still conserved', () => {
  const tree = { dir: 'v', ratio: 0.5, a: { leaf: 'a' }, b: { leaf: 'b' } };
  const next = dockSplit(tree, 'b', 'c', 'bottom');
  assert.deepEqual(treeLeaves(next), ['a', 'b', 'c']);
  assert.equal(totalArea(layoutRects(next, REGION)), REGION.w * REGION.h);
});
test('dockSplit: is immutable (does not mutate input)', () => {
  const tree = { leaf: 'c1' };
  dockSplit(tree, 'c1', 'c2', 'right');
  assert.deepEqual(tree, { leaf: 'c1' });
});

test('removeLeaf: promotes the sibling into the parent slot (no gap)', () => {
  const tree = { dir: 'v', ratio: 0.5, a: { leaf: 'a' }, b: { leaf: 'b' } };
  assert.deepEqual(removeLeaf(tree, 'a'), { leaf: 'b' });
});
test('removeLeaf: nested — sibling subtree is promoted and area conserved', () => {
  const tree = { dir: 'v', ratio: 0.5, a: { leaf: 'a' }, b: { dir: 'h', ratio: 0.5, a: { leaf: 'b' }, b: { leaf: 'c' } } };
  const next = removeLeaf(tree, 'a');
  assert.deepEqual(treeLeaves(next), ['b', 'c']);
  assert.equal(totalArea(layoutRects(next, REGION)), REGION.w * REGION.h);
});
test('removeLeaf: removing the only container returns null', () => {
  assert.equal(removeLeaf({ leaf: 'a' }, 'a'), null);
});

test('nodeAtPath / resizeDivider / equalizeNode', () => {
  const tree = { dir: 'v', ratio: 0.5, a: { leaf: 'a' }, b: { dir: 'h', ratio: 0.5, a: { leaf: 'b' }, b: { leaf: 'c' } } };
  assert.equal(nodeAtPath(tree, []).dir, 'v');
  assert.equal(nodeAtPath(tree, ['b']).dir, 'h');
  const r = resizeDivider(tree, [], 0.7);
  assert.equal(r.ratio, 0.7);
  assert.equal(nodeAtPath(r, ['b']).ratio, 0.5);     // untouched
  assert.deepEqual(tree.ratio, 0.5);                 // immutable
  const e = equalizeNode(resizeDivider(tree, ['b'], 0.2), ['b']);
  assert.equal(nodeAtPath(e, ['b']).ratio, 0.5);
});
test('resizeDivider: clamps ratio to a sane band', () => {
  const tree = { dir: 'v', ratio: 0.5, a: { leaf: 'a' }, b: { leaf: 'b' } };
  assert.ok(resizeDivider(tree, [], 0.001).ratio >= 0.05);
  assert.ok(resizeDivider(tree, [], 0.999).ratio <= 0.95);
});

// ── Container / cell model ──────────────────────────────────────────────────
test('normalizeCells: pads/truncates to rows*cols row-major', () => {
  assert.deepEqual(normalizeCells({ rows: 2, cols: 2, cells: ['a'] }), ['a', null, null, null]);
  assert.deepEqual(normalizeCells({ rows: 1, cols: 2, cells: ['a', 'b', 'c'] }), ['a', 'b']);
  assert.deepEqual(normalizeCells({ rows: 1, cols: 3, cells: null }), [null, null, null]);
});
test('placeStation / clearCell', () => {
  const c = { rows: 1, cols: 3, cells: [null, null, null] };
  const p = placeStation(c, 1, 'P5');
  assert.deepEqual(p.cells, [null, 'P5', null]);
  assert.deepEqual(c.cells, [null, null, null]);       // immutable
  assert.deepEqual(clearCell(p, 1).cells, [null, null, null]);
});
test('canShrinkGrid: refuses when a dropped cell holds a station or a seated guest', () => {
  const c = { rows: 2, cols: 2, cells: ['a', 'b', 'c', 'd'] };
  // shrink to 1x2 keeps cells 0,1 → drops c,d (both occupied) → refuse
  assert.equal(canShrinkGrid(c, 1, 2, { seated: new Set() }).ok, false);
  // shrink that only drops empty cells → ok
  const c2 = { rows: 2, cols: 2, cells: ['a', 'b', null, null] };
  assert.equal(canShrinkGrid(c2, 1, 2, { seated: new Set() }).ok, true);
  // a seated station can never be dropped even if present
  const c3 = { rows: 2, cols: 2, cells: ['a', 'b', 'seat1', null] };
  const res = canShrinkGrid(c3, 1, 2, { seated: new Set(['seat1']) });
  assert.equal(res.ok, false);
});
test('resizeGrid: grow keeps existing cells by (row,col), pads with null', () => {
  const c = { rows: 1, cols: 2, cells: ['a', 'b'] };
  const g = resizeGrid(c, 2, 2);
  assert.equal(g.rows, 2); assert.equal(g.cols, 2);
  assert.deepEqual(g.cells, ['a', 'b', null, null]);
});

// ── Tile-size cap (D2) ──────────────────────────────────────────────────────
test('categoryTileSizes: uniform per category; the TIGHTER container caps the size', () => {
  const containers = [
    { id: 'c1', categoryId: 'P', rows: 1, cols: 6, stationPadH: 0, stationPadV: 0 },  // roomy
    { id: 'c2', categoryId: 'P', rows: 1, cols: 6, stationPadH: 0, stationPadV: 0 },  // tight
    { id: 'c3', categoryId: 'M', rows: 3, cols: 5, stationPadH: 0, stationPadV: 0 },
  ];
  const rects = { c1: { x: 0, y: 0, w: 600, h: 120 }, c2: { x: 0, y: 0, w: 300, h: 120 }, c3: { x: 0, y: 0, w: 500, h: 300 } };
  const sizes = categoryTileSizes(containers, rects);
  // P cell widths: c1 600/6=100, c2 300/6=50 → min 50
  assert.equal(sizes.P.w, 50);
  assert.equal(sizes.P.h, 120);
  assert.equal(sizes.M.w, 100);
  assert.equal(sizes.M.h, 100);
});
test('categoryTileSizes: padding shrinks the tile inside the cell', () => {
  const containers = [{ id: 'c1', categoryId: 'P', rows: 1, cols: 2, stationPadH: 10, stationPadV: 5 }];
  const rects = { c1: { x: 0, y: 0, w: 200, h: 100 } };
  const sizes = categoryTileSizes(containers, rects);
  assert.equal(sizes.P.w, 100 - 20);   // cell 100 − 2*10
  assert.equal(sizes.P.h, 100 - 10);   // cell 100 − 2*5
});

// ── Way-B host station + collection ─────────────────────────────────────────
const STZ = ['P1', 'P2', 'M1'];
const notPaid = s => s === 'paid';
const asgStatus = (e, a) => a.status || 'waiting';
test('hostStation: in-service station wins', () => {
  const e = { assignments: [
    { station: 'P1', status: 'waiting' },
    { station: 'M1', status: 'inservice' },
  ] };
  assert.equal(hostStation(e, { isPaid: notPaid, assignmentStatus: asgStatus, stationIds: STZ }), 'M1');
});
test('hostStation: falls back to entry.station, then first assignment with a station', () => {
  assert.equal(hostStation({ station: 'P2', assignments: [] }, { isPaid: notPaid, assignmentStatus: asgStatus, stationIds: STZ }), 'P2');
  assert.equal(hostStation({ assignments: [{ station: 'P1', status: 'waiting' }] }, { isPaid: notPaid, assignmentStatus: asgStatus, stationIds: STZ }), 'P1');
  assert.equal(hostStation({ assignments: [] }, { isPaid: notPaid, assignmentStatus: asgStatus, stationIds: STZ }), null);
});
test('hostStation: ignores a paid assignment and an unknown station id', () => {
  const e = { assignments: [{ station: 'ZZ', status: 'inservice' }, { station: 'P1', status: 'paid' }] };
  assert.equal(hostStation(e, { isPaid: notPaid, assignmentStatus: asgStatus, stationIds: STZ }), null);
});
test('collectFloorV2: one bubble per customer at its host; collision loser is unplaced; waiting-only is unplaced', () => {
  const queue = [
    { id: 1, name: 'A', status: 'inservice', checkinTime: 0, station: 'P1', assignments: [{ station: 'P1', status: 'inservice' }] },
    { id: 2, name: 'B', status: 'waiting', checkinTime: 0, station: 'P1', assignments: [{ station: 'P1', status: 'waiting' }] }, // collision at P1
    { id: 3, name: 'C', status: 'waiting', checkinTime: 0, assignments: [] },     // no station → unplaced (waiting list)
    { id: 4, name: 'D', status: 'paid', checkinTime: 0, station: 'M1', assignments: [{ station: 'M1', status: 'paid' }] }, // paid → off floor
  ];
  const r = collectFloorV2(queue, { isPaid: notPaid, assignmentStatus: asgStatus, stationIds: STZ, isToday: () => true });
  assert.equal(r.byStation.P1.id, 1);
  assert.ok(r.unplaced.some(e => e.id === 2));
  assert.ok(r.unplaced.some(e => e.id === 3));
  assert.ok(!r.byStation.M1);                                  // paid customer left the floor
  assert.ok(!r.unplaced.some(e => e.id === 4));
});

// ── Migration builder ───────────────────────────────────────────────────────
const CATS = [
  { id: 'P', label: 'Pedicure', color: '#1a5c7a' },
  { id: 'M', label: 'Manicure', color: '#785a1a' },
];
const DEFS = [
  { id: 'P1', type: 'P' }, { id: 'P2', type: 'P' }, { id: 'P3', type: 'P' },
  { id: 'M1', type: 'M' }, { id: 'M2', type: 'M' },
];
test('buildDefaultContainers: every station placed exactly once; tree leaves == containers', () => {
  const { tree, containers, gap } = buildDefaultContainers(DEFS, CATS, {});
  const ids = DEFS.map(d => d.id);
  assert.ok(everyStationPlaced(containers, ids).ok, 'all stations placed');
  // exactly once
  const seen = new Set();
  for (const c of containers) for (const cell of normalizeCells(c)) if (cell) { assert.ok(!seen.has(cell), 'dup ' + cell); seen.add(cell); }
  assert.deepEqual([...seen].sort(), [...ids].sort());
  assert.deepEqual(treeLeaves(tree).sort(), containers.map(c => c.id).sort());
  assert.ok(gap && typeof gap.h === 'number' && typeof gap.v === 'number');
});
test('buildDefaultContainers: orphan-type station (deleted category) still lands in a cell', () => {
  const defs = [...DEFS, { id: 'X1', type: 'GONE' }];
  const { containers } = buildDefaultContainers(defs, CATS, {});
  assert.ok(everyStationPlaced(containers, defs.map(d => d.id)).ok);
});
test('buildDefaultContainers: layout x-gap splits a category into left/right clusters', () => {
  // two pedi clusters far apart in x → two P containers
  const defs = [
    { id: 'P1', type: 'P' }, { id: 'P2', type: 'P' },
    { id: 'P9', type: 'P' }, { id: 'P10', type: 'P' },
    { id: 'M1', type: 'M' },
  ];
  const layout = { P1: { x: 0, y: 0, w: 100, h: 100 }, P2: { x: 110, y: 0, w: 100, h: 100 },
                   P9: { x: 900, y: 0, w: 100, h: 100 }, P10: { x: 1010, y: 0, w: 100, h: 100 },
                   M1: { x: 400, y: 0, w: 100, h: 100 } };
  const { containers } = buildDefaultContainers(defs, [{ id: 'P', label: 'Pedi' }, { id: 'M', label: 'Mani' }], layout);
  const pContainers = containers.filter(c => c.categoryId === 'P');
  assert.equal(pContainers.length, 2, 'two pedi clusters');
  assert.ok(everyStationPlaced(containers, defs.map(d => d.id)).ok);
});
test('buildDefaultContainers: idempotency helper — everyStationPlaced reports a missing station', () => {
  const containers = [{ id: 'c1', categoryId: 'P', rows: 1, cols: 1, cells: ['P1'] }];
  const res = everyStationPlaced(containers, ['P1', 'P2']);
  assert.equal(res.ok, false);
  assert.deepEqual(res.missing, ['P2']);
});

// ── reconcileContainers (every-station-placed incl. salon-added mid-test) ────
test('reconcileContainers: a salon-added station drops into a free same-category cell', () => {
  const containers = [{ id: 'c1', categoryId: 'P', rows: 1, cols: 3, cells: ['P1', 'P2', null] }];
  const out = reconcileContainers(containers, [{ id: 'P1', type: 'P' }, { id: 'P2', type: 'P' }, { id: 'P3', type: 'P' }], CATS);
  assert.ok(everyStationPlaced(out, ['P1', 'P2', 'P3']).ok);
  assert.deepEqual(out[0].cells, ['P1', 'P2', 'P3']);
  assert.deepEqual(containers[0].cells, ['P1', 'P2', null]);   // input intact
});
test('reconcileContainers: no free cell → single-row container grows one column', () => {
  const containers = [{ id: 'c1', categoryId: 'P', rows: 1, cols: 2, cells: ['P1', 'P2'] }];
  const out = reconcileContainers(containers, [{ id: 'P1', type: 'P' }, { id: 'P2', type: 'P' }, { id: 'P3', type: 'P' }], CATS);
  assert.equal(out[0].cols, 3);
  assert.deepEqual(out[0].cells, ['P1', 'P2', 'P3']);
});
test('reconcileContainers: no same-category container → a new one is appended', () => {
  const containers = [{ id: 'c1', categoryId: 'P', rows: 1, cols: 1, cells: ['P1'] }];
  const out = reconcileContainers(containers, [{ id: 'P1', type: 'P' }, { id: 'M1', type: 'M' }], CATS);
  assert.ok(everyStationPlaced(out, ['P1', 'M1']).ok);
  assert.ok(out.some(c => c.categoryId === 'M' && normalizeCells(c).includes('M1')));
});
test('reconcileContainers: a deleted station (stale cell id) is cleared out', () => {
  const containers = [{ id: 'c1', categoryId: 'P', rows: 1, cols: 2, cells: ['P1', 'GHOST'] }];
  const out = reconcileContainers(containers, [{ id: 'P1', type: 'P' }], CATS);
  assert.deepEqual(out[0].cells, ['P1', null]);
});
test('newContainer: pads cells to rows*cols', () => {
  assert.deepEqual(newContainer('P', 'x', { rows: 2, cols: 2, cells: ['a'] }).cells, ['a', null, null, null]);
});

// ── pickSeatTarget (one-tap Seat with) ──────────────────────────────────────
const SEAT_DEPS = {
  serviceCategory: sid => ({ s1: 'P', s2: 'M' }[sid] || null),
  freeChairsByCategory: cat => ({ P: ['P2', 'P3'], M: ['M1'] }[cat] || []),
};
test('pickSeatTarget: first waiting service → first free chair of its category + requested tech', () => {
  const t = pickSeatTarget({}, { ...SEAT_DEPS, waitingServiceIds: ['s1'], requestedTechId: 't-lyn', nextUpTechId: 't-zoey' });
  assert.deepEqual(t, { serviceId: 's1', categoryId: 'P', station: 'P2', techId: 't-lyn', seated: true });
});
test('pickSeatTarget: no requested tech → next-up; no free chair → assign + leave Waiting', () => {
  const t1 = pickSeatTarget({}, { ...SEAT_DEPS, waitingServiceIds: ['s2'], requestedTechId: null, nextUpTechId: 't-zoey' });
  assert.deepEqual(t1, { serviceId: 's2', categoryId: 'M', station: 'M1', techId: 't-zoey', seated: true });
  const t2 = pickSeatTarget({}, { serviceCategory: () => 'W', freeChairsByCategory: () => [], waitingServiceIds: ['sx'], nextUpTechId: 't-zoey' });
  assert.equal(t2.station, null); assert.equal(t2.seated, false); assert.equal(t2.techId, 't-zoey');
});
test('pickSeatTarget: nothing waiting, or nothing actionable → null', () => {
  assert.equal(pickSeatTarget({}, { ...SEAT_DEPS, waitingServiceIds: [] }), null);
  assert.equal(pickSeatTarget({}, { serviceCategory: () => 'W', freeChairsByCategory: () => [], waitingServiceIds: ['sx'], requestedTechId: null, nextUpTechId: null }), null);
});

// ── musePresetContainers (the owner's fixed Gemini floor preset) ─────────────────
const PRESET_CATS = [
  { id: 'P', label: 'Pedicure', color: '#1a5c7a' },
  { id: 'D', label: 'Drying / Waiting', color: '#785a1a' },
  { id: 'M', label: 'Manicure', color: '#2a7a4f' },
  { id: 'X', label: 'Wax', color: '#7a2a1a' },
];
const presetStations = (p, d, m, x) => [
  ...Array.from({ length: p }, (_, i) => ({ id: 'P' + (i + 1), type: 'P', label: 'P' + (i + 1) })),
  ...Array.from({ length: d }, (_, i) => ({ id: 'D' + (i + 1), type: 'D', label: 'D' + (i + 1) })),
  ...Array.from({ length: m }, (_, i) => ({ id: 'M' + (i + 1), type: 'M', label: 'M' + (i + 1) })),
  ...Array.from({ length: x }, (_, i) => ({ id: 'W' + (i + 1), type: 'X', label: 'W' + (i + 1) })),
];

test('musePreset: five named containers in the Gemini shapes', () => {
  const { containers, tree } = musePresetContainers(presetStations(12, 6, 15, 3), PRESET_CATS);
  const by = Object.fromEntries(containers.map(c => [c.name, c]));
  assert.deepEqual(Object.keys(by).sort(), ['Drying / Waiting', 'Left Wing', 'Manicure Tables', 'Right Wing', 'Wax Room']);
  assert.deepEqual([by['Left Wing'].rows, by['Left Wing'].cols], [6, 1]);
  assert.deepEqual([by['Right Wing'].rows, by['Right Wing'].cols], [6, 1]);
  assert.deepEqual([by['Drying / Waiting'].rows, by['Drying / Waiting'].cols], [1, 6]);
  assert.deepEqual([by['Manicure Tables'].rows, by['Manicure Tables'].cols], [3, 5]);
  assert.deepEqual([by['Wax Room'].rows, by['Wax Room'].cols], [1, 3]);
  // every station lands in exactly one cell across the containers
  const placed = containers.flatMap(c => c.cells.filter(Boolean));
  assert.equal(placed.length, 12 + 6 + 15 + 3);
  assert.equal(new Set(placed).size, placed.length);
  // the tree references exactly the five container ids
  assert.deepEqual(treeLeaves(tree).sort(), containers.map(c => c.id).sort());
});

test('musePreset: pedicure splits across the two wings (half each)', () => {
  const { containers } = musePresetContainers(presetStations(12, 6, 15, 3), PRESET_CATS);
  const by = Object.fromEntries(containers.map(c => [c.name, c]));
  assert.deepEqual(by['Left Wing'].cells.filter(Boolean), ['P1', 'P2', 'P3', 'P4', 'P5', 'P6']);
  assert.deepEqual(by['Right Wing'].cells.filter(Boolean), ['P7', 'P8', 'P9', 'P10', 'P11', 'P12']);
});

test('musePreset: grids grow so no station is dropped', () => {
  const { containers } = musePresetContainers(presetStations(12, 9, 20, 5), PRESET_CATS);
  const by = Object.fromEntries(containers.map(c => [c.name, c]));
  assert.ok(by['Drying / Waiting'].cols >= 9);                 // single-row strip widened
  assert.ok(by['Wax Room'].cols >= 5);
  assert.ok(by['Manicure Tables'].rows * by['Manicure Tables'].cols >= 20);  // block grew by rows
  const placed = containers.flatMap(c => c.cells.filter(Boolean));
  assert.equal(new Set(placed).size, 12 + 9 + 20 + 5);
});

test('musePreset: matches categories by label keyword, not id', () => {
  const cats = [
    { id: 'A', label: 'Spa Pedicure' }, { id: 'B', label: 'Gel Manicure' },
    { id: 'C', label: 'Waxing' }, { id: 'D', label: 'Drying Area' },
  ];
  const stations = [
    { id: 's1', type: 'A', label: 'P1' }, { id: 's2', type: 'B', label: 'M1' },
    { id: 's3', type: 'C', label: 'W1' }, { id: 's4', type: 'D', label: 'D1' },
  ];
  const { containers } = musePresetContainers(stations, cats);
  const names = containers.map(c => c.name).sort();
  assert.deepEqual(names, ['Drying / Waiting', 'Left Wing', 'Manicure Tables', 'Right Wing', 'Wax Room']);
});

test('musePreset: an unmatched category is appended, not dropped', () => {
  const cats = [...PRESET_CATS, { id: 'K', label: 'Kids' }];
  const stations = [...presetStations(2, 1, 2, 1), { id: 'K1', type: 'K', label: 'K1' }, { id: 'K2', type: 'K', label: 'K2' }];
  const { containers } = musePresetContainers(stations, cats);
  const kids = containers.find(c => c.name === 'Kids');
  assert.ok(kids, 'Kids container appended');
  assert.deepEqual(kids.cells.filter(Boolean), ['K1', 'K2']);
});

test('musePreset: returns null when pedi/mani roles are absent (caller falls back)', () => {
  assert.equal(musePresetContainers([{ id: 'w1', type: 'X', label: 'W1' }], [{ id: 'X', label: 'Wax' }]), null);
  assert.equal(musePresetContainers([], []), null);
});

// ── matchDimension (Studio "match width/height of another container") ─────────
// Pure: adjusts ONE divider so the selected container's width (axis 'w') or height
// (axis 'h') equals the target's. Returns { tree, changed, saturated, reason }.
const sizeOf = (tree, id, axis, region = { x: 0, y: 0, w: 1000, h: 600 }) => {
  const r = layoutRects(tree, region)[id];
  return axis === 'w' ? r.w : r.h;
};
// Gemini preset shape: Left(1) | [ center = h-split wait/mani/wax ] | Right(1).
const geminiTree = () => ({
  dir: 'v', ratio: 1 / 7, a: { leaf: 'L' },
  b: { dir: 'v', ratio: 5 / 6,
    a: { dir: 'h', ratio: 1 / 5, a: { leaf: 'W' }, b: { dir: 'h', ratio: 3 / 4, a: { leaf: 'M' }, b: { leaf: 'X' } } },
    b: { leaf: 'R' } } });

test('matchDimension A: target outside the adjusted node — sel scales, target untouched', () => {
  // root v 0.2: a=T(200w), b = v 0.5 { S1 | S2 } (each 400w). Match S1 width to T.
  const tree = { dir: 'v', ratio: 0.2, a: { leaf: 'T' }, b: { dir: 'v', ratio: 0.5, a: { leaf: 'S1' }, b: { leaf: 'S2' } } };
  const tBefore = sizeOf(tree, 'T', 'w');
  const res = matchDimension(tree, 'S1', 'T', 'w');
  assert.equal(res.changed, true);
  assert.equal(res.reason, 'ok');
  assert.equal(res.saturated, false);
  assert.ok(Math.abs(sizeOf(res.tree, 'S1', 'w') - sizeOf(res.tree, 'T', 'w')) < 0.01, 'S1 width == T width');
  assert.ok(Math.abs(sizeOf(res.tree, 'T', 'w') - tBefore) < 0.01, 'T width unchanged (case A)');
});

test('matchDimension B: coupled (Gemini Left↔Manicure) — rendered widths actually end equal', () => {
  const tree = geminiTree();
  assert.ok(sizeOf(tree, 'L', 'w') < sizeOf(tree, 'M', 'w'), 'precondition: L narrower than M');
  const res = matchDimension(tree, 'L', 'M', 'w');
  assert.equal(res.changed, true);
  assert.equal(res.reason, 'ok');
  const lw = sizeOf(res.tree, 'L', 'w'), mw = sizeOf(res.tree, 'M', 'w');
  assert.ok(Math.abs(lw - mw) < 0.01, `L(${lw}) should equal M(${mw}) — the coupled closed form`);
  // the old naive formula set root.ratio=5/7≈0.714; the correct one is 5/11≈0.4545
  assert.ok(Math.abs(res.tree.ratio - 5 / 11) < 1e-6, 'root ratio solves to 5/11, not 5/7');
});

test('matchDimension C: impossible — share the axis column with no divider to trade', () => {
  // root h 0.5: a=A (full width), b = v { B | C }. A has no vertical divider → can't match width.
  const tree = { dir: 'h', ratio: 0.5, a: { leaf: 'A' }, b: { dir: 'v', ratio: 0.5, a: { leaf: 'B' }, b: { leaf: 'C' } } };
  const res = matchDimension(tree, 'A', 'B', 'w');
  assert.equal(res.changed, false);
  assert.equal(res.reason, 'impossible');
  assert.deepEqual(res.tree, tree, 'tree unchanged on impossible');
});

test('matchDimension: missing id → reason missing, NOT a 0.5 fallback', () => {
  const tree = { dir: 'v', ratio: 0.3, a: { leaf: 'A' }, b: { leaf: 'B' } };
  const res = matchDimension(tree, 'A', 'NOPE', 'w');
  assert.equal(res.changed, false);
  assert.equal(res.reason, 'missing');
  assert.equal(res.tree.ratio, 0.3, 'ratio NOT snapped to 0.5');
  const res2 = matchDimension(tree, 'GONE', 'B', 'w');
  assert.equal(res2.reason, 'missing');
  assert.equal(res2.tree.ratio, 0.3);
});

test('matchDimension: sel === target → noop, tree unchanged', () => {
  const tree = { dir: 'v', ratio: 0.3, a: { leaf: 'A' }, b: { leaf: 'B' } };
  const res = matchDimension(tree, 'A', 'A', 'w');
  assert.equal(res.changed, false);
  assert.equal(res.reason, 'noop');
  assert.deepEqual(res.tree, tree);
});

test('matchDimension: saturates at the clamp and flags it', () => {
  // root v 0.5: a=T(500w), b = v 0.5 { S1(250) | S2 }. Match S1→T would need share 1.0 → clamp 0.95.
  const tree = { dir: 'v', ratio: 0.5, a: { leaf: 'T' }, b: { dir: 'v', ratio: 0.5, a: { leaf: 'S1' }, b: { leaf: 'S2' } } };
  const res = matchDimension(tree, 'S1', 'T', 'w');
  assert.equal(res.changed, true);
  assert.equal(res.saturated, true);
  // clamped, so NOT exactly equal to the target
  assert.ok(sizeOf(res.tree, 'S1', 'w') < sizeOf(res.tree, 'T', 'w'), 'clamped below target');
});

test('matchDimension: height axis works the same way', () => {
  // root h 0.2: a=T(120h over 600), b = h 0.5 { S1 | S2 }. Match S1 height to T.
  const tree = { dir: 'h', ratio: 0.2, a: { leaf: 'T' }, b: { dir: 'h', ratio: 0.5, a: { leaf: 'S1' }, b: { leaf: 'S2' } } };
  const res = matchDimension(tree, 'S1', 'T', 'h');
  assert.equal(res.changed, true);
  assert.ok(Math.abs(sizeOf(res.tree, 'S1', 'h') - sizeOf(res.tree, 'T', 'h')) < 0.01, 'S1 height == T height');
});

test('matchDimension: result is scale-invariant (equal under two regions)', () => {
  const tree = geminiTree();
  const res = matchDimension(tree, 'L', 'M', 'w');
  const eqUnder = region => Math.abs(sizeOf(res.tree, 'L', 'w', region) - sizeOf(res.tree, 'M', 'w', region)) < 0.01;
  assert.ok(eqUnder({ x: 0, y: 0, w: 1000, h: 600 }), 'equal at 1000×600');
  assert.ok(eqUnder({ x: 0, y: 0, w: 333, h: 777 }), 'equal at 333×777');
});

// ── Floor chair card: compact per-service timing + "in chair" seat anchor (v6.55) ──
// floorTimingAbbrev(elapsedMs, avgMs): "worked ▸ expected" in the smallest readable form.
const M = m => m * 60000;
test('floorTimingAbbrev: no elapsed → empty (caller shows a dash)', () => {
  assert.equal(floorTimingAbbrev(null, M(25)), '');
  assert.equal(floorTimingAbbrev(undefined, M(25)), '');
  assert.equal(floorTimingAbbrev(-5, M(25)), '');
});
test('floorTimingAbbrev: both plain minutes → share the unit "18▸25m"', () => {
  assert.equal(floorTimingAbbrev(M(18), M(25)), '18▸25m');
  assert.equal(floorTimingAbbrev(M(42), M(30)), '42▸30m');
});
test('floorTimingAbbrev: no benchmark (null/0 avg) → elapsed alone, no arrow', () => {
  assert.equal(floorTimingAbbrev(M(18), null), '18m');
  assert.equal(floorTimingAbbrev(M(18), 0), '18m');
  assert.equal(floorTimingAbbrev(M(18), undefined), '18m');
});
test('floorTimingAbbrev: under a minute → "<1m" (and "<1" before the arrow)', () => {
  assert.equal(floorTimingAbbrev(20000, null), '<1m');
  assert.equal(floorTimingAbbrev(20000, M(25)), '<1▸25m');
});
test('floorTimingAbbrev: an hour-plus keeps full forms on both sides', () => {
  assert.equal(floorTimingAbbrev(M(65), M(40)), '1h 05m▸40m');
  assert.equal(floorTimingAbbrev(M(18), M(70)), '18m▸1h 10m');
});

// floorSeatAnchor(entry, fallbackTs): earliest in-service start = when the guest first sat; else fallback.
test('floorSeatAnchor: earliest in-service svcStartedAt wins', () => {
  const entry = { assignments: [
    { status: 'inservice', svcStartedAt: 1000 },
    { status: 'inservice', svcStartedAt: 500 },
  ] };
  assert.equal(floorSeatAnchor(entry, 9999), 500);
});
test('floorSeatAnchor: ignores completed/waiting services with no live start', () => {
  const entry = { assignments: [
    { status: 'complete', svcStartedAt: 0 },
    { status: 'inservice', svcStartedAt: 2000 },
    { status: 'waiting', svcStartedAt: 0 },
  ] };
  assert.equal(floorSeatAnchor(entry, 9999), 2000);
});
test('floorSeatAnchor: nothing in service → fallback (status-since)', () => {
  assert.equal(floorSeatAnchor({ assignments: [{ status: 'waiting', svcStartedAt: 0 }] }, 7777), 7777);
  assert.equal(floorSeatAnchor({ assignments: [] }, 7777), 7777);
  assert.equal(floorSeatAnchor({}, 7777), 7777);
  assert.equal(floorSeatAnchor(null, 7777), 7777);
});
