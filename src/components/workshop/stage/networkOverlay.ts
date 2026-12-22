// Machine-network legibility overlay for the Workshop workbench canvas. Pure drawing: it reads a
// (preview or live) topology plus the live NetworkSummary and paints port nubs, connector
// links with animated flow, and fuel/heat buffer bars in vehicle-local coordinates. Called
// from the Workbench RAF loop only — never in the world hot path — and draws nothing when
// the overlay medium is 'off'.
import type { Game } from '../../../game/engine';
import { CELL } from '../../../game/engine';
import { cellX, cellY } from '../../../game/sim/vehicle/layout';
import { bufferCapacity } from '../../../game/sim/vehicle/network';
import type { NetJoint, NetMedia, NetSeverity, NetworkComponentView } from '../../../game/sim/vehicle/network';
import type { Stats } from '../../../game/vehicleStats';

/** Which medium the overlay shows; 'off' draws nothing. Only one medium at a time. */
export type NetOverlayMedia = 'off' | NetMedia;

/** Health colour for a link/port: green healthy, amber throttled, red starved, grey idle,
 * cyan for predicted (preview-only) links that do not exist in the live network yet. */
type Sev = NetSeverity | 'predict';

const SEV_COLOR: Record<Sev, string> = {
  ok: '#5f8a4d',
  warn: '#c9862a',
  bad: '#c75b3f',
  idle: 'rgba(46, 36, 24, 0.5)',
  predict: '#5b7b8c',
};
const SEV_RANK: Record<Sev, number> = { idle: 0, ok: 1, warn: 2, bad: 3, predict: 4 };
const BUFFER_FILL = { fuel: '#5b7b8c', heat: '#c75b3f' } as const;

/** Component-level health from its live summary view. */
function componentSeverity(v: NetworkComponentView | undefined): Sev {
  if (!v) return 'idle';
  if (v.demand > 0 && (v.throttle <= 0.01 || (v.bottleneck !== '' && v.supply <= 1e-6))) return 'bad';
  if (v.throttle >= 0.999 && v.bottleneck === '') return 'ok';
  return 'warn';
}

/** Do two joint lists describe the same couplings? (Both come from buildTopology, so order matches.) */
function sameJoints(a: NetJoint[], b: NetJoint[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].a !== b[i].a || a[i].b !== b[i].b) return false;
  }
  return true;
}

/**
 * Draw the network overlay for one medium into a context already transformed to vehicle-local
 * coordinates (the Workbench does `translate(W/2,H/2); scale(S,S)` before calling).
 *
 * @param st Stats whose topology is drawn — pass the preview's stats while hovering so new
 *   couplings appear as cyan "predicted" links; pass `game.st` otherwise.
 * @param media the active medium; 'off' draws nothing.
 * @param t RAF seconds, drives the flow animation.
 */
