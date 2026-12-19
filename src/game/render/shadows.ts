// Cast sun/moon shadows in the ground shadow layer (rendering-spec §4, §5).
//
// Drawn after cloud shadows and before the Y-sorted body pass, so cast shadows
// fall on terrain/town ground and sit under bodies without covering them.
//
// Projection: the cached silhouette is laid onto the ground — its up axis maps
// along `shadowDir` by L (L = shadowLenFactor × artFactor, world px of shadow
// per world px of height) and its width stays perpendicular. The base at local
// (0,0) stays at the caster base, so shadows never detach; the canopy/top ends
// at height × L. No clips, filters, gradients or per-frame canvases: one
// drawImage (or one fill) per caster.
//
// Moon mode at night scales alpha well below daytime so moon shadows never
// compete with lamps/headlights. Gameplay `daylight()` / `dayPhase()` are
// untouched — the visual sky model drives everything.
import type { Game } from '../engine';
import type { SkyState } from '../art/palette';
import { type C } from '../art/primitives';
import { getSprite, spriteDeviceScale } from '../art/spriteCache';
import { settlementStyle } from '../world/settlement';
import { houseMeasure } from '../art/world/townArt';
import { nodeSpriteRequest } from '../art/world/nodeBodies';
import { NODE } from '../../content/index';

// ---------------------------------------------------------------- shadow model constants

/** Art scale on shadow reach: length = height × shadowLenFactor × this. */
const SHADOW_ART_FACTOR = 0.7;
/** Simple footprint shadows draw at this fraction of the sky shadow alpha. */
const SIMPLE_ALPHA = 0.45;
/** Night floor: moon shadows keep this fraction of the daytime alpha. */
const MOON_ALPHA = 0.4;
/** Tall casters shorter than this never cast. */
const MIN_CAST_HEIGHT = 2;
/** Cap on silhouette jobs per frame (plenty at DPR1, thinned at DPR2, like clouds). */
const MAX_CASTERS_DPR1 = 120;
const MAX_CASTERS_DPR2 = 12;
/** Cheap flattened footprints have their own cap so they can never crowd out silhouettes. */
const MAX_SIMPLE_DPR1 = 80;
const MAX_SIMPLE_DPR2 = 16;
/** Max tinted-mask cache entries. */
const TINT_CACHE_MAX = 96;

/** Caster metadata — data-driven per shape class, not scattered per-id checks. */
export interface CasterSpec { kind: 'tall' | 'simple' | 'none'; height: (s: number) => number; }

export function casterSpec(shape: string | undefined): CasterSpec | null {
  switch (shape) {
    case 'tree': return { kind: 'tall', height: (s) => 16 * s };
    case 'bigtree': return { kind: 'tall', height: (s) => 23 * s };
    case 'pine': return { kind: 'tall', height: (s) => 18 * s };
    case 'dead': return { kind: 'tall', height: (s) => 13 * s };
    case 'cactus': return { kind: 'tall', height: (s) => 12 * s };
    case 'ruin': return { kind: 'tall', height: (s) => 7 * s };
    case 'skull': return { kind: 'tall', height: (s) => 8 * s };
    case 'bush': case 'rock': return { kind: 'simple', height: (s) => 5 * s };
    case 'palm': return { kind: 'simple', height: (s) => 12 * s };
    default: return null;
  }
}

// ---------------------------------------------------------------- tinted-silhouette cache
//
// Cached masks are white alpha shapes (spriteCache). To tint them to the
// palette shadow colour we fill `source-in` over the mask into a small canvas
// keyed by sprite key + device scale + a quantised colour bucket. Bounded and
// LRU-evicted; cleared implicitly by keying on device scale. No per-frame
// canvas or gradient allocation.
const tintCache = new Map<string, HTMLCanvasElement>();
const tintOrder: string[] = [];

function quantizeColor(c: string): string {
  const m = /^rgb\((\d+),(\d+),(\d+)\)$/.exec(c);
  if (!m) return c;
  const q = (v: number) => Math.round(v / 16) * 16;
  return `rgb(${q(+m[1])},${q(+m[2])},${q(+m[3])})`;
}

function tintKey(spriteKey: string, color: string): string {
  return `${spriteKey}#${spriteDeviceScale()}#${quantizeColor(color)}`;
}

