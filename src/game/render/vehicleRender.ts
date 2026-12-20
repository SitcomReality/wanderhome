// Draws the house in vehicle-local space. Shared by the world view and the Workshop workbench.
//
// M3 physical vehicle rendering:
//   - continuous deck (frameArt.drawFrame, drawn once per frame, no per-cell canvases)
//   - footprint/rotation-aware parts (respect def.footprint + g.gridRot; rotate art about footprint centre)
//   - internal Y-sort: deck, then parts/driver/cat/edges sorted by world base Y, then closed roof/shell
//   - edge layer segments on cell boundaries (EDGE_ITEMS), sorted by world Y
//   - exterior shell/roof with cutaway policy (garage cutaway by default; g.roofMode overrides;
//     auto fades between closed while moving/zoomed-out and cutaway when parked/docked/zoomed-in/driver)
import type { Game } from '../engine';
import { CELL, TAU } from '../core/constants';
import { drawAvatar } from '../art/vehicle/avatarArt';
import { drawLoco } from '../art/vehicle/locoArt';
import { drawHouseExtras } from '../art/vehicle/houseArt';
import { drawFrame, drawCutawayWalls, drawFrameOverlay } from '../art/vehicle/frameArt';
import { drawPart, drawMultiPart, partSeed } from '../art/vehicle/moduleArt';
import { drawCat } from '../art/vehicle/catArt';
import { drawDressing } from '../art/vehicle/dressingArt';
import { skyState } from '../art/palette';
import { meta } from '../family/meta';
import { EDGE_ITEMS, DRESSING_DEF } from '../../content/index';
import { dressingSlotPoint } from '../sim/vehicle/dressing';
import { angDiff } from '../core/math';
import { C } from '../art/primitives';

export type { PartOpts } from '../art/parts';

interface DrawItem { worldY: number; draw: () => void; }

/** Per-view roof fade state — visual only, no gameplay side effects. World and the
 *  Workshop can draw in the same frame, so they must not fight over one lerp value. */
const roofFades = { world: { cur: 1, lastT: 0 }, garage: { cur: 0, lastT: 0 } };

/** Target roof opacity: 1 = fully closed, 0 = fully cutaway/hidden. */
function roofOpacityTarget(g: Game, cutaway: boolean, garage: boolean): number {
  // Manual preference wins in both views; auto keeps the Workshop as the cutaway working view.
  if (g.roofMode === 'closed') return 1;
  if (g.roofMode === 'cutaway') return 0;
  if (garage) return cutaway ? 0 : 0.15;
  if (cutaway) return 0;
  // auto: closed while moving or zoomed out; cutaway when parked/docked/zoomed-in/driver-controlled
  const moving = g.speedNow > 1;
  const lowZoom = g.cam.zoom < 2.5;
  const parked = g.parked || g.docked !== null;
  const zoomedIn = g.cam.zoom >= 3.5;
  const driverControlled = g.manual;
  if (moving || lowZoom) return 1;
  if (parked || zoomedIn || driverControlled) return 0;
  return 1;
}

/** Smoothly lerped roof opacity (short fade, no abrupt switches while driving). */
function roofOpacity(g: Game, cutaway: boolean, garage: boolean, t: number): number {
  const target = roofOpacityTarget(g, cutaway, garage);
  // The Workshop's toggle is a direct view switch; the world keeps the short travel fade.
  if (garage) return target;
  const state = roofFades.world;
  const dt = state.lastT ? Math.min(0.1, t - state.lastT) : 0;
  state.cur += (target - state.cur) * Math.min(1, dt * 2.5);
  state.lastT = t;
  return Math.min(1, Math.max(0, state.cur));
}

function shade(hex: string, frac: number): string {
  const m = hex.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (!m) return hex;
  const t = (v: string) => Math.round(Math.min(255, Math.max(0, parseInt(v, 16) * (1 + frac))));
  return `#${t(m[1]).toString(16).padStart(2, '0')}${t(m[2]).toString(16).padStart(2, '0')}${t(m[3]).toString(16).padStart(2, '0')}`;
}

