// Edge layer placement (M3): interior boundary items. An EdgePlacement is
// canonical: `cell` is the west (side 'e') or north (side 's') cell of the
// boundary; the boundary lies between `cell` and its neighbour.
import { EDGE, GRID_MAX_W } from '../../../content/index';
import type { Game } from '../../engine';
import type { EdgePlacement } from './layout';
import { checkAccess, computeLayout, type Layout } from './layout';

/** The two grid cells whose shared boundary the edge sits on. */
export function edgeBoundaryCells(cell: number, side: 'e' | 's'): [number, number] {
  if (side === 'e') return [cell, cell + 1];
  return [cell, cell + GRID_MAX_W];
}

export function edgeKey(cell: number, side: 'e' | 's') { return `${cell}|${side}`; }

/** Is there already an edge item on this boundary? */
export function edgeTaken(g: Game, cell: number, side: 'e' | 's'): boolean {
  return g.edgeLayer.some((e) => e.cell === cell && e.side === side);
}

function activeCell(g: Game, idx: number): boolean {
  const x = idx % GRID_MAX_W, y = Math.floor(idx / GRID_MAX_W);
  return x >= 0 && y >= 0 && x < g.gridW && y < g.gridH;
}

function validBoundary(g: Game, cell: number, side: 'e' | 's'): boolean {
  if (cell < 0 || cell >= GRID_MAX_W * 5) return false;
  const [c1, c2] = edgeBoundaryCells(cell, side);
  return activeCell(g, c1) && activeCell(g, c2);
}

/** Drop edges that no longer sit on a valid interior boundary or duplicate a boundary. */
export function pruneEdges(g: Game): number {
  const before = g.edgeLayer.length;
  const seen = new Set<string>();
  const kept: EdgePlacement[] = [];
  for (const e of g.edgeLayer) {
    if (!EDGE[e.id]) continue;
    if (!validBoundary(g, e.cell, e.side)) continue;
    const key = edgeKey(e.cell, e.side);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(e);
  }
  g.edgeLayer = kept;
  return before - kept.length;
}

function edgeCostRefund(g: Game, removed: EdgePlacement[]): void {
  for (const e of removed) {
    const cost = EDGE[e.id]?.cost;
    if (cost && Object.keys(cost).length) g.refund(cost, 0.5);
  }
}

/** Place an edge item on an interior boundary. Refuses unknown ids, occupied boundaries,
 *  out-of-deck boundaries, unaffordable costs, and any wall that would cut off the
 *  driver/helm/door. */
export function placeEdge(g: Game, id: string, cell: number, side: 'e' | 's'): boolean {
  const def = EDGE[id];
  if (!def) { g.lastPlaceError = `Unknown edge item "${id}".`; return false; }
  if (side !== 'e' && side !== 's') { g.lastPlaceError = 'That boundary is not valid.'; return false; }
  if (!validBoundary(g, cell, side)) { g.lastPlaceError = 'That boundary is outside the active deck.'; return false; }
  if (edgeTaken(g, cell, side)) { g.lastPlaceError = 'An edge item already sits on that boundary.'; return false; }
  const cost = def.cost ?? {};
  if (!g.canAfford(cost)) { g.lastPlaceError = 'Not enough materials for that fitting.'; return false; }
  const proposed: EdgePlacement[] = [...g.edgeLayer, { id, cell, side, from: 'crafted' }];
  const layout: Layout = computeLayout(g.grid, g.gridRot, g.gridW, g.gridH, proposed);
  const access = checkAccess(layout, g.driverCell(), g.av.inside);
  if (!access.ok) { g.lastPlaceError = access.reason ?? 'That would cut off the driver.'; return false; }
  if (Object.keys(cost).length) g.pay(cost);
  g.edgeLayer = proposed;
  g.recomputeLayout();
  g.relocateDriver();
  g.lastPlaceError = null;
  return true;
}

/** Remove edge item(s) by id, or one boundary. Refunds half of any paid edge cost. */
export function removeEdge(g: Game, idOrCell: string | number, side?: 'e' | 's'): boolean {
  const removed: EdgePlacement[] = [];
  g.edgeLayer = g.edgeLayer.filter((e) => {
    const hit = typeof idOrCell === 'string' ? e.id === idOrCell : e.cell === idOrCell && e.side === side;
    if (hit) removed.push(e);
    return !hit;
  });
  if (!removed.length) return false;
  edgeCostRefund(g, removed);
  g.recomputeLayout();
  g.lastPlaceError = null;
  return true;
}
