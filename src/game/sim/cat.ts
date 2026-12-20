// The owned cat as a real agent on the deck (M4). Persistent identity lives in meta.cat;
// everything here is transient. The cat walks the coarse deck graph (respecting cat-blocking
// edges), makes visible jump arcs onto/off scored perches, and loafs/grooms/sleeps/pounces
// between trips. It never teleports after its initial placement; layout changes make it hop
// off with a `!` if its perch or floor spot disappears.
import type { Game } from '../engine';
import { meta } from '../family/meta';
import { CELL } from '../core/constants';
import { EDGE } from '../../content/index';
import type { ModuleDef } from '../../content/types';
import { skyState } from '../art/palette';
import {
  anchorLocalCell, boundaryBetween, cellIndex, cellX, cellY, localToCell,
  type Layout,
} from './vehicle/layout';

export type CatMode = 'walk' | 'jump' | 'loaf' | 'groom' | 'sleep' | 'pounce' | 'idle';

/** A cat perch candidate in active-deck space. */
export interface PerchRef {
  anchor: number;
  cell: number;
  x: number; y: number;   // vehicle-local centre of the perch cell
  height: number;
  score: number;          // authored score
}

export interface CatJump {
  sx: number; sy: number;
  ex: number; ey: number;
  t: number; dur: number;
  h: number;
  toPerch: PerchRef | null;
}

export interface CatState {
  ready: boolean;
  x: number; y: number;      // vehicle-local floor position
  z: number;                 // elevation above the floor (jump/pounce arc)
  facing: number;
  mode: CatMode;
  modeT: number;
  bubble: string;
  bubbleT: number;
  alertT: number;
  onPerch: boolean;
  perchAnchor: number | null;
  perchCell: number | null;
  layoutRev: number;
  path: { x: number; y: number }[] | null;
  pathI: number;
  pendingPerch: PerchRef | null;
  standCell: number | null;
  jump: CatJump | null;
  planT: number;
  pounceT: number;
}

export function createCatState(): CatState {
  return {
    ready: false, x: 0, y: 0, z: 0, facing: Math.PI / 2, mode: 'idle', modeT: 0.5,
    bubble: '', bubbleT: 0, alertT: 0, onPerch: false, perchAnchor: null, perchCell: null,
    layoutRev: -1, path: null, pathI: 0, pendingPerch: null, standCell: null, jump: null,
    planT: 0, pounceT: 8,
  };
}

// ---------------------------------------------------------------- small geometry helpers

function layoutOf(g: Game): Layout {
  return g.layoutCache ?? g.recomputeLayout();
}

function cellCenter(layout: Layout, cell: number): { x: number; y: number } {
  return {
    x: (cellX(cell) - (layout.w - 1) / 2) * CELL,
    y: (cellY(cell) - (layout.h - 1) / 2) * CELL,
  };
}

function catWalkable(layout: Layout, cell: number): boolean {
  if (cell < 0) return false;
  const x = cellX(cell), y = cellY(cell);
  if (x < 0 || y < 0 || x >= layout.w || y >= layout.h) return false;
  return layout.walkableAt(x, y) !== 'block';
}

function cardinalNeighbors(layout: Layout, cell: number): number[] {
  const x = cellX(cell), y = cellY(cell);
  const out: number[] = [];
  if (x > 0) out.push(cellIndex(x - 1, y));
  if (x < layout.w - 1) out.push(cellIndex(x + 1, y));
  if (y > 0) out.push(cellIndex(x, y - 1));
  if (y < layout.h - 1) out.push(cellIndex(x, y + 1));
  return out;
}

function catBlockedEdges(g: Game): Set<string> {
  const out = new Set<string>();
  for (const e of g.edgeLayer) {
    const def = EDGE[e.id];
    if (def && def.blocksCat) out.add(`${e.cell}|${e.side}`);
  }
  return out;
}

