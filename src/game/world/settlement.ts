// Deterministic settlement layout shared by town art, residents and travel.
// A settlement is a small path network first: radial streets, a ring or two, and footpaths
// to every door. Residents follow those paths, then walk the last few steps in a straight line.
import type { Game } from '../engine';
import { BIOME, RES_INFO } from '../../content/index';
import { hash2 } from './noise';
import { TILE, TOWN_RADIUS, Town, SettlementTier } from './world';

export interface SettlementPoint { x: number; y: number }
export interface SettlementHouse extends SettlementPoint { door: SettlementPoint; seed: number }
export interface SettlementRoad { x1: number; y1: number; x2: number; y2: number; width: number; kind: 'street' | 'ring' | 'foot' }

export interface SettlementPlan {
  townKey: string;
  tier: SettlementTier;
  radius: number;
  plaza: number;
  center: SettlementPoint;
  houses: SettlementHouse[];
  workshop: SettlementPoint;
  well: SettlementPoint;
  green: SettlementPoint;
  field: SettlementPoint;
  wild: SettlementPoint;
  gate: SettlementPoint;
  watch: SettlementPoint;
  roads: SettlementRoad[];
  pathNodes: SettlementPoint[];
  pathEdges: [number, number][];
}

export interface SettlementTierInfo {
  label: string;
  icon: string;
  radius: number;
  arms: number;
  plaza: number;
  lanes: number;
  blurb: string;
}

export const SETTLEMENT_TIERS: Record<SettlementTier, SettlementTierInfo> = {
  hamlet: { label: 'hamlet', icon: '🏚️', radius: TOWN_RADIUS.hamlet, arms: 4, plaza: 11, lanes: 2, blurb: 'a handful of roofs and a well that knows everyone' },
  village: { label: 'village', icon: '🏡', radius: TOWN_RADIUS.village, arms: 5, plaza: 15, lanes: 3, blurb: 'a green, a workshop, and opinions about beans' },
  town: { label: 'town', icon: '🏘️', radius: TOWN_RADIUS.town, arms: 6, plaza: 20, lanes: 3, blurb: 'a proper little tangle of streets and chimney smoke' },
  city: { label: 'city', icon: '🏙️', radius: TOWN_RADIUS.city, arms: 8, plaza: 27, lanes: 4, blurb: 'a sprawl of lanes, market awnings and lit windows' },
};

export function settlementTier(t: Town): SettlementTierInfo { return SETTLEMENT_TIERS[t.tier] ?? SETTLEMENT_TIERS.village; }
export function settlementRadius(t: Town) { return settlementTier(t).radius; }

/** Architecture vocabulary: biome first, local materials second, weather as the accent. */
export interface SettlementStyle {
  name: string;
  wall: string;
  trim: string;
  roof: string;
  roof2: string;
  roofShape: 'gable' | 'flat' | 'steep' | 'thatch';
  foundation: 'dirt' | 'stone' | 'stilts' | 'snow';
  detail: 'flowers' | 'icicles' | 'crystals' | 'lanterns' | 'nets' | 'bones' | 'mushrooms' | 'none';
  crop: 'beans' | 'wheat' | 'rye' | 'rice' | 'dates' | 'sea kale' | 'glowbeans';
  specialty: string;
}

function goodsName(t: Town) {
  const goods = BIOME[t.biome]?.goods?.cheap ?? [];
  const names = goods.slice(0, 3).map((g) => RES_INFO[g]?.name.toLowerCase()).filter(Boolean);
  return names.length ? names.join(', ') : 'whatever the road brings';
}

