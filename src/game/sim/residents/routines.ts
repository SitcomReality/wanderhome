// Daily work, street errands, breaks, reactions and trait interruptions.
import type { Game } from '../../engine';
import { DAY } from '../../core/constants';
import type { DayPhase, Resident } from '../../core/types';
import type { ResidentRole } from '../../../content/index';
import type { SettlementPlan } from '../../world/settlement';
import { dayHash, dayPhase, pick } from './memory';
import { GARDEN_LINES, TINKER_LINES, KID_LINES, WATCH_LINES, BAKER_LINES, COURIER_LINES } from './constants';
import { sendHome, sendTo } from './movement';

/** Stop what you are doing, look at something, and react for a few seconds. */
export function react(g: Game, r: Resident, kind: NonNullable<Resident['reactKind']>, activity: string, x: number, y: number, forSeconds: number) {
  if (r.indoors || r.state === 'loot' || r.state === 'flee') return;
  if (g.moveOffer?.def.id === r.def.id) return;
  r.state = 'react';
  r.walking = false;
  r.reactKind = kind;
  r.reactUntil = g.time + forSeconds;
  r.facing = Math.atan2(y - r.y, x - r.x);
  r.activity = activity;
}

export function returnFromReact(g: Game, r: Resident, plan: SettlementPlan) {
  r.reactKind = null;
  if (r.phase === 'day' && r.workSpot !== 'home') sendTo(g, r, r.workX, r.workY, r.workSpot, 'work', r.workActivity);
  else assignSchedule(g, r, r.phase, plan);
}

/** A small, personal exception to the day's routine: curiosity, play, a patrol, or a bold look. */
export function maybeTrait(g: Game, r: Resident, plan: SettlementPlan) {
  if (g.time < r.traitAt) return false;
  r.traitAt = g.time + 6 + Math.random() * 7;
  if (g.time < r.shakenUntil || dayPhase(g) !== 'day') return false;
  if (Math.random() > 0.38) return false;

  if (r.def.trait === 'curious') {
    if ((g.parked || g.docked) && Math.hypot(g.v.x - r.x, g.v.y - r.y) < 160) {
      const side = Math.floor(r.seed) % 2 ? 1 : -1;
      sendTo(g, r, g.v.x + side * 24, g.v.y + 14, 'green', 'react', "inspecting the house's wheels");
      r.reactKind = 'curious';
      r.reactUntil = g.time + 8;
      return true;
    }
  } else if (r.def.trait === 'playful') {
    const playmate = g.residents.find((q) => q.townKey === r.townKey && q.def.role === 'watch' && !q.indoors);
    if (playmate && Math.random() < 0.55 && Math.hypot(playmate.x - r.x, playmate.y - r.y) < 190) {
      sendTo(g, r, playmate.x + 10, playmate.y + 6, 'watch', 'react', `following ${playmate.def.name} around`);
      r.reactKind = 'play';
      r.reactUntil = g.time + 7;
      return true;
    }
    const a = Math.random() * Math.PI * 2, rad = 12 + Math.random() * 16;
    sendTo(g, r, r.workX + Math.cos(a) * rad, r.workY + Math.sin(a) * rad, r.workSpot, 'react', 'chasing a beetle');
    r.reactKind = 'play';
    r.reactUntil = g.time + 5;
    return true;
  } else if (r.def.trait === 'steady') {
    const side = Math.floor(r.seed) % 2 ? 1 : -1;
    sendTo(g, r, plan.gate.x + side * 5, plan.gate.y + 4, 'gate', 'react', 'checking the gate');
    r.reactKind = 'look';
    r.reactUntil = g.time + 7;
    return true;
  } else if (r.def.trait === 'bold') {
    const mob = g.mobs.find((m) => Math.hypot(m.x - plan.gate.x, m.y - plan.gate.y) < 190);
    if (mob) {
      sendTo(g, r, plan.gate.x, plan.gate.y + 4, 'gate', 'react', 'sizing up the critter');
      r.reactKind = 'curious';
      r.reactUntil = g.time + 5;
      return true;
    }
  } else if (r.def.trait === 'dreamy') {
    sendTo(g, r, plan.green.x, plan.green.y + 2, 'green', 'react', 'watching the clouds');
    r.reactKind = 'look';
    r.reactUntil = g.time + 8;
    return true;
  } else if (r.def.trait === 'wry') {
    sendTo(g, r, plan.well.x, plan.well.y + 4, 'well', 'react', 'telling a very dry joke');
    r.reactKind = 'play';
    r.reactUntil = g.time + 5;
    return true;
  }
  return false;
}

