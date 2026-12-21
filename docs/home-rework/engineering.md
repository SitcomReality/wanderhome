# Implementation guide

**Status:** implementation constraints. M0, M1, M2 and M3 (all 2026-12-21) are implemented
and verified: the `SCALE` contract, the 6×4 → 14×10 tile grid with frame support caps,
explicit part footprints, the hull-edge door/window model, one port per footprint side,
spawn-clearing world scale, the M1 visual language — tokens/icons/shared components, the
shell and roof, the night rebalance, the paper Workshop stage and the warm-ink HUD — the
M2 one-hand Workshop (one explicit state, controller and session undo, free prop positions)
and now the M3 project/Build/Run loop (one saved project, ghost planning, armed crew builds
with offline completion, Run diagnostics, save v16 after the second playtest pass). The
later-milestone constraints below (hull mask, roof layer, rooms/routes, life/audio) still
apply to milestones that have not started. Two M0–M3 human review/playtest passes have had
their findings fixed — first pass 2026-12-21, second pass 2026-12-22 — and re-review is the
next gate.
**Use:** read with the design docs. This file says how to build the rework without
recreating the old accidental systems.

## The ground rules

- The current code and [docs/architecture.md](../architecture.md) describe what exists.
  This directory describes what is being built. When a feature lands, update both.
- **No new runtime dependencies, external fonts, images, or audio.** The build stays a
  self-contained `dist/index.html`; all new art is code-drawn.
- **Idle-safe.** What an absent player would have earned/completed must still resolve. No
  hard fail, no streaks, no new attention meters.
- **One offline path.** Away time is credited only through
  `game/sim/offline.ts → applyOfflineProgress`. New systems feed the normal simulation and
  never add a parallel offline calculation.
- **The preview is side-effect-free.** Ghosts, Run, title-screen previews, and art captures
  must not trigger discoveries, postcards, milestones, visitors, rewards, or saved network
  completion state before `game.beginPlay()`.
- **One-shot guards stay.** Run folding, retirement, display completion, and project
  completion happen once, across reload/undo.
- **Saves are disposable across this rework (D15).** Do not build migration complexity for
  pre-rework formats. Bump the save version, keep the stable `wanderhaus-*` keys and export
  envelope, and verify the then-current save round-trips. Do not add content-id remap code
  just to keep an old build loading.
- **Scale is data, not a habit.** New art and content consume the `SCALE` contract in
  `src/game/art/palette.ts` and the ratios in [scale.md](scale.md). No silent one-off sizes.
- **One system.** Promote the existing goal/autopilot/protection/build logic into the
  project; do not create a parallel planner. Feed the existing network solver from routes;
  do not create a second network model. Derive rooms from walls; do not create a room
  entity with its own placement rules.

## M1 visual language and stage (landed 2026-12-21)

- **Tokens and primitives.** `src/index.css` carries the palette (`--paper`, `--paper-2`,
  `--ink`, `--ink-muted`, `--amber`, `--clay`, `--slate`, `--sage`, warm `--ink-900…600`),
  type/spacing/radius/shadow/motion tokens, `.surface-paper` and `.surface-ink` semantic
  variables and `.ui-*` utilities. `src/components/common/ui-kit.tsx` holds the shared
  primitives; `icons.tsx` the 62-name drawn icon family; `resourceIcons.tsx` all 26 resource
  glyphs + coin; `cost.tsx` the `CostChip`. Legacy `components/common/ui.tsx` is unchanged
  and still serves the screens that wait for M7. `PartInfo.tsx` now uses the new Chip/Icon/
  ResourceIcon vocabulary in both the Workshop and town blueprints.
- **Shell and roof.** `src/game/art/vehicle/shellArt.ts` owns the cutaway walls/floor,
  underbody/contact shadow, exterior trim (bumpers, headlamps, tail lamps, hitch, rear step),
  the closed pitched roof (shingles/panels, ridge, gables, eave shadow, patches), chimney
  smoke, skylight, roof garden/luggage/vent, gable windows and the roof-edge porch/dormer
  openings. `frameArt.ts` draws the rounded chassis rim and recessed deck; `locoArt.ts` the
  improved default wheels/axles; `houseArt.ts` the paint/trinket/flag on the roof bounds.
  `shellArt.roofAnchors()` is the single source for roof detail positions (used by the
  post-lighting glow/smoke pass too); `shellOpeningFrame()` is the shared roof-opening
  position for the closed-roof cores. Static layers (roof body, cutaway walls, deck,
  underbody, resting wheels, trim metalwork and one combined parked cutaway shell) are cached
  in `layerCache.ts`; smoke, lamps, hints, openings and moving wheels stay dynamic. Keep
  additions within that split so the DPR-2 night budget holds.
- **Night.** `headlights.ts`: reach 126 px, 0.33 rad half-angle, softer cone falloff
  (`pow(1-r, 1.65)·0.82`), additive strength 0.52; front emitters moved to the new bumper
  lamps (`hw+4.5, ±(hh-4.8)`). `lighting.ts`: warm `cabin` halo (`max(26, hw·1.0)+light·20`,
  `0.36+inside·0.2+parked·0.08`), no separate door/window light pools (the ground fans live in
  the post-lighting core pass), DPR-2 `poolScale` 0.72, night ambient lifted to `#2c3d64` /
  dusk `#42507f`. `worldRender.ts`: window/door cores sit on the roof-edge openings while the
  roof is closed and on hull edges when open; a post-lighting pass adds a soft roof wash,
  skylight/front-gable cores and world-space warm chimney smoke; roof glow only runs while
  the roof is closed (`roofClosedAmount`).
- **Workshop.** Full-window `.surface-paper` workspace: top bar, a compact toolbar above the
  canvas (roof Auto/Closed/Cutaway, network off/power/heat/fuel, Edge/Dress), centre home
  stage, 380 px right panel and bottom strip. `benchScale` in `components/workshop/util.ts`
  fits `gridW·CELL + alcove + 11` by `gridH·CELL + 11` world px (max 16 px/world px) and
  recomputes each frame; the workbench background (paper, spotlight, construction and
  registration marks) is cached on resize. The empty-cell grid is drawn only while a part is
  in hand, moving, or Edge/Dress is active. `ProjectCard.tsx` renders the existing `plan.ts`
  goal as the pinned, collapsible Project space (no second planner). The right panel shows
  Project → Inspector (when a part is selected/held) → Networks → Parts/Chassis/Leads.
  Persistent stats are the four `data-stat` tiles (Speed, Comfort, Cargo, Power); SpecSheet
  is rendered only when Details is open (`data-stat-details`). One bottom line
  (`data-status-line`) carries the current action/warning. Edge/Dress, tabs and the net
  overlay still existed at this point — M2 replaced that toolbar and the tabs with the
  canvas-corner controls and the one-hand state described below. Debug probes
  `workbenchProbe()` and `workbenchPoint(gx, gy)` live
  in `app/debugHooks.ts`, alongside `layerDebug()`.
- **World HUD.** `hud/HUD.tsx`, `VehiclePanel.tsx`, `Minimap.tsx`, `Toggle.tsx` use
  `.surface-ink`, the shared primitives/icons/resource glyphs, and `data-hud` hooks, while
  keeping the existing layout, help box and event log. Token/icon styling only; the quiet-HUD
  redesign is M7.
