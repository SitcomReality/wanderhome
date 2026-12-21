// Fog of war: one persisted set of revealed 4-tile cells, matching the minimap's 4 tiles/px.
//
// Cheap by construction: the reveal is a small cell scan run only after the house has moved a
// few tiles (never per frame while parked); the minimap samples terrain only for charted
// pixels inside its window; and the whole state is a single Set of packed integer keys stored
// as a plain JSON number array (one ~14-byte integer per cell at the cap).
//
// The set is capped (EXPLORE_MAX_CELLS = 32,000 cells, pruned back to the 28,000 nearest the
// house when it overflows): the cells farthest from the house fade back to uncharted first,
// so the map remembers a moving bubble around the house. That is roughly an hour of
// full-speed straight driving, far more than the 600x600-tile minimap window ever shows;
// country is re-revealed if the house comes back. Nothing here saves a full world bitmap,
// so the save stays bounded (~450 kB at the cap) and the minimap costs nothing per frame.
import type { Game } from '../engine';
import { TILE } from '../world/world';

/** Side of one revealed cell, in tiles. Matches the minimap's default 4 tiles per pixel. */
export const EXPLORE_CELL_TILES = 4;
/** Cells whose centre is within this many tiles of the house are revealed (~the view edge). */
export const EXPLORE_RADIUS_TILES = 28;
/** Re-evaluate the reveal disc once the house has moved this far (tiles, largest axis). */
export const EXPLORE_STEP_TILES = 4;
/** Cap on persisted revealed cells (~450 kB of JSON at the cap). */
export const EXPLORE_MAX_CELLS = 32000;
/** When the cap is exceeded, prune down to the nearest cells so pruning stays rare. */
const EXPLORE_PRUNE_TO = 28000;

/**
 * Cell coordinates are biased and packed into 42 bits: +-1,048,576 cells = +-4.2M tiles
 * (+-67M world px), so the endless map stays chartable; the house would have to drive
 * straight for weeks to leave the range (outside it, cells simply are not recorded).
 */
const KEY_BITS = 21;
const KEY_BIAS = 1 << (KEY_BITS - 1);
const KEY_STRIDE = 1 << KEY_BITS;
const KEY_SPACE = KEY_STRIDE * KEY_STRIDE; // 2^42, exact in a JS number

export interface ExploreCell { x: number; y: number }

/** One cell is 4 tiles = 64 world px. */
export const EXPLORE_CELL_PX = EXPLORE_CELL_TILES * TILE;

/** Pack a cell coordinate into a 42-bit-safe integer; null when it falls outside the range. */
export function packCell(cx: number, cy: number): number | null {
  const x = cx + KEY_BIAS, y = cy + KEY_BIAS;
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || x < 0 || x >= KEY_STRIDE || y < 0 || y >= KEY_STRIDE) return null;
  return y * KEY_STRIDE + x;
}

export function unpackCell(key: number): ExploreCell {
  const y = Math.floor(key / KEY_STRIDE), x = key - y * KEY_STRIDE;
  return { x: x - KEY_BIAS, y: y - KEY_BIAS };
}

/** The explored cell containing a world point (px). */
export function cellAt(wx: number, wy: number): ExploreCell {
  return { x: Math.floor(wx / EXPLORE_CELL_PX), y: Math.floor(wy / EXPLORE_CELL_PX) };
}

/** True when the cell containing a world point has been revealed by travelling. */
export function isExplored(g: Game, wx: number, wy: number): boolean {
  const c = cellAt(wx, wy);
  const key = packCell(c.x, c.y);
  return key !== null && g.explored.has(key);
}

/**
 * Reveal every cell whose centre is within `radiusTiles` of a world point. Adds only new
 * cells, bumps `exploreRev` (the minimap repaints when it changes) and returns how many were
 * added. Used on a new game / load, while travelling, and by the debug test helper.
 */
