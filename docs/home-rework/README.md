# The Home Rework

**Status:** approved and under way. G0 (scale lineup) is approved (2026-12-20). M0 — the
scale and tile foundation —, M1 — visual language and stage —, M2 — the one-hand
Workshop — and M3 — imagine and build — are implemented and verified (2026-12-21). M4–M7
are pending. Two human review/playtest passes of the M0–M3 vertical slice have had their
findings fixed — the first pass (2026-12-21) and the second playtest pass (2026-12-22) —
and re-review is the next gate. This remains the source of truth for the rest of the pass.
**Use:** read this file, then [decisions.md](decisions.md), before changing the game's scale,
vehicle, Workshop, or interface.

The six vehicle-building reviews and the earlier plan were absorbed into this suite and then
removed. The screenshots they used are kept as before-reference in
[reference/screenshots](reference/screenshots); they show what the rework is moving away
from, not the target look.

## What this is

The game's vehicle systems are no longer missing. What is missing is a coherent home:

- the **scale** of people, homes, buildings, trees, and the vehicle was never designed;
- the **Workshop** was tabs, modes, ports, quarter-cells, and statistics instead of a
  home the player handles (the modes are gone since M2; the home-as-a-place work continues
  through M3+);
- **expression** is restricted while **commitment** is weightless;
- the **visual language** is split between a hand-drawn world and a browser dashboard;
- the **house** has no room for rooms, the roof is not a place, and the factory is read
  through numbers rather than consequences.

This rework moves the unit of design from the inventory row to the home. It changes the
scale of the world, replaces the vehicle grid with person-sized tiles, makes building
mode-free, gives the player a free planning layer and one meaningful project, makes the
hull and roof grow as shapes, makes rooms and routes spatial, and gives the whole game one
visual language.

The target experience is:

> You stop at the house, the roof lifts, and the home fills the screen. You pick up a crate,
> see what it does, and put it down. You can undo. You sketch an unaffordable engine bay as a
> ghost and leave it in the project. The crew gathers the iron and builds it. You run the
> house for a moment and watch the claw run out of power. When you leave, the roof closes,
> and it looks like a home from the road.

## What is in scope

- Human/settlement/tree scale and the person-sized vehicle tile grid (**D1, D2**).
- The Workshop as the parked home, one hand, no authoring modes, undo (**D4, D5, D7**).
- Free ghost planning, one current project, no construction timers, Run diagnostic
  (**D6, D8**).
- Walls, doors, windows, shaped hull growth, roof layer, materials (**D9, D10**).
- Derived rooms, drawn routes, spatial diagnostics (**D11**).
- Art direction, tokens, typography, icon family, component language, motion/audio
  (**D13**).
- The world HUD and rest-of-game UI catching up after the home works (**M7**).

## What is not in scope

