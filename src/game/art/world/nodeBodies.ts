// Shared node art: the static body draw functions plus the cached-body request
// (key + dimensions + variant) used both by nodeArt's body pass and by the
// shadow pass so a caster's silhouette mask comes from exactly the same cached
// sprite entry as its body — never a regenerated, differently-shaped mask.
// Rendering-spec §2.3: silhouette masks are derived from cached alpha.
import { NODE } from '../../../content/index';
import type { C } from '../primitives';

const TAU = Math.PI * 2;
const circle = (ctx: C, x: number, y: number, r: number, color: string) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); };

// ---------------------------------------------------------------- static body draws
//
// Anchor-relative: draw at (0, 0) in the sprite's local space; the sprite cache
// places the logical origin (ax, ay) at the object's base. Stamping at world
// (x, y) puts the base at (x, y).

// Home Rework M0 scale: normal trees are 3–5H (24–40 px at s=1), hero trees 5–7.5H (40–60 px).
// s comes from node spawn (0.75–1.25), so the base art is ~30–32 px (normal) and ~50 px (hero).
export function drawTreeNode(ctx: C, x: number, y: number, s: number, c: string[], seedv: number) {
  ctx.fillStyle = c[0]; ctx.fillRect(x - 1.2 * s, y - 12 * s, 2.4 * s, 12 * s + 1);
  circle(ctx, x - 6 * s, y - 16 * s, 7 * s, c[1]); circle(ctx, x + 6 * s, y - 16 * s, 7 * s, c[1]);
  circle(ctx, x, y - 22 * s, 8 * s, c[2]); circle(ctx, x - 2.5 * s, y - 25 * s, 3.5 * s, c[3]);
  if (c[4] && seedv > 0.75) { circle(ctx, x + 4 * s, y - 18 * s, 1.5, c[4]); circle(ctx, x - 3.5 * s, y - 20 * s, 1.5, c[4]); }
}

export function drawBigtreeBody(ctx: C, x: number, y: number, s: number, c: string[]) {
  ctx.fillStyle = c[0]; ctx.fillRect(x - 2.4 * s, y - 19 * s, 4.8 * s, 19 * s + 1);
  circle(ctx, x - 9 * s, y - 26 * s, 12 * s, c[1]); circle(ctx, x + 9 * s, y - 26 * s, 12 * s, c[1]);
  circle(ctx, x, y - 37 * s, 15 * s, c[2]); circle(ctx, x - 4 * s, y - 42 * s, 5.5 * s, c[3]);
}

export function drawPineBody(ctx: C, x: number, y: number, s: number, c: string[]) {
  ctx.fillStyle = c[0]; ctx.fillRect(x - 1.2 * s, y - 7 * s, 2.4 * s, 7 * s + 1);
  for (let i = 0; i < 3; i++) {
    const w = (10 - i * 2.6) * s, yy = y - 7 * s - i * 7 * s;
    ctx.fillStyle = i % 2 ? c[2] : c[1];
    ctx.beginPath(); ctx.moveTo(x - w, yy); ctx.lineTo(x + w, yy); ctx.lineTo(x, yy - 11 * s); ctx.fill();
    if (c[3]) { ctx.fillStyle = c[3]; ctx.fillRect(x - w * 0.5, yy - 1.8, w, 1.6); }
  }
}

export function drawDeadBody(ctx: C, x: number, y: number, s: number, c: string[], seedv: number) {
  ctx.strokeStyle = c[0]; ctx.lineWidth = 1.8 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 22 * s);
  ctx.moveTo(x, y - 13 * s); ctx.lineTo(x - 8 * s, y - 19 * s);
  ctx.moveTo(x, y - 17 * s); ctx.lineTo(x + 7 * s, y - 24 * s); ctx.stroke();
  if (c[1] && seedv > 0.6) circle(ctx, x - 8 * s, y - 20 * s, 1.8, c[1]);
}

export function drawBushBody(ctx: C, x: number, y: number, s: number, c: string[]) {
  circle(ctx, x - 2 * s, y - 2 * s, 2.6 * s, c[0]); circle(ctx, x + 2 * s, y - 2 * s, 2.6 * s, c[0]);
  circle(ctx, x, y - 3.5 * s, 3 * s, c[1]);
  ctx.fillStyle = c[2]; ctx.fillRect(x - 2, y - 4, 1, 1); ctx.fillRect(x + 1, y - 3, 1, 1); ctx.fillRect(x, y - 6, 1, 1);
}