- **Camera boundary.** The user chose Workshop-stage-only camera work; the world's
  parked/controlling camera is unchanged.
- **Persistence.** No save-shape change in M1: the run format remained v13 at that point
  (M2 moved it to v14, M3 to v15, and the second M3 playtest pass to v16), and no migration
  or content remap was added.

## M2 one-hand Workshop (landed 2026-12-21)

- **One workshop state.** `components/workshop/types.ts` defines `WorkshopState`
  (`hand`, `selection`, `view`, `overlay`, `project`), `Hand`/`Selection`, the
  `PointerTarget` the workbench computes (cell, tile-local x/y, nearest boundary, nearest
  prop) and the `WorkshopController` panels call instead of mutating game state. The shell
  derives `view` from `game.roofMode` (`'cutaway'` → player-facing **Open**; the internal
  value is unchanged for save compatibility) and (since M3) `project` from `game.project`.
- **Command layer and preview.** `sim/vehicle/design.ts` is the single surface between the
  UI and the mutating primitives in `workshop.ts`/`edges.ts`/`dressing.ts`:
  `DesignAction` is the union of player-editable operations; `applyDesignAction` wraps the
  primitives and adds site-readable prechecks; `previewDesignAction` runs an action on a
  silent clone (`Object.create(g)` plus copied mutable fields, `withoutSfx`, no logs or
  effects) and reports `{ ok, reason, state, stats, cost, refund, lockerDelta }`. The real
  game is never mutated by a preview.
- **History.** `components/workshop/useDesignHistory.ts` keeps a session-only stack of
  `{ before, after, label }` design snapshots (cap 100). `commit()` applies one or more
  actions as one entry and, on refusal, restores the before-state and pushes nothing;
  `beginGroup()`/`endGroup()` make a drag-paint run one entry; `commitMutation()` wraps
  direct construction purchases (town work-order fits and buy-missing builds) as a
  restore-on-throw guard, and a successful purchase calls `clear()` immediately afterwards —
  completed construction is never undoable (D7). Undo/redo restore the snapshot, recompute
  stats/layout and relocate the driver. Snapshots exclude logs, discovery guards, media
  buffers, gathering policy and UI prefs; at M2 they also excluded the plan goal, and since
  M3 they carry the project ghost items while preserving armed/paused (see the M3 section).
  The stack is never saved.
- **Interaction.** The Workbench computes the pointer target and runs the hand grammar:
  click to place/install (hand stays while copies remain), select, move, rotate (`R`),
  drag-to-move with off-board part → locker and prop → remove; holding an edge/prop and
  dragging paints a run as one undo entry; Esc/right-click cancels gesture → hand →
  selection; Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z / Ctrl+Y undo/redo. Refusals surface as a
  site-level reason chip (`data-site-reason`), the status line, and — for cut-access
  refusals — a fading dashed failing path. The receipt strip (`data-receipt`) shows live
  stat/cost/locker deltas from the preview. All feedback is visual; no audio.
- **Structure and decor.** `Catalogue.tsx` (replacing `PartsTab`/`LeadsTab`) shows My
  locker / Buildable / All designs / Wishlist with categories including Structure
  (`EDGE_ITEMS`) and Decor (`DRESSING`); cards have exactly one primary action — at M2
  **Place** for owned parts, structure and decor, **Make for locker** for known unowned
  parts with the legacy Plan secondary (M3 replaced those with Add to project / Remove from
  project and moved Make for locker into details; see above) — and hover shows traits,
  ports, cost and a generated teaching line. `HomeInspector.tsx` (replacing `ChassisTab`)
  holds frame, locomotion and growth, opened from the top-bar home summary (`data-home`).
  `Inspector.tsx` shows the held item or the selected part/edge/prop/ghost; `edges.moveEdge`
  relocates an edge item freely (no cost, validated mount/occupancy/door/access).
- **Free dressing.** `sim/vehicle/dressing.ts` stores `{ id, cell, x, y }` tile-local
  offsets (see below), rendered by `vehicleRender.ts` at the free position.
- **Save.** At M2 the run format is **v14**: the only shape change is the free dressing
  layer. v13 and older saves are backed up at boot and replaced with a fresh starter; no
  migration. History, selection, overlay and hover state stay transient. (M3 moved the
  format to v15 with the saved project, and the second M3 playtest pass to v16 with the
  explored map.)
- **Evidence.** `test/m2-hand.mjs` (mode-free shell, ghost/receipt/site reasons,
  place/move/rotate/remove/undo/redo, failed-action neutrality, edge drag-paint and wall
  move, free prop positions and the current v16 save round-trip, catalogue primary actions
  and Wishlist, home inspector/project growth, shortcuts) with captures under
  `.artifacts/m2/evidence/`; existing scenarios updated to the new hooks (and now to v16).

## M3 project, Build and Run (landed 2026-12-21)

- **One project model.** `src/game/sim/vehicle/project.ts` owns `Project = { items, armed,
  paused }` and `ProjectItem = { kind, id, site?, rot? }` (`module`, `frame`, `loco`,
  `expand`, `alcove`). `game.project` replaces the old `game.goal`/`BuildGoal`. Costs are
  always derived from content; `projectItemCosts()` prices the list in order (growth costs
  use the dimensions the earlier growth items reach), never stored. `projectDirect`,
  `projectNeeds`, `projectInputs`, `projectEntries`, `projectCoins`, `projectReady`,
  `projectLabel`, `projectHas` and `projectModuleItems` are the display/derived helpers.
- **Ghost rules.** `addProjectItem`/`removeProjectItem`/`moveProjectItem`/
  `rotateProjectItem`/`reorderProjectItem` are free and undoable before Build; they refuse
  while armed. Module ghosts have a valid active site and rotation, refuse overlap with
  other ghosts and with real parts, and are not occupancy/navigation/stats. Width growth
  shifts module ghost sites (`shiftProjectForExpansion`) exactly like the grid, dressing
  and edges. Frame/loco/expand/alcove ghosts have no floor occupancy. Structure fittings
  (walls/doors/windows) and decor remain immediate as in M2 (user scope decision); the
  project covers costed additions, with roof items/routes to come in M4/M5.
- **Build.** `armProject` sets armed/paused, lifts blocking collection caps, and calls
  `updateProject` once; `updateProject` is also called from `Game.update` and from
  `applyOfflineProgress`. It builds affordable items strictly in order through the real
  Workshop primitives (no timer, no second queue), stops silently when the next item is
  unaffordable, keeps the item with a readable `game.projectBlocked` when it is invalid,
  and drains the list. `pauseProject`/`resumeProject`/`cancelProject` gate or discard
  unbuilt ghosts; built parts stay. `plan.ts` is now the active-gated gathering/protection
  view over the project: unarmed or paused behaves like no plan (ordinary foraging,
  protection 0, no project cap). The autopilot, sell-floor protection, recipe costs and
  one offline path are reused, not duplicated.
