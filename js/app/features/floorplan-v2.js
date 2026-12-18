// ── Floor Plan v2 — container layout engine (flag-gated, client-only) ────────
// The live render, floor interactions, and the Layout Studio editor for the redesigned
// floor. Gated behind floorV2Active(): salon-wide config.floor_plan_v2 (default OFF) with
// a per-device ?floorv2=1|0 opt-in (sticky in localStorage muse_floorv2). When the flag is
// OFF this module does nothing and the classic floorplan.js render is byte-identical.
// Pure cores live in floor-v2-core.js (unit-tested); this module wires them to the DOM.
import { floorV2Enabled, floorV2UrlOverride } from './floor-v2-core.js';
import { getState } from '../store.js';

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
