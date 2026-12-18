// Day phase, town memory, resident bonds and the small lookup helpers around them.
import type { Game } from '../../engine';
import { DAY } from '../../core/constants';
import type { DayPhase, Resident, ResidentBond, TownMemory } from '../../core/types';
import type { Town } from '../../world/world';
import { hash2 } from '../../world/noise';
import type { ResidentDef } from '../../../content/index';
import { RESIDENT_TOWN_KEY } from './constants';

export function dayPhase(g: Game): DayPhase {
  const dl = g.daylight();
  const ph = (g.time / DAY + 0.15) % 1;
  if (dl < 0.15) return 'night';
  if (dl < 0.55 && ph > 0.45) return 'dusk';
  return 'day';
}

export function pick<T>(list: T[], h: number) {
  return list[Math.min(list.length - 1, Math.floor(h * list.length))];
}

/** Deterministic per-day variation: same seed, same day, same little life. */
export function dayHash(r: Resident, salt: number) {
  return hash2(Math.floor(r.day), Math.floor(r.seed * 997), salt);
}

function emptyMemory(): TownMemory {
  return { visits: 0, honks: 0, trades: 0, firstDay: -1, lastDay: -1, lastVisit: 0, lastHonk: 0 };
}

export function ensureTownMemory(g: Game, key: string): TownMemory {
  return (g.townMemory[key] ??= emptyMemory());
}

export function bondFor(g: Game, id: string): ResidentBond {
  return (g.residentBonds[id] ??= { met: 0, honks: 0, rides: 0, lastDay: -1 });
}

export function meet(g: Game, def: ResidentDef) {
  const b = bondFor(g, def.id);
  const day = Math.floor(g.time / DAY);
  if (b.lastDay !== day) { b.met++; b.lastDay = day; }
}

export function mirrorHome(g: Game, m: TownMemory) {
  if (m === g.townMemory[RESIDENT_TOWN_KEY]) {
    g.residentMemory = {
      visits: m.visits, honks: m.honks, firstDay: m.firstDay,
      lastDay: m.lastDay, lastVisit: m.lastVisit, lastHonk: m.lastHonk,
    };
  }
}

export function townSeed(t: Town) {
  return (Math.floor(t.seedv * 1e6) ^ Math.imul(t.tx, 73856093) ^ Math.imul(t.ty, 19349663)) >>> 0;
}

export function memoryLine(g: Game, r: Resident) {
  const b = g.residentBonds[r.def.id];
  if (b?.rides) return 'You gave me a lift once. I still owe you a bun.';
  if ((b?.honks ?? 0) >= 3) return 'I would know that horn anywhere.';
  return r.def.remember;
}
