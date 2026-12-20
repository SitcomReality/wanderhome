// Chassis floor: a single continuous material across the whole deck with subtle
// cell-boundary seams, plus the glass-dome overlay. Drawn once per frame — no
// per-cell canvases or gradients.
import { FRAME } from '../../../content/index';
import { C, TAU } from '../primitives';
import { layerSprite, stampLayer } from './layerCache';

/** Cached chassis deck: the rounded rim, recessed floor and material pattern are static
 *  for a given frame/grid; only the geometry is cached, not the per-frame parts on top. */
export function drawFrame(ctx: C, frameId: string, gw: number, gh: number, cs: number) {
  const pad = cs * 0.26;
  const hw = (gw * cs) / 2, hh = (gh * cs) / 2;
  const x0 = -hw - pad, y0 = -hh - pad, w = (hw + pad) * 2, h = (hh + pad) * 2;
  const rec = layerSprite(`frame:${frameId}:${gw}x${gh}:${cs}`, x0, y0, w, h, (c) => paintFrame(c, frameId, gw, gh, cs));
  if (rec) stampLayer(ctx, rec); else paintFrame(ctx, frameId, gw, gh, cs);
}

function paintFrame(ctx: C, frameId: string, gw: number, gh: number, cs: number) {
  const f = FRAME[frameId] ?? FRAME.f_timber;
  const hw = (gw * cs) / 2, hh = (gh * cs) / 2;
  const pad = cs * 0.26;
  const R = cs * 0.48;

  // Rounded exterior chassis band: a real foundation under the cutaway walls, with
  // corner brackets and a lit top edge so the house reads as an object on wheels.
  ctx.fillStyle = f.rim;
  ctx.beginPath(); ctx.roundRect(-hw - pad, -hh - pad, hw * 2 + pad * 2, hh * 2 + pad * 2, R); ctx.fill();
  // Bevel: light catches the top/left edge, the bottom/right sits in shade.
  ctx.fillStyle = 'rgba(255,238,210,0.22)';
  ctx.fillRect(-hw - pad + R * 0.6, -hh - pad + 0.25, hw * 2 + pad * 2 - R * 1.2, 0.85);
  ctx.fillRect(-hw - pad + 0.25, -hh - pad + R * 0.6, 0.85, hh * 2 + pad * 2 - R * 1.2);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fillRect(-hw - pad + R * 0.6, hh + pad - 1.1, hw * 2 + pad * 2 - R * 1.2, 0.85);
  ctx.fillRect(hw + pad - 1.1, -hh - pad + R * 0.6, 0.85, hh * 2 + pad * 2 - R * 1.2);
  // Iron corner brackets + brass bolts.
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as [number, number][]) {
    const bx = sx * (hw + pad - 2.9), by = sy * (hh + pad - 2.9);
    ctx.fillStyle = 'rgba(30,22,16,0.75)';
    ctx.beginPath(); ctx.roundRect(bx, by, 2.9, 2.9, 0.8); ctx.fill();
    ctx.fillStyle = 'rgba(255,238,210,0.16)';
    ctx.fillRect(bx + 0.4, by + 0.4, 2.1, 0.55);
    ctx.fillStyle = '#d9a05e';
    ctx.beginPath(); ctx.arc(bx + 1.45, by + 1.45, 0.55, 0, TAU); ctx.fill();
  }

  // Continuous base material across the entire deck, slightly inset to read as a floor
  // sitting down inside the chassis band.
  ctx.fillStyle = shade(f.rim, -0.2);
  ctx.beginPath(); ctx.roundRect(-hw - 0.35, -hh - 0.35, gw * cs + 0.7, gh * cs + 0.7, cs * 0.3); ctx.fill();
  ctx.fillStyle = f.floor;
  ctx.beginPath(); ctx.roundRect(-hw, -hh, gw * cs, gh * cs, cs * 0.2); ctx.fill();
  // Recessed-floor bevel: shadow under the walls at the top/left, soft bounce at the bottom/right.
  ctx.save();
  ctx.beginPath(); ctx.roundRect(-hw, -hh, gw * cs, gh * cs, cs * 0.2); ctx.clip();
  ctx.fillStyle = 'rgba(30,20,12,0.16)';
  ctx.fillRect(-hw, -hh, gw * cs, cs * 0.34);
  ctx.fillRect(-hw, -hh, cs * 0.34, gh * cs);
  ctx.fillStyle = 'rgba(255,244,218,0.13)';
  ctx.fillRect(-hw, hh - cs * 0.3, gw * cs, cs * 0.3);
  ctx.fillRect(hw - cs * 0.3, -hh, cs * 0.3, gh * cs);
  ctx.restore();

  // Subtle cell-boundary seams: hairline darker lines on the grid.
  ctx.save();
  ctx.beginPath(); ctx.roundRect(-hw, -hh, gw * cs, gh * cs, cs * 0.2); ctx.clip();
  ctx.strokeStyle = shade(f.floor, -0.25);
  ctx.lineWidth = cs * 0.04;
  ctx.beginPath();
  for (let x = 1; x < gw; x++) { const nx = -hw + x * cs; ctx.moveTo(nx, -hh); ctx.lineTo(nx, hh); }
  for (let y = 1; y < gh; y++) { const ny = -hh + y * cs; ctx.moveTo(-hw, ny); ctx.lineTo(hw, ny); }
  ctx.stroke();

  // Material detail (subtle, low-frequency).
  const detail = shade(f.floor, -0.15);
  if (f.pattern === 'planks') {
    // Long planks running front-to-back, with a darker seam between boards.
    ctx.fillStyle = detail;
    for (let k = 1; k < gh; k++) { const ny = -hh + k * cs; ctx.fillRect(-hw, ny - cs * 0.02, gw * cs, cs * 0.05); }
  } else if (f.pattern === 'weave') {
    ctx.fillStyle = shade(f.floor, -0.3);
    for (let k = 0; k < gw * gh; k++) {
      const x = k % gw, y = Math.floor(k / gw);
      const nx = -hw + x * cs, ny = -hh + y * cs;
      ctx.fillRect(nx + (k % 2) * cs * 0.5, ny, cs * 0.07, cs * 0.5);
      ctx.fillRect(nx, ny + (k % 2) * cs * 0.5, cs * 0.5, cs * 0.07);
    }
  } else if (f.pattern === 'rivets') {
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    const r = cs * 0.05;
    const step = cs * 0.5;
    for (let y = -hh + cs * 0.28; y < hh; y += step) for (let x = -hw + cs * 0.28; x < hw; x += step) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    }
  } else if (f.pattern === 'bone') {
    ctx.fillStyle = 'rgba(120,100,70,0.25)';
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      if ((x + y) % 3 !== 0) continue;
      const nx = -hw + x * cs + cs * 0.15, ny = -hh + y * cs + cs * 0.5;
      ctx.beginPath(); ctx.arc(nx, ny, cs * 0.07, 0, TAU); ctx.arc(nx + cs * 0.6, ny, cs * 0.07, 0, TAU); ctx.fill();
    }
  } else if (f.pattern === 'leaf') {
    ctx.fillStyle = 'rgba(150,200,90,0.28)';
    for (let k = 0; k < gw * gh; k++) {
      const x = -hw + (k % gw) * cs + cs * 0.5, y = -hh + (Math.floor(k / gw) * cs + cs * 0.5);
      ctx.beginPath(); ctx.ellipse(x, y, cs * 0.28, cs * 0.13, ((k % gw) + Math.floor(k / gw)) * 1.2 + 0.4, 0, TAU); ctx.fill();
    }
  } else if (f.pattern === 'glass') {
    ctx.fillStyle = 'rgba(220,245,255,0.10)';
    ctx.beginPath(); ctx.roundRect(-hw, -hh, gw * cs, hh * 2, cs * 0.5); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = cs * 0.05; ctx.stroke();
  }
  ctx.restore();
}

