// Town cats: spawning, wandering, naps and startled reactions.
import type { Game } from '../../engine';
import type { DayPhase, TownCat } from '../../core/types';
import type { Town } from '../../world/world';
import { hash2 } from '../../world/noise';
import { CAT_COLORS, CAT_RUN, CAT_WALK, RESIDENT_TOWN_KEY } from './constants';
import { CAT_NAMES, TOWN_CAT } from '../../../content/index';

export function ensureCat(g: Game, t: Town) {
  if (g.townCats[t.key]) return;
  const roll = hash2(t.tx, t.ty, 7070 + g.world.seed);
  if (t.key !== RESIDENT_TOWN_KEY && roll > 0.78) return;
  const plan = g.settlementPlan(t);
  const h = hash2(t.tx, t.ty, 7071 + g.world.seed);
  const palette = CAT_COLORS[Math.floor(h * CAT_COLORS.length) % CAT_COLORS.length];
  const name = t.key === RESIDENT_TOWN_KEY ? TOWN_CAT.name : CAT_NAMES[Math.floor(hash2(t.ty, t.tx, 7072) * CAT_NAMES.length) % CAT_NAMES.length];
  g.townCats[t.key] = {
    townKey: t.key, name,
    color: t.key === RESIDENT_TOWN_KEY ? TOWN_CAT.color : palette[0],
    accent: t.key === RESIDENT_TOWN_KEY ? TOWN_CAT.accent : palette[1],
    x: plan.well.x + 7, y: plan.well.y + 4, tx: plan.well.x + 7, ty: plan.well.y + 4,
    facing: 0, walk: 0, anim: 0, state: 'sleep', until: g.time + 9, nextAt: g.time + 12,
    activity: 'asleep by the well',
  };
}

function moveCat(c: TownCat, dt: number, speed: number) {
  const dx = c.tx - c.x, dy = c.ty - c.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) return true;
  c.facing = Math.atan2(dy, dx);
  c.walk += dt * (speed / CAT_WALK);
  const step = Math.min(d, speed * dt);
  c.x += (dx / d) * step; c.y += (dy / d) * step;
  return false;
}

export function startleCats(g: Game, x: number, y: number, forSeconds: number) {
  for (const c of Object.values(g.townCats)) {
    if (Math.hypot(c.x - x, c.y - y) > 300) continue;
    const a = Math.atan2(c.y - y, c.x - x) || 0;
    c.state = 'startle';
    c.until = g.time + forSeconds;
    c.nextAt = g.time + 1.2;
    c.activity = 'startled';
    c.tx = c.x + Math.cos(a) * 18;
    c.ty = c.y + Math.sin(a) * 10;
  }
}

export function updateCat(g: Game, c: TownCat, dt: number, phase: DayPhase) {
  const t = g.residentTowns[c.townKey];
  if (!t) return;
  const plan = g.settlementPlan(t);
  c.anim += dt;

  const pip = g.residents.find((r) => r.townKey === c.townKey && r.def.role === 'kid' && !r.indoors);
  if (pip && pip.walking && Math.hypot(pip.x - c.x, pip.y - c.y) < 18 && Math.random() < dt * 0.35) startleCats(g, pip.x, pip.y, 1.2);

  if (g.time < c.until) {
    if (c.state === 'wander' || c.state === 'follow' || c.state === 'startle') moveCat(c, dt, c.state === 'startle' ? CAT_RUN : CAT_WALK);
    return;
  }

  if (phase === 'night') {
    const watcher = g.residents.find((r) => r.townKey === c.townKey && r.def.role === 'watch' && !r.indoors);
    if (watcher) {
      c.state = 'follow'; c.tx = watcher.x + 9; c.ty = watcher.y + 3;
      c.activity = `following ${watcher.def.name}`; c.until = g.time + 2.5; c.nextAt = g.time + 2.5;
      moveCat(c, dt, CAT_WALK);
      return;
    }
  }

  if (g.time >= c.nextAt) {
    c.nextAt = g.time + 8 + Math.random() * 10;
    const roll = Math.random();
    if (roll < 0.3) {
      c.state = 'sleep'; c.until = g.time + 9 + Math.random() * 10; c.activity = 'curling up for a nap';
    } else if (roll < 0.7) {
      const spot = Math.random() < 0.5 ? plan.well : plan.green;
      c.state = 'wander'; c.tx = spot.x + (Math.random() - 0.5) * 26; c.ty = spot.y + 4 + (Math.random() - 0.5) * 14;
      c.until = g.time + 5 + Math.random() * 4; c.activity = 'padding across the square';
    } else {
      c.state = 'sit'; c.until = g.time + 5 + Math.random() * 6; c.activity = 'sitting in a sunbeam';
    }
  }
  if (c.state === 'wander' || c.state === 'follow' || c.state === 'startle') moveCat(c, dt, c.state === 'startle' ? CAT_RUN : CAT_WALK);
}
