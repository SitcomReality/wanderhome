// Saving and loading the current run (the family meta is saved separately).
import type { Game } from '../engine';
import { SAVE_KEY, noCaps, zeroRes } from '../core/constants';
import { BIOME, EDGE, FRAME, GRID_MAX_H, GRID_MAX_W, LOCO, MOD, PART, RESIDENT_ROLES, RESIDENT_TRAITS, RES_LIST, Res, ResidentDef, STARTER_GRID_H, STARTER_GRID_W, STARTER_PARTS, TERRAIN_INFO } from '../../content/index';
import { meta, saveMeta } from '../family/meta';
import { applyOfflineProgress } from './offline';
import { parseExplored, serializeExplored } from './explored';
import { validateProject } from './vehicle/project';
import { edgePlacementValid, edgeMountOf, type EdgePlacement } from './vehicle/layout';
import { normalizeDressing } from './vehicle/dressing';
import type { JourneyEntry, PanelPrefs } from '../core/types';

export function save(g: Game) {
  if ((globalThis as any).__wanderhausNoSave) return;
  const data = {
    v: 16, gen: meta.generation, seedStr: g.seedStr, coins: g.coins, res: g.res, keep: g.keep, collectCap: g.collectCap, project: g.project, seenRes: g.seenRes, gridW: g.gridW, gridH: g.gridH, grid: g.grid, gridRot: g.gridRot ?? {}, edgeLayer: g.edgeLayer ?? [], roofMode: g.roofMode ?? 'auto',
    mediaBuffers: g.mediaBuffers ?? {}, networkSeen: g.networkSeen ?? [], dressing: g.dressing ?? [],
    loco: g.loco, ownedLocos: g.ownedLocos, frame: g.frame, ownedFrames: g.ownedFrames, known: g.known, locker: g.locker, lockerFrom: g.lockerFrom, gridFrom: g.gridFrom, pins: g.pins, rumors: g.rumors,
    vx: g.v.x, vy: g.v.y, angle: g.v.angle, hp: g.v.hp,
    settings: g.settings, stats: g.stats, towns: g.towns, townSat: g.townSat, autoSellRes: g.autoSellRes, residentMemory: g.residentMemory,
    townWealth: g.townWealth, townMemory: g.townMemory, residentBonds: g.residentBonds,
    townPins: g.townPins, townHidden: g.townHidden, uiPrefs: g.uiPrefs,
    townRep: g.townRep, journey: g.journey,
    movers: g.movers, moveOffer: g.moveOffer, departedByTown: g.departedByTown, movedIn: g.movedIn,
    rates: g.rates, mode: g.mode, headingAngle: g.headingAngle, time: g.time, lastSave: Date.now(),
    visited: g.visited, explored: serializeExplored(g), buffs: g.buffs.map((b) => ({ ...b, left: b.until - g.time })),
    runBiomes: g.runBiomes, biomeTime: g.biomeTime, crew: g.crew ? { ...g.crew, left: g.crew.until - g.time } : null,
    visitor: g.visitor ? { ...g.visitor, left: Math.max(0, g.visitor.expires - g.time) } : null,
  };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* ignore */ }
  saveMeta();
}

