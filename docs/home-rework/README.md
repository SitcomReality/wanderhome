# The Home Rework

**Status:** G0 (scale lineup) is approved (2026-12-20); M0–M3 are implemented and verified
(2026-12-21); two human review/playtest passes' findings are fixed (2026-12-21 and
2026-12-22); re-review of the M0–M3 vertical slice is the next gate; M4–M7 are pending.
**Use:** read this file, then [decisions.md](decisions.md), before changing scale, vehicle,
Workshop or interface behavior. Current behavior is in
[docs/architecture.md](../architecture.md) and [docs/gameplay.md](../gameplay.md); the
active plan and gate are in [roadmap.md](roadmap.md); implementation constraints are in
[engineering.md](engineering.md); what already landed is in [history.md](history.md).

**IDs:** `G0` is a human gate; `M0–M7` are milestones; `D1–D16` are decisions. A retired
2026-12-20 workstream sequence used `M0–M6` for visual baselines, lighting, shadows, the
physical vehicle, residents, networks and crafting; those labels are historical and are
mapped in [history.md](history.md#retired-pre-rework-workstream-labels-2026-12-20).

## What this is

The vehicle systems exist; the missing piece is a coherent home:

- **scale** was never designed for people, homes, buildings, trees and the vehicle;
- the **Workshop** was tabs, modes, ports, quarter-cells and statistics rather than a home
  the player handles (the modes are gone since M2; home-as-a-place work continues);
- **expression** is restricted while **commitment** is weightless;
- the **visual language** is split between a hand-drawn world and a browser dashboard;
- the **house** has no room for rooms, the roof is not a place, and the factory reads as
  numbers rather than consequences.

The rework moves the unit of design from the inventory row to the home. It rescales the
world, replaces the vehicle grid with person-sized tiles, makes building mode-free, adds a
free planning layer and one meaningful project, grows the hull and roof as shapes, makes
rooms and routes spatial, and gives the game one visual language.

Target experience:

> You stop at the house, the roof lifts, and the home fills the screen. You pick up a crate,
> see what it does, and put it down. You can undo. You sketch an unaffordable engine bay as a
> ghost and leave it in the project. The crew gathers the iron and builds it. You run the
> house for a moment and watch the claw run out of power. When you leave, the roof closes,
> and it looks like a home from the road.

## Scope

**In scope:** person-scale world and vehicle tiles (D1, D2); the Workshop as the parked home
with one hand, no modes and undo (D4, D5, D7); free ghost planning, one project, no build
timers and Run (D6, D8); walls, doors, windows, shaped hull growth, roof and materials (D9,
D10); derived rooms, drawn routes and spatial diagnostics (D11); art direction and tokens
(D13); the rest of the UI catching up (M7).

**Not in scope:** trailers, isometric/side art, belts or worker-hauling production, pipe
pressure, new needs/chore meters, new resources or tech tiers, a worldgen/biome rewrite, a
town social-AI rewrite, a full audio redesign, and any external font, image, audio, model or
runtime dependency. The full list is in
[decisions.md](decisions.md#deferred-or-excluded).

## Read in this order

1. **[decisions.md](decisions.md)** — canonical design decisions (D1–D16), terminology,
   rejected alternatives and exclusions. If two docs disagree, this one wins.
2. **[scale.md](scale.md)** — human scale, vehicle tile grid, buildings, trees, settlements
   and the first design gate.
3. **[visual-language.md](visual-language.md)** — art direction, tokens, typography, icons,
   components, motion, sound and world presentation.
4. **[workshop.md](workshop.md)** — Workshop behavior: hand, catalogue, project, Run, hull,
   roof, rooms, routes and diagnostics.
5. **[roadmap.md](roadmap.md)** — gates, the M4–M7 plan, final acceptance and parallel work.
6. **[engineering.md](engineering.md)** — implementation model, save/idle/preview rules,
   tests, performance, likely files and the agent workflow.
7. **[history.md](history.md)** — what landed in M0–M3 and the two review passes. Read this
   when you need the rationale or a superseded name, not as a spec.
8. **[reviewing-the-slice.md](reviewing-the-slice.md)** — the player-facing walkthrough and
   pass criteria for the M0–M3 gate.

An agent about to implement a milestone should read decisions, the relevant topic doc, the
roadmap section and engineering. Reading only the roadmap is not enough.

## Current gate

The **M0–M3 vertical slice** is built: scale foundation, visual stage, one-hand Workshop,
and the project/Build/Run loop. The first review pass fixed five findings and the second
playtest pass fixed nine more. Independent verification then ran the 34-scenario suite and
fixed one blocking undo defect in town buying. **Human re-review is the next gate; M4–M7
have not started.** The detailed gate criteria are in
[roadmap.md](roadmap.md#vertical-slice-gate), and the walkthrough is
[reviewing-the-slice.md](reviewing-the-slice.md).

[roadmap.md](roadmap.md#at-a-glance) is the progress tracker. When a milestone is approved,
update its row and link the evidence. Do not mark a milestone done because code compiles.

## Working agreement

- **One decision file.** D1–D16 are not suggestions. If an implementation cannot meet one,
  stop, fix the decision record and affected docs, then proceed.
- **No accidental scale.** Use the `SCALE` contract and ratios in [scale.md](scale.md); a
  new part or building cannot invent its own size.
- **No parallel systems.** The project reuses goal/autopilot/protection logic; routes feed
  the existing network solver; rooms derive from walls. Do not add a second planner, solver
  or room grid.
- **No extra modes.** If a feature needs an “X mode”, ask whether it is a hand, a view, an
  overlay or a content category first.
- **One integrator for shared state.** When agents work in parallel, one integrator owns
  grid, scale, project and route changes. See [roadmap.md](roadmap.md#parallel-work).
- **Saves are disposable across this rework.** Do not build compatibility for pre-rework
  saves; the current v16 save must round-trip. Bump the version and keep the raw save keys
  and export envelope. See D15 and [docs/saves.md](../saves.md).
- **Update the shipped docs.** [architecture.md](../architecture.md),
  [gameplay.md](../gameplay.md), [testing.md](../testing.md), [saves.md](../saves.md) and
  [conventions.md](../conventions.md) describe current behavior. Update them as behavior
  lands, not only at the end.
- **Use the real acceptance tests.** A screenshot is evidence, not a substitute for a path,
  save round-trip, offline or one-shot guard test.
- **Direction changes are recorded, not remembered.** If a decision changes, add or
  supersede a `D#` in [decisions.md](decisions.md), update the [roadmap](roadmap.md)
  tracker and the affected topic docs, and move the old story to
  [history.md](history.md). Don't leave two live plans or reuse a retired label. The full
  protocol is in [conventions.md](../conventions.md#plans-labels-and-changes-of-direction).

## Definition of done

The rework is done when:

- with the interface hidden, a day or night screenshot makes someone want to live in the
  little house;
- a new player can place a crate, decorate a bunk, move a wall, undo, and diagnose an
  underpowered claw without help;
- an unaffordable design can live as a ghost, survive travel/reload and be built without
  losing or double-spending materials;
- an irregular hull, a named room, a roof item and a drawn connection are usable and change
  what the house can do;
- the idle house visibly works and rests, and people/cat react without needs meters;
- all screens share one visual and verbal language; and
- type-check, build, harness check/smoke, scenario tests, save round-trip and the frame
  budget pass with a self-contained build.
