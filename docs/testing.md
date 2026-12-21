# Testing and verification

There is no unit-test framework. Verification is: type-check, production build, static
harness check, then a real-browser smoke test. Run all commands from the repo root.

## 1. Type-check

```bash
npx tsc --noEmit
```

There is no npm script for this. The config is strict and enables `noUnusedLocals` /
`noUnusedParameters`, so it must be clean.

## 2. Build

```bash
npm run build
```

Vite plus `vite-plugin-singlefile` writes the self-contained `dist/index.html` (roughly
570 kB, no external references). The browser harness serves `dist/`, so **build before any
browser test**. `dist/` is generated and gitignored.

## 3. Static harness check

```bash
node ../webgame-tools/bin/webgame-harness.mjs check
```

Checks JavaScript syntax, local imports and assets, JSON validity, external loading URLs,
and the readiness hook, without launching a browser. The report is written to
`.artifacts/webgame/check.json`. Keep external URLs at the default `error`.

## 4. Browser smoke test

```bash
node ../webgame-tools/bin/webgame-harness.mjs smoke
```

The harness defaults to system Firefox over WebDriver BiDi (`engine: auto`; Playwright is
used if installed and Firefox is unavailable). It serves `dist/`, waits for
`window.__APP_READY__`, and runs the steps in `webgame.config.json`:

1. title screen has an `h1`
2. click the **Begin** button
3. settle for 2 seconds
4. the canvas is painted (at least 10,000 pixels)

It also fails on page errors and unexpected external requests, warns on console errors, and
writes screenshots plus `report.json` under `.artifacts/webgame/<timestamp>-wanderhome/`.
Confirm the summary says all checks passed.

`window.__APP_READY__` is set in `app/useGameLoop.ts` after the first rendered frame (and
`app-ready` is dispatched). The harness and screenshots depend on it; don't remove it.

If the browser engine is missing or the config looks wrong, run:

```bash
node ../webgame-tools/bin/webgame-harness.mjs doctor
```

## Scenario tests

`run --scenario FILE` executes a default-exported async function with
`{ page, assert, screenshot, log }`:

```js
export default async function ({ page, assert, screenshot, log }) {
  await page.waitFor("!!document.querySelector('h1')");
  await page.evaluate(
    "[...document.querySelectorAll('button')].find(b => b.textContent.includes('Begin'))?.click()",
  );
  await page.waitFor("document.body.innerText.includes('Wish You Were Here')");
  assert.ok((await page.text('body')).includes('Wish You Were Here'), 'missing first-postcard toast');
  log('firsts toast found');
  await screenshot('firsts.png');
}
```

See `test/m0-grid.mjs` and `test/m0-scale.mjs` (the M0 acceptance scenarios), plus
`test/firsts.mjs`, `test/planner.mjs`, `test/park.mjs`, `test/settlements.mjs`,
`test/settlement-save.mjs`, `test/settlements-visual.mjs`, `test/workorder.mjs`,
`test/palette.mjs`, `test/locker.mjs`, `test/journal.mjs`, `test/home.mjs`,
`test/home-life.mjs`, `test/home-physics.mjs`, `test/inhabitants.mjs`, `test/factory-network.mjs`, `test/factory-progression.mjs`, `test/parts.mjs`, `test/world-life.mjs`, `test/world-health.mjs`, `test/m1-visual.mjs` (the
rework M1 acceptance scenario), `test/m2-hand.mjs` (the rework M2 acceptance scenario),
`test/visual-lighting.mjs` (the pre-rework lighting
workstream: windows, clouds and mood captures — still the lighting regression) and
`test/visual-shadows.mjs` (the pre-rework shadows workstream: shadows, Y-sort and headlight
captures) for working versions. The pre-rework workstream labels (old M1 lighting, old M2
shadows, old M3 physical vehicle, old M4 residents, old M5 networks, old M6
crafting/dressing) are not the home-rework milestones; the rework M1 is
`test/m1-visual.mjs` and the rework M2 is `test/m2-hand.mjs`.

