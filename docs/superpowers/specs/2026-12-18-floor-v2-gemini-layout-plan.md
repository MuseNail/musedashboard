# Floor Plan v2 — Gemini layout + drag-drop + glass (v6.52)

**Owner direction (2026-12-18), "build it now":** restyle the flag-gated Floor Plan v2 live
floor to match the owner's Gemini reference screenshot, give it a fixed default layout, and let
stations be dragged between cells. Flag stays `config.floor_plan_v2` / `?floorv2=1` (default OFF).
Everything in the Studio stays **Save-gated** (fully transactional, already shipped this session).

## Items

### 1. Default layout = the Gemini preset (core)
A fixed preset, NOT the current data-derived `buildDefaultContainers`. Five named containers:
- **Left Wing** — Pedicure, 1 col × 6 rows (first half of pedi stations)
- **Right Wing** — Pedicure, 1 col × 6 rows (second half)
- **Drying / Waiting** — 1 row × 6 cols
- **Manicure Tables** — 3 rows × 5 cols
- **Wax Room** — 1 row × 3 cols  *(owner revised from 1×5)*

Tree (left→right): `h[ LeftWing | h[ v[ Drying | v[ Manicure | Wax ] ] | RightWing ] ]`.
- Categories matched by **label keyword** (pedi / mani / wait|dry / wax), since category ids are
  arbitrary. Pedi splits across the two wings. A category present but not in the preset → appended
  as its own container. If the salon lacks the pedi/mani categories entirely → fall back to
  `buildDefaultContainers` (keeps fresh/odd salons working).
- Grid shapes GROW to fit if a category has more stations than the nominal shape holds (single-row
  → add cols; multi-row → add rows), so no station is ever dropped. **Never creates stations**
  (owner confirmed waiting/wax are real categories on their floor; derive-only, no config write).
- Used as the default in `resolveModel` (when no saved `floor_containers`) AND as the Studio
  **Reset** target, so Reset returns to the Gemini layout.

### 2. Station drag-drop (Studio only, Save-gated)
Drag a station tile to an **empty** cell, within a container or across containers **of the same
category**. Working-copy move only (clearCell source + placeStation target); commits on Save.
- Valid target = an empty cell in a same-category container → move.
- **Invalid drop never fails silently** — a plain-English popup says why:
  - dropped on an occupied cell → "Chairs only move to an open spot. <X> is taken."
  - different category → "<P3> is a Pedicure chair — it can only move within Pedicure areas."
  - no open tile under the pointer → "Drop it on an open (empty) tile."
- Pointer-based (works on iPad touch). Does not fire while a divider resize / place-mode is active.

### 3. Visual (live render + CSS)
- **Master container**: the center floor sits inside one bordered, subtly-tinted frame (contrast
  vs the page). Done by insetting the layout region by a frame pad + styling `.fpv2-floor`.
- **Tech panel**: `.fpv2-roster` becomes a bordered "Rotation (N) · tap to assign" panel mirroring
  the right Waiting/In-Service/Done sidebar.
- **Container headers**: each container shows its name + a chair-count badge (e.g. "Left Wing 6").
  Cells inset below the header (reserve header height in the cell math).
- **Glass tiles**: empty chairs = translucent liquid-glass; **occupied chairs keep a colored
  accent outline** + tint (fixes "flat + lost outline"). No "Seat w/" buttons (owner nixed).

## Verify + gate
Unit test the preset (shape, split, grow, fallback). Live-verify in the offline preview. Then the
rigorous-build review gate: 3 review-only subagents (correctness / necessity / cosmetics) + senior
pass; fix between rounds. Version trio already at v6.52.
