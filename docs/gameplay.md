# Gameplay systems and design rules

Wanderhome is an idle game you can also inhabit. The house drives itself; the player can
nudge, build, trade, and explore, but ignoring it must never punish them.

Milestone labels here (`M0–M7`) are Home Rework milestones; pre-rework workstreams are
named by feature. See [home-rework/roadmap.md](home-rework/roadmap.md) and
[conventions.md](conventions.md#plans-labels-and-changes-of-direction).

## The loop

1. The house rolls across an endless, seeded world.
2. Edge-mounted harvesters gather resources; weapons fight critters.
3. Towns buy and sell resources and stock blueprints; landmarks grant rewards, buffs, rumours,
   and map reveals.
4. Resources buy parts, locomotion, frames, and grid expansions in the Workshop.
5. Discoveries fill the Scrapbook and unlock milestones, postcards, and permanent bonuses.
6. When ready, retire the house: earn Legacy Sparks, spend them on family perks, pick an
   inheritance, and start the next generation.

A run is a house; the family is the meta-game. The Scrapbook, postcards, milestones, perks,
and lifetime totals survive retirement.

## Controls

| Input | Action |
| --- | --- |
| Do nothing | autopilot drives, harvests, trades, and fights |
| `WASD` / arrows | drive manually (inside) or walk (outside) |
| `E` | step outside / climb back in |
| Left-click | focus the game; while inside, click the house to step outside; while outside, click the ground to walk there |
| Right-click | set a waypoint on the world; the house parks when it arrives |
| Minimap click / right-click | set a waypoint at that map point — the same pixel→world mapping, even over uncharted ink; right-click does not open the browser menu |
| Wheel | zoom |
| `T` | take or release the wheel; manual driving is 25% faster |
| `P` | park for a while / resume autopilot |
| `Space` | honk inside / swing at critters and nodes outside |
| `G` / `B` / `I` / `J` / `L` | Workshop / town journal / Supplies & project / Memories / Family |
| `K` | Command palette: search towns, parts, resources and panels |
| `H` | hide the UI |
| `Esc` | close the open panel |

The house drives in `forage`, `wander`, or `heading` mode; a full cargo hold or a manual
waypoint can override that with a trade run or a direct target. It recovers from getting
stuck and from breakdowns on its own.

Manual waypoints park the house when it arrives, instead of immediately wandering off again.
`P` parks anywhere for a timed break, and **Park**/`P` again resumes. A park always expires on
its own, so autopilot can never be left off by accident. Opening a town's panel while
docked also parks it, giving you time to browse.

Destinations respect the current locomotion. A waypoint snaps to the nearest open ground
instead of landing in water or on a cliff, curiosities whose centre is unreachable are
skipped, and a town is met at its settlement gate (or a drivable edge if the gate is
unreachable), so the house does not drive through the market to dock. The house may still hug a coastline while looking for a way around, but it no
longer commits to a spot it can never stand on.

### The map you have charted

The minimap is a record of where the house has actually been, not a preview of the world.
Country starts as deep warm ink; only ground the house has revealed is painted as terrain.
A revealed cell is 4 tiles square, and a 28-tile disc around the house is charted on a new
game and again each time the house has moved 4 tiles; the minimap re-centres on the house
after 24 tiles, and only charted pixels sample terrain (so the fog costs nothing per frame
beyond the existing repaint). The persisted set is capped at 32,000 cells and pruned to the
28,000 nearest the house when it overflows, so the oldest trail edges fade back to ink
first. See [saves.md](saves.md) for the `explored` field.

The map never hides a place the player already knows: journal-known towns (including map
reveals), visited sights, home, the vehicle and the waypoint/trade-run marker are drawn
over the fog. Unknown towns and unvisited sights stay hidden until their own cell is
charted. Clicking or right-clicking anywhere on the map — including unexplored ink — sets a
waypoint at that world point, so the minimap remains a long-distance destination tool;
right-click is prevented from opening the browser menu, and left-click keeps its existing
pixel-to-world mapping. The legend is only the town / wish / sight key (each entry's
explanation lives in its tooltip); the click or right-click instruction and "dark =
uncharted" live in the canvas and card tooltips and in the HUD help line ("Right-click
world, or click / right-click minimap: waypoint").

### A home you can picture

A new house is a furnished 6×4 deck (24 tiles): a 2×2 cockpit at the front, a 1×2 bunk and a
crate in the room, a claw on the front rail, and 16 free floor tiles. The front door and the
window are **hull-edge items** — real openings on the rim of the shell, not floor modules —
placed on the south rim and north rim of the starter. Parts are physical: each has an
explicit footprint and rotation (some machines and storage
take 2×1 or 2×2 cells), plus walkability, workmanship and visual hints. A part's **site kind**
still matters. Exterior fittings — tools, weapons and plating — need the hull edge, so a claw
visibly hangs over a rail. The art overhang follows the hull walls the footprint actually
touches: a part on a mid-wall edge juts outward along that wall only, while a corner part
juts on both walls (so a mid-front claw stays on its row instead of drifting down a row). A
ghost or fitted part refused for being away from the rim says `<Part> must be placed on the
hull edge.`; a footprint that would overrun the deck says `<Part> would hang off the deck.`;
an off-deck site says `That site is not on the deck.`; an occupied edge site keeps `There is
no room for that footprint there.` Floor bays hold furniture and machines; small domestic spots hold
comfort decor such as plants, lamps and trinkets. Boundary items are ordinary catalogue
objects (the Structure category): walls, partitions, railings and doorways mount interior
boundaries and block or open
crossings without consuming the cell, while doors and windows mount the hull rim only. The
Workshop's roof toggle (Auto / Open / Closed) and
the world's closed-roof caravan view show the same house as a roof-off cutaway with low walls,
sorted interior, driver and cat. Roof **Closed** is a resting view: the roof seals the home,
so the inside grid, ghosts, parts, overlays and selection cues are not drawn on top of it and
are not clickable through it; the roof toggle stays available, and a held part refuses with
"Open the roof to work inside." Placement previews the whole footprint and refuses layouts that
would cut the driver off from the helm or door (the door edge is the only way in or out; the
last one cannot be removed); a driver on a cell that becomes solid steps
aside.

From M1 the home's shell and roof are the final storybook form: a pitched shingled roof with
ridge, eaves, chimney smoke, skylight, roof garden/luggage/vent and porch/dormer openings; a
front bumper, headlamps, hitch, rear bumper and tail lamps; wheels with suspension, thick
cutaway walls and a recessed floor. The Workshop is a full-window paper drafting table whose
auto-fit camera keeps the home as the hero as it grows (6×4 → 14×10). From M2 it is also
one-handed: there are no tabs or authoring modes — the catalogue, the canvas-corner roof and
overlay toggles, the project card and the inspectors are the whole interface (details
below). The world HUD wears the same warm-ink language and
drawn icons, with the same help box and event log until M7. At night the warm home halo,
windows and roof details carry the house while the headlamps stay soft.

In the world the home is always drawn in front of every other body — trees and their
canopies, rocks, spider webs, ground debris, town buildings, residents and ground critters
— while its own parts keep their local depth order inside the house. With this art style,
world objects Y-sorting over the roof read as things sliding over the vehicle rather than as
perspective. The outside player is the one exception: they still sort against the house by
base Y, so someone standing in front of the home (south of it) is drawn in front, and
someone behind it (north) stays behind. The occluder fade now applies only to the outside
player.

Icons that carry meaning expose a native tooltip: the drawn `Icon` renders an SVG `<title>`
from its `title`/`tooltip`, `ResourceIcon` and `CoinIcon` always carry one (the resource
name, or a richer have/need/price for a specific row), and rows such as project progress
bars, cost chips, work orders, network chips and Run rows repeat their explanatory text on
the icon. Decorative glyphs (for example the project collapse chevron) stay `aria-hidden`
with no duplicate tooltip.

### The one-hand Workshop

The Workshop has no Edge/Dress/Net modes, no tabs and no mode banners. There is one hand:
pick something up in the catalogue and a full-size ghost follows the cursor; click to place
it (an owned part keeps the hand while the locker holds more copies); click a placed part,
fitting or prop to select it, then click an empty spot to move it, `R` to rotate, or drag it
— dragging a part off the board stores it to the locker, dragging a prop off removes it.
Hull fittings are drawn on and past the rim, so a door's step/leaf or a window frame can be
picked by clicking its outer art from just outside the deck; the cursor does not have to be
inside the tile or the grid.
Holding a wall, railing, door or window and dragging across boundaries paints a run (one
undo entry for the whole run); holding a prop paints a cluster. `Esc`/right-click cancels
the gesture, then the hand, then the selection. Undo/redo (top-bar buttons and
Ctrl/Cmd+Z / Shift+Ctrl/Cmd+Z / Ctrl+Y) covers every Workshop design edit in the open
session — placing, moving, rotating, removing, locker crafting and salvage, and project
ghost edits before Build — and is not saved. Build (arming the project), Cancel, every
completed crew build and every successful town purchase (**Buy missing here** / work-order
fit) clear the session history, so undo can never roll back construction that actually
happened; built parts use the normal unfit/salvage rules.

An invalid target shows a short reason at the site, not a banner — "Doors and windows sit
on the hull rim", "A door needs a walkable tile on its inside", "That would cut off the
driver" — and a placement that would cut access draws the failing path briefly as a fading
dashed line. While the ghost is over a target, a receipt strip shows the live stat, cost
and locker deltas (Speed, Comfort, Weight, Power, Cargo, material cost/returns). Feedback
is visual only: the held object lifts with a shadow, a valid target magnetises it, placement
settles with a ring, refusals pulse softly, and undo is quiet.

The catalogue's four views are **My locker**, **Buildable**, **All designs** and
**Wishlist** (pinned blueprints, designs seen in town, and rumours). Categories include
Structure (doors, windows, walls, partitions, doorways, railings) and Decor (props). Every
card has exactly one primary action: **Place** for owned parts, structure and decor;
**Add to project** for a known-but-unowned blueprint (a ghost in hand, clicked onto a
valid site) and **Remove from project** once it is planned; **Make for locker** is a detail
action (with **Add another to project** when a ghost already exists). Hovering a card shows
a compact preview — traits, a grouped port gist, cost and one teaching line — in a floating
strip pinned to the top of the right panel; cards do not move, the strip stays put while the
catalogue scrolls, and Details carries the full per-port chips.
The empty Workshop project is one compact row and the filters are tight, so the first designs
sit above the fold. The top-bar home summary opens the **Home
inspector**, which holds frame, locomotion and growth: unowned frame/locomotion and growth
add/remove project items, while owned frame/locomotion swaps remain immediate. Structure
fittings and decor are still placed immediately as in M2; the project covers the costed
additions (modules, frames, locomotion, growth).

Hovering or moving a part previews short labels at each affected neighbour ("Smelter: faster
cycles", "Bunk: noisier here") and the Inspector keeps the exact notes. The committed layout
still animates: the smelter glows, the boiler puffs, the chimney smokes. No needs, chores or
attention meters.

The deck is **inhabited**. The driver has a collision body: WASD outside Manual mode walks them
around solid footprints and interior walls with sliding collision (Manual driving keeps WASD on
the vehicle), while errands and the walk to the helm use A* routes on a derived fine navigation
grid. While the house is steering (manual or autopilot) the driver operates the helm; when it is
parked or docked they take authored station spots defined by parts — coffee by a window, a nap
in the bunk, checking a smelter or the boiler, watering a plant, petting the cat, the step when
docked — with a small mood bubble, falling back to ordinary wandering when the furniture is
absent. Stepping in and out goes through the door: an exit request walks the driver there first.
If the way to a chosen spot is cut, the journal says so and the Workshop warning bar explains
it, and a driver standing where a part arrives steps aside with a line.

The owned cat is a real agent too. It walks the deck, makes visible jump arcs onto and off
climbable perches (vaults, the boiler, bunks, crates), and loafs, grooms, sleeps and pounces
between trips. Perches are scored by warmth/coolness fields, sun and quiet, elevation and
closeness to the driver; the cat never teleports. When a part moves out from under it, or a
solid part lands on its spot, it hops to a safe cell with a `!`. A line now and then in the
journal (and its little bubbles) reports what the two are actually doing — "the cat found the
sun spot by the window", "napping by the warm boiler" — rather than unrelated flavour.

### Machines that talk to each other

Parts have **ports** on their footprint edges: copper wires carry **power**, tin
ducts carry **heat**, and copper pipes carry **liquid fuel**. A port covers one logical
connection per footprint side by default (an explicit `cell` adds more), so ports never
multiply as a footprint grows. Compatible ports facing each other
across a cell boundary couple automatically; wire, pipe and duct parts bridge longer runs.
The Workshop's **Overlay** toggle shows one medium at a time — None / Power / Heat / Fuel
(port nubs, animated connectors,
buffer bars and status lamps; the Space and Comfort lenses wait for the home rework's M5) — and the network
panel names supply, demand, storage, throttle
and the bottleneck part. Ports stay hidden otherwise: they appear with an overlay or when a
connected part is selected. In the world, each part carries a small green/amber/red status lamp,
and finishing a real network once plays a short lamp-sweep flourish.

Power is allocated in a ladder: the helm keeps a guaranteed drive reserve first, then active
shields, weapons, tools, processors and comfort extras share what is left, and any surplus
returns to speed. Idle consumers draw nothing. A part that is not coupled to anything still
works at an 80% standalone baseline, so a simple house never needs a network. Heat works the
same way but splits proportionally: one Steam Boiler's 8 heat feeding two Smelters (6 each)
runs both at 67%, and the panel names the boiler as the bottleneck until you add a second heat
source or a ducted hearth. Liquid fuel is the third medium: a Distiller's fuel output fills
connected tank buffers instead of the hold, a Fuel Tank stores it, and a Combustion Engine
burns it from the pipe to add its 15 power. Empty tanks starve the engine, a full tank stalls
the refiller with a clear reason, and freeing room lets it resume.

Network buffers and the once-only completion guards are saved (run format v16). Away time
credits buffered fuel/heat from the same sampled-rate path as the hold, capped by free tank
space, so a connected chain cannot double-credit on save/load. The title-screen preview is
read-only for network buffers and never plays the completion flourish.

The first expansion is a **rear alcove**. Its project ghost shows a dashed future column
attached to the rear of the house; arming Build and waiting for materials moves the rear wall
back one bay once its derived cost is available, lights a second window as a new rear-hull
window edge (no floor tile is spent) and leaves a clear bay for a sleeping nook or a little
metalworking corner. The first one is tuned to be affordable around a first ordinary town
visit — {coins 30, wood 20, stone 20} from the 6×4 starter. Exterior parts and their project
ghosts follow a hull wall that moves: a rear-hull part stays at `x=0` on the new rear wall
after width/alcove growth, a bottom-hull part moves down a row after height growth, and a
corner part follows both walls, with rotation and provenance travelling with the anchor.
Other parts and ghosts keep the normal shift (width growth moves them one column right;
height growth leaves them in place), so planned ghosts stay valid and build at their
remapped sites. Dressing props shift with the deck when a column is added.

### The locker

A **blueprint** is something you know how to make; a **part** is a physical thing you own; a
**fitting** is where it is installed. Finished parts live in a counted **locker** — never cargo,
never auto-sold. Unfitting a part to the locker is free and reversible; moving a fitted part is
free; trying another arrangement never destroys value. **Salvage** is a separate, deliberate
action that returns half the build cost and is confirmed with its yield shown first.

Towns occasionally sell finished parts in their workshop, and the tinker visitor may leave one
as a gift. A finished part works without its blueprint, and installing it never teaches that
blueprint. The Workshop catalogue's views are My locker, Buildable, All designs and the
Wishlist, with search, category chips (including Structure and Decor) and fitting context
when a site is selected, so the question is “what fits here?” rather than “which row was it?”.

### Making it yourself

Blueprints are not just shopping lists. **Make for locker** in the Workshop consumes
a part's recipe — advanced machines want refined goods such as metal, gears, rope or glass —
and places one finished part straight into the locker without spending blueprint knowledge or
fitting it. Known blueprints use the efficient recipe; the handful of critical progression
machines (smelter, kiln, distiller, tinker bench, combustion engine, boiler, loom) also have an
always-available, costlier **improvised fallback recipe** so a run can never stall on one
town's unlucky blueprint stock. Towns still sell both blueprints and finished parts, and the
tinker still leaves gifts. Crafting never teaches a blueprint (even an improvised one), and a refusal
explains itself in the Workshop bar.

Chassis growth is a small project like any other. The deck can reach 14×10 (140 tiles) from
the 6×4 starter, and costs are rebased to that starter: the first expansion costs the
familiar raw materials, later columns/rows ask for refined goods (rope from the loom, gears
from the tinker bench, glass from the kiln, then metal). Costs are derived when the project
is priced and again when the crew reaches the item, so a second queued growth is priced at
the deck the first one reaches. Each frame also carries a **support** limit on how many deck
tiles it can hold — timber and iron carry the full envelope, lighter frames cap growth
earlier — and the Home inspector shows the limit and a blocked item keeps a readable reason
instead of being dropped. There is no timer: an affordable item builds as soon as its cost
is on board (immediately when Build is pressed with the materials), and for a moment bolts,
plating strips and a little dust pick out the new bay. Rear doors and windows stay on the
hull when the deck grows, exterior modules follow the moved hull wall, and dressing props
move with the deck when a column is added.

The domestic layer is a saved, stat-free **dressing** layer: a mug,
stack of books, tea light, copper pot, clay plant or fruit bowl placed anywhere inside a
tile. A prop stores the tile it sits on plus a free offset from the tile centre (clamped so
the art stays inside the tile, gently snapped onto the centre and quarter points); several
props can share a tile as long as they keep a little space between them. Props never touch
occupancy, pathfinding, stats or the network, and are placed, moved and removed with the
same one hand as everything else (Decor category). The title-screen preview, network buffers and
dressing repairs all follow the same save (run format v16) and idle-safe rules.

The vehicle also leans gently into turns and gives a frame-specific suspension wobble at
speed, purely for feel — handling stays with the driving model.

### Settlements, from hamlet to city

Settlements come in four sizes: **hamlets** of two or three roofs, **villages** with a green
and a workshop, **towns** with a proper tangle of streets, and rare **cities** with walls,
taller houses and a market that never quite empties. Most places are small; a city is meant
to be a landmark you remember finding. The minimap marker, safe ring, watch range, stock and
footprint all scale with the tier. Settlements also begin with varied prosperity — a dusty
hamlet and a busy town can exist before the player trades a coin — so the first arrival already
says something about the place.

Every settlement is laid out deterministically from its seed, using a template that fits its
tier: a hamlet is a clearing around a well, a village is a curved High Street, a town is a
market square with winding lanes, and a city is a dense district with a caravan apron. A
plaza, well, workshop, watchtower and gate anchor every layout. Faint dirt roads are
deterministically laid between neighbouring settlements and baked into the terrain, so a
country road widens into the town's own streets. Each building has a footpath to the nearest
street. Buildings read at person scale — adults are 8 px tall, doors and windows are real
openings at that size, cottages run 20–28 px wide under a watchtower around 52 px, and trees
stand 24–40 px tall with hero specimens up to 60 px overtopping the roofs. Settlements are much farther apart than they once were — each region is 110 tiles
across — so reaching the next town is a journey rather than a stroll, and the house cruises
about 20% faster while it is on a country road. Residents do not pathfind through walls: they
walk to the nearest path node, follow the network toward their destination, leave it at the
closest point, and cover the last few steps in a straight line. Each morning's work anchors,
errands, breaks and small side trips are seeded by the day, so the same town has a different
Tuesday.

Architecture follows the land and its local goods. A taiga town has steep snow-capped roofs
and stone footings; a desert town has flat adobe roofs and sun awnings; a jungle town stands
on stilts under thatch; a crystal town sets pale stone with glowing facets. The town panel
names the local style and what the place is known for. Fields plant a matching crop, and
wealth adds flower boxes, lamps, banners and market stalls.

### People with their own days

Homeport's six hand-written residents are still there, but every other settlement now has
its own roster too. A roster is generated from the town's seed: names, roles, colours, one of
six traits, and a particular quirk such as *counts stairs* or *writes letters to distant
lighthouses*. Roles include gardeners, tinkers, children, watchfolk, bakers and couriers, so
a city feels like a place with several kinds of day happening at once.

Residents leave home at staggered times, work, take seated breaks, socialise at the well or
green, and go indoors at night (the watch stays out). During the day they run small errand
loops between a few anchors — a gardener walks from the field to the well to the green, a
courier does a round of doorsteps — pausing at each before moving on, instead of standing at
one spot. Traits break the routine: the curious
inspect the parked house, the playful follow a watcher or chase a beetle, the steady walk the
gate, the bold size up critters, the dreamy watch clouds, and the wry tell terrible jokes at
the well. Honking gets waves, a watch shot makes people look up, and the local cat bolts.
Every town can have a cat, but not every town does. Chickens are not simulated; they are
simply inevitable.

Town memory is per settlement and persisted: visits, honks, trades, and the first and last
day the house was seen. Individual residents also build a small bond when you meet them,
honk near them or give them a lift. The panel shows a 👋 familiar badge after more than one
day of acquaintance. A town-watch kill outside the safe ring can still tempt a bold resident
into sprinting for the spoils; nobody dies over it.

### Prosperity and moving day

Selling goods, buying wares and learning blueprints fill a town's little budget. At 25, 50,
75 and 100 prosperity it visibly gains market stalls, lamps, flower boxes and bunting, its
watch gets a little stronger, and its workshop stocks an extra design. Prosperity never
decays; a place you have traded with stays a little more comfortable.

A first visit is celebrated with lanterns, bunting and a fiddler while you are parked; the
celebration is immediate and rolling on at dawn costs nothing. Word of your trading travels
along the roads as **travelling reputation**: a first trade and each later sale or purchase grow
a town's standing, and some of it crosses one road-hop to neighbouring settlements. Reputation
is shown in the town panel and never changes prices or creates pressure.

Sometimes a resident is waiting at the gate with a bundle and a place in mind: a coastal
town, somewhere warmer, the next city, or simply somewhere east, west, north or south.
Accept and they ride along, appearing in the HUD; dock at any town that satisfies that goal
and they step down, give you a small thank-you, and become part of that town. Their old home
remembers that they left, and the new one remembers they arrived. The whole moving day,
goal included, survives a save.

**Supplies & project (I)** can be opened anywhere, not just in town. The current project is
one ordered list of known additions — modules, frames, locomotion, growth — and is the same
object in the Workshop, Supplies and the world HUD (the shared project card). Planning is
free: **Add to project** at a valid site adds a ghost (also affordable or not), and ghosts
can be moved, rotated, removed and reordered until **Build** arms the project. Once armed,
available materials are consumed in order and the crew builds each item as its cost arrives;
missing supplies are gathered by the normal autopilot and protected from auto-sell. There is
no construction timer or second queue, and an armed project may finish while you are away.
Pause, resume and cancel apply to items not yet built; built parts stay. Ghost edits are
refused while armed (cancel or leave them until Build).

A town **work order** is the per-item **Buy missing here** action on that same project: in a
town's **Blueprints** tab, choose **Fit to my caravan**, pick a fitting site, and either add
the ghost to the project or buy its shortfall and fit it atomically at current prices. There
is no separate plan transaction and no replacement dialog. The project card shows per-item
costs, status and blocked reasons; **Run** opens a transient, side-effect-free diagnostic of
the current design including ghosts, using the real power/heat/fuel solve, and reports the
first thing worth fixing with a button to show that overlay. Run spends nothing, writes no
save and is discarded when closed. The full pin/offered-fix diagnostics arrive in the home
rework's M5.

While docked, **Buy missing here** on the shared project card covers every costed project
item, not only modules:

- A module ghost (at any position in the list) keeps the atomic quote-and-fit path: buy the
  shortfall at this town's prices, fit it and satisfy that ghost.
- The next frame/loco/expand/alcove item (index 0) buys only the shortfall of its derived
  cost at this town's prices and builds it immediately through the real Workshop primitive
  (`buildFrame`, `buildLoco`, `expand`, `expandAlcove`), which pays the item's own coin cost
  and consumes the hold in the same synchronous step — bought materials never linger where
  auto-sell could take them. The project is not armed and the ghost is satisfied. The full
  coin requirement (shortfall + item coins) is checked before anything is spent; if the
  primitive unexpectedly refuses, the purchase is rolled back.
- Later non-module rows keep a disabled button with the reason `Earlier project items come
  first — build them first, or reorder this one up with ↑ before Build.` Growth rows are
  priced at the deck the earlier items will grow into, so building out of order would
  misprice or misplace the list; reorder the row up with ↑ to make it next.
- An already-affordable or free next item reads **Build here** and builds from what is
  aboard without buying materials. A shortfall of coins shows its reason in the card
  (`[data-project-buy-error]`) in the Workshop, HUD and Supplies; an envelope, frame-support
  or unknown-blueprint block disables the row with that reason first.

Each resource has a **Lock** (a floor that is never auto-sold) and a **Collect up to** limit (an
upper bound where the house stops gathering it). Auto-sell is on by default for every
resource; Lock and the armed project's protection are the deliberate hold-backs (see below).
While a project is armed (and not paused),
the house protects its materials from auto-sell, prioritises the matching nodes, leaves cargo
room for the remaining requirements, and stops gathering once it has enough. Arming lifts any
collection limit that would block it (it never lowers one); a paused or unarmed project
gathers nothing on its behalf. Refined materials such as metal or gears also pull in the
inputs for any installed processor that makes them.

### When the hold is full

Auto-sell is on by default for every resource — common, rare and refined alike — so a full
hold cannot deadlock the autopilot on goods it refuses to sell. Lock and armed-project
protection are the deliberate thresholds; auto-sell only sells whole units above both
bounds. A full hold with nothing sellable stops gathering (there is no room) and says why
in the VehiclePanel status instead of "Foraging · FULL":

- `Cargo full — nothing set to auto-sell`
- `Cargo full — all locked from auto-sell`
- `Cargo full — reserved for the project`
- `Cargo full — all locked or reserved for the project`
- `Cargo full — nothing sellable`
- `Cargo full — trade runs are off`
- `Cargo full — no reachable town`
- `Cargo full — waiting to trade` / `Cargo full — setting out to trade`

A near-full hold keeps the activity label and the reason, e.g. `Foraging · cargo 93% —
nothing set to auto-sell`. A warning notice under the status points at the fix (unlock or
tick Auto-sell, lower a Lock, pause/cancel the project, turn Trade runs on, or sell at a
town), and normal states (Parked, Trade run, Docked, Manual, …) keep their own wording. The
reason is logged once per blocked episode, not on every retry, and the blocked retry is 4 s
rather than a minute.

A trade run never departs unless something aboard is actually sellable; if the hold stops
being sellable while rolling, the run is cancelled with `Nothing left to sell at <Town>.
Trade run cancelled.`. On arrival the run settles at the town the house is already at,
sells what auto-sell allows and — if the remainder is still near-full and unsellable — logs
the reason once, waits on the short retry and stays put rather than bouncing to another
town. **Auto-return (Trade runs) is deliberately not switched off** when the hold is
blocked: the state is recoverable and reacts the tick the player ticks auto-sell, lowers a
Lock, pauses/cancels the project or frees room; silently flipping the setting would hide
the reason and leave the player to notice and re-enable it. Choosing which resource to keep
is the player's job through Lock and the project, not a reason to disable trade runs.

Ticking Auto-sell, lowering a Lock, enabling Trade runs (in the HUD, Supplies or Settings),
or pausing/cancelling/removing a project item wakes the trade wait so a blocked hold departs
or sells on the next tick; direct state changes still recover on the 4 s retry.
Once the hold has room, foraging and harvesters resume on their own — nothing is latched.
**Forage** and **Wander** are the harvesting choice: Forage harvests nodes and gathers,
Wander drives around without harvesting (their tooltips say so; there is no separate
harvest switch).

### Journal, navigation and the road behind you

The journal filters towns by name, biome, kind, minimum prosperity, unknown blueprints, pinned and
recently visited; it sorts by distance, recency, prosperity or name and groups by region.
Towns can be pinned or hidden, and the panel remembers its last tab, filter, sort and page. The
best-known buy and sell town for each resource is precomputed in the simulation and shown as a
chip in Supplies and the market, so a long save does not need a full-list scan. A **Journey
Strip** — “the road behind you” — remembers the order settlements were first discovered, their
day and biome, and who is riding along. `K` opens a command palette to search towns, parts,
resources and panels from anywhere, or set a waypoint.

## Systems

| System | What it does | Code |
| --- | --- | --- |
| Driving and navigation | engine power, throttle, autopilot target choice, stuck recovery, trade runs, blocked-hold classification/retry and trade wake (`wakeTrade`) | `game/sim/vehicle/driving.ts`, `game/sim/vehicle/navigation.ts`, `game/sim/vehicle/plan.ts` |
| Harvest | edge tools hit nodes; drops, magnets, and processing chains | `game/sim/harvest.ts` |
| Combat | weapons, projectiles, critters, damage, temporary breakdowns | `game/sim/weapons.ts`, `critters.ts` |
| Towns and trade | docking, prices, stock, blueprints (town "Blueprints" tab), finished parts, rumours, auto-sell, best-known intel, reputation | `game/sim/towns.ts` |
| Work orders & project shopping | **Buy missing here** for every costed project item: modules quote/buy/fit atomically; the next frame/loco/expand/alcove row buys its shortfall and builds through the real primitive; later rows refuse with the earlier-items-first reason; **Add to project** leaves the ghost | `game/sim/vehicle/workOrder.ts`, `project.ts`, `plan.ts` |
| Town watch | static town defenses, safe zones, no spawns near settlements | `game/sim/towns.ts` |
| Settlements & residents | procedural towns, path networks, local architecture, schedules, traits, memories, cats and moving day | `game/world/settlement/`, `game/sim/residents/` |
| Parking | timed stops, waypoint arrivals, town browsing | `game/sim/vehicle/rest.ts` |
| Supplies & project | per-resource collection limits and auto-sell ticks, the shared project card, active-project sell protection/foraging, hold sellability / blocked-trade status, Run diagnostics | `game/sim/vehicle/project.ts`, `plan.ts`, `run.ts`, `components/town/Stores.tsx` |
| Workshop and locker | one-hand placement/move/rotate/remove with undo, project ghosts and Build, site-aware fitting and edge refusals, hull-wall-following growth remap, cutaway, synergies, locker/unfit/salvage, make-for-locker and fallbacks, locomotion/frames, rear alcove with refined growth, free-position dressing layer | `game/sim/vehicle/workshop.ts`, `project.ts`, `design.ts`, `layout.ts`, `dressing.ts`, `vehicleStats.ts`, `components/workshop/` |
| Exploration | landmarks, buffs, rumours, map reveals | `game/sim/exploration.ts` |
| Minimap & charted country | explored 4-tile cells, 28-tile reveal, deep-ink fog, charted terrain, known-place markers, click/right-click waypoint, persisted `explored` set | `game/sim/explored.ts`, `game/render/minimap.ts`, `components/hud/Minimap.tsx` |
| Offline | away earnings at the sampled rate | `game/sim/offline.ts` |
| Family | generations, sparks, perks, inheritance, Scrapbook, postcards, milestones, visitors, coffee, cat | `game/family/` |
| Avatar and cat | driver collision walking, A* errands, helm/stations, door enter/exit, repair, manual harvest/attack; the owned cat walks/jumps to scored perches and rests | `game/sim/avatar.ts`, `game/sim/vehicle/nav.ts`, `game/sim/vehicle/stations.ts`, `game/sim/cat.ts` |
| Machine networks | ports and auto-coupling, power priority allocation, heat and fuel flow, buffers, diagnostics, completion flourish | `game/sim/vehicle/network/`, `game/sim/vehicle/machines.ts`, `components/workshop/` |
| Deck life | station/cat state-derived journal lines and mood bubbles; blocked-route feedback | `game/sim/inhabitants.ts` |
| World life | varied starting prosperity, first-visit celebration, road reputation, journey log | `game/sim/towns.ts`, `game/art/world/townArt.ts` |
| Catalogue and navigation | workshop search/views/recents, journal filters/sorts/grouping, pin/hide towns, remembered panels, command palette | `components/workshop/`, `components/town/`, `components/command/`, `game/sim/towns.ts` |

## Progression

- **Retirement** requires `RETIRE_REQ` (1,200 earned and 3 biomes discovered). It is a choice,
  not a failure; the player can keep the current house forever.
- **Legacy Sparks** come from a run's wealth/earnings, biomes, towns, landmarks, and distance,
  scaled by generation. Each Legacy upgrade has three ranks and is permanent.
- **Inheritance**: the next generation starts by picking one of three random inherited
  bonuses (coins, blueprints, installed parts, resources, a buff, a map reveal, …).
- **Scrapbook** entries are generated from content lists, so new biomes, critters, landmarks,
  and parts appear automatically. Milestones are checked against run/lifetime stats.
- **Visitors** are optional, self-resolving events. Every outcome is positive or neutral; a
  trader who is ignored leaves a small gift, a cat may simply move in.

## Design rules

- **No hard fail state.** The house can break down, lose cargo, and limp home, but it always
  recovers. There is no game over.
- **Every system survives being ignored.** Autopilot, offline earnings, visitors, milestones,
  trade runs, and crew all resolve themselves. A player who closes the tab for a day should
  come back to progress, not a penalty.
- **No daily streaks or FOMO.** The morning coffee is a once-a-day gift (local date), not a
  chore, and missing it costs nothing permanent.
- **Towns are a breather.** The watch shoots nearby critters using gear derived from local
  goods and the town's stock. No critters spawn inside the watch radius, and a parked or
  docked house inside it is not attacked. Town kills drop loot normally; no special cases.
- **Stops are temporary.** Parking always has a countdown and auto-resumes, so the idle
  game cannot be accidentally left switched off.
- **Cozy, specific, gently funny.** Text is warm and observational, never cynical or
  punishing. Keep the house, the family, and the small domestic details in focus.
- **The idle game and the immersive game are separate.** This is the one you leave running;
  *The Last Messenger* is the one you sit down for. Don't add twitch mechanics or fail states
  that demand attention.
- **Numbers go up without runaway pressure.** Costs scale, but the game should stay readable
  and generous; prestige is an invitation, not a treadmill.
- **The world is content-driven.** New biomes, critters, landmarks, parts, and milestones
  should be data entries, not engine branches. See
  [src/content/MODDING.md](../src/content/MODDING.md).

## Writing and tone

- Flavor lives in `src/content/family/flavor.ts` (Scrapbook lines, postcards, cat names, crew,
  letters, welcome-back lines) and in the `desc`/`lines` fields of content definitions.
- Prefer concrete, sensory detail over generic fantasy: a chipped kettle, a cat on the step,
  rain on a tin roof.
- Emoji are part of the UI language (resources, log lines, buttons). Use them consistently
  with existing content rather than inventing a parallel icon set.
- Keep the player's time respected: short log lines, no unskippable sequences, and no
  punishment for being away.
