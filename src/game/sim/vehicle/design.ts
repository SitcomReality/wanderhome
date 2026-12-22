// Home Rework M2/M3 design command layer: the one explicit surface between the Workshop UI and the
// mutating primitives in workshop.ts / edges.ts / dressing.ts / project.ts.
//
// - `DesignSnapshot` + `captureDesign`/`restoreDesign` implement the undo snapshot
//   (session-only, never saved). Project ghost items are part of the snapshot (ghost
//   edits are undoable before Build); `armed`/`paused` are NOT restored — build
//   completion is never rolled back, so undo/redo cannot resurrect or cancel a crew
//   build that already happened.
// - `DesignAction` is the single union of player-editable design operations.
// - `applyDesignAction` wraps the existing primitives and adds site-readable prechecks
//   where a primitive would otherwise return false with no (or a shy) reason.
// - `previewDesignAction` runs an action on a side-effect-free clone (cloneForPreview)
//   and reports `{ ok, reason, state, stats, cost, refund, lockerDelta }` without
//   touching the real game — no sound, no logs, no discovery side effects, no
//   `lastPlaceError`. Run diagnostics reuse the same silent clone factory.
import type { Game } from '../../engine';
import type { Cost, Res } from '../../../content/index';
import { DRESSING_DEF, EDGE, FRAME, LOCO, MOD, RES_LIST, alcoveCost, canExpand, expandCost } from '../../../content/index';
import type { EdgeSide } from '../../../content/types';
import type { DressingPlacement, PartSource, ProjectItem } from '../../core/types';
import type { Stats } from '../../vehicleStats';
import { siteShapeRefusal, type EdgePlacement } from './layout';
import { withoutSfx } from '../../sfx';
import * as Workshop from './workshop';
import * as Project from './project';
import * as Edges from './edges';
import * as Dressing from './dressing';

// ---------------------------------------------------------------- snapshot

/**
 * The design-domain state one undo entry restores, including the project's ghost items
 * (armed/paused are preserved, not restored). Excludes logs, `seenRes`/`networkSeen`
 * (one-shot discovery guards), `mediaBuffers` (rebuilt/clamped against the restored
 * layout), `keep`/`collectCap` (gathering policy), `recentParts` and UI prefs.
 */
export interface DesignSnapshot {
  grid: (string | null)[];
  gridRot: Record<number, number>;
  gridFrom: Record<number, PartSource>;
  gridW: number;
  gridH: number;
  edgeLayer: EdgePlacement[];
  dressing: DressingPlacement[];
  locker: Record<string, number>;
  lockerFrom: Record<string, PartSource>;
  res: Record<Res, number>;
  coins: number;
  ownedFrames: string[];
  ownedLocos: string[];
  frame: string;
  loco: string;
  projectItems: ProjectItem[];
}

/** Deep copy of the design state, safe to keep on the undo stack. */
export function captureDesign(g: Game): DesignSnapshot {
  return {
    grid: g.grid.slice(),
    gridRot: { ...g.gridRot },
    gridFrom: { ...g.gridFrom },
    gridW: g.gridW,
    gridH: g.gridH,
    edgeLayer: g.edgeLayer.map((e) => ({ ...e })),
    dressing: g.dressing.map((d) => ({ ...d })),
    locker: { ...g.locker },
    lockerFrom: { ...g.lockerFrom },
    res: { ...g.res },
    coins: g.coins,
    ownedFrames: g.ownedFrames.slice(),
    ownedLocos: g.ownedLocos.slice(),
    frame: g.frame,
    loco: g.loco,
    projectItems: g.project.items.map((x) => ({ ...x })),
  };
}

/** Restore a snapshot (copies it, so the entry stays reusable for redo) and recompute the
 *  derived stats/layout; the driver relocates if their tile is gone. The project's ghost
 *  items are restored, while the current armed/paused state is preserved: undo covers
 *  ghost edits before Build, never completed construction. */
