// Vehicle part artwork. Art for each part id lives in art/parts/<category>.ts.
// Static bodies of common parts are rendered once into the sprite cache
// (rendering-spec §2.3) and stamped each frame; animated layers stay procedural.
import { MOD, ModuleDef } from '../../../content/index';
import { PART_ART, PartArtFn, PartOpts } from '../parts';
import { getSprite, drawSprite } from '../spriteCache';
import { hearthBody, hearthFire } from '../parts/comfort';
import { C, TAU, circ, gear, line, rivets, rr, turretBase } from '../primitives';

export type { PartOpts } from '../parts';

/** One 9×9 cell, centred on the part origin. The draw function draws in this same
 *  local space exactly as it would on the main context; `drawSprite` stamps the
 *  anchor at world (x, y) under whatever transform is active, so rotation,
 *  translation and scale keep working. */
const CELL_W = 9, CELL_H = 9, CELL_AX = 4.5, CELL_AY = 4.5;

interface StaticBody {
  /** Draws the static body in local cell space centred on (0, 0). */
  draw: (ctx: C) => void;
  /** Cache a silhouette mask (M2 cast shadows): tall physical parts only, never flat ones. */
  mask: boolean;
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
  hearth:    { draw: hearthBody, mask: false },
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
    if (drew && artKey === 'hearth') hearthFire(ctx, t); // animated fire over the cached body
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
  }
}
