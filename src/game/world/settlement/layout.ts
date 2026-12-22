// Deterministic settlement layout: land checks, shared helpers and tier templates.
import type { Game } from '../../engine';
import { BIOME } from '../../../content/index';
import { hash2 } from '../noise';
import { TILE, type Town } from '../world';
import { addRoad, catmullRom } from './paths';
import type { SettlementHouse, SettlementPlan, SettlementPoint, SettlementRoad } from './types';
import { settlementTier } from './types';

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

// ------------------------------------------------------------------ shared layout helpers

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
function clusterHouses(g: Game, anchor: SettlementPoint, count: number, r: (n: number) => number, spread: number, avoid: SettlementPoint[] = []): SettlementHouse[] {
  const houses: SettlementHouse[] = [];
  const placed: SettlementPoint[] = [];
  for (let i = 0; i < count && i < 60; i++) {
    const a = r(100 + i) * Math.PI * 2;
    const rad = (r(200 + i) * 0.5 + 0.25) * spread;
    const p = { x: anchor.x + Math.cos(a) * rad, y: anchor.y + Math.sin(a) * rad };
    if (!landAt(g, p.x, p.y)) continue;
    if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 38)) continue;
    if (avoid.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 34)) continue;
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
  // Home Rework M0: cottages are 20–28 px wide, so a hamlet clearing needs room for 2–6 of them.
  const houses = clusterHouses(g, well, hamletTarget, r, Math.max(plaza * 1.8, radius * 0.45), [workshop, green, watch]);
  const placed: SettlementPoint[] = [];
  for (const h of houses) placed.push({ x: h.x, y: h.y });
  placed.push(well, workshop, green, watch, gate);
  if (houses.length < hamletTarget) {
    fillRemainingHouses(g, houses, placed, hamletTarget, well, r, {
      limit: radius * 0.7, minRadius: 4, startSpacing: 34, passes: 4, attemptsPerPass: 120,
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
  // Anchor buildings count as occupied for house spacing (no house under the workshop/well/watch).
  const placed: SettlementPoint[] = [well, workshop, green, watch, gate];
  const perSide = Math.ceil(houseTarget / 2);
  for (let s = 0; s < 2 && houses.length < houseTarget; s++) {
    const side = s === 0 ? -1 : 1;
    for (let i = 0; i < perSide && houses.length < houseTarget; i++) {
      const idx = Math.floor((i / Math.max(1, perSide - 1)) * (spine.length - 1));
      const base = spine[idx];
      const nxt = spine[Math.min(idx + 1, spine.length - 1)];
      const ang = Math.atan2(nxt.y - base.y, nxt.x - base.x);
      const p = { x: base.x + side * Math.cos(ang + Math.PI / 2) * 26, y: base.y + side * Math.sin(ang + Math.PI / 2) * 26 + (r(400 + i) - 0.5) * 6 };
      if (!landAt(g, p.x, p.y)) continue;
      if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 42)) continue;
      houses.push({ x: p.x, y: p.y, door: { x: p.x - side * Math.cos(ang + Math.PI / 2) * 6, y: p.y - side * Math.sin(ang + Math.PI / 2) * 6 }, seed: r(500 + s * 100 + i) });
      placed.push(p);
    }
  }
  if (houses.length < houseTarget) {
    fillRemainingHouses(g, houses, placed, houseTarget, center, r, {
      limit: R * 0.95, minRadius: 30, startSpacing: 42, passes: 4, attemptsPerPass: 120,
      biasAngle: a0, laneOffset: 16,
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
  const placed: SettlementPoint[] = [center, well, workshop, green, watch, gate];
  // Cottages cluster in blocks around the square.
  for (let i = 0; i < houseTarget && i < 60; i++) {
    const a = r(100 + i) * Math.PI * 2;
    const rad = plaza * 0.75 + (r(200 + i) * 0.5 + 0.5) * plaza * 0.5;
    const p = { x: center.x + Math.cos(a) * rad, y: center.y + Math.sin(a) * rad };
    if (!landAt(g, p.x, p.y)) continue;
    if (Math.hypot(p.x - center.x, p.y - center.y) < plaza * 0.55) continue; // keep the square clear
    if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 40)) continue;
    houses.push({ x: p.x, y: p.y, door: { x: p.x, y: p.y + 4 }, seed: r(300 + i) });
    placed.push(p);
  }
  if (houses.length < houseTarget) {
    fillRemainingHouses(g, houses, placed, houseTarget, center, r, {
      limit: radius * 0.48, minRadius: plaza * 0.6, startSpacing: 40, passes: 4, attemptsPerPass: 120,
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
  const placed: SettlementPoint[] = [center, well, workshop, green, watch, gate];
  for (let i = 0; i < houseTarget && i < 90; i++) {
    const a = r(100 + i) * Math.PI * 2;
    const rad = (0.48 + r(200 + i) * 0.42) * R;
    const p = { x: center.x + Math.cos(a) * rad, y: center.y + Math.sin(a) * rad };
    if (!landAt(g, p.x, p.y)) continue;
    if (Math.hypot(p.x - center.x, p.y - center.y) < plaza * 0.6) continue; // keep the plaza clear
    if (placed.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 40)) continue;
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
