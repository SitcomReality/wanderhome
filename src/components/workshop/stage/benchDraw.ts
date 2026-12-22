// Pure drawing and geometry helpers for the Workshop stage canvas. Extracted from
// Workbench.tsx so the canvas component reads as lifecycle + pointer handling + draw order,
// and each helper can be inspected without scrolling a 1,200-line component.
import { CELL, type Game } from '../../../game/engine';
import type { EdgeSide } from '../../../content/types';
import type { BuildFx } from '../../../game/core/types';
import { drawMultiPart, drawPart, partSeed } from '../../../game/art/vehicle/moduleArt';
import { drawTurret } from '../../../game/art/vehicle/turretArt';
import { cellX, cellY, fpOf, stationCells, type Layout } from '../../../game/sim/vehicle/layout';
import type { Stats } from '../../../game/vehicleStats';
import { MOD } from '../../../content/index';
import type { WorkshopFx } from '../types';
import {
  AMBER, CLAY, GOLD, INK, MEDIA_COLOR, PAPER_RGB, RING_DASH, SAGE, SAGE_RGB, TAU,
} from './benchTheme';

/** Endpoints and midpoint of one canonical cell boundary in vehicle-local px. */
export function boundaryEnds(game: Game, cell: number, side: EdgeSide): { x1: number; y1: number; x2: number; y2: number; mx: number; my: number } {
  const p = game.cellLocal(cell);
  const h = CELL / 2;
  if (side === 'e') return { x1: p.x + h, y1: p.y - h, x2: p.x + h, y2: p.y + h, mx: p.x + h, my: p.y };
  if (side === 'w') return { x1: p.x - h, y1: p.y - h, x2: p.x - h, y2: p.y + h, mx: p.x - h, my: p.y };
  if (side === 's') return { x1: p.x - h, y1: p.y + h, x2: p.x + h, y2: p.y + h, mx: p.x, my: p.y + h };
  return { x1: p.x - h, y1: p.y - h, x2: p.x + h, y2: p.y - h, mx: p.x, my: p.y - h };
}

/** Stroke one boundary segment in vehicle-local space. */
export function strokeBoundary(
  ctx: CanvasRenderingContext2D, game: Game, cell: number, side: EdgeSide,
  color: string, width: number, dash: number[] | null,
): void {
  const b = boundaryEnds(game, cell, side);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash ?? []);
  ctx.beginPath();
  ctx.moveTo(b.x1, b.y1);
  ctx.lineTo(b.x2, b.y2);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Vehicle-local rect covering a footprint anchored at grid cell (gx, gy). Works for cells
 *  just outside the deck too, so an invalid oversized footprint can still show its clay area. */
export function footprintRect(game: Game, gx: number, gy: number, w: number, h: number): { x: number; y: number; w: number; h: number } {
  return {
    x: (gx - (game.gridW - 1) / 2) * CELL - CELL / 2,
    y: (gy - (game.gridH - 1) / 2) * CELL - CELL / 2,
    w: w * CELL,
    h: h * CELL,
  };
}

/** Centre of a footprint anchored at (gx, gy) — the anchor cell centre plus the footprint offset. */
export function footprintCentre(game: Game, gx: number, gy: number, w: number, h: number): { x: number; y: number } {
  return {
    x: (gx - (game.gridW - 1) / 2) * CELL + ((w - 1) / 2) * CELL,
    y: (gy - (game.gridH - 1) / 2) * CELL + ((h - 1) / 2) * CELL,
  };
}

