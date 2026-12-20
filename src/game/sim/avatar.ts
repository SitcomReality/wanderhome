// The little wanderer: walking inside the house, stepping out, harvesting & slingshot on foot,
// wandering home when idle.
//
// M4: while inside, the driver is a physical agent. Direct control (WASD when not driving)
// slides around solid footprints and interior walls on a fine navigation grid; AI errands walk
// path-followed routes to authored station spots (window seat, bunk, stove, boiler, ...). The
// door is the only way in or out: exit requests walk to the door first, then step outside.
import type { Game } from '../engine';
import { Mob } from '../core/types';
import { BIOME } from '../../content/index';
import type { StationKind } from '../../content/types';
import { sfx } from '../sfx';
import { ResNode } from '../world/world';
import { findPath, resolveMove, DRIVER_RADIUS } from './vehicle/nav';
import { cellIndex, cellX, cellY, localToCell, nearestWalkable, reachableCells, walkableCell, type Layout } from './vehicle/layout';
import { collectStations, stationAvailable, stationStandCell, type DriverGoal, type StationSpot } from './vehicle/stations';

export function inputVec(g: Game) {
  const k = g.keys;
  let x = 0, y = 0;
  if (k.has('w') || k.has('arrowup')) y -= 1;
  if (k.has('s') || k.has('arrowdown')) y += 1;
  if (k.has('a') || k.has('arrowleft')) x -= 1;
  if (k.has('d') || k.has('arrowright')) x += 1;
  const l = Math.hypot(x, y);
  return l ? { x: x / l, y: y / l } : { x: 0, y: 0 };
}

// ---------------------------------------------------------------- shared helpers

function layoutOf(g: Game): Layout {
  return g.layoutCache ?? g.recomputeLayout();
}

/** Cells reachable by the driver from where they stand right now. */
function currentReach(g: Game): Set<number> {
  const layout = layoutOf(g);
  const cell = localToCell(g.av.lx, g.av.ly, layout.w, layout.h);
  if (cell !== null && walkableCell(layout, cell)) return reachableCells(layout, cell);
  const fallback = nearestWalkable(layout, cell ?? 0);
  return fallback === null ? new Set<number>() : reachableCells(layout, fallback);
}

function goalForStation(g: Game, spot: StationSpot, stand: number): DriverGoal {
  const p = g.cellLocal(stand);
  return {
    key: `station:${spot.key}`,
    kind: 'station',
    x: p.x, y: p.y, cell: stand,
    sit: spot.pose === 'sit' || spot.pose === 'helm',
    vignette: spot.vignette,
    pose: spot.pose,
    facing: spot.facing,
  };
}

function goalForCell(g: Game, cell: number): DriverGoal {
  const p = g.cellLocal(cell);
  return { key: `cell:${cell}`, kind: 'cell', x: p.x, y: p.y, cell, sit: false, vignette: '', pose: 'stand', facing: g.av.facing };
}

function applyGoal(g: Game, goal: DriverGoal) {
  const a = g.av;
  g.driverGoal = goal;
  a.tx = goal.x; a.ty = goal.y;
  a.sitting = false; a.vignette = '';
  a.idleSit = goal.sit; a.idleMood = goal.vignette;
  a.path = null; a.pathI = 0; a.pathRev = -1;
}

function clearGoal(g: Game) {
  const a = g.av;
  g.driverGoal = null;
  a.path = null; a.pathI = 0; a.pathRev = -1;
  a.sitting = false; a.vignette = '';
  a.idleSit = false; a.idleMood = '';
}

function settleAtGoal(g: Game) {
  const a = g.av, goal = g.driverGoal;
  if (!goal) return;
  a.lx = goal.x; a.ly = goal.y;
  a.tx = goal.x; a.ty = goal.y;
  a.sitting = goal.sit; a.vignette = goal.vignette;
  a.idleSit = goal.sit; a.idleMood = goal.vignette;
  a.facing = goal.facing;
  a.walk = 0;
  a.pathI = 0;
}

