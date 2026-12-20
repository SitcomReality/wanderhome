# Implementation guide

**Status:** implementation constraints. M0 (2026-12-21) and M1 (2026-12-21) are implemented
and verified: the `SCALE` contract, the 6×4 → 14×10 tile grid with frame support caps,
explicit part footprints, the hull-edge door/window model, one port per footprint side,
spawn-clearing world scale, save v13, and now the M1 visual language — tokens/icons/shared
components, the shell and roof, the night rebalance, the paper Workshop stage and the warm-ink
HUD. The later-milestone constraints below (one workshop state, project/Build/Run, hull mask,
rooms/routes) still apply to milestones that have not started; M0–M3 human review is still
ahead.
**Use:** read with the design docs. This file says how to build the rework without
recreating the old accidental systems.

## The ground rules

- The current code and [docs/architecture.md](../architecture.md) describe what exists.
  This directory describes what is being built. When a feature lands, update both.
- **No new runtime dependencies, external fonts, images, or audio.** The build stays a
  self-contained `dist/index.html`; all new art is code-drawn.
- **Idle-safe.** What an absent player would have earned/completed must still resolve. No
  hard fail, no streaks, no new attention meters.
- **One offline path.** Away time is credited only through
  `game/sim/offline.ts → applyOfflineProgress`. New systems feed the normal simulation and
  never add a parallel offline calculation.
- **The preview is side-effect-free.** Ghosts, Run, title-screen previews, and art captures
  must not trigger discoveries, postcards, milestones, visitors, rewards, or saved network
  completion state before `game.beginPlay()`.
- **One-shot guards stay.** Run folding, retirement, display completion, and project
  completion happen once, across reload/undo.
- **Saves are disposable across this rework (D15).** Do not build migration complexity for
  pre-rework formats. Bump the save version, keep the stable `wanderhaus-*` keys and export
  envelope, and verify the then-current save round-trips. Do not add content-id remap code
  just to keep an old build loading.
- **Scale is data, not a habit.** New art and content consume the `SCALE` contract in
  `src/game/art/palette.ts` and the ratios in [scale.md](scale.md). No silent one-off sizes.
- **One system.** Promote the existing goal/autopilot/protection/build logic into the
  project; do not create a parallel planner. Feed the existing network solver from routes;
  do not create a second network model. Derive rooms from walls; do not create a room
  entity with its own placement rules.

## M1 visual language and stage (landed 2026-12-21)

- **Tokens and primitives.** `src/index.css` carries the palette (`--paper`, `--paper-2`,
  `--ink`, `--ink-muted`, `--amber`, `--clay`, `--slate`, `--sage`, warm `--ink-900…600`),
  type/spacing/radius/shadow/motion tokens, `.surface-paper` and `.surface-ink` semantic
  variables and `.ui-*` utilities. `src/components/common/ui-kit.tsx` holds the shared
  primitives; `icons.tsx` the 62-name drawn icon family; `resourceIcons.tsx` all 26 resource
  glyphs + coin; `cost.tsx` the `CostChip`. Legacy `components/common/ui.tsx` is unchanged
  and still serves the screens that wait for M7. `PartInfo.tsx` now uses the new Chip/Icon/
  ResourceIcon vocabulary in both the Workshop and town blueprints.
- **Shell and roof.** `src/game/art/vehicle/shellArt.ts` owns the cutaway walls/floor,
  underbody/contact shadow, exterior trim (bumpers, headlamps, tail lamps, hitch, rear step),
  the closed pitched roof (shingles/panels, ridge, gables, eave shadow, patches), chimney
  smoke, skylight, roof garden/luggage/vent, gable windows and the roof-edge porch/dormer
  openings. `frameArt.ts` draws the rounded chassis rim and recessed deck; `locoArt.ts` the
  improved default wheels/axles; `houseArt.ts` the paint/trinket/flag on the roof bounds.
  `shellArt.roofAnchors()` is the single source for roof detail positions (used by the
  post-lighting glow/smoke pass too); `shellOpeningFrame()` is the shared roof-opening
  position for the closed-roof cores. Static layers (roof body, cutaway walls, deck,
  underbody, resting wheels, trim metalwork and one combined parked cutaway shell) are cached
  in `layerCache.ts`; smoke, lamps, hints, openings and moving wheels stay dynamic. Keep
  additions within that split so the DPR-2 night budget holds.
