// Workshop actions: installing / moving / salvaging parts, building locomotion & frames, expanding the chassis.
// Finished parts live in the locker between blueprint and installation; see engine.ts for the Game fields.
import type { Game } from '../../engine';
import type { PartSource } from '../../core/types';
import { Cost, EDGE, FRAME, GRID_MAX_H, GRID_MAX_W, LOCO, MOD, alcoveCost, canExpand, expandCost, frameSupport, partSite } from '../../../content/index';
import { sfx } from '../../sfx';
import { satisfyProjectItem, shiftProjectForExpansion } from './project';
import { validSiteFor } from './workOrder';
import { anchorAfterExpansion, cellX, cellY, coveredCells, fpOf, computeLayout, checkAccess, siteShapeRefusal, type EdgePlacement, type Layout } from './layout';
import { ensureDoorEdge, pruneEdges } from './edges';
import { shiftDressingForWidth } from './dressing';


/**
 * Repair a loaded layout. Unknown/overlapping/out-of-deck footprints are returned to
 * the locker (cockpit keeps priority), and orphan/duplicate edge items are dropped. A
 * damaged save with no door edge gets a free replacement on a walkable hull cell.
 * Current v14 saves that fit round-trip untouched.
 */
export function repairLayout(g: Game): number {
  const candidates: { idx: number; id: string; rot: number; cells: number[]; from: PartSource | undefined }[] = [];
  for (let i = 0; i < GRID_MAX_W * GRID_MAX_H; i++) {
    const id = g.grid[i];
    if (!id) continue;
    const def = MOD[id];
    if (!def) continue;
    const rot = (g.gridRot[i] ?? 0) & 3;
    const cells = coveredCells(cellX(i), cellY(i), fpOf(def, rot));
    candidates.push({ idx: i, id, rot, cells, from: g.gridFrom[i] });
  }
  candidates.sort((a, b) => {
    const pa = a.id === 'cockpit' ? 0 : 1;
    const pb = b.id === 'cockpit' ? 0 : 1;
    return pa - pb || a.idx - b.idx;
  });
  const nextGrid: (string | null)[] = new Array(GRID_MAX_W * GRID_MAX_H).fill(null);
  const nextRot: Record<number, number> = {};
  const nextFrom: Record<number, PartSource> = {};
  const claimed = new Set<number>();
  let dropped = 0;
  const inActive = (idx: number) => {
    const x = cellX(idx), y = cellY(idx);
    return x >= 0 && y >= 0 && x < g.gridW && y < g.gridH;
  };
  for (const c of candidates) {
    const fits = c.cells.every((cell) => inActive(cell) && !claimed.has(cell));
    if (fits) {
      for (const cell of c.cells) claimed.add(cell);
      nextGrid[c.idx] = c.id;
      nextRot[c.idx] = c.rot;
      if (c.from) nextFrom[c.idx] = c.from;
    } else {
      g.locker[c.id] = (g.locker[c.id] ?? 0) + 1;
      if (c.from) g.lockerFrom[c.id] = c.from;
      dropped++;
    }
  }
  g.grid = nextGrid;
  g.gridRot = nextRot;
  g.gridFrom = nextFrom;
  pruneEdges(g);
  ensureDoorEdge(g);
  return dropped;
}

/** Most-recently handled part ids, most-recent-first, cap 8. Used by the catalogue. */
export function noteRecent(g: Game, id: string) {
  g.recentParts = g.recentParts.filter((x) => x !== id);
  g.recentParts.unshift(id);
  if (g.recentParts.length > 8) g.recentParts.length = 8;
}

/** M6 fabrication: the recipe used to make a finished part into the locker. Known blueprints
 *  use the efficient `recipe` (defaulting to the part's normal cost); critical parts without
 *  their blueprint fall back to the always-available `fallbackRecipe` (improvised, costlier). */
export function craftCostFor(g: Game, id: string): { cost: Cost; improvised: boolean } | null {
  const d = MOD[id];
  if (!d || d.cat === 'core') return null;
  if (g.known.includes(id)) return { cost: d.recipe ?? d.cost, improvised: false };
  if (d.fallbackRecipe) return { cost: d.fallbackRecipe, improvised: true };
  return null;
}

