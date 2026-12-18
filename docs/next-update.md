# Next update plan

This is the single backlog for the next update cycle. It consolidates the vehicle/workshop/
parts redesign discussion with the remaining to-do work moved out of
[performance-ui-review.md](performance-ui-review.md) and
[art-biomes-scale.md](art-biomes-scale.md). Those documents keep their diagnosis and history;
planned work lives only here.

This is a working plan, not a promise to keep existing conventions. The order below is a
priority order, not a schedule. "Exploratory" items are ideas to validate before any engine
work; they can be dropped without affecting the core update.

## Design position

The game already knows how to make a town feel inhabited: people have names, roles, places
and routines. The caravan does not yet get that treatment. The update should make the house
feel like a **place the player lives**, while keeping the idle game relaxing and making
ordinary shopping a one-step action.

Five rules guide the work:

- **A fitting is a place, not a stat card.** The interesting question is "where does this
  go, and what does it do to the room around it?" — not "how do I find this row in a list?"
- **Plan means "work on this while I'm away."** It should not be the thing that stops
  auto-sell from undoing a routine purchase. Shopping in town must work without teaching the
  player the plan, lock and auto-sell systems first.
- **Experimentation is reversible.** Moving or trying a different arrangement must not
  destroy value. Destroying a part is a separate, deliberate choice.
- **Ship the feel before the engine.** One furnished starter home and one rear alcove, on
  the existing grid, can test the whole idea far more cheaply than a new construction
  system. Build the general engine only after the feel has been validated.
- **Idle-first.** Nothing here adds hunger, sleep schedules, chores, failure states or
  pressure to log in. The house and its driver take care of themselves when ignored.

## Workstream 1 — Docked work orders: learn, buy and fit in one place (P0)

**Problem.** Buying materials for a new part currently means: find the part and activate a
Plan in the Workshop, open the Town panel, switch to Market, and match icons against a plan
shown dimmed behind the panel — while hoping auto-sell does not sell the ingredients.
For an ordinary purchase this is far too much system knowledge.

**Proposal.**

- Give the town's **Workshop** tab a clearer name (for example **Blueprints** or **Tinker**)
  so "Workshop" means the player's home workshop, not two different screens.
- Learning a blueprint should be followed immediately by **Fit to my caravan**.
- Treat a fitting as a small **work order**: a target part, a target site on the house, and
  the exact missing materials. For example:

  > **Rock Drill · front-left rail**  
  > Iron ore 10 of 15 aboard · buy 5 here  
  > Scrap 12 of 15 aboard · buy 3 here  
  > **Buy missing & fit · 40 coins**　　Gather instead

  The numbers above are illustrative. The important content is the part, site, material
  names, shortfall, local quote and total price.
- **Buy missing & fit** is one atomic transaction. Check the destination site, town stock,
  current price and coins, then take the materials and install the part together. If
  anything changed, fail without a partial purchase and say which item changed. The
  ingredients must never pass through a state where auto-sell can take them.
- If the town only has some ingredients, offer **Buy what's here, gather the rest** as an
  explicit plan. Show the price, reserve the ingredients, and leave an unfinished ghost at
  the target site. If another plan is active, ask before replacing it. Choosing a work
  order must never silently redirect the house.
- Let the player choose a fitting site before they can afford the part. This makes the
  goal concrete and lets the ghost sit in the home while they save.
- Keep the Market table for intentional trading (buying goods to carry, selling cargo).
  It does not need to become the checkout for every part.
- The existing plan protection, node prioritisation and hold-space reservation remain
  valuable for long-term goals and offline gathering; only the default shopping path
  changes. Interacting with a work order must not rewrite the player's lock or auto-sell
  settings.

**Acceptance.**

- Starting from the town panel, a player can learn a design and end up with it fitted
  without opening Supplies, editing auto-sell, or matching icons across panels.
- A failed or stale quote changes no coins, stock or hold.
- A player who does not know what a plan is can still complete the purchase.
- Paint the planned part and its target site distinctly in the grid and the catalogue.

## Workstream 2 — A home you can picture (P1, prototype first)

This is the largest and most speculative piece. Prototype it before replacing the grid.

### Space that means something

The starter 3×2 grid is awkward not because six cells is a small number, but because every
cell is an edge cell. Edge placement — one of the game's signature decisions — does not
exist yet, while a potted plant competes with a cargo crate for a sixth of the home.

Introduce three kinds of space, still backed by a coarse grid:

