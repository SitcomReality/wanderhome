// Debug-only probes for the minimap fog (?debug=1): a state summary, a charted-vs-ink audit
// of the real minimap canvas, and a deterministic reveal for tests. Nothing here renders and
// no visible debug UI is added.
import type { Game } from '../game/engine';
import { TERRAIN_INFO } from '../content/index';
import { TILE } from '../game/world/world';
import {
  EXPLORE_CELL_TILES, EXPLORE_MAX_CELLS, EXPLORE_RADIUS_TILES, EXPLORE_STEP_TILES,
  cellAt, reveal,
} from '../game/sim/explored';

/** Minimap tiles per pixel (components/hud/Minimap.tsx draws the 150 px map at 4 tiles/px). */
const TPP = 4;
/** Uncharted ink and its rim stay below this luminance; the darkest terrain (ash) is ~55. */
const INK_MAX_LUMA = 48;

/** Fog state: reveal geometry, persisted count, and whether key points are charted. */
export function exploreProbe(g: Game | null) {
  if (!g) return null;
  const vehicleCell = cellAt(g.v.x, g.v.y);
  const homeCell = cellAt(g.homeX, g.homeY);
  return {
    cellTiles: EXPLORE_CELL_TILES,
    radiusTiles: EXPLORE_RADIUS_TILES,
    stepTiles: EXPLORE_STEP_TILES,
    maxCells: EXPLORE_MAX_CELLS,
    count: g.explored.size,
    rev: g.exploreRev,
    mmRev: g.mmRev,
    mmCenter: { ...g.mmCenter },
    mmCenterWorld: { ...g.mmCenterWorld },
    vehicleCell,
    homeCell,
    vehicleExplored: g.isExplored(g.v.x, g.v.y),
    homeExplored: g.isExplored(g.homeX, g.homeY),
  };
}

/**
 * Audit the minimap canvas against the explored set: every pixel is classified as charted
 * (its 4-tile cell is explored) or uncharted. A charted pixel is `terrainPixels` when its
 * colour is exactly the biome colour of the tile the renderer sampled there; the rest are
 * markers, the house arrow and their outlines. An uncharted pixel must be dark warm ink,
 * unless a known place's marker (or home / the waypoint ring) is drawn over the fog; a
 * terrain colour over uncharted ground is always a leak.
 */
export function minimapProbe(g: Game | null) {
  if (!g) return null;
  const cv = document.querySelector('[data-hud="minimap"] canvas') as HTMLCanvasElement | null;
  if (!cv) return { error: 'no minimap canvas' };
  const ctx = cv.getContext('2d');
  if (!ctx) return { error: 'no 2d context' };
  const W = cv.width, H = cv.height, half = W / 2;
  const d = ctx.getImageData(0, 0, W, H).data;
  // The renderer anchors one pixel to one 4-tile cell relative to the map centre's cell.
  const qx = Math.floor(g.mmCenter.x / EXPLORE_CELL_TILES), qy = Math.floor(g.mmCenter.y / EXPLORE_CELL_TILES);
  const mx = g.mmCenter.x, my = g.mmCenter.y;
  let chartedPixels = 0, terrainPixels = 0;
  let unchartedPixels = 0, unchartedTerrainPixels = 0, darkUnchartedPixels = 0, unchartedOverlayPixels = 0;
  let maxUnchartedLuma = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const r = d[i], gr = d[i + 1], b = d[i + 2];
      const luma = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
      // A pixel x shows cell floor(mmCenter.x / 4) + x - half, and samples the tile
      // mmCenter.x + (x - half) * 4 (the old bitmap's exact sampling).
      const cell = { x: qx + x - half, y: qy + y - half };
      const explored = g.isExplored((cell.x + 0.5) * EXPLORE_CELL_TILES * TILE, (cell.y + 0.5) * EXPLORE_CELL_TILES * TILE);
      const color = TERRAIN_INFO[g.world.rawTerrain(mx + (x - half) * TPP, my + (y - half) * TPP)]?.color;
      const isTerrain = !!color && r === color[0] && gr === color[1] && b === color[2];
      if (explored) {
        chartedPixels++;
        if (isTerrain) terrainPixels++;
      } else {
        unchartedPixels++;
        if (isTerrain) unchartedTerrainPixels++;
        else if (luma < INK_MAX_LUMA && r >= gr && gr >= b) darkUnchartedPixels++;
        else unchartedOverlayPixels++;
        if (luma > maxUnchartedLuma) maxUnchartedLuma = luma;
      }
    }
  }
  return {
    width: W, height: H, cellTiles: EXPLORE_CELL_TILES, tilesPerPx: TPP,
    mmCenter: { ...g.mmCenter }, mmCenterWorld: { ...g.mmCenterWorld },
    chartedPixels, terrainPixels, chartedNonTerrain: chartedPixels - terrainPixels,
    unchartedPixels, unchartedTerrainPixels, darkUnchartedPixels, unchartedOverlayPixels,
    maxUnchartedLuma: Math.round(maxUnchartedLuma * 10) / 10,
    inkMaxLuma: INK_MAX_LUMA,
  };
}

/** Deterministic test reveal: reveal the same disc the house would reveal at a world point. */
export function exploreRevealAt(g: Game | null, wx: number, wy: number, radiusTiles = EXPLORE_RADIUS_TILES): number {
  if (!g || !Number.isFinite(wx) || !Number.isFinite(wy)) return 0;
  return reveal(g, wx, wy, radiusTiles);
}