- **Night.** `headlights.ts`: reach 126 px, 0.33 rad half-angle, softer cone falloff
  (`pow(1-r, 1.65)·0.82`), additive strength 0.52; front emitters moved to the new bumper
  lamps (`hw+4.5, ±(hh-4.8)`). `lighting.ts`: warm `cabin` halo (`max(26, hw·1.0)+light·20`,
  `0.36+inside·0.2+parked·0.08`), no separate door/window light pools (the ground fans live in
  the post-lighting core pass), DPR-2 `poolScale` 0.72, night ambient lifted to `#2c3d64` /
  dusk `#42507f`. `worldRender.ts`: window/door cores sit on the roof-edge openings while the
  roof is closed and on hull edges when open; a post-lighting pass adds a soft roof wash,
  skylight/front-gable cores and world-space warm chimney smoke; roof glow only runs while
  the roof is closed (`roofClosedAmount`).
- **Workshop.** Full-window `.surface-paper` workspace: top bar, a compact toolbar above the
  canvas (roof Auto/Closed/Cutaway, network off/power/heat/fuel, Edge/Dress), centre home
  stage, 380 px right panel and bottom strip. `benchScale` in `components/workshop/util.ts`
  fits `gridW·CELL + alcove + 11` by `gridH·CELL + 11` world px (max 16 px/world px) and
  recomputes each frame; the workbench background (paper, spotlight, construction and
  registration marks) is cached on resize. The empty-cell grid is drawn only while a part is
  in hand, moving, or Edge/Dress is active. `ProjectCard.tsx` renders the existing `plan.ts`
  goal as the pinned, collapsible Project space (no second planner). The right panel shows
  Project → Inspector (when a part is selected/held) → Networks → Parts/Chassis/Leads.
  Persistent stats are the four `data-stat` tiles (Speed, Comfort, Cargo, Power); SpecSheet
  is rendered only when Details is open (`data-stat-details`). One bottom line
  (`data-status-line`) carries the current action/warning. Edge/Dress, tabs and the net
  overlay remain until M2. Debug probes `workbenchProbe()` and `workbenchPoint(gx, gy)` live
  in `app/debugHooks.ts`, alongside `layerDebug()`.
- **World HUD.** `hud/HUD.tsx`, `VehiclePanel.tsx`, `Minimap.tsx`, `Toggle.tsx` use
  `.surface-ink`, the shared primitives/icons/resource glyphs, and `data-hud` hooks, while
  keeping the existing layout, help box and event log. Token/icon styling only; the quiet-HUD
  redesign is M7.
- **Camera boundary.** The user chose Workshop-stage-only camera work; the world's
  parked/controlling camera is unchanged.
- **Persistence.** No save-shape change in M1: the run format remains v13, and no migration
  or content remap was added.

## The unit and coordinate model

### Tiles

`CELL` remains 9 world px, now understood as the person-sized vehicle **tile**. The starter
grid is 6×4, and the maximum design envelope is 14×10. The physical home is larger; the
tile itself does not become a half-cell mini-grid.

**Landed in M0 (2026-12-21):** `CELL = 9`; starter 6×4 (24 tiles, 8 furnished — G0's 7 plus
the claw the idle harvest loop needs) and envelope 14×10 (140 tiles) in
`src/content/registry.ts`, with the stride `y * GRID_MAX_W + x` over the padded deck; frame
`support` caps growth (timber 140, wicker 96, bone 120, iron 140, living 132, glass 112)
through `frameSupport`/`canExpand` with a readable refusal at the cap; frame weights scaled
`wpc × 0.3`; growth costs rebased to the 6×4 starter; growth remaps rear-hull door/window
edges and the alcove adds a rear-hull window.

- Footprints, stations, perches, edge keys, ports, and dressing positions are in tile units.
- One adult's collision footprint fits one tile with clearance. Keep a derived navigation
  sub-grid (the existing 3×3 fine nav is a useful start) so the driver is not locked to tile
  centres.
- `gridW`/`gridH` may remain the rectangular bounds in M0, but every bounds/coordinate test
  should go through layout helpers. M4 replaces the rectangular assumption with an active
  hull mask; new code should not add direct `x < gridW` assumptions outside the helpers.
- The M4 mask is a connected set of active tiles. Layout, occupancy, walkability, door/step
  access, roof anchors, render bounds, and save state must expose it. Removing a tile is
  validated against occupant/access safety.
