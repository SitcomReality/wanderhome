// Dual-beam headlights: corner emitters, soft cones, and occluder shadow wedges.
//
// M1 night balance: the beams are two gentle lamps, not searchlights — shorter reach
// (150 → 126 world px), a slightly tighter cone (0.38 → 0.33 rad half-angle), a softer
// radial falloff and a lower additive strength. The warm home fill in lighting.ts and
// the lit window/door cores carry the parked scene instead.
//
// Beams are built into the existing reusable low-res beam canvas in world space, then
// composited additively only over their screen-space bounding box. That keeps the cost
// proportional to the lit area instead of reintroducing the full-screen textured blend
// M1 deliberately dropped for DPR-2 pacing. The light is additive at the M1 lighting
// stage (after ambient/light pools, before emissive cores), so the M1 light model and
// all shadows/window/emissive behavior stay intact.
//
// Emitters are the two front-corner marker lights of the vehicle; full beams run while
// driving in low light, while parked uses the dim spill/lens markers from lighting.ts.
// Occluders are the same visible solid world objects used for cast shadows: trees,
// rocks, ruins, cacti and town houses/watchtowers. Their shadow wedges are cut with
// destination-out (core + wider penumbra), never canvas blur filters.
import type { Game } from '../engine';
import type { SkyState } from '../art/palette';
import { NODE } from '../../content/index';
import { houseMeasure } from '../art/world/townArt';

const TAU = Math.PI * 2;
const HALF_ANGLE = 0.33; // ~19 degrees half-angle (was 0.38 at M0; calmer, less searchlight)
const REACH = 126; // world px (was 150); the visual-shadows tree strip spans dx 20..155,
                   // so trees out to ~126 still catch the beam and read through the cuts
const DPR2_REACH = 0.75; // fallback: slightly shorter reach when backing DPR is 2 (~94 px)
const OCCLUDERS_DPR1 = 32;
const OCCLUDERS_DPR2 = 16;
const TEX_W = 256;
const TEX_H = Math.ceil(TEX_W * 2 * Math.tan(HALF_ANGLE));

export interface BeamCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
}

/** Debug-only force for deterministic captures; null restores automatic speed behavior. */
let _debugMoving: boolean | null = null;
export function setHeadlightDebug(moving: boolean | null): void { _debugMoving = moving; }
export function headlightDebugState(): { forced: boolean; moving: boolean } {
  return { forced: _debugMoving !== null, moving: _debugMoving ?? false };
}

/** Front-corner emitter positions in world space (also used by the lens/spill lights).
 *  M1: aligned with the new front bumper lamps in shellArt.drawExteriorTrim. */
export function headlightEmitters(g: Game): { x: number; y: number }[] {
  return [-1, 1].map((side) => g.toWorld(g.hw + 4.5, side * (g.hh - 4.8)));
}

// ---------------------------------------------------------------- cone texture

let _coneTex: HTMLCanvasElement | null = null;

/** One cached warm cone texture with soft radial + angular falloff. The texture's apex
 *  is at x=0 on the vertical centreline and its axis runs along +x; its height encodes
 *  HALF_ANGLE. Generated once, never per frame. */
function coneTexture(): HTMLCanvasElement | null {
  if (_coneTex) return _coneTex;
  const cv = document.createElement('canvas');
  cv.width = TEX_W; cv.height = TEX_H;
  const c = cv.getContext('2d');
  if (!c) return null;
  const img = c.createImageData(TEX_W, TEX_H);
  const midY = TEX_H / 2;
  for (let y = 0; y < TEX_H; y++) {
    const dy = y + 0.5 - midY;
    for (let x = 0; x < TEX_W; x++) {
      const dx = x + 0.5;
      const ang = Math.abs(Math.atan2(dy, dx)) / HALF_ANGLE;
      if (ang >= 1) continue;
      const radial = x / (TEX_W - 1);
      if (radial >= 1) continue;
      const core = 1 - ang;
      const angular = core * core * (3 - 2 * core);
      // M1: steeper radial falloff and a dimmer peak kill the hot apex core so the cone
      // reads as a lamp pool that fades out, not a bright wedge.
      const alpha = Math.pow(1 - radial, 1.65) * angular * 0.82;
      const i = (y * TEX_W + x) * 4;
      img.data[i] = 255; img.data[i + 1] = 234; img.data[i + 2] = 178;
      img.data[i + 3] = Math.round(Math.min(1, alpha) * 255);
    }
  }
  c.putImageData(img, 0, 0);
  _coneTex = cv;
  return cv;
}