export function restoreDesign(g: Game, s: DesignSnapshot): void {
  g.grid = s.grid.slice();
  g.gridRot = { ...s.gridRot };
  g.gridFrom = { ...s.gridFrom };
  g.gridW = s.gridW;
  g.gridH = s.gridH;
  g.edgeLayer = s.edgeLayer.map((e) => ({ ...e }));
  g.dressing = s.dressing.map((d) => ({ ...d }));
  g.locker = { ...s.locker };
  g.lockerFrom = { ...s.lockerFrom };
  g.res = { ...s.res };
  g.coins = s.coins;
  g.ownedFrames = s.ownedFrames.slice();
  g.ownedLocos = s.ownedLocos.slice();
  g.frame = s.frame;
  g.loco = s.loco;
  g.project.items = s.projectItems.map((x) => ({ ...x }));
  g.computeStats();
  g.relocateDriver();
}

// ---------------------------------------------------------------- actions

export type DesignAction =
  | { kind: 'installPart'; idx: number; id: string; rot?: number }
  | { kind: 'placeModule'; idx: number; id: string; rot?: number }
  | { kind: 'movePart'; from: number; to: number; rot?: number }
  | { kind: 'rotatePart'; idx: number; rot: number }
  | { kind: 'unfitPart'; idx: number }
  | { kind: 'salvagePart'; idx: number }
  | { kind: 'craftPart'; id: string }
  | { kind: 'salvageLockerPart'; id: string }
  | { kind: 'placeEdge'; id: string; cell: number; side: EdgeSide }
  | { kind: 'moveEdge'; from: { cell: number; side: EdgeSide }; to: { cell: number; side: EdgeSide } }
  | { kind: 'removeEdge'; cell: number; side: EdgeSide }
  | { kind: 'placeDressing'; id: string; cell: number; x: number; y: number }
  | { kind: 'moveDressing'; index: number; cell: number; x: number; y: number }
  | { kind: 'removeDressing'; index: number }
  | { kind: 'expand'; dir: 'w' | 'h' }
  | { kind: 'expandAlcove' }
  | { kind: 'buildFrame'; id: string }
  | { kind: 'buildLoco'; id: string }
  // Project ghost edits — allowed before Build only (the helpers refuse while armed).
  | { kind: 'addProjectItem'; item: ProjectItem }
  | { kind: 'removeProjectItem'; index: number }
  | { kind: 'moveProjectItem'; index: number; site: number; rot?: number }
  | { kind: 'rotateProjectItem'; index: number; rot: number }
  | { kind: 'reorderProjectItem'; index: number; to: number };

export interface DesignResult { ok: boolean; reason: string | null }

/** The anchor of the part covering `cell` (the cell itself when it is an anchor), or null. */
export function anchorAt(g: Game, cell: number): number | null {
  if (!g.layoutCache) g.recomputeLayout();
  const owner = g.layoutCache!.occupancy.get(cell);
  if (owner !== undefined) return owner;
  return g.grid[cell] ? cell : null;
}

/** The part anchored over `cell`, with its anchor index, or null when the tile is free. */
export function partAnchorAt(g: Game, cell: number): { anchor: number; id: string } | null {
  const anchor = anchorAt(g, cell);
  if (anchor === null) return null;
  const id = g.grid[anchor];
  return id ? { anchor, id } : null;
}

/** The edge item sitting on a boundary, or null. */
export function edgeAt(g: Game, cell: number, side: EdgeSide): EdgePlacement | null {
  return g.edgeLayer.find((e) => e.cell === cell && e.side === side) ?? null;
}

const OK: DesignResult = { ok: true, reason: null };
const refuse = (reason: string | null): DesignResult => ({ ok: false, reason });

/** Pass a primitive's failure through, keeping (or softening) its `lastPlaceError`. */
const fromPrimitive = (g: Game, fallback: string): DesignResult =>
  ({ ok: false, reason: g.lastPlaceError ?? fallback });

/**
 * Apply one design action through the existing game/workshop/edge/dressing/project
 * primitives. Site-readable prechecks cover the false-returns that carry no (or a shy)
 * reason; `lastPlaceError` is always cleared on success. A successful build satisfies
 * its matching project item via the primitives themselves (satisfyProjectItem), and the
 * armed/paused state is deliberately not part of the undo snapshot.
 */
