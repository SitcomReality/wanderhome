Most of what isn't clicking seems to come from one thing: the home is modelled, drawn and edited as an inventory grid rather than as a space. One cell holds one icon, the driver fills a whole cell, the door and window are front-view pictures lying on the floor, and you edit it all in a separate menu. You've already built most of the fixes as side-modes (quarter-cell props, edge walls, Plan, the cutaway roof), so the overhaul is largely promoting those into the main model.

## 1. One projection rule for everything

I'd keep the flat style and change the rules it follows. Your trees, rocks and torii gate already share one rule: the base sits on flat top-down ground and height is drawn up the screen. The house is the only thing that ignores it, which is why it reads as a board.

- **Give the house height the same way.** Put the wheels on the ground, the deck above them, and walls rising to a roof drawn shifted up-screen. The ground stays undistorted, so free rotation still works.
- **Test it cheaply.** Draw the wall outline 10–15 times, each copy a pixel or two higher (sprite stacking), then draw the roof on top.
- **Roof on from afar, off up close.** Zoomed out, it's a little building with a chimney trundling along. Zoom in or step inside and the roof lifts away, with the walls dropping to thick, sill-height stubs.
- **Fixed things rotate, living things don't.** Furniture and machines are drawn top-down with height and turn with the house. People, the cat and loose items stay upright on screen.
- **Use one sun.** Replace the ellipses with footprint-shaped shadows cast in a shared direction that lengthens toward dusk, plus a tight contact shadow under everything. Windows throw light patches across the floor by day and warm ones onto the ground at night.
- **Tie it to the world.** Build towns from the same wall-and-roof kit so they share a scale with the house, and leave tracks and dust behind the wheels.

## 2. Scale: make floor

A place is mostly the empty space between things. Split each cell into 2×2 tiles (the quarter-cell you already use for props), where one tile is one person standing.

- Parts get footprints: a stool is 1×1, a bunk 1×2, an engine 2×2.
- Doors, windows, shelves, lamps and pipes live on walls and cost no floor.
- The 3×2 starter becomes 6×4 tiles: a bunk, a stove, a driver's seat, a crate, and visible floorboards between them.
- Your 7×5 maximum becomes 14×10, about five or six small rooms, which fits "comfortable for a handful".
- Pull the default camera in. In the night shots the house is roughly 1% of the screen.

This is the expensive step, because every part needs a footprint and new top-down art.

## 3. Building: pieces instead of buttons

- **Hull as pieces.** Deck tiles, wall segments and roof panels are placed one at a time, each in a material (scrap plank, timber, tin sheet, riveted iron, crystal glass) with its own weight, toughness and insulation. Expanding means placing deck next to deck, so porches and L-shapes come free. Upgrading one wall at a time makes every house a visible patchwork of its history. Raft is the reference.
- **Wheels as load-bearing parts.** Each axle carries a set weight, which replaces "Max 7×5" as the limit on growth.
- **Salvaged one-offs.** Wrecks and ruins yield specific pieces (a porthole, a chapel window, a boiler from a dead tractor) that remember where you found them. Leads looks like the natural home for this.
- **Ghosts.** Let players place anything, affordable or not. Unaffordable pieces stay as translucent ghosts with a shopping list, the autopilot gathers for them, and the crew builds them. That replaces Plan, Craft to locker and the Plan column with one idea.
- **Upward, later.** Once things have height, a roof deck, crow's nest or chimney stack does more for a distinctive silhouette than extra floor area.

## 4. Workshop: a camera move, not a menu

- **Build in place.** G zooms into the parked house, the roof lifts, and a slim palette docks along the bottom.
- **One grammar.** Pick an item and a ghost follows the cursor; click to place, click a placed thing to lift it, drag to draw walls and pipes, right-click to cancel. The item knows whether it snaps to a tile, a wall or a tabletop, so Edge and Dress modes disappear.
- **Consequences shown where they land.** Holding a noisy machine tints the tiles it disturbs and shows the comfort loss on the bunk it would ruin. Holding a pipe switches on the fuel overlay by itself.
- **Problems pinned to the thing.** Put a flashing ⚡ over the claw arm that says something like "needs 3, getting 1.2" and offers the fix as a ghost in your hand. That beats "at 85%, bottleneck: Cockpit" in a side panel.
- **Shops work the same way.** Clicking a blueprint in town puts its ghost over your house, and placing it buys it.

## 5. Factory: space is the puzzle

In a home this size the constraint is room, not throughput. The puzzle becomes footprints, walkways, wall access for outside tools, and keeping hot, noisy things away from beds. Chains can stay two or three steps long.

- **Crew carry by default; automation is the upgrade.** The claw drops logs in a bin and someone walks them to the saw bench, until a chute does it instead. Automation frees people to cook, nap and sit by the window, which is where comfort comes from, so the factory serves the home. Cosmoteer does a combat version of this.
- **Visible flows.** Pipes are dragged along walls as copper runs with something moving in them. Cargo is stacks on shelves rather than 45/220.
- **Use the fact that it moves.** An axle shaft drives the mill only while rolling, and stills, kilns and drill rigs only work parked. Rain fills roof tanks, and cold country cools the engine but chills the bunks. Route choice becomes part of production.
- **One new thing to route per tech era.** For example, heat arrives with copper and steam, then fuel and power with iron and engines.

## 6. Life aboard

- **Rooms.** Any walled-in area gets its own noise, warmth and light, and a name from its contents (bunkroom, galley, engine room). Your hot/cold/noisy rules already do most of this.
- **Livelihood or life.** Every tile is one or the other. Passengers from towns (you already have named residents) need a seat or bunk and pay in fares, favours and stories, which is a reason not to fill the place with machines.
- **A camp ritual.** On parking, legs drop, the awning rolls out, steps fold down and lanterns light; it all packs away on departure. Some machines deploy only in camp.
- **A camera for watching.** When nothing needs attention, drift in on whoever is doing something inside.

## Order I'd do it in

1. Stacked walls and roof, directional shadows, closer camera. If that doesn't make it feel like a place, the rest won't either.
2. The finer grid and in-place build mode with ghosts.
3. Crew hauling, visible goods, pipes on walls.
4. Hull materials, salvage finds, camp unfolding.

How is the house drawn at the moment: canvas shapes in code, or sprites? That decides whether the height effect is better done as stacked layers or real extruded geometry, and I can sketch either.