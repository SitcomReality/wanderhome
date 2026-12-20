// M5 machine networks, per-tick solve. Topology lives in network/topology.ts (pure, cached
// in Stats.network). This module turns it into live supply/demand allocation for power,
// heat and liquid fuel, updates stored buffers, and fills the NetworkSummary used by the
// HUD, Inspector and the Workshop overlay. It runs once per simulation tick from the old
// livePower call site and is linear in part count.
import type { Game } from '../../../engine';
import { emptyNetworkSummary, sanitizeBuffers, type NetworkSummary } from './topology';
import { layoutOf, type SolveCtx } from './partState';
import { allocatePower, generatePower } from './power';
import { summarizeFuel } from './fuel';
import { allocateHeat } from './heat';
import { completionFlourish } from './flourish';

export function solveNetworks(g: Game, moving: boolean, dt: number): void {
  const st = g.st;
  const topo = st.network;
  if (!topo) return;
  const layout = layoutOf(g);
  const live = g.legacyOn; // preview is read-only for network buffers and one-shot guards
  if (live) sanitizeBuffers(layout, g.mediaBuffers);
  const summary: NetworkSummary = emptyNetworkSummary();
  g.network = summary;
  g.starved = [];

  const sun = g.daylight();
  const wind = g.wind() * g.openness(g.world.terrainAt(g.v.x, g.v.y));
  const mass = st.weight + g.cargoUsed() * 0.015;
  const fuelRequested = new Map<number, number>();
  const fuelUsed = new Map<number, number>();
  const fuelGotByAnchor = new Map<number, number>();
  const fuelNeedByAnchor = new Map<number, number>();
  const usedNetFuel = new Set<number>();
  const runningByProducer = new Map<number, boolean>();
  const powerProducersByComp = new Map<number, { idx: number; name: string; out: number; starved: boolean }[]>();
  const powerSupplyByComp = new Map<number, number>();
  const ctx: SolveCtx = {
    g, topo, layout, live, summary, moving, dt, sun, wind, mass,
    fuelRequested, fuelUsed, fuelGotByAnchor, fuelNeedByAnchor, usedNetFuel, runningByProducer,
    powerProducersByComp, powerSupplyByComp,
    totalPowerSupply: 0, legacyPowerSupply: 0,
  };

  // 1. generate power supply (and burn fuel)
  generatePower(ctx);
  // 2. power allocation per component
  allocatePower(ctx);
  // 3. fuel-network summary + part statuses
  summarizeFuel(ctx);
  // 4. heat allocation per component
  allocateHeat(ctx);
  // 5. completion flourish (once per network per run)
  completionFlourish(g, topo, summary);
}