- Navigation must reject moving through solid footprints and driver-blocking wall edges.
  A door edge is an opening; a window is not.

### Parts, walls, and openings

- A part's `footprint` is chosen intentionally (D2). Content validation warns if a footprint
  exceeds the allowed envelope, has out-of-range stations/perches/ports, or falls back to a
  stale 1×1 default without an explicit choice. **Landed in M0:** every one of the 79 floor
  modules carries an explicit object-derived footprint (including the 1×1s), and the
  registry warns on missing/invalid footprints, footprints over the envelope, and
  out-of-footprint stations/perches/ports.
- Doors, windows, and railings are edge items, not floor parts. A front door is an exterior
  edge and an access point; windows are wall/exterior fittings. Extend the existing edge
  definitions and driver/cat access code rather than special-casing a `door` part id in the
  Workshop. **Landed in M0:** door/window are hull-edge items (`mount: 'hull'`) with real
  ~5 px openings, weight/comfort stats, no floor tile, and no station in the module list;
  walls/partitions/doorways/railings keep interior mounts; access, the last-door guard,
  entry/exit, window light, window seat, and cat perch derive from the edge layer.
- A port is an edge connection, not a property of every tile in a multi-tile footprint.
  Audit the current “every footprint cell on every side” helper. If a large machine needs
  more than one logical port per side, make those ports explicit; do not multiply ports
  accidentally when the footprint grows. **Landed in M0:** `portTargets` defaults to one
  logical port per footprint side (n/w → (0,0), e → (w-1,0), s → (0,h-1)); an explicit
  `cell` adds more.
- Dressing becomes a position inside a tile (a continuous offset with gentle snapping, not
  four exclusive slot numbers). Keep it stat-free and non-blocking unless a specific prop is
  made functional later. **(M2, pending; the stat-free quarter-cell slots remain until
  then.)**
- The content registry remains the cross-reference validator. Add checks for tile footprint,
  edge/access references, port sides, stations, perches, and scale-related warnings.

## One workshop state, one hand

The current `Workshop.tsx` has independent state for tab, pick, selection, rotation, edge
mode, edge pick, dress mode, dress pick, network media, and placement error. They are the
source of the modes. Replace them with one explicit model:

- `hand`: nothing, a palette item (with its source/ownership), or a connection endpoint;
- `selection`: a tile/part, edge, prop, room, roof item, or connection;
- `view`: roof open/closed/auto;
- `overlay`: none/power/heat/fuel/space/comfort;
- `project`: the ordered ghost project and its Build state.

Palette category, valid targets, and inspector content are derived. Do not add another
boolean for the next feature.

All placement goes through one pure-ish **preview** operation that returns:

- validity and the reason code/message;
- cost and stat deltas;
- cells, edges, props, routes, or anchors affected;
- connection changes and access/path consequences;
- the object/operation needed to commit.

The ghost renderer, on-canvas chips, receipt strip, inspector, and toolkit all consume the
same preview. A failed preview does not write history. A successful design action commits
through one command and adds one undo entry. Components should not directly mutate grid,
edge, dressing, project, or route arrays.

Undo/redo spans the design session and all design-domain actions in D7. Completed
construction uses unfit/salvage and one-shot guards. The undo stack is not part of the save.

## Project and build

Promote the existing goal, `planNeeds`, protection, autopilot, recipes, and completion logic
into a project of ordered operations:

- a **ghost/project** is persisted as a list of desired additions with derived costs;
- an **armed build** is a committed project whose items are built as supplies become
  available;
- available materials are consumed through the normal content recipe/cost path; missing
  supplies are gathered by the existing autopilot and protected from selling;
- an owned part can be installed directly without entering the project; a completed build
  can use existing unfit/salvage rules;
- town work orders are an action on this same project, not a second transaction model;
- no new build timer, parallel countdown, or second offline calculator. If the project can
  finish while away, its supplies and completion come through the normal simulation path and
  the normal completion guards. The visual ceremony is transient and can be skipped or
  acknowledged on return.

The project is shown by the same data in the Workshop, Supplies, and HUD. Do not store three
copies or let screens disagree about what is planned.

Build and undo must not double-award a goal, double-consume materials, or resurrect a
completed project. Add explicit tests for reload, redo, and offline finish.

