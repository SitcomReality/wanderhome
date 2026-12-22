// The one build project (Home Rework M3): ordered ghost additions, their derived sequential costs,
// the arm/pause/cancel state machine, and the crew build step. There is no second
// planner: gathering reuses the plan.ts wrappers (active-gated), building reuses the
// real Workshop primitives, and the one offline path calls updateProject() like a
// normal tick. Costs are ALWAYS derived from content, never stored
// (see docs/home-rework/engineering.md, decisions D6/D14).
import type { Game } from '../../engine';
import type { Project, ProjectItem, ProjectItemKind } from '../../core/types';
import { Cost, FRAME, GRID_MAX_H, GRID_MAX_W, LOCO, MOD, RES_INFO, RES_LIST, Res, alcoveCost, canExpand, expandCost, frameSupport, partSite } from '../../../content/index';
import { anchorAfterExpansion, cellIndex, cellX, cellY, fpOf } from './layout';
import { validSiteFor } from './workOrder';
import * as Workshop from './workshop';

export type ProjectNeeds = Partial<Record<Res, number>>;

export interface ProjectCostEntry { item: ProjectItem; cost: Cost }
export interface ProjectEntry { r: Res; need: number; have: number }

const ARMED_LOCK = 'The project is armed — pause or cancel it to change what it builds.';
const MAX_ITEMS = 100;

// ------------------------------------------------------------------ derived costs

/**
 * The cost of one item at the given deck state. Growth items are priced at the deck
 * they will actually grow into (earlier items in the list grow first); an already-owned
 * frame/loco is a free swap, matching the Workshop primitives. null = not possible.
 */
function derivedCost(g: Game, item: ProjectItem, w: number, h: number, frameId: string): Cost | null {
  switch (item.kind) {
    case 'module': return MOD[item.id]?.cost ?? null;
    case 'frame': return g.ownedFrames.includes(item.id) ? {} : FRAME[item.id]?.cost ?? null;
    case 'loco': return g.ownedLocos.includes(item.id) ? {} : LOCO[item.id]?.cost ?? null;
    case 'expand': {
      const dir = item.id === 'h' ? 'h' : 'w';
      return canExpand({ gridW: w, gridH: h, frame: frameId }, dir) ? expandCost(w, h) : null;
    }
    case 'alcove': return canExpand({ gridW: w, gridH: h, frame: frameId }, 'alcove') ? alcoveCost(w, h) : null;
  }
}

/**
 * Per-item costs in project order, each priced at the deck the earlier items grow into.
 * Items that cannot currently be costed (growth past the envelope or frame support) are
 * skipped here; they surface as a readable blocked reason at build time instead.
 */
export function projectItemCosts(g: Game): ProjectCostEntry[] {
  const out: ProjectCostEntry[] = [];
  let w = g.gridW, h = g.gridH, frameId = g.frame;
  for (const item of g.project.items) {
    const cost = derivedCost(g, item, w, h, frameId);
    if (!cost) continue;
    out.push({ item, cost });
    if (item.kind === 'expand') { if (item.id === 'h') h++; else w++; }
    else if (item.kind === 'alcove') w++;
    else if (item.kind === 'frame') frameId = item.id;
  }
  return out;
}

/** Direct resources for the whole project, ungated (armed or not). */
export function projectDirect(g: Game): ProjectNeeds {
  const out: ProjectNeeds = {};
  for (const { cost } of projectItemCosts(g)) {
    for (const r of RES_LIST) {
      const n = Math.ceil(cost[r] ?? 0);
      if (n > 0) out[r] = (out[r] ?? 0) + n;
    }
  }
  return out;
}

/**
 * Extend `needs` with hold inputs for refined resources that installed processors can
 * make: one processor pass over the aggregated direct needs. This is the walk the old
 * single-goal plan.ts ran; the project reuses it unchanged over the whole list.
 */