```bash
V="node ../webgame-tools/bin/webgame-harness.mjs"
$V run --scenario test/m0-grid.mjs
$V run --scenario test/m0-scale.mjs
$V run --scenario test/m1-visual.mjs
$V run --scenario test/m2-hand.mjs
$V run --scenario test/m3-project.mjs
$V run --scenario test/m3-review.mjs
$V run --scenario test/firsts.mjs
$V run --scenario test/planner.mjs
$V run --scenario test/park.mjs
$V run --scenario test/settlements.mjs
$V run --scenario test/settlement-save.mjs
$V run --scenario test/settlements-visual.mjs
$V run --scenario test/workorder.mjs
$V run --scenario test/palette.mjs
$V run --scenario test/locker.mjs
$V run --scenario test/journal.mjs
$V run --scenario test/home.mjs
$V run --scenario test/home-life.mjs
$V run --scenario test/home-physics.mjs
$V run --scenario test/inhabitants.mjs
$V run --scenario test/factory-network.mjs
$V run --scenario test/factory-progression.mjs
$V run --scenario test/parts.mjs
$V run --scenario test/world-life.mjs
$V run --scenario test/world-health.mjs
$V run --scenario test/visual-baselines.mjs
$V run --scenario test/visual-lighting.mjs
$V run --scenario test/visual-shadows.mjs
```

`test/visual-baselines.mjs` pins a debug seed, parks the house, hides the UI and captures fixed
day/town/close-vehicle/chunk-corner/sunset/night views under `.artifacts/`. It also reports
non-visual frame pacing, chunk-bake cost, sprite-cache usage and light-layer dimensions,
and asserts no chunk-seam step, a painted canvas, and bounded cache/lighting budgets. It also
simulates a 2x device pixel ratio (the Firefox harness stays at 1), captures that view, and
re-checks seams, cache scale and light budgets. Run it after visual changes to compare the
timing baseline. Pre-change captures from the M0 baseline pass live in
`.artifacts/m0-baseline-before/`.

`test/visual-lighting.mjs` is the pre-rework lighting-workstream scenario and remains the
lighting/night regression. It captures dawn, noon, golden hour, night, a lit night town, the
workshop cutaway and a clouds-on view; checks the mood luminance ordering and light/emissive
counters; and samples night frame pacing at the simulated 2x DPR. It also logs per-phase
lighting timings for the debug handle.

`test/visual-shadows.mjs` is the pre-rework shadows-workstream scenario. It captures a sunset
sequence (16:00, 17:00, 17:45, 18:15) and asserts via `skyAt(t)` that `shadowLenFactor`
grows across it; captures the vehicle just behind and just in front of a Homeport
house (Y-sort/occluder fade); captures a night headlight view through a deterministic
tree strip plus a swept second frame; and, after simulating a 2x DPR in the page,
samples frame pacing with beams forced and logs lighting/shadow timing. It reuses the
`window.__wanderhausDebug` hooks only.

`test/m0-grid.mjs` is the M0 acceptance scenario for the home itself: the 6×4 starter and
14×10 envelope, all 79 explicit module footprints (stations/perches/ports inside them, no
door/window floor modules), hull-edge door/window placement rules (hull-only mounts, window
+1 comfort) and the last-door guard, rear door/window remapping on growth and the alcove's
rear-hull window, reaching 14×10 with access intact and a wicker frame refusing at its 96-tile
support, a v15 save round-trip at 14×10, and the driver exiting/entering through the hull
door on a fresh page.

`test/m0-scale.mjs` is the M0 acceptance scenario for world scale: the `SCALE` contract
values (people/cat/door/window/tree/cottage/civic ranges), measured Homeport cottages and
civic buildings against those ranges, door/window opening sizes, the ~52 px watchtower,
measured normal/hero tree heights, and captures of the 6×4 starter (54×36 world px) and the
14×10 envelope (126×90) at the reference zoom, plus a day and night town view.

