# Reviewing the M0–M3 vertical slice

This is the **human gate before M4–M7**. M0 (scale), M1 (visual language), M2 (one-hand
Workshop) and M3 (project/Build/Run) are implemented; M4–M7 have not started. The first
review pass (2026-12-21) and the second playtest pass (2026-12-22) have both had their
findings fixed, so this is the re-review. The gate is a short player review, not another
test run: the automated evidence is in place, and what matters now is whether the slice
feels like a home you want to keep.

- Gate and pass criteria: [roadmap.md](roadmap.md#vertical-slice-gate)
- Status and evidence: [README.md](README.md)
- If something feels wrong, note what you did, what you expected, what happened, and a
  screenshot or seed. That is more useful than a pass/fail alone.

## Start clean

- **Use a fresh run.** The run save is **v16**. v15 and older saves are backed up and
  replaced with a fresh 6×4 starter; there is deliberately no migration. Current v16 saves
  (including exports) still round-trip.
- Start a new house from the title screen (`Start a new house` — family and Scrapbook are
  kept), or use **Reset save** in Settings (erases the family too) if you want a completely
  clean slate.
- Run it with `npm run dev`, or `npm run build` and open `dist/index.html` (the build is
  self-contained and loads nothing over the network).
- A reproducible world is available with `?seed=mossy-teapot-42` (the seed the scenarios
  use). Debug hooks are behind `?debug=1`; you should not need them for this review.

## What you are reviewing

A 6×4 starter home with a 2×2 cockpit (helm, 5 power, pea shooter), a 1×2 bunk, a crate, a
claw on the hull rim, plus a door and window on the hull rim. Sixteen free floor tiles
remain for rooms and decorations.

The loop to judge:

- **One hand:** select/move/rotate/store parts, place free decor, paint walls and fittings,
  undo and redo; no authoring modes.
- **Imagine:** add a known, unowned design as a free project ghost, edit it, press **Build**,
  leave it to gather and complete (including offline), pause/resume/cancel.
- **Run:** a free diagnostic of the current home plus its ghosts; it names the first useful
  problem and can show the power/heat/fuel overlay.
- **Grow and save:** add an expansion to the project, build it, and reload; the project is
  shared across Workshop, the world HUD, Supplies and town work orders.
- **Look and live:** a day/night world, an open cutaway or closed roof, driver and cat
  moving through the home, claws harvesting.

Starter-known designs include the hamster wheel, steam boiler, crate, claw, rock lobber,
stone slab, loom, potted plant, bunk, wires/pipes/ducts/tank, wheels and timber frame. More
blueprints are sold in towns.

### Not in this slice

- M4: shaped hulls, roof layers and materials, exterior mounts on the roof.
- M5: rooms, drawn routes and the spaces/comfort lens (conduit fixtures still exist).
- M6: crew life, machine-state animation, reactions and sound (the build ceremony is
  visual-only and skippable).
- M7: the town/family/journal/stores visual restyle.
- New resources, tech tiers, needs or chores.
- Loading v15 or older saves.

## A 10–15 minute walkthrough

Skip anything that does not interest you; the pass criteria below are the gate.

### 1. Look at the home

- Open the Workshop with **G**. The roof starts in **Auto** (open in the Workshop).
  Switch **Roof** between Auto / Open / Closed in the canvas corner. With the roof open,
  the driver is at the helm and the cat is on the deck; closed, the home is a sealed roof,
  and the inside is deliberately not clickable until you open it again.
- Hover catalogue cards. The details (traits, ports, teaching note) should appear
  **without the cards jumping** — the grid stays still while you browse. Click the details
  button on a part card for the full description and, where available, **Make for locker**;
  structure and decor cards are fully described by the hover peek.
- Drag the crate, bunk or claw: click it, then click an empty tile (or drag it). Press
  **R** to rotate a held or selected part. **Undo** is the arrow or Ctrl/Cmd+Z; redo is
  Shift+Ctrl/Cmd+Z (Ctrl+Y also works).
- Click the **front door** (south rim) or the **window** (north rim). You can click the
  visible outer step/frame from just outside the deck; the fitting selects. Try moving it
  to another rim boundary, then undo.
- Place some decor: **Buildable → Decor**, pick a prop such as the Little Clay Plant, and
  click the deck. Props are free and several can share a tile.
- Hover the icons: informational glyphs should carry a native tooltip (for example the
  resource/coin icons beside the Project progress bars say `<Resource>: have / need`), while
  decorative glyphs do not. In the Workshop, hover a catalogue card's port or cost chip.

**Look for:** do the driver and cat stay readable over the furniture and cockpit? Does a
closed roof feel like a finished home rather than a hidden UI? Do edge fittings select
naturally from outside the grid? Does the claw sit on its own row at a mid-front edge and
jut on both walls at a corner?

### 2. Imagine an unaffordable build

- On **Buildable → Power**, find the **Steam Boiler** (25 stone + 10 wood). The starter has
  20 stone and 15 wood, so it is short on stone. Click **Add to project**, then click a
  valid floor tile. The ghost enters the Project card with its cost.
- Edit the ghost before Build: drag it to another tile, press **R** to rotate, use the
  Project card's arrows to reorder, or select it and press Delete to remove it.
- Press **Build** in the Project card. It arms; because stone is short, the ghost stays and
  the crew's normal gather/autopilot goes to work on what is still missing. Pause and
  resume it; reload the page and check the ghost and armed state survive.
- Let time pass (or close the tab and come back after a few minutes). If the missing
  material is in reach, the away report acknowledges the crew build, the part appears, the
  project empties and disarms once. If it cannot be gathered, the project stays armed and
  the card keeps showing what is needed. No material should be lost or double-spent.
- Hover the Project card's cost and progress icons: each row's tooltip names the resource
  and its have/need (e.g. `Wood: 10 aboard / 28 needed for the project (18 still to
  gather)`), and the icon's own `<title>` carries the same text. The same card does this in
  Supplies and the HUD.

For a quicker first Build, add an affordable **Potted Plant** (4 wood + 4 fiber) or another
copy of a known design and press **Build**. Completed construction is never undone; Build,
crew builds and successful town purchases (**Buy missing here** / work-order fits) clear the
session undo history on purpose.

**Look for:** is leaving a ghost and walking away understandable without help? Does Build
feel like the crew doing the work rather than a timer? Are the project card's needs clear?

### 3. Run the diagnostic

- Press **Run** in the top bar. On the untouched starter it should say something like
  `Power 5.0 / 0.0 — Claw Arm: standalone mode — connect for full rate`, and offer
  **Show power**. That is a real power problem: the claw is not coupled to a power port.
  Clicking Show power lights the power lens; closing Run discards the report.
- To see a **power shortage**, a higher-draw design is needed. The deterministic 7-wide,
  Tesla-coil + Star-Core setup is in [m3-project.mjs](../../test/m3-project.mjs); in normal
  play it comes from town blueprints. The report then names the starved part, e.g.
  `Power 5.0 / 7.0 — Claw Arm is slow because power is short.`
- Run includes project ghosts. Add a suitable power-source ghost and run again; the
  summary should stop reporting the shortage. Nothing is spent or saved by Run.

**Worth judging:** the starter's first Run problem is "standalone", not "short on power".
Does that teach the power network well enough for the gate's "diagnose an underpowered
claw", or should the first-run problem be a connected shortage? That is a design call for
this review.

### 4. Grow, save, and trade

- Click the home summary line under the Workshop title (frame · loco · size · Home) to open
  the **Home inspector**. Use **Add column to project** (or one of the other growth buttons)
  to put a growth ghost in the project.
- If you have an exterior part on the hull, watch it before growing: a rear-hull claw stays
  on the new rear wall after a column/alcove is added, a bottom-hull claw moves down with
  the new bottom row, and a corner part follows both walls. A planned ghost of an edge part
  follows the same wall and stays buildable. Hovering an edge part or ghost over an interior
  cell should say `Claw Arm must be placed on the hull edge.` (not "no room for that
  footprint"); the generic no-room line remains for an occupied edge site.
- While docked at a town, the Project card's **Buy missing here** works for growth, frame
  and locomotion too: the next item (index 0) buys the missing materials at this town's
  prices and builds immediately without arming the project; an already-affordable row reads
  **Build here**; later growth rows keep a disabled button that says `Earlier project items
  come first — build them first, or reorder this one up with ↑ before Build.` A refused
  purchase (for example not enough coins) shows its reason under the row in the Workshop,
  HUD and Supplies. A successful buy is construction, not an undoable edit: the Workshop
  undo stack clears, so Undo/Ctrl+Z cannot refund it or shrink the deck.
- Press **Build**. The deck grows one bay wider; module ghosts shift with the layout so
  their sites remain valid. The expansion is the only growth route in this slice.
- Reload. The v16 save keeps the expanded deck, project/ghost state, built parts and frame,
  plus the charted minimap map.
- Outside the Workshop, **I** opens Supplies; the same project card is there and on the
  HUD. A town **work order** still offers **Buy missing here** for a module ghost (buy the
  shortfall, fit the part and satisfy that ghost in one action).
- For the growth case, the relevant checks are the Home inspector, Project card, Supplies
  card, and town work order.

**Look for:** does the shared project card read as one thing in all three places? Does
growth feel like the home getting bigger rather than a menu changing numbers? Do the
bought-and-built growth rows feel the same as a Build with the materials already aboard?

### 5. Chart the map and fill the hold

- Look at the minimap (top-right). Fresh country is deep warm ink; only the area around the
  house is charted. Click or **right-click** the map to set a waypoint, including on dark
  ink, and watch the house drive there; the trail is painted as it travels. Unknown towns
  and unvisited sights stay hidden until their ground is charted, while journal-known
  towns, visited sights, home, the vehicle and the waypoint show over fog. Right-click
  should not open the browser menu. The legend is just town / wish / sight; the hint lives
  in the map tooltip and the help box.
- In **Supplies (I)**, every resource's Auto-sell box starts ticked. Lock one resource (or
  untick its Auto-sell), fill the hold, and see what the VehiclePanel says: `Cargo full —
  nothing set to auto-sell` or `Cargo full — all locked from auto-sell` (with a notice
  pointing at the fix), `Cargo full — reserved for the project` with an armed project, or
  `Cargo full — trade runs are off` if you switch Trade runs off. The reason is logged
  once, not every retry.
- Tick Auto-sell (or lower the Lock) with the hold full: the house should set out within a
  few seconds, sell, free room and resume harvesting without another action. Check the
  **Forage**/**Wander** tooltips: Forage harvests, Wander drives without harvesting.
- If a trade-run arrival still leaves a near-full unsellable remainder, it should settle at
  that town and explain why, not bounce to another town.

**Look for:** is the dark map readable at a glance, and does clicking into it feel safe?
Does the full-hold line tell you what to do, and does the house recover once you do it?

### 6. Let it live

- Leave the Workshop and let the home roll. With **H** you can hide the UI for a clean
  view. The roof closes while driving; night brings warm windows, the door light and
  chimney smoke. Park with **P** or let it stop at a town; the roof opens while parked.
- Drive under a tall tree or past a town building: the home stays drawn in front of the
  world — trees, debris, residents and buildings do not slide over the roof. Step outside
  and stand north or south of the house: you still draw behind or in front of it.
- The claw harvests nearby resources as the world goes by. Open Supplies with **I** or the
  Workshop with **G** to see what came in.
- Save, reload, and confirm nothing resets.

**Look for:** with the UI hidden, does the day or night home make you want to live in it?
Does the roof open/closed change feel like the same house?

### One rough edge left for judgment

- While a valid placement preview is open, the **On release** receipt appears in the bottom
  strip and makes the stage about 30 px shorter; the home shifts with it. It does not affect
  empty-hand selection (including the outer edge-art clicks) or the hover preview, and it is
  the existing M2 receipt behaviour, so it was not changed in this pass. The review scenario
  waits for it and re-aims at the same local point before clicking, as a player does. Worth
  deciding whether the receipt should also be pinned so the stage never moves.

## Pass criteria

From the [gate](roadmap.md#vertical-slice-gate), all five:

1. A new player can place a crate, decorate the bunk, and diagnose an underpowered claw
   without opening help.
2. With the UI hidden, a day or night screenshot makes someone say “I want to live in that
   little house.”
3. Every design action in the slice can be undone. (Completed construction is not a design
   action and is deliberately not undoable.)
4. A ghost for something unaffordable can be left in the project, gathered, built, and
   returned to without losing or duplicating it.
5. No visible control is labelled Edge, Dress, Net, Plan, Leads, or Cutaway.

If something fails, stop and fix the underlying issue before starting M4–M7.

## Review evidence

- [test/m3-review.mjs](../../test/m3-review.mjs) — the first-pass review regression: stable
  hover geometry, a denser right panel, driver/cat draw order, closed-roof interaction
  gating, and outside-grid edge clicks. Captures go under `.artifacts/m3/review/`.
- Second-pass regressions: [test/vehicle-depth.mjs](../../test/vehicle-depth.mjs) (home over
  a tree/town building), [test/edge-parts.mjs](../../test/edge-parts.mjs) (claw overhang,
  hull-wall growth remap for parts/ghosts, edge-only refusal copy),
  [test/minimap-fog.mjs](../../test/minimap-fog.mjs) (charted-only map, fog markers,
  right-click/click waypoints, v16 round-trip, corrupt load, cap),
  [test/trade-full.mjs](../../test/trade-full.mjs) (auto-sell defaults, blocked-hold
  statuses/notice, UI recovery, arrival no-bounce, lock/project/trade-off),
  [test/project-shopping.mjs](../../test/project-shopping.mjs) (Buy missing here for
  growth/frame/loco, ordering, Build here, refusals, card tooltips) and
  [test/icon-tooltips.mjs](../../test/icon-tooltips.mjs) (icon tooltip convention and
  cross-UI audit). Captures live under `.artifacts/m3/review/` (`vehicle-*`,
  `minimap-fog-*`), `.artifacts/m3/edge-parts/`, `.artifacts/m3/trade/` and
  `.artifacts/m3/evidence/` (`project-shopping-*`, `icon-tooltips-*`).
- [test/m3-project.mjs](../../test/m3-project.mjs) — the full M3 project/Build/Run path.
- [test/m2-hand.mjs](../../test/m2-hand.mjs) and the rest of the 34-scenario suite cover the
  M2 hand grammar and earlier milestones; the existing scenarios now assert v16.
- Latest full-suite and visual evidence is recorded in [README.md](README.md) and
  [roadmap.md](roadmap.md). The independent full-suite verification and the human
  re-review are pending; M4–M7 have not started.

## What to send back

A short note is enough:

| Field | Prompt |
| --- | --- |
| What you did | The steps you tried, in order |
| Seed | If you used one (default is random; `mossy-teapot-42` is the scenario seed) |
| Expected vs actual | Which pass criterion or what detail surprised you |
| Evidence | A screenshot, recording, or the exact on-screen text |
| Blocking? | Did anything stop you from continuing? |

The most useful feedback is anything that made the home feel less like a place, or a
control that needed help to understand.