/** BFS over cat-walkable cells, honouring cat-blocking edges. */
function catBfs(layout: Layout, start: number, blocked: ReadonlySet<string>): { dist: Map<number, number>; prev: Map<number, number> } {
  const dist = new Map<number, number>(), prev = new Map<number, number>();
  if (!catWalkable(layout, start)) return { dist, prev };
  dist.set(start, 0);
  const q = [start];
  for (let qi = 0; qi < q.length; qi++) {
    const cur = q[qi];
    for (const next of cardinalNeighbors(layout, cur)) {
      if (dist.has(next) || !catWalkable(layout, next)) continue;
      const key = boundaryBetween(cur, next, layout.w, layout.h);
      if (key && blocked.has(key)) continue;
      dist.set(next, dist.get(cur)! + 1);
      prev.set(next, cur);
      q.push(next);
    }
  }
  return { dist, prev };
}

function reconstruct(prev: Map<number, number>, start: number, goal: number): number[] {
  const out = [goal];
  let cur = goal;
  while (cur !== start) {
    const p = prev.get(cur);
    if (p === undefined) return [];
    out.push(p);
    cur = p;
  }
  out.reverse();
  return out;
}

// ---------------------------------------------------------------- perches

function perchesOf(layout: Layout): PerchRef[] {
  const byKey = new Map<string, PerchRef>();
  for (const a of layout.anchors) {
    if (!a.def.climbable || !a.def.perch?.length) continue;
    for (const p of a.def.perch) {
      const cell = anchorLocalCell(a, p.x, p.y);
      const c = cellCenter(layout, cell);
      const key = `${a.idx}:${cell}`;
      const existing = byKey.get(key);
      if (existing) existing.score = Math.max(existing.score, p.score);
      else byKey.set(key, { anchor: a.idx, cell, x: c.x, y: c.y, height: a.def.height ?? 1, score: p.score });
    }
  }
  return [...byKey.values()];
}

function perchValid(layout: Layout, ref: { anchor: number; cell: number }): boolean {
  return perchesOf(layout).some((p) => p.anchor === ref.anchor && p.cell === ref.cell);
}

function samePerch(a: { anchor: number; cell: number } | null | undefined, b: { anchor: number; cell: number } | null | undefined): boolean {
  return !!a && !!b && a.anchor === b.anchor && a.cell === b.cell;
}

/** Floor cells from which the cat can launch onto / leap down from this perch. */
function standCellsForPerch(layout: Layout, perch: PerchRef): number[] {
  const out: number[] = [];
  if (catWalkable(layout, perch.cell)) out.push(perch.cell);
  for (const n of cardinalNeighbors(layout, perch.cell)) if (catWalkable(layout, n) && !out.includes(n)) out.push(n);
  return out;
}

function isHot(def: ModuleDef): boolean {
  return !!def.tags?.includes('hot') || !!def.burns || def.id === 'hearth' || def.id === 'hottub';
}

function anchorCenter(layout: Layout, a: { x: number; y: number; fp: { w: number; h: number } }): { x: number; y: number } {
  return {
    x: (a.x + (a.fp.w - 1) / 2 - (layout.w - 1) / 2) * CELL,
    y: (a.y + (a.fp.h - 1) / 2 - (layout.h - 1) / 2) * CELL,
  };
}

function nearWindow(layout: Layout, x: number, y: number): boolean {
  for (const a of layout.anchors) {
    const win = a.def.id === 'window' || (a.def.stations ?? []).some((s) => s.kind === 'window');
    if (!win) continue;
    const ac = anchorCenter(layout, a);
    if (Math.hypot(ac.x - x, ac.y - y) <= CELL * 2.6) return true;
  }
  return false;
}

/** Score one perch by authored weight, warmth/coolness, sun, quiet, elevation and driver closeness. */
function scorePerch(g: Game, layout: Layout, perch: PerchRef, night: number, day: number): number {
  let score = perch.score;
  for (const a of layout.anchors) {
    const ac = anchorCenter(layout, a);
    const d = Math.hypot(ac.x - perch.x, ac.y - perch.y);
    const f = 1 / (1 + d / CELL);
    const def = a.def;
    if (isHot(def)) score += 7 * f * (0.55 + 1.35 * night);
    if (def.tags?.includes('cold')) score += 4 * f * 0.6 * day;
    if (def.tags?.includes('noisy')) score -= 6 * f;
    if (def.tags?.includes('quiet')) score += 2 * f;
  }
  score += day * ((nearWindow(layout, perch.x, perch.y) ? 3.5 : 0) + perch.height * 0.3);
  score += perch.height * 2.4;
  if (g.av.inside) score += 4 / (1 + Math.hypot(g.av.lx - perch.x, g.av.ly - perch.y) / 18);
  return score;
}

