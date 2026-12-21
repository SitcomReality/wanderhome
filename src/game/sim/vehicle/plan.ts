// Supplies planning: the active-gated view over the build project
// (sim/vehicle/project.ts). While the project is armed and not paused, the house
// gathers what the whole project needs and protects those materials from auto-sell;
// unarmed or paused, every function here behaves exactly as if there were no plan
// (ordinary foraging, protection 0, no project collection cap). Costs are always
// derived from content — see sim/vehicle/project.ts for the single project model.
//
// The second half of this module is the flip side of the same hold-backs: what in the
// hold can actually be sold, and why the autopilot is waiting when it cannot. The HUD, the
// driver and town arrival all read the same classification so "cargo full" is explained
// the same way everywhere.
import type { Game } from '../../engine';
import { RES_LIST, Res } from '../../../content/index';
import { projectActive, projectDirect, projectInputs, projectNeeds, projectRemaining } from './project';

export type PlanNeeds = Partial<Record<Res, number>>;
export interface PlanEntry { r: Res; need: number; have: number }

/** Direct resources the active project needs; empty when nothing is building. */
export function planDirect(g: Game): PlanNeeds {
  return projectActive(g) ? projectDirect(g) : {};
}

/**
 * Everything the active project needs, including inputs for refined resources made by
 * installed processors. The autopilot focuses these, protection keeps them from
 * auto-sell, and the collection cap stops at the target.
 */
export function planNeeds(g: Game): PlanNeeds {
  return projectActive(g) ? projectNeeds(g) : {};
}

/** Refined-resource inputs the plan will also gather (for display). */
export function planInputs(g: Game): PlanNeeds {
  return projectActive(g) ? projectInputs(g) : {};
}

/** Total items still missing for the plan. Used to reserve cargo space for them. */
export function planRemaining(g: Game): number {
  return projectActive(g) ? projectRemaining(g) : 0;
}

/** The amount of a resource the plan protects from auto-sell (direct needs plus processor inputs). */
export function planProtect(g: Game, r: Res): number {
  return Math.ceil(planNeeds(g)[r] ?? 0);
}

export function collectLimit(g: Game, r: Res): number {
  return g.collectCap[r] >= 0 ? g.collectCap[r] : Infinity;
}

/**
 * Should the autopilot target a node of this resource? While a project is building it
 * stops at its targets and leaves enough cargo room for everything still missing;
 * surplus gathering is allowed only when that room is safe. With no active project this
 * is plain foraging.
 */
export function wantsResource(g: Game, r: Res): boolean {
  if (g.cargoFree() <= 0) return false;
  if (g.res[r] >= collectLimit(g, r)) return false;
  if (!projectActive(g)) return true;
  const needs = planNeeds(g);
  const target = needs[r];
  if (target !== undefined) return g.res[r] < target;
  if ((g.st.upkeep[r] ?? 0) > 0) return true; // always keep the engines fed
  return g.cargoFree() > planRemaining(g) + 2;
}

/** How many more of `r` a pickup may add before hitting a collection limit or plan target. */
export function collectionRoom(g: Game, r: Res): number {
  const have = Math.floor(g.res[r]);
  let room = g.collectCap[r] >= 0 ? Math.max(0, g.collectCap[r] - have) : Infinity;
  const target = planNeeds(g)[r];
  if (target !== undefined) room = Math.min(room, Math.max(0, Math.ceil(target) - have));
  return room;
}

/**
 * Forage scoring bias for one resource, or null when the autopilot should ignore it.
 * Negative is more attractive; plan targets get a strong pull, filler a mild penalty.
 * With no active project the bias is neutral (0).
 */
