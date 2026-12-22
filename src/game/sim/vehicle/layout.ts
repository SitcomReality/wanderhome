// Layout derivation (physical-vehicle layout): footprints, rotation, covered cells, occupancy,
// overlap detection, coarse walkability/blocked edges and reachability. Pure
// functions over (grid, gridRot, gridW, gridH, edgeLayer) — the Game caches the
// result and invalidates it on layout changes.
import { EDGE, GRID_MAX_H, GRID_MAX_W, MOD, partSite } from '../../../content/index';
import type { EdgeItemDef, EdgeMount, EdgeSide, ModuleDef } from '../../../content/types';
import type { PartSource } from '../../core/types';
import { CELL } from '../../core/constants';

export interface Footprint { w: number; h: number }

/**
 * An edge item placement. `cell` is the interior cell that owns the boundary and `side`
 * is the outward direction of the boundary from that cell:
 * - interior boundaries keep the canonical form: west cell + 'e', or north cell + 's'
 *   (only these two sides are valid for interior mounts);
 * - hull boundaries sit on the deck rim: 'e' at x=gridW-1, 's' at y=gridH-1,
 *   'w' at x=0, 'n' at y=0 (the neighbour across a hull edge lies outside the deck).
 */
export interface EdgePlacement { id: string; cell: number; side: EdgeSide; from?: PartSource }

/** Where an edge item fits: content default (hull for door/window, else interior). */
export function edgeMountOf(def: EdgeItemDef): EdgeMount {
  return def.mount ?? (def.kind === 'door' || def.kind === 'window' ? 'hull' : 'interior');
}

/** The station kind an edge opening provides, or null for walls/partitions/doorways/railings. */
export function edgeStationOf(def: EdgeItemDef): 'door' | 'window' | null {
  if (def.station) return def.station;
  if (def.kind === 'door' || def.kind === 'window') return def.kind;
  return null;
}

/**
 * Does this placement sit on a boundary its mount allows, inside the active w×h deck?
 * Pure shape test — mount/boundary agreement, not occupancy.
 */
export function edgePlacementValid(e: { cell: number; side: EdgeSide }, mount: EdgeMount, w: number, h: number): boolean {
  const x = cellX(e.cell), y = cellY(e.cell);
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  if (mount === 'hull') {
    switch (e.side) {
      case 'e': return x === w - 1;
      case 's': return y === h - 1;
      case 'w': return x === 0;
      case 'n': return y === 0;
    }
  }
  if (e.side === 'e') return x + 1 < w;
  if (e.side === 's') return y + 1 < h;
  return false;
}

export interface PartAnchor {
  idx: number; id: string; def: ModuleDef; x: number; y: number; rot: number; fp: Footprint;
  /** Every cell this anchor covers, in active-grid indices. */
  cells: number[];
}

export interface Layout {
  w: number; h: number;
  anchors: PartAnchor[];
  anchorByIdx: Map<number, PartAnchor>;
  /** every cell index covered by any part footprint */
  covered: Set<number>;
  /** cell idx -> owning anchor idx */
  occupancy: Map<number, number>;
  /** anchor pairs whose footprints overlap (should stay empty after repair) */
  overlaps: { a: number; b: number }[];
  /** canonical boundary keys (`cell|side`) the driver cannot cross */
  blockedEdges: Set<string>;
  /** edge placements accepted by this layout (valid mount/boundary, known item) */
  edgeItems: EdgePlacement[];
  /** edge openings that provide a door station (the deck's ways in and out) */
  doors: EdgePlacement[];
  /** edge openings that provide a window station */
  windows: EdgePlacement[];
  defAt(x: number, y: number): ModuleDef | null;
  isFree(idx: number): boolean;
  walkableAt(x: number, y: number): 'pass' | 'slow' | 'block' | null;
}

export const cellIndex = (x: number, y: number) => y * GRID_MAX_W + x;
export const cellX = (idx: number) => idx % GRID_MAX_W;
export const cellY = (idx: number) => Math.floor(idx / GRID_MAX_W);
export const boundaryKey = (cell: number, side: EdgeSide) => `${cell}|${side}`;