export function reveal(g: Game, wx: number, wy: number, radiusTiles = EXPLORE_RADIUS_TILES): number {
  if (!Number.isFinite(wx) || !Number.isFinite(wy) || !(radiusTiles > 0)) return 0;
  const tx = wx / TILE, ty = wy / TILE;
  const cellT = EXPLORE_CELL_TILES;
  const span = Math.ceil(radiusTiles / cellT) + 1;
  const r2 = radiusTiles * radiusTiles;
  const cx = Math.floor(tx / cellT), cy = Math.floor(ty / cellT);
  let added = 0;
  for (let j = cy - span; j <= cy + span; j++) {
    const dy = (j + 0.5) * cellT - ty;
    for (let i = cx - span; i <= cx + span; i++) {
      const dx = (i + 0.5) * cellT - tx;
      if (dx * dx + dy * dy > r2) continue;
      const key = packCell(i, j);
      if (key === null || g.explored.has(key)) continue;
      g.explored.add(key);
      added++;
    }
  }
  if (added) {
    g.exploreRev++;
    if (g.explored.size > EXPLORE_MAX_CELLS) prune(g);
  }
  return added;
}

/**
 * Tick hook: reveal around the house once it has moved EXPLORE_STEP_TILES tiles, or when
 * forced (new game / load). Parked or circling within the step radius costs nothing.
 */
export function update(g: Game, force = false): number {
  const moved = Math.max(Math.abs(g.v.x - g.exploreLast.x), Math.abs(g.v.y - g.exploreLast.y));
  if (!force && moved < EXPLORE_STEP_TILES * TILE) return 0;
  g.exploreLast.x = g.v.x; g.exploreLast.y = g.v.y;
  return reveal(g, g.v.x, g.v.y);
}

/**
 * Load path: the saved set is authoritative and is not re-revealed (so a reload does not
 * grow it). Only when the house's own cell and its neighbours are missing — an absent or
 * damaged `explored` list — does it fill in the same starting disc a new game gets.
 */
export function ensureLoaded(g: Game): boolean {
  const c = cellAt(g.v.x, g.v.y);
  let charted = true;
  for (let dy = -1; dy <= 1 && charted; dy++) {
    for (let dx = -1; dx <= 1 && charted; dx++) {
      const key = packCell(c.x + dx, c.y + dy);
      if (key === null || !g.explored.has(key)) charted = false;
    }
  }
  if (!charted) { update(g, true); return true; }
  g.exploreLast.x = g.v.x; g.exploreLast.y = g.v.y;
  return false;
}

/** Keep only the cells nearest the house; the far edges of a long trail fade first. */
function prune(g: Game) {
  const vx = g.v.x / TILE, vy = g.v.y / TILE;
  const scored: { key: number; d: number }[] = [];
  for (const key of g.explored) {
    const c = unpackCell(key);
    const dx = (c.x + 0.5) * EXPLORE_CELL_TILES - vx;
    const dy = (c.y + 0.5) * EXPLORE_CELL_TILES - vy;
    scored.push({ key, d: dx * dx + dy * dy });
  }
  scored.sort((a, b) => a.d - b.d);
  const keep = new Set<number>();
  for (let i = 0; i < Math.min(EXPLORE_PRUNE_TO, scored.length); i++) keep.add(scored[i].key);
  g.explored = keep;
}

/** The bounded list written to the save: one packed integer per revealed cell (<= cap). */
export function serializeExplored(g: Game): number[] {
  if (g.explored.size > EXPLORE_MAX_CELLS) prune(g);
  return Array.from(g.explored);
}

/**
 * Defensive load for untrusted save data. Only integer keys inside the packed range are
 * kept, duplicates collapse, and a tampered over-long list keeps its newest entries (so the
 * in-memory set never exceeds the cap). Anything else yields an empty set; the constructor
 * then reveals around the house.
 */
export function parseExplored(raw: unknown): Set<number> {
  const out = new Set<number>();
  if (!Array.isArray(raw)) return out;
  const start = Math.max(0, raw.length - EXPLORE_MAX_CELLS);
  for (let i = start; i < raw.length; i++) {
    const k = raw[i];
    if (typeof k !== 'number' || !Number.isInteger(k) || k < 0 || k >= KEY_SPACE) continue;
    out.add(k);
  }
  return out;
}