export function drawNetworkOverlay(ctx: CanvasRenderingContext2D, game: Game, st: Stats, media: NetOverlayMedia, t: number): void {
  if (media === 'off') return;
  const topo = st.network;
  if (!topo) return;
  const live = topo === game.st.network;
  const byId = new Map<string, NetworkComponentView>();
  for (const v of game.network[media].components) byId.set(v.id, v);

  /**
   * Severity for a component in the drawn topology. Live components colour by their summary
   * view (plus endpoint part statuses); preview components that differ from the live network
   * read as cyan "predicted" links.
   */
  const severityOf = (compId: string, joints: NetJoint[], endpoints: number[]): Sev => {
    const view = byId.get(compId);
    if (!live) {
      const unchanged = view && sameJoints(view.joints, joints);
      const allFitted = endpoints.every((idx) => !!game.grid[idx]);
      if (!unchanged || !allFitted) return 'predict';
    }
    let sev = componentSeverity(view);
    for (const idx of endpoints) {
      const ps = game.network.parts[idx]?.[media];
      if (ps && SEV_RANK[ps.severity] > SEV_RANK[sev]) sev = ps.severity;
    }
    return sev;
  };

  ctx.save();

  // ---- connectors + animated flow across each coupled cell boundary ----
  ctx.lineCap = 'round';
  for (const j of topo.joints) {
    if (j.media !== media) continue;
    const comp = topo.components[media][topo.componentOf[media].get(j.a) ?? -1];
    if (!comp) continue;
    const sev = severityOf(comp.id, comp.joints, [j.a, j.b]);
    const color = SEV_COLOR[sev];
    // The connector spans the shared boundary: from just inside cell A to just inside cell B.
    let ux = j.bx - j.ax, uy = j.by - j.ay;
    const len = Math.hypot(ux, uy) || 1;
    ux /= len; uy /= len;
    const half = CELL * 0.3;
    const x1 = j.x - ux * half, y1 = j.y - uy * half;
    const x2 = j.x + ux * half, y2 = j.y + uy * half;
    ctx.strokeStyle = 'rgba(244, 235, 221, 0.88)'; ctx.lineWidth = 2; // paper backing over busy part art
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.strokeStyle = color; ctx.globalAlpha = 0.32; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.globalAlpha = 1;
    // Starved and idle links sit still; flowing ones animate from the out port toward its
    // neighbour (bidir/bidir alternates direction on a slow clock, staggered per joint).
    if (sev === 'bad' || sev === 'idle') continue;
    const throttle = byId.get(comp.id)?.throttle ?? 1;
    let sign = 0;
    if (j.dirA === 'out' && j.dirB !== 'out') sign = 1;
    else if (j.dirB === 'out' && j.dirA !== 'out') sign = -1;
    if (sign === 0) {
      const seed = ((j.a * 7 + j.b * 13) % 97) / 97;
      sign = Math.floor(t * 0.5 + seed) % 2 === 0 ? 1 : -1;
    }
    const speed = (sev === 'ok' ? 2.4 : 1.2) * (0.45 + 0.55 * Math.min(1, throttle));
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.8;
    ctx.setLineDash([1.5, 2.1]);
    ctx.lineDashOffset = -sign * t * speed;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
  }

  // ---- port nubs on every part that exposes a port for this medium ----
  for (const p of topo.ports) {
    if (p.media !== media) continue;
    const comp = topo.components[media][topo.componentOf[media].get(p.idx) ?? -1];
    const ps = game.network.parts[p.idx]?.[media];
    let sev: Sev;
    if (!live && (!game.grid[p.idx] || !comp || !byId.has(comp.id) || !sameJoints(byId.get(comp.id)!.joints, comp.joints))) {
      sev = 'predict';
    } else {
      sev = ps ? ps.severity : p.connected ? 'ok' : 'idle';
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.connected ? 1.5 : 1.2, 0, Math.PI * 2);
    if (p.connected || sev === 'predict') {
      ctx.fillStyle = SEV_COLOR[sev];
      ctx.fill();
    } else {
      ctx.strokeStyle = SEV_COLOR[sev]; // unconnected port: hollow nub
      ctx.lineWidth = 0.55;
      ctx.stroke();
    }
  }

  // ---- buffer bars above parts that store this medium (power has no storage) ----
  if (media === 'fuel' || media === 'heat') {
    for (const eff of st.cells.values()) {
      const cap = bufferCapacity(eff.def, media);
      if (cap <= 0) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity;
      for (const c of eff.cells) {
        const gx = cellX(c), gy = cellY(c);
        if (gx < minX) minX = gx;
        if (gx > maxX) maxX = gx;
        if (gy < minY) minY = gy;
      }
      const cx = ((minX + maxX + 1) / 2 - (game.gridW - 1) / 2) * CELL;
      const topY = (minY - (game.gridH - 1) / 2) * CELL - CELL / 2;
      const w = Math.min(CELL * (maxX - minX + 1) - 1.6, CELL * 1.9);
      const h = 1.5;
      const bx = cx - w / 2, by = topY - h - 1.8;
      const predicted = !game.grid[eff.idx]; // preview-only part: no live buffer yet
      const stored = game.mediaBuffers[eff.idx]?.[media] ?? 0;
      const frac = Math.max(0, Math.min(1, stored / cap));
      ctx.fillStyle = 'rgba(244, 235, 221, 0.9)';
      ctx.fillRect(bx, by, w, h);
      if (!predicted && frac > 0) {
        ctx.fillStyle = BUFFER_FILL[media];
        ctx.fillRect(bx + 0.2, by + 0.2, Math.max(0.3, (w - 0.4) * frac), h - 0.4);
      }
      ctx.strokeStyle = predicted ? SEV_COLOR.predict : 'rgba(46, 36, 24, 0.4)';
      ctx.lineWidth = 0.3;
      ctx.strokeRect(bx, by, w, h);
    }
  }

  ctx.restore();
}