/** Effective footprint of a part at the given rotation (anchor = top-left of the rotated rect). */
export function fpOf(def: ModuleDef, rot: number): Footprint {
  const base = def.footprint ?? { w: 1, h: 1 };
  return (rot & 1) ? { w: base.h, h: base.w } : { w: base.w, h: base.h };
}

/** Cell indices covered by a footprint anchored at (x, y). */
export function coveredCells(x: number, y: number, fp: Footprint): number[] {
  const out: number[] = [];
  for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) out.push(cellIndex(x + dx, y + dy));
  return out;
}

/** All cells covered by the part anchored at idx (uses gridRot for its rotation). */
export function coveredFor(g: { grid: (string | null)[]; gridRot: Record<number, number> }, idx: number): number[] {
  const id = g.grid[idx];
  if (!id) return [];
  const def = MOD[id];
  if (!def) return [];
  const rot = g.gridRot[idx] ?? 0;
  return coveredCells(cellX(idx), cellY(idx), fpOf(def, rot));
}

export function computeLayout(
  grid: (string | null)[],
  gridRot: Record<number, number>,
  gridW: number,
  gridH: number,
  edgeLayer: EdgePlacement[] = [],
): Layout {
  const anchors: PartAnchor[] = [];
  const anchorByIdx = new Map<number, PartAnchor>();
  const covered = new Set<number>();
  const occupancy = new Map<number, number>();
  const overlaps: { a: number; b: number }[] = [];

  for (let y = 0; y < gridH; y++) for (let x = 0; x < gridW; x++) {
    const idx = cellIndex(x, y);
    const id = grid[idx] ?? null;
    if (!id) continue;
    const def = MOD[id];
    if (!def) continue;
    const rot = ((gridRot[idx] ?? 0) & 3);
    const fp = fpOf(def, rot);
    const cells = coveredCells(x, y, fp);
    const a: PartAnchor = { idx, id, def, x, y, rot, fp, cells };
    anchors.push(a);
    anchorByIdx.set(idx, a);
    for (const c of cells) {
      if (occupancy.has(c)) {
        const other = occupancy.get(c)!;
        if (!overlaps.some((o) => o.a === other && o.b === idx)) overlaps.push({ a: other, b: idx });
        continue;
      }
      occupancy.set(c, idx);
      covered.add(c);
    }
  }

  const defAt = (x: number, y: number): ModuleDef | null => {
    if (x < 0 || y < 0 || x >= gridW || y >= gridH) return null;
    const idx = cellIndex(x, y);
    const owner = occupancy.get(idx);
    if (owner !== undefined) return anchorByIdx.get(owner)?.def ?? null;
    const id = grid[idx] ?? null;
    return id ? MOD[id] ?? null : null;
  };
  const isFree = (idx: number) => !occupancy.has(idx);
  const walkableAt = (x: number, y: number): 'pass' | 'slow' | 'block' | null => {
    if (x < 0 || y < 0 || x >= gridW || y >= gridH) return null;
    const d = defAt(x, y);
    return d ? (d.walkable ?? 'pass') : 'pass';
  };
  const blockedEdges = new Set<string>();
  const edgeItems: EdgePlacement[] = [];
  const doors: EdgePlacement[] = [];
  const windows: EdgePlacement[] = [];
  for (const e of edgeLayer) {
    const def = EDGE[e.id];
    if (!def) continue;
    const mount = edgeMountOf(def);
    if (!edgePlacementValid(e, mount, gridW, gridH)) continue;
    edgeItems.push(e);
    if (edgeStationOf(def) === 'door') doors.push(e);
    if (edgeStationOf(def) === 'window') windows.push(e);
    // Only interior walls participate in cell-to-cell reachability; hull edges are already
    // deck-bounded (a hull door is an opening, a hull window/wall is not a crossing).
    if (def.blocksDriver && mount === 'interior') blockedEdges.add(boundaryKey(e.cell, e.side));
  }
  return { w: gridW, h: gridH, anchors, anchorByIdx, covered, occupancy, overlaps, blockedEdges, edgeItems, doors, windows, defAt, isFree, walkableAt };
}

