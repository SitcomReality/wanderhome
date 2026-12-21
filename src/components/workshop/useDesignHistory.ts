// Session-only design history for the Workshop (M2 "One hand"). Every committed step
// stores a full design snapshot (see design.ts) before and after; undo/redo restore
// those snapshots and recompute stats/layout. The stack lives only for the open
// Workshop session — it is never saved. Project ghost items ARE part of the snapshots
// (ghost edits are undoable before Build), while the project's armed/paused state is
// preserved on restore: Build and any completed crew build clear the whole stack, so
// undo/redo can never roll back construction that already happened.
import { useCallback, useRef, useState } from 'react';
import type { Game } from '../../game/engine';
import {
  applyDesignAction, captureDesign, restoreDesign,
  type DesignAction, type DesignSnapshot,
} from '../../game/sim/vehicle/design';

export interface DesignHistoryEntry {
  before: DesignSnapshot;
  after: DesignSnapshot;
  label: string;
}

/** Upper bound on remembered steps; snapshots are small and purely in-memory. */
const HISTORY_CAP = 100;

interface Stack { past: DesignHistoryEntry[]; future: DesignHistoryEntry[] }

const sameDesign = (a: DesignSnapshot, b: DesignSnapshot): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

export interface DesignHistory {
  canUndo: boolean;
  canRedo: boolean;
  /** Total recorded entries (past + redo) and the current cursor (past length). */
  depth: number;
  index: number;
  /** What undo would restore (top entry label), or null. */
  undoLabel: string | null;
  /** What redo would re-apply (top redo entry label), or null. */
  redoLabel: string | null;
  /** Apply one or more actions as a single undoable step. A refusal restores the
   *  before-state, keeps the refusal reason and pushes nothing. Refreshes on both
   *  outcomes, so panels follow the (restored or new) state. */
  commit(actions: DesignAction | DesignAction[], label?: string): { ok: boolean; reason: string | null };
  /** Capture the before-snapshot for a direct-mutation run (drag-paint, gestures). */
  beginGroup(): DesignSnapshot;
  /** Close a run: one undo entry when `changed` and something actually differs. */
  endGroup(before: DesignSnapshot, label: string, changed: boolean): void;
  /** Abandon a run: restore the captured state, push nothing. */
  cancelGroup(before: DesignSnapshot): void;
  /** Commit an arbitrary mutation (e.g. a town work-order fit or a "buy missing here")
   *  as one entry when it changed the design; a refusal result simply changes nothing
   *  and pushes nothing. Construction purchases (buy-missing builds and work-order fits)
   *  call `clear()` right after success, so their entry never survives as an undo step —
   *  the wrapper here is their restore-on-throw guard. */
  commitMutation<T>(fn: () => T, label: string): { ok: true; value: T };
  /** Drop the whole history (Build, Cancel, and any completed crew build): past and
   *  future are reset so undo can never roll back committed construction. */
  clear(): void;
  undo(): void;
  redo(): void;
}

export function useDesignHistory(game: Game, refresh: () => void): DesignHistory {
  const stackRef = useRef<Stack>({ past: [], future: [] });
  const [stack, setStack] = useState<Stack>({ past: [], future: [] });
  const setStacks = useCallback((next: Stack) => {
    stackRef.current = next;
    setStack(next);
  }, []);

  const push = useCallback((before: DesignSnapshot, label: string) => {
    const cur = stackRef.current;
    const after = captureDesign(game);
    if (sameDesign(before, after)) return; // a no-op step never pollutes history
    const past = [...cur.past, { before, after, label }];
    if (past.length > HISTORY_CAP) past.splice(0, past.length - HISTORY_CAP);
    setStacks({ past, future: [] });
  }, [game, setStacks]);

  const commit = useCallback((actions: DesignAction | DesignAction[], label?: string) => {
    const list = Array.isArray(actions) ? actions : [actions];
    if (!list.length) return { ok: true, reason: null };
    const before = captureDesign(game);
    for (const action of list) {
      const r = applyDesignAction(game, action);
      if (!r.ok) {
        restoreDesign(game, before);
        refresh();
        return { ok: false, reason: r.reason };
      }
    }
    push(before, label ?? 'Edit');
    refresh();
    return { ok: true, reason: null };
  }, [game, push, refresh]);

  const beginGroup = useCallback((): DesignSnapshot => captureDesign(game), [game]);

  const endGroup = useCallback((before: DesignSnapshot, label: string, changed: boolean) => {
    if (!changed) return;
    push(before, label);
    refresh();
  }, [push, refresh]);

  const cancelGroup = useCallback((before: DesignSnapshot) => {
    restoreDesign(game, before);
    refresh();
  }, [game, refresh]);

  const commitMutation = useCallback(<T,>(fn: () => T, label: string): { ok: true; value: T } => {
    const before = captureDesign(game);
    let value: T;
    try {
      value = fn();
    } catch (err) {
      restoreDesign(game, before);
      refresh();
      throw err;
    }
    push(before, label);
    refresh();
    return { ok: true, value };
  }, [game, push, refresh]);

  const clear = useCallback(() => {
    setStacks({ past: [], future: [] });
  }, [setStacks]);

  const undo = useCallback(() => {
    const cur = stackRef.current;
    const entry = cur.past[cur.past.length - 1];
    if (!entry) return;
    restoreDesign(game, entry.before);
    setStacks({ past: cur.past.slice(0, -1), future: [...cur.future, entry] });
    refresh();
  }, [game, refresh, setStacks]);

  const redo = useCallback(() => {
    const cur = stackRef.current;
    const entry = cur.future[cur.future.length - 1];
    if (!entry) return;
    restoreDesign(game, entry.after);
    setStacks({ past: [...cur.past, entry], future: cur.future.slice(0, -1) });
    refresh();
  }, [game, refresh, setStacks]);

  return {
    canUndo: stack.past.length > 0,
    canRedo: stack.future.length > 0,
    depth: stack.past.length + stack.future.length,
    index: stack.past.length,
    undoLabel: stack.past.length ? stack.past[stack.past.length - 1].label : null,
    redoLabel: stack.future.length ? stack.future[stack.future.length - 1].label : null,
    commit, beginGroup, endGroup, cancelGroup, commitMutation, clear, undo, redo,
  };
}
