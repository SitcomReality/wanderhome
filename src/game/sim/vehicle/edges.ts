// Edge layer placement (physical-vehicle workstream; revised in Home Rework M0): boundary items on interior cell boundaries and on the
// hull rim. An EdgePlacement is canonical: `cell` is the interior cell that owns the
// boundary and `side` is the outward direction from that cell — interior boundaries use
// the west cell + 'e' or north cell + 's'; hull boundaries sit on the rim ('e' at
// x=gridW-1, 's' at y=gridH-1, 'w' at x=0, 'n' at y=0) and the neighbour across them
// lies outside the active deck.
import { EDGE, GRID_MAX_H, GRID_MAX_W } from '../../../content/index';
import type { EdgeSide } from '../../../content/types';
import type { Game } from '../../engine';
import type { EdgePlacement } from './layout';
import { cellX, cellY, edgeMountOf, edgePlacementValid, edgeStationOf, walkableCell } from './layout';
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

/** Is this boundary on the hull rim of the active deck (vs. between two active cells)? */
export function isHullBoundary(g: { gridW: number; gridH: number }, cell: number, side: EdgeSide): boolean {
  const x = cellX(cell), y = cellY(cell);
  return (side === 'n' && y === 0) || (side === 's' && y === g.gridH - 1)
    || (side === 'w' && x === 0) || (side === 'e' && x === g.gridW - 1);
}

/** Does this cell|side pair sit on a boundary the item's mount allows, inside the deck? */
function validBoundary(g: Game, cell: number, side: EdgeSide, mount: 'interior' | 'hull'): boolean {
  if (cell < 0 || cell >= GRID_MAX_W * GRID_MAX_H) return false;
  if (!activeCell(g, cell)) return false;
  return edgePlacementValid({ cell, side }, mount, g.gridW, g.gridH);
}

/**
 * Site-readable refusal when an item's mount does not suit the kind of boundary under the
 * pointer: hull openings (doors/windows) want the rim, interior walls/railings want a
 * boundary between two floor tiles. Null when the mount is fine (or the cell is inactive,
 * which has its own message).
 */
function wrongMountReason(g: Game, cell: number, side: EdgeSide, mount: 'interior' | 'hull'): string | null {
  if (!activeCell(g, cell)) return null;
  const hull = isHullBoundary(g, cell, side);
  if (mount === 'hull' && !hull) return 'Doors and windows sit on the hull rim, not between two floor tiles.';
  if (mount === 'interior' && hull) return 'Walls and railings sit between two floor tiles; that boundary is the hull rim.';
  return null;
}

/** Shared refusal for a boundary that does not suit the item (used by place and move). */
function boundaryRefusal(g: Game, cell: number, side: EdgeSide, mount: 'interior' | 'hull'): string {
  if (!activeCell(g, cell)) return 'That boundary is outside the active deck.';
  return wrongMountReason(g, cell, side, mount) ?? 'That boundary does not suit that fitting.';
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
    g.lastPlaceError = boundaryRefusal(g, cell, side, mount);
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

/**
 * Move an edge item to another boundary (free; no cost, no refund). The item keeps its
 * provenance. Validates the target boundary's mount and occupancy, the door-inside
 * walkability and driver/helm/door access before committing.
 */
export function moveEdge(g: Game, from: { cell: number; side: EdgeSide }, to: { cell: number; side: EdgeSide }): boolean {
  const i = g.edgeLayer.findIndex((e) => e.cell === from.cell && e.side === from.side);
  if (i < 0) { g.lastPlaceError = 'There is no fitting on that boundary to move.'; return false; }
  if (to.cell === from.cell && to.side === from.side) return false;
  const item = g.edgeLayer[i];
  const def = EDGE[item.id];
  if (!def) { g.lastPlaceError = `Unknown edge item "${item.id}".`; return false; }
  const mount = edgeMountOf(def);
  if (!validBoundary(g, to.cell, to.side, mount)) {
    g.lastPlaceError = boundaryRefusal(g, to.cell, to.side, mount);
    return false;
  }
  if (edgeTaken(g, to.cell, to.side)) { g.lastPlaceError = 'An edge item already sits on that boundary.'; return false; }
  // Provenance (`from`) is preserved; only the boundary changes.
  const proposed: EdgePlacement[] = g.edgeLayer.map((e, j) => (j === i ? { ...e, cell: to.cell, side: to.side } : e));
  const layout: Layout = computeLayout(g.grid, g.gridRot, g.gridW, g.gridH, proposed);
  if (edgeStationOf(def) === 'door' && !walkableCell(layout, to.cell)) {
    g.lastPlaceError = 'A door needs a walkable tile on its inside.';
    return false;
  }
  const access = checkAccess(layout, g.driverCell(), g.av.inside);
  if (!access.ok) { g.lastPlaceError = access.reason ?? 'That would cut off the driver.'; return false; }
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