export function refineProcessorInputs(g: Game, needs: ProjectNeeds): ProjectNeeds {
  const queue = Object.keys(needs) as Res[];
  const seen = new Set<Res>();
  while (queue.length) {
    const r = queue.shift()!;
    if (seen.has(r)) continue;
    seen.add(r);
    if (RES_INFO[r]?.tier !== 'refined') continue;
    const missing = Math.max(0, Math.ceil(needs[r] ?? 0) - Math.floor(g.res[r]));
    if (missing <= 0) continue;
    const proc = [...g.st.cells.values()].map((e) => e.def).find((d) => d.process && (d.process.output[r] ?? 0) > 0);
    if (!proc?.process) continue;
    const outQty = proc.process.output[r] ?? 1;
    const batches = Math.ceil(missing / outQty);
    for (const k in proc.process.input) {
      const rr = k as Res;
      const qty = Math.max(needs[rr] ?? 0, Math.ceil((proc.process.input[rr] ?? 0) * batches));
      if (qty > (needs[rr] ?? 0)) { needs[rr] = qty; queue.push(rr); }
    }
  }
  return needs;
}

/** Everything the project needs, including refined-processor inputs, ungated. */
export function projectNeeds(g: Game): ProjectNeeds {
  return refineProcessorInputs(g, projectDirect(g));
}

/** Refined-resource inputs the project will also gather (for display). */
export function projectInputs(g: Game): ProjectNeeds {
  const direct = projectDirect(g);
  const all = projectNeeds(g);
  const out: ProjectNeeds = {};
  for (const r of RES_LIST) {
    const target = all[r] ?? 0;
    if (target > (direct[r] ?? 0)) out[r] = target;
  }
  return out;
}

/** Total items still missing for the whole project (reserves cargo space for them). */
export function projectRemaining(g: Game): number {
  const needs = projectNeeds(g);
  let n = 0;
  for (const r of RES_LIST) n += Math.max(0, Math.ceil(needs[r] ?? 0) - Math.floor(g.res[r]));
  return n;
}

/** Direct needs with what is already aboard (ungated). */
export function projectEntries(g: Game): ProjectEntry[] {
  const direct = projectDirect(g);
  return RES_LIST.filter((r) => (direct[r] ?? 0) > 0).map((r) => ({ r, need: direct[r]!, have: Math.floor(g.res[r]) }));
}

/** Total coin cost of the whole project (ungated). */
export function projectCoins(g: Game): number {
  let coins = 0;
  for (const { cost } of projectItemCosts(g)) coins += Math.ceil(cost.coins ?? 0);
  return coins;
}

// ------------------------------------------------------------------ project state

/** Is the crew actively building (armed and not paused)? Gathering keys off this. */
export function projectActive(g: Game): boolean {
  return g.project.armed && !g.project.paused;
}

/** Does the project contain this kind/id (any site)? */
export function projectHas(g: Game, kind: ProjectItemKind, id: string): boolean {
  return g.project.items.some((it) => it.kind === kind && it.id === id);
}

/** Padded grid sites of every module ghost planned for one part id. */
export function projectModuleItems(g: Game, id: string): number[] {
  return g.project.items
    .filter((it) => it.kind === 'module' && it.id === id && it.site !== undefined)
    .map((it) => it.site!);
}

/** A human label for one project item (also used for crew/offline acknowledgements).
 *  Deliberately state-free (the caller's deck may have already grown past the item). */
export function projectLabel(_g: Game, item: ProjectItem): string {
  if (item.kind === 'module') return `Build ${MOD[item.id]?.name ?? 'part'}`;
  if (item.kind === 'frame') return `Rebuild as ${FRAME[item.id]?.name ?? 'a new frame'}`;
  if (item.kind === 'loco') return `Fit ${LOCO[item.id]?.name ?? 'new locomotion'}`;
  if (item.kind === 'alcove') return 'Build a rear alcove';
  return item.id === 'h' ? 'Chassis expansion (one bay deeper)' : 'Chassis expansion (one bay wider)';
}

