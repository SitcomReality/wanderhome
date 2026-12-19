# Vehicle, occupants and machine-network spec

**Status:** planned technical/design spec. Implementation detail for
[PLAN.md](PLAN.md) milestones M3–M6. Names of suggested fields are indicative; the
invariants and player-facing behaviour are the requirements.

Related: [rendering-spec.md](rendering-spec.md) for the shared light, shadow, sprite,
Y-sort and performance systems referenced here.

## 1. What exists today, and why it reads the way it does

- **One flat grid, one item per cell.** `Game.grid` is a `(string | null)[]` indexed at
  `GRID_MAX_W` stride; `vehicleStats.ts → computeStats` sums stats per cell; the Workshop
  places/installs/moves/salvages cells via
  [workshop.ts](../../src/game/sim/vehicle/workshop.ts). `siteFits` keeps edge tools on the
  hull perimeter. Parts occupy exactly one cell and have no footprint, height, collision or
  interaction model.
- **Stats are sums.** `power` is a global pool; `burns` draws resources straight from the
  hold; `process` machines pull inputs from the shared cargo automatically in
  [harvest.ts](../../src/game/sim/harvest.ts) with no buffers or connections;
  [vehicleStats.ts](../../src/game/vehicleStats.ts) computes adjacency bonuses. There are no
  ports, networks, per-part rates, or topology.
- **The driver ignores the layout.** [avatar.ts](../../src/game/sim/avatar.ts) walks freely
  inside the hull and clamps to a rectangle; idle spots are authored cells in
  `chooseIdleSpot`. While `g.manual`, the driver is drawn at the cockpit, but there is no
  collision/pathfinding/stations. Outside movement is a separate, working system that must
  not regress.
- **The cat teleports.** The owned cat is drawn in
  [houseArt.ts](../../src/game/art/vehicle/houseArt.ts) by selecting a cell from a
  deterministic time formula every 150 seconds. It has no movement or reactions.
- **The vehicle is always on top.** [worldRender.ts](../../src/game/render/worldRender.ts)
  draws towns and residents, then the vehicle last, so it sits pasted over Mossford instead
  of inside the world's depth order.
- **Roofs are always off in the world.** The Workbench has a cutaway with low walls; the
  world shows the flat deck. There is no exterior shell/roof reading to make it a caravan
  from outside.
- **Icons are the world art.** `art/parts/*` draws the same symbol-like shapes used by the
  workshop, and `drawPart` draws every part into one cell. There are no multi-cell shapes,
  overhanging edge tools, material families, or per-instance variation.
- **What is already good and should be kept:** the authored starter house (cockpit, claw,
  bunk, door, window, bay), site kinds, the locker/blueprint/modelling rules, the cutaway
  Workbench, authored driver vignettes, frame/locomotion variants, the cozy tone, and the
  content-driven part registry.

This spec turns that into a **physical deck with objects and occupants** and, later, a
**small legible network layer**.

## 2. Design rules and non-goals

- **Keep the functional grid coarse.** Add sizes above and below a cell, not a finer
  functional grid. Navigation uses a separate derived fine grid.
- **No needs, chores or attention meters.** Driver/cat behavior is authored/vignette/state
  driven. The player can ignore the system; it still looks alive.
- **Never hard-fail.** A missing network media throttles a machine or stops it politely;
  nothing bricks. Layout validation protects against unreachable door/helm; if something
  slips through, relocate the occupant with a readable message.
- **Idle-safe.** Machines, buffers, cat and driver routines must resolve while the player
  is away; offline credit stays on the one existing path. No timed build that can fail or
  demand attention.
- **Content is data.** Footprints, walkability, stations, ports, media, buffers, recipes
  and shell hints live in typed content lists. The engine must not grow `if (id ===
  'smelter')`-style branches for new content.
- **No external assets.** All part/shell art remains procedural code drawn into canvases.
  World presentation and workshop icons share a material language but need not use the
  exact same drawing.

Out of scope for this spec: belts and individual items, pipe pressure/flow physics,
freeform wire routing, non-rectangular hull shapes, needs/survival sims, a large crew
simulation, and strict linear tech ages.

## 3. Placement, physical properties and the deck grid

### 3.1 Content annotations

Add optional fields to `ModuleDef` in [content/types.ts](../../src/content/types.ts) (and
validate cross-references in [registry.ts](../../src/content/registry.ts)). Indicative
shape:

- `footprint?: { w: number; h: number }` — default `1 × 1`; at least 2×1 and 2×2 supported.
- `height?: number` — in cells (or a documented equivalent), for shadows, occlusion,
  extrusion and cat perches. Default low.
