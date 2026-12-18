// Ride offers, directional goals, pickups and moving-day drop-offs.
import type { Game } from '../../engine';
import { DAY } from '../../core/constants';
import type { ResidentDef, Res } from '../../../content/index';
import { BIOME, RES_INFO } from '../../../content/index';
import { hash2 } from '../../world/noise';
import { TILE, type Town } from '../../world/world';
import { townFor } from '../vehicle/navigation';
import { addTownWealth } from '../towns';
import { bondFor, dayPhase, meet } from './memory';
import { planFor, sendTo } from './movement';
import { makeResident } from './roster';
import { assignSchedule } from './routines';

function giftFor(def: ResidentDef, h: number): { coins?: number; res?: { kind: Res; amt: number } } {
  if (h < 0.52) return { coins: 10 + Math.floor(h * 34) };
  const kinds: Res[] = ['honey', 'rope', 'glass', 'scrap', 'fiber'];
  return { res: { kind: kinds[Math.floor(hash2(def.id.length, Math.floor(h * 999), 44) * kinds.length) % kinds.length], amt: 2 + Math.floor(h * 4) } };
}

/** Enough of a town to test a directional goal: key, position, biome, tier. */
type GoalTown = { key: string; x: number; y: number; biome: string; tier?: 'hamlet' | 'village' | 'town' | 'city' };

/** Minimum travel for any goal: a real journey, not the next street over (~20 tiles). */
const GOAL_MIN_DIST = 20 * TILE;

function goalDistant(a: GoalTown, b: GoalTown) { return Math.hypot(a.x - b.x, a.y - b.y) >= GOAL_MIN_DIST; }

/** Shared goal predicate: used both when offering a ride and when checking delivery on arrival. */
function goalMatches(goal: string, from: GoalTown, to: GoalTown): boolean {
  if (to.key === from.key) return false;
  if (!goalDistant(from, to)) return false;
  switch (goal) {
    case 'coastal': return (BIOME[to.biome]?.band ?? '') === 'shore';
    case 'warmer': return (BIOME[to.biome]?.climate?.temp ?? 0) > (BIOME[from.biome]?.climate?.temp ?? 0) + 0.1;
    case 'city': return to.tier === 'city';
    case 'east': return to.x > from.x + GOAL_MIN_DIST;
    case 'west': return to.x < from.x - GOAL_MIN_DIST;
    case 'north': return to.y < from.y - GOAL_MIN_DIST;
    case 'south': return to.y > from.y + GOAL_MIN_DIST;
    default: return false;
  }
}

/** A resident asks for a lift. Forward-pointing: asks for a coastal/warmer/distant town,
 *  never a ride back to somewhere already visited. */
export function offerMove(g: Game, town: Town) {
  if (g.moveOffer || g.movers.length >= 3) return;
  if (g.time < (g.moveCooldown[town.key] ?? 0)) return;
  const outside = g.residents.filter((r) => r.townKey === town.key && !r.indoors && r.state !== 'loot' && r.state !== 'flee');
  if (!outside.length) return;
  g.moveCooldown[town.key] = g.time + DAY * 1.4;
  const chance = 0.2 + Math.min(0.2, town.pop * 0.008) + (town.tier === 'city' ? 0.12 : 0) + (town.tier === 'town' ? 0.06 : 0);
  if (Math.random() > chance) return;
  const adults = outside.filter((r) => r.def.role !== 'kid');
  const pool = adults.length && Math.random() > 0.18 ? adults : outside;
  const r = pool[Math.floor(Math.random() * pool.length)];
  if (!r) return;

  // Forward-pointing goals: pull the player into uncharted territory, not back to old towns.
  // Only offer a goal when at least one reachable town near the origin matches it, so the
  // rider can actually be delivered.
  const goals: Array<{ key: string; name: string }> = [
    { key: 'coastal', name: 'a coastal town' },
    { key: 'warmer', name: 'somewhere warmer' },
    { key: 'city', name: 'the next city' },
    { key: 'east', name: 'somewhere east' },
    { key: 'west', name: 'somewhere west' },
    { key: 'north', name: 'somewhere north' },
    { key: 'south', name: 'somewhere south' },
  ];
  // Isolated settlements (small islands, empty stretches of ocean) may have no other
  // town within the normal trade radius; widen once before giving up on the offer.
  const findGoals = (radius: number) => {
    const destinations = g.world.townsNear(town.x, town.y, radius);
    return goals
      .map((goal) => ({ ...goal, matches: destinations.filter((t) => goalMatches(goal.key, town, t)) }))
      .filter((goal) => goal.matches.length);
  };
  let valid = findGoals(5000);
  if (!valid.length) valid = findGoals(12000);
  if (!valid.length) return;
  const goal = valid[Math.floor(Math.random() * valid.length)];
  const dest = goal.matches[Math.floor(Math.random() * goal.matches.length)];
  g.moveOffer = { def: r.def, fromKey: town.key, fromName: town.name, toKey: dest.key, toName: goal.name, toGoal: goal.key, since: g.time };
  const plan = g.settlementPlan(town);
  sendTo(g, r, plan.gate.x + (r.seed % 2 ? 5 : -5), plan.gate.y + 4, 'gate', 'react', 'waiting by the gate with a bundle');
  r.reactKind = 'look';
  r.reactUntil = g.time + 9999;
  g.addLog(`🧳 ${r.def.name} is waiting by the gate with a bundle, hoping for a lift to ${goal.name}.`, '#ffe8a3');
}

