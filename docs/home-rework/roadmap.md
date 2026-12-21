# Roadmap

**Status:** implementation order. G0 is approved (2026-12-20); M0, M1, M2 and M3 are
implemented and verified (2026-12-21); M4–M7 are pending. Two human review/playtest passes
of the M0–M3 vertical slice have had their findings fixed — first pass (2026-12-21) and
second pass (2026-12-22) — and re-review is the next gate.
**Use:** follow this order. A milestone ends with its exit checks; the next one does not
start until they pass. M0–M3 are the vertical slice. M4 onward wait for a human review of
that slice.

The design they implement is in [decisions.md](decisions.md), [scale.md](scale.md),
[workshop.md](workshop.md), and [visual-language.md](visual-language.md). The technical
constraints are in [engineering.md](engineering.md).

## At a glance

| ID | Name | What it proves | Status |
| --- | --- | --- | --- |
| G0 | Scale lineup | The new human, home, building, tree, and vehicle scale read as one world. | Approved (2026-12-20) — [lineup](reference/scale-lineup-g0.png) |
| M0 | Scale and tile foundation | The game is at its final scale: H = 8, 6×4/14×10 tile home, new footprints and building proportions. | Implemented (2026-12-21) — [m0-grid](../../test/m0-grid.mjs), [m0-scale](../../test/m0-scale.mjs), full scenario suite |
| M1 | Visual language and stage | The home looks like a home and the workshop starts looking like its drawing table. | Implemented (2026-12-21) — [m1-visual](../../test/m1-visual.mjs) |
| M2 | One hand | Building is direct, mode-free, and safely undoable. | Implemented (2026-12-21) — [m2-hand](../../test/m2-hand.mjs), captures under `.artifacts/m2/evidence/` |
| M3 | Imagine and build | Planning is free, one project commits it, Run explains it, and the crew builds it. | Implemented (2026-12-21) — [m3-project](../../test/m3-project.mjs), captures under `.artifacts/m3/evidence/`; first- and second-pass review/playtest follow-ups fixed ([m3-review](../../test/m3-review.mjs), [vehicle-depth](../../test/vehicle-depth.mjs), [edge-parts](../../test/edge-parts.mjs), [minimap-fog](../../test/minimap-fog.mjs), [trade-full](../../test/trade-full.mjs), [project-shopping](../../test/project-shopping.mjs), [icon-tooltips](../../test/icon-tooltips.mjs)); save v16 |
| — | **Vertical-slice gate** | Human review of G0 + M0–M3 before depth work begins. | In progress — two passes' findings fixed; re-review pending ([guide](reviewing-the-slice.md)) |
| M4 | Shape the home | Hulls grow as shaped, material, roofed homes, not rectangles. | Pending |
| M5 | Rooms, routes, reasons | Enclosure and connections become spatial systems the player can read. | Pending |
| M6 | Home at work and rest | The house is visibly alive, with causality and camp rituals, without needs meters. | Pending |
| M7 | One language everywhere | The rest of the UI, world HUD, and data screens use the same system. | Pending |

## G0 — Scale lineup

**Outcome:** one approved image settles the rework's physical scale before code or final art
is invested.

Work:

- Build the lineup described in [scale.md](scale.md): driver, settler, child, cat, door,
  window, cottage, shop, watchtower, tree, starter vehicle, maximum vehicle envelope.
- Block in the shapes and put them at actual scale at zoom 3, with a 1H/10H ruler and a
  terrain patch.
- Include a 6×4 tile-home block-out beside the maximum envelope. Include at least one
  interior with a door, window, bunk, machine, and visible floor.
- Review the image with the user. The questions are whether the people, buildings, trees,
  and vehicle read as one world, and whether the 6×4 home has enough floor to be a home.

This is a **design gate**, not a feature. Its output can live in `.artifacts/`; the approved
version is copied to `reference/` and linked from [scale.md](scale.md). Do not start M0 until
it is approved. If it fails, change the scale sheet — not a single asset — and rerun the
lineup.

## M0 — Scale and tile foundation

