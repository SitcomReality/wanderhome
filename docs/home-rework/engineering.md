# Implementation guide

**Status:** implementation constraints for the active Home Rework. M0–M3 are implemented
and verified; M4–M7 are pending. Two review/playtest passes' findings are fixed and
re-review is the next gate.
**Use:** read with the design docs. This file says how to build the rework without
recreating the old accidental systems. Current behavior and invariants are in
[architecture.md](../architecture.md) and [gameplay.md](../gameplay.md); save details are
in [saves.md](../saves.md); what already landed is in [history.md](history.md).

## Ground rules

- **Current code describes what exists.** [architecture.md](../architecture.md) and
  [docs/file-map.md](../file-map.md) describe the current code; this directory describes
  what is being built. When a feature lands, update both.
- **No new runtime dependencies, external fonts, images or audio.** The build stays a
  self-contained `dist/index.html`; all new art is code-drawn.
- **Idle-safe.** What an absent player would have earned/completed must still resolve. No
  hard fail, no streaks, no new attention meters.
- **One offline path.** Away time is credited only through
  `game/sim/offline.ts → applyOfflineProgress`. New systems feed the normal simulation and
  never add a parallel offline calculation.
- **The preview is side-effect-free.** Ghosts, Run, title-screen previews and art captures
  must not trigger discoveries, postcards, milestones, visitors, rewards or saved network
  completion state before `game.beginPlay()`.
- **One-shot guards stay.** Run folding, retirement, display completion and project
  completion happen once across reload/undo/offline.
- **Saves are disposable across this rework (D15).** Do not build migration complexity for
  pre-rework formats. Bump the save version, keep the stable `wanderhaus-*` keys and export
  envelope, and verify the then-current save round-trips.
- **Scale is data, not a habit.** New art and content consume the `SCALE` contract in
  `src/game/art/palette.ts` and the ratios in [scale.md](scale.md). No silent one-off sizes.
- **One system.** Promote existing goal/autopilot/protection/build logic into the project;
  feed the existing network solver from routes; derive rooms from walls. No second planner,
  solver or room entity.

## What is already built (M0–M3)

- **Foundation:** `CELL = 9`; 6×4 starter and 14×10 envelope; explicit footprints; one
  logical port per footprint side; hull-edge doors/windows with access and the last-door
  guard; frame `support` caps; free-position dressing; save v16.
- **Visual language:** paper/ink tokens and shared primitives, drawn icons/resource glyphs,
  shell and roof art with cached static layers, rebalanced night, warm-ink HUD and paper
  Workshop stage.
- **Workshop:** one `WorkshopState` and `WorkshopController`; `design.ts` preview/apply
  command layer; session undo in `useDesignHistory`; one hand; no authoring modes.
- **Project:** `game.project` (ordered ghosts, armed, paused); ghost edits before Build;
  Build consumes materials and builds through real primitives; offline completion through
  the one path; shared `ProjectCard`; Run diagnostic; Buy missing here for every costed item.

Use [history.md](history.md) for milestone rationale and the review passes. Do not re-add
the old goal/plan, tabs, Edge/Dress/Net modes, quarter-cell dressing or pre-v16 migrations.

## The unit and coordinate model

### Tiles

- The starter grid is 6×4; the maximum design envelope is 14×10. `CELL` is 9 world px, a
  person-sized vehicle tile. The grid is padded with stride `y * GRID_MAX_W + x`.
- Footprints, stations, perches, edge keys, ports and dressing positions are in tile units.
  One adult's collision footprint fits one tile with clearance; the derived navigation
  sub-grid keeps the driver off tile centres.
- `gridW`/`gridH` remain the rectangular bounds until M4. Every bounds/coordinate test
  should go through layout helpers; do not add direct `x < gridW` assumptions outside them.
- **M4:** the mask is a connected set of active tiles. Layout, occupancy, walkability,
  door/step access, roof anchors, render bounds and save state must expose it. Removing a
  tile is validated against occupant/access safety.
- Navigation rejects solid footprints and driver-blocking wall edges. A door edge is an
  opening; a window is not.

### Parts, walls and openings

- Every part's `footprint` is chosen intentionally (D2). The registry warns on missing,
  invalid or over-envelope footprints and out-of-footprint stations/perches/ports. Fix the
  warning, not the check.
- Doors and windows are hull-edge items, not floor parts: they sit in `edgeLayer`, have real
  openings and weight/comfort, and consume no floor tile. Interior walls, partitions,
  doorways and railings mount interior boundaries. Access, the last-door guard, entry/exit,
  window light, window seat and cat perch derive from the edge layer.
- A port is one logical edge connection per footprint side by default (n/w → top-left, e →
  top-right, s → bottom-left); an explicit `cell` adds extra ports rather than multiplying
  ports per tile.
- Dressing is a tile-local position (`{ id, cell, x, y }`, offsets from the cell centre in
  CELL units, clamped and gently snapped, ~0.42-tile separation, several props per tile).
  Keep it stat-free and non-blocking unless a later prop is intentionally functional.
