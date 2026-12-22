# Roadmap

**Status:** implementation order. G0 is approved (2026-12-20); M0–M3 are implemented and
verified (2026-12-21); M4–M7 are pending. Two human review/playtest passes' findings are
fixed (2026-12-21 and 2026-12-22); re-review of the M0–M3 vertical slice is the next gate.
**Use:** follow this order. A milestone ends with its exit checks; the next one does not
start until they pass. M4 onward waits for a human review of the slice. What already landed
is recorded in [history.md](history.md).

**IDs:** `G0` is a human gate; `M0–M7` are milestones; `D1–D16` are decisions
([decisions.md](decisions.md)). Pre-rework workstreams are named by feature, not by
`M` number; the retired old labels are mapped in
[history.md](history.md#retired-pre-rework-workstream-labels-2026-12-20).

The design is in [decisions.md](decisions.md), [scale.md](scale.md),
[workshop.md](workshop.md), and [visual-language.md](visual-language.md). The technical
constraints are in [engineering.md](engineering.md).

## At a glance

| ID | Name | What it proves | Status |
| --- | --- | --- | --- |
| G0 | Scale lineup | Human, home, building, tree and vehicle read as one world. | Approved (2026-12-20) — [lineup](reference/scale-lineup-g0.png) |
| M0 | Scale and tile foundation | Final scale: H = 8, 6×4/14×10 home, explicit footprints and building proportions. | Implemented (2026-12-21) — [m0-grid](../../test/m0-grid.mjs), [m0-scale](../../test/m0-scale.mjs) |
| M1 | Visual language and stage | The home looks like a home; the Workshop starts looking like its drawing table. | Implemented (2026-12-21) — [m1-visual](../../test/m1-visual.mjs) |
| M2 | One hand | Building is direct, mode-free and safely undoable. | Implemented (2026-12-21) — [m2-hand](../../test/m2-hand.mjs) |
| M3 | Imagine and build | Planning is free, one project commits it, Run explains it, the crew builds it. | Implemented (2026-12-21) — [m3-project](../../test/m3-project.mjs), [review regressions](../../test/m3-review.mjs), v16 save |
| — | **Vertical-slice gate** | Human review of G0 + M0–M3 before depth work begins. | In progress — two passes' findings fixed; re-review pending ([guide](reviewing-the-slice.md)) |
| M4 | Shape the home | Hulls grow as shaped, material, roofed homes, not rectangles. | Pending |
| M5 | Rooms, routes, reasons | Enclosure and connections become spatial systems the player can read. | Pending |
| M6 | Home at work and rest | The house is visibly alive, with causality and camp rituals, without needs meters. | Pending |
| M7 | One language everywhere | Rest of the UI, world HUD and data screens use the same system. | Pending |

## Delivered: M0–M3

The vertical slice is implemented and covered by
[test/m0-grid.mjs](../../test/m0-grid.mjs), [test/m0-scale.mjs](../../test/m0-scale.mjs),
[test/m1-visual.mjs](../../test/m1-visual.mjs), [test/m2-hand.mjs](../../test/m2-hand.mjs),
[test/m3-project.mjs](../../test/m3-project.mjs) and the review regressions. In brief: the
person-scale world and 6×4 → 14×10 tile home; the paper/ink visual language, shell and roof;
the one-hand, mode-free Workshop with session undo and free prop positions; and the single
project with ghosts, Build/crew builds, offline completion, Run, and Buy missing here for
every costed item. Save v16 carries the project and the charted minimap fog. The full
record, including the two review passes and the superseded designs, is in
[history.md](history.md).

## Vertical-slice gate

After M3, stop and review the slice as a player, not just as a test suite. The player-facing
walkthrough is [reviewing-the-slice.md](reviewing-the-slice.md). The review content is the
6×4 starter with cockpit, bunk, crate, claw, engine, plant, one exterior item, one
expansion, one power problem, one harvest, and day/night.

The gate passes when:

1. A new player can place a crate, decorate the bunk, and diagnose an underpowered claw
   without opening help.
2. With the UI hidden, a day or night screenshot makes someone say “I want to live in that
   little house.”
3. Every design action in the slice can be undone.
4. A ghost for something unaffordable can be left in the project, gathered, built, and
   returned to without losing or duplicating it.
5. No visible control is labelled Edge, Dress, Net, Plan, Leads, or Cutaway.

Do not start M4–M7 until this passes. The shape, room, route and life systems are larger
than they look; they should be built on a loop that is already pleasant.

## M4 — Shape the home

**Outcome:** the home's silhouette and roof become a record of the player's choices.

Work:

- Replace the rectangular hull with a connected active-tile mask. Add tiles on free hull
  edges; remove empty safe tiles; make every layout/navigation/render/save path use the mask.
- Add shaped growth handles and named templates (alcove, porch, roof deck) with
  before/after silhouettes; remove Lengthen/Widen.
- Add the roof layer: roof tiles/panels and roof items (skylight, chimney, planter, luggage,
  mast, flag, tank), all with hand/cost/project rules.
- Add per-bay/per-wall material families and visible patchwork; no global skin.
- Add exterior mounts (tools, tanks, cargo pods, awnings) on hull edges/roof without consuming
  interior floor; include their footprint, support, clearance, and silhouette rules.
- Allow authored salvage one-offs (a porthole, a chapel window, a dead tractor's boiler) as
  content variants with a remembered origin; this is content, not a new subsystem.
- Make growth a project using the same crew build path; enforce frame/support limits without
  adding wheel mechanics.
- Keep window/door edge semantics, and ensure shrinking never strands an occupant.

**Exit:** an L-shaped home and a home with a side porch navigate, render, save, and load; roof
items persist while travelling and change the closed roof; materials show per bay/panel;
growth and shrinkage are safe and pathing-correct; no rectangular expansion buttons remain.

## M5 — Rooms, routes, reasons

**Outcome:** the inside becomes a small system the player understands by looking at it.

Work:

- Derive rooms from the wall layer and hull boundary, with doorways connecting rooms.
  Name/rename rooms, aggregate local warmth/noise/comfort, show tint, door arcs, room list,
  and the comfort lens.
- Replace conduit parts with direct port-to-port routes: adjacent auto-couple, drag for a
  route, auto-path under floor/along walls around solids, cost by length, optional waypoint.
  Feed the existing network solver. Remove wire/pipe/duct inventory.
- Show one overlay at a time and give each network a plain-language summary; highlight only
  the affected parts/routes. Pin problems to the object with a cause and an offered ghost
  fix. Do not auto-solve.
- Make the Space overlay show reachability and blocked doors.

**Exit:** enclosing walls creates a room without a tool; doorways connect without merging;
a disconnected machine can be connected by dragging, inspected, and undone; no conduit
fixtures remain in the catalogue; the summary and pin point to the same cause; inaccessible
machines/doors are visible; existing network tests pass.

## M6 — Home at work and rest

**Outcome:** the house feels alive without adding a needs meter.

Work:

- Make machine state visible: engine shudder/exhaust, underpowered claw hesitation, hot
  smelter glow/vent, active drill, full tank quietly stopping. Make resources move in a
  short visible sequence instead of teleporting into a number.
- Let the cat and driver react to warmth, noise, construction, and comfort; no needs/chores.
  The cat may enter the build view, sit on a warm tile, and be shooed.
- Add the skippable camp ritual (jacks, awning, steps, lanterns) and pack-up.
- Add synthesized sound and the motion beats from [visual-language.md](visual-language.md).
- Finish world representation at normal zoom: roof, wheels, chimney smoke, window light,
  cargo, attachments, tracks/dust, a calmer horizon.

**Exit:** with overlays off, a working and starved machine are distinguishable at normal
zoom; harvest reads as one sequence; idle life shows comfortable positions without a needs
UI; camp is skippable and non-blocking; audio is synthesized and respects sound settings.

## M7 — One language everywhere

**Outcome:** the rest of the game catches up with the home.

Work:

- Apply the M1 tokens/type/icons/one-primary-action rules to the HUD, town, family, journal,
  supplies, and data tables, screen by screen.
- Quiet the world HUD: intent line, one actionable alert, an event feed that fades into the
  journal, contextual controls, and a one-time hint queue. Move “How to (not) play” behind
  help.
- Make Supplies the project checklist; make market rows expandable; make the Wishlist and
  blueprint screens use the catalogue's state language.
- Final naming sweep and a new-player pass against the final screens.

**Exit:** workshop, HUD, town, supplies, and family screens share tokens, type, icons, and
states; every screen has one primary action; the world can be watched with the HUD hidden;
the help panel still has the game's voice.

## Final acceptance

The rework is complete when:

- **House test:** a hidden-UI day or night screenshot looks like a place someone lives in,
  not a grid with objects on it.
- **Hand test:** a new player can place a crate, decorate a bunk, move a wall, undo, and
  diagnose an underpowered claw without help.
- **Imagination test:** an unaffordable design can stay as a ghost, survive travel/reload,
  and be built without losing or double-spending its materials.
- **Space test:** an irregular hull, a named room, a roof item, and a drawn connection are
  understandable and usable, and each changes what the house can do.
- **Life test:** an idle house visibly works and visibly rests; people and the cat respond to
  the same conditions the player can see.
- **Consistency test:** every UI surface uses the same visual and verbal language.
- **Engineering test:** type-check, build, harness check/smoke, scenario tests, save
  round-trip, and the frame budget pass; the build remains self-contained.

## Parallel work

- M4 and M5 both change layout semantics; run them sequentially and coordinate through one
  integrator.
- M6 follows the spatial work; M7 can proceed screen by screen only where it does not
  conflict with an active layout change.
- When parallel agents touch shared grid/scale/project state, one integrator owns the merge.
- Keep one test and docs owner for changes that alter shared hooks or save shape.

## Goal boundaries

Use one implementation goal per milestone; keep G0 as a human decision gate with no feature
merging. Do not bundle M4–M7 into the vertical-slice goal. If an agent finds a decision
wrong, it must stop and edit [decisions.md](decisions.md) and the affected design doc before
proceeding.