Trailers, isometric/side-view art, belts or worker-hauling production, pipe pressure, new
needs/chore meters, new resources or tech tiers, a worldgen/biome rewrite, a town social
AI rewrite, a full audio redesign, and any external font, image, audio, model, or runtime
dependency. The full list is in [decisions.md](decisions.md#deferred-or-excluded).

## Read in this order

1. **[decisions.md](decisions.md)** — the canonical design decisions (D1–D16), terminology,
   rejected alternatives, and exclusions. If two docs disagree, this one wins.
2. **[scale.md](scale.md)** — the reference human scale, the vehicle tile grid, buildings,
   trees, settlement guidance, and the first design gate.
3. **[visual-language.md](visual-language.md)** — art direction, tokens, typography, icons,
   components, motion, sound, and world presentation.
4. **[workshop.md](workshop.md)** — the Workshop's behaviour: hand, catalogue, project,
   Run, hull, roof, rooms, routes, and diagnostics.
5. **[roadmap.md](roadmap.md)** — gates, M0–M7, the vertical slice, final acceptance, and safe
   parallel work.
6. **[engineering.md](engineering.md)** — implementation model, save/idle/preview rules,
   tests, performance, likely files, and the agent workflow.
7. **[reviewing-the-slice.md](reviewing-the-slice.md)** — the player-facing walkthrough and
   pass criteria for the M0–M3 vertical-slice gate.

An agent about to implement a milestone should read decisions, the relevant topic doc, the
roadmap section, and engineering. Reading only the roadmap is not enough.

## First gate and vertical slice

**G0 — Scale lineup.** Before any implementation or final art, render the lineup in
[scale.md](scale.md) at actual scale. Review it with the user. If the humans, door, cottage,
shop, tree, and home do not look like one world, change the scale sheet and rerun the lineup.
Do not start M0 until the lineup is approved. **Approved (2026-12-20);** see
[reference/scale-lineup-g0.png](reference/scale-lineup-g0.png). M0 started only after that
approval and is implemented (2026-12-21).

**M0–M3 — The vertical slice.** This is where the scale foundation, the visual stage, the
one-hand Workshop, and the free-project/Run loop are proven. M0, M1, M2 and M3 are
implemented (2026-12-21), and two playtest/review passes' findings are fixed (2026-12-21
and 2026-12-22). Stop for the human review of the slice before starting M4. Do not start M4
(shaped hull and roof) until the slice passes the gate in
[roadmap.md](roadmap.md#vertical-slice-gate).

The player-facing review guide is at [reviewing-the-slice.md](reviewing-the-slice.md).

## Working agreement

- **One decision file.** D1–D16 are not suggestions. If an implementation cannot meet one,
  stop, fix the decision record and the affected docs, then proceed.
- **No accidental scale.** Use the `SCALE` contract and the ratios in
  [scale.md](scale.md). A new part or building cannot quietly invent its own size.
- **No parallel systems.** The project reuses the goal/autopilot/protection logic; routes feed
  the existing network solver; rooms derive from walls. Do not add a second planner, solver,
  or room grid.
- **No extra modes.** If a new feature needs an "X mode", ask whether it is a hand, a view,
  an overlay, or a content category first.
- **One integrator for shared state.** If several agents work at once, one integrator owns
  grid, scale, project, and route changes. See the parallel-work notes in the roadmap.
- **Saves are disposable across this rework.** Do not build compatibility for pre-rework
  saves. The current-version save must still round-trip; bump the version and keep the raw
  save keys/export envelope. See D15 and [docs/saves.md](../saves.md).
- **Update the shipped docs.** [docs/architecture.md](../architecture.md),
  [docs/gameplay.md](../gameplay.md), [docs/testing.md](../testing.md),
  [docs/saves.md](../saves.md), and [docs/conventions.md](../conventions.md) describe current
  behavior. Update them as behavior lands, not only at the end.
- **Use the real acceptance tests.** A screenshot is evidence, not a substitute for a
  pathing check, a save round-trip, an offline check, or a one-shot guard test.

## Status

**G0 is approved** (2026-12-20); see the [approved scale lineup](reference/scale-lineup-g0.png).
**M0 is implemented and verified** (2026-12-21): the world runs at H = 8 (child 6, cat 4),
the home grid is 6×4 → 14×10 with frame support caps, all part footprints are explicit,
doors/windows are hull-edge items, town houses and trees follow the scale contract, and the
save format moved to v13 (v14 at M2, v15 at M3, v16 after the second M3 playtest pass).
Evidence: [test/m0-grid.mjs](../../test/m0-grid.mjs),
[test/m0-scale.mjs](../../test/m0-scale.mjs), and the full scenario suite.

**M1 is implemented and verified** (2026-12-21): the Workshop and world HUD now use one
storybook-engineering language — paper/ink tokens, type/spacing/motion scale, a drawn icon
family and resource glyphs, and shared primitives — over a new shell and roof (pitched
shingled roof, chimney/smoke, skylight, roof garden/luggage/vent, porch/dormer openings,
bumpers and lamps, wheels/suspension, thick cutaway walls and a recessed floor). Night is
rebalanced around the warm home rather than the headlights. The Workshop is a full-window
paper drafting-table workspace with an auto-fit camera (6×4 → 14×10), the existing plan UI
as a pinned Project card, the four persistent stats (Speed, Comfort, Cargo, Power) with
details on demand, and the inspector in the right panel; the world HUD is warm dark ink with
drawn icons and `data-hud` hooks. Old interaction mechanics (tabs, Edge/Dress, net picker)
still remained at that point — M2 removed them — the world camera was unchanged, and the
save format was still v13. Evidence:
[test/m1-visual.mjs](../../test/m1-visual.mjs), fixed captures under
`.artifacts/m1/evidence/`, and the full scenario suite including
`test/visual-lighting.mjs`.

**M2 is implemented** (2026-12-21): the Workshop is one-handed and mode-free. One explicit
state (hand, selection, roof view, overlay, project) replaces the tabs, Edge/Dress/net
booleans; roof Auto/Open/Closed and overlay None/Power/Heat/Fuel live in the canvas corner.
Owned parts place freely, structure and decor are ordinary catalogue objects, props take
free tile-local positions, and every design edit in the open session is undoable (plan
completion is deliberately not rolled back). At M2, known-but-unowned parts kept **Make for
locker** as the catalogue primary with the legacy Plan as a secondary; M3 replaced those
with the project ghost actions. The save format moved to v14 at M2 (free dressing
positions), to v15 at M3, and to v16 after the second M3 playtest pass. Evidence:
[test/m2-hand.mjs](../../test/m2-hand.mjs), captures under `.artifacts/m2/evidence/`, and
the full scenario suite.

**M3 is implemented and verified** (2026-12-21): planning is free and one project commits it.
`game.project` (ordered ghost items, armed, paused) replaces the old single goal; any known
costed addition can be ghosted at a valid site, moved/rotated/removed/reordered before
Build, and the shared ProjectCard appears in the Workshop, Supplies and the world HUD. The
catalogue uses Place / Add to project / Remove from project with Make for locker as a detail
action; town work orders are per-item **Buy missing here**; structure and decor stay
immediate. **Build** arms the project, consumes available materials, and builds affordable
items in order through the real primitives with no timer, while the autopilot gathers the
rest; an armed project completes through the one offline path and its away report
acknowledges crew builds. Pause, resume and cancel work on unbuilt items; completed
construction is never undone (Build, crew builds and successful town purchases clear the
session undo history), and
completion guards hold across reload, undo/redo and offline. **Run** is a transient,
side-effect-free diagnostic of the current design including ghosts, using the real network
solver, with a Show power/heat/fuel action. The brief scaffold/puff/settle ceremony is
visual-only and skippable (audio stays M6). The save format moved to v15 at M3 and to v16
after the second playtest pass (the saved project plus the explored map; older saves are
backed up and replaced, not migrated), and one rectangular expansion is tested with
ghost-site remapping. Evidence: [test/m3-project.mjs](../../test/m3-project.mjs), captures
under `.artifacts/m3/evidence/`, and the updated scenario suite.

**M3 review follow-ups (2026-12-21).** The first player review pass surfaced five issues,
all fixed before re-review: the catalogue hover slip is now a pointer-transparent overlay
pinned to the top of the right panel, so cards never move and the preview stays visible
while scrolling; the empty Workshop project card, shelf tabs, search row and category strip
are denser (the first part row starts about 256 px down at 1280×720); parts use their
footprint's top edge as the depth key, so the driver at the helm
and the cat on the bunk draw above them; Roof Closed clears every canvas target and skips
interior cues, with a clear "open the roof" refusal while holding a part; and hull fittings
can be picked from their outer art via the nearest rim boundary, with the cell staying null.
Evidence: [test/m3-review.mjs](../../test/m3-review.mjs) and captures under
`.artifacts/m3/review/`; the full 28-scenario suite passed at that point, including the
visual-baseline, lighting and shadow runs. M4–M7 remain pending; re-review was the next
gate, and the walkthrough is [reviewing-the-slice.md](reviewing-the-slice.md).

**M3 second playtest pass (2026-12-22).** A second player review pass surfaced nine
findings, all fixed before re-review:

- **Depth.** The house now draws after the world-body pass, so trees, rocks, webs, debris,
  town buildings, residents and ground critters never sort over the roof; its own parts
  still Y-sort locally, and the outside player still sorts against the house by base Y
  (occluder fade now applies only to that player).
- **Minimap.** Only charted country is painted (one persisted set of revealed 4-tile cells,
  28-tile reveal radius, 4-tile reveal step, capped and pruned); unknown towns/sights stay
  hidden until charted, while journal-known towns, visited sights, home, the vehicle and
  the waypoint/trade-run marker draw over fog. Left-click and right-click both set a
  waypoint (right-click prevents the browser menu), and clicks over unexplored ink still
  drive into the unseen; the legend stays town/wish/sight while titles and the HUD help line
  explain click/right-click and dark = uncharted.
- **Full hold and auto-sell.** Auto-sell defaults on for every resource; Lock and the armed
  project's protection are the deliberate hold-backs. A full hold with nothing sellable
  shows an actionable status/notice (`Cargo full — nothing set to auto-sell`, `… all locked
  from auto-sell`, `… reserved for the project`, `… trade runs are off`, etc.), retries every
  4 s and logs once per episode. Trade runs never depart unsellable, cancel if the hold
  stops being sellable, settle at the current town on arrival and do not bounce. Auto-return
  is deliberately not auto-disabled; auto-sell, Lock, Settings, project pause/cancel/remove
  and UI handlers wake the blocked trade, and harvesting resumes on its own once room frees.
  Forage and Wander are the harvesting choice, with clarifying tooltips.
- **Edge parts.** Art overhang follows the hull walls the footprint actually touches (a
  mid-front claw juts `+x` alone; a corner claw juts on both walls), and exterior parts and
  project ghosts follow a hull wall that moves on width/height/alcove growth. Hovering an
  edge part or ghost over an interior cell now says `<Part> must be placed on the hull
  edge.` (or `<Part> would hang off the deck.` / `That site is not on the deck.`), while an
  occupied edge site keeps `There is no room for that footprint there.`.
- **Project shopping.** **Buy missing here** now covers every costed project item while
  docked: modules keep atomic buy-and-fit; the next frame/loco/expand/alcove item
  atomically buys its shortfall at this town's prices and builds through the real primitive
  (paying its own coin cost and consuming the hold, never arming the project); later rows
  keep a disabled button explaining `Earlier project items come first — build them first,
  or reorder this one up with ↑ before Build.`; an already-affordable row reads **Build
  here**; failures surface in the shared card (`[data-project-buy-error]`) across Workshop,
  HUD and Supplies. A successful buy is completed construction and clears the session undo
  stack (D7); independent verification caught and fixed an earlier undoable-buy version
  that let a buy+undo cycle refund the purchase while pumping the town's reputation,
  prosperity and trade count. `test/project-shopping.mjs` now asserts the non-undoability.
- **Tooltips.** `Icon` renders a native SVG `<title>` from `title`/`tooltip`;
  `ResourceIcon`/`CoinIcon` always carry one; project progress rows, cost chips, work-order
  rows, network chips, Run rows and the rest of the UI's informational icons explain
  themselves, while decorative glyphs stay `aria-hidden`.

The run save moved to **v16** with the `explored` map (v15 and older are backed up and
replaced; no migration). New scenarios: [test/vehicle-depth.mjs](../../test/vehicle-depth.mjs),
[test/edge-parts.mjs](../../test/edge-parts.mjs),
[test/minimap-fog.mjs](../../test/minimap-fog.mjs),
[test/trade-full.mjs](../../test/trade-full.mjs),
[test/project-shopping.mjs](../../test/project-shopping.mjs) and
[test/icon-tooltips.mjs](../../test/icon-tooltips.mjs); captures live under
`.artifacts/m3/review/` (`vehicle-*`, `minimap-fog-*`), `.artifacts/m3/edge-parts/`,
`.artifacts/m3/trade/` and `.artifacts/m3/evidence/` (`project-shopping-*`,
`icon-tooltips-*`). The suite is now 34 scenarios; the existing scenarios were updated to
v16. Independent verification ran the full 34-scenario suite green, audited
atomicity/minimap/save/export/undo behaviour and caught one blocking defect — a completed
town purchase could be undone while the town kept its gains — which is fixed and
regression-tested (successful buys clear the session undo stack). The human re-review is
the next gate; M4–M7 have not started. The reviewer's report is
`.artifacts/m3/review/second-pass-review-report.md`.

The roadmap's table is the progress tracker. When a milestone is approved, update its row and
link the evidence (fixed captures, scenario names, or a short verification note). Do not mark
a milestone done because code compiles.

## Definition of done

The rework is done when:

- with the interface hidden, a day or night screenshot makes someone want to live in the
  little house;
- a new player can place a crate, decorate a bunk, move a wall, undo, and diagnose an
  underpowered claw without help;
- an unaffordable design can live as a ghost, survive travel/reload, and be built without
  losing or double-spending materials;
- an irregular hull, a named room, a roof item, and a drawn connection are usable and change
  what the house can do;
- the idle house visibly works and rests, and people/cat react without needs meters;
- all screens share one visual and verbal language; and
- type-check, build, harness check/smoke, scenario tests, save round-trip, and the frame
  budget pass with a self-contained build.
