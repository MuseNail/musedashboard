// ── Liquid-Glass theme system (v6.29) ───────────────────────────────────────
// Six LIGHT palettes ported from the owner's design (Gemini BRAND_THEMES). Each
// theme supplies its FULL token set explicitly — the glass/brand layer AND a Muse
// semantic base — so every theme covers the identical keys (no cross-theme var
// leakage) and nothing is left at a stale default. The 5 surface-container shades
// are derived from each theme's opaque `surface`→`shade` pair; this is safe because
// every shipped theme is light (one consistent direction). The dark "Twilight"
// palette is deferred until the ~30 legacy [data-appearance="dark"] rules are
// audited. Status colors (serviceLineStyle) are untouched — they carry meaning.
//
// Applied by writing every var inline on <html>; the Warm-Travertine default is
// ALSO baked into :root (and the new glass CSS keeps var() fallbacks) so the app
// still paints correctly if this module never runs (e.g. the sibling Reports/Staff
// apps, or a JS load failure).
import { showToast } from '../utils.js';

export const DEFAULT_THEME_ID = 'warm-travertine';
const STORE_KEY = 'muse_glass_theme_id';
const ROOT = () => document.documentElement;

// ── color helpers (for the derived surface ladder + brand container) ──
const clamp = n => Math.max(0, Math.min(255, Math.round(n)));
const _rgb = h => { const n = parseInt(String(h).replace('#', ''), 16); return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }; };
const _hex = (r, g, b) => '#' + [r, g, b].map(x => clamp(x).toString(16).padStart(2, '0')).join('');
function mix(a, b, t) { const x = _rgb(a), y = _rgb(b); return _hex(x.r + (y.r - x.r) * t, x.g + (y.g - x.g) * t, x.b + (y.b - x.b) * t); }

