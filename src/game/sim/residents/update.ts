// Per-tick resident behavior plus loot and spoils housekeeping.
import type { Game } from '../../engine';
import { DAY } from '../../core/constants';
import type { Resident } from '../../core/types';
import { RES_INFO } from '../../../content/index';
import { hash2 } from '../../world/noise';
import { TOWN_RADIUS } from '../../world/world';
import { townFor } from '../vehicle/navigation';
import { updateCat } from './cats';
import { BREAK_LINES, LOOT_RANGE, LOOT_SPEED, SPOIL_LIFE, THREAT_RANGE, WATCHDOG_RANGE } from './constants';
import { dayPhase, pick } from './memory';
import { releaseWaiter } from './movers';
import { arrive, move, planFor, sendTo, startLoot, updateFlee, walkSpeed } from './movement';
import { ensureResidents } from './roster';
import { assignSchedule, maybeTrait, returnFromReact, startDayRoutine } from './routines';

function updateLoot(g: Game, r: Resident, dt: number) {
  const s = g.residentSpoils.find((q) => !q.claimed && q.townKey === r.townKey && Math.hypot(q.x - r.tx, q.y - r.ty) < 2);
  const plan = planFor(g, r);
  if (!s) { r.state = 'walk'; if (plan) assignSchedule(g, r, dayPhase(g), plan); return; }
  const threat = g.mobs.some((m) => Math.hypot(m.x - r.x, m.y - r.y) < WATCHDOG_RANGE || Math.hypot(m.x - s.x, m.y - s.y) < WATCHDOG_RANGE);
  if (threat) {
    s.claimed = true;
    r.state = 'flee'; r.spot = 'home'; r.route = [];
    r.tx = r.home.x; r.ty = r.home.y;
    r.shakenUntil = g.time + 75;
    r.activity = 'beating a retreat';
    if (Math.hypot(g.v.x - r.x, g.v.y - r.y) < 600) g.addLog(`${r.def.name} thought better of it and ran for home.`, '#ffd166');
    return;
  }
  if (!move(r, dt, LOOT_SPEED)) return;
  s.claimed = true;
  const i = g.pickups.findIndex((p) => p.town && Math.hypot(p.x - s.x, p.y - s.y) < 32);
  if (i >= 0) {
    const p = g.pickups[i];
    g.pickups.splice(i, 1);
    const what = p.kind === 'coins' ? `${p.amt} coins` : `${p.amt} ${RES_INFO[p.kind].name.toLowerCase()}`;
    if (Math.hypot(g.v.x - s.x, g.v.y - s.y) < 600) g.addLog(`🏃 ${r.def.name} scooped up ${what} for the town.`, '#ffd166');
  } else if (Math.hypot(g.v.x - s.x, g.v.y - s.y) < 600) {
    g.addLog(`${r.def.name} reached the spoils just as they vanished.`, '#7fd1e8');
  }
  r.state = 'walk';
  if (plan) assignSchedule(g, r, dayPhase(g), plan);
}

function updateSpoils(g: Game) {
  if (!g.residentSpoils.length) return;
  for (const s of g.residentSpoils) {
    if (s.claimed || g.time < s.t) continue;
    const r = g.residents.find((q) => q.townKey === s.townKey && q.def.trait === 'bold' && !q.indoors && q.state !== 'loot' && q.state !== 'flee' && q.shakenUntil <= g.time);
    if (!r || Math.hypot(r.x - s.x, r.y - s.y) > LOOT_RANGE) continue;
    const threat = g.mobs.some((m) => Math.hypot(m.x - s.x, m.y - s.y) < THREAT_RANGE);
    if (threat) {
      if (!s.hesitated) {
        s.hesitated = true;
        if (Math.hypot(g.v.x - s.x, g.v.y - s.y) < 600) g.addLog(`${r.def.name} eyed the spoils, then the critter, and decided to be sensible.`, '#7fd1e8');
      }
      continue;
    }
    startLoot(g, r, s);
    break;
  }
  g.residentSpoils = g.residentSpoils.filter((s) => !s.claimed && g.time - s.t < SPOIL_LIFE);
}

