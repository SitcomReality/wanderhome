# Architecture

> **Current behavior: the M0–M3 home-rework slice (save v16).** M4–M7 (hull shapes,
> rooms/routes, living home, one language everywhere) are planned in
> [home-rework/README.md](home-rework/README.md); where they differ, this file is behavior,
> not target. Past milestone detail and review history are in
> [home-rework/history.md](home-rework/history.md). For file locations, use
> [file-map.md](file-map.md).

Wanderhome is a React shell around a mutable simulation. `Game` owns all run state; focused
modules mutate it once per tick; React reads it and draws HUD/modals over a single Canvas 2D
world. All game data lives in typed lists under `src/content/`.

## The two state layers

| Layer | Owner | Lifetime | Storage |
| --- | --- | --- | --- |
| **Run** | one `Game` instance | one house, until retirement or abandonment | `wanderhaus-save-v1` |
| **Family** | the `meta` singleton in `game/family/meta.ts` | forever, across generations | `wanderhaus-meta-v1` |

The run holds the seed, vehicle, grid, cargo, coins, locker and part provenance, towns, town prosperity/memory/reputation, the journey log, the explored minimap map, panel preferences, resident bonds, passengers, and run stats. The family holds
generation, Legacy Sparks, perks, Scrapbook, postcards, milestones, cosmetics, and lifetime
totals. Retiring folds the run into the family and creates a new `Game`; the family survives.

## Runtime lifecycle

```
main.tsx
  └ App.tsx
      ├ bootGame()             load + migrate the run save, or build a fresh preview world
      ├ TitleScreen            preview renders; legacyOn = false; nothing is written
      ├ start / continue ────► game.beginPlay()    legacyOn = true; offline clock resets
      ├ useGameLoop()          rAF: game.update(dt) → game.render(ctx)
      └ useSessionKeeper()     200 ms HUD tick, 10 s autosave, tab-away offline credit
```

- `bootGame()` is memoised so React StrictMode's double-invoked initialiser cannot build two
  games (and credit offline time twice).
- `beginPlay()` is the switch between preview and real play.
- `useSessionKeeper` saves on hide/unload and routes tab-away time through
  `applyOfflineProgress`.
- Hotkeys and canvas clicks are forwarded to `Game` methods; React never runs simulation.
- `useGameLoop` sets `window.__APP_READY__` after the first rendered frame. The browser
  harness and screenshots depend on it.

## Tick order

`Game.update(dt)` clamps `dt` to 0.1 s, advances `game.time`, then runs:

1. once-per-second upkeep: expire buffs, relax town saturation
2. 10 s income-rate sampling
3. refresh nearby-town and nearby-node caches
4. `Driving` → `Explored` → `Avatar` → `Harvest` → `Weapons` → `Critters` → town watch →
   projectiles → residents → pickups → processing → `Exploration` → docking → effects → camera
5. `legacyTick` (only when `legacyOn`): biome discovery, lifetime records, crew, milestones,
   visitors

