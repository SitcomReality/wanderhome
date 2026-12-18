// Workshop actions: installing / moving / salvaging parts, building locomotion & frames, expanding the chassis.
// Finished parts live in the locker between blueprint and installation; see engine.ts for the Game fields.
import type { Game } from '../../engine';
import { Cost, FRAME, GRID_MAX_H, GRID_MAX_W, LOCO, MOD, alcoveCost, expandCost } from '../../../content/index';
import { sfx } from '../../sfx';
import { completeGoal } from './plan';
import { siteFits, validSiteFor } from './workOrder';

/** Most-recently handled part ids, most-recent-first, cap 8. Used by the catalogue. */
export function noteRecent(g: Game, id: string) {
  g.recentParts = g.recentParts.filter((x) => x !== id);
  g.recentParts.unshift(id);
  if (g.recentParts.length > 8) g.recentParts.length = 8;
}

export function placeModule(g: Game, idx: number, id: string) {
  const d = MOD[id];
  if (!d || g.grid[idx] || !g.known.includes(id) || !g.canAfford(d.cost) || !validSiteFor(g, idx, id)) return false;
  g.pay(d.cost);
  g.grid[idx] = id;
  g.gridFrom[idx] = 'crafted';
  g.computeStats();
  noteRecent(g, id);
  sfx('buy');
  completeGoal(g, 'module', id);
  return true;
}

/** Install one finished part from the locker at an empty cell that suits it. No blueprint required. */
export function installPart(g: Game, idx: number, id: string) {
  const d = MOD[id];
  if (!d || (g.locker[id] ?? 0) <= 0 || !validSiteFor(g, idx, id)) return false;
  const from = g.lockerFrom[id] ?? 'crafted';
  g.locker[id]--;
  if (g.locker[id] <= 0) {
    delete g.locker[id];
    delete g.lockerFrom[id];
  }
  g.grid[idx] = id;
  g.gridFrom[idx] = from;
  g.computeStats();
  noteRecent(g, id);
  sfx('pick');
  return true;
}

/** Free removal of a fitted part back to the locker. Never auto-sold, no refund. */
export function unfitModule(g: Game, idx: number) {
  const id = g.grid[idx];
  if (!id || id === 'cockpit') return false;
  g.locker[id] = (g.locker[id] ?? 0) + 1;
  g.lockerFrom[id] = g.gridFrom[idx] ?? 'crafted';
  g.grid[idx] = null;
  delete g.gridFrom[idx];
  g.computeStats();
  noteRecent(g, id);
  sfx('pop', 0.7);
  return true;
}

/** Half-yield of a part's build cost, already halved: pass straight to g.refund(yield, 1). */
export function salvageYield(id: string): Cost {
  const d = MOD[id];
  if (!d) return {};
  const out: Cost = {};
  for (const [k, v] of Object.entries(d.cost)) out[k] = Math.floor((v as number) * 0.5);
  return out;
}

/** Deliberate salvage of a fitted part: refunds half its build cost to the hold. */
export function salvageModule(g: Game, idx: number) {
  const id = g.grid[idx];
  if (!id || id === 'cockpit') return false;
  g.refund(MOD[id].cost, 0.5);
  g.grid[idx] = null;
  delete g.gridFrom[idx];
  g.computeStats();
  noteRecent(g, id);
  sfx('pop', 0.7);
  return true;
}

/** Salvage one copy of a part straight from the locker for half its build cost. */
export function salvageLockerPart(g: Game, id: string) {
  if ((g.locker[id] ?? 0) <= 0) return false;
  const d = MOD[id];
  if (!d) return false;
  g.refund(MOD[id].cost, 0.5);
  g.locker[id]--;
  if (g.locker[id] <= 0) {
    delete g.locker[id];
    delete g.lockerFrom[id];
  }
  g.computeStats();
  noteRecent(g, id);
  sfx('pop', 0.7);
  return true;
}

/** Swap two cells, or move a part to an empty one. Rejected when either part would end up
 * in a cell that does not suit its kind of space (e.g. an exterior tool pushed indoors). */
export function moveModule(g: Game, from: number, to: number): boolean {
  if (from === to || from < 0 || to < 0 || from >= GRID_MAX_W * GRID_MAX_H || to >= GRID_MAX_W * GRID_MAX_H) return false;
  const a = g.grid[from] ?? null, b = g.grid[to] ?? null;
  if (!a && !b) return false;
  // Each part must fit the cell it ends up in. An inactive destination fails via siteFits.
  if (a && !siteFits(g, to, a)) return false;
  if (b && !siteFits(g, from, b)) return false;
  const af = g.gridFrom[from], bf = g.gridFrom[to];
  g.grid[to] = a; g.grid[from] = b;
  if (a !== null) g.gridFrom[to] = af; else delete g.gridFrom[to];
  if (b !== null) g.gridFrom[from] = bf; else delete g.gridFrom[from];
  g.computeStats();
  return true;
}