function chatter(g: Game, dt: number) {
  g.residentChatterT -= dt;
  if (g.residentChatterT > 0 || !g.played) return;
  g.residentChatterT = 75 + Math.random() * 60;
  const outside = g.residents.filter((r) => !r.indoors && Math.hypot(r.x - g.v.x, r.y - g.v.y) < 750);
  if (!outside.length) return;
  const r = outside[(Math.random() * outside.length) | 0];
  g.addLog(`💬 ${r.def.line}`, '#ffe8a3');
}

function fidget(g: Game, r: Resident, dt: number) {
  r.anim += dt;
  if (Math.random() < dt * 0.22) r.facing += (Math.random() - 0.5) * 0.9;
  if (r.def.role === 'gardener' && Math.random() < dt * 1.1) {
    g.part(r.x + 3, r.y - 1, (Math.random() - 0.5) * 8, -10 - Math.random() * 10, 0.35, 1.2, 'rgba(105,75,45,0.75)', 2, 90, 1);
  } else if (r.def.role === 'tinker' && Math.random() < dt * 0.7) {
    g.part(r.x + 2.5, r.y - 6, (Math.random() - 0.5) * 10, -8, 0.25, 1, '#ffd166', 3, 30, 1);
  } else if (r.def.role === 'baker' && Math.random() < dt * 0.5) {
    g.part(r.x + 2, r.y - 7, (Math.random() - 0.5) * 5, -5, 0.4, 1.1, 'rgba(241,231,211,0.6)', 1, 20, 1);
  }
}