/** Is this one item affordable right now (at the current deck state)? */
export function itemReady(g: Game, item: ProjectItem): boolean {
  const cost = derivedCost(g, item, g.gridW, g.gridH, g.frame);
  if (!cost) return false;
  return g.canAfford(cost);
}

/** Is the next project item affordable (or is there nothing left to build)? */
export function projectReady(g: Game): boolean {
  if (g.project.items.length === 0) return true;
  return itemReady(g, g.project.items[0]);
}

// ------------------------------------------------------------------ ghost editing

/** Padded grid cells a module ghost claims (empty for non-module items). Ghosts occupy
 *  nothing: no navigation, stats or real layout — only these cells refuse other ghosts. */
export function ghostFootprintCells(g: Game, item: ProjectItem): number[] {
  if (item.kind !== 'module' || item.site === undefined) return [];
  const def = MOD[item.id];
  if (!def) return [];
  const fp = fpOf(def, item.rot ?? 0);
  const out: number[] = [];
  for (let dy = 0; dy < fp.h; dy++) for (let dx = 0; dx < fp.w; dx++) {
    out.push(g.cellIndex(cellX(item.site) + dx, cellY(item.site) + dy));
  }
  return out;
}

/**
 * Readable refusal for a module ghost at `site`/`rot`, or null when it fits. Real parts
 * are checked by validSiteFor (a real part on the ghost site is refused here); ghosts
 * by footprint overlap. `ignoreIndex` drops one item's own ghost, so a move/rotate
 * revalidates its new shape without colliding with itself.
 */
function moduleGhostError(g: Game, id: string, site: number, rot: number, ignoreIndex = -1): string | null {
  const def = MOD[id];
  if (!def) return 'Unknown part.';
  if (!g.known.includes(id)) return 'That blueprint has not been found yet.';
  if (!Number.isInteger(site) || site < 0 || site >= GRID_MAX_W * GRID_MAX_H) return 'That site is not on the deck.';
  if (!validSiteFor(g, site, id, rot)) {
    return Workshop.siteRefusal(g, site, id, rot) ?? 'There is no room for that footprint there.';
  }
  const cells = ghostFootprintCells(g, { kind: 'module', id, site, rot });
  for (let i = 0; i < g.project.items.length; i++) {
    if (i === ignoreIndex) continue;
    const other = g.project.items[i];
    if (other.kind !== 'module' || other.site === undefined) continue;
    for (const c of ghostFootprintCells(g, other)) {
      if (cells.includes(c)) return 'That ghost would overlap another planned part.';
    }
  }
  return null;
}

/** Readable refusal when the envelope or the frame's support stops growth. */
function growthRefusal(g: Game, dir: 'w' | 'h' | 'alcove'): string {
  if (dir !== 'h' && g.gridW >= GRID_MAX_W) return `The home is at its ${GRID_MAX_W}×${GRID_MAX_H} envelope.`;
  if (dir === 'h' && g.gridH >= GRID_MAX_H) return `The home is at its ${GRID_MAX_W}×${GRID_MAX_H} envelope.`;
  const support = frameSupport(g.frame);
  const nw = g.gridW + (dir === 'h' ? 0 : 1);
  const nh = g.gridH + (dir === 'h' ? 1 : 0);
  return `The ${FRAME[g.frame]?.name ?? 'frame'} can only carry ${support} tiles; this home would need ${nw * nh}.`;
}

