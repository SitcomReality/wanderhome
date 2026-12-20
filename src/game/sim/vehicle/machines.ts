// M5 machine networks, per-tick solve. Topology lives in network.ts (pure, cached in
// Stats.network). This module turns it into live supply/demand allocation for power, heat
// and liquid fuel, updates stored buffers, and fills the NetworkSummary used by the HUD,
// Inspector and the Workshop overlay. It runs once per simulation tick from the old
// livePower call site and is linear in part count.
import type { Game } from '../../engine';
import type { ModuleDef, PowerTier } from '../../../content/types';
import { RES_INFO } from '../../../content/index';
import { sfx } from '../../sfx';
import {
  bufferCapacity, componentBufferTotals, drainComponent, sanitizeBuffers,
  type NetComponent, type NetMedia, type NetworkComponentView,
  type NetworkMediaSummary, type NetworkPartStatus, type NetworkSummary, type NetSeverity,
  emptyNetworkSummary,
} from './network';
import type { Layout } from './layout';

/** Share of total mass the helm keeps before lower-priority consumers get power. */
export const TRACTION_RESERVE = 0.34;
/** Maximum power-per-mass the drivetrain can ever convert into speed (matches the old speed cap). */
export const TRACTION_MAX = 2.9;
/** Default efficiency of a network-aware consumer that is not coupled to anything. */
export const STANDALONE_BASELINE = 0.8;

const TIERS: Exclude<PowerTier, 'traction'>[] = ['shield', 'weapon', 'tool', 'process', 'comfort'];

function layoutOf(g: Game): Layout {
  return g.layoutCache ?? g.recomputeLayout();
}

function setStatus(g: Game, idx: number, media: NetMedia, status: NetworkPartStatus): void {
  let p = g.network.parts[idx];
  if (!p) { p = {}; g.network.parts[idx] = p; }
  p[media] = status;
}

function tierOf(def: ModuleDef): PowerTier | null {
  if (def.powerTier) return def.powerTier;
  if (def.shield) return 'shield';
  if (def.weapon) return 'weapon';
  if (def.harvest) return 'tool';
  if (def.process) return 'process';
  if (def.powerDraw !== undefined && def.powerDraw > 0) return 'comfort';
  return null;
}

/** Active power draw for a consumer part (0 when it has no draw annotation). */
function powerDemandOf(def: ModuleDef, tier: PowerTier): number {
  if (def.powerDraw !== undefined) return Math.max(0, def.powerDraw);
  if (tier === 'tool') return Math.max(0, def.harvest?.power ?? 0);
  if (tier === 'shield') return def.power && def.power < 0 ? -def.power : 0;
  if (tier === 'weapon') return def.power && def.power < 0 ? -def.power : 0;
  return 0;
}