- The content registry remains the cross-reference validator. Add checks for new footprint,
  edge/access, port, station, perch and scale references.

## One workshop state, one hand

The model in `components/workshop/types.ts` is the only Workshop state:

- `hand`: nothing, an owned part with rotation, a known-blueprint ghost part, an edge item
  or a dressing prop (connections/routes arrive with M5);
- `selection`: a part anchor, an edge boundary, a prop, an empty site, a project ghost or
  the home;
- `view`: roof auto/open/closed (`open` stores internal `roofMode: 'cutaway'`);
- `overlay`: none/power/heat/fuel (space/comfort arrive in M5);
- `project`: the one ordered build project.

Palette category, valid targets and inspector content are derived. Do not add another
boolean for the next feature; if a new concept needs a mode, decide whether it is a hand, a
view, an overlay or content first.

All placement goes through `sim/vehicle/design.ts`. Its **preview** returns validity and a
site-readable reason, cost/stat deltas, refunds and locker delta, the post-action snapshot
(unchanged before-state on refusal), and the operation to commit. The ghost renderer,
on-canvas chips, receipt strip, inspector and panels consume the same preview. A failed
preview never writes history. Panels act through `WorkshopController`; do not mutate grid,
edge, dressing, project or route arrays directly.

Undo/redo spans the design session and every design-domain action (materials, locker,
frame/locomotion, growth and project ghost edits before Build). Ghost items are in the
snapshot; armed/paused are preserved on restore. Build (arming), Cancel, every crew build
and every successful town purchase clear session history, so completed construction can
never be undone — built parts use unfit/salvage and one-shot guards. History is never saved.

## Project and build

- `project.ts` owns `game.project` and the ordered ghost model; costs are derived from
  content in order (including sequential growth costs), never stored.
- A ghost is a desired addition that does not occupy the deck, navigate or affect stats. An
  armed build is a committed project whose items are built as supplies become available.
- Build reuses the normal content recipe/cost path and the existing autopilot/protection for
  missing materials, and builds through the real Workshop primitives. No build timer,
  parallel queue or second offline calculator: `updateProject` runs from `Game.update` and
  `applyOfflineProgress`.
- Owned parts install directly; completed builds use the normal unfit/salvage rules.
- Town work orders are per-item Buy missing here on the same project, not a second
  transaction model. Non-module rows are ordered (the next item only); a successful buy is
  completed construction and clears session undo (D7).
- Structure fittings and decor remain immediate. Roof items and routes are M4/M5.
- The shared `ProjectCard` renders the same data in the Workshop, Supplies and HUD; do not
  fork the project UI or add a second project model.

## Run

`run.ts` (`diagnoseDesign`) evaluates a silent clone of the current design, materializing
ghost additions through the real project build path (dropping blocked ghosts so growth
remapping matches real building), marks harvesters/weapons active so their power draw is
real, then runs `computeStats()` and the real network solver. It reports the first useful
problem and per-medium supply/demand. It writes no persistent state, spends nothing, plays
no sound and triggers no rewards or `networkSeen`. The Run panel is transient; closing it or
leaving the Workshop discards it. Pins and offered ghost fixes remain M5.

## Hull, roof and routes

- **M4:** replace Lengthen/Widen with the active hull mask and shaped growth. Keep
  coordinate and rendering code ready for the mask; validate shrinking against occupants
  and access.
- Roof items are a separate layer over hull tiles. They persist across travel, cast shadows
  and affect simulation only through normal stats/fields; do not special-case them in the
  network solver.
- **M5:** routes are stored as logical endpoints (port + anchor) plus an optional waypoint;
  the path is derived while avoiding solids and preferring empty floor/wall space. The
  network solver receives the logical connections. Removing conduit parts is a content plus
  topology-input change; do not leave a hidden fixture.
- Validate routes after every layout change: invalidate/repair an endpoint that disappears
  and explain it rather than leaving a permanent broken network.
- Rooms derive by flood fill across the wall/edge graph; doors connect regions, walls and
  hull edges bound them. Room names and conditions derive from contained objects. Do not
  persist a separate room-placement grid.

## Rendering

Keep the explicit layer order: shadow → wheels/chassis → floors → parts → walls → roof →
props/occupants → lighting/emissive → overlays/UI. Roof and hull masks plug into that order.
Avoid per-frame canvases, gradients or unbounded arrays in hot loops; cache static sprites
and recompute only on layout/appearance changes.

Use tokens and shared components, not a second art system per screen: the Workshop uses
`.surface-paper` and `ui-kit.tsx`; the HUD uses `.surface-ink`; drawn icons are inline SVG or
canvas. The palette/type/spacing rules are in [visual-language.md](visual-language.md).
Keep static shell layers in `layerCache`; the night light list stays at the parked-home set
(15 in cutaway, 12 with the roof closed) inside the 64-light cap, with DPR-2 `poolScale`
0.72.

## Persistence and load behavior

