// Minimap terrain bitmap: only charted country is drawn, in the existing 4-tiles-per-pixel
// palette; everything the house has not revealed reads as deep warm ink. The bitmap is
// repainted when the house drifts far enough to recentre the map or when the explored set
// changed (see sim/explored.ts) — never per frame, and only charted pixels sample terrain.
import type { Game } from '../engine';
import { TERRAIN_INFO } from '../../content/index';
import { TILE } from '../world/world';
import { EXPLORE_CELL_TILES, unpackCell } from '../sim/explored';

/** How far the house may drift from the map centre before the bitmap recentres (tiles). */
const RECENTER_TILES = 24;

/** Deep warm ink for country the player has not charted yet (the dark HUD ink family). */
const INK: [number, number, number] = [28, 22, 16];
/** A lighter ink rim on the first fog pixel around charted land: a hand-drawn edge, still dark. */
const INK_RIM: [number, number, number] = [54, 43, 31];

const NEIGHBORS: [number, number][] = [[-1, 0], [1, 0], [0, -1], [0, 1]];

/** Uncharted canvas cache per size: ink, slow paper mottling and a sparse stipple. */
const baseCache = new Map<number, Uint8ClampedArray>();
function unchartedBase(size: number): Uint8ClampedArray {
  const cached = baseCache.get(size);
  if (cached) return cached;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Slow blotches + a tiny deterministic grain + a rare lighter fleck (~1.6%).
      const blotch = Math.round(1.5 * Math.sin(x * 0.23 + y * 0.17) + 1.4 * Math.sin(x * 0.09 - y * 0.31 + 1.7));
      let h = Math.imul(x + 0x9e37, 0x85ebca6b) ^ Math.imul(y + 0x7f4a, 0xc2b2ae35);
      h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
      const grain = (h & 3) - 1;
      const fleck = ((h >>> 8) & 63) === 0 ? 10 : 0;
      const i = (y * size + x) * 4;
      data[i] = INK[0] + blotch + grain + fleck;
      data[i + 1] = INK[1] + blotch + grain + fleck;
      data[i + 2] = INK[2] + blotch + grain + fleck;
      data[i + 3] = 255;
    }
  }
  baseCache.set(size, data);
  return data;
}

export function updateMinimap(g: Game, size = 150, tilesPerPx = 4) {
  const cx = Math.floor(g.v.x / TILE), cy = Math.floor(g.v.y / TILE);
  const recenter = !g.minimapCanvas || Math.hypot(cx - g.mmCenter.x, cy - g.mmCenter.y) >= RECENTER_TILES;
  if (!recenter && g.mmRev === g.exploreRev) return;
  if (recenter) g.mmCenter = { x: cx, y: cy };
  const cv = g.minimapCanvas ?? document.createElement('canvas');
  cv.width = size; cv.height = size;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  img.data.set(unchartedBase(size));

  const half = size / 2;
  // One minimap pixel is one 4-tile explored cell, anchored to the map centre's cell:
  // pixel x shows cell floor(mmCenter.x / 4) + x - size/2 (and the same for y). With the
  // default 4 tiles/px this is exactly the cell whose tile the old bitmap sampled there.
  const qx = Math.floor(g.mmCenter.x / EXPLORE_CELL_TILES), qy = Math.floor(g.mmCenter.y / EXPLORE_CELL_TILES);
  // 0 = uncharted ink, 1 = charted terrain, 2 = the ink rim just outside charted country.
  const state = new Uint8Array(size * size);
  for (const key of g.explored) {
    const cell = unpackCell(key);
    const x = cell.x - qx + half, y = cell.y - qy + half;
    if (x < 0 || y < 0 || x >= size || y >= size) continue;
    state[y * size + x] = 1;
    for (const [dx, dy] of NEIGHBORS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const ni = ny * size + nx;
      if (state[ni] === 0) state[ni] = 2;
    }
  }

  // Only charted pixels sample the world; the ink base (and its rim) is already in place.
  // The sampled tile is the one the old full-terrain minimap used, so the palette and the
  // 4-tiles-per-pixel look are unchanged wherever the map is charted.
  const mx = g.mmCenter.x, my = g.mmCenter.y;
  const tpp = tilesPerPx;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const s = state[y * size + x];
      if (!s) continue;
      const i = (y * size + x) * 4;
      if (s === 2) {
        img.data[i] = INK_RIM[0]; img.data[i + 1] = INK_RIM[1]; img.data[i + 2] = INK_RIM[2];
        continue;
      }
      const color = TERRAIN_INFO[g.world.rawTerrain(mx + (x - half) * tpp, my + (y - half) * tpp)]?.color;
      if (color) { img.data[i] = color[0]; img.data[i + 1] = color[1]; img.data[i + 2] = color[2]; }
    }
  }
  ctx.putImageData(img, 0, 0);
  g.minimapCanvas = cv;
  g.mmRev = g.exploreRev;
}