/** Is this consumer doing work right now? Inactive consumers draw nothing. */
function powerActive(g: Game, idx: number, def: ModuleDef, tier: PowerTier): boolean {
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

function setPowerStatus(g: Game, idx: number, factor: number, status: string, severity: NetSeverity, extra?: Partial<NetworkPartStatus>): void {
  setStatus(g, idx, 'power', { media: 'power', factor, status, severity, ...extra });
}

function maxProducer(producers: { idx: number; name: string; out: number; starved: boolean }[]): { idx: number; name: string; out: number; starved: boolean } | null {
  if (!producers.length) return null;
  const starved = producers.find((p) => p.starved && p.out <= 0);
  if (starved) return starved;
  return producers.reduce((a, b) => (b.out > a.out ? b : a), producers[0]);
}

// ---------------------------------------------------------------- completion flourish

function celebrate(g: Game, comp: NetComponent, media: NetMedia): void {
  const label = media === 'power' ? 'power' : media === 'heat' ? 'heat' : 'fuel';
  g.addLog(`✨ The deck hums — the ${label} network is live.`, '#7fe3d4');
  g.popup(g.v.x, g.v.y - g.hh - 12, 'NETWORK LIVE', '#7fe3d4');
  g.shake(1.4);
  sfx('zap', 0.55);
  sfx('pop', 1.1);
  g.flourishT = 2.6;
  g.flourishCells = comp.anchors.slice().sort((a, b) => (a % 7) - (b % 7) || a - b);
  const layout = layoutOf(g);
  for (const idx of comp.anchors.slice(0, 6)) {
    const p = layout.anchorByIdx.get(idx);
    if (!p) continue;
    const lp = g.cellLocal(idx);
    const w = g.toWorld(lp.x, lp.y);
    g.burst(w.x, w.y, 6, ['#7fe3d4', '#fff3b0', '#ffd166'], 40, 0.6, 1.4);
  }
  // The cat is startled by the lamps waking down the deck.
  if (g.cat.ready) {
    g.cat.alertT = Math.max(g.cat.alertT, 1.2);
    g.cat.bubble = '!';
    g.cat.bubbleT = 1.2;
  }
}

function noteNetworkClosed(g: Game, topoSignatures: { sig: string; comp: NetComponent; media: NetMedia }[]): void {
  if (!g.legacyOn) return; // the title preview never celebrates or records a network
  for (const n of topoSignatures) {
    if (g.networkSeen.includes(n.sig)) continue;
    g.networkSeen.push(n.sig);
    if (g.networkSeen.length > 64) g.networkSeen.shift();
    celebrate(g, n.comp, n.media);
    break; // one flourish at a time; the next network gets its moment on a later tick
  }
}

// ---------------------------------------------------------------- the solve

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

  // ---------------- 3. fuel-network summary + part statuses ----------------
  {
    const comps = topo.components.fuel;
    const views: NetworkComponentView[] = [];
    let totalSupplyRate = 0, totalDemandRate = 0, totalStored = 0, totalCapacity = 0;
    for (let ci = 0; ci < comps.length; ci++) {
      const comp = comps[ci];
      const totals = componentBufferTotals('fuel', comp, layout, g.mediaBuffers);
      let supplyRate = 0, demandRate = 0;
      let fuelOutFull = false;
      for (const idx of comp.anchors) {
        const a = layout.anchorByIdx.get(idx);
        if (!a) continue;
        const def = a.def;
        const connected = topo.connected.fuel.has(idx);
        const e = st.cells.get(idx);
        if (def.process?.output?.fuel && connected && totals.capacity > 0) {
          const nominal = (def.process.output.fuel / Math.max(0.001, def.process.every));
          if (processCanRun(g, idx, def)) {
            const pf = summary.parts[idx]?.power?.factor ?? 1;
            const hf = summary.parts[idx]?.heat?.factor ?? 1;
            supplyRate += nominal * pf * hf;
          } else if (processOutputBlocked(g, idx, def)) {
            fuelOutFull = true;
          }
        }
        if ((def.power ?? 0) > 0 && def.burns?.res === 'fuel' && usedNetFuel.has(idx)) {
          demandRate += def.burns.rate * (e?.burn ?? 1) * (moving ? 1 : 0.15);
        }
      }
      const used = fuelUsed.get(ci) ?? 0;
      const requested = fuelRequested.get(ci) ?? 0;
      const throttle = requested > 0 ? Math.max(0, Math.min(1, used / requested)) : 1;
      let bottleneck = '';
      let bottleneckIdx: number | null = null;
      if (requested > used + 1e-9) {
        if (totals.stored <= 1e-6) {
          // Empty tank: name the fuel maker or the lack of one.
          const makers = comp.anchors
            .map((idx) => ({ idx, a: layout.anchorByIdx.get(idx) }))
            .filter((x) => x.a?.def.process?.output?.fuel);
          if (makers.length) {
            const waiting = makers.find((m) => !processCanRun(g, m.idx, m.a!.def));
            const named = waiting ?? makers.reduce((best, m) => {
              const rate = (m.a!.def.process?.output?.fuel ?? 0) / Math.max(0.001, m.a!.def.process?.every ?? 1);
              const bestRate = (best.a!.def.process?.output?.fuel ?? 0) / Math.max(0.001, best.a!.def.process?.every ?? 1);
              return rate > bestRate ? m : best;
            }, makers[0]);
            bottleneck = named.a!.def.name;
            bottleneckIdx = named.idx;
          } else {
            bottleneck = 'No fuel source';
          }
        } else { bottleneck = 'Tank draining'; }
      }
      if (!bottleneck && fuelOutFull) {
        const full = comp.anchors.map((idx) => layout.anchorByIdx.get(idx)).find((a) => a && a.def.buffers?.fuel && (g.mediaBuffers[a.idx]?.fuel ?? 0) >= bufferCapacity(a.def, 'fuel') - 1e-6);
        if (full) { bottleneck = `${full.def.name} full`; bottleneckIdx = full.idx; }
      }
      if (comp.joints.length > 0 || totals.capacity > 0) {
        views.push({
          id: comp.id, media: 'fuel', anchors: comp.anchors.slice(), joints: comp.joints.slice(),
          supply: supplyRate, demand: demandRate, stored: totals.stored, capacity: totals.capacity, throttle,
          bottleneck, bottleneckIdx,
        });
      }
      totalSupplyRate += supplyRate; totalDemandRate += demandRate; totalStored += totals.stored; totalCapacity += totals.capacity;

      // Part statuses (fuel): conduits/buffers first, engines and fuel makers last.
      for (const idx of comp.anchors) {
        const a = layout.anchorByIdx.get(idx);
        if (!a) continue;
        const def = a.def;
        if (!(def.ports ?? []).some((p) => p.media === 'fuel')) continue;
        const connected = topo.connected.fuel.has(idx);
        if (!summary.parts[idx]?.fuel) {
          if (bufferCapacity(def, 'fuel') > 0) {
            const cur = g.mediaBuffers[idx]?.fuel ?? 0;
            const cap = bufferCapacity(def, 'fuel');
            setStatus(g, idx, 'fuel', {
              media: 'fuel', factor: 1,
              status: `fuel ${Math.round(cur)}/${cap}`,
              severity: cur <= 1e-6 ? 'warn' : cur >= cap - 1e-6 ? 'warn' : 'ok',
              stored: cur, capacity: cap,
            });
          } else {
            setStatus(g, idx, 'fuel', {
              media: 'fuel', factor: 1,
              status: connected ? 'connected' : 'unconnected',
              severity: connected ? 'ok' : 'idle',
            });
          }
        }
      }
      for (const idx of comp.anchors) {
        const a = layout.anchorByIdx.get(idx);
        if (!a) continue;
        const def = a.def;
        const connected = topo.connected.fuel.has(idx);
        if ((def.power ?? 0) > 0 && def.burns?.res === 'fuel') {
          if (usedNetFuel.has(idx)) {
            const need = fuelNeedByAnchor.get(idx) ?? 0;
            const got = fuelGotByAnchor.get(idx) ?? 0;
            if (need > 0 && got <= 1e-9) {
              setStatus(g, idx, 'fuel', { media: 'fuel', factor: 0, status: 'engine starved of fuel', severity: 'bad' });
            } else if (need > 0 && got < need - 1e-9) {
              setStatus(g, idx, 'fuel', { media: 'fuel', factor: got / need, status: 'engine throttled — low fuel', severity: 'warn' });
            } else if (need > 0) {
              setStatus(g, idx, 'fuel', { media: 'fuel', factor: 1, status: 'fuel flowing', severity: 'ok' });
            }
          } else {
            setStatus(g, idx, 'fuel', {
              media: 'fuel', factor: 1,
              status: topo.connected.fuel.has(idx) ? 'standalone mode — burning from the hold' : 'standalone mode — connect for full rate',
              severity: 'idle',
            });
          }
        } else if (def.process?.output?.fuel) {
          if (!connected) {
            setStatus(g, idx, 'fuel', { media: 'fuel', factor: 1, status: 'standalone — fuel goes to the hold', severity: 'idle' });
          } else if (totals.capacity <= 0) {
            setStatus(g, idx, 'fuel', { media: 'fuel', factor: 1, status: 'no tank — fuel goes to the hold', severity: 'warn' });
          } else if (processOutputBlocked(g, idx, def)) {
            setStatus(g, idx, 'fuel', { media: 'fuel', factor: 0, status: 'output tank full', severity: 'bad' });
          } else if (!g.canAfford(def.process.input)) {
            setStatus(g, idx, 'fuel', { media: 'fuel', factor: 1, status: 'waiting for input', severity: 'warn' });
          } else {
            const pf = summary.parts[idx]?.power?.factor ?? 1;
            const hf = summary.parts[idx]?.heat?.factor ?? 1;
            const factor = Math.min(pf, hf);
            if (factor <= 0.01) {
              setStatus(g, idx, 'fuel', {
                media: 'fuel', factor, status: pf <= 0.01 ? 'waiting for power' : 'waiting for heat', severity: 'bad',
              });
            } else if (factor < 0.999) {
              setStatus(g, idx, 'fuel', { media: 'fuel', factor, status: 'producing fuel — throttled', severity: 'warn' });
            } else {
              setStatus(g, idx, 'fuel', { media: 'fuel', factor, status: 'producing fuel', severity: 'ok' });
            }
          }
        }
      }
    }
    summary.fuel.supply = totalSupplyRate;
    summary.fuel.demand = totalDemandRate;
    summary.fuel.stored = totalStored;
    summary.fuel.capacity = totalCapacity;
    summary.fuel.throttle = totalDemandRate > 0 ? Math.min(1, totalSupplyRate / totalDemandRate) : 1;
    summary.fuel.components = views;
    const worstFuel = views.filter((c) => c.bottleneck).sort((a, b) => a.throttle - b.throttle)[0];
    if (worstFuel) { summary.fuel.bottleneck = worstFuel.bottleneck; summary.fuel.bottleneckIdx = worstFuel.bottleneckIdx; }
  }

  // ---------------- 4. heat allocation per component ----------------
  {
    const comps = topo.components.heat;
    const views: NetworkComponentView[] = [];
    let totalSupply = 0, totalDemand = 0;
    for (let ci = 0; ci < comps.length; ci++) {
      const comp = comps[ci];
      let supply = 0;
      const producers: { idx: number; name: string; out: number }[] = [];
      for (const idx of comp.anchors) {
        const a = layout.anchorByIdx.get(idx);
        if (!a) continue;
        const def = a.def;
        if (!def.heatOutput || def.heatOutput <= 0) continue;
        const running = def.burns ? (runningByProducer.get(idx) ?? false) : true;
        const out = running ? def.heatOutput : 0;
        supply += out;
        if (out > 0) producers.push({ idx, name: def.name, out });
      }
      const consumers: { idx: number; def: ModuleDef; demand: number; active: boolean }[] = [];
      for (const idx of comp.anchors) {
        const a = layout.anchorByIdx.get(idx);
        if (!a) continue;
        const def = a.def;
        if (!def.heatDemand || def.heatDemand <= 0) continue;
        const connected = topo.connected.heat.has(idx);
        let active: boolean;
        if (def.process) {
          const pf = summary.parts[idx]?.power?.factor ?? 1;
          active = pf > 0.01 && processCanRun(g, idx, def);
        } else active = true;
        if (connected) consumers.push({ idx, def, demand: def.heatDemand, active });
        else {
          // No heat network: the familiar local warmth baseline still applies.
          setStatus(g, idx, 'heat', { media: 'heat', factor: 1, status: 'standalone — local warmth only', severity: 'idle' });
        }
      }
      const activeConsumers = consumers.filter((c) => c.active);
      const demand = activeConsumers.reduce((a, c) => a + c.demand, 0);
      const factor = demand > 0 ? Math.min(1, supply / demand) : 1;
      for (const c of activeConsumers) {
        const status = factor >= 0.999 ? 'heated' : factor > 0.01 ? 'heat throttled' : 'no heat';
        const severity: NetSeverity = factor >= 0.999 ? 'ok' : factor > 0.01 ? 'warn' : 'bad';
        setStatus(g, c.idx, 'heat', { media: 'heat', factor, status, severity, demand: c.demand, supply });
      }
      for (const c of consumers) if (!c.active) setStatus(g, c.idx, 'heat', { media: 'heat', factor: 1, status: 'idle', severity: 'idle' });
      for (const idx of comp.anchors) {
        const a = layout.anchorByIdx.get(idx);
        if (!a) continue;
        const def = a.def;
        if (!summary.parts[idx]?.heat && (def.ports ?? []).some((p) => p.media === 'heat')) {
          const connected = topo.connected.heat.has(idx);
          setStatus(g, idx, 'heat', {
            media: 'heat', factor: 1,
            status: connected ? 'connected' : (def.heatOutput ? 'radiating — not ducted' : 'unconnected'),
            severity: connected ? 'ok' : 'idle',
          });
        }
        if (def.heatOutput && def.heatOutput > 0) {
          const running = def.burns ? (runningByProducer.get(idx) ?? false) : true;
          if (!running) setStatus(g, idx, 'heat', { media: 'heat', factor: 1, status: 'no heat — starved', severity: 'bad' });
          else if (!topo.connected.heat.has(idx) || !comp.joints.length) setStatus(g, idx, 'heat', { media: 'heat', factor: 1, status: 'radiating — not ducted', severity: 'idle' });
          else setStatus(g, idx, 'heat', { media: 'heat', factor: 1, status: 'radiating heat', severity: 'ok' });
        }
      }
      let bottleneck = '';
      let bottleneckIdx: number | null = null;
      if (demand > supply + 1e-6) {
        const p = producers.reduce<{ idx: number; name: string; out: number } | null>((b, x) => (!b || x.out > b.out ? x : b), null);
        if (p) { bottleneck = p.name; bottleneckIdx = p.idx; } else bottleneck = 'No heat source';
      }
      if (comp.joints.length > 0) {
        views.push({
          id: comp.id, media: 'heat', anchors: comp.anchors.slice(), joints: comp.joints.slice(),
          supply, demand, stored: 0, capacity: 0, throttle: factor, bottleneck, bottleneckIdx,
        });
      }
      totalSupply += supply; totalDemand += demand;
    }
    summary.heat.supply = totalSupply;
    summary.heat.demand = totalDemand;
    summary.heat.throttle = totalDemand > 0 ? Math.min(1, totalSupply / totalDemand) : 1;
    summary.heat.components = views;
    const worstHeat = views.filter((c) => c.bottleneck).sort((a, b) => a.throttle - b.throttle)[0];
    if (worstHeat) { summary.heat.bottleneck = worstHeat.bottleneck; summary.heat.bottleneckIdx = worstHeat.bottleneckIdx; }
  }

  // ---------------- 5. completion flourish (once per network per run) ----------------
  const closed: { sig: string; comp: NetComponent; media: NetMedia }[] = [];
  for (const media of ['power', 'heat', 'fuel'] as NetMedia[]) {
    for (const comp of topo.components[media]) {
      if (comp.joints.length < 2 || comp.anchors.length < 3) continue;
      const view = summary[media].components.find((c) => c.id === comp.id);
      if (!view) continue;
      const active = media === 'fuel' ? (view.supply > 0 || view.stored > 0) && view.demand > 0 : view.supply > 0 && view.demand > 0;
      if (!active) continue;
      closed.push({ sig: `${media}:${comp.anchors.join('-')}`, comp, media });
    }
  }
  noteNetworkClosed(g, closed);
}

export type { NetworkMediaSummary, NetworkSummary };
