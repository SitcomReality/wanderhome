# Saves, the run format, and offline time

Wanderhome has two localStorage records and one export format. The keys and export format
stay stable so the **current** save and export files keep working. Old run-save versions are
not a compatibility target: prefer clean current-state code over migrations that only keep
older versions loading.

## Keys (stable)

| Key | Contents | Defined in |
| --- | --- | --- |
| `wanderhaus-save-v1` | the current run | `game/core/constants.ts` (`SAVE_KEY`) |
| `wanderhaus-meta-v1` | the family, across runs | `game/family/meta.ts` (`META_KEY`) |

The user-facing name is Wanderhome; the `wanderhaus` namespace is kept. Export bundles use
`format: "wanderhaus"`.

Backup keys are written before destructive operations:

| Key | Written when |
| --- | --- |
| `wanderhaus-save-unreadable-backup` | the run save exists but cannot be loaded at boot (unreadable JSON or a pre-v16 version) |
| `wanderhaus-meta-v1-backup` | the meta record cannot be parsed |
| `wanderhaus-backup-before-import` | before a save import overwrites data |
| `wanderhaus-backup-before-reset` | before **Reset save** erases both records |

Follow this pattern for any new destructive action: copy the old value first, never silently
discard player data.

## Run save (version 16)

M0 introduced v13, M1 made no save-shape change, **M2 moved the format to v14** (the
free-position dressing layer, `{ id, cell, x, y }` instead of quarter-cell slots), **M3
moved it to v15** (the old single `goal` is replaced by the ordered build `project`:
`{ items, armed, paused }`, with module items carrying `site`/`rot`), and **the second M3
playtest pass moved it to v16**: the save now carries the `explored` map that charts the
minimap. The current v16 save round-trips the grid, edges, dressing, media buffers, the
project, the explored map and provenance; do not add fields or migrations for presentation
state (undo history, hand, selection, overlay medium, workbench view, Run state, buildFx
and projectBlocked are transient, as are the minimap bitmap, its centre/repaint serial and
the exploration reveal throttle).

- Written by `game/sim/persistence.ts → save()` every 10 s, on tab hide/unload, and at key
  transitions (start, new game, retirement).
- **Pre-v16 saves (v15 and older) are not migrated.** `migrateRunSave()` returns `null` for
  any `v < 16`, so `bootGame()` falls through: it copies the raw save to
  `wanderhaus-save-unreadable-backup` and starts a fresh 6×4 starter home. `parseImport()`
  rejects pre-v16 bundles with a clear older-version message. Do not reinterpret old
  stride-7 grids, old dressing slots, old single-goal plans or pre-fog maps, and do not add
  old-version compatibility branches. The current v16 save round-trips fully.
- Shape: `v`, `gen`, `seedStr`, coins/resources/`keep`, `collectCap`, `project`, `seenRes`, grid
  dimensions and cells, `gridRot`, `edgeLayer`, `roofMode`, `gridFrom`, `mediaBuffers` (stored fuel/heat per anchor), `networkSeen` (completion-flourish signatures), `dressing` (stat-free free-position props), locomotion/frame and owned ones, `known`, `locker` and
  `lockerFrom`, `pins`, `rumors`, vehicle position/HP, settings, stats, towns, `townSat`,
  `townWealth`, `townMemory`, `residentBonds`, `townPins`, `townHidden`, `townRep`,
  `uiPrefs`, `journey`, rates, `time`, `lastSave`, `visited`, `explored`, buffs, run
  biomes/time, `residentMemory`, crew, passengers and any waiting visitor. Settlement state
  is carried in `townWealth` (0–100 per town), `townMemory`, `residentBonds`, `movers`,
  `moveOffer`, `departedByTown`, `movedIn` and `townRep`. `save()` is the authoritative
  list.
