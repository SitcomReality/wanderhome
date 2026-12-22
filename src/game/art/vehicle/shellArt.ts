// Home Rework M1 shell, roof and exterior trim for the home on wheels.
//
// The house is drawn in vehicle-local space (origin = centre, +x = front). This module owns
// the parts the player reads first: the chassis edge and cutaway walls, the underbody and
// contact shadow, the front/rear bumpers, lamps and hitch, and the closed pitched roof with
// its chimney, skylight and roof character. Everything is procedural (no assets): a warm
// cream-wash / timber / terracotta palette that belongs with the town's red roofs, one
// top-left highlight and bottom-right shade, and the same 9 px tile geometry used by
// layout, parts and edge items. Purely visual; gameplay never reads these numbers.
import type { Game } from '../../engine';
import { TAU } from '../../core/constants';
import { skyState } from '../palette';
import { EDGE } from '../../../content/index';
import type { EdgeSide } from '../../../content/types';
import { layerSprite, stampLayer } from './layerCache';
import { drawFrame } from './frameArt';
import { drawLoco, wheelAxles } from './locoArt';

type C = CanvasRenderingContext2D;

/** Roof overhang beyond the hull, in world px (front = +x, rear = -x, side = ±y).
 *  The side overhang stays modest so the wheels still read under the eaves; the front
 *  and rear let the bumpers, lamps and hitch protrude. */
export const SHELL = { front: 3.6, rear: 4.2, side: 3.6 } as const;

function shade(hex: string, f: number): string {
  const m = hex.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (!m) return hex;
  const t = (v: string) => Math.max(0, Math.min(255, Math.round(parseInt(v, 16) * (1 + f))));
  return `#${t(m[1]).toString(16).padStart(2, '0')}${t(m[2]).toString(16).padStart(2, '0')}${t(m[3]).toString(16).padStart(2, '0')}`;
}

function rr(ctx: C, x: number, y: number, w: number, h: number, r: number, col: string) {
  ctx.fillStyle = col;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); ctx.fill();
}
function circ(ctx: C, x: number, y: number, r: number, col: string) {
  ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}
// ---------------------------------------------------------------- material styles
export interface ShellStyle {
  roof: string; roofLight: string; roofDark: string; ridge: string;
  eave: string; patch: string; patchDark: string;
  wall: string; wallLight: string; wallDark: string;
  trim: string; trimLight: string; trimDark: string;
  copper: string; copperLight: string; copperDark: string;
  iron: string; ironLight: string; ironDark: string;
  glass: string; glassLight: string;
  chimney: string; chimneyLight: string; chimneyDark: string;
  tyre: string; tyreLight: string; hub: string;
  /** Wall pattern drawn on the cutaway ring. */
  wallPattern: 'planks' | 'weave' | 'rivets' | 'bone' | 'leaf' | 'glass';
  /** Roof texture: shingle rows vs thatch/felt vs smooth panels. */
  roofPattern: 'shingle' | 'thatch' | 'panel';
}

const BASE: Omit<ShellStyle, 'roof' | 'roofLight' | 'roofDark' | 'ridge' | 'wall' | 'wallLight' | 'wallDark' | 'wallPattern' | 'roofPattern'> = {
  eave: '#4a2f1e',
  patch: '#a7b0b8', patchDark: '#6f7a84',
  trim: '#6b4a2a', trimLight: '#94704a', trimDark: '#3f2b18',
  copper: '#b87333', copperLight: '#dda45c', copperDark: '#7a4a22',
  iron: '#5d656c', ironLight: '#9aa3ad', ironDark: '#333940',
  glass: '#b9d9d6', glassLight: '#e8f6f2',
  chimney: '#8a5f45', chimneyLight: '#b07e5c', chimneyDark: '#54382a',
  tyre: '#2a2624', tyreLight: '#4a423d', hub: '#c08a4a',
};

const STYLES: Record<string, ShellStyle> = {
  f_timber: {
    ...BASE,
    roof: '#b95434', roofLight: '#d0744a', roofDark: '#83391f', ridge: '#d9a05e',
    wall: '#e6d3ae', wallLight: '#f5e8ca', wallDark: '#b2926a', wallPattern: 'planks', roofPattern: 'shingle',
  },
  f_wicker: {
    ...BASE,
    roof: '#b58a4f', roofLight: '#cfa76a', roofDark: '#8a6436', ridge: '#e2c07e',
    wall: '#dcc18d', wallLight: '#f0dcb4', wallDark: '#a8895c', wallPattern: 'weave', roofPattern: 'thatch',
    chimney: '#8a6a4a', chimneyLight: '#b08a60', chimneyDark: '#543c26',
  },
  f_bone: {
    ...BASE,
    roof: '#c4ad7e', roofLight: '#dcc79a', roofDark: '#9a8156', ridge: '#e8d8ae',
    wall: '#e8dfc5', wallLight: '#f8f2e2', wallDark: '#b8aa86', wallPattern: 'bone', roofPattern: 'panel',
    chimney: '#a08f72', chimneyLight: '#c4b392', chimneyDark: '#6a5c46',
  },
  f_iron: {
    ...BASE,
    roof: '#9a4936', roofLight: '#bd634a', roofDark: '#6a3024', ridge: '#c9a15e',
    wall: '#8a9098', wallLight: '#b7bdc4', wallDark: '#5c636b', wallPattern: 'rivets', roofPattern: 'panel',
    chimney: '#6f757c', chimneyLight: '#9aa1a8', chimneyDark: '#3a3f45',
  },
  f_living: {
    ...BASE,
    roof: '#6f7f42', roofLight: '#8b9b58', roofDark: '#4c5a2e', ridge: '#c0a25e',
    wall: '#8a9a62', wallLight: '#b0bf86', wallDark: '#5a6840', wallPattern: 'leaf', roofPattern: 'thatch',
    chimney: '#7a6a50', chimneyLight: '#a08d6c', chimneyDark: '#4a3f30',
  },
  f_glass: {
    ...BASE,
    roof: '#6f9a92', roofLight: '#93b8b0', roofDark: '#4b6f6b', ridge: '#d9a05e',
    wall: '#bfe2dd', wallLight: '#e6f7f3', wallDark: '#7aa8a2', wallPattern: 'glass', roofPattern: 'panel',
    chimney: '#b07a3c', chimneyLight: '#d9a25c', chimneyDark: '#744a20',
  },
};

export function shellStyle(frameId: string): ShellStyle {
  return STYLES[frameId] ?? STYLES.f_timber;
}

// ---------------------------------------------------------------- shared geometry
interface Box { x0: number; x1: number; y0: number; y1: number; w: number; h: number }

function roofBox(g: Game): Box {
  const x0 = -g.hw - SHELL.rear, x1 = g.hw + SHELL.front;
  const y0 = -g.hh - SHELL.side, y1 = g.hh + SHELL.side;
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 };
}

/** How strongly the lamps/windows glow right now (0 by day, 1 at night). */
function glowOf(g: Game): number {
  return Math.max(0, Math.min(1, skyState(g.time).emissionStrength));
}

// ---------------------------------------------------------------- underbody
/** Contact shadow, running boards and (for wheels) leaf springs/axles. Drawn under the
 *  deck and locomotion so the house sits on the ground instead of floating. */
export function drawUnderbody(ctx: C, g: Game, t: number, speed: number): void {
  const hw = g.hw, hh = g.hh;
  const x0 = -hw - 8, y0 = -hh - 8, w = hw * 2 + 16, h = hh * 2 + 16;
  const rec = layerSprite(`underbody:${g.loco}:${g.frame}:${g.gridW}x${g.gridH}`, x0, y0, w, h, (c) => paintUnderbody(c, g));
  if (rec) stampLayer(ctx, rec); else paintUnderbody(ctx, g);
  void t; void speed;
}

