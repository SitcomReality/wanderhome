// Invisible debug plumbing for browser scenarios, installed only under ?debug=1 (App.tsx).
// Exposes the existing `window.__wanderhaus` game handle plus `window.__wanderhausDebug`
// with non-visual probes: frame pacing (update+render), sprite-cache usage, lighting-layer
// sizes, chunk-bake cost and the visual sky model. Nothing here renders, and no visible
// debug UI is added.
import type { Game } from '../game/engine';
import { skyState } from '../game/art/palette';
import type { SkyState } from '../game/art/palette';
import { spriteCacheStats } from '../game/art/spriteCache';
import { lightingLayerInfo, lightingDebug, lightingLightList, lightingTiming, resetLightingTiming } from '../game/render/lighting';
import { shadowTiming, resetShadowTiming } from '../game/render/shadows';
import { setHeadlightDebug, headlightDebugState } from '../game/render/headlights';
import { checkAccess, reachableCells, stationCells, computeLayout, localToCell } from '../game/sim/vehicle/layout';
import { meta, saveMeta } from '../game/family/meta';
import { chunkBakeStats } from '../game/world/world';
import { forceNarrative } from '../game/sim/inhabitants';
import { applyOfflineProgress } from '../game/sim/offline';

const RING = 240;
const workMs = new Float64Array(RING);
const intervalMs = new Float64Array(RING);
let ringFill = 0;
let ringPos = 0;

/** Record one frame's update+render work and the rAF interval (ms). Debug builds only. */
export function recordFrame(work: number, interval: number): void {
  workMs[ringPos] = work;
  intervalMs[ringPos] = interval;
  ringPos = (ringPos + 1) % RING;
  if (ringFill < RING) ringFill++;
}

export function resetFrameStats(): void {
  ringFill = 0;
  ringPos = 0;
}

export interface FrameStats {
  samples: number;
  medianMs: number;
  p95Ms: number;
  avgMs: number;
  maxMs: number;
  fps: number;
}

export function frameStats(): FrameStats {
  if (!ringFill) return { samples: 0, medianMs: 0, p95Ms: 0, avgMs: 0, maxMs: 0, fps: 0 };
  const work = Array.from(workMs.subarray(0, ringFill)).sort((a, b) => a - b);
  const pick = (p: number) => work[Math.min(work.length - 1, Math.max(0, Math.round(p * (work.length - 1))))];
  let intervalSum = 0;
  for (let i = 0; i < ringFill; i++) intervalSum += intervalMs[i];
  const avgInterval = intervalSum / ringFill;
  return {
    samples: ringFill,
    medianMs: pick(0.5),
    p95Ms: pick(0.95),
    avgMs: work.reduce((a, b) => a + b, 0) / work.length,
    maxMs: work[work.length - 1],
    fps: avgInterval > 0 ? 1000 / avgInterval : 0,
  };
}

/** Install the handles. Called once per page load when ?debug is present. */
export function installDebugHooks(gameRef: { current: Game | null }): void {
  Object.defineProperty(globalThis, '__wanderhaus', { configurable: true, get: () => gameRef.current });
  (globalThis as unknown as { __wanderhausDebug: unknown }).__wanderhausDebug = {
    frameStats,
    resetFrameStats,
    spriteCacheStats,
    lightingLayerInfo,
    lightingDebug,
    lightingLightList,
    lightingTiming,
    resetLightingTiming,
    shadowTiming,
    resetShadowTiming,
    setHeadlightDebug,
    headlightDebugState,
    /** Debug-only: ensure the family has a cat for the M3 prototype capture. */
    adoptDebugCat: () => { if (!meta.cat) { meta.cat = { name: 'Test Cat', color: '#e8a87c', adopted: 0 }; saveMeta(); } return meta.cat; },
    /** M3 layout/reachability probe. */
    layoutProbe: () => { const g = gameRef.current; if (!g) return null; const l = g.layoutCache ?? g.recomputeLayout(); const dc = g.driverCell(); return { driverCell: dc, reach: dc === null ? [] : [...reachableCells(l, dc)], doors: stationCells(l, 'door'), helms: stationCells(l, 'helm'), access: checkAccess(l, dc, g.av.inside), blockedEdges: [...l.blockedEdges], overlaps: l.overlaps }; },
    layoutProbeEdge: (id: string, cell: number, side: 'e' | 's') => { const g = gameRef.current; if (!g) return null; const l = computeLayout(g.grid, g.gridRot, g.gridW, g.gridH, [...g.edgeLayer, { id, cell, side }]); const dc = g.driverCell(); return { access: checkAccess(l, dc, g.av.inside), blockedEdges: [...l.blockedEdges], reach: dc === null ? [] : [...reachableCells(l, dc)] }; },
    /** M4 driver probe: position, current goal, path and pose. */
    driverProbe: () => {
      const g = gameRef.current; if (!g) return null;
      const a = g.av;
      return {
        inside: a.inside, cell: g.driverCell(), lx: a.lx, ly: a.ly, x: a.x, y: a.y,
        sitting: a.sitting, vignette: a.vignette, exitReq: a.exitReq, walk: a.walk,
        goal: g.driverGoal ? { ...g.driverGoal } : null,
        pathLen: a.path ? a.path.length : 0, pathI: a.pathI, pathRev: a.pathRev,
        parked: g.parked, manual: g.manual, layoutRev: g.layoutRev,
      };
    },
    /** M4 cat probe: position, pose, perch and jump state. */
    catProbe: () => {
      const g = gameRef.current; if (!g) return null;
      const c = g.cat;
      return {
        ready: c.ready, x: c.x, y: c.y, z: c.z, facing: c.facing, mode: c.mode, modeT: c.modeT,
        onPerch: c.onPerch, perchAnchor: c.perchAnchor, perchCell: c.perchCell,
        alertT: c.alertT, bubble: c.bubble, bubbleT: c.bubbleT, layoutRev: c.layoutRev,
        pathLen: c.path ? c.path.length : 0, pathI: c.pathI,
        pending: c.pendingPerch ? { anchor: c.pendingPerch.anchor, cell: c.pendingPerch.cell } : null,
        jumping: !!c.jump, cell: localToCell(c.x, c.y, g.gridW, g.gridH),
      };
    },
    /** Debug-only: ask the narrative layer for one state-derived line (logs it). */
    narrativeNow: () => { const g = gameRef.current; return g ? forceNarrative(g) : null; },
    /** M5 network probe: live summary, buffers and one-shot guards. */
    networkProbe: () => {
      const g = gameRef.current; if (!g) return null;
      return {
        power: g.network.power, heat: g.network.heat, fuel: g.network.fuel,
        parts: g.network.parts, buffers: g.mediaBuffers, mediaBuffers: g.mediaBuffers,
        networkSeen: g.networkSeen.slice(), tractionPower: g.tractionPower, totalPower: g.power,
        flourishT: g.flourishT,
      };
    },
    /** Debug-only: credit away time through the one real offline path with a caller-chosen fromMs. */
    offlineApply: (fromMs: number, minSeconds = 60) => {
      const g = gameRef.current; if (!g) return null;
      return applyOfflineProgress(g, fromMs, { minSeconds });
    },
    chunkBakeStats,
    /** Snapshot copy of the visual sky model (skyState itself returns a shared object). */
    skyAt: (t: number): SkyState => {
      const s = skyState(t);
      return { ...s, sunDir: { ...s.sunDir }, shadowDir: { ...s.shadowDir } };
    },
  };
}
