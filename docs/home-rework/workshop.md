# The Workshop and the home

**Status:** decided design (D4–D12). M2 (2026-12-21) implemented the one-hand half: the
explicit hand/selection/view/overlay state, the catalogue, undo/redo, free decor, site
reasons and the visual feedback pass. M3 (2026-12-21) implemented the project/Build/Run
half: one saved ordered project of ghosts, free ghost editing before Build, Build arming
and crew builds through the normal simulation and offline path, the shared ProjectCard in
Workshop/Supplies/HUD, per-item town "buy missing here", and the side-effect-free Run
diagnostic. Structure fittings and decor remain immediate (user scope decision); routes
and the Space/Comfort overlays are M5, and full pin/offered-fix diagnostics are M5 too.
The first review pass's fixes are in: hover is a moving-free overlay, Roof Closed is inert,
the right panel is denser, characters draw over the furniture they occupy, and hull fitting
art can be clicked from outside the deck. The second playtest pass's fixes are in too:
**Buy missing here** covers every costed project item (modules buy-and-fit; the next
frame/loco/expand/alcove row buys its shortfall and builds; ordering and refusal copy are
explained in the card), exterior edge parts follow a moved hull wall and edge-only placement
says so, the home draws over world objects, and icon tooltips cover the Project card and the
Workshop surfaces.
Implementation state and invariants are in [engineering.md](engineering.md).
**Use:** this is the behaviour of the building mode. Visual tokens and art direction are in
[visual-language.md](visual-language.md).

## The Workshop is a place

Opening the Workshop parks the home, stops its road activity, lifts the roof, and opens the
workspace centred on the house. Leaving closes the roof and restores the previous travel
order. The player does not have to drive to a town or manually park first.

The workspace has four stable regions:

- **Top:** back to the road, the home's name, undo/redo, the current project, Done.
- **Centre:** the home, large and mostly unobstructed. Roof and overlay toggles sit quietly in
  a canvas corner. The grid and ports are visible only when they are relevant.
- **Right:** the catalogue when nothing is selected; the selected object's inspector when
  something is selected. The current project is pinned and collapsible.
- **Bottom:** Speed, Comfort, Cargo, and Power with detailed values available on demand, plus
  one line for the current action or warning.

There is no persistent left tool rail. If the cursor is holding a wall, clicking places
walls; if it is holding a crate, clicking places crates; if it is holding nothing, clicking
selects. Opening the workshop is a camera move and a change of focus, not a modal dialog.

## View, overlay, hand

These are independent.

| Layer | Values | What it controls |
| --- | --- | --- |
| **View** | Roof: Auto / Open / Closed | What the house looks like |
| **Overlay** | None / Power / Heat / Fuel / Space / Comfort | Across-the-house information |
| **Hand** | Nothing / an object / a connection endpoint | What the pointer will do |

The overlay and hand may be combined freely: the player can work in cutaway while a fuel
overlay is visible and a wall is in hand. The overlay is not a tool, and the hand is not a
mode the player has to remember to turn off. Roof Closed is different: it is a resting
view, not a work surface. The roof seals the home, so the inside grid, parts, ghosts,
overlays and selection cues are not drawn on top of it and cannot be clicked through it;
the roof toggle stays available. Clicking the roof while holding something says **Open the
roof to work inside.** and keeps the hand and any selection intact.

**Remove** Edge, Dress, and Plan as states. Structure, machines, and decor are catalogue
categories. Walls, props, and machines are all “something you pick up”. A connection is a
gesture starting at a port, not a palette category. Roof open/closed is a view, not a tool.
There is no “part picking is paused” banner because there is no separate state to pause.

## The hand

One grammar covers everything:

1. Choose something in the catalogue. A full-size ghost follows the cursor.
2. Compatible targets illuminate for that kind of object: floor tiles, wall edges, roof
   tiles, prop positions, or ports. Everything else stays quiet.
3. Click to place. If a thing is already placed, clicking it selects or lifts it. Hull
   fittings are drawn on and past the hull rim and can be picked from their outer art; the
   cursor does not need to be inside the tile or even inside the deck for a door or window.
4. `R` rotates a part by a quarter turn. Walls, doors, railings, and routes derive their
   direction from the edge or endpoints they attach to.
