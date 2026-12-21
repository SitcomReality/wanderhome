# Scale

**Status:** decided (D1, D2); G0 lineup approved (2026-12-20); implemented in M0 (2026-12-21).
**Use:** read before any art, part-footprint, building, or town-layout work. The scale sheet
below is the reference; the lineup is its visual gate.

## The reference

**H = 8 world px** is one adult human. All scale is derived from H, not from the current
size of a sprite or a tile. At the default camera zoom of 3, H is 24 screen pixels.

The driver was already close to this scale before M0 (about 7.5 px, in a 9 px cell), so
**the vehicle was the side that was right**. Town residents were the side that had drifted:
they were about 12–13 px tall, taller than the 8–12 px house walls and roughly four times
the height of the 3.4 px front door. The old [art/biomes note](../art-biomes-scale.md)
noticed the same imbalance; its proposed fix was to shrink residents or enlarge houses.
We shrank residents and fixed the house openings — M0 implemented exactly that.

Current anchors in the code (the M0 implementation):

- `CELL = 9` world px — one person-sized vehicle tile — [vehicle scale](../../src/game/core/constants.ts)
  and [SCALE](../../src/game/art/palette.ts), which now carries the whole contract:
  `adultHeight`/`driverHeight: 8`, `childHeight: 6`, `catHeight: 4`, `doorHeight: 8`,
  `windowSize: 5`, `storeyHeight: 8`, `propHeight: 3`, ground motifs 2–4 px, and the
  cottage/civic/tree ranges below.
- 6×4 starter (24 tiles), 14×10 design envelope (140 tiles), growth capped per frame
  (`support`: timber 140, wicker 96, bone 120, iron 140, living 132, glass 112) —
  [grid constants](../../src/content/registry.ts).
- town residents are drawn at H = 8, children at 6, cats at 4 —
  [resident art](../../src/game/art/world/residentArt.ts).
- town houses are measured in [townArt.ts](../../src/game/art/world/townArt.ts): cottages
  20–28 px wide with 12–16 px eaves and 22–30 px ridges and real 8×5 doors; civic buildings
  28–40 px wide and 32–44 px tall; the watchtower ~52 px.
- trees 24–40 px (hero 40–60 px); terrain is still 16 px tiles —
  [world.ts](../../src/game/world/world.ts).

The pre-M0 screenshots in [reference/screenshots](reference/screenshots) are historical
evidence, not targets: they show the small, cell-filled house, the oversized residents, and
the old dashboard chrome that the rework is moving away from.

## The scale contract

| Object | Rule | At H = 8 | Note |
| --- | --- | --- | --- |
| Adult (driver, settler) | 1H | 8 | Driver and town adults share one height. |
| Child | 0.75H | 6 | Age, not role, changes height. |
| Cat | 0.5H | 4 | Keep the existing cat scale. |
| Door opening | 1H high, ~0.6H wide | 8 × 5 | The pre-M0 3.4 px door was not a door. |
| Window | ~0.6H | 5 × 5 | Sized to be read as a window at zoom 3. |
| Cottage | 2.5–3.5H wide, 1.5–2H to eaves, 2.8–3.8H to ridge | 20–28 wide, 22–30 tall | Vary by building, not by district-wide multiplier. |
| Shop / civic building | 3.5–5H wide, 4–5.5H tall | 28–40 wide, 32–44 tall | Must read as larger than a cottage. |
| Tree | 3–5H; hero/large 5–7.5H | 24–40; large 40–60 | Trees should overtop homes, not match them. |
| Vehicle tile | ~1.1H | 9 | One adult fits with clearance. |
| Terrain tile | 2H, as ground texture | 16 | Do not treat it as a room unit. |
| Landmark | Depends on subject; typically 2.5–8H | 20–64 | Colossus/lighthouse-class landmarks can be taller. |

The table is a **contract**, not a final art spec. If an object needs to break a ratio,
change this file and the decision record; do not introduce a one-off scale.

## People

- All adults are approximately the same height. The driver is not a different species.
- A redraw can make the driver more expressive without making them larger. The current
  tiny-person style is a feature; the town residents were the exception.
- Character silhouettes should remain readable at 24 screen pixels: hat, bag, tool, coat,
  role color. Detail can live in the iconography, not in a larger sprite.
- Collision stays smaller than art. A person's visual height is not their physical
  footprint; the driver's disc must still clear a 9 px tile and a doorway.

If the art direction later calls for a larger cast, **scale the whole world** by the same
factor — vehicle tiles, part art, house footprints, trees, town radii, terrain detail, and
camera reference. Do not enlarge people alone. That would reintroduce the current problem
at a different number.

## Houses and settlements

The pre-M0 houses were not uniformly too small — at H = 8, 18–24 px to the ridge is
2.25–3H, which is plausible once the oversized residents are corrected. What was wrong,
and what M0 fixed:

- widths of 10–16 px left no room for a door, a window, and a person → cottages are now
  20–28 px wide with 12–16 px eaves and 22–30 px ridges, varied per building;
- doors and windows were miniatures → real 1H × ~0.6H doors (8×5), ~5×5 windows with
  frames, roof overhang, visible foundation, and porches on shops/civic;
- there was no hierarchy → civic buildings are 28–40 px wide and 32–44 px tall, the
  watchtower ~52 px, and the workshop/well/gate sit in the same world scale;