`useGameLoop` then calls `Game.render()`, which draws the world, the house, and effects;
`Minimap.tsx` maintains and paints the minimap separately. React UI updates on the 200 ms
session tick, not per frame. The world render does terrain → town ground and low
town furniture → cached soft cloud shadows when `settings.clouds` is on (DPR 2 drops the
cloud stamps as a §8.2 fallback) → cast-shadow pass from the visual `skyState` (cached
tree/house silhouettes plus simple footprints, anchored at their bases) → one Y-sorted
world-body pass over nodes, town props, landmarks, residents, cats and ground mobs → the
house → pickups and effects. The house is drawn after the world-body pass, so trees,
rocks, webs, debris, town buildings, residents and ground critters can never draw over the
roof (Y-sorting them above it read as objects sliding over the vehicle, not as depth); its
own parts still sort locally. The outside player is not in the world-body pass: they sort
against the house by base Y (drawn before it when north of it, after it when south), and
the occluder fade (tall canopies/houses covering >50% of the focal rect) now only targets
that outside player. The vehicle draws the underbody/wheels, a continuous deck,
footprint-aware parts, driver/cat and edge items in one internal depth order, then a
closed exterior shell/roof.
Parts sort by the footprint's top (north) edge, characters by their base Y, and edge items
by their boundary Y, so a character on/inside a footprint (the helm in the cockpit, the cat
on the bunk) reads above it while a character one row north stays behind; `roofMode` and
parked/moving/zoom state choose the closed caravan or cutaway reading. M1 moved the
shell and roof into `art/vehicle/shellArt.ts`: thick cutaway walls/recessed floor, bumpers,
headlamps/tail lamps/hitch, the pitched shingled roof (ridge, gables, eaves, chimney smoke,
skylight, roof garden/luggage/vent, gable windows) and porch/dormer roof-edge openings.
Static shell layers (roof body, walls, deck, underbody, resting wheels, trim metalwork and a
combined parked cutaway shell) are cached in `art/vehicle/layerCache.ts`; the Workshop and
world share `drawVehicleLocal`, and part icons share `drawPart` with the world. Vehicle fitting is
physical: `grid` stores a part only at its anchor, `gridRot` its quarter-turn, and
footprints/coverage/occupancy/walkability are derived in `sim/vehicle/layout.ts` (every
module declares an explicit object-derived footprint; the padded grid is 14×10 with stride
`y * GRID_MAX_W + x` and a fresh run is 6×4). Boundary items live in `edgeLayer` as
`{ id, cell, side }` placements: interior walls/partitions/doorways/railings mount interior
boundaries (canonical west cell + `'e'`, north cell + `'s'`), while doors and windows are
hull-edge items on the rim and are not floor modules. Doors are the only access point —
`checkAccess` requires a walkable door cell connected to the helm, the last-door guard lives
in `removeEdge`, `doorGate` exits through the door's actual side, and the auto-enter radius
is hull-relative — and edge windows feed the window seat, cat sunspot and inhabitant
narrative. Placement validates that the driver, helm and at least one door stay connected, returns
conflicting saved footprints to the locker on load, and relocates a driver whose cell
becomes solid. The driver and cat are stateful agents: `layoutRev` invalidates the fine
`nav.ts` grid and driver A* paths; the driver walks to content-defined stations
(`sim/vehicle/stations.ts`, which also synthesizes stations for hull-edge doors/windows) and
to the helm whenever the house is steering, and enters/exits
only through the door. The cat (`sim/cat.ts`, identity from `meta.cat`) uses the coarse deck
graph plus jump arcs onto scored perches; its transient position/state is not saved. A
blocked driver route sets `lastPlaceError` (shown in the Workshop) and logs a readable line;
`sim/inhabitants.ts` occasionally narrates real driver/cat state.

Exterior (`site: 'exterior'`, or the `tags: ['edge']` shorthand) parts overhang only the hull
walls their footprint actually touches (`layout.hullContact`/`edgeArtOverhang`, shared by
`render/vehicleRender.ts` and `edgeArtProbe()`); a part on a mid-wall edge juts along that
wall, a corner part on both. A
hull growth remaps exterior parts with the moving wall — `layout.anchorAfterExpansion` is
applied to real fitted parts by `workshop.remapModulesForExpansion` and to project ghosts by
`project.shiftProjectForExpansion`, keeping rotation and provenance and leaving the new
column/row empty. Site refusals are message-quality helpers on top of the boolean
`validSiteFor`: `layout.siteShapeRefusal` (off-deck, hang-off, edge-only) and
`workshop.siteRefusal` (plus occupancy); `design.ts`, `workshop.ts` and `project.ts` use
them so hovering an interior cell with an edge part/ghost says `<Part> must be placed on
the hull edge.` while an occupied edge site keeps `There is no room for that footprint
there.`.

The minimap is charted-only. `sim/explored.ts` keeps one `Set` of packed integer keys for
revealed 4-tile cells (28-tile reveal radius, re-evaluated every 4 tiles moved, capped at
32,000 cells and pruned to the 28,000 nearest the house when it overflows); `exploreRev`
tells the minimap bitmap to repaint and a loaded set is authoritative (no re-reveal on
reload). `render/minimap.ts` paints only charted cells as terrain and fills the rest with
deep warm ink and a rim; `Minimap.tsx` draws known places over the fog (journal-known or
visited towns, visited sights, home) and always draws the vehicle and the
waypoint/trade-run marker. Left-click and right-click share one waypoint handler
(right-click prevents the browser menu), and clicks over unexplored ink still set a
waypoint. `Game.isExplored()` is the query, `explored` is saved in v16 with a defensive
`parseExplored()` load and an `ensureLoaded()` fallback around the house.

Machine parts carry optional `ports` (power/heat/fuel, in/out/bidir, on a footprint side),
`buffers` (stored fuel/heat), active `powerDraw`/`heatDemand`/`heatOutput` and a standalone
efficiency. `sim/vehicle/network/topology.ts` builds the pure per-medium topology (auto-coupling of
compatible facing ports across cell boundaries, and wire/pipe/duct conduits) and is cached in
`Stats.network`; the `sim/vehicle/network/` package runs the per-tick solve through
`sim/vehicle/machines.ts` and fills the transient
`Game.network` summary: per-component supply/demand, throttling, bottlenecks, storage and
per-part status/factors. Power keeps a helm reserve first, then allocates shields, weapons,
tools, processors and comfort in priority order, returning surplus to traction; heat and
fuel throttle proportionally. Fuel buffers live in `Game.mediaBuffers` and persist in the
run save (v16); topology and throttle state re-derive on load. Stored fuel can be built by a
connected distiller, held by a tank, and burned by a connected combustion engine; an
unconnected network-aware consumer keeps working at its standalone baseline. A once-only
completion flourish is guarded by `Game.networkSeen` (persisted) and never runs on the title
preview. The old `hot`/`cold`/`noisy` adjacency tags are now also spatial fields with distance
decay in `computeStats` (adjacent anchors still weigh 1, so the familiar Workshop notes and
values remain the baseline while a distant boiler or saw is felt more softly).

