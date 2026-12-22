// Vehicle part artwork. Art for each part id lives in art/parts/<category>.ts.
// Static bodies of common parts are rendered once into the sprite cache
// (rendering-spec §2.3) and stamped each frame; animated layers stay procedural.
import { CELL } from '../../core/constants';
import { MOD, ModuleDef } from '../../../content/index';
import { PART_ART, PartArtFn, PartOpts } from '../parts';
import { getSprite, drawSprite } from '../spriteCache';
import { hearthBody, hearthFire } from '../parts/comfort';
import { ductBody, ductGlow, pipeBody, pipeDrip, tankBody, tankDrip, wireBody, wireFlow } from '../parts/network';
import { C, TAU, circ, gear, line, rivets, rr, turretBase, ring } from '../primitives';

export type { PartOpts } from '../parts';

/** One 9×9 cell, centred on the part origin. The draw function draws in this same
 *  local space exactly as it would on the main context; `drawSprite` stamps the
 *  anchor at world (x, y) under whatever transform is active, so rotation,
 *  translation and scale keep working. */
const CELL_W = 9, CELL_H = 9, CELL_AX = 4.5, CELL_AY = 4.5;

interface StaticBody {
  /** Draws the static body in local cell space centred on (0, 0). */
  draw: (ctx: C) => void;
  /** Cache a silhouette mask (shadow pass): tall physical parts only, never flat ones. */
  mask: boolean;
  /** Small animated layer stamped over the cached body each frame (e.g. hearth fire, flowing sparks). */
  over?: (ctx: C, t: number) => void;
}

/** Static bodies, keyed by resolved art id (`def.art ?? id`). A part not listed here,
 *  or whose entry the cache rejects, draws directly exactly as before. The key covers
 *  every input the body depends on: today that is only the art id, since no part body
 *  reads a seed/variant or `def`. If a body ever reads `def`/`opts`, include those
 *  values in the key here so per-instance variation is cached separately. */
const STATIC_BODIES: Record<string, StaticBody> = {
  cockpit:   { draw: bodyOf(PART_ART['cockpit']), mask: false },
  solar:     { draw: bodyOf(PART_ART['solar']), mask: false },
  crate:     { draw: bodyOf(PART_ART['crate']), mask: false },
  sacks:     { draw: bodyOf(PART_ART['sacks']), mask: false },
  hold:      { draw: bodyOf(PART_ART['hold']), mask: true },
  icebox:    { draw: bodyOf(PART_ART['icebox']), mask: false },
  bunk:      { draw: bodyOf(PART_ART['bunk']), mask: true },
  door:      { draw: bodyOf(PART_ART['door']), mask: true },
  library:   { draw: bodyOf(PART_ART['library']), mask: false },
  catapult:  { draw: bodyOf(PART_ART['catapult']), mask: false },
  armor:     { draw: bodyOf(PART_ART['armor']), mask: false },
  ironplate: { draw: bodyOf(PART_ART['ironplate']), mask: false },
  hedge:     { draw: bodyOf(PART_ART['hedge']), mask: false },
  spikes:    { draw: bodyOf(PART_ART['spikes']), mask: false },
  scarecrow: { draw: bodyOf(PART_ART['scarecrow']), mask: false },
  totem:     { draw: bodyOf(PART_ART['totem']), mask: false },
  net:       { draw: bodyOf(PART_ART['net']), mask: false },
  wire:      { draw: wireBody, over: wireFlow, mask: false },
  pipe:      { draw: pipeBody, over: pipeDrip, mask: false },
  duct:      { draw: ductBody, over: ductGlow, mask: false },
  tank:      { draw: tankBody, over: tankDrip, mask: true },
  hearth:    { draw: hearthBody, over: hearthFire, mask: false },
};

const NO_OPTS: PartOpts = {};
const NO_DEF = {} as unknown as ModuleDef;

/** Calls a `PartArtFn` with time and opts cleared so only its static body renders. */
function bodyOf(fn: PartArtFn): (ctx: C) => void {
  return (ctx) => fn(ctx, 0, NO_OPTS, NO_DEF);
}

/** Stamp a cached static body; return false when the cache cannot serve the entry so
 *  the caller falls back to direct drawing. The offscreen canvas is allocated only on
 *  a cache miss — never per frame. */
function stampBody(ctx: C, key: string, draw: (c: C) => void, wantMask: boolean): boolean {
  const entry = getSprite(key, CELL_W, CELL_H, CELL_AX, CELL_AY, draw, wantMask);
  if (!entry) return false;
  drawSprite(ctx, entry, 0, 0);
  return true;
}