/** Contact shading under a tall part: a dark ellipse at its base. */
function contactShade(ctx: C, w: number) {
  const rx = Math.max(0.5, w * 0.5), ry = Math.max(0.5, 1.0);
  ctx.fillStyle = 'rgba(0,0,0,0.17)';
  ctx.beginPath(); ctx.ellipse(0, w * 0.42, rx, ry, 0, 0, TAU); ctx.fill();
}

/** Draw one edge-layer segment on a cell boundary, in vehicle-local space. */
function drawEdgeItem(ctx: C, e: { id: string; cell: number; side: 'e' | 's' }, g: Game, cs: number) {
  const def = EDGE_ITEMS.find((d) => d.id === e.id);
  if (!def) return;
  const p = g.cellLocal(e.cell);
  const col = def.color;
  const thick = cs * 0.14;
  const half = cs / 2;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (e.side === 'e') {
    ctx.translate(half, 0); // vertical boundary between this cell and its east neighbour
    if (def.kind === 'doorway') {
      ctx.fillStyle = col;
      ctx.fillRect(-thick, -half + 1, thick * 2, cs - 2); // frame posts, open middle
      ctx.fillRect(-thick, -half + 1, thick * 2, 1); ctx.fillRect(-thick, half - 2, thick * 2, 1);
    } else if (def.kind === 'railing') {
      ctx.fillStyle = col; ctx.fillRect(-thick * 0.6, -half + 1, thick * 1.2, cs - 2); // low rail
      for (let yy = -half + 1.5; yy < half; yy += cs * 0.5) { ctx.beginPath(); ctx.arc(0, yy, thick * 0.8, 0, TAU); ctx.fill(); }
    } else {
      ctx.fillStyle = col; ctx.fillRect(-thick, -half, thick * 2, cs); // solid wall/partition
    }
  } else {
    ctx.translate(0, half); // horizontal boundary between this cell and its south neighbour
    if (def.kind === 'doorway') {
      ctx.fillStyle = col;
      ctx.fillRect(-half + 1, -thick, cs - 2, thick * 2);
      ctx.fillRect(-half + 1, -thick, 1, thick * 2); ctx.fillRect(half - 2, -thick, 1, thick * 2);
    } else if (def.kind === 'railing') {
      ctx.fillStyle = col; ctx.fillRect(-half + 1, -thick * 0.6, cs - 2, thick * 1.2);
      for (let xx = -half + 1.5; xx < half; xx += cs * 0.5) { ctx.beginPath(); ctx.arc(xx, 0, thick * 0.8, 0, TAU); ctx.fill(); }
    } else {
      ctx.fillStyle = col; ctx.fillRect(-half, -thick, cs, thick * 2); // solid wall/partition
    }
  }
  ctx.restore();
}