Fabrication and dressing (the pre-rework crafting workstream) add `craftPart` in
`sim/vehicle/workshop.ts` consumes a content `recipe` (default: the part's normal cost) into
the locker when the blueprint is known, or an always-available `fallbackRecipe` for critical
machines when the blueprint is missing; it never teaches a blueprint and never fits the part.
Growth is anchored to the 6×4 starter: `expandCost`/`alcoveCost` in `content/queries.ts`
rebase the curve to the starter's 24 tiles (the first expansion from 6×4 costs the old
first-expansion price, and 14×10 costs about what the old 7×5 maximum did) and add refined
rope/gears/glass to later tiles. Each frame declares a tile `support` cap
(`frameSupport`/`canExpand`); growth and `buildFrame` refuse with a readable
`lastPlaceError` when the frame cannot carry the next tiles, and frame `wpc` weights are
scaled so the larger starter's weight/speed stays near the old feel. An alcove adds a
rear-hull window edge rather than a floor window, and rear-hull door/window edges move to
the new hull when the deck grows. `Workshop.expand`/`expandAlcove` set a short
transient `expandFxT` staging effect (bolts, plating, dust) and shift the dressing layer with
the rest of the deck. `Game.dressing` is an independent list of free-position props
(`{ id, cell, x, y }`: the owning tile plus the offset from the tile centre in CELL units,
clamped to ±0.40 and gently snapped) with no effect on stats, occupancy or pathing; it is
saved (v16), validated/clamped/deduped on load, rendered in the vehicle's local depth order
(so the house draws over them as part of the house), and placed/moved/removed with the
Workshop's one hand. M2 also added the design command layer:
`sim/vehicle/design.ts` wraps every player-editable operation in a `DesignAction` with
site-readable refusals (`applyDesignAction`) and a side-effect-free preview
(`previewDesignAction`, a silent clone of the game used for ghosts, receipts and
site-reason chips). `components/workshop/useDesignHistory.ts` keeps the session-only
undo/redo stack of design snapshots (materials, locker, frame/locomotion, growth and
project ghost items; armed/paused are preserved, and Build/Cancel/each crew build clear the
stack; it is never saved). M3 adds the one saved project and its build step:
`sim/vehicle/project.ts` owns `game.project` (ordered ghosts, armed, paused, derived
costs), ghost edits, arm/pause/resume/cancel, and `updateProject` (run from `Game.update`
and `applyOfflineProgress`) which builds affordable items through the real Workshop
primitives. `sim/vehicle/run.ts` is the side-effect-free Run diagnostic over a silent clone.
The vehicle also has a small visual-only lean into turns and a frame-dependent suspension
wobble; it never changes handling.

Lighting is driven by the visual `skyState`: a flat ambient `multiply` fill
(skipped near noon when there are no lights), additive cached glow pools from a bounded
light list, additive dual headlight cones built on the reusable beam mask and cut by
solid occluders while driving in low light, and an emissive pass for lamp/lantern/node
cores, headlight lenses, town window panes and vehicle windows; cutaway views get their
own warm interior pools. M1 calmed the lamps (126 px reach, 0.33 rad half-angle, softer
falloff/strength; emitters at the bumper lamps), widened the home `cabin` halo, and put
warm window/door cores on the shell's roof-edge openings while the roof is closed (hull
edges while open). A post-lighting pass adds a soft roof wash, skylight/front-gable cores
and world-space chimney smoke while the roof is closed; `roofClosedAmount()` shares the
world roof fade state with the lighting pass. DPR 2 falls back to shorter beams, smaller
light pools (`poolScale` 0.72), fewer shadow casters, and drops the ground cloud stamps.
Gameplay `daylight()`/`dayPhase()` are intentionally untouched.

## Where things live

The annotated source tree (and the deliberate exceptions to splitting) is in
[file-map.md](file-map.md). In brief:

- `src/game/` — simulation: `engine.ts` owns `Game`; systems in `sim/`, drawing in
  `render/` and `art/`, worldgen in `world/`, persistent meta in `family/`.
- `src/content/` — all game data as typed lists; add content here, not in the engine.
- `src/components/` — React UI (M1 paper/ink primitives in `common/`; legacy `ui.tsx`
  still serves the M7 screens). `src/app/` — boot, game loop, session keeper, hotkeys.