function paintUnderbody(ctx: C, g: Game): void {
  const hw = g.hw, hh = g.hh;
  const st = shellStyle(g.frame);
  // Soft contact shadow under the whole home; a second, tighter pool anchors the chassis.
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.beginPath(); ctx.ellipse(1.1, 2.4, hw + 6.8, hh + 6.0, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.beginPath(); ctx.ellipse(0.7, 2.8, hw + 3.6, hh + 4.0, 0, 0, TAU); ctx.fill();
  ctx.restore();

  if (g.loco !== 'wheels') return;

  // Side running boards (visible beyond the hull in cutaway and under the eaves when closed).
  for (const sy of [-1, 1]) {
    const y = sy * (hh + 2.0);
    rr(ctx, -hw + 5.5, y - 0.9, hw * 2 - 11, 1.8, 0.8, st.trim);
    ctx.fillStyle = st.trimLight; ctx.fillRect(-hw + 6.2, y - 0.9, hw * 2 - 12.4, 0.5);
    for (let x = -hw + 9; x <= hw - 9; x += 9) {
      circ(ctx, x, y, 0.45, st.copperDark);
    }
  }

  // Leaf springs and axles from the hull to each wheel (the wheels stamp over these).
  const axles = wheelAxles(hw);
  for (const ax of axles) {
    for (const sy of [-1, 1]) {
      const yHull = sy * (hh + 0.4);
      const yMid = sy * (hh + 1.5);
      ctx.strokeStyle = st.ironDark; ctx.lineWidth = 1.15; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ax - 2.6, yHull);
      ctx.quadraticCurveTo(ax - 1.8, yMid, ax, yMid + sy * 0.2);
      ctx.quadraticCurveTo(ax + 1.8, yMid, ax + 2.6, yHull);
      ctx.stroke();
      ctx.strokeStyle = st.copper; ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(ax - 2.4, yHull - sy * 0.4);
      ctx.quadraticCurveTo(ax, yMid - sy * 0.5, ax + 2.4, yHull - sy * 0.4);
      ctx.stroke();
      circ(ctx, ax - 2.6, yHull, 0.55, st.copperLight);
      circ(ctx, ax + 2.6, yHull, 0.55, st.copperLight);
    }
  }
}

// ---------------------------------------------------------------- cutaway walls
/** Thick low walls, corner posts, base trim and a recessed-floor shadow for the open roof.
 *  Drawn after the deck and before the Y-sorted interior, so parts sit inside the room. */
function paintShellWalls(ctx: C, g: Game, outer: number, inner: number): void {
  const hw = g.hw, hh = g.hh;
  const st = shellStyle(g.frame);
  const wallW = hw - inner, wallH = hh - inner;
  const R = 3.6;

  ctx.save();
  // Wall ring (evenodd cuts the room out of the rounded chassis band).
  ctx.beginPath();
  ctx.roundRect(-hw - outer, -hh - outer, (hw + outer) * 2, (hh + outer) * 2, R);
  ctx.roundRect(-wallW, -wallH, wallW * 2, wallH * 2, 1.7);
  ctx.fillStyle = st.wall;
  ctx.fill('evenodd');

  // Wall material pattern on the ring, clipped to the ring.
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-hw - outer, -hh - outer, (hw + outer) * 2, (hh + outer) * 2, R);
  ctx.roundRect(-wallW, -wallH, wallW * 2, wallH * 2, 1.7);
  ctx.clip('evenodd');
  if (st.wallPattern === 'planks') {
    ctx.strokeStyle = st.wallDark; ctx.globalAlpha = 0.4; ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let x = -hw + 5; x < hw; x += 9) { ctx.moveTo(x, -hh - outer); ctx.lineTo(x, -wallH); ctx.moveTo(x, wallH); ctx.lineTo(x, hh + outer); }
    for (let y = -hh + 5; y < hh; y += 9) { ctx.moveTo(-hw - outer, y); ctx.lineTo(-wallW, y); ctx.moveTo(wallW, y); ctx.lineTo(hw + outer, y); }
    ctx.stroke();
  } else if (st.wallPattern === 'weave') {
    ctx.strokeStyle = st.wallDark; ctx.globalAlpha = 0.45; ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (let x = -hw - outer + 2; x < hw + outer; x += 3.2) {
      ctx.moveTo(x, -hh - outer); ctx.lineTo(x + 1.8, -wallH);
      ctx.moveTo(x, hh + outer); ctx.lineTo(x + 1.8, wallH);
    }
    ctx.stroke();
  } else if (st.wallPattern === 'rivets') {
    ctx.fillStyle = st.wallLight; ctx.globalAlpha = 0.7;
    for (let x = -hw + 4; x <= hw - 4; x += 7) {
      circ(ctx, x, -hh + 0.35, 0.42, st.wallLight); circ(ctx, x, hh - 0.35, 0.42, st.wallLight);
    }
    for (let y = -hh + 4; y <= hh - 4; y += 7) {
      circ(ctx, -hw + 0.35, y, 0.42, st.wallLight); circ(ctx, hw - 0.35, y, 0.42, st.wallLight);
    }
  } else if (st.wallPattern === 'bone') {
    ctx.strokeStyle = st.copper; ctx.globalAlpha = 0.5; ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let x = -hw + 6; x < hw; x += 12) {
      ctx.moveTo(x, -hh - outer); ctx.lineTo(x + 0.8, -wallH);
      ctx.moveTo(x, hh + outer); ctx.lineTo(x + 0.8, wallH);
    }
    ctx.stroke();
  } else if (st.wallPattern === 'leaf') {
    ctx.fillStyle = '#cfe0a0'; ctx.globalAlpha = 0.5;
    for (let x = -hw + 5; x < hw; x += 7) {
      ctx.beginPath(); ctx.ellipse(x, -hh + 0.2, 1.1, 0.55, 0.5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x, hh - 0.2, 1.1, 0.55, -0.5, 0, TAU); ctx.fill();
    }
  } else if (st.wallPattern === 'glass') {
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    for (let x = -hw + 4; x < hw - 3; x += 11) {
      ctx.fillRect(x, -hh - outer + 0.4, 4.5, 0.6);
      ctx.fillRect(x + 3, hh + outer - 1.0, 4.5, 0.6);
    }
    ctx.strokeStyle = st.copper; ctx.globalAlpha = 0.75; ctx.lineWidth = 0.6;
    for (let x = -hw + 4; x < hw; x += 11) {
      ctx.beginPath(); ctx.moveTo(x, -hh - outer); ctx.lineTo(x, -wallH); ctx.moveTo(x, hh + outer); ctx.lineTo(x, wallH); ctx.stroke();
    }
  }
  ctx.restore();

  // Inner wall foot shadow (recessed floor reading) and a thin baseboard.
  ctx.fillStyle = 'rgba(24,15,9,0.18)';
  ctx.fillRect(-wallW + 1.2, -wallH + 1.2, (wallW - 1.2) * 2, 1.5);
  ctx.fillRect(-wallW + 1.2, -wallH + 1.2, 1.5, (wallH - 1.2) * 2);
  ctx.fillStyle = 'rgba(255,244,220,0.16)';
  ctx.fillRect(-wallW + 1.2, wallH - 2.3, (wallW - 1.2) * 2, 1.1);
  ctx.fillRect(wallW - 2.3, -wallH + 1.2, 1.1, (wallH - 1.2) * 2);

  // Wall top caps: light catching the outer edge, dark inner lip.
  ctx.strokeStyle = 'rgba(255,244,220,0.42)'; ctx.lineWidth = 0.7;
  ctx.beginPath(); ctx.roundRect(-hw - outer + 0.45, -hh - outer + 0.45, (hw + outer) * 2 - 0.9, (hh + outer) * 2 - 0.9, R - 0.4); ctx.stroke();
  ctx.strokeStyle = 'rgba(40,24,14,0.5)'; ctx.lineWidth = 0.65;
  ctx.beginPath(); ctx.roundRect(-wallW - 0.15, -wallH - 0.15, wallW * 2 + 0.3, wallH * 2 + 0.3, 1.8); ctx.stroke();

  // Baseboard trim running along the inner wall foot.
  ctx.strokeStyle = st.trim; ctx.lineWidth = 1.05;
  ctx.beginPath(); ctx.roundRect(-wallW + 0.55, -wallH + 0.55, (wallW - 0.55) * 2, (wallH - 0.55) * 2, 1.5); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,210,0.25)'; ctx.lineWidth = 0.4;
  ctx.beginPath(); ctx.roundRect(-wallW + 0.55, -wallH + 0.55, (wallW - 0.55) * 2, (wallH - 0.55) * 2, 1.5); ctx.stroke();

  // Corner posts with brass caps.
  const post = 2.9;
  for (const [px, py] of [[-hw - outer + 0.4, -hh - outer + 0.4], [hw + outer - 0.4 - post, -hh - outer + 0.4], [-hw - outer + 0.4, hh + outer - 0.4 - post], [hw + outer - 0.4 - post, hh + outer - 0.4 - post]] as [number, number][]) {
    rr(ctx, px, py, post, post, 0.9, st.trimDark);
    rr(ctx, px + 0.35, py + 0.35, post - 0.7, post - 0.7, 0.65, st.trim);
    ctx.fillStyle = 'rgba(255,240,210,0.35)'; ctx.fillRect(px + 0.65, py + 0.65, post - 1.3, 0.55);
    circ(ctx, px + post / 2, py + post / 2, 0.55, st.copperLight);
  }
  ctx.restore();
}