export function getTintedMask(mask: HTMLCanvasElement, spriteKey: string, color: string): HTMLCanvasElement | null {
  const key = tintKey(spriteKey, color);
  const hit = tintCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = mask.width; c.height = mask.height;
  const tc = c.getContext('2d');
  if (!tc) return null;
  tc.drawImage(mask, 0, 0);
  tc.globalCompositeOperation = 'source-in';
  tc.fillStyle = color;
  tc.fillRect(0, 0, c.width, c.height);
  while (tintCache.size >= TINT_CACHE_MAX) {
    const oldest = tintOrder.shift();
    if (oldest) tintCache.delete(oldest);
  }
  tintCache.set(key, c);
  tintOrder.push(key);
  return c;
}

export function clearTintCache(): void {
  tintCache.clear();
  tintOrder.length = 0;
}

// ---------------------------------------------------------------- shadow jobs

interface Rect { x0: number; y0: number; x1: number; y1: number }

type MaskJob = {
  kind: 'mask'; baseX: number; baseY: number; height: number;
  spriteKey: string; w: number; h: number; ax: number; ay: number;
  draw: (ctx: C) => void;
};
type ShapeJob = {
  kind: 'shape'; baseX: number; baseY: number; height: number;
  /** Conservative horizontal half-extent of the shape's local footprint. */
  half: number;
  fill: (ctx: C) => void;
};
type EllipseJob = {
  kind: 'ellipse'; baseX: number; baseY: number; rx: number; ry: number;
};
type ShadowJob = MaskJob | ShapeJob | EllipseJob;

function intersects(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}

/** Conservative world-space rect of a job's shadow (base + full reach). */
function jobShadowRect(job: ShadowJob, dirX: number, dirY: number, L: number): Rect {
  let cx = 0, cy = 0, half = 0, height = 0;
  if (job.kind === 'mask') { cx = job.baseX; cy = job.baseY; half = Math.max(job.ax, job.w - job.ax); height = job.ay; }
  else if (job.kind === 'shape') { cx = job.baseX; cy = job.baseY; half = job.half; height = job.height; }
  else { cx = job.baseX; cy = job.baseY; half = Math.max(job.rx, job.ry); height = 1; }
  const reach = L * Math.max(height, 1);
  return {
    x0: cx - half - Math.abs(dirX) * reach,
    y0: cy - half - Math.abs(dirY) * reach,
    x1: cx + half + Math.abs(dirX) * reach,
    y1: cy + half + Math.abs(dirY) * reach,
  };
}

// ---------------------------------------------------------------- caster collection

function collectNodeJobs(g: Game, jobs: ShadowJob[]): void {
  for (const n of g.viewNodes) {
    const spec = casterSpec(NODE[n.kind]?.shape);
    if (!spec) continue;
    const s = n.size;
    const height = spec.height(s);
    if (height < MIN_CAST_HEIGHT) continue;
    const baseX = n.x, baseY = n.y;
    if (spec.kind === 'simple') {
      jobs.push({ kind: 'ellipse', baseX, baseY, rx: height * 0.5, ry: height * 0.22 });
      continue;
    }
    const req = nodeSpriteRequest(n.kind, s, n.seedv);
    if (!req || !req.mask) continue;
    jobs.push({ kind: 'mask', baseX, baseY, height, spriteKey: req.key, w: req.w, h: req.h, ax: req.ax, ay: req.ay, draw: req.draw });
  }
}

