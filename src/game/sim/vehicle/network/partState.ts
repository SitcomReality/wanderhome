// Shared machine-network state helpers and constants for the per-tick solve passes in this
// directory (power, fuel, heat). Extracted verbatim from the old machines.ts solve.
import type { Game } from '../../../engine';
import type { ModuleDef, PowerTier } from '../../../../content/types';
import {
  componentBufferTotals,
  type NetMedia, type NetworkPartStatus, type NetSeverity,
  type NetworkSummary, type NetworkTopology,
} from './topology';
import type { Layout } from '../layout';

/** Share of total mass the helm keeps before lower-priority consumers get power. */
export const TRACTION_RESERVE = 0.34;
/** Maximum power-per-mass the drivetrain can ever convert into speed (matches the old speed cap). */
export const TRACTION_MAX = 2.9;
/** Default efficiency of a network-aware consumer that is not coupled to anything. */
export const STANDALONE_BASELINE = 0.8;

/**
 * Per-tick state shared by the power, fuel and heat passes. solve.ts builds it once per
 * tick with the same locals the old monolithic solveNetworks kept in scope.
 */
export interface SolveCtx {
  g: Game;
  topo: NetworkTopology;
  layout: Layout;
  /** False on the title preview: network buffers and one-shot guards stay read-only. */
  live: boolean;
  summary: NetworkSummary;
  moving: boolean;
  dt: number;
  sun: number;
  wind: number;
  mass: number;
  fuelRequested: Map<number, number>;
  fuelUsed: Map<number, number>;
  fuelGotByAnchor: Map<number, number>;
  fuelNeedByAnchor: Map<number, number>;
  /** Producers that drew their fuel from network buffers this tick. */
  usedNetFuel: Set<number>;
  runningByProducer: Map<number, boolean>;
  powerProducersByComp: Map<number, { idx: number; name: string; out: number; starved: boolean }[]>;
  powerSupplyByComp: Map<number, number>;
  /** Accumulated by generatePower, consumed by allocatePower. */
  totalPowerSupply: number;
  legacyPowerSupply: number;
}

export function layoutOf(g: Game): Layout {
  return g.layoutCache ?? g.recomputeLayout();
}

export function setStatus(g: Game, idx: number, media: NetMedia, status: NetworkPartStatus): void {
  let p = g.network.parts[idx];
  if (!p) { p = {}; g.network.parts[idx] = p; }
  p[media] = status;
}

export function tierOf(def: ModuleDef): PowerTier | null {
  if (def.powerTier) return def.powerTier;
  if (def.shield) return 'shield';
  if (def.weapon) return 'weapon';
  if (def.harvest) return 'tool';
  if (def.process) return 'process';
  if (def.powerDraw !== undefined && def.powerDraw > 0) return 'comfort';
  return null;
}

/** Active power draw for a consumer part (0 when it has no draw annotation). */
export function powerDemandOf(def: ModuleDef, tier: PowerTier): number {
  if (def.powerDraw !== undefined) return Math.max(0, def.powerDraw);
  if (tier === 'tool') return Math.max(0, def.harvest?.power ?? 0);
  if (tier === 'shield') return def.power && def.power < 0 ? -def.power : 0;
  if (tier === 'weapon') return def.power && def.power < 0 ? -def.power : 0;
  return 0;
}

/** Is this consumer doing work right now? Inactive consumers draw nothing. */
export function powerActive(g: Game, idx: number, def: ModuleDef, tier: PowerTier): boolean {
  if (tier === 'tool') return !!g.harvs.find((h) => h.idx === idx)?.active;
  if (tier === 'weapon') return !!g.weapons.find((w) => w.idx === idx)?.active;
  if (tier === 'shield') return true;
  if (tier === 'process') return processCanRun(g, idx, def);
  if (tier === 'comfort') return true;
  return false;
}

/** Can a processor run this tick (inputs in the hold and room for any piped fuel output)? */
export function processCanRun(g: Game, idx: number, def: ModuleDef): boolean {
  const pr = def.process;
  if (!pr) return false;
  if (!g.canAfford(pr.input)) return false;
  if (processOutputBlocked(g, idx, def)) return false;
  return true;
}

/** Whether the processor's piped fuel output has no room in its network buffers. */
export function processOutputBlocked(g: Game, idx: number, def: ModuleDef): boolean {
  const pr = def.process;
  const fuelOut = pr?.output?.fuel ?? 0;
  if (fuelOut <= 0) return false;
  const topo = g.st.network;
  if (!topo || !topo.connected.fuel.has(idx)) return false;
  const ci = topo.componentOf.fuel.get(idx);
  if (ci === undefined) return false;
  const comp = topo.components.fuel[ci];
  if (!comp) return false;
  const layout = layoutOf(g);
  const totals = componentBufferTotals('fuel', comp, layout, g.mediaBuffers);
  if (totals.capacity <= 0) return false; // no store at all: fall back to the hold
  return totals.capacity - totals.stored < fuelOut - 1e-9;
}

/** Apply the current per-part factor (default 1) for a medium. */
export function partFactor(g: Game, idx: number, media: NetMedia): number {
  const f = g.network.parts[idx]?.[media]?.factor;
  return f === undefined ? 1 : f;
}

export function setPowerStatus(g: Game, idx: number, factor: number, status: string, severity: NetSeverity, extra?: Partial<NetworkPartStatus>): void {
  setStatus(g, idx, 'power', { media: 'power', factor, status, severity, ...extra });
}

export function maxProducer(producers: { idx: number; name: string; out: number; starved: boolean }[]): { idx: number; name: string; out: number; starved: boolean } | null {
  if (!producers.length) return null;
  const starved = producers.find((p) => p.starved && p.out <= 0);
  if (starved) return starved;
  return producers.reduce((a, b) => (b.out > a.out ? b : a), producers[0]);
}
