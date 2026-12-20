// Power passes of the machine-network solve: supply generation with fuel burn (section 1)
// and priority allocation per component (section 2). Extracted verbatim from machines.ts.
import { RES_INFO } from '../../../../content/index';
import type { ModuleDef, PowerTier } from '../../../../content/types';
import {
  componentBufferTotals, drainComponent,
  type NetSeverity, type NetworkComponentView,
} from './topology';
import {
  maxProducer, powerActive, powerDemandOf, setPowerStatus, tierOf,
  STANDALONE_BASELINE, TRACTION_MAX, TRACTION_RESERVE, type SolveCtx,
} from './partState';

const TIERS: Exclude<PowerTier, 'traction'>[] = ['shield', 'weapon', 'tool', 'process', 'comfort'];

/** Section 1 of the old solve: generate power supply (and burn fuel). */
export function generatePower(ctx: SolveCtx): void {
  const { g, topo, layout, live, moving, dt, sun, wind } = ctx;
  const { fuelRequested, fuelUsed, fuelGotByAnchor, fuelNeedByAnchor, usedNetFuel, runningByProducer } = ctx;
  const { powerProducersByComp, powerSupplyByComp } = ctx;
  const st = g.st;
  let totalPowerSupply = 0;
  let legacyPowerSupply = 0;

  // ---------------- 1. generate power supply (and burn fuel) ----------------
  for (const a of layout.anchors) {
    const def = a.def;
    if (!def.power || def.power <= 0) continue;
    const e = st.cells.get(a.idx);
    let out = 0;
    let starved = false;
    let running = false;
    if (def.solar) {
      out = def.power * (e?.power ?? 1) * Math.max(0.1, sun);
      running = true;
    } else if (def.sail) {
      out = def.power * (e?.power ?? 1) * wind;
      running = true;
    } else if (def.burns) {
      const need = def.burns.rate * (e?.burn ?? 1) * dt * (moving ? 1 : 0.15);
      const res = def.burns.res;
      const fuelCi = res === 'fuel' ? topo.componentOf.fuel.get(a.idx) : undefined;
      let usedNetwork = false;
      if (res === 'fuel' && fuelCi !== undefined && topo.connected.fuel.has(a.idx)) {
        const comp = topo.components.fuel[fuelCi];
        const totals = comp ? componentBufferTotals('fuel', comp, layout, g.mediaBuffers) : { stored: 0, capacity: 0 };
        if (totals.capacity > 0 && comp) {
          usedNetwork = true;
          usedNetFuel.add(a.idx);
          fuelRequested.set(fuelCi, (fuelRequested.get(fuelCi) ?? 0) + need);
          let got = Math.min(totals.stored, need);
          if (live && got > 0) got = drainComponent('fuel', comp, layout, g.mediaBuffers, got);
          fuelUsed.set(fuelCi, (fuelUsed.get(fuelCi) ?? 0) + got);
          fuelGotByAnchor.set(a.idx, got);
          fuelNeedByAnchor.set(a.idx, need);
          if (need > 0) out = def.power * (e?.power ?? 1) * (got / need);
          if (got < need - 1e-9) starved = true;
          running = out > 0;
        }
      }
      if (!usedNetwork) {
        if (g.res[res] >= need && g.res[res] > 0) {
          g.res[res] -= need;
          out = def.power * (e?.power ?? 1);
          running = true;
          fuelGotByAnchor.set(a.idx, need);
          fuelNeedByAnchor.set(a.idx, need);
        } else {
          starved = true;
          fuelGotByAnchor.set(a.idx, 0);
          fuelNeedByAnchor.set(a.idx, need);
        }
      }
    } else {
      out = def.power * (e?.power ?? 1);
      running = true;
    }
    if (starved) {
      const fuelName = def.burns ? RES_INFO[def.burns.res]?.name ?? def.burns.res : '';
      g.starved.push(fuelName ? `${def.name} (${fuelName})` : def.name);
    }
    runningByProducer.set(a.idx, running);
    totalPowerSupply += out;
    const ci = topo.componentOf.power.get(a.idx);
    if (ci !== undefined) {
      powerSupplyByComp.set(ci, (powerSupplyByComp.get(ci) ?? 0) + out);
      const list = powerProducersByComp.get(ci);
      const entry = { idx: a.idx, name: def.name, out, starved };
      if (list) list.push(entry); else powerProducersByComp.set(ci, [entry]);
    } else {
      legacyPowerSupply += out;
    }
  }
  ctx.totalPowerSupply = totalPowerSupply;
  ctx.legacyPowerSupply = legacyPowerSupply;
}

