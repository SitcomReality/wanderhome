// M6 dressing layer: stat-free quarter-cell props on the deck. Placements live on their own
// saved layer, independent of the functional grid/occupancy; they never block the driver or
// cat and never change stats. A cell is divided into a 2x2 grid of quarter-cell slots.
import type { Game } from '../../engine';
import type { DressingPlacement } from '../../core/types';
import { DRESSING_DEF } from '../../../content/index';
import { CELL } from '../../core/constants';
import { cellX, cellY } from './layout';

export const DRESSING_SLOTS = 4;

/** Vehicle-local centre of a quarter-cell slot: 0=NW, 1=NE, 2=SW, 3=SE. */
export function dressingSlotPoint(g: Game, cell: number, slot: number): { x: number; y: number } {
  const p = g.cellLocal(cell);
  const qx = (slot & 1) ? CELL / 4 : -CELL / 4;
  const qy = (slot >= 2) ? CELL / 4 : -CELL / 4;
  return { x: p.x + qx, y: p.y + qy };
}

function activeCell(g: Game, cell: number): boolean {
  if (!Number.isInteger(cell) || cell < 0) return false;
  const x = cellX(cell), y = cellY(cell);
  return x >= 0 && y >= 0 && x < g.gridW && y < g.gridH;
}

function validSlot(slot: number): boolean {
  return Number.isInteger(slot) && slot >= 0 && slot < DRESSING_SLOTS;
}

export function dressingAt(g: Game, cell: number, slot: number): DressingPlacement | undefined {
  return g.dressing.find((d) => d.cell === cell && d.slot === slot);
}

/** Place one prop on a free quarter-cell slot. No cost, no stat effect; returns false with a reason. */
export function placeDressing(g: Game, id: string, cell: number, slot: number): boolean {
  if (!DRESSING_DEF[id]) { g.lastPlaceError = 'Unknown dressing prop.'; return false; }
  if (!activeCell(g, cell)) { g.lastPlaceError = 'That spot is outside the deck.'; return false; }
  if (!validSlot(slot)) { g.lastPlaceError = 'That quarter-cell is not a valid dressing spot.'; return false; }
  if (dressingAt(g, cell, slot)) { g.lastPlaceError = 'That quarter-cell already holds a prop.'; return false; }
  g.dressing.push({ id, cell, slot });
  g.lastPlaceError = null;
  return true;
}

export function removeDressing(g: Game, cell: number, slot: number): boolean {
  const i = g.dressing.findIndex((d) => d.cell === cell && d.slot === slot);
  if (i < 0) return false;
  g.dressing.splice(i, 1);
  return true;
}

/** Validate a loaded dressing layer: known ids, active cells, quarter slots, one prop per slot. */
export function normalizeDressing(g: Game, raw: unknown): DressingPlacement[] {
  const out: DressingPlacement[] = [];
  if (!Array.isArray(raw)) return out;
  const seen = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const id = (r as { id?: unknown }).id;
    const cell = (r as { cell?: unknown }).cell;
    const slot = (r as { slot?: unknown }).slot;
    if (typeof id !== 'string' || !DRESSING_DEF[id]) continue;
    if (typeof cell !== 'number' || !activeCell(g, cell)) continue;
    if (typeof slot !== 'number' || !validSlot(slot)) continue;
    const key = `${cell}:${slot}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id, cell, slot });
  }
  return out;
}

/** Width growth shifts every existing column one cell toward the rear; move the props too. */
export function shiftDressingForWidth(g: Game): void {
  for (const d of g.dressing) d.cell += 1;
}
