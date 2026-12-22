// Locomotion drawn under the hull (wheels, legs, fins…), keyed by LocoDef.art ?? id.
import { LOCO } from '../../../content';
import { C, TAU } from '../primitives';
import { layerSprite, stampLayer } from './layerCache';

/** Axle x positions (vehicle-local) for the default wheels: two for the 6x4 starter,
 *  three for mid-size homes and four for the long 14x10 envelope. Shared with the
 *  leaf-spring art in shellArt so the struts meet the wheels. */
export function wheelAxles(hw: number): number[] {
  if (hw <= 32) return [-hw + 8.5, hw - 8.5];
  if (hw <= 46) return [-hw + 9, 0, hw - 9];
  return [-hw + 9, -hw / 3, hw / 3, hw - 9];
}

/** Locomotion drawn under the hull, in vehicle-local space. Unknown ids fall back to wheels. */
export function drawLoco(ctx: C, id: string, hw: number, hh: number, t: number, moving: number) {
  const ph = t * moving * 0.6;
  const art = LOCO[id]?.art ?? id;
  switch (art) {
    case 'tracks':
      for (const sy of [-1, 1]) {
        ctx.fillStyle = '#26262c'; ctx.fillRect(-hw - 2, sy * (hh + 2) - 2.6, hw * 2 + 4, 5.2);
        ctx.fillStyle = '#5a5a63';
        const off = (ph * 6) % 3;
        for (let k = -hw - 2; k < hw + 2; k += 3) ctx.fillRect(k + off, sy * (hh + 2) - 2.6, 1, 5.2);
      }
      break;
    case 'fins':
      for (const sy of [-1, 1]) for (const fx of [-hw + 5, hw - 6]) {
        const flap = Math.sin(ph * 2 + fx) * 0.5;
        ctx.save(); ctx.translate(fx, sy * hh); ctx.rotate(sy * (0.3 + flap));
        ctx.fillStyle = '#ff9f68'; ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(3, 0); ctx.lineTo(-1, sy * 7); ctx.fill();
        ctx.restore();
      }
      break;
    case 'pontoons':
      for (const sy of [-1, 1]) {
        const bob = Math.sin(t * 2 + sy) * 0.4;
        ctx.fillStyle = '#5a3a20'; ctx.fillRect(-hw + 2, sy * hh - 0.6, 1.2, sy * 3); ctx.fillRect(hw - 3, sy * hh - 0.6, 1.2, sy * 3);
        ctx.fillStyle = '#d9a35a'; ctx.beginPath(); ctx.roundRect(-hw - 3, sy * (hh + 3.5) - 2.2 + bob, hw * 2 + 6, 4.4, 2.2); ctx.fill();
        ctx.fillStyle = '#b07a3a'; ctx.fillRect(-hw - 1, sy * (hh + 3.5) + bob, hw * 2 + 2, 0.6);
        ctx.fillStyle = '#e74c3c'; ctx.fillRect(hw + 1, sy * (hh + 3.5) - 1.5 + bob, 1.4, 3);
      }
      break;
    case 'camel': {
      const pts = [[-hw + 3, -1], [hw - 3, -1], [-hw + 3, 1], [hw - 3, 1]];
      pts.forEach(([lx, sy], i) => {
        const sw = Math.sin(ph * 2.2 + i * 1.6) * 2.5;
        ctx.strokeStyle = '#c8a070'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(lx, sy * hh); ctx.lineTo(lx + sw * 0.6, sy * (hh + 3)); ctx.lineTo(lx + sw, sy * (hh + 5)); ctx.stroke();
        ctx.fillStyle = '#8a6a4a'; ctx.beginPath(); ctx.ellipse(lx + sw, sy * (hh + 5.5), 2, 1.3, 0, 0, TAU); ctx.fill();
      });
      break;
    }
    case 'sled':
      for (const sy of [-1, 1]) {
        ctx.fillStyle = '#5b3a24'; ctx.fillRect(-hw - 1, sy * (hh + 1.5) - 1, hw * 2 + 2, 2);
        ctx.fillStyle = '#cfd8dc'; ctx.fillRect(-hw - 1, sy * (hh + 1.5) - 0.4, hw * 2 + 4, 0.8);
        ctx.beginPath(); ctx.arc(hw + 3, sy * (hh + 1.5) - sy * 1.2, 1.4, 0, TAU); ctx.strokeStyle = '#cfd8dc'; ctx.lineWidth = 0.8; ctx.stroke();
      }
      break;
    case 'stilts': {
      ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
      [[-hw + 2, -1], [hw - 2, -1], [-hw + 2, 1], [hw - 2, 1]].forEach(([lx, sy], i) => {
        const sw = Math.sin(ph * 1.8 + i * 1.7) * 3.5;
        ctx.beginPath(); ctx.moveTo(lx, sy * hh); ctx.lineTo(lx + sw, sy * (hh + 7)); ctx.stroke();
        ctx.fillStyle = '#3a2a1a'; ctx.fillRect(lx + sw - 1, sy * (hh + 7) - 1, 2, 2);
      });
      break;
    }
    case 'spider': {
      ctx.strokeStyle = '#2d2d36'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      for (let i = 0; i < 4; i++) for (const sy of [-1, 1]) {
        const lx = -hw + 3 + (i * (hw * 2 - 6)) / 3;
        const sw = Math.sin(ph * 2.5 + i * 1.6 + (sy > 0 ? Math.PI : 0)) * 3;
        ctx.beginPath(); ctx.moveTo(lx, sy * hh); ctx.lineTo(lx + sw * 0.5, sy * (hh + 6)); ctx.lineTo(lx + sw, sy * (hh + 10)); ctx.stroke();
        ctx.fillStyle = '#8e44ad'; ctx.fillRect(lx + sw * 0.5 - 0.8, sy * (hh + 6) - 0.8, 1.6, 1.6);
      }
      break;
    }
    case 'hover': {
      const p = 0.5 + 0.5 * Math.sin(t * 6);
      ctx.fillStyle = `rgba(120,220,255,${0.25 + p * 0.2})`;
      ctx.beginPath(); ctx.ellipse(0, 0, hw + 6, hh + 6, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#3a4a5a'; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(0, 0, hw + 3, hh + 3, 0, 0, TAU); ctx.stroke();
      break;
    }
    default: {
      // Home Rework M1: chunky iron-tyred wheels with timber hubs, tread notches and a dark fender
      // strip, outside a slightly refined hull line. At rest the wheel set is a cached
      // layer; while rolling it is painted with the tread phase.
      if (moving <= 0.1) {
        const rec = layerSprite(`wheels:${hw}x${hh}`, -hw - 1, -hh - 6, hw * 2 + 2, hh * 2 + 12, (c) => paintWheels(c, hw, hh, 0, 0));
        if (rec) { stampLayer(ctx, rec); break; }
      }
      paintWheels(ctx, hw, hh, moving, ph);
    }
  }
}

/** Default wheel art: iron tyres, timber hubs, fenders and contact shadows. */
function paintWheels(ctx: C, hw: number, hh: number, moving: number, ph: number) {
  const xs = wheelAxles(hw);
  for (const wx of xs) for (const sy of [-1, 1]) {
    const wy = sy * (hh + 2.6);
    // fender / mudguard on the hull side
    ctx.fillStyle = '#33261d';
    ctx.beginPath(); ctx.roundRect(wx - 4.9, sy * (hh + 0.4) - 0.9, 9.8, 1.8, 0.9); ctx.fill();
    ctx.fillStyle = 'rgba(255,238,208,0.22)';
    ctx.fillRect(wx - 4.2, sy * (hh + 0.4) - 0.9, 8.4, 0.45);
    // contact shadow under the tyre
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(wx + 0.7, wy + 1.1, 5.0, 2.4, 0, 0, TAU); ctx.fill();
    // tyre + sidewall
    ctx.fillStyle = '#221d1b';
    ctx.beginPath(); ctx.roundRect(wx - 4.6, wy - 2.45, 9.2, 4.9, 2.3); ctx.fill();
    ctx.fillStyle = '#3d3531';
    ctx.beginPath(); ctx.roundRect(wx - 4.1, wy - 2.05, 8.2, 4.1, 1.9); ctx.fill();
    // tread notches rolling with speed
    ctx.fillStyle = '#6a5d54';
    const off = moving > 0.1 ? (ph * 4) % 2.4 : 0;
    for (let k = -3.7 + off; k < 3.6; k += 2.4) {
      ctx.fillRect(wx + k, wy - 2.45, 0.8, 0.9);
      ctx.fillRect(wx + k, wy + 1.55, 0.8, 0.9);
    }
    // timber hub with iron rim and brass cap
    ctx.fillStyle = '#4a3a2c';
    ctx.beginPath(); ctx.arc(wx, wy, 2.15, 0, TAU); ctx.fill();
    ctx.fillStyle = '#b98a52';
    ctx.beginPath(); ctx.arc(wx, wy, 1.75, 0, TAU); ctx.fill();
    ctx.fillStyle = '#8a5f36';
    for (let i = 0; i < 4; i++) {
      const a = i * (TAU / 4) + (moving > 0.1 ? ph * 0.4 : 0.35);
      ctx.beginPath(); ctx.arc(wx + Math.cos(a) * 1.0, wy + Math.sin(a) * 1.0, 0.3, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = '#e9c07c';
    ctx.beginPath(); ctx.arc(wx - 0.4, wy - 0.4, 0.55, 0, TAU); ctx.fill();
  }
}