/** Re-resolve a goal against the current layout: stations may move, parts may vanish. */
function revalidateGoal(g: Game, goal: DriverGoal): DriverGoal | null {
  const layout = layoutOf(g);
  if (goal.kind === 'cat') return catGoal(g, layout, currentReach(g));
  if (goal.kind === 'cell') {
    const idx = Number(goal.key.slice(5));
    if (!Number.isFinite(idx)) return null;
    const x = cellX(idx), y = cellY(idx);
    if (x < 0 || y < 0 || x >= layout.w || y >= layout.h || !walkableCell(layout, idx)) return null;
    return goalForCell(g, idx);
  }
  const spots = collectStations(layout);
  const spot = spots.find((s) => `station:${s.key}` === goal.key);
  if (!spot) return null;
  const stand = stationStandCell(layout, spot);
  if (stand === null) return null;
  return goalForStation(g, spot, stand);
}

/** True when a fresh path is needed; fills the cached path and returns false if the goal is unreachable. */
function ensurePath(g: Game, goal: DriverGoal): boolean {
  const a = g.av;
  if (a.pathRev === g.layoutRev) return a.path !== null;
  a.pathRev = g.layoutRev;
  a.pathI = 0;
  a.path = findPath(g.getNav(), { x: a.lx, y: a.ly }, { x: goal.x, y: goal.y });
  if (a.path) { a.tx = goal.x; a.ty = goal.y; }
  return a.path !== null;
}

function goalLabel(g: Game, goal: DriverGoal): string {
  if (goal.kind === 'cat') return 'the cat';
  if (goal.kind === 'station') {
    const spot = collectStations(layoutOf(g)).find((s) => `station:${s.key}` === goal.key);
    if (spot) return spot.label.toLowerCase();
  }
  return 'that spot';
}

/** Readable feedback when the driver cannot reach a chosen spot, and a warning in the Workshop. */
function blockedFeedback(g: Game, goal: DriverGoal) {
  const a = g.av;
  const msg = `The way is blocked — the driver can't reach ${goalLabel(g, goal)}.`;
  if (g.time - a.blockLogT > 6) {
    a.blockLogT = g.time;
    g.addLog(`🚧 ${msg}`, '#ffb86b');
  }
  g.lastPlaceError = msg;
  g.navWarnSeq++;
  a.badGoalKey = goal.key;
  a.badGoalRev = g.layoutRev;
  a.sitting = false; a.vignette = '';
}

function slowAt(g: Game, x: number, y: number): boolean {
  const layout = layoutOf(g);
  const cell = localToCell(x, y, layout.w, layout.h);
  if (cell === null) return false;
  return layout.walkableAt(cellX(cell), cellY(cell)) === 'slow';
}

/**
 * Follow the cached path to the current goal. Returns 'walking', 'arrived' (settled), or
 * 'blocked' (no route). Movement is along fine-nav waypoints; the timer only moves the body.
 */
function followGoal(g: Game, dt: number, speed: number): 'walking' | 'arrived' | 'blocked' {
  const a = g.av, goal = g.driverGoal;
  if (!goal) return 'blocked';
  if (!ensurePath(g, goal)) { a.sitting = false; a.vignette = ''; return 'blocked'; }
  // Already there (the tests and quick hops set lx/ly directly).
  if (Math.hypot(goal.x - a.lx, goal.y - a.ly) <= 0.55) {
    settleAtGoal(g);
    return 'arrived';
  }
  const path = a.path ?? [];
  if (a.pathI >= path.length) {
    // The path ended without reaching the goal (should not happen for valid paths).
    settleAtGoal(g);
    return 'arrived';
  }
  const moving = !!(a.sitting || a.vignette);
  if (moving) { a.sitting = false; a.vignette = ''; }
  const sp = speed * (slowAt(g, a.lx, a.ly) ? 0.65 : 1);
  let remaining = sp * dt;
  const sx = a.lx, sy = a.ly;
  while (remaining > 1e-6 && a.pathI < path.length) {
    const wp = path[a.pathI];
    const dx = wp.x - a.lx, dy = wp.y - a.ly, d = Math.hypot(dx, dy);
    if (d <= 0.25) { a.pathI++; continue; }
    const step = Math.min(remaining, d);
    a.lx += (dx / d) * step; a.ly += (dy / d) * step;
    remaining -= step;
    if (step >= d - 1e-6) a.pathI++;
  }
  const moved = Math.hypot(a.lx - sx, a.ly - sy);
  if (moved > 1e-5) {
    a.walk += moved * 0.45;
    a.facing = Math.atan2(a.ly - sy, a.lx - sx);
  }
  if (a.pathI >= path.length || Math.hypot(goal.x - a.lx, goal.y - a.ly) <= 0.55) {
    settleAtGoal(g);
    return 'arrived';
  }
  // Catch blocking state (e.g. a wall placed while already en route): pathRev is unchanged
  // between frames, so only the layout revision triggers a new route.
  return 'walking';
}