- **Completion and undo.** Primitives call `satisfyProjectItem(kind, id, site?)` instead of
  completing a goal; a direct owned install/place/frame/loco/expand can satisfy its ghost.
  Completed items leave the list; the project disarms once and logs completion. Ghost items
  are part of `DesignSnapshot`; `armed`/`paused` are not restored. Build (arming), Cancel,
  every crew build and every successful town purchase (Buy missing here / work-order fit)
  clear the session undo history (`useDesignHistory.clear()`), so undo/redo can never roll
  back completed construction; built parts use the normal unfit/salvage rules. Completion
  guards survive reload and undo/redo.
- **Ceremony.** Each built item pushes a transient `game.buildFx` entry (life ~1.1 s) that
  drives a brief scaffold/puff/settle canvas effect; `Game.update` decays it. The result is
  applied immediately and never waits on the animation; clicking/Esc or `skipBuildFx()`
  clears it. Audio stays M6.
- **Town work orders.** `buyMissingHere(g, index)` atomically quotes and fits one module
  project item at the docked town (reusing `workOrderFor`/`fitWorkOrder`); fitting
  satisfies the ghost. `WorkOrderPanel` offers **Buy missing here** and **Add to project**
  (ghost at the site, no arm, no spending); the old replacement confirmation, partial
  "buy what's here" and "gather instead" flows are gone. Old plan fields are no longer
  persisted; there is no parallel planner or transaction. (The second playtest pass extended
  `buyMissingHere` to every costed project item — see the second-pass section below.)
- **Run.** `src/game/sim/vehicle/run.ts` (`diagnoseDesign`) uses `cloneForPreview`
  (silent clone, `legacyOn=false`, huge clone resources), materializes every buildable
  ghost through `updateProject` (dropping blocked ghosts so growth remapping matches real
  building), marks harvesters and weapons active so tools/weapons draw their real power,
  calls `computeStats()` and the real `solveNetworks()`, and reports the first useful
  problem (shortage ratio, then bad status, then warn) plus per-medium supply/demand. It
  never mutates the real game, spends, logs, plays sound, saves, writes `networkSeen` or
  triggers rewards. The Workshop Run panel is transient local state; closing or leaving
  discards it, and Show power/heat/fuel sets that overlay. Pins and offered ghost fixes
  remain M5.
- **UI.** The one shared `ProjectCard` (`components/workshop/ProjectCard.tsx`) renders the
  same project in the Workshop right panel, the Supplies modal and the world HUD, with
  actions supplied per screen. Catalogue primaries: owned **Place**, known unowned **Add to
  project** (ghost hand), already planned **Remove from project**; details keep **Make for
  locker** and **Add another to project**. HomeInspector adds/removes growth/frame/loco
  project items (owned swaps stay immediate). Ghosts are drawn at their sites/edges by the
  Workbench (module footprints with rotation, expansion/alcove placeholders, selected ghost
  outline, ghost-hand preview); buildFx is drawn over the site. A transient Run panel lives
  in the Workshop. Debug probes: `workshopProbe()` adds projectArmed/projectPaused/
  projectItems/projectBlocked/buildFx/runOpen.
- **Save.** Initial M3 moved the run format from v14 to **v15**; the only shape change was
  `project` replacing `goal` (ghosts, armed, paused, site/rotation). The second playtest
  pass moved it to **v16** with the `explored` map (see the second-pass section below).
  Pre-v16 (v15 and older) saves are backed up at boot and replaced with a fresh starter
  (D15, no migration). `buildFx`, `buildSerial`, `projectBlocked`, undo history, hand,
  selection, overlay, Run, hover state, the minimap bitmap/centre/repaint serial and the
  exploration reveal throttle stay transient. Export envelope and storage keys are unchanged.
- **Evidence.** `test/m3-project.mjs` (mode-free shell, shared project card in Workshop/
  Supplies/HUD, catalogue Add/Remove/Make-for-locker, ghost move/rotate/delete/reorder/
  remove and undo/redo before Build, unaffordable ghost surviving save/reload/offline and
  completing exactly once, Build clearing undo, pause/resume/cancel, Run diagnosing a
  power-starved Claw Arm with and without a ghost fix without side effects + Show power,
  town buy-missing, one expansion with ghost-site remapping, final reload) and captures
  under `.artifacts/m3/evidence/`; existing scenarios were updated to the project API and
  v15 at that point, and assert v16 now. The first human review pass's findings are fixed
  (below), the second playtest pass is recorded next, and re-review is the next gate.

### Review follow-ups (landed 2026-12-21)

The first player pass over the slice found five issues; all are fixed and covered by
`test/m3-review.mjs` (captures under `.artifacts/m3/review/`). The human gate is still open
for re-review.

- **Hover preview without layout shift.** `Catalogue` reports the hovered/focused design up
  to `Workshop`; `HoverSlip` is rendered as a direct child of the right `aside`, outside its
  scrolling content, as an `absolute inset-x-3 top-3 z-30`, pointer-transparent, opaque card
  (no in-flow hint block). Hovering or focusing any card leaves every card rect unchanged,
  the slip stays pinned at the top of the panel when the catalogue scrolls to its last cards,
  and at 1280×720 it is 95–156 px tall with its bottom at 168–229 px — above the first card
  row at 256 px, so it never covers a card at scroll top. While scrolled it overlays whatever
  content sits at the top of the panel. Module ports are a grouped gist ("Power in ×4") in the
  slip; the full port chips remain in Details and the inspector. Hover clears on mouseleave /
  blur and when the catalogue unmounts (card clicked, inspector opened).
- **Denser right panel.** The Workshop's empty project is one compact row (`Project` +
  "No project yet — add a design." + toggle, 52 px); HUD/Supplies keep their fuller empty
  state. Shelf tabs are text-only and fit on one 380 px row; the search label is gone (the
  input keeps `aria-label="Search parts"` and a hinting placeholder); category chips are one
  non-wrapping, horizontally scrollable row with a right fade. The first part row now starts
  about 256 px down at 1280×720 (was ~472-530 px), with the same tabs/search/chips and all
  `data-*` hooks.
- **Character depth order.** Parts now sort by their footprint's **top (north) edge** in
  `vehicleRender.ts` rather than the footprint centre. A character on/inside a footprint has
  a base Y at or below that edge and draws above it (driver at the helm in the 2×2 cockpit,
  cat on the 1×2 bunk); a character one row north still draws behind. This is the shared
  path for the world and the Workshop. The review scenario samples the avatar shirt and cat
  colours from the Workshop canvas (0 → ~1,380 cat px on the bunk; ~1,125 shirt px at the
  helm).
- **Roof Closed is inert.** `Workbench.targetForClient` clears every target when
  `state.view === 'closed'`; the canvas loop draws the closed roof and returns before any
  interior overlay, ghost, grid, hover cue, selection outline, failing path or build
  ceremony; `gridIsFull`/`data-grid` report quiet. `Workshop.onClick` refuses a held hand
  with "Open the roof to work inside." (keeping the hand and selection) and never mutates
  through the roof; the roof toggle stays a DOM control. Empty-hand clicks select nothing.