export function applyDesignAction(g: Game, action: DesignAction): DesignResult {
  switch (action.kind) {
    case 'installPart': {
      if (!MOD[action.id]) return refuse('Unknown part.');
      if ((g.locker[action.id] ?? 0) <= 0) return refuse('That part is not in the locker.');
      // Site-shape reasons come before the occupancy precheck, so an exterior part
      // hovering the room says it needs the hull edge even over an occupied cell.
      const shape = siteShapeRefusal(g, action.idx, action.id, action.rot ?? 0);
      if (shape) return refuse(shape);
      if (anchorAt(g, action.idx) !== null) return refuse('That fitting site is already occupied.');
      if (!Workshop.installPart(g, action.idx, action.id, action.rot ?? 0)) return fromPrimitive(g, 'That part cannot go there.');
      return OK;
    }
    case 'placeModule': {
      if (!MOD[action.id]) return refuse('Unknown part.');
      if (!g.known.includes(action.id)) return refuse('That blueprint has not been found yet.');
      const shape = siteShapeRefusal(g, action.idx, action.id, action.rot ?? 0);
      if (shape) return refuse(shape);
      if (anchorAt(g, action.idx) !== null) return refuse('That fitting site is already occupied.');
      if (!Workshop.placeModule(g, action.idx, action.id, action.rot ?? 0)) return fromPrimitive(g, 'That part cannot go there.');
      return OK;
    }
    case 'movePart': {
      if (action.from === action.to) return refuse(null);
      const moving = partAnchorAt(g, action.from);
      if (!moving) return refuse('Nothing is fitted there.');
      // Shape-only here: a 1×1 swap may target another part's cell, and moveModule
      // validates the board/overlap/access itself.
      const shape = siteShapeRefusal(g, action.to, moving.id, action.rot ?? (g.gridRot[moving.anchor] ?? 0));
      if (shape) return refuse(shape);
      if (!Workshop.moveModule(g, action.from, action.to, action.rot)) return fromPrimitive(g, 'That move does not fit.');
      return OK;
    }
    case 'rotatePart': {
      const turning = partAnchorAt(g, action.idx);
      if (!turning) return refuse('Nothing is fitted there.');
      const shape = siteShapeRefusal(g, turning.anchor, turning.id, action.rot);
      if (shape) return refuse(shape);
      if (!Workshop.rotateModule(g, action.idx, action.rot)) return fromPrimitive(g, 'That rotation does not fit.');
      return OK;
    }
    case 'unfitPart': {
      const a = partAnchorAt(g, action.idx);
      if (!a) return refuse('Nothing is fitted there.');
      if (a.id === 'cockpit') return refuse('The cockpit is the heart of the home and cannot be removed.');
      if (!Workshop.unfitModule(g, a.anchor)) return fromPrimitive(g, 'That part cannot be stored right now.');
      return OK;
    }
    case 'salvagePart': {
      const a = partAnchorAt(g, action.idx);
      if (!a) return refuse('Nothing is fitted there to salvage.');
      if (a.id === 'cockpit') return refuse('The cockpit cannot be salvaged; it is the heart of the home.');
      if (!Workshop.salvageModule(g, a.anchor)) return fromPrimitive(g, 'That part cannot be salvaged right now.');
      return OK;
    }
    case 'craftPart': {
      if (!Workshop.craftPart(g, action.id)) return fromPrimitive(g, 'That part cannot be crafted.');
      return OK;
    }
    case 'salvageLockerPart': {
      if (!Workshop.salvageLockerPart(g, action.id)) return fromPrimitive(g, 'That part cannot be salvaged.');
      return OK;
    }
    case 'placeEdge': {
      if (!EDGE[action.id]) return refuse('Unknown edge item.');
      if (!Edges.placeEdge(g, action.id, action.cell, action.side)) return fromPrimitive(g, 'That fitting cannot go there.');
      return OK;
    }
    case 'moveEdge': {
      if (action.from.cell === action.to.cell && action.from.side === action.to.side) return refuse(null);
      if (!Edges.moveEdge(g, action.from, action.to)) return fromPrimitive(g, 'That fitting cannot move there.');
      return OK;
    }
    case 'removeEdge': {
      if (!edgeAt(g, action.cell, action.side)) return refuse('There is no fitting on that boundary.');
      if (!Edges.removeEdge(g, action.cell, action.side)) return fromPrimitive(g, 'That fitting cannot be removed.');
      return OK;
    }
    case 'placeDressing': {
      if (!DRESSING_DEF[action.id]) return refuse('Unknown dressing prop.');
      if (!Dressing.placeDressing(g, action.id, action.cell, action.x, action.y)) return fromPrimitive(g, 'That prop cannot go there.');
      return OK;
    }
    case 'moveDressing': {
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= g.dressing.length) return refuse('That prop is no longer on the deck.');
      if (!Dressing.moveDressing(g, action.index, action.cell, action.x, action.y)) return fromPrimitive(g, 'That prop cannot go there.');
      return OK;
    }
    case 'removeDressing': {
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= g.dressing.length) return refuse('That prop is no longer on the deck.');
      if (!Dressing.removeDressing(g, action.index)) return fromPrimitive(g, 'That prop is no longer on the deck.');
      return OK;
    }
    case 'expand': {
      // growthBlocked already names the envelope/frame; add the readable cost refusal.
      if (canExpand(g, action.dir) && !g.canAfford(expandCost(g.gridW, g.gridH))) return refuse('Not enough materials to grow the home.');
      if (!Workshop.expand(g, action.dir)) return fromPrimitive(g, 'The home cannot grow that way right now.');
      return OK;
    }
    case 'expandAlcove': {
      if (canExpand(g, 'alcove') && !g.canAfford(alcoveCost(g.gridW, g.gridH))) return refuse('Not enough materials for the alcove.');
      if (!Workshop.expandAlcove(g)) return fromPrimitive(g, 'The alcove cannot be built right now.');
      return OK;
    }
    case 'buildFrame': {
      const F = FRAME[action.id];
      if (!F) return refuse('Unknown frame.');
      if (!g.ownedFrames.includes(action.id)) {
        if (!g.known.includes(action.id)) return refuse('That blueprint has not been found yet.');
        if (!g.canAfford(F.cost)) return refuse('Not enough materials for that frame.');
      }
      if (!Workshop.buildFrame(g, action.id)) return fromPrimitive(g, 'That frame cannot be built right now.');
      return OK;
    }
    case 'buildLoco': {
      const L = LOCO[action.id];
      if (!L) return refuse('Unknown locomotion.');
      if (!g.ownedLocos.includes(action.id)) {
        if (!g.known.includes(action.id)) return refuse('That blueprint has not been found yet.');
        if (!g.canAfford(L.cost)) return refuse('Not enough materials for that locomotion.');
      }
      if (!Workshop.buildLoco(g, action.id)) return fromPrimitive(g, 'That locomotion cannot be built right now.');
      return OK;
    }
    case 'addProjectItem': {
      const r = Project.addProjectItem(g, action.item);
      return r.ok ? OK : refuse(r.reason);
    }
    case 'removeProjectItem': {
      if (!Project.removeProjectItem(g, action.index)) return fromPrimitive(g, 'That project item is gone.');
      return OK;
    }
    case 'moveProjectItem': {
      if (!Project.moveProjectItem(g, action.index, action.site, action.rot)) return fromPrimitive(g, 'That ghost cannot move there.');
      return OK;
    }
    case 'rotateProjectItem': {
      if (!Project.rotateProjectItem(g, action.index, action.rot)) return fromPrimitive(g, 'That ghost cannot rotate there.');
      return OK;
    }
    case 'reorderProjectItem': {
      if (!Project.reorderProjectItem(g, action.index, action.to)) return fromPrimitive(g, 'That project item cannot be reordered.');
      return OK;
    }
  }
}