// ---------------------------------------------------------------- idle goals

/** A spot beside the cat to pet it, when the cat is somewhere the driver can reach. */
function catGoal(g: Game, layout: Layout, reachable: Set<number>): DriverGoal | null {
  const cat = g.cat;
  if (!cat || !cat.ready || cat.mode === 'jump') return null;
  const catCell = cat.onPerch && cat.perchCell !== null
    ? cat.perchCell
    : localToCell(cat.x, cat.y, layout.w, layout.h);
  if (catCell === null) return null;
  const cx = cellX(catCell), cy = cellY(catCell);
  // Prefer a neighbouring cell; if the cat is on walkable furniture the driver may share its cell.
  const cells: number[] = [];
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0], [0, 0]] as [number, number][]) {
    const nx = cx + dx, ny = cy + dy;
    if (nx < 0 || ny < 0 || nx >= layout.w || ny >= layout.h) continue;
    const c = cellIndex(nx, ny);
    if (walkableCell(layout, c) && reachable.has(c) && !cells.includes(c)) cells.push(c);
  }
  const stand = cells[0];
  if (stand === undefined) return null;
  const p = g.cellLocal(stand);
  const c = g.cellLocal(catCell);
  return {
    key: 'cat', kind: 'cat', x: p.x, y: p.y, cell: stand,
    sit: false, vignette: '🐈', pose: 'pet',
    facing: Math.atan2(c.y - p.y, c.x - p.x),
  };
}

/** Pick the next authored spot. Order preserves the old home-life vignettes: window first. */
function chooseIdleGoal(g: Game): DriverGoal | null {
  const layout = layoutOf(g);
  const reach = currentReach(g);
  const spots = collectStations(layout);
  const order: StationKind[] = ['window', 'bed', 'door', 'stove', 'boiler', 'plant'];
  const choices: DriverGoal[] = [];
  for (const kind of order) {
    if (kind === 'door' && !g.docked) continue;
    for (const spot of spots) {
      if (spot.kind !== kind) continue;
      if (!stationAvailable(g, spot)) continue;
      const stand = stationStandCell(layout, spot, reach);
      if (stand === null) continue;
      const goal = goalForStation(g, spot, stand);
      // Don't keep choosing an unreachable spot until the layout changes.
      if (g.av.badGoalKey === goal.key && g.av.badGoalRev === g.layoutRev) continue;
      choices.push(goal);
    }
  }
  const cat = catGoal(g, layout, reach);
  if (cat) choices.push(cat);
  if (choices.length) return choices[Math.min(choices.length - 1, Math.floor(Math.random() * choices.length))];
  const cells = [...reach];
  if (!cells.length) return null;
  const cell = cells[Math.min(cells.length - 1, Math.floor(Math.random() * cells.length))];
  return goalForCell(g, cell);
}

// ---------------------------------------------------------------- the door

interface DoorGate {
  spot: StationSpot;
  stand: number;
  /** Vehicle-local point just outside the hull at the door. */
  local: { x: number; y: number };
  world: { x: number; y: number };
}

/** World-space point just outside the door (used by click-to-enter and outside auto-return). */
export function doorExteriorWorld(g: Game): { x: number; y: number } | null {
  const gate = doorGate(g);
  return gate ? gate.world : null;
}

