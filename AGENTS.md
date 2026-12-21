# Wanderhome — Agent Guide

Wanderhome is a cozy idle browser game: a tiny house on wheels drives itself around a
procedurally generated world, harvests, trades, fights the odd critter, and starts a new
generation when retired. React 19 + TypeScript + Vite, Canvas 2D, and no game assets — all
art is drawn in code.

This file is the entry point. Keep it short; details live in [`docs/`](docs/).

## At a glance

- `src/game/` — simulation: `engine.ts` owns `Game`; behaviour in `sim/`, drawing in
  `render/` and `art/`, worldgen in `world/`, persistent meta in `family/`.
- `src/content/` — all game data as typed lists; add content here, not in the engine.
- `src/components/` — React UI (`common/ui-kit.tsx` + `icons.tsx` + `resourceIcons.tsx` are
  the M1 paper/ink language; legacy `ui.tsx` still serves M7 screens). `src/app/` — boot,
  game loop, session keeper, hotkeys. The Workshop runs on one explicit hand/selection/
  overlay state with session undo (`components/workshop/types.ts`, `useDesignHistory.ts`,
  backed by `sim/vehicle/design.ts`).
- `docs/` — architecture, conventions, testing, saves, gameplay, and the home rework
  (G0 approved; M0 scale foundation, M1 visual language/stage, M2 one-hand Workshop and M3
  project/Build/Run implemented; M4–M7 pending; both M0–M3 review/playtest passes' findings
  are fixed — first pass 2026-12-21, second pass 2026-12-22 — and re-review is the next
  gate; M3 evidence `test/m3-project.mjs`, the first review regression `test/m3-review.mjs`,
  and the second-pass scenarios `test/vehicle-depth.mjs`, `test/edge-parts.mjs`,
  `test/minimap-fog.mjs`, `test/trade-full.mjs`, `test/project-shopping.mjs` and
  `test/icon-tooltips.mjs`).

## Commands

```bash
npm install
npm run dev              # Vite dev server
npm run build            # self-contained dist/index.html
npx tsc --noEmit         # type gate (there is no npm script)

node ../webgame-tools/bin/webgame-harness.mjs check
node ../webgame-tools/bin/webgame-harness.mjs smoke   # build first
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/firsts.mjs
```

## Read the right doc

| Topic | Document |
| --- | --- |
| Codebase map, runtime lifecycle, invariants | [docs/architecture.md](docs/architecture.md) |
| Code style, patterns, adding features | [docs/conventions.md](docs/conventions.md) |
| Type-check, build, browser smoke tests | [docs/testing.md](docs/testing.md) |
| Save shape, version, offline time | [docs/saves.md](docs/saves.md) |
| Game systems and design rules | [docs/gameplay.md](docs/gameplay.md) |
| Home rework status (G0 approved; M0–M3 implemented; M4–M7 pending; both review passes' findings fixed, re-review pending) | [docs/home-rework/README.md](docs/home-rework/README.md) |
| Reviewing the M0–M3 vertical slice (walkthrough and gate) | [docs/home-rework/reviewing-the-slice.md](docs/home-rework/reviewing-the-slice.md) |
| Adding or editing game content | [src/content/MODDING.md](src/content/MODDING.md) |

## Non-negotiables

- **Current saves round-trip; old versions do not have to.** Keep the `wanderhaus-*`
  localStorage keys and the `format: "wanderhaus"` export format so the current save and
  export files keep working. The run format is version 16 (v16 adds the explored map for
  the minimap fog). Old save versions are not a compatibility target: do not spend
  complexity on migrations solely to keep them loading. See [docs/saves.md](docs/saves.md).
- **The build stays self-contained.** `dist/index.html` must not load anything over the
  network: no CDNs, external fonts, images, or runtime assets. Avoid new dependencies.
- **Idle-safe by design.** Every system must resolve while the player is away. No hard fail
  state, no daily streaks, no FOMO. Autopilot, offline credit, visitors, and milestones all
  finish on their own.
- **One offline path.** Away time is credited only through
  `game/sim/offline.ts → applyOfflineProgress`, guarded by `game.offlineClock`.
- **The preview has no side effects.** Family events (discoveries, postcards, milestones,
  visitors) only run after `game.beginPlay()` (`game.legacyOn`). The title-screen world is a
  preview.
- **One-shot guards stay.** A run folds into lifetime totals once (`game.folded`);
  retirement happens once (`game.retired`).
- **Generated files are not source.** Don't hand-edit `dist/` or `.artifacts/`.

## Before you finish

1. `npx tsc --noEmit` and `npm run build` pass.
2. For gameplay or UI changes, build and run the harness `smoke` (or `run` with a scenario).
3. For save changes, verify the current save round-trips. Old versions need not load; content ids are not a cross-version contract.
4. Update the relevant doc when you change behaviour, commands, or invariants.