- `walkable?: 'pass' | 'slow' | 'block'` — for the driver; default `pass` unless annotated
  solid. Heavy machines (vaults, boilers, smelters, kilns) block; beds/crates may be slow or
  climbable; rugs/dressing pass.
- `climbable?: boolean` and optional `perch` hints — for cat jumps/perches.
- `stations?: StationDef[]` — interaction spots (helm, bed, window, stove/boiler, door,
  plant, cat), with footprint-local position, facing, pose/vignette/mood and conditions.
- `ports?: PortDef[]` — see §7.
- `shell?: ...` — visual/silhouette hints (roof details, overhang direction, wall material)
  where the drawing needs more than category/frame style. Prefer generic art rules.
- `craft?: { cost: Cost }` (or a separate recipe list) for at-home fabrication in M6.
- Edge-mounted content: interior walls/partitions/railings/interior doorways are separate
  content entries with an edge placement kind and blocking data. The existing exterior
  `door` remains the physical hull exit; its outward edge is determined by placement/rotation.

Do not keep a parallel hard-coded list of "blocking parts" in the engine. If a rule is
data, put it in content, not in `vehicleStats.ts` branches.

### 3.2 Placements and footprints

- A fitted part has an **anchor cell**, a rotation (`0/1/2/3` quarter turns) and content
  footprint. Its covered cells are derived. Placement must fit inside the active
  `gridW × gridH`, must not overlap another part's covered cells, and must satisfy
  `siteFits` for the footprint (edge tools must touch the hull perimeter along an allowed
  edge).
- Persist the layout as `grid` storing the part id at its **anchor** cell (other covered
  cells empty), plus a parallel `gridRot` orientation array/record and `gridFrom` provenance
  at the anchor. Edge items and dressing live in their own saved layers. Derived coverage
  is never trusted from the save; it is recomputed and validated on load. The persisted
  layout must round-trip. Bump `SAVE_VERSION` and add safe defaults in `applySave` when
  fields are new.
- Existing one-cell parts default to 1×1, rotation 0, and their current `site`/tags
  semantics. Moving a multi-cell part moves/rotates the whole footprint; removing/salvaging
  releases all covered cells; the locker keeps one finished part per anchor.
- `Stats` and derived data should expose per-anchor `CellEff`-like records with footprint,
  coverage, neighbour relationships (including diagonal where appropriate), covered edge
  ports, stations and derived network state. Existing Workshop previews and `cellChangeLabel`
  must continue to explain changes in plain language ("takes 2×2", "blocks the aisle",
  "ports match", etc.).
- Derived occupancy/nav/station/network data is cached on the game (or in a per-game
  WeakMap) and invalidated on layout/content changes. Do not recompute topology inside the
  per-frame draw loop.

### 3.3 Edge layer: walls, partitions and doorways

