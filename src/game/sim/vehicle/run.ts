// Home Rework M3 Run diagnostic (D8): materialize the current design's ghost additions on a silent
// clone and evaluate it with the real network solver. Run never mutates the real game,
// never logs, plays sound, spends resources, or writes save/networkSeen state — it
// reports the first thing worth fixing and is discarded when the panel closes.
import type { Game } from '../../engine';
import { MOD, RES_LIST } from '../../../content/index';
import { withoutSfx } from '../../sfx';
import { cloneForPreview } from './design';
import { updateProject } from './project';
import { solveNetworks } from './machines';

export type RunMedium = 'power' | 'heat' | 'fuel';

export interface RunProblem {
  media: RunMedium;
  message: string;
  partName: string | null;
  anchor: number | null;
  factor: number | null;
  severity: 'bad' | 'warn';
  overlay: RunMedium;
}

export interface RunMedia {
  media: RunMedium;
  supply: number;
  demand: number;
  throttle: number;
  bottleneck: string;
}

export interface RunReport {
  ok: boolean;
  headline: string;
  problem: RunProblem | null;
  media: RunMedia[];
  ghostCount: number;
  starved: string[];
}

const MEDIA: RunMedium[] = ['power', 'heat', 'fuel'];
const MEDIA_NAME: Record<RunMedium, string> = { power: 'Power', heat: 'Heat', fuel: 'Fuel' };
const SHORT_REASON: Record<RunMedium, string> = { power: 'power is short', heat: 'heat is short', fuel: 'fuel is short' };

const fmt1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

/** The part's display name at an anchor cell, or a generic fallback. */
function partNameAt(g: Game, idx: number): string {
  return MOD[g.grid[idx] ?? '']?.name ?? 'A part';
}

/** Plain-language complaint for a part starved on one medium. */
function partMessage(m: RunMedium, name: string): string {
  if (m === 'heat') return `${name} is cold — heat is short.`;
  if (m === 'fuel') return `${name} is out of fuel.`;
  return `${name} is slow because power is short.`;
}

interface PartFlag { idx: number; name: string; factor: number; severity: 'bad' | 'warn'; status: string }

/** Network part statuses for one medium that are actually struggling (bad/warn, factor < 0.999). */
function strugglingParts(g: Game, m: RunMedium): PartFlag[] {
  const out: PartFlag[] = [];
  for (const key of Object.keys(g.network.parts)) {
    const idx = Number(key);
    const status = g.network.parts[idx]?.[m];
    if (!status || status.factor >= 0.999) continue;
    if (status.severity !== 'bad' && status.severity !== 'warn') continue;
    out.push({ idx, name: partNameAt(g, idx), factor: status.factor, severity: status.severity, status: status.status });
  }
  return out;
}

/**
 * Diagnose the current design (installed parts plus every project ghost). The clone is
 * armed with huge resources, every buildable ghost is materialized through the real
 * build path (so growth remaps sites exactly as a real build would), then the real
 * solver runs. Chooses the first useful problem: the worst shortage ratio, then a bad
 * status, then a warn. The real game is never touched.
 */
export function diagnoseDesign(g: Game): RunReport {
  const c = cloneForPreview(g);
  c.legacyOn = false; // the diagnostic never celebrates or records a network
  for (const r of RES_LIST) c.res[r] = 1e9;
  c.coins = 1e9;
  c.project = { items: c.project.items, armed: true, paused: false };
  withoutSfx(() => {
    // Materialize every buildable ghost; a blocked one is dropped and the rest retried,
    // so the solve sees the design as the crew would actually build it.
    for (let guard = 0; guard < 256 && c.project.items.length > 0; guard++) {
      const before = c.project.items.length;
      updateProject(c);
      if (c.project.items.length === before) c.project.items.shift();
    }
    c.computeStats();
    // A diagnostic asks what the design can do when it is working: tools (the claw) are
    // evaluated as active so a power-starved tool is reported instead of looking idle.
    for (const h of c.harvs) h.active = true;
    for (const w of c.weapons) w.active = true;
    solveNetworks(c, false, 0.05);
  });

  const media: RunMedia[] = MEDIA.map((m) => ({
    media: m,
    supply: c.network[m].supply,
    demand: c.network[m].demand,
    throttle: c.network[m].throttle,
    bottleneck: c.network[m].bottleneck,
  }));

  // Candidates rank 0 = shortage (worst ratio first), 1 = a bad status, 2 = a warn.
  const candidates: { rank: number; tie: number; problem: RunProblem }[] = [];
  for (const m of MEDIA) {
    const s = c.network[m];
    if (s.demand > s.supply + 1e-6) {
      const ratio = s.supply / Math.max(s.demand, 1e-6);
      const worst = strugglingParts(c, m).sort((a, b) => a.factor - b.factor || a.idx - b.idx)[0];
      candidates.push(worst
        ? {
            rank: 0, tie: ratio,
            problem: {
              media: m, message: `${MEDIA_NAME[m]} ${fmt1(s.supply)} / ${fmt1(s.demand)} — ${partMessage(m, worst.name)}`,
              partName: worst.name, anchor: worst.idx, factor: worst.factor,
              severity: worst.factor <= 1e-6 ? 'bad' : 'warn', overlay: m,
            },
          }
        : {
            rank: 0, tie: ratio,
            problem: {
              media: m,
              message: `${MEDIA_NAME[m]} ${fmt1(s.supply)} / ${fmt1(s.demand)} — ${s.bottleneck ? `${s.bottleneck} — ${SHORT_REASON[m]}.` : `${SHORT_REASON[m]}.`}`,
              partName: null, anchor: null, factor: null,
              severity: ratio <= 1e-6 ? 'bad' : 'warn', overlay: m,
            },
          });
    }
    for (const flag of strugglingParts(c, m)) {
      candidates.push({
        rank: flag.severity === 'bad' ? 1 : 2, tie: flag.factor,
        problem: {
          media: m,
          message: s.demand > s.supply + 1e-6
            ? `${MEDIA_NAME[m]} ${fmt1(s.supply)} / ${fmt1(s.demand)} — ${partMessage(m, flag.name)}`
            : `${MEDIA_NAME[m]} ${fmt1(s.supply)} / ${fmt1(s.demand)} — ${flag.name}: ${flag.status}.`,
          partName: flag.name, anchor: flag.idx, factor: flag.factor, severity: flag.severity, overlay: m,
        },
      });
    }
  }
  candidates.sort((a, b) => a.rank - b.rank || a.tie - b.tie);
  const problem = candidates[0]?.problem ?? null;

  if (problem) {
    return { ok: false, headline: problem.message, problem, media, ghostCount: g.project.items.length, starved: c.starved.slice() };
  }
  const parts = MEDIA.map((m) => `${m} ${fmt1(c.network[m].supply)} / ${fmt1(c.network[m].demand)}`).join(', ');
  return {
    ok: true,
    headline: `Nothing to fix — ${parts}.`,
    problem: null,
    media,
    ghostCount: g.project.items.length,
    starved: c.starved.slice(),
  };
}