function bestByKey(a: { score: number; perch: PerchRef }, b: { score: number; perch: PerchRef }): boolean {
  if (Math.abs(a.score - b.score) > 1e-9) return a.score > b.score;
  if (a.perch.anchor !== b.perch.anchor) return a.perch.anchor < b.perch.anchor;
  return a.perch.cell < b.perch.cell;
}

interface PerchPlan {
  perch: PerchRef;
  from: number;
  stand: number;
  score: number;
  path: number[];
}

/**
 * Pick the best reachable perch. When the cat is on a perch, `from` is a cat-walkable floor
 * cell beside the current perch that can reach the winner (the cat first leaps down there).
 */
function planBestPerch(g: Game, layout: Layout, state: CatState): PerchPlan | null {
  const perches = perchesOf(layout);
  if (!perches.length) return null;
  const blocked = catBlockedEdges(g);
  const starts: number[] = [];
  if (state.onPerch) {
    const cur = perches.find((p) => samePerch(p, { anchor: state.perchAnchor ?? -1, cell: state.perchCell ?? -1 }));
    if (!cur) return null;
    for (const s of standCellsForPerch(layout, cur)) starts.push(s);
  } else {
    const cell = localToCell(state.x, state.y, layout.w, layout.h);
    if (cell === null || !catWalkable(layout, cell)) return null;
    starts.push(cell);
  }
  if (!starts.length) return null;
  const day = skyState(g.time).daylightVisual;
  const night = 1 - day;
  let best: PerchPlan | null = null;
  for (const from of starts) {
    const { dist, prev } = catBfs(layout, from, blocked);
    for (const perch of perches) {
      const cands = standCellsForPerch(layout, perch).filter((c) => dist.has(c));
      if (!cands.length) continue;
      let stand = cands[0];
      for (const c of cands) if (dist.get(c)! < dist.get(stand)!) stand = c;
      const score = scorePerch(g, layout, perch, night, day);
      const plan: PerchPlan = { perch, from, stand, score, path: reconstruct(prev, from, stand) };
      if (!best || bestByKey(plan, best)) best = plan;
    }
  }
  return best;
}

function planPathToPerch(g: Game, layout: Layout, state: CatState, perch: PerchRef): { points: { x: number; y: number }[]; stand: number } | null {
  const cell = localToCell(state.x, state.y, layout.w, layout.h);
  if (cell === null || !catWalkable(layout, cell)) return null;
  const { dist, prev } = catBfs(layout, cell, catBlockedEdges(g));
  const cands = standCellsForPerch(layout, perch).filter((c) => dist.has(c));
  if (!cands.length) return null;
  let stand = cands[0];
  for (const c of cands) if (dist.get(c)! < dist.get(stand)!) stand = c;
  const cells = reconstruct(prev, cell, stand);
  const points = cells.map((c) => cellCenter(layout, c));
  // If the cat is already at the centre of the first cell, no need to walk to it.
  if (points.length && Math.hypot(points[0].x - state.x, points[0].y - state.y) < 0.3) points.shift();
  return { points, stand };
}

function nearestCatCell(layout: Layout, x: number, y: number): number | null {
  let best: number | null = null, bd = Infinity;
  for (let cy = 0; cy < layout.h; cy++) for (let cx = 0; cx < layout.w; cx++) {
    const cell = cellIndex(cx, cy);
    if (!catWalkable(layout, cell)) continue;
    const d = (cx - (layout.w - 1) / 2) * CELL - x;
    const e = (cy - (layout.h - 1) / 2) * CELL - y;
    const dd = d * d + e * e;
    if (dd < bd) { bd = dd; best = cell; }
  }
  return best;
}

// ---------------------------------------------------------------- state transitions

function clearTravel(state: CatState) {
  state.path = null; state.pathI = 0; state.standCell = null;
}