**Outcome:** the world and the vehicle are at the designed scale. The old 3×2/7×5 grid and
the accidental settlement scale are gone.

This milestone has two workstreams that may run in parallel after G0 because they share only
the scale contract. One integrator must own the final merge and the shared constants.

### M0-World — people, houses, trees

- Bring the driver and town adults to H = 8, children to ~6, cat ~4. Redraw the residents at
  that size; do not enlarge the driver to match the current residents.
- Rebuild town houses around D1: minimum 20–28 px width, eaves 1.5–2H, real 1H doors and
  ~0.6H windows, roof overhang, porches, chimneys, and public-building hierarchy.
- Recheck the town layouts against the larger building footprints, yards, and spacing. Use
  the existing radii as the baseline; grow them only where the new buildings truly need it,
  and offset any growth by reducing town frequency or enlarging regions.
- Raise trees to 3–5H (large/hero 5–7.5H), scale their shadows, and size ground motifs
  against H.
- Verify Y-sorting, occlusion, roads, lights, and night presentation at the new scale.

### M0-Vehicle — tile grid and content

- Make the base vehicle tile 9 world px; starter 6×4; maximum envelope 14×10; actual limit
  from frames/axles/support. Remove 3×2/7×5 assumptions.
- Reassign all 92 placeholder part footprints from the object, not from the old default.
  Content warnings must not fall back silently to a stale 1×1 assumption.
- Move doors and windows to wall/edge items, with real 1H openings; update entry/exit,
  stations, windows, light, and access.
- Update walls, dressing, roof anchors, stations, perches, ports, navigation, pathing, and
  rendering for the tile grid. Doors/windows consume no floor tile.
- Update the scale contract in `SCALE` with adult/child/cat, door/window, storey, tree, and
  building ranges.
- Add a save-version bump. Pre-rework saves do not need compatibility; the then-current save
  must round-trip. See [engineering.md](engineering.md).

**Exit:** the lineup's proportions hold in-game; a 6×4 starter loads and is playable; a
14×10 envelope is reachable without layout crashes; all parts have intentional footprints;
driver/cat pathing and room/edge access survive; scale/circle/visual tests pass; no old
3×2/7×5 assumptions remain in placement, navigation, rendering, or tests.

**Implemented (2026-12-21).** Both workstreams landed and every exit check passes. The
lineup's proportions hold in-game (`test/m0-scale.mjs` checks the `SCALE` contract and measures
doors, windows, cottages, civic buildings, the watchtower, and trees against the approved sheet); the 6×4
starter (24 tiles, 8 occupied) is playable from a new game; the 14×10 envelope is reachable
without layout crashes, with growth capped per frame (`support`: timber 140, wicker 96,
bone 120, iron 140, living 132, glass 112 — `frameSupport`/`canExpand` refuse with a
readable error); all 79 floor modules carry explicit object-derived footprints and the
registry warns on missing/invalid footprints and out-of-footprint stations/perches/ports;
doors and windows are hull-edge items with real ~5 px openings that consume no floor tile,
and the last-door guard, entry/exit, window light, window seat, and cat perch all derive
from the edge layer; driver/cat pathing and room/edge access survive at the new scale; the
scale/circle/visual tests pass; no old 3×2/7×5 assumptions remain in placement, navigation,
rendering, or tests. Evidence: `test/m0-grid.mjs`, `test/m0-scale.mjs`, and the full
24-scenario suite green (visual baselines, lighting, and shadows re-run); captures live
under `.artifacts/m0/evidence/` / `.artifacts/webgame/`, with the scenario names as the
durable evidence.

One transparent deviation from the approved G0 lineup: the starter furnishes **8 of 24
tiles, not G0's 7** — the claw is installed from new game because the idle harvest loop
needs it. The starter is a 2×2 cockpit at (4,0), a 1×2 bunk at (0,0), a crate at (2,0), and
that claw at (5,2); the door (south rim) and window (north rim) are edge items. Growth
costs are rebased to the 6×4 starter (first expansion {coins 40, wood 28, stone 34}; first
alcove {coins 30, wood 20, stone 20}), and the save format moved to v13 with pre-rework
saves treated as disposable (backed up, then a fresh starter).

