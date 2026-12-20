// Heat pass of the machine-network solve: heat allocation per component and heat part
// statuses (section 4). Extracted verbatim from machines.ts.
import type { ModuleDef } from '../../../../content/types';
import type { NetSeverity, NetworkComponentView } from './topology';
import { processCanRun, setStatus, type SolveCtx } from './partState';

/** Section 4 of the old solve: heat allocation per component. */
export function allocateHeat(ctx: SolveCtx): void {
  const { g, topo, layout, summary } = ctx;
  const { runningByProducer } = ctx;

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
}