/** Canonical boundary key between two orthogonally adjacent active cells, or null. */
export function boundaryBetween(a: number, b: number, w: number, h: number): string | null {
  const ax = cellX(a), ay = cellY(a), bx = cellX(b), by = cellY(b);
  if (ax < 0 || ay < 0 || bx < 0 || by < 0 || ax >= w || ay >= h || bx >= w || by >= h) return null;
  if (ay === by && Math.abs(ax - bx) === 1) return boundaryKey(ay * GRID_MAX_W + Math.min(ax, bx), 'e');
  if (ax === bx && Math.abs(ay - by) === 1) return boundaryKey(Math.min(ay, by) * GRID_MAX_W + ax, 's');
  return null;
}

/** Can the driver stand in this active cell? Empty cells are walkable; part cells use walkable (default pass). */
export function walkableCell(layout: Layout, idx: number): boolean {
  if (idx < 0 || idx >= GRID_MAX_W * layout.h) return false;
  const x = cellX(idx), y = cellY(idx);
  if (x < 0 || y < 0 || x >= layout.w || y >= layout.h) return false;
  return layout.walkableAt(x, y) !== 'block';
}

/** BFS over walkable cells, respecting driver-blocking edge items. */
export function reachableCells(layout: Layout, start: number): Set<number> {
  const out = new Set<number>();
  if (!walkableCell(layout, start)) return out;
  const q: number[] = [start];
  out.add(start);
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi];
    const cx = cellX(cur), cy = cellY(cur);
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]] as [number, number][]) {
      if (nx < 0 || ny < 0 || nx >= layout.w || ny >= layout.h) continue;
      const next = cellIndex(nx, ny);
      if (out.has(next) || !walkableCell(layout, next)) continue;
      const key = boundaryBetween(cur, next, layout.w, layout.h);
      if (key && layout.blockedEdges.has(key)) continue;
      out.add(next);
      q.push(next);
    }
  }
  return out;
}

/** Nearest active walkable cell to `from` (Euclidean); null when none exists. */
export function nearestWalkable(layout: Layout, from: number): number | null {
  const fx = cellX(from), fy = cellY(from);
  let best: number | null = null, bd = Infinity;
  for (let y = 0; y < layout.h; y++) for (let x = 0; x < layout.w; x++) {
    const idx = cellIndex(x, y);
    if (!walkableCell(layout, idx)) continue;
    const d = (x - fx) * (x - fx) + (y - fy) * (y - fy);
    if (d < bd) { bd = d; best = idx; }
  }
  return best;
}

/**
 * Map a footprint-local cell (or fractional point in a cell) to its active cell after the
 * part's quarter-turn rotation about the footprint centre. Shared by stations, perches and
 * anything else authored in the part's unrotated frame.
 */
export function anchorLocalCell(a: PartAnchor, lx: number, ly: number): number {
  const base = a.def.footprint ?? { w: 1, h: 1 };
  const u0 = lx + 0.5 - base.w / 2;
  const v0 = ly + 0.5 - base.h / 2;
  let u = u0, v = v0;
  for (let i = 0; i < a.rot; i++) { const nu = -v; v = u; u = nu; }
  const rx = Math.floor(a.fp.w / 2 + u);
  const ry = Math.floor(a.fp.h / 2 + v);
  const x = a.x + Math.max(0, Math.min(a.fp.w - 1, rx));
  const y = a.y + Math.max(0, Math.min(a.fp.h - 1, ry));
  return cellIndex(x, y);
}

/** Active cells where a part-specific station kind sits. Handles rotation around the footprint centre.
 *  Door/window stations include the hull-edge openings (the interior cell beside each edge item). */
export function stationCells(layout: Layout, kind: string): number[] {
  const out: number[] = [];
  for (const a of layout.anchors) {
    for (let i = 0; i < (a.def.stations ?? []).length; i++) {
      const s = a.def.stations![i];
      if (s.kind !== kind) continue;
      out.push(anchorLocalCell(a, s.x, s.y));
    }
  }
  if (kind === 'door') for (const e of layout.doors) out.push(e.cell);
  if (kind === 'window') for (const e of layout.windows) out.push(e.cell);
  return Array.from(new Set(out));
}

/** Map a vehicle-local point (px, relative to the house centre) to an active grid cell. */
export function localToCell(lx: number, ly: number, w: number, h: number): number | null {
  const x = Math.floor(lx / CELL + w / 2);
  const y = Math.floor(ly / CELL + h / 2);
  if (x < 0 || y < 0 || x >= w || y >= h) return null;
  return cellIndex(x, y);
}