- `explored` (v16) is the minimap fog: an array of packed integer keys, one per revealed
  4-tile cell (64 world px, matching the minimap's 4 tiles per pixel). The set is revealed
  in a 28-tile disc around the house on a new game and again whenever the house has moved
  4 tiles; cells outside the 42-bit packed coordinate range are simply not recorded. It is
  capped at 32,000 cells and pruned back to the 28,000 nearest the house when it overflows,
  so the oldest trail edges fade first and the save stays bounded (~450 kB at the cap).
  Load is defensive (`parseExplored`): only integer keys inside the packed range are kept,
  duplicates collapse, an over-long list keeps its newest 32,000 entries, and any other
  shape yields an empty set. The constructor then reveals the starting disc only when the
  house cell and its eight neighbours are missing (`ensureLoaded`), so an absent or damaged
  map recovers; a valid loaded map is authoritative and is not re-revealed on reload. See
  `game/sim/explored.ts` and [gameplay.md](gameplay.md#the-map-you-have-charted); the
  round-trip, defensive load and 32k/28k cap are exercised by `test/minimap-fog.mjs`.
- `collectCap` is a per-resource upper collection limit (`-1` = no limit). `project` is the
  one build project: ordered items (module, frame, locomotion, expand, alcove), each a
  content-id reference (`kind` + `id`, with an optional module `site` and `rot`), plus
  `armed` and `paused`. Every item's cost is derived from content (growth costs are
  sequential), never stored. On load `validateProject()` drops unknown ids and malformed
  items, keeps blocked-but-valid ghost sites, and coerces armed/paused booleans.
  `locker` is a count of finished parts by
  module id; `gridFrom`/`lockerFrom` remember provenance; `townRep` is word-of-mouth
  reputation (0–100); `journey` is the ordered list of first-discovered settlements;
  `uiPrefs` stores remembered panel tabs, filters, sorts and pages.
- Transient state is deliberately not saved: parking (`parked`/`parkUntil`), town-watch
  cooldowns, resident positions, routines, cats, settling spoils, the best-known town intel
  cache, `recentParts`, the avatar's vignette pose, the first-visit `celebration` map, and
  the Workshop's interaction state (the undo/redo history, held hand, selection, overlay
  medium, roof view and hover/failure feedback — the design history exists only for the
  open Workshop session).
  Rosters and positions are rebuilt deterministically from the town seed and clock when a
  save loads. Memories, bonds, prosperity, reputation, shipped parts and accepted moving days
  are saved. Loading a save resumes normal autopilot.
- Loaded by `bootGame()` → `migrateRunSave()` → `new Game(seed, save)` → `applySave()`.
- `applySave()` filters unknown content ids, repairs the cockpit, fills missing resources,
  clamps invalid values, drops transient caches and recomputes derived stats. The grid is
  the padded `GRID_MAX_W × GRID_MAX_H` (14×10) array with stride `y * GRID_MAX_W + x`; a
  fresh run is 6×4 and grows inside the envelope. `gridRot` stores a quarter-turn per
  anchor. `edgeLayer` stores boundary edge items (`{ id, cell, side }`): interior boundaries
  keep the canonical west cell + `'e'` / north cell + `'s'` form, hull rims may use all four
  sides. `applySave()` validates edge sides and mount/boundary shape, `repairLayout()`
  prunes edges that are no longer on a valid boundary, and `ensureDoorEdge()` places a free
  door on a walkable hull rim if a degraded save lost its only door. Footprints and
  walkability are rebuilt from grid + gridRot, and overlapping/out-of-deck saved footprints
  are returned to the locker instead of crashing.
  `roofMode` is the panel preference (`auto`/`closed`/`cutaway`); the Workshop's
  player-facing roof buttons are Auto/Open/Closed, and **Open** stores the internal
  `cutaway` value (the mapping is kept for save compatibility). `mediaBuffers` stores
  network buffer contents by anchor cell index (`{ id, fuel?, heat? }`); the solver clamps
  each value to the current part's capacity after the layout is repaired. `networkSeen`
  remembers which connected networks already played their completion flourish. `dressing`
  (v14) is the independent free-position prop layer: each entry is
  `{ id, cell, x, y }`, where `x`/`y` are the offset from the tile centre in CELL units
  clamped to ±0.40. On load `normalizeDressing()` drops unknown ids and inactive tiles,
  clamps broken offsets back into the tile (repairs to the centre), and drops props that
  crowd an earlier one; width growth shifts the layer with the rest of the deck. Keep that
  defensive behaviour: a damaged current save should degrade, not crash.
- The driver/cat agent state (goals, paths, tool timers, cat position/mode), the fine
  navigation grid and its caches are transient and never saved. On load the driver is
  relocated to a standable spot and the cat (when `meta.cat` exists) picks a valid perch
  from the current layout, so old saves need no new occupancy fields.
- `game.save()` also calls `saveMeta()`.

### Changing the run format

1. Add the field with a safe default in `applySave()`.
2. Write it in `sim/persistence.ts → save()`.
3. Increment `SAVE_VERSION` in `game/saveTransfer.ts` and `v` in `save()`.
4. Decide what older versions do. Since v13 the answer is usually "nothing":
   `migrateRunSave()` returns `null` for `v < SAVE_VERSION` (v16 keeps that policy), so
   boot backs the old save up
   and starts fresh. Only add a `v < N` step when a cheap field-default is genuinely
   worthwhile; never add content-id remaps or compatibility branches solely for old saves.