function startJump(state: CatState, ex: number, ey: number, toPerch: PerchRef | null, alert: boolean, height: number, dur: number) {
  state.jump = { sx: state.x, sy: state.y, ex, ey, t: 0, dur, h: height, toPerch };
  state.z = 0;
  state.mode = 'jump';
  state.modeT = dur;
  if (state.onPerch) {
    state.onPerch = false;
    state.perchAnchor = null;
    state.perchCell = null;
  }
  if (alert) {
    state.alertT = 1.2;
    state.bubble = '!';
    state.bubbleT = 1.2;
  }
}

/** Hop to the nearest cat-walkable floor cell (layout invalidation). Not a teleport. */
function hopToSafe(state: CatState, layout: Layout, alert: boolean) {
  const safe = nearestCatCell(layout, state.x, state.y);
  state.pendingPerch = null;
  clearTravel(state);
  state.onPerch = false;
  state.perchAnchor = null;
  state.perchCell = null;
  if (safe === null) {
    state.jump = null;
    state.z = 0;
    state.mode = 'idle';
    state.modeT = 0.3;
    return;
  }
  const p = cellCenter(layout, safe);
  const d = Math.hypot(p.x - state.x, p.y - state.y);
  startJump(state, p.x, p.y, null, alert, 2.1, Math.max(0.35, Math.min(0.9, 0.32 + d * 0.012)));
  state.planT = 0;
}

function chooseRestMode(g: Game, state: CatState, layout: Layout, onPerch: boolean) {
  const day = skyState(g.time).daylightVisual;
  const night = 1 - day;
  let hot = false;
  if (onPerch && state.perchAnchor !== null) {
    const a = layout.anchorByIdx.get(state.perchAnchor);
    hot = !!a && isHot(a.def);
  }
  const r = Math.random();
  const pSleep = 0.18 + night * 0.32 + (onPerch && hot ? 0.15 : 0);
  state.mode = r < pSleep ? 'sleep' : r < pSleep + 0.34 ? 'loaf' : 'groom';
  state.modeT = 4 + Math.random() * 6;
  if (onPerch) {
    if (hot && Math.random() < 0.45) { state.bubble = '♨️'; state.bubbleT = 2.2; }
    else if (day > 0.55 && nearWindow(layout, state.x, state.y) && Math.random() < 0.4) { state.bubble = '☀️'; state.bubbleT = 2.2; }
  }
}

function initCat(g: Game, state: CatState, layout: Layout) {
  state.ready = true;
  state.layoutRev = g.layoutRev;
  state.path = null; state.pathI = 0; state.pendingPerch = null; state.standCell = null;
  state.jump = null; state.z = 0; state.alertT = 0; state.bubble = ''; state.bubbleT = 0;
  state.facing = Math.PI / 2;
  const perches = perchesOf(layout);
  const day = skyState(g.time).daylightVisual;
  const night = 1 - day;
  let best: { score: number; perch: PerchRef } | null = null;
  for (const perch of perches) {
    if (!standCellsForPerch(layout, perch).length) continue;
    const cand = { score: scorePerch(g, layout, perch, night, day), perch };
    if (!best || bestByKey(cand, best)) best = cand;
  }
  if (best) {
    state.onPerch = true;
    state.perchAnchor = best.perch.anchor;
    state.perchCell = best.perch.cell;
    state.x = best.perch.x;
    state.y = best.perch.y;
  } else {
    state.onPerch = false;
    state.perchAnchor = null;
    state.perchCell = null;
    const cell = nearestCatCell(layout, 0, 0);
    if (cell !== null) {
      const c = cellCenter(layout, cell);
      state.x = c.x; state.y = c.y;
    } else {
      state.x = 0; state.y = 0;
    }
  }
  state.mode = 'idle';
  state.modeT = 0.4 + Math.random() * 1.2;
  state.planT = 5 + Math.random() * 7;
  state.pounceT = 8 + Math.random() * 8;
}