export function updateResidents(g: Game, dt: number) {
  ensureResidents(g);
  const phase = dayPhase(g);
  g.residentPhase = phase;
  updateSpoils(g);
  if (g.moveOffer && g.docked?.key !== g.moveOffer.fromKey) {
    // Keep the offer while the house is still in the offering town's footprint. Docking
    // state is rebuilt after a load (and lags the update loop by a frame), so checking
    // only `docked` would drop a freshly loaded offer before the house has a chance to re-dock.
    const origin = townFor(g, { key: g.moveOffer.fromKey, x: 0, y: 0 });
    const nearOrigin = !!origin && Math.hypot(g.v.x - origin.x, g.v.y - origin.y) < TOWN_RADIUS[origin.tier] + 40;
    if (!nearOrigin) {
      releaseWaiter(g, g.moveOffer);
      g.moveOffer = null;
    }
  }
  if (g.moveOffer && g.time - g.moveOffer.since > 210) {
    const name = g.moveOffer.def.name;
    releaseWaiter(g, g.moveOffer);
    g.moveOffer = null;
    if (g.docked && Math.hypot(g.v.x - g.docked.x, g.v.y - g.docked.y) < 700) g.addLog(`🧳 ${name} gives up on the lift and goes back to ${g.docked.name}.`, '#7fd1e8');
  }

  for (const r of g.residents) {
    const plan = planFor(g, r);
    if (!plan) continue;
    if (g.time < r.shakenUntil) {
      if (!r.indoors) {
        if (r.state !== 'flee') { r.state = 'flee'; r.route = []; r.tx = r.home.x; r.ty = r.home.y; r.activity = 'keeping out of the way'; }
        updateFlee(r, dt);
      } else { r.state = 'home'; r.activity = 'keeping out of the way'; }
      continue;
    }
    if (r.state === 'loot') { updateLoot(g, r, dt); continue; }
    if (r.state === 'flee') { updateFlee(r, dt); if (r.indoors) r.state = 'home'; continue; }

    if (r.phase !== phase) {
      r.phase = phase;
      if (phase === 'day') {
        if (r.indoors) {
          r.wakeAt = g.time + 2 + hash2(Math.floor(g.time / DAY), Math.floor(r.seed * 997), 12) * 8;
          r.breakAt = Infinity;
          r.activity = 'having a slow morning';
        } else {
          startDayRoutine(g, r, plan);
        }
      } else {
        r.wakeAt = 0;
        assignSchedule(g, r, phase, plan);
      }
    }

    if (r.indoors) {
      if (phase === 'day' && g.time >= r.wakeAt) {
        r.indoors = false; r.x = r.home.x; r.y = r.home.y;
        startDayRoutine(g, r, plan);
      } else {
        r.activity = phase === 'night' ? 'in for the night' : phase === 'day' ? 'having a slow morning' : 'at home';
        continue;
      }
    }

    if (r.state === 'work' || r.state === 'rest' || r.state === 'social') {
      if (maybeTrait(g, r, plan)) continue;
    }

    if (r.state === 'walk') {
      if (r.walking && Math.random() < dt * 2.2) g.part(r.x, r.y - 0.5, (Math.random() - 0.5) * 4, -2, 0.3, 1.1, 'rgba(210,190,150,0.35)', 2, 0, 1);
      if (move(r, dt, walkSpeed(r))) arrive(g, r);
      continue;
    }

    if (r.state === 'react') {
      r.anim += dt;
      if (g.time >= r.reactUntil) returnFromReact(g, r, plan);
      continue;
    }

    if (r.state === 'rest' || r.state === 'social') {
      fidget(g, r, dt);
      if (r.state === 'rest') {
        const other = g.residents.find((q) => q !== r && q.townKey === r.townKey && !q.indoors && (q.state === 'rest' || q.state === 'social') && Math.hypot(q.x - r.x, q.y - r.y) < 22);
        if (other) { r.state = 'social'; r.activity = `talking with ${other.def.name}`; r.facing = Math.atan2(other.y - r.y, other.x - r.x); }
      }
      if (r.breakUntil !== Infinity && g.time >= r.breakUntil) {
        r.breakAt = g.time + 45 + Math.random() * 45;
        r.wanderAt = g.time + 3 + Math.random() * 4;
        sendTo(g, r, r.workX, r.workY, r.workSpot, 'work', r.workActivity);
      }
      continue;
    }

    if (r.state === 'work') {
      fidget(g, r, dt);
      if (g.time >= r.breakAt) {
        r.breakAt = Infinity;
        sendTo(g, r, r.breakX, r.breakY, r.breakSpot, 'rest', pick(BREAK_LINES, Math.random()));
      } else if (r.errands?.length && r.errands.length > 1) {
        // Dwell at the current errand until errandUntil; then walk to the next one.
        if (g.time >= r.errandUntil) {
          r.errandAt = (r.errandAt + 1) % r.errands.length;
          const e = r.errands[r.errandAt];
          r.workX = e.x; r.workY = e.y; r.workSpot = e.spot; r.workActivity = e.activity;
          sendTo(g, r, e.x, e.y, e.spot, 'work', e.activity);
        }
      } else if (g.time >= r.wanderAt) {
        // Single-spot roles potter around their anchor on the old cadence.
        const radius = r.def.role === 'gardener' ? 13 : r.def.role === 'kid' ? 18 : r.def.role === 'watch' ? 5 : r.def.role === 'courier' ? 6 : 8;
        const a = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * radius;
        sendTo(g, r, r.workX + Math.cos(a) * rad, r.workY + Math.sin(a) * rad, r.workSpot, 'work', r.workActivity);
        r.activity = r.workActivity;
        r.wanderAt = g.time + 25 + Math.random() * 35;
      }
    }

    if (r.state === 'home' && phase !== 'night') {
      if (phase === 'day') startDayRoutine(g, r, plan);
      else assignSchedule(g, r, phase, plan);
    }
  }
  for (const c of Object.values(g.townCats)) updateCat(g, c, dt, phase);
  chatter(g, dt);
}
