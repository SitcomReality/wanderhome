// Bounded LRU cache of code-generated sprites (rendering-spec §2.3).
//
// Static art is drawn once into a small offscreen canvas and stamped with `drawImage`
// each frame; animated layers stay procedural. Entries are keyed by draw kind + variant +
// quantised size and rendered at a device-appropriate internal scale (2×–10×) so stamping
// stays crisp at the zoom steps. Silhouette masks are derived from the cached alpha with a
// `source-in` fill and cached alongside (they are white alpha shapes; the shadow pass in M2
// tints them from the palette). The cache has a hard entry/byte cap, is LRU-evicted, and is
// cleared when the world seed changes. No per-frame canvas allocation happens here.
export type C = CanvasRenderingContext2D;

/** A cached sprite. `w`/`h` are the sprite box in world px (including padding); `ax`/`ay`
 *  place the logical origin inside the box, so stamp at (x - ax - 2, y - ay - 2). */
export interface SpriteEntry {
  canvas: HTMLCanvasElement;
  mask: HTMLCanvasElement | null;
  /** Sprite box size in world px, including padding. */
  w: number;
  h: number;
  /** Logical origin inside the sprite, measured from the padded box's top-left. */
  ax: number;
  ay: number;
  /** Transparent padding on each side, in world px. */
  pad: number;
}

interface Rec extends SpriteEntry { bytes: number }

/** Hard caps (rendering-spec §8 "Sprite cache" row): a few hundred entries, modest MB. */
const MAX_ENTRIES = 512;
const MAX_BYTES = 48 * 1024 * 1024;
/** Reject absurd single sprites instead of letting one entry eat the budget. */
const MAX_SPRITE_PIXELS = 512 * 512;
/** World-px padding on each side so anti-aliased edges survive the internal scale. */
const PAD_PX = 2;

const entries = new Map<string, Rec>();
let bytesUsed = 0;
let deviceScale = 3;

/** Set the internal render scale for sprites created from now on. Call once per frame from
 *  each render path that stamps sprites (world renderer, workshop bench, part icons) with
 *  roughly "device pixels per world px" for that path. Buckets keep the cache bounded. */
export function setSpriteDeviceScale(zoomTimesDpr: number): void {
  const s = Math.ceil((Number.isFinite(zoomTimesDpr) ? zoomTimesDpr : 3) - 0.001);
  // Match the real device scale (max zoom 5 × DPR 2 = 10) so sprites are drawn down, never up.
  // The byte/entry caps bound memory if this fills the cache at high zoom.
  deviceScale = Math.max(2, Math.min(10, s));
}

export function spriteDeviceScale(): number {
  return deviceScale;
}

/**
 * Fetch (or render once) a sprite. `draw` receives a context already transformed so that
 * drawing at (0,0) in world px lands at the sprite's anchor — draw exactly as you would on
 * the main context around the object's origin. Returns null (caller should draw directly)
 * when the request is malformed or would blow the budget.
 */
export function getSprite(
  key: string,
  w: number,
  h: number,
  ax: number,
  ay: number,
  draw: (c: C) => void,
  wantMask = false,
): SpriteEntry | null {
  const k = key + '#' + deviceScale;
  const hit = entries.get(k);
  if (hit) { entries.delete(k); entries.set(k, hit); return hit; }

  const S = deviceScale;
  if (!(w > 0 && h > 0) || !Number.isFinite(w) || !Number.isFinite(h)) return null;
  const cw = Math.ceil(w * S) + PAD_PX * 2 * S;
  const ch = Math.ceil(h * S) + PAD_PX * 2 * S;
  if (cw * ch > MAX_SPRITE_PIXELS) return null;

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const c = canvas.getContext('2d');
  if (!c) return null;
  c.setTransform(S, 0, 0, S, (PAD_PX + ax) * S, (PAD_PX + ay) * S);
  draw(c);

  let mask: HTMLCanvasElement | null = null;
  if (wantMask) {
    mask = document.createElement('canvas');
    mask.width = cw;
    mask.height = ch;
    const m = mask.getContext('2d');
    if (m) {
      m.drawImage(canvas, 0, 0);
      m.globalCompositeOperation = 'source-in';
      m.fillStyle = '#ffffff';
      m.fillRect(0, 0, cw, ch);
    } else {
      mask = null;
    }
  }

  const bytes = cw * ch * 4 * (mask ? 2 : 1);
  while (entries.size > 0 && (entries.size >= MAX_ENTRIES || bytesUsed + bytes > MAX_BYTES)) {
    const oldestKey = entries.keys().next().value as string | undefined;
    if (oldestKey === undefined) break;
    const oldest = entries.get(oldestKey)!;
    bytesUsed -= oldest.bytes;
    entries.delete(oldestKey);
  }
  const rec: Rec = { canvas, mask, w: cw / S, h: ch / S, ax, ay, pad: PAD_PX, bytes };
  entries.set(k, rec);
  bytesUsed += bytes;
  return rec;
}

/** Stamp a cached sprite so the draw function's local origin lands at world (x, y). */
export function drawSprite(ctx: C, entry: SpriteEntry, x: number, y: number): void {
  ctx.drawImage(entry.canvas, x - entry.ax - entry.pad, y - entry.ay - entry.pad, entry.w, entry.h);
}

/** Drop everything. Called when the world seed changes (new Game/World). */
export function clearSpriteCache(): void {
  entries.clear();
  bytesUsed = 0;
}

/** Non-visual stats for the debug handle / scenarios. */
export function spriteCacheStats(): { entries: number; bytes: number; deviceScale: number; maxEntries: number; maxBytes: number } {
  return { entries: entries.size, bytes: bytesUsed, deviceScale, maxEntries: MAX_ENTRIES, maxBytes: MAX_BYTES };
}