- **Outside-rim fitting hits.** `util.ts` adds `EDGE_NEAR_OUT = 0.5 * CELL` and a clamped
  nearest-hull-rim projection; outside the deck `pointerTarget` returns the nearest rim
  `edge` with `edgeNear=true` when inside the outer art band, while `cell` stays null and
  `insideGrid` false. In-grid targeting is unchanged. It lets a hull door/window's protruding
  art be selected or dragged from outside the grid and lets an edge hand place on a free rim
  from outside; the edge hover cue also runs without a cell. The review scenario selects the
  south door by clicking 2.8 world px outside the rim and places a window on the east rim
  the same way. (A valid hand preview opens the receipt, which shortens the stage; the
  scenario re-aims after the settle, as a player does.)

**Review evidence:** `test/m3-review.mjs` (hover geometry/heights and scrolled preview,
first-row density, draw order pixels, closed-roof selection + placement refusal + open-roof
recovery, outside door selection, outside window placement) and `.artifacts/m3/review/`.
Verification on the final build (2026-12-21): `npx tsc --noEmit` clean, `npm run build`
clean, harness `check` 0 errors/0 warnings, `smoke` 9/9, and all 28 scenarios pass (including
`visual-baselines`, `visual-lighting` and `visual-shadows`). The player walkthrough is
[reviewing-the-slice.md](reviewing-the-slice.md).

### Second playtest pass (landed 2026-12-22)

The second player playtest/review pass over the M0–M3 slice found nine issues. The fixes
landed in workstream commits (save v16, auto-sell default, vehicle depth, minimap fog, edge
parts, full-hold trade recovery, project shopping + icon tooltips, and the trade wake/label
follow-up). The suite is now 34 scenarios; the existing scenarios were updated to v16.
Independent full-suite verification and the human re-review are the next gate; M4–M7 have
not started.

- **Vehicle depth.** `render/worldRender.ts` no longer puts the vehicle or the outside
  player in the world-body Y-sort. The body pass covers nodes, town props, landmarks,
  residents, cats and ground mobs; the house is drawn after it (shadow + `drawVehicleLocal`,
  whose own parts still sort locally by footprint top edge/characters by base Y), so trees,
  rocks, webs, debris, buildings, residents and critters cannot draw over the roof. The
  outside player is drawn before the house when `!(av.y + 2 > v.y)` and after it when south
  of the house, so they still sort against the home by base Y. `focus` (the occluder-fade
  target) is now `null` while inside the house, so only the outside player can fade behind
  a tall canopy/roof. Scenario: `test/vehicle-depth.mjs` (terracotta roof vs canopy green
  pixel probes under a tall tree and over a Homeport house); captures
  `.artifacts/m3/review/vehicle-depth-reference.png`, `vehicle-over-tree.png`,
  `vehicle-over-house.png`. `test/visual-shadows.mjs` was updated to capture the same
  vehicle-behind/in-front-of-house views without asserting the old Y-sort.
- **Explored minimap (save v16).** `sim/explored.ts` is the single exploration model:
  `EXPLORE_CELL_TILES = 4` (one minimap pixel), `EXPLORE_RADIUS_TILES = 28`,
  `EXPLORE_STEP_TILES = 4`, `EXPLORE_MAX_CELLS = 32000` pruned to the 28,000 nearest the
  house, and cell keys biased and packed into 42 bits (`packCell`/`unpackCell`). `reveal`
  adds cells whose centre is within the radius and bumps `exploreRev`; `update` reveals only
  after the house has moved 4 tiles (never while parked/circling); `ensureLoaded` reveals the
  starting disc only when the house cell and its eight neighbours are missing on load;
  `parseExplored` keeps only integers inside the packed range, collapses duplicates and
  keeps the newest 32,000 entries of an over-long list; `serializeExplored` prunes before
  writing. `Game` holds `explored: Set<number>`, `exploreRev`, transient `exploreLast`,
  `mmRev` and `mmCenter`; `applySave` sets `explored` and bumps `exploreRev`; `save` writes
  `explored` (v16). `render/minimap.ts` paints only charted cells as terrain (the same
  4-tiles/px palette) and fills the rest with deep warm ink (`[28,22,16]`) plus a rim
  (`[54,43,31]`) from a cached base, repainting only when the house drifts 24 tiles or
  `mmRev !== exploreRev`; only charted pixels call `rawTerrain`. `Minimap.tsx` draws
  journal-known or visited towns and visited sights over fog, always draws home, the vehicle
  and the waypoint/trade-run marker, and shares one `setWaypointAt` handler for `onClick` and
  `onContextMenu` (the card also prevents the browser menu); the legend is town/wish/sight
  and the card/canvas titles say "click or right-click" and "dark = uncharted". `HUD.tsx`
  help line: "Right-click world, or click / right-click minimap: waypoint". Debug probes:
  `exploreProbe`, `minimapProbe`, `exploreRevealAt` in `app/exploreDebug.ts` (wired in
  `debugHooks.ts`). Scenario: `test/minimap-fog.mjs` (fresh fog pixels, right/left-click
  waypoint + context-menu cancel + click into the unseen, known-vs-unknown markers,
  travel/reveal/recentre, v16 save round-trip, corrupt/over-range/missing load, 32k/28k
  cap); captures under `.artifacts/m3/review/minimap-fog-*`.
- **Edge parts: overhang, growth remap, refusal wording.** `layout.ts` adds pure helpers:
  `hullContact` (touched hull walls from the actual footprint), `edgeArtOverhang` (outward
  `reach` only along touched walls), `anchorAfterExpansion` (width/alcove keeps an exterior
  part touching the old rear hull at `x=0` and shifts others +1; height moves a bottom-hull
  exterior part down a row; corners follow both) and `siteShapeRefusal` (off-deck / hang-off /
  edge-only). `vehicleRender.ts` uses `edgeArtOverhang` instead of the old cell-sign offset,
  so a mid-front claw juts `+x` alone and a corner claw juts on both walls. `workshop.ts`
  gains `siteRefusal` and `remapModulesForExpansion` (applied by `expand` and `expandAlcove`,
  moving anchors, `gridRot` and `gridFrom`, leaving the new column/row empty); `project.ts`
  uses `anchorAfterExpansion` in `shiftProjectForExpansion` for module ghosts (incl. height
  growth, which previously returned early). `design.ts` runs shape prechecks for
  `placeModule`/`installPart`/`movePart`/`rotatePart`, `workshop.ts` sets the same messages in
  `placeModule`/`installPart`/`moveModule`/`rotateModule`, and `project.moduleGhostError`
  falls back to `siteRefusal`. Copy: `<Part> must be placed on the hull edge.`,
  `<Part> would hang off the deck.`, `That site is not on the deck.`; occupied edge sites
  keep `There is no room for that footprint there.`. `validSiteFor` stays the boolean gate.
  Debug probes: `edgeArtProbe()` and `edgeOverhangAt(x, y, w, h[, gridW, gridH])`. Scenario:
  `test/edge-parts.mjs` (A overhang incl. synthetic 1×1/2×1/1×2/2×2; B width/height/alcove
  remap for real parts, ghosts, rotation/provenance, ghosts valid and buildable; C primitive,
  hand, selected-ghost, fitted-part and live chip refusals); captures under
  `.artifacts/m3/edge-parts/`.