## Run

Run takes a snapshot of the current design (installed plus ghost additions), evaluates it
with the real network/production logic, and presents a concise diagnosis. It writes no
persistent state and triggers no rewards. The temporary evaluation can reuse the simulation
functions rather than duplicating the solver. Leaving Run discards it.

## Hull, roof, and routes

- M0 keeps rectangular bounds around the tile home (landed); M4 introduces the active hull
  mask and replaces Lengthen/Widen. Keep coordinate and rendering code ready for the mask.
- Roof items are a separate layer over hull tiles. They persist across travel, cast shadows,
  and some interact with the simulation (light, heat, comfort). Do not special-case them in
  the network solver; expose their normal effects through existing stats/fields.
- Route connections are stored as logical endpoints (port + anchor) plus an optional
  waypoint, with the path derived by a tile-path routine that avoids solid footprints and
  prefers empty floor/wall space. The network solver receives the resulting logical
  connections. Use the existing ports, buffers, priority, and throttle rules.
- Removing conduit parts (wire/pipe/duct) is a content change plus a topology-input change.
  Do not leave a hidden “fixture” part the player must still place.
- Validate routes after every layout change; if an endpoint disappears, invalidate/repair
  the connection and explain it, rather than silently producing a permanent broken network.
- Rooms are derived by flood fill across the wall/edge graph; doors connect regions, walls
  and hull edges bound them. Room names and local conditions derive from contained objects.
  Do not persist a separate room-placement grid that can disagree with walls.

## Rendering

Keep the explicit layer order: shadow → wheels/chassis → floors → parts → walls → roof →
props/occupants → lighting/emissive → overlays/UI. Roof and hull masks must plug into that
order. Avoid per-frame canvases, gradients, or unbounded arrays in hot loops; cache static
sprites and recompute only on layout/appearance changes.

The visual language uses tokens and shared components, not a second art system per screen.
The Workshop paper surface is built with CSS variables (`.surface-paper`) and the shared
`ui-kit.tsx` primitives; the world HUD uses `.surface-ink`. Drawn icons are inline SVG
(`common/icons.tsx`, `resourceIcons.tsx`) or canvas; no external files. The palette/type/
spacing rules are in [visual-language.md](visual-language.md). Keep the vehicle's static
shell layers in the `layerCache` split described above; the night light list stays at the
existing parked-home set (15 in cutaway, 12 with the roof closed) and inside the 64-light
cap (DPR-2 pools use `poolScale` 0.72).

## Persistence and load behavior

Add fields explicitly to `sim/persistence.ts` and safe defaults to `applySave()`, then bump
the save version. Do not rely on JSON shape accidents.

**Landed in M0:** the run format is **v13**. Pre-v13 saves are not migrated (D15): boot
backs up the raw save and starts a fresh starter, and bundles older than v13 are rejected
with a clear message. The v13 save round-trips the grid (stride 14), gridRot, edgeLayer
(all four sides), dressing, media buffers, networkSeen, provenance, and goal; `applySave`
validates edge sides/mounts and `repairLayout` prunes invalid edges and guarantees a door
edge.

Things that need saved form when they become real:

- tile grid dimensions/active hull, part anchors/footprints/rotation, edge items including
  openings and windows;
- free dressing positions;
- the current project, ghosts, armed state, and per-item progress/status;
- roof items, materials, and active hull mask;
- route endpoints/waypoints (derived paths can be recomputed);
- room names (derived rooms and local conditions can be recomputed);
- any counters needed to keep one-shot completion guards honest.

Derived layout, nav caches, network topology, animation state, selection, and preview state
stay transient and are rebuilt on load. A damaged save should degrade to a safe state rather
than trap an occupant or crash; this is existing behavior and must be preserved.

## Tests and verification

No unit-test framework; use `npx tsc --noEmit`, `npm run build`, harness check/smoke, and
`run --scenario` as described in [docs/testing.md](../testing.md). Add scenarios rather than
relying on screenshots alone:

- **scale:** reference lineup/captures; driver = town adult = H; house, tree, vehicle ratios;
- **tiles:** 6×4 starter, 14×10 envelope, footprint validation, edge door/window access,
  driver/cat paths, save round-trip;
- **hands:** place/move/rotate/remove for part, wall, prop; undo/redo; failed action leaves no
  history; no mode flags;