export function settlementStyle(t: Town): SettlementStyle {
  const b = BIOME[t.biome];
  const tags = new Set(b?.tags ?? []);
  const goods = b?.goods?.cheap ?? [];
  const has = (...ids: string[]) => ids.some((id) => goods.includes(id));
  const specialty = goodsName(t);
  if (tags.has('volcanic')) return { name: 'Basalt and brass', wall: '#62585a', trim: '#d8a15d', roof: '#9e4635', roof2: '#6e302a', roofShape: 'flat', foundation: 'stone', detail: 'lanterns', crop: 'rye', specialty };
  if (tags.has('cold') || has('ice')) return { name: 'Snow-proud timber', wall: '#d9e2e7', trim: '#71665c', roof: '#536b7c', roof2: '#3e5363', roofShape: 'steep', foundation: 'snow', detail: 'icicles', crop: 'rye', specialty };
  if (tags.has('magic') || has('crystal') || has('starmetal')) return { name: 'Pale stone and crystal', wall: '#d5c9e5', trim: '#705394', roof: '#7556aa', roof2: '#4f3d7a', roofShape: 'steep', foundation: 'stone', detail: 'crystals', crop: 'glowbeans', specialty };
  if (tags.has('hot') && tags.has('dry')) return { name: 'Sun-baked adobe', wall: '#ddb97e', trim: '#8f5b3b', roof: '#b9683c', roof2: '#8e4d32', roofShape: 'flat', foundation: 'dirt', detail: 'flowers', crop: 'dates', specialty };
  if (tags.has('wet') && (tags.has('wooded') || tags.has('hot'))) return { name: 'Stilted greenwood', wall: '#a18a62', trim: '#4d6a3d', roof: '#557a48', roof2: '#3d5c37', roofShape: 'thatch', foundation: 'stilts', detail: 'mushrooms', crop: 'rice', specialty };
  if (tags.has('coastal')) return { name: 'Salt-white and blue', wall: '#efe3c9', trim: '#356b88', roof: '#3b7da3', roof2: '#2a5b7b', roofShape: 'gable', foundation: 'stone', detail: 'nets', crop: 'sea kale', specialty };
  if (has('bone')) return { name: 'Bone-white adobe', wall: '#ddd2b4', trim: '#75634c', roof: '#927b61', roof2: '#6f5c49', roofShape: 'flat', foundation: 'dirt', detail: 'bones', crop: 'rye', specialty };
  if (tags.has('rocky')) return { name: 'Cragstone and slate', wall: '#a5a3a0', trim: '#5c585e', roof: '#4f5c6c', roof2: '#384553', roofShape: 'gable', foundation: 'stone', detail: 'lanterns', crop: 'rye', specialty };
  if (tags.has('wooded')) return { name: 'Timber and thatch', wall: '#c9aa7b', trim: '#69462f', roof: '#546f43', roof2: '#7d4a36', roofShape: 'gable', foundation: 'dirt', detail: 'flowers', crop: 'beans', specialty };
  if (tags.has('fertile')) return { name: 'Cream wash and terracotta', wall: '#e7d3a6', trim: '#7a543b', roof: '#bd5b38', roof2: '#91412c', roofShape: 'gable', foundation: 'dirt', detail: 'flowers', crop: 'beans', specialty };
  return { name: 'Hearthstone and slate', wall: '#d7c5a2', trim: '#68503d', roof: '#5c6470', roof2: '#424a57', roofShape: 'gable', foundation: 'dirt', detail: 'lanterns', crop: 'wheat', specialty };
}

function landAt(g: Game, x: number, y: number) {
  const b = BIOME[g.world.rawTerrain(Math.floor(x / TILE), Math.floor(y / TILE))];
  return !!b && b.band !== 'deep' && b.band !== 'shallow' && !b.noWalk;
}

function pickLand(g: Game, t: Town, offsets: readonly (readonly [number, number])[], fallback: SettlementPoint): SettlementPoint {
  for (const [ox, oy] of offsets) {
    const x = t.x + ox, y = t.y + oy;
    if (landAt(g, x, y)) return { x, y };
  }
  if (landAt(g, fallback.x, fallback.y)) return fallback;
  return { x: t.x, y: t.y };
}

/**
 * Build (and cache) a settlement's layout. This is deterministic for a town and independent
 * of when the player arrives, so the place looks the same on every visit.
 *
 * Each tier gets its own organic template instead of one radial spiderweb scaled up:
 *  hamlet  -> a cozy clearing, no road grid
 *  village -> a curved High Street ribbon
 *  town    -> a market square with winding lanes
 *  city    -> a walled district with a caravan apron outside the gate
 */
