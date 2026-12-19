# Rendering, lighting and atmosphere spec

**Status:** planned technical design. Implementation detail for
[PLAN.md](PLAN.md) milestones M0–M2 and M6. Where numbers are given they are tuning
starting points; verify them against fixed captures and the frame budget rather than
treating them as sacred.

Related: [vehicle-factory-spec.md](vehicle-factory-spec.md) for geometry, occupancy,
occupants, sprites and networks.

## 1. Why the current renderer reads flat

The current art has a lot of charm; the problem is not a lack of detail but how the scene
is lit, layered and ordered. Concrete holds in the code:

- **One flat darkness rectangle.** [worldRender.ts](../../src/game/render/worldRender.ts)
  paints the entire night as a single `source-over` fill (`rgba(14,18,52,night)`) and then
  adds `lighter` radial blobs. It looks like a lilac veil over the scene, and overlapping
  blobs wash out roofs and canopies.
- **One dot for headlights.** The same renderer's headlight is a single radial gradient at
  a point ahead of the bumper. There is no cone, no beam split, no occlusion by anything.
- **Fixed oval shadows.** [primitives.ts](../../src/game/art/primitives.ts)'s `drawShadow`
  draws a dark ellipse under each object, independent of the sun and height. Trees, houses,
  residents and the vehicle each draw their own shadow in their own body pass, so shadows
  cannot be ordered under everything else.
- **Incomplete depth ordering.** Nodes are sorted by Y, then town parts are appended, then
  the vehicle is drawn last. The vehicle therefore always sits on top of Mossford. Shadows
  are not a separate pass, and town ground/props are not separated.
- **Stacked cloud circles.** [worldRender.ts](../../src/game/render/worldRender.ts) draws
  each cloud's circles twice at partial alpha, so overlaps produce visible Venn rings and
  cover the play field instead of living on the ground.
- **Terrain artifacts remain.** [world.ts](../../src/game/world/world.ts)'s `buildChunk`
  still applies per-tile `tj` jitter (faint 16×16 checkerboard), its motif pass looks up the
  un-warped tile array `ter` instead of the resolved per-pixel biome (rectangular motif
  borders), and [worldRender.ts](../../src/game/render/worldRender.ts) draws chunks with a
  `CHUNK_PX + 0.5` overlap (possible seams at fractional zoom/DPR).
- **Mixed visual languages.** 1px noisy specks and smooth vector shapes coexist; saturated
  icon colours compete with emissive-like elements. The art is also drawn procedurally every
  frame, including many path operations for static shapes.
- **Floating glow discs.** Some glowing nodes draw a flat translucent circle rather than a
  soft falloff; the same "additive blobs" pattern recurs in lighting.

The rendering review's proposed fixes are adopted in this spec: a half-resolution
ambient lightmap with `multiply`, emissive pass, cached silhouette shadows, a global sun
direction, grouped cloud shadows, terrain cleanup and a real beam-occlusion step.

## 2. Art direction, scale and sprites

### 2.1 Style bar

- **Style:** crisp storybook miniature / cozy diorama, seen from above. Clean, readable
  silhouettes, 2–3 tone cel-like shading, dark outlines tinted warm (deep moss, umber,
  indigo) rather than pure black.
- **Materials:** group parts and buildings by material family — timber, iron, brass/copper,
  fabric/rope, glass, bone, living green. Reserve saturated colours for interactive
  highlights, danger, and light/emissive sources.
- **Ground:** broad, low-frequency colour/value variation and clustered motifs (small grass
  blades, pebble clusters, leaf drifts). No random 1px static, no per-tile checkerboard.
- **Depth:** top-down world, upright object sprites, screen-space extrusion and directional
  shading. No isometric/3D projection.
- **Life:** tiny, specific traces (soot by a chimney, patched roof, hanging pot, smoke,
  glow, movement) are preferred over adding more abstract symbols.

### 2.2 Scale

- Keep the logical grid cell at **9 world px** (`CELL` in
  [constants.ts](../../src/game/core/constants.ts)) and keep the existing zoom steps in
  [input.ts](../../src/game/sim/vehicle/input.ts). Do not change world scale in this
  overhaul; that would retune collision, ranges, speed and town proportions for no visual
  gain.
