# Conventions

Follow the surrounding code. There is no ESLint or Prettier config; `npx tsc --noEmit` is the
hard gate, and the codebase is deliberately compact.

## Language and style

- TypeScript strict, with `noUnusedLocals` and `noUnusedParameters`. `any` is reserved for
  save blobs, migrations, and narrow DOM edges.
- Most code uses single quotes, semicolons, two-space indent, and trailing commas in
  multiline lists. Match the file you are editing rather than reformatting it.
- Keep functions small and files focused. Dense one-liners are normal in `sim/` and UI code.
- Comments explain *why* (compatibility, invariants, a non-obvious tradeoff), not *what*.
  Files usually start with a one-line `//` summary; sections use `// ---- name ----`.
- Name for behaviour (`updateHarvest`, `applyOfflineProgress`), not generic roles.
- Use `import type` for type-only imports. Barrels (`index.ts`) are the public surface.
- Relative imports are the convention (`../../content/index`). The `@/` alias exists in
  `tsconfig.json`/`vite.config.ts` but is unused; don't introduce a second style.

## Plans, labels and changes of direction

The human can change their mind; that is normal. The repo — not the chat — is the durable
record. Keep plans and labels honest so a later session can tell what is current.

### Labels

- `M0–M7` — Home Rework milestones. Definitions, gate and status:
  [home-rework/roadmap.md](home-rework/roadmap.md).
- `G0` — a human gate (approval before proceeding), not a goal.
- `D1–D16` — Home Rework decisions; [home-rework/decisions.md](home-rework/decisions.md)
  wins if docs disagree.
