// The Workshop overlay: the parked home as one paper drafting-table workspace. M2 replaced
// the old tabs/Edge/Dress/Net modes with one explicit state (hand, selection, view,
// overlay, project): the pointer always holds something or selects something, roof and
// overlay toggles sit in the canvas corner, and every design edit goes through the
// session undo stack. M3 adds the build project: blueprint ghosts in hand and on the deck,
// the pinned Project card, Build/Pause/Cancel, and the transient Run diagnostic. The shell
// owns state, preview decisions, gestures and history; the catalogue, inspectors, home
// panel and Workbench only present and report.
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { DRESSING_DEF, EDGE, FRAME, LOCO, MOD } from '../../content/index';
import type { EdgeSide } from '../../content/types';
import type { Game } from '../../game/engine';
import { CELL, nominalSpeed } from '../../game/engine';
import { TILE } from '../../game/world/world';
import { meta } from '../../game/family/meta';
import type { ProjectItem, WorkOrder } from '../../game/core/types';
import {
  anchorAt, applyDesignAction, edgeAt, partAnchorAt, previewDesignAction,
  type DesignAction, type DesignSnapshot,
} from '../../game/sim/vehicle/design';
import { dressingOffsetPoint, snapDressingPos } from '../../game/sim/vehicle/dressing';
import { diagnoseDesign, type RunReport } from '../../game/sim/vehicle/run';
import type { Stats } from '../../game/vehicleStats';
import { useDesignHistory } from './useDesignHistory';
import { Workbench } from './Workbench';
import { Catalogue, HoverSlip, type HoverKey } from './Catalogue';
import { Inspector } from './Inspector';
import { HomeInspector } from './HomeInspector';
import { ProjectCard } from './ProjectCard';
import { RunPanel } from './RunPanel';
import { SpecSheet } from './SpecSheet';
import { NetworkPanel } from './NetworkPanel';
import { CostChip } from '../common/cost';
import { Button, IconButton, StatBar } from '../common/ui-kit';
import { Icon, type IconName } from '../common/icons';
import { activeCell } from './util';
import type {
  GestureKind, Hand, Overlay, PointerInfo, PointerTarget, RoofView, Selection,
  WorkshopController, WorkshopFailure, WorkshopFx, WorkshopState,
} from './types';

// ---------------------------------------------------------------- transient shell types

type PaintEdgeGesture = {
  kind: 'paint-edge'; id: string; before: DesignSnapshot; changed: boolean;
  keys: string[]; last: { cell: number; side: EdgeSide } | null;
};
type PaintDressingGesture = {
  kind: 'paint-dressing'; id: string; before: DesignSnapshot; changed: boolean;
  last: { cell: number; x: number; y: number } | null;
};
type MovePartGesture = { kind: 'move-part'; from: number };
type MoveEdgeGesture = { kind: 'move-edge'; from: { cell: number; side: EdgeSide } };
type MoveDressingGesture = { kind: 'move-dressing'; index: number };
type MoveProjectGesture = { kind: 'move-project'; index: number };
type Gesture = PaintEdgeGesture | PaintDressingGesture | MovePartGesture | MoveEdgeGesture | MoveDressingGesture | MoveProjectGesture;

const edgeKey = (cell: number, side: EdgeSide) => `${cell}|${side}`;

const targetKey = (t: PointerTarget | null): string =>
  t ? `${t.cell ?? 'out'}|${Math.round(t.x * 100)}|${Math.round(t.y * 100)}|${t.edge ? `${t.edge.cell}:${t.edge.side}` : '-'}|${t.prop ?? '-'}|${t.ghost ?? '-'}` : 'none';

/** A short human name for one project item (status line, inspector and history labels). */
const ghostName = (item: ProjectItem): string => {
  if (item.kind === 'module') return MOD[item.id]?.name ?? 'part';
  if (item.kind === 'frame') return FRAME[item.id]?.name ?? 'frame';
  if (item.kind === 'loco') return LOCO[item.id]?.name ?? 'locomotion';
  if (item.kind === 'alcove') return 'rear alcove';
  return item.id === 'h' ? 'chassis depth' : 'chassis width';
};

const sameTarget = (a: PointerTarget | null, b: PointerTarget | null) => targetKey(a) === targetKey(b);

const roofViewOf = (mode: Game['roofMode']): RoofView =>
  mode === 'closed' ? 'closed' : mode === 'cutaway' ? 'open' : 'auto';

const modeOfView = (view: RoofView): Game['roofMode'] =>
  view === 'open' ? 'cutaway' : view;

/**
 * The action the current hand/selection/hover/gesture would take, if any. Shared by the
 * live preview and by every click/gesture handler so the target answers before the click.
 */
function designActionFor(
  game: Game, hand: Hand, selection: Selection, t: PointerTarget | null, gesture: Gesture | null,
): DesignAction | null {
  if (!t) return null;
  if (gesture) {
    switch (gesture.kind) {
      case 'paint-edge': {
        if (!t.edge) return null;
        if (gesture.keys.includes(edgeKey(t.edge.cell, t.edge.side))) return null;
        return { kind: 'placeEdge', id: gesture.id, cell: t.edge.cell, side: t.edge.side };
      }
      case 'paint-dressing': {
        if (!t.insideGrid || t.cell === null) return null;
        const p = snapDressingPos(t.x, t.y);
        if (gesture.last && gesture.last.cell === t.cell && Math.abs(gesture.last.x - p.x) < 0.02 && Math.abs(gesture.last.y - p.y) < 0.02) return null;
        return { kind: 'placeDressing', id: gesture.id, cell: t.cell, x: p.x, y: p.y };
      }
      case 'move-part': {
        if (!t.insideGrid || t.cell === null || t.cell === gesture.from) return null;
        return { kind: 'movePart', from: gesture.from, to: t.cell };
      }
      case 'move-edge': {
        if (!t.edge) return null;
        if (t.edge.cell === gesture.from.cell && t.edge.side === gesture.from.side) return null;
        return { kind: 'moveEdge', from: gesture.from, to: t.edge };
      }
      case 'move-dressing': {
        if (!t.insideGrid || t.cell === null) return null;
        const p = snapDressingPos(t.x, t.y);
        const cur = game.dressing[gesture.index];
        if (cur && cur.cell === t.cell && Math.abs(cur.x - p.x) < 0.02 && Math.abs(cur.y - p.y) < 0.02) return null;
        return { kind: 'moveDressing', index: gesture.index, cell: t.cell, x: p.x, y: p.y };
      }
      case 'move-project': {
        if (!t.insideGrid || t.cell === null) return null;
        const item = game.project.items[gesture.index];
        if (!item || item.site === undefined || t.cell === item.site) return null;
        if (t.ghost !== null && t.ghost !== gesture.index) return null;
        return { kind: 'moveProjectItem', index: gesture.index, site: t.cell };
      }
    }
  }
  if (hand.kind === 'part') {
    if (!t.insideGrid || t.cell === null) return null;
    return { kind: 'installPart', idx: t.cell, id: hand.id, rot: hand.rot };
  }
  if (hand.kind === 'projectPart') {
    // A known unowned blueprint in hand: a click commits a ghost item to the project.
    if (!t.insideGrid || t.cell === null) return null;
    return { kind: 'addProjectItem', item: { kind: 'module', id: hand.id, site: t.cell, rot: hand.rot } };
  }
  if (hand.kind === 'edge') {
    if (!t.edge) return null;
    return { kind: 'placeEdge', id: hand.id, cell: t.edge.cell, side: t.edge.side };
  }
  if (hand.kind === 'dressing') {
    if (!t.insideGrid || t.cell === null) return null;
    const p = snapDressingPos(t.x, t.y);
    return { kind: 'placeDressing', id: hand.id, cell: t.cell, x: p.x, y: p.y };
  }
  // Empty hand: moving the current selection into an empty target. Clicking an existing
  // object selects it instead (so a click never swaps two objects by surprise).
  if (selection?.kind === 'part') {
    if (!t.insideGrid || t.cell === null) return null;
    if (t.cell === selection.idx) return null;
    if (t.prop !== null) return null;
    if (t.edgeNear && t.edge && edgeAt(game, t.edge.cell, t.edge.side)) return null;
    if (anchorAt(game, t.cell) !== null) return null;
    return { kind: 'movePart', from: selection.idx, to: t.cell };
  }
  if (selection?.kind === 'project') {
    // Selected ghost: empty inside-grid cells move it (the ghost rules validate the shape).
    if (!t.insideGrid || t.cell === null) return null;
    const item = game.project.items[selection.index];
    if (!item || item.site === undefined || t.cell === item.site) return null;
    if (t.ghost !== null) return null; // clicking another ghost selects it instead
    return { kind: 'moveProjectItem', index: selection.index, site: t.cell };
  }
  if (selection?.kind === 'edge') {
    if (!t.edge) return null;
    if (t.edge.cell === selection.cell && t.edge.side === selection.side) return null;
    if (edgeAt(game, t.edge.cell, t.edge.side)) return null;
    return { kind: 'moveEdge', from: { cell: selection.cell, side: selection.side }, to: t.edge };
  }
  if (selection?.kind === 'dressing') {
    if (!t.insideGrid || t.cell === null) return null;
    if (t.prop !== null) return null;
    const p = snapDressingPos(t.x, t.y);
    const cur = game.dressing[selection.index];
    if (cur && cur.cell === t.cell && Math.abs(cur.x - p.x) < 0.02 && Math.abs(cur.y - p.y) < 0.02) return null;
    return { kind: 'moveDressing', index: selection.index, cell: t.cell, x: p.x, y: p.y };
  }
  return null;
}