export function drawPart(ctx: C, id: string, s: number, t: number, o: PartOpts = {}) {
  const def = MOD[id];
  if (!def) return;
  ctx.save();
  ctx.scale(s / 9, s / 9);
  if (o.shadow !== false && id !== 'balloon') { ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(-3.6, -3.2, 7.8, 7.8); }
  const artKey = def.art ?? id;
  const art = PART_ART[artKey];
  const body = STATIC_BODIES[artKey];
  let drew = false;
  if (body) {
    drew = stampBody(ctx, 'body:' + artKey, body.draw, body.mask);
    if (drew && body.over) body.over(ctx, t); // animated overlay over the cached body
  }
  if (!drew) {
    if (art) art(ctx, t, o, def);
    else drawGenericPart(ctx, t, def);
  }
  ctx.restore();
}

/** Generic art for any part without its own drawing (e.g. from a mod): coloured housing + category motif. */
function drawGenericPart(ctx: C, t: number, def: ModuleDef) {
  if (def.weapon) { turretBase(ctx, def.color); return; }
  rr(ctx, -4, -4, 8, 8, 1, '#2b2f36'); rr(ctx, -3.5, -3.5, 7, 7, 0.9, def.color);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(-3.5, -3.5, 7, 1);
  switch (def.cat) {
    case 'power': ctx.save(); ctx.rotate(t * 3); for (let i = 0; i < 3; i++) { ctx.rotate(TAU / 3); rr(ctx, 0.4, -0.7, 2.6, 1.4, 0.5, 'rgba(0,0,0,0.35)'); } ctx.restore(); circ(ctx, 0, 0, 0.9, '#ffd166'); break;
    case 'cargo': for (let i = -1; i <= 1; i++) ctx.fillRect(-3.5, i * 2 - 0.2, 7, 0.4); ctx.fillStyle = 'rgba(0,0,0,0.3)'; line(ctx, -3, -3, 3, 3, 'rgba(0,0,0,0.3)', 0.6); break;
    case 'harvest': ctx.save(); ctx.rotate(t * 4); gear(ctx, 0, 0, 2, 8, 0, 'rgba(255,255,255,0.75)'); ctx.restore(); break;
    case 'defense': rivets(ctx, 2.8, 'rgba(0,0,0,0.45)'); line(ctx, -3, 0, 3, 0, 'rgba(0,0,0,0.2)', 0.4); break;
    case 'process': gear(ctx, -1, -1, 1.4, 7, t * 2, 'rgba(255,255,255,0.7)'); rr(ctx, 1.2, 0.6, 1.6, 2.4, 0.3, 'rgba(0,0,0,0.4)'); break;
    case 'comfort': circ(ctx, 0, 0, 2.2, 'rgba(255,255,255,0.35)'); circ(ctx, -0.6, -0.6, 0.8, 'rgba(255,255,255,0.5)'); break;
    case 'network': line(ctx, -3.2, -1.3, 3.2, -1.3, 'rgba(0,0,0,0.35)', 0.8); line(ctx, -1.3, -3.2, -1.3, 3.2, 'rgba(0,0,0,0.35)', 0.8); circ(ctx, -1.3, -1.3, 0.85, 'rgba(255,255,255,0.5)'); circ(ctx, 1.8, 1.8, 0.5, 'rgba(255,255,255,0.35)'); break;
  }
}

// ---------------------------------------------------------------------------
// Multi-cell parts
// ---------------------------------------------------------------------------
// These draw in footprint-local space: origin = footprint centre, footprint spans
// [-w*CELL/2, w*CELL/2] x [-h*CELL/2, h*CELL/2]. The vehicle renderer translates
// to the footprint centre and rotates about it before calling.

/** Deterministic per-instance seed from the part anchor + id (no RNG per frame). */
export function partSeed(idx: number, id: string): number {
  let h = 0x811c9dc5;
  const s = id + String(idx);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 0x01000193) | 0; }
  return h >>> 0;
}
function nextRand(s: { v: number }): number {
  s.v = (s.v * 16807 + 13) >>> 0;
  return (s.v & 0x7fffffff) / 0x7fffffff;
}
/** Shift a hex colour by a deterministic fraction for per-instance tint variation. */
function tint(hex: string, s: { v: number }, range: number): string {
  const m = hex.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (!m) return hex;
  const sh = (v: string) => {
    const n = parseInt(v, 16) + (nextRand(s) - 0.5) * 2 * range * 255;
    return Math.min(255, Math.max(0, n));
  };
  return `#${sh(m[1]).toString(16).padStart(2, '0')}${sh(m[2]).toString(16).padStart(2, '0')}${sh(m[3]).toString(16).padStart(2, '0')}`;
}