export function foragePriority(g: Game, r: Res): number | null {
  if (g.cargoFree() <= 0) return null;
  if (g.res[r] >= collectLimit(g, r)) return null;
  if (!projectActive(g)) return 0;
  const needs = planNeeds(g);
  const target = needs[r];
  if (target !== undefined) {
    if (g.res[r] >= target) return null;
    const direct = planDirect(g)[r];
    return (direct ?? 0) > 0 ? -160 : -110;
  }
  if ((g.st.upkeep[r] ?? 0) > 0) return 0;
  let remaining = 0;
  for (const k of RES_LIST) remaining += Math.max(0, Math.ceil(needs[k] ?? 0) - Math.floor(g.res[k]));
  return g.cargoFree() > remaining + 2 ? 40 : null;
}

// ------------------------------------------------------------------ hold sellability & trade blockers
//
// A full hold is not a dead end. Cargo only stops the autopilot while nothing aboard can be
// sold: locking a resource (Lock) or the armed project's sell protection is a deliberate way
// to fill the hold, and the house rightly stops gathering when there is no room. The moment
// room frees — a trade run, a manual sale, a lowered Lock, a paused/cancelled project — the
// autopilot resumes on its own. Nothing here latches for longer than TRADE_RETRY_SECONDS.
//
// Auto-return (`settings.returnWhenFull`) is deliberately NOT switched off when the hold is
// blocked. A blocked hold is recoverable and reacts the tick the player ticks auto-sell,
// lowers a lock, pauses/cancels the project or frees room; silently flipping the player's
// setting would hide the reason and make them notice and re-enable it. Instead the driver
// refuses to depart unless hasSellable() is true, so it can never bounce between towns.

/** Cargo fraction at which the autopilot starts a trade run when something can be sold. */
export const TRADE_FULL_FRACTION = 0.9;
/** Short retry while the hold is blocked (nothing sellable / no reachable town), in seconds.
 *  Kept to a few seconds — not a minute — so lowering a lock or ticking auto-sell takes
 *  effect promptly even when the change is made outside the UI helpers (`wakeTrade`). */
export const TRADE_RETRY_SECONDS = 4;
/** Quiet gap after a normal trade-run arrival (the hold has room again) before the next run. */
export const TRADE_ARRIVAL_CD = 10;

/** Why nothing in the hold can be auto-sold. `mixed` means auto-sell-off plus a Lock/project. */
export type HoldReason = 'auto-off' | 'mixed' | 'locked' | 'project' | 'locked+project' | 'residual';

export interface HoldInfo {
  /** Cargo units aboard (same sum as Game.cargoUsed). */
  used: number;
  cap: number;
  /** Free slots; 0 when full. */
  free: number;
  /** No room for another pickup. */
  full: boolean;
  /** At or above the trade-run trigger (TRADE_FULL_FRACTION). */
  nearFull: boolean;
  /** At least one whole unit aboard is unlocked for auto-sell. */
  sellable: boolean;
  /** Why nothing can be sold; null when something is sellable (or the hold is empty). */
  reason: HoldReason | null;
}

/**
 * Cheap classification of what is in the hold and why it cannot be sold down. Mirrors
 * Towns.sellable(): a resource is sellable only when its auto-sell box is ticked and some
 * whole unit sits above both its Lock and the armed project's sell protection.
 */
export function holdInfo(g: Game): HoldInfo {
  const cap = g.cargoCap;
  // Compute the active project's needs once, not once per resource.
  const needs = projectActive(g) ? projectNeeds(g) : null;
  let used = 0;
  let sellable = false, autoOff = false, locked = false, project = false;
  for (const r of RES_LIST) {
    const n = g.res[r];
    if (!(n > 0)) continue;
    used += n;
    const keep = g.keep[r] ?? 0;
    const protect = needs ? Math.ceil(needs[r] ?? 0) : 0;
    const bound = Math.max(keep, protect);
    if (g.autoSellRes[r] && Math.floor(n - bound) >= 1) { sellable = true; continue; }
    if (!g.autoSellRes[r]) { autoOff = true; continue; }
    // Auto-sell is on, yet no whole unit clears the hold-back bounds: Lock and/or project.
    // Tie goes to the project, which is the stronger deliberate hold-back.
    if (protect > 0 && protect >= keep) project = true;
    else if (keep > 0) locked = true;
  }
  const free = Math.max(0, cap - used);
  const full = free <= 0;
  const nearFull = cap > 0 && used >= cap * TRADE_FULL_FRACTION;
  let reason: HoldReason | null = null;
  if (!sellable && used > 0) {
    if (autoOff) reason = locked || project ? 'mixed' : 'auto-off';
    else if (locked && project) reason = 'locked+project';
    else if (project) reason = 'project';
    else if (locked) reason = 'locked';
    else reason = 'residual';
  }
  return { used, cap, free, full, nearFull, sellable, reason };
}

