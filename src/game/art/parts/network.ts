// Artwork for machine-network parts (wire, pipe, duct, tank), keyed by part id (or ModuleDef.art).
// Drawn in a 9×9 cell centred on (0,0). Each part splits into a pure static body (safe for the
// sprite cache) and a small animated overlay, the same split the hearth uses.
import { C, TAU, circ, line, ring, rr } from '../primitives';
import type { PartArtFn } from './types';

// ---------------------------------------------------------------- wire
/** Dark insulated conduit with a coiled copper conductor and connector nubs (cacheable body). */
export const wireBody = (ctx: C) => {
  ctx.lineCap = 'round';
  // conduit run W→E with a slight sag
  ctx.strokeStyle = '#38322c'; ctx.lineWidth = 2.3;
  ctx.beginPath(); ctx.moveTo(-4.3, 1.3); ctx.quadraticCurveTo(0, 2.3, 4.3, -1.1); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(-4.1, 0.75); ctx.quadraticCurveTo(0, 1.75, 4.1, -1.65); ctx.stroke();
  // bare copper conductor lying on top, with one slack loop coiled mid-run
  ctx.strokeStyle = '#b87333'; ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-4.3, 0.9);
  ctx.quadraticCurveTo(-2.4, 0.5, -1.2, 0.4);
  ctx.arc(-0.3, -0.3, 1.05, 2.0, 2.0 + TAU * 0.92);
  ctx.quadraticCurveTo(2.6, -0.4, 4.3, -0.75);
  ctx.stroke();
  ctx.strokeStyle = '#e8b46a'; ctx.lineWidth = 0.22; ctx.stroke();
  // staples pinning the conduit to the deck
  ctx.strokeStyle = '#5a636e'; ctx.lineWidth = 0.4;
  ctx.beginPath(); ctx.moveTo(-2.9, 0.1); ctx.lineTo(-2.9, 2.3); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(2.9, -1.5); ctx.lineTo(2.9, 0.9); ctx.stroke();
  // connector nubs at both ends, copper contacts facing the ports
  rr(ctx, -4.65, -0.45, 1.5, 3.5, 0.5, '#4a4f57'); rr(ctx, -4.55, -0.35, 1.3, 3.3, 0.45, '#8a96a6');
  rr(ctx, 3.15, -2.85, 1.5, 3.5, 0.5, '#4a4f57'); rr(ctx, 3.25, -2.75, 1.3, 3.3, 0.45, '#8a96a6');
  circ(ctx, -4.3, 1.3, 0.3, '#b87333'); circ(ctx, 4.3, -1.1, 0.3, '#b87333');
};

/** A spark of power drifting along the conduit (overlay). */
export const wireFlow = (ctx: C, t: number) => {
  const u = (t * 0.35) % 1, ix = 1 - u;
  const x = ix * ix * -4.3 + u * u * 4.3;
  const y = ix * ix * 1.3 + 2 * ix * u * 2.3 + u * u * -1.1;
  circ(ctx, x, y - 0.3, 0.62, 'rgba(255,209,102,0.28)');
  circ(ctx, x, y - 0.3, 0.3, '#ffd166');
};

