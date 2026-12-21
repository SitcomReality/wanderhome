// Work orders: fit a known part at a chosen site, buying any missing materials
// from the town in one atomic transaction (see docs/gameplay.md).
// A work order is quoted in a town and is not saved on its own; a module project
// item with a `site` (see project.ts) is the persisted form of "gather the rest
// at this site", and fitting satisfies that ghost.
import type { Game } from '../../engine';
import type { ProjectItem, WorkOrder } from '../../core/types';
import { FRAME, GRID_MAX_H, GRID_MAX_W, LOCO, MOD, RES_LIST, Res, canExpand, frameSupport, partSite } from '../../../content/index';
import { footprintSiteFits, partFitsAt, computeLayout, checkAccess } from './layout';
import type { Town } from '../../world/world';
import { buyPrice, purchaseTownMaterials } from '../towns';
import { sfx } from '../../sfx';
import { projectItemCosts, satisfyProjectItem } from './project';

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

// ------------------------------------------------------------------ buy missing (module + build)

/**
 * Shared wording for the "only the next item can be bought/built" rule. The shared
 * ProjectCard uses the same sentence as the disabled button's tooltip so the card and the
 * sim never disagree about why a later growth/frame/loco row cannot be bought out of order.
 */
export const EARLIER_PROJECT_ITEMS = 'Earlier project items come first — build them first, or reorder this one up with ↑ before Build.';

/**
 * Readable refusal for a growth item that the envelope or the frame's support stops.
 * Mirrors project.ts growthRefusal so the card, the buy action and Build all say the same
 * thing (project.ts owns that wording; workOrder.ts only reads the same content helpers).
 */
function growthBlockedReason(g: Game, dir: 'w' | 'h' | 'alcove'): string {
  if (dir !== 'h' && g.gridW >= GRID_MAX_W) return `The home is at its ${GRID_MAX_W}×${GRID_MAX_H} envelope.`;
  if (dir === 'h' && g.gridH >= GRID_MAX_H) return `The home is at its ${GRID_MAX_W}×${GRID_MAX_H} envelope.`;
  const support = frameSupport(g.frame);
  const nw = g.gridW + (dir === 'h' ? 0 : 1);
  const nh = g.gridH + (dir === 'h' ? 1 : 0);
  return `The ${FRAME[g.frame]?.name ?? 'frame'} can only carry ${support} tiles; this home would need ${nw * nh}.`;
}

/**
 * Why a non-module project item (frame/loco/expand/alcove) cannot be built at the current
 * deck state, or null when it can. These are the same preconditions the Workshop
 * primitives check (known blueprint, frame support, envelope/frame room for growth), read
 * before any coins or materials move so a refused buy is atomic.
 */
function nonModuleBuildRefusal(g: Game, item: ProjectItem): string | null {
  switch (item.kind) {
    case 'frame': {
      const f = FRAME[item.id];
      if (!f) return 'That frame is unknown.';
      if (!g.ownedFrames.includes(item.id) && !g.known.includes(item.id)) return 'That blueprint has not been found yet.';
      const support = frameSupport(item.id);
      if (g.gridW * g.gridH > support) return `The ${f.name} can only carry ${support} tiles; this home is ${g.gridW * g.gridH}.`;
      return null;
    }
    case 'loco': {
      if (!LOCO[item.id]) return 'That locomotion is unknown.';
      if (!g.ownedLocos.includes(item.id) && !g.known.includes(item.id)) return 'That blueprint has not been found yet.';
      return null;
    }
    case 'expand': {
      if (item.id !== 'w' && item.id !== 'h') return 'Growth is one column or one row.';
      return canExpand(g, item.id) ? null : growthBlockedReason(g, item.id);
    }
    case 'alcove': {
      if (item.id !== 'alcove') return 'Unknown addition.';
      return canExpand(g, 'alcove') ? null : growthBlockedReason(g, 'alcove');
    }
    case 'module': return null; // modules use the quote + fit path below
  }
}

/**
 * Why "Buy missing here" cannot run for the project item at `index`, or null when it can.
 * Read-only: the shared ProjectCard calls it for the disabled state and tooltip, and the
 * action calls it before spending, so both agree on the wording.
 *
 * Modules quote/fit at their planned site. Frame/loco/expand/alcove only ever buy-and-build
 * the NEXT item (index 0): later growth rows are priced at the deck the earlier items will
 * grow into, so building them out of order would misprice or misplace the list. The coin
 * requirement is checked only at action time (the card keeps the button clickable so a
 * shortfall explains itself instead of silently disabling).
 */
