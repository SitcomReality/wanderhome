// Small helpers shared by the Workshop components.
import { GRID_MAX_W } from '../../content/index';
import type { EdgeSide } from '../../content/types';
import type { Game } from '../../game/engine';
import { CELL } from '../../game/engine';
import { dressingHitIndex } from '../../game/sim/vehicle/dressing';
import { cellX, cellY } from '../../game/sim/vehicle/layout';
import type { PointerTarget } from './types';

/** Is this grid cell inside the current chassis? */
export const activeCell = (game: Game, idx: number) => idx % GRID_MAX_W < game.gridW && Math.floor(idx / GRID_MAX_W) < game.gridH;

/** World-px allowance for the roof overhang plus breathing room when fitting the home into
 *  the stage. Shared by benchScale and the debug workbench probes. */
export const BENCH_PAD = 11;

/** Pixels per world unit for the workbench drawing at a given canvas size. The home is the
 *  hero: fit the hull plus roof overhang (and the planned rear-alcove column, when present)
 *  into the stage with a small margin. Auto-fits as the grid grows (6×4 → 14×10). */
export const benchScale = (game: Game, W: number, H: number) => {
  const extraW = game.goal?.kind === 'alcove' && game.gridW < GRID_MAX_W ? CELL : 0;
  const worldW = game.gridW * CELL + extraW + BENCH_PAD;
  const worldH = game.gridH * CELL + BENCH_PAD;
  return Math.min(16, Math.max(0.5, Math.min((W - 40) / worldW, (H - 40) / worldH)));
};

/** How close (in world px) the pointer must sit to a cell boundary to target an edge item
 *  there — about a fifth of a tile, so the middle of a tile never picks an edge. */
export const EDGE_NEAR = 0.2 * CELL;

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
  if (cell !== null) {
    const p = game.cellLocal(cell);
    x = (lx - p.x) / CELL;
    y = (ly - p.y) / CELL;
    const dMin = Math.min(x + 0.5, 0.5 - x, y + 0.5, 0.5 - y);
    edgeNear = dMin * CELL <= EDGE_NEAR;
    edge = canonicalBoundary(cell, x, y);
    const hit = dressingHitIndex(game, cell, x, y);
    prop = hit >= 0 ? hit : null;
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
    px: Math.max(14, Math.min(W - 14, px)),
    py: Math.max(48, Math.min(H - 14, py)),
  };
}
