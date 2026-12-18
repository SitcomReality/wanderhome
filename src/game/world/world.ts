import { fbm, hash2, vnoise } from './noise';
import { BIOME, BIOMES, BAND_BIOMES, PATCH_BIOMES, NODE, GLOBAL_NODES, LANDMARKS, matchesWhere, Band, BiomeDef, LandmarkDef } from '../../content/index';
import { shade } from './textures';

export const TILE = 16;
export const CHUNK = 16;
export const CHUNK_PX = TILE * CHUNK;
export const REGION = 110; // tiles per town region (settlements ~3x further apart so each reads as a journey)
export const LM_CELL = 34; // tiles per landmark cell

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
export const TOWN_RADIUS: Record<SettlementTier, number> = { hamlet: 54, village: 82, town: 124, city: 182 };
export interface Town {
  key: string; name: string; x: number; y: number; tx: number; ty: number; biome: string; mod: number; seedv: number;
  tier: SettlementTier; pop: number;
}
/** A faint winding dirt road between two neighboring settlements, as a polyline of world points. */
export interface RoadSegment {
  points: { x: number; y: number }[];
}
export interface Landmark { key: string; def: LandmarkDef; x: number; y: number; tx: number; ty: number; seedv: number; biome: string }

interface Chunk { cx: number; cy: number; canvas: HTMLCanvasElement; terrain: string[]; nodes: ResNode[] }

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
    const s = this.seed;
    // Stretched macro wavelengths (~2.5×) so each biome is a journey, not a patch.
    const cont = fbm(tx * 0.0013, ty * 0.0013, s, 4);
    const det = fbm(tx * 0.007, ty * 0.007, s + 77, 3);
    const e = cont * 0.85 + det * 0.3 + 0.1;
    let band: Band;
    if (e < -0.26) band = 'deep';
    else if (e < -0.17) band = 'shallow';
    else if (e < -0.13) band = 'shore';
    else {
      band = 'land';
      const mask = fbm(tx * 0.0012, ty * 0.0012, s + 31, 2);
      if (mask > 0.05) {
        const ridge = 1 - Math.abs(fbm(tx * 0.0044, ty * 0.0044, s + 999, 3));
        const th = 0.93 - (mask - 0.05) * 0.25;
        if (ridge > th + 0.045) band = 'summit';
        else if (ridge > th) band = 'high';
      }
    }
    const temp = fbm(tx * 0.0009, ty * 0.0009, s + 500, 3) * 1.7;
    const moist = fbm(tx * 0.002, ty * 0.002, s + 1500, 3) * 1.7;
    if (band === 'land') {
      for (const b of PATCH_BIOMES) {
        const p = b.patch!;
        if (p.temp && (temp < p.temp[0] || temp > p.temp[1])) continue;
        if (p.moist && (moist < p.moist[0] || moist > p.moist[1])) continue;
        if (fbm(tx * p.scale, ty * p.scale, s + p.seed, 2) > p.threshold) return b.id;
      }
    }
    const list = BAND_BIOMES[band].length ? BAND_BIOMES[band] : BAND_BIOMES.land;
    if (!list.length) return BIOMES[0].id;
    let best = list[0], bd = 1e9;
    for (const b of list) {
      const c = b.climate ?? { temp: 0, moist: 0 };
      const d = (c.temp - temp) ** 2 + (c.moist - moist) ** 2;
      if (d < bd) { bd = d; best = b; }
    }
    return best.id;
  }

  findSpawn() {
    const startOk = (t: string) => t === 'grass' || (!BIOME.grass && BIOME[t]?.band === 'land');
    for (let r = 0; r < 600; r += 2) {
      for (let a = 0; a < 16; a++) {
        const tx = Math.round(Math.cos((a / 16) * Math.PI * 2) * r);
        const ty = Math.round(Math.sin((a / 16) * Math.PI * 2) * r);
        if (startOk(this.rawTerrain(tx, ty)) && startOk(this.rawTerrain(tx + 8, ty)) && startOk(this.rawTerrain(tx + 4, ty + 3))) {
          this.spawnTX = tx; this.spawnTY = ty;
          this.homeTown = { key: 'home', name: 'Homeport', tx: tx + 9, ty: ty + 2, x: (tx + 9.5) * TILE, y: (ty + 2.5) * TILE, biome: 'grass', mod: 1, seedv: 0.5, tier: 'village', pop: 6 };
          return;
        }
      }
    }
    this.homeTown = { key: 'home', name: 'Homeport', tx: 9, ty: 2, x: 9.5 * TILE, y: 2.5 * TILE, biome: 'grass', mod: 1, seedv: 0.5, tier: 'village', pop: 6 };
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

  /** Continuous elevation / climate sample at a world point (no discretisation). */
  private fieldSample(wx: number, wy: number): { e: number; temp: number; moist: number } {
    const s = this.seed;
    const cont = fbm(wx * 0.0013, wy * 0.0013, s, 4);
    const det = fbm(wx * 0.007, wy * 0.007, s + 77, 3);
    const e = cont * 0.85 + det * 0.3 + 0.1;
    const temp = fbm(wx * 0.0009, wy * 0.0009, s + 500, 3) * 1.7;
    const moist = fbm(wx * 0.002, wy * 0.002, s + 1500, 3) * 1.7;
    return { e, temp, moist };
  }

  /** Band from continuous elevation; splits high land into `high` / `summit` ridges. */
  private bandOf(e: number, wx: number, wy: number): Band {
    const s = this.seed;
    let band: Band;
    if (e < -0.26) band = 'deep';
    else if (e < -0.17) band = 'shallow';
    else if (e < -0.13) band = 'shore';
    else band = 'land';
    if (band === 'land' && e > -0.10) {
      const mask = vnoise(wx * 0.0012, wy * 0.0012, s + 31);
      if (mask > 0.05) {
        const ridge = 1 - Math.abs(vnoise(wx * 0.0044, wy * 0.0044, s + 999));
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

  /** Classify a world point from continuous fields, with patch-biome override. */
  private biomeFromFields(e: number, temp: number, moist: number, wx: number, wy: number): { id: string; second: string | null; margin: number } {
    const s = this.seed;
    const band = this.bandOf(e, wx, wy);
    if (band === 'land') {
      for (const b of PATCH_BIOMES) {
        const p = b.patch!;
        if (p.temp && (temp < p.temp[0] || temp > p.temp[1])) continue;
        if (p.moist && (moist < p.moist[0] || moist > p.moist[1])) continue;
        if (fbm(wx * p.scale, wy * p.scale, s + p.seed, 2) > p.threshold) return { id: b.id, second: null, margin: 1 };
      }
      const list = BAND_BIOMES[band].length ? BAND_BIOMES[band] : BAND_BIOMES.land;
      return this.nearestClimate(list, temp, moist);
    }
    const list = BAND_BIOMES[band].length ? BAND_BIOMES[band] : BAND_BIOMES.land;
    return this.nearestClimate(list, temp, moist);
  }

  /** Pick a clustered motif for a pixel (replaces the 1px TV-static specks). */
  private motifFor(bd: BiomeDef, wx: number, wy: number, s: number): { color: string; shape: string } | null {
    const ms = bd.texture.motifs;
    if (!ms?.length) return null;
    const h = hash2(wx, wy, s + 23);
    let acc = 0;
    for (const m of ms) { acc += m.chance; if (h < acc) return m; }
    return null;
  }

  private buildChunk(cx: number, cy: number): Chunk {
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

    // Continuous fields at the (CHUNK+1)^2 tile corners, domain-warped by a few world px so the
    // bilinearly-interpolated edges read as organic curves instead of 16px stairs.
    const F = new Array<{ e: number; temp: number; moist: number } | null>(B * B);
    for (let y = 0; y < B; y++) {
      for (let x = 0; x < B; x++) {
        const gtx = cx * CHUNK + x - 1, gty = cy * CHUNK + y - 1;
        const wx = gtx * TILE, wy = gty * TILE;
        const warp = fbm(wx * 0.05, wy * 0.05, s + 1, 2);
        const warpY = fbm(wx * 0.05 + 991, wy * 0.05 + 991, s + 2, 2);
        F[y * B + x] = this.fieldSample(wx + warp * 7, wy + warpY * 7);
      }
    }
    const lerp = (a: number, b: number, c: number, dd: number, fx: number, fy: number) =>
      (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + dd * fx) * fy;

    for (let ty = 0; ty < CHUNK; ty++) {
      for (let tx = 0; tx < CHUNK; tx++) {
        const t = ter[(ty + 1) * B + tx + 1];
        const bd0 = BIOME[t];
        const gtx = cx * CHUNK + tx, gty = cy * CHUNK + ty;
        const tj = (hash2(gtx, gty, s + 3) - 0.5) * (bd0?.jitter ?? 10) * 0.6;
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
            const res = this.biomeFromFields(e, temp, moist, wx, wy);
            let bid = res.id;
            // Seam dithering: patchy tongues between the two nearest biomes near a boundary.
            if (res.second && res.margin < 0.4) {
              const n = fbm(wx * 0.04, wy * 0.04, s + 4141, 2);
              if (n > 0.3 + res.margin * 0.8) bid = res.second;
            }
            const bd = BIOME[bid];
            const edge = foamy && ((px < 2 && !wL) || (px > 13 && !wR) || (py < 2 && !wU) || (py > 13 && !wD));
            const [r, g, bl] = shade(bd, wx, wy, s, tj, edge);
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
    for (let ty = 0; ty < CHUNK; ty++) {
      for (let tx = 0; tx < CHUNK; tx++) {
        const t = ter[(ty + 1) * B + tx + 1];
        const bd = BIOME[t];
        if (!bd?.texture?.motifs?.length) continue;
        for (let py = 0; py < TILE; py++) {
          for (let px = 0; px < TILE; px++) {
            const wx = ox + tx * TILE + px, wy = oy + ty * TILE + py;
            const m = this.motifFor(bd, wx, wy, s);
            if (!m) continue;
            const base = ((ty * TILE + py) * CHUNK_PX + tx * TILE + px) * 4;
            const [mr, mg, mb] = hexRgb(m.color);
            const write = (di: number) => { if (di >= 0 && di + 2 < d.length) { d[di] = mr; d[di + 1] = mg; d[di + 2] = mb; } };
            write(base);
            if (m.shape === 'blade' && py + 1 < TILE) write(base + CHUNK_PX * 4);
            else if (m.shape === 'fleck' && px + 1 < TILE) write(base + 4);
            else if (m.shape === 'drift') { if (px + 1 < TILE) write(base + 4); if (px + 2 < TILE) write(base + 8); }
          }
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
        ctx.beginPath();
        ctx.moveTo(seg.points[0].x - ox, seg.points[0].y - oy);
        for (let i = 1; i < seg.points.length; i++) ctx.lineTo(seg.points[i].x - ox, seg.points[i].y - oy);
        ctx.strokeStyle = `rgb(${roadColor[0]},${roadColor[1]},${roadColor[2]})`;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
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
    const jwx = (jtx + 0.5) * TILE, jwy = (jty + 0.5) * TILE;
    const { e: je, temp: jtemp, moist: jmoist } = this.fieldSample(jwx, jwy);
    const jbiome = this.biomeFromFields(je, jtemp, jmoist, jwx, jwy).id;
    const b = BIOME[jbiome] ?? BIOME[t];
    if (!b) return null;
    // Keep the settlement footprint clear: no tree growing through the town hall.
    const wx = (tx + 0.5) * TILE, wy = (ty + 0.5) * TILE;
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
    for (const [ox, oy] of [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [10, 10], [-10, -10]]) {
      const cx = tx + ox, cy = ty + oy;
      const { e, temp, moist } = this.fieldSample((cx + 0.5) * TILE, (cy + 0.5) * TILE);
      const band = this.bandOf(e, (cx + 0.5) * TILE, (cy + 0.5) * TILE);
      if (band !== 'land') continue;
      const list = BAND_BIOMES[band].length ? BAND_BIOMES[band] : BAND_BIOMES.land;
      const m = this.nearestClimate(list, temp, moist).margin;
      if (m > bestMargin) { bestMargin = m; bestTx = cx; bestTy = cy; }
    }
    const t = this.rawTerrain(bestTx, bestTy);
    if (BIOME[t]?.noTowns) { this.townCache.set(cacheKey, null); return null; }
    if (Math.hypot(tx - this.homeTown.tx, ty - this.homeTown.ty) < 25) { this.townCache.set(cacheKey, null); return null; }
    const n = hash2(rx, ry, s + 9003), m = hash2(rx, ry, s + 9004), size = hash2(rx, ry, s + 9006);
    const name = SYL_A[Math.floor(n * SYL_A.length)] + SYL_B[Math.floor(m * SYL_B.length)];
    // Most places are small. A city should feel like something you remember finding.
    const tier: SettlementTier = size < 0.46 ? 'hamlet' : size < 0.76 ? 'village' : size < 0.94 ? 'town' : 'city';
    const popRoll = hash2(rx, ry, s + 9007);
    const pop = tier === 'hamlet' ? 2 + Math.floor(popRoll * 2)
      : tier === 'village' ? 4 + Math.floor(popRoll * 3)
      : tier === 'town' ? 7 + Math.floor(popRoll * 6)
      : 14 + Math.floor(popRoll * 12);
    const town = { key: rx + ':' + ry, name, tx, ty, x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE, biome: t, mod: 0.85 + hash2(rx, ry, s + 9005) * 0.3, seedv: n, tier, pop };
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
    // About 60% of neighboring town pairs get a road.
    if (hash2(rx1 + ry2 * 1000, ry1 + rx2 * 1000, this.seed + 8888) > 0.6) { this.roadCache.set(key, null); return null; }

    const s = this.seed;
    const steps = Math.max(6, Math.ceil(dist / 30));
    const points: { x: number; y: number }[] = [];

    for (let i = 0; i <= steps; i++) {
      const tt = i / steps;
      const x = t1.x + (t2.x - t1.x) * tt;
      const y = t1.y + (t2.y - t1.y) * tt;
      // Perpendicular noise displacement makes the road wind organically.
      const nx = (t2.y - t1.y) / dist;
      const ny = -(t2.x - t1.x) / dist;
      const warp = fbm(x * 0.0025, y * 0.0025, s + 5000, 2) - 0.5;
      const warp2 = fbm(x * 0.0025 + 2000, y * 0.0025 + 2000, s + 5001, 2) - 0.5;
      const offset = (warp * 0.6 + warp2 * 0.4) * Math.min(dist, 300) * 0.1;
      points.push({ x: x + nx * offset, y: y + ny * offset });
    }

    const seg: RoadSegment = { points };
    this.roadCache.set(key, seg);
    return seg;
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