// ---------------------------------------------------------------- preview

/** Spent (positive) or gained (positive in `refund`) amounts, plus the locker count diff. */
export interface DesignPreview {
  ok: boolean;
  reason: string | null;
  /** Post-action design snapshot of the preview state (the unchanged before-state on refusal). */
  state: DesignSnapshot;
  /** Stats after the action (the live stats on refusal). */
  stats: Stats;
  /** Positive amounts the action would spend, keyed by resource or 'coins'. */
  cost: Cost;
  /** Positive amounts the action would return to the hold/wallet. */
  refund: Cost;
  /** Locker count change per part id (negative = a copy is consumed). */
  lockerDelta: Record<string, number>;
}

/**
 * A silent preview Game: inherits methods and read-only state from the real game through
 * the prototype, but owns copies of everything a design action (or the Run diagnostic's
 * build/solve) may read-and-mutate — including the project. Effect methods
 * (log/burst/popup/shake) are overridden as no-ops and `addRes` never touches discovery
 * guards, so nothing outside the clone can change. Shared with run.ts on purpose: both
 * must be side-effect-free.
 */
export function cloneForPreview(g: Game): Game {
  const p = Object.create(g) as Game;
  p.grid = g.grid.slice();
  p.gridRot = { ...g.gridRot };
  p.gridFrom = { ...g.gridFrom };
  p.gridW = g.gridW;
  p.gridH = g.gridH;
  p.edgeLayer = g.edgeLayer.map((e) => ({ ...e }));
  p.dressing = g.dressing.map((d) => ({ ...d }));
  p.locker = { ...g.locker };
  p.lockerFrom = { ...g.lockerFrom };
  p.res = { ...g.res };
  p.coins = g.coins;
  p.ownedFrames = g.ownedFrames.slice();
  p.ownedLocos = g.ownedLocos.slice();
  p.known = g.known.slice();
  p.seenRes = g.seenRes.slice();
  p.project = { items: g.project.items.map((x) => ({ ...x })), armed: g.project.armed, paused: g.project.paused };
  p.mediaBuffers = { ...g.mediaBuffers };
  p.networkSeen = g.networkSeen.slice();
  p.buildFx = [];
  p.recentParts = g.recentParts.slice();
  p.av = { ...g.av };
  p.v = { ...g.v };
  p.expandFxT = 0;
  p.expandFxDir = g.expandFxDir;
  p.lastPlaceError = null;
  p.layoutCache = null;
  p.navCache = null;
  p.particles = [];
  p.popups = [];
  p.beams = [];
  p.bolts = [];
  p.toasts = [];
  p.addLog = () => {};
  p.addRes = (r: Res, n: number) => { p.res[r] = (p.res[r] ?? 0) + n; };
  p.burst = () => {};
  p.popup = () => {};
  p.shake = () => {};
  return p;
}

