// Visits, honks, watchtower fire and town-kill reactions.
import type { Game } from '../../engine';
import { DAY } from '../../core/constants';
import type { Town } from '../../world/world';
import { startleCats } from './cats';
import { RESIDENT_TOWN_KEY } from './constants';
import { bondFor, ensureTownMemory, meet, memoryLine, mirrorHome } from './memory';
import { arriveMovers, offerMove } from './movers';
import { ensureResidents } from './roster';
import { react } from './routines';

/** A familiar face returns. Every docked town remembers its own visitors. */
export function onVisit(g: Game, town: Town) {
  if (!g.played) return;
  ensureResidents(g);
  const m = ensureTownMemory(g, town.key);
  const day = Math.floor(g.time / DAY);
  const previous = m.visits;
  m.visits++;
  if (m.firstDay < 0) m.firstDay = day;
  m.lastDay = day;
  m.lastVisit = g.time;
  mirrorHome(g, m);

  const outside = g.residents.filter((r) => r.townKey === town.key && !r.indoors);
  for (const r of outside) meet(g, r.def);
  arriveMovers(g, town);

  if (m.visits >= 2 && outside.length) {
    const r = outside[Math.floor(Math.random() * outside.length)];
    g.addLog(`💬 ${r.def.name}: ${memoryLine(g, r)}`, '#ffe8a3');
    react(g, r, 'wave', 'glad to see the house', g.v.x, g.v.y, 3);
    if ((g.res.crystal ?? 0) + (g.res.starmetal ?? 0) >= 1) {
      const tinker = outside.find((q) => q.def.role === 'tinker');
      if (tinker) g.addLog(`💬 ${tinker.def.name}: Is that starmetal? I promise not to take it apart.`, '#ffe8a3');
    }
  } else if (previous === 0 && town.key === RESIDENT_TOWN_KEY && outside.length) {
    g.addLog(`💬 ${outside[0].def.name}: Welcome to ${town.name}. Mind the chickens.`, '#ffe8a3');
  }
  offerMove(g, town);
}

/** The horn is the easiest way to get a wave out of a town. */
export function onHonk(g: Game) {
  if (!g.played) return;
  ensureResidents(g);
  const towns = g.nearTowns.filter((t) => Math.hypot(t.x - g.v.x, t.y - g.v.y) < 700);
  if (!towns.length) return;
  for (const t of towns) {
    const m = ensureTownMemory(g, t.key);
    m.honks++;
    m.lastHonk = g.time;
    mirrorHome(g, m);
  }

  const near = g.residents.filter((r) => !r.indoors && r.state !== 'loot' && r.state !== 'flee' && Math.hypot(r.x - g.v.x, r.y - g.v.y) < 500);
  for (const r of near) {
    react(g, r, 'wave', 'waving at the house', g.v.x, g.v.y, 2.4);
    bondFor(g, r.def.id).honks++;
  }
  if (near.length && g.time - g.residentHonkLog > 12) {
    g.residentHonkLog = g.time;
    g.addLog(`👋 ${near[0].def.name} waves back.`, '#ffe8a3');
  }
  startleCats(g, g.v.x, g.v.y, 1.4);
}

/** A settlement watch has fired. Everyone outside looks up; the cats bolt. */
export function onWatchFire(g: Game, town: Town, x: number, y: number) {
  if (g.time - g.residentWatchReact < 4) return;
  g.residentWatchReact = g.time;
  const near = g.residents.filter((r) => r.townKey === town.key && !r.indoors && r.state !== 'loot' && r.state !== 'flee' && Math.hypot(r.x - x, r.y - y) < 540);
  for (const r of near) react(g, r, 'look', 'looking toward the watchtower', x, y, 3);
  startleCats(g, x, y, 1.1);
}

/** Called by weapons.killMob when a town-watch shot lands the killing blow. */
export function onTownKill(g: Game, x: number, y: number) {
  let town: Town | null = null, bd = 340;
  for (const t of g.nearTowns) { const d = Math.hypot(t.x - x, t.y - y); if (d < bd) { bd = d; town = t; } }
  if (!town) return;
  if (g.residentSpoils.length > 5) return;
  g.residentSpoils.push({ x, y, t: g.time + 2, claimed: false, hesitated: false, townKey: town.key });
}