export const THEMES = [
  {
    id: 'warm-travertine', name: 'Warm Travertine', relationship: 'Spa stone · Ivory silk', mode: 'light',
    brand: '#4a3228', brandText: '#4a3228', hover: '#38251d', active: '#281913',
    tint: 'rgba(74,50,40,0.10)', tintBorder: 'rgba(74,50,40,0.28)',
    canvas: '#ebe3d9', surface: '#fffbf6', shade: '#e2d7c7',
    backdropImage: 'radial-gradient(at 10% 8%, rgba(166,115,76,0.22) 0px, transparent 48%), radial-gradient(at 88% 12%, rgba(214,180,140,0.26) 0px, transparent 44%), radial-gradient(at 72% 86%, rgba(120,82,60,0.14) 0px, transparent 50%), radial-gradient(at 20% 82%, rgba(232,216,196,0.38) 0px, transparent 48%)',
    backdropPreview: 'linear-gradient(135deg,#dfd2c3 0%,#ede5db 55%,#e5d5c3 100%)', surfacePreview: 'rgba(255,251,246,0.80)',
    backdropText: '#1c1917', backdropTextMuted: '#57534e', textPrimary: '#1c1917', textSecondary: '#44403c', textMuted: '#57534e',
    divider: 'rgba(28,25,23,0.08)',
    glassNavBg: 'rgba(255,252,247,0.78)', glassNavBorder: 'rgba(255,255,255,0.90)',
    glassPanelBg: 'rgba(255,251,246,0.75)', glassPanelBorder: 'rgba(255,255,255,0.88)',
    glassPanelShadow: '0 8px 28px -6px rgba(41,27,18,0.08), 0 1px 2px rgba(41,27,18,0.04), inset 0 1px 0 rgba(255,255,255,0.95)',
    glassCardBg: 'rgba(255,252,248,0.68)', glassCardBorder: 'rgba(255,255,255,0.84)',
    glassTrayBg: 'rgba(41,27,18,0.06)', glassTrayBorder: 'rgba(255,255,255,0.55)', glassTrayActiveBg: 'rgba(255,253,250,0.95)',
    glassBtnSecBg: 'rgba(255,252,247,0.78)', glassBtnSecHover: 'rgba(255,253,250,0.95)', glassBtnSecBorder: 'rgba(255,255,255,0.92)',
    glassModalBg: 'rgba(255,252,248,0.88)', glassModalBorder: 'rgba(255,255,255,0.96)',
    stickyColBg: 'rgba(255,251,246,0.86)', inputBg: 'rgba(255,253,250,0.90)', inputBorder: 'rgba(41,27,18,0.16)',
  },
  {
    id: 'botanical-mist', name: 'Botanical Mist', relationship: 'Sage mist · Sunlit frost', mode: 'light',
    brand: '#0f4c4c', brandText: '#0f4c4c', hover: '#0b3b3b', active: '#082d2d',
    tint: 'rgba(15,76,76,0.11)', tintBorder: 'rgba(15,76,76,0.30)',
    canvas: '#e7ece8', surface: '#ffffff', shade: '#dde6e0',
    backdropImage: 'radial-gradient(at 8% 6%, rgba(15,76,76,0.16) 0px, transparent 48%), radial-gradient(at 92% 10%, rgba(212,175,132,0.18) 0px, transparent 42%), radial-gradient(at 78% 88%, rgba(15,76,76,0.12) 0px, transparent 50%), radial-gradient(at 15% 85%, rgba(182,204,194,0.30) 0px, transparent 48%)',
    backdropPreview: 'linear-gradient(135deg,#dce6e0 0%,#e9ede8 55%,#efe6d9 100%)', surfacePreview: 'rgba(255,255,255,0.78)',
    backdropText: '#18181b', backdropTextMuted: '#52525b', textPrimary: '#18181b', textSecondary: '#3f3f46', textMuted: '#52525b',
    divider: 'rgba(24,24,27,0.08)',
    glassNavBg: 'rgba(255,255,255,0.76)', glassNavBorder: 'rgba(255,255,255,0.92)',
    glassPanelBg: 'rgba(255,255,255,0.72)', glassPanelBorder: 'rgba(255,255,255,0.88)',
    glassPanelShadow: '0 8px 28px -6px rgba(15,23,42,0.07), 0 1px 2px rgba(15,23,42,0.04), inset 0 1px 0 rgba(255,255,255,0.94)',
    glassCardBg: 'rgba(255,255,255,0.64)', glassCardBorder: 'rgba(255,255,255,0.82)',
    glassTrayBg: 'rgba(24,24,27,0.055)', glassTrayBorder: 'rgba(255,255,255,0.58)', glassTrayActiveBg: 'rgba(255,255,255,0.94)',
    glassBtnSecBg: 'rgba(255,255,255,0.76)', glassBtnSecHover: 'rgba(255,255,255,0.94)', glassBtnSecBorder: 'rgba(255,255,255,0.92)',
    glassModalBg: 'rgba(255,255,255,0.86)', glassModalBorder: 'rgba(255,255,255,0.96)',
    stickyColBg: 'rgba(255,255,255,0.82)', inputBg: 'rgba(255,255,255,0.88)', inputBorder: 'rgba(24,24,27,0.16)',
  },
  {
    id: 'glacier-slate', name: 'Glacier Slate', relationship: 'Cool mist · Pure crystal', mode: 'light',
    brand: '#1e40af', brandText: '#1e40af', hover: '#1e3a8a', active: '#172554',
    tint: 'rgba(30,64,175,0.10)', tintBorder: 'rgba(30,64,175,0.28)',
    canvas: '#dce5f0', surface: '#ffffff', shade: '#d6e0ee',
    backdropImage: 'radial-gradient(at 10% 8%, rgba(37,99,235,0.16) 0px, transparent 48%), radial-gradient(at 90% 14%, rgba(14,165,233,0.15) 0px, transparent 42%), radial-gradient(at 75% 88%, rgba(59,130,246,0.12) 0px, transparent 50%), radial-gradient(at 18% 82%, rgba(186,206,232,0.35) 0px, transparent 48%)',
    backdropPreview: 'linear-gradient(135deg,#c9d8eb 0%,#e1e9f3 55%,#d6e4f2 100%)', surfacePreview: 'rgba(255,255,255,0.80)',
    backdropText: '#0f172a', backdropTextMuted: '#475569', textPrimary: '#0f172a', textSecondary: '#334155', textMuted: '#475569',
    divider: 'rgba(15,23,42,0.08)',
    glassNavBg: 'rgba(255,255,255,0.78)', glassNavBorder: 'rgba(255,255,255,0.94)',
    glassPanelBg: 'rgba(255,255,255,0.74)', glassPanelBorder: 'rgba(255,255,255,0.90)',
    glassPanelShadow: '0 8px 28px -6px rgba(15,23,42,0.08), 0 1px 2px rgba(15,23,42,0.04), inset 0 1px 0 rgba(255,255,255,0.96)',
    glassCardBg: 'rgba(255,255,255,0.66)', glassCardBorder: 'rgba(255,255,255,0.86)',
    glassTrayBg: 'rgba(15,23,42,0.06)', glassTrayBorder: 'rgba(255,255,255,0.62)', glassTrayActiveBg: 'rgba(255,255,255,0.96)',
    glassBtnSecBg: 'rgba(255,255,255,0.78)', glassBtnSecHover: 'rgba(255,255,255,0.96)', glassBtnSecBorder: 'rgba(255,255,255,0.94)',
    glassModalBg: 'rgba(255,255,255,0.88)', glassModalBorder: 'rgba(255,255,255,0.98)',
    stickyColBg: 'rgba(255,255,255,0.84)', inputBg: 'rgba(255,255,255,0.90)', inputBorder: 'rgba(15,23,42,0.16)',
  },
  {
    id: 'rosewater-pearl', name: 'Rosewater Pearl', relationship: 'Blush quartz · Porcelain', mode: 'light',
    brand: '#6b2147', brandText: '#6b2147', hover: '#551938', active: '#3f1129',
    tint: 'rgba(107,33,71,0.10)', tintBorder: 'rgba(107,33,71,0.28)',
    canvas: '#efe4e7', surface: '#fffafc', shade: '#e9dce0',
    backdropImage: 'radial-gradient(at 10% 8%, rgba(157,23,77,0.14) 0px, transparent 48%), radial-gradient(at 88% 12%, rgba(232,186,168,0.26) 0px, transparent 44%), radial-gradient(at 75% 88%, rgba(131,24,67,0.11) 0px, transparent 50%), radial-gradient(at 20% 85%, rgba(226,200,209,0.34) 0px, transparent 48%)',
    backdropPreview: 'linear-gradient(135deg,#e7d2d8 0%,#f2e8eb 55%,#eedfd9 100%)', surfacePreview: 'rgba(255,250,252,0.80)',
    backdropText: '#1f161b', backdropTextMuted: '#5b4b53', textPrimary: '#1f161b', textSecondary: '#4a3b42', textMuted: '#5b4b53',
    divider: 'rgba(31,22,27,0.08)',
    glassNavBg: 'rgba(255,251,253,0.78)', glassNavBorder: 'rgba(255,255,255,0.92)',
    glassPanelBg: 'rgba(255,250,252,0.75)', glassPanelBorder: 'rgba(255,255,255,0.88)',
    glassPanelShadow: '0 8px 28px -6px rgba(63,17,41,0.07), 0 1px 2px rgba(63,17,41,0.04), inset 0 1px 0 rgba(255,255,255,0.95)',
    glassCardBg: 'rgba(255,251,253,0.66)', glassCardBorder: 'rgba(255,255,255,0.84)',
    glassTrayBg: 'rgba(63,17,41,0.055)', glassTrayBorder: 'rgba(255,255,255,0.58)', glassTrayActiveBg: 'rgba(255,252,253,0.95)',
    glassBtnSecBg: 'rgba(255,251,253,0.78)', glassBtnSecHover: 'rgba(255,253,254,0.95)', glassBtnSecBorder: 'rgba(255,255,255,0.92)',
    glassModalBg: 'rgba(255,251,253,0.88)', glassModalBorder: 'rgba(255,255,255,0.96)',
    stickyColBg: 'rgba(255,250,252,0.85)', inputBg: 'rgba(255,253,254,0.90)', inputBorder: 'rgba(63,17,41,0.16)',
  },
  {
    id: 'sage-linen', name: 'Linen & Sage Glass', relationship: 'Pearl canvas · Tinted sage', mode: 'light',
    brand: '#274c36', brandText: '#274c36', hover: '#1e3b2a', active: '#152b1e',
    tint: 'rgba(39,76,54,0.12)', tintBorder: 'rgba(39,76,54,0.30)',
    canvas: '#f4f3ee', surface: '#f3f7f4', shade: '#dbe7df',
    backdropImage: 'radial-gradient(at 14% 10%, rgba(255,255,255,0.70) 0px, transparent 50%), radial-gradient(at 88% 12%, rgba(226,234,224,0.45) 0px, transparent 46%), radial-gradient(at 78% 88%, rgba(214,226,216,0.45) 0px, transparent 50%)',
    backdropPreview: 'linear-gradient(135deg,#f7f6f2 0%,#efeee8 100%)', surfacePreview: 'rgba(218,232,223,0.84)',
    backdropText: '#18181b', backdropTextMuted: '#52525b', textPrimary: '#14221a', textSecondary: '#2d3f34', textMuted: '#465a4e',
    divider: 'rgba(20,34,26,0.09)',
    glassNavBg: 'rgba(227,239,231,0.80)', glassNavBorder: 'rgba(255,255,255,0.92)',
    glassPanelBg: 'rgba(226,238,231,0.74)', glassPanelBorder: 'rgba(255,255,255,0.88)',
    glassPanelShadow: '0 8px 26px -6px rgba(20,34,26,0.07), 0 1px 2px rgba(20,34,26,0.04), inset 0 1px 0 rgba(255,255,255,0.85)',
    glassCardBg: 'rgba(241,247,243,0.72)', glassCardBorder: 'rgba(255,255,255,0.85)',
    glassTrayBg: 'rgba(20,34,26,0.065)', glassTrayBorder: 'rgba(255,255,255,0.65)', glassTrayActiveBg: 'rgba(255,255,255,0.92)',
    glassBtnSecBg: 'rgba(232,242,236,0.82)', glassBtnSecHover: 'rgba(244,249,246,0.96)', glassBtnSecBorder: 'rgba(255,255,255,0.90)',
    glassModalBg: 'rgba(239,246,242,0.92)', glassModalBorder: 'rgba(255,255,255,0.95)',
    stickyColBg: 'rgba(228,240,233,0.90)', inputBg: 'rgba(255,255,255,0.92)', inputBorder: 'rgba(20,34,26,0.18)',
  },
  // NOTE: "Deep Canopy Pearl" (deep-teal brand over a DARK #122626 canvas) is deferred
  // alongside the dark "Twilight" palette. Its glass panels are near-opaque so content
  // reads fine, but any text that sits on the bare canvas (empty states, section labels)
  // needs light ink — which requires wiring --backdrop-text through the ~30 legacy
  // [data-appearance="dark"] rules the owner chose to audit later. Re-add it with the
  // dark batch. Shipping 5 TRUE light palettes now (Botanical Mist already covers teal).
];