- **Buy missing here for every costed project item.** `workOrder.ts` keeps
  `workOrderFor`/`fitWorkOrder` for module ghosts and adds `projectBuyRefusal`,
  `EARLIER_PROJECT_ITEMS`, `nonModuleBuildRefusal` (frame/loco/expand/alcove preconditions:
  known blueprint, support, envelope, `canExpand`), `coinShortfallReason`, `buildNextItem`
  (calls the real `buildFrame`/`buildLoco`/`expand`/`expandAlcove`) and `buyAndBuildNext`
  (buys only the shortfall of `projectItemCosts` at this town's pre-purchase prices, checks
  shortfall + item coins first, adds the bought units to the hold for one synchronous
  primitive call so they are consumed by the build, snapshots/rolls back coins, resources,
  town saturation/wealth/rep/state, journey and `townsVisited` if the primitive unexpectedly
  refuses, clears `projectBlocked` on success). `buyMissingHere` writes its result to
  `lastPlaceError`. Only index 0 is allowed for non-module items; later rows refuse with
  `Earlier project items come first — build them first, or reorder this one up with ↑ before
  Build.`. `ProjectCard.tsx` shows `Buy missing here` for every costed row while docked
  (`Build here` when the next non-module item is already affordable/free), keeps a disabled
  button with the refusal as tooltip (including a wrapper title for disabled controls),
  shows the failure under the row via `[data-project-buy-error]` (`role="alert"`) read from
  `game.lastPlaceError` after the synchronous action, and never arms the project. In the
  Workshop the buy runs inside `history.commitMutation` as a restore-on-throw guard and, on
  success, `history.clear()` — completed construction is not undoable (D7). Independent
  verification caught the earlier undoable-buy version, which let Undo/Ctrl+Z roll back a
  purchased expansion while the town kept its reputation, prosperity, trades and saturation
  (a zero-cost prosperity pump); successful buy-missing builds and work-order fits now
  clear the stack, and `test/project-shopping.mjs` asserts it. The same rule covers the
  town-panel work-order fit path (`fitWorkOrder` in the Workshop controller). Scenario:
  `test/project-shopping.mjs` (ordering/tooltip/refusal, expand/alcove/frame/loco atomic
  build, D7 non-undoability after a buy, `Build here` free/affordable, insufficient coins in
  Workshop/HUD/Supplies, envelope/support/unknown-blueprint blocks, unexpected-refusal
  rollback, card tooltips);
  captures under `.artifacts/m3/evidence/project-shopping-*`.
- **Icon tooltips.** `common/icons.tsx` `Icon` takes `title` (accessible name + default
  tooltip) and optional `tooltip`; it renders `<title>{tip}</title>` and sets `role="img"`/
  `aria-label` when either is present, otherwise stays `aria-hidden` (decorative).
  `resourceIcons.tsx` `ResourceIcon` always emits a `<title>` (explicit `title` else the
  resource name) while keeping the resource name as `aria-label`; `CoinIcon` always emits a
  tooltip (default "Coins") and keeps "Coins" as its accessible name. ProjectCard progress
  rows (resource and coin), cost chips (`cost.tsx`, including `Free`), work-order rows/coins/
  buy buttons, catalogue port/fit/cost chips, inspector/spec-sheet network/upkeep chips and
  Run media rows carry row-level descriptions and repeat them on their icons; the Project
  header `target` icon is titled "Current build project" and the collapse chevron stays
  decorative. `test/project-shopping.mjs` asserts the card tooltips in Workshop/HUD/Supplies;
  `test/icon-tooltips.mjs` audits the primitives and the Project/Workshop surfaces, then runs
  a 21-section visible-SVG/icon-only-control audit across the title screen, HUD (incl.
  alert chips), Workshop sub-panels, Town Blueprints/Market/Journal, Supplies, Settings,
  Memories, Family and command palette (incl. its `wood` search results), with targeted
  assertions for the emoji-era glyphs and icon-only controls. Captures:
  `.artifacts/m3/evidence/icon-tooltips-*` (`hud`, `supplies`, `spec-sheet`, `run-panel`,
  `inspector`, `catalogue`, `work-order`).
- **Full-hold trade recovery.** `engine.ts` defaults `autoSellRes` to `true` for every
  resource, so Lock and armed-project protection (`planProtect`/`keep`) are the deliberate
  bounds; `plan.holdInfo` classifies used/cap/free/full/nearFull/sellable and `reason`
  (`auto-off`/`mixed`/`locked`/`project`/`locked+project`/`residual`). `HOLD_PHRASE`/
  `HOLD_HINT`/`blockedLog` are the one source for status and notice copy; `holdBlock` adds
  the blocked kinds (`unsellable`, `trade-off`, `no-town`, `cooldown`, `pending`) and
  `TRADE_FULL_FRACTION = 0.9`, `TRADE_RETRY_SECONDS = 4`, `TRADE_ARRIVAL_CD = 10`. Blocked
  reasons log once per episode (`noteHoldBlocked` signature), retry every 4 s, and
  `wakeTrade` clears the cooldown/no-town state (and the auto-sell timer when docked) so UI
  changes act next tick; `hasSellable` gates departure. `driving.ts` cancels a run that stops
  being sellable, never departs unsellable, and never picks a new town while docked;
  `towns.settleTradeRun` sells, clears the run, uses the short retry when still near-full
  and unsellable, logs once and does not bounce. Auto-return setting is deliberately not
  auto-disabled: the blocked state is recoverable and reacts to the player's auto-sell/Lock/
  project changes; flipping the setting would hide the cause and create a dead end. UI
  handlers wake the trade: `VehiclePanel` auto-sell/trade-run switches, `Stores` Auto-sell/
  Trade-runs buttons and `LockControl` when a Lock is lowered, `TownMarket`/`Stores`
  auto-sell checkboxes, `Settings` switches, and `Game.removeProjectItem`/`pauseProject`/
  `cancelProject` wrappers. `VehiclePanel.driveStatus` replaces only the plain forage/wander
  line with the blocked status (full) or `Foraging · cargo N% — reason` (near-full), keeps
  Parked/Trade run/Docked/Manual states, adds a `data-hud="cargo-notice"` hint row and a
  status tooltip, and gives Forage/Wander the harvesting tooltips; `Stores` explains the
  blocked-hold rule. Scenario: `test/trade-full.mjs` (defaults, blocked full crystal hold,
  one log, 4 s retry, manual-sale resume, Supplies checkbox → run/sale/resume, direct
  `autoSellRes` recovery, arrival no-bounce, armed-project pause recovery, Lock unlock,
  Trade-runs-off + HUD wake); captures under `.artifacts/m3/trade/`.

**Second-pass evidence:** `test/vehicle-depth.mjs`, `test/edge-parts.mjs`,
`test/minimap-fog.mjs`, `test/trade-full.mjs`, `test/project-shopping.mjs`,
`test/icon-tooltips.mjs`; captures under `.artifacts/m3/review/` (`vehicle-*`,
`minimap-fog-*`), `.artifacts/m3/edge-parts/`, `.artifacts/m3/trade/` and
`.artifacts/m3/evidence/` (`project-shopping-*`, `icon-tooltips-*`). Existing scenarios were
updated from v15 to v16 (save assertions). Independent verification ran the full
34-scenario suite green, audited atomicity/minimap/save/export/undo behaviour and caught one
blocking defect — a completed town purchase could be undone while the town kept its
reputation, prosperity, trades and saturation. Successful buy-missing builds and work-order
fits now clear the session undo stack (D7), and `test/project-shopping.mjs` covers it. The
reviewer's report is `.artifacts/m3/review/second-pass-review-report.md`. The human
re-review is the next gate; M4–M7 have not started.

