// M6 dressing props: tiny stat-free decorations scattered over the deck, one per
// quarter-cell. Pure drawing — no state, no allocations: everything derives from
// (id, t, color), like the rest of the vehicle art.
// Local space: origin at the quarter-cell point the renderer translates to, y up is
// negative; each prop spans roughly 1.8–2.6 units so four share a 9-unit cell
// without crowding. Shadows are soft ground-contact ellipses only, never casts.
import { C, TAU, circ, line, ring, rr } from '../primitives';

/** Soft ground-contact ellipse under a prop (much fainter than a body shadow). */
const soft = (ctx: C, rx: number) => {
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  ctx.beginPath(); ctx.ellipse(0, 0.6, rx, rx * 0.36, 0, 0, TAU); ctx.fill();
};

/** Ceramic mug with a side handle, a painted band and a pulsing steam wisp. */
const mug = (ctx: C, t: number) => {
  soft(ctx, 0.85);
  ctx.strokeStyle = '#d9c9b2'; ctx.lineWidth = 0.24; // handle tucks behind the body
  ctx.beginPath(); ctx.arc(0.72, -0.5, 0.45, -1.2, 1.2); ctx.stroke();
  rr(ctx, -0.8, -1.15, 1.6, 1.65, 0.35, '#f2ead9');
  ctx.fillStyle = '#dccbb0';
  ctx.beginPath(); ctx.ellipse(0, -1.15, 0.8, 0.26, 0, 0, TAU); ctx.fill();
  rr(ctx, -0.8, -0.35, 1.6, 0.32, 0.16, '#e85d75'); // painted band
  line(ctx, -0.56, -0.9, -0.56, 0.2, 'rgba(255,255,255,0.5)', 0.13); // glaze highlight
  for (let i = 0; i < 2; i++) {
    const p = (t * 0.45 + i * 0.5) % 1; // 0..1 rise cycle, phase-shifted per wisp
    const x = (i === 0 ? -0.2 : 0.22) + Math.sin(t * 2.2 + i * 2.6) * 0.13;
    circ(ctx, x, -1.5 - p * 1.15, 0.13 + p * 0.15, `rgba(255,255,255,${0.45 * (1 - p)})`);
  }
};

/** Stack of three books, staggered, with cream page edges and a hanging bookmark. */
const books = (ctx: C, color: string) => {
  soft(ctx, 1.05);
  rr(ctx, -1.15, -0.02, 2.3, 0.52, 0.14, '#c0392b');
  rr(ctx, -0.95, -0.48, 2.0, 0.46, 0.14, '#2980b9');
  rr(ctx, -0.85, -0.94, 1.7, 0.46, 0.14, color);
  rr(ctx, 0.95, 0.06, 0.24, 0.36, 0.05, '#f2ead9'); // page edges peek past the covers
  rr(ctx, 0.82, -0.4, 0.22, 0.34, 0.05, '#f2ead9');
  rr(ctx, -0.78, -0.86, 0.22, 0.34, 0.05, '#f2ead9');
  line(ctx, 0.55, -0.94, 0.7, -0.2, '#e85d75', 0.14); // bookmark ribbon
};

/** Tea light in a little metal cup: warm halo + wax + flame that softly flickers. */
const lamp = (ctx: C, t: number) => {
  const f = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(t * 7.3) * Math.sin(t * 2.9)); // 0.72..1
  soft(ctx, 0.9);
  circ(ctx, 0, -0.5, 1.3, `rgba(255,196,92,${0.14 * f})`);  // halo, plain rgba circles
  circ(ctx, 0, -0.5, 0.9, `rgba(255,196,92,${0.18 * f})`);  // (no per-call gradients)
  rr(ctx, -0.75, -0.75, 1.5, 1.25, 0.4, '#6a5a48');
  line(ctx, -0.68, -0.6, 0.68, -0.6, 'rgba(255,255,255,0.22)', 0.12); // rim glint
  circ(ctx, 0, -0.55, 0.55, '#f6e3bd'); // wax
  ring(ctx, 0, -1.18, 0.2, '#6a5a48', 0.14); // hanging loop, lantern-style
  ctx.fillStyle = '#ffb14e';
  ctx.beginPath(); ctx.ellipse(0, -0.6 + (1 - f) * 0.05, 0.24, 0.4 * f + 0.18, 0, 0, TAU); ctx.fill();
  circ(ctx, 0, -0.64, 0.13, '#fff6d8'); // flame core
};

/** Copper pot: domed lid with knob, two side handles, a polished highlight. */
const pot = (ctx: C) => {
  soft(ctx, 1.1);
  ctx.strokeStyle = '#8a4f2a'; ctx.lineWidth = 0.22; // handles tuck behind the body
  ctx.beginPath(); ctx.arc(-0.92, -0.35, 0.3, Math.PI * 0.55, Math.PI * 1.45); ctx.stroke();
  ctx.beginPath(); ctx.arc(0.92, -0.35, 0.3, -Math.PI * 0.45, Math.PI * 0.45); ctx.stroke();
  rr(ctx, -1.0, -1.05, 2.0, 1.55, 0.4, '#b5713c');
  rr(ctx, -0.95, -0.05, 1.9, 0.5, 0.25, 'rgba(60,30,10,0.25)'); // shaded base
  ctx.fillStyle = '#c98348';
  ctx.beginPath(); ctx.ellipse(0, -1.05, 1.0, 0.3, 0, 0, TAU); ctx.fill(); // lid
  circ(ctx, 0, -1.38, 0.24, '#8a4f2a'); // knob
  circ(ctx, -0.07, -1.45, 0.08, 'rgba(255,255,255,0.5)');
  line(ctx, -0.55, -0.8, -0.38, -0.15, 'rgba(255,230,190,0.5)', 0.16); // polish
};

