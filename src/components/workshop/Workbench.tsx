// The animated workbench canvas: draws the house, ghosts, synergy highlights and handles cell clicks.
// Now also shows multi-cell footprint previews, rotation state, edge-mode wall/partition placement,
// and refusal reasons from `game.lastPlaceError`.
import { useCallback, useEffect, useRef } from 'react';
import { EDGE, EDGE_ITEMS, FRAMES, GRID_MAX_W, LOCOS, MOD, DRESSING_DEF } from '../../content/index';
import type { EdgeSide } from '../../content/types';
import { drawDressing } from '../../game/art/vehicle/dressingArt';
import { drawPart } from '../../game/art/vehicle/moduleArt';
import { setSpriteDeviceScale } from '../../game/art/spriteCache';
import { drawTurret } from '../../game/art/vehicle/turretArt';
import type { Game } from '../../game/engine';
import { CELL } from '../../game/engine';
import { dressingSlotPoint } from '../../game/sim/vehicle/dressing';
import { cellX, cellY, coveredCells, fpOf } from '../../game/sim/vehicle/layout';
import { Stats, cellChangeLabel } from '../../game/vehicleStats';
import { drawNetworkOverlay, type NetOverlayMedia } from './networkOverlay';
import { activeCell, benchScale } from './util';

export interface WorkbenchProps {
  game: Game; pick: string | null; pickLocker: boolean; sel: number | null; hover: number | null; preview: { st: Stats } | null;
  rot: number; setRot: (n: number) => void;
  edgeMode: boolean; setEdgeMode: (v: boolean) => void;
  edgePick: string | null; setEdgePick: (id: string | null) => void;
  /** M6 dressing mode: quarter-cell props; mutually exclusive with edge/pick/selection. */
  dressMode: boolean; setDressMode: (v: boolean) => void;
  dressPick: string | null; setDressPick: (id: string | null) => void;
  placeError: string | null; setPlaceError: (msg: string | null) => void;
  siteFocus: number | null; setSiteFocus: (n: number | null) => void;
  /** M5 network overlay medium ('off' draws nothing). */
  net: NetOverlayMedia;
  setPick: (id: string | null) => void; setPickLocker: (v: boolean) => void; setSel: (n: number | null) => void; setHover: (n: number | null) => void; refresh: () => void;
}

const ROT_LABEL: Record<number, string> = { 0: '0°', 1: '90°', 2: '180°', 3: '270°' };