5. Test the current save and an export/import round trip. v16's `explored` is the model for
   a compact saved field: `serializeExplored` on save, `parseExplored` in `applySave`, and a
   constructor fallback (`ensureLoaded`) when the saved field is absent or damaged.

The file is allowed to break old saves. If a content id is renamed or removed and you choose
to keep a current save, map that save's ids in `applySave()` as needed; there is no standing
old-version mapping contract. Save keys, the export format and the current save shape stay
stable.

## Family meta (`Meta`)

- `game/family/meta.ts` loads the record once into the exported `meta` singleton. Mutate it
  directly, then call `saveMeta()`.
- `normalizeMeta()` fills missing fields, clamps numbers, drops unknown perks and clamps
  book-reward ranks, and guarantees `generation >= 1`. It is the migration mechanism.
- `META_VERSION` is 1 and is stamped by `normalizeMeta()`; there is no separate step ladder
  for meta. Add new fields to both `freshMeta()` and `normalizeMeta()`.
- Family data survives retirement. `Game.wipe()` removes only the run; `wipeMeta()` is
  reserved for **Reset save**, which also requires typing the family name and writes a
  backup.
- Lifetime totals and past generations are written only through the retirement/fold rules
  below.

## Offline and away time

All credit goes through:

```js
game/sim/offline.ts → applyOfflineProgress(g, fromMs, opts)
```

Never add a second path.

- `g.offlineClock` is the wall-clock millisecond up to which time has been credited. It is
  claimed immediately when the function runs, so a second call for the same span credits 0.
- `lastSave` supplies `fromMs` when loading; `useSessionKeeper` supplies the hidden-at
  timestamp when the tab returns.
- The minimum is 30 s (60 s when loading a save). The span is capped by
  `offlineCapSec()` and multiplied by `offlineMult()` (comfort plus Legacy perks).
- Earnings use the sampled `g.rates`, capped by free cargo and the active project's
  collection room.
- After crediting, the one build step (`project.ts → updateProject`) runs for an armed,
  unpaused project: affordable items build in order with the same primitives as a live tick,
  and each becomes an away-report event ("crew built …"). It is the same build path, not a
  second offline calculation, and offlineClock keeps the span one-shot.
- It resnapshots the income sampler (`rateSnap`/`rateT`) so offline gains cannot compound
  into the next estimate.
- An unseen report is extended, not stacked, while `!g.offlineSeen`.
- `advanceWorld: true` (used on load) also moves `g.time` forward, by at most one in-game
  day (`DAY = 480` s).

## One-shot guards

| Flag | Guard |
| --- | --- |
| `game.folded` | `foldRunIntoLifetime` adds a run's stats exactly once |
| `game.retired` | `doRetire` can only run once per house |
| `game.played` | a preview world that was never played does not count |
| `game.offlineSeen` | a closed offline report is not reopened for the same span |
| `game.legacyOn` | family systems do not tick behind the title screen |

Project completion is one-shot by removal: a built item leaves `game.project.items` as part
of the same guarded build step, the project disarms once when the list empties, and Build,
Cancel, every crew build and every successful town purchase clear the session undo history.
Reload restores only the items
still waiting, so a completed project cannot be re-built or double-spent by undo/redo,
reload or a second offline call.

Don't add code that mutates lifetime totals, sparks, or generation outside these paths.

## Export / import

`game/saveTransfer.ts` handles both. An export bundle is
`{ format: "wanderhaus", version, exported, save, meta }`; exports are offered as base64 or
JSON. Import accepts base64, a bundle, or a bare run save, rejects newer versions and
pre-v16 bundles with an older-version message, applies `migrateRunSave()` (null for
`v < 16`) and `normalizeMeta()`, and backs up the current records first. After an
import the caller reloads the page.

## Compatibility checklist

- [ ] A current-version run save round-trips (locker, fitted parts, provenance, panels, towns,
      reputation and journey, the `explored` minimap map, plus `edgeLayer` with all four hull
      sides included).
- [ ] Export → import round-trips at the current version.
- [ ] No `wanderhaus-*` key or `format: "wanderhaus"` rename.
- [ ] Old run-save versions are not required to load: pre-v16 (v15 and older) saves are
      backed up to
      `wanderhaus-save-unreadable-backup` and replaced with a fresh starter; imports of them
      are rejected with a clear message. Keep any migration steps to cheap field defaults.
- [ ] Offline time is credited once, with a single report.
- [ ] Retirement counts lifetime totals once and preserves the family.