/**
 * Does the part `id` at anchor `idx` (rotation `rot`) fit: inside the active grid and
 * every covered cell free. `ignore` can drop cells the moving part is vacating.
 */
export function partFitsAt(
  _grid: (string | null)[],
  layout: Layout,
  idx: number,
  id: string,
  rot: number,
  ignore?: Set<number>,
): boolean {
  const def = MOD[id];
  if (!def) return false;
  if (idx < 0 || idx >= GRID_MAX_W * layout.h) return false;
  const x = cellX(idx), y = cellY(idx);
  if (x < 0 || y < 0 || x >= layout.w || y >= layout.h) return false;
  if (!layout.isFree(idx) && !(ignore?.has(idx))) return false;
  const fp = fpOf(def, rot);
  for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) {
    const cx = x + dx, cy = y + dy;
    if (cx < 0 || cy < 0 || cx >= layout.w || cy >= layout.h) return false;
    const c = cellIndex(cx, cy);
    if (!layout.isFree(c) && !(ignore?.has(c))) return false;
  }
  return true;
}

/** Footprint-aware site-shape test; occupancy is handled by partFitsAt/validSiteFor. */
export function footprintSiteFits(g: { gridW: number; gridH: number }, idx: number, def: ModuleDef, rot: number, partSite: (d: ModuleDef) => string): boolean {
  if (idx < 0 || idx >= GRID_MAX_W * GRID_MAX_H) return false;
  const gx = cellX(idx), gy = cellY(idx);
  if (gx < 0 || gy < 0 || gx >= g.gridW || gy >= g.gridH) return false;
  const fp = fpOf(def, rot);
  for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) {
    const cx = gx + dx, cy = gy + dy;
    if (cx < 0 || cy < 0 || cx >= g.gridW || cy >= g.gridH) return false;
  }
  if (partSite(def) === 'exterior') {
    for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) {
      const cx = gx + dx, cy = gy + dy;
      if (cx === 0 || cy === 0 || cx === g.gridW - 1 || cy === g.gridH - 1) return true;
    }
    return false;
  }
  return true;
}

/** Which hull walls a footprint actually touches on an active w×h deck. */
export interface HullContact { w: boolean; e: boolean; n: boolean; s: boolean }

/**
 * The hull walls a footprint reaches, from its actual cells: the rear (west) wall at
 * x=0, the front (east) wall at x=gridW−1, the top (north) wall at y=0 and the bottom
 * (south) wall at y=gridH−1. A footprint that runs past the deck reports only the
 * walls it reaches exactly.
 */
export function hullContact(x: number, y: number, fp: Footprint, gridW: number, gridH: number): HullContact {
  return {
    w: x === 0,
    e: x + fp.w - 1 === gridW - 1,
    n: y === 0,
    s: y + fp.h - 1 === gridH - 1,
  };
}

/**
 * Outward art overhang for an edge-tagged part, from the hull walls its footprint
 * actually touches: -x at the rear rim, +x at the front rim, -y at the top rim and +y at
 * the bottom rim. A mid-wall part juts only along the wall it touches; a corner part
 * juts on both; an interior footprint gets none. Shared by the renderer and the tests.
 */
export function edgeArtOverhang(x: number, y: number, fp: Footprint, gridW: number, gridH: number, reach: number): { x: number; y: number } {
  const c = hullContact(x, y, fp, gridW, gridH);
  return {
    x: (c.w ? -reach : 0) + (c.e ? reach : 0),
    y: (c.n ? -reach : 0) + (c.s ? reach : 0),
  };
}

/**
 * Shape-only refusal for fitting `id` at `idx`/`rot`: an anchor off the active deck, a
 * footprint that would hang off the deck, or an exterior (hull-edge) part whose
 * footprint does not touch a hull wall. Null when the shape fits; occupancy is the
 * caller's job (validSiteFor remains the boolean gate). Message quality only.
 */