// ---------------------------------------------------------------- occluders

interface BeamOccluder { x: number; y: number; r: number }

function nodeBeamRadius(shape: string | undefined, s: number): number {
  switch (shape) {
    case 'tree': return 6 * s;
    case 'bigtree': return 10 * s;
    case 'pine': return 5.5 * s;
    case 'dead': return 2.5 * s;
    case 'palm': return 4 * s;
    case 'cactus': return 3.5 * s;
    case 'rock': return 4.5 * s;
    case 'ruin': return 4.5 * s;
    case 'crystal': return 5 * s;
    case 'coral': return 4 * s;
    default: return 0;
  }
}

function collectOccluders(g: Game, reach: number): BeamOccluder[] {
  const list: BeamOccluder[] = [];
  const maxDist = reach + 14;
  for (const n of g.viewNodes) {
    const r = nodeBeamRadius(NODE[n.kind]?.shape, n.size);
    if (r <= 0) continue;
    if (Math.hypot(n.x - g.v.x, n.y - g.v.y) > maxDist) continue;
    list.push({ x: n.x, y: n.y, r });
  }
  for (const town of g.nearTowns) {
    const plan = g.settlementPlan(town);
    if (Math.hypot(town.x - g.v.x, town.y - g.v.y) > plan.radius + maxDist) continue;
    for (const h of plan.houses) {
      const m = houseMeasure(h, town);
      if (Math.hypot(h.x - g.v.x, h.y - g.v.y) > maxDist + m.w) continue;
      list.push({ x: h.x, y: h.y - m.bodyH * 0.4, r: m.w * 0.5 + 2 });
    }
    const watch = plan.watch;
    if (watch && Math.hypot(watch.x - g.v.x, watch.y - g.v.y) <= maxDist + 5) {
      list.push({ x: watch.x, y: watch.y - 5, r: 4 });
    }
  }
  list.sort((a, b) => Math.hypot(a.x - g.v.x, a.y - g.v.y) - Math.hypot(b.x - g.v.x, b.y - g.v.y));
  return list.slice(0, g.dpr > 1 ? OCCLUDERS_DPR2 : OCCLUDERS_DPR1);
}

// ---------------------------------------------------------------- beam pass

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
}

/** Cut one occluder's shadow wedge out of the already-lit beam mask. */
function cutOccluder(
  b: CanvasRenderingContext2D, e: { x: number; y: number }, centerAngle: number,
  occ: BeamOccluder, reach: number, alpha: number, widen: number, nearScale: number,
): void {
  const dx = occ.x - e.x, dy = occ.y - e.y;
  const dist = Math.hypot(dx, dy);
  if (dist < occ.r * 0.8 || dist - occ.r > reach * 1.2) return;
  const ang = Math.atan2(dy, dx);
  const a = Math.asin(Math.min(0.985, occ.r / dist)) + widen;
  if (Math.abs(angleDiff(ang, centerAngle)) - a > HALF_ANGLE + 0.06) return;
  const t = Math.sqrt(Math.max(0, dist * dist - occ.r * occ.r)) * nearScale;
  const far = reach * 1.15;
  const a1 = ang - a, a2 = ang + a;
  b.save();
  b.globalCompositeOperation = 'destination-out';
  b.globalAlpha = alpha;
  b.fillStyle = '#000';
  // The occluder's own silhouette.
  b.beginPath(); b.arc(occ.x, occ.y, occ.r, 0, TAU); b.fill();
  // Its projected shadow wedge, starting at the tangent distance (never behind the base).
  b.beginPath();
  b.moveTo(e.x + Math.cos(a1) * t, e.y + Math.sin(a1) * t);
  b.lineTo(e.x + Math.cos(a2) * t, e.y + Math.sin(a2) * t);
  b.lineTo(e.x + Math.cos(a2) * far, e.y + Math.sin(a2) * far);
  b.lineTo(e.x + Math.cos(a1) * far, e.y + Math.sin(a1) * far);
  b.closePath(); b.fill();
  b.restore();
}