export function projectBuyRefusal(g: Game, index: number): string | null {
  if (!g.docked) return 'Dock at a town to buy materials.';
  const item = g.project.items[index];
  if (!item) return 'That project item is gone.';
  if (item.kind === 'module') {
    if (typeof item.site !== 'number') return 'That project item has no fitting site here.';
    return workOrderFor(g, g.docked, item.id, item.site) ? null : 'That fitting site is no longer free.';
  }
  if (index > 0) return EARLIER_PROJECT_ITEMS;
  return nonModuleBuildRefusal(g, item)
    ?? (projectItemCosts(g).some((e) => e.item === item) ? null : 'That addition is no longer possible.');
}

/** Readable coin refusal for a buy-and-build: what the build + missing materials cost vs. the purse. */
function coinShortfallReason(itemCoins: number, buyCost: number, have: number): string {
  if (buyCost > 0 && itemCoins > 0) {
    return `Not enough coins: the build needs ${itemCoins} coins plus ${buyCost} for the missing materials (${itemCoins + buyCost} total), and you have ${have}.`;
  }
  if (buyCost > 0) return `Not enough coins: the missing materials cost ${buyCost} at this town's prices, and you have ${have}.`;
  return `Not enough coins: this build needs ${itemCoins} coins, and you have ${have}.`;
}

/**
 * Build the next non-module item with the real Workshop primitive. The primitive pays the
 * item's own coin cost, consumes the hold, satisfies the matching project ghost, applies
 * every layout/access/relocate rule and logs its own line. Returns false with a readable
 * reason (preferring the primitive's own lastPlaceError) when it unexpectedly refuses.
 */
function buildNextItem(g: Game, item: ProjectItem): { ok: true } | { ok: false; reason: string } {
  g.lastPlaceError = null;
  let fallback = 'That addition cannot be built right now.';
  let ok = false;
  switch (item.kind) {
    case 'frame': fallback = 'That frame cannot be built right now.'; ok = g.buildFrame(item.id); break;
    case 'loco': fallback = 'That locomotion cannot be fitted right now.'; ok = g.buildLoco(item.id); break;
    case 'expand': fallback = 'The home cannot grow that way right now.'; ok = g.expand(item.id === 'h' ? 'h' : 'w'); break;
    case 'alcove': fallback = 'The alcove cannot be built right now.'; ok = g.expandAlcove(); break;
    default: return { ok: false, reason: fallback };
  }
  return ok ? { ok: true } : { ok: false, reason: g.lastPlaceError ?? fallback };
}

/**
 * Atomic "buy missing & build" for the next frame/loco/expand/alcove project item at
 * `index` (which must be 0). Buys only the shortfall of the item's derived cost (priced at
 * the current deck state via projectItemCosts) at this town's current prices, puts that
 * shortfall into the hold for the duration of one synchronous primitive call, and lets
 * the primitive pay the item's own coin cost and consume the hold. Bought materials never
 * survive the call, so auto-sell never sees them. Every precondition and the full coin
 * requirement (shortfall + item coins) are checked before anything is spent; if the
 * primitive unexpectedly refuses, the purchase is rolled back and nothing stays bought.
 * Satisfies the ghost through the primitive; the project is never armed by this action.
 */