- **project:** unaffordable ghost, Build, autopilot gather, reload, offline finish, no double
  completion, town order sharing the same project;
- **hull/roof:** L-shape, porch, roof item, material patchwork, shrink safety, pathing;
- **rooms/routes:** room detection, doorway connectivity, comfort lens, port-to-port route,
  route refusal, throttle/pin, solver tests;
- **visual slice:** fixed-seed day/night captures with the UI hidden, roof open/closed,
  working/starved machines;
- **regression:** existing scenarios, check/smoke, and a performance sample at 1280×720,
  DPR 2 (target smooth 60 fps).

The harness must continue to set `window.__APP_READY__`. Do not remove the one-shot guards or
the title preview boundary to make a screenshot easier.

**Landed in M0:** `test/m0-grid.mjs` (6×4 starter, 14×10 envelope and frame support caps,
footprint audit, hull-edge door/window access and last-door guard, growth remapping, v13
save round-trip, driver exit/enter through the hull door) and `test/m0-scale.mjs`
(fixed-seed, UI-hidden captures plus in-game measurements of people/door/window/tree/house
ranges against the approved sheet). The full 24-scenario suite passes with re-run
visual-baseline/lighting/shadow checks.

**Landed in M1:** `test/m1-visual.mjs` (root token contract; day/night closed/open home
captures with roof colour-count, night home-vs-ground luminance, warm chroma, cabin/headlight
light-list checks and noon lights-off; HUD warm-ink surface, icon and `data-hud` hooks;
Workshop paper surface, full-window layout, exactly four persistent stats, on-demand
six-bar Details, Project card, quiet grid, staged placement/inspector/roof/net/edge/dress
pass; auto-fit camera at 6×4, 10×6 and 14×10 via `workbenchProbe`). Existing scenarios were
updated to the stable data hooks (`data-hud`, `data-shelf`, `data-plan`, `data-workshop-close`)
and `workbenchPoint`; visual captures live under `.artifacts/m1/evidence/`. M1 makes no save
change: the format is still v13 and the v13 round-trips in `m0-grid`, `home-physics`,
`factory-network`, `factory-progression`, `locker`, `journal` and `settlement-save` pass
unchanged.

## Likely file touch points

| Area | Likely files |
| --- | --- |
| Scale/art constants and town resident/tree/house art | `src/game/art/palette.ts`, `src/game/art/world/`, `src/game/art/vehicle/houseArt.ts`, `src/game/art/vehicle/moduleArt.ts` |
| Grid, footprints, edges, content validation | `src/content/registry.ts`, `src/content/types.ts`, `src/content/vehicle/` |
| Layout, movement, access, workshop operations | `src/game/engine.ts`, `src/game/sim/vehicle/layout.ts`, `workshop.ts`, `dressing.ts`, `nav.ts`, `src/game/sim/avatar.ts`, `cat.ts` |
| Planning, recipes, project, network input, rooms, routes | `src/game/sim/vehicle/plan.ts`, `workOrder.ts`, `network/`, and the relevant new/extended modules |
| Workshop and HUD UI | `src/components/workshop/`, `src/components/hud/`, shared UI components |
| Save/load | `src/game/sim/persistence.ts`, `src/game/saveTransfer.ts` |
| Tests and visual references | `test/`, `docs/home-rework/reference/` |

This map is indicative; follow the actual code structure and existing style. The integration
owner should review all changes touching shared grid/scale state.

## Agent workflow

1. Read [decisions.md](decisions.md), [scale.md](scale.md), and the relevant topic doc
   before changing anything.
2. Work one gate/milestone at a time. G0 was a design gate, not a coding milestone — it is
   approved (2026-12-20); M0 is implemented (2026-12-21); continue in order from M1.
3. Do not bundle M4–M7 into the vertical-slice goal.
4. Keep docs authoritative: if a decision changes, edit [decisions.md](decisions.md) and the
   affected docs first. Update [architecture.md](../architecture.md), [gameplay.md](../gameplay.md),
   [testing.md](../testing.md), and [saves.md](../saves.md) as behavior lands.
5. Keep one integrator for shared scale/grid/project state when parallel agents work.
6. Finish only after the milestone's tests, save round-trip, build, harness smoke, and visual
   evidence (where relevant) pass. A screenshot that looks better is not a substitute for a
   project rule, a path, or a save round-trip.
