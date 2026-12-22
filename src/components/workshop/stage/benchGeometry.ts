// Workshop stage geometry and hit-testing: benchScale/auto-fit, pointer targets, edge hit
// bands and project-ghost lookup. Shared by Workbench, the shell and the debug probes.
import { GRID_MAX_H, GRID_MAX_W } from '../../../content/index';
import type { EdgeSide } from '../../../content/types';
import type { Game } from '../../../game/engine';
import { CELL } from '../../../game/engine';
import { dressingHitIndex } from '../../../game/sim/vehicle/dressing';
import { cellX, cellY, fpOf } from '../../../game/sim/vehicle/layout';
import { MOD } from '../../../content/index';
import type { PointerTarget } from '../types';

/** Is this grid cell inside the current chassis? */
export const activeCell = (game: Game, idx: number) => idx % GRID_MAX_W < game.gridW && Math.floor(idx / GRID_MAX_W) < game.gridH;

/** World-px allowance for the roof overhang plus breathing room when fitting the home into
 *  the stage. Shared by benchScale and the debug workbench probes. */
export const BENCH_PAD = 11;

/** Extra world-px room the home needs while growth ghosts are planned, so the dashed
 *  ghost column/row stays inside the stage: rear alcove and expand 'w' add a column,
 *  expand 'h' adds a row. Only while the home can still grow that way. */
export function ghostAllowance(game: Game): { w: number; h: number } {
  let w = 0;
  let h = 0;
  for (const it of game.project.items) {
    if ((it.kind === 'alcove' || (it.kind === 'expand' && it.id === 'w')) && game.gridW < GRID_MAX_W) w = CELL;
    else if (it.kind === 'expand' && it.id === 'h' && game.gridH < GRID_MAX_H) h = CELL;
  }
  return { w, h };
}

/** Pixels per world unit for the workbench drawing at a given canvas size. The home is the
 *  hero: fit the hull plus roof overhang (and any planned growth ghost, when present)
 *  into the stage with a small margin. Auto-fits as the grid grows (6×4 → 14×10). */
export const benchScale = (game: Game, W: number, H: number) => {
  const extra = ghostAllowance(game);
  const worldW = game.gridW * CELL + extra.w + BENCH_PAD;
  const worldH = game.gridH * CELL + extra.h + BENCH_PAD;
  return Math.min(16, Math.max(0.5, Math.min((W - 40) / worldW, (H - 40) / worldH)));
};

/** How close (in world px) the pointer must sit to a cell boundary to target an edge item
 *  there — about a fifth of a tile, so the middle of a tile never picks an edge. */
export const EDGE_NEAR = 0.2 * CELL;

/** Outer hit band for a hull fitting: doors and windows are drawn on and past the hull
 *  rim (the door leaf and step reach ~3 world px outward), so their visible art must be
 *  clickable from just outside the deck. Half a tile covers that art without making the
 *  open ground around the home a target. */
export const EDGE_NEAR_OUT = 0.5 * CELL;

/** The nearest hull-rim boundary for a point outside the deck, with its distance. Each
 *  rim is projected and clamped to its segment, so a corner resolves to the closer side
 *  and cell; interior boundaries are never returned. */
function nearestRimBoundary(game: Game, lx: number, ly: number): { cell: number; side: EdgeSide; dist: number } {
  const hw = (game.gridW * CELL) / 2;
  const hh = (game.gridH * CELL) / 2;
  const rowAt = (y: number) => Math.max(0, Math.min(game.gridH - 1, Math.floor((y + hh) / CELL)));
  const colAt = (x: number) => Math.max(0, Math.min(game.gridW - 1, Math.floor((x + hw) / CELL)));
  const x = Math.max(-hw, Math.min(hw, lx));
  const y = Math.max(-hh, Math.min(hh, ly));
  const candidates: { cell: number; side: EdgeSide; dist: number }[] = [
    { cell: rowAt(y) * GRID_MAX_W, side: 'w', dist: Math.hypot(lx + hw, ly - y) },
    { cell: rowAt(y) * GRID_MAX_W + (game.gridW - 1), side: 'e', dist: Math.hypot(lx - hw, ly - y) },
    { cell: colAt(x), side: 'n', dist: Math.hypot(lx - x, ly + hh) },
    { cell: (game.gridH - 1) * GRID_MAX_W + colAt(x), side: 's', dist: Math.hypot(lx - x, ly - hh) },
  ];
  let best = candidates[0];
  for (const c of candidates) if (c.dist < best.dist) best = c;
  return best;
}

