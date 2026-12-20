// Fine navigation for the driver agent (M4): a NAV_SUB×NAV_SUB sub-grid over the active
// deck, cached A* over it, and circle-based collision resolution. The driver is a disc of
// DRIVER_RADIUS vehicle-local units that must stay inside the deck rectangle, clear of
// solid coarse cells and of driver-blocking edge walls. Pure functions over
// (Layout, EdgePlacement[]) — the Game builds one NavGrid per layout and reuses it.
import { CELL } from '../../core/constants';
import { EDGE } from '../../../content/index';
import {
  boundaryBetween,
  boundaryKey,
  cellIndex,
  cellX,
  cellY,
  type EdgePlacement,
  type Layout,
} from './layout';

/** Fine cells per coarse cell: one fine node is CELL / NAV_SUB = 3 local units across. */
export const NAV_SUB = 3;

/** Driver collision radius in vehicle-local units. */
export const DRIVER_RADIUS = 1.45;

/** An axis-aligned rectangle in vehicle-local coords (walls are degenerate: thin segments). */
interface Rect { x0: number; y0: number; x1: number; y1: number }

export interface NavGrid {
  w: number; h: number;              // coarse grid dims (from layout)
  cols: number; rows: number;        // fine grid dims = w*NAV_SUB, h*NAV_SUB
  nodeSize: number;                  // CELL / NAV_SUB
  pass: Uint8Array;                  // 1 if a driver centre may stand on this fine node, else 0
  slow: Uint8Array;                  // 1 if the fine node lies on a 'slow' coarse cell
  solids: { x0: number; y0: number; x1: number; y1: number }[]; // driver-solid coarse cell AABBs in local coords
  walls: { x0: number; y0: number; x1: number; y1: number }[];   // driver-blocking edge segments in local coords (thin walls)
  radius: number;
}

// ---- tuning constants ----

/** Waypoints closer than this to the driver's position are considered "already there". */
const PATH_EPS = 0.35;
/** Path cost multiplier for entering a fine node on a 'slow' coarse cell (≈ half walk speed). */
const SLOW_COST = 2;
/** Collision sub-step length. Must stay below 2·DRIVER_RADIUS ≈ 2.9 so a single sub-step
 *  can never jump across a thin wall (endpoints on both sides would each need radius
 *  clearance, i.e. a ≥ 2.9 step) or through a 9-unit solid cell. */
const MAX_SUBSTEP = 1;
/** Sub-step cap for pathological deltas; longer moves are scaled down instead of tunnelling. */
const MAX_SUBSTEPS = 32;

/**
 * Blocked boundary keys (`cell|side`) the grid was built from. Kept out of the exported
 * interface via a WeakMap (module-level transient state, per project convention) so the
 * documented NavGrid shape stays exactly as specified; findPath reads it for the
 * blocked-boundary rule. Grids not built by buildNav simply have no blocked keys — the
 * geometric wall test below still forbids crossing walls.
 */
const blockedOf = new WeakMap<NavGrid, Set<string>>();
const NO_BLOCKED: ReadonlySet<string> = new Set();

// ---- geometry helpers ----

/** Squared distance from point p to segment a→b. */
function distToSeg2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax, vy = by - ay;
  const l2 = vx * vx + vy * vy;
  let t = l2 > 0 ? ((px - ax) * vx + (py - ay) * vy) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - (ax + vx * t), dy = py - (ay + vy * t);
  return dx * dx + dy * dy;
}

/** Cross product of vectors (u) and (v). */
function cross(ux: number, uy: number, vx: number, vy: number): number {
  return ux * vy - uy * vx;
}

/** Is p on segment a→b (within epsilon; p may be an endpoint of the other segment)? */
function onSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): boolean {
  if (Math.abs(cross(bx - ax, by - ay, px - ax, py - ay)) > 1e-9) return false;
  return px >= Math.min(ax, bx) - 1e-9 && px <= Math.max(ax, bx) + 1e-9
      && py >= Math.min(ay, by) - 1e-9 && py <= Math.max(ay, by) + 1e-9;
}

