// Family cosmetics on the house (trim paint, flag, trinket, the cat) and sky effects for weather visitors.
import { COSMETICS } from '../../../content';
import type { Game } from '../../engine';
import { meta } from '../../family/meta';
import { skyState } from '../palette';
import { SHELL } from './shellArt';

// ------------------------------------------------------------ drawing
export function drawHouseExtras(ctx: CanvasRenderingContext2D, g: Game, t: number) {
  // Cosmetics live on the roof now, so use the roof bounds (not the old hull-only box).
  const hw = g.hw + SHELL.front, hh = g.hh + SHELL.side;
  const paint = COSMETICS.find((c) => c.id === meta.equipped.paint);
  if (paint?.color) {
    ctx.save();
    ctx.strokeStyle = paint.color; ctx.lineWidth = 1.25; ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.roundRect(-g.hw - SHELL.rear + 0.8, -g.hh - SHELL.side + 0.8, g.hw * 2 + SHELL.rear + SHELL.front - 1.6, g.hh * 2 + SHELL.side * 2 - 1.6, 3.2); ctx.stroke();
    ctx.restore();
  }
  // trinket on the front-right roof corner
  const tk = meta.equipped.trinket;
  if (tk !== 'trinket_none') {
    ctx.save(); ctx.translate(hw - 4.2, -hh + 4.2);
    if (tk === 'trinket_gnome') {
      ctx.fillStyle = '#3a6ab0'; ctx.beginPath(); ctx.arc(0, 0.6, 1.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0.1, 0.9, 0, Math.PI); ctx.fill();
      ctx.fillStyle = '#e74c3c'; ctx.beginPath(); ctx.moveTo(-1, -0.2); ctx.lineTo(0, -2.6); ctx.lineTo(1, -0.2); ctx.fill();
    } else if (tk === 'trinket_bobble') {
      ctx.fillStyle = '#5a3a20'; ctx.fillRect(-0.4, -0.5, 0.8, 1.5);
      ctx.fillStyle = '#ffd7a8'; ctx.beginPath(); ctx.arc(Math.sin(t * 7) * 0.5, -1, 1.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#111'; ctx.fillRect(Math.sin(t * 7) * 0.5 - 0.6, -1.2, 0.35, 0.35); ctx.fillRect(Math.sin(t * 7) * 0.5 + 0.25, -1.2, 0.35, 0.35);
    } else if (tk === 'trinket_pinwheel') {
      ctx.rotate(t * 4);
      const cols = ['#ff6b9a', '#7fd1e8', '#ffd166', '#58d68d'];
      for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.fillStyle = cols[i]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1.8, 0); ctx.lineTo(1.8, 1.2); ctx.fill(); }
    } else if (tk === 'trinket_cactus') {
      ctx.fillStyle = '#c0603a'; ctx.fillRect(-1, 0, 2, 1.2);
      ctx.fillStyle = '#2e8b57'; ctx.fillRect(-0.5, -2, 1, 2); ctx.fillRect(-1.3, -1.4, 0.7, 0.9); ctx.fillStyle = '#ff6b9a'; ctx.fillRect(-0.3, -2.4, 0.6, 0.5);
    }
    ctx.restore();
  }
  // flag at the back-left roof corner
  const fl = COSMETICS.find((c) => c.id === meta.equipped.flag);
  if (fl?.color) {
    ctx.save(); ctx.translate(-g.hw - SHELL.rear + 2.4, -hh + 2.4);
    ctx.fillStyle = '#3a2a1a'; ctx.fillRect(-0.3, -9, 0.6, 9);
    const w = Math.sin(t * 5) * 0.8;
    if (fl.color === 'rainbow') {
      ['#e74c3c', '#f39c12', '#f1c40f', '#2ecc71', '#3498db', '#9b59b6'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(0, -9 + i * 0.6); ctx.lineTo(-5, -8.6 + i * 0.6 + w); ctx.lineTo(-5, -8 + i * 0.6 + w); ctx.lineTo(0, -8.4 + i * 0.6); ctx.fill(); });
    } else {
      ctx.fillStyle = fl.color; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(-5.5, -7.6 + w); ctx.lineTo(0, -6); ctx.fill();
      if (fl.color2) { ctx.fillStyle = fl.color2; ctx.beginPath(); ctx.arc(-1.8, -7.5 + w * 0.4, 0.7, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }
}

/** Screen-space sky effects for weather visitors. */
export function drawSkyFx(ctx: CanvasRenderingContext2D, g: Game, W: number, H: number) {
  const sky = g.sky;
  if (!sky || g.time > sky.until) return;
  const fade = Math.min(1, (sky.until - g.time) / 20, 1);
  const night = 0.35 + 0.65 * (1 - skyState(g.time).daylightVisual);
  const t = g.time;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  if (sky.kind === 'aurora') {
    const bands = [['rgba(80,255,170,', 0.18], ['rgba(170,110,255,', 0.32], ['rgba(90,220,255,', 0.46]] as const;
    bands.forEach(([col, yy], i) => {
      const y0 = H * yy;
      const grad = ctx.createLinearGradient(0, y0 - 70, 0, y0 + 50);
      grad.addColorStop(0, col + '0)'); grad.addColorStop(0.5, col + (0.22 * night * fade).toFixed(3) + ')'); grad.addColorStop(1, col + '0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(0, y0 + 60);
      for (let x = 0; x <= W; x += 24) ctx.lineTo(x, y0 + Math.sin(x * 0.006 + t * 0.4 + i * 2) * 30 + Math.sin(x * 0.013 - t * 0.3) * 14);
      ctx.lineTo(W, y0 + 60); ctx.closePath(); ctx.fill();
    });
  } else {
    for (let i = 0; i < 7; i++) {
      const p = (t * 0.32 + i * 0.618) % 1;
      const sx = ((i * 0.37 + 0.2) % 1) * W * 1.3 - p * W * 0.5, sy = p * H * 0.55 - 30 + i * 18;
      const a = Math.sin(p * Math.PI) * fade * (0.5 + 0.5 * night);
      const grad = ctx.createLinearGradient(sx, sy, sx + 70, sy - 40);
      grad.addColorStop(0, `rgba(255,255,255,${a})`); grad.addColorStop(1, 'rgba(160,200,255,0)');
      ctx.strokeStyle = grad; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 70, sy - 40); ctx.stroke();
    }
  }
  ctx.restore();
}