/** Craft one finished part into the locker (never auto-sold, never fitted). */
export function craftPart(g: Game, id: string): boolean {
  const d = MOD[id];
  if (!d) { g.lastPlaceError = 'Unknown part.'; return false; }
  if (d.cat === 'core') { g.lastPlaceError = 'The cockpit is the heart of the home and cannot be crafted.'; return false; }
  const c = craftCostFor(g, id);
  if (!c) { g.lastPlaceError = 'That blueprint has not been found yet.'; return false; }
  if (!g.canAfford(c.cost)) { g.lastPlaceError = 'Not enough materials to craft that part.'; return false; }
  g.pay(c.cost);
  g.locker[id] = (g.locker[id] ?? 0) + 1;
  g.lockerFrom[id] = 'crafted';
  noteRecent(g, id);
  g.lastPlaceError = null;
  sfx('buy', 0.9);
  g.addLog(c.improvised
    ? `🛠️ Crafted ${d.name} with an improvised recipe — find the blueprint for the efficient one.`
    : `🛠️ Crafted ${d.name} into the locker.`, '#7fd1e8');
  return true;
}

interface Board {
  grid: (string | null)[];
  gridRot: Record<number, number>;
  gridFrom: Record<number, PartSource>;
}

function cloneBoard(g: Game): Board {
  return { grid: g.grid.slice(), gridRot: { ...g.gridRot }, gridFrom: { ...g.gridFrom } };
}

function clearFootprintIn(b: Board, idx: number): void {
  const id = b.grid[idx] ?? null;
  if (!id) return;
  const def = MOD[id];
  if (!def) return;
  const rot = b.gridRot[idx] ?? 0;
  for (const c of coveredCells(cellX(idx), cellY(idx), fpOf(def, rot))) {
    b.grid[c] = null;
    delete b.gridRot[c];
    delete b.gridFrom[c];
  }
  delete b.gridRot[idx];
  delete b.gridFrom[idx];
}

function putAnchor(b: Board, idx: number, id: string, rot: number, from: PartSource | undefined): void {
  b.grid[idx] = id;
  b.gridRot[idx] = rot;
  if (from !== undefined) b.gridFrom[idx] = from;
  else delete b.gridFrom[idx];
}

/** Validate a proposed board and the driver/helm/door connection. */
function validateBoard(g: Game, board: Board, rotDriverCell: number | null = g.driverCell()): { layout: Layout; reason?: string } {
  const layout = computeLayout(board.grid, board.gridRot, g.gridW, g.gridH, g.edgeLayer);
  if (layout.overlaps.length) return { layout, reason: 'Parts would overlap.' };
  const access = checkAccess(layout, rotDriverCell, g.av.inside);
  return access.ok ? { layout } : { layout, reason: access.reason };
}

function applyBoard(g: Game, b: Board): void {
  g.grid = b.grid;
  g.gridRot = b.gridRot;
  g.gridFrom = b.gridFrom;
}

/** Release every covered cell of the part anchored at `idx` (and the anchor itself). */
export function releaseFootprint(g: Game, idx: number) {
  const id = g.grid[idx] ?? null;
  if (!id) return;
  const def = MOD[id];
  if (!def) return;
  const rot = g.gridRot[idx] ?? 0;
  const fp = fpOf(def, rot);
  for (const c of coveredCells(cellX(idx), cellY(idx), fp)) {
    g.grid[c] = null;
    delete g.gridRot[c];
    delete g.gridFrom[c];
  }
  g.grid[idx] = null;
  delete g.gridRot[idx];
  delete g.gridFrom[idx];
}

/** Cell indices covered by the part anchored at `idx` (uses gridRot). */
export function footprintIdxList(g: Game, idx: number): number[] {
  const id = g.grid[idx] ?? null;
  if (!id) return [];
  const def = MOD[id];
  if (!def) return [];
  const rot = g.gridRot[idx] ?? 0;
  return coveredCells(cellX(idx), cellY(idx), fpOf(def, rot));
}