- settlements grew only as far as the new buildings needed: town radii went from the old
  54 / 82 / 124 / 182 baseline to ~65 / 98 / 149 / 218 (+20%), with cluster/fill spacing
  at ~24–28 px. Homeport still has 6 houses, cities still have ≥12, and the spawn clearing
  keeps nodes off the home.

Do not globally double settlements. Worldgen and biome layout are not part of this rework
(D16); the +20% adjustment was a local fit for the new building scale, not a new world.

## Trees, terrain, and landmarks

- Trees now overtop homes, not match them: normal trees are 24–40 px (3–5H) and hero/large
  trees 40–60 px (5–7.5H), with shadows scaled to match.
- The 16 px terrain tile stays. It is a texture and movement field, not the size of a room.
- Ground motifs are sized against H: 2–4 px (roughly 0.25–0.5H) for grass tufts and pebbles.
- Landmarks are sized by what they depict. Most of the existing 20–36 px radii are in the
  right range; the lighthouse, colossus, crashed airship, and ruined windmill should be
  visibly larger than a house.
- Terrain and biome patches may still feel cramped. That is a macro-scale question already
  captured by the old art note; do not use it as an excuse to shrink the new house or
  enlarge the people.

## Vehicle and tiles

D2 replaces the coarse grid with person-sized tiles, and M0 (2026-12-21) implemented it:

- tile: **9 world px**;
- starter: **6×4 tiles** = 54×36 world px, 24 floor tiles;
- maximum design envelope: **14×10 tiles** = 126×90 world px; the actual size is limited by
  the frame's tile support (timber 140, wicker 96, bone 120, iron 140, living 132, glass
  112) under the envelope ceiling, and growth refuses with a readable error at the cap;
- frame weight is scaled (`wpc × 0.3`) so the larger starter keeps the old speed feel while
  a 14×10 home is meaningfully heavier;
- growth costs are rebased to the 6×4 starter: the first expansion costs
  {coins 40, wood 28, stone 34} and the first alcove {coins 30, wood 20, stone 20}; the
  full 14×10 costs about what the old 7×5 maximum did;
- a 6×4 starter is 162×108 screen px at zoom 3; a 14×10 home is 378×270 screen px.

The old 3×2 starter and 7×5 maximum are gone. (Pre-rework saves are disposable: boot backs
up pre-v15 runs and starts a fresh starter; see
[the engineering guide](engineering.md).) The new starter is larger in physical space and
has 24 floor tiles instead of 6. Part footprints are assigned from the object, not from the
old grid:

- small props, plants, crates: 1×1;
- bunks, benches, long tools: 1×2;
- large machines and furniture: 2×2 when the object needs the mass;
- doors and windows: hull-edge items with real ~5 px openings, no floor footprint;
- decoration: free positions within a tile, with gentle snapping — landed in M2 as
  tile-local `x`/`y` offsets from the cell centre (clamped to ±0.40), several props per
  tile with ~0.42 of separation.

All 79 floor modules carry explicit object-derived footprints; there is no silent 1×1
default, the registry warns on missing/invalid footprints and out-of-footprint
stations/perches/ports, and ports default to one logical port per footprint side unless an
explicit `cell` says otherwise. A 1×1 machine is not automatically correct merely because
the old placeholder used 1×1. See [the Workshop guide](workshop.md) for hull and roof
growth and [the engineering guide](engineering.md) for coordinates and migration.

## Camera and presentation

- World zoom 3 is the reference for judging scale. At that zoom, H = 24 px.
- The workshop camera frames the home as the subject, not the grid; it auto-fits as the home
  grows and hides the grid except while placing.
- The vehicle must not be rendered at a different scale in the workshop, world, or catalogue.
  Camera framing is allowed; different object scales are not.
- UI text and controls use CSS/UI pixels, not world scale. Do not enlarge or shrink UI because
  H changed.

## The scale gate

Before M0 implementation, produce a **static scale lineup**, at world scale and at zoom 3:

> driver · settler · child · cat · door · window · cottage · shop · watchtower · tree ·
> starter vehicle · maximum vehicle envelope

Use block-in shapes at first; the lineup is for judging proportions, not final art. Put a
1H and a 10H ruler beside it, and a terrain patch for context. Review it as an image, not as
a paragraph. The gate is personal judgement of the question: *do these look like one world?*

The lineup is a design gate, not a feature. It can be a throwaway harness scene. Once it is
approved, keep the approved image in `reference/` and link it from this document so future
agents do not re-litigate the ratios. A WIP can live in `.artifacts/`.

**Approved lineup (2026-12-20):** [scale-lineup-g0.png](reference/scale-lineup-g0.png).
The G0 gate is passed, and M0 (2026-12-21) implemented the sheet in-game; this file is the
visual scale reference for later milestones too. The watchtower height was the one
provisional value in the sheet (6.5H) and landed at ~52 px.

## Implementation contract

- The scale values live in the existing `SCALE` object in
  [src/game/art/palette.ts](../../src/game/art/palette.ts), which now carries `adultHeight`,
  `childHeight`, `catHeight`, `doorHeight`, `windowSize`, `storeyHeight`, and tree/building
  ranges. Do not bury new magic scale numbers in individual draw functions.
- `content/registry.ts` validates part footprints against the tile grid and warns about
  missing or invalid footprints, footprints that exceed the envelope, and
  stations/perches/ports placed outside the footprint.
- New art should use those fields or a documented local ratio. If a new part cannot be drawn
  at the contract scale, fix the part or reconsider the contract; do not add a silent
  exception.
- The approved scale spreadsheet/lineup and this file are the reference for visual review.
