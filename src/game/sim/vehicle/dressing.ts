// Home Rework M2 dressing layer: stat-free props at free tile-local positions. A placement stores the
// owning `cell` plus `x`/`y` — the offset from the cell centre in CELL units, clamped to
// ±0.40 so the art stays inside its tile (0 = centred; the old quarter-cell slots sit at
// x,y ∈ {−0.25,+0.25}). Placements live on their own saved layer, independent of the
// functional grid/occupancy; they never block the driver or cat and never change stats.
import type { Game } from '../../engine';
import type { DressingPlacement } from '../../core/types';
import { DRESSING_DEF } from '../../../content/index';
import { CELL } from '../../core/constants';
import { cellX, cellY } from './layout';

/** Tile-local |offset| cap: the prop art (≈2.6 world px of the 9 px tile) stays inside the tile. */
export const PROP_OFFSET_MAX = 0.40;
/** Gentle snap grid: the tile centre and the four quarter points. */
export const PROP_SNAP_STEP = 0.25;
/** How close a free position must fall to a snap point to magnet onto it. */
export const PROP_SNAP_TOLERANCE = 0.09;
/** Minimum separation between two props in the same tile (several props per tile allowed). */
export const PROP_MIN_SPACING = 0.42;
/** How close a pointer must land to a prop to pick it up, in tile units. */
export const PROP_HIT_RADIUS = 0.32;

/** Clamp one tile-local offset axis into the ±0.40 placement range (−0 normalised to 0). */
export function clampDressingOffset(v: number): number {
  if (!Number.isFinite(v)) return 0;
  const out = Math.max(-PROP_OFFSET_MAX, Math.min(PROP_OFFSET_MAX, v));
  return out === 0 ? 0 : out;
}

/**
 * Gentle snapping: each axis magnetises to the centre/quarter grid when close, then the
 * offset is clamped so the art stays inside the tile. Free positions pass through.
 */
export function snapDressingPos(x: number, y: number): { x: number; y: number } {
  const snapAxis = (v: number) => {
    if (!Number.isFinite(v)) return 0;
    const nearest = Math.round(v / PROP_SNAP_STEP) * PROP_SNAP_STEP;
    const snapped = Math.abs(v - nearest) <= PROP_SNAP_TOLERANCE ? nearest : v;
    return snapped === 0 ? 0 : snapped;
  };
  return { x: clampDressingOffset(snapAxis(x)), y: clampDressingOffset(snapAxis(y)) };
}

/** Vehicle-local point of a tile-local offset (cell centre plus the offset). */
export function dressingOffsetPoint(g: Game, cell: number, x: number, y: number): { x: number; y: number } {
  const p = g.cellLocal(cell);
  return { x: p.x + x * CELL, y: p.y + y * CELL };
}

/** Vehicle-local centre of a placed prop. */
export function dressingPoint(g: Game, d: DressingPlacement): { x: number; y: number } {
  return dressingOffsetPoint(g, d.cell, d.x, d.y);
}

function activeCell(g: Game, cell: number): boolean {
  if (!Number.isInteger(cell) || cell < 0) return false;
  const x = cellX(cell), y = cellY(cell);
  return x >= 0 && y >= 0 && x < g.gridW && y < g.gridH;
}

const offsetDist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);

/** Is there room for one more prop at this spot? Every prop in the tile keeps its space. */
export function propSpacingOk(g: Game, cell: number, x: number, y: number, ignoreIndex = -1): boolean {
  if (!activeCell(g, cell)) return false;
  for (let i = 0; i < g.dressing.length; i++) {
    if (i === ignoreIndex) continue;
    const d = g.dressing[i];
    if (d.cell !== cell) continue;
    if (offsetDist(d.x, d.y, x, y) < PROP_MIN_SPACING) return false;
  }
  return true;
}

/** The prop under a tile-local point of its own tile (nearest within the hit radius). */
export function dressingAt(g: Game, cell: number, x: number, y: number): DressingPlacement | undefined {
  if (!activeCell(g, cell)) return undefined;
  let best: DressingPlacement | undefined;
  let bd = PROP_HIT_RADIUS;
  for (const d of g.dressing) {
    if (d.cell !== cell) continue;
    const dist = offsetDist(d.x, d.y, x, y);
    if (dist <= bd) { bd = dist; best = d; }
  }
  return best;
}