- Pre-rework workstreams are named by feature (lighting, shadows, physical vehicle,
  residents, machine networks, fabrication/dressing), never by milestone number. Old `M0–M6`
  labels in commits, capture filenames or historical notes are not Home Rework milestones;
  the mapping is in [home-rework/history.md](home-rework/history.md#superseded-concepts).
- Introduce a prefix only with a one-line legend. Don't reuse a retired prefix for a new
  plan; if two plans coexist, namespace them (`HR-M4` vs `NET-M5`) or use names.
- In code, tests and comments, prefer feature names. Use a milestone ID only when
  traceability helps, and say which milestone system it belongs to.

### When direction changes

1. **Notice the change.** If the request conflicts with a current decision or doc, say so
   before implementing; don't silently choose one.
2. **Record it.** Add or supersede a decision in the canonical record (a new `D#` in
   [home-rework/decisions.md](home-rework/decisions.md) for rework decisions; for other
   work, update the owning doc) with the date, the new direction and what it replaces.
3. **Update the active plan.** Update the tracker/README/roadmap so scope and status agree.
   Dated status beats timeless prose; don't leave stale "current" claims. Keep one live plan
   per topic.
4. **Move the old story.** Move superseded narrative, labels and plans to history; never
   silently rewrite history or renumber IDs. Mark old IDs superseded.
5. **Change code, tests and docs together.** Run verification. If the direction changed but
   the code has not, mark that gap explicitly rather than implying it is done.
6. **Stop when ambiguous.** If two docs disagree or you can't tell what is current, ask and
   record the open question in the owning doc. Do not infer direction from old commits, old
   tests or chat memory.

## Simulation patterns

- `Game` is a mutable state bag. Systems are `export function updateX(g: Game, dt: number)`
  functions that mutate it. Return values are for UI or callers, not for rebuilding state.
- Add public entry points to `Game` as thin delegators, grouped by module, so UI and other
  systems share one stable surface:

  ```ts
  // ---- sim/towns ----
  sell(t: Town, r: Res, n: number) { return Towns.sell(this, t, r, n); }
  ```

- Per-game transient state that must not be saved belongs in a module-level `WeakMap`, as in
  `family/familyTick.ts` (`TR` / `tr(g)`). Never add it to the save by accident.
- Times are simulation seconds (`g.time`), except offline/save logic, which uses wall-clock
  milliseconds. Don't mix them.
- Give feedback through `g.addLog`, `g.popup`, `g.part`, `g.burst`, and `sfx`, not
  `console.log` (the content registry is the exception: it warns about bad data).
- Guard one-shot effects with explicit flags (`folded`, `retired`, `offlineSeen`) and keep
  the guards visible at the call site.
- Reuse the existing math/format helpers (`core/math.ts`, `core/format.ts`) instead of
  re-deriving angles or number formatting.
- Avoid obvious per-frame garbage in hot loops. The codebase already caches chunks, reuses
  `nearNodes`, and caps particles; don't add unbounded arrays or canvases per tick.

## Content patterns

- Content is data, not code. Add to the typed list; the engine discovers it through the
  registry. See [src/content/MODDING.md](../src/content/MODDING.md).
- **Ids are the content API.** Saved grids, pins, known parts, locomotion/frame ids and
  module ids reference them in the current run save. Old save versions are not a
  compatibility target, so renaming or removing an id does not by itself require migration
  code; if you choose to keep a save across such a change, map that save's ids in
  `applySave()`.
- Every cross-reference must resolve. `content/registry.ts → validate()` prints console
  warnings for unknown resources, biomes, grounds, parts, and `where` targets. Fix warnings
  instead of ignoring them.
- Every module declares an explicit, object-derived `footprint` (`1×1` is explicit too —
  there is no silent default). The registry warns on missing or invalid footprints and on
  stations, perches and ports placed outside the footprint; fix the warning, not the check.
- Ports default to one logical port per footprint side (n/w → top-left, e → top-right,
  s → bottom-left); an explicit `cell` adds extra ports rather than multiplying per tile.
- Edge items (`EDGE_ITEMS`) are boundary content, not modules: walls/partitions/doorways/
  railings mount interior boundaries, doors/windows mount the hull rim, and door/window
  carry `weight`/`comfort` that `computeStats` adds when fitted.
- Balance through data fields (`cost`, `rate`, `power`, `weight`, `tags`), not one-off
  branches in the simulation. A new behaviour exposed by `ModuleDef` belongs in
  `vehicleStats.ts` or the relevant `sim/` system.
- Reuse art with `art: 'existing_part_id'` when a new part should look like an existing one.
  Otherwise add an entry in `game/art/parts/<category>.ts`.
- Content packs call `registerContent()` once, before any `Game` is created (see
  `MODDING.md`). Packs override by id.
- `src/content/family/flavor.ts` is writing, not filler: keep lines cozy, specific, and in
  the game's voice.

## React and UI

- Function components with named exports; `App` is the only default export.
- Props are explicit. Panels receive `game` and, when they need to repaint, `tick` (the
  200 ms signal from `useSessionKeeper`). Do not add a second animation loop for UI.
- Simulation is read during render and mutated in event handlers or effects. Don't call
  `game.save()`, grant rewards, or mutate `meta` during render.
- Tailwind v4 utility classes inline; merge conditional classes with `cn` from `utils/cn.ts`.
- **M1 visual language (paper Workshop + warm-ink world HUD).** Use the tokens in
  `src/index.css` (`--paper`, `--ink`, `--amber`, `--clay`, `--slate`, `--sage`, `--type-*`,
  `--space-*`, `--radius-*`, `--shadow-*`, `--dur-*`) and the semantic surfaces
  `.surface-paper` / `.surface-ink`. Build controls from `components/common/ui-kit.tsx`
  (Button, IconButton, Switch, Chip, Card, StatBar, ProgressBar, TextInput, KeyCap, ...),
  costs from `cost.tsx`'s `CostChip`, and icons from `icons.tsx` / `resourceIcons.tsx`.
  Do not hardcode navy/black/stone dashboard colours inside M1 surfaces, and do not add
  structural emoji to controls — use a drawn icon (a control may keep a word label). Keep
  one amber primary per context; use clay/slate/sage only as meanings. Legacy
  `components/common/ui.tsx` (Btn/Chip/CostView/Bar/Modal/PartIcon) is still valid for the
  town/family/stores/settings screens until M7, and `PartIcon` may be used for canvas part
  thumbnails anywhere. `PartInfo.tsx` is already on the new Chip/Icon vocabulary.
- The UI is still direct: React reads simulation during render and mutates it only in event
  handlers/effects. **M2 Workshop conventions:** there are no authoring modes — the shell owns
  one explicit `WorkshopState` (hand, selection, roof view, overlay, project) and panels act
  only through the `WorkshopController`; every design edit commits through
  `sim/vehicle/design.ts` actions into `useDesignHistory` (session-only undo; failed commits
  restore the before-state and push nothing). Since M3 snapshots carry the project's ghost
  items while preserving armed/paused; Build, Cancel and each crew build clear the history,
  so completed construction is never rolled back. Keep the stable hooks
  (`data-workshop-root`, `data-workshop-close`, `data-workshop-stage`, `data-status-line`,
  `data-shelf`, `data-hand`, `data-selection`, `data-overlay`, `data-roof`, `data-home`,
  `data-project-*`, `data-add-project`/`data-remove-project`, `data-run*`, ...) when moving
  controls, and do not reintroduce `data-mode`, `data-tab`, `data-plan` or `data-craft`.
  Dressing placements are free tile-local `{ id, cell, x, y }` positions, not quarter-cell
  slots. M2's new chip/receipt motion respects `prefers-reduced-motion: reduce`
  (the CSS animations/transitions turn off; the canvas settle/refuse rings stay brief).
- **M3 project conventions:** `game.project` is the single build list (`project.ts`); ghost
  edits go through design actions, Build/arms and crew builds go through `project.ts` and the
  real Workshop primitives, and the shared `ProjectCard` is used in Workshop, Supplies and the
  HUD (do not fork the data). `plan.ts` is only the active-gated gathering/protection view;
  Run (`run.ts`) must stay a silent-clone diagnostic that never mutates the real game.
- **Icon tooltips (M3).** Icons that carry meaning expose a native tooltip: `Icon` renders
  an SVG `<title>` from `title`/`tooltip` (the tooltip defaults to `title`), `ResourceIcon`
  and `CoinIcon` always carry one while keeping the resource/coin name as their accessible
  name, and informational rows (project progress and cost chips, work orders, network chips,
  Run rows) put the row's have/need/price meaning on both the row and its icon. Any
  icon-only control gets an accessible name/tooltip; leave purely decorative glyphs
  `aria-hidden` with no duplicate `<title>`. `test/icon-tooltips.mjs` audits this.
- **Wording lives in the sim, once.** Hold/trade blockers (`plan.ts` `holdInfo`/`holdBlock`/
  `HOLD_PHRASE`/`HOLD_HINT`), buy refusals (`workOrder.ts` `projectBuyRefusal`/
  `EARLIER_PROJECT_ITEMS`) and site-shape refusals (`layout.ts` `siteShapeRefusal`) are
  shared so the HUD, cards and sim never disagree; read them rather than re-typing copy.
  World depth is likewise a render rule, not a per-entity tweak: the house draws after the
  world-body pass and only the outside player sorts against it (`worldRender.ts`).
- Canvas components scale by `devicePixelRatio` (capped at 2), size the backing store, and
  cancel any `requestAnimationFrame` in the effect cleanup.
- Keep the game playable with the UI hidden (`H`) and at narrow widths; avoid fixed pixel
  widths that only work at 1280×720.

## Persistence

- Mutate the `meta` singleton, then call `saveMeta()`. The run is saved by `game.save()`.
- Every new `Meta` field needs a default in `freshMeta()` and handling in `normalizeMeta()`.
- Every new saved run field needs a safe default in `applySave()`, a write in
  `sim/persistence.ts`, and a bump of `SAVE_VERSION` (both `saveTransfer.ts` and `v` in
  `save()`). A version bump discards older saves by design: `migrateRunSave()` returns null
  for `v < SAVE_VERSION`, boot backs the raw save up, and a fresh starter begins. Add a
  `migrateRunSave()` step only when a cheap field-default is genuinely worthwhile, never
  solely to keep old saves loading. See [saves.md](saves.md).
- Never silently discard unreadable data: back it up first, following the existing backup
  keys.

## Dependencies and assets

- Runtime dependencies are intentionally minimal (`react`, `react-dom`, `clsx`,
  `tailwind-merge`). Don't add a library for something a small local helper can do.
- No CDN scripts, external fonts, image files, audio files, or fetch calls. The production
  build is one HTML file and must stay that way; the browser harness treats external
  requests as failures.
- Prefer procedural canvas art and WebAudio blips over bundled assets.

## Performance

- Keep the 60 fps frame budget in mind: chunk rendering and the render pipeline are the hot
  paths, and `update()` runs every frame.
- React repaints at 5 Hz by design. Expensive derived values can be computed in the render
  pass, but don't make them worse than linear in content size.
- The single-file bundle is already large; check `npm run build` output and avoid pulling in
  large modules casually.