/** Send a disappointed traveller back to their ordinary day. */
export function releaseWaiter(g: Game, offer: { def: ResidentDef; fromKey: string }) {
  const r = g.residents.find((q) => q.townKey === offer.fromKey && q.def.id === offer.def.id);
  if (!r) return;
  const plan = planFor(g, r);
  if (plan) assignSchedule(g, r, dayPhase(g), plan);
}

/** Accept the waiting resident's request. They travel with the house until the next stop. */
export function acceptMover(g: Game) {
  const offer = g.moveOffer;
  if (!offer || g.docked?.key !== offer.fromKey) return false;
  g.moveOffer = null;
  g.moveCooldown[offer.fromKey] = g.time + DAY * 1.4;
  (g.departedByTown[offer.fromKey] ??= []).push(offer.def.id);
  g.residents = g.residents.filter((r) => !(r.townKey === offer.fromKey && r.def.id === offer.def.id));
  const h = hash2(offer.def.id.length, Math.floor(offer.since), 93);
  g.movers.push({
    def: offer.def, fromKey: offer.fromKey, fromName: offer.fromName, toKey: offer.toKey, toName: offer.toName, toGoal: offer.toGoal,
    acceptedAt: g.time, gift: giftFor(offer.def, h),
  });
  g.addLog(`🧳 ${offer.def.name} climbs aboard, bound for ${offer.toName}. They brought a small bag and a smaller cake.`, '#ffe8a3');
  return true;
}

export function dismissMove(g: Game) {
  if (!g.moveOffer) return false;
  g.moveCooldown[g.moveOffer.fromKey] = g.time + DAY * 0.7;
  releaseWaiter(g, g.moveOffer);
  g.moveOffer = null;
  return true;
}

/** Resolve a mover's origin: 'home' is Homeport, otherwise a known town record or a region town. */
function originTown(g: Game, fromKey: string): GoalTown | null {
  if (fromKey === 'home') return g.world.homeTown;
  const known = g.towns[fromKey];
  if (known) return { key: fromKey, ...known };
  return townFor(g, { key: fromKey, x: 0, y: 0 });
}

/** Drop off anyone whose destination is the town just docked at. */
export function arriveMovers(g: Game, town: Town) {
  const matchesGoal = (m: typeof g.movers[number]) => {
    if (!m.toGoal) return m.toKey === town.key;
    const from = originTown(g, m.fromKey);
    if (!from) return false;
    return goalMatches(m.toGoal, from, town);
  };
  const arriving = g.movers.filter(matchesGoal);
  if (!arriving.length) return;
  const plan = g.settlementPlan(town);
  const day = Math.floor(g.time / DAY);
  for (const m of arriving) {
    g.movers = g.movers.filter((q) => q !== m);
    const moved = (g.movedIn[town.key] ??= []);
    if (!moved.some((d) => d.id === m.def.id)) moved.push(m.def);
    // Coming back to a town you once left means you are no longer departed from it.
    if (g.departedByTown[town.key]) g.departedByTown[town.key] = g.departedByTown[town.key].filter((id) => id !== m.def.id);
    addTownWealth(g, town, 3);
    const b = bondFor(g, m.def.id);
    b.rides++;
    b.lastDay = day;
    let gift = '';
    if (m.gift.coins) { g.coins += m.gift.coins; gift = `${m.gift.coins} coins`; }
    if (m.gift.res) { g.addRes(m.gift.res.kind, m.gift.res.amt); gift = `${m.gift.res.amt} ${RES_INFO[m.gift.res.kind].name.toLowerCase()}`; }
    g.burst(town.x, town.y - 10, 18, ['#ffd166', '#ffe8a3', '#7fd1e8', '#fff'], 70, 0.9, 1.5, 0, 60);
    g.addLog(`🏡 ${m.def.name} steps down in ${town.name}, thanks you with ${gift || 'a nod'}, and goes to find a room.`, '#ffe8a3');
    // If the destination is alive right now, let them physically arrive at the gate.
    if (g.residentTowns[town.key]) {
      const i = g.residents.filter((r) => r.townKey === town.key).length;
      const r = makeResident(m.def, i, plan, dayPhase(g), town.key);
      r.x = plan.gate.x; r.y = plan.gate.y; r.indoors = false; r.phase = dayPhase(g);
      r.state = 'walk'; r.activity = 'arriving with a bundle';
      sendTo(g, r, r.home.x, r.home.y, 'home', 'home', 'unpacking');
      if (!g.residents.some((q) => q.def.id === m.def.id)) g.residents.push(r);
    }
    meet(g, m.def);
  }
}