/**
 * Readable refusal for fitting `id` at `idx`/`rot`, naming the real reason rather than a
 * generic "no room": off the deck, a footprint that would hang off, an exterior part
 * away from the hull edge, or an occupied/overlapping footprint. Null when the site
 * would pass validSiteFor. Boolean site validity still lives in workOrder.validSiteFor;
 * this is message quality only.
 */
export function siteRefusal(g: Game, idx: number, id: string, rot: number = 0): string | null {
  const shape = siteShapeRefusal(g, idx, id, rot);
  if (shape) return shape;
  if (!g.layoutCache) g.recomputeLayout();
  const layout = g.layoutCache!;
  const fp = fpOf(MOD[id], rot);
  const gx = cellX(idx), gy = cellY(idx);
  const blocked = (cell: number) => !!g.grid[cell] || !layout.isFree(cell);
  for (const c of coveredCells(gx, gy, fp)) {
    if (blocked(c)) return 'There is no room for that footprint there.';
  }
  return null;
}

export function placeModule(g: Game, idx: number, id: string, rot: number = 0) {
  const d = MOD[id];
  if (!d) { g.lastPlaceError = 'Unknown part.'; return false; }
  if (g.grid[idx]) { g.lastPlaceError = 'That fitting site is already occupied.'; return false; }
  if (!g.known.includes(id)) { g.lastPlaceError = 'That blueprint is not known yet.'; return false; }
  if (!g.canAfford(d.cost)) { g.lastPlaceError = 'Not enough materials for that part.'; return false; }
  if (!validSiteFor(g, idx, id, rot)) {
    g.lastPlaceError = siteRefusal(g, idx, id, rot) ?? 'There is no room for that footprint there.';
    return false;
  }
  const board = cloneBoard(g);
  putAnchor(board, idx, id, rot, 'crafted');
  const checked = validateBoard(g, board);
  if (checked.reason) { g.lastPlaceError = checked.reason; return false; }
  g.pay(d.cost);
  applyBoard(g, board);
  g.computeStats();
  g.relocateDriver();
  g.lastPlaceError = null;
  noteRecent(g, id);
  sfx('buy');
  satisfyProjectItem(g, 'module', id, idx);
  return true;
}

/** Install one finished part from the locker at an empty site that suits it. No blueprint required. */
export function installPart(g: Game, idx: number, id: string, rot: number = 0) {
  const d = MOD[id];
  if (!d) { g.lastPlaceError = 'Unknown part.'; return false; }
  if ((g.locker[id] ?? 0) <= 0) { g.lastPlaceError = 'That part is not in the locker.'; return false; }
  if (!validSiteFor(g, idx, id, rot)) {
    g.lastPlaceError = siteRefusal(g, idx, id, rot) ?? 'There is no room for that footprint there.';
    return false;
  }
  const board = cloneBoard(g);
  const from = g.lockerFrom[id] ?? 'crafted';
  putAnchor(board, idx, id, rot, from);
  const checked = validateBoard(g, board);
  if (checked.reason) { g.lastPlaceError = checked.reason; return false; }
  g.locker[id]--;
  if (g.locker[id] <= 0) {
    delete g.locker[id];
    delete g.lockerFrom[id];
  }
  applyBoard(g, board);
  g.computeStats();
  g.relocateDriver();
  g.lastPlaceError = null;
  noteRecent(g, id);
  sfx('pick');
  // Installing a locker copy satisfies a matching project item exactly like a direct place would.
  satisfyProjectItem(g, 'module', id, idx);
  return true;
}

/** Free removal of a fitted part back to the locker. Never auto-sold, no refund. */
export function unfitModule(g: Game, idx: number) {
  const id = g.grid[idx];
  if (!id) { g.lastPlaceError = 'Nothing is fitted there.'; return false; }
  if (id === 'cockpit') { g.lastPlaceError = 'The cockpit is the heart of the home and cannot be removed.'; return false; }
  g.locker[id] = (g.locker[id] ?? 0) + 1;
  g.lockerFrom[id] = g.gridFrom[idx] ?? 'crafted';
  releaseFootprint(g, idx);
  g.computeStats();
  g.relocateDriver();
  noteRecent(g, id);
  sfx('pop', 0.7);
  return true;
}