5. Drag to paint a run of walls, railings, or a cluster of props. A drag starts at a valid
   target and only continues through valid targets.
6. Right-click or `Esc` cancels the held object and returns to selection. With nothing held
   it clears the selection. The same cancel convention applies everywhere.
7. Dragging an owned object off the board or to the locker returns it. There is no
   destructive drag-to-scrap gesture.

Moving an installed part or rearranging an owned part is immediate and free. Only new
materials, new hull tiles, new roof items, and new routes enter the project. Decoration is
free. Placing the same owned part elsewhere does not charge the player again.

The target must answer before the click. A valid ghost shows its footprint, orientation,
connection changes, and only the stat deltas the player would care about. An invalid target
shows a short reason at the site, not in a banner: “needs a hull edge”, “blocks the path to
the helm”, “the tank is full”, “this window is on an interior wall”. Edge placement names
the real reason: `<Part> must be placed on the hull edge.` for an exterior part or ghost
over an interior cell, `<Part> would hang off the deck.` for a footprint that would overrun
the rim, `That site is not on the deck.` for an off-deck site, and the generic `There is no
room for that footprint there.` when the footprint is on the rim but the cells are occupied.
Where a failing route or path explains the refusal more clearly than words, draw it briefly
and then let it fade.

A receipt strip shows the live deltas while the cursor is over a target: Speed, Comfort,
Weight, Power, or whatever the placement actually changes. Do not make the player compare
the full stat sheet before and after every object.

Ports are hidden in ordinary selection mode. They appear when a system overlay is on, when
a connected part is selected, or when a connection gesture is in progress. This is how the
surface stays quiet without making the network mysterious.

## Undo and feedback

Undo/redo is always available and covers design changes, not completed construction:

- placing, moving, rotating, removing, painting walls/rails, and arranging decor;
- ghost and project edits before Build;
- hull additions, roof items, and route edits;
- a failed action does **not** add a history entry.

Once a part is built, undoing its construction is not an undo action. Use the normal
unfit/salvage rules. A project that has been armed can be paused or cancelled for items not
yet built; items already built remain. Completion guards prevent undo/reload from
double-awarding a goal or double-spending materials.

Placement has a physical response: the held object lifts and gains a shadow, a valid socket
magnetises it, release settles with a wooden knock or metal latch, and undo is quiet and
immediate. Invalid targets give a soft refusal, not a red wall of text. Detailed motion and
sound rules are in [visual-language.md](visual-language.md).

## The catalogue and the current project

A catalogue card has exactly one primary action:

| State | Primary action | Secondary |
| --- | --- | --- |
| Owned in the locker | **Place** | Details |
| Not owned / known blueprint | **Add to project** | Details |
| Already in the project | **Remove from project** | Details |

“Make for locker” is a secondary detail action. “Craft to locker” is not the happy path.
A town work order becomes a **buy missing here** action on the same project. The Wishlist
holds pinned blueprints and seen designs; it is a catalogue filter/lens, not a separate
planning flow.

The catalogue is a dense, scannable grid of icons and short rows, not a wall of prose cards.
Hovering an item shows a compact preview — traits, a grouped port gist, cost, and one useful
teaching line such as “Pairs with: Smelter — heat duct” — in a floating strip pinned to the
top of the right panel, beside the scrolling catalogue. The strip never moves the cards, so
the grid stays under the eye, and it stays readable when the catalogue is scrolled down to
the last cards. Details open on demand and carry the full per-port chips. The empty Workshop
project is a single compact row, and the filter rows are tight so the first designs start
above the fold.

### Blueprint, owned, and project

These are distinct facts:

- **Blueprint** — the player knows the design.
- **Owned** — a finished part sits in the locker and can be placed immediately.
- **Project** — the current list of additions the player wants to make.
- **Build** — the commitment that turns the project into work.

Any known item can be added to the project as a ghost, even if the house cannot afford it.
Ghosts can be moved, rotated, removed, and reordered freely before Build. Ghosts show their
cost and planned effect on the house. They participate in Run, but not in navigation,
occupancy, or permanent stats until built.

**Build arms the project.** When armed:

- Materials that are available are consumed as each item is built.
- Missing materials are gathered by the existing autopilot and protection rules.
- Items build in order as their costs become available. There is no separate construction
  timer or a second waiting queue.