export function drawCactusBody(ctx: C, x: number, y: number, s: number, c: string[], seedv: number) {
  ctx.fillStyle = c[0];
  ctx.fillRect(x - 1.5 * s, y - 10 * s, 3 * s, 10 * s);
  ctx.fillRect(x - 4.5 * s, y - 7 * s, 2 * s, 4 * s); ctx.fillRect(x - 4.5 * s, y - 4 * s, 3.5 * s, 1.5 * s);
  ctx.fillRect(x + 2.5 * s, y - 8.5 * s, 2 * s, 4 * s); ctx.fillRect(x + 1 * s, y - 5.5 * s, 3.5 * s, 1.5 * s);
  ctx.fillStyle = c[1]; ctx.fillRect(x - 0.6 * s, y - 9.5 * s, 0.8, 8 * s);
  if (seedv > 0.7) circle(ctx, x, y - 10.5 * s, 1.3, c[2]);
}

export function drawRockBody(ctx: C, x: number, y: number, s: number, c: string[]) {
  ctx.fillStyle = c[0];
  ctx.beginPath(); ctx.moveTo(x - 5 * s, y); ctx.lineTo(x - 4 * s, y - 4 * s); ctx.lineTo(x - 1 * s, y - 6 * s);
  ctx.lineTo(x + 3 * s, y - 5 * s); ctx.lineTo(x + 5 * s, y - 1 * s); ctx.lineTo(x + 4 * s, y); ctx.fill();
  ctx.fillStyle = c[1];
  ctx.beginPath(); ctx.moveTo(x - 4 * s, y - 4 * s); ctx.lineTo(x - 1 * s, y - 6 * s); ctx.lineTo(x + 1 * s, y - 3 * s); ctx.lineTo(x - 2 * s, y - 2 * s); ctx.fill();
  if (c[2]) {
    ctx.fillStyle = c[2];
    ctx.fillRect(x - 2 * s, y - 3 * s, 1.5, 1.5); ctx.fillRect(x + 2 * s, y - 2 * s, 1.5, 1.5); ctx.fillRect(x + 0.5 * s, y - 4.5 * s, 1.2, 1.2);
    if (c[3]) { ctx.fillStyle = c[3]; ctx.fillRect(x - 2 * s, y - 3 * s, 0.6, 0.6); ctx.fillRect(x + 2.4 * s, y - 1.6 * s, 0.7, 0.7); }
  }
}

export function drawRuinBody(ctx: C, x: number, y: number, s: number) {
  ctx.fillStyle = '#7a5c48'; ctx.fillRect(x - 5 * s, y - 4 * s, 4 * s, 4 * s);
  ctx.fillStyle = '#8f9aa1'; ctx.fillRect(x - 1 * s, y - 6 * s, 2.5 * s, 6 * s);
  ctx.fillStyle = '#b5651d'; ctx.fillRect(x + 2 * s, y - 2.5 * s, 4 * s, 2.5 * s);
  ctx.fillStyle = '#cfd8dc'; ctx.fillRect(x - 0.5 * s, y - 6 * s, 1, 1); ctx.fillRect(x + 3 * s, y - 2.5 * s, 1.5, 0.8);
}

export function drawSkullBody(ctx: C, x: number, y: number, s: number, c: string[]) {
  ctx.strokeStyle = c[0]; ctx.lineWidth = 1.2;
  for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(x + 2 * s + i * 1.6 * s, y - 1, 3 * s, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke(); }
  ctx.fillStyle = c[0]; ctx.beginPath(); ctx.ellipse(x - 3 * s, y - 3 * s, 3.4 * s, 2.8 * s, 0, 0, TAU); ctx.fill();
  ctx.fillRect(x - 5 * s, y - 2 * s, 4 * s, 2 * s);
  circle(ctx, x - 4.2 * s, y - 3.4 * s, 0.9 * s, c[1]); circle(ctx, x - 2 * s, y - 3.4 * s, 0.9 * s, c[1]);
}

