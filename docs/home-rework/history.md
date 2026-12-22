# Home rework history (M0–M3)

This is a record of what landed through the M0–M3 vertical slice and the two review passes.
It is context, not a contract: current behaviour lives in
[architecture.md](../architecture.md), [gameplay.md](../gameplay.md),
[saves.md](../saves.md), and the scenario suite. The live plan and gate are in
[roadmap.md](roadmap.md); current implementation constraints are in
[engineering.md](engineering.md). Dates are project-local (Australia/Sydney).

**Recording a change of direction.** This is the audit trail, not the live spec. When
direction changes, add a dated entry here (what changed, the new `D#` or plan link), update
[decisions.md](decisions.md), the [roadmap](roadmap.md) tracker and the affected topic docs
in the same pass, and mark the old direction superseded. Do not leave two live plans or
reuse a retired label. See
[conventions § Plans, labels and changes of direction](../conventions.md#plans-labels-and-changes-of-direction).

## Timeline

| Date | Event |
| --- | --- |
| 2026-12-20 | G0 scale lineup approved; M0 implementation started only after approval. |
| 2026-12-21 | M0 scale foundation, M1 visual language/stage, M2 one-hand Workshop and M3 project/Build/Run implemented and verified. |
| 2026-12-21 | First player review pass: five issues found and fixed (`test/m3-review.mjs`). |
| 2026-12-22 | Second playtest pass: nine findings fixed, save v16 and six new regression scenarios. |
| Next gate | Human re-review of the M0–M3 vertical slice; M4–M7 have not started. |

The current suite is 34 browser scenarios; see [test-scenarios.md](../test-scenarios.md).

## Save format trail

- **v13 (M0):** the scale/tile foundation — 6×4 starter, 14×10 envelope, explicit
  footprints, hull-edge doors/windows, ports and edge layer.
- **v14 (M2):** free-position dressing (`{ id, cell, x, y }`) replaces quarter-cell slots.
- **v15 (M3):** the ordered build `project` replaces the single `goal`.
- **v16 (second playtest pass):** the persisted `explored` map charts the minimap.

Only the current v16 save round-trips. Pre-v16 saves are backed up and replaced with a fresh
starter; there is no migration path. The stable keys and export envelope are documented in
[saves.md](../saves.md).

## M0 — Scale and tile foundation

Set the world and the home to one person-scale: H = 8 (child 6, cat 4), a 6×4 starter growing
to a 14×10 envelope, all 79 floor modules with explicit object-derived footprints, one
logical port per footprint side (extra ports only where declared), and doors/windows as
hull-edge items with real openings and the last-door guard. Frame `support` caps growth
(timber 140, wicker 96, bone 120, iron 140, living 132, glass 112); growth costs were
rebased to the starter.

One deliberate departure from the G0 lineup: the starter furnishes **8 of 24 tiles**, not 7,
because the idle harvest loop needs the claw from a new game. The starter is a 2×2 cockpit,
a 1×2 bunk, a crate, the claw, a south-rim door and a north-rim window.

Evidence: [test/m0-grid.mjs](../../test/m0-grid.mjs),
[test/m0-scale.mjs](../../test/m0-scale.mjs), and the approved
[scale lineup](reference/scale-lineup-g0.png). Captures were local under `.artifacts/m0/` and
`.artifacts/webgame/`.

## M1 — Visual language and stage

Introduced the paper/ink design system: tokens in `src/index.css`, `ui-kit.tsx`, a 62-name
drawn icon family, 26 resource glyphs plus coin, and `CostChip`. Rebuilt the home shell and
roof (pitched roof, chimney, skylight, roof garden/luggage/vent, gable windows, porch/dormer
openings, thick cutaway walls, recessed floor, trim, wheels, suspension) and cached its
static layers. Night was rebalanced around the warm home: calmer headlights, a cabin halo,
roof-edge window/door cores while the roof is closed, roof wash, skylight/gable cores and
chimney smoke. The Workshop became a full-window paper stage with auto-fit camera, four
persistent stats (Speed, Comfort, Cargo, Power), on-demand Details, the existing plan as a
Project card and a bottom status line. The world HUD took the warm-ink surface, icons and
`data-hud` hooks; its layout waited for M7. There was no save-shape change.

Evidence: [test/m1-visual.mjs](../../test/m1-visual.mjs),
`test/visual-lighting.mjs`, `test/visual-shadows.mjs`; captures under `.artifacts/m1/`.

## M2 — One hand

Replaced tabs, Edge/Dress modes, the header Net group and mode banners with one explicit
`WorkshopState` (`hand`, `selection`, `view`, `overlay`, `project`) and one
`WorkshopController`. Every design edit goes through `sim/vehicle/design.ts`: a
side-effect-free preview feeds the ghost, receipt, inspector and refusal chip; a commit
applies through `applyDesignAction` and enters the session-only `useDesignHistory` stack.
Failed actions restore the before-state and push nothing; a drag-paint run is one entry;
undo covers materials, locker, frame/locomotion, growth and (from M3) project ghosts.

Structure items and decor became ordinary catalogue objects; dressing moved to free
tile-local `{ id, cell, x, y }` positions (v14); the Home inspector absorbed frame,
locomotion and growth; Wishlist joined the catalogue views. `Make for locker` was still a
primary at M2, with the legacy plan secondary; M3 replaced those with project actions.

Evidence: [test/m2-hand.mjs](../../test/m2-hand.mjs); captures under `.artifacts/m2/`.

## M3 — Imagine and build

Replaced the single goal with `game.project`: an ordered list of module, frame, locomotion,
expand and alcove ghosts plus armed/paused state, with costs always derived from content.
Ghosts are free to add, move, rotate, remove and reorder before Build; they do not occupy the
deck, navigate or affect stats. One shared `ProjectCard` renders the project in the
Workshop, Supplies and HUD. Owned parts keep **Place**; known unowned blueprints use **Add
to project** / **Remove from project**; **Make for locker** moved into details; town work
orders use the same project.

Build arms the project, consumes available materials and builds affordable items in order
through the real Workshop primitives, with the existing autopilot gathering missing
materials. It runs from `Game.update` and at the end of `applyOfflineProgress`, so an armed
project completes while away through the one offline path. There is no build timer or second
queue. Pause/resume/cancel act on unbuilt ghosts; **Build**, **Cancel**, each crew build and
every successful town purchase clear session undo, so completed construction cannot be
rolled back. The scaffold/puff/settle ceremony is visual only and skippable.

**Run** (`diagnoseDesign`) evaluates a silent clone of the design including ghosts through
the real build path and network solver, and reports the first useful problem with a Show
power/heat/fuel action. It mutates nothing, spends nothing and writes no save or
`networkSeen`.

**Buy missing here** became an atomic per-item action at the docked town. The second pass
extended it to every costed project item and added the earlier-items-first rule,
**Build here** for affordable rows, shared-card failure text and rollback. A successful buy
is completed construction and clears session undo (D7).

One rectangular expansion with ghost-site remap was proved; shaped hulls remain M4.

Evidence: [test/m3-project.mjs](../../test/m3-project.mjs); captures under
`.artifacts/m3/evidence/`. Initial M3 used v15; the second pass moved to v16.

## Review passes

### First player review (2026-12-21)

Five issues, all fixed and covered by [test/m3-review.mjs](../../test/m3-review.mjs):

1. **Hover slip:** now a pointer-transparent overlay pinned to the top of the right panel,
   outside the scrolling content; card rects never move.
2. **Panel density:** compact empty project row, one-row shelf/category strips and a
   search label removed so the first part row starts about 256 px down at 1280×720.
3. **Character depth:** parts sort by footprint top edge, so the driver at the helm and the
   cat on the bunk draw above their parts.
4. **Roof Closed is inert:** clears every canvas target and interior cue; a held part gets
   “Open the roof to work inside.” instead of a mutation.
5. **Outside-rim hits:** hull fittings can be picked/placed from their protruding art via
   the nearest rim boundary, with `cell` staying null.

The suite was 28 scenarios at that point.

### Second playtest pass (2026-12-22)

Nine findings across six areas, all fixed before re-review:

- **Depth:** the house draws after the world-body pass, so no tree, rock, web, debris,
  building, resident or ground critter sorts over the roof; its own parts still sort
  locally, and the outside player still sorts against the house (only that player fades
  behind tall canopies).
- **Minimap fog:** only charted country is painted, from a persisted `explored` set (4-tile
  cells, 28-tile reveal, 4-tile step, 32k/28k cap). Unknown towns/sights stay hidden until
  charted; journal-known towns, visited sights, home, vehicle and waypoint mark over fog.
  Left- and right-click both set waypoints, including over ink; travel paints and recentres.
- **Full hold and auto-sell:** auto-sell defaults on; Lock and armed-project protection are
  the deliberate hold-backs. A full hold with nothing sellable shows an actionable
  status/notice, retries every 4 s and logs once. Trade runs never depart unsellable, cancel
  if the hold stops being sellable, settle without bouncing, and auto-return is deliberately
  not auto-disabled. Auto-sell, Lock, Settings, project pause/cancel/remove and UI handlers
  wake the blocked trade.
- **Edge parts:** art overhang follows the hull walls the footprint touches; exterior parts
  and ghosts follow a moved wall; edge-only placement refusals name the hull edge.
- **Project shopping and tooltips:** Buy missing here covers every costed project item,
  including growth/frame/loco/alcove, with ordering, **Build here**, shared-card failures,
  atomic rollback and D7 non-undoability. Icon tooltips cover informational glyphs across
  the Project/Workshop and the rest of the UI; decorative glyphs stay `aria-hidden`.
- **Independent verification** ran the 34-scenario suite green, audited
  atomicity/minimap/save/export/undo, and caught one blocking defect: a completed town
  purchase could be undone while the town kept its reputation, prosperity and trade count.
  Successful buys and work-order fits now clear session undo; `test/project-shopping.mjs`
  asserts it.

New scenarios: [vehicle-depth](../../test/vehicle-depth.mjs),
[edge-parts](../../test/edge-parts.mjs), [minimap-fog](../../test/minimap-fog.mjs),
[trade-full](../../test/trade-full.mjs), [project-shopping](../../test/project-shopping.mjs)
and [icon-tooltips](../../test/icon-tooltips.mjs). Captures were local under
`.artifacts/m3/review/`, `.artifacts/m3/edge-parts/`, `.artifacts/m3/trade/` and
`.artifacts/m3/evidence/`.

## Superseded concepts

These names may still appear in commits, old capture filenames or historical notes, but are
not current architecture or current direction:

- **Tabs, Edge/Dress/Net modes, mode banners, Leads/Chassis tabs** — replaced by the one
  hand/selection/overlay model in M2. Old `data-mode`, `data-tab`, `data-plan`,
  `data-craft` hooks are gone; `data-net` only aliases the corner overlay buttons for one
  release of M1 selectors.
- **`goal` / `BuildGoal` / `planNeeds`** — replaced by `game.project` in M3. `plan.ts` is
  now the active-gated gathering/protection view over the project.
- **Quarter-cell dressing slots** — replaced by free `x`/`y` offsets inside a tile in M2.
- **Pre-v16 saves** — backed up and replaced by a fresh starter; not migrated.
- **Retired pre-rework M labels** — see the table below. Current prose uses feature names
  for these workstreams; bare `M0–M7` now means Home Rework milestones only.

### Retired pre-rework workstream labels (2026-12-20)

An earlier sequence (commits and scenario headers dated 2026-12-20) used `M0–M6` for feature
workstreams. It was never namespaced separately, so after the Home Rework reused `M0–M7`
the same labels meant two different things.

| Old label | Old workstream | Trace in the tree |
| --- | --- | --- |
| M0 | fixed-view visual baselines and frame pacing | [test/visual-baselines.mjs](../../test/visual-baselines.mjs); captures `m0-*` |
| M1 | light and atmosphere | [test/visual-lighting.mjs](../../test/visual-lighting.mjs); captures `m1-*` |
| M2 | shadows and headlights | [test/visual-shadows.mjs](../../test/visual-shadows.mjs); captures `m2-*` |
| M3 | physical vehicle: footprints, edges, reachability, render and Workshop controls | [test/home-physics.mjs](../../test/home-physics.mjs), originally labelled M3 |
| M4 | residents: driver and cat as physical agents | [test/inhabitants.mjs](../../test/inhabitants.mjs) |
| M5 | machine networks: power, heat and fuel | [test/factory-network.mjs](../../test/factory-network.mjs) |
| M6 | fabrication, growth and dressing | [test/factory-progression.mjs](../../test/factory-progression.mjs) |

Some tests were later revised under Home Rework M0 and briefly carried both labels
(e.g. “M0/M4 acceptance”, “M5 acceptance (M0 revision…)”). Current comments and test
headers use feature names; a few historical capture filenames and old commits still use
the old prefixes. They are not Home Rework milestones — map them through this table, and
use [roadmap.md](roadmap.md) for current milestone definitions.