function byId(id) { return THEMES.find(t => t.id === id) || THEMES.find(t => t.id === DEFAULT_THEME_ID); }

// Flat CSS-var map for a theme: the glass/brand layer + the remapped Muse semantic
// layer (so every existing var-backed Tailwind utility adopts the palette). The
// ladder is derived light-only: surface(whitest) → shade(highest container).
export function themeVars(id) {
  const t = byId(id);
  return {
    // glass / brand layer
    '--brand': t.brand, '--brand-text': t.brandText, '--brand-hover': t.hover, '--brand-active': t.active,
    '--brand-tint': t.tint, '--brand-tint-border': t.tintBorder,
    '--canvas': t.canvas, '--backdrop-image': t.backdropImage,
    '--backdrop-text': t.backdropText, '--backdrop-text-muted': t.backdropTextMuted,
    '--text-primary': t.textPrimary, '--text-secondary': t.textSecondary, '--text-muted': t.textMuted,
    '--divider': t.divider,
    '--glass-nav-bg': t.glassNavBg, '--glass-nav-border': t.glassNavBorder,
    '--glass-panel-bg': t.glassPanelBg, '--glass-panel-border': t.glassPanelBorder, '--glass-panel-shadow': t.glassPanelShadow,
    '--glass-card-bg': t.glassCardBg, '--glass-card-border': t.glassCardBorder,
    '--glass-tray-bg': t.glassTrayBg, '--glass-tray-border': t.glassTrayBorder, '--glass-tray-active-bg': t.glassTrayActiveBg,
    '--glass-btn-sec-bg': t.glassBtnSecBg, '--glass-btn-sec-hover': t.glassBtnSecHover, '--glass-btn-sec-border': t.glassBtnSecBorder,
    '--glass-modal-bg': t.glassModalBg, '--glass-modal-border': t.glassModalBorder,
    '--sticky-col-bg': t.stickyColBg, '--input-bg': t.inputBg, '--input-border': t.inputBorder,
    // Muse semantic layer (remapped → existing var-backed utilities follow)
    '--surface': t.surface,
    '--surface-container-lowest': t.surface,
    '--surface-container-low': mix(t.surface, t.shade, 0.35),
    '--surface-container': mix(t.surface, t.shade, 0.60),
    '--surface-container-high': mix(t.surface, t.shade, 0.82),
    '--surface-container-highest': t.shade,
    '--on-surface': t.textPrimary,
    '--on-surface-variant': t.textSecondary,
    '--outline': t.textMuted,
    '--outline-variant': mix(t.textMuted, t.surface, 0.55),
    '--primary': t.brand,
    '--primary-dim': t.hover,
    '--primary-container': mix(t.brand, t.surface, 0.80),
    '--on-primary': '#ffffff',
    '--on-primary-container': t.active,
    // secondary (amber accent) + error stay semantic across the light themes
    '--secondary': '#5c4010', '--secondary-container': '#f5c870', '--on-secondary-container': '#3a2800',
    '--error': '#b02020', '--error-container': '#e85a57',
  };
}