/** Cached cutaway walls: a thick inner ring on the chassis, leaving the rim visible as
 *  the house's foundation. */
export function drawShellBase(ctx: C, g: Game, _t: number, _opacity: number): void {
  const outer = 0.5;   // wall face just outside the hull line
  const inner = 2.1;   // wall face inside the hull line
  const hw = g.hw, hh = g.hh;
  const x0 = -hw - outer, y0 = -hh - outer, w = (hw + outer) * 2, h = (hh + outer) * 2;
  const rec = layerSprite(`walls:${g.frame}:${g.gridW}x${g.gridH}`, x0, y0, w, h, (c) => paintShellWalls(c, g, outer, inner));
  if (rec) stampLayer(ctx, rec); else paintShellWalls(ctx, g, outer, inner);
}

// ---------------------------------------------------------------- roof anchors
export type RoofHint = 'mast' | 'balloon' | 'vent' | 'flag';
export interface RoofAnchors {
  chimneys: { x: number; y: number; hot: boolean }[];
  skylights: { x: number; y: number; w: number; h: number }[];
  frontGable: { x: number; y: number };
  rearGable: { x: number; y: number };
  planter: { x: number; y: number; w: number; h: number } | null;
  luggage: { x: number; y: number } | null;
  ventPipe: { x: number; y: number } | null;
  hints: { kind: RoofHint; x: number; y: number }[];
}

/** Deterministic roof detail anchors, shared by the roof painter and the world's
 *  post-lighting roof glow/smoke pass. */
export function roofAnchors(g: Game): RoofAnchors {
  const hw = g.hw, hh = g.hh;
  const box = roofBox(g);
  const clampX = (x: number) => Math.max(box.x0 + 6, Math.min(box.x1 - 6, x));
  const clampY = (y: number) => Math.max(box.y0 + 6.5, Math.min(box.y1 - 6.5, y));

  const chimneys: { x: number; y: number; hot: boolean }[] = [
    { x: clampX(-hw * 0.58), y: clampY(-hh * 0.36), hot: false },
  ];
  const addChimney = (x: number, y: number, hot: boolean) => {
    const c = { x: clampX(x), y: clampY(y), hot };
    const hit = chimneys.find((o) => Math.abs(o.x - c.x) < 7 && Math.abs(o.y - c.y) < 7);
    if (hit) { if (hot) hit.hot = true; return; }
    if (chimneys.length < 4) chimneys.push(c);
  };

  const hints: { kind: RoofHint; x: number; y: number }[] = [];
  for (const a of g.layout ? g.layout.anchors : []) {
    const def = a.def as { id: string; tags?: string[]; burns?: unknown; shell?: { roofDetails?: string[] } };
    const p = g.cellLocal(a.idx);
    const cx = p.x + ((a.fp.w - 1) / 2) * 9;
    const cy = p.y + ((a.fp.h - 1) / 2) * 9;
    const tags = def.tags ?? [];
    const hot = !!tags.includes('hot') || !!def.burns || def.id === 'smelter' || def.id === 'kiln';
    const details = def.shell?.roofDetails ?? [];
    if (hot || details.includes('chimney')) addChimney(cx, cy - 2.2, hot);
    for (const d of details) {
      if (d === 'mast' || d === 'balloon' || d === 'vent' || d === 'flag') hints.push({ kind: d, x: clampX(cx), y: clampY(cy) });
    }
  }

  const skylights = [{ x: hw * 0.28, y: -hh * 0.42, w: 9.4, h: 6.2 }];
  if (g.gridW >= 9) skylights.push({ x: -hw * 0.16, y: hh * 0.42, w: 8.0, h: 5.4 });
  // Keep skylights clear of a chimney that landed on the same spot.
  const clearSkylights = skylights.filter((s) => !chimneys.some((c) => Math.abs(c.x - s.x) < s.w * 0.6 + 3 && Math.abs(c.y - s.y) < s.h * 0.6 + 3));

  const planter = { x: -hw * 0.48, y: hh * 0.44, w: 8.2, h: 3.6 };
  const luggage = g.gridW >= 8 ? { x: -hw * 0.14, y: -hh * 0.5 } : { x: -hw * 0.12, y: -hh * 0.5 };
  const ventPipe = { x: hw * 0.6, y: hh * 0.48 };

  return {
    chimneys,
    skylights: clearSkylights,
    frontGable: { x: box.x1 - 7.0, y: 0 },
    rearGable: { x: box.x0 + 7.0, y: 0 },
    planter,
    luggage,
    ventPipe,
    hints,
  };
}