const gestureKindOf = (g: Gesture | null): GestureKind | null => {
  if (!g) return null;
  switch (g.kind) {
    case 'paint-edge': return 'paint-edge';
    case 'paint-dressing': return 'paint-dressing';
    case 'move-part': return 'move-part';
    case 'move-edge': return 'move-edge';
    case 'move-dressing': return 'move-dressing';
    case 'move-project': return 'move-project';
  }
};

interface StatDelta { speed: number; comfort: number; cargo: number; power: number; weight: number }
function statDelta(base: Stats, next: Stats, loco: string): StatDelta {
  return {
    speed: nominalSpeed(next, loco) / TILE - nominalSpeed(base, loco) / TILE,
    comfort: next.comfort - base.comfort,
    cargo: next.cargoCap - base.cargoCap,
    power: next.powerMax - base.powerMax,
    weight: next.weight - base.weight,
  };
}

const fmtSigned = (v: number, digits = 1) => `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(digits)}`;

// ---------------------------------------------------------------- component

function WorkshopComponent({ game, onClose, preselectPart }: { game: Game; onClose: () => void; preselectPart?: string | null }) {
  const [rev, force] = useState(0);
  const refresh = useCallback(() => force((n) => n + 1), []);
  const history = useDesignHistory(game, refresh);

  // ---- the one explicit state ----
  const [hand, setHandState] = useState<Hand>({ kind: 'empty' });
  const [selection, setSelectionState] = useState<Selection>(null);
  const [overlay, setOverlay] = useState<Overlay>('none');
  const view = roofViewOf(game.roofMode);
  const state: WorkshopState = { hand, selection, view, overlay, project: game.project };

  // ---- transient interaction state ----
  const [hover, setHoverState] = useState<PointerTarget | null>(null);
  const hoverRef = useRef<PointerTarget | null>(null);
  const hoverKeyRef = useRef('none');
  const [gesture, setGestureState] = useState<Gesture | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const [failure, setFailure] = useState<WorkshopFailure | null>(null);
  const [fx, setFx] = useState<WorkshopFx | null>(null);
  // Transient Run diagnostic (M3): one side-effect-free report per open; leaving the
  // Workshop discards it and nothing is written to the save.
  const [run, setRun] = useState<RunReport | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [catalogueKey, setCatalogueKey] = useState(0);
  // The catalogue's hover preview is rendered beside its scrolling panel, not inside it,
  // so it stays at the top of the right panel while the catalogue scrolls.
  const [catalogueHover, setCatalogueHover] = useState<HoverKey>(null);
  const preselectRef = useRef<string | null>(null);

  const setHover = useCallback((t: PointerTarget | null) => {
    hoverRef.current = t;
    setHoverState(t);
  }, []);
  const setGesture = useCallback((g: Gesture | null) => {
    gestureRef.current = g;
    setGestureState(g);
  }, []);
  const pulse = useCallback((kind: WorkshopFx['kind'], point?: { x: number; y: number } | null) => {
    setFx({ kind, at: performance.now(), lx: point?.x ?? null, ly: point?.y ?? null });
  }, []);
  const fail = useCallback((message: string, target: PointerTarget | null) => {
    setFailure({ message, target });
    setFx({ kind: 'refuse', at: performance.now(), lx: target?.lx ?? null, ly: target?.ly ?? null });
  }, []);

  // The live target preview: one preview feeds the ghost, receipt, network overlay,
  // inspector and site reason. It never mutates the real game.
  const candidate = hover ? designActionFor(game, hand, selection, hover, gesture) : null;
  const preview = candidate ? previewDesignAction(game, candidate) : null;
  const liveReason = preview && !preview.ok ? preview.reason : null;
  const failHere = failure && (!hover || sameTarget(failure.target, hover)) ? failure.message : null;
  // After a failed click, keep the click's own refusal (with its target) on the chip and
  // status line; the live preview can move with the driver while the pointer stays put.
  const siteReason = failHere ?? liveReason ?? null;

  // ---- pane decisions ----
  const selectionObject = selection && selection.kind !== 'site' && selection.kind !== 'home';
  const showInspector = hand.kind !== 'empty' || !!selectionObject;
  const showHome = selection?.kind === 'home' && hand.kind === 'empty';
  const showCatalogue = !showInspector && !showHome;
  const showNetwork = overlay !== 'none' || hand.kind === 'part' || selection?.kind === 'part' || selection?.kind === 'edge';

  // ---- helpers for clearing / cancelling ----
  const cancelGesture = useCallback((restore = true) => {
    const g = gestureRef.current;
    if (!g) return;
    if ((g.kind === 'paint-edge' || g.kind === 'paint-dressing') && restore) history.cancelGroup(g.before);
    setGesture(null);
  }, [history, setGesture]);

  const cancelAll = useCallback((restore = true) => {
    const g = gestureRef.current;
    if (g) { cancelGesture(restore); return; }
    if (hand.kind !== 'empty') { setHandState({ kind: 'empty' }); setFailure(null); return; }
    if (selection) { setSelectionState(null); setFailure(null); }
  }, [cancelGesture, hand.kind, selection]);

  const takeHand = (next: Hand) => {
    if (gestureRef.current) cancelGesture(true);
    setHandState(next);
    setSelectionState(null);
    setFailure(null);
  };
  const takePart = (id: string) => {
    if ((game.locker[id] ?? 0) <= 0 || !MOD[id]) return;
    takeHand({ kind: 'part', id, rot: 0 });
  };
  const takeEdge = (id: string) => { if (EDGE[id]) takeHand({ kind: 'edge', id }); };
  const takeDressing = (id: string) => { if (DRESSING_DEF[id]) takeHand({ kind: 'dressing', id }); };
  const cancelHand = () => { setHandState({ kind: 'empty' }); setFailure(null); };

  const selectHome = () => {
    if (gestureRef.current) cancelGesture(true);
    setHandState({ kind: 'empty' }); setSelectionState({ kind: 'home' }); setFailure(null);
  };
  const selectPart = (idx: number) => {
    const anchor = anchorAt(game, idx);
    if (anchor === null) return;
    if (gestureRef.current) cancelGesture(true);
    setHandState({ kind: 'empty' }); setSelectionState({ kind: 'part', idx: anchor }); setFailure(null);
  };
  const selectSite = (idx: number | null) => {
    if (idx === null) { setSelectionState(null); setFailure(null); return; }
    if (!activeCell(game, idx)) return;
    setHandState({ kind: 'empty' }); setSelectionState({ kind: 'site', idx }); setFailure(null);
  };
  const clearSelection = () => { setSelectionState(null); setFailure(null); };

  // ---- commit a single action through history ----
  const commit = (action: DesignAction, label: string, target?: PointerTarget | null): boolean => {
    const res = history.commit(action, label);
    if (!res.ok) {
      fail(res.reason ?? 'That change cannot be made.', target ?? null);
      return false;
    }
    setFailure(null);
    return true;
  };

  // ---- apply one paint target into the open history group ----
  const paintTarget = (target: PointerTarget, initial: boolean): boolean => {
    const g = gestureRef.current;
    if (!g || (g.kind !== 'paint-edge' && g.kind !== 'paint-dressing')) return false;
    const action = designActionFor(game, hand, selection, target, g);
    if (!action) return false;
    const p = previewDesignAction(game, action);
    if (!p.ok) {
      if (initial) fail(p.reason ?? 'That cannot go there.', target);
      return false;
    }
    const applied = applyDesignAction(game, action);
    if (!applied.ok) {
      if (initial) fail(applied.reason ?? 'That cannot go there.', target);
      return false;
    }
    let next: Gesture;
    if (g.kind === 'paint-edge') {
      const edge = target.edge!;
      next = { ...g, changed: true, keys: [...g.keys, edgeKey(edge.cell, edge.side)], last: edge };
    } else {
      const p2 = snapDressingPos(target.x, target.y);
      next = { ...g, changed: true, last: { cell: target.cell!, x: p2.x, y: p2.y } };
    }
    setGesture(next);
    setFailure(null);
    refresh();
    return true;
  };

  // ---- pointer move ----
  const onPointerMove = useCallback((target: PointerTarget | null, _info: PointerInfo) => {
    const key = targetKey(target);
    if (key !== hoverKeyRef.current) {
      hoverKeyRef.current = key;
      if (failure) setFailure(null);
    }
    setHover(target);
    const g = gestureRef.current;
    if (g && (g.kind === 'paint-edge' || g.kind === 'paint-dressing') && target) paintTarget(target, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failure, paintTarget, setHover]);

  // ---- pointer down: either select+drag, or start a paint run ----
  const onPointerDown = (target: PointerTarget, _info: PointerInfo): boolean => {
    hoverKeyRef.current = targetKey(target);
    setHover(target);
    setFailure(null);
    if (hand.kind === 'edge') {
      if (!target.edge) return false;
      const before = history.beginGroup();
      setGesture({ kind: 'paint-edge', id: hand.id, before, changed: false, keys: [], last: null });
      paintTarget(target, true);
      return true;
    }
    if (hand.kind === 'dressing') {
      if (!target.insideGrid || target.cell === null) return false;
      const before = history.beginGroup();
      setGesture({ kind: 'paint-dressing', id: hand.id, before, changed: false, last: null });
      paintTarget(target, true);
      return true;
    }
    if (hand.kind !== 'empty') return false;
    // Empty hand: select the object under the pointer and arm a drag of it.
    if (target.prop !== null && game.dressing[target.prop]) {
      setSelectionState({ kind: 'dressing', index: target.prop });
      setGesture({ kind: 'move-dressing', index: target.prop });
      return true;
    }
    if (target.edge && target.edgeNear) {
      const hit = edgeAt(game, target.edge.cell, target.edge.side);
      if (hit) {
        setSelectionState({ kind: 'edge', cell: target.edge.cell, side: target.edge.side });
        setGesture({ kind: 'move-edge', from: { cell: target.edge.cell, side: target.edge.side } });
        return true;
      }
    }
    if (target.cell !== null) {
      const a = partAnchorAt(game, target.cell);
      if (a) {
        setSelectionState({ kind: 'part', idx: a.anchor });
        setGesture({ kind: 'move-part', from: a.anchor });
        return true;
      }
    }
    // A project ghost under the pointer: select it and arm a drag of it. Ghosts never
    // share a cell with a real part, so this never shadows the part check above.
    if (target.ghost !== null && game.project.items[target.ghost]) {
      setSelectionState({ kind: 'project', index: target.ghost });
      setGesture({ kind: 'move-project', index: target.ghost });
      return true;
    }
    return false;
  };

  // ---- pointer up: finish a paint group or commit a move ----
  const onPointerUp = (target: PointerTarget | null, info: PointerInfo) => {
    const g = gestureRef.current;
    if (!g) return;
    if (g.kind === 'paint-edge' || g.kind === 'paint-dressing') {
      if (g.changed) {
        history.endGroup(g.before, g.kind === 'paint-edge' ? 'Paint structure' : 'Paint decor', true);
        setFailure(null);
        if (target) pulse('settle', { x: target.lx, y: target.ly });
      } else {
        setFailure((f) => f ?? { message: g.kind === 'paint-edge' ? 'Pick a boundary to place that fitting.' : 'Point at the deck to place that prop.', target });
      }
      setGesture(null);
      return;
    }
    if (g.kind === 'move-part') {
      if (!info.moved) { setGesture(null); return; }
      if (!target || target.cell === null || !target.insideGrid) {
        const old = game.grid[g.from];
        const p = game.cellLocal(g.from);
        if (commit({ kind: 'unfitPart', idx: g.from }, `Store ${old ? MOD[old]?.name ?? 'part' : 'part'}`)) {
          setSelectionState(null);
          pulse('settle', p);
        }
        setGesture(null);
        return;
      }
      if (target.cell === g.from) { setGesture(null); return; }
      const res = commit({ kind: 'movePart', from: g.from, to: target.cell }, 'Move part', target);
      if (res) {
        setSelectionState({ kind: 'part', idx: target.cell });
        pulse('settle', { x: target.lx, y: target.ly });
      }
      setGesture(null);
      return;
    }
    if (g.kind === 'move-edge') {
      if (!info.moved) { setGesture(null); return; }
      if (!target?.edge) { setGesture(null); return; }
      if (target.edge.cell === g.from.cell && target.edge.side === g.from.side) { setGesture(null); return; }
      const res = commit({ kind: 'moveEdge', from: g.from, to: target.edge }, 'Move fitting', target);
      if (res) {
        setSelectionState({ kind: 'edge', cell: target.edge.cell, side: target.edge.side });
        pulse('settle', { x: target.lx, y: target.ly });
      }
      setGesture(null);
      return;
    }
    if (g.kind === 'move-dressing') {
      if (!info.moved) { setGesture(null); return; }
      if (!target || target.cell === null || !target.insideGrid) {
        const was = game.dressing[g.index];
        if (commit({ kind: 'removeDressing', index: g.index }, 'Remove decor', target)) {
          setSelectionState(null);
          if (was) pulse('settle', dressingOffsetPoint(game, was.cell, was.x, was.y));
        }
        setGesture(null);
        return;
      }
      const p = snapDressingPos(target.x, target.y);
      const res = commit({ kind: 'moveDressing', index: g.index, cell: target.cell, x: p.x, y: p.y }, 'Move decor', target);
      if (res) {
        setSelectionState({ kind: 'dressing', index: g.index });
        pulse('settle', { x: target.lx, y: target.ly });
      }
      setGesture(null);
      return;
    }
    if (g.kind === 'move-project') {
      if (!info.moved) { setGesture(null); return; }
      // Anything but a valid inside-grid release cancels: the ghost stays where it was.
      if (!target || target.cell === null || !target.insideGrid) { setGesture(null); return; }
      const item = game.project.items[g.index];
      if (!item || item.site === undefined || target.cell === item.site) { setGesture(null); return; }
      if (target.ghost !== null && target.ghost !== g.index) { setGesture(null); return; }
      if (commit({ kind: 'moveProjectItem', index: g.index, site: target.cell }, 'Move ghost', target)) {
        setSelectionState({ kind: 'project', index: g.index });
        pulse('settle', { x: target.lx, y: target.ly });
      }
      setGesture(null);
      return;
    }
  };

  // ---- click-only path (also the click after a non-gesture mousedown) ----
  const onClick = (target: PointerTarget | null) => {
    // A click can also dismiss the build ceremony early; its result is already applied.
    if (game.buildFx.length > 0) game.skipBuildFx();
    // Roof Closed hides the deck, so targetForClient has already cleared the target. If a
    // hand is active, say why nothing happened instead of showing the generic off-deck
    // refusal; keep the hand (and any selection) so nothing is lost.
    if (view === 'closed' && hand.kind !== 'empty') {
      setHover(target);
      fail('Open the roof to work inside.', target);
      return;
    }
    if (hand.kind === 'part') {
      const action = designActionFor(game, hand, selection, target, null);
      if (!action) { fail('Place it on the home.', target); return; }
      if (commit(action, `Place ${MOD[hand.id]?.name ?? 'part'}`, target)) {
        pulse('settle', target ? { x: target.lx, y: target.ly } : null);
        if ((game.locker[hand.id] ?? 0) <= 0) setHandState({ kind: 'empty' });
      }
      return;
    }
    if (hand.kind === 'projectPart') {
      const action = designActionFor(game, hand, selection, target, null);
      if (!action) { fail('Point at a fitting site on the deck for that ghost.', target); return; }
      if (commit(action, `Add ${MOD[hand.id]?.name ?? 'part'} to project`, target)) {
        pulse('settle', target ? { x: target.lx, y: target.ly } : null);
        // One ghost per pick: another copy goes through the catalogue details.
        setHandState({ kind: 'empty' });
      }
      return;
    }
    if (hand.kind === 'edge') {
      const action = designActionFor(game, hand, selection, target, null);
      if (!action) { fail('Point at a boundary to place that fitting.', target); return; }
      if (commit(action, `Place ${EDGE[hand.id]?.name ?? 'fitting'}`, target)) {
        pulse('settle', target ? { x: target.lx, y: target.ly } : null);
      }
      return;
    }
    if (hand.kind === 'dressing') {
      const action = designActionFor(game, hand, selection, target, null);
      if (!action) { fail('Point at the deck to place that prop.', target); return; }
      if (commit(action, `Place ${DRESSING_DEF[hand.id]?.name ?? 'decor'}`, target)) {
        pulse('settle', target ? { x: target.lx, y: target.ly } : null);
      }
      return;
    }

    // Empty hand: existing objects always win a click, so selection never swaps by accident.
    if (target) {
      if (target.prop !== null && game.dressing[target.prop]) {
        setSelectionState({ kind: 'dressing', index: target.prop }); setFailure(null); return;
      }
      if (target.edge && target.edgeNear) {
        const hit = edgeAt(game, target.edge.cell, target.edge.side);
        if (hit) { setSelectionState({ kind: 'edge', cell: target.edge.cell, side: target.edge.side }); setFailure(null); return; }
      }
      if (target.cell !== null) {
        const a = partAnchorAt(game, target.cell);
        if (a) { setSelectionState({ kind: 'part', idx: a.anchor }); setFailure(null); return; }
      }
      if (target.ghost !== null && game.project.items[target.ghost]) {
        setSelectionState({ kind: 'project', index: target.ghost }); setFailure(null); return;
      }
    }

    if (selection?.kind === 'part') {
      if (!target || target.cell === null) { setSelectionState(null); setFailure(null); return; }
      if (target.cell === selection.idx) return;
      if (commit({ kind: 'movePart', from: selection.idx, to: target.cell }, 'Move part', target)) {
        setSelectionState({ kind: 'part', idx: target.cell });
        pulse('settle', { x: target.lx, y: target.ly });
      }
      return;
    }
    if (selection?.kind === 'project') {
      if (!target || target.cell === null || !target.insideGrid) { setSelectionState(null); setFailure(null); return; }
      const item = game.project.items[selection.index];
      if (!item || item.site === undefined) { setSelectionState(null); setFailure(null); return; }
      if (target.cell === item.site) return;
      if (commit({ kind: 'moveProjectItem', index: selection.index, site: target.cell }, 'Move ghost', target)) {
        setSelectionState({ kind: 'project', index: selection.index });
        pulse('settle', { x: target.lx, y: target.ly });
      }
      return;
    }
    if (selection?.kind === 'edge') {
      if (!target?.edge) { setSelectionState(null); setFailure(null); return; }
      if (target.edge.cell === selection.cell && target.edge.side === selection.side) return;
      const hitEdge = edgeAt(game, target.edge.cell, target.edge.side);
      if (hitEdge) { setSelectionState({ kind: 'edge', cell: target.edge.cell, side: target.edge.side }); setFailure(null); return; }
      if (commit({ kind: 'moveEdge', from: { cell: selection.cell, side: selection.side }, to: target.edge }, 'Move fitting', target)) {
        setSelectionState({ kind: 'edge', cell: target.edge.cell, side: target.edge.side });
        pulse('settle', { x: target.lx, y: target.ly });
      }
      return;
    }
    if (selection?.kind === 'dressing') {
      if (!target || target.cell === null || !target.insideGrid) { setSelectionState(null); setFailure(null); return; }
      const p = snapDressingPos(target.x, target.y);
      if (commit({ kind: 'moveDressing', index: selection.index, cell: target.cell, x: p.x, y: p.y }, 'Move decor', target)) {
        setSelectionState({ kind: 'dressing', index: selection.index });
        pulse('settle', { x: target.lx, y: target.ly });
      }
      return;
    }

    if (target && target.cell !== null && target.insideGrid) {
      setSelectionState({ kind: 'site', idx: target.cell });
      setFailure(null);
    } else {
      setSelectionState(null);
      setFailure(null);
    }
  };

  // ---- inspector / catalogue / home callbacks ----
  const rotatePart = (idx: number) => {
    const anchor = anchorAt(game, idx);
    if (anchor === null) return;
    const next = ((game.gridRot[anchor] ?? 0) + 1) & 3;
    const p = game.cellLocal(anchor);
    if (commit({ kind: 'rotatePart', idx: anchor, rot: next }, 'Rotate part')) {
      setSelectionState({ kind: 'part', idx: anchor });
      pulse('settle', p);
    }
  };
  const storePart = (idx: number) => {
    const anchor = anchorAt(game, idx);
    if (anchor === null) return;
    const id = game.grid[anchor] ?? '';
    const p = game.cellLocal(anchor);
    if (commit({ kind: 'unfitPart', idx: anchor }, `Store ${MOD[id]?.name ?? 'part'}`)) {
      setSelectionState(null);
      pulse('settle', p);
    }
  };
  const salvagePart = (idx: number) => {
    const anchor = anchorAt(game, idx);
    if (anchor === null) return;
    const id = game.grid[anchor] ?? '';
    if (commit({ kind: 'salvagePart', idx: anchor }, `Salvage ${MOD[id]?.name ?? 'part'}`)) {
      setSelectionState(null);
      pulse('settle', game.cellLocal(anchor));
    }
  };
  const removeEdge = (cell: number, side: EdgeSide) => {
    const p = game.cellLocal(cell);
    const point = side === 'e' ? { x: p.x + CELL / 2, y: p.y } : side === 'w' ? { x: p.x - CELL / 2, y: p.y } : side === 's' ? { x: p.x, y: p.y + CELL / 2 } : { x: p.x, y: p.y - CELL / 2 };
    if (commit({ kind: 'removeEdge', cell, side }, 'Remove fitting')) {
      if (selection?.kind === 'edge' && selection.cell === cell && selection.side === side) setSelectionState(null);
      pulse('settle', point);
    }
  };
  const removeDressing = (index: number) => {
    const was = game.dressing[index];
    if (commit({ kind: 'removeDressing', index }, 'Remove decor')) {
      if (selection?.kind === 'dressing' && selection.index === index) setSelectionState(null);
      if (was) pulse('settle', dressingOffsetPoint(game, was.cell, was.x, was.y));
    }
  };
  const craft = (id: string) => {
    const res = history.commit({ kind: 'craftPart', id }, `Make ${MOD[id]?.name ?? 'part'}`);
    if (!res.ok) { fail(res.reason ?? 'That part cannot be crafted.', null); return false; }
    setFailure(null);
    return true;
  };
  const salvageLocker = (id: string) => {
    const res = history.commit({ kind: 'salvageLockerPart', id }, `Salvage ${MOD[id]?.name ?? 'part'}`);
    if (!res.ok) { fail(res.reason ?? 'That part cannot be salvaged.', null); return false; }
    setFailure(null);
    return true;
  };
  // ---- project ghosts + build (M3) ----
  const takeProjectPart = (id: string) => {
    if (!MOD[id]) return;
    takeHand({ kind: 'projectPart', id, rot: 0 });
  };
  const addProjectItem = (item: ProjectItem): boolean => {
    const res = history.commit({ kind: 'addProjectItem', item }, `Add ${ghostName(item)} to project`);
    if (!res.ok) { fail(res.reason ?? 'That cannot join the project.', null); return false; }
    setFailure(null);
    return true;
  };
  const moveProjectItem = (index: number, site: number, rot?: number): boolean => {
    const res = history.commit({ kind: 'moveProjectItem', index, site, rot }, 'Move ghost');
    if (!res.ok) { fail(res.reason ?? 'That ghost cannot move there.', null); return false; }
    return true;
  };
  const rotateProjectItem = (index: number, rot: number): boolean => {
    const res = history.commit({ kind: 'rotateProjectItem', index, rot }, 'Rotate ghost');
    if (!res.ok) { fail(res.reason ?? 'That ghost cannot rotate there.', null); return false; }
    return true;
  };
  const removeProjectItem = (index: number): boolean => {
    const item = game.project.items[index];
    const res = history.commit({ kind: 'removeProjectItem', index }, item ? `Remove ${ghostName(item)} from project` : 'Remove from project');
    if (!res.ok) { fail(res.reason ?? 'That cannot be removed from the project now.', null); return false; }
    setFailure(null);
    // Keep the selection honest: the removed index is gone and later items shift down.
    if (selection?.kind === 'project') {
      if (selection.index === index || selection.index >= game.project.items.length) setSelectionState(null);
      else if (selection.index > index) setSelectionState({ kind: 'project', index: selection.index - 1 });
    }
    return true;
  };
  const reorderProjectItem = (index: number, to: number): boolean => {
    const res = history.commit({ kind: 'reorderProjectItem', index, to }, 'Reorder project');
    if (!res.ok) { fail(res.reason ?? 'That project item cannot be reordered.', null); return false; }
    setFailure(null);
    return true;
  };
  const armProject = (): boolean => {
    // Build commits construction: the session undo stack goes first, always (D6).
    history.clear();
    const r = game.armProject();
    if (!r.ok) { fail(r.reason ?? 'The project cannot be built yet.', null); refresh(); return false; }
    setHandState({ kind: 'empty' });
    setSelectionState(null);
    setFailure(null);
    refresh();
    pulse('settle', null);
    return true;
  };
  const pauseProject = (): boolean => {
    const ok = game.pauseProject();
    if (!ok) fail('Nothing is being built right now.', null);
    refresh();
    return ok;
  };
  const resumeProject = (): boolean => {
    const ok = game.resumeProject();
    if (!ok) fail('The project is not paused.', null);
    refresh();
    return ok;
  };
  const cancelProject = (): boolean => {
    history.clear();
    const ok = game.cancelProject();
    setHandState({ kind: 'empty' });
    setSelectionState(null);
    setFailure(null);
    refresh();
    return ok;
  };
  const buyProjectMissing = (index: number): { ok: boolean; reason?: string } => {
    const before = game.project.items.length;
    let result: { ok: boolean; reason?: string } = { ok: false, reason: 'That part cannot be bought here.' };
    // The wrapper only guards against a thrown primitive (restoring the before-state); a
    // successful buy is completed construction, so its history entry is cleared below.
    history.commitMutation(() => {
      result = game.buyMissingHere(index);
      if (!result.ok) game.lastPlaceError = result.reason ?? 'Buy refused.';
      return result.ok;
    }, 'Buy missing here');
    refresh();
    if (result.ok) {
      // D7: undo covers design, not completed construction. A successful buy commits a
      // deck expansion, a frame/locomotion or a fitted module through the real primitive.
      // Clear the session stack so undo/Ctrl+Z cannot shrink the built home, un-fit the
      // bought part, refund the coins and hold, or leave the town's reputation, wealth,
      // trades and price saturation behind (a half-undo that also pumps town prosperity).
      history.clear();
      setFailure(null);
      // The fit satisfied its ghost; keep the selection honest when items shifted.
      const removed = before - game.project.items.length;
      if (removed > 0 && selection?.kind === 'project') {
        if (selection.index === index || selection.index >= game.project.items.length) setSelectionState(null);
        else if (selection.index > index) setSelectionState({ kind: 'project', index: selection.index - removed });
      }
    } else {
      fail(result.reason ?? game.lastPlaceError ?? 'Buy refused.', null);
    }
    return result;
  };
  const toggleRun = () => {
    if (run) { setRun(null); return; }
    setRun(diagnoseDesign(game));
  };
  const fitWorkOrder = (order: WorkOrder): { ok: boolean; reason?: string } => {
    let result: { ok: boolean; reason?: string } = { ok: false, reason: 'Fit refused.' };
    history.commitMutation(() => {
      const r = game.fitWorkOrder(order);
      result = r;
      if (!r.ok) game.lastPlaceError = r.reason ?? 'Fit refused.';
      return r.ok;
    }, `Fit ${MOD[order.part]?.name ?? 'part'}`);
    if (result.ok) {
      // A fitted work order is completed construction too (D7): clear the session stack so
      // undo cannot un-fit the bought part and refund the purchase while the town keeps the
      // sale, its reputation and its price saturation.
      history.clear();
      setHandState({ kind: 'empty' });
      setSelectionState(null);
      setFailure(null);
      pulse('settle', game.cellLocal(order.site));
    } else {
      fail(result.reason ?? game.lastPlaceError ?? 'Fit refused.', null);
    }
    return result;
  };
  const expandPart = (dir: 'w' | 'h') => {
    const res = history.commit({ kind: 'expand', dir }, dir === 'w' ? 'Lengthen home' : 'Widen home');
    if (!res.ok) { fail(res.reason ?? 'The home cannot grow that way right now.', null); return false; }
    setFailure(null);
    pulse('settle', null);
    return true;
  };
  const expandAlcove = () => {
    const res = history.commit({ kind: 'expandAlcove' }, 'Build rear alcove');
    if (!res.ok) { fail(res.reason ?? 'The alcove cannot be built right now.', null); return false; }
    setFailure(null);
    pulse('settle', null);
    return true;
  };
  const buildFrame = (id: string) => {
    const res = history.commit({ kind: 'buildFrame', id }, `Frame ${FRAME[id]?.name ?? id}`);
    if (!res.ok) { fail(res.reason ?? 'That frame cannot be built right now.', null); return false; }
    setFailure(null);
    return true;
  };
  const buildLoco = (id: string) => {
    const res = history.commit({ kind: 'buildLoco', id }, `Fit ${LOCO[id]?.name ?? id}`);
    if (!res.ok) { fail(res.reason ?? 'That locomotion cannot be fitted right now.', null); return false; }
    setFailure(null);
    return true;
  };

  const undo = () => {
    if (gestureRef.current) cancelGesture(true);
    history.undo();
    setHandState({ kind: 'empty' }); setSelectionState(null); setFailure(null);
    pulse('undo', null);
  };
  const redo = () => {
    if (gestureRef.current) cancelGesture(true);
    history.redo();
    setHandState({ kind: 'empty' }); setSelectionState(null); setFailure(null);
    pulse('undo', null);
  };

  const removeSelected = () => {
    if (selection?.kind === 'part') storePart(selection.idx);
    else if (selection?.kind === 'edge') removeEdge(selection.cell, selection.side);
    else if (selection?.kind === 'dressing') removeDressing(selection.index);
    else if (selection?.kind === 'project') removeProjectItem(selection.index);
  };

  // ---- keyboard: capture-phase so Esc cancels before the global modal-close hotkey ----
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (k === 'escape') {
        // The build ceremony is transient: skip it first (its result is already applied),
        // then the usual cancel grammar.
        const skippedFx = game.skipBuildFx();
        if (skippedFx || gestureRef.current || hand.kind !== 'empty' || selection) {
          e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
          cancelAll(true);
        }
        return; // otherwise the global hotkey closes the Workshop
      }
      if (mod && k === 'z') {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        if (e.shiftKey) redo(); else undo();
        return;
      }
      if (mod && k === 'y') {
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        redo();
        return;
      }
      if (k === 'r') {
        if (hand.kind === 'part' || hand.kind === 'projectPart') {
          e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
          setHandState({ ...hand, rot: (hand.rot + 1) & 3 });
          setFailure(null);
        } else if (selection?.kind === 'part') {
          e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
          rotatePart(selection.idx);
        } else if (selection?.kind === 'project') {
          const item = game.project.items[selection.index];
          if (item?.kind === 'module' && item.site !== undefined) {
            e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
            rotateProjectItem(selection.index, ((item.rot ?? 0) + 1) & 3);
          }
        }
        return;
      }
      if (k === 'delete' || k === 'backspace') {
        if (selection) {
          e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
          removeSelected();
        }
        return;
      }
    };
    window.addEventListener('keydown', down, true);
    return () => window.removeEventListener('keydown', down, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hand, selection, history, cancelAll]);

  // Keep the selection honest when the design changes underneath it (undo, town fit, etc.).
  useEffect(() => {
    if (!selection) return;
    if (selection.kind === 'part' && partAnchorAt(game, selection.idx) === null) setSelectionState(null);
    else if (selection.kind === 'edge' && !edgeAt(game, selection.cell, selection.side)) setSelectionState(null);
    else if (selection.kind === 'dressing' && !game.dressing[selection.index]) setSelectionState(null);
    else if (selection.kind === 'site' && !activeCell(game, selection.idx)) setSelectionState(null);
    else if (selection.kind === 'project' && !game.project.items[selection.index]) setSelectionState(null);
  }, [game, selection, refresh, rev]);

  // A completed crew build clears the undo stack (Build and Cancel do the same), so undo
  // can never roll back construction that already happened. Runs every render; the App
  // tick re-renders the Workshop as the simulation advances.
  const buildSerialRef = useRef(game.buildSerial);
  useEffect(() => {
    if (game.buildSerial === buildSerialRef.current) return;
    buildSerialRef.current = game.buildSerial;
    history.clear();
    if (selection?.kind === 'project' && !game.project.items[selection.index]) setSelectionState(null);
    refresh();
  });

  // The old driver-blocked warning still surfaces as a soft refusal.
  const navWarnRef = useRef(game.navWarnSeq);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (game.navWarnSeq === navWarnRef.current) return;
      navWarnRef.current = game.navWarnSeq;
      if (game.lastPlaceError) {
        setFailure({ message: game.lastPlaceError, target: null });
        setFx({ kind: 'refuse', at: performance.now(), lx: null, ly: null });
        refresh();
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [game, refresh]);

  // Command-palette part lookup: owned parts land in hand; otherwise remount the catalogue
  // with a search for that design.
  useEffect(() => {
    if (!preselectPart || preselectRef.current === preselectPart) return;
    preselectRef.current = preselectPart;
    if ((game.locker[preselectPart] ?? 0) > 0 && MOD[preselectPart]) {
      setHandState({ kind: 'part', id: preselectPart, rot: 0 });
      setSelectionState(null);
      return;
    }
    game.uiPrefs.workshop = { ...(game.uiPrefs.workshop ?? {}), view: 'buildable', cat: 'all', query: MOD[preselectPart]?.name ?? preselectPart };
    setCatalogueKey((n) => n + 1);
    refresh();
  }, [preselectPart, game, refresh]);

  // ---- controller for the right-hand panels ----
  const controller: WorkshopController = {
    game,
    state,
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    failure: failure?.message ?? null,
    refresh,
    takePart, takeProjectPart, takeEdge, takeDressing, cancelHand,
    selectHome, selectPart, selectSite, clearSelection,
    craft, salvageLocker, fitWorkOrder,
    addProjectItem, moveProjectItem, rotateProjectItem, removeProjectItem, reorderProjectItem,
    armProject, pauseProject, resumeProject, cancelProject, buyProjectMissing,
    rotatePart, storePart, salvagePart, removeEdge, removeDressing,
    expand: expandPart, expandAlcove, buildFrame, buildLoco,
    undo, redo,
  };

  // ---- status + receipt ----
  const spd = (s: Stats) => nominalSpeed(s, game.loco) / TILE;
  const nst = preview?.ok ? preview.stats : undefined;
  const deltas = preview?.ok ? statDelta(game.st, preview.stats, game.loco) : null;
  const hasCost = !!preview?.ok && Object.keys(preview.cost).length > 0;
  const hasRefund = !!preview?.ok && Object.keys(preview.refund).length > 0;
  const hasLocker = !!preview?.ok && Object.keys(preview.lockerDelta).length > 0;
  const deltaChanged = !!deltas && (
    Math.abs(deltas.speed) > 0.005 || Math.abs(deltas.comfort) > 0.001 || Math.abs(deltas.cargo) > 0.001
    || Math.abs(deltas.power) > 0.001 || Math.abs(deltas.weight) > 0.001
  );
  const receiptVisible = !!preview?.ok && (deltaChanged || hasCost || hasRefund || hasLocker);

  const frameName = FRAME[game.frame]?.name ?? game.frame;
  const locoName = LOCO[game.loco]?.name ?? game.loco;
  const homeName = `The ${meta.family}s' home`;
  const handName = hand.kind === 'part' || hand.kind === 'projectPart' ? MOD[hand.id]?.name : hand.kind === 'edge' ? EDGE[hand.id]?.name : hand.kind === 'dressing' ? DRESSING_DEF[hand.id]?.name : '';
  const selProjectItem = selection?.kind === 'project' ? game.project.items[selection.index] : undefined;
  const selName = selection?.kind === 'part' && game.grid[selection.idx] ? MOD[game.grid[selection.idx]!]?.name : selection?.kind === 'edge' ? EDGE[game.edgeLayer.find((e) => e.cell === selection.cell && e.side === selection.side)?.id ?? '']?.name : selection?.kind === 'dressing' ? DRESSING_DEF[game.dressing[selection.index]?.id ?? '']?.name : selProjectItem ? ghostName(selProjectItem) : '';
  const statusText = failure?.message
    ?? (preview && !preview.ok ? preview.reason : null)
    ?? (hand.kind !== 'empty'
      ? hand.kind === 'projectPart' ? `Adding ${handName ?? 'blueprint'} to the project` : `Placing ${handName ?? 'item'}`
      : selection?.kind === 'part' ? `Selected ${selName ?? 'part'}`
        : selection?.kind === 'edge' ? `Selected ${selName ?? 'fitting'}`
          : selection?.kind === 'dressing' ? `Selected ${selName ?? 'decor'}`
            : selection?.kind === 'project' ? `Selected ${selName ?? 'ghost'} — in the project`
              : selection?.kind === 'site' ? `Fitting at ${game.siteName(selection.idx)}`
                : selection?.kind === 'home' ? 'Home' : '');
  const statusBad = !!(failure || (preview && !preview.ok));

  const selAttr = selection?.kind === 'part' ? selection.idx
    : selection?.kind === 'site' ? selection.idx
      : selection?.kind === 'dressing' ? selection.index
        : selection?.kind === 'project' ? selection.index
          : selection?.kind === 'edge' ? selection.cell : '';
  const handId = hand.kind === 'empty' ? '' : hand.id;
  const handRot = hand.kind === 'part' || hand.kind === 'projectPart' ? hand.rot : 0;
  const netMedia = overlay === 'none' ? 'off' : overlay;

  return (
    <div
      className="surface-paper fixed inset-0 z-40 flex flex-col overflow-hidden text-[color:var(--fg)]"
      data-surface="paper" data-workshop-root
      data-hand={hand.kind} data-hand-id={handId} data-hand-rot={handRot}
      data-selection={selection?.kind ?? 'none'} data-selection-idx={selAttr}
      data-overlay={overlay} data-roof-view={view}
      data-project-armed={game.project.armed ? 'true' : 'false'}
      data-project-paused={game.project.paused ? 'true' : 'false'}
      data-project-items={game.project.items.length}
      data-run-open={run ? 'true' : 'false'}
      data-can-undo={history.canUndo} data-can-redo={history.canRedo}
      data-history-depth={history.depth} data-history-index={history.index}
      data-failure={siteReason ?? ''}
      onContextMenu={(e) => { e.preventDefault(); cancelAll(true); }}
    >
      {/* top bar */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--line)] bg-[color:var(--bg-2)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <IconButton label="Back to the road" data-workshop-close onClick={onClose} className="border border-[color:var(--line)] bg-[var(--card)]">
            <Icon name="back" size={18} />
          </IconButton>
          <div className="min-w-0">
            <h2 className="flex items-baseline gap-2 text-[length:var(--type-lg)] font-black leading-none text-[color:var(--fg)]">
              Workshop
              <span className="hidden truncate text-[length:var(--type-xs)] font-semibold text-[color:var(--fg-muted)] sm:inline">· {homeName}</span>
            </h2>
            <button type="button" data-home onClick={selectHome} title="Open the home inspector: frame, wheels and growth"
              className="mt-1 block max-w-full truncate rounded-[var(--radius-sm)] text-left text-[length:var(--type-xs)] text-[color:var(--fg-muted)] hover:text-[color:var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]">
              {frameName} · {locoName} · {game.gridW}×{game.gridH} tiles · Home
            </button>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <IconButton label={history.undoLabel ? `Undo ${history.undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'} data-undo disabled={!history.canUndo} onClick={undo}
            className="border border-[color:var(--line)] bg-[var(--card)] disabled:opacity-35">
            <Icon name="undo" size={17} />
          </IconButton>
          <IconButton label={history.redoLabel ? `Redo ${history.redoLabel} (Shift+Ctrl+Z)` : 'Redo (Shift+Ctrl+Z)'} data-redo disabled={!history.canRedo} onClick={redo}
            className="border border-[color:var(--line)] bg-[var(--card)] disabled:opacity-35">
            <Icon name="redo" size={17} />
          </IconButton>
          <Button size="sm" variant={run ? 'secondary' : 'ghost'} active={!!run} data-run
            onClick={toggleRun} title="Dry-run the design, ghosts included — nothing is spent or saved">
            <Icon name="play" size={14} /> Run
          </Button>
          <Button variant="primary" data-workshop-close onClick={onClose} title="Close the Workshop (Esc when nothing is in hand)">
            <Icon name="check" size={16} /> Done
          </Button>
        </div>
      </header>

      {/* stage + right panel */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px]">
        <main className="flex min-h-0 min-w-0 flex-col">
          <div className="relative flex min-h-0 flex-1">
            <Workbench
              game={game}
              state={state}
              hover={hover}
              preview={preview}
              siteReason={siteReason}
              failure={failure}
              fx={fx}
              gestureKind={gestureKindOf(gesture)}
              onPointerMove={onPointerMove}
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
              onClick={onClick}
              onContextMenu={() => cancelAll(true)}
              onRoof={(v) => { game.roofMode = modeOfView(v); refresh(); }}
              onOverlay={setOverlay}
            />
          </div>

          {/* bottom strip: four persistent stats, receipt delta strip, on-demand details, status */}
          <div className="shrink-0 border-t border-[color:var(--line)] bg-[color:var(--bg-2)] px-3 py-2">
            <div className="flex items-center gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5 sm:grid-cols-4" data-stat-strip>
                <div data-stat="speed" className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1">
                  <StatBar compact label="Speed" value={spd(game.st)} next={nst ? spd(nst) : undefined} max={4} format={(n) => `${n.toFixed(2)}t/s`} />
                </div>
                <div data-stat="comfort" className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1">
                  <StatBar compact label="Comfort" value={game.st.comfort} next={nst?.comfort} max={40} format={(n) => n.toFixed(1)} />
                </div>
                <div data-stat="cargo" className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1">
                  <StatBar compact label="Cargo" value={game.st.cargoCap} next={nst?.cargoCap} max={800} />
                </div>
                <div data-stat="power" className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1">
                  <StatBar compact label="Power" value={game.st.powerMax} next={nst?.powerMax} max={80} />
                </div>
              </div>
              <Button size="sm" variant="ghost" data-stat-details active={detailsOpen} aria-expanded={detailsOpen} onClick={() => setDetailsOpen((v) => !v)} title="Show the full spec sheet">
                <Icon name="details" size={14} /> Details
              </Button>
            </div>
            {receiptVisible && deltas && (
              <div data-receipt className="m2-receipt-in mt-1.5 flex flex-wrap items-center gap-1.5 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1 text-[length:var(--type-xs)]">
                <span className="inline-flex items-center gap-1 pr-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[color:var(--fg-muted)]"><Icon name="sparkle" size={11} /> On release</span>
                {Math.abs(deltas.speed) > 0.005 && <ReceiptStat id="speed" icon="speed" label="Speed" value={`${fmtSigned(deltas.speed, 2)}t/s`} good={deltas.speed > 0} />}
                {Math.abs(deltas.comfort) > 0.001 && <ReceiptStat id="comfort" icon="comfort" label="Comfort" value={fmtSigned(deltas.comfort, 1)} good={deltas.comfort > 0} />}
                {Math.abs(deltas.weight) > 0.001 && <ReceiptStat id="weight" icon="weight" label="Weight" value={fmtSigned(deltas.weight, 1)} good={deltas.weight < 0} />}
                {Math.abs(deltas.power) > 0.001 && <ReceiptStat id="power" icon="power" label="Power" value={fmtSigned(deltas.power, 0)} good={deltas.power > 0} />}
                {Math.abs(deltas.cargo) > 0.001 && <ReceiptStat id="cargo" icon="cargo" label="Cargo" value={fmtSigned(deltas.cargo, 0)} good={deltas.cargo > 0} />}
                {hasCost && <span className="inline-flex items-center gap-1"><span className="text-[10px] font-bold text-[color:var(--fg-muted)]">Cost</span><CostChip cost={preview!.cost} game={game} /></span>}
                {hasRefund && <span className="inline-flex items-center gap-1"><span className="text-[10px] font-bold text-[color:var(--fg-muted)]">Returns</span><CostChip cost={preview!.refund} game={game} /></span>}
                {hasLocker && Object.entries(preview!.lockerDelta).map(([id, n]) => (
                  <span key={id} data-receipt-stat="locker" className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--line)] px-1.5 py-0.5 text-[10px] font-bold text-[color:var(--fg)]">
                    <Icon name="crates" size={11} title={`Locker: ${MOD[id]?.name ?? id} ${n > 0 ? `+${n}` : `−${Math.abs(n)}`}`} /> {MOD[id]?.name ?? id} {n > 0 ? `+${n}` : `−${Math.abs(n)}`}
                  </span>
                ))}
              </div>
            )}
            {detailsOpen && (
              <div className="mt-2 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] p-3">
                <SpecSheet game={game} nst={nst} />
              </div>
            )}
            <div className="mt-1 flex min-h-[18px] items-center gap-1.5 text-[length:var(--type-xs)]" data-status-line>
              {statusText ? (
                statusBad
                  ? <><Icon name="warn" size={12} className="shrink-0 text-[color:var(--bad)]" /><span className="text-[color:var(--bad)]">{statusText}</span></>
                  : <span className="text-[color:var(--fg-muted)]">{statusText}</span>
              ) : null}
            </div>
          </div>
        </main>

        {/* right panel: run diagnostic, project, contextual inspector/home/catalogue, overlay summary */}
        <aside className="relative flex min-h-0 flex-col border-t border-[color:var(--line)] bg-[color:var(--bg-2)] lg:border-l lg:border-t-0">
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
            {run && (
              <RunPanel
                game={game}
                report={run}
                onClose={() => setRun(null)}
                onShow={(m) => setOverlay(m)}
              />
            )}
            <ProjectCard
              game={game}
              variant="workshop"
              actions={{
                arm: armProject, pause: pauseProject, resume: resumeProject, cancel: cancelProject,
                removeItem: removeProjectItem, reorderItem: reorderProjectItem,
                buyMissing: buyProjectMissing, openSupplies: undefined,
              }}
            />
            {showInspector && <Inspector controller={controller} />}
            {showHome && <HomeInspector controller={controller} />}
            {showNetwork && (
              <NetworkPanel game={game} media={netMedia} preview={preview ? { st: preview.stats } : null} />
            )}
            {showCatalogue && <Catalogue key={catalogueKey} controller={controller} onHover={setCatalogueHover} />}
          </div>
          {showCatalogue && <HoverSlip game={game} hover={catalogueHover} />}
        </aside>
      </div>
    </div>
  );
}

function ReceiptStat({ id, icon, label, value, good }: { id: string; icon: IconName; label: string; value: string; good: boolean }) {
  const tip = `${label} on release: ${value}`;
  return (
    <span data-receipt-stat={id} title={tip} className={`inline-flex items-center gap-1 rounded-[var(--radius-pill)] border px-1.5 py-0.5 text-[10px] font-bold ${good ? 'border-[color:color-mix(in_srgb,var(--good)_45%,transparent)] text-[color:var(--good)]' : 'border-[color:color-mix(in_srgb,var(--bad)_45%,transparent)] text-[color:var(--bad)]'}`}>
      <Icon name={icon} size={11} title={tip} /> {label} {value}
    </span>
  );
}

export const Workshop = memo(WorkshopComponent);