/** Can this item join the project? Ghost rules only — no resources are spent. */
export function canAddProjectItem(g: Game, item: ProjectItem): { ok: boolean; reason: string | null } {
  if (g.project.armed) return { ok: false, reason: ARMED_LOCK };
  switch (item.kind) {
    case 'module': {
      if (!MOD[item.id]) return { ok: false, reason: 'Unknown part.' };
      if (item.site === undefined || !Number.isInteger(item.site)) return { ok: false, reason: 'Pick a fitting site on the deck first.' };
      if (g.project.items.some((it) => it.kind === 'module' && it.id === item.id && it.site === item.site)) {
        return { ok: false, reason: 'That part is already planned for this site.' };
      }
      const err = moduleGhostError(g, item.id, item.site, item.rot ?? 0);
      return err ? { ok: false, reason: err } : { ok: true, reason: null };
    }
    case 'frame': {
      if (!FRAME[item.id]) return { ok: false, reason: 'Unknown frame.' };
      if (!g.known.includes(item.id)) return { ok: false, reason: 'That blueprint has not been found yet.' };
      if (projectHas(g, 'frame', item.id)) return { ok: false, reason: 'That frame is already planned.' };
      return { ok: true, reason: null };
    }
    case 'loco': {
      if (!LOCO[item.id]) return { ok: false, reason: 'Unknown locomotion.' };
      if (!g.known.includes(item.id)) return { ok: false, reason: 'That blueprint has not been found yet.' };
      if (projectHas(g, 'loco', item.id)) return { ok: false, reason: 'That locomotion is already planned.' };
      return { ok: true, reason: null };
    }
    case 'expand': {
      if (item.id !== 'w' && item.id !== 'h') return { ok: false, reason: 'Growth is one column or one row.' };
      if (!canExpand(g, item.id)) return { ok: false, reason: growthRefusal(g, item.id) };
      if (projectHas(g, 'expand', item.id)) return { ok: false, reason: 'That expansion is already planned.' };
      return { ok: true, reason: null };
    }
    case 'alcove': {
      if (item.id !== 'alcove') return { ok: false, reason: 'Unknown addition.' };
      if (!canExpand(g, 'alcove')) return { ok: false, reason: growthRefusal(g, 'alcove') };
      if (projectHas(g, 'alcove', 'alcove')) return { ok: false, reason: 'The alcove is already planned.' };
      return { ok: true, reason: null };
    }
  }
}

/** Add a ghost item (spends nothing; undoable through the design actions). */
export function addProjectItem(g: Game, item: ProjectItem): { ok: boolean; reason: string | null } {
  const check = canAddProjectItem(g, item);
  if (!check.ok) return check;
  const next: ProjectItem = { kind: item.kind, id: item.id };
  if (item.kind === 'module') { next.site = item.site; next.rot = (item.rot ?? 0) & 3; }
  g.project.items.push(next);
  return { ok: true, reason: null };
}

/** Remove one ghost item by index. */
export function removeProjectItem(g: Game, index: number): boolean {
  if (g.project.armed) { g.lastPlaceError = ARMED_LOCK; return false; }
  if (!Number.isInteger(index) || index < 0 || index >= g.project.items.length) {
    g.lastPlaceError = 'That project item is gone.';
    return false;
  }
  g.project.items.splice(index, 1);
  g.lastPlaceError = null;
  return true;
}

/** Move a module ghost to another site (optionally rotating). The new shape must satisfy
 *  the same ghost rules; the item keeps its order in the build list. */
export function moveProjectItem(g: Game, index: number, site: number, rot?: number): boolean {
  if (g.project.armed) { g.lastPlaceError = ARMED_LOCK; return false; }
  const item = g.project.items[index];
  if (!item || item.kind !== 'module' || item.site === undefined) {
    g.lastPlaceError = 'That project item has no fitting site.';
    return false;
  }
  const nextRot = (rot !== undefined ? rot : (item.rot ?? 0)) & 3;
  const err = moduleGhostError(g, item.id, site, nextRot, index);
  if (err) { g.lastPlaceError = err; return false; }
  item.site = site;
  if (rot !== undefined) item.rot = nextRot;
  g.lastPlaceError = null;
  return true;
}