function collectHouseJobs(g: Game, jobs: ShadowJob[], x0: number, y0: number, x1: number, y1: number): void {
  for (const town of g.nearTowns) {
    const plan = g.settlementPlan(town);
    const style = settlementStyle(town);
    for (const h of plan.houses) {
      const m = houseMeasure(h, town);
      const baseX = m.x, baseY = m.y;
      const height = m.bodyH + m.roofH;
      if (height < MIN_CAST_HEIGHT) continue;
      const reachHalf = height * 0.6 + m.w / 2;
      if (baseX + reachHalf < x0 || baseX - reachHalf > x1 || baseY + reachHalf < y0 || baseY - reachHalf > y1) continue;
      const fill = (ctx: C) => {
        // Body.
        ctx.beginPath(); ctx.rect(-m.w / 2, -m.bodyH, m.w, m.bodyH); ctx.fill();
        // Roof, shaped by the local building tradition.
        const rw = m.w, rh = m.roofH;
        ctx.beginPath();
        if (m.roofH <= 0) { ctx.fill(); return; }
        if (style.roofShape === 'flat') {
          ctx.rect(-rw / 2, -m.bodyH - rh, rw, rh);
        } else if (style.roofShape === 'thatch') {
          ctx.moveTo(-rw / 2, -m.bodyH); ctx.lineTo(0, -m.bodyH - rh * 1.1); ctx.lineTo(rw / 2, -m.bodyH); ctx.closePath();
        } else {
          // gable / steep: a symmetrical pitched roof.
          ctx.moveTo(-rw / 2, -m.bodyH); ctx.lineTo(0, -m.bodyH - rh); ctx.lineTo(rw / 2, -m.bodyH); ctx.closePath();
        }
        ctx.fill();
      };
      jobs.push({ kind: 'shape', baseX, baseY, height, half: m.w / 2 + 2, fill });
    }
    // Watchtower, if the plan has one (easy and grounded at the town edge).
    const watch = plan.watch;
    if (watch) {
      jobs.push({
        kind: 'shape', baseX: watch.x, baseY: watch.y, height: 11, half: 4,
        fill: (ctx: C) => { ctx.beginPath(); ctx.rect(-2, -9, 4, 9); ctx.moveTo(-3, -9); ctx.lineTo(0, -11); ctx.lineTo(3, -9); ctx.closePath(); ctx.fill(); },
      });
    }
  }
}

/** Simple casters: residents, the outside avatar, cats, mobs, low nodes. */
function collectSimpleJobs(g: Game, jobs: ShadowJob[], x0: number, y0: number, x1: number, y1: number): void {
  const push = (x: number, y: number, rx: number, ry: number) => {
    if (x < x0 - 12 || x > x1 + 12 || y < y0 - 12 || y > y1 + 12) return;
    jobs.push({ kind: 'ellipse', baseX: x, baseY: y, rx, ry });
  };
  for (const r of g.residents) push(r.x, r.y, 2.6, 0.9);
  for (const c of Object.values(g.townCats)) push(c.x, c.y, 2.2, 0.8);
  for (const m of g.mobs) {
    if (m.def.flying) continue;
    push(m.x, m.y, m.def.r * 0.7, m.def.r * 0.25);
  }
  if (!g.av.inside) push(g.av.x, g.av.y, 3.0, 1.0);
}

/** Vehicle: a cheap directional hull shadow alongside the existing contact AO. */
function collectVehicleJob(g: Game, jobs: ShadowJob[]): void {
  const v = g.v;
  const height = Math.max(g.hh, 6);
  jobs.push({ kind: 'ellipse', baseX: v.x, baseY: v.y, rx: g.hw + 2, ry: height * 0.35 });
}

// ---------------------------------------------------------------- drawing

const TAU = Math.PI * 2;
const ellipse = (ctx: C, x: number, y: number, rx: number, ry: number) => {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
};

/** Draw one shadow job under the row-projection shear anchored at its base. */
function shadowTransform(ctx: C, baseX: number, baseY: number, dirX: number, dirY: number, L: number): void {
  // Ground projection: the object's up axis (-y) maps along shadowDir by L; its
  // width maps perpendicular. Local (0,0) is the base and stays anchored there.
  const px = -dirY, py = dirX;
  ctx.transform(px, py, -dirX * L, -dirY * L, baseX, baseY);
}

function drawMaskJob(ctx: C, job: MaskJob, dirX: number, dirY: number, L: number, color: string, alpha: number): void {
  const entry = getSprite(job.spriteKey, job.w, job.h, job.ax, job.ay, job.draw, true);
  if (!entry || !entry.mask) return;
  const tinted = getTintedMask(entry.mask, job.spriteKey, color);
  if (!tinted) return;
  ctx.save();
  shadowTransform(ctx, job.baseX, job.baseY, dirX, dirY, L);
  ctx.globalAlpha = alpha;
  ctx.drawImage(tinted, -entry.ax - entry.pad, -entry.ay - entry.pad, entry.w, entry.h);
  ctx.restore();
}

function drawShapeJob(ctx: C, job: ShapeJob, dirX: number, dirY: number, L: number, color: string, alpha: number): void {
  ctx.save();
  shadowTransform(ctx, job.baseX, job.baseY, dirX, dirY, L);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  job.fill(ctx);
  ctx.restore();
}

