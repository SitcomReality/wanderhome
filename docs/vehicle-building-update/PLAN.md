# Unified plan: a home that looks and feels lived in

**Status:** intended direction — design only, no implementation yet.
**Use:** create the implementation goal from this file (see [the goal prompt](#goal-prompt)).
The technical detail lives in [rendering-spec.md](rendering-spec.md) and
[vehicle-factory-spec.md](vehicle-factory-spec.md). Where either spec and this file ever
disagree, this file wins until both are updated together.

## Goal

Turn Wanderhome's flat, pasted-on presentation into a cohesive, lit, physical diorama: a
roving home whose parts are objects, whose occupants occupy space, whose world reads as one
place at every hour, and whose workshop grows from "place a stat block" into a small,
legible machine the player designs. Keep the game self-contained, idle-safe,
save-round-tripping and comfortably 60 fps in Canvas 2D.

This plan combines two streams:

- the **visual/lighting review** (the existing renderer's flat overlay lighting, fixed
  oval shadows, single dot headlight, cloud stacking, terrain artifacts and missing depth
  cues), and
- the **arena conversation** in this folder (the vehicle feeling like a board of stickers,
  the driver/cat being intangible, occupancy and walls, exterior/interior presentation,
  parts as objects, and the desire for a small, legible network/factory layer).

### Done means

- The daylight → golden hour → dusk → night cycle changes the whole scene through one light
  model. Shadows lengthen as sunset approaches, change colour with the ambient light, and
  read as cast by the actual objects.
- Headlights are real dual beams that reach into darkness and are visibly cut by trunks,
  rocks, and buildings, not a floating circle. Emissive things (windows, lanterns, glowing
  nodes, sparks, fireflies) stay bright because they are drawn after the darkness pass.
- The vehicle has an **exterior shell** and an **interior deck**. Closed while travelling or
  zoomed out, opening into a cutaway when parked, zoomed in, or in the Workshop. One
  continuous deck surface, multi-cell machines, edge-mounted tools that overhang the hull,
  visible walls/doors, and parts drawn as physical objects instead of icons.
- The driver and the cat are agents in that space. They walk and path around solid things,
  the driver uses station spots (including the helm while driving), the cat walks and jumps
  between perches instead of teleporting, and both react lightly when their spot is moved or
  blocked. There are no needs, chore or attention meters.
- Parts have **ports, small buffers, and network state**. Connected power, heat and fuel
  networks do useful work, throttle instead of failing, are legible through status lamps,
  overlays and a bottleneck finder, and improve the vehicle's real capabilities. A connected
  setup is an upgrade over the standalone baseline, not a requirement for the basics.
- The world uses the same light, shadow, ordering and material language as the vehicle:
  towns and trees share the sun and the shadows, the vehicle sorts into the world instead of
  always drawing on top, and trees/town buildings cast long dusk shadows across the ground.
- Everything above fits the existing hard constraints (see
  [Cross-cutting constraints](#cross-cutting-constraints)) and the rendering/factory
  performance budgets.

## Design pillars

1. **One lit world.** One sun, one ambient palette, one lightmap, one shadow rule, one
   material language. Vehicle, towns, trees and residents are not separate visual systems.
2. **Layered, not pasted.** Ground → cast shadows → Y-sorted bodies → darkness/light →
   emissive highlights → effects/UI. Every object either casts a shadow, occludes something,
   or both.
3. **A physical home.** Layout has spatial consequences: solid machines block, doors and
   partitions direct movement, the roof answers context, and the occupants are present inside
   the space. Coziness comes from traces of life and history, not meters.
4. **A small machine, not a factory sim.** Goods stay abstract; continuous media (power,
   heat, fuel) and a few ports make systems. The player sees why something is throttled and
   can fix it. No belts, no item entities, no pressure/pathfinding in pipes.
5. **Performance is part of the art.** Cache what is static, batch what repeats, keep the
   frame budget visible while building, and prefer a half-resolution lightmap and cached
   silhouettes over an expensive full-screen simulation.
6. **Cozy and idle-safe.** Throttle, never brick. No hard fail, no streaks, no FOMO and no
   new things that demand the player's constant attention. Away time keeps resolving through
   the one offline path.

## Decisions resolving conflicts in the source material

These are the deliberate calls where the arena responses disagreed, or where an idea needed
to be adapted to Wanderhome's constraints. They are decisions, not open questions.

| Topic | Decision | Why / which source it resolves |
| --- | --- | --- |
| Renderer technology | Stay **Canvas 2D**. Use a low-resolution lightmap, cached glow sprites, cached silhouette masks and a beam mask. Do **not** introduce WebGL, a new dependency or a 3D projection in this overhaul. Revisit WebGL only if the measured Canvas 2D budget cannot hold; that would be a separate decision. | The lighting review offered Canvas 2D lightmap vs a WebGL2 post pass. The constraints (self-contained single file, no new dependencies, modest game) make Canvas 2D the lower-risk path. |
| Projection and rotation | Keep the game **strictly top-down** and keep free vehicle rotation. Height is conveyed by cached, upright object sprites, screen-space extrusion/shading and cast shadows, not by oblique world geometry. | Arena A's "fake extrusion in screen space works at any hull rotation"; Arena B's "3/4 or top-down, no isometric needed". An oblique projection fights rotation and pathing. |
| Build grid | Keep the **coarse functional grid**. Do not subdivide it into a finer placement grid. Add multi-cell footprints above the cell and quarter-cell cosmetics below it; add edge-mounted partitions; keep navigation on a separate derived fine grid. | Both arena responses agree not to shrink the functional grid. |
| Walls and partitions | Vaults/boilers/smelters block their whole footprint. Walls, railings and interior doorways mount **on cell edges**, so rooms and corridors do not consume extra floor cells. The existing hull-edge `door` part anchors the physical exit and step. | Arena B's cell-boundary walls vs Arena A's blocking footprints. Edge walls give corridors without a tiny grid. |
| Roof vs cutaway | Use the **roof-fade hybrid**: closed shell while travelling or zoomed out; roof fades and low walls appear when parked, zoomed in, controlling the house, or in the Workshop. No full side-view dollhouse. A manual cutaway toggle exists in the Workshop. | Both responses proposed distance/context roof fade; Arena A's separate side-view dollhouse is deferred. |
| Shadows | One global sun/moon direction and height-aware shadows. Complex casters (trees, buildings, big parts) use cached silhouette sprites projected/stretched along the shadow direction; simple flat things can use offset footprint shapes. A tight **contact AO** is always drawn. Cast shadows render in a ground pass **under** bodies. | Merges the lighting review's silhouette-skew approach, Arena A's height-proportional footprint shadows and Arena B's contact AO. |
| Gameplay vs visual daylight | Keep the existing `daylight()` / `dayPhase()` gameplay thresholds (solar output, critters, routines) unless a test proves they need retuning. Add a separate **visual sky model** driven by the same clock and use it for light, palette and emissive timing. | The lighting review assumed a new sun vector; changing gameplay thresholds at the same time would create hidden regressions. |
| Networks | Three media at most: **Power, Heat, Fuel**. Two connector families: wires for power, pipes/ducts for fluids and heat. **Lift is derived** from heat/power and mass, not a fourth medium. Start with power only; heat and fuel follow in the same milestone. | Arena A's "no more than three media + lift is a trap" and Arena B's "start with pipes and wires". Deriving lift keeps it visible without adding a fourth UI. |
| Network wiring | Adjacent compatible ports auto-couple. Longer runs use explicit conduit/junction/crossing parts that occupy cells/edges. **No freeform wire drawing, no drag-to-route, no belts, no per-item simulation, no pipe pressure.** | Arena A's adjacency coupling vs Arena B's drag-to-route. Explicit junctions cover the layout need without a routing editor. |
| Machine usability | Keep a **standalone baseline**: existing machines work alone at reduced efficiency (target 60–80%) with a clear lamp/tooltip. Connecting improves them. Higher tiers may require a medium, but content must always provide a guaranteed alternative path to that requirement (a fallback recipe, a basic tank/boiler, or a town-independent source). Never brick or stall the game. | Both responses support standalone mode; Arena A's "don't break plop-it-down" and Arena B's accessibility concern. |
| Progression | Prefer **emergent capability progression** through existing refined goods (`metal`, `glass`, `rope`, `gears`, `fuel`), recipes and blueprints, with loose visible "ages" as labels rather than a hard linear tech tree. Blueprints may be discovered, but critical unlocks need multiple sources; salvage and simple fallbacks remain available. | Arena A's tiered Steam/Furnace/Fluid ages vs Arena B's materials/recipes/capabilities. The user asked for "a little more" progression, not an RNG wall. |
| Chassis expansion | Keep rectangular row/column expansion in this overhaul, but turn it into a refined-material build project with visible staging (extra bolts, plating, dust, a moment of growth). Attachable non-rectangular hull bays are a **deferred** future extension. | Arena A's material-funded expansion and Arena B's shaped hull bays. Non-rectangular decks would touch every grid assumption; stage the value without that rewrite. |
| Driver and cat agency | Both are stateful agents using a derived fine navigation grid. The driver pathfinds for AI errands, while direct walking input slides around blocked cells; driving puts the driver at the helm. The cat walks and jumps between scored perches. **No needs meters.** | Arena A's utility FSM suggests needs; AGENTS/gameplay rules say no needs/chores. Keep authored vignettes and let time, vehicle state and layout drive behavior. |
| Part art | World presentation shows physical objects (furnace, boiler, vault, bed, planter, overhanging claw/saw). Workshop icons stay clear but share the same material language. All art remains code-drawn; no image files. | Both arena responses' "replace icons with objects"; matches the project's no-assets rule. |
| Audio | Audio improvements are **not** part of this plan's completion criteria. The existing WebAudio blips remain; an optional audio pass may be added later if it is small and self-contained. | Arena A included ambience/audio; the user's request is visual/building and this would widen scope without being needed to prove the direction. |
| Towns/world | Do not redo worldgen or biomes. Apply the shared light/shadow/ordering/material pass and fix the known visual defects in terrain, clouds, town rendering and Y-sorting. Vehicle depth comes first; town set-dressing is finish work. | Arena focus was the vehicle; the art/biomes-scale status note says worldgen changes are already done. |

### Additions the source material did not spell out

- **Terrain bugs are part of the foundation.** The earlier art/biomes-scale work is mostly
  in place, but the live renderer still has a per-tile jitter, a motif pass sampling the
  un-warped tile biome, and a half-pixel chunk overlap. Fix these in M0 instead of rebaking
  on top of them. See [rendering-spec §6](rendering-spec.md#6-terrain-water-and-clouds).
- **Power allocation priority.** A network where idle weapons or processors can starve the
  drive would make an idle game frustrating. Allocation runs down a priority ladder:
  locomotion/helm, then active defense/shields, then active tools/weapons, then processing,
  then comfort/extras; idle consumers draw nothing. All consumers throttle; nothing
  hard-fails. Details in
  [vehicle-factory-spec §7](vehicle-factory-spec.md#7-networks).
- **Offline production must use the existing sampled-rate path.** No second offline
  calculator. Network throttling must be reflected honestly in the normal rate samples so
  `applyOfflineProgress` credits what the running game would have earned; buffers and
  throttle state need a safe default on save/load.
- **The preview stays side-effect free.** Workshop previews and title-screen previews may
  draw the new visuals but must not trigger network completion flourishes, rewards, sounds
  that count as events, or family progress before `game.beginPlay()`.
- **Visual verification is a deliverable.** New harness scenarios capture fixed
  dawn/noon/golden-hour/night views and a headlight-through-trees view, plus layout and
  network scenarios. "It looks better" is not an acceptance test on its own.

## Milestones

Each milestone is independently shippable and ends in a playable game. The suggested goal
covers all of them in order; stop at any milestone boundary and the game is still coherent.
Do not start the next milestone until the previous one's exit criteria pass.

### M0 — Baseline, terrain cleanup and rendering foundations

**Outcome:** a trustworthy baseline and a small amount of plumbing that later milestones
build on, with no visible regressions.

Work:

- Capture fixed visual baselines (seed, camera, clock time, zoom) for day, sunset, night,
  a town and a close vehicle view; record frame timing on the harness target. Keep the
  captures under `.artifacts/`, not in source.
- Fix the known terrain/presentation defects: remove the half-pixel chunk overlap, make the
  motif pass use the resolved per-pixel biome, replace the per-tile checkerboard jitter and
  legacy 1px static with broad continuous variation and clustered motifs, and verify no
  seams at the existing zoom steps and DPR values.
- Add the **visual constants** module(s): scale calibration, palette tokens, material
  families, and the `skyState()`/sun-state seam (visual only; gameplay `daylight()` stays).
- Introduce the **sprite cache** scaffold (bounded, LRU, code-generated canvases, no image
  assets) and convert the hottest static art first (nodes/trees and vehicle parts); keep
  animated overlays procedural. Generate shadow silhouettes from cached alpha.
- Add reusable offscreen lightmap and beam canvases with resize handling; define the
  allocation/perf rules used by M1–M2.

Exit criteria:

- `npx tsc --noEmit`, `npm run build`, harness `check` and `smoke` pass; existing scenarios
  that touch the render path still pass.
- Fixed-seed captures before/after show no chunk seams, no 16×16 checkerboard and no
  rectangle-shaped biome-motif borders.
- Frame pacing is measured and at least no worse than the baseline; the cache has a hard
  memory/count limit and clears on world/seed change.

### M1 — Light and atmosphere

**Outcome:** the game stops looking like a flat day scene with a lilac fog dropped over it.
Every hour has a deliberate palette, and light sources feel like light.

Work:

- Implement the visual time-of-day model: sunrise, noon, golden hour/sunset, twilight and
  night palettes; moon-light ambient; smooth transitions tuned against fixed captures.
- Replace the flat night rectangle with the **low-resolution ambient lightmap**,
  composited with `multiply`, plus additive/coloured light pools for headlights, town lamps
  and lit windows, watch lanterns, glowing nodes, campfires/lighthouses and the house's
  warm windows/interior.
- Add an **emissive pass** after the darkness composite so window panes, lamp cores,
  glowing nodes, sparks, fireflies and beam lenses keep their brightness.
- Rework clouds into ground-level soft cloud shadows (and at most a very faint high haze);
  stop drawing overlapping translucent puff circles over the view. Respect
  `settings.clouds`.
- Finish the ambient/sky presentation: weather/aurora effects stay screen-space above the
  lighting pass; distant atmosphere reads through colour, not fog squares.

Exit criteria:

- Fixed captures at dawn, noon, golden hour and midnight show distinct, deliberate moods;
  no washed-out grey overlay and no visible stacked-circle clouds.
- Windows, lamps and glowing nodes read as sources at dusk/night; non-emissive surfaces
  darken correctly; interior lighting works in the cutaway view.
- Lighting is cheap: fixed budget in [rendering-spec §8](rendering-spec.md#8-performance-budgets-and-instrumentation).
  Frame pacing remains within budget at the harness viewport and DPR 2.

### M2 — Long shadows, depth, ordering and headlights

**Outcome:** the world gains physicality and the exact dynamic beauty the review asked for:
sunset shadows that stretch as the sun lowers, and headlights that cut through the dark but
not through trees.

Work:

- Add the global **sun/moon shadow model**: direction from the clock, shadow length from
  height and sun elevation (clamped so it lengthens smoothly and never explodes), shadow
  tint/alpha from the palette.
- Add the **ground shadow pass** with cached silhouette masks for trees, rocks, buildings
  and big parts; simple footprint shadows for low objects; always-on contact AO. Shadows
  follow the daylight/moonlight state (moon shadows stay subtle).
- Add screen-space extrusion and directional lit/shaded sides to tall shapes and canopies
  (no isometric projection).
- Merge world rendering into **one Y-sorted body pass** across nodes, town props,
  residents, cats, mobs and the vehicle composite; move town ground layers (roads, plaza,
  field) into the pre-shadow ground pass. Add a cheap fade for an occluding roof/canopy that
  covers the focal vehicle/occupant, and keep Y-sort for every occupied interior later.
- Add the **dual-beam headlight system**: emitter positions at the front corners, soft
  close-range spill, cone beams, and occluder shadow wedges from visible trees, rocks and
  buildings within beam range. Reuse the beam mask for lighthouse beams if cheap. Beams are
  strongest at dusk/night and when moving, with dim parked lights. Volumetric dust/pollen
  motes inside the beam are a small follow-up polish, not a blocker.
- Ensure headlight/beam brightness and occlusion respect the lightmap budget and do not leak
  through solid buildings.

Exit criteria:

- A capture sequence approaching sunset shows tree/building shadows visibly lengthening and
  shifting hue while staying anchored to their bases; shadow bases never detach from objects.
- A night capture with the vehicle facing a tree line shows a beam with a clear tree-shaped
  cut and a lit ground patch; moving the vehicle past the tree visibly sweeps the shadow.
- The vehicle no longer always draws over town houses/residents; a tree or house with a
  base in front of it occludes it (with roof/canopy fade where needed for readability).
- Shadows/headlights stay within the rendering budget, including the DPR 2 harness run.

### M3 — A physical vehicle: deck, objects and shell

**Outcome:** the house stops being a rotating sticker board. It has a surface, an inside, an
outside, solid things and a silhouette.

Work:

- Extend part content/data with **footprint, height, walkability, stations, shell/overhang
  hints** and optional edge partitions/doorway data. Defaults keep existing content working.
- Introduce placement/occupancy derivation: multi-cell footprints (at least 1×1, 2×1, 2×2),
  rotation, anchor cells, overlap rejection, derived occupancy/walk grid, and a cached
  layout. Save layout additions with safe defaults and a save-version bump; current saves
  round-trip.
- Replace the checkerboard floor with a **continuous deck** (planks/wicker/bone/rivets/leaf
  patterns) drawn once per frame; hide grid gutters except during placement previews.
- Redraw world part art as **physical objects** (boiler, smelter, vault, bunk, planter,
  crates, furnace door, gauges, pipes, chimney, overhanging edge tools); multi-cell art spans
  its footprint; edge tools protrude past the hull. Keep workshop icons readable in the same
  material language. Add per-instance variation (tint/rotation jitter/wear seed).
- Build the **exterior shell** from the frame/perimeter: hull band, corner posts, bumpers,
  door/step/awning anchored to the door edge, hitch light, roof details (chimney, mast,
  balloon, flag) and closed-roof rendering. Implement the context roof-fade/cutaway state
  and the Workshop toggle; cutaway view uses low walls, driver and interior lighting.
- Add walls/railings/doorway edges and the physical exit door; workshop placement previews
  show footprint, walkability, overhead clearance, and refuse a placement that would cut
  the driver off from the door/helm with a clear message. Relocate anyone standing on a cell
  that becomes solid.
- Render tall parts, driver/cat, doors and edge elements with world-base-Y sorting and
  screen-space extrusion inside the vehicle, and include the vehicle composite in the world
  Y-sort.
- Add light placement feedback: thud, dust, slight deck dip/jiggle for heavy parts, creak.

Exit criteria:

- The canonical prototype works: a small caravan with a hull and door, a vault, a boiler,
  a partition, the driver and the cat. With the roof on it reads as a caravan from outside;
  in cutaway it reads as a lived-in room rather than an inventory board.
- Multi-cell parts occupy and reject overlapping footprints correctly; moving/unfitting
  releases the whole footprint; walls/doors block crossing but not the cell interior; the
  door connects to the outside.
- Placement protects against cutting off the door/helm and handles occupants on newly solid
  cells; existing home/parts/locker/workshop scenarios pass (updated where an old
  assumption was intentionally changed).
- The vehicle participates in world Y-sorting and reads as part of the town, not pasted on
  top.

### M4 — Inhabitants: driver and cat

**Outcome:** the driver and the cat turn the deck into a place with routines and small
reactions, without adding needs meters or chores.

Work:

- Give the driver a collision body, walk/turn/idle animation and direct-control sliding
  around solid footprints; AI errands/stations use A* on the derived fine navigation grid
  (cache paths; recompute on layout or target change). Entering/exiting goes through the
  door; stepping outside preserves the existing outside game.
- Add **station spots** defined by parts: helm (driving manual or autopilot), bed/bunk,
  window seat, stove/boiler/smelter, door, plant/cat interaction. Extend the existing
  authored idle vignettes into station-driven walks and poses; no hunger/energy/social
  meters. The driver operates the helm while the vehicle is steering unless outside.
- Make the **cat a real agent**: walk, jump arcs onto/off climbable perches, loaf, groom,
  sleep, pounce; score perches by warmth/coolness (heat/cold fields), sun/quiet, elevation
  and proximity to the driver; never teleport. On load/placement changes, pick the best
  reachable perch. Keep the cat's persistent identity in `meta`; transient cat state is not
  a save requirement.
- Add light reactions: moving a part out from under the cat makes it hop off with a `!`;
  blocking a driver's path shows a readable line and makes the layout warning visible; the
  driver steps aside when their cell is changed. Tools/placement failures explain themselves
  rather than silently doing nothing.
- Let the small narrative confirm the simulation: occasional mood bubbles/journal lines
  drawn from the real station/cat state ("found the sun spot by the window", "napping by the
  warm boiler") rather than unrelated random flavour.
- Maintain existing behavior: manual driving keys (`T`, WASD), stepping in/out (`E`/click),
  touch-free/idle auto-resume and the authored home-life vignettes continue to work.

Exit criteria:

- Prototype path test: driver cannot walk through a vault/partition, walks around it to the
  helm, and exits only through the door; cat walks and jumps to a perch instead of
  teleporting; cat and driver are correctly occluded by tall parts.
- Direct-control input and existing `home-life`/`home` scenarios pass (updated where the
  old test assumed free movement through everything).
- Layout validation/relocation never leaves an occupant stuck inside a solid cell or outside
  the reachable deck; there is no fail state if a path is cut (the layout is refused or the
  occupant is relocated with a message).

### M5 — Machines with ports and networks

**Outcome:** placing parts becomes "connect a little system" rather than "paste a sticker
and receive a stat". The vehicle's performance starts following the health of that system.

Work:

- Add the optional content fields for **ports, media, buffers, stations, draw rates** and
  derived stats. Validate port/media references and buffer/capacity data in the content
  registry.
- Implement the network model:
  - topology cached and rebuilt only on layout/definition change;
  - auto-coupling of facing compatible ports across cell/edge boundaries; explicit
    junction/conduit parts for longer runs;
  - per-component aggregate supply/demand, internal buffers (minutes-scale), throttling and
    standby, never hard failure;
  - standalone baseline for unconnected parts and legacy behaviors.
- Start with **Power (wires)**: producers → consumers, priority allocation (locomotion/helm
  first, then active defense/shields, then active tools/weapons, then processing, then
  comfort/extras; idle consumers draw nothing), derived speed from delivered power/mass/
  locomotion ground, gauges/status lamps.
- Add **Heat (ducts)** and **Fuel (pipes)** after power: waste heat from hot machines routed
  to smelters/greenhouse/cabin/balloons; fuel stills/refineries turning resources into fuel,
  tanks/buffers, connected engines/boilers; lift derived from heat/power and mass rather
  than a new medium. Re-express existing adjacency tags (`hot`/`cold`/`noisy`) as spatial
  fields with distance decay; preserve familiar cozy/comfort notes.
- Build the **legibility layer**: per-medium overlay (one at a time), port nubs and
  connector art, animated flow direction, buffer bars, status lamps (green/amber/red),
  rates per minute, workshop diagnostics ("waiting for input", "output tank full", "engine
  starved", "network connected, insufficient power"), and a bottleneck finder that can point
  at the limiting part. Workbench previews remain pure and show predicted network and stat
  changes.
- Add the **completion flourish** the first time a network closes: lamps waking in sequence
  down the deck, a boiler whistle/puff, wheels lurching, cat startled. Guard it once per
  run/network; no family/reward side effects in preview.
- Integrate with existing systems: cargo/trade unchanged, coins/resources unchanged, weapons
  and harvesting consume power only while active, `nominalSpeed` uses delivered power, solar
  and wind remain time/terrain dependent. Offline uses the existing sampled-rate path and
  must not double-credit or credit starved production.

Exit criteria:

- Automated scenario: a fuel chain (extractor/refiner → tank → engine) can be built, runs,
  reports its bottleneck, can be fixed, and improves a capability (travel/range/power); a
  boiler serving two smelters visibly throttles both when under-supplied and the UI names
  the bottleneck.
- A legacy/unconnected part still works at the standalone baseline; a new game cannot
  become unwinnable by a network change; stored buffer contents survive save/load, throttle
  state re-derives safely, and current saves round-trip.
- Offline progress with a connected chain matches the sampled-rate behavior within
  established tolerances and does not multiply across save/load; title preview causes no
  network completion reward/sound events.
- Network solve cost is tiny: topology is not rebuilt per frame, per-tick math is linear in
  part count, and the workshop/UI still repaints at the existing 200 ms cadence.

### M6 — Progression, memory and the world finish

**Outcome:** the new physics feeds a satisfying loop, and the whole scene carries the same
quality as the vehicle.

Work:

- **Fabrication:** add a crafting-at-home path for advanced parts using known blueprints
  plus existing refined goods (`metal`, `glass`, `rope`, `gears`, `fuel`); keep basic parts
  accessible, keep locker/unfit/salvage semantics, and let town purchases/finds remain
  alternatives. Guarantee critical unlocks have multiple sources or a fallback recipe.
- **Expansion as a project:** make row/column growth cost refined materials with visible
  staging (extra bolts/plating, scaffold-like dressing, dust) and a short feedback moment;
  keep idle-safe immediacy (no fail-able timer). Leave shaped/non-rectangular bays deferred.
- **Domestic layer:** required: quarter-cell dressing props (mugs, lamps, books, pots) on a
  saved, stat-free layer independent of the functional grid. Stretch within M6 (not
  completion-blocking): heirlooms displayed from family history and derived wear/history
  traces (soot, fur, mud, battle scuffs, garden growth).
- **World/settlement finish:** apply the shared light/shadow/ordering pass to towns and
  trees; lit windows and warm spill at dusk; chimneys/lanterns; doors orient to paths where
  the layout already supports it; roads read as ground. Run a scale calibration pass and
  add clearer zoom framing for workshop/close view. Light chassis personality (a small hull
  lean into turns, suspension/brake bob, frame-specific wobble or rigidity) belongs here if
  it stays cheap and does not affect driving physics.
- **Stretch within M6 (not completion-blocking):** subtle wheel ruts/dust trails behind the
  house and occasional birds crossing with ground shadows; an editable nameboard; optional
  spatial bonuses from the arena (cosy nook, sealed secure storage) once occupancy/pathing
  are stable, with caps and clear UI. None are prerequisites for completion.
- Update the relevant docs (`architecture.md`, `gameplay.md`, `testing.md`, conventions if
  needed) as behavior lands. Generated files stay generated.

Exit criteria:

- A normal run can go from harvesting → a small refined-goods chain → a crafted capability
  upgrade without needing a particular lucky town; salvage/fallback keeps it moving.
- New/updated scenarios cover crafting, expansion materials, dressing and town visuals;
  all earlier scenario/regression tests pass; `tsc`, build, check and smoke pass.
- Fixed captures across day/dusk/night show vehicle, town and forest as one coherent scene,
  and the performance budget is still met with all features enabled.

## Cross-cutting constraints

These come from `AGENTS.md` and apply to every milestone:

- **Self-contained single-file build.** `dist/index.html` loads nothing over the network.
  No new runtime dependencies, external fonts, image, audio or model files. All new art is
  drawn in code. Keep `window.__APP_READY__` and the harness flow intact.
- **Idle-safe by design.** Every system resolves while the player is away. Networks
  throttle and recover; autopilot, parks, visitors and milestones still finish on their own.
  No hard fail or attention-demanding meters.
- **One offline path.** Away time is credited only through
  `game/sim/offline.ts → applyOfflineProgress`; new systems must feed the normal sampled
  rates/buffers correctly and never add a parallel offline calculation.
- **Preview has no side effects.** Legacy events, discoveries, postcards, milestones,
  visitors and network completion rewards only run after `game.beginPlay()`.
- **Current saves round-trip.** Keep the `wanderhaus-*` keys and `format: "wanderhaus"`
  export. New fields get safe defaults on load, a write in `sim/persistence.ts`, and a
  `SAVE_VERSION` bump. Old save versions are not a compatibility target; do not spend
  complexity on migrations only to keep them loading.
- **Content is data.** Parts, media, stations, recipes and costs live in `src/content/`;
  new behaviour belongs in the relevant derived/stats/sim module, not one-off checks by
  part id. Every new cross-reference must validate in the registry.
- **Keep the frame budget.** Follow [rendering-spec §8](rendering-spec.md#8-performance-budgets-and-instrumentation).
  Avoid per-frame canvases, gradients and unbounded arrays in hot paths; cache settlement,
  sprite and topology work.
- **Docs track behaviour.** Update `docs/architecture.md`, `docs/gameplay.md`,
  `docs/testing.md` and `docs/conventions.md` when commands, invariants or user-facing
  behaviour change.

## Verification and performance

- Every milestone: `npx tsc --noEmit`, `npm run build`, harness `check`, harness `smoke`
  (build first), and the relevant existing scenarios. New scenarios:
  - `test/visual-lighting.mjs` — fixed clock/camera captures at dawn/noon/golden-hour/night;
  - `test/visual-shadows.mjs` — sunset shadow sequence and headlight-through-trees view;
  - `test/home-physics.mjs` — footprints, walls/door, driver path, cat perch/jump;
  - `test/factory-network.mjs` — power/heat/fuel connection, throttling, bottleneck,
    standalone baseline, save round-trip;
  - `test/factory-progression.mjs` — crafted part, expansion project, idle/offline sanity.
  Use the existing `?debug=1` / `window.__wanderhaus` harness hooks; do not add visible
  debug UI.
- Visual acceptance is by fixed-seed screenshots reviewed against the milestone's stated
  outcome; where practical, add numeric checks (canvas painted, no console/page errors,
  luminance/timing samples) rather than brittle full-frame diffs.
- Performance targets: smooth 60 fps at 1280×720 CSS at DPR up to 2 on the harness machine.
  Keep the lightmap and shadow/beam work within the budget in
  [rendering-spec §8](rendering-spec.md#8-performance-budgets-and-instrumentation); measure
  frame pacing before/after each visual milestone and report regressions instead of hiding
  them.
- Save/offline checks: add every new saved field to save/load and a round-trip scenario;
  verify a connection chain does not double-credit away time; verify the title-screen
  preview is side-effect free.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Visual overhaul and factory layer balloon in scope together | Milestones ship independently; M1/M2 are purely visual, M3/M4 physical, M5 factory, M6 finish. Each has exit criteria and deferred items. |
| Canvas 2D fill-rate/GC cost from lights, shadows, caching | Half-resolution lightmap; cached glow sprites/silhouette masks; one `drawImage` per caster; bounded cache; no per-frame canvas/gradient creation in hot loops; measure each milestone. |
| Occupancy/pathing complexity or softlocks | Derived fine nav grid, cached paths, placement validation for door/helm, occupant relocation, no fail state; test prototype path scenario. |
| Network rules become illegible or grind the idle loop | Three media, aggregate math, buffers in minutes, standalone baseline, priority allocation, status lamps and bottleneck tooltips; power first, then heat/fuel. |
| Art workload is open-ended | "Physical object" level bar per part, material palette and sprite cache; reusable shape families; acceptable procedural art, no external assets. Finish towns only after the vehicle prototype reads well. |
| Gameplay regressions hidden under visual changes | Keep gameplay `daylight()`/`dayPhase()` thresholds; ship visual state separately; keep existing scenarios green; update docs only as behavior changes. |
| Budget creep via "just one more system" | Non-goals below are explicit; anything beyond them needs a fresh decision and plan update. |

## Non-goals and deliberately deferred

- No WebGL/3D/isometric rewrite or new runtime dependency.
- No full side-view dollhouse, no non-rectangular hull-bay shapes (deferred until the
  rectangular version and network loop prove fun).
- No finer functional placement grid; no belts, individual items on pipes/wires, pressure
  simulation, or drag-to-route wiring.
- No needs/hunger/energy/chore meters for the driver; no hard fail states; no FOMO.
- No forced linear tech tree; no critical blueprint that exists in only one random town.
- No worldgen/biome rework (the art/biomes-scale status note marks prior work as done);
  only the listed terrain/presentation fixes and the shared world/vehicle visual pass.
- No audio redesign as a completion requirement (optional small WebAudio pass later).
- No bundled assets of any kind.

## Goal prompt

Use a goal along these lines when ready (this document is not yet a created goal):

> Implement the Wanderhome visual and vehicle-building overhaul described in
> `docs/vehicle-building-update/PLAN.md`, following
> `docs/vehicle-building-update/rendering-spec.md` and
> `docs/vehicle-building-update/vehicle-factory-spec.md`. Work milestone by milestone
> (M0 through M6) in order and do not start a milestone until the previous milestone's exit
> criteria pass. Keep the game self-contained with no new dependencies or external assets,
> idle-safe, save-round-tripping and 60 fps within the documented Canvas 2D budgets; update
> the relevant docs and tests as behaviour lands.

If created as one long-running goal, treat the milestone list as the checkpoint plan. If you
prefer smaller goals, create one per milestone with the same wording and the milestone's
section as the target.