// ---------------------------------------------------------------- roof body
function drawRoofBand(ctx: C, st: ShellStyle, x0: number, x1: number, y: number, dark = false) {
  // A shingle row: one seam plus staggered tab marks, batched into one stroke.
  ctx.strokeStyle = dark ? st.roofDark : shade(st.roofDark, -0.1);
  ctx.globalAlpha = 0.55; ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.moveTo(x0 + 2.4, y); ctx.lineTo(x1 - 2.4, y);
  const off = (Math.round(y) & 1) ? 2.1 : 0;
  for (let x = x0 + 3.6 + off; x < x1 - 3.4; x += 4.2) {
    ctx.moveTo(x, y); ctx.lineTo(x, y + 1.5);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function paintRoofBody(ctx: C, g: Game): void {
  const st = shellStyle(g.frame);
  const b = roofBox(g);
  const { x0, x1, y0, y1, w, h } = b;

  // Roof shadow on the walls/ground (offset down-right, consistent with the light).
  ctx.fillStyle = 'rgba(26,16,10,0.24)';
  ctx.beginPath(); ctx.roundRect(x0 + 1.2, y0 + 1.8, w, h, 4.0); ctx.fill();

  // Clipped roof panels: ridge along y = 0 (front/back), north plane catches the light.
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 3.8); ctx.clip();
  ctx.fillStyle = st.roof; ctx.fillRect(x0, 0, w, y1);
  ctx.fillStyle = st.roofLight; ctx.fillRect(x0, y0, w, -y0);

  // Soft slope shading: lighter by the ridge, darker at the eaves.
  ctx.fillStyle = 'rgba(255,238,205,0.13)'; ctx.fillRect(x0, -3.0, w, 3.0);
  ctx.fillStyle = 'rgba(40,22,12,0.16)'; ctx.fillRect(x0, 3.0, w, 3.4);
  ctx.fillStyle = 'rgba(40,22,12,0.30)'; ctx.fillRect(x0, y0, w, 2.4); ctx.fillRect(x0, y1 - 2.8, w, 2.8);
  ctx.fillStyle = 'rgba(40,22,12,0.26)'; ctx.fillRect(x0, y0, 2.0, h); ctx.fillRect(x1 - 2.0, y0, 2.0, h);

  // Shingle / thatch / panel texture, clipped to the roof.
  if (st.roofPattern === 'shingle') {
    for (let y = y0 + 4.4; y < -2.0; y += 3.8) drawRoofBand(ctx, st, x0, x1, y, false);
    for (let y = 2.2; y < y1 - 3.4; y += 3.8) drawRoofBand(ctx, st, x0, x1, y, true);
  } else if (st.roofPattern === 'thatch') {
    ctx.strokeStyle = st.roofDark; ctx.globalAlpha = 0.38; ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let y = y0 + 4.0; y < -1.6; y += 3.2) { ctx.moveTo(x0 + 2.6, y); ctx.lineTo(x1 - 2.6, y); }
    for (let y = 2.0; y < y1 - 3.0; y += 3.2) { ctx.moveTo(x0 + 2.6, y); ctx.lineTo(x1 - 2.6, y); }
    for (let x = x0 + 4.5; x < x1 - 4; x += 5.5) {
      ctx.moveTo(x, y0 + 3.4); ctx.lineTo(x + 0.7, -1.4);
      ctx.moveTo(x + 2.2, 2.0); ctx.lineTo(x + 2.9, y1 - 3.0);
    }
    ctx.stroke(); ctx.globalAlpha = 1;
  } else {
    // Panel roof: long seams across the planes and a few rivet lines.
    ctx.strokeStyle = st.roofDark; ctx.globalAlpha = 0.5; ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let y = y0 + 6.0; y < -2.0; y += 6.4) { ctx.moveTo(x0 + 3.2, y); ctx.lineTo(x1 - 3.2, y); }
    for (let y = 3.6; y < y1 - 4.0; y += 6.4) { ctx.moveTo(x0 + 3.2, y); ctx.lineTo(x1 - 3.2, y); }
    ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,240,210,0.4)';
    for (let x = x0 + 6.5; x < x1 - 5; x += 8.5) {
      circ(ctx, x, y0 + 4.6, 0.36, 'rgba(255,240,210,0.4)');
      circ(ctx, x + 2.1, y1 - 5.0, 0.36, 'rgba(255,240,210,0.28)');
    }
  }

  // A copper/tin repair patch and a mismatched shingle patch: a little history, not noise.
  const px = Math.max(x0 + 5.2, -g.hw * 0.66), py = Math.min(y1 - 9.6, Math.max(4.8, g.hh * 0.4));
  rr(ctx, px, py, 9.0, 5.4, 0.8, st.patch);
  ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(px + 0.4, py + 0.4, 8.2, 0.7);
  ctx.strokeStyle = 'rgba(40,28,18,0.55)'; ctx.lineWidth = 0.5; ctx.strokeRect(px + 0.2, py + 0.2, 8.6, 5.0);
  for (const [rx, ry] of [[1.1, 1.1], [7.9, 1.1], [1.1, 4.3], [7.9, 4.3]] as [number, number][]) circ(ctx, px + rx, py + ry, 0.36, st.ironDark);
  const qx = Math.min(x1 - 12.8, Math.max(x0 + 12, g.hw * 0.5)), qy = Math.max(y0 + 5.0, -g.hh * 0.62);
  rr(ctx, qx, qy, 7.2, 4.4, 0.6, st.patchDark);
  ctx.fillStyle = 'rgba(255,240,210,0.16)'; ctx.fillRect(qx + 0.4, qy + 0.4, 6.4, 0.6);

  // Ridge cap with a highlight and dark under-edge.
  rr(ctx, x0 + 2.2, -1.45, w - 4.4, 2.9, 1.4, st.ridge);
  ctx.fillStyle = 'rgba(255,244,216,0.5)'; ctx.fillRect(x0 + 3.0, -1.05, w - 6.0, 0.65);
  ctx.fillStyle = 'rgba(40,22,12,0.38)'; ctx.fillRect(x0 + 3.0, 0.65, w - 6.0, 0.85);
  // Gable-end ridge finials.
  circ(ctx, x0 + 1.5, 0, 1.35, st.copper); circ(ctx, x0 + 1.2, -0.35, 0.5, st.copperLight);
  circ(ctx, x1 - 1.5, 0, 1.35, st.copper); circ(ctx, x1 - 1.8, -0.35, 0.5, st.copperLight);

  // Front/rear gable trim boards.
  rr(ctx, x1 - 2.7, y0 + 1.6, 1.5, h - 3.2, 0.6, st.trim);
  rr(ctx, x1 - 2.3, y0 + 2.0, 0.6, h - 4.0, 0.3, st.trimLight);
  rr(ctx, x0 + 1.2, y0 + 1.6, 1.5, h - 3.2, 0.6, st.trim);
  rr(ctx, x0 + 1.6, y0 + 2.0, 0.6, h - 4.0, 0.3, st.trimLight);

  ctx.restore();

  // Outer roof outline + top-left highlight (consistent with the art's light direction).
  ctx.strokeStyle = 'rgba(34,20,12,0.6)'; ctx.lineWidth = 0.85;
  ctx.beginPath(); ctx.roundRect(x0, y0, w, h, 3.8); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,238,210,0.32)'; ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(x0 + 3.2, y0 + 0.9); ctx.lineTo(x1 - 3.2, y0 + 0.9);
  ctx.moveTo(x0 + 0.9, y0 + 3.2); ctx.lineTo(x0 + 0.9, y1 - 3.2);
  ctx.stroke();
}

/** Cached closed-roof body (shingles, patches, ridge, gable trim, outline). The eave
 *  shadow reaches ~1.8 px down-right, so the cached box is padded. */
function drawRoofBody(ctx: C, g: Game): void {
  const b = roofBox(g);
  const x0 = b.x0 - 1.5, y0 = b.y0 - 1.5, w = b.w + 4.0, h = b.h + 4.5;
  const rec = layerSprite(`roof:${g.frame}:${g.gridW}x${g.gridH}`, x0, y0, w, h, (c) => paintRoofBody(c, g));
  if (rec) stampLayer(ctx, rec); else paintRoofBody(ctx, g);
}

