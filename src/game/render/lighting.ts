// Lighting for the world and cutaway (rendering-spec §3.3, §3.4, §8).
//
// Ambient is a uniform palette colour, so the lighting pass applies it with one flat `multiply` fill.
// The same bounded light list then adds cached tinted glow pools with `lighter` and
// draws emissive cores after the darkening. The combined textured-lightmap multiply
// measured over the DPR 2 frame budget in the harness Firefox, while this two-step
// path keeps the one visual clock and one light model inside it. Glow sprites are
// cached per colour and bounded; no per-light gradients or canvases are created.
//
// The lightmap/beam layers are allocated once and resized for the headlight and
// occluder passes. Gameplay `daylight()` / `dayPhase()` are untouched — the visual-only
// `skyState()` drives the ambient, lamp strength and emissive cores.
import { TAU } from '../core/constants';
import type { Game } from '../engine';
import { type SkyState } from '../art/palette';
import { houseLitParts } from '../art/world/townArt';
import { NODE } from '../../content/index';
import { settlementRadius } from '../world/settlement';
import { headlightEmitters } from './headlights';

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

/** One light pool, in world px. Colours are css rgb() strings; alpha is applied
 *  separately through `intensity`. */
export interface Light {
  x: number; y: number;   // world px
  r: number;              // pool radius in world px
  color: string;          // pool colour
  intensity: number;      // 0..1, already scaled by the sky model
  kind: string;           // 'headlight' | 'lens' | 'cabin' | 'door' | 'window' | 'town' | 'lamp' | 'lantern' | 'node' | 'landmark' | 'avatar' | 'emitter'
  /** True when the source is a physical emitter (lamp/lantern/node/landmark/emitter/lens) so
   *  it gets a bright emissive core after the multiply. Spill pools (headlight/cabin/door/
   *  window/town) do not — they are just ground/wall pools. */
  emissive: boolean;
}

// ---------------------------------------------------------------- offscreen layers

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

/** The reusable low-res beam mask canvas for the headlight pass. */
export interface BeamSurface { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; w: number; h: number }
export function beamSurface(): BeamSurface | null {
  if (!beamLayer.canvas || !beamLayer.ctx) return null;
  return { canvas: beamLayer.canvas, ctx: beamLayer.ctx, w: beamLayer.w, h: beamLayer.h };
}

// ---------------------------------------------------------------- light list

/** Reused across frames so a frame's lighting pass allocates no light records. */
const _lights: Light[] = [];
let _frameLights = 0;
let _frameEmissive = 0;

/** Collect a bounded, view-culled light list (≤ maxLights) for the frame, in priority
 *  order: headlight spill, the warm home halo plus hull-edge door/window spill, town
 *  plaza + lamps, watch lanterns, glowing nodes, landmarks, avatar lantern, bright
 *  emitters, then lowest-priority warm spill from visible house windows. Lamp
 *  intensities scale with `sky.emissionStrength`, so lights fade up at dusk/night and
 *  are off in daylight. Gameplay `daylight()` is not consulted here. */