export function planSettlement(g: Game, t: Town): SettlementPlan {
  const info = settlementTier(t);
  const seed = Math.floor(t.seedv * 1e6) + t.tx * 17 + t.ty * 31;
  const r = (n: number) => hash2(seed, n, g.world.seed + 4141);
  const center = { x: t.x, y: t.y };
  const radius = info.radius;
  const plaza = info.plaza;

  switch (t.tier) {
    case 'hamlet': return planHamlet(g, t, center, radius, plaza, r);
    case 'village': return planVillage(g, t, center, radius, plaza, r);
    case 'town': return planTown(g, t, center, radius, plaza, r);
    case 'city': return planCity(g, t, center, radius, plaza, r);
  }
  return planVillage(g, t, center, radius, plaza, r);
}

/** Find the nearest path node, then walk the network and leave it for the final few steps. */
export function routeAlongPaths(plan: SettlementPlan, from: SettlementPoint, to: SettlementPoint): SettlementPoint[] {
  const direct = Math.hypot(to.x - from.x, to.y - from.y);
  if (direct < 26 || plan.pathNodes.length < 2) return [to];
  const nearest = (p: SettlementPoint) => {
    let best = -1, bd = Infinity;
    for (let i = 0; i < plan.pathNodes.length; i++) {
      const d = Math.hypot(plan.pathNodes[i].x - p.x, plan.pathNodes[i].y - p.y);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const start = nearest(from), goal = nearest(to);
  if (start < 0 || goal < 0) return [to];
  if (start === goal) return [to];

  const n = plan.pathNodes.length;
  const dist = new Array(n).fill(Infinity), prev = new Array(n).fill(-1), done = new Array(n).fill(false);
  dist[start] = 0;
  const adj: { to: number; w: number }[][] = Array.from({ length: n }, () => []);
  for (const [a, b] of plan.pathEdges) {
    const w = Math.hypot(plan.pathNodes[a].x - plan.pathNodes[b].x, plan.pathNodes[a].y - plan.pathNodes[b].y);
    adj[a].push({ to: b, w }); adj[b].push({ to: a, w });
  }
  for (let step = 0; step < n; step++) {
    let u = -1, ud = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && dist[i] < ud) { ud = dist[i]; u = i; }
    if (u < 0 || u === goal) break;
    done[u] = true;
    for (const e of adj[u]) if (dist[u] + e.w < dist[e.to]) { dist[e.to] = dist[u] + e.w; prev[e.to] = u; }
  }
  if (!Number.isFinite(dist[goal])) return [to];
  const chain: number[] = [];
  for (let u = goal; u >= 0; u = prev[u]) { chain.push(u); if (u === start) break; }
  chain.reverse();
  if (chain[0] !== start) return [to];

  const out: SettlementPoint[] = [];
  const push = (p: SettlementPoint) => {
    const last = out[out.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 2.5) out.push({ x: p.x, y: p.y });
  };
  if (Math.hypot(from.x - plan.pathNodes[start].x, from.y - plan.pathNodes[start].y) > 4) push(plan.pathNodes[start]);
  for (let i = 1; i < chain.length; i++) push(plan.pathNodes[chain[i]]);
  if (Math.hypot(to.x - plan.pathNodes[goal].x, to.y - plan.pathNodes[goal].y) > 4) push(plan.pathNodes[goal]);
  push(to);
  return out.length ? out : [to];
}

// ------------------------------------------------------------------ shared layout helpers

/** Sample a smooth Catmull-Rom curve through `pts`. */
function catmullRom(pts: SettlementPoint[], samples = 10): SettlementPoint[] {
  const out: SettlementPoint[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = i === 0 ? pts[0] : pts[i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = i + 2 >= pts.length ? pts[pts.length - 1] : pts[i + 2];
    for (let s = 0; s <= samples; s++) {
      const tt = s / samples;
      const t2 = tt * tt, t3 = t2 * tt;
      out.push({
        x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * tt + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * ((2 * p1.y) + (-p0.y + p2.y) * tt + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  return out;
}

/** Connect two points with one road segment, reusing existing graph nodes when close. */
function addRoad(nodes: SettlementPoint[], edges: [number, number][], roads: SettlementRoad[],
  a: SettlementPoint, b: SettlementPoint, kind: SettlementRoad['kind'] = 'foot', width = 2) {
  let ia = nodes.findIndex((q) => Math.hypot(q.x - a.x, q.y - a.y) < 2);
  if (ia < 0) { ia = nodes.length; nodes.push(a); }
  let ib = nodes.findIndex((q) => Math.hypot(q.x - b.x, q.y - b.y) < 2);
  if (ib < 0) { ib = nodes.length; nodes.push(b); }
  edges.push([ia, ib]);
  roads.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, width, kind });
}

/** Common anchors: well, workshop, green, watch, field, wild, gate. All absolute world points. */
function settlementAnchors(g: Game, t: Town, center: SettlementPoint, radius: number, r: (n: number) => number) {
  const R = radius;
  const a0 = r(1) * Math.PI * 2;
  const off = (a: number, d: number): [number, number] => [Math.cos(a) * d, Math.sin(a) * d];
  const abs = (a: number, d: number): SettlementPoint => ({ x: center.x + Math.cos(a) * d, y: center.y + Math.sin(a) * d });
  const well = pickLand(g, t, [[0, 0]], center);
  const workshop = pickLand(g, t, [off(a0 + 1, R * 0.38), off(a0 + 4, R * 0.38)], well);
  const green = pickLand(g, t, [off(a0 + 2.6, R * 0.52), off(a0 + 5.2, R * 0.52)], center);
  const watch = pickLand(g, t, [off(a0 + 3.8, R * 0.68), off(a0 + 0.6, R * 0.68)], abs(a0, R * 0.7));
  const gate = pickLand(g, t, [off(a0, R * 0.9)], abs(a0, R));
  const field = pickLand(g, t, [off(a0 + 1.5, R + 28), off(a0 + 4.5, R + 32)], abs(a0 + 1, R + 30));
  const wild = pickLand(g, t, [off(a0 + 3.4, R + 56), off(a0 + 0.1, R + 60)], abs(a0 + 2, R + 58));
  return { well, workshop, green, watch, gate, field, wild };
}

/** Place houses in an organic cluster around an anchor point. */
function clusterHouses(g: Game, anchor: SettlementPoint, count: number, r: (n: number) => number, spread: number): SettlementHouse[] {
  const houses: SettlementHouse[] = [];
  const placed: SettlementPoint[] = [];
  for (let i = 0; i < count && i < 60; i++) {
    const a = r(100 + i) * Math.PI * 2;
    const rad = (r(200 + i) * 0.5 + 0.25) * spread;
    const p = { x: anchor.x + Math.cos(a) * rad, y: anchor.y + Math.sin(a) * rad };
    if (!landAt(g, p.x, p.y)) continue;
    if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 14)) continue;
    houses.push({ x: p.x, y: p.y, door: { x: p.x, y: p.y + 4 }, seed: r(300 + i) });
    placed.push(p);
  }
  if (houses.length === 0) {
    const spot =
      landAt(g, anchor.x, anchor.y + 10) ? { x: anchor.x, y: anchor.y + 10 }
      : landAt(g, anchor.x, anchor.y) ? anchor
      : { x: anchor.x, y: anchor.y + 8 };
    houses.push({ x: spot.x, y: spot.y, door: anchor, seed: 0.5 });
  }
  return houses;
}

/**
 * Deterministic back-fill shared by every tier: once the template's preferred
 * positions have been tried, add houses up to `target` from seeded candidate
 * points on rings around `origin`. Every candidate is land-checked and kept at
 * least `spacing` from everything already placed; spacing relaxes pass by pass
 * so a settlement fills out whenever the land allows. Returns the number added.
 */
function fillRemainingHouses(
  g: Game,
  houses: SettlementHouse[],
  placed: SettlementPoint[],
  target: number,
  origin: SettlementPoint,
  r: (n: number) => number,
  opts: {
    limit: number;
    minRadius?: number;
    startSpacing?: number;
    passes?: number;
    attemptsPerPass?: number;
    biasAngle?: number;
    laneOffset?: number;
    doorOffset?: (p: SettlementPoint) => SettlementPoint;
  },
): number {
  const limit = opts.limit;
  const minRadius = opts.minRadius ?? 6;
  const startSpacing = opts.startSpacing ?? 12;
  const passes = opts.passes ?? 3;
  const attemptsPerPass = opts.attemptsPerPass ?? 120;
  const bias = opts.biasAngle ?? 0;
  const lane = opts.laneOffset ?? 0;
  const door = opts.doorOffset ?? ((p: SettlementPoint) => ({ x: p.x, y: p.y + 4 }));
  let cursor = 7000; // r-stream range reserved for back-fill (clear of template-phase r(n))
  let added = 0;
  const golden = 2.3999632297; // golden angle: walks the annulus evenly
  for (let pass = 0; pass < passes && houses.length < target; pass++) {
    const spacing = Math.max(8, startSpacing - pass);
    for (let i = 0; i < attemptsPerPass && houses.length < target; i++) {
      const k = pass * attemptsPerPass + i;
      const a = bias + k * golden + (r(cursor++) - 0.5) * 0.5;
      const f = r(cursor++);
      const rad = minRadius + ((k % 8) + f) / 8 * (limit - minRadius);
      let p = { x: origin.x + Math.cos(a) * rad, y: origin.y + Math.sin(a) * rad };
      if (lane > 0) {
        const side = Math.sin(a - bias) >= 0 ? 1 : -1;
        p = { x: p.x - Math.sin(a) * side * lane, y: p.y + Math.cos(a) * side * lane };
      }
      if (!landAt(g, p.x, p.y)) continue;
      if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < spacing)) continue;
      houses.push({ x: p.x, y: p.y, door: door(p), seed: r(cursor++) });
      placed.push(p);
      added++;
    }
  }
  return added;
}

// ------------------------------------------------------------------ tier templates

function planHamlet(g: Game, t: Town, center: SettlementPoint, radius: number, plaza: number, r: (n: number) => number): SettlementPlan {
  const { well, workshop, green, watch, gate, field, wild } = settlementAnchors(g, t, center, radius, r);
  const hamletTarget = t.key === 'home' ? t.pop : 2 + Math.floor(r(10) * 3);
  const houses = clusterHouses(g, well, hamletTarget, r, plaza * 0.9);
  const placed: SettlementPoint[] = [];
  for (const h of houses) placed.push({ x: h.x, y: h.y });
  placed.push(well, workshop);
  if (houses.length < hamletTarget) {
    fillRemainingHouses(g, houses, placed, hamletTarget, well, r, {
      limit: plaza * 1.25, minRadius: 4, startSpacing: 12, passes: 3, attemptsPerPass: 120,
    });
  }
  if (houses.length === 0) {
    const spot =
      landAt(g, well.x, well.y + 10) ? { x: well.x, y: well.y + 10 }
      : landAt(g, well.x, well.y) ? well
      : { x: t.x, y: t.y };
    houses.push({ x: spot.x, y: spot.y, door: well, seed: 0.5 });
  }
  const roads: SettlementRoad[] = [];
  const edges: [number, number][] = [];
  const nodes: SettlementPoint[] = [center, well, workshop, green, watch, gate, field, wild];
  // A single worn desire-path from gate to well, plus footpaths to doors.
  addRoad(nodes, edges, roads, gate, well, 'foot', 1.5);
  addRoad(nodes, edges, roads, well, green, 'foot', 1.2);
  for (const h of houses) addRoad(nodes, edges, roads, h.door, well, 'foot', 1.2);
  return { townKey: t.key, tier: 'hamlet', radius, plaza, center, houses, workshop, well, green, field, wild, gate, watch, roads, pathNodes: nodes, pathEdges: edges };
}

function planVillage(g: Game, t: Town, center: SettlementPoint, radius: number, plaza: number, r: (n: number) => number): SettlementPlan {
  const { well, workshop, green, watch, gate, field, wild } = settlementAnchors(g, t, center, radius, r);
  const R = radius;
  const a0 = r(1) * Math.PI * 2;
  const at = (a: number, d: number) => ({ x: center.x + Math.cos(a) * d, y: center.y + Math.sin(a) * d });
  // Curved High Street ribbon through three control points.
  const spine = catmullRom([center, at(a0, R * 0.5), at(a0 + 1.2, R * 0.85), at(a0 + 2.4, R)], 8);
  const houseTarget = t.key === 'home' ? t.pop : 4 + Math.floor(r(10) * 3);
  const houses: SettlementHouse[] = [];
  const placed: SettlementPoint[] = [];
  const perSide = Math.ceil(houseTarget / 2);
  for (let s = 0; s < 2 && houses.length < houseTarget; s++) {
    const side = s === 0 ? -1 : 1;
    for (let i = 0; i < perSide && houses.length < houseTarget; i++) {
      const idx = Math.floor((i / Math.max(1, perSide - 1)) * (spine.length - 1));
      const base = spine[idx];
      const nxt = spine[Math.min(idx + 1, spine.length - 1)];
      const ang = Math.atan2(nxt.y - base.y, nxt.x - base.x);
      const p = { x: base.x + side * Math.cos(ang + Math.PI / 2) * 11, y: base.y + side * Math.sin(ang + Math.PI / 2) * 11 + (r(400 + i) - 0.5) * 4 };
      if (!landAt(g, p.x, p.y)) continue;
      if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 15)) continue;
      houses.push({ x: p.x, y: p.y, door: { x: p.x - side * Math.cos(ang + Math.PI / 2) * 4, y: p.y - side * Math.sin(ang + Math.PI / 2) * 4 }, seed: r(500 + s * 100 + i) });
      placed.push(p);
    }
  }
  placed.push(well, workshop);
  if (houses.length < houseTarget) {
    fillRemainingHouses(g, houses, placed, houseTarget, center, r, {
      limit: R * 0.85, minRadius: 16, startSpacing: 12, passes: 3, attemptsPerPass: 120,
      biasAngle: a0, laneOffset: 10,
    });
  }
  if (houses.length === 0) {
    const spot = pickLand(g, t, [[0, 12], [12, 0], [-12, 0], [0, -12], [14, 14]], well);
    houses.push({ x: spot.x, y: spot.y, door: well, seed: 0.5 });
  }
  const roads: SettlementRoad[] = [];
  const edges: [number, number][] = [];
  const nodes: SettlementPoint[] = [center, well, workshop, green, watch, gate, field, wild, ...spine];
  // The High Street spine.
  for (let i = 1; i < spine.length; i++) addRoad(nodes, edges, roads, spine[i - 1], spine[i], 'street', 3.5);
  addRoad(nodes, edges, roads, well, spine[Math.floor(spine.length * 0.3)], 'foot', 1.5);
  addRoad(nodes, edges, roads, green, spine[Math.floor(spine.length * 0.6)], 'foot', 1.2);
  addRoad(nodes, edges, roads, gate, spine[spine.length - 1], 'foot', 2);
  for (const h of houses) {
    const near = spine.reduce((best, p) => Math.hypot(p.x - h.x, p.y - h.y) < Math.hypot(best.x - h.x, best.y - h.y) ? p : best, spine[0]);
    addRoad(nodes, edges, roads, h.door, near, 'foot', 1.2);
  }
  return { townKey: t.key, tier: 'village', radius, plaza, center, houses, workshop, well, green, field, wild, gate, watch, roads, pathNodes: nodes, pathEdges: edges };
}

