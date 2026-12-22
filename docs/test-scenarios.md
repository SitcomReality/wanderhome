# Test scenarios

The browser scenarios under `test/`. They run against a built `dist/` through the harness;
see [testing.md](testing.md) for the verification workflow. This page is a catalog for
choosing a test and seeing what it protects — the scenario source is authoritative.

**Naming note.** Home Rework milestones are `M0–M7` (see
[roadmap](home-rework/roadmap.md)); the scenarios for the built slice are `m0-grid`,
`m0-scale`, `m1-visual`, `m2-hand`, `m3-project` and `m3-review`. An earlier 2026-12-20
workstream sequence used `M0–M6` for visual baselines, lighting, shadows, the physical
vehicle, residents, machine networks and fabrication/dressing. Those labels are retired
from current prose; scenario headers now use feature names, and
[history.md](home-rework/history.md#retired-pre-rework-workstream-labels-2026-12-20) maps
the old labels. Some historical capture names (`m0-*`, `m1-dawn`, `m2-sunset-*`) and old
commits keep the old prefixes — don't read them as Home Rework milestones.

Run one scenario with:

```bash
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/<name>.mjs
```

Captures and reports are written under `.artifacts/` (gitignored). They are local evidence,
not repo contracts.

## Acceptance and review scenarios

- **`m0-grid.mjs`** — home scale foundation: the 6×4 starter and 14×10 envelope, all 79
  explicit module footprints (stations/perches/ports inside them), hull-edge door/window
  rules and the last-door guard, growth remaps and the alcove's rear window, the wicker
  support cap, a v16 save round-trip, and the driver exiting/entering through the door.
- **`m0-scale.mjs`** — world scale: `SCALE` values, measured Homeport cottages, civic
  buildings, watchtower and trees, door/window openings, and captures of the 6×4 and 14×10
  homes at the reference zoom.
- **`m1-visual.mjs`** — visual language: token contract; fixed-seed day/night closed/open
  home captures with luminance, roof colour and light-list checks; HUD `.surface-ink`,
  icons and hooks; paper Workshop layout, four persistent stats, Details, Project card,
  staged interactions and auto-fit camera from 6×4 to 14×10 via probes.
- **`m2-hand.mjs`** — one-hand Workshop: no old modes/tabs; place/move/rotate/remove and
  undo/redo through `workshopProbe()`; history-neutral refusals; structure drag-paint as
  one entry; wall moves; free decor positions + v16 round-trip; catalogue project actions
  and Wishlist; home-inspector growth + Build; Esc/right-click/R/Delete/undo shortcuts.
- **`m3-project.mjs`** — project/Build/Run: shared project card in Workshop, Supplies and
  HUD; ghost add/move/rotate/delete/reorder/remove; unaffordable ghost surviving reload and
  completing offline exactly once; Build clearing undo; armed-edit refusals; Run diagnosing
  a power-starved claw (ghosts included) with no real-game mutation or `networkSeen`
  change; town buy-missing; expansion ghost-site remap; final reload.
- **`m3-review.mjs`** — first human-review regression: hover slip stays pinned and leaves
  card rects unchanged; first part row above the fold at 1280×720; driver/cat draw order;
  Roof Closed blocks targeting/placement; outside-rim door selection and window placement.
- **`vehicle-depth.mjs`** — home-over-world depth: the roof stays visible under a tall tree
  and beside/over a Homeport house, sampled by roof/canopy pixel probes.
- **`edge-parts.mjs`** — hull-contact overhang for real parts and synthetic footprints;
  wall-following growth remap for parts, ghosts and the alcove; edge-only refusal wording
  and the live status/data attributes that show it.
- **`minimap-fog.mjs`** — charted-only minimap and fog pixels; right/left-click waypoint
  including over ink; known-vs-unknown markers; travel/reveal/recentre; v16 round-trip;
  corrupt/over-range/missing `explored` recovery; 32k/28k cap.
- **`trade-full.mjs`** — default auto-sell; full-hold blocked status/notice and single log;
  4 s retry; manual-sale recovery; Supplies checkbox wake; arrival no-bounce; project,
  Lock and trade-off explanations.
- **`project-shopping.mjs`** — Buy missing here for every costed project item; ordering and
  disabled later rows; Build here; atomic buy-and-build; refusal text in the shared card
  across Workshop/HUD/Supplies; rollback; D7 non-undoability after a successful buy.
- **`icon-tooltips.mjs`** — shared icon primitives and a 21-section audit of visible SVG
  tooltips / accessible names across the title, HUD, Workshop, town, Supplies, Settings,
  Memories, Family and command palette; decorative glyphs stay `aria-hidden`.

## Core system scenarios

- **`firsts.mjs`** — first-postcard milestone toast.
- **`planner.mjs`** — shared project card in Workshop/HUD/Supplies and collection limits.
- **`park.mjs`** — manual waypoint, park/resume and arrival behavior.
- **`settlements.mjs`** — varied settlement life, moving day, town growth and tiers.
- **`settlement-save.mjs`** — v16 settlement round-trip; a pre-v16 (v12) save is backed up
  and replaced with a fresh starter.
- **`settlements-visual.mjs`** — captures of a prosperous Homeport, a lift request and a
  city at 100 prosperity.
- **`workorder.mjs`** — docked work orders: stale/failed fit changes nothing, Add to
  project leaves a free ghost, Buy missing here is atomic.
- **`palette.mjs`** — `K` command-palette search across towns, parts, resources and panels.
- **`locker.mjs`** — buy a finished part without its blueprint; install/unfit/refit/move/
  salvage; save round-trip.
- **`journal.mjs`** — journal filters/sort/group/pin/hide, town intel and supplies chips,
  remembered panel state and v16 save.
- **`home.mjs`** — furnished 6×4 starter, site rules, rear alcove and expansion through the
  project path, and the driver's route to the helm/door.
- **`home-life.mjs`** — cutaway driver vignettes.
- **`home-physics.mjs`** — footprints/rotation/occupancy, edge blocking and doorways,
  reachability/last-door guards, driver relocation, roof modes and v16 round-trip.
- **`inhabitants.mjs`** — driver sliding/helm/door pathing, blocked-route log and warning,
  cat walking/jumping/perch loss, state-derived narrative lines and cutaway capture.
- **`factory-network.mjs`** — auto-coupling/conduits, power priority/throttle, heat/fuel
  chains, bottleneck reporting, offline buffer credit, read-only preview and v16 save.
- **`factory-progression.mjs`** — crafting/fallbacks, refined growth through ghosts,
  free-position dressing, Make for locker/Decor, dressing capture and v16 repair.
- **`parts.mjs`** — catalogue search and site-aware fitting.
- **`world-life.mjs`** — varied starting prosperity, first-visit celebration, road
  reputation and journey strip.
- **`world-health.mjs`** — terrain/town/errand/road/mover regressions and save/load.

## Visual and performance scenarios

- **`visual-baselines.mjs`** — pins a seed, parks the house and captures fixed day, town,
  close-vehicle, chunk-corner, sunset and night views; checks seams, painted canvas,
  cache/lighting budgets, simulated 2x DPR and frame pacing. Run after visual changes and
  compare timing.
- **`visual-lighting.mjs`** — lighting/night regression: dawn/noon/golden-hour/night and lit
  town captures, mood luminance ordering, light/emissive counters, DPR2 pacing and phase
  timings.
- **`visual-shadows.mjs`** — sunset shadow-length ordering, vehicle/town depth captures,
  night headlights through a tree strip, swept second frame and DPR2 pacing.

## Debug probes (`?debug=1`)

Debug launches expose `window.__wanderhaus` (layouts, resident routes, save round-trips)
and `window.__wanderhausDebug`. Probes are absent in normal play; no debug UI is drawn.
`&seed=NAME` pins a fresh world's seed.

- **General/visual:** frame pacing, sprite-cache stats, light-layer sizes, chunk-bake and
  shadow timings/counters, forced-headlight helpers, cat adoption, `skyAt(t)`.
- **M0:** `contentAudit()` (footprints/stations/ports and edge items), `scaleProbe()`
  (scale contract and measured Homeport geometry), `layoutProbe()` and
  `layoutProbeEdge(id, cell, side)`.
- **M1/M2/M3:** `workbenchProbe()`, `workbenchPoint(gx, gy[, fx, fy])`, `layerDebug()`,
  `workshopProbe()` (hand, selection, overlay, roof, undo/redo depth, project fields and
  run state), `edgeArtProbe()`, `edgeOverhangAt(x, y, w, h[, gridW, gridH])`.
- **Minimap:** `exploreProbe()`, `minimapProbe()`, `exploreRevealAt(wx, wy[, radiusTiles])`.

## Stable selectors

Scenarios select controls by stable data attributes, not emoji or layout. Keep these when
restyling or moving controls; update a scenario only when an interaction genuinely changes.

- **Shell/HUD:** `data-hud` (`workshop`, `town`, `park`, `drive`, `step`, `action`,
  `help-close`, `status`, `cargo-notice`), `data-workshop-root`, `data-workshop-close`,
  `data-workshop-stage`, `data-status-line`, `data-shelf`, `data-cat`, `data-part`,
  `data-edge`, `data-dressing`, `data-hand`/`-id`/`-rot`, `data-selection`/`-idx`,
  `data-overlay` (with one-release `data-net` aliases on the corner overlay buttons),
  `data-roof`/`-view`, `data-home`, `data-home-inspector`, `data-inspector`, `data-receipt`,
  `data-receipt-stat`, `data-site-reason`, `data-stat`, `data-stat-details`, `data-grid`,
  `data-undo`/`data-redo`/`data-can-undo`/`data-can-redo`, `data-history-depth`/`-index`.
- **Project:** `data-project-card`/`-toggle`/`-status`/`-item`/`-remove`/`-up`/`-down`/
  `-build`/`-pause`/`-resume`/`-cancel`/`-buy`/`-open-stores`/`-buy-error`, `data-project-row`/
  `-progress`, `data-add-project`, `data-remove-project`, `data-project-armed`/`-paused`/
  `-items`, `data-project-blocked`, `data-build-fx`.
- **Run/town/costs:** `data-run`/`-panel`/`-summary`/`-show`/`-close`, `data-run-open`,
  `data-workorder`/`-missing`/`-buy`, `data-autosell`, `data-cost-entry`.
- **Icons/hover:** `data-part-hover`, `data-icon`, `data-resource`.

Gone on purpose: `data-mode`, `data-tab`, `data-plan`, `data-craft` and the old header Net
group. `data-net` only aliases the overlay buttons for one release of M1 selectors.