`test/m1-visual.mjs` is the rework M1 acceptance scenario. It checks the root token contract;
captures fixed-seed, UI-hidden day and night homes with the roof closed and open, asserting
closed-roof colour detail, night home-vs-ground luminance, warm chroma, cabin/headlight
light-list values, noon lights-off, and roof state via `layerDebug()`; checks the HUD's
`.surface-ink` card colour, drawn icons, `data-hud` hooks and retained help/log; opens the
Workshop and checks the `.surface-paper` full-window layout, exactly four persistent stats,
on-demand Details, the Project card, the quiet grid, the staged placing/inspector/roof and
overlay interactions (updated for the M2 controls: `[data-overlay]` instead of the old net
pickers, roof Open, no Edge/Dress/tab hooks, Structure/Decor cards, the home inspector),
and the auto-fit camera at 6×4 → 10×6 → 14×10 through
`workbenchProbe()`/`workbenchPoint()`. Passing captures are copied to
`.artifacts/m1/evidence/` (day/night home closed+open, HUD day/night, Workshop default/
details/placing/selected/closed and the 6×4/10×6/14×10 fits).

`test/m2-hand.mjs` is the rework M2 acceptance scenario (updated for M3). It checks the
mode-free shell (no visible Edge/Dress/Net/Cutaway/Leads/Chassis controls, no
`[data-tab]`/`[data-mode]` hooks; roof Auto/Open/Closed and overlay None/Power/Heat/Fuel in
the canvas corner); the one-hand grammar through the `workshopProbe()` state
(hand/selection/overlay/roof/undo-redo depth): place an owned part, move, rotate, remove,
undo and redo; a failed placement is history-neutral and shows its site reason; structure
items are catalogue objects (a drag-painted wall run is one undo entry, walls can be moved,
mount refusals explain themselves); decor props take free tile-local positions (multiple
per tile, spacing refusals, move/remove, v15 save round-trip); known unowned parts have
**Add to project**/Remove-from-project primary actions and **Make for locker** in details;
the Wishlist view lists pins, seen designs and rumours; the home inspector adds a growth
ghost to the project and Build expands the deck while clearing undo (undo cannot shrink
built growth); and Esc/right-click cancel, `R`, Delete and the undo/redo shortcuts work.
Passing captures are copied to `.artifacts/m2/evidence/`.

`test/m3-review.mjs` is the human-review regression scenario for the first player pass over
the M0–M3 slice. It checks the catalogue hover slip is an absolute, pointer-transparent
overlay that leaves every `[data-part]` card rect unchanged, sits above the first row at
scroll top, and stays pinned at the top of the right panel when the catalogue is scrolled to
its last card; the compact empty project card and one-row shelf/category strips put the
first part row above the fold (first card top < 400 px at 1280×720); driver/cat draw order is sampled from
the Workshop canvas by counting the avatar shirt and cat colours (cat 0 px away from the
bunk → >400 px on the bunk; driver shirt >250 px at the helm); Roof Closed blocks selection
and placement, gives an "open the roof" refusal while a part is held, leaves the hand/locker
untouched, and reports `data-grid="quiet"`; and clicking 2.8 world px outside the south hull
rim selects the Front Door, while a hand-held Window places on the east rim from outside the
grid. Captures are written under `.artifacts/m3/review/` (`review-panel.png`,
`review-hover.png`, `review-hover-scrolled.png`, `review-zorder.png`,
`review-roof-closed.png`, `review-roof-refusal.png`, `review-edge-outside.png`,
`review-edge-placed.png`). The review walkthrough is
[home-rework/reviewing-the-slice.md](home-rework/reviewing-the-slice.md).

`test/m3-project.mjs` is the rework M3 acceptance scenario. It checks the mode-free shell
and absence of any visible Edge/Dress/Net/Plan/Leads/Cutaway control or `[data-plan]` hook;
the shared project card in the Workshop, Supplies and the HUD; catalogue Add to project /
Remove from project primaries with Make for locker in details; ghost placement from the
ghost hand, move, rotate, delete, reorder and remove, all undoable before Build; an
unaffordable ghost surviving v15 save/reload and completing through the one offline path
(exactly once, no double-spend reported by a second offline call); Build clearing the undo
history so completed construction cannot be rolled back; pause/resume/cancel and refused
ghost edits while armed; Run diagnosing a power-starved Claw Arm including ghosts with no
real-game mutation or `networkSeen` change, and Show power; town **Buy missing here**
fitting a project item atomically; one rectangular expansion with module ghost-site
remapping; and a final v15 reload. Captures live under `.artifacts/m3/evidence/`.