function nearestCell(from: number, cells: number[]): number | null {
  let best: number | null = null;
  let bd = Infinity;
  const fx = cellX(from);
  const fy = cellY(from);
  for (const c of cells) {
    const d = Math.abs(cellX(c) - fx) + Math.abs(cellY(c) - fy);
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

/**
 * Draw the full-size ghost of a part at a vehicle-local centre. Single-cell parts reuse the
 * real art (plus a turret top for weapons); multi-cell parts draw their footprint art with
 * the rotation applied about the footprint centre, exactly like the vehicle renderer.
 */
export function drawGhostPart(
  ctx: CanvasRenderingContext2D, id: string, rot: number,
  cx: number, cy: number, w: number, h: number, t: number, seedIdx: number,
): void {
  const def = MOD[id];
  if (!def) return;
  ctx.save();
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(((rot & 3) * TAU) / 4);
  if (w > 1 || h > 1) {
    drawMultiPart(ctx, id, w, h, def, t, { v: partSeed(seedIdx, id) });
  } else {
    drawPart(ctx, id, CELL - 0.6, t);
    if (def.weapon) drawTurret(ctx, def.weapon.kind, 0, 0, CELL - 0.6, t);
  }
  ctx.restore();
}

/**
 * Transient crew-build ceremony for one built project item: a brief scaffold hatch, a
 * hammer puff and a settle flash — at the module's site, at the rear column/row for
 * growth, or at the home centre for a frame/loco. Decays with fx.t/fx.life; the build
 * result is already applied, so skipping (emptying the list) loses nothing.
 */
export function drawBuildFx(ctx: CanvasRenderingContext2D, game: Game, fx: BuildFx): void {
  if (fx.life <= 0) return;
  const p = 1 - fx.t / fx.life; // 0 → 1 across the ceremony
  if (p < 0 || p > 1) return;
  const a = Math.max(0, Math.min(1, fx.t / fx.life));
  let rect: { x: number; y: number; w: number; h: number } | null = null;
  let cx = 0;
  let cy = 0;
  if (fx.kind === 'module' && fx.site !== undefined && MOD[fx.id]) {
    const fp = fpOf(MOD[fx.id], fx.rot ?? 0);
    rect = footprintRect(game, cellX(fx.site), cellY(fx.site), fp.w, fp.h);
    cx = rect.x + rect.w / 2;
    cy = rect.y + rect.h / 2;
  } else if (fx.kind === 'expand' && fx.id === 'h') {
    rect = { x: -game.hw + 0.4, y: game.hh + 0.4, w: game.gridW * CELL - 0.8, h: CELL - 0.8 };
    cy = game.hh + CELL / 2;
  } else if (fx.kind === 'expand' || fx.kind === 'alcove') {
    rect = { x: (-(game.gridW / 2 + 1)) * CELL + 0.4, y: -game.hh + 0.4, w: CELL - 0.8, h: game.gridH * CELL - 0.8 };
    cx = -(game.gridW / 2 + 1) * CELL + CELL / 2;
  } else {
    // frame/loco: the whole home pulses quietly at its centre
    rect = { x: -game.hw, y: -game.hh, w: game.hw * 2, h: game.hh * 2 };
  }
  const big = fx.kind === 'frame' || fx.kind === 'loco';
  ctx.save();
  // Scaffold hatch while the crew works (first ~60%), then a settle wash.
  if (rect) {
    if (p < 0.62) {
      ctx.globalAlpha = a * (big ? 0.4 : 0.85);
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 0.6;
      ctx.setLineDash([3, 2.4]);
      ctx.strokeRect(rect.x + 0.4, rect.y + 0.4, rect.w - 0.8, rect.h - 0.8);
      ctx.setLineDash([]);
      ctx.globalAlpha = a * (big ? 0.12 : 0.3);
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      const step = big ? CELL * 2 : CELL;
      for (let d = step; d < rect.w + rect.h; d += step) {
        const x1 = rect.x + Math.max(0, d - rect.h);
        const y1 = rect.y + Math.min(d, rect.h);
        const x2 = rect.x + Math.min(d, rect.w);
        const y2 = rect.y + Math.max(0, d - rect.w);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();
    }
    if (p > 0.7) {
      const q = (p - 0.7) / 0.3;
      ctx.globalAlpha = (1 - q) * (big ? 0.16 : 0.3);
      ctx.fillStyle = `rgba(${SAGE_RGB},1)`;
      ctx.fillRect(rect.x + 0.4, rect.y + 0.4, rect.w - 0.8, rect.h - 0.8);
    }
  }
  // Hammer puff: one expanding warm ring mid-ceremony.
  if (p > 0.2 && p < 0.8) {
    const q = (p - 0.2) / 0.6;
    ctx.globalAlpha = (1 - q) * 0.8;
    ctx.strokeStyle = '#fff3b0';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(cx, cy, 1.6 + q * 9, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.arc(cx, cy, 1.0 + q * 5.5, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

/** Small pulsing magnet ring in vehicle-local space. */
export function drawPulseRing(
  ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number,
  color: string, alpha: number, t: number, speed: number,
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha * (0.68 + 0.26 * Math.sin(t * speed));
  ctx.lineWidth = 0.8;
  ctx.setLineDash(RING_DASH);
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/** Selected-part port nubs when the overlay is off: only the selected anchor's ports. */
export function drawPortNubs(ctx: CanvasRenderingContext2D, game: Game, st: Stats, anchor: number): void {
  const topo = st.network;
  const live = topo === game.st.network;
  for (const p of topo.ports) {
    if (p.idx !== anchor) continue;
    const ps = game.network.parts[p.idx]?.[p.media];
    let color = MEDIA_COLOR[p.media];
    // A part only present in the preview topology (e.g. while being moved) reads as predicted.
    const predicted = !live && !game.grid[p.idx];
    if (predicted) color = '#5b7b8c';
    else if (ps) {
      if (ps.severity === 'bad') color = '#c75b3f';
      else if (ps.severity === 'warn') color = '#c9862a';
      else if (ps.severity === 'ok') color = '#5f8a4d';
    }
    // Paper backing so a nub stays readable over busy part art; hollow = not coupled yet.
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.15, 0, TAU);
    ctx.fillStyle = `rgba(${PAPER_RGB},0.88)`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.35, 0, TAU);
    if (p.connected) {
      ctx.fillStyle = color;
      ctx.fill();
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.65;
      ctx.stroke();
    }
  }
}

/**
 * The clay failing path for a cut/path/helm/door refusal: from the driver (or the door when
 * the driver is outside) to the reachable helm and door cells in the current layout. Fades
 * and pulses gently; it is visual only and never changes the proposed action.
 */
export function drawFailingPath(ctx: CanvasRenderingContext2D, game: Game, layout: Layout, alpha: number, t: number): void {
  const helms = stationCells(layout, 'helm');
  const helmCells = helms.length ? helms : layout.anchors.filter((a) => a.id === 'cockpit').map((a) => a.idx);
  if (!helmCells.length) return;
  const doorCells = stationCells(layout, 'door');
  const driver = game.driverCell();
  const start = driver !== null ? driver : (doorCells[0] ?? null);
  if (start === null) return;
  const helm = nearestCell(start, helmCells);
  const door = doorCells.length ? nearestCell(start, doorCells) : null;
  const pulse = 0.62 + 0.24 * Math.sin(t * 4.2);
  ctx.save();
  ctx.strokeStyle = CLAY;
  ctx.fillStyle = CLAY;
  ctx.lineCap = 'round';
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha * pulse));
  ctx.lineWidth = 1.0;
  ctx.setLineDash([2.8, 2.2]);
  const link = (from: number, to: number | null) => {
    if (to === null || to === from) return;
    const a = game.cellLocal(from);
    const b = game.cellLocal(to);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  link(start, helm);
  link(start, door);
  ctx.setLineDash([]);
  // Cell pips mark the endpoints (driver, helm, door) so the route reads as a claim.
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha * 0.9));
  ctx.lineWidth = 0.85;
  for (const c of [start, helm, door]) {
    if (c === null) continue;
    const p = game.cellLocal(c);
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.0, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 0.75, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** One-shot settle / soft refusal / quiet undo ring, anchored in vehicle-local px. */
export function drawFx(ctx: CanvasRenderingContext2D, fx: WorkshopFx, now: number): void {
  const age = (now - fx.at) / 1000;
  if (age < 0 || age > 0.95) return;
  const ax = fx.lx ?? 0;
  const ay = fx.ly ?? 0;
  const ease = (p: number) => 1 - Math.pow(1 - p, 3);
  ctx.save();
  ctx.lineCap = 'round';
  if (fx.kind === 'settle') {
    const p = age / 0.62;
    if (p <= 1) {
      const e = ease(p);
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.strokeStyle = SAGE;
      ctx.lineWidth = 1.1 - 0.5 * p;
      ctx.beginPath();
      ctx.arc(ax, ay, 3.2 + e * 9.5, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = (1 - p) * 0.9;
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(ax, ay, 2.0 + e * 4.5, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = GOLD;
      ctx.globalAlpha = (1 - p) * 0.7;
      ctx.beginPath();
      ctx.arc(ax, ay, 1.0, 0, TAU);
      ctx.fill();
    }
  } else if (fx.kind === 'refuse') {
    const p = age / 0.5;
    if (p <= 1) {
      const e = ease(p);
      ctx.globalAlpha = (1 - p) * 0.8;
      ctx.strokeStyle = CLAY;
      ctx.lineWidth = 1.2 - 0.5 * p;
      ctx.beginPath();
      ctx.arc(ax, ay, 2.6 + e * 6.5, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = (1 - p) * 0.45;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(ax, ay, 1.8 + e * 3.0, 0, TAU);
      ctx.stroke();
    }
  } else {
    const p = age / 0.8;
    if (p <= 1) {
      const e = ease(p);
      ctx.globalAlpha = (1 - p) * 0.38;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.arc(ax, ay, 3.0 + e * 10, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = (1 - p) * 0.25;
      ctx.setLineDash([2.0, 2.0]);
      ctx.beginPath();
      ctx.arc(ax, ay, 2.0 + e * 6.5, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  ctx.restore();
}