- **Floor bays** for things a person uses or walks between: bunk, table, stove, bulky
  machines. The starter should already contain a door, a window, a bunk and a clear strip of
  floor. An empty bay should read as floor, not as an unfilled socket.
- **Exterior fittings** for tools and weapons that need contact with the world. A claw
  should visibly hang over a rail, and its reach should come from *that* rail. Position
  still matters; it no longer looks like an orange tile stored indoors.
- **Small domestic spots** on sills, shelves and walls for plants and trinkets. These can
  still affect nearby furniture (a plant cheering up the hamster wheel beside it) without
  having to compete one-for-one with engines for square footage.

Do not start with freeform rotation, wiring, structural supports or mandatory corridors.
Scarcity belongs in the layout of machinery; not every domestic detail needs an opportunity
cost.

### First expansion

Make the first expansion something the player can picture: **build a rear alcove**. Show
its outline attached to the house before purchase. When built, the rear wall moves back, a
second window lights on the road, and the room can become either a sleeping nook or a hot
little metalworking corner. Both use the same expansion. Tune so the first ordinary town
visit can plausibly afford it; the player should feel the pleasure of making space before
being asked to grind for more of it.

### One layout, two levels of intimacy

Keep the top-down journey view. In the workshop, settle the view on the same house and
open it up: lift the roof, show low walls, furniture and the driver. Preserve landmarks
across views — door, chimney, windows, the big claw — so a tool fitted in one view is
recognisable in the other.

Before committing, sketch a true side-on workshop view and test it against the cutaway.
The cutaway is the first bet because it preserves the front/back and left/right placement
decisions already in the game. Side-on is preferable only if:

- exterior mounts on both sides can be read without translating between diagrams, or
- the design moves to a train of coupled room-wagons, where front-to-back order becomes
  the decision itself.

Test question for every view: *"Put the claw on the far side and the boiler beside the
smelter. Now show me both from the road."*

### Cause and effect you can see in the room

The boiler, smelter and bunk can teach the synergy rules better than a paragraph. When a
part is picked up or moved, show a short preview at each affected neighbour — for example
*"Smelter: faster cycles"*, *"Bunk: noisier here"* — then let the committed layout animate
the result (the smelter glows, the boiler puffs, steam rises). Keep exact figures in the
inspector. The workbench already computes and highlights affected neighbours; the missing
piece is saying what changed and why at the place the player is looking.

### Give the driver a reason to be home

The avatar already moves around inside. Replace some of its random idle destinations with
authored moments: coffee by the window while parked, checking the smelter when a batch
finishes, sitting on the step in town, sheltering from rain once weather exists. If the
relevant furniture is absent, fall back gracefully. No needs meters and no punishment for
leaving the driver to their own devices. Installing a window seat should pay off by
sometimes showing someone sitting in it.

### Build-mode usability

Keep mouse pick-and-place but make it smoother: persist the picked part across placements
until cancelled, support search and context filtering, show valid sites, and make
planned/unfinished parts visible as ghosts. Detailed catalogue work lives in Workstream 4.
Do not make keyboard-only building a launch requirement, but make sure new controls have
focus states and do not rely on colour alone.

**Acceptance.**

- A playtester can identify their alcove from the road, explain why they moved a machine,
  and point to where their driver tends to spend time.
- Removing a part or trying a different layout never destroys value unless the player
  explicitly salvages it (see Workstream 3).
- The first expansion is reachable around a first ordinary town visit.
- No new survival or attention mechanics are introduced.

## Workstream 3 — The locker: blueprints, parts and fittings (P1)

Let finished parts have a life between blueprint and installation. Use the words
consistently:

- a **blueprint** is something you know how to make;
- a **part** is a physical thing you own;
- a **fitting** is where that part is installed.

**Proposal.**

- Add a simple counted **locker** for finished parts. It is distinct from bulk commodity
  cargo and has no weight puzzle at first. Parts in the locker are never auto-sold.
- **Unfit → locker** is free and reversible. Moving fitted parts stays free.
- **Salvage → materials** is a separate, deliberate action. Decide the return percentage
  during implementation; the current automatic half-refund on removal is replaced by free
  removal plus explicit salvage.
- Towns may sell finished parts as well as blueprints. A part found as loot or received as a
  gift can be used without teaching its blueprint. This makes a lucky find exciting without
  handing over a whole progression tier. Start with occasional stock in workshops and
  visitor gifts rather than a universal parts shop.
- A finished part trade should be understandable in one line: what it is, what it does, and
  whether it is already installed. No implicit blueprint unlocks.