/** Half-yield of a part's build cost, already halved: pass straight to g.refund(yield, 1). */
export function salvageYield(id: string): Cost {
  const d = MOD[id];
  if (!d) return {};
  const out: Cost = {};
  for (const [k, v] of Object.entries(d.cost)) out[k] = Math.floor((v as number) * 0.5);
  return out;
}

/** Deliberate salvage of a fitted part: refunds half its build cost to the hold. */
export function salvageModule(g: Game, idx: number) {
  const id = g.grid[idx];
  if (!id) { g.lastPlaceError = 'Nothing is fitted there to salvage.'; return false; }
  if (id === 'cockpit') { g.lastPlaceError = 'The cockpit cannot be salvaged; it is the heart of the home.'; return false; }
  g.refund(MOD[id].cost, 0.5);
  releaseFootprint(g, idx);
  g.computeStats();
  g.relocateDriver();
  noteRecent(g, id);
  sfx('pop', 0.7);
  return true;
}

/** Salvage one copy of a part straight from the locker for half its build cost. */
export function salvageLockerPart(g: Game, id: string) {
  if ((g.locker[id] ?? 0) <= 0) { g.lastPlaceError = 'That part is not in the locker.'; return false; }
  const d = MOD[id];
  if (!d) { g.lastPlaceError = 'Unknown part.'; return false; }
  g.refund(MOD[id].cost, 0.5);
  g.locker[id]--;
  if (g.locker[id] <= 0) {
    delete g.locker[id];
    delete g.lockerFrom[id];
  }
  g.computeStats();
  noteRecent(g, id);
  sfx('pop', 0.7);
  return true;
}

/** The anchor of the part covering `cell` (or the cell itself when it is an anchor). */
function anchorOf(g: Game, cell: number): number | null {
  if (!g.layoutCache) g.recomputeLayout();
  const owner = g.layoutCache!.occupancy.get(cell);
  if (owner !== undefined) return owner;
  return g.grid[cell] ? cell : null;
}

/**
 * Move/swap parts. 1×1 parts may swap; multi-cell parts move as a whole footprint (and
 * may use `rot` to rotate). The destination may lie inside the moving part's own old
 * footprint; other parts' footprints block it. Reachability and the driver are checked
 * against the proposed layout before anything is committed.
 */