- Calibrate within that unit: a driver roughly 7–8 world px tall while inside the house, a
  cat about half that, machine/heavy parts tall enough to occlude a driver when drawn in
  front, houses and trees clearly larger than the residents. Confirm at zoom 3 and 5 and at
  DPR 1/2.
- Scale and material tokens live in a small shared `art`/palette module rather than being
  scattered as literal colours. The palette must be usable by both the 2D art routines and
  the lighting compositor.

### 2.3 Sprite cache

Static art should be drawn once into a small offscreen canvas, then stamped with
`drawImage` each frame.

- A small bounded cache keyed by draw kind + variant + quantised size (and seed where
  variation matters). Start with the hot static shapes: trees/nodes and vehicle part
  bodies, then buildings/residents if profiles justify it.
- Render cached sprites at **2× internal scale** (or a device-appropriate scale) and draw
  them down for crisp results at the high zoom steps.
- **Animated layers stay procedural** and draw over the cached body: sway, glow pulses,
  eyes/blinking, rotating gears/wheels, smoke, fire, flags, bubbles, drifting parts of
  objects. Do not bake animation into the cache.
- Derive **silhouette masks** from a sprite's cached alpha: fill a same-size canvas with the
  shadow tint using `source-in` (or draw alpha then apply the tint), cache separately.
  Nodes whose shape is mostly height-0 ground cover should not get long masks.
- Cache entries are LRU-evicted with a hard count/byte cap and are cleared when the world
  seed changes. No per-frame canvas creation outside initial allocation/resize.
- Do not attempt to cache entire towns unless profiling shows it is the hot spot; static
  per-house/per-prop sprites and the ground-layer split are the first step. If zoomed-out
  scenes still show cost, simplify detail at the furthest zoom steps with cheaper cached
  variants rather than dropping shadows entirely from the mid-range.
- Where a custom-drawn sprite cannot easily be generated from an existing draw routine,
  extract the static shape into a draw function that can render into either the main
  context or a cache context. Animated details are separate overlay functions.

### 2.4 Frame hygiene

- Reuse scratch arrays and canvases; avoid per-frame closures for the sorted draw list and
  per-frame gradient creation for every light. See §8.
- Keep `imageSmoothingEnabled = false` for the pixel-scale world draw, temporarily enabling
  smoothing for upscaling the low-resolution lightmap and only restoring it after.

## 3. Time of day, ambient light and emissives

### 3.1 Two clocks, one time

- **Gameplay clock:** leave `Game.daylight()` and `dayPhase()` semantics alone for solar
  output, critter behavior, town routines and other gameplay. Those systems depend on the
  existing thresholds.
- **Visual clock:** add a pure `skyState(time)` (or equivalent cached accessor) using the
  same phase as `clockString()`:
  - `ph = (time / DAY + 0.15) % 1`
  - displayed hour `h = (ph * 24 + 6) % 24` (so the existing clock maps sunrise to ~06:00
    and sunset to ~18:00)
  - While the sun is up (`h` between 6 and 18), let `theta = (h - 6) / 12 * π`,
    `sunDir = (cos theta, sin theta)` (east → south → west in screen coordinates),
    `elevation = sin theta`. The sun's light comes from `+sunDir`; shadows point along
    `-sunDir`.
  - Clamp the elevation used for shadow length to a small positive angle (for example
    ~12–15°) so shadows reach a finite length and stop growing beyond the cap.
  - Below the horizon, blend to a cool **moon** state: low-intensity ambient, faint cool moon
    shadows in the opposite direction (alpha capped well below daytime), and let lamps and
    headlights carry the scene.
- `skyState` returns at least `{ phase, hour, elevation, sunDir, shadowDir,
  shadowLenFactor, ambient, shadowColor, shadowAlpha, daylightVisual, emissionStrength,
  moonStrength }`. Avoid allocating a fresh object if it is called many times per frame;
  cache per frame/time slice.

### 3.2 Palette ramp

Indicative palette (tune with captures; always test against real sprites, not swatches):