/** React to a rebuilt layout: never leave the cat inside a solid cell or on a removed perch. */
function onLayoutChange(g: Game, state: CatState, layout: Layout) {
  state.layoutRev = g.layoutRev;
  if (state.jump) {
    let bad = false;
    if (state.jump.toPerch) {
      if (!perchValid(layout, state.jump.toPerch)) bad = true;
    } else {
      const cell = localToCell(state.jump.ex, state.jump.ey, layout.w, layout.h);
      if (cell === null || !catWalkable(layout, cell)) bad = true;
    }
    if (bad) hopToSafe(state, layout, true);
    state.planT = 0;
    return;
  }
  if (state.onPerch) {
    const ref = { anchor: state.perchAnchor ?? -1, cell: state.perchCell ?? -1 };
    if (!perchValid(layout, ref)) {
      hopToSafe(state, layout, true);
      state.planT = 0;
      return;
    }
    // Still valid: re-score soon (a newly placed part may be a better perch).
    state.planT = 0;
    return;
  }
  const cell = localToCell(state.x, state.y, layout.w, layout.h);
  if (cell === null || !catWalkable(layout, cell)) {
    hopToSafe(state, layout, true);
    state.planT = 0;
    return;
  }
  // The cat's floor cell is still fine, but its route may not be: re-plan from here.
  state.pendingPerch = null;
  clearTravel(state);
  if (state.mode === 'walk') { state.mode = 'idle'; state.modeT = 0.2; }
  state.planT = 0;
}

function advanceJump(state: CatState, dt: number) {
  const j = state.jump;
  if (!j) return;
  j.t += dt;
  const p = Math.min(1, j.t / j.dur);
  state.x = j.sx + (j.ex - j.sx) * p;
  state.y = j.sy + (j.ey - j.sy) * p;
  state.z = j.h * Math.sin(Math.PI * p);
  state.facing = Math.atan2(j.ey - j.sy, j.ex - j.sx);
  if (p >= 1) {
    state.x = j.ex; state.y = j.ey; state.z = 0;
    state.jump = null;
    state.mode = 'idle';
    state.modeT = 0.2;
    if (j.toPerch) {
      state.onPerch = true;
      state.perchAnchor = j.toPerch.anchor;
      state.perchCell = j.toPerch.cell;
      state.pendingPerch = null;
      clearTravel(state);
      state.planT = 6 + Math.random() * 8;
    } else {
      state.onPerch = false;
      state.perchAnchor = null;
      state.perchCell = null;
      state.planT = Math.min(state.planT, 0.5);
      if (!state.pendingPerch) state.planT = 0;
    }
  }
}

/** Walk along state.path; returns true while still walking. */
function advanceWalk(layout: Layout, state: CatState, dt: number): boolean {
  const path = state.path;
  if (!path || state.pathI >= path.length) return false;
  const cell = localToCell(state.x, state.y, layout.w, layout.h);
  const slow = cell !== null && layout.walkableAt(cellX(cell), cellY(cell)) === 'slow';
  let remaining = 11 * (slow ? 0.7 : 1) * dt;
  while (remaining > 1e-6 && state.pathI < path.length) {
    const wp = path[state.pathI];
    const dx = wp.x - state.x, dy = wp.y - state.y, d = Math.hypot(dx, dy);
    if (d < 0.02) { state.pathI++; continue; }
    const step = Math.min(remaining, d);
    state.x += (dx / d) * step;
    state.y += (dy / d) * step;
    remaining -= step;
    state.facing = Math.atan2(dy, dx);
    if (step >= d - 1e-6) state.pathI++;
  }
  state.mode = 'walk';
  return state.pathI < path.length;
}

function updateRest(g: Game, state: CatState, layout: Layout, dt: number, onPerch: boolean) {
  if (state.mode === 'walk' || state.mode === 'jump') { state.mode = 'idle'; state.modeT = 0.15; }
  if (state.mode === 'idle') {
    if (state.modeT > 0) {
      state.modeT -= dt;
      if (state.modeT > 0) return;
    }
    chooseRestMode(g, state, layout, onPerch);
    return;
  }
  // resting: loaf / groom / sleep
  state.modeT -= dt;
  if (state.modeT <= 0) { state.mode = 'idle'; state.modeT = 0.25; return; }
  // occasional pounce on the floor between rests
  if (!onPerch && state.pounceT <= 0) {
    state.pounceT = 9 + Math.random() * 14;
    state.mode = 'pounce';
    state.modeT = 0.45;
  }
}