`test/workorder.mjs` covers a docked work order on the project: a stale/failed fit changes
nothing, **Add to project** leaves a free unarmed site ghost, and **Buy missing here**
atomically buys the shortfall, fits the part and satisfies the ghost (no parallel plan).
`test/palette.mjs` covers the `K` search palette.
`test/locker.mjs` covers buying a finished part without its blueprint, install → unfit →
refit → move → salvage, and a save/reload round-trip. `test/journal.mjs` covers town intel,
journal filters/sort/grouping/pin/hide, remembered panel state and Supplies chips (on a v15
save). `test/home.mjs` covers the furnished 6×4 starter (2×2 cockpit, 1×2 bunk, crate, claw,
hull-edge door/window, 16 free floor tiles), site rules, the rear alcove at 6×4 through
the project — planning is free, Build spends {coins 30, wood 20, stone 20}, anchors shift
one column, a rear-hull window edge and no floor window — and a generic expansion through
the same project path; `test/home-life.mjs` covers
the cutaway driver vignette (now parked, since the driver keeps
the helm while autopilot is steering). `test/home-physics.mjs` covers the pre-rework
physical-vehicle workstream: footprint/rotation/occupancy, edge blocking and doorways,
reachability and last-door guards, driver relocation, the closed-roof/cutaway caravan
prototype and a v15 save round-trip. `test/inhabitants.mjs` is the pre-rework residents
workstream scenario: direct-control sliding against a vault,
the driver walking around it to the helm under autopilot, door-only exit/entry, a blocked
route's readable journal line and Workshop warning, the cat walking then jumping onto a
perch without teleporting, its `!` hop when the perch is removed, state-derived narrative
lines and a cutaway occlusion screenshot. `test/factory-network.mjs` is the pre-rework
networks workstream scenario: auto-coupled and wire-bridged power, the helm/shield/processor priority ladder and
throttle, an 80% standalone processor, a boiler serving two smelters throttled to 8/12 with
the boiler named as bottleneck and fixed by a hearth, a distiller → tank → combustion-engine
chain that names its starved/full-tank bottlenecks and raises power/travel, sampled-rate
offline buffer credit with no double credit, the read-only title preview, and a v15 save
round-trip of stored fuel and flourish guards. `test/factory-progression.mjs` is the
pre-rework crafting/dressing workstream scenario: improvised and efficient crafting into the
locker without teaching a blueprint, fallback recipes for critical machines, refined-material
growth through project ghosts (the third width expansion spends rope), free-position dressing
(placement, removal, stat-free, growth shift), the Workshop Make-for-locker detail action and
Decor catalogue, a dressed cutaway capture, and a v15 save round-trip that repairs invalid,
out-of-tile and crowding dressing entries. `test/parts.mjs` covers catalogue search and site-aware fitting. `test/world-life.mjs` covers varied starting
prosperity, the first-visit celebration/road reputation and the journey strip (on a v15
save).

`test/settlement-save.mjs` covers settlement memory on a current v15 save: town wealth,
memory, bonds and docked passengers/offers round-trip, and a pre-rework (v12) save is copied
to `wanderhaus-save-unreadable-backup` with its run data intact before a fresh 6×4 starter
home is built.

`test/world-health.mjs` covers the terrain/town/errand/road/mover-goal regression:
rawTerrain vs fieldSample/biomeFromFields agreement, towns on walkable land with matching
biome, a walkable Homeport and spawn tile with one house per resident, roadBetween symmetry,
errand anchors within 25 px of their plan anchors, and mover/moveOffer `toGoal` surviving
save/load.

The visual scenario captures a prosperous Homeport, a lift request and a city at 100 prosperity
under `.artifacts/webgame/`. `test/world-life.mjs` also captures the first-visit celebration
and journal journey strip.

