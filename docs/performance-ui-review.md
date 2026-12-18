# Wanderhome: Panel FPS drop — diagnosis & UI redesign notes

> **Status note.** This is a historical diagnosis and record of the performance fixes. The
> overload follow-ups it listed were implemented in the home update (workshop search/views,
> journal filters/grouping, best-known chips, pin/hide, remembered panels, command palette);
> it is not a current backlog.

## Symptom

With a panel open (Workshop / Garage, Town panel / Journal, Memories, etc.) the game's frame rate drops and the UI feels sluggish. It gets worse the longer the save: after exploring a lot, the journal lists ~200 settlements and the workshop lists 75 known blueprints.

## Root causes found

All of these are in the React UI layer, not the simulation. `Game.update()` / `Game.render()` run every frame regardless of panels; the cost appears when React re-renders an open overlay.

### 1. Workshop workbench re-rendered on every mouse move (main "unresponsive" feel)

`Workbench.onMouseMove` called `setHover(cellAt(e))` on **every mouse move**. Because `hover` is React state, every move re-rendered the entire `Workshop`:
- `PartsTab` (all known blueprints, each with a `PartIcon` canvas),
- `Inspector`, `SpecSheet`,
- and the `preview` useMemo, which runs `computeStats()` (a full grid stats pass) on every hover change.

Mouse move events fire at ~60–120 Hz, so the UI thread was doing a full React + stats pass per move. This is the dominant cause of "UI feels very unresponsive" while building.

**Fix:** Hover is now tracked in a `ref` that the existing workbench canvas loop reads every frame (smooth drawing/ghost/synergy highlights). `setHover` is flushed at most once per `requestAnimationFrame`, and only to keep the preview stats / inspector / spec sheet in sync. The canvas no longer triggers React at mouse frequency.

### 2. Workshop canvas backing size reset every frame (fractional DPR)

`Workbench.tsx` compared integer canvas backing dimensions against **unrounded** `W * dpr` / `H * dpr`. At 1.25× DPR, `601 × 1.25 = 751.25` → canvas stores `751`, so the comparison fails on the next frame and the context is reset again — every frame, pointer completely still.

**Fix:** Round the target backing dimensions with `Math.floor()` before comparing and assigning. Dimensions now only change on resize/DPR change.

### 3. Town journal rendered every settlement on every tick (long-save slowdown)

The journal sorted **all** towns by distance inline (`known.sort(...)`), calling `Math.hypot` twice per comparison, then created a table cell and a stock-icon canvas for every row. With 200 towns × 26 resources that's 5,200 price cells plus ~800 icon canvases per render, re-run on every 200 ms session tick even when parked.

**Fix:**
- Best-known seller per resource is now computed once in a single pass (`bestByRes` map) — O(towns × resources) instead of O(towns² × resources). Removed the per-cell `game.bestKnown(r)` call.
- Towns are sorted once per tick (distance computed once per town) and only the current page of 40 rows is rendered. Pagination controls let the player page through the rest. Global best-price highlighting still compares every town via `bestByRes`, not just the displayed page.
- `game.known.includes(id)` replaced with a `knownSet` Set lookup for stock icon opacity.

### 4. Per-part grid rescans in the Workshop Parts tab

`PartsTab` ran `game.grid.filter(...)` once per known part row to count installed copies — O(parts × grid) per render.

**Fix:** One grid pass builds a `counts` map; each row reads `counts[id]`.

### 5. `PinCard.whereSold()` rescanned all towns per pin

`PinCard` calls `game.whereSold(id)` (a full town scan) on every render, once per pinned blueprint shown in the HUD and Workshop.

**Fix:** Cached with `useMemo` keyed on the known set + town roster.

### 6. `LeadsTab` rebuilt the "seen in workshops" map every render

Rebuilt from all towns on every render, with `game.known.includes(id)` (O(known)) per stock item.

**Fix:** `useMemo` keyed on known/towns, plus a `Set` for known lookups.

### 7. Full-screen backdrop blur composited over the live world every frame

The shared `Modal` overlay and the `Workshop` overlay both used `backdrop-blur-[2px]` over a full-screen dark background. With the world canvas animating behind the panel, the browser re-blurs the entire viewport on every frame — a steady compositor cost present with *any* panel open.

**Fix:** Removed `backdrop-blur-[2px]` from both full-screen overlays (`ui.tsx` `Modal` and `Workshop.tsx`). The `bg-black/50` / `bg-black/60` fill still provides visual separation without the per-frame blur.

### 8. Unstable `close` callback in `App`

`close = () => setModal(null)` was recreated every render, so memoized children could not bail out on parent re-renders. Made it a stable `useCallback`.

### 9. `tick` prop removed from panels that don't use it

`Stores`, `Workshop`, and `TownPanel` received a `tick` prop they didn't read (`void tick`), causing them to re-render on every 200 ms session tick for no reason. Removed from those three; kept on `HUD`, `VisitorCard`, `Toasts`, `Memories`, `FamilyPanel` which actually use it.

## Memoization note

The `Workshop` component is now wrapped in `React.memo`. This is safe because:
- The workbench hover no longer triggers React re-renders at mouse frequency (hover lives in a ref).
- All mutations that change what the workshop shows call `refresh()` (a stable `useCallback` that forces a local re-render).
- The `preview` useMemo depends on explicit values (`hover`, `sel`, `pick`, grid join, etc.) not on `game` identity.

## What I deliberately did NOT do

I did **not** add search/filter/virtualization/journal grouping — those are larger design changes listed in the "Suggested UI overhaul" section below. The pagination fix bounds per-render cost without changing the underlying data model.

## Verification

- `npx tsc --noEmit` — pass
- `npm run build` — pass (self-contained `dist/index.html`, ~664 kB)
- `webgame-harness smoke` — 9/9 checks passed (Firefox, no console errors, no external requests)
- `webgame-harness run --scenario test/firsts.mjs` — 6/6 passed

## Suggested UI overhaul for long/infinite saves

The fixes above address the *speed* problem. The remaining *overload* problem — 200 towns,
75 blueprints and endless scrolling — was a design issue. Those follow-ups have since landed:
the Workshop catalogue has My locker / Buildable / All designs views, search, category chips,
recently built/used parts and site-aware ordering; the journal has filters, sorting, region
grouping, pin/hide towns, remembered panel state and best-known sell/buy chips precomputed in
the simulation; and `K` opens a command palette for towns, parts, resources and panels. This
document remains the diagnosis and record of the performance fixes, not a backlog.
