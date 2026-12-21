# Wanderhome content & modding guide

All game content is plain, typed data in this folder. Each file is a list you can add to
without touching the engine. Your editor autocompletes every field (see `types.ts`), and the
registry (`registry.ts`) prints a console warning for any id that doesn't resolve.

| File | What it holds |
|---|---|
| `world/resources.ts` | Everything you can carry/trade (`id, name, icon, color, base value, tier, found`) |
| `world/grounds.ts` | Ground types (sand, mud, snow…). Locomotion speeds are set per ground |
| `world/biomes.ts` | Biomes: band, climate point or patch rule, ground, texture, node spawns, trade goods, weather |
| `world/nodes.ts` | Harvestable world objects: a drawing `shape` + `colors` palette + resource |
| `world/mobs.ts` | Critters: shape, stats, biomes, drops, night-only/swimming/flying |
| `world/landmarks.ts` | Points of interest: rewards, buffs, rumours, map reveals |
| `vehicle/locomotion.ts` | Wheels, legs, fins… speed per ground |
| `vehicle/frames.ts` | Chassis floors |
| `vehicle/parts/*.ts` | Vehicle modules, one file per category |
| `vehicle/edges.ts` | Boundary edge items: interior `wall`/`partition`/`doorway`/`railing` and hull-mounted `door`/`window` |
| `family/residents.ts` | Homeport's hand-written people plus the name, line, quirk and role vocab used to generate every other settlement |
| `family/legacy.ts` | Family upgrades (Legacy Sparks), inheritance cards, cosmetics, Scrapbook rewards, retirement requirement |
| `family/milestones.ts` | Achievements: group, tiers, rewards. `stat` keys are computed in `game/family/milestones.ts → statValue` |
| `family/visitors.ts` | Cozy visitor event types, weights and how long they linger |
| `family/flavor.ts` | Scrapbook descriptions, postcard lines, cat names, crew, letters, welcome-back lines |

## Recipes

**A new resource:** add a line to `world/resources.ts`. It appears automatically in Stores, markets,
journals and auto-sell. To make it findable, give some node `res: 'yourId'` or a `find`, or
make a mob `drop` it.

**A new tree/rock/mushroom:** add a node reusing a shape with a new palette:
```ts
{ id: 'cherry_tree', shape: 'tree', colors: ['#5a3a2a', '#d46a9a', '#f29ac0', '#ffd0e4', ''], res: 'wood', hp: 6 }
```
Then reference it in a biome's `nodes`: `['cherry_tree', 0.1]`.

**A new biome:**
```ts
{ id: 'cherry', name: 'Cherry Hills', band: 'land', climate: { temp: 0.2, moist: 0.2 },
  color: [130, 170, 100], jitter: 12, ground: 'firm', tags: ['fertile', 'wooded'],
  texture: { style: 'grass', specks: [['#ffb3d1', 0.03]] },
  nodes: [['cherry_tree', 0.15], ['flower', 0.02]],
  goods: { cheap: ['wood'], dear: ['iron'] }, ambient: { kind: 'petals', rate: 5, color: '#ffc0d8' } }
```
Climate biomes compete by nearest `climate` within their band. For rare splotches, use
`patch: { seed, scale, threshold, temp?: [min,max], moist?: [min,max] }`. Because every
locomotion is defined per *ground*, a new biome works with all vehicles right away. Its tags
also make it pick up any shop or landmark that targets `'#fertile'` etc.

**A new vehicle part:** add an object to the right `vehicle/parts/*.ts` file. Give it a `shop` to make
it a blueprint sold in matching towns (`where: ['desert', '#cold']`, tier 1–3), or leave `shop`
off to make it a starter part. Set `art: 'steam'` to borrow an existing part's drawing.
Without that, it gets a generic coloured drawing for its category. Supported behaviours are
the optional fields on `ModuleDef` (power, burns, cargo, harvest, weapon, process, comfort…).
Use `site: 'floor' | 'exterior' | 'domestic'` to control where it fits; without one,
`tags: ['edge']` parts are exterior and everything else is floor. Small comfort decor can be
domestic.