- The crew performs a short, skippable construction ceremony: walk to the site, scaffold
  the ghost, hammer/puff/latch, settle. It may be skipped without losing the result.
- The project can finish while the player is away; a returning player finds the house
  already built and receives a brief acknowledgement, not a mandatory replay.
- Built items are real. Later changes use unfit/salvage or a new project.

The project is the single answer to “what am I building?” It appears in the Workshop, the
world HUD, and Supplies as the same object. Supplies becomes a checklist of what is needed,
held, gathered, and ready, with collection limits as secondary controls. Planning is free
and does not spend or reserve resources; arming Build is the commitment.

Town work orders and home additions must not create parallel queues, costs, or offline
paths. Reuse the existing goal, protection, autopilot, recipe, and completion systems rather
than building a second planner.

### Buy missing here and project-card tooltips

While docked, the shared Project card's **Buy missing here** covers every costed item, not
only modules:

- A module ghost (at any index) keeps the atomic quote-and-fit path: buy the shortfall at
  this town's prices, fit the part and satisfy that ghost.
- The next frame/locomotion/expand/alcove item (index 0) buys the shortfall of its derived
  cost at this town's prices and builds it immediately through the real Workshop primitive;
  the primitive pays the item's own coin cost and consumes the hold in the same synchronous
  step, so bought materials never linger where auto-sell could take them. The project is not
  armed; an already-affordable or free next item reads **Build here** and buys nothing.
- A later non-module row keeps a disabled button so the capability is visible, with the
  reason `Earlier project items come first — build them first, or reorder this one up with ↑
  before Build.` Growth rows are priced at the deck the earlier items will grow into, so
  reorder the row up with ↑ to make it next.
- Refusals (not enough coins, envelope, frame support, unknown blueprint, stale site) show
  in the card under the item row (`[data-project-buy-error]`) in the Workshop, Supplies and
  HUD. A refused purchase changes nothing unless the real primitive unexpectedly refuses, in
  which case the purchase is rolled back.