/**
 * The canonical boundary nearest a tile-local point (x/y in CELL units from the tile
 * centre): interior boundaries use the west cell + 'e' or north cell + 's'; hull rims use
 * their own side. Null only for out-of-range cells.
 */
export function canonicalBoundary(cell: number, x: number, y: number): { cell: number; side: EdgeSide } | null {
  const gx = cellX(cell), gy = cellY(cell);
  const dW = x + 0.5, dE = 0.5 - x, dN = y + 0.5, dS = 0.5 - y;
  const m = Math.min(dW, dE, dN, dS);
  if (m === dW) {
    if (gx > 0) return { cell: cell - 1, side: 'e' };
    return { cell, side: 'w' };
  }
  if (m === dE) return { cell, side: 'e' };
  if (m === dN) {
    if (gy > 0) return { cell: cell - GRID_MAX_W, side: 's' };
    return { cell, side: 'n' };
  }
  return { cell, side: 's' };
}

/**
 * The project ghost covering `cell`, if any: the last (topmost) module ghost whose
 * footprint contains it. Ghosts refuse other ghosts, so at most one footprint covers a
 * cell; a real part never shares a cell with a ghost. Null for growth ghosts (they have
 * no site) and when the pointer is off the deck.
 */
export function ghostAtCell(game: Game, cell: number): number | null {
  let hit: number | null = null;
  const items = game.project.items;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.kind !== 'module' || it.site === undefined) continue;
    const def = MOD[it.id];
    if (!def) continue;
    const fp = fpOf(def, it.rot ?? 0);
    const gx = cellX(it.site);
    const gy = cellY(it.site);
    const cx = cellX(cell);
    const cy = cellY(cell);
    if (cx >= gx && cx < gx + fp.w && cy >= gy && cy < gy + fp.h) hit = i;
  }
  return hit;
}

/**
 * Everything the hand can ask about one pointer position, in stage-local CSS pixels
 * (`px`/`py` relative to the stage's top-left; the Workbench subtracts the canvas rect).
 * `x`/`y` are tile-local offsets from the cell centre in CELL units; `lx`/`ly` are
 * vehicle-local world px. `px`/`py` are clamped back inside the stage so a reason chip
 * pinned to them always stays readable.
 */
export function pointerTarget(game: Game, W: number, H: number, px: number, py: number): PointerTarget {
  const insideStage = W > 0 && H > 0 && px >= 0 && py >= 0 && px <= W && py <= H;
  const S = benchScale(game, W, H);
  const lx = (px - W / 2) / S;
  const ly = (py - H / 2) / S;
  const gx = Math.floor(lx / CELL + game.gridW / 2);
  const gy = Math.floor(ly / CELL + game.gridH / 2);
  const inGrid = gx >= 0 && gy >= 0 && gx < game.gridW && gy < game.gridH;
  const cell = inGrid ? gy * GRID_MAX_W + gx : null;
  let x = 0;
  let y = 0;
  let edge: PointerTarget['edge'] = null;
  let edgeNear = false;
  let prop: number | null = null;
  let ghost: number | null = null;
  if (cell !== null) {
    const p = game.cellLocal(cell);
    x = (lx - p.x) / CELL;
    y = (ly - p.y) / CELL;
    const dMin = Math.min(x + 0.5, 0.5 - x, y + 0.5, 0.5 - y);
    edgeNear = dMin * CELL <= EDGE_NEAR;
    edge = canonicalBoundary(cell, x, y);
    const hit = dressingHitIndex(game, cell, x, y);
    prop = hit >= 0 ? hit : null;
    ghost = ghostAtCell(game, cell);
  } else {
    // Outside the deck there is no cell to aim at, but a hull fitting's art still
    // protrudes over the rim. Target that rim boundary while the pointer is on/near the
    // visible outer art; the cell stays null, so nothing inside can be picked through it.
    const rim = nearestRimBoundary(game, lx, ly);
    if (rim.dist <= EDGE_NEAR_OUT) {
      edge = { cell: rim.cell, side: rim.side };
      edgeNear = true;
    }
  }
  return {
    cell,
    x,
    y,
    lx,
    ly,
    insideGrid: inGrid,
    insideStage,
    edge,
    edgeNear,
    prop,
    ghost,
    px: Math.max(14, Math.min(W - 14, px)),
    py: Math.max(48, Math.min(H - 14, py)),
  };
}
