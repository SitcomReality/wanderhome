# File map

Where code lives. This is the orientation map for the repo; runtime rules, invariants,
and feature entry points are in [architecture.md](architecture.md). The tree is current
as of M3 (v16 save). Start with the directory that matches the task, then open the
specific file; this map is intentionally one read rather than a substitute for source.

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
    dressing.ts               stat-free dressing prop definitions (Decor content)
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
                              (cargo, comfort, defense, harvest, network, power, processing, weapons)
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
                                defense, harvest, network, power, processing, weapons) + types.ts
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
    command/                  CommandPalette.tsx (K search across towns, parts, resources, panels)
    common/                   ui-kit.tsx (M1 primitives), icons.tsx (drawn family; SVG <title>
                              tooltips from title/tooltip), resourceIcons.tsx (26 resources +
                              coin, always titled), cost.tsx (CostChip), ui.tsx (legacy kit
                              for M7 screens), PartInfo.tsx (part traits)
    hud/                      HUD.tsx, Minimap.tsx (charted-only terrain + known markers;
                              left/right-click waypoint), Toggle.tsx, VehiclePanel.tsx
                              (blocked-hold status/notice, Forage/Wander; warm-ink
                              `.surface-ink`, data-hud hooks)
    workshop/                 one-hand Workshop UI
      Workshop.tsx              shell: WorkshopState, preview/commit, gestures, keyboard,
                                controller, receipt/status and layout
      types.ts                  WorkshopState/controller vocabulary
      useDesignHistory.ts       session undo/redo snapshots (never saved)
      ProjectCard.tsx           shared project card (Workshop/Supplies/HUD)
      PinCard.tsx, WorkOrder.tsx  shared cards (HUD/blueprints)
      stage/                    the paper drafting-table canvas and pure helpers
        Workbench.tsx           pointer tracking, RAF draw order, stage chrome
        benchDraw.ts            pure ghost/ceremony/overlay/path drawing helpers
        benchGeometry.ts        benchScale, pointerTarget, targeting (was util.ts)
        benchTheme.ts           paper/ink palette and drawing constants
        designGesture.ts        pure hand/selection/target → DesignAction rules
        networkOverlay.ts       network overlay drawing
      panels/                   right-panel views
        Catalogue.tsx           locker/buildable/all/wishlist with Structure+Decor
        Inspector.tsx, HomeInspector.tsx, NetworkPanel.tsx, RunPanel.tsx,
        SpecSheet.tsx, StatRow.tsx
    town/                     TownPanel.tsx (modal shell + tabs), TownBlueprints.tsx,
                              TownMarket.tsx, TownJournal.tsx, Stores.tsx (Supplies/project)
    family/                   FamilyPanel.tsx, FamilyShelf.tsx, FamilyUpgrades.tsx,
                              HouseStyle.tsx, InheritancePick.tsx, Memories.tsx,
                              RunSummary.tsx, Toasts.tsx, VisitorCard.tsx
    settings/                 Settings.tsx, SaveTransfer.tsx, ResetSave.tsx
    screens/                  TitleScreen.tsx, OfflineReport.tsx
  utils/cn.ts               className merge helper
test/                       browser scenarios; per-scenario coverage and commands in
                            [test-scenarios.md](test-scenarios.md)
```

Generated or local-only: `dist/` (single-file build), `.artifacts/` (browser runs),
`node_modules/`. All are gitignored.

Deliberate shapes, not cleanup targets without a concrete reason: `engine.ts` owns the
`Game` state and its thin delegators; `world.ts` is one cohesive procedural generator;
`townArt.ts` is one drawing routine; `family/` stays flat as one persistent domain (11
files, just over the usual directory budget); and `test/` stays flat as 34 standalone
scenario scripts (coverage is in [test-scenarios.md](test-scenarios.md), not in a runner).
Splitting these further would scatter shared state, create cycles, or add test ceremony.