/** Rotate a module ghost in place (the site stays; the footprint turns). */
export function rotateProjectItem(g: Game, index: number, rot: number): boolean {
  if (![0, 1, 2, 3].includes(rot)) { g.lastPlaceError = 'That rotation is not valid.'; return false; }
  if (g.project.armed) { g.lastPlaceError = ARMED_LOCK; return false; }
  const item = g.project.items[index];
  if (!item || item.kind !== 'module' || item.site === undefined) {
    g.lastPlaceError = 'That project item has no fitting site.';
    return false;
  }
  const err = moduleGhostError(g, item.id, item.site, rot, index);
  if (err) { g.lastPlaceError = err; return false; }
  item.rot = rot;
  g.lastPlaceError = null;
  return true;
}

/** Reorder the build list — the crew builds top to bottom. */
export function reorderProjectItem(g: Game, from: number, to: number): boolean {
  if (g.project.armed) { g.lastPlaceError = ARMED_LOCK; return false; }
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0
    || from >= g.project.items.length || to >= g.project.items.length || from === to) {
    g.lastPlaceError = 'That project item cannot be reordered.';
    return false;
  }
  const [item] = g.project.items.splice(from, 1);
  g.project.items.splice(to, 0, item);
  g.lastPlaceError = null;
  return true;
}

// ------------------------------------------------------------------ arm / pause / cancel

/** Lift manual collection caps that sit below what the project still needs (never lower one). */
function liftCollectCaps(g: Game): void {
  const needs = projectNeeds(g);
  for (const r of RES_LIST) {
    const need = Math.ceil(needs[r] ?? 0);
    if (need > 0 && g.collectCap[r] >= 0 && g.collectCap[r] < need) g.collectCap[r] = need;
  }
}

/** Build: arm the project. The autopilot gathers what is missing and the crew builds each
 *  item in order as its cost becomes available — there is no timer (D6). */
export function armProject(g: Game): { ok: boolean; reason: string | null } {
  if (g.project.armed) return { ok: true, reason: null };
  if (g.project.items.length === 0) return { ok: false, reason: 'Add something to the project first.' };
  g.project.armed = true;
  g.project.paused = false;
  liftCollectCaps(g);
  const n = g.project.items.length;
  g.addLog(`🔨 Build: ${n} item${n === 1 ? '' : 's'}… The crew gathers and builds in order.`, '#ffd166');
  updateProject(g); // anything already affordable builds immediately
  return { ok: true, reason: null };
}

export function pauseProject(g: Game): boolean {
  if (!g.project.armed || g.project.paused) return false;
  g.project.paused = true;
  g.projectBlocked = null;
  g.addLog('⏸ Build paused — the crew waits.', '#ffb347');
  return true;
}

export function resumeProject(g: Game): boolean {
  if (!g.project.armed || !g.project.paused) return false;
  g.project.paused = false;
  liftCollectCaps(g);
  g.addLog('▶️ Build resumed.', '#ffd166');
  updateProject(g);
  return true;
}

export function cancelProject(g: Game): boolean {
  if (!g.project.armed && g.project.items.length === 0) return false;
  g.project.items = [];
  g.project.armed = false;
  g.project.paused = false;
  g.projectBlocked = null;
  g.addLog('🧹 Project cancelled — parts already built stay.', '#ffb347');
  return true;
}

// ------------------------------------------------------------------ the build step

/**
 * Build one item with the real Workshop primitives, so every layout/access/relocate rule
 * applies and the primitive satisfies the matching project item itself. Returns false
 * with a readable g.projectBlocked when the build is currently impossible.
 */