// ---------------------------------------------------------------- pipe
/** Copper fuel pipe with a flange coupling and a handwheel valve (cacheable body). */
export const pipeBody = (ctx: C) => {
  ctx.lineCap = 'round';
  const run = (dy: number) => { ctx.beginPath(); ctx.moveTo(-4.3, 1.2 + dy); ctx.quadraticCurveTo(0, 1.7 + dy, 4.3, -1.2 + dy); };
  ctx.strokeStyle = '#5a3010'; ctx.lineWidth = 2.4; run(0.15); ctx.stroke();
  ctx.strokeStyle = '#b87333'; ctx.lineWidth = 1.7; run(0); ctx.stroke();
  ctx.strokeStyle = '#e8a86a'; ctx.lineWidth = 0.45; run(-0.45); ctx.stroke();
  // flange coupling at mid-run
  rr(ctx, -1.15, -1.15, 2.3, 4.3, 0.5, '#7c4a1e'); rr(ctx, -0.95, -0.95, 1.9, 3.9, 0.4, '#a0622d');
  for (const [bx, by] of [[-0.55, -0.5], [0.55, -0.5], [-0.55, 2.15], [0.55, 2.15]]) circ(ctx, bx, by, 0.16, '#5a3010');
  // valve stem + handwheel spilling south
  line(ctx, 2.0, 0.15, 2.0, 2.1, '#5a3010', 1.1);
  circ(ctx, 2.0, 2.55, 0.75, '#a0622d'); ring(ctx, 2.0, 2.55, 0.75, '#5a3010', 0.35);
  line(ctx, 1.25, 2.55, 2.75, 2.55, '#5a3010', 0.3); line(ctx, 2.0, 1.8, 2.0, 3.3, '#5a3010', 0.3);
  circ(ctx, 2.0, 2.55, 0.22, '#c9803a');
  // couplings where the pipe meets the cell edges
  rr(ctx, -4.5, 0, 0.8, 2.6, 0.3, '#7c4a1e'); rr(ctx, 3.7, -2.5, 0.8, 2.6, 0.3, '#7c4a1e');
};

/** A bead of crude oil swelling and dropping from the valve (overlay). */
export const pipeDrip = (ctx: C, t: number) => {
  const p = (t * 0.55) % 1;
  const y = 3.45 + p * 0.85;
  circ(ctx, 2.0, y, 0.3 - p * 0.14, '#3b3b46');
  circ(ctx, 1.92, y - 0.08, 0.09, 'rgba(255,255,255,0.3)');
};

// ---------------------------------------------------------------- duct
/** Tin heat duct with spiral seams, a joint band and a slatted vent at the east end (cacheable body). */
export const ductBody = (ctx: C) => {
  rr(ctx, -4.3, -1.8, 8.6, 3.6, 1.0, '#77828c');
  rr(ctx, -4.3, -1.8, 8.6, 2.9, 1.0, '#b8c0c8');
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(-4.3, -1.8, 8.6, 0.55);
  // spiral seams
  ctx.strokeStyle = 'rgba(90,100,110,0.5)'; ctx.lineWidth = 0.22;
  for (let i = 0; i < 7; i++) { const x = -3.9 + i * 1.1; ctx.beginPath(); ctx.moveTo(x, -1.55); ctx.lineTo(x + 0.8, 1.0); ctx.stroke(); }
  // joint band
  rr(ctx, -0.45, -2.05, 0.9, 4.1, 0.35, '#8a959f');
  // vent housing with slats at the east end
  rr(ctx, 2.3, -2.2, 2.1, 4.4, 0.5, '#6b757f');
  for (let i = -1; i <= 1; i++) rr(ctx, 2.6, i * 1.15 - 0.16, 1.5, 0.32, 0.14, '#3a434c');
};

/** Warm exhaust breathing out of the vent slats (overlay). */
export const ductGlow = (ctx: C, t: number) => {
  const g = 0.6 + 0.4 * Math.sin(t * 2.2);
  rr(ctx, 2.55, -1.85, 1.6, 3.7, 0.4, `rgba(255,150,70,${0.1 + 0.12 * g})`);
  for (let i = -1; i <= 1; i++) {
    circ(ctx, 4.45, i * 1.15, 0.34, `rgba(255,170,90,${0.3 + 0.18 * g})`);
    circ(ctx, 4.45, i * 1.15, 0.8, `rgba(255,150,70,${0.1 + 0.1 * g})`);
  }
};