function planTown(g: Game, t: Town, center: SettlementPoint, radius: number, plaza: number, r: (n: number) => number): SettlementPlan {
  const { well, workshop, green, watch, gate, field, wild } = settlementAnchors(g, t, center, radius, r);
  // A paved market square at the centre with 2-3 winding lanes leading out.
  const houseTarget = t.key === 'home' ? t.pop : t.pop + 3;
  const houses: SettlementHouse[] = [];
  const placed: SettlementPoint[] = [];
  // Cottages cluster in blocks around the square.
  for (let i = 0; i < houseTarget && i < 60; i++) {
    const a = r(100 + i) * Math.PI * 2;
    const rad = plaza * 0.75 + (r(200 + i) * 0.5 + 0.5) * plaza * 0.5;
    const p = { x: center.x + Math.cos(a) * rad, y: center.y + Math.sin(a) * rad };
    if (!landAt(g, p.x, p.y)) continue;
    if (Math.hypot(p.x - center.x, p.y - center.y) < plaza * 0.55) continue; // keep the square clear
    if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 16)) continue;
    houses.push({ x: p.x, y: p.y, door: { x: p.x, y: p.y + 4 }, seed: r(300 + i) });
    placed.push(p);
  }
  placed.push(center, well);
  if (houses.length < houseTarget) {
    fillRemainingHouses(g, houses, placed, houseTarget, center, r, {
      limit: radius * 0.42, minRadius: plaza * 0.6, startSpacing: 12, passes: 3, attemptsPerPass: 120,
    });
  }
  if (houses.length === 0) {
    const spot = pickLand(g, t, [[0, 20], [20, 0], [-20, 0], [0, -20]], center);
    houses.push({ x: spot.x, y: spot.y, door: center, seed: 0.5 });
  }
  const roads: SettlementRoad[] = [];
  const edges: [number, number][] = [];
  const nodes: SettlementPoint[] = [center, well, workshop, green, watch, gate, field, wild];
  // Lanes radiate from the square out to anchors in gentle curves.
  const laneEnds = [well, workshop, green, watch, gate];
  for (const end of laneEnds) {
    const mid = { x: (center.x + end.x) / 2 + (r(nodes.length) - 0.5) * 12, y: (center.y + end.y) / 2 + (r(nodes.length + 1) - 0.5) * 12 };
    const curve = catmullRom([center, mid, end], 6);
    for (let i = 1; i < curve.length; i++) addRoad(nodes, edges, roads, curve[i - 1], curve[i], 'street', 3);
  }
  for (const h of houses) addRoad(nodes, edges, roads, h.door, center, 'foot', 1.2);
  return { townKey: t.key, tier: 'town', radius, plaza, center, houses, workshop, well, green, field, wild, gate, watch, roads, pathNodes: nodes, pathEdges: edges };
}