function drawEllipseJob(ctx: C, job: EllipseJob, dirX: number, dirY: number, L: number, color: string, alpha: number): void {
  const len = L * 0.35;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ellipse(ctx, job.baseX + dirX * len, job.baseY + dirY * len, job.rx, job.ry);
  ctx.restore();
}

// ---------------------------------------------------------------- public pass

export interface ShadowTiming {
  casters: number; culled: number; drawn: number; ms: number; frames: number; avgMs: number;
}

const _shadowTiming: ShadowTiming = { casters: 0, culled: 0, drawn: 0, ms: 0, frames: 0, avgMs: 0 };
export function shadowTiming(): ShadowTiming { return _shadowTiming; }
export function resetShadowTiming(): void {
  _shadowTiming.casters = 0; _shadowTiming.culled = 0; _shadowTiming.drawn = 0; _shadowTiming.ms = 0;
  _shadowTiming.frames = 0; _shadowTiming.avgMs = 0;
}

let lastDeviceScale = -1;
/** Run the ground shadow pass. Returns debug-only timing/counter info. */
export function drawShadowPass(
  g: Game, ctx: C, sky: SkyState,
  x0: number, y0: number, x1: number, y1: number,
): ShadowTiming {
  const start = performance.now();
  const dirX = sky.shadowDir.x, dirY = sky.shadowDir.y;
  const L = sky.shadowLenFactor * SHADOW_ART_FACTOR;
  // Moon mode: night alpha clearly below daytime, never competing with lamps.
  const alpha = sky.shadowAlpha * (1 - (1 - MOON_ALPHA) * sky.moonStrength);
  const color = sky.shadowColor;

  const jobs: ShadowJob[] = [];
  collectNodeJobs(g, jobs);
  collectHouseJobs(g, jobs, x0, y0, x1, y1);
  collectSimpleJobs(g, jobs, x0, y0, x1, y1);
  collectVehicleJob(g, jobs);

  // Cull by view + max shadow length; silhouettes get the cap, simple footprints
  // have a separate one so they can never crowd out the important casters.
  const view: Rect = { x0, y0, x1, y1 };
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  let culled = 0;
  const silhouettes: { job: ShadowJob; dist: number }[] = [];
  const simples: { job: ShadowJob; dist: number }[] = [];
  for (const job of jobs) {
    if (!intersects(jobShadowRect(job, dirX, dirY, L), view)) { culled++; continue; }
    const dist = Math.hypot(job.baseX - cx, job.baseY - cy);
    (job.kind === 'ellipse' ? simples : silhouettes).push({ job, dist });
  }
  silhouettes.sort((a, b) => a.dist - b.dist);
  simples.sort((a, b) => a.dist - b.dist);
  const dpr2 = g.dpr > 1;
  silhouettes.length = Math.min(silhouettes.length, dpr2 ? MAX_CASTERS_DPR2 : MAX_CASTERS_DPR1);
  simples.length = Math.min(simples.length, dpr2 ? MAX_SIMPLE_DPR2 : MAX_SIMPLE_DPR1);
  const kept = [...silhouettes, ...simples];

  // Rebuild device-scale key if it changed (tint cache is keyed on device scale).
  const ds = spriteDeviceScale();
  if (ds !== lastDeviceScale) { lastDeviceScale = ds; clearTintCache(); }

  const drawnAlpha = alpha;
  for (const { job } of kept) {
    if (job.kind === 'mask') drawMaskJob(ctx, job, dirX, dirY, L, color, drawnAlpha);
    else if (job.kind === 'shape') drawShapeJob(ctx, job, dirX, dirY, L, color, drawnAlpha);
    else drawEllipseJob(ctx, job, dirX, dirY, L, color, drawnAlpha * SIMPLE_ALPHA);
  }

  const ms = +(performance.now() - start).toFixed(3);
  _shadowTiming.frames++;
  _shadowTiming.avgMs = +((_shadowTiming.avgMs * (_shadowTiming.frames - 1) + ms) / _shadowTiming.frames).toFixed(3);
  const result: ShadowTiming = { casters: jobs.length, culled, drawn: kept.length, ms, frames: _shadowTiming.frames, avgMs: _shadowTiming.avgMs };
  _shadowTiming.casters = result.casters; _shadowTiming.culled = result.culled; _shadowTiming.drawn = result.drawn; _shadowTiming.ms = result.ms;
  return result;
}
