// Work orders: fit a known part at a chosen site, buying any missing materials
// from the town in one atomic transaction (see docs/gameplay.md).
// A work order is quoted in a town and is not saved on its own; a module project
// item with a `site` (see project.ts) is the persisted form of "gather the rest
// at this site", and fitting satisfies that ghost.
import type { Game } from '../../engine';
import type { WorkOrder } from '../../core/types';
import { GRID_MAX_H, GRID_MAX_W, MOD, RES_LIST, Res, partSite } from '../../../content/index';
import { footprintSiteFits, partFitsAt, computeLayout, checkAccess } from './layout';
import type { Town } from '../../world/world';
import { buyPrice, purchaseTownMaterials } from '../towns';
import { sfx } from '../../sfx';
import { satisfyProjectItem } from './project';

/** Is this grid index an active, empty fitting site? (Generic: no part-specific rules.) */
export function validSite(g: Game, idx: number): boolean {
  if (idx < 0 || idx >= GRID_MAX_W * GRID_MAX_H) return false;
  const gx = idx % GRID_MAX_W, gy = Math.floor(idx / GRID_MAX_W);
  if (gx >= g.gridW || gy >= g.gridH) return false;
  if (g.grid[idx]) return false;
  // A cell covered by another part's footprint is not a fitting site either.
  if (g.layoutCache && !g.layoutCache.isFree(idx)) return false;
  return true;
}

/**
 * Does `part`'s kind of space fit this (active) cell? Exterior fittings — claws, weapons,
 * plating — must hang on the hull edge (gx 0, gy 0, gx gridW−1 or gy gridH−1); floor bays
 * and small domestic spots fit any active cell. A site, not a stat card: the grid itself
 * says where the world can be reached.
 */
export function siteFits(g: Game, idx: number, id: string, rot: number = 0): boolean {
  const d = MOD[id];
  if (!d) return false;
  // Note: overlap/occupancy of the anchor and covered cells is checked by the
  // placement code (validSiteFor/partFitsAt); siteFits answers only the
  // "does this kind of space fit here" question.
  return footprintSiteFits(g, idx, d, rot, partSite);
}

/** An active, empty fitting site whose whole footprint is free and suits this part. */
export function validSiteFor(g: Game, idx: number, id: string, rot: number = 0): boolean {
  if (!validSite(g, idx) || !siteFits(g, idx, id, rot)) return false;
  if (!g.layoutCache) g.recomputeLayout();
  return partFitsAt(g.grid, g.layoutCache!, idx, id, rot);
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
  if (!d || !g.known.includes(part) || !validSiteFor(g, site, part)) return null;
  const missing: Partial<Record<string, number>> = {};
  const buyHere: Partial<Record<string, number>> = {};
  let price = d.cost.coins ?? 0;
  for (const r of RES_LIST) {
    const need = Math.ceil(d.cost[r] ?? 0);
    if (need <= 0) continue;
    const have = Math.floor(g.res[r]);
    const short = Math.max(0, need - have);
    if (short > 0) { missing[r] = short; buyHere[r] = short; price += short * Math.ceil(buyPrice(g, town, r)); }
  }
  return { part, site, missing, buyHere, price };
}

/**
 * Atomic "buy missing & fit". Validate site, current price and coins at the moment
 * of purchase, then deduct payment and install the part together. Nothing is
 * committed unless every check passes, so a stale or refused quote changes no
 * coins or hold. Bought materials go straight into the part and never sit in the
 * hold where auto-sell could take them. Lock / auto-sell settings are not touched.
 * Returns what changed, or a reason string when nothing changed.
 */
export function fitWorkOrder(g: Game, town: Town, order: WorkOrder): { ok: true; part: string; site: number; spent: number; bought: Partial<Record<Res, number>> } | { ok: false; reason: string } {
  const d = MOD[order.part];
  if (!d) return { ok: false, reason: 'Unknown part.' };
  if (!g.known.includes(order.part)) return { ok: false, reason: 'Blueprint not known.' };
  if (!validSiteFor(g, order.site, order.part)) return { ok: false, reason: 'That fitting site is no longer free.' };
  const fresh = workOrderFor(g, town, order.part, order.site);
  if (!fresh) return { ok: false, reason: 'That fitting site is no longer free.' };
  // Check that the fitting would not cut the driver off, before any purchase is committed.
  {
    const pGrid = g.grid.slice(); pGrid[order.site] = order.part;
    const pRot = { ...g.gridRot, [order.site]: 0 };
    const proposed = computeLayout(pGrid, pRot, g.gridW, g.gridH, g.edgeLayer);
    const access = checkAccess(proposed, g.driverCell(), g.av.inside);
    if (!access.ok) return { ok: false, reason: access.reason ?? 'That would cut the driver off.' };
  }

  // Exactly what the hold can cover, and the shortfall to buy at this town's
  // current prices. Nothing is bought or consumed until the coin check passes.
  const bought: Partial<Record<Res, number>> = {};
  const holdUse: Partial<Record<Res, number>> = {};
  for (const r of RES_LIST) {
    const need = Math.ceil(d.cost[r] ?? 0);
    if (need <= 0) continue;
    const have = Math.floor(g.res[r]);
    const use = Math.min(have, need);
    if (use > 0) holdUse[r] = use;
    const short = need - use;
    if (short > 0) bought[r] = short;
  }

  const paid = purchaseTownMaterials(g, town, bought, d.cost.coins ?? 0);
  if (!paid.ok) return paid; // e.g. 'Not enough coins for the fit.' — nothing mutated

  // Commit: consume exactly what was aboard. Bought materials never touch the
  // hold, so auto-sell can never take them. Lock / auto-sell settings are not
  // touched. Fitting satisfies a matching project item (kind+id+site) via
  // satisfyProjectItem; a ghost for a different part stays and is blocked at
  // build time instead.
  for (const [r, n] of Object.entries(holdUse)) g.res[r] -= (n ?? 0);
  g.grid[order.site] = order.part;
  g.gridRot[order.site] = 0;
  g.recentParts = [order.part, ...g.recentParts.filter((x) => x !== order.part)].slice(0, 8);
  g.computeStats();
  g.relocateDriver();
  satisfyProjectItem(g, 'module', order.part, order.site);
  sfx('buy');
  g.addLog(`🔧 Fitted ${d.name} at the ${siteName(g, order.site)}.`, '#7fd1e8');
  return { ok: true, part: order.part, site: order.site, spent: paid.spent, bought };
}

/**
 * "Buy missing here" for one project item (D6/locked decision 2): an atomic quote and
 * fit for the module ghost at `index`, paying this town's prices for whatever the hold
 * cannot cover. Satisfies the ghost like any other fit; the rest of the project keeps
 * gathering through the normal path. Returns { ok } or a readable reason.
 */
export function buyMissingHere(g: Game, index: number): { ok: boolean; reason?: string } {
  const town = g.docked;
  if (!town) return { ok: false, reason: 'Dock at a town to buy materials.' };
  const item = g.project.items[index];
  if (!item || item.kind !== 'module' || typeof item.site !== 'number') {
    return { ok: false, reason: 'That project item has no fitting site here.' };
  }
  const order = workOrderFor(g, town, item.id, item.site);
  if (!order) return { ok: false, reason: 'That fitting site is no longer free.' };
  const res = fitWorkOrder(g, town, order);
  return res.ok ? { ok: true } : { ok: false, reason: res.reason };
}