function planCity(g: Game, t: Town, center: SettlementPoint, radius: number, plaza: number, r: (n: number) => number): SettlementPlan {
  const { well, workshop, green, watch, gate, field, wild } = settlementAnchors(g, t, center, radius, r);
  const R = radius;
  const a0 = r(1) * Math.PI * 2;
  // Dense district around a central market plaza, plus a caravan apron outside the gate.
  const houseTarget = t.key === 'home' ? t.pop : t.pop + Math.ceil(t.pop * 0.45);
  const houses: SettlementHouse[] = [];
  const placed: SettlementPoint[] = [];
  for (let i = 0; i < houseTarget && i < 90; i++) {
    const a = r(100 + i) * Math.PI * 2;
    const rad = (0.45 + r(200 + i) * 0.45) * R;
    const p = { x: center.x + Math.cos(a) * rad, y: center.y + Math.sin(a) * rad };
    if (!landAt(g, p.x, p.y)) continue;
    if (Math.hypot(p.x - center.x, p.y - center.y) < plaza * 0.6) continue; // keep the plaza clear
    if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 15)) continue;
    houses.push({ x: p.x, y: p.y, door: { x: p.x, y: p.y + 4 }, seed: r(300 + i) });
    placed.push(p);
  }
  if (houses.length === 0) houses.push({ x: center.x + 30, y: center.y, door: center, seed: 0.5 });
  const roads: SettlementRoad[] = [];
  const edges: [number, number][] = [];
  const nodes: SettlementPoint[] = [center, well, workshop, green, watch, gate, field, wild];
  // Winding district lanes around the plaza.
  const laneEnds = [well, workshop, green, watch, gate];
  for (const end of laneEnds) {
    const mid = { x: (center.x + end.x) / 2 + (r(nodes.length) - 0.5) * 18, y: (center.y + end.y) / 2 + (r(nodes.length + 1) - 0.5) * 18 };
    const curve = catmullRom([center, mid, end], 8);
    for (let i = 1; i < curve.length; i++) addRoad(nodes, edges, roads, curve[i - 1], curve[i], 'street', 4);
  }
  // Caravan apron outside the gate (wide parking area for the rolling home).
  const apron = { x: gate.x + Math.cos(a0) * (R + 34), y: gate.y + Math.sin(a0) * (R + 34) };
  addRoad(nodes, edges, roads, gate, apron, 'street', 5);
  for (const h of houses) {
    const near = nodes.reduce((best, p) => Math.hypot(p.x - h.x, p.y - h.y) < Math.hypot(best.x - h.x, best.y - h.y) ? p : best, center);
    addRoad(nodes, edges, roads, h.door, near, 'foot', 1.2);
  }
  return { townKey: t.key, tier: 'city', radius, plaza, center, houses, workshop, well, green, field, wild, gate, watch, roads, pathNodes: nodes, pathEdges: edges };
}
