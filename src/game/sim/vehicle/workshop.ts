// Workshop actions: installing / moving / salvaging parts, building locomotion & frames, expanding the chassis.
// Finished parts live in the locker between blueprint and installation; see engine.ts for the Game fields.
import type { Game } from '../../engine';
import { Cost, FRAME, GRID_MAX_H, GRID_MAX_W, LOCO, MOD, expandCost } from '../../../content/index';
import { sfx } from '../../sfx';
import { completeGoal } from './plan';
import { validSite } from './workOrder';

/** Most-recently handled part ids, most-recent-first, cap 8. Used by the catalogue. */
export function noteRecent(g: Game, id: string) {
  g.recentParts = g.recentParts.filter((x) => x !== id);
  g.recentParts.unshift(id);
  if (g.recentParts.length > 8) g.recentParts.length = 8;
}

export function placeModule(g: Game, idx: number, id: string) {
  const d = MOD[id];
  if (!d || g.grid[idx] || !g.known.includes(id) || !g.canAfford(d.cost)) return false;
  g.pay(d.cost);
  g.grid[idx] = id;
  g.gridFrom[idx] = 'crafted';
  g.computeStats();
  noteRecent(g, id);
  sfx('buy');
  completeGoal(g, 'module', id);
  return true;
}

/** Install one finished part from the locker at an empty valid cell. No blueprint required. */
export function installPart(g: Game, idx: number, id: string) {
  const d = MOD[id];
  if (!d || (g.locker[id] ?? 0) <= 0 || !validSite(g, idx)) return false;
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

export function moveModule(g: Game, from: number, to: number) {
  const a = g.grid[from], b = g.grid[to];
  const af = g.gridFrom[from], bf = g.gridFrom[to];
  g.grid[to] = a; g.grid[from] = b;
  if (a !== null) g.gridFrom[to] = af; else delete g.gridFrom[to];
  if (b !== null) g.gridFrom[from] = bf; else delete g.gridFrom[from];
  g.computeStats();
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
  } else g.gridH++;
  g.computeStats();
  sfx('buy');
  g.addLog(`Chassis expanded to ${g.gridW}×${g.gridH}!`, '#2ecc71');
  completeGoal(g, 'expand');
  return true;
}