function buildItem(g: Game, item: ProjectItem): boolean {
  switch (item.kind) {
    case 'module': {
      const site = item.site ?? -1;
      const def = MOD[item.id];
      if (!def || !Number.isInteger(site) || !validSiteFor(g, site, item.id, item.rot ?? 0)) {
        g.projectBlocked = `The planned site for ${def?.name ?? item.id} is no longer free.`;
        return false;
      }
      if (!Workshop.placeModule(g, site, item.id, item.rot ?? 0)) {
        g.projectBlocked = g.lastPlaceError ?? 'That part cannot be built at its planned site.';
        return false;
      }
      return true;
    }
    case 'frame': {
      const F = FRAME[item.id];
      if (!F) { g.projectBlocked = 'That frame is unknown.'; return false; }
      const support = frameSupport(item.id);
      if (g.gridW * g.gridH > support) {
        g.projectBlocked = `The ${F.name} can only carry ${support} tiles; this home is ${g.gridW * g.gridH}.`;
        return false;
      }
      if (!Workshop.buildFrame(g, item.id)) {
        g.projectBlocked = g.lastPlaceError ?? 'That frame cannot be built right now.';
        return false;
      }
      return true;
    }
    case 'loco': {
      if (!LOCO[item.id]) { g.projectBlocked = 'That locomotion is unknown.'; return false; }
      if (!Workshop.buildLoco(g, item.id)) {
        g.projectBlocked = g.lastPlaceError ?? 'That locomotion cannot be built right now.';
        return false;
      }
      return true;
    }
    case 'expand': {
      const dir = item.id === 'h' ? 'h' : 'w';
      if (!canExpand(g, dir)) { g.projectBlocked = growthRefusal(g, dir); return false; }
      if (!Workshop.expand(g, dir)) {
        g.projectBlocked = g.lastPlaceError ?? 'The home cannot grow that way right now.';
        return false;
      }
      return true;
    }
    case 'alcove': {
      if (!canExpand(g, 'alcove')) { g.projectBlocked = growthRefusal(g, 'alcove'); return false; }
      if (!Workshop.expandAlcove(g)) {
        g.projectBlocked = g.lastPlaceError ?? 'The alcove cannot be built right now.';
        return false;
      }
      return true;
    }
  }
}

/**
 * The crew build step — called from Game.update and from the one offline path. Builds
 * every affordable item in order in this one call (no timer, no second queue). Stops
 * silently when the next item is simply unaffordable (the autopilot is gathering); keeps
 * the item and records a readable g.projectBlocked when its site or growth is no longer
 * possible. Disarms exactly once when the list runs empty.
 */
export function updateProject(g: Game): { built: ProjectItem[]; finished: boolean; blocked: string | null } {
  const built: ProjectItem[] = [];
  if (!projectActive(g)) return { built, finished: false, blocked: g.projectBlocked };
  while (built.length < 64 && g.project.items.length > 0) {
    const item = g.project.items[0];
    const cost = derivedCost(g, item, g.gridW, g.gridH, g.frame);
    if (!cost) {
      g.projectBlocked = item.kind === 'expand' || item.kind === 'alcove'
        ? growthRefusal(g, item.kind === 'alcove' ? 'alcove' : (item.id === 'h' ? 'h' : 'w'))
        : 'That addition is no longer possible.';
      break;
    }
    if (!g.canAfford(cost)) { g.projectBlocked = null; break; } // waiting for the gather — silent
    const label = projectLabel(g, item);
    if (!buildItem(g, item)) break; // buildItem recorded a readable g.projectBlocked
    // The primitive satisfied the matching item; as a fallback, drop the attempted one.
    const at = g.project.items.indexOf(item);
    if (at >= 0) g.project.items.splice(at, 1);
    built.push(item);
    g.buildSerial++;
    g.buildFx.push({ kind: item.kind, id: item.id, site: item.site, rot: item.rot, t: 1.1, life: 1.1 });
    g.addLog(`🔨 The crew built ${label}.`, '#ffd166');
    if (item.kind === 'module' && item.site !== undefined) {
      const p = g.cellLocal(item.site);
      const w = g.toWorld(p.x, p.y);
      g.burst(w.x, w.y, 8, ['#ffd166', '#fff3b0', '#e8dcc0', '#c2a878'], 42, 0.6, 1.4);
    }
    g.projectBlocked = null;
  }
  if (g.project.items.length === 0 && g.project.armed) {
    g.project.armed = false;
    g.project.paused = false;
    g.projectBlocked = null;
    g.addLog('🔨 Project complete. The home is everything you planned.', '#2ecc71');
    return { built, finished: true, blocked: null };
  }
  return { built, finished: false, blocked: g.projectBlocked };
}