## M1 — Visual language and stage

**Outcome:** the home becomes the hero and the UI starts to look like the game's own
paperwork. The mode mechanics may still be old; the look is not.

Work:

- Add the type/spacing/color/icon tokens, icon family, and shared components from
  [visual-language.md](visual-language.md) to the Workshop and world HUD.
- Give the shell and roof their final form at the new scale: front/rear identity, wall
  thickness, recessed floor, wheels, suspension, contact shadow, roof overhang, chimney,
  skylight, and roof details. Replace the tan lid.
- Enforce one projection, sun/shadow, and material language across the Workshop, world
  vehicle, and part icons.
- Change the world's night balance: calm the headlights, add local fill, let warm windows,
  roof details, and chimney smoke carry the vehicle.
- Bring the Workshop camera to a framing where the home fills the screen; auto-fit the
  home as it grows and pull in when parked/controlling.
- Remove purely visual clutter: permanent port circles, the six-bar stat wall, prose
  instructions in the main view. Reduce persistent stats to Speed, Comfort, Cargo, Power.
- Show the three primary persistent spaces (home, catalogue/inspector, project/status) in
  their final visual hierarchy. The complete interaction rewrite waits for M2.

**Exit:** a fixed-seed day and night screenshot with the UI hidden reads as a home; the
closed roof, open roof, shell, parts, and icons belong to one world; the Workshop and HUD
use the tokens, type scale, and icons; existing interactions still work; tests and
performance hold.

**Implemented (2026-12-21), with the user's scope decisions:**

- **Tokens, icons, components:** `src/index.css` now carries the paper/ink palette, type,
  spacing, radius, shadow and motion tokens, `.surface-paper` / `.surface-ink`, and the
  `.ui-*` utilities; `components/common/ui-kit.tsx` is the shared primitive kit; `icons.tsx`
  is a 62-name 24×24/2px-stroke family; `resourceIcons.tsx` draws all 26 resources plus the
  coin; `cost.tsx` is the `CostChip`. The legacy `common/ui.tsx` stays for the town/family/
  stores screens until M7. Structural emoji are gone from the Workshop and world HUD;
  resource emoji remain in the not-yet-restyled screens.
- **Shell and roof:** `game/art/vehicle/shellArt.ts` replaces the flat brown box and tan
  lid: front/rear bumpers, lamps and hitch, pitched terracotta/tin/copper roof with ridge
  and gable ends, eave shadow, chimney (smoke), skylight, roof garden, luggage, vent and
  gable windows, a porch/door and dormer/window at each hull-edge opening, thick cutaway
  walls, corner posts, baseboard and recessed floor; improved wheels/suspension and a new
  `frameArt` chassis rim/floor; family cosmetics moved onto the roof. Static layers are
  cached in `layerCache.ts` (roof body, walls, frame, underbody, resting wheels, trim, and
  one combined parked cutaway shell), keeping the DPR-2 night budget; part icons still use
  the same `drawPart` art as the world.
- **Night:** headlight reach 150 → 126 px, half-angle 0.38 → 0.33 rad, softer cone falloff
  and lower additive strength; a warm home halo (`cabin` pool), door ground spill and
  roof-edge window/door cores aligned to the shell openings when the roof is closed; a
  post-lighting roof wash, skylight/front-gable cores and world-space chimney smoke; a
  slightly lifted night ambient. No new light pools were added beyond the existing parked set
  (15 in cutaway, 12 with the roof closed), well inside the 64-light cap; the DPR-2 pool
  scale is 0.72 to stay inside the frame budget.
- **Workshop:** full-window `.surface-paper` workspace with a top bar (back/Done, title,
  home summary), a compact stage toolbar for roof/network/Edge/Dress (kept out of the canvas
  so the home is unobstructed), the home as the centre stage, a 380 px right panel and a
  bottom strip. `benchScale` fits the hull plus `BENCH_PAD` (roof overhang + margin) at
  6×4 → 14×10 (max 16 px/world px); the workbench has a cached paper/spotlight/construction-
  mark background, hides the grid unless a part is in hand or Edge/Dress is active, and
  removes the old prose, port clutter and six-bar wall. `ProjectCard` reuses the existing
  `plan.ts` goal UI (no second planner); the Inspector moves to the right panel; the
  persistent strip has exactly Speed, Comfort, Cargo and Power with the full spec on demand
  under Details; one bottom status line carries the current action/warning. `Edge`, `Dress`,
  tabs and the net overlay remain as old mechanics for M2.
