// Town rosters, resident creation and near-town spawning.
import type { Game } from '../../engine';
import type { DayPhase, Resident } from '../../core/types';
import { hash2 } from '../../world/noise';
import type { ResidentDef } from '../../../content/index';
import { RESIDENTS, RESIDENT_TRAITS, makeGeneratedResident } from '../../../content/index';
import type { SettlementPlan } from '../../world/settlement';
import type { Town } from '../../world/world';
import { ensureCat } from './cats';
import { ACTIVE_RADIUS, DROP_RADIUS, MAX_RESIDENTS, RESIDENT_TOWN_KEY, ROLE_PATTERN } from './constants';
import { dayPhase, townSeed } from './memory';
import { assignSchedule } from './routines';

function rosterForTown(g: Game, t: Town): ResidentDef[] {
  const seed = townSeed(t);
  const base = t.key === RESIDENT_TOWN_KEY ? RESIDENTS : [];
  const out: ResidentDef[] = [];
  for (let i = 0; i < Math.max(1, t.pop); i++) {
    const hand = base[i];
    if (hand) { out.push(hand); continue; }
    const h = hash2(t.tx + i * 13, t.ty - i * 7, seed);
    const role = ROLE_PATTERN[(i + Math.floor(h * ROLE_PATTERN.length)) % ROLE_PATTERN.length];
    const trait = RESIDENT_TRAITS[Math.floor(hash2(t.tx - i * 5, t.ty + i * 11, seed + 77) * RESIDENT_TRAITS.length) % RESIDENT_TRAITS.length];
    out.push(makeGeneratedResident({ townKey: t.key, townName: t.name, index: i, seed, role, trait }));
  }
  for (const def of g.movedIn[t.key] ?? []) {
    if (!out.some((q) => q.id === def.id)) out.push(def);
  }
  const departed = new Set(g.departedByTown[t.key] ?? []);
  const living = out.filter((def) => !departed.has(def.id));
  if (living.length) return living;
  // A town should not become a ghost town because everyone happened to move at once.
  const role = ROLE_PATTERN[0];
  return [makeGeneratedResident({ townKey: t.key, townName: t.name, index: t.pop, seed, role, trait: 'steady' })];
}

export function makeResident(def: ResidentDef, i: number, plan: SettlementPlan, phase: DayPhase, townKey: string): Resident {
  const house = plan.houses[i % Math.max(1, plan.houses.length)] ?? { x: plan.center.x, y: plan.center.y, door: plan.center, seed: 0.5 };
  const home = { x: house.door.x, y: house.door.y };
  const night = phase === 'night' && def.role !== 'watch';
  const seed = hash2(Math.floor(plan.center.x / 16), Math.floor(plan.center.y / 16), i + 37);
  return {
    def, townKey, x: home.x, y: home.y, tx: home.x, ty: home.y, route: [], routeAt: 0, home,
    activity: night ? 'in for the night' : 'at home', spot: 'home', state: night ? 'home' : 'walk',
    phase, walk: i * 1.7 + seed, anim: i * 2.1 + seed * 4, facing: 0, walking: false, indoors: night,
    shakenUntil: 0, seed: seed * 13 + i * 7.1, day: -1,
    workX: home.x, workY: home.y, workSpot: 'home', workActivity: 'at home',
    breakAt: Infinity, breakUntil: Infinity, breakFor: 0, breakX: home.x, breakY: home.y, breakSpot: 'green',
    wanderAt: 0, nextState: night ? 'home' : 'walk', nextActivity: 'at home', wakeAt: 0,
    reactUntil: 0, reactKind: null, traitAt: 3 + i * 2 + seed * 5,
    errands: [], errandAt: 0, errandUntil: Infinity,
  };
}

function spawnTown(g: Game, t: Town) {
  const plan = g.settlementPlan(t);
  const defs = rosterForTown(g, t);
  const phase = dayPhase(g);
  // Register the town before assigning routines: sendTo() needs planFor() to find it.
  g.residentTowns[t.key] = t;
  ensureCat(g, t);
  for (const def of defs) {
    const r = makeResident(def, g.residents.filter((q) => q.townKey === t.key).length, plan, phase, t.key);
    g.residents.push(r);
    assignSchedule(g, r, phase, plan);
  }
}

/** Keep only settlements near enough to be seen; spawn their people when first approached. */
export function ensureResidents(g: Game) {
  const home = g.world.homeTown;
  const towns = g.nearTowns.filter((t) => Math.hypot(t.x - g.v.x, t.y - g.v.y) <= ACTIVE_RADIUS);
  if (home && !towns.some((t) => t.key === home.key) && Math.hypot(home.x - g.v.x, home.y - g.v.y) <= ACTIVE_RADIUS) towns.push(home);
  towns.sort((a, b) => Math.hypot(a.x - g.v.x, a.y - g.v.y) - Math.hypot(b.x - g.v.x, b.y - g.v.y));
  for (const t of towns) {
    if (g.residentTowns[t.key]) continue;
    if (g.residents.length + t.pop > MAX_RESIDENTS) continue;
    spawnTown(g, t);
  }
  // Forget people once their town is well out of sight; their memories stay.
  const keys = new Set(towns.map((t) => t.key));
  for (const key in g.residentTowns) {
    const t = g.residentTowns[key];
    if (keys.has(key) && Math.hypot(t.x - g.v.x, t.y - g.v.y) <= DROP_RADIUS) continue;
    delete g.residentTowns[key];
    delete g.townCats[key];
  }
  g.residents = g.residents.filter((r) => g.residentTowns[r.townKey]);
  if (g.residents.length && !g.residentGreeted) {
    g.residentGreeted = true;
    if (g.played) g.addLog('🏡 Every settlement has its own people, routines and opinions.', '#ffd166');
  }
}
