// The animated workbench canvas: draws the house, ghosts, synergy highlights and handles cell clicks.
// Now also shows multi-cell footprint previews, rotation state, edge-mode wall/partition placement,
// and refusal reasons from `game.lastPlaceError`.
import { useCallback, useEffect, useRef } from 'react';
import { EDGE, DRESSING_DEF, GRID_MAX_W, MOD } from '../../content/index';
import type { EdgeSide } from '../../content/types';
import { drawDressing } from '../../game/art/vehicle/dressingArt';
import { drawPart } from '../../game/art/vehicle/moduleArt';
import { setSpriteDeviceScale } from '../../game/art/spriteCache';
import { drawTurret } from '../../game/art/vehicle/turretArt';
import type { Game } from '../../game/engine';
import { CELL } from '../../game/engine';
import { dressingOffsetPoint, dressingPoint, propSpacingOk, snapDressingPos } from '../../game/sim/vehicle/dressing';
import { cellX, cellY, coveredCells, fpOf } from '../../game/sim/vehicle/layout';
import { Stats, cellChangeLabel } from '../../game/vehicleStats';
import { drawNetworkOverlay, type NetOverlayMedia } from './networkOverlay';
import { activeCell, benchScale } from './util';

export interface WorkbenchProps {
  game: Game; pick: string | null; pickLocker: boolean; sel: number | null; hover: number | null; preview: { st: Stats } | null;
  rot: number;
  edgeMode: boolean; setEdgeMode: (v: boolean) => void;
  edgePick: string | null; setEdgePick: (id: string | null) => void;
  /** M6 dressing mode: quarter-cell props; mutually exclusive with edge/pick/selection. */
  dressMode: boolean; setDressMode: (v: boolean) => void;
  dressPick: string | null; setDressPick: (id: string | null) => void;
  setPlaceError: (msg: string | null) => void;
  siteFocus: number | null; setSiteFocus: (n: number | null) => void;
  /** M5 network overlay medium ('off' draws nothing). */
  net: NetOverlayMedia;
  setPick: (id: string | null) => void; setPickLocker: (v: boolean) => void; setSel: (n: number | null) => void; setHover: (n: number | null) => void; refresh: () => void;
}

