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

// ── CI-match leaf builders ──────────────────────────────────────────────────────
// Used by the Assign & Price CI-match render (queue.js) so its shared columns render with the SAME
// `.cwb-*` markup/classes as the check-in workbench (checkin-workbench-ui.js). Pure: the caller passes
// precomputed primitives + the inline-handler JS (escAttrJs'd ids). We do NOT refactor the workbench to
// call these — it keeps its inline markup (it's the live, default-ON flow); these guarantee A&P matches it.

// One Services-catalog row (mirrors workbench renderSvcs). `onPrice` empty → a static, non-interactive
// price label (A&P has no price-details popup); otherwise a price button.
export function svcCatalogRowHtml({ on, bonus, name, priceLabel, onToggle, onPrice }) {
  const price = onPrice
    ? `<button class="cwb-price" onclick="${onPrice}">${escHtml(priceLabel)}</button>`
    : `<span class="cwb-price">${escHtml(priceLabel)}</span>`;
  return `<div class="cwb-svc ${on ? 'on' : ''}">`
    + `<button class="cwb-add" onclick="${onToggle}"><span class="msym">${on ? 'check_circle' : 'add_circle'}</span><span class="cwb-svcnm">${escHtml(name)}</span>${bonus ? ' <span class="cwb-star">★</span>' : ''}</button>`
    + price + `</div>`;
}

// A column header (mirrors the static workbench `.cwb-colhead`). `icon` is an optional right-aligned
// Material Symbols ligature (e.g. 'sticky_note_2').
export function colHeadHtml(label, icon) {
  return `<div class="cwb-colhead"><span class="cwb-ct">${escHtml(label)}</span>${icon ? `<span class="cwb-cr msym">${escHtml(icon)}</span>` : ''}</div>`;
}

// The "Filter services…" search row (mirrors the workbench `.cwb-srch`). `value` preserves a typed
// filter across a full-column rebuild.
export function svcSearchHtml({ id, oninput, value }) {
  return `<div class="cwb-srch"><span class="msym">search</span><input id="${escHtml(id)}" placeholder="Filter services…" oninput="${oninput}" value="${escHtml(value || '')}"></div>`;
}

// The Notes-column owner banner (mirrors workbench renderNotes). `pillsHtml` is the caller-built pill row.
export function ownerBannerHtml({ guestLabel, name, phone, pillsHtml }) {
  return `<div class="cwb-ownerban"><div class="ob-g">${escHtml(guestLabel)}</div><div class="ob-nm">${escHtml(name)}</div><div class="ob-ph">${escHtml(phone)}</div><div class="cwb-pills">${pillsHtml || ''}</div></div>`;
}

// One guest-switch pill in the Notes column.
export function notesPillHtml({ name, on, onclick }) {
  return `<button class="cwb-pill ${on ? 'on' : ''}" onclick="${onclick}">${escHtml(name)}</button>`;
}

// One preferred-role (Hand/Pedi) select (mirrors workbench `.cwb-prefrole`). `optionsHtml` is the
// caller-built <option> list (with the stored role tech selected).
export function prefRoleHtml({ label, optionsHtml, onchange }) {
  return `<label class="cwb-prefrole"><span>${escHtml(label)}</span><select onchange="${onchange}">${optionsHtml}</select></label>`;
}

// A guest-card header strip (mirrors workbench `.cwb-ghead`). `extraHtml` is the caller-built trailing
// slot (A&P puts the edit-person button + per-guest subtotal there).
export function guestCardHeadHtml({ badge, name, active, extraHtml, onclick }) {
  return `<div class="cwb-ghead"${onclick ? ` onclick="${onclick}"` : ''}><span class="cwb-gbadge">${escHtml(badge)}</span><span class="cwb-gname">${escHtml(name)}</span>${active ? '<span class="cwb-gactive">Active</span>' : ''}${extraHtml || ''}</div>`;
}
