/**
 * CONTENT REGISTRY: collects every content list into fast lookup tables, validates cross-references
 * (warnings appear in the console) and exposes registerContent() for content packs. See MODDING.md.
 */
import { BIOMES, BIOME_TAGS } from './world/biomes';
import { FRAMES } from './vehicle/frames';
import { GROUNDS } from './world/grounds';
import { LANDMARKS } from './world/landmarks';
import { LOCOS } from './vehicle/locomotion';
import { MOBS } from './world/mobs';
import { NODES } from './world/nodes';
import { CAT_INFO, MODULES } from './vehicle/parts';
import { EDGE_ITEMS, EDGE_KIND_DEFAULTS } from './vehicle/edges';
import { RESOURCES } from './world/resources';
import { Band, BiomeDef, Cost, EdgeItemDef, FrameDef, GroundDef, LandmarkDef, LocoDef, MobDef, ModuleDef, NodeDef, ResourceDef, Shop, Tier, Where } from './types';

/**
 * CONTENT REGISTRY
 * Collects every content list into fast lookup tables, validates cross-references
 * (warnings appear in the browser console), and exposes `registerContent()` so extra
 * content packs can be added without touching the base files. See MODDING.md.
 */
// Legacy aliases used around the engine/UI
export type Res = string;

export type Terrain = string;

// ------------------------------------------------------------ lookup tables (filled by rebuild)
export const RES_LIST: string[] = [];

export const RES_INFO: Record<string, ResourceDef> = {};

export const GROUND: Record<string, GroundDef> = {};

export const BIOME: Record<string, BiomeDef> = {};
/** alias kept for older code: TERRAIN_INFO[biomeId].name / .color */

export const TERRAIN_INFO = BIOME;

export const NODE: Record<string, NodeDef> = {};

export const MOB: Record<string, MobDef> = {};

export const LANDMARK: Record<string, LandmarkDef> = {};

export const MOD: Record<string, ModuleDef> = {};

export const LOCO: Record<string, LocoDef> = {};

export const FRAME: Record<string, FrameDef> = {};

export const EDGE: Record<string, EdgeItemDef> = {};
export const EDGE_LIST: string[] = [];

export const BAND_BIOMES: Record<Band, BiomeDef[]> = { deep: [], shallow: [], shore: [], land: [], high: [], summit: [] };

export const PATCH_BIOMES: BiomeDef[] = [];

export const GLOBAL_NODES: NodeDef[] = [];

export type PartKind = 'module' | 'loco' | 'frame';

export interface PartRef { kind: PartKind; id: string; name: string; desc: string; cost: Cost; shop?: Shop; catName: string; color: string }

export const PARTS: PartRef[] = [];

export const PART: Record<string, PartRef> = {};

export const STARTER_PARTS: string[] = [];

// ------------------------------------------------------------ constants
export const TIER_COLOR: Record<Tier, string> = { common: '#c4bcb4', uncommon: '#6ee7a0', rare: '#7cb8ff', epic: '#f0a0ff', refined: '#fcd34d' };
/** minimum distance from home (tiles) before a shop tier appears */

export const TIER_DIST: Record<1 | 2 | 3, number> = { 1: 0, 2: 60, 3: 200 };

export const GRID_MAX_W = 14, GRID_MAX_H = 10;
/** The starter home is 6×4 tiles; the envelope above is the design maximum, limited in play by frame support. */
export const STARTER_GRID_W = 6, STARTER_GRID_H = 4;
export const STARTER_TILES = STARTER_GRID_W * STARTER_GRID_H;

// ------------------------------------------------------------ content packs
export interface ContentPack {
  resources?: ResourceDef[]; grounds?: GroundDef[]; biomes?: BiomeDef[]; nodes?: NodeDef[]; mobs?: MobDef[];
  landmarks?: LandmarkDef[]; modules?: ModuleDef[]; locos?: LocoDef[]; frames?: FrameDef[];
  edgeItems?: EdgeItemDef[];
  biomeTags?: Record<string, string>;
}

export function upsert<T extends { id: string }>(arr: T[], items?: T[]) {
  for (const it of items ?? []) { const i = arr.findIndex((a) => a.id === it.id); if (i >= 0) arr[i] = it; else arr.push(it); }
}

/** Add or override content. Items with an existing id replace the original. Call before a game is created. */
export function registerContent(pack: ContentPack) {
  upsert(RESOURCES, pack.resources); upsert(GROUNDS, pack.grounds); upsert(BIOMES, pack.biomes); upsert(NODES, pack.nodes);
  upsert(MOBS, pack.mobs); upsert(LANDMARKS, pack.landmarks); upsert(MODULES, pack.modules); upsert(LOCOS, pack.locos); upsert(FRAMES, pack.frames);
  upsert(EDGE_ITEMS, pack.edgeItems);
  Object.assign(BIOME_TAGS, pack.biomeTags ?? {});
  rebuild();
}

