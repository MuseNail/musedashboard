# Baselines — the Turns board as it was in v6.33 (before the overhaul)

Screenshots of the CURRENT build rendering the two test fixtures (`test/fixtures/turns-fixtures.js`),
loaded into a disconnected localhost preview. Compare every slice against these.

| File | Fixture | Viewport |
|---|---|---|
| `v6.33-A-1440x900.jpg`, `-1194x834.jpg`, `-834x1194.jpg` | A — 11 technicians, every card state, party of 3, split ticket | desktop · iPad landscape · iPad portrait |
| `v6.33-B-1440x900.jpg`, `-1194x834.jpg`, `-834x1194.jpg` | B — 15 technicians, a 10.5-turn technician, party of 3, split ticket, an Off technician holding a guest | same three |

## Measured (fixture B, 15 technicians) — today's numbers a slice must not make worse

| Viewport | Tech rows fully visible | Row pitch | Card (w × h) | Sidebar width | Tech column |
|---|---|---|---|---|---|
| 1440 × 900 | **7** of 15 | 80 px | 150 × 59 | 380 px | 252 px (left edge of lane) |
| 1194 × 834 | **7** of 15 | 80 px | 150 × 59 | 380 px | 252 px |
| 834 × 1194 | **11** of 15 | 80 px | 130 × — | 300 px | — |

## Confirmed latent bug (pre-existing, not caused by the overhaul)

At **≤ 1024 px wide** (iPad portrait, 9.7" iPad landscape) the turn-number badge on every card is forced to
**130 px wide** (`css/styles.css` rule `.turns-slot-row .flex-shrink-0 { width:130px !important }` also matches
the badge). Measured: `turnBadgeW = 130` for a badge reading "1"; the customer's name is pushed out of the card
(see `v6.33-B-834x1194.jpg`). iPads at 1080 / 1180 / 1194 / 1366 px landscape are unaffected. The overhaul
replaces that rule in slice 3 (card widths come from `--turns-card-w`).