/** Exterior shell / roof. Drawn after the Y-sorted interior so it sits on top. */
function drawShell(ctx: C, g: Game, t: number, opacity: number) {
  const hw = g.hw, hh = g.hh;
  const cs = CELL;
  const pad = 4.5;
  const sky = skyState(g.time);
  const night = 1 - sky.daylightVisual;
  const layout = g.layout;
  const roofBase = '#6b5a4a';
  const roofLight = shade(roofBase, 0.35);
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.fillStyle = roofBase;
  ctx.beginPath(); ctx.roundRect(-hw - pad, -hh - pad, hw * 2 + pad * 2, hh * 2 + pad * 2, cs * 0.5); ctx.fill();
  // ridge (front-to-back since +x is front)
  ctx.fillStyle = roofLight;
  ctx.fillRect(-hw + 1, -1, hw * 2 - 2, 1.1);
  // corner posts
  ctx.fillStyle = shade(roofBase, -0.25);
  const cp = cs * 0.5;
  for (const [x, y] of [[-hw - pad + 1, -hh - pad + 1], [hw + pad - 1 - cp, -hh - pad + 1], [-hw - pad + 1, hh + pad - 1 - cp], [hw + pad - 1 - cp, hh + pad - 1 - cp]]) {
    ctx.fillRect(x, y, cp, cp);
  }
  ctx.restore();

  if (opacity <= 0.05) return; // fully open: no roof body

  const hotParts = layout ? layout.anchors.filter((a) => !!a.def.tags?.includes('hot') || !!a.def.burns || a.def.id === 'smelter' || a.def.id === 'kiln') : [];
  const chimneyHints = layout ? layout.anchors.filter((a) => a.def.shell?.roofDetails?.includes('chimney')) : [];

  // Chimneys from hot parts / shell hints (protrude above the roof).
  const chimneys: { x: number; y: number }[] = [];
  const addChimney = (idx: number, dx: number, dy: number) => {
    const p = g.cellLocal(idx);
    chimneys.push({ x: p.x + dx, y: p.y + dy });
  };
  for (const a of chimneyHints) addChimney(a.idx, 1.5, -2.2);
  for (const a of hotParts) {
    const already = chimneys.some((c) => Math.abs(c.x - (g.cellLocal(a.idx).x + 1.5)) < 2 && Math.abs(c.y - (g.cellLocal(a.idx).y - 2.2)) < 2);
    if (!already) addChimney(a.idx, 1.5, -2.2);
  }
  ctx.save(); ctx.globalAlpha = opacity;
  ctx.fillStyle = '#4a3a30';
  for (const c of chimneys) {
    ctx.fillRect(c.x - 0.9, c.y - 4.2, 1.8, 4.2);
    ctx.fillStyle = '#6a5a50'; ctx.fillRect(c.x - 1.4, c.y - 4.8, 2.8, 1.1); ctx.fillStyle = '#4a3a30';
    // smoke from hot chimneys
    const hot = hotParts.some((a) => {
      const p = g.cellLocal(a.idx);
      return Math.abs(p.x - c.x) < 2.5 && Math.abs(p.y - c.y) < 3;
    });
    if (hot) {
      const p = (((t * 0.3 + c.x * 0.1) % 1) + 1) % 1; // c.x can be negative; keep the phase 0..1
      ctx.fillStyle = `rgba(232,228,220,${0.3 * (1 - p)})`;
      ctx.beginPath(); ctx.arc(c.x + Math.sin(t * 1.2 + c.x) * 0.5, c.y - 4.8 - p * 6, 0.7 + p * 1.4, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();

  // Mast / flag / balloon / vent hints from shell details.
  ctx.save(); ctx.globalAlpha = opacity;
  const mastHints = layout ? layout.anchors.filter((a) => a.def.shell?.roofDetails?.includes('mast')) : [];
  for (const a of mastHints) {
    const p = g.cellLocal(a.idx);
    ctx.fillStyle = '#3a2a1a'; ctx.fillRect(p.x - 0.25, p.y - 7, 0.5, 7);
    const w = Math.sin(t * 5) * 0.8;
    ctx.fillStyle = '#e74c3c'; ctx.beginPath(); ctx.moveTo(p.x, p.y - 7); ctx.lineTo(p.x - 4, p.y - 6.2 + w); ctx.lineTo(p.x, p.y - 5); ctx.fill();
  }
  const balloonHints = layout ? layout.anchors.filter((a) => a.def.shell?.roofDetails?.includes('balloon') || a.def.id === 'balloon') : [];
  for (const a of balloonHints) {
    const p = g.cellLocal(a.idx);
    const bob = Math.sin(t * 1.5) * 0.3;
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.beginPath(); ctx.arc(p.x + 1.5, p.y - 5 + bob, 4.2, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(p.x, p.y - 5 + bob);
    for (let i = 0; i < 4; i++) { ctx.fillStyle = i % 2 ? '#e85d75' : '#ffd166'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 4, (i / 4) * TAU, ((i + 1) / 4) * TAU); ctx.fill(); }
    ctx.restore();
  }
  const ventHints = layout ? layout.anchors.filter((a) => a.def.shell?.roofDetails?.includes('vent')) : [];
  for (const a of ventHints) {
    const p = g.cellLocal(a.idx);
    ctx.fillStyle = '#5a656c'; ctx.beginPath(); ctx.arc(p.x, p.y - 3, 1.1, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 0.4; ctx.beginPath(); ctx.arc(p.x, p.y - 3, 1.1, 0, TAU); ctx.stroke();
  }
  ctx.restore();

  // Window frames + night glow on the shell sides (window/door cells).
  ctx.save();
  ctx.globalAlpha = opacity;
  const glow = sky.emissionStrength * 0.5 * night;
  for (const e of (g.st?.cells ? g.st.cells.values() : [])) {
    const def = e.def; if (!def) continue;
    if (def.id !== 'window' && def.id !== 'door') continue;
    const p = g.cellLocal(e.idx);
    // place frame on the nearest side wall based on cell position
    const sideX = p.x < 0 ? -hw - pad + 1 : p.x > 0 ? hw + pad - 3 : 0;
    const sideY = p.y < 0 ? -hh - pad + 1 : p.y > 0 ? hh + pad - 3 : 0;
    if (sideX) {
      ctx.fillStyle = '#3a2a20'; ctx.fillRect(sideX, p.y - 1.6, 3, 3.2);
      if (glow > 0.05) { ctx.fillStyle = '#ffe9a8'; ctx.globalAlpha = opacity * glow * 0.9; ctx.fillRect(sideX + 0.5, p.y - 1.1, 2, 2.2); }
    } else if (sideY) {
      ctx.fillStyle = '#3a2a20'; ctx.fillRect(p.x - 1.6, sideY, 3.2, 3);
      if (glow > 0.05) { ctx.fillStyle = '#ffe9a8'; ctx.globalAlpha = opacity * glow * 0.9; ctx.fillRect(p.x - 1.1, sideY + 0.5, 2.2, 2); }
    }
  }
  ctx.restore();

  // Door step / awning at the door cell (front exterior).
  for (const e of (g.st?.cells ? g.st.cells.values() : [])) {
    const def = e.def; if (!def || def.id !== 'door') continue;
    const p = g.cellLocal(e.idx);
    ctx.save();
    ctx.fillStyle = '#5a4a3a'; ctx.fillRect(p.x - 2, p.y + 2, 4, 1.6); // step
    ctx.fillStyle = shade('#6b5a4a', 0.3); ctx.fillRect(p.x - 2.4, p.y - 0.4, 4.8, 2.4); // awning
    ctx.restore();
  }

  // Hitch at the front (+x edge).
  ctx.save();
  ctx.fillStyle = '#4a3a30';
  ctx.fillRect(hw + pad - 2.6, -1.2, 2.6, 2.4);
  ctx.fillStyle = '#6a5a50'; ctx.fillRect(hw + pad - 3.2, -1.8, 3.8, 3.6);
  ctx.restore();
}

/** Shell base: low cutaway walls drawn *behind* the Y-sorted interior so parts
 *  read as inside the room when the roof is faded/open. */
export function drawShellBase(ctx: C, g: Game, opacity: number) {
  if (opacity >= 0.9) return;
  ctx.save(); ctx.globalAlpha = (1 - opacity) * 0.95;
  drawCutawayWalls(ctx, g.gridW, g.gridH, CELL);
  ctx.restore();
}

/** Draws the vehicle in its own local space (origin = centre, +x = front). Shared by world + garage. */
export function drawVehicleLocal(g: Game, ctx: C, t: number, opts: { garage?: boolean; speed?: number; cutaway?: boolean } = {}) {
  const hw = g.hw, hh = g.hh;
  const speed = opts.speed ?? g.speedNow;
  const garage = !!opts.garage;
  const cutaway = !!opts.cutaway;

  drawLoco(ctx, g.loco, hw, hh, t, speed);
  const wind = g.wind() * g.openness(g.world.terrainAt(g.v.x, g.v.y));
  const v = g.v;
  const layout = g.layout;
  const cs = CELL;

  const roof = roofOpacity(g, cutaway, garage, t);

  ctx.save();
  // M6 light chassis personality: a small lean into turns and a frame-specific suspension
  // wobble at speed. Purely visual; it never feeds back into handling.
  if (!garage && g.loco !== 'hover') {
    const flex = g.frame === 'f_timber' ? 1 : g.frame === 'f_glass' ? 0.55 : 0.8;
    const turn = Math.max(-1, Math.min(1, angDiff(g.steerAngle, g.v.angle) / 0.45));
    ctx.rotate(turn * 0.018 * flex * Math.min(1, speed / 6));
    ctx.translate(0, Math.sin(t * 7.5) * 0.075 * flex * Math.min(1, speed / 10));
  }
  if (!garage && speed > 2 && g.loco !== 'hover') ctx.translate(0, Math.sin(t * 18) * 0.25);
  if (g.loco === 'hover') ctx.translate(0, -1.5 + Math.sin(t * 3) * 0.6);

  // ---- 1. Continuous deck (drawn once per frame) ----
  drawFrame(ctx, g.frame, g.gridW, g.gridH, cs);

  // ---- 2. Shell base (low cutaway walls behind the sorted interior) ----
  drawShellBase(ctx, g, roof);

  // ---- 3. Build Y-sorted draw items (parts, edges, driver, cat) ----
  const items: DrawItem[] = [];

  // Parts: one item per anchor, footprint- and rotation-aware.
  const anchors = layout ? layout.anchors : (() => {
    const out: { idx: number; id: string; def: { id: string; [k: string]: unknown }; x: number; y: number; rot: number; fp: { w: number; h: number } }[] = [];
    for (const e of g.st.cells.values()) {
      const d = e.def; if (!d) continue;
      out.push({ idx: e.idx, id: d.id, def: d as any, x: 0, y: 0, rot: 0, fp: { w: 1, h: 1 } });
    }
    return out;
  })();

  for (const a of anchors) {
    const p = g.cellLocal(a.idx);
    const fx = ((a.fp.w - 1) / 2) * cs;
    const fy = ((a.fp.h - 1) / 2) * cs;
    const cx = p.x + fx, cy = p.y + fy;
    const world = g.toWorld(cx, cy);
    const multi = a.fp.w > 1 || a.fp.h > 1;
    const tall = !!(a.def as any).height && (a.def as any).height >= 2;

    const overhang = (a.def as any).tags?.includes('edge') ? (() => {
      // edge tools overhang the hull outward from centre
      const ox = p.x < 0 ? -cs * 0.3 : p.x > 0 ? cs * 0.3 : 0;
      const oy = p.y < 0 ? -cs * 0.3 : p.y > 0 ? cs * 0.3 : 0;
      return { x: ox, y: oy };
    })() : { x: 0, y: 0 };

    items.push({
      worldY: world.y,
      draw: () => {
        ctx.save();
        ctx.translate(p.x + overhang.x, p.y + overhang.y);
        ctx.translate(fx, fy);
        if (a.rot) ctx.rotate((((a.rot % 4) + 4) % 4) * TAU / 4);
        if (multi) {
          const s = { v: partSeed(a.idx, a.id) };
          drawMultiPart(ctx, a.id, a.fp.w, a.fp.h, a.def as any, t, s);
        } else {
          drawPart(ctx, a.id, cs - 0.6, t, { wind });
        }
        if (tall) contactShade(ctx, cs);
        ctx.restore();
        // M5 status lamp: a small coloured dot above the part (hidden under a closed roof,
        // just like the machinery itself). Green = running, amber = throttled, red = starved.
        const net = g.network.parts[a.idx];
        if (net) {
          let sev = 0;
          for (const key of ['power', 'heat', 'fuel'] as const) {
            const stt = net[key];
            if (!stt) continue;
            sev = Math.max(sev, stt.severity === 'bad' ? 3 : stt.severity === 'warn' ? 2 : stt.severity === 'ok' ? 1 : 0);
          }
          if (sev > 0) {
            const lx = cx - (a.fp.w * cs) / 2 + 1.3, ly = cy - (a.fp.h * cs) / 2 + 1.3;
            ctx.save(); ctx.translate(lx, ly);
            if (sev === 3) ctx.globalAlpha = 0.7 + 0.3 * Math.sin(t * 7);
            ctx.fillStyle = 'rgba(10,12,16,0.7)'; ctx.beginPath(); ctx.arc(0, 0, 1.35, 0, TAU); ctx.fill();
            ctx.fillStyle = sev === 3 ? '#ff6b6b' : sev === 2 ? '#ffd166' : '#58d68d';
            ctx.beginPath(); ctx.arc(0, 0, 0.85, 0, TAU); ctx.fill();
            ctx.restore();
          }
        }
      },
    });
  }

  // Edge layer segments on cell boundaries.
  for (const e of g.edgeLayer) {
    const ep = g.cellLocal(e.cell);
    const mid = e.side === 'e' ? { x: ep.x + cs / 2, y: ep.y } : { x: ep.x, y: ep.y + cs / 2 };
    const w = g.toWorld(mid.x, mid.y);
    items.push({
      worldY: w.y,
      draw: () => drawEdgeItem(ctx, e, g, cs),
    });
  }

  // Quarter-cell dressing props (stat-free, independent of the functional grid).
  for (const d of g.dressing) {
    const def = DRESSING_DEF[d.id];
    if (!def) continue;
    const p = dressingSlotPoint(g, d.cell, d.slot);
    const w = g.toWorld(p.x, p.y + 1.4);
    items.push({
      worldY: w.y,
      draw: () => {
        ctx.save();
        ctx.translate(p.x, p.y);
        drawDressing(ctx, d.id, t, def.color);
        ctx.restore();
      },
    });
  }

  // Driver (g.av) — sorted by world base Y.
  if (g.av.inside && (!garage || cutaway)) {
    const world = g.toWorld(g.av.lx, g.av.ly + 2.5);
    items.push({
      worldY: world.y,
      draw: () => {
        drawAvatar(ctx, g.av.lx, g.av.ly + 2.5, g.av.facing, g.av.walk, g.av.flash > 0, 0.72, g.av.sitting, t, g.driverGoal?.pose ?? '');
        if (g.av.vignette) {
          ctx.save(); ctx.font = '4px ui-rounded, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillStyle = 'rgba(20,16,24,0.55)'; ctx.beginPath(); ctx.arc(g.av.lx + 5.5, g.av.ly - 6.5, 3.4, 0, TAU); ctx.fill();
          ctx.fillStyle = '#fff3d6'; ctx.fillText(g.av.vignette, g.av.lx + 5.5, g.av.ly - 6.2);
          ctx.restore();
        }
      },
    });
  }

  // Owned cat agent — same Y-sort as the parts and driver; a cat on a perch sorts at its top.
  if (g.cat.ready && meta.cat) {
    const cat = g.cat;
    const world = g.toWorld(cat.x, cat.y + (cat.onPerch ? 2.4 : 1.5));
    items.push({
      worldY: world.y,
      draw: () => drawCat(ctx, cat, t, meta.cat!.color),
    });
  }

  // ---- 3. Internal Y-sort by world base Y, then draw ----
  items.sort((a, b) => a.worldY - b.worldY);
  for (const it of items) it.draw();

  // ---- 4. Closed roof / shell (on top of the sorted interior) ----
  drawShell(ctx, g, t, roof);

  // M5 completion flourish: lamps wake in sequence along the deck (additive, ephemeral).
  if (g.flourishT > 0 && g.flourishCells.length) {
    const elapsed = 2.6 - g.flourishT;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < g.flourishCells.length; i++) {
      const idx = g.flourishCells[i];
      const p = g.cellLocal(idx);
      const dtl = elapsed - i * 0.11;
      if (dtl <= 0 || dtl >= 0.95) continue;
      const a = Math.sin(Math.PI * (dtl / 0.95)) * 0.55;
      ctx.fillStyle = `rgba(255,225,150,${a.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(p.x, p.y - 2, 3.5 + a * 3, 0, TAU); ctx.fill();
      ctx.fillStyle = `rgba(127,227,212,${(a * 0.6).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(p.x, p.y - 2, 1.5 + a * 1.6, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // Hull cosmetics (paint, trinket, flag) — exterior, always on top.
  drawHouseExtras(ctx, g, t);

  // M6 expansion staging: bolts, plating strips and a highlighted new bay (short, cosmetic).
  if (g.expandFxT > 0) {
    const a = Math.min(1, g.expandFxT / 0.45);
    ctx.save();
    ctx.globalAlpha = a;
    const cells: number[] = [];
    if (g.expandFxDir === 'w') for (let y = 0; y < g.gridH; y++) cells.push(g.cellIndex(0, y));
    else for (let x = 0; x < g.gridW; x++) cells.push(g.cellIndex(x, g.gridH - 1));
    for (const cell of cells) {
      const p = g.cellLocal(cell);
      ctx.fillStyle = 'rgba(255,209,102,0.10)';
      ctx.fillRect(p.x - cs / 2 + 0.4, p.y - cs / 2 + 0.4, cs - 0.8, cs - 0.8);
      ctx.strokeStyle = 'rgba(255,209,102,0.55)';
      ctx.lineWidth = 0.35;
      ctx.setLineDash([1.1, 1.1]);
      ctx.strokeRect(p.x - cs / 2 + 0.4, p.y - cs / 2 + 0.4, cs - 0.8, cs - 0.8);
      ctx.setLineDash([]);
      ctx.fillStyle = '#e8b84a';
      for (const [dx, dy] of [[-cs * 0.36, -cs * 0.36], [cs * 0.36, -cs * 0.36], [-cs * 0.36, cs * 0.36], [cs * 0.36, cs * 0.36]]) {
        ctx.beginPath(); ctx.arc(p.x + dx, p.y + dy, 0.75, 0, TAU); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.fillRect(p.x - cs * 0.36, p.y - cs * 0.36, 0.5, cs * 0.72);
    }
    ctx.restore();
  }

  // Existing vehicle status overlays (unchanged behaviour).
  if (!garage) {
    if (v.flash > 0) { ctx.fillStyle = `rgba(255,80,80,${v.flash * 4})`; ctx.fillRect(-hw - 1.5, -hh - 1.5, hw * 2 + 3, hh * 2 + 3); }
    if (v.invulnT > 0 && Math.sin(t * 12) > 0) { ctx.strokeStyle = 'rgba(127,209,232,0.7)'; ctx.lineWidth = 0.8; ctx.strokeRect(-hw - 3, -hh - 3, hw * 2 + 6, hh * 2 + 6); }
    if (g.st.shield * g.shieldPower > 0 && v.shieldT <= 0) { ctx.strokeStyle = `rgba(90,209,230,${0.25 + 0.15 * Math.sin(t * 4)})`; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.ellipse(0, 0, hw + 6, hh + 6, 0, 0, TAU); ctx.stroke(); }
  }
  ctx.restore();

  // Glass-dome overlay (outside the main save/restore, as before).
  drawFrameOverlay(ctx, g.frame, g.gridW, g.gridH, cs);
}