- `test/` — browser scenarios; per-scenario coverage is in
  [test-scenarios.md](test-scenarios.md).

## Data flow

1. **Content** lists are imported once; `content/registry.ts` rebuilds lookup tables
   (`RES_INFO`, `BIOME`, `MOD`, …) and validates cross-references with console warnings.
2. **Construction**: `new Game(seed[, save])` builds a `World`, applies a save or the starter
   grid, computes derived `Stats`, and syncs the Scrapbook.
3. **Simulation**: `Game.update()` calls systems that mutate `Game`. UI and other systems call
   the thin delegators on `Game` (`game.sell()`, `game.placeModule()`, `game.render()`).
4. **UI**: `App` owns the live `Game`; panels receive `game` plus the 200 ms `tick` and call
   `game.*` from event handlers.
5. **Persistence**: `game.save()` writes the run and calls `saveMeta()`; `bootGame()` restores
   both. See [saves.md](saves.md).

## Invariants

- **Content ids are save data for the current save.** Saved grids, locker contents,
  locomotion/frame ids, pins, rumours, journey entries and known blueprints reference content
  ids. Old save versions are not a compatibility target; if you rename or remove an id and
  choose to keep a current save, map that save's ids in `applySave()`.
- **The deck is a padded 14×10 grid; doors and windows are hull-edge items.** The grid
  keeps stride `y * GRID_MAX_W + x` and every module has an explicit footprint; edge doors
  and windows live in `edgeLayer` with hull mounts and never in `MOD`/`known`/the locker.
  A home always keeps at least one door edge.
- **The home draws over the world; only the outside player sorts against it.** World bodies
  (nodes, props, landmarks, residents, cats, ground mobs) never draw over the vehicle; the
  house's own parts keep their local order, and the outside player draws behind the house
  when north of it and in front when south. `test/vehicle-depth.mjs` samples this.
- **Exterior parts stay on the hull.** An exterior part/ghost overhangs only the hull walls
  its footprint touches, and a hull growth moves it with the wall it was on; the shared
  helpers are `layout.hullContact`/`edgeArtOverhang`/`anchorAfterExpansion`. `validSiteFor`
  stays the boolean gate; `siteShapeRefusal`/`siteRefusal` only improve the message.
- **The minimap is charted-only and never hides a known place.** `explored` (v16) is the
  only source of charted terrain; unknown towns/sights stay hidden until charted, while
  journal-known towns, visited sights, home, the vehicle and waypoint/trade-run markers draw
  over fog. Left-click and right-click share one waypoint handler, including over fog.
- **A full hold is not a dead end.** A trade run never departs unless `hasSellable()` is
  true; the blocked status/notice, the 4 s retry, the arrival settlement and the UI
  `wakeTrade` all read one classification (`plan.holdInfo`/`holdBlock`) so the HUD, driver
  and town arrival agree. Auto-return is not silently switched off.
- **One offline path.** Away time is credited only by `applyOfflineProgress`, which tracks
  `game.offlineClock` so a span cannot be credited twice. See [saves.md](saves.md).
- **Preview is inert.** Family events (discoveries, postcards, milestones, visitors) only run
  after `game.beginPlay()`. The title-screen world never records them.
- **One-shot guards.** `foldRunIntoLifetime` is guarded by `game.folded`; `doRetire` by
  `game.retired`; runs that were never played don't count (`game.played`).
- **Frame time is bounded.** `update()` clamps `dt` to 0.1 s so a background tab cannot
  teleport the simulation.
- **The build is self-contained.** No network requests, external fonts, or image assets at
  runtime; the static check and smoke test fail if they find one.
- **Derived stats are recomputed, not trusted.** `applySave()` filters invalid ids and
  recomputes `Stats`; a damaged current save must degrade, never crash.

## Where to add a feature

| Change | Start here |
| --- | --- |
| New resource/biome/node/mob/landmark/part/milestone | The matching list in `src/content/`; see `MODDING.md` |
| New content shape or weapon kind | `game/art/` or `game/sim/weapons.ts`; data alone cannot add behaviour |
| New simulation behaviour | New file in the matching capability folder under `game/sim/`, call it from `Game.update()`, add a delegator if UI needs it |
| New part statistic or placement synergy | `game/vehicleStats.ts` (and the `ModuleDef` field in `content/types.ts`) |
| New family/persistent system | New module in `game/family/`, hook `legacyTick`, extend `Meta` + `normalizeMeta` |
| New saved field | `game/sim/persistence.ts`, `saveTransfer.ts` (bump version + safe defaults; old-save migrations optional) |
| New screen or panel | `components/`, `ModalKind` in `hud/HUD.tsx`, render it in `App.tsx` |
| New visual effect/art | `game/art/` or `game/render/`; draw it, don't ship an asset |