/** Section 2 of the old solve: power allocation per component, traction and shield. */
export function allocatePower(ctx: SolveCtx): void {
  const { g, topo, layout, summary, moving, mass } = ctx;
  const { powerProducersByComp, powerSupplyByComp } = ctx;
  const totalPowerSupply = ctx.totalPowerSupply;
  const legacyPowerSupply = ctx.legacyPowerSupply;

  // ---------------- 2. power allocation per component ----------------
  const cockpit = layout.anchors.find((a) => a.id === 'cockpit');
  const cockpitComp = cockpit ? topo.componentOf.power.get(cockpit.idx) : undefined;
  const demandByComp = new Map<number, { idx: number; def: ModuleDef; tier: PowerTier; demand: number; active: boolean }[]>();

  for (const a of layout.anchors) {
    const def = a.def;
    const tier = tierOf(def);
    if (!tier || tier === 'traction') continue;
    // Parts with no power ports are legacy: they keep working at full rate.
    if (!topo.componentOf.power.has(a.idx)) continue;
    const demand = powerDemandOf(def, tier);
    if (demand <= 0) continue;
    const active = powerActive(g, a.idx, def, tier);
    if (topo.connected.power.has(a.idx)) {
      const ci = topo.componentOf.power.get(a.idx);
      if (ci === undefined) continue;
      const list = demandByComp.get(ci);
      const entry = { idx: a.idx, def, tier, demand, active };
      if (list) list.push(entry); else demandByComp.set(ci, [entry]);
    } else {
      // Network-aware but not coupled to anything: standalone baseline.
      const factor = def.standalone === undefined ? STANDALONE_BASELINE : Math.max(0, Math.min(1, def.standalone));
      setPowerStatus(g, a.idx, factor, 'standalone mode — connect for full rate', active ? 'warn' : 'idle');
    }
  }

  let deliveredTraction = 0;
  if (cockpit && cockpitComp === undefined) {
    // Legacy cockpit without power ports: the old global pool still drives the helm.
    deliveredTraction = legacyPowerSupply;
    if (moving) deliveredTraction = Math.min(legacyPowerSupply, mass * TRACTION_MAX);
  }
  const componentViews: NetworkComponentView[] = [];
  let powerDemandTotal = 0;

  for (let ci = 0; ci < topo.components.power.length; ci++) {
    const comp = topo.components.power[ci];
    const supply = powerSupplyByComp.get(ci) ?? 0;
    const consumers = demandByComp.get(ci) ?? [];
    const isCockpitComp = cockpitComp === ci;
    const activeConsumers = consumers.filter((c) => c.active);
    const consumerDemandTotal = activeConsumers.reduce((a, c) => a + c.demand, 0);
    const reserve = isCockpitComp && moving ? mass * TRACTION_RESERVE : 0;
    const maxTraction = isCockpitComp && moving ? mass * TRACTION_MAX : 0;
    const demandTotal = reserve + consumerDemandTotal;

    let avail = supply;
    let delivered = 0;
    if (isCockpitComp) {
      const base = Math.min(avail, reserve);
      delivered += base;
      avail -= base;
    }
    for (const tier of TIERS) {
      const tierConsumers = activeConsumers.filter((c) => c.tier === tier);
      if (!tierConsumers.length) continue;
      const tierDemand = tierConsumers.reduce((a, c) => a + c.demand, 0);
      if (tierDemand <= 0) continue;
      const used = Math.min(avail, tierDemand);
      avail -= used;
      const factor = tierDemand > 0 ? used / tierDemand : 0;
      for (const c of tierConsumers) {
        // The factor is stored now and applied on the coming tick.
        const st = factor >= 0.999 ? 'running' : factor > 0.01 ? 'throttled' : 'network connected, not enough power';
        const severity: NetSeverity = factor >= 0.999 ? 'ok' : factor > 0.01 ? 'warn' : 'bad';
        setPowerStatus(g, c.idx, factor, st, severity);
      }
    }
    if (isCockpitComp) {
      const extra = Math.min(avail, Math.max(0, maxTraction - delivered));
      delivered += extra;
      avail -= extra;
    }
    deliveredTraction += delivered;

    // Inactive consumers / ones without an allocation: leave them idle with full headroom.
    for (const c of consumers) {
      if (!c.active) {
        setPowerStatus(g, c.idx, 1, 'idle', 'idle');
      } else if (!activeConsumers.includes(c)) {
        setPowerStatus(g, c.idx, 0, 'network connected, not enough power', 'bad');
      }
    }

    const producers = powerProducersByComp.get(ci) ?? [];
    const bottleneckProducer = demandTotal > supply + 1e-6 ? maxProducer(producers) : null;
    let bottleneck = '';
    if (bottleneckProducer) bottleneck = bottleneckProducer.name;
    else if (demandTotal > supply + 1e-6 && !producers.length) bottleneck = 'No power source';

    // Producer statuses.
    for (const p of producers) {
      if (p.starved && p.out <= 1e-9) setPowerStatus(g, p.idx, 1, 'starved — no fuel', 'bad');
      else if (p.starved) setPowerStatus(g, p.idx, 1, 'throttled — low fuel', 'warn');
      else if (p.out <= 1e-9) setPowerStatus(g, p.idx, 1, 'standby', 'idle');
      else if (!topo.connected.power.has(p.idx) && !isCockpitComp) setPowerStatus(g, p.idx, 1, 'running — not connected', 'warn');
      else setPowerStatus(g, p.idx, 1, 'running', 'ok');
    }
    // Conduits and any other power-port parts without a role.
    for (const idx of comp.anchors) {
      const a2 = layout.anchorByIdx.get(idx);
      if (!a2) continue;
      if (summary.parts[idx]?.power) continue;
      const connected = topo.connected.power.has(idx);
      setPowerStatus(g, idx, 1, connected ? 'connected' : 'unconnected', connected ? 'ok' : 'idle');
    }

    powerDemandTotal += demandTotal;
    const throttle = demandTotal > 0 ? Math.min(1, supply / demandTotal) : 1;
    if (comp.joints.length > 0 || isCockpitComp) {
      componentViews.push({
        id: comp.id, media: 'power', anchors: comp.anchors.slice(), joints: comp.joints.slice(),
        supply, demand: demandTotal, stored: 0, capacity: 0, throttle,
        bottleneck, bottleneckIdx: bottleneckProducer ? bottleneckProducer.idx : null,
      });
    }
  }
  // Power components that exist only on paper (none?). A legacy cockpit with no ports:
  if (cockpit && cockpitComp === undefined) {
    // no network component; keep the helm moving from the global pool.
  }

  summary.power.supply = totalPowerSupply;
  summary.power.demand = powerDemandTotal;
  summary.power.throttle = powerDemandTotal > 0 ? Math.min(1, summary.power.supply / summary.power.demand) : 1;
  summary.power.components = componentViews;
  const worstPower = componentViews.filter((c) => c.bottleneck).sort((a, b) => a.throttle - b.throttle)[0];
  if (worstPower) { summary.power.bottleneck = worstPower.bottleneck; summary.power.bottleneckIdx = worstPower.bottleneckIdx; }
  else if (summary.power.demand > summary.power.supply + 1e-6) summary.power.bottleneck = 'No power source';

  g.tractionPower = deliveredTraction;
  g.power = totalPowerSupply;
  // Shield effectiveness follows delivered power (a starved shield is effectively down).
  {
    let totalShield = 0, effectiveShield = 0;
    for (const a of layout.anchors) {
      if (!a.def.shield) continue;
      const f = summary.parts[a.idx]?.power?.factor ?? 1;
      totalShield += a.def.shield;
      effectiveShield += a.def.shield * f;
    }
    g.shieldPower = totalShield > 0 ? effectiveShield / totalShield : 1;
  }
}
