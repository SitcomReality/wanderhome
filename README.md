# Wanderhome

A cozy idle game about a tiny home on wheels. It drives itself, harvests, trades, fights the occasional critter, and keeps rolling while you live your life. You can nudge it, rebuild it, repaint it, retire it, and start the next generation of the family.

This is the canonical build. The earlier `wanderhaus` monolith and the alternate LMArena
`wanderhome` branch are archived in sibling directories outside this repo
(`_archive/idle-lineage/`) and should not be resumed; the decision record is in
`_game-audit/IDLE-CONSOLIDATION.md` beside it.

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
- `docs/architecture.md` — runtime lifecycle, invariants and feature entry points;
  `docs/file-map.md` — the annotated source tree.

The house has a counted locker for finished parts and a rear alcove; the workshop catalogue searches and fits by site. Towns start with varied prosperity, celebrate a first visit, and let reputation travel along the roads. The journal filters, sorts and groups a long road, and `K` searches towns, parts, resources and panels from anywhere.

## Save notes

The user-facing name is **Wanderhome**, but the localStorage keys and exported save format still say `wanderhaus`:

- `wanderhaus-save-v1`
- `wanderhaus-meta-v1`
- export bundle `format: "wanderhaus"`

The run format is at version 16. v16 adds the persisted explored map that charts the minimap (one packed integer key per revealed 4-tile cell; see [`docs/saves.md`](docs/saves.md)). The keys and export format stay stable so the current save and export files keep working. Old run-save versions are not a compatibility target — pre-v16 (v15 and older) saves are backed up and replaced with a fresh starter; see [`docs/saves.md`](docs/saves.md).

## Tests

```bash
npx tsc --noEmit
npm run build

# Browser harness; assumes ../webgame-tools beside this repo.
node ../webgame-tools/bin/webgame-harness.mjs check
node ../webgame-tools/bin/webgame-harness.mjs smoke
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/m3-project.mjs
```

The browser harness uses system Firefox over WebDriver BiDi and writes artifacts to
`.artifacts/webgame/`. Build first (`npm run build`); the harness serves `dist/`. See
[`docs/testing.md`](docs/testing.md) for the verification workflow and
[`docs/test-scenarios.md`](docs/test-scenarios.md) for all 34 scenarios and debug probes.

## Documentation

Detailed docs live in [`docs/`](docs/):

- [`docs/architecture.md`](docs/architecture.md) — lifecycle, invariants and feature entry points
- [`docs/file-map.md`](docs/file-map.md) — annotated source tree and structural exceptions
- [`docs/conventions.md`](docs/conventions.md) — style, patterns, adding features
- [`docs/testing.md`](docs/testing.md) and [`docs/test-scenarios.md`](docs/test-scenarios.md) — verification workflow, all 34 scenarios, debug probes
- [`docs/saves.md`](docs/saves.md) — save format, version, offline time
- [`docs/gameplay.md`](docs/gameplay.md) — systems and design rules
- [`docs/home-rework/README.md`](docs/home-rework/README.md) — current scope, read order and gate; [roadmap](docs/home-rework/roadmap.md) for status/plan; [history](docs/home-rework/history.md) for what landed in M0–M3 and the review passes

Historical notes: [`docs/performance-ui-review.md`](docs/performance-ui-review.md) and
[`docs/art-biomes-scale.md`](docs/art-biomes-scale.md).

Coding agents should start at [`AGENTS.md`](AGENTS.md).

## Design rules

- No hard fail state. The house can break down, lose cargo and limp home, but it always recovers.
- Every system must survive being ignored. Offline earnings, autopilot, visitors and milestones all resolve themselves.
- No daily streaks or FOMO. The morning coffee is a gift, not a chore.
- The idle game and the immersive game are separate. This is the one you leave running; *The Last Messenger* is the one you sit down for.