export function moveModule(g: Game, from: number, to: number, rot?: number): boolean {
  if (from === to || from < 0 || to < 0 || from >= GRID_MAX_W * GRID_MAX_H || to >= GRID_MAX_W * GRID_MAX_H) return false;
  if (!g.layoutCache) g.recomputeLayout();
  const fromIdx = anchorOf(g, from);
  if (fromIdx === null) return false;
  const toOwner = g.layoutCache!.occupancy.get(to);
  const a = g.grid[fromIdx];
  if (!a) return false;
  const aDef = MOD[a];
  const b = g.grid[to] ?? null;
  const bDef = b ? MOD[b] : null;
  const ra = ((rot !== undefined ? rot : (g.gridRot[fromIdx] ?? 0)) & 3);
  if (rot !== undefined && ![0, 1, 2, 3].includes(rot)) { g.lastPlaceError = 'That rotation is not valid.'; return false; }
  if (b && !bDef) return false;
  // Multi-cell parts do not swap with another part; move them into free space or rotate.
  const fpA = fpOf(aDef, ra);
  const fpB = bDef ? fpOf(bDef, (g.gridRot[to] ?? 0)) : null;
  const multiA = fpA.w * fpA.h > 1;
  const multiB = !!fpB && fpB.w * fpB.h > 1;
  // Site-shape refusals first: dragging an edge part off the hull names the hull edge
  // (or the hang-off), and a swap also names the part that cannot take the old site.
  const aShape = siteShapeRefusal(g, to, a, ra);
  if (aShape) { g.lastPlaceError = aShape; return false; }
  if (b) {
    const bShape = siteShapeRefusal(g, fromIdx, b, g.gridRot[to] ?? 0);
    if (bShape) { g.lastPlaceError = bShape; return false; }
  }
  if (b && (multiA || multiB)) {
    g.lastPlaceError = 'Move or rotate a large part into free space instead of swapping it.';
    return false;
  }
  if (toOwner !== undefined && toOwner !== fromIdx && !g.grid[to]) {
    g.lastPlaceError = 'That spot is inside another part.'; return false;
  }
  const board = cloneBoard(g);
  const aFromSource: PartSource | undefined = g.gridFrom[fromIdx];
  const bFromSource: PartSource | undefined = b ? g.gridFrom[to] : undefined;
  clearFootprintIn(board, fromIdx);
  if (b) clearFootprintIn(board, to);
  putAnchor(board, to, a, ra, aFromSource);
  if (b) putAnchor(board, fromIdx, b, g.gridRot[to] ?? 0, bFromSource);
  const checked = validateBoard(g, board);
  if (checked.reason) { g.lastPlaceError = checked.reason; return false; }
  applyBoard(g, board);
  g.computeStats();
  g.relocateDriver();
  g.lastPlaceError = null;
  return true;
}

/** Rotate a fitted part in place (the anchor stays; the footprint rotates). */
export function rotateModule(g: Game, idx: number, rot: number): boolean {
  if (idx < 0 || idx >= GRID_MAX_W * GRID_MAX_H) return false;
  if (![0, 1, 2, 3].includes(rot)) { g.lastPlaceError = 'That rotation is not valid.'; return false; }
  if (!g.layoutCache) g.recomputeLayout();
  const anchor = anchorOf(g, idx);
  if (anchor === null) return false;
  const id = g.grid[anchor];
  if (!id) return false;
  const def = MOD[id];
  if (!def) return false;
  if ((g.gridRot[anchor] ?? 0) === rot) return false;
  const shape = siteShapeRefusal(g, anchor, id, rot);
  if (shape) { g.lastPlaceError = shape; return false; }
  const board = cloneBoard(g);
  const from = g.gridFrom[anchor];
  clearFootprintIn(board, anchor);
  putAnchor(board, anchor, id, rot, from);
  const checked = validateBoard(g, board);
  if (checked.reason) { g.lastPlaceError = checked.reason; return false; }
  applyBoard(g, board);
  g.computeStats();
  g.relocateDriver();
  g.lastPlaceError = null;
  return true;
}

export function buildLoco(g: Game, id: string) {
  const L = LOCO[id];
  if (g.ownedLocos.includes(id)) { g.loco = id; g.computeStats(); satisfyProjectItem(g, 'loco', id); return true; }
  if (!g.known.includes(id) || !g.canAfford(L.cost)) return false;
  g.pay(L.cost); g.ownedLocos.push(id); g.loco = id; g.computeStats();
  sfx('buy'); g.addLog(`New locomotion: ${L.name}!`, '#2ecc71');
  satisfyProjectItem(g, 'loco', id);
  return true;
}

export function buildFrame(g: Game, id: string) {
  const F = FRAME[id];
  if (!F) return false;
  // Frames are the support limit: a lighter frame cannot carry a home that has outgrown it.
  const support = frameSupport(id);
  if (g.gridW * g.gridH > support) {
    g.lastPlaceError = `The ${F.name} can only carry ${support} tiles; this home is ${g.gridW * g.gridH}.`;
    return false;
  }
  if (g.ownedFrames.includes(id)) { g.frame = id; g.computeStats(); satisfyProjectItem(g, 'frame', id); return true; }
  if (!g.known.includes(id) || !g.canAfford(F.cost)) return false;
  g.pay(F.cost); g.ownedFrames.push(id); g.frame = id; g.computeStats();
  sfx('buy'); g.addLog(`Rebuilt the chassis as a ${F.name}!`, '#2ecc71');
  satisfyProjectItem(g, 'frame', id);
  return true;
}