export function Workbench({
  game, pick, pickLocker, sel, hover, preview, rot, edgeMode, setEdgeMode, edgePick, setEdgePick,
  dressMode, setDressMode, dressPick, setDressPick, setPlaceError,
  siteFocus, setSiteFocus, net, setPick, setPickLocker, setSel, setHover, refresh,
}: WorkbenchProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  // Cached drafting-table background: paper, spotlight, construction marks and title block.
  // Rebuilt only when the stage size or DPR changes (never per frame).
  const bgRef = useRef<{ cv: HTMLCanvasElement; w: number; h: number; dpr: number } | null>(null);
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
      // Drafting-table surface: warm paper, one soft spotlight, faint construction marks,
      // registration marks and a small drawing-sheet title block. Cached per stage size.
      const bg = bgRef.current;
      if (!bg || bg.w !== W || bg.h !== H || bg.dpr !== dpr) {
        const cv = bg?.cv ?? document.createElement('canvas');
        cv.width = Math.max(1, Math.floor(W * dpr)); cv.height = Math.max(1, Math.floor(H * dpr));
        const c = cv.getContext('2d')!;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.fillStyle = '#F4EBDD'; c.fillRect(0, 0, W, H);
        const rg = c.createRadialGradient(W * 0.5, H * 0.46, Math.min(W, H) * 0.06, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
        rg.addColorStop(0, 'rgba(255,251,242,0.95)'); rg.addColorStop(0.55, 'rgba(244,235,221,0.5)'); rg.addColorStop(1, 'rgba(208,191,163,0.55)');
        c.fillStyle = rg; c.fillRect(0, 0, W, H);
        c.strokeStyle = 'rgba(46,36,24,0.055)'; c.lineWidth = 1;
        for (let x = (W / 2) % 24; x < W; x += 24) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
        for (let y = (H / 2) % 24; y < H; y += 24) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
        c.strokeStyle = 'rgba(46,36,24,0.16)'; c.lineWidth = 1;
        for (const [mx, my] of [[26, 26], [W - 26, 26], [26, H - 26], [W - 26, H - 26]] as [number, number][]) {
          c.beginPath(); c.moveTo(mx - 7, my); c.lineTo(mx + 7, my); c.moveTo(mx, my - 7); c.lineTo(mx, my + 7); c.stroke();
          c.beginPath(); c.arc(mx, my, 4.5, 0, Math.PI * 2); c.stroke();
        }
        bgRef.current = { cv, w: W, h: H, dpr };
      }
      ctx.drawImage(bgRef.current!.cv, 0, 0, W, H);
      const S = benchScale(game, W, H);
      setSpriteDeviceScale(S * dpr);
      ctx.save();
      ctx.translate(W / 2, H / 2); ctx.scale(S, S);
      ctx.fillStyle = 'rgba(46,36,24,0.16)'; ctx.beginPath(); ctx.ellipse(2.2, 3.2, game.hw + 8, game.hh + 7, 0, 0, Math.PI * 2); ctx.fill();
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
          ctx.globalAlpha = 0.85; ctx.strokeStyle = 'rgba(244,235,221,0.9)'; ctx.lineWidth = def.kind === 'door' || def.kind === 'window' ? 2.6 : 1.4;
          strokeBoundary(e.cell, e.side);
          ctx.strokeStyle = def.color; ctx.lineWidth = def.kind === 'door' || def.kind === 'window' ? 1.5 : 0.65;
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
          ctx.strokeStyle = taken || wrong ? '#c75b3f' : '#5b7b8c'; ctx.lineWidth = 1; ctx.setLineDash([5, 5]);
          strokeBoundary(hb.cell, hb.side);
          ctx.setLineDash([]);
        }
      }

      // ---- dress mode: ghost of the chosen prop at the snapped free position ----
      if (dm) {
        const dhv = hoverRef.current;
        if (dhv !== null && active(dhv)) {
          const cp = game.cellLocal(dhv);
          const fx = (hoverPtRef.current.x - cp.x) / CELL + 0.5; // 0..1 across the cell
          const fy = (hoverPtRef.current.y - cp.y) / CELL + 0.5;
          if (fx >= 0 && fx < 1 && fy >= 0 && fy < 1) {
            // M2 free positions: the pointer maps to a tile-local offset from the cell centre.
            const off = snapDressingPos(fx - 0.5, fy - 0.5);
            const q = dressingOffsetPoint(game, dhv, off.x, off.y);
            const hit = game.dressingAt(dhv, off.x, off.y);
            const hitPt = hit ? dressingPoint(game, hit) : null;
            const ddef = dressPickRef.current ? DRESSING_DEF[dressPickRef.current] : null;
            const fits = !hit && !!ddef && propSpacingOk(game, dhv, off.x, off.y);
            ctx.save();
            if (hitPt) {
              // removal target: soft rose ring + cross over the prop itself, gently pulsing
              ctx.strokeStyle = `rgba(199,91,63,${0.65 + 0.25 * Math.sin(t * 5)})`; ctx.lineWidth = 0.5;
              ctx.beginPath(); ctx.arc(hitPt.x, hitPt.y, CELL / 5, 0, Math.PI * 2); ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(hitPt.x - 1.2, hitPt.y - 1.2); ctx.lineTo(hitPt.x + 1.2, hitPt.y + 1.2);
              ctx.moveTo(hitPt.x + 1.2, hitPt.y - 1.2); ctx.lineTo(hitPt.x - 1.2, hitPt.y + 1.2);
              ctx.stroke();
            } else if (ddef) {
              // ghost of the real prop art about to be placed, pulsing softly inside a colour ring
              ctx.strokeStyle = fits ? ddef.color : '#c75b3f'; ctx.lineWidth = 0.4;
              ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 5);
              ctx.beginPath(); ctx.arc(q.x, q.y, CELL / 4, 0, Math.PI * 2); ctx.stroke();
              if (fits) {
                ctx.globalAlpha = 0.55 + 0.15 * Math.sin(t * 5);
                ctx.translate(q.x, q.y);
                drawDressing(ctx, ddef.id, t, ddef.color);
              }
            } else {
              // nothing picked: a faint dot keeps the spot visible as clickable
              ctx.fillStyle = 'rgba(46,36,24,0.4)';
              ctx.beginPath(); ctx.arc(q.x, q.y, 0.6, 0, Math.PI * 2); ctx.fill();
            }
            ctx.restore();
          }
        }
      }

      // The grid is quiet by default and appears only while a part is in hand, a move is
      // armed, or edge/dress mode is active (scale.md: hides the grid except while placing).
      const showGrid = !!pk || sl !== null || em || dm;
      for (let gy = 0; gy < game.gridH; gy++) for (let gx = 0; gx < game.gridW; gx++) {
        const idx = gy * GRID_MAX_W + gx;
        const p = game.cellLocal(idx);
        const x = p.x - CELL / 2, y = p.y - CELL / 2;
        const empty = !game.grid[idx];
        if (empty && showGrid) {
          ctx.setLineDash([1, 1]); ctx.lineWidth = 0.25;
          if (pk) {
            // Fit uses the site rule: valid targets glow sage; the rest stay quiet.
            const fits = game.siteFits(idx, pk);
            if (fits) {
              ctx.strokeStyle = 'rgba(124,154,98,0.9)';
              ctx.fillStyle = 'rgba(124,154,98,0.10)';
              ctx.fillRect(x + 0.5, y + 0.5, CELL - 1.0, CELL - 1.0);
            } else {
              ctx.strokeStyle = 'rgba(46,36,24,0.12)';
            }
          } else {
            ctx.strokeStyle = 'rgba(46,36,24,0.18)';
          }
          ctx.strokeRect(x + 0.6, y + 0.6, CELL - 1.2, CELL - 1.2);
          ctx.setLineDash([]);
        }
        // synergy deltas
        if (pv) {
          const a = game.st.cells.get(idx), b = pv.st.cells.get(idx);
          if (a && b && a.def.id === b.def.id) {
            const sa = a.mul * a.range * a.rate * a.power / a.burn, sb = b.mul * b.range * b.rate * b.power / b.burn;
            if (Math.abs(sb - sa) > 0.01) {
              ctx.fillStyle = sb > sa ? `rgba(124,154,98,${0.26 + 0.14 * Math.sin(t * 6)})` : `rgba(199,91,63,${0.26 + 0.14 * Math.sin(t * 6)})`;
              ctx.fillRect(x, y, CELL, CELL);
            }
            const label = cellChangeLabel(a, b);
            if (label) changes.push({ idx, label });
          }
        }
        if (idx === sl) { ctx.strokeStyle = '#b8792a'; ctx.lineWidth = 0.65; ctx.strokeRect(x + 0.3, y + 0.3, CELL - 0.6, CELL - 0.6); }
        else if (idx === hv) { ctx.strokeStyle = 'rgba(46,36,24,0.72)'; ctx.lineWidth = 0.4; ctx.strokeRect(x + 0.3, y + 0.3, CELL - 0.6, CELL - 0.6); }
        else if (idx === sf) {
          ctx.setLineDash([1.4, 1.4]); ctx.strokeStyle = '#5b7b8c'; ctx.lineWidth = 0.6;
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
            ctx.fillStyle = fits ? 'rgba(124,154,98,0.28)' : 'rgba(199,91,63,0.34)';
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
        ctx.fillStyle = '#8a5a20'; ctx.font = '700 2.6px ui-rounded, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('planned', 0, -CELL / 2 - 2.8);
        ctx.setLineDash([6, 6]); ctx.strokeStyle = '#b8792a'; ctx.lineWidth = 0.55;
        ctx.strokeRect(-CELL / 2 + 0.3, -CELL / 2 + 0.3, CELL - 0.6, CELL - 0.6);
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.5;
        drawPart(ctx, goal.id, CELL - 0.6, t);
        ctx.fillStyle = '#b8792a'; ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      // outline of a planned rear alcove: the future rear column attached to the
      // left of the current house, across all rows, labelled so it reads as a
      // room-to-be rather than a ghost part.
      if (goal && goal.kind === 'alcove' && game.gridW < GRID_MAX_W) {
        const left = (-(game.gridW / 2 + 1)) * CELL + 0.4;
        ctx.save();
        ctx.globalAlpha = 0.55 + 0.2 * Math.sin(t * 4);
        ctx.setLineDash([3, 3]); ctx.strokeStyle = '#b8792a'; ctx.lineWidth = 0.6;
        ctx.strokeRect(left, -game.hh + 0.4, CELL - 0.8, game.gridH * CELL - 0.8);
        ctx.setLineDash([]);
        ctx.fillStyle = '#8a5a20'; ctx.font = '700 4px ui-rounded, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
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
        ctx.fillStyle = 'rgba(244,235,221,0.94)';
        ctx.fillRect(lx - w / 2 - 1, ly - 1.7, w + 2, 3.4);
        ctx.strokeStyle = 'rgba(46,36,24,0.25)'; ctx.lineWidth = 0.25; ctx.strokeRect(lx - w / 2 - 1, ly - 1.7, w + 2, 3.4);
        ctx.fillStyle = '#6a4a20';
        ctx.fillText(ch.label, lx, ly);
        ctx.restore();
      }
      ctx.restore();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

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
    // ---- dress mode: place / remove a prop at a free tile-local position ----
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
      // M2 free positions: the click is a tile-local offset from the cell centre, gently snapped.
      const off = snapDressingPos(fx - 0.5, fy - 0.5);
      const hit = game.dressingAt(idx, off.x, off.y);
      if (hit) {
        const ok = game.removeDressing(game.dressing.indexOf(hit));
        setPlaceError(ok ? null : 'Could not remove that prop.');
      } else if (dressPick) {
        const ok = game.placeDressing(dressPick, idx, off.x, off.y);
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
  return (
    <div
      ref={wrapRef}
      className="relative min-h-0 flex-1"
      data-workshop-stage
      data-grid={pick || sel !== null || edgeMode || dressMode ? 'full' : 'quiet'}
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full cursor-pointer" onClick={onClick}
        onMouseMove={onMouseMove}
        onMouseLeave={() => {
          hoverRef.current = null;
          if (!flushRef.current) flushRef.current = requestAnimationFrame(flushHover);
        }}
        onContextMenu={(e) => { e.preventDefault(); if (edgeMode) { setEdgeMode(false); setEdgePick(null); } if (dressMode) { setDressMode(false); setDressPick(null); } setPick(null); setPickLocker(false); setSel(null); setSiteFocus(null); setPlaceError(null); }} />
    </div>
  );
}