export function fill<T extends { id: string }>(map: Record<string, T>, arr: T[]) {
  for (const k of Object.keys(map)) delete map[k];
  for (const a of arr) map[a.id] = a;
}

export function rebuild() {
  RES_LIST.length = 0; RES_LIST.push(...RESOURCES.map((r) => r.id));
  EDGE_LIST.length = 0; EDGE_LIST.push(...EDGE_ITEMS.map((e) => e.id));
  fill(RES_INFO, RESOURCES); fill(GROUND, GROUNDS); fill(BIOME, BIOMES); fill(NODE, NODES); fill(MOB, MOBS);
  fill(LANDMARK, LANDMARKS); fill(MOD, MODULES); fill(LOCO, LOCOS); fill(FRAME, FRAMES); fill(EDGE, EDGE_ITEMS);
  for (const b of Object.keys(BAND_BIOMES) as Band[]) BAND_BIOMES[b] = BIOMES.filter((x) => x.band === b && !x.patch);
  PATCH_BIOMES.length = 0; PATCH_BIOMES.push(...BIOMES.filter((b) => b.patch));
  GLOBAL_NODES.length = 0; GLOBAL_NODES.push(...NODES.filter((n) => n.global));
  PARTS.length = 0;
  PARTS.push(
    ...MODULES.filter((m) => m.cat !== 'core').map((m) => ({ kind: 'module' as const, id: m.id, name: m.name, desc: m.desc, cost: m.cost, shop: m.shop, catName: CAT_INFO[m.cat].name, color: m.color })),
    ...LOCOS.map((l) => ({ kind: 'loco' as const, id: l.id, name: l.name, desc: l.desc, cost: l.cost, shop: l.shop, catName: 'Locomotion', color: '#888' })),
    ...FRAMES.map((f) => ({ kind: 'frame' as const, id: f.id, name: f.name, desc: f.desc, cost: f.cost, shop: f.shop, catName: 'Frame', color: f.floor })),
  );
  fill(PART, PARTS);
  STARTER_PARTS.length = 0; STARTER_PARTS.push(...PARTS.filter((p) => !p.shop).map((p) => p.id));
  validate();
}