// ---------------------------------------------------------------- roof details
function drawSkylight(ctx: C, x: number, y: number, w: number, h: number, st: ShellStyle, glow: number) {
  // shadow + copper curb
  rr(ctx, x - w / 2 - 0.2, y - h / 2 + 0.7, w + 1.6, h + 1.4, 1.3, 'rgba(0,0,0,0.22)');
  rr(ctx, x - w / 2 - 0.9, y - h / 2 - 0.9, w + 1.8, h + 1.8, 1.4, st.copperDark);
  rr(ctx, x - w / 2 - 0.55, y - h / 2 - 0.55, w + 1.1, h + 1.1, 1.1, st.copper);
  ctx.fillStyle = st.copperLight; ctx.fillRect(x - w / 2 - 0.4, y - h / 2 - 0.4, w + 0.8, 0.55);
  // glass
  rr(ctx, x - w / 2, y - h / 2, w, h, 0.8, glow > 0.05 ? '#ffdf9e' : st.glass);
  if (glow > 0.05) {
    ctx.fillStyle = `rgba(255,238,190,${(0.55 + 0.35 * glow).toFixed(3)})`;
    ctx.fillRect(x - w / 2 + 0.5, y - h / 2 + 0.5, w - 1.0, h - 1.0);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.moveTo(x - w / 2 + 0.6, y - h / 2 + 0.6); ctx.lineTo(x - w / 2 + 2.2, y - h / 2 + 0.6); ctx.lineTo(x - w / 2 + 3.8, y + h / 2 - 0.6); ctx.lineTo(x - w / 2 + 2.2, y + h / 2 - 0.6); ctx.closePath(); ctx.fill();
  }
  // mullions and reflection
  ctx.strokeStyle = st.copperDark; ctx.lineWidth = 0.55;
  ctx.beginPath(); ctx.moveTo(x, y - h / 2 + 0.2); ctx.lineTo(x, y + h / 2 - 0.2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.38)'; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(x - w / 2 + 1.6, y - h / 2 + 1.2); ctx.lineTo(x - w / 2 + 3.0, y - h / 2 + 1.2); ctx.stroke();
  if (glow > 0.05) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(255,214,140,${(0.22 * glow).toFixed(3)})`;
    ctx.beginPath(); ctx.ellipse(x, y, w * 0.9, h * 0.9, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
}

function drawChimney(ctx: C, x: number, y: number, hot: boolean, st: ShellStyle, glow: number, t: number) {
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.26)'; ctx.beginPath(); ctx.roundRect(x - 2.8 + 1.0, y - 2.8 + 1.3, 5.9, 5.9, 1.6); ctx.fill();
  // brick stack + iron cap
  rr(ctx, x - 3.1, y - 3.1, 6.2, 6.2, 1.5, st.chimneyDark);
  rr(ctx, x - 2.75, y - 2.75, 5.5, 5.5, 1.25, st.chimney);
  ctx.fillStyle = 'rgba(255,238,210,0.28)'; ctx.fillRect(x - 2.3, y - 2.5, 4.6, 0.6);
  // brick seams
  ctx.strokeStyle = st.chimneyDark; ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(x - 2.4, y - 0.9); ctx.lineTo(x + 2.4, y - 0.9);
  ctx.moveTo(x - 2.4, y + 0.9); ctx.lineTo(x + 2.4, y + 0.9);
  ctx.moveTo(x - 0.6, y - 2.4); ctx.lineTo(x - 0.6, y - 0.9);
  ctx.moveTo(x + 0.8, y - 0.9); ctx.lineTo(x + 0.8, y + 0.9);
  ctx.moveTo(x - 0.6, y + 0.9); ctx.lineTo(x - 0.6, y + 2.4);
  ctx.stroke();
  // cap ring and flue
  rr(ctx, x - 2.9, y - 2.9, 5.8, 5.8, 1.5, st.ironDark);
  rr(ctx, x - 2.4, y - 2.4, 4.8, 4.8, 1.15, st.iron);
  ctx.fillStyle = st.ironLight; ctx.fillRect(x - 2.1, y - 2.15, 4.2, 0.55);
  rr(ctx, x - 1.15, y - 1.15, 2.3, 2.3, 0.7, '#1d1511');
  const heat = Math.min(1, glow + (hot ? 0.35 : 0));
  if (heat > 0.08) {
    const a = heat * (0.55 + 0.2 * Math.sin(t * 3 + x));
    circ(ctx, x, y, 0.8 + 0.2 * Math.sin(t * 4 + x), `rgba(255,150,60,${a.toFixed(3)})`);
    circ(ctx, x, y, 0.4, `rgba(255,224,150,${Math.min(1, a + 0.3).toFixed(3)})`);
  }
}

function drawSmoke(ctx: C, x: number, y: number, hot: boolean, t: number, glow: number, seed: number) {
  // Soft puffs drifting up-screen in local space; stronger and warmer at night.
  const count = hot ? 5 : 4;
  const base = hot ? 0.42 : 0.3;
  for (let i = 0; i < count; i++) {
    const p = ((t * (0.16 + (i % 2) * 0.03) + i / count + seed) % 1 + 1) % 1;
    const px = x + Math.sin(t * 0.7 + i * 1.9 + seed * 5) * (0.7 + p * 2.2);
    const py = y - 3.1 - p * (hot ? 10.5 : 8.5);
    const r = 1.0 + p * (hot ? 2.9 : 2.3);
    const a = (1 - p) * base * (0.55 + 0.45 * Math.min(1, glow + 0.35));
    ctx.fillStyle = `rgba(238,232,220,${a.toFixed(3)})`;
    ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
    if (glow > 0.05) {
      ctx.fillStyle = `rgba(255,214,160,${(a * 0.45 * glow).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(px - r * 0.25, py + r * 0.25, r * 0.62, 0, TAU); ctx.fill();
    }
  }
}