| Period (clock) | Ambient multiply | Cast shadow | Emissives / notes |
| --- | --- | --- | --- |
| Dawn ~05:30–07:00 | cool rose-lavender to soft apricot (`#d8c6d8` → `#fff0df`) | cool violet-blue, ~0.22–0.28 alpha, low angle | town windows fade out, a few lanterns still on |
| Day ~07:00–16:00 | neutral warm white (`#ffffff`/`#fffaf2`) | neutral cool slate, ~0.25–0.30 alpha, short | emissive window glow subtle/off; strong clear silhouettes |
| Golden hour ~16:00–18:30 | warm amber-peach (`#ffe0bd` → `#ffc09a`) | violet-indigo, ~0.30–0.38 alpha, long | warm rim light; lamps and windows begin to light |
| Twilight ~18:30–20:00 | lavender to deep blue (`#777cab` → `#3d4a76`) | cool indigo, ~0.26 alpha fading | town/vehicle lights clearly on; headlights active |
| Night ~20:00–04:30 | rich deep blue-teal (`#25355a`-ish, not grey) | faint cool moon shadow, ~0.16–0.22 alpha | every light source and window glows; stars/weather sky above |
| Pre-dawn ~04:30–05:30 | blue day mix fading toward dawn | fading | lights linger, then switch off |

Rules:

- Do not use a flat, desaturated dark rectangle. The night ambient must be a deliberate
  blue/teal, and warm lit areas should pop against it.
- Keep daylight neutral enough that green grass and painted materials still read; the
  golden-hour warmth comes from a controlled tint, not by turning everything orange.
- Interpolate smoothly in time between the keyed states.
- Shadow colour comes from the current ambient state, not `rgba(0,0,0,a)`: crisp cool
  shadows at noon, violet-indigo at sunset, deep indigo at night, always low-alpha enough
  to read.

### 3.3 Low-resolution ambient lightmap

Replace the flat night fill with a single lightmap composite:

1. Keep a reusable offscreen canvas `lightCanvas`, sized to roughly 0.25–0.33 of the
   backing-store resolution, capped by the pixel budget in §8.
2. Fill it opaque with the current ambient colour (the multiply colour). At high noon this
   may be near-white; if the map is effectively all white and there are no meaningful
   lights, skip the composite.
3. Draw light pools into it with additive (`lighter`) soft radial sprites: cached white/
   coloured falloff sprites stamped/scaled, not a newly created gradient per light. Warm
   lights (amber/peach) raise their channels toward white; cool moon/ambient fills the dark
   channels.
4. Temporarily enable smoothing on the main context, draw the lightmap over the rendered
   world/composited ground+bodies with `globalCompositeOperation = 'multiply'`, then restore
   smoothing and composite mode.
5. Run the **emissive pass** after this composite (see below), drawing light cores,
   windows, embers, beam lenses, projectiles and glow sprites with normal/`lighter`
   compositing so they are not darkened by the multiply.

Notes:

- Because the lightmap is low-resolution and bilinear-upscaled, smooth pools and light
  falloff are nearly free; a full-resolution canvas would spend fill-rate for no visible
  gain.
- A world light is not just brightness: keep a small per-frame descriptor list (or draw
  immediately from the culling pass) with position, radius, colour, intensity and
  kind. Sources: headlights/spill, vehicle cabin/window/interior lamps, town lamps and
  plazas, watch lanterns, lit house windows, glowing nodes, camps/lighthouses/portals,
  weather-observer lights, avatar lantern if any, fire/explosion glows. Cap and prioritise
  by distance to camera/focus.
- **Roof-on vehicle:** interior lamps are hidden, but warm windows and door glow remain as
  spill; roof map and exterior silhouette light accordingly. **Cutaway:** interior lamps
  pool on the deck and the driver/cat are lit by them.
- **Preview/title screen:** draw the visual lighting normally; do not trigger gameplay
  events (see PLAN.md).
- The time-of-day lightmap must also handle biomes at night (e.g., crystal or firefly
  ambience). Treat biome ambient as additional lights/particle colours, not a second
  darkness layer.

### 3.4 Emissive pass

After `multiply`, draw small, bright, intentionally designed elements so they read as light
sources rather than lit surfaces:

- Window panes and door windows (warm amber at dusk/night), lantern cores, headlight lenses
  and hot centres.
- Glowing crystals/mushrooms/meteors, campfires, lighthouse lamps, weapon/telemetry glows.
- Fireflies, sparks, bullets/tracers, beams/bolts and some particles (with ambient tinting
  where they are meant to be world particles rather than light).
- Soft glow halos come from cached additive glow sprites, not per-frame gradients with
  arbitrary blurs. Keep bloom subtle; no full-screen blurs or `filter` effects.
- Prevent random over-bright overlays by scheduling emissive sources from the same list as
  the lightmap sources (so a bright sprite has a plausible pool and vice versa).

## 4. The frame pipeline

Proposed order per frame (implementable incrementally; M0–M2 cover the visible changes):

1. **Frame state:** compute camera, view rect, `skyState`, quantised light palette; reuse
   scratch arrays. Cull and collect visible entities/casters/lights once.
2. **Ground layer:** draw baked terrain chunks (seamless; §6) and all ground-only town
   pieces (fields, roads, plaza/apron, worn ground), plus any baked ground decals. Water
   base and shoreline overlays live here.
3. **Ground shadow layer:** cloud shadows; cast sun/moon shadows for visible casters;
   contact AO under bodies. These draw on the main canvas, before any bodies, so shadows
   never cover roofs/occupants that are drawn later.
4. **Body layer:** one Y-sorted pass over world nodes/trees, town props/buildings,
   residents, cats, mobs, pickups if treated as world objects, and the vehicle composite.
   Tall vehicle parts, occupants and doors sort by world-space base Y within the vehicle
   composite (see vehicle-factory-spec §4). Apply directional shading/extrusion and occluder
   fade here (see §5). Flying mobs/projectiles can follow.
5. **Lighting composite:** ambient lightmap `multiply` (§3) at low light; then emissive pass
   (§3.4).
6. **Effects and overlays:** beams, bolts, projectiles, particles, smoke, ambient weather,
   sky effects (aurora/meteors) in screen space; then popups and the off-screen target
   arrow in screen space. Additive/tracer effects should stay bright; ambient particles can
   be lightly tinted by the current palette.
7. **UI** is React over the canvas as today; no change to the 200 ms UI cadence.

This pipeline requires two structural changes:

- `drawTown` currently draws ground and returns props all at once. Split it (or add a
  ground-only function) so fields/roads/plaza can be drawn before shadows and props can join
  the single body sort. The vehicle joins that body sort as a composite. Nodes/trees join
  the same sort instead of being a separate pre-pass.
- World arrays used for rendering (`viewNodes`, visible towns/residents, etc.) become the
  single source for casters/lights/sort order. Avoid multiple full scans per frame where one
  pass can collect. Reuse/cached scratch structures; avoid closure-heavy sort items if they
  show up in profiling.

## 5. Cast shadows, height and occlusion

### 5.1 Shadow model

- Each caster has a **base point** (where it meets the ground), a **height** (in cells/world
  px per content data; tall things and roofs are taller), and either a cached silhouette or
  a simple footprint shape.
- **Length:** shadow reach scales with height and sunlight angle:
  `shadowLenFactor = clamp(cot(elevation), 0.45, 4.5)`, so noon shadows are compact and
  sunset shadows are long but bounded; a global art factor can tune the overall scale.
  Direction is `-sunDir`. The moon state uses a low shadow alpha, never competing with
  headlights.
- **Silhouette casters** (trees, big trees, pines, rocks, town houses/roofs, big vehicle
  parts/roofs): project the upright cached silhouette onto the ground with an affine
  transform where each sprite row's height above the base offsets it along `shadowDir` by
  `height × cot(elevation)`. Keep the base row anchored at the object's base so the shadow
  never detaches. This yields leafy, tree-shaped and roof-shaped shadows rather than
  stretched ovals.
- **Simple casters** (residents, driver, cat, small parts, low props): a small flattened
  directional footprint/ellipse offset along the shadow direction, length proportional to
  height, tinted from the palette. These do not need silhouette caches.
