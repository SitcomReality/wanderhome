// Walking, routing, looting and fleeing for one resident.
import type { Game } from '../../engine';
import type { DayPhase, Resident, Spoils } from '../../core/types';
import { routeAlongPaths } from '../../world/settlement';
import type { SettlementPlan } from '../../world/settlement';
import { FLEE_SPEED, WALK_SPEED } from './constants';

export function planFor(g: Game, r: { townKey: string }): SettlementPlan | null {
  const t = g.residentTowns[r.townKey];
  return t ? g.settlementPlan(t) : null;
}

function spotName(spot: Resident['spot']) {
  return spot === 'field' ? 'the bean rows' : spot === 'workshop' ? 'the workshop' : spot === 'well' ? 'the well' : spot === 'green' ? 'the green' : spot === 'watch' ? 'the watchtower' : spot === 'wild' ? 'the wild edge' : spot === 'gate' ? 'the gate' : 'home';
}

export function sendTo(g: Game, r: Resident, x: number, y: number, spot: Resident['spot'], nextState: Resident['nextState'], nextActivity: string) {
  const plan = planFor(g, r);
  r.tx = x; r.ty = y; r.spot = spot;
  r.route = plan ? routeAlongPaths(plan, { x: r.x, y: r.y }, { x, y }) : [{ x, y }];
  r.routeAt = 0;
  r.state = 'walk';
  r.nextState = nextState;
  r.nextActivity = nextActivity;
  r.activity = `heading to ${spotName(spot)}`;
  if (g.time < r.shakenUntil) r.activity = 'keeping out of the way';
}

export function sendHome(g: Game, r: Resident, phase: DayPhase) {
  sendTo(g, r, r.home.x, r.home.y, 'home', 'home', phase === 'night' ? 'in for the night' : 'at home');
}

export function walkSpeed(r: Resident) {
  return r.def.role === 'kid' ? 22 : WALK_SPEED;
}

export function move(r: Resident, dt: number, speed: number) {
  const target = r.route[r.routeAt] ?? { x: r.tx, y: r.ty };
  const dx = target.x - r.x, dy = target.y - r.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) {
    if (r.routeAt < r.route.length - 1) { r.routeAt++; r.walking = false; return false; }
    r.route.length = 0; r.routeAt = 0; r.walking = false;
    return true;
  }
  r.walking = true;
  r.facing = Math.atan2(dy, dx);
  r.walk += dt * (speed / WALK_SPEED);
  const step = Math.min(d, speed * dt);
  r.x += (dx / d) * step; r.y += (dy / d) * step;
  return false;
}

export function arrive(g: Game, r: Resident) {
  if (r.spot === 'home') {
    if (r.phase === 'night' || g.time < r.shakenUntil) {
      r.indoors = true; r.state = 'home';
      r.activity = g.time < r.shakenUntil ? 'keeping out of the way' : 'in for the night';
    } else {
      r.state = 'home'; r.activity = 'at home';
    }
    return;
  }
  r.state = r.nextState;
  r.activity = r.nextActivity;
  if (r.state === 'react') { r.reactUntil = Math.max(r.reactUntil, g.time + 4); r.walking = false; }
  if (r.state === 'rest') r.breakUntil = g.time + r.breakFor;

  // Dwell at each errand of the day's loop: set the dwell deadline, but never advance the
  // index here - updateResidents walks to the next errand once errandUntil passes.
  if (r.state === 'work' && r.errands?.length && r.errands.length > 1) {
    r.errandUntil = g.time + 30 + Math.random() * 30;
    r.wanderAt = Infinity;
    return;
  }
}

export function startLoot(g: Game, r: Resident, s: Spoils) {
  const plan = planFor(g, r);
  r.state = 'loot'; r.spot = 'wild';
  r.tx = s.x; r.ty = s.y;
  r.route = plan ? routeAlongPaths(plan, { x: r.x, y: r.y }, { x: s.x, y: s.y }) : [{ x: s.x, y: s.y }];
  r.routeAt = 0;
  r.activity = 'sprinting for the spoils';
  if (Math.hypot(g.v.x - s.x, g.v.y - s.y) < 600) g.addLog(`🏃 ${r.def.name} spotted the settlement watch's kill and sprinted for it.`, '#ffd166');
}

export function updateFlee(r: Resident, dt: number) {
  if (!move(r, dt, FLEE_SPEED)) return;
  r.indoors = true; r.state = 'home'; r.activity = 'keeping out of the way';
}
