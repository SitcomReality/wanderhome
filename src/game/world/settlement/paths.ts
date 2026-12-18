// Settlement path routing and layout graph helpers.
import type { SettlementPoint, SettlementPlan, SettlementRoad } from './types';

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

/** Sample a smooth Catmull-Rom curve through `pts`. */
export function catmullRom(pts: SettlementPoint[], samples = 10): SettlementPoint[] {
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
export function addRoad(nodes: SettlementPoint[], edges: [number, number][], roads: SettlementRoad[],
  a: SettlementPoint, b: SettlementPoint, kind: SettlementRoad['kind'] = 'foot', width = 2) {
  let ia = nodes.findIndex((q) => Math.hypot(q.x - a.x, q.y - a.y) < 2);
  if (ia < 0) { ia = nodes.length; nodes.push(a); }
  let ib = nodes.findIndex((q) => Math.hypot(q.x - b.x, q.y - b.y) < 2);
  if (ib < 0) { ib = nodes.length; nodes.push(b); }
  edges.push([ia, ib]);
  roads.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, width, kind });
}