/** Darken a hex colour by a fraction (-1..1). */
function shade(hex: string, frac: number): string {
  const m = hex.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (!m) return hex;
  const t = (v: string) => Math.round(Math.min(255, Math.max(0, parseInt(v, 16) * (1 + frac))));
  return `#${t(m[1]).toString(16).padStart(2, '0')}${t(m[2]).toString(16).padStart(2, '0')}${t(m[3]).toString(16).padStart(2, '0')}`;
}

/** A plinth/base shared by multi-cell machines: a low housing + contact shading. */
function plinth(ctx: C, w: number, h: number, base: string) {
  const pad = 0.9;
  rr(ctx, -w / 2 + pad, -h / 2 + pad, w - pad * 2, h - pad * 2, 0.9, base);
  // contact shading along the bottom edge (ground contact)
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath(); ctx.ellipse(0, h / 2 - pad * 0.6, w * 0.5, 1.1, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(-w / 2 + pad, -h / 2 + pad, w - pad * 2, 0.5);
}

/** Vault doors: hold (2x1). */
function drawHold(ctx: C, w: number, h: number, _def: ModuleDef, _t: number, s: { v: number }) {
  const base = tint('#6d7680', s, 0.06);
  plinth(ctx, w, h, base);
  ctx.fillStyle = base; rr(ctx, -w / 2 + 0.8, -h / 2 + 0.8, w - 1.6, h - 1.6, 0.7, '#3a4450');
  // two vault doors meeting at the centre line
  ctx.fillStyle = tint('#8a96a6', s, 0.05);
  rr(ctx, -w / 2 + 1.4, -h / 2 + 1.4, (w - 2.8) / 2 - 0.6, h - 2.8, 0.6, base);
  rr(ctx, 1.2, -h / 2 + 1.4, (w - 2.8) / 2 - 0.6, h - 2.8, 0.6, base);
  // door seam + rivets
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(0, -h / 2 + 1.4); ctx.lineTo(0, h / 2 - 1.4); ctx.stroke();
  rivets(ctx, w / 2 - 1.6, '#4a5560'); rivets(ctx, h / 2 - 1.6, '#4a5560');
  // handles
  circ(ctx, -w / 2 + 3.2, 0, 0.5, '#c9a66b'); circ(ctx, w / 2 - 3.2, 0, 0.5, '#c9a66b');
}

/** Steam boiler: tank, firebox, gauges, pipes, chimney (2x1). */
function drawSteam(ctx: C, w: number, h: number, _def: ModuleDef, t: number, s: { v: number }) {
  const brass = tint('#b87333', s, 0.08);
  plinth(ctx, w, h, brass);
  // tank (horizontal cylinder)
  ctx.fillStyle = brass; rr(ctx, -w / 2 + 1.2, -3, w - 2.4, 6, 1.4, '#5a3010');
  ctx.fillStyle = tint('#d4a84b', s, 0.05);
  ctx.beginPath(); ctx.ellipse(-w / 2 + 2.2, 0, 1.2, 2.6, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(w / 2 - 2.2, 0, 1.2, 2.6, 0, 0, TAU); ctx.fill();
  // firebox at the front
  ctx.fillStyle = '#2b2320'; rr(ctx, w / 2 - 5.4, -2.2, 4.2, 4.4, 0.6, '#2b2320');
  circ(ctx, w / 2 - 3.4, 0, 0.5, '#ffe0a0'); // gauge
  // pipes across the top
  ctx.strokeStyle = '#5a3010'; ctx.lineWidth = 0.7;
  for (let k = 0; k < 3; k++) { const x = -w / 2 + 2 + k * 2.6; line(ctx, x, -3, x + 1.6, -2.2, '#5a3010', 0.7); }
  // chimney + steam puffs
  const cx = -w / 2 + 3.4;
  rr(ctx, cx - 0.75, -h / 2 - 1.6, 1.5, 2, 0.4, '#5a3010');
  circ(ctx, cx, -h / 2 - 2.2, 0.45, '#2b2320');
  const p = (t * 0.5 + s.v * 0.1) % 1;
  ctx.fillStyle = `rgba(240,240,235,${0.45 * (1 - p)})`;
  ctx.beginPath(); ctx.ellipse(cx + Math.sin(t * 2) * 0.4, -h / 2 - 2.6 - p * 3, 1 + p * 1.2, 0.7 + p * 0.9, 0, 0, TAU); ctx.fill();
}

/** Hot tub: tiled surround + water + steam (2x2). */
function drawHottub(ctx: C, w: number, h: number, _def: ModuleDef, t: number, s: { v: number }) {
  const base = tint('#8a8f96', s, 0.06);
  plinth(ctx, w, h, base);
  ctx.fillStyle = '#6a7078'; rr(ctx, -w / 2 + 1.2, -h / 2 + 1.2, w - 2.4, h - 2.4, 1.1, '#7a7f88');
  ctx.fillStyle = '#4ab0d8'; rr(ctx, -w / 2 + 2.4, -h / 2 + 2.4, w - 4.8, h - 4.8, 0.9, '#5abfd8');
  // water line + bubbles
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  const nx = -w / 2 + 3, ny = -h / 2 + 3;
  for (let i = 0; i < 3; i++) { const pp = (t * 0.5 + i * 0.7 + s.v * 0.05) % 1; circ(ctx, nx + i * 3, ny + 1.2 - pp * 5, 0.5 + pp * 0.8, `rgba(255,255,255,${0.5 * (1 - pp)})`); }
  // rim highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 0.5; ring(ctx, 0, 0, w / 2 - 1.8, 'rgba(255,255,255,0.35)', 0.5);
}

/** Generic 2x1 machine (furnace/boiler/engine): plinth, door, gauges, chimney. */
function drawMachine(ctx: C, w: number, h: number, def: ModuleDef, t: number, s: { v: number }) {
  const base = tint(def.color, s, 0.07);
  plinth(ctx, w, h, base);
  // furnace door (arched)
  ctx.fillStyle = '#2b2320'; rr(ctx, -2.2, -3, 4.4, 6, 0.8, shade(def.color, -0.35));
  ctx.beginPath(); ctx.arc(0, -3, 2.2, Math.PI, TAU); ctx.fill();
  ctx.fillStyle = `rgba(255,120,40,${0.35 + 0.15 * Math.sin(t * 9)})`; circ(ctx, 0, -0.8, 1.6, '#ff9f43');
  // gauges
  circ(ctx, -1.6, -1.4, 0.5, '#ffe0a0'); circ(ctx, 1.6, -1.4, 0.5, '#bfe0f5');
  // pipes
  ctx.strokeStyle = shade(def.color, -0.35); ctx.lineWidth = 0.6;
  line(ctx, -w / 2 + 1.4, -h / 2 + 1.4, -w / 2 + 1.4, h / 2 - 1.4, shade(def.color, -0.35), 0.6);
  // chimney at the rear
  const cx = -w / 2 + 3;
  rr(ctx, cx - 0.7, -h / 2 - 1.4, 1.4, 1.8, 0.4, shade(def.color, -0.35));
  circ(ctx, cx, -h / 2 - 2, 0.4, '#2b2320');
  const hot = !!def.tags?.includes('hot') || !!def.burns;
  if (hot) {
    const p = (t * 0.4 + s.v * 0.08) % 1;
    ctx.fillStyle = `rgba(232,228,220,${0.3 * (1 - p)})`;
    ctx.beginPath(); ctx.arc(cx + Math.sin(t) * 0.3, -h / 2 - 2.4 - p * 2.5, 0.8 + p, 0, TAU); ctx.fill();
  }
}

/** Windmill tower (2x1): tall body + sails. */
function drawWindmill(ctx: C, w: number, h: number, _def: ModuleDef, t: number, s: { v: number }) {
  const base = tint('#c8b48a', s, 0.06);
  plinth(ctx, w, h, base);
  ctx.fillStyle = base; rr(ctx, -1.6, -h / 2 + 0.8, 3.2, h - 1.6, 0.6, '#5a3a20');
  ctx.save(); ctx.rotate(t * (1 + (s.v % 10) * 0.02));
  for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); rr(ctx, 0.5, -0.8, 4.2, 1.6, 0.3, '#efe6d0'); }
  ctx.restore();
  circ(ctx, 0, 0, 0.9, '#3a2a1a');
}