// ---------------------------------------------------------------- per-frame update

export function updateCat(g: Game, state: CatState, dt: number): void {
  if (!meta.cat) { state.ready = false; return; }
  const layout = layoutOf(g);
  if (!state.ready) { initCat(g, state, layout); return; }
  if (state.layoutRev !== g.layoutRev) onLayoutChange(g, state, layout);

  if (state.alertT > 0) state.alertT = Math.max(0, state.alertT - dt);
  if (state.bubbleT > 0) {
    state.bubbleT = Math.max(0, state.bubbleT - dt);
    if (state.bubbleT === 0 && state.bubble === '!') state.bubble = '';
  }

  if (state.jump) { advanceJump(state, dt); return; }

  if (state.mode === 'pounce') {
    state.modeT -= dt;
    const p = Math.min(1, Math.max(0, 1 - state.modeT / 0.45));
    state.z = 0.55 * Math.sin(Math.PI * p);
    if (state.modeT <= 0) { state.z = 0; state.mode = 'idle'; state.modeT = 0.25; }
    return;
  }
  if (state.z !== 0) state.z = 0;

  state.planT -= dt;
  state.pounceT -= dt;

  if (state.onPerch) {
    if (state.planT <= 0) {
      state.planT = 7 + Math.random() * 9;
      const plan = planBestPerch(g, layout, state);
      if (plan && !samePerch(plan.perch, { anchor: state.perchAnchor ?? -1, cell: state.perchCell ?? -1 })) {
        state.pendingPerch = plan.perch;
        clearTravel(state);
        const cur = perchesOf(layout).find((p) => samePerch(p, { anchor: state.perchAnchor ?? -1, cell: state.perchCell ?? -1 }));
        const h = 1.2 + (cur?.height ?? 1) * 0.6;
        const dest = cellCenter(layout, plan.from);
        const d = Math.hypot(dest.x - state.x, dest.y - state.y);
        startJump(state, dest.x, dest.y, null, false, h, Math.max(0.32, Math.min(0.65, 0.3 + d * 0.012)));
        return;
      }
    }
    updateRest(g, state, layout, dt, true);
    return;
  }

  // ---- on the floor ----
  if (state.pendingPerch) {
    const target = state.pendingPerch;
    if (!perchValid(layout, target)) {
      state.pendingPerch = null;
      clearTravel(state);
      state.planT = 0.6;
    } else {
      if (!state.path) {
        const plan = planPathToPerch(g, layout, state, target);
        if (!plan) {
          state.pendingPerch = null;
          state.planT = 1.5;
          clearTravel(state);
        } else {
          state.path = plan.points;
          state.pathI = 0;
          state.standCell = plan.stand;
        }
      }
      if (state.path && state.pathI < state.path.length) {
        advanceWalk(layout, state, dt);
        return;
      }
      // At the launch cell: hop onto the perch.
      if (state.path) {
        clearTravel(state);
        if (perchValid(layout, target)) {
          const cell = localToCell(state.x, state.y, layout.w, layout.h);
          const stand = cell !== null && catWalkable(layout, cell);
          const h = (stand && target.cell === cell ? 1.2 : 1.6) + target.height * 0.75;
          startJump(state, target.x, target.y, target, false, h, 0.45 + Math.min(0.15, target.height * 0.03));
          return;
        }
        state.pendingPerch = null;
      }
    }
  }

  if (state.planT <= 0) {
    state.planT = 7 + Math.random() * 9;
    const plan = planBestPerch(g, layout, state);
    if (plan) {
      state.pendingPerch = plan.perch;
      state.path = plan.path.map((c) => cellCenter(layout, c));
      // Drop the start cell centre when the cat is already standing on it.
      if (state.path.length && Math.hypot(state.path[0].x - state.x, state.path[0].y - state.y) < 0.3) state.path.shift();
      state.pathI = 0;
      state.standCell = plan.stand;
      if (state.path.length) { advanceWalk(layout, state, dt); return; }
      // Already at the launch cell: jump next frame (the pending branch runs first).
    }
  }
  updateRest(g, state, layout, dt, false);
}
