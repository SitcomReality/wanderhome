// Work orders: fit a known part at a chosen site, buying any missing materials
// from the town in one atomic transaction. See docs/next-update.md Workstream 1.
// A work order is quoted in a town and is not saved on its own; a goal with a
// `site` (see plan.ts) is the persisted form of "gather the rest at this site".
import type { Game } from '../../engine';
import type { WorkOrder } from '../../core/types';
import { GRID_MAX_H, GRID_MAX_W, MOD, RES_LIST } from '../../../content/index';
import type { Town } from '../../world/world';
import { buyPrice } from '../towns';
import { sfx } from '../../sfx';
import { completeGoal } from './plan';

/** Is this grid index an active, empty fitting site? */
export function validSite(g: Game, idx: number): boolean {
  if (idx < 0 || idx >= GRID_MAX_W * GRID_MAX_H) return false;
  const gx = idx % GRID_MAX_W, gy = Math.floor(idx / GRID_MAX_W);
  return gx < g.gridW && gy < g.gridH && !g.grid[idx];
}

/** A human name for a fitting site, e.g. "front-left rail" or "rear bay". */
export function siteName(g: Game, idx: number): string {
  const gx = idx % GRID_MAX_W, gy = Math.floor(idx / GRID_MAX_W);
  const parts: string[] = [];
  if (gx === 0) parts.push('rear');
  else if (gx === g.gridW - 1) parts.push('front');
  if (gy === 0) parts.push('left');
  else if (gy === g.gridH - 1) parts.push('right');
  const edge = parts.join('-') || 'centre';
  return gx === 0 || gx === g.gridW - 1 || gy === 0 || gy === g.gridH - 1
    ? `${edge} rail`
    : `${edge} bay`;
}

/** Quote fitting `part` at `site` in `town`: what's missing, what to buy here, total price. */
export function workOrderFor(g: Game, town: Town, part: string, site: number): WorkOrder | null {
  const d = MOD[part];
  if (!d || !g.known.includes(part) || !validSite(g, site)) return null;
  const missing: Partial<Record<string, number>> = {};
  const buyHere: Partial<Record<string, number>> = {};
  let price = d.cost.coins ?? 0;
  for (const r of RES_LIST) {
    const need = Math.ceil(d.cost[r] ?? 0);
    if (need <= 0) continue;
    const have = Math.floor(g.res[r]);
    const short = Math.max(0, need - have);
    if (short > 0) { missing[r] = short; buyHere[r] = short; price += Math.ceil(short * buyPrice(g, town, r)); }
  }
  return { part, site, missing, buyHere, price };
}

/** Active work order for the current plan goal, if it is a module with a site. */
export function orderForGoal(g: Game, town: Town): WorkOrder | null {
  const goal = g.goal;
  if (!goal || goal.kind !== 'module' || typeof goal.site !== 'number') return null;
  return workOrderFor(g, town, goal.id, goal.site);
}

/**
 * Atomic "buy missing & fit". Validate site, current price and coins at the moment
 * of purchase, then deduct payment and install the part together. Nothing is
 * committed unless every check passes, so a stale or refused quote changes no
 * coins or hold. Bought materials go straight into the part and never sit in the
 * hold where auto-sell could take them. Lock / auto-sell settings are not touched.
 * Returns what changed, or a reason string when nothing changed.
 */
export function fitWorkOrder(g: Game, town: Town, order: WorkOrder): { ok: true; part: string; site: number; spent: number; bought: Partial<Record<string, number>> } | { ok: false; reason: string } {
  const fresh = workOrderFor(g, town, order.part, order.site);
  if (!fresh) return { ok: false, reason: 'That fitting site is no longer free.' };
  if (g.coins < fresh.price) return { ok: false, reason: 'Not enough coins for the fit.' };
  if (!validSite(g, order.site)) return { ok: false, reason: 'That fitting site is no longer free.' };

  const d = MOD[order.part];
  const bought: Partial<Record<string, number>> = {};
  let spent = d.cost.coins ?? 0;
  if (spent) { g.coins -= spent; }
  for (const r of RES_LIST) {
    const need = Math.ceil(d.cost[r] ?? 0);
    if (need <= 0) continue;
    const have = Math.floor(g.res[r]);
    const use = Math.min(have, need);
    const buy = need - use;
    g.res[r] = have - use; // consume from hold; bought materials go straight into the part
    if (buy > 0) {
      const cost = Math.ceil(buy * buyPrice(g, town, r));
      g.coins -= cost; spent += cost; bought[r] = buy;
    }
  }
  g.grid[order.site] = order.part;
  g.computeStats();
  completeGoal(g, 'module', order.part);
  sfx('buy');
  g.addLog(`🔧 Fitted ${d.name} at the ${siteName(g, order.site)}.`, '#7fd1e8');
  return { ok: true, part: order.part, site: order.site, spent, bought };
}
