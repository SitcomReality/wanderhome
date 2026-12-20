// The owned cat aboard the vehicle: seven cozy poses, a jump shadow that stays on the
// floor, and a speech/alert bubble. Pure drawing — no state, no allocations: everything
// derives from (cat, t, color).
// Local space: origin at the floor under the cat, y up is negative; body ~5 units long,
// a touch smaller than the driver (~7 units tall at scale 0.72).
import { C, TAU, circ, line } from '../primitives';

export interface CatView {
  x: number; y: number;      // vehicle-local floor position (origin = vehicle centre)
  z: number;                 // elevation above floor while jumping (0 otherwise)
  facing: number;            // radians, 0 = +x
  mode: 'walk' | 'jump' | 'loaf' | 'groom' | 'sleep' | 'pounce' | 'idle';
  bubble: string;            // '' or a short emoji/text
  bubbleT: number;           // seconds left to show bubble
  alertT: number;            // seconds left for '!'
  onPerch: boolean;
}

const DARK = '#33241f';
const PINK = '#e59aa8';
const BELLY = 'rgba(255,255,255,0.22)'; // light patch that works over any owned colour
const WHISKER = 'rgba(51,36,31,0.5)';

// ---- shared pieces ----

/** Head + ears + eye + nose + whiskers, facing +x. eye: 0 closed, 1 open, 2 wide. */
function head(ctx: C, hx: number, hy: number, r: number, col: string, eye: 0 | 1 | 2, flat = 0) {
  circ(ctx, hx, hy, r, col);
  const back = flat * r * 0.5, squash = 1 - flat * 0.45; // flat pins the ears back for speed
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(hx - r * 0.8, hy - r * 0.45);
  ctx.lineTo(hx - r * 0.5 - back, hy - r * 1.5 * squash);
  ctx.lineTo(hx + r * 0.05, hy - r * 0.8);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(hx + r * 0.3, hy - r * 0.75);
  ctx.lineTo(hx + r * 0.75 - back, hy - r * 1.55 * squash);
  ctx.lineTo(hx + r * 0.95, hy - r * 0.4);
  ctx.closePath(); ctx.fill();
  if (flat < 0.4) { // inner ears, only while the fronts still face the viewer
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.moveTo(hx - r * 0.6, hy - r * 0.55);
    ctx.lineTo(hx - r * 0.48 - back * 0.6, hy - r * 1.1 * squash);
    ctx.lineTo(hx - r * 0.12, hy - r * 0.75);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(hx + r * 0.42, hy - r * 0.68);
    ctx.lineTo(hx + r * 0.66 - back * 0.6, hy - r * 1.15 * squash);
    ctx.lineTo(hx + r * 0.78, hy - r * 0.5);
    ctx.closePath(); ctx.fill();
  }
  if (eye === 0) line(ctx, hx + r * 0.12, hy - r * 0.1, hx + r * 0.55, hy - r * 0.02, DARK, 0.3);
  else circ(ctx, hx + r * 0.38, hy - r * 0.12, eye === 2 ? 0.34 : 0.27, DARK);
  circ(ctx, hx + r * 0.82, hy + r * 0.16, 0.17, PINK); // nose
  line(ctx, hx + r * 0.55, hy + r * 0.3, hx + r * 1.5, hy + r * 0.1, WHISKER, 0.22);
  line(ctx, hx + r * 0.55, hy + r * 0.45, hx + r * 1.45, hy + r * 0.58, WHISKER, 0.22);
}

/** Tail: one stroked quadratic from base via control to tip. */
function tail(ctx: C, x0: number, y0: number, cx: number, cy: number, tx: number, ty: number, col: string) {
  ctx.strokeStyle = col; ctx.lineWidth = 0.8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx, cy, tx, ty); ctx.stroke();
}

/** Small round bubble with light text — same look as the driver's vignette. */
function bubble(ctx: C, x: number, y: number, s: string, a: number, r: number) {
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(20,16,24,0.55)';
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff3d6';
  ctx.font = '4px ui-rounded, system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y + 0.2);
  ctx.restore();
}