- **World HUD:** warm dark ink panels, token type, drawn icons/resource glyphs and
  `data-hud` hooks; the existing layout, help box and event log are unchanged (M7).
- **Camera:** Workshop stage only; the world's parked/controlling camera is unchanged.
- **No save change:** the run format remained v13 (M2 moved it to v14); M1 is visual and UI state only.
- **Evidence:** `test/m1-visual.mjs`; fixed captures under `.artifacts/m1/evidence/`; full
  scenario suite green, including `test/visual-lighting.mjs` (night DPR-2 pacing) and
  `test/visual-shadows.mjs`.

## M2 — One hand

**Outcome:** the player manipulates the home directly, with no authoring modes and no fear
of mistakes.

Work:

- Replace the Workshop's tab/pick/edge/dress/overlay-media booleans with one explicit state:
  hand, selection, view, overlay, project.
- Remove the Edge/Dress buttons, Leads tab, header Net group, and old tab strip. Move roof
  and overlay toggles to the canvas corner. The Wishlist becomes a catalogue filter/view.
- Implement the full interaction grammar in [workshop.md](workshop.md): ghost follows the
  cursor, target highlighting, click/place/lift, R rotate, drag-paint runs, cancel, and the
  same convention everywhere.
- Make doors/windows/walls/railings and props normal palette objects. Replace quarter-cell
  slots with free prop positions inside a tile and gentle snapping.
- Add site-level reason chips, failing-path feedback, the receipt strip, and local
  stat/connection deltas. Hide ports except when requested.
- Add the single undo/redo history for every design action and make every failed action
  history-neutral.
- Make the contextual inspector, dense icon catalogue, hover teaching lines, and one primary
  card action real.
- Add the first physical response pass: pick-up shadow, magnetise, settle/latch, soft
  refusal, quiet undo.

**Exit:** no visible Edge, Dress, Net, or mode banner; a new player can place, move, rotate,
decorate, draw a wall, remove, and undo without instructions; every rejection has a
site-level reason; keyboard and pointer flows match; no old mode state remains in the
workshop.

**Implemented (2026-12-21), hand-only per the user's scope decisions:**

- **One explicit state.** `Workshop.tsx`/`Workbench.tsx` run on one
  `WorkshopState` (`components/workshop/types.ts`): `hand` (empty / palette part with
  rotation / edge item / dressing prop), `selection` (part, edge, prop, empty site, or the
  home), `view` (roof Auto/Open/Closed — internal `roofMode` still stores `'cutaway'` for
  Open), `overlay` (None/Power/Heat/Fuel; Space/Comfort wait for M5), and `project` (at M2
  the existing single plan goal; M3 replaced it with the ordered ghost project). Pointer
  target, drag gesture, last
  failure and feedback pulses are transient. The old tab strip, Edge/Dress buttons, header
  Net group, Leads tab and mode banners are gone.
- **One controller, one history.** Panels act through a `WorkshopController`; every design
  edit goes through `sim/vehicle/design.ts` (`DesignAction` → `applyDesignAction`, plus a
  side-effect-free `previewDesignAction` clone for ghosts and receipts) and commits to
  `useDesignHistory` (`components/workshop/useDesignHistory.ts`), a session-only stack of
  before/after snapshots. Undo/redo covers materials, locker, frame/locomotion and growth;
  plan completion sits outside the snapshot and is never rolled back; failed actions restore
  the before-state and push nothing; drag-paint runs are one entry. (M3 later put ghost
  items in the snapshot and cleared the stack on Build/Cancel/each crew build.) History is
  not saved, and the stack lives only for the open Workshop session.