function drawRoofDetails(ctx: C, g: Game, t: number): void {
  const st = shellStyle(g.frame);
  const glow = glowOf(g);
  const anchors = roofAnchors(g);
  const b = roofBox(g);

  // Skylights: a warm halo across the shingles at night, then the copper-framed pane.
  if (glow > 0.05) {
    const a = glow * 0.15;
    for (const s of anchors.skylights) {
      ctx.fillStyle = `rgba(255,214,140,${a.toFixed(3)})`;
      ctx.beginPath(); ctx.ellipse(s.x, s.y, s.w * 1.3, s.h * 1.35, 0, 0, TAU); ctx.fill();
    }
  }
  for (const s of anchors.skylights) drawSkylight(ctx, s.x, s.y, s.w, s.h, st, glow);

  // Roof garden planter (south/rear slope).
  if (anchors.planter) {
    const { x, y, w, h } = anchors.planter;
    rr(ctx, x - w / 2 + 0.7, y - h / 2 + 1.0, w + 0.6, h + 0.6, 1.0, 'rgba(0,0,0,0.22)');
    rr(ctx, x - w / 2, y - h / 2, w, h, 1.0, st.trimDark);
    rr(ctx, x - w / 2 + 0.45, y - h / 2 + 0.45, w - 0.9, h - 0.9, 0.7, st.trim);
    ctx.fillStyle = st.trimLight; ctx.fillRect(x - w / 2 + 0.8, y - h / 2 + 0.45, w - 1.6, 0.5);
    // soil + greens
    rr(ctx, x - w / 2 + 0.9, y - h / 2 + 1.1, w - 1.8, h - 1.8, 0.7, '#3a2a1c');
    for (let i = 0; i < 5; i++) {
      const gx = x - w / 2 + 1.8 + i * ((w - 3.6) / 4);
      const sway = Math.sin(t * 1.4 + i * 1.7) * 0.25;
      ctx.fillStyle = i % 2 ? '#6f9a4a' : '#8fb35e';
      ctx.beginPath(); ctx.ellipse(gx + sway, y - h / 2 + 1.6, 1.25, 0.8, -0.4 + i * 0.2, 0, TAU); ctx.fill();
    }
    for (const [fx, fy, col] of [[-2.0, 0.7, '#e8a33d'], [1.7, 0.5, '#e07a5f'], [0.1, 0.9, '#f4e4b0']] as [number, number, string][]) {
      circ(ctx, x + fx, y + fy, 0.55, col);
      circ(ctx, x + fx - 0.15, y + fy - 0.15, 0.2, 'rgba(255,255,255,0.6)');
    }
  }

  // Strapped luggage roll on the north/rear slope.
  if (anchors.luggage) {
    const { x, y } = anchors.luggage;
    rr(ctx, x - 3.4 + 0.7, y - 2.0 + 0.9, 7.0, 4.6, 1.2, 'rgba(0,0,0,0.22)');
    rr(ctx, x - 3.6, y - 2.1, 7.2, 4.2, 1.3, '#7a5a36');
    rr(ctx, x - 3.1, y - 1.7, 6.2, 3.4, 1.0, '#a67a48');
    ctx.fillStyle = 'rgba(255,240,210,0.28)'; ctx.fillRect(x - 2.7, y - 1.4, 5.4, 0.55);
    rr(ctx, x - 2.1, y - 2.15, 0.9, 4.3, 0.4, '#4a3020');
    rr(ctx, x + 1.2, y - 2.15, 0.9, 4.3, 0.4, '#4a3020');
    circ(ctx, x - 1.65, y, 0.45, st.copperLight); circ(ctx, x + 1.65, y, 0.45, st.copperLight);
    ctx.strokeStyle = 'rgba(40,24,14,0.5)'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(x, y - 1.5); ctx.lineTo(x, y + 1.5); ctx.stroke();
  }

  // Brass roof vent pipe near the front.
  if (anchors.ventPipe) {
    const { x, y } = anchors.ventPipe;
    rr(ctx, x - 2.1 + 0.6, y - 2.1 + 0.8, 4.4, 4.4, 1.2, 'rgba(0,0,0,0.2)');
    circ(ctx, x, y, 2.2, st.copperDark);
    circ(ctx, x, y, 1.7, st.copper);
    circ(ctx, x - 0.4, y - 0.4, 0.6, st.copperLight);
    rr(ctx, x - 1.7, y - 2.6, 3.4, 1.2, 0.5, st.ironDark);
    rr(ctx, x - 1.4, y - 2.5, 2.8, 0.6, 0.3, st.ironLight);
    circ(ctx, x, y + 0.1, 0.6, '#2a1d15');
  }

  // Front gable window (warm at night) and rear gable vent — the front/rear tell.
  {
    const f = anchors.frontGable;
    circ(ctx, f.x + 0.5, f.y + 0.8, 2.9, 'rgba(0,0,0,0.24)');
    circ(ctx, f.x, f.y, 2.75, st.copperDark);
    circ(ctx, f.x, f.y, 2.25, st.copper);
    circ(ctx, f.x, f.y, 1.85, glow > 0.05 ? '#ffdf9e' : st.glass);
    if (glow > 0.05) {
      circ(ctx, f.x, f.y, 1.35, `rgba(255,244,208,${(0.7 + 0.25 * glow).toFixed(3)})`);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      circ(ctx, f.x, f.y, 4.0, `rgba(255,214,140,${(0.16 * glow).toFixed(3)})`);
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.beginPath(); ctx.ellipse(f.x - 0.55, f.y - 0.6, 0.7, 0.45, -0.5, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = st.copperDark; ctx.lineWidth = 0.5;
    ctx.beginPath(); ctx.moveTo(f.x - 1.85, f.y); ctx.lineTo(f.x + 1.85, f.y); ctx.moveTo(f.x, f.y - 1.85); ctx.lineTo(f.x, f.y + 1.85); ctx.stroke();

    const r = anchors.rearGable;
    circ(ctx, r.x + 0.5, r.y + 0.8, 2.8, 'rgba(0,0,0,0.24)');
    circ(ctx, r.x, r.y, 2.6, st.ironDark);
    circ(ctx, r.x, r.y, 2.1, st.iron);
    circ(ctx, r.x, r.y, 1.5, '#2a211a');
    ctx.strokeStyle = st.ironLight; ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(r.x - 1.2, r.y - 0.6); ctx.lineTo(r.x + 1.2, r.y - 0.6);
    ctx.moveTo(r.x - 1.3, r.y); ctx.lineTo(r.x + 1.3, r.y);
    ctx.moveTo(r.x - 1.2, r.y + 0.6); ctx.lineTo(r.x + 1.2, r.y + 0.6);
    ctx.stroke();
  }

  // Chimneys + smoke (hot parts and hints add their own; duplicates are merged above).
  for (const c of anchors.chimneys) drawChimney(ctx, c.x, c.y, c.hot, st, glow, t);
  for (const c of anchors.chimneys) drawSmoke(ctx, c.x, c.y, c.hot, t, glow, c.x * 0.13 + c.y * 0.07);

  // Part-hinted roof details.
  for (const h of anchors.hints) {
    const x = h.x, y = Math.max(b.y0 + 4, Math.min(b.y1 - 4, h.y));
    if (h.kind === 'mast') {
      ctx.fillStyle = st.ironDark; ctx.fillRect(x - 0.35, y - 11, 0.7, 11);
      ctx.fillStyle = st.copperLight; ctx.fillRect(x - 0.35, y - 11, 0.35, 11);
      const wv = Math.sin(t * 5 + x) * 0.8;
      ctx.fillStyle = '#c75b3f'; ctx.beginPath(); ctx.moveTo(x, y - 11); ctx.lineTo(x - 4.6, y - 10.1 + wv); ctx.lineTo(x, y - 8.8); ctx.fill();
      ctx.fillStyle = '#e8a33d'; ctx.beginPath(); ctx.moveTo(x, y - 9.6); ctx.lineTo(x - 2.6, y - 9.0 + wv * 0.6); ctx.lineTo(x, y - 8.2); ctx.fill();
      circ(ctx, x, y, 0.9, st.copperDark);
    } else if (h.kind === 'balloon') {
      const bob = Math.sin(t * 1.5 + x * 0.2) * 0.35;
      ctx.strokeStyle = st.trimDark; ctx.lineWidth = 0.4;
      ctx.beginPath(); ctx.moveTo(x - 0.8, y); ctx.lineTo(x - 0.3, y - 4.2 + bob); ctx.moveTo(x + 0.8, y); ctx.lineTo(x + 0.3, y - 4.2 + bob); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.beginPath(); ctx.ellipse(x + 1.5, y - 6.6 + bob, 3.6, 2.2, 0.2, 0, TAU); ctx.fill();
      ctx.save(); ctx.translate(x, y - 7.4 + bob);
      for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#e85d75' : '#ffd166'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 4.2, (i / 4) * TAU, ((i + 1) / 4) * TAU); ctx.fill(); }
      circ(ctx, 0, 0, 0.7, 'rgba(255,255,255,0.65)'); ctx.restore();
    } else if (h.kind === 'vent') {
      rr(ctx, x - 1.7, y - 2.4, 3.4, 2.9, 0.9, st.ironDark);
      rr(ctx, x - 1.3, y - 2.0, 2.6, 2.1, 0.65, st.iron);
      ctx.fillStyle = st.ironLight; ctx.fillRect(x - 1.2, y - 1.9, 2.4, 0.5);
      ctx.strokeStyle = 'rgba(20,14,10,0.6)'; ctx.lineWidth = 0.45;
      ctx.beginPath(); ctx.moveTo(x - 0.7, y - 1.2); ctx.lineTo(x + 0.7, y - 1.2); ctx.moveTo(x - 0.7, y - 0.4); ctx.lineTo(x + 0.7, y - 0.4); ctx.stroke();
      ctx.fillStyle = `rgba(255,224,160,${(0.22 * glow).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(x, y - 1.6, 2.2, 0, TAU); ctx.fill();
    } else if (h.kind === 'flag') {
      ctx.fillStyle = st.ironDark; ctx.fillRect(x - 0.35, y - 10, 0.7, 10);
      const wv = Math.sin(t * 5 + x) * 0.7;
      ctx.fillStyle = '#c75b3f'; ctx.beginPath(); ctx.moveTo(x, y - 10); ctx.lineTo(x - 4.8, y - 9 + wv); ctx.lineTo(x, y - 7.8); ctx.fill();
      ctx.fillStyle = '#f4ebdd'; ctx.beginPath(); ctx.arc(x - 2.1, y - 8.9 + wv * 0.4, 0.65, 0, TAU); ctx.fill();
      circ(ctx, x, y, 0.9, st.copperDark);
    }
  }
}

// ---------------------------------------------------------------- roof-edge openings
/** Where a door/window opening sits on the closed roof edge, with the same edge frame
 *  convention as the open-roof edge items (+x along the boundary, +y outward). */
export function shellOpeningFrame(g: Game, side: EdgeSide, e: { cell: number }): { x: number; y: number; rot: number } {
  const p = g.cellLocal(e.cell);
  const b = roofBox(g);
  if (side === 'e') return { x: b.x1 - 0.5, y: p.y, rot: -Math.PI / 2 };
  if (side === 'w') return { x: b.x0 + 0.5, y: p.y, rot: Math.PI / 2 };
  if (side === 's') return { x: p.x, y: b.y1 - 0.5, rot: 0 };
  return { x: p.x, y: b.y0 + 0.5, rot: Math.PI };
}

function drawRoofOpenings(ctx: C, g: Game, t: number): void {
  const st = shellStyle(g.frame);
  const glow = glowOf(g);
  const lit = glow > 0.05;
  for (const e of g.edgeLayer) {
    const def = EDGE[e.id];
    if (!def || (def.kind !== 'door' && def.kind !== 'window')) continue;
    const f = shellOpeningFrame(g, e.side, e);
    ctx.save();
    ctx.translate(f.x, f.y); ctx.rotate(f.rot);
    if (def.kind === 'window') {
      // Small gabled dormer with a warm pane at the eave.
      rr(ctx, -3.7 + 0.9, -1.6 + 1.2, 7.6, 4.9, 1.8, 'rgba(0,0,0,0.24)');
      // dormer roof (trapezoid, ridge runs outward)
      ctx.beginPath();
      ctx.moveTo(-4.0, -2.7); ctx.lineTo(4.0, -2.7); ctx.lineTo(3.0, 2.2); ctx.lineTo(-3.0, 2.2); ctx.closePath();
      ctx.fillStyle = st.roofLight; ctx.fill();
      ctx.fillStyle = 'rgba(40,22,12,0.26)';
      ctx.beginPath(); ctx.moveTo(0, -2.7); ctx.lineTo(4.0, -2.7); ctx.lineTo(3.0, 2.2); ctx.lineTo(0, 2.2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(34,20,12,0.62)'; ctx.lineWidth = 0.7; ctx.stroke();
      ctx.strokeStyle = st.copper; ctx.lineWidth = 0.75;
      ctx.beginPath(); ctx.moveTo(0, -2.7); ctx.lineTo(0, 2.2); ctx.stroke();
      // pane + frame
      rr(ctx, -2.9, -1.7, 5.8, 3.6, 0.7, st.copperDark);
      rr(ctx, -2.5, -1.35, 5.0, 2.9, 0.55, st.copper);
      rr(ctx, -2.15, -1.0, 4.3, 2.2, 0.45, lit ? '#ffdf9e' : st.glass);
      if (lit) {
        ctx.fillStyle = `rgba(255,246,214,${(0.6 + 0.35 * glow).toFixed(3)})`;
        ctx.fillRect(-1.9, -0.75, 3.8, 1.7);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        ctx.beginPath(); ctx.moveTo(-1.9, -0.8); ctx.lineTo(-0.7, -0.8); ctx.lineTo(0.2, 0.9); ctx.lineTo(-1.0, 0.9); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = st.copperDark; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(0, -1.0); ctx.lineTo(0, 1.2); ctx.stroke();
      // sill + copper flashing
      rr(ctx, -3.1, 1.7, 6.2, 0.8, 0.35, st.trim);
      ctx.fillStyle = st.trimLight; ctx.fillRect(-2.8, 1.8, 5.6, 0.25);
      if (lit) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,214,140,${(0.22 * glow).toFixed(3)})`;
        ctx.beginPath(); ctx.ellipse(0, 2.2, 6.0, 4.2, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    } else {
      // Little porch: step, open door, awning and two lanterns — the home's welcome.
      rr(ctx, -4.0 + 0.9, -1.8 + 1.3, 8.0, 5.6, 2.2, 'rgba(0,0,0,0.24)');
      // awning / porch roof strip, tucked against the eave
      ctx.beginPath();
      ctx.moveTo(-4.5, -2.8); ctx.lineTo(4.5, -2.8); ctx.lineTo(3.7, -0.7); ctx.lineTo(-3.7, -0.7); ctx.closePath();
      ctx.fillStyle = st.roofLight; ctx.fill();
      ctx.fillStyle = 'rgba(40,22,12,0.24)';
      ctx.beginPath(); ctx.moveTo(0, -2.8); ctx.lineTo(4.5, -2.8); ctx.lineTo(3.7, -0.7); ctx.lineTo(0, -0.7); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(34,20,12,0.6)'; ctx.lineWidth = 0.65; ctx.stroke();
      ctx.strokeStyle = st.copper; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(0, -2.8); ctx.lineTo(0, -0.7); ctx.stroke();
      // door frame, leaf, step
      rr(ctx, -3.2, -0.9, 6.4, 3.0, 0.6, st.trimDark);
      rr(ctx, -2.7, -0.6, 5.4, 2.7, 0.45, st.trim);
      rr(ctx, -2.3, -0.2, 4.6, 2.1, 0.4, lit ? '#ffd27a' : '#7a4a28');
      if (lit) {
        ctx.fillStyle = `rgba(255,240,196,${(0.62 + 0.3 * glow).toFixed(3)})`;
        ctx.fillRect(-2.0, 0.05, 4.0, 1.5);
      } else {
        ctx.fillStyle = 'rgba(60,36,20,0.55)';
        ctx.fillRect(-2.0, 0.05, 1.8, 1.5); ctx.fillRect(0.3, 0.05, 1.8, 1.5);
        ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(-2.0, 0.05, 4.0, 0.35);
      }
      circ(ctx, 1.9, 0.9, 0.42, lit ? '#7a4a22' : st.copperLight);
      // step
      rr(ctx, -3.6, 2.1, 7.2, 1.5, 0.65, '#a98a62');
      rr(ctx, -3.4, 2.18, 6.8, 0.55, 0.3, '#d2b47e');
      // lanterns either side
      for (const sx of [-3.9, 3.9]) {
        circ(ctx, sx, -0.2, 0.65, st.ironDark);
        circ(ctx, sx, -0.2, 0.42, lit ? '#ffe3a0' : '#c9a66b');
      }
      if (lit) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = `rgba(255,214,140,${(0.3 * glow).toFixed(3)})`;
        ctx.beginPath(); ctx.ellipse(0, 2.4, 7.2, 5.2, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = `rgba(255,238,190,${(0.2 * glow).toFixed(3)})`;
        ctx.beginPath(); ctx.ellipse(0, 0.8, 4.6, 3.0, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }
  void t;
}

// ---------------------------------------------------------------- exterior trim
/** Bumpers, headlamp housings, tail lamps, hitch and rear step. Drawn on top of the roof
 *  (or alone in cutaway) so the front/rear read at a glance in every view. The metalwork
 *  is a cached layer; the lamp lenses/glows are painted over it each frame. */
export function drawExteriorTrim(ctx: C, g: Game, t: number): void {
  const hw = g.hw, hh = g.hh;
  const x0 = -hw - 9, y0 = -hh - 3, w = hw * 2 + 18, h = hh * 2 + 6;
  const rec = layerSprite(`trim:${g.frame}:${g.gridW}x${g.gridH}`, x0, y0, w, h, (c) => paintTrimStatic(c, g));
  if (rec) stampLayer(ctx, rec); else paintTrimStatic(ctx, g);
  paintTrimLamps(ctx, g);
  void t;
}

function paintTrimStatic(ctx: C, g: Game): void {
  const hw = g.hw, hh = g.hh;
  const st = shellStyle(g.frame);

  // ---- front bumper ----
  const bTop = -(hh - 4.0), bH = (hh - 4.0) * 2;
  rr(ctx, hw + 2.8, bTop + 0.7, 3.4, bH, 1.5, 'rgba(0,0,0,0.24)');
  rr(ctx, hw + 2.8, bTop, 3.4, bH, 1.6, st.trimDark);
  rr(ctx, hw + 3.05, bTop + 0.3, 2.5, bH - 0.6, 1.2, st.trim);
  ctx.fillStyle = st.trimLight; ctx.fillRect(hw + 3.3, bTop + 0.7, 0.65, bH - 1.4);
  for (const sy of [-1, 1]) {
    rr(ctx, hw + 2.7, sy * (hh - 4.0) - 1.9, 3.2, 2.7, 1.0, st.ironDark);
    rr(ctx, hw + 2.95, sy * (hh - 4.0) - 1.6, 2.6, 2.0, 0.8, st.iron);
    circ(ctx, hw + 4.2, sy * (hh - 4.0) - 0.55, 0.6, st.copperLight);
  }

  // Headlamp housings on the front corners (lenses are painted in paintTrimLamps).
  const lampX = hw + 4.5, lampY = hh - 4.8;
  for (const sy of [-1, 1]) {
    const y = sy * lampY;
    circ(ctx, lampX, y, 2.45, st.ironDark);
    circ(ctx, lampX, y, 2.05, st.copper);
    circ(ctx, lampX - 0.35, y - 0.35, 0.62, st.copperLight);
  }

  // Tow hitch at the front centre.
  ctx.strokeStyle = st.ironDark; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(hw + 4.4, 0); ctx.lineTo(hw + 7.1, 0); ctx.stroke();
  ctx.strokeStyle = st.ironLight; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(hw + 4.6, -0.35); ctx.lineTo(hw + 7.0, -0.35); ctx.stroke();
  circ(ctx, hw + 7.35, 0, 1.45, st.ironDark);
  circ(ctx, hw + 7.35, 0, 0.95, st.copper);
  circ(ctx, hw + 7.05, -0.3, 0.38, st.copperLight);

  // ---- rear bumper ----
  const rTop = -(hh - 4.0), rH = (hh - 4.0) * 2;
  rr(ctx, -hw - 6.2, rTop + 0.7, 3.4, rH, 1.5, 'rgba(0,0,0,0.24)');
  rr(ctx, -hw - 6.2, rTop, 3.4, rH, 1.6, st.trimDark);
  rr(ctx, -hw - 5.95, rTop + 0.3, 2.5, rH - 0.6, 1.2, st.trim);
  ctx.fillStyle = st.trimLight; ctx.fillRect(-hw - 5.65, rTop + 0.7, 0.65, rH - 1.4);
  for (const sy of [-1, 1]) {
    rr(ctx, -hw - 5.9, sy * (hh - 4.0) - 1.9, 3.2, 2.7, 1.0, st.ironDark);
    rr(ctx, -hw - 5.6, sy * (hh - 4.0) - 1.6, 2.6, 2.0, 0.8, st.iron);
    circ(ctx, -hw - 4.6, sy * (hh - 4.0) - 0.55, 0.6, st.copperLight);
  }
  // Tail lamp housings.
  const tailX = -hw - 5.0, tailY = hh - 4.8;
  for (const sy of [-1, 1]) {
    const y = sy * tailY;
    circ(ctx, tailX, y, 2.05, st.ironDark);
    circ(ctx, tailX, y, 1.56, '#9c3a28');
  }
  // Rear step plate under the bumper centre.
  rr(ctx, -hw - 7.0, -2.4, 2.0, 4.8, 0.7, st.ironDark);
  rr(ctx, -hw - 6.85, -2.05, 1.5, 4.1, 0.5, st.iron);
  ctx.fillStyle = st.ironLight;
  for (let y = -1.5; y <= 1.5; y += 1.0) ctx.fillRect(-hw - 6.7, y - 0.2, 1.2, 0.4);
}

function paintTrimLamps(ctx: C, g: Game): void {
  const hw = g.hw, hh = g.hh;
  const glow = glowOf(g);
  const moving = g.speedNow > 1;
  const lampX = hw + 4.5, lampY = hh - 4.8;
  const lit = glow > 0.05;
  for (const sy of [-1, 1]) {
    const y = sy * lampY;
    circ(ctx, lampX + 0.25, y + 0.1, 1.4, lit ? '#fff1c4' : '#cfe3e0');
    if (lit) {
      circ(ctx, lampX + 0.25, y + 0.1, 0.82, '#fffbe8');
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      circ(ctx, lampX + 0.25, y + 0.1, 3.6, `rgba(255,222,150,${(0.2 * glow).toFixed(3)})`);
      ctx.restore();
    } else {
      circ(ctx, lampX, y - 0.15, 0.45, 'rgba(255,255,255,0.7)');
    }
  }
  const tailX = -hw - 5.0, tailY = hh - 4.8;
  for (const sy of [-1, 1]) {
    const y = sy * tailY;
    const heat = moving ? Math.min(1, 0.45 + glow * 0.55) : glow * 0.35;
    circ(ctx, tailX, y, 1.05, `rgba(255,132,86,${(0.55 + 0.45 * heat).toFixed(3)})`);
    circ(ctx, tailX - 0.25, y - 0.25, 0.35, 'rgba(255,230,190,0.7)');
    if (heat > 0.1) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      circ(ctx, tailX, y, 3.2, `rgba(255,110,70,${(0.16 * heat).toFixed(3)})`);
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------- combined open-shell fast path
/** Parked cutaway shell in one cached layer: underbody + wheels + deck + walls + trim
 *  metalwork. Returns false when the wheels are rolling (caller should use the separate
 *  dynamic path so the tread phase still animates). Lamps are painted separately after
 *  the Y-sorted parts by drawShellLamps. */
export function drawOpenShell(ctx: C, g: Game, t: number, speed: number): boolean {
  if (speed > 0.1) return false;
  const hw = g.hw, hh = g.hh;
  const x0 = -hw - 9, y0 = -hh - 8.5, w = hw * 2 + 18, h = hh * 2 + 17;
  const rec = layerSprite(`open:${g.frame}:${g.loco}:${g.gridW}x${g.gridH}`, x0, y0, w, h, (c) => {
    paintUnderbody(c, g);
    drawLoco(c, g.loco, hw, hh, t, 0);
    drawFrame(c, g.frame, g.gridW, g.gridH, 9);
    drawShellBase(c, g, 0, 0);
    paintTrimStatic(c, g);
  });
  if (!rec) return false;
  stampLayer(ctx, rec);
  return true;
}

/** Lamp lenses/glows for the cached open-shell path (drawn after the Y-sorted parts). */
export function drawShellLamps(ctx: C, g: Game, t: number): void {
  paintTrimLamps(ctx, g);
  void t;
}

// ---------------------------------------------------------------- public painter
/** Closed roof: body, skylight/planter/luggage/gables/chimneys/smoke/hints, roof-edge
 *  openings, then exterior trim. `opacity` is the roof fade (0 = open/cutaway). */
export function drawShell(ctx: C, g: Game, t: number, opacity: number): void {
  if (opacity > 0.02) {
    ctx.save();
    ctx.globalAlpha = opacity;
    drawRoofBody(ctx, g);
    drawRoofDetails(ctx, g, t);
    drawRoofOpenings(ctx, g, t);
    ctx.restore();
  }
  drawExteriorTrim(ctx, g, t);
}

/** Per-frame shell anchors for the world's post-lighting glow/smoke pass. */
export function shellFxAnchors(g: Game): { glow: number; roof: RoofAnchors; box: Box } {
  return { glow: glowOf(g), roof: roofAnchors(g), box: roofBox(g) };
}
