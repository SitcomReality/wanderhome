// Invisible debug plumbing for browser scenarios, installed only under ?debug=1 (App.tsx).
// Exposes the existing `window.__wanderhaus` game handle plus `window.__wanderhausDebug`
// with non-visual probes: frame pacing (update+render), sprite-cache usage, lighting-layer
// sizes, chunk-bake cost and the visual sky model. Nothing here renders, and no visible
// debug UI is added.
import type { Game } from '../game/engine';
import { SCALE, skyState } from '../game/art/palette';
import type { SkyState } from '../game/art/palette';
import { spriteCacheStats } from '../game/art/spriteCache';
import { lightingLayerInfo, lightingDebug, lightingLightList, lightingTiming, resetLightingTiming } from '../game/render/lighting';
import { shadowTiming, resetShadowTiming } from '../game/render/shadows';
import { setHeadlightDebug, headlightDebugState } from '../game/render/headlights';
import { checkAccess, reachableCells, stationCells, computeLayout, localToCell, edgeArtOverhang } from '../game/sim/vehicle/layout';
import { meta, saveMeta } from '../game/family/meta';
import { chunkBakeStats } from '../game/world/world';
import { forceNarrative } from '../game/sim/inhabitants';
import { applyOfflineProgress } from '../game/sim/offline';
import { houseLitParts, houseMeasure, watchBounds } from '../game/art/world/townArt';
import { nodeFadeBounds } from '../game/render/worldRender';
import { EDGE_ITEMS, FRAMES, GRID_MAX_H, GRID_MAX_W, MODULES, STARTER_GRID_H, STARTER_GRID_W, STARTER_TILES, frameSupport, partSite } from '../content/index';
import { CELL } from '../game/core/constants';
import { BENCH_PAD, benchScale, ghostAllowance } from '../components/workshop/stage/benchGeometry';
import { roofClosedAmount } from '../game/render/vehicleRender';
import { layerCacheDebug } from '../game/art/vehicle/layerCache';
import { exploreProbe, minimapProbe, exploreRevealAt } from './exploreDebug';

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
    /** Home Rework M0 content/scale audit: explicit footprints, stations/perches/ports, edge defs, grid contract. */
    contentAudit: () => ({
      grid: { cell: 9, maxW: GRID_MAX_W, maxH: GRID_MAX_H, starterW: STARTER_GRID_W, starterH: STARTER_GRID_H, starterTiles: STARTER_TILES },
      scale: SCALE,
      frames: FRAMES.map((f) => ({ id: f.id, support: frameSupport(f.id), wpc: f.wpc })),
      modules: MODULES.map((m) => ({
        id: m.id, name: m.name, cat: m.cat, footprint: m.footprint ?? null,
        stations: m.stations ?? [], perch: m.perch ?? [], ports: m.ports ?? [], site: m.site ?? null, tags: m.tags ?? [],
      })),
      edges: EDGE_ITEMS.map((e) => ({ id: e.id, kind: e.kind, mount: e.mount ?? null, station: e.station ?? null, weight: e.weight ?? 0, comfort: e.comfort ?? 0, cost: e.cost ?? {} })),
    }),
    /** Home Rework M0 scale probe: measured town geometry (world px) against the H=8 contract. */
    scaleProbe: () => {
      const g = gameRef.current; if (!g) return null;
      const t = g.world.homeTown; const plan = g.settlementPlan(t);
      const houses = plan.houses.map((h) => {
        const m = houseMeasure(h, t); const lit = houseLitParts(h, t);
        return {
          seed: Math.round(h.seed * 100) / 100,
          w: Math.round(m.w * 10) / 10,
          eaves: Math.round(m.bodyH * 10) / 10,
          ridge: Math.round((m.y - m.roofPeak) * 10) / 10,
          wide: m.wide, tall: m.tall,
          door: [lit.door.w, lit.door.h],
          window: lit.windows[0] ? [lit.windows[0].w, lit.windows[0].h] : null,
        };
      });
      const wb = watchBounds(plan.watch.x, plan.watch.y);
      const trees: { kind: string; height: number; width: number }[] = [];
      for (const n of g.viewNodes) {
        const shape = (n.kind === 'tree' || n.kind === 'autumn_tree' || n.kind === 'mangrove_tree' || n.kind === 'acacia' || n.kind === 'jungle_tree' || n.kind === 'ancient' || n.kind === 'pine' || n.kind === 'palm' || n.kind === 'dead') ? n.kind : '';
        if (!shape) continue;
        const b = nodeFadeBounds(n);
        if (b) trees.push({ kind: shape, height: Math.round((b.baseY - b.y0) * 10) / 10, width: Math.round((b.x1 - b.x0) * 10) / 10 });
      }
      return {
        scale: SCALE,
        grid: { cell: 9, maxW: GRID_MAX_W, maxH: GRID_MAX_H, starterW: STARTER_GRID_W, starterH: STARTER_GRID_H },
        home: { w: Math.round(g.hw * 2), h: Math.round(g.hh * 2), gridW: g.gridW, gridH: g.gridH },
        town: { name: t.name, tier: t.tier, radius: plan.radius, houses },
        watch: { height: wb.baseY - wb.y0, width: wb.x1 - wb.x0 },
        trees,
      };
    },
    /** Debug-only: ensure the family has a cat for the physical-vehicle prototype capture. */
    adoptDebugCat: () => { if (!meta.cat) { meta.cat = { name: 'Test Cat', color: '#e8a87c', adopted: 0 }; saveMeta(); } return meta.cat; },
    /** Physical-vehicle layout/reachability probe. */
    layoutProbe: () => { const g = gameRef.current; if (!g) return null; const l = g.layoutCache ?? g.recomputeLayout(); const dc = g.driverCell(); return { driverCell: dc, reach: dc === null ? [] : [...reachableCells(l, dc)], doors: stationCells(l, 'door'), windows: stationCells(l, 'window'), doorEdges: l.doors.map((e) => ({ cell: e.cell, side: e.side })), windowEdges: l.windows.map((e) => ({ cell: e.cell, side: e.side })), helms: stationCells(l, 'helm'), access: checkAccess(l, dc, g.av.inside), blockedEdges: [...l.blockedEdges], overlaps: l.overlaps, edges: [...g.edgeLayer] }; },
    layoutProbeEdge: (id: string, cell: number, side: 'n' | 'e' | 's' | 'w') => { const g = gameRef.current; if (!g) return null; const l = computeLayout(g.grid, g.gridRot, g.gridW, g.gridH, [...g.edgeLayer, { id, cell, side }]); const dc = g.driverCell(); return { access: checkAccess(l, dc, g.av.inside), blockedEdges: [...l.blockedEdges], reach: dc === null ? [] : [...reachableCells(l, dc)] }; },
    /** Physical-vehicle edge-part art probe: every exterior anchor's grid contact and the outward art
     *  overhang (vehicle-local px) the renderer applies, from the shared footprint rule. */
    edgeArtProbe: () => {
      const g = gameRef.current; if (!g) return null;
      const l = g.layoutCache ?? g.recomputeLayout();
      const reach = CELL * 0.3;
      return l.anchors
        .filter((a) => partSite(a.def) === 'exterior')
        .map((a) => ({
          idx: a.idx, id: a.id, x: a.x, y: a.y, w: a.fp.w, h: a.fp.h,
          overhang: edgeArtOverhang(a.x, a.y, a.fp, g.gridW, g.gridH, reach),
        }));
    },
    /** Pure edge-overhang probe for synthetic footprints (vehicle-local px): proves the
     *  same rule for 1×1, 2×1, 1×2 and 2×2 parts on mid-wall and corner cells. */
    edgeOverhangAt: (x: number, y: number, w: number, h: number, gridW?: number, gridH?: number) => {
      const g = gameRef.current;
      return edgeArtOverhang(x, y, { w, h }, gridW ?? g?.gridW ?? 6, gridH ?? g?.gridH ?? 4, CELL * 0.3);
    },
    /** Driver probe (physical-agents workstream): position, current goal, path and pose. */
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
    /** Cat probe (physical-agents workstream): position, pose, perch and jump state. */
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
    /** Machine-network probe: live summary, buffers and one-shot guards. */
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
    /** Home Rework M1 workshop stage probe: canvas rect, auto-fit scale, hull/roof frame bounds and
     *  whether the placement grid is showing (quiet by default). The frame grows with
     *  planned growth ghosts (Home Rework M3), exactly like the workbench's benchScale. */
    workbenchProbe: () => {
      const g = gameRef.current; if (!g) return null;
      const cv = document.querySelector('canvas.cursor-pointer') as HTMLCanvasElement | null;
      if (!cv) return null;
      const r = cv.getBoundingClientRect();
      const S = benchScale(g, r.width, r.height);
      const extra = ghostAllowance(g);
      const hullW = g.gridW * CELL * S, hullH = g.gridH * CELL * S;
      const frameW = (g.gridW * CELL + extra.w + BENCH_PAD) * S, frameH = (g.gridH * CELL + extra.h + BENCH_PAD) * S;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const stage = document.querySelector('[data-workshop-stage]');
      const root = document.querySelector('[data-workshop-root]');
      return {
        stage: { w: r.width, h: r.height, left: r.left, top: r.top },
        scale: S,
        home: { left: cx - hullW / 2, top: cy - hullH / 2, width: hullW, height: hullH },
        frame: { left: cx - frameW / 2, top: cy - frameH / 2, width: frameW, height: frameH },
        gridW: g.gridW, gridH: g.gridH,
        grid: stage?.getAttribute('data-grid') ?? 'quiet',
        surface: root?.getAttribute('data-surface') ?? null,
        roofMode: g.roofMode,
        roofView: root?.getAttribute('data-roof-view') ?? 'auto',
        overlay: root?.getAttribute('data-overlay') ?? 'none',
        net: root?.querySelector('[data-net].is-active')?.getAttribute('data-net') ?? 'off',
      };
    },
    /** Home Rework M2/M3 one-hand Workshop probe: the explicit state, history cursor, project fields
     *  and current target answer, read from stable data attributes on the Workshop root +
     *  stage and from the live game for transient sim-only state. */
    workshopProbe: () => {
      const root = document.querySelector('[data-workshop-root]');
      const stage = document.querySelector('[data-workshop-stage]');
      if (!root) return null;
      const g = gameRef.current;
      const num = (name: string) => {
        const raw = root.getAttribute(name);
        return raw === null || raw === '' ? null : Number(raw);
      };
      const selIdx = num('data-selection-idx');
      return {
        hand: root.getAttribute('data-hand') ?? 'empty',
        handId: root.getAttribute('data-hand-id') || null,
        handRot: num('data-hand-rot') ?? 0,
        selection: root.getAttribute('data-selection') ?? 'none',
        selectionIdx: selIdx !== null && Number.isFinite(selIdx) ? selIdx : null,
        overlay: root.getAttribute('data-overlay') ?? 'none',
        roofView: root.getAttribute('data-roof-view') ?? 'auto',
        roofMode: g?.roofMode ?? 'auto',
        canUndo: root.getAttribute('data-can-undo') === 'true',
        canRedo: root.getAttribute('data-can-redo') === 'true',
        historyDepth: num('data-history-depth') ?? 0,
        historyIndex: num('data-history-index') ?? 0,
        grid: stage?.getAttribute('data-grid') ?? 'quiet',
        failure: root.getAttribute('data-failure') || null,
        status: document.querySelector('[data-status-line]')?.textContent?.trim() ?? '',
        // Home Rework M3 build project (mirror of game.project + transient ceremony state)
        projectArmed: root.getAttribute('data-project-armed') === 'true' || g?.project.armed === true,
        projectPaused: root.getAttribute('data-project-paused') === 'true' || g?.project.paused === true,
        projectItems: g ? g.project.items.map((it) => ({ kind: it.kind, id: it.id, site: it.site ?? null, rot: it.rot ?? null })) : [],
        projectBlocked: g?.projectBlocked ?? null,
        buildFx: g ? g.buildFx.length : 0,
        runOpen: root.getAttribute('data-run-open') === 'true',
      };
    },
    /** Page client coordinates for a grid cell on the Workshop canvas (uses benchScale).
     *  `fx`/`fy` are optional cell-local normalized offsets (0..1, default 0.5 = centre),
     *  so free-position dressing probes can target a spot inside the tile. */
    workbenchPoint: (gx: number, gy: number, fx = 0.5, fy = 0.5) => {
      const g = gameRef.current; if (!g) return null;
      const cv = document.querySelector('canvas.cursor-pointer') as HTMLCanvasElement | null;
      if (!cv) return null;
      const r = cv.getBoundingClientRect();
      const S = benchScale(g, r.width, r.height);
      const lx = (gx - (g.gridW - 1) / 2) * CELL + (fx - 0.5) * CELL;
      const ly = (gy - (g.gridH - 1) / 2) * CELL + (fy - 0.5) * CELL;
      return { clientX: r.left + r.width / 2 + lx * S, clientY: r.top + r.height / 2 + ly * S, inside: gx >= 0 && gy >= 0 && gx < g.gridW && gy < g.gridH };
    },
    /** Home Rework M1 shell-layer probe: cache keys, world roof state and motion state. */
    layerDebug: () => {
      const g = gameRef.current;
      return { layers: layerCacheDebug(), roofClosed: roofClosedAmount(), speedNow: g?.speedNow ?? null, parked: g?.parked ?? null, zoom: g?.cam.zoom ?? null, dpr: g?.dpr ?? null };
    },
    chunkBakeStats,
    /** Snapshot copy of the visual sky model (skyState itself returns a shared object). */
    skyAt: (t: number): SkyState => {
      const s = skyState(t);
      return { ...s, sunDir: { ...s.sunDir }, shadowDir: { ...s.shadowDir } };
    },
    /** Home Rework M3 minimap fog probe: revealed-cell geometry/count, charted-vs-ink pixel audit and
     *  a deterministic reveal of the same disc the house reveals at a world point. */
    exploreProbe: () => exploreProbe(gameRef.current),
    minimapProbe: () => minimapProbe(gameRef.current),
    exploreRevealAt: (wx: number, wy: number, radiusTiles?: number) => exploreRevealAt(gameRef.current, wx, wy, radiusTiles),
  };
}