- **Free props.** `Game.dressing` stores `{ id, cell, x, y }` tile-local offsets from the
  cell centre (clamped to ±0.40, gently snapped to centre/quarter points, ~0.42-tile
  spacing, several props per tile) instead of quarter-cell slots — the v14 save-shape
  change; v13 and older are backed up and replaced, not migrated.
- **Structure and decor as catalogue objects.** Walls, partitions, doorways, railings,
  doors and windows are Structure cards and props are Decor cards in the catalogue, placed
  with the same hand (edge drag-paint paints a run as one undo entry; `edges.moveEdge`
  relocates an item freely). The Wishlist is a catalogue view alongside My locker /
  Buildable / All designs. Owned cards' one primary action is **Place**; known unowned
  cards keep **Make for locker** with the legacy Plan secondary (M3 replaced those with
  **Add to project** / **Remove from project** and moved Make for locker into details).
- **Home inspector.** Frame, locomotion and growth (expand/alcove) moved from the old
  Chassis tab into a Home inspector opened from the top-bar home summary.
- **Feedback, visual only.** Ghost with lift shadow and magnetise ring, settle ring on
  commit, soft refusal as a site-level reason chip (plus a fading dashed failing path for
  cut-access refusals), receipt strip with live stat/cost deltas, and quiet undo.
  Synthesized sound stays in M6.
- **Evidence:** `test/m2-hand.mjs` (mode-free shell, hand grammar, undo/redo, structure
  runs, free decor, v14 round-trip, catalogue/Wishlist, home inspector, shortcuts) and
  captures under `.artifacts/m2/evidence/`; existing scenarios updated to the new hooks and
  v14.

## M3 — Imagine and build

**Outcome:** the player can design the home they want and watch the house make it real.
This completes the vertical slice.

Work:

- Add the ghost layer and the current project, including unaffordable ghosts and per-item
  costs. Reorder, remove, pause, and cancel freely before Build.
- Make Build arm the project: consume available materials, use the existing autopilot and
  protection for the rest, and build each item with a short skippable crew ceremony. No
  construction timer or second offline path. Projects may complete while away.
- Replace Plan/Craft to locker card actions with Place / Add to project / Remove from
  project; keep “Make for locker” as a detail action. Integrate town work orders as “buy
  missing here”.
- Add Run: a side-effect-free diagnostic over the current design including ghosts.
- Put the same project card in the Workshop, Supplies, and the world HUD.
- Keep completion guards one-shot across reload, redo, and offline.
- Prove one expansion through the existing rectangular growth route (the shaped hull arrives
  in M4). This is the slice's one expansion test.

**Exit:** an unaffordable ghost survives play/reload/offline and completes without losing or
double-spending materials; a power-starved claw can be diagnosed and fixed with Run before
committing; there is exactly one project model; no visible Plan mode/filter/button remains;
the slice includes one expansion and the completed, buildable 6×4 home.

**Implemented (2026-12-21), with the user's scope decisions:**

- **One project.** `game.project` (`{ items, armed, paused }`) replaces the old single
  `game.goal` / `BuildGoal`. Items are ordered module, frame, locomotion, expand and alcove
  ghosts; costs are always derived from content (including sequential growth costs) and
  never stored. Ghosts can be added at valid sites (affordable or not), moved, rotated,
  removed and reordered before Build; ghost edits are undoable through the session design
  history. Ghosts do not occupy the deck, navigate or affect stats. The one shared
  `ProjectCard` renders the same project in the Workshop, Supplies and the world HUD.
- **Catalogue and screens.** Owned parts keep **Place**; known unowned blueprints use
  **Add to project** (a ghost hand: click a valid site) or **Remove from project** once
  planned; **Make for locker** is a details action. Supply has **Add another to project**.
  The Home inspector adds/removes growth, frame and locomotion project items; owned
  frame/locomotion swaps remain immediate. Structure fittings (walls/doors/windows) and
  decor remain immediate as in M2 — the project covers costed additions; roof items and
  routes stay with M4/M5. No visible Plan/Edge/Dress/Net/Leads/Cutaway control remains.
