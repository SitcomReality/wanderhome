import { fbm, hash2 } from './noise';
import { BIOME, BIOMES, BAND_BIOMES, PATCH_BIOMES, NODE, GLOBAL_NODES, LANDMARKS, matchesWhere, Band, BiomeDef, LandmarkDef } from '../../content/index';
import { shade } from './textures';

export const TILE = 16;
export const CHUNK = 16;
export const CHUNK_PX = TILE * CHUNK;
export const REGION = 110; // tiles per town region (settlements ~3x further apart so each reads as a journey)
export const LM_CELL = 34; // tiles per landmark cell

/** Biome ID to compact index for per-pixel biome storage in chunk baking. */
const biomeIndexMap: Record<string, number> = {};
BIOMES.forEach((b, i) => { biomeIndexMap[b.id] = i; });
/** Per-biome motif lookup, null for biomes with no clustered motifs (skips the hot check). */
const motifBiomes = BIOMES.map((b) => (b.texture.motifs?.length ? b : null));

function hexRgb(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export interface ResNode {
  key: string; kind: string; x: number; y: number; hp: number; maxHp: number; res: string; size: number; shake: number; seedv: number;
}
/** Settlements come in four sizes, from a couple of cottages to a walled city. */
export type SettlementTier = 'hamlet' | 'village' | 'town' | 'city';
/** Footprint radii, shared by layout, town art and the vegetation clearing around a settlement. */
// Home Rework M0: ~20% larger than the 54/82/124/182 baseline to fit 20–28 px cottages and yards.
export const TOWN_RADIUS: Record<SettlementTier, number> = { hamlet: 65, village: 98, town: 149, city: 218 };
export interface Town {
  key: string; name: string; x: number; y: number; tx: number; ty: number; biome: string; mod: number; seedv: number;
  tier: SettlementTier; pop: number;
}
/** A faint winding dirt road between two neighboring settlements, as a polyline of world points. */
export interface RoadSegment {
  points: { x: number; y: number }[];
}

/** Max distance from a road polyline at which a world point still counts as "on the road". */
const ROAD_NEAR_PX = 4.5;
export interface Landmark { key: string; def: LandmarkDef; x: number; y: number; tx: number; ty: number; seedv: number; biome: string }

interface Chunk { cx: number; cy: number; canvas: HTMLCanvasElement; terrain: string[]; nodes: ResNode[] }

/** Non-visual chunk-bake cost probes (debug handle only; negligible overhead). */
let bakeCount = 0, bakeTotalMs = 0, bakeMaxMs = 0;
export function chunkBakeStats(): { count: number; avgMs: number; maxMs: number } {
  return { count: bakeCount, avgMs: bakeCount ? bakeTotalMs / bakeCount : 0, maxMs: bakeMaxMs };
}

/** A tile a settler can stand on: land band and not flagged no-walk (never deep/shallow water). */
const isHabitable = (t: string): boolean => { const b = BIOME[t]; return !!b && b.band === 'land' && !b.noWalk; };

const SYL_A = ['Moss', 'Rust', 'Dun', 'Brindle', 'Ash', 'Cobble', 'Fern', 'Gloam', 'Hollow', 'Kettle', 'Lark', 'Marrow', 'Nettle', 'Pebble', 'Quill', 'Sorrow', 'Thistle', 'Umber', 'Wick', 'Yarrow', 'Bramble', 'Cinder', 'Dapple', 'Ember', 'Fable', 'Gossamer', 'Hazel', 'Juniper', 'Lumen', 'Mire', 'Oaken', 'Pike', 'Rook', 'Saffron', 'Tumble', 'Vesper'];
const SYL_B = ['bury', 'ford', 'wick', 'stead', 'haven', 'mouth', 'gate', 'well', 'cross', 'hollow', 'ton', 'by', 'mere', 'reach', 'end', 'rest', 'combe', 'fell', 'moor', 'shaw', 'thorpe', 'wold'];

export class World {
  seed: number;
  chunks = new Map<string, Chunk>();
  depleted = new Map<string, number>();
  spawnTX = 0; spawnTY = 0;
  homeTown!: Town;
  private lmCache = new Map<string, Landmark | null>();
  private townCache = new Map<string, Town | null>();
  private roadCache = new Map<string, RoadSegment | null>();

  constructor(seed: number) {
    this.seed = seed;
    this.findSpawn();
  }

  /** Pick the biome for a tile: elevation → band, then patches, then nearest climate. */
  rawTerrain(tx: number, ty: number): string {
    const f = this.fieldSample(tx, ty);
    return this.biomeFromFields(f.e, f.temp, f.moist, tx, ty).id;
  }

  findSpawn() {
    // HomeTown always sits 9 tiles east and 2 south of the spawn tile.
    const homeTile = (tx: number, ty: number) => ({ tx: tx + 9, ty: ty + 2 });

    /** Check one spawn candidate. The spawn tile, (tx+8,ty), (tx+4,ty+3) and the homeTown
     * tile must all be habitable land. Returns the candidate, flagged all-grass when every
     * one of those four tiles is grass. A grass triple whose homeTown tile is water/edge is
     * rejected outright (not even a fallback). */
    const consider = (tx: number, ty: number): { tx: number; ty: number; grass: boolean } | null => {
      const t0 = this.rawTerrain(tx, ty);
      if (!isHabitable(t0)) return null;
      const t8 = this.rawTerrain(tx + 8, ty);
      if (!isHabitable(t8)) return null;
      const t43 = this.rawTerrain(tx + 4, ty + 3);
      if (!isHabitable(t43)) return null;
      const h = homeTile(tx, ty);
      const th = this.rawTerrain(h.tx, h.ty);
      if (!isHabitable(th)) return null;
      return { tx, ty, grass: t0 === 'grass' && t8 === 'grass' && t43 === 'grass' && th === 'grass' };
    };

    /** Adopt a candidate as spawn + Homeport. The HomeTown biome is the real terrain there. */
    const adopt = (c: { tx: number; ty: number }) => {
      this.spawnTX = c.tx;
      this.spawnTY = c.ty;
      const h = homeTile(c.tx, c.ty);
      this.homeTown = {
        key: 'home', name: 'Homeport',
        tx: h.tx, ty: h.ty,
        x: (h.tx + 0.5) * TILE, y: (h.ty + 0.5) * TILE,
        biome: this.rawTerrain(h.tx, h.ty),
        mod: 1, seedv: 0.5, tier: 'village', pop: 6,
      };
    };

    let landFallback: { tx: number; ty: number } | null = null;

    /** Scan rings in the existing order (no randomness). Return the first all-grass candidate,
     * or null while remembering the first habitable non-grass candidate as the land fallback. */
    const scan = (rMax: number, step: number): { tx: number; ty: number } | null => {
      for (let r = 0; r < rMax; r += step) {
        for (let a = 0; a < 16; a++) {
          const tx = Math.round(Math.cos((a / 16) * Math.PI * 2) * r);
          const ty = Math.round(Math.sin((a / 16) * Math.PI * 2) * r);
          const c = consider(tx, ty);
          if (!c) continue;
          if (c.grass) return c;
          if (!landFallback) landFallback = { tx: c.tx, ty: c.ty };
        }
      }
      return null;
    };

    let ideal = scan(600, 2);
    if (!ideal) ideal = scan(3000, 8);          // wider coarser search when no grass exists near spawn
    if (ideal) { adopt(ideal); return; }
    if (landFallback) { adopt(landFallback); return; }

    // Last resort (should be impossible): first habitable tile found by a coarse scan.
    // Never silently return a water tile; the HomeTown biome stays the real terrain.
    for (let r = 0; r < 20000; r += 64) {
      for (let a = 0; a < 16; a++) {
        const tx = Math.round(Math.cos((a / 16) * Math.PI * 2) * r);
        const ty = Math.round(Math.sin((a / 16) * Math.PI * 2) * r);
        if (isHabitable(this.rawTerrain(tx, ty))) { adopt({ tx, ty }); return; }
      }
    }

    // Truly nothing habitable anywhere: spawn at origin but do not lie about the biome.
    this.spawnTX = 0; this.spawnTY = 0;
    const h = homeTile(0, 0);
    this.homeTown = {
      key: 'home', name: 'Homeport',
      tx: h.tx, ty: h.ty,
      x: (h.tx + 0.5) * TILE, y: (h.ty + 0.5) * TILE,
      biome: this.rawTerrain(h.tx, h.ty),
      mod: 1, seedv: 0.5, tier: 'village', pop: 6,
    };
  }

  terrainAtTile(tx: number, ty: number): string {
    const cx = Math.floor(tx / CHUNK), cy = Math.floor(ty / CHUNK);
    const c = this.chunks.get(cx + ',' + cy);
    if (c) return c.terrain[(ty - cy * CHUNK) * CHUNK + (tx - cx * CHUNK)];
    return this.rawTerrain(tx, ty);
  }
  terrainAt(x: number, y: number): string { return this.terrainAtTile(Math.floor(x / TILE), Math.floor(y / TILE)); }

  getChunk(cx: number, cy: number): Chunk {
    const key = cx + ',' + cy;
    let c = this.chunks.get(key);
    if (c) { this.chunks.delete(key); this.chunks.set(key, c); return c; }
    c = this.buildChunk(cx, cy);
    this.chunks.set(key, c);
    if (this.chunks.size > 160) this.chunks.delete(this.chunks.keys().next().value as string);
    return c;
  }

  /** Continuous elevation / climate sample at a tile point (no discretisation). */
  private fieldSample(tx: number, ty: number): { e: number; temp: number; moist: number } {
    const s = this.seed;
    const cont = fbm(tx * 0.0013, ty * 0.0013, s, 4);
    const det = fbm(tx * 0.007, ty * 0.007, s + 77, 3);
    const e = cont * 0.85 + det * 0.3 + 0.1;
    const temp = fbm(tx * 0.0009, ty * 0.0009, s + 500, 3) * 1.7;
    const moist = fbm(tx * 0.002, ty * 0.002, s + 1500, 3) * 1.7;
    return { e, temp, moist };
  }

  /** Band from continuous elevation; splits high land into `high` / `summit` ridges. */
  private bandOf(e: number, tx: number, ty: number): Band {
    const s = this.seed;
    let band: Band;
    if (e < -0.26) band = 'deep';
    else if (e < -0.17) band = 'shallow';
    else if (e < -0.13) band = 'shore';
    else band = 'land';
    if (band === 'land') {
      const mask = fbm(tx * 0.0012, ty * 0.0012, s + 31, 2);
      if (mask > 0.05) {
        const ridge = 1 - Math.abs(fbm(tx * 0.0044, ty * 0.0044, s + 999, 3));
        const th = 0.93 - (mask - 0.05) * 0.25;
        if (ridge > th + 0.045) band = 'summit';
        else if (ridge > th) band = 'high';
      }
    }
    return band;
  }

  /** Nearest climate biome in a band; runner-up + margin (0 = right on a biome seam). */
  private nearestClimate(list: BiomeDef[], temp: number, moist: number): { id: string; second: string | null; margin: number } {
    let best: BiomeDef | null = null, bd = 1e9, secondId: string | null = null, sd = 1e9;
    for (const b of list) {
      const c = b.climate ?? { temp: 0, moist: 0 };
      const d = (c.temp - temp) ** 2 + (c.moist - moist) ** 2;
      if (d < bd) { sd = bd; secondId = best?.id ?? null; bd = d; best = b; }
      else if (d < sd && (!best || b.id !== best.id)) { sd = d; secondId = b.id; }
    }
    const margin = best ? Math.max(0, Math.sqrt(sd) - Math.sqrt(bd)) : 0;
    return { id: best?.id ?? BIOMES[0].id, second: secondId, margin };
  }

  /** Classify a tile point from continuous fields, with patch-biome override. */
  private biomeFromFields(e: number, temp: number, moist: number, tx: number, ty: number): { id: string; second: string | null; margin: number } {
    const s = this.seed;
    const band = this.bandOf(e, tx, ty);
    if (band === 'land') {
      for (const b of PATCH_BIOMES) {
        const p = b.patch!;
        if (p.temp && (temp < p.temp[0] || temp > p.temp[1])) continue;
        if (p.moist && (moist < p.moist[0] || moist > p.moist[1])) continue;
        if (fbm(tx * p.scale, ty * p.scale, s + p.seed, 2) > p.threshold) return { id: b.id, second: null, margin: 1 };
      }
      const list = BAND_BIOMES[band].length ? BAND_BIOMES[band] : BAND_BIOMES.land;
      return this.nearestClimate(list, temp, moist);
    }
    const list = BAND_BIOMES[band].length ? BAND_BIOMES[band] : BAND_BIOMES.land;
    return this.nearestClimate(list, temp, moist);
  }

  /** Pick a clustered motif for a pixel (replaces the 1px TV-static specks). */
  private motifFor(bd: BiomeDef, wx: number, wy: number, s: number): { color: string; shape: string; size: number } | null {
    const ms = bd.texture.motifs;
    if (!ms?.length) return null;
    const h = hash2(wx, wy, s + 23);
    let acc = 0;
    for (const m of ms) { acc += m.chance; if (h < acc) return m; }
    return null;
  }

  private buildChunk(cx: number, cy: number): Chunk {
    const t0 = performance.now();
    try {
      return this.buildChunkInner(cx, cy);
    } finally {
      const ms = performance.now() - t0;
      bakeCount++; bakeTotalMs += ms; if (ms > bakeMaxMs) bakeMaxMs = ms;
    }
  }

  private buildChunkInner(cx: number, cy: number): Chunk {
    const B = CHUNK + 2;
    const ter: string[] = new Array(B * B);
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) ter[y * B + x] = this.rawTerrain(cx * CHUNK + x - 1, cy * CHUNK + y - 1);
    const terrain: string[] = new Array(CHUNK * CHUNK);
    for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) terrain[y * CHUNK + x] = ter[(y + 1) * B + x + 1];

    const canvas = document.createElement('canvas');
    canvas.width = CHUNK_PX; canvas.height = CHUNK_PX;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(CHUNK_PX, CHUNK_PX);
    const d = img.data;
    const s = this.seed;
    const isWater = (t: string) => { const b = BIOME[t]?.band; return b === 'deep' || b === 'shallow'; };
    const ox = cx * CHUNK_PX, oy = cy * CHUNK_PX;

    // Per-pixel biome index buffer for the motif pass (avoids rectangular borders from tile lookups).
    const biomeIdx = new Uint8Array(CHUNK_PX * CHUNK_PX);

    // Continuous fields at the (CHUNK+1)^2 tile corners, domain-warped by a few world px so the
    // bilinearly-interpolated edges read as organic curves instead of 16px stairs.
    const F = new Array<{ e: number; temp: number; moist: number } | null>(B * B);
    for (let y = 0; y < B; y++) {
      for (let x = 0; x < B; x++) {
        const gtx = cx * CHUNK + x - 1, gty = cy * CHUNK + y - 1;
        // Domain-warp each corner by a fraction of a tile so bilinearly-interpolated
        // edges read as organic curves instead of 16px stairs (±7 world px = ±7/16 tile).
        // Frequencies converted from world-px to tile units (× TILE).
        const warp = fbm(gtx * 0.8, gty * 0.8, s + 1, 2);
        const warpY = fbm(gtx * 0.8 + 991, gty * 0.8 + 991, s + 2, 2);
        F[y * B + x] = this.fieldSample(gtx + warp * (7 / TILE), gty + warpY * (7 / TILE));
      }
    }
    const lerp = (a: number, b: number, c: number, dd: number, fx: number, fy: number) =>
      (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + dd * fx) * fy;

    for (let ty = 0; ty < CHUNK; ty++) {
      for (let tx = 0; tx < CHUNK; tx++) {
        const t = ter[(ty + 1) * B + tx + 1];
        const bd0 = BIOME[t];
        const gtx = cx * CHUNK + tx, gty = cy * CHUNK + ty;
        const foamy = bd0?.band === 'shallow';
        const wL = isWater(ter[(ty + 1) * B + tx]), wR = isWater(ter[(ty + 1) * B + tx + 2]);
        const wU = isWater(ter[ty * B + tx + 1]), wD = isWater(ter[(ty + 2) * B + tx + 1]);
        const c0 = F[ty * B + tx]!, c1 = F[ty * B + tx + 1]!;
        const c2 = F[(ty + 1) * B + tx]!, c3 = F[(ty + 1) * B + tx + 1]!;
        for (let py = 0; py < TILE; py++) {
          const fy = py / TILE;
          const baseRow = (ty * TILE + py) * CHUNK_PX;
          for (let px = 0; px < TILE; px++) {
            const fx = px / TILE;
            // Interpolated continuous fields → per-pixel biome (smooth 1px-resolution edges).
            const e = lerp(c0.e, c1.e, c2.e, c3.e, fx, fy);
            const temp = lerp(c0.temp, c1.temp, c2.temp, c3.temp, fx, fy);
            const moist = lerp(c0.moist, c1.moist, c2.moist, c3.moist, fx, fy);
            const wx = ox + tx * TILE + px, wy = oy + ty * TILE + py;
            // Classification at tile coordinates (gtx + fx); wx/wy stay world px for shading only.
            const res = this.biomeFromFields(e, temp, moist, gtx + fx, gty + fy);
            let bid = res.id;
            // Seam dithering: patchy tongues between the two nearest biomes near a boundary.
            if (res.second && res.margin < 0.4) {
              const n = fbm((gtx + fx) * 0.64, (gty + fy) * 0.64, s + 4141, 2);
              if (n > 0.3 + res.margin * 0.8) bid = res.second;
            }
            const bd = BIOME[bid];
            const biomeIndex = biomeIndexMap[bid] ?? 0;
            biomeIdx[(ty * TILE + py) * CHUNK_PX + tx * TILE + px] = biomeIndex;
            const edge = foamy && ((px < 2 && !wL) || (px > 13 && !wR) || (py < 2 && !wU) || (py > 13 && !wD));
            const [r, g, bl] = shade(bd, wx, wy, s, edge);
            const i = (baseRow + tx * TILE + px) * 4;
            d[i] = r < 0 ? 0 : r > 255 ? 255 : r;
            d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
            d[i + 2] = bl < 0 ? 0 : bl > 255 ? 255 : bl;
            d[i + 3] = 255;
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Motif pass: replace 1px TV-static specks with small clustered organic motifs
    // (grass blades, snow drifts, pebble flecks) that bleed slightly across seams.
    // Uses the per-pixel biomeIdx buffer so motifs follow the true biome boundaries.
    for (let py = 0; py < CHUNK_PX; py++) {
      const baseRow = py * CHUNK_PX;
      for (let px = 0; px < CHUNK_PX; px++) {
        const biomeIndex = biomeIdx[baseRow + px];
        const bd = motifBiomes[biomeIndex];
        if (!bd) continue;
        const wx = ox + px, wy = oy + py;
        const m = this.motifFor(bd, wx, wy, s);
        if (!m) continue;
        const [mr, mg, mb] = hexRgb(m.color);
        // Home Rework M0: ground motifs are ~0.25–0.5H = 2–4 px, not 1 px noise. Map the authored
        // size 1..3 onto 2..4 px and paint small clusters that stay inside the chunk.
        const sz = Math.min(4, Math.max(2, Math.round(m.size) + 1));
        const writeAt = (dx: number, dy: number) => {
          const nx = px + dx, ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= CHUNK_PX || ny >= CHUNK_PX) return;
          const di = (ny * CHUNK_PX + nx) * 4;
          if (di >= 0 && di + 2 < d.length) { d[di] = mr; d[di + 1] = mg; d[di + 2] = mb; }
        };
        if (m.shape === 'blade') {
          for (let k = 0; k < sz; k++) writeAt(0, -k);
          if (sz >= 3) writeAt(1, -1);
        } else if (m.shape === 'drift') {
          const half = Math.floor(sz / 2);
          for (let k = -half; k <= half; k++) { writeAt(k, 0); if (sz >= 4) writeAt(k, 1); }
        } else if (m.shape === 'fleck') {
          for (let k = 0; k < sz; k++) { writeAt(k, 0); if (k < sz - 1) writeAt(k, 1); }
        } else {
          // dot: 2×2 minimum, 3×3 for the largest dots
          for (let k = 0; k < Math.min(3, sz); k++) for (let j = 0; j < Math.min(3, sz); j++) writeAt(k, j);
        }
      }
    }

    // Road pass: faint winding dirt roads between neighboring settlements, baked into the chunk canvas.
    // A town's Main Street simply is the country road widening into a plaza.
    const roadColor = [158, 138, 112];
    const crx = Math.floor((cx * CHUNK) / REGION);
    const cry = Math.floor((cy * CHUNK) / REGION);
    const done = new Set<string>();
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const r2x = crx + dx, r2y = cry + dy;
        const key = `${Math.min(crx, r2x)},${Math.min(cry, r2y)}->${Math.max(crx, r2x)},${Math.max(cry, r2y)}`;
        if (done.has(key)) continue;
        done.add(key);
        const seg = this.roadBetween(crx, cry, r2x, r2y);
        if (!seg) continue;
        // Quick bounding-box reject: does any part of this road pass through this chunk?
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of seg.points) { minX = Math.min(minX, p.x - ox); maxX = Math.max(maxX, p.x - ox); minY = Math.min(minY, p.y - oy); maxY = Math.max(maxY, p.y - oy); }
        if (maxX < 0 || minX > CHUNK_PX || maxY < 0 || minY > CHUNK_PX) continue;
        // Draw only the runs of this polyline that sit on land tiles, so dirt roads
        // never run over water, shore or high mountain terrain.
        ctx.strokeStyle = `rgb(${roadColor[0]},${roadColor[1]},${roadColor[2]})`;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        const pts = seg.points;
        // Cumulative distance along the polyline at each vertex.
        const lenAt = [0];
        for (let i = 1; i < pts.length; i++) lenAt.push(lenAt[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
        const total = lenAt[lenAt.length - 1];
        const at = (t: number) => {
          let si = 0;
          while (si < lenAt.length - 1 && lenAt[si + 1] < t) si++;
          const segT = lenAt[si], segL = lenAt[si + 1] - segT;
          const f = segL <= 0 ? 0 : (t - segT) / segL;
          const p = pts[si], q = pts[si + 1];
          return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f };
        };
        // Sample every ~10px and split into land-only runs (sample cost, not per-pixel rawTerrain).
        const step = 10;
        const runs: [number, number][] = [];
        let runStart: number | null = null;
        let lastLandT = 0;
        const nSamples = Math.ceil(total / step);
        for (let s = 0; s <= nSamples; s++) {
          const t = Math.min(s * step, total);
          const p = at(t);
          const land = BIOME[this.rawTerrain(Math.floor(p.x / TILE), Math.floor(p.y / TILE))]?.band === 'land';
          if (land) { if (runStart === null) runStart = t; lastLandT = t; }
          else if (runStart !== null) { runs.push([runStart, lastLandT]); runStart = null; }
        }
        if (runStart !== null) runs.push([runStart, total]);
        for (const [a, b] of runs) {
          if (b <= a) continue;
          ctx.beginPath();
          ctx.moveTo(at(a).x - ox, at(a).y - oy);
          for (let i = 1; i < pts.length - 1; i++) {
            const li = lenAt[i];
            if (li > a && li < b) ctx.lineTo(pts[i].x - ox, pts[i].y - oy);
          }
          ctx.lineTo(at(b).x - ox, at(b).y - oy);
          ctx.stroke();
        }
      }
    }

    const nodes: ResNode[] = [];
    for (let ty = 0; ty < CHUNK; ty++) {
      for (let tx = 0; tx < CHUNK; tx++) {
        const gtx = cx * CHUNK + tx, gty = cy * CHUNK + ty;
        const kind = this.pickNode(terrain[ty * CHUNK + tx], hash2(gtx, gty, s + 5), gtx, gty);
        if (!kind) continue;
        const spec = NODE[kind];
        const sz = (0.75 + hash2(gtx, gty, s + 6) * 0.5) * (spec.scale ?? 1);
        const hp = Math.max(1, Math.round(spec.hp * (0.75 + hash2(gtx, gty, s + 6) * 0.5)));
        nodes.push({
          key: gtx + ',' + gty, kind, res: spec.res, size: sz, shake: 0, seedv: hash2(gtx, gty, s + 8),
          x: (gtx + 0.2 + hash2(gtx, gty, s + 7) * 0.6) * TILE, y: (gty + 0.2 + hash2(gty, gtx, s + 7) * 0.6) * TILE, hp, maxHp: hp,
        });
      }
    }
    return { cx, cy, canvas, terrain, nodes };
  }

  private pickNode(t: string, r: number, tx: number, ty: number): string | null {
    const s = this.seed;
    // Ecotone: sample the biome at a jittered nearby tile so vegetation thins into its
    // neighbour instead of ending in a hard line at a biome border.
    const jtx = tx + Math.floor((hash2(tx, ty, s + 101) - 0.5) * 4);
    const jty = ty + Math.floor((hash2(tx, ty, s + 102) - 0.5) * 4);
    const { e: je, temp: jtemp, moist: jmoist } = this.fieldSample(jtx, jty);
    const jbiome = this.biomeFromFields(je, jtemp, jmoist, jtx, jty).id;
    const b = BIOME[jbiome] ?? BIOME[t];
    if (!b) return null;
    // Keep the settlement footprint clear: no tree growing through the town hall.
    const wx = (tx + 0.5) * TILE, wy = (ty + 0.5) * TILE;
    // Home Rework M0: also keep the spawn clearing free of nodes so a 6×4–14×10 home does not
    // start with a tree through its floor (14×10 half-diagonal is ~78 px).
    if (Math.hypot(wx - (this.spawnTX + 0.5) * TILE, wy - (this.spawnTY + 0.5) * TILE) < 86) return null;
    if (this.homeTown && Math.hypot(wx - this.homeTown.x, wy - this.homeTown.y) < TOWN_RADIUS[this.homeTown.tier] + 46) return null;
    const rx = Math.floor(tx / REGION), ry = Math.floor(ty / REGION);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const town = this.townInRegion(rx + dx, ry + dy);
      if (town && Math.hypot(wx - town.x, wy - town.y) < TOWN_RADIUS[town.tier] + 46) return null;
    }
    const dist = Math.hypot(tx - this.spawnTX, ty - this.spawnTY);
    const rich = Math.min(2, 1 + dist / 1500);
    const land = b.band !== 'deep' && b.band !== 'shallow' && !b.noWalk;
    for (const g of GLOBAL_NODES) {
      const gl = g.global!;
      if (land && dist >= gl.minDist && hash2(tx, ty, this.seed + 777 + g.id.length * 13) < gl.chance * rich) return g.id;
    }
    let acc = 0;
    for (const [id, ch, o] of b.nodes) {
      if (o?.minDist && dist < o.minDist) continue;
      acc += ch * (o?.rich ? rich : 1);
      if (r < acc) return id;
    }
    return null;
  }

  nodesInRect(x0: number, y0: number, x1: number, y1: number, now: number, out: ResNode[] = []): ResNode[] {
    const cx0 = Math.floor(x0 / CHUNK_PX), cy0 = Math.floor(y0 / CHUNK_PX), cx1 = Math.floor(x1 / CHUNK_PX), cy1 = Math.floor(y1 / CHUNK_PX);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const c = this.getChunk(cx, cy);
      for (const n of c.nodes) {
        if (n.hp <= 0) {
          const t = this.depleted.get(n.key);
          if (t !== undefined && now - t > 420) { n.hp = n.maxHp; this.depleted.delete(n.key); } else continue;
        }
        if (n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1) out.push(n);
      }
    }
    return out;
  }

  // ---------------- towns ----------------
  townInRegion(rx: number, ry: number): Town | null {
    const cacheKey = rx + ':' + ry;
    if (this.townCache.has(cacheKey)) return this.townCache.get(cacheKey)!;
    const s = this.seed;
    if (hash2(rx, ry, s + 9000) > 0.66) { this.townCache.set(cacheKey, null); return null; }
    const tx = rx * REGION + 6 + Math.floor(hash2(rx, ry, s + 9001) * (REGION - 12));
    const ty = ry * REGION + 6 + Math.floor(hash2(rx, ry, s + 9002) * (REGION - 12));
    // Keep settlements off biome seams: among a few candidate spots, pick the one whose
    // climate margin is furthest from a biome boundary.
    let bestTx = tx, bestTy = ty, bestMargin = -1;
    let bestFound = false;
    for (const [ox, oy] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [10, 10], [-10, -10]]) {
      const cx = tx + ox, cy = ty + oy;
      const { e, temp, moist } = this.fieldSample(cx, cy);
      const band = this.bandOf(e, cx, cy);
      if (band !== 'land') continue;
      bestFound = true;
      const list = BAND_BIOMES[band].length ? BAND_BIOMES[band] : BAND_BIOMES.land;
      const m = this.nearestClimate(list, temp, moist).margin;
      if (m > bestMargin) { bestMargin = m; bestTx = cx; bestTy = cy; }
    }
    if (!bestFound) { this.townCache.set(cacheKey, null); return null; }
    const t = this.rawTerrain(bestTx, bestTy);
    if (BIOME[t]?.noTowns) { this.townCache.set(cacheKey, null); return null; }
    if (Math.hypot(bestTx - this.homeTown.tx, bestTy - this.homeTown.ty) < 25) { this.townCache.set(cacheKey, null); return null; }
    const n = hash2(rx, ry, s + 9003), m = hash2(rx, ry, s + 9004), size = hash2(rx, ry, s + 9006);
    const name = SYL_A[Math.floor(n * SYL_A.length)] + SYL_B[Math.floor(m * SYL_B.length)];
    // Most places are small. A city should feel like something you remember finding.
    const tier: SettlementTier = size < 0.46 ? 'hamlet' : size < 0.76 ? 'village' : size < 0.94 ? 'town' : 'city';
    const popRoll = hash2(rx, ry, s + 9007);
    const pop = tier === 'hamlet' ? 2 + Math.floor(popRoll * 2)
      : tier === 'village' ? 4 + Math.floor(popRoll * 3)
      : tier === 'town' ? 7 + Math.floor(popRoll * 6)
      : 14 + Math.floor(popRoll * 12);
    const town = { key: rx + ':' + ry, name, tx: bestTx, ty: bestTy, x: (bestTx + 0.5) * TILE, y: (bestTy + 0.5) * TILE, biome: t, mod: 0.85 + hash2(rx, ry, s + 9005) * 0.3, seedv: n, tier, pop };
    this.townCache.set(cacheKey, town);
    return town;
  }
  townsNear(x: number, y: number, radius: number): Town[] {
    const out: Town[] = [];
    const r = Math.ceil(radius / (REGION * TILE));
    const rx0 = Math.floor(x / (REGION * TILE)), ry0 = Math.floor(y / (REGION * TILE));
    for (let ry = ry0 - r; ry <= ry0 + r; ry++) for (let rx = rx0 - r; rx <= rx0 + r; rx++) {
      const t = this.townInRegion(rx, ry);
      if (t && Math.hypot(t.x - x, t.y - y) <= radius) out.push(t);
    }
    if (Math.hypot(this.homeTown.x - x, this.homeTown.y - y) <= radius) out.push(this.homeTown);
    return out;
  }

  /** A faint winding dirt road between two neighboring regions, or null if no road connects them.
   *  Deterministic for the seed; cached per region pair. */
  roadBetween(rx1: number, ry1: number, rx2: number, ry2: number): RoadSegment | null {
    const a = Math.min(rx1, rx2), b = Math.min(ry1, ry2);
    const c = Math.max(rx1, rx2), d = Math.max(ry1, ry2);
    const key = `${a},${b}->${c},${d}`;
    if (this.roadCache.has(key)) return this.roadCache.get(key)!;

    const t1 = this.townInRegion(rx1, ry1);
    const t2 = this.townInRegion(rx2, ry2);
    if (!t1 || !t2) { this.roadCache.set(key, null); return null; }

    const dist = Math.hypot(t2.x - t1.x, t2.y - t1.y);
    const maxDist = REGION * TILE * 2.2;
    if (dist > maxDist) { this.roadCache.set(key, null); return null; }
    // About 60% of neighboring town pairs get a road. The roll is hashed on the canonical
    // region pair so roadBetween(a, b) and roadBetween(b, a) always agree. a*4096+c mixes
    // better than a^c (adjacent pairs no longer collide on the same XOR) while staying
    // symmetric under swapped args.
    if (hash2(a * 4096 + c, b * 4096 + d, this.seed + 8888) > 0.6) { this.roadCache.set(key, null); return null; }

    const s = this.seed;
    const steps = Math.max(6, Math.ceil(dist / 30));
    let points: { x: number; y: number }[] = [];

    for (let i = 0; i <= steps; i++) {
      const tt = i / steps;
      const x = t1.x + (t2.x - t1.x) * tt;
      const y = t1.y + (t2.y - t1.y) * tt;
      // Perpendicular noise displacement makes the road wind organically.
      const nx = (t2.y - t1.y) / dist;
      const ny = -(t2.x - t1.x) / dist;
      const warp = fbm(x * 0.0025, y * 0.0025, s + 5000, 2) - 0.5;
      const warp2 = fbm(x * 0.0025 + 2000, y * 0.0025 + 2000, s + 5001, 2) - 0.5;
      const offset = (warp * 0.6 + warp2 * 0.4) * Math.min(dist, 900) * 0.09;
      points.push({ x: x + nx * offset, y: y + ny * offset });
    }

    // Trim both ends so the road starts/ends just outside each settlement footprint
    // (TOWN_RADIUS plus a small margin) instead of at the town centre.
    const startRadius = TOWN_RADIUS[t1.tier] + 8;
    const endRadius = TOWN_RADIUS[t2.tier] + 8;
    const snapToRadius = (p: { x: number; y: number }, q: { x: number; y: number }, c: { x: number; y: number }, radius: number) => {
      const da = Math.hypot(p.x - c.x, p.y - c.y), db = Math.hypot(q.x - c.x, q.y - c.y);
      let f = (radius - da) / (db - da);
      f = Math.max(0, Math.min(1, f));
      return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f };
    };
    let i0 = 0;
    while (i0 < points.length - 1 && Math.hypot(points[i0].x - t1.x, points[i0].y - t1.y) < startRadius) i0++;
    let i1 = points.length - 1;
    while (i1 > 0 && Math.hypot(points[i1].x - t2.x, points[i1].y - t2.y) < endRadius) i1--;
    if (i1 <= i0) { this.roadCache.set(key, null); return null; }
    const p0 = i0 === 0 ? points[0] : snapToRadius(points[i0 - 1], points[i0], t1, startRadius);
    const p1 = i1 === points.length - 1 ? points[i1] : snapToRadius(points[i1], points[i1 + 1], t2, endRadius);
    points = [p0, ...points.slice(i0, i1 + 1), p1];

    const seg: RoadSegment = { points };
    this.roadCache.set(key, seg);
    return seg;
  }

  /** True when the world point lies on (or within ROAD_NEAR_PX of) a baked country road.
   * A road can wander outside the two regions that own it (towns sit near region edges and
   * endpoints are trimmed to the settlement radius), so a point's own region plus its 3x3
   * block is not enough: check every adjacent pair that has at least one region in that
   * block. Pairs farther out cannot reach the point. Duplicates are skipped via a Set;
   * roadBetween/roadCache makes repeated lookups cheap. */
  onRoad(x: number, y: number): boolean {
    const rx = Math.floor(x / (REGION * TILE));
    const ry = Math.floor(y / (REGION * TILE));
    const seen = new Set<string>();
    for (let ay = ry - 1; ay <= ry + 1; ay++) {
      for (let ax = rx - 1; ax <= rx + 1; ax++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const bx = ax + dx, by = ay + dy;
            const key = ax < bx || (ax === bx && ay < by)
              ? `${ax},${ay}->${bx},${by}` : `${bx},${by}->${ax},${ay}`;
            if (seen.has(key)) continue;
            seen.add(key);
            if (this.roadPairNear(ax, ay, bx, by, x, y)) return true;
          }
        }
      }
    }
    return false;
  }

  /** Point-to-segment test against one cached road polyline. Empty segments are skipped. */
  private roadPairNear(ax: number, ay: number, bx: number, by: number, x: number, y: number): boolean {
    const seg = this.roadBetween(ax, ay, bx, by);
    if (!seg) return false;
    const pts = seg.points;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i];
      const dx = q.x - p.x, dy = q.y - p.y;
      if (dx === 0 && dy === 0) continue; // skip empty segments
      let t = ((x - p.x) * dx + (y - p.y) * dy) / (dx * dx + dy * dy);
      if (t < 0) t = 0; else if (t > 1) t = 1;
      if (Math.hypot(x - (p.x + dx * t), y - (p.y + dy * t)) <= ROAD_NEAR_PX) return true;
    }
    return false;
  }

  // ---------------- landmarks ----------------
  landmarkInCell(cx: number, cy: number): Landmark | null {
    const key = cx + ':' + cy;
    if (this.lmCache.has(key)) return this.lmCache.get(key)!;
    const s = this.seed;
    let out: Landmark | null = null;
    if (hash2(cx, cy, s + 12000) < 0.42) {
      const tx = cx * LM_CELL + 4 + Math.floor(hash2(cx, cy, s + 12001) * (LM_CELL - 8));
      const ty = cy * LM_CELL + 4 + Math.floor(hash2(cx, cy, s + 12002) * (LM_CELL - 8));
      const t = this.rawTerrain(tx, ty);
      const b = BIOME[t];
      const dist = Math.hypot(tx - this.spawnTX, ty - this.spawnTY);
      const isLand = b && b.band !== 'deep' && b.band !== 'shallow' && !b.noWalk;
      const cands = dist < 14 ? [] : LANDMARKS.filter((l) => (l.where === 'any' ? isLand : matchesWhere(l.where, b)) && dist >= (l.minDist ?? 0));
      if (cands.length) {
        const total = cands.reduce((a, l) => a + l.weight, 0);
        let pick = hash2(cx, cy, s + 12003) * total;
        let def = cands[0];
        for (const l of cands) { pick -= l.weight; if (pick <= 0) { def = l; break; } }
        out = { key: `lm:${key}`, def, tx, ty, x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE, seedv: hash2(cx, cy, s + 12004), biome: t };
      }
    }
    if (this.lmCache.size > 4000) this.lmCache.clear();
    this.lmCache.set(key, out);
    return out;
  }
  landmarksNear(x: number, y: number, radius: number): Landmark[] {
    const out: Landmark[] = [];
    const r = Math.ceil(radius / (LM_CELL * TILE));
    const cx0 = Math.floor(x / (LM_CELL * TILE)), cy0 = Math.floor(y / (LM_CELL * TILE));
    for (let cy = cy0 - r; cy <= cy0 + r; cy++) for (let cx = cx0 - r; cx <= cx0 + r; cx++) {
      const l = this.landmarkInCell(cx, cy);
      if (l && Math.hypot(l.x - x, l.y - y) <= radius) out.push(l);
    }
    return out;
  }
}