- Introduce a cell-boundary layer for **edge-mounted partitions**: interior walls,
  railings, screens, curtains, interior doorway segments and exterior railings. At most one
  edge item per boundary (plus the hull boundary's built-in parts/door). Edges do not consume
  a cell's interior, so rooms/corridors can be made without shrinking floor space.
- Blocking semantics: a wall/partition blocks the driver crossing that edge; an interior
  door allows crossing but reads as a doorway; a railing blocks the driver but may be
  climbable/jumpable by the cat. A wall should also block the cat unless marked low/jumpable.
  Exterior edges are walls except where a fitted `door`/opening exists.
- Placement UI has an edge mode: pick a wall/partition type and a boundary; show the
  resulting rooms/reachability. Moving or rotating floor parts never moves edge items; edge
  items stay on their boundaries. Expansion shifts edge placements along with their cells;
  if any edge placement would fall outside the active deck or become otherwise invalid, the
  expansion is refused with a clear message rather than silently dropping the item.
- The existing hull-edge `door` part defines the physical exit/step; when the roof is
  closed it must still be visually apparent. If multiple doors are fitted, the driver uses
  the nearest reachable one; validation must at least keep one entry point.
- Save edge placements (ids + provenance) and round-trip; clearing/resizing the deck
  validates them.

### 3.4 Containment, validation and recovery

- A validation pass computes:
  - which cells are covered/occupied and their walkability;
  - the fine navigation graph;
  - reachability from the door/helm and from each occupant's current position;
  - station availability and reachability;
  - network topology later.
- A place/move/rotate that makes the helm or the only usable door unreachable from the
  current driver position is refused in the Workshop with a short reason (e.g., "That
  would seal Briar off from the helm"). Do not leave a warning-only trap.
- Pockets that are not needed for the door/helm and contain no station are allowed; they can
  become secure storage / a cat-only spot later. Do not award unbounded bonuses for them.
- On load or any structural change, run the validation pass. If an occupant is in/under a
  newly solid cell or outside the reachable deck (e.g., after loading an unusual save),
  relocate them to the nearest reachable walkable cell/door and log a small line; never
  crash or permanently strand them.
- Existing grid expansion (`expand`, rear alcove) must keep working with footprints and
  edges; shifting rows/columns shifts anchors, rotations and edges coherently. Test the
  rear-alcove path explicitly, because it moves the rear wall and could strand parts/edges.

## 4. Shell, interior and view state

### 4.1 Two readings

- **Exterior shell:** what a traveller sees from outside — hull wall band (frame material:
  timber/weave/rivets/bone/leaf/iron), corner posts, bumpers, door with step/awning, hitch
  lantern, edge tools overhanging, roof with chimney(s), mast/flag/balloon, windows that
  glow at night, smoke from hot parts. Built from frame/perimeter/placement data, not a
  fixed decorative sprite that ignores the layout.
- **Interior deck:** what the player curates — continuous floor, solid machines, furniture,
  rugs, dressing, stations, the driver and cat. Drawn readable when the roof is open/faded.
- The shell should not simply be a roof slab hiding the interior; it is the outside of the
  same home. Closed state hides interior props (no see-through stickers), but windows,
  door light, chimney smoke and roof protrusions still tell you someone is home.

### 4.2 View state rules

Compute a context `cutaway`/`roofOpacity`:

- **Closed shell (roof on):** while the vehicle is travelling/moving, and when the world
  camera is zoomed out. Windows and warm spill still render; interior lamps do not light
  the outside world.
- **Roof faded / cutaway:** when parked or docked, when zoomed in closely enough to read the
  deck, when the player is controlling the driver inside, or in the Workshop/Workbench.
  Fade the roof to ~15% and lower/dim foreground walls so the room and occupants read.
- Provide a manual **Roof: Auto / Closed / Cutaway** toggle (panel preference) in the
  Workshop/Home UI for players who want to force either reading; the default is Auto.
  Persist the preference with panel/run prefs and give it a default on load.
- Do not switch abruptly while driving: use a short smooth fade, no input lock, no gameplay
  effect. The roof state is presentational only (shadows/occlusion follow the visible
  state).
- Keep a closed-roof silhouette recognisable when moving; do not show a cutaway deck
  rotating on the highway unless the player asked for it.

### 4.3 Drawing order within the vehicle

- Draw the continuous deck/frame floor first.
- Draw interior objects/occupants in **world-base-Y order** (not local Y), using the world
  transform for each anchor's base point; tall parts have screen-space extrusion and
  contact/cast shadows from the shared rendering system. The driver/cat sort in the same
  order, so a vault/boiler at a higher base Y hides the driver's legs, and the driver hides
  a low bunk behind them.
- Edge tools hang outside the hull; walls/doors sort by their edge midpoint's world Y.
- Draw roof/shell last over interior items when closed; when faded, draw it at reduced alpha
  and keep it in the Y-sort as a canopy-like occluder (or skip when fully cut away).
- Within the world body sort, the vehicle composite is one item at its base Y; it is drawn
  behind any world tree/building whose base is in front of it. The general occluder fade in
  [rendering-spec §5](rendering-spec.md#5-cast-shadows-height-and-occlusion) applies.
- Floor patterns become continuous (planks/woven/bone/rivets/leaf) drawn across the whole
  deck instead of alternating per-cell colours; keep subtle seams and material detail so it
  reads as a built surface, not a checkerboard. Grid gutters return only for placement
  previews/overlays.

## 5. Part art: from icons to objects

- **World art is a physical object** matching the part's job: a vault is a tall riveted
  metal container (2×1 or larger), a boiler is a squat/cylindrical tank with gauge and pipe
  stubs, a smelter has a fire door/chimney/glow, a bunk has a mattress/blanket and a place to
  sit, a planter has boxes and growing plants, a magnet/buzzsaw/claw hangs from a bracket
  past the hull rail, a crate is a stacked/cast storage container, a window is set into the
  hull wall, a door has hinges/steps. Icons may stay abstract for catalogue clarity but draw
  from the same shape/material family.
- **Multi-cell art** draws over the whole footprint (anchor + rotation aware), not a scaled
  up 1-cell icon. Shared art (`art: 'existing_id'`) still works and must inherit the same
  footprint/port semantics as its content definition.
- **Material palette:** part colours follow timber/iron/brass/copper/fabric/glass/bone/
  living green rather than rainbow category icons. Saturated colours are reserved for
  status, hazard, interactive highlights and emissive effects (fire, gauges, lights).
- **Per-instance variation:** a small deterministic seed per placement (from grid/world/
  provenance) drives tiny rotation/offset/shade/wear variation; it must not affect hit
  areas, collision or footprints. No sprite/tile rows of clones.
- **Animated overlays:** fire flicker, boiler puff, gauge needle, chimney smoke, rotating
  wheels/treads, pulsing ports, cat tail, flag and awning motion stay separate from static
  cached art. They use the shared wind vector where appropriate (one wind for flags, smoke,
  grass, laundry, cat tail).
- **Chassis and locomotion:** floor/frame material and pattern are visible in both readings
  (continuous deck in cutaway, hull band/plating outside). Wobbly wheels visibly rotate and
  wobble; treads scroll; fins paddle; stilts alter silhouette and step; hover lifts. When
  cheap and purely presentational, add a little frame personality: a slight hull lean into
  turns, a suspension/brake bob, frame-specific flex or rigidity. Do not alter handling.
- **Optional wear/history (M6):** soot above hot chimneys, fur on the bunk, mud near the
  door in wet biomes, battle scratches; derived from use/seed or stored cheaply. These are
  visual memory, not maintenance chores.
- **Workshop icons:** redraw the existing icon routines toward the material language but
  keep them legible at small sizes and consistent with part lookup/search/recents. The
  icon and world sprite may share geometry functions where practical.

## 6. Driver and cat

### 6.1 Derived navigation

- Derive a fine local navigation grid from covered cells, walkability and blocking edges
  (for example 4×4 subcells per cell, or another cheap resolution; tune for feel). A* runs in
  vehicle-local space on this small graph (the maximum deck is 7×5 cells, so this is
  trivial). Recompute topology on layout change; cache paths/targets until they change or
  the target moves.
- The driver has a small collision radius; direct-control walking (when the vehicle is not
  being driven manually) slides along blocked footprints/edges rather than passing through
  them. Outside, keep existing terrain movement.
- Path/node checks respect edge walls/doors; the cat may have jump links over low walls/
  railings/onto climbable parts; the driver cannot jump.

### 6.2 Driver behavior

- **Helm while driving:** when the vehicle is steering under manual or autopilot control
  (and the driver is inside), the driver should be at the helm station. Use the existing
  cockpit/helm as the station, or content-defined helm. Preserve the current manual-driving
  keys (`T` toggle, WASD driving) and the E/click step-out flow. The player must not fight
  two input schemes: manual driving = WASD controls the vehicle, not the driver; otherwise
  direct input walks the driver with collision.
- **Idle/authored routines:** when not driving, extend the existing authored vignettes into
  station-based choices: window seat with coffee, bunk nap, checking a hot machine/boiler,
  the step when docked, watering a plant, petting the cat. Selection can use time of day,
  vehicle state and available reachable stations; no hunger/energy/social meters. No
  punishment for absence.
- **Stations** are data on parts (§3.1): where to stand/sit, facing, pose, mood/vignette
  label. Multiple stations may exist; select deterministically from authored weights (day,
  time and seed) with an authored fallback. Keep the existing mood bubble / idle texts in
  the same voice.
- **Transitions:** walking between stations uses the nav graph, not teleport. When the helm
  becomes needed, the driver walks there promptly or is already there; if it is unreachable,
  layout validation should have prevented that. On load/recovery, relocate to the helm/door
  if needed with a log line.
- **Placement reactions:** if a part is placed/moved where the driver stands, move them to
  the nearest free cell and show a small reaction (step aside, grumble log line). If their
  current path/station disappears, re-plan to a valid station or just stand/walk.
- **Outside behavior:** harvesting, slingshot, walking home and stepping back in continue to
  work; entering through the door places them inside and paths them in. Do not break auto-
  return after inactivity or manual driving's requirement that the driver is inside.

### 6.3 Cat behavior

- The owned cat (from `meta.cat`) is a real agent on the deck, not a deterministic cell
  draw. Cat identity/adoption persists in `meta`; transient position/state does not need a
  save entry (on load, pick a valid perch from the current layout). If there is no cat, no
  cat agent.
- State machine at minimum: **walk → jump arc → settle (loaf/groom/sleep/pounce)**, with
  occasional wandering. It uses the same nav graph plus perch candidates and jump links.
  It must not teleport between frames; even a small jump has a visible arc and a shadow that
  stays on the ground and shrinks/fades.
- **Perch scoring:** warmth/coolness (hot/cold fields and network heat), sun/light at the
  current time (window seat/sunbeam), quiet (distance from noisy parts), elevation (cats
  like vault/bunk/crate tops, climbable perches), proximity to the driver and current
  comfort. Pick the best reachable candidate; if none, stay/choose a nearby valid floor
  cell; never choose an unreachable or occupied-solid perch. Re-score on state changes/day
  phase/layout changes, not every frame.
- **Reactions:** moving/removing the part under the cat makes it hop to the nearest safe
  cell with a `!`/tail flick; placing a solid part on its spot relocates it safely; if a
  favourite perch appears, it may wander there. The cat walks around the driver/parts and
  is Y-sorted/occluded like the driver. A cat napping on a warm boiler or vault top is a
  cheap "this is a home" signal; keep it gentle and optional, never a hazard.
- **Tone:** no health/needs; the cat never blocks gameplay or requires feeding. Town cats
  remain their existing separate system and are not merged into the deck-cat agent.

## 7. Networks

### 7.1 Primitives

Parts become small machines with **ports**, **buffers**, and **network state**.

- **Media:** `power`, `heat`, `fuel` — no more than three. Power is the first implementation;
  heat and fuel follow in the same milestone after power is proven. **Lift is derived** from
  heat/power and mass, not a fourth medium.
- **Connector families:** wires for power; pipes/ducts for heat and fuel. Visual connector
  art is drawn between coupled ports (the "gutters finally have a purpose"). Matching media
  is required to couple; incompatible ports do nothing and show as unconnected in the
  overlay.
- **Ports:** each port has a medium, direction (`in`/`out`/`bidir`) and a position on the
  part's footprint edge (or a side/slot for multi-cell parts). Per-port capacity is not
  modelled in this plan; machine supply/demand is what creates throttling and bottlenecks.
  Adjacent sources/sinks across a cell or edge boundary **auto-couple** when media and
  directions match. No freeform dragging. Longer or crossing runs use explicit conduit/
  junction/crossing parts placed in cells/edges (add them to content when needed).
- **Buffers:** every machine has small internal input/output buffers, sized in minutes of
  nominal demand rather than seconds (so checking in twice an hour shows a puzzle, not a
  crisis). Tanks add storage for fuel (and, if needed, heat buffers); storage parts are
  content. Tanks/buffers add weight/space and appear as objects. Stored fuel/heat contents
  persist in saves (with safe defaults) so a tank's contents survive reload; instantaneous
  power state and all topology are derived on load.
- **Topology:** for each medium, group parts connected through matching ports into connected
  components. Cache the topology; rebuild only when the layout/definitions/edges change.
  Per-tick, aggregate:
  - supply = sum of producer outputs (after their own fuel/heat/power needs and conditions),
  - demand = sum of active consumer draws,
  - throttle = clamp(supply / demand, 0, 1), with buffer smoothing,
  - storage fill/drain for fuel/heat buffers where applicable.
  No per-pipe flow, pressure or pathfinding. Buffered fuel tanks can feed connected consumers
  even when production is momentarily zero.
- **Standalone baseline:** parts that worked before keep working without a network at a
  reduced efficiency (target 60–80%, exact value per content/tuning) so the casual
  "plop it down and it works" feel survives. Connecting makes them efficient/full-rate.
  Higher-tier machines may declare that they require a medium, but content must provide a
  guaranteed, discoverable way to build that medium (starter/always-available boiler or
  recipe, multiple town sources), or a simple fallback. Never leave a run unable to progress
  because a random town didn't stock the missing piece.
- **Never fail:** running out of fuel/power/heat throttles or idles; the house coasts to a
  stop; no explosion, no bricked state, no permanent loss. Disconnected parts simply show
  standby/unpowered; status lamps and tooltips explain why. Idle consumers do not draw
  anything.

### 7.2 Media behavior

**Power (M5 first).**

- Producers: hamster wheel, boilers, solar, sails/windmill, etc., supply power (subject to
  existing fuel/weather/daylight multipliers).
- Consumers: traction/helm, active edge tools and weapons, processors, shields, comfort/
  environmental extras as annotated in content. Existing `power` values are a starting point;
  add explicit active draw fields where the old stat didn't distinguish idle vs active.
- **Priority ladder:** locomotion/helm first, then active defense/shields, then active
  tools/weapons, then processing, then comfort/extras. Allocate available supply down the
  ladder; consumers within a tier throttle proportionally. Idle consumers draw nothing.
  This deliberately improves on "everyone throttles equally" so idle weapons/processors
  cannot starve the drive; the bottleneck UI still names the limiting tier.
- **Speed** is derived from delivered traction power, total mass (including cargo and parts)
  and locomotion/terrain as today, replacing the simple global power pool as the source of
  truth. `powerMax` remains useful for display/back-compat but is derived from the network
  summary.
- Power is not long-term stored in this plan: use only small per-component smoothing (a few
  seconds of slack). Battery/storage parts are a possible later content extension, not a
  requirement to start playing.

**Heat (M5 second).**

- Hot machines and engines emit waste heat; consumers such as smelters/kilns/forges,
  fuel stills, greenhouses/cabins/comfort parts, and balloons draw heat. Ducts route it.
- Re-express the existing adjacency `hot`/`cold`/`noisy` bonuses as spatial fields with
  distance decay over the nav/grid graph; keep the familiar Inspector notes and values as
  the baseline. Routed heat can override/extend the local field; venting or ducting waste
  heat becomes a meaningful layout choice ("warmer cabin, noisier"). Do not make every
  existing adjacency suddenly depend on a new network before the player has it.
- Lift balloons keep their mass-reduction behavior; hot air/power heat can improve lift as a
  derived bonus. Do not add a separate lift medium/overlay.

**Fuel (M5 third).**

- Fuel is the existing `fuel` resource carried through a pipe network. Fuel-producing
  processes/machines (still/distiller/refinery-style parts) put fuel into connected tanks/
  buffers; fuel-burning engines/boilers with a fuel port draw from the network. Without a
  network, a producer falls back to the existing hold behavior and a burner draws from the
  hold as before, at standalone efficiency. Solid fuels (wood, spores, etc.) continue as
  direct `burns` resources unless a later content decision extends the medium.
- A minimal chain to test: a fuel producer → tank/buffer → engine/boiler → a capability
  (drive/range/power). The player should be able to see why the chain stops and fix it.

### 7.3 Derived stats and existing systems

- `computeStats`/derived layout output must expose both per-part records and network
  summaries: available/used power, heat supply/demand, fuel stored/burn rates, throttled
  components, bottlenecks, station/occupancy data.
- Existing resources, coins, town trade, auto-sell, collection limits, cargo, locker and
  salvage semantics are unchanged. Network changes must not silently drain cargo-style
  resources in surprising ways: draws happen only for active/processing parts and are shown
  in per-minute rates; buffers give visible forewarning.
- Existing content with `burns`, `process`, `power`, `weapons`, `harvest` gets sensible
  defaults: standalone baseline where applicable, explicit ports added progressively (parts
  with no ports still function standalone). Existing `process` machines keep drawing their
  solid inputs from the hold as today and putting solid outputs into the hold. A
  fuel-producing machine may be given a fuel port/tank connection that routes that liquid
  fuel into the fuel network instead of the hold. Solid resources never travel through
  pipes, and there is no second hidden cargo system.
- Solar, wind, daylight and terrain multipliers remain authoritative for their producers;
  network supply reflects those dynamically.
- Combat, harvesting, shield drain and touch interactions use the delivered/throttled
  values, with statuses visible in the Workshop/Inspector. No combat or harvesting system
  should silently ignore a throttled state.

### 7.4 Offline, saves and preview

- New buffered media/tank contents are saved with safe defaults; on load, recompute
  topology from the layout and validate/repair components. Bump `SAVE_VERSION`.
- `applyOfflineProgress` remains the only away-time path. Ensure the normal per-second rate
  sampling reflects the actual network throughput (including throttling and buffer draws) so
  away time credits what production would have yielded within existing caps. Do not run a
  separate offline network simulation. Test that save/load and away time do not double-credit.
- Title-screen preview can display the vehicle and network visuals (lamps, pipes) but must
  not mutate network buffers, trigger the completion flourish, write saves, or grant family
  events until `beginPlay()`.
- `applySave`/load must tolerate missing ports/buffers on current/older parts gracefully;
  current saves round-trip with the new fields written.

## 8. Progression, crafting and expansion

### 8.1 The loop

1. Harvest/scavenge raw resources (existing).
2. Produce and use existing refined goods (`metal`, `glass`, `rope`, `gears`, `fuel`)
   through a small processing/refining chain at home and the machine network.
3. Craft better parts/upgrades at home from refined goods plus known blueprints; towns can
   still sell blueprints and finished parts, and finds/gifts still happen.
4. Gain a capability: better travel/range, more cargo or power, stronger repairs, powered
   harvesting, better comfort/lift, access to new regions/resources.
5. Discover another resource or blueprint and branch/improve the chain. Different homes end
   up visibly/structurally different (a refinery barge, a smithy, a greenhouse caravan).

Full self-sufficiency is not the goal. A few closed loops add meaning and layout character;
trade remains valuable for everything a particular home does not make, and towns remain part
of the loop rather than something the factory replaces.

### 8.2 Fabrication, blueprints and guarantees

- Keep the existing blueprint/locker model: a blueprint is knowledge, a part is a physical
  owned item, fitting is placement. Add a `craft`/recipe path that consumes refined
  materials (and optionally a small tool/machine condition) to produce a finished part in
  the locker. Basic/starter parts remain accessible; new advanced parts can be crafted
  instead of bought.
- Existing direct-fit/buy/found paths should not be removed without a replacement; players
  who own a finished part can always install it without the blueprint.
- Unfit/move remain free; salvage stays half-refund with confirmation. Crafting fallbacks/
  alternatives must exist so a critical capability cannot be gated behind a single random
  town's stock. Prefer several blueprint sources (biomes/towns/landmarks) plus a basic
  recipe always available, rather than an RNG wall.
- Do not explode every machine into tiny craftable parts. Keep a recognisable machine as one
  content item where that is clearer, and express upgrades where they create useful
  decisions — larger tank/buffer, higher efficiency/throughput, better insulation, extra
  ports/upgrade modules. Structural pieces (hull/frames, walls/floors/doors), functional
  machines, and network pieces (tanks/generators/junctions) stay distinct kinds of content
  so combinations grow from a small catalogue rather than hundreds of near-duplicates.
- Progression "ages" can be presented as loose capability labels/discoveries, but the
  underlying unlock is data-driven by recipes/capabilities, not a hard sequential tier gate.
- Expansion rows/columns and the rear alcove remain; make expansion costs include refined
  materials at a tuned point in the progression, with visible staging (plating/bolts,
  scaffolding/dust, brief growth animation). Do not turn it into a fail-able timer; it
  completes immediately once paid (visual staging can play out without blocking). Keep the
  current first-alcove affordability target in mind.
- Attachable shaped hull bays/non-rectangular decks are deferred until after this loop is
  proven. The rectangular grid, footprints and edges are the scope here.

### 8.3 Domestic layer and history (M6)

- Quarter-cell **dressing props** (mugs, books, lamps, pots, plant pots) sit on free floor
  cells, stat-free, to make the home feel lived in and allow "Animal Crossing clutter"
  without obstructing the functional grid. Dressing has its own small placement mode/overlay,
  decorative pass-through for pathability/occupancy, and its own saved layer.
- **Stretch within M6 (not completion-blocking):** family heirlooms/mementos displayed as
  dressing props using existing family history/meta data, and derived wear traces
  (soot/fur/mud/scuffs, garden growth, patched bits). Wear is derived from use/day/biome/
  seed where possible so it adds visual memory without maintenance or save complexity.
  Both are nice-to-have polish after the required M6 work.

## 9. UI, legibility and feedback

- **Workshop placement:** show footprints, rotation, covered cells, walkability, edge
  walls, ports/connection preview, predicted stat/network changes, and clear refusal reasons.
  Previewing must not mutate the real game or fire events. The player must be able to rotate
  a multi-cell/edge part before placement with a visible control (and/or a documented key
  such as R), and switch to edge-wall placement explicitly; do not hide essential placement
  behaviour behind an undiscoverable shortcut.
- **Network overlay:** one medium at a time, toggled from the Workshop/workbench; show port
  nubs/connectors, direction pulses, buffer bars and status lamps (green running/connected,
  amber throttled/standby, red starved/blocked/no input). Keep the default view clean; do
  not permanently clutter the world with pipe diagrams.
- **Rates:** display per-minute rates consistently with the current UI conventions.
  Inspector/part tooltip: current rate vs nominal, buffer level, active status, what it is
  waiting for. System/Workbench summary: per-network supply/demand, stored amount, throttle,
  and **bottleneck finder** ("Smelter line at 62% — bottleneck: Steam Boiler"; can jump/
  select the limiting part). A small status lamp on the world part too, so the problem is
  visible while driving.
- **Statuses:** direct, cozy voice: "waiting for iron", "output tank full", "engine starved
  of fuel", "network connected, not enough power", "standalone mode — connect for full
  rate". Keep them concise and not nagging; no modal interruptions or attention demands.
- **World-level visibility:** animated pipes/wires, gauges, smoke, heat shimmer/glow, moving
  machinery, soot/wear and the driver occasionally checking a gauge make the machine legible
  without opening menus. Roof-on leaves window/light cues; cutaway shows interior details.
- **Layout feedback:** placement thud/dust/creak, deck dip/jiggle for heavy parts, parts
  shifting/settling, cat `!`, driver grumble/step-aside. Completion flourish (once): lamps
  light in sequence, boiler whistles/puffs, chimney smoke thickens, wheels lurch, cat jumps.
  Use existing `sfx`, particles/popups/log lines; no asset files.
- **Settings/controls:** add Roof mode (Auto/Closed/Cutaway) and any overlay toggle to the
  existing settings/panel prefs. Respect `settings.clouds`, particles, shake, sound and
  the UI-hidden (`H`) mode; keep the game playable at narrow widths.

## 10. Persistence, preview and idle safety

- Saved run additions (at least): orientations, edge layer, dressing layer, stored fuel/heat
  buffer contents, new blueprint/recipe knowledge, and the roof-mode preference in the
  persisted panel prefs. `freshMeta`/`normalizeMeta` for any family/meta field. Every field
  gets a safe default on load and a write in `sim/persistence.ts`; bump `SAVE_VERSION`. Keep
  current save export/import (`format: "wanderhaus"`), the localStorage keys, and current
  saves round-tripping.
- Validation/repair at load: unknown part/content ids, overlapping footprints, orphan edges,
  out-of-bounds items, missing ports. Repair to a consistent layout without silently losing
  the player's owned parts where possible (return invalid items to locker or repair in place
  with a log). Test save → reload → save symmetry.
- One-shot guards: completion flourish per network/layout per run; folded/retired guards
  stay; preview must not set them or trigger family events.
- Idle safety: all network/media buffers resolve over time; unconnected standalone behavior
  keeps the game recoverable; empty tanks/fuel simply throttle/coast; auto-resume/park and
  offline credit continue to work. No new offline function.

## 11. Performance budgets

- Deck ≤ 7×5 cells; layout/topology/path computations are tiny and must run only on change
  events, not per frame. Per-tick network math is O(number of parts/ports), not per-pipe
  flow.
- Cache derived placement/nav/station/network data; invalidate explicitly on workspace
  actions, load, expansion, frame/loco changes. Do not recompute `computeStats`-heavy
  previews every frame; React UI still repaints at 200 ms.
- A* paths are cached and re-run only on target/layout changes; cat scoring runs on a timer
  or state change, not each frame.
- World drawing uses cached sprites/shadows from the rendering spec; station/occupant
  updates should not allocate per frame or spawn new canvases.
- Adding all features must keep the frame budget and smoke tests valid; if a network UI
  overlay adds draw cost, draw it in the Workshop canvas/overlay path, not in the hot world
  render, unless toggled.

## 12. Verification and acceptance

- Existing suites (`npx tsc --noEmit`, `npm run build`, harness `check`/`smoke`, and
  `home`, `home-life`, `parts`, `locker`, `workorder`, `world-health`, save scenarios) stay
  green, with tests updated where the old assumptions (free movement through anything, one
  cell per part, door as a plain cell) intentionally changed.
- New browser scenarios:
  - `test/home-physics.mjs`: multi-cell placement/rotation/overlap, edge walls/door,
    helm/door reachability refusal, driver path around a vault and through the door, direct
    input collision, occupant relocation, cat walk/jump/perch/no-teleport, no console/page
    errors.
  - `test/factory-network.mjs`: auto-coupling and explicit conduits, power priority and
    throttle, heat/fuel chains, buffer/tank behavior, bottleneck readout, standalone
    baseline, derived speed/stat changes, save/load round-trip, offline rate consistency.
  - `test/factory-progression.mjs`: crafting a part from refined materials, fallback/
    blueprint guarantee, expansion project, dressing/heirloom where implemented, preview
    side-effect checks.
- Use the `?debug=1` / `window.__wanderhaus` hooks for deterministic setup (time, layout,
  parked state, clocks). Add small read-only debug accessors if needed; no visible debug UI.
- Visual acceptance for vehicle/shell/occupant/part art is by fixed screenshots and review
  against §4–§5; numeric checks should cover state/invariants rather than pixel-exact art.

## 13. Explicitly deferred or optional

- Belts, item-level logistics, fluid pressure/pathfinding, per-pipe throughput loss,
  freeform wire routing.
- More than three media, or a fourth lift overlay.
- Non-rectangular hull bays/shaped decks; full side-view dollhouse.
- Needs/survival meters, scheduled crew shifts/employment simulation, stowaway interior
  management (unless added later as its own small plan).
- Procedural audio overhaul; it may stay with the existing WebAudio blips.
- Optional spatial bonuses (cosy nooks, sealed storage) once occupancy/pathing are stable;
  they are not prerequisites for the plan's completion.