- **Build.** Arming consumes available materials and builds affordable items in order
  through the real Workshop primitives, immediately (no timer or second queue); missing
  materials are gathered through the existing autopilot/protection path. Pause, resume and
  cancel work on an armed project; Cancel clears unbuilt ghosts and leaves built parts.
  `updateProject` runs each tick and at the end of `applyOfflineProgress`, so an armed
  project completes while away through the one offline path (the away report acknowledges
  crew-built items). Completion guards hold across reload, undo/redo and offline. Build and
  each crew build clear the session undo history, so undo can never roll back completed
  construction; built items use the normal unfit/salvage rules. The brief build ceremony
  (`game.buildFx` scaffold/puff/settle) is visual only, skippable, and never delays the
  result; audio remains M6.
- **Town work orders.** "Buy missing here" is an atomic per-project-item action at the
  docked town. Modules quote, buy the shortfall, fit and satisfy the ghost. The second
  playtest pass extended it to every costed project item: the next frame/loco/expand/alcove
  item atomically buys its shortfall at this town's prices and builds through the real
  Workshop primitive, later non-module rows are disabled with the earlier-items-first
  reason, an already-affordable row reads **Build here**, failures show in the shared card,
  and buying never arms the project. A successful buy is completed construction: it clears
  the Workshop's session undo stack (D7), so Undo/Ctrl+Z cannot refund the purchase or
  un-build the home while the town keeps its gains. (Independent verification caught and
  fixed the earlier undoable-buy version; `test/project-shopping.mjs` covers it.) The
  work-order panel offers **Buy missing here** and **Add to project**; the old partial-buy,
  plan-replacement and gather-instead flows are gone.
