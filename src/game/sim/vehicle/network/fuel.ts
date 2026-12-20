// Fuel pass of the machine-network solve: per-component fuel summary and fuel part
// statuses (section 3). Extracted verbatim from machines.ts.
import { bufferCapacity, componentBufferTotals, type NetworkComponentView } from './topology';
import { processCanRun, processOutputBlocked, setStatus, type SolveCtx } from './partState';

/** Section 3 of the old solve: fuel-network summary + part statuses. */
export function summarizeFuel(ctx: SolveCtx): void {
  const { g, topo, layout, summary, moving } = ctx;
  const { fuelRequested, fuelUsed, fuelGotByAnchor, fuelNeedByAnchor, usedNetFuel } = ctx;
  const st = g.st;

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
}