## The unit and coordinate model

### Tiles

`CELL` remains 9 world px, now understood as the person-sized vehicle **tile**. The starter
grid is 6×4, and the maximum design envelope is 14×10. The physical home is larger; the
tile itself does not become a half-cell mini-grid.

**Landed in M0 (2026-12-21):** `CELL = 9`; starter 6×4 (24 tiles, 8 furnished — G0's 7 plus
the claw the idle harvest loop needs) and envelope 14×10 (140 tiles) in
`src/content/registry.ts`, with the stride `y * GRID_MAX_W + x` over the padded deck; frame
`support` caps growth (timber 140, wicker 96, bone 120, iron 140, living 132, glass 112)
through `frameSupport`/`canExpand` with a readable refusal at the cap; frame weights scaled
`wpc × 0.3`; growth costs rebased to the 6×4 starter; growth remaps rear-hull door/window
edges and the alcove adds a rear-hull window.

- Footprints, stations, perches, edge keys, ports, and dressing positions are in tile units.
- One adult's collision footprint fits one tile with clearance. Keep a derived navigation
  sub-grid (the existing 3×3 fine nav is a useful start) so the driver is not locked to tile
  centres.
- `gridW`/`gridH` may remain the rectangular bounds in M0, but every bounds/coordinate test
  should go through layout helpers. M4 replaces the rectangular assumption with an active
  hull mask; new code should not add direct `x < gridW` assumptions outside the helpers.
- The M4 mask is a connected set of active tiles. Layout, occupancy, walkability, door/step
  access, roof anchors, render bounds, and save state must expose it. Removing a tile is
  validated against occupant/access safety.
- Navigation must reject moving through solid footprints and driver-blocking wall edges.
  A door edge is an opening; a window is not.

### Parts, walls, and openings

- A part's `footprint` is chosen intentionally (D2). Content validation warns if a footprint
  exceeds the allowed envelope, has out-of-range stations/perches/ports, or falls back to a
  stale 1×1 default without an explicit choice. **Landed in M0:** every one of the 79 floor
  modules carries an explicit object-derived footprint (including the 1×1s), and the
  registry warns on missing/invalid footprints, footprints over the envelope, and
  out-of-footprint stations/perches/ports.
- Doors, windows, and railings are edge items, not floor parts. A front door is an exterior
  edge and an access point; windows are wall/exterior fittings. Extend the existing edge
  definitions and driver/cat access code rather than special-casing a `door` part id in the
  Workshop. **Landed in M0:** door/window are hull-edge items (`mount: 'hull'`) with real
  ~5 px openings, weight/comfort stats, no floor tile, and no station in the module list;
  walls/partitions/doorways/railings keep interior mounts; access, the last-door guard,
  entry/exit, window light, window seat, and cat perch derive from the edge layer.
- A port is an edge connection, not a property of every tile in a multi-tile footprint.
  Audit the current “every footprint cell on every side” helper. If a large machine needs
  more than one logical port per side, make those ports explicit; do not multiply ports
  accidentally when the footprint grows. **Landed in M0:** `portTargets` defaults to one
  logical port per footprint side (n/w → (0,0), e → (w-1,0), s → (0,h-1)); an explicit
  `cell` adds more.
- Dressing becomes a position inside a tile (a continuous offset with gentle snapping, not
  four exclusive slot numbers). Keep it stat-free and non-blocking unless a specific prop is
  made functional later. **Landed in M2:** a placement is `{ id, cell, x, y }` — `x`/`y` are
  the offset from the cell centre in CELL units, clamped to ±0.40 so the art stays inside
  the tile, gently snapped onto the centre/quarter points when close, and props in the same
  tile keep ~0.42 of separation (several props per tile are allowed). Old quarter slots sat
  at x,y ∈ {−0.25, +0.25}; `normalizeDressing` clamps/repairs loaded offsets and drops
  crowding duplicates.
- The content registry remains the cross-reference validator. Add checks for tile footprint,
  edge/access references, port sides, stations, perches, and scale-related warnings.

## One workshop state, one hand

**Landed in M2.** The old independent booleans (tab, pick, selection, rotation, edge mode,
edge pick, dress mode, dress pick, network media) are gone; `components/workshop/types.ts`
now defines the one explicit model:

- `hand`: nothing, a palette item (owned part with rotation, a known-blueprint ghost part,
  edge item, or dressing prop) — a connection endpoint is not a hand yet (routes are M5);
- `selection`: a part anchor, an edge boundary, a prop, an empty site (the fitting
  context), a project ghost, or the home;
- `view`: roof auto/open/closed (player-facing Open stores internal `roofMode: 'cutaway'`);
- `overlay`: none/power/heat/fuel (space/comfort arrive in M5);
- `project`: the one ordered build project (`game.project`: ghost items, armed, paused),
  shown by the shared ProjectCard.

Palette category, valid targets, and inspector content are derived. Do not add another
boolean for the next feature.

All placement goes through `sim/vehicle/design.ts`, whose **preview** operation returns:

- validity and the site-readable reason;
- cost and stat deltas (plus refunds and the locker-count delta);
- the post-action snapshot of the preview state (the unchanged before-state on refusal);
- the object/operation needed to commit (`DesignAction` through `applyDesignAction`).

The ghost renderer, on-canvas chips, receipt strip, inspector, and toolkit all consume the
same preview. A failed preview does not write history. A successful design action commits
through `useDesignHistory` and adds one undo entry (a drag-paint run is one entry).
Components should not directly mutate grid, edge, dressing, project, or route arrays —
panels act through the `WorkshopController`.

Undo/redo spans the design session and every design-domain action (materials, locker,
frame/locomotion, growth, and project ghost edits before Build). Project ghost items are
part of the snapshot; armed/paused are not restored. Build (arming), Cancel, every crew
build and every successful town purchase (Buy missing here / work-order fit) clear the
session history, so completed construction can never be undone — built parts use
unfit/salvage and one-shot guards. The undo stack is not part of the save and lives only
for the open Workshop session.

## Project and build

**Landed in M3.** `project.ts` is the one project of ordered operations; the old goal,
`planNeeds`, protection, autopilot, recipes and completion logic were promoted/reused, not
duplicated:

- a **ghost/project** is persisted as a list of desired additions with derived costs;
- an **armed build** is a committed project whose items are built as supplies become
  available;
- available materials are consumed through the normal content recipe/cost path; missing
  supplies are gathered by the existing autopilot and protected from selling;
- an owned part is installed directly without entering the project; a completed build uses
  the existing unfit/salvage rules;
- town work orders are a per-item "buy missing here" action on this same project, not a
  second transaction model;
- there is no build timer, parallel countdown or second offline calculator: `updateProject`
  runs from `Game.update` and `applyOfflineProgress`, and completion uses the normal
  simulation path and one-shot guards; the visual ceremony is transient, skippable or
  acknowledged on return.

The project is shown by the same data (the shared ProjectCard) in the Workshop, Supplies,
and HUD. Build and undo cannot double-award a goal, double-consume materials, or resurrect a
completed project; tests cover reload, undo/redo and offline finish. Structure fittings and
decor remain immediate; roof items and routes are M4/M5.