- **No shadow:** rugs/ground decals, grass, flowers, water-only things, particles.
- **Contact AO:** every grounded object gets a small, tight, dark soft ellipse/grounding
  area at its base, independent of the sun. It is not a substitute for the cast shadow; it
  is what keeps objects from floating when shadows are faint or the sun is overhead.
- **Airborne things** (jumping cat, lobbed stones): the cast shadow stays at the ground
  projection and shrinks/fades with height while the sprite arcs; this is cheap physicality.
- Shadow alpha/tint is a palette value per time of day and is applied while drawing cached
  masks; do not allocate a new tinted mask per time change (draw with alpha and a palette
  colour, or cache per keyed time-of-day bucket if needed).

### 5.2 Directional shading and extrusion

- The upright object sprite itself gets a subtle **lit side** and **shaded side** according
  to the quantised sun direction (8 directions is plenty): warm/light rim on the side facing
  the sun, a cooler/darker side opposite. Trees get this on their canopies, buildings on
  roofs/walls, machines on casings. Cache directional variants where cheap, or overlay a
  small cached highlight/shade shape; do not recompute dozens of gradients per sprite each
  frame.
- Add a **screen-space extrusion band** of darker material at the bottom of tall parts
  (thickness related to height) and top-edge highlights. This works with the vehicle rotating
  freely because the extrusion is always toward screen-down, which reads as upright in the
  top-down camera. It does not need an oblique projection of the grid.
- No isometric projection, perspective warp or 3D geometry pass in this plan.

### 5.3 Y-sorting and occlusion

- Sort all body-layer items by **world-space base Y** (larger Y = closer to camera, drawn
  later). For the vehicle composite: the deck/floor is drawn first as the base; tall parts,
  walls/doors, driver and cat are sorted by their **world-space** base Y (convert their
  local anchor through the vehicle transform, add height/level as appropriate), and edge
  elements sort by their edge midpoint's world Y. This keeps occlusion working while the
  vehicle rotates.
- The vehicle as a whole joins the world Y-sort by its base/centre Y; a tree or house whose
  base is in front of the vehicle is drawn after it and can occlude it. This fixes the
  current "vehicle always on top of town" artifact. Finer interleaving of individual vehicle
  parts with world objects is unnecessary.
