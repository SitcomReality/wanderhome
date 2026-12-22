# Testing and verification

There is no unit-test framework. Verification is: type-check, production build, static
harness check, then a real-browser smoke test, plus any scenario that covers the change.
Run all commands from the repo root. Scenario coverage and debug probes are catalogued in
[test-scenarios.md](test-scenarios.md).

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

Vite plus `vite-plugin-singlefile` writes the self-contained `dist/index.html` (about
1.1 MB uncompressed, no external references). The browser harness serves `dist/`, so
**build before any browser test**. `dist/` is generated and gitignored.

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

- **Choose a scenario:** [test-scenarios.md](test-scenarios.md) lists all 34 and what each
  protects. Acceptance scenarios are `m0-grid`, `m0-scale`, `m1-visual`, `m2-hand`,
  `m3-project` and `m3-review`; the regressions for the two review passes and the visual
  suite are listed there too.
- **Build first:** scenarios serve the built `dist/`.
- **Select by data attribute:** use the stable hooks in [test-scenarios.md](test-scenarios.md)
  rather than emoji, text or layout. Keep the hooks when restyling.
- **Probe instead of guessing:** `?debug=1` exposes the probes listed in
  [test-scenarios.md](test-scenarios.md) for layouts, pixels, save round-trips and pacing.
- **Keep autosave out of the browser profile:** set
  `(globalThis as any).__wanderhausNoSave = true` before starting play.
- **Don't assert screenshots alone:** a capture is evidence, not a substitute for a path,
  save round-trip, offline or one-shot assertion.
- **Add coverage when behavior changes:** extend the closest scenario or add a new one in
  `test/`, and update the catalog and the docs named in [AGENTS.md](../AGENTS.md).

## What to check manually

- **Current saves:** save and reload the current run; locker counts/provenance, fitted
  parts, panel preferences, town reputation, the journey strip and the charted minimap map
  should round-trip. Old run-save versions need not load.
- **Offline:** hide the tab or reload after a wait; the report appears once and time is not
  credited twice.
- **Retirement:** retire when eligible; family data persists, lifetime totals count once,
  inheritance appears, a new run starts clean.
- **Idle safety:** leave the game alone for a while; the house recovers from breakdowns and
  keeps earning.
- **UI:** HUD, Workshop, town, Supplies, memories and family panels open and close; the game
  works with the UI hidden (`H`) and at a narrow width. `K` opens the command palette,
  which searches towns, parts, resources and panels.
- **Home:** a new house has the furnished 6×4 starter — a 2×2 cockpit at the front, a 1×2
  bunk and crate, a claw on the front rail, a hull-edge door on the south rim and window on
  the north rim, with 16 free floor tiles — and the driver can reach the helm and door.
  The cutaway shows low walls and the driver at authored idle spots.
- **Vehicle depth:** park under a tall tree or beside/over a town house and drive around:
  the home stays in front of canopy, debris, buildings, residents and ground critters,
  while its own parts keep their internal order. Outside, stand south of the house (player
  in front) and north (player behind); the outside player is the only focal thing that
  still fades behind a tall canopy.
- **Minimap & explored country:** a fresh run shows mostly deep ink with only the area
  around the house charted; unknown towns/sights stay hidden until charted, while
  journal-known towns, visited sights, home, vehicle and waypoint stay visible. Left- and
  right-click the minimap (no browser menu) to set a waypoint, including on dark ink, and
  confirm the house drives there. Travelling paints the trail; reload restores charted
  country. The legend stays town/wish/sight and the HUD help line mentions both world
  right-click and minimap click/right-click.
- **Edges:** Door and Window mount on the hull rim only; walls/partitions/doorways/railings
  mount interior boundaries only. Removing the last door is refused with a readable
  message, and the driver still exits/enters through the door's actual side. Edge items can
  be placed, moved, removed (half-cost refund) and drag-painted as a run.
- **Growth:** the Home inspector shows the 14×10 maximum and frame support; growth refuses
  when the frame cannot carry the next tiles (wicker stops at 96). A rear alcove shows its
  dashed outline and adds a rear-hull window. Rear door/window and exterior parts follow
  the hull wall that moves, and their project ghosts still build.
- **Edge placement wording:** hovering an edge part/ghost over an interior cell reads
  `<Part> must be placed on the hull edge.` (or `<Part> would hang off the deck.`); an
  occupied edge site keeps `There is no room for that footprint there.`. The claw's art
  juts on one wall at a mid-front edge and on both at a corner.
- **Locker:** buy a finished part without knowing its blueprint; place, store, refit and
  deliberately salvage it. Unfitting never adds cargo/coins and auto-sell never touches the
  locker.
- **Journal:** filter by name/biome/kind/prosperity/unknown blueprints/pinned/recent, sort,
  group by region, pin/hide towns, and reopen to find the same filter/page. Supplies shows
  best-known sell/buy chips.
- **World:** varying starting prosperity, a first-visit lantern/fiddle celebration with
  road-travelling reputation, and the journal's “road behind you” strip.
- **Project & Build:** add a growth or known-part ghost, move/rotate/remove/reorder it and
  undo; confirm the same project card appears on the HUD and Supplies. Build an affordable
  project and a deliberately unaffordable one: the first consumes materials at once, the
  second gathers over time (and after an away period). Pause/resume/cancel; confirm undo
  cannot roll back built construction. Set a collection limit and confirm it survives a
  close/reopen.
- **Buy missing here & tooltips:** dock with a growth/frame/loco ghost in the project. The
  next item shows **Buy missing here** (or **Build here** when already affordable) and buys
  only the shortfall and builds immediately without arming the project; a later growth row
  keeps a disabled button explaining why. An unaffordable attempt shows its coin reason in
  the shared card in Workshop, HUD and Supplies. Hover informational icons on progress
  rows, cost chips, work-order rows, network chips and Run rows: each names what it is;
  icon-only controls have a title, decorative glyphs do not.
- **Full hold & auto-sell:** a fresh run has every resource's Auto-sell ticked. Lock a
  resource or turn its auto-sell off, fill the hold, and confirm the VehiclePanel status
  says why (`Cargo full — nothing set to auto-sell`, `… all locked from auto-sell`,
  `… reserved for the project`, `… trade runs are off`, etc.) with a notice pointing at the
  fix, logged once. Tick Auto-sell or lower the Lock: the house sets out (or sells if
  docked) within a few seconds and resumes harvesting. A mixed full hold does not bounce
  between towns; Forage vs Wander tooltips say which one harvests.
- **Run:** with a power-starved tool or machine, open Run in the Workshop and confirm the
  summary names the problem and Show power turns on the overlay; the design and resources
  are unchanged. Add a power-source ghost and Run again before Build.
- **Mouse & parking:** left-clicking the world must not set a waypoint; right-clicking must.
  Left- and right-click on the minimap must both set one (right-click must not open the
  browser menu). Park/resume; a manual waypoint parks on arrival and auto-resumes after its
  timer. A town panel opened while docked keeps the house put.
- **Town watch, settlement scale, residents, prosperity, moving day and spoils:** follow the
  town-watch, scale, resident, prosperity and moving-day checks in
  [gameplay.md](gameplay.md); the acceptance and regression scenarios cover the same paths
  deterministically.

## Harness commands

| Command | Purpose |
| --- | --- |
| `shot [--out PATH] [--wait MS]` | one screenshot |
| `visual [--update]` | baseline comparison; `--update` accepts a new baseline |
| `runs` | dashboard of recent runs under `.artifacts/webgame/index.html` |

See [saves.md](saves.md) for save-specific cases.