export function drawCat(ctx: C, cat: CatView, t: number, color: string): void {
  const m = cat.mode;
  // Ground shadow: pinned to (x, y) even mid-jump, shrinking and fading with height.
  const zf = 1 - Math.min(0.5, cat.z * 0.12);
  ctx.fillStyle = `rgba(0,0,0,${(0.2 * (0.4 + 0.6 * zf)).toFixed(3)})`;
  ctx.beginPath(); ctx.ellipse(cat.x, cat.y + 0.45, 2.9 * zf, 1.15 * zf, 0, 0, TAU); ctx.fill();

  const breathe = Math.sin(t * 2.1);
  const blink = (t % 4.3) > 4.15;
  const flip = Math.cos(cat.facing) < 0 ? -1 : 1;

  ctx.save();
  ctx.translate(cat.x, cat.y - cat.z); // the body arcs above the shadow with z
  ctx.scale(flip, 1 + Math.sin(cat.facing) * 0.05); // face the travel side; vertical travel foreshortens
  ctx.rotate(Math.sin(cat.facing) * 0.05); // slight lean into vertical moves

  switch (m) {
    case 'walk': {
      const step = Math.sin(t * 11);
      const bob = Math.abs(Math.cos(t * 11)) * 0.22;
      const by = -1.7 - bob;
      const liftA = Math.max(0, step) * 0.5, liftB = Math.max(0, -step) * 0.5;
      line(ctx, -1.3, by + 0.8, -1.3 - step * 0.2, -liftA, color, 0.75);
      line(ctx, 0.7, by + 0.85, 0.7, -liftB, color, 0.75);
      line(ctx, 1.5, by + 0.7, 1.5 + step * 0.2, -liftB, color, 0.75);
      line(ctx, -0.4, by + 0.9, -0.4, -liftA, color, 0.75);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(0, by, 2.35, 1.3, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = BELLY;
      ctx.beginPath(); ctx.ellipse(0.1, by + 0.6, 1.7, 0.55, 0, 0, TAU); ctx.fill();
      head(ctx, 2.0, by - 0.9, 1.12, color, blink ? 0 : 1);
      tail(ctx, -2.1, by - 0.2, -3.3, by - 0.7 + Math.sin(t * 6) * 0.4, -3.8, by - 2.1 + Math.sin(t * 6 + 0.9) * 0.5, color);
      break;
    }
    case 'idle': {
      const e = 1 + breathe * 0.05;
      const sway = Math.sin(t * 0.9) * 0.05;
      line(ctx, -1.35, -1.0, -1.35 + sway, 0, color, 0.75);
      line(ctx, 0.7, -0.95, 0.7, 0, color, 0.75);
      line(ctx, 1.5, -1.05, 1.5 + sway, 0, color, 0.75);
      line(ctx, -0.4, -0.9, -0.4, 0, color, 0.75);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(0, -1.8, 2.3, 1.3 * e, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = BELLY;
      ctx.beginPath(); ctx.ellipse(0.1, -1.2, 1.6, 0.6, 0, 0, TAU); ctx.fill();
      head(ctx, 2.0, -2.7, 1.12, color, blink ? 0 : 1);
      tail(ctx, -2.05, -1.5, -3.4, -1.0 + Math.sin(t * 1.2) * 0.3, -3.0, -0.1 + Math.sin(t * 1.2 + 0.7) * 0.25, color);
      break;
    }
    case 'jump': {
      const rise = Math.min(1, cat.z * 0.7); // 0 leaving/landing, 1 at the top of the arc
      const reach = 1 - rise; // paws reach for the floor near landing, tuck under mid-air
      line(ctx, 1.35, -1.5, 2.1, -0.25 - reach * 0.35, color, 0.8);
      line(ctx, 0.6, -1.6, 1.2, -0.55 - reach * 0.4, color, 0.8);
      line(ctx, -1.2, -1.6, -1.95, -0.75, color, 0.8); // rear legs trail behind
      line(ctx, -0.5, -1.7, -1.15, -0.95, color, 0.8);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(0, -1.8, 2.65, 1.1, -0.12, 0, TAU); ctx.fill(); // stretched, nose up
      ctx.fillStyle = BELLY;
      ctx.beginPath(); ctx.ellipse(0.3, -1.35, 1.8, 0.5, -0.1, 0, TAU); ctx.fill();
      head(ctx, 2.45, -2.6, 1.1, color, 2, 0.7); // wide-eyed, ears pinned
      tail(ctx, -2.35, -2.1, -3.5, -2.7, -4.0 + Math.sin(t * 13) * 0.2, -3.5 + Math.sin(t * 13 + 1) * 0.25, color);
      break;
    }
    case 'loaf': {
      const e = 1 + breathe * 0.04;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(0, -1.3, 2.5, 1.25 * e, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = BELLY;
      ctx.beginPath(); ctx.ellipse(0, -0.85, 1.9, 0.45, 0, 0, TAU); ctx.fill();
      head(ctx, 1.6, -1.9, 1.08, color, 0); // content, eyes shut
      tail(ctx, -2.2, -1.2, -2.55, -0.05, 1.4, -0.2, color); // curled around the front of the bun
      if (cat.onPerch) { // kneading cue: two paws pressing alternately into the perch
        const k = t * 3.2;
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.beginPath(); ctx.arc(1.95, -0.6 + Math.max(0, Math.sin(k)) * 0.25, 0.3, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(1.35, -0.65 + Math.max(0, Math.sin(k + Math.PI)) * 0.25, 0.3, 0, TAU); ctx.fill();
      }
      break;
    }
    case 'groom': {
      const lick = Math.sin(t * 7);
      line(ctx, -1.3, -1.1, -1.3, 0, color, 0.75); // folded legs
      line(ctx, 0.5, -1.0, 0.5, 0, color, 0.75);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(-0.3, -1.5, 2.25, 1.25, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = BELLY;
      ctx.beginPath(); ctx.ellipse(0, -1.0, 1.6, 0.5, 0, 0, TAU); ctx.fill();
      line(ctx, 0.85, -2.1, 2.0, -1.9 + lick * 0.28, color, 0.85); // raised foreleg, paw at the chin
      ctx.save(); // head tilted down toward the paw, tongue flicking in rhythm
      ctx.translate(1.8, -2.45);
      ctx.rotate(0.24 + lick * 0.05);
      head(ctx, 0, 0, 1.08, color, 0);
      if (lick > 0.2) line(ctx, 0.75, 0.45, 1.1, 0.55, PINK, 0.4);
      ctx.restore();
      tail(ctx, -2.3, -1.0, -2.8, -0.2, -1.9, -0.1, color);
      break;
    }
    case 'sleep': {
      const e = 1 + breathe * 0.06;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(0, -1.45, 2.1, 1.45 * e, 0, 0, TAU); ctx.fill();
      head(ctx, 1.15, -1.75, 0.95, color, 0); // tucked in, eyes shut
      if (!cat.onPerch) tail(ctx, -1.8, -1.0, -0.3, 0, 1.5, -0.8, color); // wrapped around the curl
      else tail(ctx, 1.5, -0.9, 1.9, 0.3, 1.75 + Math.sin(t * 1.6) * 0.25, 1.5, color); // dangling off the perch
      break;
    }
    case 'pounce': {
      const wig = Math.sin(t * 14);
      line(ctx, -1.35, -1.0, -1.35, 0, color, 0.8); // folded crouch legs
      line(ctx, -0.6, -1.0, -0.6, 0, color, 0.8);
      line(ctx, 0.6, -1.0, 0.6, 0, color, 0.8);
      line(ctx, 1.3, -0.9, 1.3, 0, color, 0.8);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(0, -1.15, 2.5, 1.05, 0.14 + wig * 0.02, 0, TAU); ctx.fill(); // rear up, front down
      ctx.fillStyle = BELLY;
      ctx.beginPath(); ctx.ellipse(0.3, -0.8, 1.7, 0.4, 0.12, 0, TAU); ctx.fill();
      head(ctx, 1.9, -1.4, 1.08, color, 2, 0.55); // wide-eyed, ears back, stalking
      tail(ctx, -2.2, -1.8, -2.7, -3.1 + wig * 0.15, -2.35 + wig * 0.3, -4.1, color); // up and wiggling
      break;
    }
  }

  ctx.restore();

  // ---- sleep 'z's — drawn unflipped so they never mirror ----
  if (m === 'sleep') {
    const zx = cat.x + flip * 1.9;
    ctx.save();
    ctx.textAlign = 'center';
    for (let i = 0; i < 2; i++) {
      const p = ((t + i * 1.5) % 3) / 3; // 0..1 rise-and-fade cycle, staggered
      ctx.fillStyle = `rgba(255,255,255,${(0.75 * (1 - p)).toFixed(2)})`;
      ctx.font = `${(2.4 + p * 1.1).toFixed(1)}px ui-rounded, system-ui, sans-serif`;
      ctx.fillText('z', zx + p * 0.9, cat.y - cat.z - 3.4 - p * 2.3);
    }
    ctx.restore();
  }

  // ---- bubble — drawn outside the flip so text is never mirrored ----
  if (cat.alertT > 0) bubble(ctx, cat.x + 4.5, cat.y - cat.z - 7, '!', Math.min(1, cat.alertT * 4), 2.4);
  else if (cat.bubbleT > 0 && cat.bubble) {
    bubble(ctx, cat.x + 4.5, cat.y - cat.z - 7, cat.bubble, Math.min(1, cat.bubbleT * 4), 2.6 + Math.min(1.5, cat.bubble.length * 0.4));
  }
}