export function applySave(g: Game, s: any) {
  const oldRes = { ...(s.res ?? {}) };
  if (oldRes.ore !== undefined) { oldRes.iron = (oldRes.iron ?? 0) + oldRes.ore; delete oldRes.ore; }
  g.coins = s.coins ?? g.coins;
  g.res = { ...zeroRes() };
  for (const r of RES_LIST) if (typeof oldRes[r] === 'number') g.res[r] = oldRes[r];
  if (s.keep) for (const r of RES_LIST) if (typeof s.keep[r] === 'number') g.keep[r] = s.keep[r];
  g.collectCap = noCaps();
  if (s.collectCap) for (const r of RES_LIST) {
    const v = s.collectCap[r];
    if (typeof v === 'number' && Number.isFinite(v)) g.collectCap[r] = v < 0 ? -1 : Math.max(0, Math.floor(v));
  }
  g.seenRes = Array.isArray(s.seenRes) ? s.seenRes.filter((r: string) => RES_LIST.includes(r as Res)) : RES_LIST.filter((r) => g.res[r] > 0);
  for (const r of ['wood', 'stone', 'fiber'] as Res[]) if (!g.seenRes.includes(r)) g.seenRes.push(r);
  // The 6×4 starter is the safe fallback for a damaged/absent deck size.
  const w = Number.isInteger(s.gridW) && s.gridW >= 1 && s.gridW <= GRID_MAX_W ? s.gridW : STARTER_GRID_W;
  const h = Number.isInteger(s.gridH) && s.gridH >= 1 && s.gridH <= GRID_MAX_H ? s.gridH : STARTER_GRID_H;
  g.gridW = w; g.gridH = h;
  const rawGrid: (string | null)[] = Array.isArray(s.grid) ? s.grid : [];
  g.grid = rawGrid.map((id) => (id === 'lamp' ? 'lava' : id && MOD[id] ? id : null));
  while (g.grid.length < GRID_MAX_W * GRID_MAX_H) g.grid.push(null);
  if (g.grid.length > GRID_MAX_W * GRID_MAX_H) g.grid.length = GRID_MAX_W * GRID_MAX_H;
  // Layout fields: rotation per anchor and edge placements (four-sided, hull or interior).
  g.gridRot = {};
  if (s.gridRot && typeof s.gridRot === 'object') {
    for (const k of Object.keys(s.gridRot)) {
      const idx = Number(k);
      const v = s.gridRot[k];
      if (idx >= 0 && idx < GRID_MAX_W * GRID_MAX_H && typeof v === 'number' && [0, 1, 2, 3].includes(v)) g.gridRot[idx] = v;
    }
  }
  g.edgeLayer = [];
  if (Array.isArray(s.edgeLayer)) {
    for (const e of s.edgeLayer) {
      if (!e || typeof e !== 'object') continue;
      if (typeof e.id !== 'string' || !EDGE[e.id]) continue;
      if (!Number.isInteger(e.cell) || e.cell < 0 || e.cell >= GRID_MAX_W * GRID_MAX_H) continue;
      if (e.side !== 'n' && e.side !== 'e' && e.side !== 's' && e.side !== 'w') continue;
      // Validate mount/boundary shape; repairLayout prunes again after load.
      if (!edgePlacementValid(e as EdgePlacement, edgeMountOf(EDGE[e.id]), w, h)) continue;
      const from = e.from === 'crafted' || e.from === 'bought' || e.from === 'gifted' || e.from === 'found' ? e.from : 'crafted';
      g.edgeLayer.push({ id: e.id, cell: e.cell, side: e.side, from });
    }
  }
  g.roofMode = s.roofMode === 'closed' || s.roofMode === 'cutaway' ? s.roofMode : 'auto';
  // v11 machine-network buffers (stored fuel/heat). Validate shape here; the solver clamps
  // each value to its part's current buffer capacity once the layout is rebuilt.
  g.mediaBuffers = {};
  if (s.mediaBuffers && typeof s.mediaBuffers === 'object') {
    for (const key of Object.keys(s.mediaBuffers).slice(0, 200)) {
      const idx = Number(key);
      const e = s.mediaBuffers[key];
      if (!Number.isInteger(idx) || idx < 0 || idx >= GRID_MAX_W * GRID_MAX_H || !e || typeof e !== 'object') continue;
      if (typeof e.id !== 'string' || !MOD[e.id]) continue;
      const entry: { id: string; fuel?: number; heat?: number } = { id: e.id };
      for (const media of ['fuel', 'heat'] as const) {
        const v = e[media];
        if (typeof v === 'number' && Number.isFinite(v) && v >= 0) entry[media] = v;
      }
      g.mediaBuffers[idx] = entry;
    }
  }
  g.networkSeen = Array.isArray(s.networkSeen) ? s.networkSeen.filter((x: unknown) => typeof x === 'string').slice(0, 64) : [];
  // v14: free-position dressing layer (tile-local x/y offsets from the cell centre).
  // v13's quarter-slot shapes are not migrated: old saves are discarded (D15).
  g.dressing = normalizeDressing(g, s.dressing);
  if (!g.grid.includes('cockpit')) g.grid[g.cellIndex(g.gridW - 1, 0)] = 'cockpit';
  // v15: the build project — ordered ghost items plus armed/paused. validateProject drops
  // unknown content ids and malformed items (blocked sites stay); buildFx/buildSerial/
  // projectBlocked are transient and never saved.
  g.project = validateProject(g, s.project);
  g.ownedLocos = (s.ownedLocos ?? ['wheels']).filter((l: string) => LOCO[l]);
  g.loco = LOCO[s.loco] ? s.loco : 'wheels';
  g.ownedFrames = (s.ownedFrames ?? ['f_timber']).filter((f: string) => FRAME[f]);
  g.frame = FRAME[s.frame] ? s.frame : 'f_timber';
  g.known = Array.from(new Set([...STARTER_PARTS, ...(Array.isArray(s.known) ? s.known : []), ...g.ownedLocos, ...g.ownedFrames])).filter((id) => PART[id]);
  // Locker & provenance: read defensively, default to empty when absent or corrupt.
  g.locker = {};
  if (s.locker && typeof s.locker === 'object') {
    for (const k of Object.keys(s.locker).slice(0, 200)) {
      const n = s.locker[k];
      if (MOD[k] && typeof n === 'number' && Number.isFinite(n) && n >= 0) g.locker[k] = Math.min(999, Math.floor(n));
    }
  }
  g.lockerFrom = {};
  if (s.lockerFrom && typeof s.lockerFrom === 'object') {
    for (const k of Object.keys(s.lockerFrom)) {
      const v = s.lockerFrom[k];
      if (g.locker[k] && (v === 'crafted' || v === 'bought' || v === 'gifted' || v === 'found')) g.lockerFrom[k] = v;
    }
  }
  g.gridFrom = {};
  if (s.gridFrom && typeof s.gridFrom === 'object') {
    for (const key of Object.keys(s.gridFrom)) {
      const idx = Number(key);
      const v = s.gridFrom[key];
      if (idx >= 0 && idx < GRID_MAX_W * GRID_MAX_H && g.grid[idx] && MOD[g.grid[idx]] && (v === 'crafted' || v === 'bought' || v === 'gifted' || v === 'found')) g.gridFrom[idx] = v;
    }
  }
  g.pins = (s.pins ?? []).filter((id: string) => PART[id]);
  g.rumors = (s.rumors ?? []).filter((r: any) => PART[r.partId]).map((r: any) => ({ ...r, where: r.where ?? `${TERRAIN_INFO[r.biome]?.name ?? 'Distant'} towns` }));
  g.rumorId = g.rumors.reduce((m, r) => Math.max(m, r.id), 0);
  g.v.x = s.vx; g.v.y = s.vy; g.v.angle = s.angle; g.v.hp = s.hp;
  g.settings = { ...g.settings, ...s.settings };
  g.stats = { ...g.stats, ...s.stats };
  const towns = s.towns ?? (Array.isArray(s.known) ? {} : s.known) ?? {};
  g.towns = {};
  if (towns && !Array.isArray(towns)) for (const k in towns) { const kt = towns[k]; g.towns[k] = { ...kt, sell: { ...zeroRes(), ...kt.sell }, stock: kt.stock ?? [] }; }
  g.townSat = s.townSat ?? {};
  // Best-known town intel is derived; force a rebuild after loading towns.
  g.townIntel = null; g.townIntelRev = -1;
  g.townPins = Array.isArray(s.townPins) ? s.townPins.filter((k: unknown) => typeof k === 'string').slice(0, 400) as string[] : [];
  g.townHidden = Array.isArray(s.townHidden) ? s.townHidden.filter((k: unknown) => typeof k === 'string').slice(0, 400) as string[] : [];
  g.uiPrefs = cleanPrefs(s.uiPrefs);
  g.townRep = {};
  if (s.townRep && typeof s.townRep === 'object') {
    for (const key of Object.keys(s.townRep).slice(0, 500)) {
      const v = s.townRep[key];
      if (typeof v === 'number' && Number.isFinite(v)) g.townRep[key] = Math.max(0, Math.min(100, v));
    }
  }
  g.journey = [];
  if (Array.isArray(s.journey)) {
    const tiers = ['hamlet', 'village', 'town', 'city'];
    for (const j of s.journey.slice(-120)) {
      if (!j || typeof j.key !== 'string' || typeof j.name !== 'string' || typeof j.biome !== 'string' || !BIOME[j.biome]) continue;
      g.journey.push({
        key: j.key, name: j.name,
        x: typeof j.x === 'number' ? j.x : 0, y: typeof j.y === 'number' ? j.y : 0,
        biome: j.biome as JourneyEntry['biome'],
        tier: tiers.includes(j.tier) ? j.tier : undefined,
        t: typeof j.t === 'number' ? j.t : 0,
        day: typeof j.day === 'number' ? j.day : 0,
      });
    }
  }
  g.celebration = {};
  if (s.autoSellRes) for (const r of RES_LIST) if (typeof s.autoSellRes[r] === 'boolean') g.autoSellRes[r] = s.autoSellRes[r];
  g.rates = s.rates ?? {};
  g.mode = s.mode ?? 'forage'; g.headingAngle = s.headingAngle ?? 0;
  g.time = s.time ?? 0;
  g.lastInput = g.time;
  g.visited = s.visited ?? {};
  // v16: the minimap fog — packed keys of revealed 4-tile cells (see sim/explored.ts).
  // Unknown/corrupt entries are dropped; the constructor then reveals around the house.
  g.explored = parseExplored(s.explored);
  g.exploreRev++;
  // v3 fields (absent in v2 saves; defaults keep everything else intact)
  g.runBiomes = Array.isArray(s.runBiomes) ? s.runBiomes.filter((b: string) => BIOME[b]) : [];
  g.biomeTime = s.biomeTime && typeof s.biomeTime === 'object' ? s.biomeTime : {};
  g.crew = s.crew && s.crew.left > 0 ? { name: s.crew.name, role: s.crew.role, line: s.crew.line, stat: s.crew.stat, mult: s.crew.mult, until: g.time + s.crew.left } : null;
  g.buffs = (s.buffs ?? []).filter((b: any) => b.left > 0).map((b: any) => ({ id: b.id, name: b.name, icon: b.icon, stat: b.stat, mult: b.mult, until: g.time + b.left }));
  // visitor that was waiting when the game was saved (it resolves itself, positively, once play resumes)
  g.visitor = s.visitor && typeof s.visitor.left === 'number' && s.visitor.kind ? { ...s.visitor, expires: g.time + Math.max(0, s.visitor.left) } : null;
  const num = (v: any, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
  const str = (v: any, fallback: string) => (typeof v === 'string' && v ? v : fallback);
  const mem = s.residentMemory ?? {};
  const legacyHome = {
    visits: Math.max(0, Math.floor(num(mem.visits, 0))),
    honks: Math.max(0, Math.floor(num(mem.honks, 0))),
    firstDay: Math.floor(num(mem.firstDay, -1)),
    lastDay: Math.floor(num(mem.lastDay, -1)),
    lastVisit: num(mem.lastVisit, 0),
    lastHonk: num(mem.lastHonk, 0),
  };
  g.townMemory = {};
  if (s.townMemory && typeof s.townMemory === 'object') {
    for (const key of Object.keys(s.townMemory).slice(0, 180)) {
      const m = s.townMemory[key];
      if (!m || typeof m !== 'object') continue;
      g.townMemory[key] = {
        visits: Math.max(0, Math.floor(num(m.visits, 0))),
        honks: Math.max(0, Math.floor(num(m.honks, 0))),
        trades: Math.max(0, Math.floor(num(m.trades, 0))),
        firstDay: Math.floor(num(m.firstDay, -1)),
        lastDay: Math.floor(num(m.lastDay, -1)),
        lastVisit: num(m.lastVisit, 0),
        lastHonk: num(m.lastHonk, 0),
      };
    }
  }
  if (!g.townMemory.home) g.townMemory.home = { ...legacyHome, trades: 0 };
  g.residentMemory = {
    visits: g.townMemory.home.visits,
    honks: g.townMemory.home.honks,
    firstDay: g.townMemory.home.firstDay,
    lastDay: g.townMemory.home.lastDay,
    lastVisit: g.townMemory.home.lastVisit,
    lastHonk: g.townMemory.home.lastHonk,
  };
  g.townWealth = {};
  if (s.townWealth && typeof s.townWealth === 'object') {
    for (const key of Object.keys(s.townWealth).slice(0, 300)) {
      const v = s.townWealth[key];
      if (typeof v === 'number' && Number.isFinite(v)) g.townWealth[key] = Math.max(0, Math.min(100, v));
    }
  }
  const cleanDef = (v: any): ResidentDef | null => {
    if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !v.id || typeof v.name !== 'string' || !v.name) return null;
    const role = RESIDENT_ROLES.includes(v.role) ? v.role : null;
    const trait = RESIDENT_TRAITS.includes(v.trait) ? v.trait : null;
    if (!role || !trait) return null;
    return {
      id: v.id.slice(0, 100), name: v.name.slice(0, 80), role, trait,
      color: str(v.color, '#c98b4b').slice(0, 24), accent: str(v.accent, '#f3e3c3').slice(0, 24),
      line: str(v.line, `${v.name} is getting on with the day.`).slice(0, 260),
      remember: str(v.remember, 'Good to see you again.').slice(0, 260),
      quirk: typeof v.quirk === 'string' ? v.quirk.slice(0, 120) : undefined,
    };
  };
  g.residentBonds = {};
  if (s.residentBonds && typeof s.residentBonds === 'object') {
    for (const key of Object.keys(s.residentBonds).slice(0, 400)) {
      const b = s.residentBonds[key];
      if (!b || typeof b !== 'object') continue;
      g.residentBonds[key] = {
        met: Math.max(0, Math.floor(num(b.met, 0))),
        honks: Math.max(0, Math.floor(num(b.honks, 0))),
        rides: Math.max(0, Math.floor(num(b.rides, 0))),
        lastDay: Math.floor(num(b.lastDay, -1)),
      };
    }
  }
  g.departedByTown = {};
  if (s.departedByTown && typeof s.departedByTown === 'object') {
    for (const key of Object.keys(s.departedByTown).slice(0, 180)) {
      const list = s.departedByTown[key];
      if (Array.isArray(list)) g.departedByTown[key] = list.filter((v: any) => typeof v === 'string').slice(0, 60);
    }
  }
  g.movedIn = {};
  if (s.movedIn && typeof s.movedIn === 'object') {
    for (const key of Object.keys(s.movedIn).slice(0, 180)) {
      const list = s.movedIn[key];
      if (!Array.isArray(list)) continue;
      g.movedIn[key] = list.map(cleanDef).filter((d: ResidentDef | null): d is ResidentDef => !!d).slice(0, 60);
    }
  }
  g.movers = [];
  if (Array.isArray(s.movers)) {
    for (const m of s.movers.slice(0, 8)) {
      const def = cleanDef(m?.def);
      if (!def || typeof m.fromKey !== 'string' || typeof m.toKey !== 'string') continue;
      const gift = m.gift && typeof m.gift === 'object' ? m.gift : {};
      const resKind = gift.res && RES_LIST.includes(gift.res.kind) ? gift.res.kind : null;
      g.movers.push({
        def, fromKey: m.fromKey, fromName: str(m.fromName, 'a settlement'), toKey: m.toKey, toName: str(m.toName, 'a settlement'),
        toGoal: typeof m.toGoal === 'string' ? m.toGoal : undefined,
        acceptedAt: num(m.acceptedAt, g.time),
        gift: {
          coins: typeof gift.coins === 'number' && Number.isFinite(gift.coins) ? Math.max(0, Math.floor(gift.coins)) : undefined,
          res: resKind ? { kind: resKind, amt: Math.max(1, Math.floor(num(gift.res.amt, 1))) } : undefined,
        },
      });
    }
  }
  g.moveOffer = null;
  if (s.moveOffer && typeof s.moveOffer === 'object') {
    const def = cleanDef(s.moveOffer.def);
    if (def && typeof s.moveOffer.fromKey === 'string' && typeof s.moveOffer.toKey === 'string') {
      g.moveOffer = {
        def, fromKey: s.moveOffer.fromKey, fromName: str(s.moveOffer.fromName, 'a settlement'),
        toKey: s.moveOffer.toKey, toName: str(s.moveOffer.toName, 'a settlement'),
        toGoal: typeof s.moveOffer.toGoal === 'string' ? s.moveOffer.toGoal : undefined,
        since: num(s.moveOffer.since, g.time),
      };
    }
  }
  if (g.visitor) delete (g.visitor as any).left;
  applyOfflineProgress(g, typeof s.lastSave === 'number' ? s.lastSave : Date.now(), { advanceWorld: true, minSeconds: 60 });
}

const PREF_STR = ['tab', 'sort', 'query', 'biome', 'tier', 'view', 'cat'] as const;
const PREF_BOOL = ['unknown', 'pinned', 'recent', 'showHidden'] as const;
const PREF_NUM = ['minProsperity', 'page'] as const;

/** Copy only known, safe panel-pref fields from an untrusted save blob. */
function cleanPrefs(raw: any): Record<string, PanelPrefs> {
  const out: Record<string, PanelPrefs> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const panel of Object.keys(raw).slice(0, 20)) {
    const p = raw[panel];
    if (!p || typeof p !== 'object') continue;
    const clean: PanelPrefs = {};
    for (const k of PREF_STR) if (typeof p[k] === 'string') clean[k] = String(p[k]).slice(0, 80);
    for (const k of PREF_BOOL) if (typeof p[k] === 'boolean') clean[k] = p[k];
    for (const k of PREF_NUM) if (typeof p[k] === 'number' && Number.isFinite(p[k])) clean[k] = Math.max(0, Math.floor(p[k]));
    out[panel.slice(0, 30)] = clean;
  }
  return out;
}
