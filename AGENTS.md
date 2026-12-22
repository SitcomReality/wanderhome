# Wanderhome — Agent Guide

Wanderhome is a cozy idle browser game: a tiny house on wheels drives itself around a
procedurally generated world, harvests, trades, fights the odd critter, and starts a new
generation when retired. React 19 + TypeScript + Vite, Canvas 2D, and no game assets — all
art is drawn in code.

This file is the entry point. Keep it short; details live in [`docs/`](docs/). Read the
smallest doc that covers the task, and update the docs when behavior, commands, invariants or
direction change. The repo is the durable memory; a conversation is not.

## At a glance

- `src/game/` — simulation: `engine.ts` owns `Game`; behaviour in `sim/`, drawing in
  `render/` and `art/`, worldgen in `world/`, persistent meta in `family/`.
- `src/content/` — all game data as typed lists; add content here, not in the engine.
- `src/components/` — React UI. `src/app/` — boot, game loop, session keeper, hotkeys.
- `test/` — browser scenarios. `docs/` — current behavior, conventions, testing, saves,
  gameplay, and the Home Rework plan/history.
- The active **Home Rework** is M0–M3 built and M4–M7 pending; re-review of the M0–M3
  slice is the next gate. Status and plan: [roadmap](docs/home-rework/roadmap.md); what
  already landed: [history](docs/home-rework/history.md).
- **Labels:** `M0–M7` are Home Rework milestones ([roadmap](docs/home-rework/roadmap.md));
  `G0` is the human scale-lineup gate; `D1–D16` are decisions
  ([decisions.md](docs/home-rework/decisions.md)); `R` is not currently used. Pre-rework
  workstreams (lighting, shadows, physical vehicle, residents, machine networks,
  fabrication/dressing) are named by feature, not by M-number. Old `M0–M6` labels in commits
  or capture filenames are historical.
- **Directions change; the repo is the memory.** If the user changes course, record the new
  direction in the canonical doc, update the tracker, and move the old story to history.
  Don't leave two live plans or reuse a retired label. If current direction is unclear, stop
  and ask; don't infer it from old commits or chat memory. Full protocol:
  [conventions § Plans, labels and changes of direction](docs/conventions.md#plans-labels-and-changes-of-direction).

## Commands

```bash
npm install
npm run dev              # Vite dev server
npm run build            # self-contained dist/index.html
npx tsc --noEmit         # type gate (there is no npm script)

# Browser harness; these commands assume ../webgame-tools beside this repo.
node ../webgame-tools/bin/webgame-harness.mjs check
node ../webgame-tools/bin/webgame-harness.mjs smoke   # build first
node ../webgame-tools/bin/webgame-harness.mjs run --scenario test/firsts.mjs
```

## Read the right doc

| Need | Document |
| --- | --- |
| Where a file lives, deliberate structural exceptions | [docs/file-map.md](docs/file-map.md) |
| Labels/IDs, plans, recording a change of direction | [docs/conventions.md](docs/conventions.md#plans-labels-and-changes-of-direction) |
| Runtime lifecycle, invariants, where to add a feature | [docs/architecture.md](docs/architecture.md) |
| Style, simulation/UI/content patterns | [docs/conventions.md](docs/conventions.md) |
| Commands, smoke test, manual checks | [docs/testing.md](docs/testing.md) |
| Scenario catalog, debug probes, stable selectors | [docs/test-scenarios.md](docs/test-scenarios.md) |
| Save shape, version, offline time | [docs/saves.md](docs/saves.md) |
| Game systems and design rules | [docs/gameplay.md](docs/gameplay.md) |
| Adding or editing game content | [src/content/MODDING.md](src/content/MODDING.md) |
| Home Rework decisions / scope and gate | [docs/home-rework/README.md](docs/home-rework/README.md) |
| Home Rework plan and tracker | [docs/home-rework/roadmap.md](docs/home-rework/roadmap.md) |
| Reviewing the M0–M3 vertical slice | [docs/home-rework/reviewing-the-slice.md](docs/home-rework/reviewing-the-slice.md) |
| What landed in M0–M3 and why | [docs/home-rework/history.md](docs/home-rework/history.md) |

## Non-negotiables

- **Current saves round-trip; old versions do not have to.** Keep the `wanderhaus-*`
  localStorage keys and the `format: "wanderhaus"` export format. The run format is version
  16 (the explored map for the minimap fog). Old save versions are not a compatibility
  target; do not spend complexity on migrations solely to keep them loading. See
  [docs/saves.md](docs/saves.md).
- **The build stays self-contained.** `dist/index.html` must not load anything over the
  network: no CDNs, external fonts, images or runtime assets. Avoid new dependencies.
- **Idle-safe by design.** Every system must resolve while the player is away. No hard fail
  state, no daily streaks, no FOMO. Autopilot, offline credit, visitors and milestones all
  finish on their own.
- **One offline path.** Away time is credited only through
  `game/sim/offline.ts → applyOfflineProgress`, guarded by `game.offlineClock`.
- **The preview has no side effects.** Family events only run after `game.beginPlay()`
  (`game.legacyOn`); the title-screen world is a preview. Ghosts and Run must also stay
  inert.
- **One-shot guards stay.** A run folds into lifetime totals once (`game.folded`);
  retirement happens once (`game.retired`).
- **The Home Rework's decisions win.** Before changing scale, vehicle, Workshop or
  interface behavior, read [decisions.md](docs/home-rework/decisions.md); if two docs
  disagree, it wins.
- **Generated files are not source.** Don't hand-edit `dist/` or `.artifacts/`.

## Before you finish

1. `npx tsc --noEmit` and `npm run build` pass.
2. For gameplay or UI changes, build and run the harness `smoke` (or `run` with a scenario).
3. For save changes, verify the current save round-trips. Old versions need not load; content
   ids are not a cross-version contract.
4. Update the relevant doc when you change behavior, commands or invariants — architecture,
   gameplay, testing/scenarios, saves, conventions, or the Home Rework docs.
5. If direction changed, record it (new/superseded decision, tracker, history) instead of
   leaving the old plan in place.