## Run

**Landed in M3.** `run.ts` takes a silent clone of the current design (installed plus ghost
additions materialized through the real project build path), evaluates it with the real
network/production logic, and presents a concise diagnosis. It writes no persistent state,
spends nothing and triggers no rewards or network completion state; the temporary evaluation
reuses the simulation functions rather than duplicating the solver. The Workshop Run panel is
transient; closing it or leaving the Workshop discards it. Pins and offered ghost fixes are
M5.

## Hull, roof, and routes

- M0 keeps rectangular bounds around the tile home (landed); M4 introduces the active hull
  mask and replaces Lengthen/Widen. Keep coordinate and rendering code ready for the mask.
- Roof items are a separate layer over hull tiles. They persist across travel, cast shadows,
  and some interact with the simulation (light, heat, comfort). Do not special-case them in
  the network solver; expose their normal effects through existing stats/fields.
- Route connections are stored as logical endpoints (port + anchor) plus an optional
  waypoint, with the path derived by a tile-path routine that avoids solid footprints and
  prefers empty floor/wall space. The network solver receives the resulting logical
  connections. Use the existing ports, buffers, priority, and throttle rules.
- Removing conduit parts (wire/pipe/duct) is a content change plus a topology-input change.
  Do not leave a hidden “fixture” part the player must still place.
- Validate routes after every layout change; if an endpoint disappears, invalidate/repair
  the connection and explain it, rather than silently producing a permanent broken network.
- Rooms are derived by flood fill across the wall/edge graph; doors connect regions, walls
  and hull edges bound them. Room names and local conditions derive from contained objects.
  Do not persist a separate room-placement grid that can disagree with walls.

## Rendering

Keep the explicit layer order: shadow → wheels/chassis → floors → parts → walls → roof →
props/occupants → lighting/emissive → overlays/UI. Roof and hull masks must plug into that
order. Avoid per-frame canvases, gradients, or unbounded arrays in hot loops; cache static
sprites and recompute only on layout/appearance changes.

The visual language uses tokens and shared components, not a second art system per screen.
The Workshop paper surface is built with CSS variables (`.surface-paper`) and the shared
`ui-kit.tsx` primitives; the world HUD uses `.surface-ink`. Drawn icons are inline SVG
(`common/icons.tsx`, `resourceIcons.tsx`) or canvas; no external files. The palette/type/
spacing rules are in [visual-language.md](visual-language.md). Keep the vehicle's static
shell layers in the `layerCache` split described above; the night light list stays at the
existing parked-home set (15 in cutaway, 12 with the roof closed) and inside the 64-light
cap (DPR-2 pools use `poolScale` 0.72).

## Persistence and load behavior

Add fields explicitly to `sim/persistence.ts` and safe defaults to `applySave()`, then bump
the save version. Do not rely on JSON shape accidents.

**Landed in M0:** the run format moved to **v13**. Pre-v13 saves are not migrated (D15): boot
backs up the raw save and starts a fresh starter, and bundles older than v13 are rejected
with a clear message. The v13 save round-trips the grid (stride 14), gridRot, edgeLayer
(all four sides), dressing, media buffers, networkSeen, provenance, and goal; `applySave`
validates edge sides/mounts and `repairLayout` prunes invalid edges and guarantees a door
edge.

**Landed in M2:** the run format moved to **v14**. The only shape change was the free
dressing layer (`{ id, cell, x, y }` tile-local offsets instead of quarter-cell slots); the
then-current v14 save round-tripped the grid, edges, dressing, buffers, goal and provenance.
v13 and older saves were backed up and replaced with a fresh starter — no migration step.
The undo history, hand, selection, overlay and hover state stay transient (never saved).

**Landed in M3 (2026-12-21):** the run format moved to **v15**. The only shape change was
`project` replacing `goal`: `{ items, armed, paused }` with module/frame/loco/expand/alcove
ghosts (module items carry `site` and `rot`). The then-current v15 save round-tripped the
grid, edges, dressing, buffers, project and provenance; `validateProject` drops
malformed/unknown items on load (blocked sites are kept), and the derived costs are never
saved. `buildFx`, `buildSerial`, `projectBlocked`, undo history, hand, selection, overlay,
Run and hover state were transient. v14 and older saves were backed up and replaced with a
fresh starter (D15, no migration).

**Landed in M3 second playtest pass (2026-12-22):** the run format moved to **v16**. The
only shape change is `explored`: an array of packed integer keys for revealed 4-tile cells
(see `sim/explored.ts` and [docs/saves.md](../saves.md)). `save()` writes
`serializeExplored(g)` (capped at 32,000 and pruned to the 28,000 nearest the house when it
overflows); `applySave()` sets `g.explored = parseExplored(s.explored)` and bumps
`exploreRev`; the constructor calls `ensureLoaded()` and reveals the starting disc only when
the saved map is missing or damaged around the house. A valid loaded set is authoritative
and is not re-revealed. The v16 save round-trips the grid, edges, dressing, buffers,
project, explored map and provenance; the minimap centre/bitmap/repaint serial and the
exploration reveal throttle stay transient. v15 and older saves are backed up and replaced
with a fresh starter (D15, no migration). The storage keys and `format: "wanderhaus"` export
envelope are unchanged.

Things that still need saved form when they become real:

- roof items, materials, and the active hull mask;
- route endpoints/waypoints (derived paths can be recomputed);
- room names (derived rooms and local conditions can be recomputed);
- any further counters needed to keep one-shot completion guards honest.

Derived layout, nav caches, network topology, animation state, selection, and preview state
stay transient and are rebuilt on load. A damaged save should degrade to a safe state rather
than trap an occupant or crash; this is existing behavior and must be preserved.

## Tests and verification

No unit-test framework; use `npx tsc --noEmit`, `npm run build`, harness check/smoke, and
`run --scenario` as described in [docs/testing.md](../testing.md). Add scenarios rather than
relying on screenshots alone:

- **scale:** reference lineup/captures; driver = town adult = H; house, tree, vehicle ratios;
- **tiles:** 6×4 starter, 14×10 envelope, footprint validation, edge door/window access,
  driver/cat paths, save round-trip;
- **hands:** place/move/rotate/remove for part, wall, prop; undo/redo; failed action leaves no
  history; no mode flags;
- **project:** unaffordable ghost, Build, autopilot gather, reload, offline finish, no double
  completion, town order sharing the same project, buy missing for every costed item
  (module buy-and-fit vs next growth/frame/loco buy-and-build, earlier-items-first ordering,
  `Build here`, refusal/rollback);
- **playtest regressions:** home-over-world depth, exterior overhang/growth-wall remap and
  edge-only refusal copy, charted minimap + right/left-click waypoint + fog persistence/cap,
  full-hold status/recovery and no-bounce trade runs, project shopping, icon tooltips;
- **hull/roof:** L-shape, porch, roof item, material patchwork, shrink safety, pathing;
- **rooms/routes:** room detection, doorway connectivity, comfort lens, port-to-port route,
  route refusal, throttle/pin, solver tests;
- **visual slice:** fixed-seed day/night captures with the UI hidden, roof open/closed,
  working/starved machines;