export function collectLights(g: Game, sky: SkyState, x0: number, y0: number, x1: number, y1: number): Light[] {
  const list = _lights;
  list.length = 0;
  const lamp = sky.emissionStrength;
  const margin = 60; // world px, beyond the view rect
  // DPR-2 fallback: slightly smaller pools keep the additive fill-rate inside budget
  // without removing any light sources (emissive panes/core stay full strength).
  const poolScale = g.dpr > 1 ? 0.72 : 1;
  const add = (x: number, y: number, r: number, color: string, intensity: number, kind: string): void => {
    r *= poolScale;
    if (list.length >= LIGHT_BUDGET.maxLights || intensity <= 0) return;
    if (x < x0 - r - margin || x > x1 + r + margin || y < y0 - r - margin || y > y1 + r + margin) return;
    list.push({ x, y, r, color, intensity: Math.min(1, intensity), kind,
      emissive: kind === 'lamp' || kind === 'lantern' || kind === 'node' || kind === 'landmark' || kind === 'emitter' || kind === 'lens' });
  };

  // Daytime: lamps are off; only nothing else emits pools. Headlights need low light too.
  if (lamp <= 0.05 && g.speedNow <= 1) { _frameLights = 0; return list; }

  const cabin = g.st.light > 0 ? '#ffd166' : '#fff0df';
  const moving = g.speedNow > 1;
  const parked = !moving;

  // 1. Soft headlight spill ahead of the front bumper, plus the two lens markers.
  //    Full cone beams/occlusion are a separate beam pass; parked gets only a dim spill.
  //    The spill shrank with the calmed beams (26 r moving / 14 parked).
  if (lamp > 0.05) {
    const front = g.toWorld(g.hw + 22, 0);
    add(front.x, front.y, moving ? 26 : 14, cabin, lamp * (moving ? 0.5 * Math.min(1, g.speedNow / 4) : 0.15), 'headlight');
    for (const e of headlightEmitters(g)) {
      add(e.x, e.y, 2.5, '#fff3c4', lamp * (moving ? 0.8 : 0.5), 'lens');
    }
  }

  // 2. Cabin / warm home halo. The night balance widens this pool so the parked home lights its own
  //    ground and reads as the safest object in the dark. The warm door/window ground
  //    fans live in worldRender's drawVehicleWindowCores (drawn after the multiply), so
  //    no extra pools are needed and the 15-light night budget stays as before.
  add(g.v.x, g.v.y, Math.max(26, g.hw * 1.0) + g.st.light * 20, cabin,
    lamp * (0.36 + (g.av.inside ? 0.2 : parked ? 0.08 : 0)), 'cabin');

  // 3. Town plaza pool and lamps around it (mirrors townArt's lamp layout). Nearest
  //    town first so the cap keeps the most relevant ones.
  const towns = [...g.nearTowns].sort((a, b) => Math.hypot(a.x - g.v.x, a.y - g.v.y) - Math.hypot(b.x - g.v.x, b.y - g.v.y));
  for (const town of towns) {
    if (list.length >= LIGHT_BUDGET.maxLights) break;
    const plan = g.settlementPlan(town);
    const reach = plan.radius + 70;
    if (town.x + reach < x0 - margin || town.x - reach > x1 + margin || town.y + reach < y0 - margin || town.y - reach > y1 + margin) continue;
    const prosperity = Math.max(0, Math.min(4, Math.floor((g.townWealth[town.key] ?? 0) / 25)));
    add(town.x, town.y, Math.max(30, settlementRadius(town) * 0.36), '#f5c87a', lamp * 0.6, 'town');
    const count = 3 + prosperity + (town.tier === 'city' ? 2 : 0);
    for (let i = 0; i < count && list.length < LIGHT_BUDGET.maxLights; i++) {
      const a = (i / count) * TAU + 0.15;
      add(plan.center.x + Math.cos(a) * plan.plaza * 0.72, plan.center.y + Math.sin(a) * plan.plaza * 0.55, 7, '#ffe9a8', lamp * 0.4, 'lamp');
    }

  }

  // 4. Watch lanterns.
  for (const r of g.residents) {
    if (list.length >= LIGHT_BUDGET.maxLights) break;
    if (!r.indoors && r.def.role === 'watch') add(r.x + 3, r.y - 7, 14, '#ffd166', lamp * 0.55, 'lantern');
  }

  // 5. Glowing nodes (already view-culled in g.viewNodes).
  for (const n of g.viewNodes) {
    if (list.length >= LIGHT_BUDGET.maxLights) break;
    const gx = NODE[n.kind]?.glow;
    if (gx) add(n.x, n.y - 4, 10 * n.size, gx, lamp * 0.5, 'node');
  }

  // 6. Landmarks: lighthouse, camp, obelisk.
  for (const lm of g.nearLandmarks) {
    if (list.length >= LIGHT_BUDGET.maxLights) break;
    if (lm.def.shape === 'lighthouse' || lm.def.shape === 'camp' || lm.def.shape === 'obelisk') {
      add(lm.x, lm.y - 10, 26, '#ffd166', lamp * 0.5, 'landmark');
    }
  }

  // 7. Avatar lantern when outside.
  if (!g.av.inside) add(g.av.x, g.av.y, 14, '#ffd166', lamp * 0.4, 'avatar');

  // 8. Bright emitter particles (fireflies, sparks) near the camera, capped.
  let emit = 0;
  for (const p of g.particles) {
    if (emit >= 6 || list.length >= LIGHT_BUDGET.maxLights) break;
    if (p.kind === 5 || p.kind === 7) { add(p.x, p.y, 4, p.color, 0.55, 'emitter'); emit++; }
  }

  // 9. Warm spill from house windows is lowest priority: put it in the budget only
  //    after the actual lantern/node/landmark emitters, so a dense city cannot starve
  //    them. The bright panes themselves are drawn separately and are never capped.
  let windowPools = 0;
  for (const town of towns) {
    if (list.length >= LIGHT_BUDGET.maxLights || windowPools >= 3) break;
    const plan = g.settlementPlan(town);
    const reach = plan.radius + 70;
    if (town.x + reach < x0 - margin || town.x - reach > x1 + margin || town.y + reach < y0 - margin || town.y - reach > y1 + margin) continue;
    for (const h of plan.houses) {
      if (list.length >= LIGHT_BUDGET.maxLights || windowPools >= 3) break;
      const lit = houseLitParts(h, town);
      if (lit.cx + lit.r < x0 - margin || lit.cx - lit.r > x1 + margin || lit.cy + lit.r < y0 - margin || lit.cy - lit.r > y1 + margin) continue;
      const before = list.length;
      add(lit.cx, lit.cy, lit.r, '#f5c87a', lamp * 0.35, 'window');
      if (list.length > before) windowPools++;
    }
  }

  _frameLights = list.length;
  return list;
}

