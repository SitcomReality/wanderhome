// Completion flourish: the once-per-run "network live" celebration when a network closes.
// The title preview never celebrates or records a network (guarded on g.legacyOn).
import type { Game } from '../../../engine';
import { GRID_MAX_W } from '../../../../content/index';
import { sfx } from '../../../sfx';
import type { NetComponent, NetMedia, NetworkSummary, NetworkTopology } from './topology';
import { layoutOf } from './partState';

function celebrate(g: Game, comp: NetComponent, media: NetMedia): void {
  const label = media === 'power' ? 'power' : media === 'heat' ? 'heat' : 'fuel';
  g.addLog(`✨ The deck hums — the ${label} network is live.`, '#7fe3d4');
  g.popup(g.v.x, g.v.y - g.hh - 12, 'NETWORK LIVE', '#7fe3d4');
  g.shake(1.4);
  sfx('zap', 0.55);
  sfx('pop', 1.1);
  g.flourishT = 2.6;
  // Lamp wake order runs left-to-right across the deck (stride = GRID_MAX_W).
  g.flourishCells = comp.anchors.slice().sort((a, b) => (a % GRID_MAX_W) - (b % GRID_MAX_W) || a - b);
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

// ---------------- 5. completion flourish (once per network per run) ----------------

/** Detect freshly closed networks and celebrate each once per run. */
export function completionFlourish(g: Game, topo: NetworkTopology, summary: NetworkSummary): void {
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