/**
 * Run one design action against a silent, side-effect-free clone of the game and report
 * what it would do. The real game is never mutated: no sound, no logs, no project
 * changes, no discovery side effects, no `lastPlaceError`, no layout/nav cache churn.
 */
export function previewDesignAction(g: Game, action: DesignAction): DesignPreview {
  const before = captureDesign(g);
  const p = cloneForPreview(g);
  let result: DesignResult = { ok: false, reason: 'The action could not run.' };
  withoutSfx(() => { result = applyDesignAction(p, action); });
  if (!result.ok) {
    return { ok: false, reason: result.reason, state: before, stats: g.st, cost: {}, refund: {}, lockerDelta: {} };
  }
  const cost: Cost = {};
  const refund: Cost = {};
  const coinDelta = before.coins - p.coins;
  if (coinDelta > 0) cost.coins = coinDelta;
  else if (coinDelta < 0) refund.coins = -coinDelta;
  for (const r of RES_LIST) {
    const d = (before.res[r] ?? 0) - (p.res[r] ?? 0);
    if (d > 0) cost[r] = d;
    else if (d < 0) refund[r] = -d;
  }
  const lockerDelta: Record<string, number> = {};
  const ids = new Set([...Object.keys(before.locker), ...Object.keys(p.locker)]);
  for (const id of ids) {
    const d = (p.locker[id] ?? 0) - (before.locker[id] ?? 0);
    if (d !== 0) lockerDelta[id] = d;
  }
  return { ok: true, reason: null, state: captureDesign(p), stats: p.st, cost, refund, lockerDelta };
}