- Plan and inheritance content can refer to a finished part as well as a recipe, but do
  not expand inheritance into a separate redesign in this update.
- Start the catalogue on **My locker** and **Buildable designs**; keep **All designs** for
  deliberate browsing. Clicking an empty fitting can lead with what fits there.

**Save and compatibility.** Persist the locker and any new part provenance fields in the
current save shape. Old saves do not need to be supported for this update (direct product
direction); a new save round-trip test must cover fit, unfit, refit and salvage.

**Acceptance.**

- The same part can be moved between fittings repeatedly without losing value.
- A save round-trip preserves the locker, fitted parts and provenance.
- A finished part can be installed, moved back, stored and salvaged with clear outcomes
  shown before confirming.

## Workstream 4 — Catalogue and navigation for long saves (P1/P2)

These come from the remaining UI-overhaul suggestions in
[performance-ui-review.md](performance-ui-review.md). The performance fixes described
there are already done; this is the overload/design follow-up. Keep the fixes' constraints:
no per-mouse-move React churn, no full-backdrop blur, no per-row town scans.

### Workshop and parts

- Replace endless scrolling with search, category chips, recently built/used, and the
  Workstream 3 views (**My locker**, **Buildable**, **All**).
- When a fitting is selected, lead with parts that fit that kind of site.
- Keep selected-part persistence (pin-to-place) so players can place several copies without
  re-picking; ghost placement already exists and should stay.
- Make planned parts and plans at the site visible in the grid and the list.
- Install-count badges already exist; preserve them.

### Journal and town browsing

- Add a filter bar (name, biome, tier, prosperity, "has blueprints I don't know", pinned,
  visited recently) and sort by recency, prosperity or name in addition to distance.
- Group settlements by region so a 200-town journal is scannable.
- Precompute the best-known buy/sell town per resource in the simulation (not the UI) and
  show it as a chip on the resource row.
- Let players pin towns they trade with and hide towns they are done with.
- Remember the last filter, sort, tab and page per panel so returning to a panel does not
  mean filtering again.
- Pagination currently bounds rendering; add virtualisation only if a list still grows past
  a few hundred visible rows after filtering.

### Global navigation

- Add a command palette (`K` or `Ctrl/Cmd+K`) to search towns, parts, resources and
  blueprints from anywhere, then open the relevant panel or set a waypoint.
- Do not add a new runtime dependency for it; keep the build self-contained.

**Acceptance.**

- A long save can find a specific blueprint, a specific town and the best place to sell a
  resource without scrolling through the whole list.
- Opening a panel does not reintroduce the frame-rate problems fixed in the performance
  review.
- Keyboard focus remains visible and search/filter controls have labels.

## Workstream 5 — Remaining world and nomad-life ideas (exploratory, P2/P3)

These are the parts of [art-biomes-scale.md](art-biomes-scale.md) that have not landed, or
that were blue-sky ideas in the first place. Treat them as candidates to test after the
home work, not as one release scope.

### Smaller candidates

- **Natural town variety.** Settlements currently begin at zero prosperity and grow
  through player trade. Give them varied starting prosperity so a dusty hamlet and a
  bustling town exist before the player arrives.
- **Single-visit celebration and travelling reputation.** Make a first visit feel rewarding:
  lanterns, bunting, a musician while parked, perhaps a small gift. Let reputation travel
  ahead along trade roads so players do not need to revisit one town ten times to be
  recognised. Any reward is immediate and does not punish rolling on at dawn.
- **Other travellers.** A spice cart, a parked rival rolling-house, a mail-runner or a
  returning hand-written character on the road. There is already a road network to follow;
  this gives the wide world small human encounters without more settlements.
- **Journey strip.** A visual timeline or ribbon of the road travelled, companions carried,
  and places passed — an alternative or companion to the town spreadsheet in the journal.
- **Better town micro-stops.** Roadside shrines, tea carts, toll bridges and biome-specific
  outposts, as a lighter alternative to full cities.

### Larger candidates

- **Spatial weather.** Slow-moving rain, fog and snow squalls across the map, with small
  visual reactions (residents under awnings, the driver staying in). Idle-safe and without
  damage or failure.
- **Rivers and bridges.** Winding shallow-water ribbons and mountain passes that give roads
  and settlements a geographic reason to be where they are.
- **Nomadic identity.** Reduce Homeport's special status, let the journey start on the open
  road, and make hand-written residents recurring travellers rather than a fixed home
  anchor. This is a larger thematic change and should wait until the home itself feels
  worth staying in.

