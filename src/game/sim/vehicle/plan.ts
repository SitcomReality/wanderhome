// Supplies planning: the active-gated view over the build project
// (sim/vehicle/project.ts). While the project is armed and not paused, the house
// gathers what the whole project needs and protects those materials from auto-sell;
// unarmed or paused, every function here behaves exactly as if there were no plan
// (ordinary foraging, protection 0, no project collection cap). Costs are always
// derived from content — see sim/vehicle/project.ts for the single project model.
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
