// Small helpers shared by the Workshop components.
import { GRID_MAX_W } from '../../content/index';
import type { Game } from '../../game/engine';
import { CELL } from '../../game/engine';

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