- **Run.** A transient Workshop Run panel calls `diagnoseDesign`: a silent clone
  materializes every project ghost through the real build path (growth remaps sites, tools
  and weapons are evaluated active), `computeStats` and the real network solver run, and
  the first useful problem is reported (e.g. "Power 5.0 / 7.0 — Claw Arm is slow because
  power is short.") with a Show power/heat/fuel action. Run mutates nothing, writes no
  save, spends nothing, triggers no rewards or network completion state, and is discarded
  on close. Full pins and offered ghost fixes remain M5.
- **Save and expansion.** The run format moved from v14 to v15 at M3 with the saved project
  (ghosts, armed, paused), then to **v16** in the second playtest pass with the `explored`
  map for the minimap fog. Pre-v16 saves are backed up and replaced with a fresh starter
  (D15, no migration). One expansion is proved through the existing rectangular growth
  route, including remapping module ghost sites on width growth (and, since the second
  pass, exterior module/ghost wall-following); the shaped hull arrives in M4.
- **Evidence:** `test/m3-project.mjs` (shell without forbidden controls, shared project
  card in all three surfaces, catalogue actions, ghost editing/undo before Build, an
  unaffordable ghost surviving save/reload/offline and completing once, Build clearing
  undo, pause/resume/cancel, Run diagnosing a power-starved Claw Arm with and without a
  ghost fix, town buy-missing, one expansion with site remap, final reload) and captures
  under `.artifacts/m3/evidence/` (`m3-ghost-in-project.png`, `m3-ghost-armed.png`,
  `m3-offline-built.png`, `m3-run-starved.png`, `m3-run-fixed.png`, `m3-expanded.png`,
  `m3-final-home.png`). Existing scenarios were updated to the project API and v15, then
  to v16 in the second pass.

**Review follow-ups (2026-12-21).** The first player review pass surfaced five issues, all
fixed before re-review: the catalogue hover slip is now a pointer-transparent overlay pinned
to the top of the right panel (cards never move, and it stays visible while scrolling); the
empty Workshop project card, shelf tabs, search row and category strip are denser (the first
part row starts about 256 px down at 1280×720); parts use their footprint's top edge as the
depth key, so the driver at the helm and the cat
on the bunk draw above them; Roof Closed clears every canvas target and skips interior
cues, with a clear "open the roof" refusal while holding a part; and hull fittings can be
picked from their outer art via the nearest rim boundary, with the cell staying null.
Evidence: `test/m3-review.mjs` and captures under `.artifacts/m3/review/`; the full
28-scenario suite was green at that point, including visual baselines, lighting and shadows.
Re-review was pending; M4–M7 must not start until the gate passes.

**Second playtest pass (2026-12-22).** A second player review pass surfaced nine findings,
all fixed before re-review: the house always draws after the world-body pass (its own parts
still sort locally; the outside player still sorts against it and occluder fade applies
only to that player); the minimap charts only explored country in a persisted v16
`explored` set (4-tile cells, 28-tile reveal, 32k/28k cap), hides unknown towns and
unvisited sights until charted while known places/home/vehicle/waypoint show over fog, and
takes left/right-click waypoints including over fog; a full hold that cannot be sold shows
an actionable status/notice, retries every 4 s and logs once, auto-sell defaults on for
every resource, trade runs never depart unsellable and settle without bouncing, and
auto-return is deliberately not auto-disabled; exterior edge-part art overhangs only the
hull walls its footprint touches and parts/ghosts follow a moved wall; edge-only placement
refusals name the hull edge; **Buy missing here** covers every costed project item with the
earlier-items-first ordering rule and **Build here** for affordable rows; and icon tooltips
cover the Project card, Workshop surfaces and the rest of the UI. Evidence:
`test/vehicle-depth.mjs`, `test/edge-parts.mjs`, `test/minimap-fog.mjs`,
`test/trade-full.mjs`, `test/project-shopping.mjs`, `test/icon-tooltips.mjs`; captures under
`.artifacts/m3/review/` (`vehicle-*`, `minimap-fog-*`), `.artifacts/m3/edge-parts/`,
`.artifacts/m3/trade/` and `.artifacts/m3/evidence/` (`project-shopping-*`,
`icon-tooltips-*`). The suite is now 34 scenarios; existing scenarios assert v16.
Independent verification ran the full 34-scenario suite green and its probes caught one
blocking undo/prosperity-pump defect in town buying, fixed and regression-tested (successful
buys clear the session undo stack). The human re-review is the next gate; M4–M7 must not
start until it passes.

## Vertical-slice gate

After M3, stop and review the slice as a player, not just as a test suite. The player-facing
walkthrough is [reviewing-the-slice.md](reviewing-the-slice.md). The review content is the
6×4 starter with cockpit, bunk, crate, claw, engine, plant, one exterior item, one
expansion, one power problem, one harvest, and day/night.

The first human review pass (2026-12-21) fixed five findings and the second playtest pass
(2026-12-22) fixed nine more (see the M3 review follow-ups and second-pass section);
independent verification then ran the full suite and fixed one blocking undo defect in town
buying. Re-review is pending. M4–M7 have not started.

The gate passes when:

1. A new player can place a crate, decorate the bunk, and diagnose an underpowered claw
   without opening help.
2. With the UI hidden, a day or night screenshot makes someone say “I want to live in that
   little house.”
3. Every design action in the slice can be undone.
4. A ghost for something unaffordable can be left in the project, gathered, built, and
   returned to without losing or duplicating it.
5. No visible control is labelled Edge, Dress, Net, Plan, Leads, or Cutaway.

Do not start M4–M7 until this passes. The shape, room, route, and life systems are larger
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

After G0:

- M0-World and M0-Vehicle may run in parallel; both consume the scale sheet and share the
  `SCALE` contract. One integrator owns the merge.
- M1 tokens/icons/components may start while M0-Vehicle finishes, but final shell/roof/part
  art waits for the tile footprint and camera. Do not paint the final house on the old grid.
- M2 depends on M0-Vehicle and the final visual primitives; do not run M2 and M3 in parallel
  on the same Workshop state.
- M4–M7 are sequential unless a later design explicitly isolates a safe workstream. Hull and
  rooms both change layout semantics, so coordinate them through one integrator.

## Goal boundaries

Use one implementation goal per milestone; keep G0 as a human decision gate with no feature
merging. Do not bundle G0 with M0. Do not bundle M4–M7 into the vertical-slice goal. If an
agent finds a decision wrong, it must stop and edit [decisions.md](decisions.md) and the
affected design doc before proceeding.