/**
 * Remove the first matching planned item: kind+id, and for modules the exact site when
 * one is given (duplicates never remove the wrong ghost). Used by the Workshop
 * primitives and town work orders, so a direct build satisfies its ghost. Does not
 * change armed/paused and does not log: the next updateProject tick sees the emptied
 * list and completes the project once.
 */
export function satisfyProjectItem(g: Game, kind: ProjectItemKind, id: string, site?: number): boolean {
  const i = g.project.items.findIndex((it) =>
    it.kind === kind && it.id === id && (kind !== 'module' || site === undefined || it.site === site));
  if (i < 0) return false;
  g.project.items.splice(i, 1);
  return true;
}

/**
 * Remap module ghost sites across a deck growth, mirroring fitted parts: width growth
 * shifts ordinary ghosts right by one (mirroring shiftDressingForWidth), while an
 * exterior ghost touching the old rear (west) hull stays at x=0 on the new rear wall;
 * height growth keeps ordinary ghosts in place, while an exterior ghost touching the old
 * bottom (south) hull moves down one row with the new bottom edge. Corners follow both
 * walls. Called before gridW/gridH change, so the old hull contact is still measurable.
 */
export function shiftProjectForExpansion(g: Game, dir: 'w' | 'h'): void {
  for (const it of g.project.items) {
    if (it.kind !== 'module' || it.site === undefined) continue;
    const def = MOD[it.id];
    if (!def) continue;
    const fp = fpOf(def, it.rot ?? 0);
    const target = anchorAfterExpansion(cellX(it.site), cellY(it.site), fp, partSite(def) === 'exterior', dir, g.gridW, g.gridH);
    it.site = cellIndex(target.x, target.y);
  }
}

// ------------------------------------------------------------------ load validation

/**
 * Defensive load for the run save: keep valid shapes only (unknown content ids and
 * malformed items are dropped, module sites need not be currently free — blocked items
 * stay), coerce armed/paused booleans, and never throw.
 */
export function validateProject(_g: Game, raw: unknown): Project {
  const out: Project = { items: [], armed: false, paused: false };
  if (!raw || typeof raw !== 'object') return out;
  const p = raw as Partial<Project>;
  const items = Array.isArray(p.items) ? p.items : [];
  for (const rawItem of items.slice(0, MAX_ITEMS)) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const it = rawItem as Partial<ProjectItem>;
    if (typeof it.id !== 'string') continue;
    switch (it.kind) {
      case 'module': {
        if (!MOD[it.id]) continue;
        if (typeof it.site !== 'number' || !Number.isInteger(it.site) || it.site < 0 || it.site >= GRID_MAX_W * GRID_MAX_H) continue;
        const rot = typeof it.rot === 'number' && it.rot >= 0 && it.rot <= 3 ? Math.floor(it.rot) : 0;
        out.items.push({ kind: 'module', id: it.id, site: it.site, rot });
        break;
      }
      case 'frame': if (FRAME[it.id]) out.items.push({ kind: 'frame', id: it.id }); break;
      case 'loco': if (LOCO[it.id]) out.items.push({ kind: 'loco', id: it.id }); break;
      case 'expand': if (it.id === 'w' || it.id === 'h') out.items.push({ kind: 'expand', id: it.id }); break;
      case 'alcove': if (it.id === 'alcove') out.items.push({ kind: 'alcove', id: it.id }); break;
    }
  }
  out.armed = p.armed === true;
  out.paused = out.armed && p.paused === true;
  return out;
}