export function validate() {
  const warn = (m: string) => console.warn(`[content] ${m}`);
  const res = (r: string, where: string) => { if (!RES_INFO[r]) warn(`${where}: unknown resource "${r}"`); };
  const cost = (c: Cost, where: string) => { for (const k in c) if (k !== 'coins') res(k, where); };
  const whereOk = (w: Where, at: string) => {
    if (w === 'any') return;
    for (const x of w) if (x.startsWith('#') ? !BIOMES.some((b) => b.tags?.includes(x.slice(1))) : !BIOME[x]) warn(`${at}: "${x}" matches no biome`);
  };
  for (const b of BIOMES) {
    if (!GROUND[b.ground]) warn(`biome ${b.id}: unknown ground "${b.ground}"`);
    for (const [n] of b.nodes) if (!NODE[n]) warn(`biome ${b.id}: unknown node "${n}"`);
    for (const r of [...(b.goods?.cheap ?? []), ...(b.goods?.dear ?? [])]) res(r, `biome ${b.id} goods`);
    for (const m of b.mobs ?? []) if (!MOB[m]) warn(`biome ${b.id}: unknown mob "${m}"`);
  }
  for (const n of NODES) { res(n.res, `node ${n.id}`); if (n.find) res(n.find.res, `node ${n.id} find`); }
  for (const m of MOBS) { for (const b of m.biomes) if (!BIOME[b]) warn(`mob ${m.id}: unknown biome "${b}"`); if (m.drop) res(m.drop, `mob ${m.id} drop`); }
  for (const l of LANDMARKS) { whereOk(l.where, `landmark ${l.id}`); for (const r in l.reward?.res ?? {}) res(r, `landmark ${l.id} reward`); }
  const WALK_MODES = ['pass', 'slow', 'block'];
  const STATION_KINDS = ['helm', 'bed', 'window', 'door', 'stove', 'boiler', 'plant', 'cat'];
  const ROOF_DETAILS = ['chimney', 'mast', 'balloon', 'flag', 'vent'];
  const OVERHANGS = ['front', 'rear', 'left', 'right'];
  const WALL_MATERIALS = ['timber', 'weave', 'rivets', 'glass', 'bone', 'leaf', 'iron'];
  // M5 machine networks
  const MEDIA = ['power', 'heat', 'fuel'];
  const PORT_DIRS = ['in', 'out', 'bidir'];
  const PORT_SIDES = ['n', 'e', 's', 'w'];
  const POWER_TIERS = ['traction', 'shield', 'weapon', 'tool', 'process', 'comfort'];
  const BUFFER_KEYS = ['fuel', 'heat'];
  // Footprints are object-derived and must be explicit. The fallback keeps validation
  // running for content packs, but base content gets a loud warning for the old 1×1 default.
  const footprintOf = (m: ModuleDef) => m.footprint ?? { w: 1, h: 1 };
  const checkFootprint = (m: ModuleDef, at: string) => {
    if (!m.footprint) warn(`${at}: missing explicit footprint (set one from the object; 1×1 is not a silent default)`);
    const f = footprintOf(m);
    if (!Number.isInteger(f.w) || !Number.isInteger(f.h) || f.w < 1 || f.h < 1) {
      warn(`${at}: footprint must be positive integers (got ${f.w}x${f.h})`);
      return null;
    }
    if (f.w > GRID_MAX_W || f.h > GRID_MAX_H) warn(`${at}: footprint ${f.w}x${f.h} does not fit the ${GRID_MAX_W}x${GRID_MAX_H} deck`);
    return f;
  };
  const insideFootprint = (x: number, y: number, f: { w: number; h: number }, at: string) => {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= f.w || y >= f.h) {
      warn(`${at}: position (${x},${y}) is outside the footprint (${f.w}x${f.h})`);
      return false;
    }
    return true;
  };
  for (const m of MODULES) {
    cost(m.cost, `part ${m.id}`);
    // M6 home-crafting recipes (optional): their resource references must resolve too.
    if (m.recipe) cost(m.recipe, `part ${m.id} recipe`);
    if (m.fallbackRecipe) cost(m.fallbackRecipe, `part ${m.id} fallbackRecipe`);
    const zeroCost = !m.cost || Object.keys(m.cost).length === 0;
    if ((m.recipe || m.fallbackRecipe) && (m.cat === 'core' || zeroCost))
      warn(`part ${m.id}: recipe fields on a core or zero-cost part have nothing to fall back from`);
    if (m.burns) res(m.burns.res, `part ${m.id} burns`);
    if (m.weapon?.ammo) res(m.weapon.ammo.res, `part ${m.id} ammo`);
    for (const r in m.process?.input ?? {}) res(r, `part ${m.id} input`);
    for (const r in m.process?.output ?? {}) res(r, `part ${m.id} output`);
    if (m.art && !MOD[m.art]) warn(`part ${m.id}: art "${m.art}" is not a part id`);
    if (m.shop) whereOk(m.shop.where, `part ${m.id} shop`);
    // M3 annotations
    if (m.walkable && !WALK_MODES.includes(m.walkable)) warn(`part ${m.id}: unknown walkable "${m.walkable}"`);
    if (m.height !== undefined && (!Number.isInteger(m.height) || m.height < 1)) warn(`part ${m.id}: height must be a positive integer (got ${m.height})`);
    const f = checkFootprint(m, `part ${m.id}`);
    if (f) {
      for (const s of m.stations ?? []) {
        if (!STATION_KINDS.includes(s.kind)) warn(`part ${m.id}: station kind "${s.kind}" is not known`);
        insideFootprint(s.x, s.y, f, `part ${m.id} station`);
      }
      for (const p of m.perch ?? []) insideFootprint(p.x, p.y, f, `part ${m.id} perch`);
    }
    if (m.shell) {
      for (const r of m.shell.roofDetails ?? []) if (!ROOF_DETAILS.includes(r)) warn(`part ${m.id}: unknown roofDetail "${r}"`);
      if (m.shell.overhang && !OVERHANGS.includes(m.shell.overhang)) warn(`part ${m.id}: unknown overhang "${m.shell.overhang}"`);
      if (m.shell.wall && !WALL_MATERIALS.includes(m.shell.wall)) warn(`part ${m.id}: unknown wall material "${m.shell.wall}"`);
    }
    // M5 machine-network annotations (warn only, never throw)
    const nonNeg = (v: number | undefined, what: string) => {
      if (v === undefined) return;
      if (!Number.isFinite(v) || v < 0) warn(`part ${m.id}: ${what} must be a finite number >= 0 (got ${v})`);
    };
    nonNeg(m.powerDraw, 'powerDraw'); nonNeg(m.powerIdle, 'powerIdle');
    nonNeg(m.heatOutput, 'heatOutput'); nonNeg(m.heatDemand, 'heatDemand');
    if (m.standalone !== undefined && (!Number.isFinite(m.standalone) || m.standalone < 0 || m.standalone > 1))
      warn(`part ${m.id}: standalone must be a number 0..1 (got ${m.standalone})`);
    if (m.powerTier !== undefined && !POWER_TIERS.includes(m.powerTier)) warn(`part ${m.id}: unknown powerTier "${m.powerTier}"`);
    const seenPorts = new Set<string>();
    for (const p of m.ports ?? []) {
      const at = `part ${m.id} port${p.id ? ` "${p.id}"` : ''}`;
      if (!MEDIA.includes(p.media)) warn(`${at}: unknown media "${p.media}"`);
      if (!PORT_DIRS.includes(p.dir)) warn(`${at}: unknown dir "${p.dir}"`);
      if (!PORT_SIDES.includes(p.side)) warn(`${at}: unknown side "${p.side}"`);
      if (p.id) {
        if (seenPorts.has(p.id)) warn(`part ${m.id}: duplicate port id "${p.id}"`);
        seenPorts.add(p.id);
      }
      if (p.cell && f) insideFootprint(p.cell.x, p.cell.y, f, at);
    }
    for (const key of Object.keys(m.buffers ?? {}) as ('fuel' | 'heat')[]) {
      if (!BUFFER_KEYS.includes(key)) { warn(`part ${m.id}: unknown buffer "${key}"`); continue; }
      const b = m.buffers![key];
      if (!b || typeof b.capacity !== 'number' || !Number.isFinite(b.capacity) || b.capacity <= 0) {
        warn(`part ${m.id}: buffer "${key}" capacity must be a finite positive number`);
        continue;
      }
      if (b.initial !== undefined && (!Number.isFinite(b.initial) || b.initial < 0 || b.initial > 1))
        warn(`part ${m.id}: buffer "${key}" initial must be a number 0..1 (got ${b.initial})`);
    }
  }
  // edge items
  const seenEdge = new Set<string>();
  for (const e of EDGE_ITEMS) {
    if (seenEdge.has(e.id)) warn(`edge item: duplicate id "${e.id}"`);
    seenEdge.add(e.id);
    if (!EDGE_KIND_DEFAULTS.hasOwnProperty(e.kind)) warn(`edge ${e.id}: unknown kind "${e.kind}"`);
    if (typeof e.blocksDriver !== 'boolean') warn(`edge ${e.id}: blocksDriver must be a boolean`);
    if (typeof e.blocksCat !== 'boolean') warn(`edge ${e.id}: blocksCat must be a boolean`);
    if (e.climbable !== undefined && typeof e.climbable !== 'boolean') warn(`edge ${e.id}: climbable must be a boolean`);
    if (e.cost) cost(e.cost, `edge ${e.id}`);
    if (e.art && !MOD[e.art] && !EDGE[e.art]) warn(`edge ${e.id}: art "${e.art}" is not a part or edge id`);
    const expectedMount = e.kind === 'door' || e.kind === 'window' ? 'hull' : 'interior';
    const mount = e.mount ?? expectedMount;
    if (mount !== 'interior' && mount !== 'hull') warn(`edge ${e.id}: unknown mount "${mount}"`);
    if (mount !== expectedMount) warn(`edge ${e.id}: ${e.kind} should mount on the ${expectedMount} boundary (got ${mount})`);
    if (e.station && !STATION_KINDS.includes(e.station)) warn(`edge ${e.id}: unknown station kind "${e.station}"`);
    if (e.weight !== undefined && (!Number.isFinite(e.weight) || e.weight < 0)) warn(`edge ${e.id}: weight must be a finite number >= 0`);
    if (e.comfort !== undefined && (!Number.isFinite(e.comfort) || e.comfort < 0)) warn(`edge ${e.id}: comfort must be a finite number >= 0`);
  }
  for (const id of EDGE_LIST) if (!EDGE[id]) warn(`edge: lookup missing "${id}"`);
  for (const l of LOCOS) { cost(l.cost, `loco ${l.id}`); for (const g in l.ground) if (!GROUND[g]) warn(`loco ${l.id}: unknown ground "${g}"`); if (l.shop) whereOk(l.shop.where, `loco ${l.id} shop`); }
  for (const f of FRAMES) {
    cost(f.cost, `frame ${f.id}`); if (f.shop) whereOk(f.shop.where, `frame ${f.id} shop`);
    if (f.support !== undefined && (!Number.isInteger(f.support) || f.support < 1 || f.support > GRID_MAX_W * GRID_MAX_H))
      warn(`frame ${f.id}: support must be an integer 1..${GRID_MAX_W * GRID_MAX_H} (got ${f.support})`);
  }
  if (!BAND_BIOMES.land.length) warn('no land biomes defined!');
}

rebuild();