export function Workbench({
  game, pick, pickLocker, sel, hover, preview, rot, setRot, edgeMode, setEdgeMode, edgePick, setEdgePick,
  dressMode, setDressMode, dressPick, setDressPick, placeError, setPlaceError,
  siteFocus, setSiteFocus, net, setPick, setPickLocker, setSel, setHover, refresh,
}: WorkbenchProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ pick, sel });
  stateRef.current = { pick, sel };
  const previewRef = useRef(preview);
  previewRef.current = preview;
  // Overlay medium lives in a ref like the preview: the RAF loop reads it every frame.
  const netRef = useRef(net);
  netRef.current = net;
  const siteFocusRef = useRef<number | null>(siteFocus);
  siteFocusRef.current = siteFocus;
  const edgeModeRef = useRef(edgeMode);
  edgeModeRef.current = edgeMode;
  // Dress mode + chosen prop live in refs too: the RAF loop reads them every frame.
  const dressModeRef = useRef(dressMode);
  dressModeRef.current = dressMode;
  const dressPickRef = useRef(dressPick);
  dressPickRef.current = dressPick;
  const active = (idx: number) => activeCell(game, idx);
  const selDef = sel !== null && game.grid[sel] ? MOD[game.grid[sel]!] : null;

  // Hover lives in a ref: the workbench canvas loop reads it every frame, so the whole
  // React workshop (parts tab, inspector, spec sheet, preview stats) does not re-render at
  // mouse frequency. setHover is flushed at most once per animation frame for the preview.
  const hoverRef = useRef<number | null>(hover);
  hoverRef.current = hover;
  // Mouse position within the house (local units), used for edge-mode boundary targeting.
  const hoverPtRef = useRef({ x: 0, y: 0 });
  const flushRef = useRef(0);
  const flushHover = () => { flushRef.current = 0; setHover(hoverRef.current); };
  useEffect(() => () => { cancelAnimationFrame(flushRef.current); }, []);

  /** Is this boundary on the hull rim (vs. between two active cells)? */
  const isHullBoundary = useCallback((cell: number, side: EdgeSide): boolean => {
    const gx = cellX(cell), gy = cellY(cell);
    return (side === 'n' && gy === 0) || (side === 's' && gy === game.gridH - 1)
      || (side === 'w' && gx === 0) || (side === 'e' && gx === game.gridW - 1);
  }, [game]);

  /**
   * Boundary nearest the point inside cell `idx`, in the canonical form:
   * interior west cell + 'e' / north cell + 's'; hull rims use all four sides.
   */
  const boundaryFromPoint = useCallback((idx: number | null, lx: number, ly: number): { cell: number; side: EdgeSide } | null => {
    if (idx === null) return null;
    const gx = cellX(idx), gy = cellY(idx);
    const p = game.cellLocal(idx);
    const fx = (lx - p.x + CELL / 2) / CELL; // 0..1 across the cell
    const fy = (ly - p.y + CELL / 2) / CELL;
    const dWest = fx, dEast = 1 - fx, dNorth = fy, dSouth = 1 - fy;
    if (dWest <= dEast && dWest <= dNorth && dWest <= dSouth)
      return gx > 0 ? { cell: gy * GRID_MAX_W + (gx - 1), side: 'e' } : { cell: idx, side: 'w' };
    if (dEast <= dWest && dEast <= dNorth && dEast <= dSouth)
      return { cell: idx, side: 'e' };
    if (dNorth <= dWest && dNorth <= dEast && dNorth <= dSouth)
      return gy > 0 ? { cell: (gy - 1) * GRID_MAX_W + gx, side: 's' } : { cell: idx, side: 'n' };
    return { cell: idx, side: 's' };
  }, [game]);

  // canvas workbench
  useEffect(() => {
    const cv = canvasRef.current!, wrap = wrapRef.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const loop = (now: number) => {
      const W = wrap.clientWidth, H = wrap.clientHeight;
      const targetW = Math.floor(W * dpr), targetH = Math.floor(H * dpr);
      if (cv.width !== targetW || cv.height !== targetH) { cv.width = targetW; cv.height = targetH; }
      const t = now / 1000;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // workshop floor
      const g = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, Math.max(W, H) * 0.7);
      g.addColorStop(0, '#2d3a52'); g.addColorStop(1, '#141824');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(127,209,232,0.07)'; ctx.lineWidth = 1;
      for (let x = (W / 2) % 20; x < W; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = (H / 2) % 20; y < H; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      const S = benchScale(game, W, H);
      setSpriteDeviceScale(S * dpr);
      ctx.save();
      ctx.translate(W / 2, H / 2); ctx.scale(S, S);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(2, 3, game.hw + 8, game.hh + 7, 0, 0, Math.PI * 2); ctx.fill();
      game.drawVehicleLocal(ctx, t, { garage: true, speed: 4, cutaway: game.roofMode !== 'closed' });
      const { pick: pk, sel: sl } = stateRef.current;
      const hv = hoverRef.current;
      const pv = previewRef.current;
      const sf = siteFocusRef.current;
      const em = edgeModeRef.current;
      const dm = dressModeRef.current;
      const changes: { idx: number; label: string }[] = [];

      // ---- M5 network overlay: port nubs, connector flow and buffer bars in vehicle-local
      // coordinates. Uses the preview topology while hovering so new couplings show up as
      // cyan "predicted" links before anything is placed. Drawn after the vehicle and before
      // the interaction layers; inert (and invisible) when the medium is 'off'.
      if (netRef.current !== 'off') drawNetworkOverlay(ctx, game, pv ? pv.st : game.st, netRef.current, t);

      // ---- edge layer: draw existing edges + hover boundary target (all four sides) ----
      const strokeBoundary = (cell: number, side: EdgeSide) => {
        const cp = game.cellLocal(cell);
        ctx.beginPath();
        if (side === 'e') { ctx.moveTo(cp.x + CELL / 2, cp.y - CELL / 2); ctx.lineTo(cp.x + CELL / 2, cp.y + CELL / 2); }
        else if (side === 'w') { ctx.moveTo(cp.x - CELL / 2, cp.y - CELL / 2); ctx.lineTo(cp.x - CELL / 2, cp.y + CELL / 2); }
        else if (side === 's') { ctx.moveTo(cp.x - CELL / 2, cp.y + CELL / 2); ctx.lineTo(cp.x + CELL / 2, cp.y + CELL / 2); }
        else { ctx.moveTo(cp.x - CELL / 2, cp.y - CELL / 2); ctx.lineTo(cp.x + CELL / 2, cp.y - CELL / 2); }
        ctx.stroke();
      };
      if (em) {
        for (const e of game.edgeLayer) {
          const def = EDGE[e.id];
          if (!def) continue;
          const cp = game.cellLocal(e.cell);
          ctx.strokeStyle = def.color; ctx.lineWidth = def.kind === 'door' || def.kind === 'window' ? 1.6 : 0.55; ctx.globalAlpha = 0.95;
          strokeBoundary(e.cell, e.side);
          ctx.fillStyle = def.color;
          const bx = e.side === 'e' ? cp.x + CELL / 2 : e.side === 'w' ? cp.x - CELL / 2 : cp.x;
          const by = e.side === 's' ? cp.y + CELL / 2 : e.side === 'n' ? cp.y - CELL / 2 : cp.y;
          ctx.fillRect(bx - 0.6, by - 0.6, 1.2, 1.2);
        }
        ctx.globalAlpha = 1;
        const hb = boundaryFromPoint(hv, hoverPtRef.current.x, hoverPtRef.current.y);
        if (hb) {
          const taken = game.edgeLayer.some((e) => e.cell === hb.cell && e.side === hb.side);
          const hull = isHullBoundary(hb.cell, hb.side);
          const pickDef = edgePick ? EDGE[edgePick] : null;
          const wantsHull = pickDef?.kind === 'door' || pickDef?.kind === 'window';
          const wrong = !!pickDef && wantsHull !== hull;
          ctx.strokeStyle = taken || wrong ? '#f87171' : '#7fd1e8'; ctx.lineWidth = 1; ctx.setLineDash([5, 5]);
          strokeBoundary(hb.cell, hb.side);
          ctx.setLineDash([]);
        }
      }

      // ---- dress mode: quarter guide on the hovered cell + ghost of the chosen prop ----
      if (dm) {
        const dhv = hoverRef.current;
        if (dhv !== null && active(dhv)) {
          const cp = game.cellLocal(dhv);
          const fx = (hoverPtRef.current.x - cp.x) / CELL + 0.5; // 0..1 across the cell
          const fy = (hoverPtRef.current.y - cp.y) / CELL + 0.5;
          if (fx >= 0 && fx < 1 && fy >= 0 && fy < 1) {
            const slot = (fx < 0.5 ? 0 : 1) + (fy < 0.5 ? 0 : 2); // 0=NW 1=NE 2=SW 3=SE
            // faint quarter grid so the four slots read as separate targets
            ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 0.25;
            ctx.beginPath();
            ctx.moveTo(cp.x, cp.y - CELL / 2); ctx.lineTo(cp.x, cp.y + CELL / 2);
            ctx.moveTo(cp.x - CELL / 2, cp.y); ctx.lineTo(cp.x + CELL / 2, cp.y);
            ctx.stroke();
            const q = dressingSlotPoint(game, dhv, slot);
            const occupied = !!game.dressingAt(dhv, slot);
            const ddef = dressPickRef.current ? DRESSING_DEF[dressPickRef.current] : null;
            ctx.save();
            if (occupied) {
              // removal target: soft rose ring + cross, gently pulsing
              ctx.strokeStyle = `rgba(244,114,142,${0.6 + 0.25 * Math.sin(t * 5)})`; ctx.lineWidth = 0.5;
              ctx.beginPath(); ctx.arc(q.x, q.y, CELL / 5, 0, Math.PI * 2); ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(q.x - 1.2, q.y - 1.2); ctx.lineTo(q.x + 1.2, q.y + 1.2);
              ctx.moveTo(q.x + 1.2, q.y - 1.2); ctx.lineTo(q.x - 1.2, q.y + 1.2);
              ctx.stroke();
            } else if (ddef) {
              // ghost of the real prop art about to be placed, pulsing softly inside a colour ring
              ctx.strokeStyle = ddef.color; ctx.lineWidth = 0.4;
              ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 5);
              ctx.beginPath(); ctx.arc(q.x, q.y, CELL / 4, 0, Math.PI * 2); ctx.stroke();
              ctx.globalAlpha = 0.55 + 0.15 * Math.sin(t * 5);
              ctx.translate(q.x, q.y);
              drawDressing(ctx, ddef.id, t, ddef.color);
            } else {
              // nothing picked: a faint dot keeps the slot visible as clickable
              ctx.fillStyle = 'rgba(255,255,255,0.35)';
              ctx.beginPath(); ctx.arc(q.x, q.y, 0.6, 0, Math.PI * 2); ctx.fill();
            }
            ctx.restore();
          }
        }
      }

      for (let gy = 0; gy < game.gridH; gy++) for (let gx = 0; gx < game.gridW; gx++) {
        const idx = gy * GRID_MAX_W + gx;
        const p = game.cellLocal(idx);
        const x = p.x - CELL / 2, y = p.y - CELL / 2;
        const empty = !game.grid[idx];
        if (empty) {
          ctx.setLineDash([1, 1]); ctx.lineWidth = 0.25;
          if (pk) {
            // Pick highlighting uses the site rule: exterior fittings only light up on the
            // hull edge, and cells that won't take the part say so in words, not just colour.
            const fits = game.siteFits(idx, pk);
            ctx.strokeStyle = fits ? 'rgba(110,231,160,0.7)' : 'rgba(255,120,130,0.55)';
            ctx.strokeRect(x + 0.6, y + 0.6, CELL - 1.2, CELL - 1.2);
            if (!fits) {
              ctx.fillStyle = 'rgba(255,190,200,0.95)';
              ctx.font = '700 2.4px ui-rounded, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              ctx.fillText('✕ edge', x + CELL / 2, y + CELL / 2);
            }
          } else {
            ctx.strokeStyle = 'rgba(255,255,255,0.18)';
            ctx.strokeRect(x + 0.6, y + 0.6, CELL - 1.2, CELL - 1.2);
          }
          ctx.setLineDash([]);
        }
        // synergy deltas
        if (pv) {
          const a = game.st.cells.get(idx), b = pv.st.cells.get(idx);
          if (a && b && a.def.id === b.def.id) {
            const sa = a.mul * a.range * a.rate * a.power / a.burn, sb = b.mul * b.range * b.rate * b.power / b.burn;
            if (Math.abs(sb - sa) > 0.01) {
              ctx.fillStyle = sb > sa ? `rgba(110,231,160,${0.25 + 0.15 * Math.sin(t * 6)})` : `rgba(255,100,110,${0.25 + 0.15 * Math.sin(t * 6)})`;
              ctx.fillRect(x, y, CELL, CELL);
            }
            const label = cellChangeLabel(a, b);
            if (label) changes.push({ idx, label });
          }
        }
        if (idx === sl) { ctx.strokeStyle = '#fcd34d'; ctx.lineWidth = 0.6; ctx.strokeRect(x + 0.3, y + 0.3, CELL - 0.6, CELL - 0.6); }
        else if (idx === hv) { ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 0.4; ctx.strokeRect(x + 0.3, y + 0.3, CELL - 0.6, CELL - 0.6); }
        else if (idx === sf) {
          ctx.setLineDash([1.4, 1.4]); ctx.strokeStyle = '#7fd1e8'; ctx.lineWidth = 0.55;
          ctx.strokeRect(x + 0.3, y + 0.3, CELL - 0.6, CELL - 0.6); ctx.setLineDash([]);
        }
      }
      // ghost / footprint preview of the picked or moved part at the hover anchor,
      // coloured green when the whole footprint fits, red when blocked.
      if (!em && !dm && hv !== null && active(hv) && (pk || sl !== null)) {
        const moving = sl !== null;
        const id = moving ? game.grid[sl] : pk;
        if (typeof id !== 'string') return;
        const def = MOD[id];
        if (def && hv !== sl) {
          const fp = fpOf(def, rot);
          const cells = coveredCells(cellX(hv), cellY(hv), fp);
          let fits = true;
          const own = moving ? new Set(coveredCells(cellX(sl), cellY(sl), fpOf(def, game.gridRot[sl] ?? 0))) : null;
          for (const c of cells) {
            const cx = cellX(c), cy = cellY(c);
            if (cx < 0 || cy < 0 || cx >= game.gridW || cy >= game.gridH) { fits = false; break; }
            if (game.grid[c] && !own?.has(c)) { fits = false; }
          }
          const siteOk = fits && game.siteFits(hv, id, rot);
          fits = fits && siteOk;
          // covered-cell highlight
          for (const c of cells) {
            const cp = game.cellLocal(c);
            ctx.fillStyle = fits ? 'rgba(110,231,160,0.30)' : 'rgba(255,90,100,0.42)';
            ctx.fillRect(cp.x - CELL / 2 + 0.35, cp.y - CELL / 2 + 0.35, CELL - 0.7, CELL - 0.7);
          }
          // ghost only when the engine would accept the placement (never on an occupied cell)
          if (fits) {
            const cp = game.cellLocal(hv);
            ctx.save(); ctx.globalAlpha = 0.65 + 0.2 * Math.sin(t * 5); ctx.translate(cp.x, cp.y);
            drawPart(ctx, id, CELL - 0.6, t);
            const w = def.weapon; if (w) drawTurret(ctx, w.kind, 0, 0, CELL - 0.6, t);
            ctx.restore();
          }
        }
      }
      // ghost of the planned part at its reserved fitting site (a work order)
      const goal = game.goal;
      if (goal && goal.kind === 'module' && typeof goal.site === 'number' && game.validSiteFor(goal.site, goal.id) && goal.site !== hv) {
        const p = game.cellLocal(goal.site);
        ctx.save(); ctx.globalAlpha = 0.5 + 0.2 * Math.sin(t * 4); ctx.translate(p.x, p.y);
        ctx.fillStyle = '#fcd34d'; ctx.font = '700 2.6px ui-rounded, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('planned', 0, -CELL / 2 - 2.8);
        ctx.setLineDash([6, 6]); ctx.strokeStyle = '#fcd34d'; ctx.lineWidth = 0.5;
        ctx.strokeRect(-CELL / 2 + 0.3, -CELL / 2 + 0.3, CELL - 0.6, CELL - 0.6);
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.45;
        drawPart(ctx, goal.id, CELL - 0.6, t);
        ctx.fillStyle = '#fcd34d'; ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      // outline of a planned rear alcove: the future rear column attached to the
      // left of the current house, across all rows, labelled so it reads as a
      // room-to-be rather than a ghost part.
      if (goal && goal.kind === 'alcove' && game.gridW < GRID_MAX_W) {
        const left = (-(game.gridW / 2 + 1)) * CELL + 0.4;
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.2 * Math.sin(t * 4);
        ctx.setLineDash([3, 3]); ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 0.5;
        ctx.strokeRect(left, -game.hh + 0.4, CELL - 0.8, game.gridH * CELL - 0.8);
        ctx.setLineDash([]);
        ctx.fillStyle = '#fbbf24'; ctx.font = '700 4px ui-rounded, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('rear alcove', left + CELL / 2, -game.hh - 4);
        ctx.restore();
      }
      // short preview labels at each affected neighbour, above the cells
      for (const ch of changes.slice(0, 8)) {
        const p = game.cellLocal(ch.idx);
        ctx.save();
        ctx.font = '700 2.1px ui-rounded, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const w = ctx.measureText(ch.label).width;
        const lx = p.x, ly = p.y - CELL / 2 - 3.2;
        ctx.fillStyle = 'rgba(18,16,24,0.82)';
        ctx.fillRect(lx - w / 2 - 1, ly - 1.7, w + 2, 3.4);
        ctx.fillStyle = '#fde68a';
        ctx.fillText(ch.label, lx, ly);
        ctx.restore();
      }
      ctx.restore();
      ctx.fillStyle = 'rgba(252,211,77,0.75)'; ctx.font = '700 11px ui-rounded, system-ui'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText('FRONT ➜', W - 12, H / 2);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  // Site-rule hints for the instruction bar: say in words when the hovered cell won't take the part.
  const hoverPlaceBad = !!pick && hover !== null && !game.grid[hover] && active(hover) && !game.siteFits(hover, pick);
  const hoverMoveBad = sel !== null && selDef !== null && hover !== null && sel !== hover && !game.siteFits(hover, selDef.id);

  const cellAt = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const W = r.width, H = r.height;
    const S = benchScale(game, W, H);
    const lx = (e.clientX - r.left - W / 2) / S, ly = (e.clientY - r.top - H / 2) / S;
    const gx = Math.floor(lx / CELL + game.gridW / 2), gy = Math.floor(ly / CELL + game.gridH / 2);
    if (gx < 0 || gy < 0 || gx >= game.gridW || gy >= game.gridH) return null;
    return gy * GRID_MAX_W + gx;
  };

  // Track the raw mouse position for edge-mode boundary targeting.
  const onMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const W = r.width, H = r.height;
    const S = benchScale(game, W, H);
    const lx = (e.clientX - r.left - W / 2) / S, ly = (e.clientY - r.top - H / 2) / S;
    hoverPtRef.current = { x: lx, y: ly };
    const gx = Math.floor(lx / CELL + game.gridW / 2), gy = Math.floor(ly / CELL + game.gridH / 2);
    let idx: number | null = null;
    if (gx >= 0 && gy >= 0 && gx < game.gridW && gy < game.gridH) idx = gy * GRID_MAX_W + gx;
    if (hoverRef.current !== idx) {
      hoverRef.current = idx;
      if (!flushRef.current) flushRef.current = requestAnimationFrame(flushHover);
    }
  };

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    // ---- dress mode: place / remove a quarter-cell prop ----
    if (dressMode) {
      const r = e.currentTarget.getBoundingClientRect();
      const W = r.width, H = r.height;
      const S = benchScale(game, W, H);
      const lx = (e.clientX - r.left - W / 2) / S, ly = (e.clientY - r.top - H / 2) / S;
      const gx = Math.floor(lx / CELL + game.gridW / 2), gy = Math.floor(ly / CELL + game.gridH / 2);
      let idx: number | null = null;
      if (gx >= 0 && gy >= 0 && gx < game.gridW && gy < game.gridH) idx = gy * GRID_MAX_W + gx;
      if (idx === null) { setSel(null); setSiteFocus(null); setPlaceError(null); refresh(); return; }
      const p = game.cellLocal(idx);
      const fx = (lx - p.x) / CELL + 0.5; // 0..1 across the cell
      const fy = (ly - p.y) / CELL + 0.5;
      const slot = (fx < 0.5 ? 0 : 1) + (fy < 0.5 ? 0 : 2); // 0=NW 1=NE 2=SW 3=SE
      if (game.dressingAt(idx, slot)) {
        const ok = game.removeDressing(idx, slot);
        setPlaceError(ok ? null : 'Could not remove that prop.');
      } else if (dressPick) {
        const ok = game.placeDressing(dressPick, idx, slot);
        setPlaceError(ok ? null : game.lastPlaceError ?? 'That prop cannot go there.');
      } else {
        setPlaceError('Pick a prop from the dressing list first.');
      }
      setSel(null); setSiteFocus(null); refresh(); return;
    }

    // ---- edge mode: place on / remove from a cell boundary ----
    if (edgeMode) {
      const r = e.currentTarget.getBoundingClientRect();
      const W = r.width, H = r.height;
      const S = benchScale(game, W, H);
      const lx = (e.clientX - r.left - W / 2) / S, ly = (e.clientY - r.top - H / 2) / S;
      const gx = Math.floor(lx / CELL + game.gridW / 2), gy = Math.floor(ly / CELL + game.gridH / 2);
      let idx: number | null = null;
      if (gx >= 0 && gy >= 0 && gx < game.gridW && gy < game.gridH) idx = gy * GRID_MAX_W + gx;
      const b = boundaryFromPoint(idx, lx, ly);
      if (!b) { setSel(null); setSiteFocus(null); setPlaceError(null); refresh(); return; }
      const taken = game.edgeLayer.some((e2) => e2.cell === b.cell && e2.side === b.side);
      if (taken) {
        const ok = game.removeEdge(b.cell, b.side);
        setPlaceError(ok ? null : game.lastPlaceError ?? 'Could not remove that edge.');
      } else if (edgePick) {
        const ok = game.placeEdge(edgePick, b.cell, b.side);
        setPlaceError(ok ? null : game.lastPlaceError ?? 'That edge cannot be placed there.');
      } else {
        setPlaceError('Pick a door, window, wall, partition, doorway or railing from the edge list first.');
      }
      setSel(null); setSiteFocus(null); refresh(); return;
    }

    const idx = cellAt(e);
    if (idx === null) { setSel(null); setSiteFocus(null); setPlaceError(null); return; }
    const id = game.grid[idx];
    if (sel !== null) {
      if (sel !== idx) {
        const ok = game.moveModule(sel, idx, rot);
        setPlaceError(ok ? null : game.lastPlaceError ?? 'Move refused.');
      }
      setSel(null); setSiteFocus(null); refresh(); return;
    }
    if (pick && !id) {
      const placed = pickLocker ? game.installPart(idx, pick, rot) : game.placeModule(idx, pick, rot);
      if (placed) {
        setSiteFocus(null); setPlaceError(null);
        refresh();
        if (pickLocker && !(game.locker[pick] ?? 0)) { setPick(null); setPickLocker(false); }
        else if (!pickLocker && !game.canAfford(MOD[pick].cost)) setPick(null);
      } else {
        setPlaceError(game.lastPlaceError ?? 'Placement refused.');
        setSiteFocus(idx);
      }
      return;
    }
    if (id) { setSel(idx); setPick(null); setPickLocker(false); setSiteFocus(null); setPlaceError(null); return; }
    // An empty cell click with nothing held selects that fitting so the catalogue can lead
    // with parts that fit its kind of space.
    setSel(null); setSiteFocus(idx); refresh();
  };
  const focusSite = siteFocus !== null && active(siteFocus) && !game.grid[siteFocus] ? siteFocus : null;

  return (
    <div ref={wrapRef} className="relative min-h-[220px] flex-1">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full cursor-pointer" onClick={onClick}
        onMouseMove={onMouseMove}
        onMouseLeave={() => {
          hoverRef.current = null;
          if (!flushRef.current) flushRef.current = requestAnimationFrame(flushHover);
        }}
        onContextMenu={(e) => { e.preventDefault(); if (edgeMode) { setEdgeMode(false); setEdgePick(null); } if (dressMode) { setDressMode(false); setDressPick(null); } setPick(null); setPickLocker(false); setSel(null); setSiteFocus(null); setPlaceError(null); }} />
      <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-black/50 px-2 py-1 text-[11px] text-stone-300">
        {FRAMES.find((f) => f.id === game.frame)?.name} · {LOCOS.find((l) => l.id === game.loco)?.name} · {game.gridW}×{game.gridH}
      </div>
      {(pick || sel !== null || focusSite !== null || edgeMode || dressMode || placeError) && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-xs text-amber-100">
          {placeError ? (
            <span className="text-rose-300">✕ {placeError}</span>
          ) : edgeMode ? (
            <>
              <span className="font-semibold">Edge mode:</span>{' '}
              {edgePick ? <span className="text-stone-200">{EDGE_ITEMS.find((e) => e.id === edgePick)?.name ?? edgePick}</span> : <span className="text-stone-400">pick an edge item</span>}
              : click a boundary to place · click an existing edge to remove · right-click to exit
            </>
          ) : dressMode ? (
            <>
              <span className="font-semibold">Dressing:</span>{' '}
              {dressPick ? <span className="text-stone-200">{DRESSING_DEF[dressPick]?.name ?? dressPick}</span> : <span className="text-stone-400">pick a prop</span>}
              : click a quarter of a cell to place · click a prop to remove · right-click to exit
            </>
          ) : pick ? (
            <>
              Placing <b>{MOD[pick].name}</b> ({ROT_LABEL[rot]}): click an empty cell ·{' '}
              <span className="underline underline-offset-2 hover:text-amber-300 cursor-pointer" onClick={(ev) => { ev.stopPropagation(); setRot((rot + 1) & 3); }}>R to rotate</span>
              · right-click to cancel{hoverPlaceBad ? ' — not that one, it needs a hull-edge spot' : ''}
            </>
          ) : sel !== null ? (
            <>
              Moving <b>{selDef?.name}</b> ({ROT_LABEL[rot]}): click a cell to swap ·{' '}
              <span className="underline underline-offset-2 hover:text-amber-300 cursor-pointer" onClick={(ev) => { ev.stopPropagation(); setRot((rot + 1) & 3); }}>R to rotate</span>
              · right-click to cancel{hoverMoveBad ? ' — that swap doesn’t fit there' : ''}
            </>
          ) : (
            <>Fitting <b>{game.siteName(focusSite!)}</b>: the catalogue leads with parts that fit here · right-click to clear</>
          )}
        </div>
      )}
    </div>
  );
}