function doorGate(g: Game): DoorGate | null {
  const layout = layoutOf(g);
  const spot = collectStations(layout, ['door'])[0];
  if (!spot) return null;
  const stand = stationStandCell(layout, spot) ?? spot.cell;
  // The door is a hull-edge item; step out through the side it actually sits on.
  const p = g.cellLocal(spot.cell);
  const side = spot.edge?.side;
  let lx = p.x, ly = p.y;
  if (side === 'n') ly = -g.hh - 5;
  else if (side === 's') ly = g.hh + 5;
  else if (side === 'w') lx = -g.hw - 5;
  else if (side === 'e') lx = g.hw + 5;
  else {
    // Defensive fallback for a hand-made content door without edge metadata.
    const x = cellX(spot.cell), y = cellY(spot.cell);
    const dl = x, dr = layout.w - 1 - x, dt = y, db = layout.h - 1 - y;
    const m = Math.min(dl, dr, dt, db);
    if (m === dl) lx = -g.hw - 5;
    else if (m === dr) lx = g.hw + 5;
    else if (m === dt) ly = -g.hh - 5;
    else ly = g.hh + 5;
  }
  const world = g.toWorld(lx, ly);
  return { spot, stand, local: { x: lx, y: ly }, world };
}

function doExit(g: Game) {
  const a = g.av;
  const gate = doorGate(g);
  if (!gate) return;
  a.x = gate.world.x; a.y = gate.world.y;
  a.inside = false; a.exitCd = 0.9;
  a.hasTarget = false; a.enterOnArrive = false; a.returning = false;
  a.sitting = false; a.vignette = ''; a.idleSit = false; a.idleMood = '';
  a.exitReq = false;
  g.manual = false;
  clearGoal(g);
  g.burst(a.x, a.y, 6, ['#fff', '#ffd166'], 30, 0.4);
  g.addLog('Stepped outside through the door. The house waits for you. (Autopilot paused)', '#ffd166');
}

/** Walk to the front door first; only then step outside. */
export function exitVehicle(g: Game) {
  const a = g.av;
  if (!a.inside || g.v.disabledT > 0) return;
  g.manual = false;
  const gate = doorGate(g);
  if (!gate) {
    a.exitReq = false;
    g.addLog('There is no door to step through.', '#ffb86b');
    return;
  }
  const here = localToCell(a.lx, a.ly, g.gridW, g.gridH);
  if (here !== null && here === gate.stand) { doExit(g); return; }
  a.exitReq = true;
  a.idleT = 0;
  g.driverGoal = null;
  a.path = null; a.pathI = 0; a.pathRev = -1;
  a.sitting = false; a.vignette = ''; a.idleSit = false; a.idleMood = '';
}

function updateExitRequest(g: Game, dt: number) {
  const a = g.av;
  const gate = doorGate(g);
  if (!gate) { a.exitReq = false; g.addLog('There is no door to step through.', '#ffb86b'); return; }
  if (!g.driverGoal || g.driverGoal.key !== `station:${gate.spot.key}` || g.driverGoal.cell !== gate.stand) {
    applyGoal(g, goalForStation(g, gate.spot, gate.stand));
  }
  const res = followGoal(g, dt, 20);
  if (res === 'arrived') { doExit(g); return; }
  if (res === 'blocked') {
    a.exitReq = false;
    blockedFeedback(g, g.driverGoal ?? goalForStation(g, gate.spot, gate.stand));
    g.driverGoal = null;
    a.path = null; a.pathI = 0; a.pathRev = -1;
  }
}

function doEnter(g: Game, gate: DoorGate) {
  const a = g.av;
  const p = g.cellLocal(gate.stand);
  a.lx = p.x; a.ly = p.y;
  a.inside = true; a.returning = false; a.hasTarget = false; a.enterOnArrive = false; a.idleT = 1;
  a.sitting = false; a.vignette = ''; a.idleSit = false; a.idleMood = '';
  a.exitReq = false;
  clearGoal(g);
  g.burst(a.x, a.y, 8, ['#fff', '#7fd1e8'], 30, 0.4);
  sfx('pop', 1.2);
}

/** Step in through the door. When already at the door this is immediate; otherwise walk there. */
export function enterVehicle(g: Game) {
  const a = g.av;
  if (a.inside) return;
  const gate = doorGate(g);
  if (!gate) { g.addLog('There is no door to step through.', '#ffb86b'); return; }
  const d = Math.hypot(a.x - gate.world.x, a.y - gate.world.y);
  if (d < 24) { doEnter(g, gate); return; }
  a.tx = gate.world.x; a.ty = gate.world.y;
  a.hasTarget = true; a.enterOnArrive = true; a.returning = false;
}

