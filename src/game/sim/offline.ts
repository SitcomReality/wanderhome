// Offline / away progress. Every credit goes through applyOfflineProgress(), which can never
// double-apply: it only credits wall-clock time after g.offlineClock (the last moment already
// credited) and then moves that clock forward.
import type { Game } from '../engine';
import { RES_LIST, Res } from '../../content/index';
import { DAY } from '../core/constants';
import { noteAway, offlineCapSec, offlineMult } from '../family/bonuses';
import { collectionRoom } from './vehicle/plan';
import { projectLabel, updateProject } from './vehicle/project';
import { componentBufferTotals, fillComponent, sanitizeBuffers } from './vehicle/network';

export interface OfflineReport { id: number; seconds: number; gains: Partial<Record<Res | 'coins', number>>; events: string[] }

/** Minimum time away (seconds) before anything is credited or reported. */
export const OFFLINE_MIN_SECONDS = 30;
let reportSeq = 0;

/**
 * Credit time away from `fromMs` (wall clock) until now.
 * @param advanceWorld also move the in-game clock forward (used when loading a save).
 * @returns the report that was created or extended, or null if nothing was credited.
 */
export function applyOfflineProgress(g: Game, fromMs: number, opts: { advanceWorld?: boolean; minSeconds?: number } = {}): OfflineReport | null {
  const now = Date.now();
  const start = Math.max(Number.isFinite(fromMs) ? fromMs : now, g.offlineClock);
  const raw = (now - start) / 1000;
  g.offlineClock = Math.max(g.offlineClock, now); // claim this span immediately, so a second call credits nothing
  if (!(raw >= (opts.minSeconds ?? OFFLINE_MIN_SECONDS))) return null;
  const secs = Math.min(offlineCapSec(), raw);
  g.computeStats();
  const mult = offlineMult(g);
  const gains: Partial<Record<Res | 'coins', number>> = {};
  for (const k of ['coins', ...RES_LIST] as (Res | 'coins')[]) {
    const rate = g.rates[k];
    if (!Number.isFinite(rate) || rate <= 0) continue;
    let n = Math.floor(rate * secs * mult);
    if (k !== 'coins') {
      n = Math.min(n, Math.floor(g.cargoFree()));
      const room = collectionRoom(g, k);
      n = Math.min(n, Number.isFinite(room) ? Math.floor(room) : n);
    }
    if (n > 0) { gains[k] = n; if (k === 'coins') g.coins += n; else g.res[k] += n; }
  }
  // Buffered network media (fuel/heat) are credited from their sampled rate into existing
  // storage, capped by free capacity. This is still sampled-rate credit, not a second
  // network simulation: away time cannot produce more than the playing rate or the tanks hold.
  const layout = g.layoutCache;
  const topo = g.st.network;
  if (layout && topo) {
    sanitizeBuffers(layout, g.mediaBuffers);
    for (const [key, media] of [['__buffer_fuel', 'fuel'], ['__buffer_heat', 'heat']] as const) {
      const rate = g.rates[key];
      if (!Number.isFinite(rate) || rate <= 0) continue;
      let left = Math.floor(rate * secs * mult);
      if (left <= 0) continue;
      for (const comp of topo.components[media]) {
        if (left <= 0) break;
        const totals = componentBufferTotals(media, comp, layout, g.mediaBuffers);
        const room = Math.floor(totals.capacity - totals.stored);
        if (room <= 0) continue;
        const add = Math.min(room, left);
        fillComponent(media, comp, layout, g.mediaBuffers, add);
        left -= add;
      }
    }
  }
  // An armed project finishes through the one build path, exactly like a normal tick:
  // every affordable item builds in order, and each one becomes a report event.
  const project = updateProject(g);
  const builtEvents = project.built.map((item) => `🔨 The crew built ${projectLabel(g, item)}.`);
  // Offline gains must not count as "income" for the rate estimator (that would compound next time).
  g.rateSnap = g.snapshotTotals();
  g.rateT = 0;
  noteAway(g, secs);
  if (opts.advanceWorld) g.time += Math.min(secs, DAY);
  // extend an unseen report instead of stacking a second one
  const r = g.offlineReport;
  if (r && !g.offlineSeen) {
    r.seconds += secs;
    for (const k in gains) r.gains[k] = (r.gains[k] ?? 0) + (gains[k] ?? 0);
    r.events.push(...builtEvents);
    return r;
  }
  g.offlineReport = { id: ++reportSeq, seconds: secs, gains, events: builtEvents };
  g.offlineSeen = false;
  return g.offlineReport;
}