/** Short visual feedback for a completed expansion (no timer/failure state; purely cosmetic). */
function stageExpansion(g: Game, dir: 'w' | 'h', alcove: boolean): void {
  g.expandFxT = 1.6;
  g.expandFxDir = dir;
  g.shake(1.4);
  const cells: number[] = [];
  if (dir === 'w') for (let y = 0; y < g.gridH; y++) cells.push(g.cellIndex(0, y));
  else for (let x = 0; x < g.gridW; x++) cells.push(g.cellIndex(x, g.gridH - 1));
  for (const cell of cells) {
    const p = g.cellLocal(cell);
    const w = g.toWorld(p.x, p.y);
    g.burst(w.x, w.y, 5, ['#d9c08a', '#c2a878', '#e8dcc0', '#a89270'], 38, 0.75, 1.3);
    g.burst(w.x, w.y, 2, ['#ffffff', '#ffd166'], 26, 0.5, 1.0);
  }
  g.popup(g.v.x, g.v.y - g.hh - 12, alcove ? 'ALCOVE GROWN' : 'DECK EXPANDED', '#ffd166');
}

/**
 * Move fitted parts across a growth. Width growth ('w' / alcove) adds a new rear column
 * at x=0, so ordinary parts shift right by one; height growth ('h') appends a bottom row,
 * so ordinary parts stay put. Exterior parts follow the hull wall they hang on: one
 * touching the old rear hull stays at x=0 on the new rear wall, one touching the old
 * bottom hull moves down one row with the new bottom edge; a corner part keeps both
 * walls. Rotation and provenance travel with each anchor, and the new column/row is
 * empty, so nothing overlaps.
 */
function remapModulesForExpansion(g: Game, dir: 'w' | 'h'): void {
  const nextGrid: (string | null)[] = new Array(GRID_MAX_W * GRID_MAX_H).fill(null);
  const nextRot: Record<number, number> = {};
  const nextFrom: Record<number, PartSource> = {};
  const seen = new Set<number>();
  for (let y = 0; y < g.gridH; y++) {
    for (let x = 0; x < g.gridW; x++) {
      const idx = g.cellIndex(x, y);
      if (seen.has(idx)) continue;
      const id = g.grid[idx];
      if (!id) continue;
      const def = MOD[id];
      if (!def) continue;
      const rot = (g.gridRot[idx] ?? 0) & 3;
      const fp = fpOf(def, rot);
      for (const c of coveredCells(x, y, fp)) seen.add(c);
      const target = anchorAfterExpansion(x, y, fp, partSite(def) === 'exterior', dir, g.gridW, g.gridH);
      const to = g.cellIndex(target.x, target.y);
      nextGrid[to] = id;
      nextRot[to] = rot;
      const from = g.gridFrom[idx];
      if (from !== undefined) nextFrom[to] = from;
    }
  }
  g.grid = nextGrid;
  g.gridRot = nextRot;
  g.gridFrom = nextFrom;
}

/**
 * Remap edge placements across an expansion. 'w' adds a new rear column at x=0
 * (existing cells shift +1): interior edges and all non-rear-hull edges shift with
 * them, while a door/window on the old rear (west) hull stays on the new rear hull in
 * the same row. 'h' adds a new bottom row: a door/window on the old south hull moves to
 * the new bottom row. This is what keeps a rear door usable after growing.
 */
function remapEdgesForExpansion(g: Game, dir: 'w' | 'h'): void {
  if (dir === 'w') {
    g.edgeLayer = g.edgeLayer.map((e) => {
      const x = cellX(e.cell), y = cellY(e.cell);
      const kind = EDGE[e.id]?.kind;
      if ((kind === 'door' || kind === 'window') && e.side === 'w' && x === 0) {
        return { ...e, cell: y * GRID_MAX_W };
      }
      return { ...e, cell: e.cell + 1 };
    });
    return;
  }
  const oldH = g.gridH;
  g.edgeLayer = g.edgeLayer.map((e) => {
    const x = cellX(e.cell), y = cellY(e.cell);
    const kind = EDGE[e.id]?.kind;
    if ((kind === 'door' || kind === 'window') && e.side === 's' && y === oldH - 1) {
      return { ...e, cell: oldH * GRID_MAX_W + x };
    }
    return e;
  });
}

