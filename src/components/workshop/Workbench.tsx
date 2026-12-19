// The animated workbench canvas: draws the house, ghosts, synergy highlights and handles cell clicks.
import { useEffect, useRef } from 'react';
import { FRAMES, GRID_MAX_W, LOCOS, MOD } from '../../content/index';
import { drawPart } from '../../game/art/vehicle/moduleArt';
import { setSpriteDeviceScale } from '../../game/art/spriteCache';
import { drawTurret } from '../../game/art/vehicle/turretArt';
import type { Game } from '../../game/engine';
import { CELL } from '../../game/engine';
import { Stats, cellChangeLabel } from '../../game/vehicleStats';
import { activeCell, benchScale } from './util';

export interface WorkbenchProps {
  game: Game; pick: string | null; pickLocker: boolean; sel: number | null; hover: number | null; preview: { st: Stats } | null;
  siteFocus: number | null; setSiteFocus: (n: number | null) => void;
  setPick: (id: string | null) => void; setPickLocker: (v: boolean) => void; setSel: (n: number | null) => void; setHover: (n: number | null) => void; refresh: () => void;
}
export function Workbench({ game, pick, pickLocker, sel, hover, preview, siteFocus, setSiteFocus, setPick, setPickLocker, setSel, setHover, refresh }: WorkbenchProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef({ pick, sel });
  stateRef.current = { pick, sel };
  const previewRef = useRef(preview);
  previewRef.current = preview;
  const siteFocusRef = useRef<number | null>(siteFocus);
  siteFocusRef.current = siteFocus;
  const active = (idx: number) => activeCell(game, idx);
  const selDef = sel !== null && game.grid[sel] ? MOD[game.grid[sel]!] : null;

  // Hover lives in a ref: the workbench canvas loop reads it every frame, so the whole
  // React workshop (parts tab, inspector, spec sheet, preview stats) does not re-render at
  // mouse frequency. setHover is flushed at most once per animation frame for the preview.
  const hoverRef = useRef<number | null>(hover);
  hoverRef.current = hover;
  const flushRef = useRef(0);
  const flushHover = () => { flushRef.current = 0; setHover(hoverRef.current); };
  useEffect(() => () => { cancelAnimationFrame(flushRef.current); }, []);

  // canvas workbench
  useEffect(() => {
    const cv = canvasRef.current!, wrap = wrapRef.current!;
    const ctx = cv.getContext('2d')!;
    let raf = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const loop = (now: number) => {
      const W = wrap.clientWidth, H = wrap.clientHeight;
      // Round before comparing/assigning: fractional DPR targets (e.g. 1.25×) can make
      // W*dpr never equal the integer backing size, resetting the context every frame.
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
      game.drawVehicleLocal(ctx, t, { garage: true, speed: 4, cutaway: true });
      const { pick: pk, sel: sl } = stateRef.current;
      const hv = hoverRef.current;
      const pv = previewRef.current;
      const sf = siteFocusRef.current;
      const changes: { idx: number; label: string }[] = [];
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
      // ghost of pick / moved part — only where the site rule would accept it
      if (hv !== null && active(hv)) {
        const moving = sl !== null ? game.grid[sl] : null;
        const ghost = moving ? (game.siteFits(hv, moving) ? moving : null) : pk && !game.grid[hv] && game.siteFits(hv, pk) ? pk : null;
        if (ghost && sl !== hv) {
          const p = game.cellLocal(hv);
          ctx.save(); ctx.globalAlpha = 0.65 + 0.2 * Math.sin(t * 5); ctx.translate(p.x, p.y);
          drawPart(ctx, ghost, CELL - 0.6, t);
          const w = MOD[ghost]?.weapon; if (w) drawTurret(ctx, w.kind, 0, 0, CELL - 0.6, t);
          ctx.restore();
        }
      }
      // ghost of the planned part at its reserved fitting site (a work order)
      // drawn distinctly from a picked-part ghost: dashed amber outline, a
      // centre marker and a "planned" label above the cell.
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
  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const idx = cellAt(e);
    if (idx === null) { setSel(null); setSiteFocus(null); return; }
    const id = game.grid[idx];
    if (sel !== null) {
      if (sel !== idx) game.moveModule(sel, idx);
      setSel(null); setSiteFocus(null); refresh(); return;
    }
    if (pick && !id) {
      const placed = pickLocker ? game.installPart(idx, pick) : game.placeModule(idx, pick);
      if (placed) {
        setSiteFocus(null);
        refresh();
        if (pickLocker && !(game.locker[pick] ?? 0)) { setPick(null); setPickLocker(false); }
        else if (!pickLocker && !game.canAfford(MOD[pick].cost)) setPick(null);
      } else {
        setSiteFocus(idx);
      }
      return;
    }
    if (id) { setSel(idx); setPick(null); setPickLocker(false); setSiteFocus(null); return; }
    // An empty cell click with nothing held selects that fitting so the catalogue can lead
    // with parts that fit its kind of space.
    setSel(null); setSiteFocus(idx); refresh();
  };
  const focusSite = siteFocus !== null && active(siteFocus) && !game.grid[siteFocus] ? siteFocus : null;

  return (
    <div ref={wrapRef} className="relative min-h-[220px] flex-1">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full cursor-pointer" onClick={onClick}
        onMouseMove={(e) => {
          const idx = cellAt(e);
          if (hoverRef.current !== idx) {
            hoverRef.current = idx;
            if (!flushRef.current) flushRef.current = requestAnimationFrame(flushHover);
          }
        }}
        onMouseLeave={() => {
          hoverRef.current = null;
          if (!flushRef.current) flushRef.current = requestAnimationFrame(flushHover);
        }}
        onContextMenu={(e) => { e.preventDefault(); setPick(null); setPickLocker(false); setSel(null); setSiteFocus(null); }} />
      <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-black/50 px-2 py-1 text-[11px] text-stone-300">
        {FRAMES.find((f) => f.id === game.frame)?.name} · {LOCOS.find((l) => l.id === game.loco)?.name} · {game.gridW}×{game.gridH}
      </div>
      {(pick || sel !== null || focusSite !== null) && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-xs text-amber-100">
          {pick ? <>Placing <b>{MOD[pick].name}</b>: click an empty cell{hoverPlaceBad ? ' — not that one, it needs a hull-edge spot' : ''} · right-click to cancel</>
            : sel !== null ? <>Moving <b>{selDef?.name}</b>: click a cell to swap{hoverMoveBad ? ' — that swap doesn’t fit there' : ''} · right-click to cancel</>
              : <>Fitting <b>{game.siteName(focusSite!)}</b>: the catalogue leads with parts that fit here · right-click to clear</>}
        </div>
      )}
    </div>
  );
}