// ---------------------------------------------------------------- the helm

/** Where the driver stands to operate the helm: the station cell when walkable, else a neighbour. */
function helmStand(g: Game): { spot: StationSpot; stand: number } | null {
  const layout = layoutOf(g);
  const helms = collectStations(layout, ['helm']);
  if (!helms.length) return null;
  const reach = currentReach(g);
  for (const spot of helms) {
    const stand = stationStandCell(layout, spot, reach);
    if (stand !== null) return { spot, stand };
  }
  const spot = helms[0];
  const stand = stationStandCell(layout, spot);
  return stand === null ? null : { spot, stand };
}

/** Walk to (or stay at) the helm. Used while manually driving and while autopilot is steering. */
function driveHelm(g: Game, dt: number): 'walking' | 'arrived' | 'blocked' {
  const a = g.av;
  const hs = helmStand(g);
  if (!hs) return 'blocked';
  const key = `station:${hs.spot.key}`;
  if (!g.driverGoal || g.driverGoal.key !== key || g.driverGoal.cell !== hs.stand) {
    applyGoal(g, goalForStation(g, hs.spot, hs.stand));
  }
  const goal = g.driverGoal;
  if (!goal) return 'blocked';
  if (Math.hypot(goal.x - a.lx, goal.y - a.ly) <= 0.55) {
    settleAtGoal(g);
    a.sitting = true; a.vignette = '';
    a.idleT = 4 + Math.random() * 3;
    return 'arrived';
  }
  const res = followGoal(g, dt, 20);
  if (res === 'arrived') {
    a.sitting = true; a.vignette = '';
    a.idleT = 4 + Math.random() * 3;
  }
  return res;
}

// ---------------------------------------------------------------- the driver update