/** Index in `g.dressing` of the prop under a tile-local point, or -1. */
export function dressingHitIndex(g: Game, cell: number, x: number, y: number): number {
  if (!activeCell(g, cell)) return -1;
  let best = -1;
  let bd = PROP_HIT_RADIUS;
  for (let i = 0; i < g.dressing.length; i++) {
    const d = g.dressing[i];
    if (d.cell !== cell) continue;
    const dist = offsetDist(d.x, d.y, x, y);
    if (dist <= bd) { bd = dist; best = i; }
  }
  return best;
}

/** Place one prop at a free tile-local position (gently snapped). No cost, no stat effect. */
export function placeDressing(g: Game, id: string, cell: number, x: number, y: number): boolean {
  if (!DRESSING_DEF[id]) { g.lastPlaceError = 'Unknown dressing prop.'; return false; }
  if (!activeCell(g, cell)) { g.lastPlaceError = 'That spot is outside the deck.'; return false; }
  const p = snapDressingPos(x, y);
  if (!propSpacingOk(g, cell, p.x, p.y)) { g.lastPlaceError = 'Props need a little space between them.'; return false; }
  g.dressing.push({ id, cell, x: p.x, y: p.y });
  g.lastPlaceError = null;
  return true;
}

/** Move a placed prop (by index) to a new tile or offset. Free, no cost, no stat effect. */
export function moveDressing(g: Game, index: number, cell: number, x: number, y: number): boolean {
  const d = g.dressing[index];
  if (!d) { g.lastPlaceError = 'That prop is not on the deck.'; return false; }
  if (!activeCell(g, cell)) { g.lastPlaceError = 'That spot is outside the deck.'; return false; }
  const p = snapDressingPos(x, y);
  if (!propSpacingOk(g, cell, p.x, p.y, index)) { g.lastPlaceError = 'Props need a little space between them.'; return false; }
  d.cell = cell;
  d.x = p.x;
  d.y = p.y;
  g.lastPlaceError = null;
  return true;
}

/** Remove one placed prop by index. Returns false when the index is stale. */
export function removeDressing(g: Game, index: number): boolean {
  if (!Number.isInteger(index) || index < 0 || index >= g.dressing.length) return false;
  g.dressing.splice(index, 1);
  return true;
}

/** Check spacing against an explicit list (used by normalization, before the layer exists). */
function spacingOkIn(list: DressingPlacement[], cell: number, x: number, y: number): boolean {
  for (const d of list) {
    if (d.cell !== cell) continue;
    if (offsetDist(d.x, d.y, x, y) < PROP_MIN_SPACING) return false;
  }
  return true;
}

/** Validate a loaded dressing layer: known ids, active tiles, finite offsets clamped back
 *  into the tile (broken ones repair to the centre), and props spaced apart — props that
 *  crowd an earlier one are dropped, first placement wins. */
export function normalizeDressing(g: Game, raw: unknown): DressingPlacement[] {
  const out: DressingPlacement[] = [];
  if (!Array.isArray(raw)) return out;
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const id = (r as { id?: unknown }).id;
    const cell = (r as { cell?: unknown }).cell;
    if (typeof id !== 'string' || !DRESSING_DEF[id]) continue;
    if (typeof cell !== 'number' || !Number.isInteger(cell) || !activeCell(g, cell)) continue;
    const rx = (r as { x?: unknown }).x;
    const ry = (r as { y?: unknown }).y;
    const x = clampDressingOffset(typeof rx === 'number' && Number.isFinite(rx) ? rx : 0);
    const y = clampDressingOffset(typeof ry === 'number' && Number.isFinite(ry) ? ry : 0);
    if (!spacingOkIn(out, cell, x, y)) continue;
    out.push({ id, cell, x, y });
  }
  return out;
}

/** Width growth shifts every existing column one cell toward the rear; move the props too. */
export function shiftDressingForWidth(g: Game): void {
  for (const d of g.dressing) d.cell += 1;
}