/** Cockpit (2×2): the helm/machine from the G0 starter. Blue console, wheel, screen and seat. */
function drawCockpit(ctx: C, w: number, h: number, _def: ModuleDef, t: number, s: { v: number }) {
  const base = tint('#3a6382', s, 0.05);
  plinth(ctx, w, h, base);
  rr(ctx, -w / 2 + 1.2, -h / 2 + 1.2, w - 2.4, h - 2.4, 1.4, '#2b4d66');
  // front screen / window strip
  ctx.fillStyle = '#8fd8f0'; rr(ctx, w / 2 - 5.6, -h / 2 + 2.4, 3.8, h - 4.8, 0.8, '#8fd8f0');
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.fillRect(w / 2 - 5.1, -h / 2 + 3.1, 0.8, h * 0.28);
  // seat
  ctx.fillStyle = '#a0522d'; rr(ctx, -w / 2 + 2.4, -3.6, 4.6, 7.2, 1.2, '#a0522d');
  ctx.fillStyle = '#c47a4a'; rr(ctx, -w / 2 + 2.8, -2.9, 3.6, 5.8, 0.9, '#c47a4a');
  // helm wheel (the "machine" read from the top-down plan)
  ctx.save(); ctx.translate(1.3, 0); ctx.rotate(Math.sin(t * 1.2) * 0.08);
  ring(ctx, 0, 0, 3.3, '#2b2320', 1.1);
  ring(ctx, 0, 0, 2.7, '#d4a84b', 0.35);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; line(ctx, Math.cos(a) * 1.1, Math.sin(a) * 1.1, Math.cos(a) * 3.0, Math.sin(a) * 3.0, '#2b2320', 0.55); }
  circ(ctx, 0, 0, 1.15, '#d4a84b'); circ(ctx, 0, 0, 0.45, '#3a2a20');
  ctx.restore();
  // little pea-shooter barrel on the front rail
  rr(ctx, w / 2 - 2.8, h / 2 - 2.6, 3.6, 1.5, 0.5, '#3a2a20');
  circ(ctx, w / 2 - 1.0, h / 2 - 1.85, 0.55, '#f4c95d');
}

