# Decisions

**Status:** decided. These are the rework's design decisions, not open questions.
**Use:** treat this file as the authority. The other documents explain the consequences;
the roadmap orders the work; the engineering guide constrains the implementation.

If implementation shows that a decision is wrong, update this file and the documents it
names *before* changing behaviour. Do not reopen a decision in a task comment and continue.

## The decisions

**D1 — One human scale.**
Choose **H = 8 world px** as one adult human. The driver is the reference. Town residents
shrink from their current ~12–13 px to H, children are about 0.75H, and the cat is about
0.5H. Do not globally double the settlement buildings: their overall height is already
close to a believable 2.5–3.5H once the people are corrected. Instead fix their minimum
widths, eaves, doors, windows, roofs, and public-building hierarchy. Trees become clearly
taller than people (3–5H, hero trees 5–7.5H). The 16 px terrain tile remains a ground-texture
unit, not a room unit. This is detailed in [scale.md](scale.md).

**D2 — A person-sized tile grid, not a half-size mini-grid.**
The vehicle's base unit becomes a **tile of 9 world px**, about 1.1H, containing one person
with clearance. The starter home is **6×4 tiles**; the maximum design envelope is **14×10
tiles**, with actual growth limited by frames/axles/support. More and larger person-sized
tiles replace the 3×2/7×5 house. Do not make the base tile a quarter of the old cell and
keep the old 3×2 outline; that adds coordinate resolution but no floor. Part footprints are
assigned from the object being represented, not inherited from the placeholder parts that
existed when this decision was made (92 then; 79 modules shipped in M0). Doors and windows
become wall/edge items and consume no floor. See
[scale.md](scale.md) and [workshop.md](workshop.md).

**D3 — Top-down, with height.**
Keep the strictly top-down, freely rotating view. Convey height with layered floors, walls,
roofs, contact shadows, and one shared sun/shadow rule. No isometric or side-view
conversion. The workshop cutaway, world vehicle, and catalogue thumbnails must share one
projection and material language. See [visual-language.md](visual-language.md).

**D4 — The Workshop is the parked home.**
The Workshop remains a dedicated full-window workspace, but it is presented as the home
itself: opening it stops the house, the roof lifts, and the palette docks around the house.
Leaving closes the roof and restores the previous road order. There is no building while
driving and no “menu in front of a game” framing. See [workshop.md](workshop.md).

**D5 — View, overlay, and hand are separate.**
**View** is roof open/closed/auto. **Overlay** is power, heat, fuel, space, or comfort.
**Hand** is the item or connection currently held. Only the hand determines what a click
does. Remove Edge, Dress, and Plan modes. Structure, machines, and decor are palette
categories; walls and props are handled like any other object. See [workshop.md](workshop.md).

**D6 — Plan freely; commit through one project; build with no timer.**
Any known addition can be ghosted at a valid site, affordable or not. Ghosts and their
costs form the current **project**. Moving, rotating, decorating, or placing an owned part
is immediate. **Build** arms the project: the autopilot gathers missing materials through
the existing goal/protection path, and the crew builds each item once its cost is available.
There is no second timed construction queue. A built part's animation is a short, skippable
ceremony, and an armed project may complete while the player is away. Town work orders
become a “buy missing here” action on this same project. See [workshop.md](workshop.md).

**D7 — Undo covers design, not completed construction.**
Undo/redo covers all design actions: place, move, rotate, remove, wall/prop edits, project
ghost edits, hull additions, and route edits. Once an item is built, changing it uses the
normal unfit/salvage rules rather than undo. One-shot completion guards must survive
undo/redo and reload. See [workshop.md](workshop.md) and [engineering.md](engineering.md).

**D8 — Run is a diagnostic, not another game.**
“Run” opens a short, opt-in 10–20 second diagnostic of the current design, including its
ghost additions. It runs the real network/production solve against that design, shows flow
and limits, and reports the first useful problem. It does not consume resources, award
goals, write save state, or become a mode the player manages. Leaving cancels it. See
[workshop.md](workshop.md).

**D9 — Connections are routes, not inventory.**
Keep three media: power, heat, and fuel. Adjacent compatible ports auto-couple. For
non-adjacent ports, drag output to input; the game draws a ghost route, cost, and conflict
state. Routes pass under empty floor or along walls, avoid solid footprints, and cost by
length. One optional waypoint lets the player choose a sensible path. Remove wire, pipe, and
duct parts from the catalogue. Do not add pressure, flow-through-pipe puzzles, or item
entities. One network overlay is visible at a time. See [workshop.md](workshop.md).

**D10 — Hulls grow tile by tile; roofs are a build layer.**
Replace rectangular Lengthen/Widen with a connected active hull mask. Add a tile on a free
hull edge; named templates (alcove, porch, roof deck) are shortcut groups of tiles, not the
only shapes. A roof occupies a layer above the hull, and roof items claim roof tiles. Exterior mounts
(tools, tanks, cargo pods, awnings) may hang from hull edges or the roof without consuming
interior floor. Each new hull or wall panel carries a material family with visible local
variation. Growth is a project using the same crew build path. Payload/support remain
frame/locomotion rules; no wheel wear or structural simulation. See [workshop.md](workshop.md).

**D11 — Rooms are derived from walls.**
A walled region, bounded by walls and the hull edge and connected by doorways, is a room.
There is no Room tool. Name rooms from their contents, allow renaming, and let containment
aggregate the existing local comfort/noise/heat fields. Show door swing arcs, room tint, a
room list, and a comfort lens. Do not add a new room meter. See [workshop.md](workshop.md).

