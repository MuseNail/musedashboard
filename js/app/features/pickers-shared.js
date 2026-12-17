// ── Shared picker markup ──────────────────────────────────────────────────────
// Single source of truth for the technician-card and floor-tile markup, so the Assign & Price
// picker (queue.js) renders IDENTICALLY to the check-in workbench (checkin-workbench-ui.js).
// Pure string builders — no DOM, no state; callers precompute the per-tech status/palette/counters
// and the floor model, then pass them in. Keeping the markup here (not duplicated) is what guarantees
// the two surfaces can't drift apart. Self-contained (no imports) so it stays DOM-free and unit-testable,
// matching the check-in pure core — the escapers below mirror utils.js escHtml/escAttrJs exactly.
const escHtml = s => (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const escAttrJs = s => (s == null ? '' : String(s)).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Deterministic avatar background per technician identity (id preferred, else name) — same hash the
// check-in workbench used, so one tech is the same color on both screens.
const _AV = ['#7c5cbf', '#1a7aa8', '#2a7a4f', '#b0612a', '#8f1a5c', '#1a5252', '#7a4f1a'];
export function techAvatarColor(t) {
  let h = 0;
  for (const ch of String((t && (t.id || t.name)) || '')) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return _AV[h % _AV.length];
}

// One technician card for a turn-board-style rotation column. Caller supplies:
//   name, avColor (techAvatarColor), palLine/palWord (turnsTechPalette(getTechStatusColor().label)),
//   avail (status === 'Available'), isNext (idle + next-up), cells (checkinCounterCells), onclick (JS).
// Busy techs get a status ring; the next-up tech gets the is-next class + a "Next" badge.
export function techCardHtml({ name, avColor, palLine, palWord, isNext, avail, cells, onclick }) {
  const ring = avail ? '' : `;box-shadow:0 0 0 2px ${palLine}`;
  const track = (cells || []).map((c, i) => `<div class="cwb-tcell cwb-tc-${c.key}${c.n ? '' : ' z'}">${c.n}${['t', 'b', 'w'][i]}</div>`).join('');
  return `<div class="cwb-tech${isNext ? ' is-next' : ''}" onclick="${onclick}">`
    + `<div class="cwb-av" style="background:${avColor}${ring}">${escHtml((name || '?').charAt(0).toUpperCase())}<span class="cwb-tdot" style="background:${palLine}"></span></div>`
    + `<div class="cwb-meta"><div class="cwb-nm">${escHtml(name || '')}</div><div class="cwb-st" style="color:${palLine}">${palWord}</div>${isNext ? '<div class="cwb-nextbadge"><span class="msym">arrow_upward</span>Next</div>' : ''}</div>`
    + `<div class="cwb-ttrack">${track}</div></div>`;
}

// The chair-picker canvas: a customer-card-free mirror of the real Floor Plan. `model` is the output
// of floorPickerModel() (positioned/classified tiles); `onPickFn` is the JS function name a tile calls
// with its station id. An open tile tinted with its category color (valid 6-hex only).
const _hex6 = c => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);
export function floorTilesHtml(model, onPickFn) {
  const tiles = (model.tiles || []).map(t => {
    const fs = Math.max(9, Math.min(15, Math.round(t.h * 0.34)));
    let style = `left:${t.left}px;top:${t.top}px;width:${t.w}px;height:${t.h}px;font-size:${fs}px`;
    if (t.state === 'open' && _hex6(t.color)) style += `;background:${t.color}1f;border-color:${t.color}99;color:${t.color}`;
    return `<div class="cwb-fp-tile ${t.state}" style="${style}" onclick="${onPickFn}('${escAttrJs(t.id)}')">${escHtml(t.label)}</div>`;
  }).join('');
  return `<div class="cwb-fp-canvas" style="width:${model.width}px;height:${model.height}px">${tiles}</div>`;
}