/** Clay pot of herbs: leaves sway gently; one bloom wears the passed colour. */
const plant = (ctx: C, t: number, color: string) => {
  const sway = Math.sin(t * 1.3) * 0.07;
  soft(ctx, 0.9);
  ctx.fillStyle = '#b96a3c';
  ctx.beginPath(); // tapered pot body
  ctx.moveTo(-0.68, -0.42); ctx.lineTo(0.68, -0.42); ctx.lineTo(0.5, 0.5); ctx.lineTo(-0.5, 0.5);
  ctx.closePath(); ctx.fill();
  rr(ctx, -0.76, -0.6, 1.52, 0.26, 0.1, '#c97a48'); // rim band
  ctx.fillStyle = '#4a3020';
  ctx.beginPath(); ctx.ellipse(0, -0.44, 0.56, 0.14, 0, 0, TAU); ctx.fill(); // soil
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + (i - 1.5) * 0.5 + sway;
    const lx = Math.cos(a) * 0.85, ly = -0.5 + Math.sin(a) * 1.05;
    line(ctx, 0, -0.45, lx, ly, '#4a7a3a', 0.1);
    ctx.fillStyle = i % 2 ? '#7fc97a' : '#5fae5f';
    ctx.beginPath(); ctx.ellipse(lx, ly, 0.6, 0.27, a, 0, TAU); ctx.fill();
  }
  circ(ctx, sway * 1.1, -1.55, 0.22, color); // one bloom in the wanderer's colour
  circ(ctx, sway * 1.1, -1.55, 0.09, 'rgba(255,255,255,0.65)');
};

/** Ceramic fruit bowl: dark interior, three round fruits, a rolled front rim. */
const bowl = (ctx: C) => {
  soft(ctx, 1.05);
  ctx.fillStyle = '#3f6a8a';
  ctx.beginPath(); ctx.ellipse(0, -0.68, 1.0, 0.3, 0, 0, TAU); ctx.fill(); // inside
  circ(ctx, -0.42, -0.88, 0.36, '#e05a3a');
  circ(ctx, 0.42, -0.84, 0.34, '#f2b23a');
  circ(ctx, 0, -1.02, 0.33, '#7fb069');
  circ(ctx, -0.5, -0.98, 0.08, 'rgba(255,255,255,0.45)'); // fruit glints
  circ(ctx, 0.32, -0.96, 0.07, 'rgba(255,255,255,0.45)');
  circ(ctx, -0.32, -1.28, 0.09, '#4a7a3a'); // a little stem leaf
  ctx.fillStyle = '#6a9ab8';
  ctx.beginPath(); // front wall covers the fruit bottoms
  ctx.moveTo(-1.0, -0.68); ctx.lineTo(1.0, -0.68);
  ctx.quadraticCurveTo(0.95, 0.45, 0, 0.45);
  ctx.quadraticCurveTo(-0.95, 0.45, -1.0, -0.68);
  ctx.fill();
  ctx.strokeStyle = '#4a7a98'; ctx.lineWidth = 0.12;
  ctx.beginPath(); ctx.ellipse(0, -0.68, 1.0, 0.3, 0, 0, Math.PI); ctx.stroke(); // rolled rim
  rr(ctx, -0.3, 0.42, 0.6, 0.12, 0.06, '#4a7a98'); // foot
  line(ctx, -0.6, -0.35, -0.42, 0.15, 'rgba(255,255,255,0.3)', 0.13); // glaze highlight
};

/** Unknown id: a generic cozy trinket — a small painted rounded box. */
const trinket = (ctx: C, color: string) => {
  soft(ctx, 0.8);
  rr(ctx, -0.9, -0.95, 1.8, 1.45, 0.35, color);
  line(ctx, -0.75, -0.55, 0.75, -0.55, 'rgba(255,255,255,0.3)', 0.1); // lid seam
  circ(ctx, 0, -0.2, 0.22, 'rgba(255,255,255,0.55)'); // painted dot
  line(ctx, -0.6, -0.78, 0.5, -0.78, 'rgba(255,255,255,0.25)', 0.1); // top glint
};

/**
 * Draw one deck dressing prop centred on its quarter-cell origin.
 * t drives the gentle life (steam, flame flicker, leaf sway); color is the
 * wanderer's accent colour, used for one detail per prop.
 */
export function drawDressing(ctx: C, id: string, t: number, color = '#5fae5f'): void {
  ctx.save();
  switch (id) {
    case 'mug': mug(ctx, t); break;
    case 'books': books(ctx, color); break;
    case 'lamp': lamp(ctx, t); break;
    case 'pot': pot(ctx); break;
    case 'plant': plant(ctx, t, color); break;
    case 'bowl': bowl(ctx); break;
    default: trinket(ctx, color); break;
  }
  ctx.restore();
}
