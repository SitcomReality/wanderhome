// Edge layer placement (M3/M0): boundary items on interior cell boundaries and on the
// hull rim. An EdgePlacement is canonical: `cell` is the interior cell that owns the
// boundary and `side` is the outward direction from that cell — interior boundaries use
// the west cell + 'e' or north cell + 's'; hull boundaries sit on the rim ('e' at
// x=gridW-1, 's' at y=gridH-1, 'w' at x=0, 'n' at y=0) and the neighbour across them
// lies outside the active deck.
import { EDGE, GRID_MAX_H, GRID_MAX_W } from '../../../content/index';
import type { EdgeSide } from '../../../content/types';
import type { Game } from '../../engine';
import type { EdgePlacement } from './layout';
import { edgeMountOf, edgePlacementValid, edgeStationOf, walkableCell } from './layout';
import { checkAccess, computeLayout, type Layout } from './layout';

/**
 * The two cells whose shared boundary the edge sits on. For hull edges the neighbour
 * lies outside the active grid (the placement is deck-bounded, not wall-bounded).
 */
export function edgeBoundaryCells(cell: number, side: EdgeSide): [number, number] {
  switch (side) {
    case 'e': return [cell, cell + 1];
    case 'w': return [cell, cell - 1];
    case 's': return [cell, cell + GRID_MAX_W];
    case 'n': return [cell, cell - GRID_MAX_W];
  }
}

export function edgeKey(cell: number, side: EdgeSide) { return `${cell}|${side}`; }

/** Is there already an edge item on this boundary? */
export function edgeTaken(g: Game, cell: number, side: EdgeSide): boolean {
  return g.edgeLayer.some((e) => e.cell === cell && e.side === side);
}

function activeCell(g: Game, idx: number): boolean {
  const x = idx % GRID_MAX_W, y = Math.floor(idx / GRID_MAX_W);
  return x >= 0 && y >= 0 && x < g.gridW && y < g.gridH;
}

/** Does this cell|side pair sit on a boundary the item's mount allows, inside the deck? */
function validBoundary(g: Game, cell: number, side: EdgeSide, mount: 'interior' | 'hull'): boolean {
  if (cell < 0 || cell >= GRID_MAX_W * GRID_MAX_H) return false;
  if (!activeCell(g, cell)) return false;
  return edgePlacementValid({ cell, side }, mount, g.gridW, g.gridH);
}

/** Drop edges that no longer sit on a valid boundary for their mount, or duplicate one. */
export function pruneEdges(g: Game): number {
  const before = g.edgeLayer.length;
  const seen = new Set<string>();
  const kept: EdgePlacement[] = [];
  for (const e of g.edgeLayer) {
    const def = EDGE[e.id];
    if (!def) continue;
    if (!validBoundary(g, e.cell, e.side, edgeMountOf(def))) continue;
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

const isDoorEdge = (e: EdgePlacement) => {
  const def = EDGE[e.id];
  return !!def && edgeStationOf(def) === 'door';
};

/** Place an edge item on an interior boundary or the hull rim. Refuses unknown ids,
 *  boundaries that do not suit the item's mount, occupied boundaries, out-of-deck
 *  boundaries, unaffordable costs, and any wall that would cut off the driver/helm/door. */
export function placeEdge(g: Game, id: string, cell: number, side: EdgeSide): boolean {
  const def = EDGE[id];
  if (!def) { g.lastPlaceError = `Unknown edge item "${id}".`; return false; }
  const mount = edgeMountOf(def);
  if (!validBoundary(g, cell, side, mount)) {
    g.lastPlaceError = mount === 'hull'
      ? 'That opening has to sit on the hull rim.'
      : 'That boundary is outside the active deck.';
    return false;
  }
  if (edgeTaken(g, cell, side)) { g.lastPlaceError = 'An edge item already sits on that boundary.'; return false; }
  const cost = def.cost ?? {};
  if (!g.canAfford(cost)) { g.lastPlaceError = 'Not enough materials for that fitting.'; return false; }
  const proposed: EdgePlacement[] = [...g.edgeLayer, { id, cell, side, from: 'crafted' }];
  const layout: Layout = computeLayout(g.grid, g.gridRot, g.gridW, g.gridH, proposed);
  if (edgeStationOf(def) === 'door' && !walkableCell(layout, cell)) {
    g.lastPlaceError = 'A door needs a walkable tile on its inside.';
    return false;
  }
  const access = checkAccess(layout, g.driverCell(), g.av.inside);
  if (!access.ok) { g.lastPlaceError = access.reason ?? 'That would cut off the driver.'; return false; }
  if (Object.keys(cost).length) g.pay(cost);
  g.edgeLayer = proposed;
  g.computeStats();
  g.relocateDriver();
  g.lastPlaceError = null;
  return true;
}

/** Remove edge item(s) by id, or one boundary. Refunds half of any paid edge cost.
 *  The last door edge is guarded: every home needs a way in and out. */
export function removeEdge(g: Game, idOrCell: string | number, side?: EdgeSide): boolean {
  const removed: EdgePlacement[] = [];
  const kept: EdgePlacement[] = [];
  for (const e of g.edgeLayer) {
    const hit = typeof idOrCell === 'string' ? e.id === idOrCell : e.cell === idOrCell && e.side === side;
    if (hit) removed.push(e); else kept.push(e);
  }
  if (!removed.length) return false;
  if (removed.some(isDoorEdge) && !kept.some(isDoorEdge)) {
    g.lastPlaceError = 'Every home needs a door. Fit another door before removing this one.';
    return false;
  }
  g.edgeLayer = kept;
  edgeCostRefund(g, removed);
  g.computeStats();
  g.relocateDriver();
  g.lastPlaceError = null;
  return true;
}

/**
 * Repair helper: if a loaded/degraded save has no door edge, add one for free on a
 * walkable hull cell where the helm stays reachable. Tries the south rim first, then
 * east/north/west, so the result is deterministic. Returns true when a door was added.
 */
export function ensureDoorEdge(g: Game): boolean {
  if (g.edgeLayer.some(isDoorEdge)) return false;
  const candidates: { cell: number; side: EdgeSide }[] = [];
  // South rim, left to right; then east rim, north rim, west rim.
  for (let x = 0; x < g.gridW; x++) candidates.push({ cell: g.cellIndex(x, g.gridH - 1), side: 's' });
  for (let y = 0; y < g.gridH; y++) candidates.push({ cell: g.cellIndex(g.gridW - 1, y), side: 'e' });
  for (let x = 0; x < g.gridW; x++) candidates.push({ cell: g.cellIndex(x, 0), side: 'n' });
  for (let y = 0; y < g.gridH; y++) candidates.push({ cell: g.cellIndex(0, y), side: 'w' });
  for (const c of candidates) {
    if (edgeTaken(g, c.cell, c.side)) continue;
    const proposed: EdgePlacement[] = [...g.edgeLayer, { id: 'door', cell: c.cell, side: c.side, from: 'crafted' }];
    const layout = computeLayout(g.grid, g.gridRot, g.gridW, g.gridH, proposed);
    if (!walkableCell(layout, c.cell)) continue;
    const access = checkAccess(layout, g.driverCell(), g.av.inside);
    if (!access.ok) continue;
    g.edgeLayer = proposed;
    g.recomputeLayout();
    return true;
  }
  return false;
}
