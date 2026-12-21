# Wanderhome

A cozy idle game about a tiny home on wheels. It drives itself, harvests, trades, fights the occasional critter, and keeps rolling while you live your life. You can nudge it, rebuild it, repaint it, retire it, and start the next generation of the family.

This is the canonical build. The earlier `wanderhaus` monolith and the alternate LMArena `wanderhome` branch are archived under [`_archive/idle-lineage/`](../_archive/idle-lineage/) and should not be resumed. The full decision record is in [`IDLE-CONSOLIDATION.md`](../_game-audit/IDLE-CONSOLIDATION.md).

## Run it

```bash
npm install
npm run dev
```

Build the single-file production version:

```bash
npm run build
```

`dist/index.html` is self-contained (no CDN, no external fonts, no runtime assets).

## Controls

- **Do nothing** — the home drives, harvests, fights and trades on its own.
- **WASD** — walk around inside; walk off the edge or press **E** to step outside.
- **Right-click** — set a waypoint on the world or the minimap (clicking the minimap does the same); the house parks on arrival. **Wheel** zooms; **T** toggles driving; **P** parks/resumes.
- **G** workshop · **B** town/journal · **I** supplies & project · **J** memories · **L** family · **H** hide UI · **K** command palette.

## What is in here

- `src/game/` — simulation: driving, navigation, harvest, weapons, critters, towns, exploration, work orders, the parts locker, workshop, offline, persistence.
- `src/game/family/` — the persistent layer: generations, Legacy Sparks, Scrapbook, postcards, milestones, visitors, coffee, family shelf.
- `src/content/` — all game data (27 biomes, 15 critters, 22 landmarks, 41 nodes, 79 modules, 9 locomotion types, 6 frames, procedural settlement residents). See `src/content/MODDING.md`.
- `src/components/` — React UI: HUD, workshop and cutaway workbench, town/journal, family, settings, command palette, title/offline screens.
- `docs/architecture.md` — code map, runtime lifecycle and invariants.

The house has a counted locker for finished parts and a rear alcove; the workshop catalogue searches and fits by site. Towns start with varied prosperity, celebrate a first visit, and let reputation travel along the roads. The journal filters, sorts and groups a long road, and `K` searches towns, parts, resources and panels from anywhere.

## Save notes

The user-facing name is **Wanderhome**, but the localStorage keys and exported save format still say `wanderhaus`:

- `wanderhaus-save-v1`
- `wanderhaus-meta-v1`
- export bundle `format: "wanderhaus"`

The run format is at version 16. v16 adds the persisted explored map that charts the minimap (one packed integer key per revealed 4-tile cell; see [`docs/saves.md`](docs/saves.md)). The keys and export format stay stable so the current save and export files keep working. Old run-save versions are not a compatibility target — pre-v16 (v15 and older) saves are backed up and replaced with a fresh starter; see [`docs/saves.md`](docs/saves.md).

## Tests

```bash
# static syntax/import/asset checks, no browser
node ../webgame-tools/bin/webgame-harness.mjs check

# title → start → canvas smoke test
node ../webgame-tools/bin/webgame-harness.mjs smoke

# waits for the first-postcard milestone toast
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/firsts.mjs

# M2 one-hand Workshop acceptance (place/move/undo, structure runs, free decor, catalogue)
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/m2-hand.mjs

# M3 project/Build/Run acceptance (ghosts, offline build, Run, buy missing, expansion)
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/m3-project.mjs

# M3 human-review regression (hover stability, panel density, draw order, roof gating, edge clicks)
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/m3-review.mjs

# M3 second playtest fixes: charted minimap + right-click, edge parts, full-cargo trade recovery,
# project shopping, vehicle depth and UI icon tooltips
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/minimap-fog.mjs
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/edge-parts.mjs
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/trade-full.mjs
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/project-shopping.mjs
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/vehicle-depth.mjs
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/icon-tooltips.mjs
```

The browser harness uses system Firefox over WebDriver BiDi and writes artifacts to `.artifacts/webgame/`. Build first (`npm run build`); the harness serves `dist/`.

## Documentation

Detailed docs live in [`docs/`](docs/):

- [`docs/architecture.md`](docs/architecture.md) — code map, lifecycle, invariants
- [`docs/conventions.md`](docs/conventions.md) — style, patterns, adding features
- [`docs/testing.md`](docs/testing.md) — build, harness, scenario tests
- [`docs/saves.md`](docs/saves.md) — save format, version, offline time
- [`docs/gameplay.md`](docs/gameplay.md) — systems and design rules
- [`docs/home-rework/README.md`](docs/home-rework/README.md) — the home rework: G0 approved (2026-12-20), M0 scale foundation, M1 visual language/stage, M2 one-hand Workshop and M3 project/Build/Run implemented (2026-12-21), M4–M7 pending, and two M0–M3 review/playtest passes' findings fixed (first 2026-12-21, second 2026-12-22; re-review pending; [review guide](docs/home-rework/reviewing-the-slice.md))

Historical notes: [`docs/performance-ui-review.md`](docs/performance-ui-review.md) and [`docs/art-biomes-scale.md`](docs/art-biomes-scale.md).

Coding agents should start at [`AGENTS.md`](AGENTS.md).

## Design rules

- No hard fail state. The house can break down, lose cargo and limp home, but it always recovers.
- Every system must survive being ignored. Offline earnings, autopilot, visitors and milestones all resolve themselves.
- No daily streaks or FOMO. The morning coffee is a gift, not a chore.
- The idle game and the immersive game are separate. This is the one you leave running; *The Last Messenger* is the one you sit down for.