Add fields explicitly to `sim/persistence.ts` and safe defaults to `applySave()`, then bump
the save version in `saveTransfer.ts` and `save()`. Do not rely on JSON shape accidents.

Current format is **v16**: the project (ghosts, armed, paused) and the `explored` minimap
map. The storage keys and export envelope are unchanged. Pre-v16 saves are backed up and
replaced with a fresh starter; there is no migration. See [saves.md](../saves.md) for the
authoritative field list.

Things that still need saved form when they become real:

- roof items, materials and the active hull mask (M4);
- route endpoints/waypoints (M5; derived paths recompute);
- room names if they become user-authored (derived conditions recompute);
- further counters needed to keep one-shot completion guards honest.

Derived layout, nav caches, network topology, animation state, selection, preview state,
undo history, hand, overlay, Run and build ceremony stay transient and rebuild on load. A
damaged save must degrade safely rather than trap an occupant or crash.

## Tests and verification

No unit-test framework: use `npx tsc --noEmit`, `npm run build`, harness check/smoke and
`run --scenario`; see [testing.md](../testing.md) and [test-scenarios.md](../test-scenarios.md).
Add scenarios rather than relying on screenshots alone. For each milestone cover:

- **scale:** reference lineup/captures; driver = town adult = H; house, tree and vehicle
  ratios;
- **tiles:** starter/envelope, footprint validation, edge door/window access, driver/cat
  paths, save round-trip;
- **hands:** place/move/rotate/remove for part, wall and prop; undo/redo; failed action
  leaves no history; no mode flags;
- **project:** unaffordable ghost, Build, autopilot gather, reload, offline finish, no
  double completion, town order sharing the project, buy-missing ordering/rollback;
- **regressions:** depth, overhang/growth remap, refusal copy, minimap fog, full-hold
  recovery, project shopping, icon tooltips (see [test-scenarios.md](../test-scenarios.md));
- **M4/M5:** L-shape/porch/roof item/material patchwork/shrink safety; room detection,
  doorway connectivity, routes, port-to-port paths, refusals, throttle and pins;
- **visual slice:** fixed-seed day/night captures with UI hidden, roof open/closed, working
  and starved machines;
- **regression:** existing scenarios, check/smoke and a 1280×720 DPR2 performance sample.

Keep `window.__APP_READY__`, the one-shot guards and the title-preview boundary. Do not
weaken them to make a screenshot easier.

## Likely file touch points

| Area | Likely files |
| --- | --- |
| Scale/art constants and world/town/house art | `src/game/art/palette.ts`, `src/game/art/world/`, `src/game/art/vehicle/houseArt.ts`, `moduleArt.ts` |
| Grid, footprints, edges, content validation | `src/content/registry.ts`, `src/content/types.ts`, `src/content/vehicle/` |
| Layout, movement, access, workshop operations | `src/game/engine.ts`, `src/game/sim/vehicle/layout.ts`, `workshop.ts`, `dressing.ts`, `edges.ts`, `design.ts`, `nav.ts`, `src/game/sim/avatar.ts`, `cat.ts` |
| Planning, project, Run, network input, rooms, routes | `src/game/sim/vehicle/project.ts`, `plan.ts`, `run.ts`, `workOrder.ts`, `network/`, and the new modules |
| Workshop and HUD UI | `src/components/workshop/` (`Workshop.tsx`, `types.ts`, `useDesignHistory.ts`, `ProjectCard.tsx`; `stage/` for `Workbench`, `designGesture`, `benchDraw`, `benchGeometry`, `benchTheme`, `networkOverlay`; `panels/` for `Catalogue`, `Inspector`, `HomeInspector`, `NetworkPanel`, `RunPanel`, `SpecSheet`, `StatRow`), `src/components/hud/`, shared UI components |
| Save/load | `src/game/sim/persistence.ts`, `src/game/saveTransfer.ts` |
| Tests and visual references | `test/`, `docs/home-rework/reference/` |

This map is indicative; follow the actual code structure and style. One integration owner
should review changes touching shared grid/scale state.

## Agent workflow

1. Read [decisions.md](decisions.md), the relevant topic doc and the relevant
   [roadmap.md](roadmap.md) section before changing anything.
2. Work one gate/milestone at a time. G0 is approved; M0–M3 are implemented; two review
   passes' findings are fixed; re-review is the next gate; M4–M7 wait for it.
3. Do not bundle M4–M7 into the vertical-slice goal.
4. Keep docs authoritative: if a decision changes, edit [decisions.md](decisions.md) and the
   affected docs first. Update [architecture.md](../architecture.md),
   [gameplay.md](../gameplay.md), [testing.md](../testing.md), [saves.md](../saves.md) and
   [conventions.md](../conventions.md) as behavior lands.
5. Keep one integrator for shared scale/grid/project state when agents work in parallel.
6. Finish only after the milestone's tests, save round-trip, build, harness smoke and visual
   evidence (where relevant) pass. A better-looking screenshot is not a substitute for a
   project rule, a path or a save round-trip.