/** Build and additively composite the two headlight cones. No-op in daylight or while
 *  parked (the lens/spill markers in lighting.ts cover that state). */
export function drawHeadlightBeams(
  g: Game, ctx: CanvasRenderingContext2D, sky: SkyState, beam: BeamCanvas,
  z: number, W: number, H: number, camX: number, camY: number, ox: number, oy: number,
): void {
  const moving = _debugMoving !== null ? _debugMoving : g.speedNow > 1;
  if (!moving || sky.emissionStrength <= 0.05) return;
  const tex = coneTexture();
  if (!tex) return;
  const reach = REACH * (g.dpr > 1 ? DPR2_REACH : 1);
  const strength = Math.min(1, sky.emissionStrength);
  const emitters = headlightEmitters(g);
  const occluders = collectOccluders(g, reach);
  const b = beam.ctx;

  // Clear and draw in world coordinates mapped to the low-res beam canvas.
  b.setTransform(1, 0, 0, 1, 0, 0);
  b.globalAlpha = 1;
  b.globalCompositeOperation = 'source-over';
  b.clearRect(0, 0, beam.w, beam.h);
  const bsx = beam.w / W, bsy = beam.h / H;
  b.setTransform(z * bsx, 0, 0, z * bsy, (W / 2 - camX * z + ox) * bsx, (H / 2 - camY * z + oy) * bsy);
  b.imageSmoothingEnabled = true;

  const k = reach / TEX_W;
  b.globalCompositeOperation = 'lighter';
  for (const e of emitters) {
    b.save();
    b.translate(e.x, e.y);
    b.rotate(g.v.angle);
    b.globalAlpha = strength * 0.52;
    b.drawImage(tex, 0, -TEX_H / 2 * k, TEX_W * k, TEX_H * k);
    b.restore();
  }

  // Occluder wedges. First a soft penumbra, then the full-strength core.
  for (const e of emitters) {
    for (const occ of occluders) {
      cutOccluder(b, e, g.v.angle, occ, reach, 0.32, 0.045, 0.9);
      cutOccluder(b, e, g.v.angle, occ, reach, 1, 0, 1);
    }
  }

  // Composite only the beam's screen-space bounding box additively.
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const e of emitters) {
    const addPoint = (wx: number, wy: number) => {
      const sx = (wx - camX) * z + W / 2 + ox, sy = (wy - camY) * z + H / 2 + oy;
      if (sx < x0) x0 = sx; if (sx > x1) x1 = sx;
      if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
    };
    addPoint(e.x, e.y);
    for (const side of [-1, 1]) {
      const a = g.v.angle + side * HALF_ANGLE;
      addPoint(e.x + Math.cos(a) * reach, e.y + Math.sin(a) * reach);
    }
  }
  x0 = Math.max(0, Math.floor(x0 - 6)); y0 = Math.max(0, Math.floor(y0 - 6));
  x1 = Math.min(W, Math.ceil(x1 + 6)); y1 = Math.min(H, Math.ceil(y1 + 6));
  if (x1 <= x0 || y1 <= y0) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingEnabled = true;
  ctx.globalAlpha = 1;
  ctx.drawImage(
    beam.canvas, x0 * bsx, y0 * bsy, (x1 - x0) * bsx, (y1 - y0) * bsy,
    x0, y0, x1 - x0, y1 - y0,
  );
  ctx.restore();
}