// ---------------------------------------------------------------- tank
/** Riveted vertical fuel tank: cylinder wall, riveted bands, lid with hatch, gauge and pipe nub (cacheable body). */
export const tankBody = (ctx: C) => {
  // dark contact shadow grounding the tall body
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(0, 3.2, 3.9, 1.15, 0, 0, TAU); ctx.fill();
  // cylinder wall with a bottom bulge
  ctx.fillStyle = '#4e5a66';
  ctx.beginPath();
  ctx.moveTo(-3.4, -1.3); ctx.lineTo(-3.4, 2.3);
  ctx.ellipse(0, 2.3, 3.4, 1.45, 0, Math.PI, 0, true);
  ctx.lineTo(3.4, -1.3);
  ctx.closePath(); ctx.fill();
  // wall shading
  ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(-3.4, -1.3, 1.0, 4.3);
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(2.5, -1.3, 0.9, 4.3);
  // riveted bands
  ctx.fillStyle = '#3f4a55'; ctx.fillRect(-3.4, 0.2, 6.8, 0.5); ctx.fillRect(-3.4, 1.7, 6.8, 0.5);
  for (let i = 0; i < 7; i++) {
    circ(ctx, -3.0 + i, 0.45, 0.14, 'rgba(230,240,248,0.55)');
    circ(ctx, -3.0 + i, 1.95, 0.14, 'rgba(230,240,248,0.4)');
  }
  // lid
  ctx.fillStyle = '#7a8a9a';
  ctx.beginPath(); ctx.ellipse(0, -1.3, 3.4, 1.55, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3f4a55'; ctx.lineWidth = 0.4;
  ctx.beginPath(); ctx.ellipse(0, -1.3, 3.4, 1.55, 0, 0, TAU); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.beginPath(); ctx.ellipse(-0.9, -1.75, 1.7, 0.6, 0, 0, TAU); ctx.fill();
  // hatch
  ctx.fillStyle = '#5f6e7c';
  ctx.beginPath(); ctx.ellipse(0.3, -1.15, 1.5, 0.7, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#3f4a55'; ctx.lineWidth = 0.3;
  ctx.beginPath(); ctx.ellipse(0.3, -1.15, 1.5, 0.7, 0, 0, TAU); ctx.stroke();
  line(ctx, -0.3, -1.15, 0.9, -1.15, '#324049', 0.35);
  // brass gauge (needle sways via the overlay)
  circ(ctx, -2.1, -0.95, 0.55, '#d4a84b'); ring(ctx, -2.1, -0.95, 0.55, '#6b4a1a', 0.25);
  circ(ctx, -2.27, -1.12, 0.14, 'rgba(255,255,255,0.5)');
  // copper pipe nub off the east shoulder
  line(ctx, 2.5, -1.95, 4.25, -1.95, '#8a5a2a', 1.2);
  line(ctx, 2.5, -1.95, 4.25, -1.95, '#b87333', 0.7);
  circ(ctx, 4.1, -1.95, 0.4, '#6b4520');
};

/** Gauge needle sway + a bead of oil welling at the nub mouth (overlay). */
export const tankDrip = (ctx: C, t: number) => {
  const na = -0.5 + Math.sin(t * 1.3) * 0.5;
  line(ctx, -2.1, -0.95, -2.1 + Math.cos(na) * 0.38, -0.95 + Math.sin(na) * 0.38, '#2b2320', 0.18);
  const d = (t * 0.5) % 1;
  circ(ctx, 4.3, -1.75 + d * 0.7, 0.2 + d * 0.12, '#3b3b46');
  circ(ctx, 4.24, -1.82 + d * 0.7, 0.07, 'rgba(255,255,255,0.35)');
};

export const NETWORK_ART: Record<string, PartArtFn> = {
  wire: (ctx, t) => { wireBody(ctx); wireFlow(ctx, t); },
  pipe: (ctx, t) => { pipeBody(ctx); pipeDrip(ctx, t); },
  duct: (ctx, t) => { ductBody(ctx); ductGlow(ctx, t); },
  tank: (ctx, t) => { tankBody(ctx); tankDrip(ctx, t); },
};