/** Add a window on the new rear hull if a free row remains; returns true when added. */
function addRearWindow(g: Game): boolean {
  for (let y = 0; y < g.gridH; y++) {
    const cell = g.cellIndex(0, y);
    if (g.edgeLayer.some((e) => e.cell === cell && e.side === 'w')) continue;
    g.edgeLayer.push({ id: 'window', cell, side: 'w', from: 'crafted' } as EdgePlacement);
    return true;
  }
  return false;
}

/** Readable refusal when a frame or the 14×10 envelope stops growth. */
function growthBlocked(g: Game, dir: 'w' | 'h' | 'alcove'): boolean {
  if (canExpand(g, dir)) return false;
  const support = frameSupport(g.frame);
  if (dir === 'w' && g.gridW >= GRID_MAX_W) g.lastPlaceError = `The home is at its ${GRID_MAX_W}×${GRID_MAX_H} envelope.`;
  else if (dir === 'h' && g.gridH >= GRID_MAX_H) g.lastPlaceError = `The home is at its ${GRID_MAX_W}×${GRID_MAX_H} envelope.`;
  else g.lastPlaceError = `The ${FRAME[g.frame]?.name ?? 'frame'} can only carry ${support} tiles; this home would need ${(g.gridW + (dir === 'h' ? 0 : 1)) * (g.gridH + (dir === 'h' ? 1 : 0))}.`;
  return true;
}

export function expand(g: Game, dir: 'w' | 'h') {
  if (growthBlocked(g, dir)) return false;
  const c = expandCost(g.gridW, g.gridH);
  if (!g.canAfford(c)) return false;
  g.pay(c);
  if (dir === 'w') {
    remapModulesForExpansion(g, 'w');
    remapEdgesForExpansion(g, 'w');
    shiftDressingForWidth(g);
    shiftProjectForExpansion(g, 'w');
    g.gridW++;
  } else {
    remapModulesForExpansion(g, 'h');
    remapEdgesForExpansion(g, 'h');
    shiftProjectForExpansion(g, 'h');
    g.gridH++;
  }
  g.computeStats();
  g.relocateDriver();
  stageExpansion(g, dir, false);
  sfx('buy');
  g.addLog(`Chassis expanded to ${g.gridW}×${g.gridH}!`, '#2ecc71');
  satisfyProjectItem(g, 'expand', dir);
  return true;
}

/**
 * Build the rear alcove: the rear wall moves back one column (exactly like expand('w')),
 * a second window lights on the road in the new rear wall, and the other new bay stays
 * free floor. Tuned by alcoveCost so the first one is affordable around a first town visit.
 */
export function expandAlcove(g: Game) {
  if (growthBlocked(g, 'alcove')) return false;
  const c = alcoveCost(g.gridW, g.gridH);
  if (!g.canAfford(c)) return false;
  g.pay(c);
  remapModulesForExpansion(g, 'w');
  remapEdgesForExpansion(g, 'w');
  shiftDressingForWidth(g);
  shiftProjectForExpansion(g, 'w');
  g.gridW++;
  // A second window on the new rear hull; the floor bays stay open (no floor window).
  const windowAdded = addRearWindow(g);
  g.computeStats();
  g.relocateDriver();
  stageExpansion(g, 'w', true);
  sfx('buy');
  g.addLog(windowAdded
    ? `🪟 The rear wall moves back — a cozy ${g.gridW}×${g.gridH} alcove, and a second window lights the road.`
    : `The rear wall moves back — a cozy ${g.gridW}×${g.gridH} alcove.`, '#ffd166');
  satisfyProjectItem(g, 'alcove', 'alcove');
  return true;
}