/** Darken a hex colour by a fraction (-1..1). */
function shade(hex: string, frac: number): string {
  const m = hex.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (!m) return hex;
  const t = (v: string) => Math.round(Math.min(255, Math.max(0, parseInt(v, 16) * (1 + frac))));
  return `#${t(m[1]).toString(16).padStart(2, '0')}${t(m[2]).toString(16).padStart(2, '0')}${t(m[3]).toString(16).padStart(2, '0')}`;
}

/** Low, roof-off walls for the workshop cutaway. Drawn over the frame rim so the same
 *  house reads as a room with walls rather than a flat grid. */
export function drawCutawayWalls(ctx: C, gw: number, gh: number, cs: number) {
  const hw = (gw * cs) / 2, hh = (gh * cs) / 2;
  const pad = cs * 0.17;
  const t = Math.max(1.2, cs * 0.22);
  ctx.save();
  // interior shadow at the wall foot
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(-hw - pad + t, -hh - pad + t, hw * 2 + pad * 2 - t * 2, t * 0.7);
  ctx.fillRect(-hw - pad + t, hh + pad - t * 1.7, hw * 2 + pad * 2 - t * 2, t * 0.7);
  // low timber walls
  ctx.fillStyle = '#4a3324';
  ctx.fillRect(-hw - pad, -hh - pad, hw * 2 + pad * 2, t);
  ctx.fillRect(-hw - pad, hh + pad - t, hw * 2 + pad * 2, t);
  ctx.fillRect(-hw - pad, -hh - pad, t, hh * 2 + pad * 2);
  ctx.fillRect(hw + pad - t, -hh - pad, t, hh * 2 + pad * 2);
  // highlight + corner posts
  ctx.fillStyle = 'rgba(255,236,200,0.18)';
  ctx.fillRect(-hw - pad, -hh - pad, hw * 2 + pad * 2, t * 0.35);
  ctx.fillStyle = '#33241a';
  for (const [x, y] of [[-hw - pad, -hh - pad], [hw + pad - t, -hh - pad], [-hw - pad, hh + pad - t], [hw + pad - t, hh + pad - t]] as [number, number][]) ctx.fillRect(x, y, t, t);
  // a couple of rafters, cut short, to suggest the lifted roof
  ctx.strokeStyle = 'rgba(60,42,30,0.5)'; ctx.lineWidth = t * 0.35;
  for (let i = 1; i < gw; i++) { const x = -hw + i * cs; ctx.beginPath(); ctx.moveTo(x, -hh - pad); ctx.lineTo(x, -hh - pad - t * 0.5); ctx.stroke(); }
  ctx.restore();
}

export function drawFrameOverlay(ctx: C, frameId: string, gw: number, gh: number, cs: number) {
  if ((FRAME[frameId] ?? FRAME.f_timber).pattern !== 'glass') return;
  const hw = (gw * cs) / 2, hh = (gh * cs) / 2;
  ctx.fillStyle = 'rgba(190,235,250,0.12)'; ctx.beginPath(); ctx.roundRect(-hw, -hh, hw * 2, hh * 2, cs * 0.5); ctx.fill();
  ctx.strokeStyle = 'rgba(220,245,255,0.5)'; ctx.lineWidth = cs * 0.06; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.ellipse(-hw * 0.4, -hh * 0.5, hw * 0.35, hh * 0.18, -0.3, 0, TAU); ctx.fill();
}
