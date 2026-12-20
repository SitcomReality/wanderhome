// Small queries over content data (biome matching, prices, rumour hints…).
import { hash2 } from '../game/world/noise';
import { BIOME_TAGS } from './world/biomes';
import { CAT_INFO } from './vehicle/parts';
import { BIOME, FRAME, GROUND, GRID_MAX_H, GRID_MAX_W, LOCO, MOD, PartRef, RES_INFO, RES_LIST, STARTER_TILES, rebuild } from './registry';
import { BiomeDef, BuffDef, Cost, ModuleDef, SiteKind, Where } from './types';

// ------------------------------------------------------------ helpers
/** Does a biome match a `where` list? 'any' matches everything. */
export function matchesWhere(w: Where, b: BiomeDef | undefined) {
  if (!b) return false;
  if (w === 'any') return true;
  return w.some((x) => (x.startsWith('#') ? !!b.tags?.includes(x.slice(1)) : x === b.id));
}

/** A short phrase describing one random entry of a `where` list, for rumours. */
export function describeWhere(w: Where): string {
  if (w === 'any') return 'towns everywhere';
  const x = w[Math.floor(Math.random() * w.length)];
  if (x.startsWith('#')) { const t = x.slice(1); return `towns in ${BIOME_TAGS[t] ?? t + ' lands'}`; }
  return `${BIOME[x]?.name ?? x} towns`;
}

export function locoSpeed(locoId: string, biomeId: string) {
  const b = BIOME[biomeId];
  return (b && LOCO[locoId]?.ground[b.ground]) ?? 0;
}

export function biomePriceMul(biomeId: string, r: string) {
  const g = BIOME[biomeId]?.goods;
  if (g?.cheap.includes(r)) return 0.55;
  if (g?.dear.includes(r)) return 1.7;
  return 0.9 + hash2(RES_LIST.indexOf(r), biomeId.length * 7 + biomeId.charCodeAt(0), 99) * 0.25;
}

export const BUFF_LABEL: Record<string, string> = { speed: 'speed', yield: 'harvest yield', regen: 'hull repair', luck: 'lucky finds', damage: 'weapon damage' };

export function describeBuff(b: BuffDef) { return `×${b.mult} ${BUFF_LABEL[b.stat] ?? b.stat}`; }

/**
 * Maximum deck size (tiles) the current frame can carry. Frames are the "support" limit:
 * the envelope is 14×10, but a light frame caps growth earlier. The starter timber frame
 * supports the full envelope so 14×10 is reachable.
 */
export function frameSupport(frameId: string): number {
  return FRAME[frameId]?.support ?? GRID_MAX_W * GRID_MAX_H;
}

/** Can the house grow one column/row (or the rear alcove) without exceeding the envelope or frame support? */
export function canExpand(g: { gridW: number; gridH: number; frame: string }, dir: 'w' | 'h' | 'alcove'): boolean {
  if (dir === 'w' && g.gridW >= GRID_MAX_W) return false;
  if (dir === 'h' && g.gridH >= GRID_MAX_H) return false;
  const nextW = g.gridW + (dir === 'w' || dir === 'alcove' ? 1 : 0);
  const nextH = g.gridH + (dir === 'h' ? 1 : 0);
  return nextW * nextH <= frameSupport(g.frame);
}

/**
 * Growth cost for the current deck. The curve is anchored to the 6×4 starter: the first
 * expansion from 24 tiles uses the old first-expansion price (n = 6), and reaching the
 * 14×10 envelope (140 tiles) costs roughly what the old 7×5 maximum did (n = 35).
 */
export function expandCost(w: number, h: number): Cost {
  const n = 6 + Math.max(0, w * h - STARTER_TILES) / 4;
  const c: Cost = { coins: Math.round(40 * Math.pow(1.35, n - 6)), wood: Math.round(10 + n * 3), stone: Math.round(10 + n * 4) };
  if (n >= 10) c.iron = Math.round((n - 8) * 3);
  if (n >= 18) c.metal = Math.round((n - 16) * 2);
  // Early rooms (and the first alcove from the 6×4 starter, n = 6) stay raw-material
  // affordable; later growth also asks for refined goods from the workshop machines.
  if (n >= 8) c.rope = Math.ceil((n - 6) / 2);
  if (n >= 12) c.gears = Math.max(1, Math.floor((n - 10) / 2));
  if (n >= 16) c.glass = Math.max(1, Math.floor((n - 14) / 2));
  return c;
}

/** The kind of spot a part fits: an explicit `site` wins; edge-tagged tools are exterior; everything else is floor. */
export function partSite(def: ModuleDef): SiteKind {
  if (def.site) return def.site;
  if (def.tags?.includes('edge')) return 'exterior';
  return 'floor';
}

/**
 * Building a rear alcove is a lighter job than a full expansion: the same growth curve as
 * expandCost scaled down, tuned so the first one (6×4 → 7×4, n = 6) costs {coins 30, wood 20,
 * stone 20} — reachable around a first ordinary town visit.
 */
export function alcoveCost(w: number, h: number): Cost {
  const e = expandCost(w, h);
  const c: Cost = {
    coins: Math.round((e.coins ?? 0) * 0.75),
    wood: Math.round((e.wood ?? 0) * 0.7),
    stone: Math.round((e.stone ?? 0) * 0.6),
  };
  if (e.iron) c.iron = Math.max(1, Math.round(e.iron * 0.6));
  if (e.metal) c.metal = Math.max(1, Math.round(e.metal * 0.6));
  if (e.rope) c.rope = Math.max(1, Math.round(e.rope * 0.6));
  if (e.gears) c.gears = Math.max(1, Math.round(e.gears * 0.6));
  if (e.glass) c.glass = Math.max(1, Math.round(e.glass * 0.6));
  return c;
}

/** A vague hint about a part, used in rumours so they don't spoil the exact item. */
export function partHint(p: PartRef): string {
  if (p.kind === 'frame') return 'a whole new kind of chassis frame';
  if (p.kind === 'loco') {
    const l = LOCO[p.id];
    const best = Object.entries(l.ground).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).slice(0, 2).map(([g]) => (GROUND[g]?.name ?? g).toLowerCase());
    return `a way for a house to travel over ${best.join(' & ')}`;
  }
  const m = MOD[p.id];
  const rn = (r: string) => (RES_INFO[r]?.name ?? r).toLowerCase();
  if (m.weight < 0) return 'something lighter than air';
  if (m.burns) return `${m.cat === 'power' ? 'an engine' : 'a part'} that runs on ${rn(m.burns.res)}`;
  if (m.sail) return 'a power source that needs no fuel at all';
  if (m.harvest?.bonus) return `a tool for gathering ${m.harvest.bonus.map(rn).join(' & ')}`;
  if (m.weapon) return m.weapon.ammo ? `a weapon that fires ${rn(m.weapon.ammo.res)}` : 'a weapon that needs no ammo';
  if (m.process) return `a machine that turns ${Object.keys(m.process.input).map(rn).join(' & ')} into something better`;
  if (m.comfort && m.comfort > 0) return 'something that makes a home feel cozy';
  if (m.cargo) return 'a new way to haul cargo';
  return `a ${CAT_INFO[m.cat].name.toLowerCase()} gadget`;
}

rebuild();