/** Lay out one day's work, break and potter. Re-rolled whenever the day or phase changes. */
export function startDayRoutine(g: Game, r: Resident, plan: SettlementPlan) {
  r.day = Math.floor(g.time / DAY);
  const h = (salt: number) => dayHash(r, salt);
  const role = r.def.role;

  // Street errands: a small loop of anchor points so residents walk the streets
  // instead of standing at one static work spot all day.
  const loop = errandLoop(role, plan, h);
  r.errands = loop;
  r.errandAt = 0;
  r.errandUntil = Infinity;

  let x: number, y: number, spot: Resident['spot'], activity: string;
  const first = loop[0];
  x = first.x; y = first.y; spot = first.spot; activity = first.activity;

  r.workX = x; r.workY = y; r.workSpot = spot; r.workActivity = activity;
  r.breakAt = g.time + 32 + h(4) * 58;
  r.breakFor = 9 + h(5) * 10;
  const breakSpots: { x: number; y: number; spot: Resident['spot'] }[] = [
    { x: plan.well.x, y: plan.well.y, spot: 'well' },
    { x: plan.green.x, y: plan.green.y, spot: 'green' },
  ];
  if (role === 'gardener') breakSpots.push({ x: plan.field.x, y: plan.field.y, spot: 'field' });
  if (role === 'watch' || role === 'courier') breakSpots.push({ x: plan.watch.x, y: plan.watch.y, spot: 'watch' });
  if (role === 'baker') breakSpots.push({ x: plan.well.x + 12, y: plan.well.y + 6, spot: 'well' });
  const b = breakSpots[Math.min(breakSpots.length - 1, Math.floor(h(6) * breakSpots.length))];
  r.breakX = b.x + (h(7) - 0.5) * 8;
  r.breakY = b.y + 4 + (h(8) - 0.5) * 5;
  r.breakSpot = b.spot;
  r.breakUntil = Infinity;
  r.wanderAt = g.time + 2 + h(9) * 5;
  r.anim = h(10) * 8;
  sendTo(g, r, x, y, spot, 'work', activity);
}

/** Street errand loops: residents cycle through anchor points during the day so the
 *  streets feel lived-in instead of everyone standing at one static work spot. */
function errandLoop(role: ResidentRole, plan: SettlementPlan, h: (n: number) => number): { x: number; y: number; spot: Resident['spot']; activity: string }[] {
  // Anchor a jittered point at a real plan position (x base from the point's x, y base from its y).
  const j = (p: { x: number; y: number }, salt: number, spreadX = 10, spreadY = 6) => ({
    x: p.x + (h(salt) - 0.5) * spreadX,
    y: p.y + (h(salt + 1) - 0.5) * spreadY,
  });
  const house = plan.houses[Math.floor(h(99) * plan.houses.length)] ?? { x: plan.center.x, y: plan.center.y, door: plan.center, seed: 0.5 };
  const gate = { x: plan.gate.x + 4, y: plan.gate.y + 4 };
  switch (role) {
    case 'gardener': return [
      { ...j(plan.field, 1), spot: 'field', activity: pick(GARDEN_LINES, h(3)) },
      { ...j(plan.well, 2), spot: 'well', activity: 'hauling water from the well' },
      { ...j(plan.green, 3), spot: 'green', activity: 'potting seedlings on the green' },
    ];
    case 'tinker': return [
      { ...j(plan.workshop, 4), spot: 'workshop', activity: pick(TINKER_LINES, h(3)) },
      { ...j(plan.green, 5), spot: 'green', activity: 'mending a kettle by the green' },
      { ...j(plan.well, 6), spot: 'well', activity: 'sorting a jar of bolts at the well' },
    ];
    case 'kid': return [
      { ...j(plan.green, 7), spot: 'green', activity: pick(KID_LINES, h(3)) },
      { ...j(plan.field, 8), spot: 'field', activity: 'chasing a beetle through the beans' },
    ];
    case 'baker': return [
      { ...j(plan.workshop, 9), spot: 'workshop', activity: pick(BAKER_LINES, h(3)) },
      { ...j({ x: plan.well.x + 8, y: plan.well.y }, 10), spot: 'well', activity: 'cooling loaves by the well' },
      { ...j(plan.green, 11), spot: 'green', activity: 'taking bread to market' },
    ];
    case 'courier': return [
      { ...j(gate, 12), spot: 'gate', activity: pick(COURIER_LINES, h(3)) },
      { ...j(plan.well, 13), spot: 'well', activity: 'a parcel for the well-keeper' },
      { ...j(house.door, 13), spot: 'gate', activity: 'door-to-door with a small bundle' },
      { ...j(plan.gate, 14), spot: 'gate', activity: 'sorting the next round of parcels' },
    ];
    case 'watch': return [
      { ...j(plan.watch, 15), spot: 'watch', activity: pick(WATCH_LINES, h(3)) },
      { ...j(plan.gate, 16), spot: 'gate', activity: 'pacing the gate road' },
      { ...j(plan.well, 17), spot: 'well', activity: 'scanning the treeline' },
    ];
    default: return [
      { ...j(plan.green, 18), spot: 'green', activity: 'walking a turn around the green' },
    ];
  }
}

export function assignSchedule(g: Game, r: Resident, phase: DayPhase, plan: SettlementPlan) {
  if (g.time < r.shakenUntil) { sendHome(g, r, phase); return; }

  if (phase === 'night') {
    r.breakAt = Infinity; r.breakUntil = Infinity;
    if (r.def.role === 'watch') {
      r.workX = plan.watch.x; r.workY = plan.watch.y; r.workSpot = 'watch'; r.workActivity = 'keeping watch';
      r.wanderAt = g.time + 3 + dayHash(r, 21) * 5;
      sendTo(g, r, r.workX, r.workY, 'watch', 'work', 'keeping watch');
    } else sendHome(g, r, phase);
    return;
  }

  if (phase === 'dusk') {
    r.breakAt = Infinity; r.breakUntil = Infinity;
    if (r.def.role === 'kid') sendTo(g, r, plan.green.x, plan.green.y + 4, 'green', 'social', 'playing one last game on the green');
    else if (r.def.role === 'courier') sendTo(g, r, plan.gate.x, plan.gate.y + 4, 'gate', 'social', 'watching the road go home');
    else sendTo(g, r, plan.well.x, plan.well.y + 4, 'well', 'social', 'trading news at the well');
    return;
  }

  startDayRoutine(g, r, plan);
}
