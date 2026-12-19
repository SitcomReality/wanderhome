// Reusable offscreen lighting layers (M0 scaffold — rendering-spec §3.3, §7.2, §8).
//
// One low-resolution ambient lightmap and one beam mask canvas, shared by the whole frame.
// M0 only allocates/resizes them and defines the budget; nothing is composited yet. M1
// fills the lightmap (ambient + light pools, `multiply`) and M2 builds the beam mask with
// occluder wedges. No per-frame canvas allocation happens outside initial allocation/resize.
export const LIGHT_BUDGET = {
  /** Lightmap scale range relative to the backing store (§8.1). */
  scaleMin: 0.25,
  scaleMax: 0.33,
  /** Hard caps: longest side ~800 px, total ~0.35 MP. */
  maxSidePx: 800,
  maxPixels: 358_400,
  /** Visible/important light pools per frame. */
  maxLights: 64,
  /** Headlight/beam occluders per frame. */
  maxOccluders: 32,
  /** Active beam masks at once. */
  maxActiveBeams: 2,
} as const;

export interface LayerInfo { w: number; h: number; scale: number }

interface Layer {
  canvas: HTMLCanvasElement | null;
  ctx: CanvasRenderingContext2D | null;
  w: number;
  h: number;
  scale: number;
}

const lightLayer: Layer = { canvas: null, ctx: null, w: 0, h: 0, scale: 0 };
const beamLayer: Layer = { canvas: null, ctx: null, w: 0, h: 0, scale: 0 };

/** Pick the lightmap/beam resolution for a backing-store size: start at scaleMax and shrink
 *  until both the longest-side and total-pixel caps hold. */
export function layerTargetSize(backW: number, backH: number): LayerInfo {
  let scale = LIGHT_BUDGET.scaleMax;
  let w = 1, h = 1;
  for (let i = 0; i < 24; i++) {
    w = Math.max(1, Math.round(backW * scale));
    h = Math.max(1, Math.round(backH * scale));
    if (w <= LIGHT_BUDGET.maxSidePx && h <= LIGHT_BUDGET.maxSidePx && w * h <= LIGHT_BUDGET.maxPixels) break;
    scale *= 0.85;
  }
  return { w, h, scale };
}

function ensure(layer: Layer, info: LayerInfo): void {
  if (layer.canvas && layer.w === info.w && layer.h === info.h) return;
  if (!layer.canvas) {
    layer.canvas = document.createElement('canvas');
    layer.ctx = layer.canvas.getContext('2d');
  }
  if (!layer.canvas) return;
  layer.canvas.width = info.w;
  layer.canvas.height = info.h;
  layer.w = info.w;
  layer.h = info.h;
  layer.scale = info.scale;
}

/** Call once per frame from the world renderer with the backing-store size. A no-op while
 *  the size is unchanged; resizing clears the layers, which is fine before they are drawn. */
export function syncLightingLayers(backW: number, backH: number): void {
  const info = layerTargetSize(backW, backH);
  ensure(lightLayer, info);
  ensure(beamLayer, info);
}

/** Non-visual info for the debug handle / scenarios. */
export function lightingLayerInfo(): { lightmap: LayerInfo | null; beam: LayerInfo | null } {
  const snap = (l: Layer): LayerInfo | null => (l.canvas ? { w: l.w, h: l.h, scale: l.scale } : null);
  return { lightmap: snap(lightLayer), beam: snap(beamLayer) };
}