/** Do segments a→b and c→d intersect? Touching counts (conservative for path checks). */
function segsCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): boolean {
  const d1 = cross(bx - ax, by - ay, cx - ax, cy - ay);
  const d2 = cross(bx - ax, by - ay, dx - ax, dy - ay);
  const d3 = cross(dx - cx, dy - cy, ax - cx, ay - cy);
  const d4 = cross(dx - cx, dy - cy, bx - cx, by - cy);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  return onSeg(ax, ay, cx, cy, dx, dy) || onSeg(bx, by, cx, cy, dx, dy)
      || onSeg(cx, cy, ax, ay, bx, by) || onSeg(dx, dy, ax, ay, bx, by);
}

/**
 * Does a driver disc of nav.radius at (x, y) fit? It must sit fully inside the deck
 * rectangle (the vehicle's outer wall), clear of every solid coarse cell, and clear of
 * every wall segment. Used for standability (fine node centres sit ≥ nodeSize/2 = 1.5
 * from every coarse boundary line, so walls never actually reject a node centre —
 * 1.5 > 1.45 — but sharing one test keeps pass[] and canStand consistent by construction).
 */
function circleFits(nav: NavGrid, x: number, y: number): boolean {
  const r = nav.radius;
  const hw = (nav.w * CELL) / 2, hh = (nav.h * CELL) / 2;
  if (x - r < -hw || x + r > hw || y - r < -hh || y + r > hh) return false;
  const r2 = r * r;
  for (const s of nav.solids) {
    const qx = Math.max(s.x0, Math.min(s.x1, x));
    const qy = Math.max(s.y0, Math.min(s.y1, y));
    const dx = x - qx, dy = y - qy;
    if (dx * dx + dy * dy < r2) return false;
  }
  for (const wall of nav.walls) {
    if (distToSeg2(x, y, wall.x0, wall.y0, wall.x1, wall.y1) < r2) return false;
  }
  return true;
}

/** Coarse cell coords of a fine node (fine nodes tile each coarse cell row-major). */
function coarseXY(nav: NavGrid, node: number): [number, number] {
  return [((node % nav.cols) / NAV_SUB) | 0, (((node / nav.cols) | 0) / NAV_SUB) | 0];
}

/**
 * May the driver walk the straight line between two fine nodes? Transitions inside one
 * coarse cell cannot meet a wall (walls lie exactly on coarse boundaries and node centres
 * sit 1.5 inside their cell). Otherwise every blocked boundary the segment crosses must
 * be refused: the shared boundary key for orthogonal steps, both crossed boundary keys
 * for diagonal steps (keeps blocked boundaries sealed even where no wall item provides
 * geometry), and — widened — no wall segment may be crossed, even diagonally.
 */
function transitionOk(nav: NavGrid, blocked: ReadonlySet<string>, a: number, b: number): boolean {
  const [axc, ayc] = coarseXY(nav, a);
  const [bxc, byc] = coarseXY(nav, b);
  if (axc === bxc && ayc === byc) return true;
  const ac = nodeCenter(nav, a), bc = nodeCenter(nav, b);
  if (axc !== bxc && ayc !== byc) {
    // Diagonal coarse step: the segment crosses one vertical and one horizontal boundary
    // line. Crossing points sit strictly between node centres (centres are odd multiples
    // of nodeSize/2, so they never land exactly on a row/column line) — each therefore
    // belongs to exactly one cell edge, whose canonical key must not be blocked.
    const hw = (nav.w * CELL) / 2, hh = (nav.h * CELL) / 2;
    const vx = (Math.max(axc, bxc) - nav.w / 2) * CELL; // boundary between the two columns
    const yAtV = ac.y + (bc.y - ac.y) * ((vx - ac.x) / (bc.x - ac.x));
    if (blocked.has(boundaryKey(cellIndex(Math.min(axc, bxc), Math.floor((yAtV + hh) / CELL)), 'e'))) return false;
    const hy = (Math.max(ayc, byc) - nav.h / 2) * CELL; // boundary between the two rows
    const xAtH = ac.x + (bc.x - ac.x) * ((hy - ac.y) / (bc.y - ac.y));
    if (blocked.has(boundaryKey(cellIndex(Math.floor((xAtH + hw) / CELL), Math.min(ayc, byc)), 's'))) return false;
  } else {
    const key = boundaryBetween(cellIndex(axc, ayc), cellIndex(bxc, byc), nav.w, nav.h);
    if (key && blocked.has(key)) return false;
  }
  const minx = Math.min(ac.x, bc.x), maxx = Math.max(ac.x, bc.x);
  const miny = Math.min(ac.y, bc.y), maxy = Math.max(ac.y, bc.y);
  for (const wall of nav.walls) {
    if (Math.max(wall.x0, wall.x1) < minx || Math.min(wall.x0, wall.x1) > maxx) continue;
    if (Math.max(wall.y0, wall.y1) < miny || Math.min(wall.y0, wall.y1) > maxy) continue;
    if (segsCross(ac.x, ac.y, bc.x, bc.y, wall.x0, wall.y0, wall.x1, wall.y1)) return false;
  }
  return true;
}