- **Occluder fade:** when a tall roof/canopy drawn after the focal vehicle/occupant covers
  most of its screen rect, reduce that occluder's roof/canopy alpha (e.g. 0.35–0.45) for
  this frame and restore it after. This keeps the player readable in a town or forest. The
  vehicle's own roof fade/cutaway is a separate, context-driven state
  ([vehicle-factory-spec §4](vehicle-factory-spec.md#4-shell-interior-and-view-state)).
- Residents/cats/mobs should be placed in the same world sort; no more "everything then
  vehicle" ordering. Pickups, projectiles and particles remain in the effects/accent passes
  (they should stay legible and glowing).

## 6. Terrain, water and clouds

### 6.1 Chunk baking and seams

- Remove the `CHUNK_PX + 0.5` overlap when drawing chunks; add an exact 1px bleed if needed
  at fractional zoom/DPR. The world camera transform and chunk edges should resolve to clean
  device pixels at every zoom step. Verify at DPR 1 and 2 and at the existing zoom levels.
- In `buildChunk`, stop using the per-tile `tj` jitter as the primary ground variation;
  replace it with a low-frequency, continuous noise term (and let biome `jitter` remain a
  subtle, broad colour shift). Use per-pixel resolution for the variation where the chunk
  is already computed per pixel.
- Make the motif pass use the **resolved per-pixel biome** (the `biomeFromFields` result used
  for colour), not the un-warped `ter` tile array. To keep this cheap, store a compact
  biome-index/row buffer while computing the pixel image (or run motifs in the same pass),
  so motifs cannot form rectangles at biome borders.
- Reduce or remove legacy 1px noise specks from
  [textures.ts](../../src/game/world/textures.ts) in favour of the existing clustered
  `motifs`; if a biome has no motifs, add a small, coherent one. Keep the broad biome
  colour fields and current biome distribution unchanged (gameplay `terrainAt` stays the
  same).

### 6.2 Water and ground polish

- Keep baked water colours, but add a cheap animated shore shimmer (precomputed shore mask
  or simple scrolling highlight bands) and a soft wet-edge/foam lip so water reads as wet
  and moving. Do not add a per-pixel physics sim.
- Ground roads/fields stay baked; town ground becomes a ground-layer pass (§4) so shadows
  can fall across it. Worn ground/edges should read as terrain, not translucent overlays.
- Clustered ground motifs should have slight biome-appropriate tone variation but not
  compete with entities.

### 6.3 Clouds and weather

- Each cloud keeps its existing simulated shape/parts, but its puffs are rendered **once**
  into a small cached offscreen canvas at full opacity; no per-circle alpha stacking.
- Primary use: draw that shape as a soft, low-alpha **cloud shadow** in the ground shadow
  layer, offset slightly ahead of any visible cloud motion, drifting with wind. This gives
  the landscape scale and motion without blocking gameplay.
- If a high-altitude white wisp is kept (respecting `settings.clouds`), draw it as a single
  very faint, screen- or world-space layer with the same cached cloud shape; do not draw
  overlapping translucent circles.
- Weather visitors' sky FX (`drawSkyFx`: aurora/meteors) stay above lighting as screen-space
  effects. Ambient biome particles draw in the effects pass with palette tinting.

## 7. Headlights and beam occlusion

### 7.1 Emitters and beam shape

- Two emitters at the front corners of the chassis in local space, transformed by the
  vehicle angle; each has a forward-biased cone (roughly 20–30° half-angle, tuned) with a
  soft angular/radial falloff. A short, dim close-range spill light around the front bumper
  keeps nearby ground readable when beams are narrow.
- Typical beam reach ~140–200 world px (tune against zoom and vehicle size); the beam
  should visibly reach into an unlit forest without lighting the whole screen. Use a broad
  additive pool in the lightmap and a slightly different geometry for the beam mask.
- Headlights are active while driving in low light; parked/low-need states use a dim short
  spill/marker light instead of full beams. The vehicle's own lights (cabin/window) are
  independent, and windows remain visible from outside while the roof is on.
- Beam rendering should not depend on the camera angle: define cones in world space, then
  build the screen-space beam map in the same transform/camera space as the lightmap.

### 7.2 Occlusion by trees, rocks and buildings

- Candidate occluders come from the same visible-node/town data already collected for the
  frame, restricted to **solid** shapes only (trees, big trees, pines, palms, rocks, ruins,
  crystals/cacti where appropriate, house walls/roofs, watchtowers, etc.). Ignore grass,
  flowers, flat decals, residents, mobs, vehicles' own parts and tiny props.
- Do a cheap cone-range/angle broad phase first; cap the set (for example 32 nearest
  relevant occluders) so moving through dense forest stays cheap. Trees use a canopy radius
  per shape/size; buildings use their planning footprint or a coarse circle/AABB around the
  base, sized from the settlement plan/town art data.
- For each occluder, cast a **shadow wedge** from the emitter: compute tangent angles to the
  occluder from the lamp, start the wedge at the occluder's near distance and extend beyond
  the beam range. Cut the wedge out of the beam mask with `destination-out` (or accumulate
  a visibility mask and multiply). Draw a narrow full-strength core plus a slightly wider,
  lower-alpha penumbra for softness; do not use expensive canvas blur filters.
- The beam map and its occlusion mask should be built in a small reusable offscreen canvas
  sized to the beam/lightmap budget, then composited additively into the lightmap. Tree
  trunks/canopies and houses should visibly chop the light into moving shadow fingers as
  the house turns.
- Lighthouse beams/campfire beams may reuse the same wedge helper if cheap; they are not
  required for the headlight milestone.
- Optional polish after the core works: a few dust/pollen/firefly motes that are bright
  only inside the beam and are clipped by the same visibility mask. This is atmospheric,
  not a requirement.

### 7.3 Interaction with the rest of the lighting

- Lighting order remains: world and sky-lighting composite first, then beams added into the
  lightmap before the single `multiply`, then emissive lens/flare/glow after. Do not draw a
  beam as a raw translucent polygon over the final image (it would look like fog and ignore
  the ambient palette).
- The headlights must not pierce walls: buildings are occluders, and the vehicle's own hull
  is excluded from occluding its own beam. Check the beam start point is outside the hull or
  clip appropriately.
- At dusk when lights first come on, fade intensity with `emissionStrength` so evening reads
  as a gentle transition.

## 8. Performance budgets and instrumentation

These are engineering targets for the Canvas 2D implementation, not promises for every
device. Measure on the harness machine and report numbers with each visual milestone.

### 8.1 Budgets

| Item | Budget / rule |
| --- | --- |
| Frame pacing target | 60 fps at 1280×720 CSS, DPR up to 2; aim for median frame time well under 16.7 ms and avoid p95 spikes above it. Measure update + render; compare each milestone with M0. |
| Lightmap | One reusable canvas. Roughly 0.25–0.33× backing resolution; cap longest side ~800 px and total pixels ~0.35 MP (reduce scale for very large backing stores). No per-frame allocation. |
| Light pools | At most ~64 visible/important lights per frame; cull by view/distance; use cached soft-glow sprites, not a fresh `createRadialGradient` for each pool each frame. |
| Beam map | Reuse one low-resolution canvas/scratch. At most one or two active headlight beams; cap occluders to a few dozen nearby; only run when low light and the vehicle is visible. |
| Shadows | One `drawImage` per silhouette caster; simple shapes are cheaper. Cull with a margin equal to the maximum shadow length. Do not clip per-caster with expensive paths unless profiling proves it necessary. |
| Sprite cache | Bounded LRU (roughly a few hundred entries / modest MB) with eviction; clear on seed change; no unbounded growth from procedural seeds. |
| Allocations | No per-frame canvases, ImageData, filters, or gradient objects in hot loops; reuse arrays/objects; avoid string-building per light/caster per frame (cache palette/tint strings by time-of-day bucket). |
| Path/closure overhead | Avoid a closure per drawn entity if profiling shows it matters; use compact records or direct draw passes. |

### 8.2 Fallback ladder

If measurements miss the budget:

1. Reduce lightmap/beam resolution one step.
2. Reduce max light count and shadow caster radius/cull margin (not gameplay).
3. Use simpler masks for low-priority props.
4. Only then consider dropping nonessential polish (weather sky effects, extra clouds).
   Do not reduce gameplay-visible signals (shadows/headlights) without recording the reason
   and updating the plan/spec.

### 8.3 Instrumentation and checks

- Use the browser harness for real frame pacing; add non-visual debug counters (e.g.
  under `?debug=1`) if needed for counts/timings. Do not add visible HUD/debug UI.
- Keep `window.__APP_READY__` set after the first rendered frame.
- Check both a dense forest/night headlight scene and a busy town at dusk; those are the
  worst cases for lights/occluders.

## 9. Validation and visual acceptance

- Fixed-seed, fixed-camera captures via the existing `?debug=1` / `window.__wanderhaus`
  hooks (set `g.time`, `g.cam`, vehicle/town position, `g.settings`, and park as needed).
  Capture day, golden hour, night, town, close-vehicle and headlight-through-trees views.
- New scenarios (see [PLAN.md](PLAN.md#verification-and-performance)):
  - `test/visual-lighting.mjs`: captures the day/dusk/night palette and lighting; asserts no
    page/console errors and a painted canvas; optionally samples luminance to confirm the
    night is darker than day and light pools are brighter.
  - `test/visual-shadows.mjs`: captures a sunset sequence showing shadow-length growth and a
    night headlight scene with occluders; assert screenshots are written and capture names
    are stable for review.
- Prefer reviewable fixed screenshots and numeric sanity checks over brittle pixel-perfect
  diffs. Any deliberate art change should update the relevant capture notes in the PR or
  artifact report.
- Existing smoke/scenario tests must keep passing; a visual change that breaks the readiness
  hook, harness, or input flow is a regression.

## 10. Deferred options

- WebGL2 post-processing / shader lighting (only if measured Canvas 2D budgets cannot hold
  the design).
- Full-screen bloom, depth-of-field, real-time soft-shadow filters, volumetrics, reflections.
- Different time-of-day lighting per biome beyond colour/palette variation.
- Dynamic weather simulation beyond the existing ambient particles and visitor sky FX.
