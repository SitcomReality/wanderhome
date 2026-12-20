// Small static-layer cache for the vehicle shell: the floor/frame, cutaway walls, the
// closed roof body and the underbody/wheels-at-rest are static for a given frame, grid,
// loco and sprite device scale. Caching them as an offscreen layer keeps the per-frame
// cost close to the old flat-lid art on the DPR-2 night budget. Dynamic bits (lamps,
// smoke, roof hints, openings, moving wheels) are still painted every frame.
import { spriteDeviceScale } from '../spriteCache';

export type C = CanvasRenderingContext2D;

export interface LayerCache { canvas: HTMLCanvasElement; x0: number; y0: number; w: number; h: number; S: number }

const layerCache = new Map<string, LayerCache>();
const LAYER_CACHE_MAX = 10;
const LAYER_MAX_PIXELS = 2_400_000;

/** Fetch or paint a layer covering the local box (x0, y0, x0 + w, y0 + h). The draw
 *  callback paints in vehicle-local coordinates. Returns null if a canvas cannot be made. */
export function layerSprite(key: string, x0: number, y0: number, w: number, h: number, draw: (c: C) => void): LayerCache | null {
  const full = key + '#' + spriteDeviceScale();
  const hit = layerCache.get(full);
  if (hit) { layerCache.delete(full); layerCache.set(full, hit); return hit; }
  let S = spriteDeviceScale();
  while (S > 2 && w * S * h * S > LAYER_MAX_PIXELS) S *= 0.8;
  const cw = Math.ceil(w * S), ch = Math.ceil(h * S);
  if (!(cw > 0 && ch > 0)) return null;
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.setTransform(S, 0, 0, S, -x0 * S, -y0 * S);
  draw(c);
  const rec: LayerCache = { canvas, x0, y0, w, h, S };
  layerCache.set(full, rec);
  while (layerCache.size > LAYER_CACHE_MAX) {
    const oldest = layerCache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    layerCache.delete(oldest);
  }
  return rec;
}

/** Stamp a cached layer at its local position in the current transform. */
export function stampLayer(ctx: C, rec: LayerCache): void {
  ctx.save();
  ctx.imageSmoothingEnabled = rec.S >= spriteDeviceScale();
  ctx.drawImage(rec.canvas, rec.x0, rec.y0, rec.w, rec.h);
  ctx.restore();
}

/** Debug-only snapshot of the static shell layers (keys include the device scale). */
export function layerCacheDebug(): { size: number; keys: string[] } {
  return { size: layerCache.size, keys: [...layerCache.keys()] };
}
