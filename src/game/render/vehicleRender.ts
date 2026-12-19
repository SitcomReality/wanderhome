// Draws the house in vehicle-local space. Shared by the world view and the Workshop workbench.
import type { Game } from '../engine';
import { CELL, TAU } from '../core/constants';
import { drawAvatar } from '../art/vehicle/avatarArt';
import { drawLoco } from '../art/vehicle/locoArt';
import { drawHouseExtras } from '../art/vehicle/houseArt';
import { drawCutawayWalls, drawFrame, drawFrameOverlay } from '../art/vehicle/frameArt';
import { drawPart } from '../art/vehicle/moduleArt';
import { drawTurret } from '../art/vehicle/turretArt';
import { skyState } from '../art/palette';

/** Draws the vehicle in its own local space (origin = centre, +x = front). Shared by world + garage. */
export function drawVehicleLocal(g: Game, ctx: CanvasRenderingContext2D, t: number, opts: { garage?: boolean; speed?: number; cutaway?: boolean } = {}) {
  const hw = g.hw, hh = g.hh;
  const speed = opts.speed ?? g.speedNow;
  drawLoco(ctx, g.loco, hw, hh, t, speed);
  ctx.save();
  if (!opts.garage && speed > 2 && g.loco !== 'hover') ctx.translate(0, Math.sin(t * 18) * 0.25);
  if (g.loco === 'hover') ctx.translate(0, -1.5 + Math.sin(t * 3) * 0.6);
  drawFrame(ctx, g.frame, g.gridW, g.gridH, CELL);
  if (opts.cutaway) drawCutawayWalls(ctx, g.gridW, g.gridH, CELL);
  const wind = g.wind() * g.openness(g.world.terrainAt(g.v.x, g.v.y));
  const late: { x: number; y: number; id: string }[] = [];
  for (const e of g.st.cells.values()) {
    const p = g.cellLocal(e.idx);
    if (e.def.id === 'balloon') { late.push({ ...p, id: 'balloon' }); continue; }
    ctx.save(); ctx.translate(p.x, p.y);
    drawPart(ctx, e.def.id, CELL - 0.6, t, { wind });
    ctx.restore();
  }
  // Cutaway-only interior lighting: warm pooling on the deck and lit window
  // panes so the roof-off house reads as lit instead of a dark flat board.
  // Scales with the visual sky model (dim in daylight, warm after dark); the
  // roof-on world view is untouched — its cabin spill comes from the world
  // lightmap instead. Pure drawing, no simulation or event side effects.
  if (opts.cutaway) {
    const sky = skyState(g.time);
    const strength = sky.emissionStrength;
    if (strength > 0.05) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = false;
      for (const e of g.st.cells.values()) {
        const def = e.def;
        if (!def) continue;
        const interior = def.site === 'domestic' || def.id === 'bunk';
        if (!interior) continue;
        const p = g.cellLocal(e.idx);
        const isWindow = def.id === 'window';
        const r = isWindow ? 2.2 : 3.6;
        // Subtle enough to keep part art readable while still reading as interior light.
        const alpha = Math.min(0.5, strength * 0.35 + 0.1);
        ctx.fillStyle = isWindow ? '#ffe9a8' : '#ffd166';
        ctx.globalAlpha = alpha;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
        if (isWindow) {
          // Lit pane behind the glass, brighter than the pool.
          ctx.fillStyle = '#fff3d6'; ctx.globalAlpha = alpha * 0.4;
          ctx.fillRect(p.x - 1.6, p.y - 1.6, 3.2, 3.2);
        }
      }
      ctx.restore();
    }
  }
  ctx.fillStyle = '#fff6c8'; ctx.fillRect(hw + 0.6, -hh + 1, 1.2, 2); ctx.fillRect(hw + 0.6, hh - 3, 1.2, 2);
  ctx.fillStyle = '#ff5c5c'; ctx.fillRect(-hw - 1.8, -hh + 1, 1, 2); ctx.fillRect(-hw - 1.8, hh - 3, 1, 2);
  if (g.av.inside && (!opts.garage || opts.cutaway)) {
    drawAvatar(ctx, g.av.lx, g.av.ly + 2.5, g.av.facing - g.v.angle, g.av.walk, g.av.flash > 0, 0.72, g.av.sitting || g.manual);
    if (g.av.vignette) {
      ctx.save(); ctx.font = '4px ui-rounded, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(20,16,24,0.55)'; ctx.beginPath(); ctx.arc(g.av.lx + 5.5, g.av.ly - 6.5, 3.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff3d6'; ctx.fillText(g.av.vignette, g.av.lx + 5.5, g.av.ly - 6.2);
      ctx.restore();
    }
  }
  for (const w of g.weapons) {
    const p = g.cellLocal(w.idx);
    ctx.save(); ctx.translate(p.x, p.y);
    drawTurret(ctx, w.def.weapon!.kind, opts.garage ? 0 : w.angle - g.v.angle, opts.garage ? 0 : w.recoil, CELL - 0.6, t);
    ctx.restore();
  }
  for (const l of late) { ctx.save(); ctx.translate(l.x, l.y); drawPart(ctx, l.id, CELL - 0.6, t); ctx.restore(); }
  drawHouseExtras(ctx, g, t);
  drawFrameOverlay(ctx, g.frame, g.gridW, g.gridH, CELL);
  if (!opts.garage) {
    const v = g.v;
    if (v.flash > 0) { ctx.fillStyle = `rgba(255,80,80,${v.flash * 4})`; ctx.fillRect(-hw - 1.5, -hh - 1.5, hw * 2 + 3, hh * 2 + 3); }
    if (v.invulnT > 0 && Math.sin(t * 12) > 0) { ctx.strokeStyle = 'rgba(127,209,232,0.7)'; ctx.lineWidth = 0.8; ctx.strokeRect(-hw - 3, -hh - 3, hw * 2 + 6, hh * 2 + 6); }
    if (g.st.shield > 0 && v.shieldT <= 0) { ctx.strokeStyle = `rgba(90,209,230,${0.25 + 0.15 * Math.sin(t * 4)})`; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.ellipse(0, 0, hw + 6, hh + 6, 0, 0, TAU); ctx.stroke(); }
  }
  ctx.restore();
}