export function updateAvatar(g: Game, dt: number) {
  const a = g.av;
  a.flash = Math.max(0, a.flash - dt);
  a.exitCd = Math.max(0, a.exitCd - dt);
  a.swingCd = Math.max(0, a.swingCd - dt);
  if (a.stunT > 0) a.stunT -= dt;
  if (a.inside) {
    a.hp = Math.min(a.maxHp, a.hp + 3 * dt);

    // ---- manual driving: WASD is the vehicle, so the driver simply operates the helm ----
    if (g.manual) {
      const res = driveHelm(g, dt);
      if (res === 'blocked' && g.driverGoal) blockedFeedback(g, g.driverGoal);
      return;
    }

    // ---- direct-control walking (WASD while not driving) ----
    const iv = inputVec(g);
    if (iv.x || iv.y) {
      a.exitReq = false;
      clearGoal(g);
      // Keys are world-oriented; walking inside happens in vehicle-local space.
      const c = Math.cos(-g.v.angle), s = Math.sin(-g.v.angle);
      const lx = iv.x * c - iv.y * s, ly = iv.x * s + iv.y * c;
      const sp = 22 * (slowAt(g, a.lx, a.ly) ? 0.65 : 1);
      const moved = resolveMove(g.getNav(), a.lx, a.ly, lx * sp * dt, ly * sp * dt);
      a.lx = moved.x; a.ly = moved.y;
      a.facing = Math.atan2(ly, lx);
      a.walk += dt * 14 * (moved.hit ? 0.5 : 1);
      return;
    }

    // ---- exit request: walk to the door, then out ----
    if (a.exitReq) {
      updateExitRequest(g, dt);
      return;
    }

    // ---- autopilot steering: the driver belongs at the helm unless directly walked ----
    if (!g.parked && g.v.disabledT <= 0) {
      const res = driveHelm(g, dt);
      if (res === 'blocked' && g.driverGoal) blockedFeedback(g, g.driverGoal);
      return;
    }

    // ---- idle errands: station spots and fallback cells ----
    // Just parked/released: leave the helm promptly for the next authored spot.
    if (g.driverGoal?.pose === 'helm') a.idleT = Math.min(a.idleT, 1.5);
    a.idleT -= dt;
    if (a.idleT <= 0) {
      a.idleT = 3 + Math.random() * 5;
      const goal = chooseIdleGoal(g);
      if (goal) applyGoal(g, goal);
      else clearGoal(g);
    }
    if (!g.driverGoal) {
      a.sitting = false; a.vignette = '';
      return;
    }
    // Re-resolve the goal against a changed layout before asking for a route.
    if (a.pathRev !== g.layoutRev) {
      const old = g.driverGoal;
      const fresh = revalidateGoal(g, old);
      if (!fresh) {
        clearGoal(g);
        a.idleT = Math.min(a.idleT, 1);
        return;
      }
      g.driverGoal = fresh;
      a.tx = fresh.x; a.ty = fresh.y;
      a.idleSit = fresh.sit; a.idleMood = fresh.vignette;
      if (fresh.key !== old.key) {
        a.sitting = false; a.vignette = '';
        a.path = null; a.pathI = 0; a.pathRev = -1;
      }
    }
    const res = followGoal(g, dt, 18);
    if (res === 'blocked') {
      blockedFeedback(g, g.driverGoal);
      g.driverGoal = null;
      a.path = null; a.pathI = 0; a.pathRev = -1;
      a.idleT = 1.5 + Math.random() * 2;
      a.sitting = false; a.vignette = '';
    }
    return;
  }

  // ---------------------------------------------------------------- outside the house
  a.hp = Math.min(a.maxHp, a.hp + 0.5 * dt);
  if (a.stunT > 0) return;
  let iv = inputVec(g);
  if (g.time - g.lastInput > 25 && !a.returning) { a.returning = true; g.addLog('Your wanderer yawns and heads home…', '#7fd1e8'); }
  if (a.returning) {
    const gate = doorGate(g);
    if (gate) {
      a.tx = gate.world.x; a.ty = gate.world.y; a.hasTarget = true; a.enterOnArrive = true;
    }
  }
  if (!iv.x && !iv.y && a.hasTarget) {
    const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy);
    if (d < 3) a.hasTarget = false; else iv = { x: dx / d, y: dy / d };
  }
  if (iv.x || iv.y) {
    const sp = 52 * (BIOME[g.world.terrainAt(a.x, a.y)]?.walk ?? 1);
    const nx = a.x + iv.x * sp * dt, ny = a.y + iv.y * sp * dt;
    if (!BIOME[g.world.terrainAt(nx, ny)]?.noWalk || a.returning) { a.x = nx; a.y = ny; }
    a.walk += dt * 16;
    a.facing = Math.atan2(iv.y, iv.x);
  }
  if (a.exitCd <= 0 && a.enterOnArrive) {
    const gate = doorGate(g);
    if (gate && Math.hypot(a.x - gate.world.x, a.y - gate.world.y) < 4) {
      // Hull-relative: a 14×10 home's door step is ~hw+5 from the centre, so a fixed 50 px
      // radius would strand a returning driver outside a large home.
      if (Math.hypot(a.x - g.v.x, a.y - g.v.y) < Math.max(50, Math.hypot(g.hw, g.hh) + 28)) enterVehicle(g);
      if (a.inside) return;
    }
  }
  a.harvCd -= dt;
  if (a.harvCd <= 0) {
    let best: ResNode | null = null, bd = 22;
    for (const n of g.nearNodes) { if (n.hp <= 0) continue; const d = Math.hypot(n.x - a.x, n.y - a.y); if (d < bd) { bd = d; best = n; } }
    if (best) { a.harvCd = 0.33; g.hitNode(best, 1, 2, 'a', a.x, a.y - 5); } else a.harvCd = 0.1;
  }
  a.slingCd -= dt;
  if (a.slingCd <= 0) {
    let best: Mob | null = null, bd = 90;
    for (const m of g.mobs) { const d = Math.hypot(m.x - a.x, m.y - a.y); if (d < bd) { bd = d; best = m; } }
    if (best) {
      a.slingCd = 0.55;
      const ang = Math.atan2(best.y - a.y, best.x - a.x);
      g.projectiles.push({ kind: 'pebble', x: a.x, y: a.y - 5, vx: Math.cos(ang) * 220, vy: Math.sin(ang) * 220, dmg: 5, life: 0.6, target: null });
    } else a.slingCd = 0.2;
  }
}

// Re-exported for tests/debug tooling that previously inspected these names.
export const AVATAR_RADIUS = DRIVER_RADIUS;
export type { StationKind };