export function applyGlassTheme(id) {
  const t = byId(id);
  const root = ROOT();
  const vars = themeVars(t.id);
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v);
  root.setAttribute('data-theme-id', t.id);
  root.setAttribute('data-theme-mode', t.mode);
  // Light themes must not leave the legacy dark flag on (dark palette deferred).
  if (t.mode === 'dark') root.setAttribute('data-appearance', 'dark');
  else root.removeAttribute('data-appearance');
  try { localStorage.setItem(STORE_KEY, t.id); } catch {}
  return t.id;
}

// Validated: an unknown/empty stored id resolves to the default so boot can trust it.
export function savedThemeId() {
  let v = null; try { v = localStorage.getItem(STORE_KEY); } catch {}
  return THEMES.some(t => t.id === v) ? v : DEFAULT_THEME_ID;
}

// ── Settings → Business & Branding picker ─────────────────────────────────
export function renderThemeSettings() {
  const el = document.getElementById('settings-theme-section'); if (!el) return;
  const cur = savedThemeId();
  el.innerHTML = `
    <p class="text-xs font-body text-on-surface-variant mb-4">Pick the app's color palette and glass look. The choice applies to this device right away. Status colors (waiting / in&nbsp;service / complete) stay the same so the floor stays readable.</p>
    <div class="theme-grid">${THEMES.map(t => `
      <button type="button" class="theme-card${t.id === cur ? ' on' : ''}" onclick="themePick('${t.id}')" aria-pressed="${t.id === cur}">
        <span class="theme-swatch" style="background:${t.backdropPreview}"><span class="theme-chip" style="background:${t.surfacePreview}"></span></span>
        <span class="theme-meta"><span class="theme-name">${t.name}</span><span class="theme-rel">${t.relationship}</span></span>
        ${t.id === cur ? '<span class="theme-cur" aria-hidden="true"><span class="material-symbols-outlined" style="font-size:16px">check</span></span>' : ''}
      </button>`).join('')}</div>`;
}

export function themePick(id) { applyGlassTheme(id); renderThemeSettings(); showToast('Theme applied'); }