/** Cozy bunk (1×2): pillow at the top, folded blanket below, timber frame. */
function drawBunk(ctx: C, w: number, h: number, _def: ModuleDef, _t: number, s: { v: number }) {
  const base = tint('#c39bd3', s, 0.05);
  plinth(ctx, w, h, '#6b4a2a');
  rr(ctx, -w / 2 + 1.0, -h / 2 + 1.0, w - 2.0, h - 2.0, 0.9, '#f0e8f8');
  // pillow
  rr(ctx, -w / 2 + 1.4, -h / 2 + 1.5, w - 2.8, 4.6, 0.9, '#ffffff');
  ctx.fillStyle = 'rgba(0,0,0,0.08)'; ctx.fillRect(-w / 2 + 1.4, -h / 2 + 5.4, w - 2.8, 0.5);
  // blanket
  rr(ctx, -w / 2 + 1.1, -h / 2 + 6.2, w - 2.2, h - 7.4, 0.9, base);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.35;
  for (let i = 1; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(-w / 2 + 1.8, -h / 2 + 6.2 + i * 2.3); ctx.lineTo(w / 2 - 1.8, -h / 2 + 6.2 + i * 2.3); ctx.stroke(); }
  ctx.fillStyle = '#6b4a2a'; ctx.fillRect(-w / 2 + 0.7, -h / 2 + 0.7, w - 1.4, 0.7); ctx.fillRect(-w / 2 + 0.7, h / 2 - 1.3, w - 1.4, 0.7);
}

export const MULTI_ART: Record<string, (ctx: C, w: number, h: number, def: ModuleDef, t: number, s: { v: number }) => void> = {
  cockpit: drawCockpit,
  bunk: drawBunk,
  hold: drawHold,
  steam: drawSteam,
  hottub: drawHottub,
  smelter: drawMachine,
  ashforge: drawMachine,
  kiln: drawMachine,
  combust: drawMachine,
  brimstone: drawMachine,
  lavaheart: drawMachine,
  reactor: drawMachine,
  windmill: drawWindmill,
};

export function drawMultiPart(ctx: C, id: string, wCells: number, hCells: number, def: ModuleDef, t: number, s: { v: number }) {
  const fn = MULTI_ART[id];
  if (fn) { fn(ctx, wCells * CELL, hCells * CELL, def, t, s); return; }
  // Generic fallback: a plinth sized to the footprint, with the part's 9×9 art scaled
  // to the shorter side, centred. Home Rework M1 replaced the important machines with dedicated art.
  const w = wCells * CELL, h = hCells * CELL;
  plinth(ctx, w, h, tint(def.color, s, 0.06));
  const art = PART_ART[def.art ?? id];
  if (art) {
    ctx.save();
    const k = Math.min(w, h) / 9;
    ctx.scale(k, k);
    art(ctx, t, {}, def);
    ctx.restore();
  } else {
    circ(ctx, 0, 0, Math.min(wCells, hCells) * CELL * 0.25, 'rgba(0,0,0,0.25)');
  }
}