/** Octile distance between fine nodes in local units — admissible for 8-way steps. */
function octile(nav: NavGrid, a: number, b: number): number {
  const dx = Math.abs((a % nav.cols) - (b % nav.cols));
  const dy = Math.abs(((a / nav.cols) | 0) - ((b / nav.cols) | 0));
  return nav.nodeSize * (dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy));
}

/** 8-connected neighbourhood as (dx, dy) fine-cell steps. */
const DIRS: [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

/** Binary min-heap of (id, priority) for A*. Stale entries are tolerated and skipped
 *  through the closed set (lazy deletion) instead of a decrease-key operation. */
class MinHeap {
  private ids: number[] = [];
  private pri: number[] = [];

  get size(): number { return this.ids.length; }

  push(id: number, pri: number): void {
    this.ids.push(id);
    this.pri.push(pri);
    let i = this.ids.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.pri[p] <= this.pri[i]) break;
      this.swap(i, p);
      i = p;
    }
  }

  /** Removes and returns the id with the lowest priority (call only while size > 0). */
  pop(): number {
    const top = this.ids[0];
    const id = this.ids.pop()!, pri = this.pri.pop()!;
    if (this.ids.length > 0) {
      this.ids[0] = id;
      this.pri[0] = pri;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < this.ids.length && this.pri[l] < this.pri[m]) m = l;
        if (r < this.ids.length && this.pri[r] < this.pri[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    const id = this.ids[a]; this.ids[a] = this.ids[b]; this.ids[b] = id;
    const pri = this.pri[a]; this.pri[a] = this.pri[b]; this.pri[b] = pri;
  }
}

// ---- grid construction ----

export function buildNav(layout: Layout, edgeLayer: EdgePlacement[]): NavGrid {
  const w = layout.w, h = layout.h;
  const cols = w * NAV_SUB, rows = h * NAV_SUB;
  const nodeSize = CELL / NAV_SUB;

  // Solid coarse cells: one AABB per 'block' cell exactly (parts may cover several).
  const solids: Rect[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (layout.walkableAt(x, y) !== 'block') continue;
    solids.push({
      x0: (x - w / 2) * CELL, y0: (y - h / 2) * CELL,
      x1: (x + 1 - w / 2) * CELL, y1: (y + 1 - h / 2) * CELL,
    });
  }

  // Driver-blocking edge items become thin wall segments on their cell boundary. Same
  // filters as computeLayout's blockedEdges, plus the interior-boundary check from
  // placeEdge/validBoundary: a boundary on the deck rim is already covered by the
  // deck-rectangle constraint. Deduped by canonical key.
  const walls: Rect[] = [];
  const seenWalls = new Set<string>();
  for (const e of edgeLayer) {
    const def = EDGE[e.id];
    if (!def || !def.blocksDriver) continue;
    if (e.side !== 'e' && e.side !== 's') continue;
    const cx = cellX(e.cell), cy = cellY(e.cell);
    if (e.side === 'e') {
      if (cx < 0 || cy < 0 || cx + 1 >= w || cy >= h) continue;
      const key = boundaryKey(e.cell, 'e');
      if (seenWalls.has(key)) continue;
      seenWalls.add(key);
      const wx = (cx + 1 - w / 2) * CELL; // boundary between (cx,cy) and (cx+1,cy)
      walls.push({ x0: wx, y0: (cy - h / 2) * CELL, x1: wx, y1: (cy + 1 - h / 2) * CELL });
    } else {
      if (cx < 0 || cy < 0 || cx >= w || cy + 1 >= h) continue;
      const key = boundaryKey(e.cell, 's');
      if (seenWalls.has(key)) continue;
      seenWalls.add(key);
      const wy = (cy + 1 - h / 2) * CELL; // boundary between (cx,cy) and (cx,cy+1)
      walls.push({ x0: (cx - w / 2) * CELL, y0: wy, x1: (cx + 1 - w / 2) * CELL, y1: wy });
    }
  }

  const nav: NavGrid = {
    w, h, cols, rows, nodeSize,
    pass: new Uint8Array(cols * rows),
    slow: new Uint8Array(cols * rows),
    solids, walls,
    radius: DRIVER_RADIUS,
  };
  const hw = (w * CELL) / 2, hh = (h * CELL) / 2;
  for (let fy = 0; fy < rows; fy++) for (let fx = 0; fx < cols; fx++) {
    const i = fy * cols + fx;
    nav.slow[i] = layout.walkableAt((fx / NAV_SUB) | 0, (fy / NAV_SUB) | 0) === 'slow' ? 1 : 0;
    // Fine node centres sit at odd multiples of nodeSize/2 (1.5, 4.5, 7.5 within each
    // coarse cell), so a node centre is ≥ 1.5 from every wall — circleFits' wall clause
    // never fires here; it is included so pass[] and canStand share one derivation.
    nav.pass[i] = circleFits(nav, (fx + 0.5) * nodeSize - hw, (fy + 0.5) * nodeSize - hh) ? 1 : 0;
  }
  blockedOf.set(nav, layout.blockedEdges);
  return nav;
}

// ---- grid queries ----

/** Fine node index for a local point, -1 if outside the deck. */
export function nodeAt(nav: NavGrid, x: number, y: number): number {
  const fx = Math.floor((x + (nav.w * CELL) / 2) / nav.nodeSize);
  const fy = Math.floor((y + (nav.h * CELL) / 2) / nav.nodeSize);
  if (fx < 0 || fy < 0 || fx >= nav.cols || fy >= nav.rows) return -1;
  return fy * nav.cols + fx;
}

/** Local centre of a fine node: (fx + 0.5) * nodeSize - w * CELL / 2 (same for y). */
export function nodeCenter(nav: NavGrid, node: number): { x: number; y: number } {
  const fx = node % nav.cols, fy = (node / nav.cols) | 0;
  return { x: (fx + 0.5) * nav.nodeSize - (nav.w * CELL) / 2, y: (fy + 0.5) * nav.nodeSize - (nav.h * CELL) / 2 };
}

export function isStandable(nav: NavGrid, node: number): boolean {
  return node >= 0 && node < nav.cols * nav.rows && nav.pass[node] === 1;
}

/** Can the driver circle at this local point fit (deck + solids + walls)? */
export function canStand(nav: NavGrid, x: number, y: number): boolean {
  return circleFits(nav, x, y);
}

/** Nearest standable fine node to a local point (Euclidean over node centres), or -1. */
function nearestStandNode(nav: NavGrid, x: number, y: number): number {
  const hw = (nav.w * CELL) / 2, hh = (nav.h * CELL) / 2;
  let best = -1, bd = Infinity;
  const n = nav.cols * nav.rows;
  for (let i = 0; i < n; i++) {
    if (nav.pass[i] !== 1) continue;
    const dx = ((i % nav.cols) + 0.5) * nav.nodeSize - hw - x;
    const dy = (((i / nav.cols) | 0) + 0.5) * nav.nodeSize - hh - y;
    const d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** Local centre of the standable fine node nearest to the point, or null if none. */
export function nearestStandPoint(nav: NavGrid, x: number, y: number): { x: number; y: number } | null {
  const node = nearestStandNode(nav, x, y);
  return node < 0 ? null : nodeCenter(nav, node);
}

// ---- pathfinding ----

/**
 * A* over the 8-connected fine grid. Start/goal snap to the nearest standable node.
 * Returns the points to walk through in order — the snapped node centres, then the exact
 * `to` when it is standable (else the goal node centre, which is the nearest standable
 * point to `to`) — never including `from` itself. [] when already within PATH_EPS of the
 * final point, null when no path exists. Diagonal steps require both orthogonal
 * neighbours (no corner cutting) and must not cross a blocked boundary or wall segment.
 */
export function findPath(nav: NavGrid, from: { x: number; y: number }, to: { x: number; y: number }): { x: number; y: number }[] | null {
  const start = nearestStandNode(nav, from.x, from.y);
  const goal = nearestStandNode(nav, to.x, to.y);
  if (start < 0 || goal < 0) return null;
  const toFits = circleFits(nav, to.x, to.y);
  const finalPt = toFits ? { x: to.x, y: to.y } : nodeCenter(nav, goal);
  if (Math.hypot(finalPt.x - from.x, finalPt.y - from.y) < PATH_EPS) return [];
  if (start === goal) {
    // Same fine node: walk straight to the final point — unless `from` is already on it
    // (only possible when the snapped centre coincides with an unstandable `to`).
    const atFinal = Math.abs(finalPt.x - from.x) < 1e-6 && Math.abs(finalPt.y - from.y) < 1e-6;
    return atFinal ? [] : [finalPt];
  }

  const blocked = blockedOf.get(nav) ?? NO_BLOCKED;
  const n = nav.cols * nav.rows;
  const g = new Float64Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const heap = new MinHeap();
  g[start] = 0;
  heap.push(start, octile(nav, start, goal));
  let found = false;
  while (heap.size > 0) {
    const cur = heap.pop();
    if (closed[cur] === 1) continue; // stale heap entry
    closed[cur] = 1;
    if (cur === goal) { found = true; break; }
    const fx = cur % nav.cols, fy = (cur / nav.cols) | 0;
    const gCur = g[cur];
    for (const [dx, dy] of DIRS) {
      const nx = fx + dx, ny = fy + dy;
      if (nx < 0 || ny < 0 || nx >= nav.cols || ny >= nav.rows) continue;
      const next = ny * nav.cols + nx;
      if (closed[next] === 1 || nav.pass[next] !== 1) continue;
      const diag = dx !== 0 && dy !== 0;
      // No corner cutting: both orthogonal neighbours of a diagonal step must be standable.
      if (diag && (nav.pass[fy * nav.cols + nx] !== 1 || nav.pass[ny * nav.cols + fx] !== 1)) continue;
      if (!transitionOk(nav, blocked, cur, next)) continue;
      const step = nav.nodeSize * (diag ? Math.SQRT2 : 1) * (nav.slow[next] === 1 ? SLOW_COST : 1);
      const ng = gCur + step;
      if (ng < g[next]) {
        g[next] = ng;
        came[next] = cur;
        heap.push(next, ng + octile(nav, next, goal));
      }
    }
  }
  if (!found) return null;

  const pts: { x: number; y: number }[] = [];
  for (let node = goal; node !== -1; node = came[node]) pts.push(nodeCenter(nav, node));
  pts.reverse(); // [startNode, ..., goalNode] centres; the first is the snap-to-grid step
  // When `from` already sits exactly on the start node centre, that first hop is a
  // zero-length step back onto `from` — drop it so `from` is never part of the path.
  if (Math.abs(pts[0].x - from.x) < 1e-6 && Math.abs(pts[0].y - from.y) < 1e-6) pts.shift();
  if (toFits && (Math.abs(to.x - pts[pts.length - 1].x) > 1e-6 || Math.abs(to.y - pts[pts.length - 1].y) > 1e-6)) {
    pts.push({ x: to.x, y: to.y });
  }
  return pts;
}

// ---- movement ----

/**
 * Axis-separated sliding: move by (dx, dy) in sub-steps of at most MAX_SUBSTEP, trying X
 * then Y at each sub-step and keeping an axis only if the resulting circle position fits.
 * `hit` is true when any axis attempt was rejected. Sub-stepping keeps thin walls and
 * solid cells tunnel-free; deltas longer than MAX_SUBSTEPS * MAX_SUBSTEP local units are
 * scaled down (far beyond the per-frame deltas a driver produces).
 */
export function resolveMove(nav: NavGrid, x: number, y: number, dx: number, dy: number): { x: number; y: number; hit: boolean } {
  let cx = x, cy = y;
  let hit = false;
  const len = Math.hypot(dx, dy);
  if (len > 0) {
    const steps = Math.min(MAX_SUBSTEPS, Math.ceil(len / MAX_SUBSTEP));
    const sx = dx / steps, sy = dy / steps;
    for (let i = 0; i < steps; i++) {
      if (sx !== 0) {
        const nx = cx + sx;
        if (circleFits(nav, nx, cy)) cx = nx;
        else hit = true;
      }
      if (sy !== 0) {
        const ny = cy + sy;
        if (circleFits(nav, cx, ny)) cy = ny;
        else hit = true;
      }
    }
  }
  return { x: cx, y: cy, hit };
}