Several scenarios open the page with `?debug=1`, which exposes a
`window.__wanderhaus` handle for probing layouts, resident routes and save round-trips. The
debug launch also adds `window.__wanderhausDebug`: frame pacing, sprite-cache stats,
light-layer sizes, chunk-bake timings, shadow timing/counters, forced-headlight helpers,
a debug cat adoption helper, `skyAt(t)`, plus the M0 probes — `contentAudit()` (per-module
footprint/station/port checks and the edge-item list with mount/station/weight/comfort),
`scaleProbe()` (the `SCALE` contract values plus measured Homeport house/watchtower/tree
geometry), `layoutProbe()` (driver cell, reach, `doors`/`windows` station cells,
`doorEdges`/`windowEdges` with their hull sides, `edges`, access, blocked edges, overlaps)
and `layoutProbeEdge(id, cell, side)` for what-if edge placements — the M1 probes:
`workbenchProbe()` (stage rect, auto-fit scale, hull and roof-overhang frame bounds, grid
visibility, surface, roof mode and active overlay), `workbenchPoint(gx, gy[, fx, fy])` (page
client coordinates for a grid cell, with an optional tile-local offset, using the live
`benchScale`) and `layerDebug()` (static
shell-layer cache keys, world roof-closed amount and motion state) — and the M2 workshop
probe `workshopProbe()` (hand kind/id/rotation, selection kind, overlay, roof view/mode,
`canUndo`/`canRedo`, history depth and cursor (past length), grid visibility, failure and
status line, plus the M3 project fields (projectArmed/projectPaused/projectItems/
projectBlocked/buildFx/runOpen), read from the DOM attributes and live game state). The debug launch also
accepts `&seed=NAME` to pin a fresh world's seed. These handles are absent
in normal play and are only used by tests; no debug UI is drawn.

Tests select controls through stable data attributes rather than emoji or layout:
`data-hud` (workshop, town, park, drive, step, action, help-close, ...), `data-workshop-root`/
`data-workshop-close`/`data-workshop-stage`/`data-status-line`,
`data-shelf`, `data-cat`, `data-part`, `data-edge`, `data-dressing`, `data-add-project`,
`data-remove-project`, `data-stat`/`data-stat-details`, the shared project card
(`data-project-card`/`data-project-toggle`/`data-project-status`/`data-project-item`/
`data-project-remove`/`data-project-up`/`data-project-down`/`data-project-build`/
`data-project-pause`/`data-project-resume`/`data-project-cancel`/`data-project-buy`/
`data-project-open-stores`), the Workshop Run controls (`data-run`/`data-run-panel`/
`data-run-summary`/`data-run-show`/`data-run-close`), and the M2 state hooks
`data-hand`/`data-hand-id`/`data-hand-rot`, `data-selection`/`data-selection-idx`,
`data-overlay` (with `data-net` aliases kept one release for the M1 selectors), `data-roof`/
`data-roof-view`, `data-home`, `data-home-inspector`, `data-inspector`, `data-receipt`,
`data-site-reason`, `data-undo`/`data-redo`/`data-can-undo`/`data-can-redo` and
`data-history-depth`/`data-history-index`. The old `data-mode`, `data-tab`, `data-plan`,
`data-craft` and header Net group are gone; `data-net` now only aliases the corner overlay
buttons (off/power/heat/fuel) for one release of M1 selectors. Keep these attributes when
restyling or moving a control; update the scenario if an interaction genuinely changes.
`test/visual-baselines.mjs` is the reference for a clean, fixed-seed capture.

Useful harness commands:

| Command | Purpose |
| --- | --- |
| `shot [--out PATH] [--wait MS]` | one screenshot |
| `visual [--update]` | baseline comparison; `--update` accepts a new baseline |
| `runs` | dashboard of recent runs under `.artifacts/webgame/index.html` |

Set `(globalThis as any).__wanderhausNoSave = true` in a scenario (before starting play) to
stop autosave and unload handlers from writing the test run to the browser profile.

## What to check manually

- **Current saves:** save and reload the current run; locker counts/provenance, fitted parts, panel preferences, town reputation and the journey strip should round-trip. Old run-save versions need not load.
- **Offline:** hide the tab or reload after a wait; the report appears once and time is not
  credited twice.
- **Retirement:** retire when eligible; family data persists, lifetime totals count once,
  inheritance appears, a new run starts clean.
- **Idle safety:** leave the game alone for a while; the house recovers from breakdowns and
  keeps earning.
- **UI:** the HUD, workshop, town, Supplies, memories, and family panels all open and
  close; the game still works with the UI hidden (`H`) and at a narrow width. `K` opens the
  command palette, which searches towns, parts, resources and panels.