export function siteShapeRefusal(g: { gridW: number; gridH: number }, idx: number, id: string, rot: number = 0): string | null {
  const def = MOD[id];
  if (!def) return 'Unknown part.';
  if (!Number.isInteger(idx) || idx < 0 || idx >= GRID_MAX_W * GRID_MAX_H) return 'That site is not on the deck.';
  const x = cellX(idx), y = cellY(idx);
  if (x >= g.gridW || y >= g.gridH) return 'That site is not on the deck.';
  const fp = fpOf(def, rot);
  for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) {
    const cx = x + dx, cy = y + dy;
    if (cx < 0 || cy < 0 || cx >= g.gridW || cy >= g.gridH) return `${def.name} would hang off the deck.`;
  }
  if (partSite(def) === 'exterior') {
    const c = hullContact(x, y, fp, g.gridW, g.gridH);
    if (!c.w && !c.e && !c.n && !c.s) return `${def.name} must be placed on the hull edge.`;
  }
  return null;
}

/**
 * Where a fitted part anchored at (x, y) lands after the chassis grows: width growth
 * ('w' or the alcove) inserts a new rear column at x=0, so ordinary parts shift right by
 * one while an exterior part touching the old rear hull stays at x=0 on the new rear
 * wall; height growth ('h') appends a bottom row, so ordinary parts keep their place
 * while an exterior part touching the old bottom hull moves down with the new bottom
 * edge. Corners follow both walls. `fp` is the effective footprint at the part's rotation.
 */
export function anchorAfterExpansion(
  x: number, y: number, fp: Footprint, exterior: boolean,
  dir: 'w' | 'h', gridW: number, gridH: number,
): { x: number; y: number } {
  const c = hullContact(x, y, fp, gridW, gridH);
  if (dir === 'w') return { x: exterior && c.w ? 0 : x + 1, y };
  return { x, y: exterior && c.s ? y + 1 : y };
}

/** Build a proposed layout for a grid/rotation/edge snapshot. */
export function layoutForSnapshot(grid: (string | null)[], gridRot: Record<number, number>, gridW: number, gridH: number, edgeLayer: EdgePlacement[]): Layout {
  return computeLayout(grid, gridRot, gridW, gridH, edgeLayer);
}

/** Station cells for a kind, with a part-id fallback for old content without stations. */
function kindCells(layout: Layout, kind: 'helm', fallbackId: string): number[] {
  const found = stationCells(layout, kind);
  if (found.length) return found;
  return layout.anchors.filter((a) => a.id === fallbackId).map((a) => a.idx);
}

export interface AccessCheck {
  ok: boolean;
  /** Cell the driver is considered to occupy after the proposed layout. */
  start?: number;
  /** When the driver stood on a newly solid cell, where they should step. */
  relocate?: number;
  reason?: string;
}

/**
 * Validate that the proposed layout keeps the driver (or, while they are outside, an
 * entering driver), the helm and at least one door edge connected. Doors live on the
 * edge layer: the door "cell" is the interior cell beside a hull door opening, which
 * must be walkable and connected to the helm (or, while outside, reachable from the
 * door cell to the helm). Also returns a relocation target when the driver's current
 * cell has become solid.
 */
export function checkAccess(layout: Layout, driverCell: number | null, driverInside: boolean): AccessCheck {
  const helms = kindCells(layout, 'helm', 'cockpit');
  const doors = stationCells(layout, 'door');
  if (!helms.length) return { ok: false, reason: 'The helm would be lost.' };
  if (!doors.length) return { ok: false, reason: 'Every home needs a door.' };

  if (driverInside) {
    if (driverCell === null) return { ok: false, reason: 'The driver is not on the deck.' };
    let start = driverCell;
    let relocate: number | undefined;
    if (!walkableCell(layout, start)) {
      const target = nearestWalkable(layout, start);
      if (target === null) return { ok: false, reason: 'Nowhere left for the driver to stand.' };
      start = target; relocate = target;
    }
    const reach = reachableCells(layout, start);
    const helmOk = helms.some((h) => reach.has(h));
    const doorOk = doors.some((d) => reach.has(d));
    if (!helmOk) return { ok: false, reason: 'That would cut the driver off from the helm.' };
    if (!doorOk) return { ok: false, reason: 'That would cut the driver off from the door.' };
    return { ok: true, start, relocate };
  }

  // Driver is outside: entering through any door must still leave the helm reachable.
  for (const d of doors) {
    const reach = reachableCells(layout, d);
    if (helms.some((h) => reach.has(h))) return { ok: true, start: d };
  }
  return { ok: false, reason: 'That would cut the door off from the helm.' };
}