export function buildLoco(g: Game, id: string) {
  const L = LOCO[id];
  if (g.ownedLocos.includes(id)) { g.loco = id; g.computeStats(); completeGoal(g, 'loco', id); return true; }
  if (!g.known.includes(id) || !g.canAfford(L.cost)) return false;
  g.pay(L.cost); g.ownedLocos.push(id); g.loco = id; g.computeStats();
  sfx('buy'); g.addLog(`New locomotion: ${L.name}!`, '#2ecc71');
  completeGoal(g, 'loco', id);
  return true;
}

export function buildFrame(g: Game, id: string) {
  const F = FRAME[id];
  if (g.ownedFrames.includes(id)) { g.frame = id; g.computeStats(); completeGoal(g, 'frame', id); return true; }
  if (!g.known.includes(id) || !g.canAfford(F.cost)) return false;
  g.pay(F.cost); g.ownedFrames.push(id); g.frame = id; g.computeStats();
  sfx('buy'); g.addLog(`Rebuilt the chassis as a ${F.name}!`, '#2ecc71');
  completeGoal(g, 'frame', id);
  return true;
}

export function expand(g: Game, dir: 'w' | 'h') {
  if (dir === 'w' && g.gridW >= GRID_MAX_W) return false;
  if (dir === 'h' && g.gridH >= GRID_MAX_H) return false;
  const c = expandCost(g.gridW, g.gridH);
  if (!g.canAfford(c)) return false;
  g.pay(c);
  if (dir === 'w') {
    for (let y = 0; y < GRID_MAX_H; y++) for (let x = GRID_MAX_W - 1; x > 0; x--) g.grid[g.cellIndex(x, y)] = g.grid[g.cellIndex(x - 1, y)];
    for (let y = 0; y < GRID_MAX_H; y++) for (let x = GRID_MAX_W - 1; x > 0; x--) g.gridFrom[g.cellIndex(x, y)] = g.gridFrom[g.cellIndex(x - 1, y)];
    for (let y = 0; y < GRID_MAX_H; y++) { g.grid[g.cellIndex(0, y)] = null; delete g.gridFrom[g.cellIndex(0, y)]; }
    g.gridW++;
    // A width expansion builds the same room an alcove would have; either plan completes.
    completeGoal(g, 'alcove');
  } else g.gridH++;
  g.computeStats();
  sfx('buy');
  g.addLog(`Chassis expanded to ${g.gridW}×${g.gridH}!`, '#2ecc71');
  completeGoal(g, 'expand');
  return true;
}

/**
 * Build the rear alcove: the rear wall moves back one column (exactly like expand('w')),
 * a second window lights on the road in the new rear wall, and the other new bay stays
 * free floor. Tuned by alcoveCost so the first one is affordable around a first town visit.
 */
export function expandAlcove(g: Game) {
  if (g.gridW >= GRID_MAX_W) return false;
  const c = alcoveCost(g.gridW, g.gridH);
  if (!g.canAfford(c)) return false;
  g.pay(c);
  for (let y = 0; y < GRID_MAX_H; y++) for (let x = GRID_MAX_W - 1; x > 0; x--) g.grid[g.cellIndex(x, y)] = g.grid[g.cellIndex(x - 1, y)];
  for (let y = 0; y < GRID_MAX_H; y++) for (let x = GRID_MAX_W - 1; x > 0; x--) g.gridFrom[g.cellIndex(x, y)] = g.gridFrom[g.cellIndex(x - 1, y)];
  for (let y = 0; y < GRID_MAX_H; y++) { g.grid[g.cellIndex(0, y)] = null; delete g.gridFrom[g.cellIndex(0, y)]; }
  g.gridW++;
  // A second window in the new rear wall; the bay below it stays open floor.
  g.grid[g.cellIndex(0, 0)] = 'window';
  g.gridFrom[g.cellIndex(0, 0)] = 'crafted';
  g.computeStats();
  sfx('buy');
  g.addLog(`🪟 The rear wall moves back — a cozy ${g.gridW}×${g.gridH} alcove, and a second window lights the road.`, '#ffd166');
  // The alcove completes both the alcove plan and any generic chassis-expansion plan.
  completeGoal(g, 'alcove');
  completeGoal(g, 'expand');
  return true;
}