- **Home:** a new house has the furnished 6×4 starter — a 2×2 cockpit at the front, a 1×2
  bunk and a crate in the room, a claw on the front rail, a hull-edge door on the south rim
  and a hull-edge window on the north rim, with 16 free floor tiles — and the driver can
  reach the helm and the door. The cutaway shows low walls and the driver taking authored
  idle spots (window seat by an edge window, bunk, smelter/door).
- **Edges:** the catalogue's Structure category offers Door and Window; both mount on the
  hull rim
  only (a window refuses an interior boundary, walls/partitions/doorways/railings mount
  interior boundaries only). Removing the last door is refused with a readable message, and
  the driver still exits/enters through the door's actual side. Edge items can be placed,
  moved to another boundary, removed (half-cost refund) and drag-painted as a run.
- **Growth:** the Home inspector (top-bar home summary) shows the 14×10 maximum and the
  frame's support; growth is
  refused when the frame cannot carry the next tiles (wicker stops at 96). A rear alcove
  shows its dashed outline before purchase and lights a second window on the new rear hull
  (no floor window); a rear door/window stays on the hull when the deck grows.
- **Locker:** buy a finished part in a town workshop without knowing its blueprint; place,
  store, refit and deliberately salvage it. Unfitting never adds cargo/coins and auto-sell
  never touches the locker.
- **Journal:** filter by name/biome/kind/prosperity/unknown blueprints/pinned/recent,
  sort, group by region, pin/hide towns, and reopen the panel to find the same filter and
  page. Supplies shows best-known sell/buy chips.
- **World:** varying starting prosperity, a first-visit lantern/fiddle celebration with
  road-travelling reputation, and the journal's "road behind you" strip.
- **Project & Build:** add a growth or known-part ghost from the Workshop (Add to project),
  move/rotate/remove/reorder it and undo; confirm the same project card appears on the HUD
  and in Supplies. Build an affordable project and a deliberately unaffordable one: the
  first consumes materials at once, the second gathers over time (and after an away
  period). Pause/resume/cancel; confirm undo cannot roll back built construction. Set a
  collection limit and confirm it survives a close/reopen.
- **Run:** with a power-starved tool or machine, open Run in the Workshop and confirm the
  summary names the problem and Show power turns on the overlay; confirm the design and
  resources were unchanged, then add a power-source ghost and Run again before Build.
- **Mouse & parking:** left-clicking the world must not set a waypoint; right-clicking must.
  Park, resume, and confirm a manual waypoint parks on arrival and auto-resumes after its timer.
  Open a town panel while docked and confirm the house stays put while browsing.
- **Town watch:** park near a town with critters around; the town should fire, no new critters
  should spawn inside its ring, and a parked house inside the ring should not take contact hits.
- **Settlement scale:** find a hamlet and a city; the city should have many more houses,
  roads, taller buildings, a wall, a bigger safe ring and more people. Houses read at person
  scale: adults are 8 px tall, cottage doors ~5×8 with real window openings, cottages
  20–28 px wide against a watchtower around 52 px, and trees 24–40 px (heroes 40–60).
  Most settlements should be small. No trees should grow through the streets or fields.
- **Residents everywhere:** dock at a few towns; each panel should list its own names, roles,
  traits, quirks and activities. Watch them follow the paths rather than walk through houses.
  Let a day roll over and confirm work spots and break times are not identical. Honk while
  docked and confirm waves; let the town watch fire and confirm residents look toward the tower.
- **Prosperity:** trade a full cargo into one town and watch its panel bar rise. At the next
  threshold it should gain market/street details, stock and watch strength. The state should
  survive a reload.
- **Moving day:** after visiting two towns, wait for a lift request, take the resident aboard,
  dock at the named destination, and confirm they leave the house, give a thank-you, and appear
  in the destination roster. Save and reload mid-ride: they should still be aboard.
- **Town watch spoils:** put a critter inside a town watch's range, let the watch kill it, and
  confirm a bold resident may sprint for the spoils, or sensibly decide not to if a critter is
  close.

See [saves.md](saves.md) for the save-specific cases.