// ---------------------------------------------------------------- cached-body request
//
// One place defines the sprite-cache key, box and origin for every cached node
// shape. The shadow pass builds its silhouette masks from the same request so
// mask and body are guaranteed to be the same shape (rendering-spec §5.1).
export interface NodeSpriteRequest {
  key: string;
  /** Sprite box width in world px (incl. padding). */
  w: number;
  /** Sprite box height in world px (incl. padding). */
  h: number;
  /** Logical origin inside the box, measured from the padded box's top-left. */
  ax: number;
  ay: number;
  /** Anchor-relative draw of the body. */
  draw: (ctx: C) => void;
  /** Variant suffix in the cache key (fruit / berry / flower / ''). */
  variant: string;
  /** True when a cached alpha mask exists for silhouette shadows. */
  mask: boolean;
}

/** Quantised size bucket shared by key and dimensions. */
function sizeBucket(s: number): number {
  return Math.round(s * 20);
}

/** The cached-body request for a node, or null for shapes drawn live (palm,
 *  grass, flowers, crystals and other ground-cover/procedural shapes). */
export function nodeSpriteRequest(kind: string, s: number, seedv: number): NodeSpriteRequest | null {
  const d = NODE[kind];
  const c = d ? d.colors : null;
  const q = sizeBucket(s);
  const axis = (v: number) => v * s;
  switch (d?.shape) {
    case 'tree': return {
      key: `node:${kind}:${q}:${c?.[4] && seedv > 0.75 ? 'fruit' : 'plain'}`,
      w: axis(30), h: axis(34), ax: axis(15), ay: axis(32),
      draw: (ctx: C) => drawTreeNode(ctx, 0, 0, s, c!, seedv),
      variant: c?.[4] && seedv > 0.75 ? 'fruit' : 'plain', mask: true,
    };
    case 'bigtree': return {
      key: `node:${kind}:${q}:`,
      w: axis(44), h: axis(54), ax: axis(22), ay: axis(52),
      draw: (ctx: C) => drawBigtreeBody(ctx, 0, 0, s, c!), variant: '', mask: true,
    };
    case 'pine': return {
      key: `node:${kind}:${q}:`,
      w: axis(20), h: axis(34), ax: axis(10), ay: axis(32),
      draw: (ctx: C) => drawPineBody(ctx, 0, 0, s, c!), variant: '', mask: true,
    };
    case 'dead': return {
      key: `node:${kind}:${q}:${c?.[1] && seedv > 0.6 ? 'berry' : 'plain'}`,
      w: axis(22), h: axis(28), ax: axis(11), ay: axis(26),
      draw: (ctx: C) => drawDeadBody(ctx, 0, 0, s, c!, seedv),
      variant: c?.[1] && seedv > 0.6 ? 'berry' : 'plain', mask: true,
    };
    case 'bush': return {
      key: `node:${kind}:${q}:`,
      w: axis(10), h: axis(8.5), ax: axis(5), ay: axis(7.25),
      draw: (ctx: C) => drawBushBody(ctx, 0, 0, s, c!), variant: '', mask: false,
    };
    case 'cactus': return {
      key: `node:${kind}:${q}:${c?.[2] && seedv > 0.7 ? 'flower' : 'plain'}`,
      w: axis(11), h: axis(13), ax: axis(5.5), ay: axis(12),
      draw: (ctx: C) => drawCactusBody(ctx, 0, 0, s, c!, seedv),
      variant: c?.[2] && seedv > 0.7 ? 'flower' : 'plain', mask: true,
    };
    case 'rock': return {
      key: `node:${kind}:${q}:`,
      w: axis(11), h: axis(8), ax: axis(5.5), ay: axis(6.5),
      draw: (ctx: C) => drawRockBody(ctx, 0, 0, s, c!), variant: '', mask: false,
    };
    case 'ruin': return {
      key: `node:${kind}:${q}:`,
      w: axis(13), h: axis(8), ax: axis(6.5), ay: axis(6.5),
      draw: (ctx: C) => drawRuinBody(ctx, 0, 0, s), variant: '', mask: true,
    };
    case 'skull': return {
      key: `node:${kind}:${q}:`,
      w: axis(18), h: axis(9), ax: axis(7), ay: axis(7),
      draw: (ctx: C) => drawSkullBody(ctx, 0, 0, s, c!), variant: '', mask: true,
    };
    default: return null;
  }
}