For each candidate, write down the smallest visual or behavioural prototype, what player
sentence it is meant to produce, and what it would cost to undo. Do not begin engine work
on a candidate without a prototype that makes something demonstrably more memorable.

## Suggested delivery order

1. **Foundations.** New plan doc; confirm names (`Blueprint`, `locker`, `fitting`, tab
   names); add save fields for the locker; write the "learn and fit" test
   scenario.
2. **Docked work order.** Implement Workstream 1 on the existing grid. Success test: learn
   a design and fit it in town without opening Supplies, touching auto-sell, or memorising
   icons.
3. **Locker and catalogue.** Implement Workstream 3 and the Workshop half of Workstream 4
   (locker/buildable/all, contextual fitting list, search, persistence). Quick test: can a
   player fit a part, move it, store it and refit it without losing anything?
4. **Home prototype.** Build one furnished starter and one rear alcove, plus a claw,
   boiler, smelter, plant and bunk, on the existing grid. Add cutaway art if the prototype
   proves the fantasy. Only then decide whether the space model needs deeper engine work.
5. **Workshop feel.** Synergy previews at affected neighbours, ghost of planned sites,
   driver vignettes, first-expansion tuning.
6. **Journal and navigation.** Journal search/filter/grouping, remembered filters, best
   buy/sell chips, command palette.
7. **World candidates.** Pick one exploratory candidate from Workstream 5 and prototype it
   only after the home and workshop loop is validated.

If schedule pressure forces cuts, cut **after** step 4 in order: command palette, pinned/
hidden towns, world candidates, side-on view. Do not cut the atomic "buy missing & fit"
transaction or free unfit-to-locker: those fix the everyday friction.

## Open questions to settle during prototyping

- **View:** keep a top-down journey view with a cutaway workshop, or adopt a side-on
  workshop? The decision test is the claw/boiler question under Workstream 2.
- **Starter size:** is 3×2 still the right first home once it is furnished, or should the
  first alcove arrive as part of the initial home? Test before changing the starting state.
- **Finished parts economy:** which workshops stock finished parts, and how often? Start
  rare; widen only if players report they never see one.
- **Salvage return:** keep the current half-refund value as the explicit salvage yield, or
  tune it separately? Do not make removing a part feel like a trap.
- **Domestic spots:** do plants and trinkets carry small comfort/synergy effects from their
  spots, or are some purely visual? Either is defensible; test which one makes the player
  remember the room rather than the number.
- **Plan semantics:** keep the existing plan as the long-term "gather for this" goal and
  add the site as an optional field, or split "work order" from "plan" in the data model?

## Guardrails and verification

- **Save the new state.** Locker, site and blueprint state must round-trip in the current
  save shape. Old saves need not be supported for this update; prefer clear breakage to
  carrying dead compatibility code. Existing content ids can change when the model changes.
- **Idle-safe by design.** No hard failure, no daily streak, no offline penalty, no new
  required attention.
- **Self-contained build.** No network assets, external fonts, or new runtime dependencies
  for these features.
- **Performance.** Panel rendering must not regress into per-pointer-event React work or
  per-row world scans. Follow the patterns in [performance-ui-review.md](performance-ui-review.md).
- **Tests.** At minimum: `npx tsc --noEmit`, `npm run build`, a browser smoke run, and
  scenarios covering learn-and-fit, stale/refused purchase, locker round-trip, and first
  expansion. Update [gameplay.md](gameplay.md), [architecture.md](architecture.md),
  [saves.md](saves.md) and [testing.md](testing.md) when behaviour or commands change.
- **Out of scope for this update.** Required access paths, wiring or structural support;
  furniture rotation; hunger, sleep or chore systems; weather hazards; a save-format
  rewrite; changing the first-run tutorial beyond what the work order needs; side-on
  building as a settled decision.

## Where this came from

- The vehicle/workshop/parts redesign discussion and screenshots from the December review
  (work order, home feel, cutaway, locker, visible synergies, driver vignettes).
- [performance-ui-review.md](performance-ui-review.md) — remaining "Suggested UI overhaul"
  items (journal filters/grouping, best-known precomputation, pin/hide towns, part search,
  pin-to-place, remembered filters, command palette, virtualisation if needed). Its
  performance fixes are already implemented.
- [art-biomes-scale.md](art-biomes-scale.md) — the remaining world and nomad-life ideas from
  its proposal and blue-sky sections. Its terrain, settlement-layout and resident-routine
  phases are largely landed per [gameplay.md](gameplay.md); unexplored candidates are
  collected above.