- **regression:** existing scenarios, check/smoke, and a performance sample at 1280×720,
  DPR 2 (target smooth 60 fps).

The harness must continue to set `window.__APP_READY__`. Do not remove the one-shot guards or
the title preview boundary to make a screenshot easier.

**Landed in M0:** `test/m0-grid.mjs` (6×4 starter, 14×10 envelope and frame support caps,
footprint audit, hull-edge door/window access and last-door guard, growth remapping, the
current save round-trip (v13 at M0, now v16), driver exit/enter through the hull door) and `test/m0-scale.mjs`
(fixed-seed, UI-hidden captures plus in-game measurements of people/door/window/tree/house
ranges against the approved sheet). The full scenario suite passes with re-run
visual-baseline/lighting/shadow checks.

**Landed in M1:** `test/m1-visual.mjs` (root token contract; day/night closed/open home
captures with roof colour-count, night home-vs-ground luminance, warm chroma, cabin/headlight
light-list checks and noon lights-off; HUD warm-ink surface, icon and `data-hud` hooks;
Workshop paper surface, full-window layout, exactly four persistent stats, on-demand
six-bar Details, Project card, quiet grid, staged placement/inspector/roof/net/edge/dress
pass; auto-fit camera at 6×4, 10×6 and 14×10 via `workbenchProbe`). Existing scenarios were
updated to the stable data hooks (`data-hud`, `data-shelf`, `data-plan`, `data-workshop-close`)
and `workbenchPoint`; visual captures live under `.artifacts/m1/evidence/`. M1 made no save
change: the format was still v13 at the time (M2 moved it to v14, M3 to v15 and the second
M3 playtest pass to v16). The
scenario has since been updated to the current controls (overlay selectors, roof Open, no
Edge/Dress/tabs, Structure/Decor cards, the home inspector; the old `data-plan` hook was
replaced by `data-project-*` in M3).

**Landed in M2:** `test/m2-hand.mjs` is the acceptance scenario: the mode-free shell (no
Edge/Dress/Net/Cutaway/Leads/Chassis controls or old mode hooks; roof/overlay in the canvas
corner), the hand grammar (ghost, receipt strip, site reasons, place/move/rotate/remove,
undo/redo, failed actions history-neutral), structure items as catalogue objects
(drag-paint run as one undo entry, wall move, mount refusals), free decor positions with
the current save round-trip, the catalogue Add/Remove-project primaries (Make for locker in
details), the Wishlist view, the home inspector's project growth (a ghost freely planned,
then Build, with undo unable to roll back built growth), and the keyboard shortcuts.
Captures live under `.artifacts/m2/evidence/`. Existing scenarios were updated to the
project API and current hooks (v15 at the time, now v16; Decor category, `[data-home]`,
`[data-overlay]`, free dressing APIs); `test/settlement-save.mjs` keeps its pre-rework v12
old-save case to prove the discard-and-backup policy.

**Landed in M3:** `test/m3-project.mjs` is the acceptance scenario (see the M3 section
above for what it covers); captures live under `.artifacts/m3/evidence/`.
`test/m3-review.mjs` is the follow-up regression from the first player review pass (hover
geometry and scrolled preview, panel density, character depth pixels, closed-roof gating,
outside-rim edge hits); captures live under `.artifacts/m3/review/`. Existing scenarios were
updated to the project API and v15 at M3: `test/m2-hand.mjs` (project growth + Build clears
undo), `test/planner.mjs` (shared project card after a growth ghost), `test/workorder.mjs`
(Add to project then Buy missing here), `test/home.mjs` (alcove and expansion via the
project), `test/factory-progression.mjs` (growth ghosts and costs, Make for locker in
details), `test/parts.mjs` (in-project marker), plus the save round-trip assertions in
`test/m0-grid.mjs`, `test/factory-network.mjs`, `test/home-physics.mjs`,
`test/settlement-save.mjs`, and `test/journal.mjs` (Supplies title). Those save assertions
now read v16.

**Landed in M3 second playtest pass:** `test/vehicle-depth.mjs`, `test/edge-parts.mjs`,
`test/minimap-fog.mjs`, `test/trade-full.mjs`, `test/project-shopping.mjs` and
`test/icon-tooltips.mjs` (coverage is described in the second-pass section above); captures
under `.artifacts/m3/review/` (`vehicle-*`, `minimap-fog-*`), `.artifacts/m3/edge-parts/`,
`.artifacts/m3/trade/` and `.artifacts/m3/evidence/` (`project-shopping-*`,
`icon-tooltips-*`). The suite is now 34 scenarios; independent full-suite verification and
the human re-review are the next gate.

## Likely file touch points

| Area | Likely files |
| --- | --- |
| Scale/art constants and town resident/tree/house art | `src/game/art/palette.ts`, `src/game/art/world/`, `src/game/art/vehicle/houseArt.ts`, `src/game/art/vehicle/moduleArt.ts` |
| Grid, footprints, edges, content validation | `src/content/registry.ts`, `src/content/types.ts`, `src/content/vehicle/` |
| Layout, movement, access, workshop operations | `src/game/engine.ts`, `src/game/sim/vehicle/layout.ts`, `workshop.ts`, `dressing.ts`, `edges.ts`, `design.ts`, `nav.ts`, `src/game/sim/avatar.ts`, `cat.ts` |
| Planning, recipes, project, Run, network input, rooms, routes | `src/game/sim/vehicle/project.ts`, `plan.ts`, `run.ts`, `workOrder.ts`, `network/`, and the relevant new/extended modules |
| Workshop and HUD UI | `src/components/workshop/` (shell `Workshop.tsx`/`Workbench.tsx`, `types.ts` + controller, `useDesignHistory.ts`, `Catalogue.tsx`, `Inspector.tsx`, `HomeInspector.tsx`, `ProjectCard.tsx`, `WorkOrder.tsx`), `src/components/hud/`, shared UI components |
| Save/load | `src/game/sim/persistence.ts`, `src/game/saveTransfer.ts` |
| Tests and visual references | `test/`, `docs/home-rework/reference/` |

This map is indicative; follow the actual code structure and existing style. The integration
owner should review all changes touching shared grid/scale state.

## Agent workflow

1. Read [decisions.md](decisions.md), [scale.md](scale.md), and the relevant topic doc
   before changing anything.
2. Work one gate/milestone at a time. G0 was a design gate, not a coding milestone — it is
   approved (2026-12-20); M0–M3 are implemented (2026-12-21) and two playtest passes'
   findings are fixed (2026-12-22); re-review is the next gate, and M4–M7 wait for it.
3. Do not bundle M4–M7 into the vertical-slice goal.
4. Keep docs authoritative: if a decision changes, edit [decisions.md](decisions.md) and the
   affected docs first. Update [architecture.md](../architecture.md), [gameplay.md](../gameplay.md),
   [testing.md](../testing.md), and [saves.md](../saves.md) as behavior lands.
5. Keep one integrator for shared scale/grid/project state when parallel agents work.
6. Finish only after the milestone's tests, save round-trip, build, harness smoke, and visual
   evidence (where relevant) pass. A screenshot that looks better is not a substitute for a
   project rule, a path, or a save round-trip.