const HOLD_PHRASE: Record<HoldReason, string> = {
  'auto-off': 'nothing set to auto-sell',
  mixed: 'nothing set to auto-sell',
  locked: 'all locked from auto-sell',
  project: 'reserved for the project',
  'locked+project': 'all locked or reserved for the project',
  residual: 'nothing sellable',
};

const HOLD_HINT: Record<HoldReason, string> = {
  'auto-off': 'Unlock goods or tick Auto-sell for them in Supplies (I) to make room.',
  mixed: 'Unlock or tick Auto-sell in Supplies (I); also lower a Lock or pause/cancel the project if some goods are held back.',
  locked: 'Lower a Lock (🔒) in Supplies (I) to make room, or sell at a town.',
  project: 'The armed project is holding these goods. Let it finish, or pause/cancel it in Supplies (I).',
  'locked+project': 'Lower a Lock or pause/cancel the project in Supplies (I) to free room.',
  residual: 'Sell at a town or free a slot to keep gathering.',
};

function blockedLog(full: boolean, reason: HoldReason): string {
  const opening = full ? 'Cargo is full' : 'Cargo is nearly full';
  switch (reason) {
    case 'auto-off':
      return `${opening}, and nothing aboard is set to auto-sell. Unlock goods or tick Auto-sell in Supplies (I) to make room.`;
    case 'mixed':
      return `${opening}, and nothing aboard can be sold as it stands. Unlock goods, lower a Lock, tick Auto-sell or pause/cancel the armed project in Supplies (I) to make room.`;
    case 'locked':
      return `${opening}, and everything aboard is locked from auto-sell. Lower a Lock in Supplies (I) or sell at a town to make room.`;
    case 'project':
      return `${opening}, and everything aboard is reserved for the armed project. Let it finish, or pause/cancel it in Supplies (I).`;
    case 'locked+project':
      return `${opening}, and everything aboard is locked or reserved for the project. Lower a Lock or pause/cancel the project in Supplies (I) to make room.`;
    case 'residual':
      return `${opening}, but nothing aboard can be sold a whole unit at a time. Sell at a town or free a slot.`;
  }
}

const NO_TOWN_LOG = 'Cargo is full, and no town is reachable right now. The house will set out as soon as one is in reach.';

/** What is holding the autopilot back right now, and how the HUD should say it. */
export type HoldBlockKind = 'unsellable' | 'trade-off' | 'no-town' | 'cooldown' | 'pending';

export interface HoldBlock {
  kind: HoldBlockKind;
  /** True when no free cargo slot remains. */
  full: boolean;
  /** Cargo percentage used (0–100), for the near-full HUD line. */
  pct: number;
  /** Short reason phrase, e.g. "nothing set to auto-sell". */
  phrase: string;
  /** Generic hold status line, e.g. "Cargo full — nothing set to auto-sell". */
  status: string;
  /** Actionable tooltip / notice line; null when there is nothing useful to do. */
  hint: string | null;
  /** Journal line for a blocked episode; null for transient states. */
  log: string | null;
  /** Stable signature of the blocked episode for one-time logging; '' for transient states. */
  sig: string;
}

export interface HoldView {
  info: HoldInfo;
  /** The hold/trade blocker, or null when the hold is fine or a trade run is already under way. */
  block: HoldBlock | null;
}

interface HoldBlockState {
  /** Signature of the blocked hold episode already explained in the journal. */
  loggedSig: string;
  /** The last departure attempt found no reachable town (drives the HUD wording and retry). */
  noTown: boolean;
}
const holdBlockStates = new WeakMap<Game, HoldBlockState>();