- In the Workshop a successful buy (build or fit) is completed construction, not a design
  edit: it clears the session undo stack (D7), so Undo/Ctrl+Z cannot shrink the built home,
  un-fit the bought part, refund the purchase or leave the town's reputation, prosperity,
  trades and price saturation behind. The `commitMutation` wrapper is only the
  restore-on-throw guard; a refused buy changes nothing and leaves the existing history
  untouched. (The independent verification pass caught the earlier undoable-buy version,
  which also let a buy+undo cycle pump a town's prosperity at no net coin cost.)

The card's informational icons carry native tooltips: the resource/coin icons on progress
rows repeat the row's have/need text (e.g. `Wood: 10 aboard / 28 needed for the project (18
still to gather)`), cost chips name the resource and have/need, the header icon names the
current build project, and the collapse chevron is decorative (`aria-hidden`, no duplicate
tooltip). The same convention runs through the catalogue, inspector, spec sheet, Run panel
and work-order rows: icons that identify a value explain it; decorative glyphs stay quiet.

## Run

Run is a short diagnostic of the current house, including its ghosts. It runs for roughly
10–20 seconds: the real network and production solve runs against the planned house, flows
animate, machines run at their real limits, and the game reports the first thing worth
fixing.

Run does not consume resources, write a save, trigger rewards, or become a state the player
has to manage. Leaving cancels it. It is how the player asks “what happens if I do this?”
without committing.

## Growth, hull, roof, and materials

The hull is a connected set of active tiles, not a rectangle. In the final model:

- A new tile is added on a free hull edge. Tiles must remain connected. A tile may be removed
  only when empty and safe to remove.
- Hovering the hull reveals ghost tiles and shaped templates: rear alcove, side porch, roof
  deck. A template is a shortcut that adds a group of tiles, not the only expansion
  vocabulary.
- Growth is a project like any other and uses the same crew build path.
- The frame and locomotion rules limit payload and support. There is no wheel-wear or
  structural-engineering simulation.
- Exterior parts and their project ghosts follow the hull wall that moves: a part on the
  old rear hull stays on the new rear wall after width/alcove growth, a part on the old
  bottom hull moves down with the new bottom row after height growth, and a corner part
  follows both, with rotation and provenance travelling with the anchor. A part or ghost
  placed away from the hull edge is refused with `<Part> must be placed on the hull edge.`;
  a footprint that would overrun the hull says `<Part> would hang off the deck.`.
- Shrinking never strands the driver, cat, or door. Removing a tile that would break access
  is refused with a local reason.

The roof is both a view and a build layer. Roof items claim roof tiles; they remain on the
house while travelling and affect its closed-roof silhouette. Skylights send light into the
room below, a chimney vents when its stove/smelter is active, a roof garden adds comfort,
and luggage, a mast, a flag, or a water tank changes the shape. Roof items use the same hand,
cost, and project rules as interiors.

Exterior mounts — tools, tanks, cargo pods, awnings, steps — may hang from a hull edge or the
roof instead of taking interior floor. They still have a footprint, a mounting rule, cost,
support, and a visible overhang; they count for silhouette and clearance. They are normal
palette/project items, not a separate outside mode.

Each new hull tile or wall panel chooses a material family — timber, scrap plank, tin sheet,
riveted iron, glass — with visible local variation and the simulation's weight/insulation
consequences where they apply. There is no global “house skin”. A home built across a
journey should show its history as a patchwork.

Remove the rectangular Lengthen/Widen controls. Growth lives on the home. The old rear-alcove
shortcut may remain as one named template.

Doors, windows, and railings are wall/edge items. They consume no floor tile. A front door
is an exterior opening and the home's access point; a window is a wall fitting with the
existing comfort/light effects. This is part of the tile foundation, not an extra mode.

## Rooms

Walls and doors create rooms; there is no Room tool. A room is a connected region bounded by
the wall layer and hull edge; doorways connect rooms without merging them. Rooms are named
from their contents (bunkroom, galley, engine bay, hold) and can be renamed.

Room containment aggregates the existing local warmth, noise, and comfort fields. It does
not introduce a new room meter. Show rooms through a subtle floor tint, door swing arcs on
the plan, and a collapsed room/systems list with occupants and problems. Add a **comfort
lens** that shows noise, warmth, and predicted rest quality at each bed, so placing a noisy
machine beside a bunk is a visible design problem.

## Connections and diagnostics

Keep power, heat, and fuel as three media with the existing buffers, throttling, standalone
baseline, and priority rules. Change only how connections are made and kept:

- Adjacent compatible ports auto-couple as they do now.
- For a non-adjacent connection, drag from an output port to a compatible input port. A
  ghost route follows empty floor or wall space, avoids solid footprints, and shows cost
  and any medium conflict before committing.
- If the shortest sensible path is not the right one, one waypoint lets the player choose
  an alternate route. Routes cost by length and are part of the project.
- Routes are drawn as copper wire, blue pipe, or terracotta duct in their overlay:
  rounded elbows, grommet ports, directional flow, slow pulse when throttled.
- Remove wire, pipe, and duct fixtures from the catalogue. There is no per-segment conduit
  inventory, no pipe pressure, and no item entities.

Only one network overlay is visible at a time. Unrelated ports and networks recede. The
summary answers a question rather than dumping numbers:

> Power 5.0 / 5.9 — the Claw Arm is slow because power is short. **Show power.**

Clicking it highlights the affected parts and routes, not every network in the house.
Problems are pinned to the object: a ring or chip on the underpowered claw, blocked door,
inaccessible bunk, or starved smelter, with a plain-language cause and an offered fix that
becomes a ghost in hand. The game never applies the fix on its own.

The Space overlay shows walkable areas, blocked doors, and unreachable machines. The
Comfort overlay shows local noise/warmth/rest quality. Walls, aisles, and placement matter
because the player can see the consequence.

## What stays

The following existing systems are foundations, not things to replace:

- one functional tile, edge walls, free rotation, derived footprints, driver/cat navigation;
- the power/heat/fuel solver, throttling, buffers, and standalone baseline;
- the roof-fade hybrid, shared light/shadow model, and atmospheric world;
- the goal/autopilot/protection/recipe/completion logic behind the project;
- one offline path, one-shot guards, and side-effect-free previews;
- code-drawn art and a self-contained build.

The rework changes the unit of design — the home and its real scale — and the surface through
which the player handles it. It does not add belts, new needs, a new economy, or a second
game mode.
