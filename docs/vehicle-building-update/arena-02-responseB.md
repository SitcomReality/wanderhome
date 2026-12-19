I wouldn’t start by simply subdividing the grid or rewriting everything in 3D. The main issue is that each part currently exists only as **a square icon in a system grid**, rather than also existing as **a physical object in a place**.

Your vault-wall instinct is useful feedback: you were intuitively trying to create circulation, rooms, and obstacles—the spatial layer that the vehicle is missing.

## 1. Keep the build grid, but separate it from physical space

The visible grid is useful for placement, adjacency, weight, and stats. I would keep it relatively coarse.

Underneath it, give every part physical properties:

- **Footprint:** how much space it occupies.
- **Height:** how tall it is.
- **Collision:** whether it blocks the driver.
- **Interaction:** whether someone can stand beside it, climb it, sit on it, or operate it.
- **Navigation:** whether it leaves enough room to pass.

A vault, boiler, or large furnace should have a solid footprint. A rug should be walkable. A bed or crate might be low and climbable by the cat but obstructing to the driver. Tools mounted on the hull should visibly attach outside it.

For driver movement, use continuous collision shapes or a finer navigation grid—perhaps 0.25–0.5 m cells—while leaving the design grid unchanged. A* pathfinding can then route the driver around furniture instead of walking through it.

This also lets you preview useful things in the workshop: collision footprints, doorways, and whether the driver can still reach the exit after a placement.

## 2. Turn walls into real, optional spatial elements

Your existing **edge-mounted** category could accommodate walls, railings, partitions, and doorway segments. Because these live on cell boundaries, you don’t need enormous numbers of tiny cells.

That would let players create:

- Open, cosy interiors with furniture to walk around.
- Narrow corridors between heavy machinery.
- Partitioned sleeping or workspaces.
- Exterior decks and porches.
- Solid vault arrangements without every small part becoming an obstacle.

The hull perimeter should also be more than a decorative border. Ideally it has at least one real doorway, with a step, ramp, ladder, or other visible exit. Otherwise, “walk off the edge” will continue to undermine the physicality.

The workshop should warn you if a placement seals off the driver or cat from somewhere important, rather than leaving you with a frustrating softlock.

## 3. Replace world icons with actual objects

This is probably the largest visual improvement available.

The workshop icons can remain clear and readable, but the world should show what those parts physically are:

- **Smelter:** a squat furnace with a fire door, chimney, pipes, soot, and heat glow.
- **Steam boiler:** a cylindrical tank, pressure gauge, valves, and connected piping.
- **Vault:** a tall metal container with thickness, a base shadow, and solid collision.
- **Garden:** raised planter boxes and growing plants.
- **Tractor magnet:** an edge-mounted arm, cable, pulley, or bracket visibly extending beyond the hull.
- **Bed or comfort part:** an actual furnishing with a place for the driver to sit or sleep.

At the moment, magnets, gears, medical crosses, and similar symbols make the vehicle resemble an inventory screen. Physical objects would immediately make it resemble somewhere.

The chassis could contribute similarly: wobbly wheels should visibly rotate and wobble, treads should look like treads, paddle fins should move through water, and wading stilts should alter the silhouette. Frame materials should likewise be visible as timber, lashed bone, riveted iron, or living wood—not merely workshop texture choices.

## 4. Give the home an exterior and an “inside view”

A particularly useful approach would be a **cutaway dollhouse view**:

- **At a distance or while travelling:** show a closed caravan silhouette—roof, walls, windows, chimney, wheels, exterior storage, and attachments.
- **When close, parked, controlling the driver, or building:** fade or remove the roof and perhaps lower foreground walls so the interior remains readable.

This lets the vehicle look like an actual home from outside while preserving the layout visibility you currently have.

You don’t necessarily need isometric perspective for this. A carefully handled 3/4 top-down presentation can work, especially with visible object sides, consistent shadows, and proper occlusion. If rotation makes that difficult, staying strictly top-down is fine; collision and better object art will still accomplish much of the work. A separate close-up “home view” while parked is another option.

## 5. Make the driver and cat move through space

For the driver:

- Give them a collision body and a walk/turn animation.
- Let them path around solid objects and through doorways.
- Define interaction positions beside parts: operating a boiler, sitting on a bed, eating at a table, etc.
- Let walls and furniture occlude them correctly.

For the cat, use a small behaviour state machine:

**walk to location → jump with an arc → sit, groom, sleep, or wander**

It can use the same navigation system as the driver, plus jump links for vaults, windowsills, planters, and similar perches. If no reachable perch exists, it chooses another rather than teleporting. Even a simple jump arc and moving shadow will help enormously.

## 6. Unify scale, shadows, and render ordering

Establish a consistent scale—for example, roughly a two-metre build cell, a human-sized driver, and a genuinely small cat. The current zoom levels sometimes make the home so tiny that its interior becomes unreadable, so consider clearer zoom modes or automatic framing when entering the workshop or home view.

For the art pass:

- Use one consistent projection and light direction.
- Add contact shadows where objects meet floors or ground.
- Use ambient occlusion around wall bases and furniture corners.
- Add directional shadows where they help convey height.
- Sort objects by their base position or use a depth buffer, rather than drawing characters simply in front of everything.
- Use simpler exterior/detail levels at distant zooms.

Your night scene’s warm windows and local lighting are already promising. Extending that kind of lighting—window pools, furnace glow, lamp light, chimney smoke—would communicate “inhabited home” very effectively.

## 7. Add lived-in details, not just more systems

Cosiness will come from traces of someone being there: a patched roof, paint colours, an awning, luggage tied outside, a rug, mugs, books, plants, laundry, a cat bed, and a blanket that appears on the bed. Parts can also change with use: furnaces accumulate soot, gardens grow, tools collect dust, and comfort items gradually become personalised.

A small prototype would be enough to validate the direction: one tiny caravan with a hull and door, a vault, a boiler, one partition, a driver, and a cat. If the driver walks around the vault and exits through the door, the cat walks and jumps to a perch, and the close view reads as a caravan rather than a board, you’ll have the foundation you need.

**In short: keep the grid for planning, but make the vehicle a physical, inhabited diorama underneath it.** That should feel like a much more focused improvement than either shrinking every cell or pursuing a full 3D overhaul immediately.