function buyAndBuildNext(g: Game, town: Town, index: number, item: ProjectItem): { ok: boolean; reason?: string } {
  const refusal = projectBuyRefusal(g, index);
  if (refusal) return { ok: false, reason: refusal };
  const entry = projectItemCosts(g).find((e) => e.item === item);
  if (!entry) return { ok: false, reason: 'That addition is no longer possible.' };
  const cost = entry.cost;

  // Exactly what the hold cannot cover, priced at this town's current (pre-purchase) prices.
  const bought: Partial<Record<Res, number>> = {};
  let buyCost = 0;
  for (const r of RES_LIST) {
    const need = Math.ceil(cost[r] ?? 0);
    if (need <= 0) continue;
    const short = Math.max(0, need - Math.floor(g.res[r]));
    if (short > 0) { bought[r] = short; buyCost += short * Math.ceil(buyPrice(g, town, r)); }
  }
  const itemCoins = Math.ceil(cost.coins ?? 0);
  const total = buyCost + itemCoins;
  if (g.coins < total) return { ok: false, reason: coinShortfallReason(itemCoins, buyCost, Math.floor(g.coins)) };

  const boughtAny = Object.keys(bought).length > 0;
  // Snapshot what a purchase can touch so an unexpected primitive refusal can restore it.
  // Primitives check before they mutate, so no deck state needs rolling back here.
  const before = {
    coins: g.coins,
    res: { ...g.res },
    townSat: g.townSat[town.key] ? { ...g.townSat[town.key] } : undefined,
    townWealth: g.townWealth[town.key],
    townRep: { ...g.townRep },
    townMemory: g.townMemory[town.key] ? { ...g.townMemory[town.key] } : undefined,
    townsRev: g.townsRev,
    town: g.towns[town.key] ? { ...g.towns[town.key] } : undefined,
    journeyLen: g.journey.length,
    townsVisited: g.stats.townsVisited,
  };
  if (boughtAny) {
    // Base coins are 0 here: the primitive pays the item's own coin cost itself.
    const paid = purchaseTownMaterials(g, town, bought, 0);
    if (!paid.ok) return { ok: false, reason: paid.reason }; // nothing mutated
    // The primitive consumes the hold in the same synchronous turn, so these bought units
    // never linger where auto-sell or a tick could take them.
    for (const [r, n] of Object.entries(bought)) g.res[r as Res] += n ?? 0;
  }

  const built = buildNextItem(g, item);
  if (!built.ok) {
    if (boughtAny) {
      g.coins = before.coins;
      for (const r of RES_LIST) g.res[r] = before.res[r];
      if (before.townSat) g.townSat[town.key] = before.townSat; else delete g.townSat[town.key];
      if (before.townWealth !== undefined) g.townWealth[town.key] = before.townWealth; else delete g.townWealth[town.key];
      g.townRep = before.townRep;
      if (before.townMemory) g.townMemory[town.key] = before.townMemory; else delete g.townMemory[town.key];
      if (before.town) g.towns[town.key] = before.town; else delete g.towns[town.key];
      g.townsRev = before.townsRev;
      g.journey.length = before.journeyLen;
      g.stats.townsVisited = before.townsVisited;
    }
    g.lastPlaceError = built.reason;
    return { ok: false, reason: built.reason };
  }
  // The build may have been the blocked next item of an armed project: clear the stale
  // blocked reason so the next tick continues (or completes/disarms the project as usual).
  g.projectBlocked = null;
  g.lastPlaceError = null;
  return { ok: true };
}

/**
 * "Buy missing here" for one project item (D6/locked decision 2).
 *
 * - A module ghost (any index) keeps the existing atomic quote + fit path: pay this town's
 *   prices for whatever the hold cannot cover, fit the part and satisfy the ghost.
 * - A frame/loco/expand/alcove ghost is only bought-and-built when it is the next item
 *   (index 0). The shortfall of its derived cost is bought at this town's prices and the
 *   real Workshop primitive builds it immediately (paying its own coin cost and consuming
 *   the hold), satisfying the ghost without arming the project. Later items are refused
 *   with EARLIER_PROJECT_ITEMS because growth rows are priced at the deck the earlier
 *   items grow into.
 *
 * Nothing is committed unless every check passes. The readable refusal is also written to
 * g.lastPlaceError (and cleared on success) so the shared ProjectCard can surface it in
 * the Workshop, Supplies and HUD without a second error channel.
 */
export function buyMissingHere(g: Game, index: number): { ok: boolean; reason?: string } {
  const result = buyMissingHereNow(g, index);
  g.lastPlaceError = result.ok ? null : (result.reason ?? 'Buy refused.');
  return result;
}

function buyMissingHereNow(g: Game, index: number): { ok: boolean; reason?: string } {
  const town = g.docked;
  if (!town) return { ok: false, reason: 'Dock at a town to buy materials.' };
  const item = g.project.items[index];
  if (!item) return { ok: false, reason: 'That project item is gone.' };
  if (item.kind === 'module') {
    if (typeof item.site !== 'number') return { ok: false, reason: 'That project item has no fitting site here.' };
    const order = workOrderFor(g, town, item.id, item.site);
    if (!order) return { ok: false, reason: 'That fitting site is no longer free.' };
    const res = fitWorkOrder(g, town, order);
    return res.ok ? { ok: true } : { ok: false, reason: res.reason };
  }
  return buyAndBuildNext(g, town, index, item);
}
