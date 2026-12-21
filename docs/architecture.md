# Architecture

> **Current state vs. planned rework.** This file describes the code as it exists today,
> including the implemented M0 scale foundation (the person-scale world, the 6×4 starter
> growing to a 14×10 envelope, explicit footprints, and hull-edge doors and windows), M1
> (the paper Workshop, warm-ink HUD, drawn icon/token system, the final shell and roof, and
> the rebalanced night), M2 (the one-hand, mode-free Workshop with session undo and
> free prop positions), and M3 (one saved build project, ghost planning, Build/crew
> builds, offline completion and the side-effect-free Run diagnostic, plus the second
> playtest pass's fixes: the charted minimap fog and right-click waypoint, home-over-world
> depth, hull-following edge parts with edge-only refusal wording, full-hold trade recovery
> and default auto-sell, buy-missing for every project item, and icon tooltips). The
> remaining home rework (M4–M7: hull shapes, rooms/routes, living home, one language
> everywhere) is planned in [home-rework/README.md](home-rework/README.md). Where they
> differ, this file is the current behavior, not the target.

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

M6 progression adds **fabrication** and a **dressing** layer. `craftPart` in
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

## File map

Root files: `index.html`, `package.json`, `tsconfig.json`, `vite.config.ts`,
`webgame.config.json`, plus `AGENTS.md`, `README.md`, and `docs/`.