**M3 physical annotations** (all optional; defaults preserve existing content): `footprint` (**explicit, object-derived `{w,h}` cells — `1×1` is explicit too, there is no silent default; rotation 1/3 swaps w/h; the registry warns on a missing footprint and on stations/perches/ports outside it**), `height` (cells, default 1), `walkable` (`'pass' | 'slow' | 'block'`, default `'pass'`), `climbable`, `perch` (footprint-local `{x,y,score}`), `stations` (footprint-local `{x,y}`; `id` is an optional stable id, `kind` is one of `helm|bed|window|door|stove|boiler|plant|cat`; optional `facing` radians with 0 = vehicle +x/front, `pose`, `vignette`, `mood`, `conditions`) and `shell` (`roofDetails`: chimney/mast/balloon/flag/vent; `overhang`: front/rear/left/right; `wall`: timber/weave/rivets/glass/bone/leaf/iron).
**M6 fabrication and dressing:** optional `recipe` and `fallbackRecipe` costs on a `ModuleDef` power the Workshop's Make-for-locker action (`recipe` defaults to `cost`; the fallback is an improvised path for critical parts when the blueprint is unknown). Dressing props are separate stat-free content in `content/dressing.ts` as `DressingDef` entries (`id`, `name`, `kind`, `color`); add one there and the catalogue's Decor category picks it up — players place it at a free tile-local position (the sim clamps and snaps the offset; content never stores a slot). Growth costs live in `queries.ts` (`expandCost`/`alcoveCost`), and the first alcove's raw-material target is intentional.
**M5 machine-network annotations** (all optional; parts without ports keep working as legacy standalone parts): `ports` (`{ media: 'power'|'heat'|'fuel', dir: 'in'|'out'|'bidir', side: 'n'|'e'|'s'|'w', cell?: {x,y} }`; omitting `cell` means **one logical port per footprint side** — n/w → footprint-local (0,0), e → (w-1,0), s → (0,h-1) — and an explicit `cell` adds extra ports, so ports never multiply when the footprint grows; compatible facing ports auto-couple across a boundary), `buffers` (`{ fuel?: { capacity, initial? }, heat?: { capacity, initial? } }`, contents persist in run saves), `powerDraw` (active draw; tools use `harvest.power` if unset), `powerIdle` (optional idle draw; default 0), `heatOutput` / `heatDemand` (heat units per second), `standalone` (0..1 efficiency when network-aware but uncoupled; default 0.8) and `powerTier` (`shield|weapon|tool|process|comfort`, defaults from the part's role). Add a part to `POWER`, `PROCESSING`, `NETWORK`, etc. and it appears in the catalogue and Workshop automatically.
Edge items (`vehicle/edges.ts`) are content entries, not parts; add them via `registerContent({ edgeItems: [...] })` or edit the list. `mount` decides where an item may sit: `wall`/`partition`/`doorway`/`railing` mount **interior** boundaries (they block or open crossings without consuming a cell; the railing is climbable for the cat), while `door` and `window` mount the **hull** rim only. `door` and `window` are real 1H-scale openings, not floor modules — the door is the home's access point (`station: 'door'`; the last door edge cannot be removed) and both carry stats that `computeStats` adds via its `edgeLayer` argument: door weight 1, window weight 0.5 + comfort 1.
**Frames:** a new chassis frame in `vehicle/frames.ts` declares `support` — the maximum number of deck tiles it can carry, up to the 14×10 (140-tile) envelope; growth and `buildFrame` refuse beyond it — and `wpc`, the weight per cell (roughly 0.04–0.30; starter timber is 0.12). Growth costs live in `queries.ts` (`expandCost`/`alcoveCost`) and are anchored to the 6×4 starter (24 tiles).
Exterior parts (`site: 'exterior'`, or the `tags: ['edge']` shorthand — `partSite` treats them the same) overhang the hull outward only along the hull wall(s) their footprint actually touches — a mid-wall part juts along that wall, a corner part juts on both (`layout.edgeArtOverhang`, drawn in `render/vehicleRender.ts`). They and their project ghosts also follow a hull wall that moves when the chassis grows (`layout.anchorAfterExpansion`, applied by `workshop.remapModulesForExpansion` and `project.shiftProjectForExpansion`); a footprint that does not touch a hull wall is refused with `<Part> must be placed on the hull edge.` `shell.overhang` on edge parts is a legacy, unconsumed field — new parts don't need it.

**A new resident flavour:** add names, surnames, quirks or role lines to `family/residents.ts`.
Generated residents are deterministic per town and index, so they need no save entries; only
the `ResidentDef` fields (`name`, `role`, `trait`, `color`, `accent`, `line`, `remember`,
`quirk`) are stored when someone moves between towns.

**A new landmark:** add to `world/landmarks.ts` with an existing `shape`, `where`, `weight` and some
`reward`/`buff`/`rumor`/`reveal`.

## Content packs
You can also add or override content from a separate file without editing the base lists.
Items with an existing `id` replace the original:
```ts
// src/content/packs/myPack.ts
import { registerContent } from '..';
registerContent({ resources: [...], nodes: [...], biomes: [...], modules: [...] });
```
Then import the pack once at the top of `src/main.tsx` (before the game starts).

## Where the behaviour lives (for new mechanics)
- New node **shapes**: `game/art/world/nodeArt.ts`. New landmark shapes: `game/art/world/landmarkArt.ts`.
- New mob shapes: `game/art/world/mobArt.ts`. Locomotion art: `game/art/vehicle/locoArt.ts`. New part art: add an entry to `game/art/parts/<category>.ts` (keyed by part id). Parts without one get a generic drawing.
- New texture styles: `game/world/textures.ts`. New weapon kinds: `game/sim/weapons.ts` → `updateWeapons`.
- Placement synergies (hot/cold/noisy/edge): `game/vehicleStats.ts`.

## Family systems (Legacy, Scrapbook, Milestones, Visitors)
- Persistent family data lives in `game/family/meta.ts` under its own localStorage key, so it survives retirement.
- A new milestone is one entry in `family/milestones.ts`. A new stat needs one `case` in `statValue()` (game/family/milestones.ts).
- A new legacy upgrade with an existing bonus kind works with no code changes. New cosmetics need a few lines in `drawHouseExtras` (game/art/vehicle/houseArt.ts).
- Scrapbook pages are generated from the existing content lists, so new biomes, critters, landmarks and parts appear automatically.
- New visitor kinds need a `case` in `spawnVisitor`/`resolveVisitor` (game/family/visitors.ts) and buttons in `components/family/VisitorCard.tsx`.
- Save versions: bump `SAVE_VERSION` (`saveTransfer.ts`) and `v` (`sim/persistence.ts`) together. The current format is v16 (v16 adds the `explored` minimap map), and since v13 a version bump discards older saves by design — `migrateRunSave()` returns null for older versions, boot backs the old save up and starts a fresh starter — so add a migration step only when a cheap field-default is genuinely worthwhile.