// ---------------------------------------------------------------- compositing
//
// A full-screen image multiply of the combined lightmap measured ~16.6 ms at DPR 2 in
// the harness Firefox; a uniform ambient multiply plus additive cached glows measured
// ~6.2 ms for the same 15-light set. The ambient palette is uniform, so a flat multiply
// is exact for it, while the same bounded light list still drives the additive pools.
// This keeps one visual clock and one light model without a full-screen textured blend.
// The lightmap layer can still be used for beam masks and any future spatial ambient.

/** Multiplicative ambient palette fill. Uniform by construction; skipped when near-white. */
export function applyAmbientMultiply(ctx: CanvasRenderingContext2D, sky: SkyState, W: number, H: number): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = sky.ambient;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

const GLOW_SIZE = 128;
const MAX_TINTED_GLOWS = 32;
const POOL_GAIN = 0.5;
let _whiteGlow: HTMLCanvasElement | null = null;
const _tintedGlows = new Map<string, HTMLCanvasElement>();

function whiteGlowCanvas(): HTMLCanvasElement | null {
  if (_whiteGlow) return _whiteGlow;
  const cv = document.createElement('canvas');
  cv.width = GLOW_SIZE; cv.height = GLOW_SIZE;
  const c = cv.getContext('2d');
  if (!c) return null;
  const g = c.createRadialGradient(GLOW_SIZE / 2, GLOW_SIZE / 2, 0, GLOW_SIZE / 2, GLOW_SIZE / 2, GLOW_SIZE / 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
  _whiteGlow = cv;
  return cv;
}

/** Cache one tinted radial glow sprite per light colour (bounded, no per-light gradients). */
function tintedGlowFor(color: string): HTMLCanvasElement | null {
  const hit = _tintedGlows.get(color);
  if (hit) return hit;
  const white = whiteGlowCanvas();
  if (!white) return null;
  const cv = document.createElement('canvas');
  cv.width = GLOW_SIZE; cv.height = GLOW_SIZE;
  const c = cv.getContext('2d');
  if (!c) return null;
  c.drawImage(white, 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = color;
  c.fillRect(0, 0, GLOW_SIZE, GLOW_SIZE);
  if (_tintedGlows.size >= MAX_TINTED_GLOWS) {
    const oldest = _tintedGlows.keys().next().value as string | undefined;
    if (oldest !== undefined) _tintedGlows.delete(oldest);
  }
  _tintedGlows.set(color, cv);
  return cv;
}

/** Add the frame's light pools directly over the ambient-multiplied scene, masked by
 *  cached soft glow sprites. Screen-space additive; no lightmap image blend. */
export function drawLightPools(
  ctx: CanvasRenderingContext2D, lights: ReadonlyArray<Light>,
  z: number, W: number, H: number, camX: number, camY: number, ox: number, oy: number,
): void {
  if (!lights.length) return;
  const sx = (wx: number) => (wx - camX) * z + W / 2 + ox;
  const sy = (wy: number) => (wy - camY) * z + H / 2 + oy;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.globalCompositeOperation = 'lighter';
  for (const light of lights) {
    const glow = tintedGlowFor(light.color);
    if (!glow) continue;
    const cx = sx(light.x), cy = sy(light.y), r = light.r * z;
    ctx.globalAlpha = Math.min(1, light.intensity * POOL_GAIN);
    ctx.drawImage(glow, cx - r, cy - r, 2 * r, 2 * r);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- emissive pass

/** Draw bright cores after the darkness composite so lamp cores, window panes, glowing
 *  node cores, headlight lenses and emitter cores stay bright instead of being darkened
 *  by the multiply. Screen space, additive (`lighter`). */
export function drawEmissiveCores(
  ctx: CanvasRenderingContext2D, lights: ReadonlyArray<Light>,
  z: number, W: number, H: number, camX: number, camY: number, ox: number, oy: number,
): void {
  let drawn = 0;
  const sx = (wx: number) => (wx - camX) * z + W / 2 + ox;
  const sy = (wy: number) => (wy - camY) * z + H / 2 + oy;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalCompositeOperation = 'lighter';
  for (const light of lights) {
    if (!light.emissive) continue;
    const cx = sx(light.x), cy = sy(light.y);
    const coreR = Math.max(1.1, light.r * z * 0.18);
    const alpha = Math.min(1, light.intensity * 0.9 + 0.12);
    ctx.fillStyle = light.color;
    ctx.globalAlpha = alpha;
    ctx.beginPath(); ctx.arc(cx, cy, coreR, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.globalAlpha = alpha * 0.3;
    ctx.beginPath(); ctx.arc(cx, cy, coreR * 0.3, 0, TAU); ctx.fill();
    drawn++;
  }
  ctx.restore();
  _frameEmissive = drawn;
}

// ---------------------------------------------------------------- debug

/** Non-visual per-frame lighting counters for `?debug=1` probes. */
export function lightingDebug(): { lights: number; emissive: number; lightmap: LayerInfo | null; beam: LayerInfo | null } {
  return { lights: _frameLights, emissive: _frameEmissive, ...lightingLayerInfo() };
}

/** Debug-only snapshot of the current frame's light list (kind/radius/intensity). */
export function lightingLightList(): { kind: string; r: number; intensity: number }[] {
  return _lights.map((l) => ({ kind: l.kind, r: +l.r.toFixed(1), intensity: +l.intensity.toFixed(3) }));
}

/** Rough per-phase averages (ms/frame) to attribute the lighting cost. */
export interface LightingTiming { frames: number; clouds: number; collect: number; ambient: number; pools: number; beams: number; emissive: number; windows: number }
const _timing: LightingTiming = { frames: 0, clouds: 0, collect: 0, ambient: 0, pools: 0, beams: 0, emissive: 0, windows: 0 };

/** Record one rendered frame's phase timings (cheap; exposed only for debug probes).
 *  Numbers instead of a record so the hot path allocates nothing. */
export function recordLightingTiming(
  clouds: number, collect: number, ambient: number, pools: number, beams: number, emissive: number, windows: number,
): void {
  _timing.frames++;
  _timing.clouds += clouds;
  _timing.collect += collect;
  _timing.ambient += ambient;
  _timing.pools += pools;
  _timing.beams += beams;
  _timing.emissive += emissive;
  _timing.windows += windows;
}

export function resetLightingTiming(): void {
  _timing.frames = 0; _timing.clouds = 0; _timing.collect = 0; _timing.ambient = 0; _timing.pools = 0; _timing.beams = 0; _timing.emissive = 0; _timing.windows = 0;
}

export function lightingTiming(): LightingTiming {
  const n = Math.max(1, _timing.frames);
  return {
    frames: _timing.frames,
    clouds: +(_timing.clouds / n).toFixed(3),
    collect: +(_timing.collect / n).toFixed(3),
    ambient: +(_timing.ambient / n).toFixed(3),
    pools: +(_timing.pools / n).toFixed(3),
    beams: +(_timing.beams / n).toFixed(3),
    emissive: +(_timing.emissive / n).toFixed(3),
    windows: +(_timing.windows / n).toFixed(3),
  };
}
