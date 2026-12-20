# Scale

**Status:** decided (D1, D2); G0 lineup approved (2026-12-20); not implemented.
**Use:** read before any art, part-footprint, building, or town-layout work. The scale sheet
below is the reference; the lineup is its visual gate.

## The reference

**H = 8 world px** is one adult human. All scale is derived from H, not from the current
size of a sprite or a tile. At the default camera zoom of 3, H is 24 screen pixels.

The driver is already close to this scale (about 7.5 px, in a 9 px cell), so **the vehicle
is the side that is currently right**. Town residents are the side that drifted: they are
about 12–13 px tall, taller than the 8–12 px house walls and roughly four times the height
of the 3.4 px front door. The old [art/biomes note](../art-biomes-scale.md) noticed the same
imbalance; its proposed fix was to shrink residents or enlarge houses. We choose to shrink
residents and fix the house openings.

Current anchors in the code:

- `CELL = 9` world px, with a 7.5 px driver and 4 px cat — [vehicle scale](../../src/game/core/constants.ts)
  and [SCALE](../../src/game/art/palette.ts).
- 3×2 starter, 6 cells, 5 occupied — [starter grid](../../src/game/engine.ts).
- 7×5 maximum — [grid constants](../../src/content/registry.ts).
- town residents are drawn at roughly 12–13 px — [resident art](../../src/game/art/world/residentArt.ts).
- town houses are measured in [townArt.ts](../../src/game/art/world/townArt.ts): 10–22 px
  wide, 18–24 px to the ridge, with a 3.4–4 px front door.
- terrain is 16 px tiles — [world.ts](../../src/game/world/world.ts).

The old screenshots in [reference/screenshots](reference/screenshots) are before evidence,
not targets. The current workshop shows the small, cell-filled house and the old dashboard
chrome; the nighttime shots show the vehicle-to-world scale problem.

## The scale contract

| Object | Rule | At H = 8 | Note |
| --- | --- | --- | --- |
| Adult (driver, settler) | 1H | 8 | Driver and town adults share one height. |
| Child | 0.75H | 6 | Age, not role, changes height. |
| Cat | 0.5H | 4 | Keep the existing cat scale. |
| Door opening | 1H high, ~0.6H wide | 8 × 5 | The current 3.4 px door is not a door. |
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

The current houses are not uniformly too small. At H = 8, 18–24 px to the ridge is
2.25–3H, which is plausible once the oversized residents are corrected. What is wrong:

- widths of 10–16 px leave no room for a door, a window, and a person;
- eaves of 8–12 px are only 1–1.5H, so the door cannot fit the person;
- doors, windows, chimneys, porches, and roof overhangs are miniatures of miniatures;
- there is no hierarchy between cottages, shops, the workshop, the well, the watchtower, and
  the gatehouse.

Adjust in this order:

1. Raise the minimum cottage width to 20–28 px and the eaves to 1.5–2H.
2. Draw a real 1H door, 0.6H windows, roof overhang, chimney, porch, and visible foundation.
3. Make public buildings 1.3–1.6× a cottage in width and height; give them distinct forms.
4. Add yards, fences, trees, and space between buildings. A settlement feels larger through
   circulation and open space, not through inflating every cottage.
5. Recheck town radii. Keep the current 54 / 82 / 124 / 182 as the baseline; grow a radius
   by roughly 15–25% only if the larger buildings and yards cannot fit. If you grow town
   radii, reduce town frequency or enlarge the region so biomes are not swallowed.

Do not globally double settlements. Worldgen and biome layout are not part of this rework
(D16); the 15–25% adjustment is a local fit for the new building scale, not a new world.

## Trees, terrain, and landmarks

- Trees are currently short enough to match people and houses. Normal trees should be
  3–5H; large/hero trees 5–7.5H. Their shadows must grow with them.
- The 16 px terrain tile stays. It is a texture and movement field, not the size of a room.
- Ground motifs should be sized against H (roughly 0.25–0.5H for grass tufts and pebbles),
  not against a default 1 px noise field. This is an art pass, not a worldgen rewrite.
- Landmarks are sized by what they depict. Most of the existing 20–36 px radii are in the
  right range; the lighthouse, colossus, crashed airship, and ruined windmill should be
  visibly larger than a house.
- Terrain and biome patches may still feel cramped. That is a macro-scale question already
  captured by the old art note; do not use it as an excuse to shrink the new house or
  enlarge the people.

## Vehicle and tiles

D2 replaces the coarse grid with person-sized tiles:

- tile: **9 world px**;
- starter: **6×4 tiles** = 54×36 world px;
- maximum design envelope: **14×10 tiles** = 126×90 world px, with the actual size limited
  by frame, axle/support, and weight rules;
- a 6×4 starter is 162×108 screen px at zoom 3; a 14×10 home is 378×270 screen px.

The old 3×2 starter and 7×5 maximum are gone. The new starter is larger in physical space
and has 24 floor tiles instead of 6. Assign part footprints from the object, not from the
old grid:

- small props, plants, crates: 1×1;
- bunks, benches, long tools: 1×2;
- large machines and furniture: 2×2 when the object needs the mass;
- doors and windows: wall/edge items, no floor footprint;
- decoration: free positions within a tile, with gentle snapping.

A 1×1 machine is not automatically correct merely because the old placeholder used 1×1.
This is a content-design pass. See [the Workshop guide](workshop.md) for hull and roof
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
The G0 gate is passed; this sheet is the visual scale reference for M0. The watchtower
height is the one provisional value in the sheet (6.5H).

## Implementation contract

- The scale values live in the existing `SCALE` object in
  [src/game/art/palette.ts](../../src/game/art/palette.ts), with new fields for `adultHeight`,
  `childHeight`, `doorHeight`, `windowSize`, `storeyHeight`, and tree/building ranges as
  needed. Do not bury new magic scale numbers in individual draw functions.
- `content/registry.ts` should validate part footprints against the tile grid and warn about
  a part explicitly sized against an obsolete cell convention.
- New art should use those fields or a documented local ratio. If a new part cannot be drawn
  at the contract scale, fix the part or reconsider the contract; do not add a silent
  exception.
- The approved scale spreadsheet/lineup and this file are the reference for visual review.