function holdBlockState(g: Game): HoldBlockState {
  let s = holdBlockStates.get(g);
  if (!s) { s = { loggedSig: '', noTown: false }; holdBlockStates.set(g, s); }
  return s;
}

/** Remember whether the last departure attempt found no reachable town. */
export function setNoReachableTown(g: Game, on: boolean): void { holdBlockState(g).noTown = on; }

/** Forget the blocked-hold episode (hold freed, run started, arrival/cancel settled). */
export function clearHoldBlock(g: Game): void {
  const s = holdBlockState(g);
  s.loggedSig = '';
  s.noTown = false;
}

/**
 * Record the current blocked episode and journal it at most once. A null block clears the
 * episode. `alreadyLogged` marks an episode whose caller wrote its own journal line (an
 * arrival or a cancelled run) so the same reason is not repeated on the next retry.
 */
export function noteHoldBlocked(g: Game, block: HoldBlock | null, alreadyLogged = false): void {
  const s = holdBlockState(g);
  if (!block) { s.loggedSig = ''; return; }
  if (!block.sig || block.sig === s.loggedSig) return;
  if (!alreadyLogged && block.log) g.addLog(block.log, '#ffb347');
  s.loggedSig = block.sig;
}

function blockFromHold(g: Game, hold: HoldInfo): HoldBlock | null {
  // A trade run already has a destination; the arrival (or an abort) resolves the hold.
  if (g.tradeRun) return null;
  if (!hold.nearFull) return null;
  const pct = hold.cap > 0 ? Math.min(100, Math.round((hold.used / hold.cap) * 100)) : 100;
  if (!hold.sellable) {
    const reason = hold.reason ?? 'residual';
    const phrase = HOLD_PHRASE[reason];
    return {
      kind: 'unsellable', full: hold.full, pct, phrase,
      status: hold.full ? `Cargo full — ${phrase}` : `Cargo ${pct}% full — ${phrase}`,
      hint: HOLD_HINT[reason],
      log: blockedLog(hold.full, reason),
      sig: `${hold.full ? 'full' : 'near'}:${reason}`,
    };
  }
  // Something can be sold. While there is still room the house keeps gathering; only a
  // completely full hold is stuck, and only when the trade run cannot start.
  if (!hold.full) return null;
  // At a town that can buy the goods, docking/auto-sell (or the arrival settlement) handles
  // it — there is no blocked trade-run decision to report.
  if (g.docked) return null;
  if (!g.settings.returnWhenFull) {
    return {
      kind: 'trade-off', full: true, pct, phrase: 'trade runs are off',
      status: 'Cargo full — trade runs are off',
      hint: 'Turn on Trade runs in the HUD or Supplies (I), or sell at a town.',
      log: null, sig: '',
    };
  }
  if (holdBlockState(g).noTown) {
    return {
      kind: 'no-town', full: true, pct, phrase: 'no reachable town to trade at',
      status: 'Cargo full — no reachable town',
      hint: 'No reachable town right now; the house will set out as soon as one is in reach.',
      log: NO_TOWN_LOG, sig: 'no-town',
    };
  }
  if (g.tradeCd > 0.05) {
    return {
      kind: 'cooldown', full: true, pct, phrase: 'waiting to trade',
      status: 'Cargo full — waiting to trade', hint: null, log: null, sig: '',
    };
  }
  return {
    kind: 'pending', full: true, pct, phrase: 'setting out to trade',
    status: 'Cargo full — setting out to trade', hint: null, log: null, sig: '',
  };
}

/** The current hold/trade blocker (or null when the hold is fine or a run is under way). */
export function holdBlock(g: Game): HoldBlock | null { return blockFromHold(g, holdInfo(g)); }

/** One pass for the HUD: hold classification plus its blocked/trade status. */
export function holdView(g: Game): HoldView {
  const info = holdInfo(g);
  return { info, block: blockFromHold(g, info) };
}
