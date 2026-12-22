// Pure Workshop interaction vocabulary: what the current hand, selection, hover target and
// drag gesture mean, and which DesignAction (if any) they would take. No React state or DOM;
// the shell calls this for both the live preview and every click/gesture handler.
import type { EdgeSide } from '../../../content/types';
import type { Game } from '../../../game/engine';
import { anchorAt, edgeAt, type DesignAction, type DesignSnapshot } from '../../../game/sim/vehicle/design';
import { snapDressingPos } from '../../../game/sim/vehicle/dressing';
import type {
  GestureKind, Hand, PointerTarget, RoofView, Selection,
} from '../types';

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
export type Gesture = PaintEdgeGesture | PaintDressingGesture | MovePartGesture | MoveEdgeGesture | MoveDressingGesture | MoveProjectGesture;

export const edgeKey = (cell: number, side: EdgeSide) => `${cell}|${side}`;

export const targetKey = (t: PointerTarget | null): string =>
  t ? `${t.cell ?? 'out'}|${Math.round(t.x * 100)}|${Math.round(t.y * 100)}|${t.edge ? `${t.edge.cell}:${t.edge.side}` : '-'}|${t.prop ?? '-'}|${t.ghost ?? '-'}` : 'none';

/**
 * The action the current hand/selection/hover/gesture would take, if any. Shared by the
 * live preview and by every click/gesture handler so the target answers before the click.
 */
export function designActionFor(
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

export const gestureKindOf = (g: Gesture | null): GestureKind | null => {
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

export const sameTarget = (a: PointerTarget | null, b: PointerTarget | null) => targetKey(a) === targetKey(b);

export const roofViewOf = (mode: Game['roofMode']): RoofView =>
  mode === 'closed' ? 'closed' : mode === 'cutaway' ? 'open' : 'auto';

export const modeOfView = (view: RoofView): Game['roofMode'] =>
  view === 'open' ? 'cutaway' : view;