```
src/
  main.tsx                  React root
  App.tsx                   owns the live Game, title state, open modal; composes screens
  index.css                 Tailwind import, keyframes + M1 tokens/surfaces/.ui-* utilities
  app/                      session plumbing
    bootGame.ts               load/migrate save or create a preview world; debug seed pin
    useGameLoop.ts            rAF loop, canvas resize, __APP_READY__ hook
    useSessionKeeper.ts       200 ms UI tick, autosave, visibility/offline handling
    useHotkeys.ts             menu keys + movement/action forwarding
    debugHooks.ts             ?debug=1 probes: frame pacing, sprite cache, lighting layers, chunk bakes, sky state, M1 workbench/layer probes, M2 workshop state/point probes, M3 project/edge/explore probes
    exploreDebug.ts           debug-only minimap-fog probes: exploreProbe, minimapProbe, exploreRevealAt
  content/                  ALL game data; plain typed lists (see content/MODDING.md)
    types.ts                  content interfaces
    registry.ts               lookup tables, validation, registerContent()
    queries.ts                queries: biome matching, prices, cost expansion
    world/                    world-facing data
      resources.ts            carryable/tradeable resources
      grounds.ts              ground types
      biomes.ts               biomes, bands, climate/patch rules, tags
      nodes.ts                harvestable world objects
      mobs.ts                 critters
      landmarks.ts            points of interest and rewards
    vehicle/                  vehicle data
      edges.ts                boundary edge items: interior walls/partitions/doorways/railings
                              and hull-mounted doors/windows
      locomotion.ts           wheels/legs/fins per-ground speed
      frames.ts               chassis floors
      parts/                  vehicle modules, one file per category
                              (cargo, comfort, defense, harvest, power, processing, weapons)
    family/                   persistent family data
      residents.ts            Homeport's hand-written people + procedural name/line vocab
      legacy.ts               Legacy upgrades, inheritance, cosmetics, retire requirement
      milestones.ts           achievement definitions
      visitors.ts             visitor events
      flavor.ts               scrapbook/postcard/letter text
    index.ts                  barrel re-export
    MODDING.md                content recipes
  game/
    engine.ts                 Game class: run state, update order, thin delegators
    core/                     shared types, constants, math, formatting
      constants.ts              SAVE_KEY, DAY, CELL, zeroRes, nominalSpeed
      types.ts                  simulation types (Mob, Town, Settings, …)
      math.ts                   angle helpers
      format.ts                 number formatting
    sim/                      behaviour modules, grouped by capability
      vehicle/                  driving, navigation, planning, parking, input and workshop
        driving.ts              engine power, throttle, autopilot, stuck recovery
        navigation.ts           pathing, reachability, trade runs
        project.ts              the one build project: ghosts, derived costs, arm/build/pause, one-shot completion
        plan.ts                 active-gated project needs, collection limits, sell-floor protection, hold sellability and blocked-trade status
        run.ts                  side-effect-free Run diagnostic over a silent clone + real network solve
        rest.ts                 timed parking, waypoint arrival stops, park countdowns
        input.ts                keys, clicks, waypoints, zoom
        layout.ts               footprints, rotations, coverage/occupancy, hull-contact art overhang and growth anchors, walk/reachability and edge blocking
        edges.ts                boundary edge placement/removal and access checks
        nav.ts                  derived fine navigation grid, cached A*, circle collision/sliding
        stations.ts             station spots derived from part content + driver goal shape
        network/                machine-network package
          topology.ts           pure machine-port topology (auto-coupling, components, buffers)
          partState.ts          shared demand/status/processor helpers and constants
          power.ts              power supply and priority allocation
          fuel.ts               fuel summary and part statuses
          heat.ts               heat allocation and part statuses
          flourish.ts           one-shot completion celebration
          solve.ts              per-tick orchestration
          index.ts              topology barrel for the historical './network' import
        machines.ts             public machine-network facade (solve + helpers)
        workshop.ts             place/move/rotate/unfit/salvage parts, craft-to-locker, edge checks/refusals, growth remap, relocation
        design.ts               M2 design command layer: DesignAction union, site-readable
                                refusals, side-effect-free previews, undo snapshots
        dressing.ts             stat-free free-position dressing layer (tile-local x/y,
                                snapping/spacing, placement/repairs, growth shift)
        workOrder.ts            town work orders + project shopping: quote/buy-and-fit modules; buy-and-build the next frame/loco/expand/alcove item; buy refusals
      explored.ts               charted minimap cells: 4-tile cells, 28-tile reveal, 32k/28k cap, defensive load
      cat.ts                    the deck cat agent: walking, jumps, perch scoring, rest modes
      inhabitants.ts            occasional journal lines drawn from real driver/cat state
      residents/                settlement life, split by capability
        roster.ts               town rosters, spawning and resident creation
        routines.ts             daily schedules, errands and trait reactions
        movement.ts             walking, routing, loot and flee movement
        cats.ts                 town cats and startle behaviour
        movers.ts               ride offers, goals, pickup and drop-off
        interactions.ts         visit, honk, watch-fire and town-kill events
        update.ts               per-tick resident state machine and spoils
        memory.ts               day phase, town memory and bonds
        constants.ts            speeds, ranges, role patterns and activity lines
        index.ts                public resident API
      avatar.ts                 driver agent: collision walking, A* errands, stations, helm, door enter/exit
      harvest.ts                hitting nodes, pickups, processing
      weapons.ts                firing, damage, explosions
      critters.ts               mob spawning and AI
      towns.ts                  docking, prices, stock, blueprints, rumours, best-known intel, reputation
      exploration.ts            landmark visits and buffs
      effects.ts                particles, popups, camera shake
      persistence.ts            save/applySave (v16; writes/parses the explored map)
      offline.ts                the single away-time credit path
    render/                   per-frame drawing
      worldRender.ts            world, nodes, towns, residents, effects; house drawn after world bodies, outside player sorted against it
      vehicleRender.ts          the house and parts; hull-contact art overhang for exterior parts
      lighting.ts               reusable lightmap/beam canvases and budget rules
      shadows.ts                sun/moon ground shadow pass (masks + simple footprints)
      headlights.ts             corner emitters, cone masks, occluder wedges, beam composite
      minimap.ts                charted-only minimap bitmap: terrain where explored, deep ink elsewhere
    art/                      procedural drawings, no assets
      primitives.ts             low-level shapes
      palette.ts                scale calibration, material tokens, visual sky model
      spriteCache.ts            bounded LRU code-drawn sprites and silhouette masks
      world/                    nodeArt.ts, nodeBodies.ts (shared cached bodies/masks), landmarkArt.ts, mobArt.ts, townArt.ts, residentArt.ts, catArt.ts
      vehicle/                  shellArt.ts (shell, roof, trim, openings, roof anchors), layerCache.ts (static shell layers), houseArt.ts, locoArt.ts, frameArt.ts (continuous deck/cutaway walls), turretArt.ts, avatarArt.ts, moduleArt.ts (footprint multi-cell/shell part art)
      ui/                       partIcon.ts, postcardArt.ts
      parts/<category>.ts       per-part artwork, keyed by part id (cargo, comfort, core,
                                defense, harvest, power, processing, weapons) + types.ts
    world/                    procedural world
      world.ts                  World: chunks, terrain, tiered towns, country roads, landmarks, spawning and settlement clearings
      settlement/               deterministic layouts: types, style, paths and tier templates behind an index barrel
      noise.ts                  seeded hash/noise helpers
      textures.ts               ground texture painting
    family/                   persistent family systems
      meta.ts                   meta singleton, save/load/normalize, perks
      bonuses.ts                derived permanent multipliers and rewards
      scrapbook.ts              discovery book + rewards
      milestones.ts             stat values and achievement checks
      retirement.ts             retire, fold, inheritance, new-run perks
      familyTick.ts             once-a-second family bookkeeping
      visitors.ts               spawn/resolve visitor events
      coffee.ts                 morning coffee gift
      toasts.ts                 toast queue
      util.ts                   family helpers
      index.ts                  barrel
    vehicleStats.ts           grid placement synergies → derived Stats
    saveTransfer.ts           export/import + run-save version bump (optional default steps)
    sfx.ts                    WebAudio blips
  components/               React UI (Tailwind classes, no CSS modules)
    common/                   ui-kit.tsx (M1 primitives), icons.tsx (drawn family; SVG <title>
                              tooltips from title/tooltip), resourceIcons.tsx (26 resources +
                              coin, always titled), cost.tsx (CostChip), ui.tsx (legacy kit
                              for M7 screens), PartInfo.tsx (part traits)
    hud/                      HUD.tsx, Minimap.tsx (charted-only terrain + known markers;
                              left/right-click waypoint), Toggle.tsx, VehiclePanel.tsx
                              (blocked-hold status/notice, Forage/Wander; warm-ink
                              `.surface-ink`, data-hud hooks)
    workshop/                 M2/M3 shell: Workshop.tsx, Workbench.tsx (pointer target,
                              hand/project-ghost rendering, buildFx ceremony, ghost/reason
                              feedback), types.ts (WorkshopState/controller),
                              useDesignHistory.ts (session undo), Catalogue.tsx (locker/
                              buildable/all/wishlist with Structure+Decor and project
                              ghosts), Inspector.tsx, HomeInspector.tsx (frame/loco/growth
                              project items), ProjectCard.tsx (shared Workshop/Supplies/
                              HUD), RunPanel.tsx, WorkOrder.tsx, PinCard.tsx,
                              NetworkPanel.tsx, SpecSheet.tsx, StatRow.tsx,
                              networkOverlay.ts, util.ts (full-window `.surface-paper`
                              stage; auto-fit benchScale including growth ghosts)
    town/                     TownPanel.tsx (modal shell + tabs), TownBlueprints.tsx,
                              TownMarket.tsx, TownJournal.tsx, Stores.tsx (Supplies/project)
    family/                   FamilyPanel.tsx, FamilyShelf.tsx, FamilyUpgrades.tsx,
                              HouseStyle.tsx, InheritancePick.tsx, Memories.tsx,
                              RunSummary.tsx, Toasts.tsx, VisitorCard.tsx
    settings/                 Settings.tsx, SaveTransfer.tsx, ResetSave.tsx
    screens/                  TitleScreen.tsx, OfflineReport.tsx
  utils/cn.ts               className merge helper
test/                       browser scenarios; see docs/testing.md
  m0-grid.mjs               M0 acceptance: 6×4 starter, 14×10 envelope, footprints, hull
                            edges, last-door guard, frame support, v16 round-trip, door exit
  m0-scale.mjs              M0 acceptance: SCALE contract, measured houses/watch/trees,
                            6×4 and 14×10 captures
  m1-visual.mjs             M1 acceptance: tokens/icons, day/night closed+open home captures,
                            night home fill/calm lamps, HUD ink surface/hooks, paper Workshop,
                            auto-fit camera 6×4→14×10, stats/Details/Project, interactions
  m2-hand.mjs               M2 acceptance: one-hand shell (no modes/tabs), hand grammar with
                            undo/redo and history-neutral refusals, structure runs, free
                            decor + v16 round-trip, catalogue/Wishlist, home inspector
  m3-project.mjs            M3 acceptance: project ghosts + shared card, offline/reload build,
                            Build clears undo, Run diagnostic, buy missing here, expansion
  m3-review.mjs             first review regression: hover stability, panel density, draw order,
                            roof gating, outside-rim edge clicks
  vehicle-depth.mjs         second playtest: home drawn over a tall tree canopy and a town house
  edge-parts.mjs            second playtest: hull-contact overhang, growth wall-follow (parts +
                            ghosts + alcove), edge-only refusal wording
  minimap-fog.mjs           second playtest: charted-only minimap, fog pixels, known markers,
                            right-click waypoint, reveal/travel, v16 round-trip, corrupt load, cap
  trade-full.mjs            second playtest: default auto-sell, full-hold blocked status/notice,
                            UI wake, trade-run recovery, arrival no-bounce, lock/project/trade-off
  project-shopping.mjs      second playtest: Buy missing here for growth/frame/loco, ordering,
                            Build here, refusals in the card, atomic rollback, card tooltips,
                            D7 non-undoability after a successful buy (undo/prosperity-pump regression)
  icon-tooltips.mjs         second playtest: icon <title> convention across the Project/Workshop
                            and the rest of the UI
  firsts.mjs                first-postcard toast
  planner.mjs               project card in Workshop/HUD/Supplies, collection limits
  park.mjs                  manual waypoint and park/resume
  settlements.mjs           residents, moving day, town growth and tiers
  settlement-save.mjs       v16 settlement round-trip; pre-v16 (v12) save backed up, fresh starter
  settlements-visual.mjs    settlement visual captures
  workorder.mjs             docked work orders: stale fit, Add to project, Buy missing here
  palette.mjs               command palette
  locker.mjs                locker, finished parts and save round-trip
  journal.mjs               journal filters/sort/group/pin-hide, intel and panel prefs (v16)
  home.mjs                  6×4 starter, site kinds, alcove/expansion via the project
  home-life.mjs             cutaway driver vignettes
  home-physics.mjs          footprints, walls/door, driver path, cat perch/jump, v16 save
  inhabitants.mjs           M4 driver collision/helm/door, cat walk+jump/perch loss, narrative
  factory-network.mjs       M5 auto-coupling/conduits, power priority, heat/fuel chains, offline, v16 save
  factory-progression.mjs   M6 crafting/fallbacks, refined growth, free-position dressing, Workshop UI, v16 save
  parts.mjs                 workshop catalogue search and site-aware fitting
  world-life.mjs            town variety, celebration/reputation and journey strip (v16)
  world-health.mjs          terrain/town/road/errand/mover regressions
  visual-baselines.mjs      fixed-seed day/town/close/sunset/night captures + pacing/cache budgets
  visual-lighting.mjs       pre-rework lighting/night regression: mood luma, light counters, DPR2 pacing
  visual-shadows.mjs        pre-rework shadows regression: sunset shadow length, vehicle/town depth, headlights
```

Generated or local-only: `dist/` (single-file build), `.artifacts/` (browser runs),
`node_modules/`. All are gitignored.

Deliberate shapes, not cleanup targets without a concrete reason: `engine.ts` owns the
`Game` state and its thin delegators; `world.ts` is one cohesive procedural generator;
`townArt.ts` is one drawing routine; and `family/` stays flat as one persistent domain
(11 files, just over the usual directory budget). Splitting these further would scatter
shared state or create cycles.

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
