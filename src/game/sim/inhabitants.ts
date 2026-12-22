// Small narrative lines drawn from the real driver/cat state : a journal line every so
// often that confirms what the simulation is doing ("found the sun spot by the window",
// "napping by the warm boiler") instead of unrelated random flavour. Purely cosmetic and
// transient; nothing here changes gameplay or feeds needs meters.
import type { Game } from '../engine';
import { skyState } from '../art/palette';
import { collectStations } from './vehicle/stations';
import { cellX, cellY } from './vehicle/layout';

/** Minimal view of the cat state this module reads (the full type lives in sim/cat). */
interface CatView {
  ready: boolean;
  x: number; y: number;
  mode: string;
  onPerch: boolean;
  perchAnchor: number | null;
  perchCell: number | null;
  alertT: number;
}

interface NarrativeState { cd: number; last: string }
const state = new WeakMap<Game, NarrativeState>();

const COLOUR = '#ffe3a3';

function catView(g: Game): CatView | null {
  const cat = (g as unknown as { cat?: CatView }).cat;
  return cat && cat.ready ? cat : null;
}

function stationLabel(g: Game, key: string): string {
  const layout = g.layoutCache;
  if (!layout) return 'spot';
  const spot = collectStations(layout).find((s) => `station:${s.key}` === key);
  return spot ? spot.label.toLowerCase() : 'spot';
}

/** Pick one line from the current driver/cat state, or null when nothing interesting is happening. */
export function narrativeLine(g: Game): string | null {
  const layout = g.layoutCache;
  if (!layout) return null;
  const sky = skyState(g.time);
  const day = sky.daylightVisual;
  const lines: string[] = [];

  // ---- the cat ----
  const cat = catView(g);
  if (cat && cat.alertT <= 0) {
    if (cat.onPerch && cat.perchAnchor !== null) {
      const anchor = layout.anchorByIdx.get(cat.perchAnchor);
      if (anchor) {
        const def = anchor.def;
        const name = def.name.toLowerCase();
        const hot = !!def.tags?.includes('hot') || !!def.burns || def.id === 'hearth';
        // Near a window (within two cells) and daylight -> sun spot. Windows are
        // hull-edge items; compare against the interior cell beside each opening.
        let nearWindow = false;
        if (cat.perchCell !== null) {
          const cx = cellX(cat.perchCell), cy = cellY(cat.perchCell);
          for (const e of layout.windows) {
            if (Math.max(Math.abs(cellX(e.cell) - cx), Math.abs(cellY(e.cell) - cy)) <= 2) { nearWindow = true; break; }
          }
        }
        if (day > 0.5 && nearWindow) lines.push('☀️ The cat found the sun spot by the window.');
        else if (hot) {
          lines.push(cat.mode === 'sleep'
            ? `🐈 Napping by the warm ${name}.`
            : `🐈 The cat is curled up by the warm ${name}.`);
        } else if ((def.height ?? 1) >= 2) {
          lines.push(`🐈 The cat has claimed the top of the ${name}.`);
        }
      }
    } else if (cat.mode === 'groom') {
      lines.push('🐈 The cat is grooming on the deck, thoroughly unbothered.');
    } else if (cat.mode === 'sleep' && day > 0.5) {
      lines.push('🐈 The cat is asleep in a patch of sun.');
    } else if (cat.mode === 'sleep') {
      lines.push('🐈 The cat is asleep on the deck.');
    }
  }

  // ---- the driver ----
  const a = g.av;
  const goal = g.driverGoal;
  if (a.inside && goal && goal.pose !== 'helm') {
    const name = stationLabel(g, goal.key);
    if (goal.pose === 'sit' && goal.vignette === '☕') lines.push('☕ A cup of tea by the window — the road can wait.');
    else if (goal.pose === 'sit' && goal.vignette === '😴') lines.push('😴 A nap in the bunk while the house rests.');
    else if (goal.vignette === '🔥') lines.push(`🔥 Keeping an eye on the warm ${name}.`);
    else if (goal.vignette === '♨️') lines.push(`♨️ The ${name} hums; the kettle is on.`);
    else if (goal.vignette === '🌿') lines.push('🌿 A drink of water for the plants.');
    else if (goal.vignette === '🐈') lines.push('🐈 A quiet moment with the cat.');
    else if (goal.vignette === '🚪' && g.docked) lines.push('🚪 Watching the town from the doorstep.');
  }

  if (!lines.length) return null;
  return lines[Math.floor(Math.random() * lines.length)];
}

/** Debug-only: force one narrative line (used by the physical-agents scenario to prove state-derived text). */
export function forceNarrative(g: Game): string | null {
  const line = narrativeLine(g);
  if (line) g.addLog(line, COLOUR);
  return line;
}

/** Called once per tick; adds an occasional line from the real station/cat state. */
export function updateInhabitants(g: Game, dt: number): void {
  // The title preview has no side effects; the preview game also has legacyOn false.
  if (!g.legacyOn) return;
  let s = state.get(g);
  if (!s) { s = { cd: 40 + Math.random() * 25, last: '' }; state.set(g, s); }
  s.cd -= dt;
  if (s.cd > 0) return;
  s.cd = 38 + Math.random() * 30;
  const line = narrativeLine(g);
  if (!line || line === s.last) return;
  s.last = line;
  g.addLog(line, COLOUR);
}
