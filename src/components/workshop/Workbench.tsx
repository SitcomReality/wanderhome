// M2 "one hand" workbench canvas: the paper drafting table under the Workshop. It draws the
// home, the optional network/port overlay, target footprints, ghosts, lift shadows, failing
// paths and settle/refuse/undo rings, and reports pointer/click/context events to the shell.
// It owns no game state, history or actions: everything it shows is derived from the props
// the shell passes (hand, selection, hover, preview, siteReason, failure, fx, gestureKind).
import { useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react';
import { DRESSING_DEF, EDGE, GRID_MAX_W, MOD } from '../../content/index';
import type { EdgeSide } from '../../content/types';
import { drawDressing } from '../../game/art/vehicle/dressingArt';
import { drawMultiPart, drawPart, partSeed } from '../../game/art/vehicle/moduleArt';
import { setSpriteDeviceScale } from '../../game/art/spriteCache';
import { drawTurret } from '../../game/art/vehicle/turretArt';
import type { Game } from '../../game/engine';
import { CELL } from '../../game/engine';
import { dressingOffsetPoint, dressingPoint, snapDressingPos } from '../../game/sim/vehicle/dressing';
import { cellX, cellY, fpOf, stationCells, type Layout } from '../../game/sim/vehicle/layout';
import type { Stats } from '../../game/vehicleStats';
import { Icon } from '../common/icons';
import { Button } from '../common/ui-kit';
import { drawNetworkOverlay } from './networkOverlay';
import type {
  GestureKind, Overlay, PointerInfo, PointerTarget, RoofView, WorkbenchProps, WorkshopFx, WorkshopState,
} from './types';
import { benchScale, pointerTarget } from './util';

// ---- palette (matches the paper/ink tokens in index.css) ----
const TAU = Math.PI * 2;
const SAGE = '#7C9A62';
const CLAY = '#C75B3F';
const AMBER = '#B8792A';
const GOLD = '#E8A33D';
const INK = '#2E2418';
const SLATE = 'rgba(91,123,140,0.8)';
const SAGE_RGB = '124,154,98';
const CLAY_RGB = '199,91,63';
const INK_RGB = '46,36,24';
const PAPER_RGB = '244,235,221';
const MEDIA_COLOR: Record<'power' | 'heat' | 'fuel', string> = { power: '#b8792a', heat: '#c75b3f', fuel: '#5b7b8c' };

/** Pointer travel (CSS px) after which a press becomes a drag rather than a plain click. */
const DRAG_THRESHOLD = 4;

/** A refusal that is about the driver's route gets the clay failing-path line. */
const PATH_REASON = /cut|path|helm would be lost|nowhere left/i;

const RING_DASH: number[] = [2.2, 2.0];

const ROOF_OPTIONS: { id: RoofView; label: string; hint: string }[] = [
  { id: 'auto', label: 'Auto', hint: 'Roof follows the view: open while fitting, closed on the road' },
  { id: 'open', label: 'Open', hint: 'Roof open so the deck and driver stay visible' },
  { id: 'closed', label: 'Closed', hint: 'Roof on; the interior is hidden' },
];

const OVERLAY_OPTIONS: { id: Overlay; net: string; label: string; hint: string }[] = [
  { id: 'none', net: 'off', label: 'None', hint: 'Hide the network overlay' },
  { id: 'power', net: 'power', label: 'Power', hint: 'Power network: wires, supply and throttle' },
  { id: 'heat', net: 'heat', label: 'Heat', hint: 'Heat network: ducts, warmth and throttle' },
  { id: 'fuel', net: 'fuel', label: 'Fuel', hint: 'Fuel network: pipes, tanks and flow' },
];

// The placement grid is only "full" while there is something to place or move.
function gridIsFull(state: WorkshopState, gestureKind: GestureKind | null): boolean {
  return state.hand.kind !== 'empty'
    || state.selection?.kind === 'part'
    || state.selection?.kind === 'site'
    || gestureKind !== null;
}

interface ActiveTarget {
  mode: 'part' | 'edge' | 'dressing';
  id: string;
  rot: number;
  /** Original anchor while moving a fitted part (used for the art seed and tint). */
  anchor: number | null;
}

/** Endpoints and midpoint of one canonical cell boundary in vehicle-local px. */
function boundaryEnds(game: Game, cell: number, side: EdgeSide): { x1: number; y1: number; x2: number; y2: number; mx: number; my: number } {
  const p = game.cellLocal(cell);
  const h = CELL / 2;
  if (side === 'e') return { x1: p.x + h, y1: p.y - h, x2: p.x + h, y2: p.y + h, mx: p.x + h, my: p.y };
  if (side === 'w') return { x1: p.x - h, y1: p.y - h, x2: p.x - h, y2: p.y + h, mx: p.x - h, my: p.y };
  if (side === 's') return { x1: p.x - h, y1: p.y + h, x2: p.x + h, y2: p.y + h, mx: p.x, my: p.y + h };
  return { x1: p.x - h, y1: p.y - h, x2: p.x + h, y2: p.y - h, mx: p.x, my: p.y - h };
}

/** Stroke one boundary segment in vehicle-local space. */
function strokeBoundary(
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
function footprintRect(game: Game, gx: number, gy: number, w: number, h: number): { x: number; y: number; w: number; h: number } {
  return {
    x: (gx - (game.gridW - 1) / 2) * CELL - CELL / 2,
    y: (gy - (game.gridH - 1) / 2) * CELL - CELL / 2,
    w: w * CELL,
    h: h * CELL,
  };
}

/** Centre of a footprint anchored at (gx, gy) — the anchor cell centre plus the footprint offset. */
function footprintCentre(game: Game, gx: number, gy: number, w: number, h: number): { x: number; y: number } {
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
function drawGhostPart(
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

/** Small pulsing magnet ring in vehicle-local space. */
function drawPulseRing(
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
function drawPortNubs(ctx: CanvasRenderingContext2D, game: Game, st: Stats, anchor: number): void {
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
function drawFailingPath(ctx: CanvasRenderingContext2D, game: Game, layout: Layout, alpha: number, t: number): void {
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
function drawFx(ctx: CanvasRenderingContext2D, fx: WorkshopFx, now: number): void {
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

export function Workbench(props: WorkbenchProps) {
  const { state, hover, siteReason, failure, gestureKind, onRoof, onOverlay } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // Cached drafting-table background: paper, spotlight, construction marks and registration
  // marks. Rebuilt only when the stage size or DPR changes (never per frame).
  const bgRef = useRef<{ cv: HTMLCanvasElement; w: number; h: number; dpr: number } | null>(null);

  // Latest props: the RAF loop, the window mouseup listener and throttled hover reads use it
  // so they always see the current callbacks and state, never a stale render's closure.
  const propsRef = useRef(props);
  propsRef.current = props;

  // ---- pointer / drag bookkeeping (the shell owns the gesture itself) ----
  const dragRef = useRef<{ startX: number; startY: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef(0);
  const hoverRafRef = useRef(0);
  const pendingHoverRef = useRef<{ target: PointerTarget; info: PointerInfo } | null>(null);
  const finishDragRef = useRef<(clientX: number, clientY: number, button: number) => void>(() => {});

  // ---- failing-path fade (resets when the target or reason changes) ----
  const pathKeyRef = useRef('');
  const pathFadeRef = useRef(0);

  const cancelHoverFlush = () => {
    if (hoverRafRef.current) {
      cancelAnimationFrame(hoverRafRef.current);
      hoverRafRef.current = 0;
    }
    pendingHoverRef.current = null;
  };

  /**
   * Map client coordinates to a pointer target against the canvas rect. A point outside the
   * stage keeps its raw lx/ly (for the fx/ghost anchor) but loses its cell/edge/prop so the
   * shell sees a clean "released off the deck" target.
   */
  const targetForClient = (clientX: number, clientY: number): PointerTarget => {
    const cv = canvasRef.current;
    const rect = cv ? cv.getBoundingClientRect() : null;
    const W = rect ? rect.width : 0;
    const H = rect ? rect.height : 0;
    const t = pointerTarget(propsRef.current.game, W, H, clientX - (rect?.left ?? 0), clientY - (rect?.top ?? 0));
    if (!t.insideStage) return { ...t, cell: null, insideGrid: false, edge: null, edgeNear: false, prop: null };
    return t;
  };

  /**
   * End the active drag: resolve the release target (even outside the canvas), report it with
   * `moved`, and swallow the click the browser dispatches right after a gesture's mouseup.
   * A zero-delay timer drops the guard afterwards so a later real click — or a test-dispatched
   * click that never follows a mouseup — is never lost.
   */
  const finishDrag = (clientX: number, clientY: number, button: number) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    const target = targetForClient(clientX, clientY);
    const moved = drag.moved || Math.hypot(clientX - drag.startX, clientY - drag.startY) > DRAG_THRESHOLD;
    const info: PointerInfo = { clientX, clientY, insideStage: target.insideStage, button, moved };
    // A release off the deck (or off the canvas) should leave the hover where the gesture
    // ended, otherwise a cancelled edge drag would keep a ghost at the last in-grid target.
    if (target.cell === null) {
      propsRef.current.onPointerMove(target.insideStage ? target : null, info);
    }
    suppressClickRef.current = true;
    if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current);
    suppressTimerRef.current = window.setTimeout(() => {
      suppressTimerRef.current = 0;
      suppressClickRef.current = false;
    }, 0);
    propsRef.current.onPointerUp(target, info);
  };
  finishDragRef.current = finishDrag;

  // ---- canvas loop ----
  useEffect(() => {
    const cv = canvasRef.current;
    const wrap = wrapRef.current;
    if (!cv || !wrap) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let raf = 0;
    let last = 0;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const W = wrap.clientWidth;
      const H = wrap.clientHeight;
      if (W <= 0 || H <= 0) { last = now; return; }
      const targetW = Math.floor(W * dpr);
      const targetH = Math.floor(H * dpr);
      if (cv.width !== targetW || cv.height !== targetH) { cv.width = targetW; cv.height = targetH; }
      const t = now / 1000;
      const dt = last ? Math.min(0.1, Math.max(0, (now - last) / 1000)) : 0;
      last = now;
      const p = propsRef.current;
      const { game, state: ws, hover: hv, preview, siteReason: reason, fx, gestureKind: gk } = p;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Drafting-table surface: warm paper, one soft spotlight, faint construction marks,
      // registration marks. Cached per stage size; the only gradient is built on rebuild.
      const bg = bgRef.current;
      if (!bg || bg.w !== W || bg.h !== H || bg.dpr !== dpr) {
        const bgCv = bg?.cv ?? document.createElement('canvas');
        bgCv.width = Math.max(1, Math.floor(W * dpr));
        bgCv.height = Math.max(1, Math.floor(H * dpr));
        const c = bgCv.getContext('2d')!;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.fillStyle = '#F4EBDD';
        c.fillRect(0, 0, W, H);
        const rg = c.createRadialGradient(W * 0.5, H * 0.46, Math.min(W, H) * 0.06, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
        rg.addColorStop(0, 'rgba(255,251,242,0.95)');
        rg.addColorStop(0.55, 'rgba(244,235,221,0.5)');
        rg.addColorStop(1, 'rgba(208,191,163,0.55)');
        c.fillStyle = rg;
        c.fillRect(0, 0, W, H);
        c.strokeStyle = 'rgba(46,36,24,0.055)';
        c.lineWidth = 1;
        for (let x = (W / 2) % 24; x < W; x += 24) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
        for (let y = (H / 2) % 24; y < H; y += 24) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
        c.strokeStyle = 'rgba(46,36,24,0.16)';
        c.lineWidth = 1;
        for (const [mx, my] of [[26, 26], [W - 26, 26], [26, H - 26], [W - 26, H - 26]] as [number, number][]) {
          c.beginPath(); c.moveTo(mx - 7, my); c.lineTo(mx + 7, my); c.moveTo(mx, my - 7); c.lineTo(mx, my + 7); c.stroke();
          c.beginPath(); c.arc(mx, my, 4.5, 0, Math.PI * 2); c.stroke();
        }
        bgRef.current = { cv: bgCv, w: W, h: H, dpr };
      }
      ctx.drawImage(bgRef.current!.cv, 0, 0, W, H);

      const S = benchScale(game, W, H);
      setSpriteDeviceScale(S * dpr);
      // Derived occupancy (never trusted from a stale cache when absent): used for grid hints
      // and the failing path. Recompute is the sanctioned read helper, never a design edit.
      const layout = game.layoutCache ?? game.recomputeLayout();
      const hand = ws.hand;
      const sel = ws.selection;
      const pv = preview && preview.ok ? preview : null;
      const hoverCell = hv?.cell ?? null;
      const showGrid = gridIsFull(ws, gk);
      // `valid` is the shell's preview verdict; `refused` adds a pinned refusal. Neither means
      // "no action here" (own anchor while moving, already-painted boundary, off-deck store).
      const valid = preview?.ok === true && reason === null;
      const refused = !valid && (preview !== null || reason !== null);

      // What is currently in hand or being moved? The ghost only exists for one of these.
      let active: ActiveTarget | null = null;
      if (hand.kind === 'part') active = { mode: 'part', id: hand.id, rot: hand.rot & 3, anchor: null };
      else if (hand.kind === 'edge') active = { mode: 'edge', id: hand.id, rot: 0, anchor: null };
      else if (hand.kind === 'dressing') active = { mode: 'dressing', id: hand.id, rot: 0, anchor: null };
      else if (sel?.kind === 'part' && (gk === 'move-part' || preview !== null)) {
        const id = game.grid[sel.idx];
        if (typeof id === 'string') active = { mode: 'part', id, rot: (game.gridRot[sel.idx] ?? 0) & 3, anchor: sel.idx };
      } else if (sel?.kind === 'edge' && (gk === 'move-edge' || preview !== null)) {
        const e = game.edgeLayer.find((it) => it.cell === sel.cell && it.side === sel.side);
        if (e) active = { mode: 'edge', id: e.id, rot: 0, anchor: null };
      } else if (sel?.kind === 'dressing' && (gk === 'move-dressing' || preview !== null)) {
        const d = game.dressing[sel.index];
        if (d) active = { mode: 'dressing', id: d.id, rot: 0, anchor: null };
      }

      // ---- world space ----
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.scale(S, S);

      // Grounding shadow under the home, then the home itself. Player-facing Roof "Open" is
      // the internal cutaway; "auto" also renders the cutaway in the garage-style workshop.
      ctx.fillStyle = 'rgba(46,36,24,0.16)';
      ctx.beginPath();
      ctx.ellipse(2.2, 3.2, game.hw + 8, game.hh + 7, 0, 0, TAU);
      ctx.fill();
      game.drawVehicleLocal(ctx, t, { garage: true, speed: 4, cutaway: ws.view !== 'closed' });

      // ---- overlay / ports ----
      const st = preview?.stats ?? game.st;
      if (ws.overlay !== 'none') {
        drawNetworkOverlay(ctx, game, st, ws.overlay, t);
      } else if (sel?.kind === 'part') {
        // Ports stay hidden by default; selecting a part shows just that part's nubs. While a
        // move preview is shown, follow the part to the anchor it would occupy in that preview.
        let anchor = sel.idx;
        const selId = game.grid[sel.idx];
        if (selId && preview?.ok && hoverCell !== null && preview.state.grid[hoverCell] === selId && preview.state.grid[sel.idx] !== selId) {
          anchor = hoverCell;
        }
        drawPortNubs(ctx, game, st, anchor);
      }

      // ---- planned goal ghost (work order) + planned rear alcove ----
      const goal = ws.project;
      if (goal && goal.kind === 'module' && typeof goal.site === 'number' && goal.site !== hoverCell && game.validSiteFor(goal.site, goal.id)) {
        const gp = game.cellLocal(goal.site);
        const gdef = MOD[goal.id];
        const gfp = gdef ? fpOf(gdef, 0) : { w: 1, h: 1 };
        const offX = ((gfp.w - 1) / 2) * CELL;
        const offY = ((gfp.h - 1) / 2) * CELL;
        ctx.save();
        ctx.globalAlpha = 0.5 + 0.2 * Math.sin(t * 4);
        ctx.fillStyle = '#8a5a20';
        ctx.font = '700 2.6px ui-rounded, system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('planned', gp.x + offX, gp.y + offY - (gfp.h * CELL) / 2 - 2.6);
        ctx.setLineDash([6, 6]);
        ctx.strokeStyle = AMBER;
        ctx.lineWidth = 0.55;
        ctx.strokeRect(gp.x - CELL / 2 + 0.3, gp.y - CELL / 2 + 0.3, gfp.w * CELL - 0.6, gfp.h * CELL - 0.6);
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.5;
        drawGhostPart(ctx, goal.id, 0, gp.x + offX, gp.y + offY, gfp.w, gfp.h, t, goal.site);
        ctx.fillStyle = AMBER;
        ctx.beginPath();
        ctx.arc(gp.x + offX, gp.y + offY, 2.5, 0, TAU);
        ctx.fill();
        ctx.restore();
      }
      if (goal && goal.kind === 'alcove' && game.gridW < GRID_MAX_W) {
        const left = (-(game.gridW / 2 + 1)) * CELL + 0.4;
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.2 * Math.sin(t * 4);
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = AMBER;
        ctx.lineWidth = 0.6;
        ctx.strokeRect(left, -game.hh + 0.4, CELL - 0.8, game.gridH * CELL - 0.8);
        ctx.setLineDash([]);
        ctx.fillStyle = '#8a5a20';
        ctx.font = '700 4px ui-rounded, system-ui';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('rear alcove', left + CELL / 2, -game.hh - 4);
        ctx.restore();
      }

      // ---- previewed synergy changes: the same sage/clay cell wash M1 used, without labels
      // (the receipt strip carries the numbers). Only a valid preview has changed stats.
      if (pv) {
        for (const [idx, b] of pv.stats.cells) {
          const a = game.st.cells.get(idx);
          if (!a || a.def.id !== b.def.id) continue;
          const sa = (a.mul * a.range * a.rate * a.power) / a.burn;
          const sb = (b.mul * b.range * b.rate * b.power) / b.burn;
          if (Math.abs(sb - sa) <= 0.01) continue;
          const cp = game.cellLocal(idx);
          ctx.fillStyle = sb > sa
            ? `rgba(${SAGE_RGB},${0.26 + 0.12 * Math.sin(t * 6)})`
            : `rgba(${CLAY_RGB},${0.26 + 0.12 * Math.sin(t * 6)})`;
          ctx.fillRect(cp.x - CELL / 2 + 0.25, cp.y - CELL / 2 + 0.25, CELL - 0.5, CELL - 0.5);
        }
      }

      // ---- placement grid (only while relevant) ----
      if (showGrid) {
        const handPartId = hand.kind === 'part' ? hand.id : null;
        const handPartRot = hand.kind === 'part' ? hand.rot & 3 : 0;
        const handDef = handPartId ? MOD[handPartId] : null;
        const handFp = handDef ? fpOf(handDef, handPartRot) : null;
        for (let gy = 0; gy < game.gridH; gy++) {
          for (let gx = 0; gx < game.gridW; gx++) {
            const idx = gy * GRID_MAX_W + gx;
            if (!layout.isFree(idx)) continue;
            const cp = game.cellLocal(idx);
            const x = cp.x - CELL / 2;
            const y = cp.y - CELL / 2;
            // Gentle "could fit" hint for the held part: shape + footprint in bounds. The
            // real verdict at the pointer is the sage/clay target footprint below.
            const hint = handPartId !== null && handFp !== null
              && gx + handFp.w <= game.gridW && gy + handFp.h <= game.gridH
              && game.siteFits(idx, handPartId, handPartRot);
            ctx.setLineDash([1, 1]);
            ctx.lineWidth = 0.25;
            if (hint) {
              ctx.fillStyle = `rgba(${SAGE_RGB},0.07)`;
              ctx.fillRect(x + 0.6, y + 0.6, CELL - 1.2, CELL - 1.2);
              ctx.strokeStyle = `rgba(${SAGE_RGB},0.5)`;
            } else {
              ctx.strokeStyle = `rgba(${INK_RGB},0.18)`;
            }
            ctx.strokeRect(x + 0.6, y + 0.6, CELL - 1.2, CELL - 1.2);
            ctx.setLineDash([]);
          }
        }
      }

      // ---- hover cues (only when nothing is in hand or moving: outlines, not ghosts) ----
      if (!active && hv && hoverCell !== null) {
        const cp = game.cellLocal(hoverCell);
        const x = cp.x - CELL / 2;
        const y = cp.y - CELL / 2;
        ctx.save();
        ctx.strokeStyle = `rgba(${INK_RGB},0.5)`;
        ctx.lineWidth = 0.5;
        ctx.setLineDash([1.8, 1.8]);
        ctx.strokeRect(x + 0.45, y + 0.45, CELL - 0.9, CELL - 0.9);
        ctx.setLineDash([]);
        ctx.restore();
        // Near an existing fitting's boundary: a quiet pick cue (paper backing + ink dashes).
        if (hv.edgeNear && hv.edge) {
          const existing = game.edgeLayer.some((e) => e.cell === hv.edge!.cell && e.side === hv.edge!.side);
          if (existing) {
            strokeBoundary(ctx, game, hv.edge.cell, hv.edge.side, `rgba(${PAPER_RGB},0.9)`, 3.0, null);
            strokeBoundary(ctx, game, hv.edge.cell, hv.edge.side, `rgba(${INK_RGB},0.55)`, 1.4, [2.0, 1.8]);
          }
        }
        // Near a free prop: a quiet ring so it reads as pickable.
        if (hv.prop !== null && !(sel?.kind === 'dressing' && sel.index === hv.prop)) {
          const d = game.dressing[hv.prop];
          if (d) {
            const pt = dressingPoint(game, d);
            ctx.save();
            ctx.strokeStyle = `rgba(${PAPER_RGB},0.85)`;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 3.2, 0, TAU);
            ctx.stroke();
            ctx.strokeStyle = `rgba(${INK_RGB},0.55)`;
            ctx.lineWidth = 0.65;
            ctx.setLineDash([1.6, 1.6]);
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 3.2, 0, TAU);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // ---- selected object outline (footprint / boundary / prop / site) ----
      if (sel?.kind === 'part') {
        const id = game.grid[sel.idx];
        const def = id ? MOD[id] : null;
        if (def) {
          const rot = (game.gridRot[sel.idx] ?? 0) & 3;
          const fp = fpOf(def, rot);
          const r = footprintRect(game, cellX(sel.idx), cellY(sel.idx), fp.w, fp.h);
          ctx.save();
          ctx.fillStyle = 'rgba(232,163,61,0.07)';
          ctx.fillRect(r.x + 0.4, r.y + 0.4, r.w - 0.8, r.h - 0.8);
          ctx.strokeStyle = AMBER;
          ctx.lineWidth = 0.75;
          if (active?.mode === 'part') ctx.setLineDash([2.6, 2.0]);
          ctx.strokeRect(r.x + 0.4, r.y + 0.4, r.w - 0.8, r.h - 0.8);
          ctx.setLineDash([]);
          ctx.restore();
        }
      } else if (sel?.kind === 'edge') {
        strokeBoundary(ctx, game, sel.cell, sel.side, `rgba(${PAPER_RGB},0.92)`, 3.0, null);
        strokeBoundary(ctx, game, sel.cell, sel.side, AMBER, 1.3, active?.mode === 'edge' ? [2.4, 2.0] : null);
        const b = boundaryEnds(game, sel.cell, sel.side);
        ctx.save();
        ctx.beginPath();
        ctx.arc(b.mx, b.my, 1.9, 0, TAU);
        ctx.fillStyle = `rgba(${PAPER_RGB},0.95)`;
        ctx.fill();
        ctx.strokeStyle = AMBER;
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
      } else if (sel?.kind === 'dressing') {
        const d = game.dressing[sel.index];
        if (d) {
          const pt = dressingPoint(game, d);
          ctx.save();
          ctx.strokeStyle = `rgba(${PAPER_RGB},0.85)`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 3.1, 0, TAU);
          ctx.stroke();
          ctx.strokeStyle = AMBER;
          ctx.lineWidth = 0.75;
          ctx.setLineDash([2.0, 1.8]);
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 3.1, 0, TAU);
          ctx.stroke();
          ctx.restore();
        }
      } else if (sel?.kind === 'site') {
        const cp = game.cellLocal(sel.idx);
        ctx.save();
        ctx.fillStyle = 'rgba(91,123,140,0.07)';
        ctx.fillRect(cp.x - CELL / 2 + 0.45, cp.y - CELL / 2 + 0.45, CELL - 0.9, CELL - 0.9);
        ctx.strokeStyle = 'rgba(91,123,140,0.75)';
        ctx.lineWidth = 0.6;
        ctx.setLineDash([1.4, 1.4]);
        ctx.strokeRect(cp.x - CELL / 2 + 0.45, cp.y - CELL / 2 + 0.45, CELL - 0.9, CELL - 0.9);
        ctx.restore();
      }

      // ---- failing path: only for a cut/path/helm/door refusal; fades when it changes ----
      const pathNow = !!reason && PATH_REASON.test(reason);
      if (pathNow) {
        const key = `${reason}|${hoverCell ?? ''}|${hv?.edge ? `${hv.edge.cell}${hv.edge.side}` : ''}|${hv?.prop ?? ''}`;
        if (pathKeyRef.current !== key) {
          pathKeyRef.current = key;
          pathFadeRef.current = 0; // a new refusal fades the path back in
        }
        pathFadeRef.current = Math.min(1, pathFadeRef.current + dt * 8);
      } else {
        pathKeyRef.current = '';
        pathFadeRef.current = Math.max(0, pathFadeRef.current - dt * 6);
      }
      if (pathFadeRef.current > 0.01) drawFailingPath(ctx, game, layout, pathFadeRef.current, t);

      // ---- target footprint/ring + ghost + lift shadow ----
      if (active?.mode === 'part') {
        const def = MOD[active.id];
        if (def && hv) {
          const fp = fpOf(def, active.rot);
          const targetCell = hv.cell;
          const onDeck = targetCell !== null;
          if (onDeck) {
            const r = footprintRect(game, cellX(targetCell), cellY(targetCell), fp.w, fp.h);
            ctx.save();
            if (valid) {
              ctx.fillStyle = `rgba(${SAGE_RGB},${0.16 + 0.04 * Math.sin(t * 4)})`;
              ctx.strokeStyle = `rgba(${SAGE_RGB},${0.82 + 0.12 * Math.sin(t * 4)})`;
            } else if (refused) {
              ctx.fillStyle = `rgba(${CLAY_RGB},${0.2 + 0.05 * Math.sin(t * 6)})`;
              ctx.strokeStyle = `rgba(${CLAY_RGB},${0.72 + 0.16 * Math.sin(t * 6)})`;
            } else {
              // No action on this target (own footprint while moving): neutral dashed area.
              ctx.fillStyle = `rgba(${INK_RGB},0.05)`;
              ctx.strokeStyle = `rgba(${INK_RGB},0.35)`;
            }
            ctx.fillRect(r.x + 0.35, r.y + 0.35, r.w - 0.7, r.h - 0.7);
            ctx.lineWidth = 0.75;
            if (!valid) ctx.setLineDash([2.4, 2.0]);
            ctx.strokeRect(r.x + 0.35, r.y + 0.35, r.w - 0.7, r.h - 0.7);
            ctx.setLineDash([]);
            ctx.restore();
          }
          // Valid: magnetise the ghost to the target footprint centre. Invalid/neutral: the
          // ghost follows the pointer so a refusal feels physical rather than sticky.
          let gx: number;
          let gy: number;
          if (valid && targetCell !== null) {
            const c = footprintCentre(game, cellX(targetCell), cellY(targetCell), fp.w, fp.h);
            gx = c.x;
            gy = c.y;
          } else {
            gx = hv.lx;
            gy = hv.ly;
          }
          if (valid) {
            drawPulseRing(ctx, gx, gy, fp.w * CELL * 0.42 + 1.7, fp.h * CELL * 0.42 + 1.7, SAGE, 0.95, t, 4.2);
          } else {
            drawPulseRing(ctx, gx, gy, 3.0, 3.0, refused ? (onDeck ? CLAY : `rgba(${INK_RGB},0.65)`) : `rgba(${INK_RGB},0.55)`, 0.85, t, 6);
          }
          // Soft two-layer lift/contact shadow under the held part.
          ctx.save();
          ctx.fillStyle = `rgba(${INK_RGB},${valid ? 0.09 : 0.05})`;
          ctx.beginPath();
          ctx.ellipse(gx + 0.7, gy + 1.8, fp.w * CELL * 0.44, fp.h * CELL * 0.26, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = `rgba(${INK_RGB},${valid ? 0.18 : 0.1})`;
          ctx.beginPath();
          ctx.ellipse(gx + 0.35, gy + 1.1, fp.w * CELL * 0.34, fp.h * CELL * 0.18, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
          // Full-size ghost. Refused ghosts are lower-alpha; neutral ones sit between.
          ctx.save();
          ctx.globalAlpha = valid ? 0.72 + 0.12 * Math.sin(t * 4) : refused ? (onDeck ? 0.38 : 0.44) : 0.5;
          drawGhostPart(ctx, active.id, active.rot, gx, gy, fp.w, fp.h, t, active.anchor ?? targetCell ?? 0);
          ctx.restore();
        }
      } else if (active?.mode === 'edge') {
        const def = EDGE[active.id];
        const edge = hv?.edge ?? null;
        if (def && edge) {
          const stateCol = valid ? SAGE : refused ? CLAY : SLATE;
          const pulse = valid ? 0.68 + 0.2 * Math.sin(t * 4.2) : refused ? 0.5 + 0.14 * Math.sin(t * 6) : 0.55;
          const mid = boundaryEnds(game, edge.cell, edge.side);
          ctx.save();
          ctx.lineCap = 'round';
          // paper backing, then a dashed state halo, a paper gap and the fitting's own colour
          // as a ghost core at the boundary midpoint.
          strokeBoundary(ctx, game, edge.cell, edge.side, `rgba(${PAPER_RGB},0.94)`, 3.8, null);
          ctx.globalAlpha = pulse;
          strokeBoundary(ctx, game, edge.cell, edge.side, stateCol, 3.2, [2.6, 2.4]);
          ctx.globalAlpha = 1;
          strokeBoundary(ctx, game, edge.cell, edge.side, `rgba(${PAPER_RGB},0.96)`, 1.9, null);
          ctx.globalAlpha = valid ? 0.95 : refused ? 0.45 : 0.55;
          strokeBoundary(ctx, game, edge.cell, edge.side, def.color, 1.2, null);
          ctx.globalAlpha = 1;
          ctx.beginPath();
          ctx.arc(mid.mx, mid.my, 2.3, 0, TAU);
          ctx.fillStyle = `rgba(${PAPER_RGB},0.96)`;
          ctx.fill();
          ctx.strokeStyle = stateCol;
          ctx.lineWidth = 0.85;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(mid.mx, mid.my, 0.95, 0, TAU);
          ctx.fillStyle = def.color;
          ctx.fill();
          drawPulseRing(ctx, mid.mx, mid.my, 4.6, 4.6, stateCol, valid ? 0.85 : 0.65, t, valid ? 4.2 : 6);
          ctx.restore();
        }
      } else if (active?.mode === 'dressing') {
        const def = DRESSING_DEF[active.id];
        const targetCell = hv?.cell ?? null;
        if (def && hv && targetCell !== null) {
          const off = snapDressingPos(hv.x, hv.y);
          const q = dressingOffsetPoint(game, targetCell, off.x, off.y);
          const cp = game.cellLocal(targetCell);
          ctx.save();
          // Faint tile guide at the snapped free position (never a quarter-slot grid).
          ctx.fillStyle = valid ? `rgba(${SAGE_RGB},0.08)` : refused ? `rgba(${CLAY_RGB},0.09)` : `rgba(${INK_RGB},0.045)`;
          ctx.fillRect(cp.x - CELL / 2 + 0.5, cp.y - CELL / 2 + 0.5, CELL - 1.0, CELL - 1.0);
          ctx.strokeStyle = valid ? `rgba(${SAGE_RGB},0.55)` : refused ? `rgba(${CLAY_RGB},0.6)` : `rgba(${INK_RGB},0.4)`;
          ctx.lineWidth = 0.45;
          ctx.setLineDash([1.6, 1.6]);
          ctx.strokeRect(cp.x - CELL / 2 + 0.5, cp.y - CELL / 2 + 0.5, CELL - 1.0, CELL - 1.0);
          ctx.setLineDash([]);
          // Lift shadow under the prop, then the magnet ring + prop ghost at the snapped spot.
          ctx.fillStyle = `rgba(${INK_RGB},${valid ? 0.2 : refused ? 0.11 : 0.15})`;
          ctx.beginPath();
          ctx.ellipse(q.x + 0.5, q.y + 1.2, 2.0, 0.7, 0, 0, TAU);
          ctx.fill();
          ctx.restore();
          drawPulseRing(ctx, q.x, q.y, 3.0, 3.0, valid ? SAGE : refused ? CLAY : `rgba(${INK_RGB},0.55)`, valid ? 0.9 : 0.8, t, valid ? 4.6 : 6);
          ctx.save();
          ctx.globalAlpha = valid ? 0.78 + 0.1 * Math.sin(t * 4) : refused ? 0.38 : 0.5;
          ctx.translate(q.x, q.y);
          drawDressing(ctx, def.id, t, def.color);
          ctx.restore();
        }
      }

      // ---- one-shot physical feedback ring (settle / refusal / quiet undo) ----
      if (fx) drawFx(ctx, fx, now);

      ctx.restore();
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // ---- window mouseup: catches releases outside the canvas, even over other elements ----
  useEffect(() => {
    const onUp = (e: MouseEvent) => {
      if (dragRef.current) finishDragRef.current(e.clientX, e.clientY, e.button);
    };
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mouseup', onUp);
      if (hoverRafRef.current) cancelAnimationFrame(hoverRafRef.current);
      if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current);
    };
  }, []);

  // ---- pointer handlers ----
  const onCanvasMouseDown = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    if (suppressTimerRef.current) { window.clearTimeout(suppressTimerRef.current); suppressTimerRef.current = 0; }
    suppressClickRef.current = false;
    const target = targetForClient(e.clientX, e.clientY);
    const info: PointerInfo = { clientX: e.clientX, clientY: e.clientY, insideStage: target.insideStage, button: 0, moved: false };
    if (propsRef.current.onPointerDown(target, info)) {
      // A gesture owns the pointer until mouseup: hover flushes are replaced by immediate
      // drag propagation, and the following click is suppressed in onClick.
      cancelHoverFlush();
      dragRef.current = { startX: e.clientX, startY: e.clientY, moved: false };
    }
  };

  const onCanvasMouseMove = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const target = targetForClient(e.clientX, e.clientY);
    const drag = dragRef.current;
    if (drag) {
      // During a drag every move is reported at once (no rAF) so paint runs keep up and
      // synthetic drag sequences are deterministic.
      if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > DRAG_THRESHOLD) drag.moved = true;
      cancelHoverFlush();
      const info: PointerInfo = { clientX: e.clientX, clientY: e.clientY, insideStage: target.insideStage, button: e.button, moved: drag.moved };
      propsRef.current.onPointerMove(target, info);
      return;
    }
    // Hover is throttled to one rAF flush; the latest target wins.
    pendingHoverRef.current = { target, info: { clientX: e.clientX, clientY: e.clientY, insideStage: target.insideStage, button: e.button, moved: false } };
    if (!hoverRafRef.current) {
      hoverRafRef.current = requestAnimationFrame(() => {
        hoverRafRef.current = 0;
        const pending = pendingHoverRef.current;
        pendingHoverRef.current = null;
        if (pending && !dragRef.current) propsRef.current.onPointerMove(pending.target, pending.info);
      });
    }
  };

  // A mouseup on the canvas ends the drag before the native window listener sees it; the
  // window listener is the fallback for releases elsewhere (and for tests dispatching on window).
  const onCanvasMouseUp = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    if (!dragRef.current) return;
    finishDrag(e.clientX, e.clientY, e.button);
  };

  const onCanvasMouseLeave = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    // While dragging, the pointer leaving the stage does not end the gesture; the window
    // mouseup still resolves it. Otherwise clear hover so no ghost/chip lingers.
    if (dragRef.current) return;
    cancelHoverFlush();
    const info: PointerInfo = { clientX: e.clientX, clientY: e.clientY, insideStage: false, button: e.button, moved: false };
    propsRef.current.onPointerMove(null, info);
  };

  const onCanvasClick = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    const target = targetForClient(e.clientX, e.clientY);
    if (suppressClickRef.current) {
      // The click the browser fires after a gesture's mouseup: the gesture already handled
      // this press, so swallow it exactly once.
      suppressClickRef.current = false;
      if (suppressTimerRef.current) { window.clearTimeout(suppressTimerRef.current); suppressTimerRef.current = 0; }
      return;
    }
    propsRef.current.onClick(target);
  };

  const onCanvasContextMenu = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    // The shell also has a root-level contextmenu fallback; stop the bubble so a right-click
    // on the canvas cancels exactly one layer (matching the Esc grammar).
    e.stopPropagation();
    dragRef.current = null;
    cancelHoverFlush();
    propsRef.current.onContextMenu();
  };

  const gridFull = gridIsFull(state, gestureKind);
  // The reason chip pins to the live hover target; after a failure with no hover it stays on
  // the failure's target. With neither, it sits above the stage centre.
  const chipTarget = hover ?? failure?.target ?? null;
  const chipLeft = chipTarget ? `clamp(10.5rem, ${chipTarget.px}px, calc(100% - 10.5rem))` : '50%';
  const chipTop = chipTarget ? `max(${chipTarget.py}px, 3.5rem)` : '50%';

  return (
    <div ref={wrapRef} className="relative min-h-0 flex-1" data-workshop-stage data-grid={gridFull ? 'full' : 'quiet'}>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full cursor-pointer"
        onMouseDown={onCanvasMouseDown}
        onMouseMove={onCanvasMouseMove}
        onMouseUp={onCanvasMouseUp}
        onMouseLeave={onCanvasMouseLeave}
        onClick={onCanvasClick}
        onContextMenu={onCanvasContextMenu}
      />

      {/* Canvas-corner toolbar: roof view + overlay lens. Quiet and out of the way. */}
      <div className="absolute right-2 top-2 z-20 flex flex-col items-end gap-1 opacity-90 transition-opacity hover:opacity-100 focus-within:opacity-100">
        <div role="group" aria-label="Roof view" className="flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[color:var(--card)] p-0.5 shadow-[var(--shadow-1)]">
          <span className="inline-flex items-center gap-1 px-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[color:var(--fg-muted)]">
            <Icon name="roof" size={12} /> Roof
          </span>
          {ROOF_OPTIONS.map((o) => (
            <Button
              key={o.id}
              size="sm"
              variant={state.view === o.id ? 'secondary' : 'ghost'}
              active={state.view === o.id}
              data-roof={o.id}
              aria-pressed={state.view === o.id}
              title={o.hint}
              onClick={() => onRoof(o.id)}
            >
              {o.label}
            </Button>
          ))}
        </div>
        <div role="group" aria-label="Overlay" className="flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[color:var(--card)] p-0.5 shadow-[var(--shadow-1)]">
          <span className="inline-flex items-center gap-1 px-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[color:var(--fg-muted)]">
            <Icon name="eye" size={12} /> Overlay
          </span>
          {OVERLAY_OPTIONS.map((o) => (
            <Button
              key={o.id}
              size="sm"
              variant={state.overlay === o.id ? 'secondary' : 'ghost'}
              active={state.overlay === o.id}
              data-overlay={o.id}
              data-net={o.net}
              aria-pressed={state.overlay === o.id}
              title={o.hint}
              onClick={() => onOverlay(o.id)}
            >
              {o.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Site reason chip: pinned above the active target, clamped inside the stage. */}
      {siteReason ? (
        <div
          data-site-reason
          data-reason={siteReason}
          role="status"
          aria-live="polite"
          className="pointer-events-none absolute z-10 flex items-start gap-1.5 rounded-[var(--radius-md)] border border-[color:var(--bad)] bg-[color:var(--card)] px-2 py-1 text-left text-[length:var(--type-xs)] font-semibold leading-snug text-[color:var(--fg)] shadow-[var(--shadow-1)]"
          style={{
            left: chipLeft,
            top: chipTop,
            transform: 'translate(-50%, calc(-100% - 10px))',
            maxWidth: 'min(20rem, calc(100% - 1rem))',
          }}
        >
          <Icon name="warn" size={13} className="mt-px shrink-0 text-[color:var(--bad)]" />
          <span>{siteReason}</span>
        </div>
      ) : null}
    </div>
  );
}