**D12 — The factory serves the home; life is reactive.**
Keep the small, legible machine network. No belts, no item entities, no worker-logistics
simulation, and no new needs/hunger/chore meters for the driver, cat, or residents. The crew
builds; machines run; people and the cat react to comfort, noise, construction, and camp.
Construction is the one place the crew visibly carries. See [workshop.md](workshop.md).

**D13 — One storybook-engineering visual language.**
Use warm timber, cloth, painted metal, copper, soft shadows, and restrained texture. The
workshop is a paper-and-ink drafting table; the world HUD is warm dark ink. Primary accent
is amber, with clay = heat/danger, slate = cold/fuel, sage = comfort. Use the existing
system font stack and one drawn icon family. No downloaded fonts, images, or models, and no
structural emoji as controls. See [visual-language.md](visual-language.md).

**D14 — Terms and primary actions are consolidated.**
“Project” is the chosen build list; “Blueprint” is a known design; “Owned” is a locker part;
“Build” is the verb. “Plan” is not a mode or filter. The Leads/Wishlist tab becomes Wishlist,
and conduit items leave the game. Other renames are in [the glossary](#words). Every
catalogue card has one primary action. See [workshop.md](workshop.md).

**D15 — Pre-rework saves are disposable.**
This is early development. Do not spend effort on compatibility with save shapes from before
the rework. Keep the stable save keys and export envelope, bump the save version when the
shape changes, and make the then-current save round-trip. Do not add one-off content-id
remaps solely to keep old builds loading. See [engineering.md](engineering.md).

**D16 — Scope is the home, its scale, and its systems.**
The rework changes the scale of people, homes, structures, and trees; the vehicle grid;
the workshop; the home's shape, rooms, routes, and life; and the UI system that presents
them. It does not redesign worldgen, biomes, the economy, progression, combat, or the town
social simulation. Those may need small adjustments to fit the new scale, but they are not
rewritten. The excluded list is below.

## Words

| Old word | New word |
| --- | --- |
| Plan (noun), goal, work order | **Project** |
| Plan (verb) | **Add to project**; **Build** when committing |
| Leads tab | **Wishlist** (pinned blueprints and seen designs); conduit items leave the game |
| Edge mode | **Structure** in the catalogue |
| Dress mode | **Decor** in the catalogue |
| Net overlay | **Power**, **Heat**, **Fuel** |
| Cutaway / Closed | **Roof: Open / Closed**, with Auto |
| Craft to locker | **Make for locker** in a part's details |
| Chassis tab | Frame and wheels live in the home inspector; growth lives on the home |
| Quarter-cell prop | Free position inside a tile |

“Tile” is the player-facing word for the new 9 px functional unit. Internal code may still
use `cell` where a rename would create needless churn; keep the term mapping explicit in
comments and player-facing copy.

## Rejected alternatives

| Alternative | Why not |
| --- | --- |
| Literal 2×2 subdivision of the current cell, keeping 3×2/7×5 | Adds coordinate resolution but not floor; the user's “chunky” feeling comes from person-sized objects filling a tiny house. |
| H = 12 and a global 1.5× upscale | Legitimate if the art direction later needs a larger cast, but it multiplies every asset, camera, and town radius. The existing driver, tile, and terrain already imply H ≈ 8. |
| Doubling all town buildings uniformly | The house-to-person ratio is the problem; global growth creates layout and biome-density problems without adding hierarchy. |
| Build timers or a second construction queue | Adds idle-game friction and a second offline path. Cost and choice are the commitment; the build animation is the ceremony. |
| Manual per-cell wire/pipe placement or a conduit inventory | Turns a spatial design into bookkeeping. Route endpoints, auto-path, and one optional waypoint keep the decision but remove the tedium. |
| Worker hauling as the production model | Replaces the small machine puzzle with logistics and changes the idle loop. |
| Needs, hunger, or chore meters | Breaks the game's no-attention-meter rule and turns life into management. |
| Isometric or side-view dollhouse | Breaks rotation, pathing, and the existing renderer for the same emotional result that height, roof, lighting, and intimacy can provide. |
| Rectangular row/column growth as the primary expansion | Produces a spreadsheet box. Named shaped additions can use tile groups while still supporting shared costs and crew builds. |

## Deferred or excluded

- Coupled trailers or wagons. The hull mask must not forbid them, but they are not in this pass.
- A full side-view dollhouse, isometric conversion, WebGL rewrite, or new renderer.
- Belts, worker-hauling production, pipe pressure, or a fourth network medium.
- New needs/chore systems, a new tech tree, a new resource tier, or rebalancing progression.
- A worldgen/biome rewrite, new biomes, or a town social-simulation rewrite.
- A full audio redesign. Synthesized event sounds are in scope; a music system is not.
- A new passenger-economy or livelihood system. Existing passengers and residents stay as
  they are.
- Movement- or weather-coupled production as a new mechanic (parked-only kilns, rolling
  mills, rain-fed roof tanks). It may be evaluated later as content, but it is not a new
  network or a requirement of this pass.
- Wheel wear, axle wear, or structural-engineering simulation. Frame/axle/support limits
  remain the limit.
- External fonts, images, audio, models, or new runtime dependencies.
- Cheaper/larger future extensions that reopen D1 or D2. Reopen them deliberately, with a
  new scale sheet and a new decision, not as a one-off content addition.

## Content-level decisions

The exact footprint of each shipped part (from the 92 placeholders at decision time), the
frame support numbers, and which cosmetic props become 1×1 objects are content decisions. They are made during
implementation *against* D1/D2 and the scale sheet; they do not reopen those decisions.
A part's size is chosen from what the object is, not from what the old grid happened to
leave over.
