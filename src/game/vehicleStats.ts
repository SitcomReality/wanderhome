import { LOCO, FRAME, ModuleDef, Res } from '../content/index';
import { cellX, cellY, cellIndex, computeLayout } from './sim/vehicle/layout';

export interface Note { text: string; good: boolean }
export interface CellEff {
  idx: number; def: ModuleDef; gx: number; gy: number; edge: boolean;
  /** Every grid cell this anchor's footprint covers (M3). */
  cells: number[];
  mul: number; range: number; rate: number; burn: number; power: number; notes: Note[];
}
export interface Stats {
  powerMax: number; weight: number; cargoCap: number; maxHp: number; regen: number; comfort: number;
  spikes: number; magnet: number; shield: number; scare: number; solarMul: number; dps: number; light: number; preserve: boolean;
  cells: Map<number, CellEff>; upkeep: Partial<Record<Res, number>>; cellCount: number;
}

export function computeStats(grid: (string | null)[], gw: number, gh: number, locoId: string, frameId: string, gridRot: Record<number, number> = {}): Stats {
  const frame = FRAME[frameId] ?? FRAME.f_timber;
  const loco = LOCO[locoId] ?? LOCO.wheels;
  const layout = computeLayout(grid, gridRot, gw, gh);
  const cells = new Map<number, CellEff>();
  const s: Stats = {
    // Base hold, not counting crates. The furnished starter has no cargo crate, and the
    // 60 resources a new game starts with must fit with room to spare — cargoFree 0 would
    // stop the autopilot from gathering anything at all.
    powerMax: 0, weight: frame.wpc * gw * gh + loco.weight, cargoCap: 80, maxHp: 60 + frame.hpc * gw * gh + loco.hp, regen: 0.3 + (frame.rpc ?? 0) * gw * gh,
    comfort: frame.comfort ?? 0, spikes: 0, magnet: 40, shield: 0, scare: 0, solarMul: frame.solarMul ?? 1, dps: 0, light: 0, preserve: false,
    cells, upkeep: {}, cellCount: gw * gh,
  };

  for (const a of layout.anchors) {
    const d = a.def;
    const idx = a.idx, gx = a.x, gy = a.y;
    // Unique neighbouring parts across the whole footprint (so a 2×1 machine is not
    // counted as its own neighbour or one neighbour twice).
    const nbIds = new Set<number>();
    for (const c of a.cells) {
      const cx = cellX(c), cy = cellY(c);
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]] as [number, number][]) {
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const owner = layout.occupancy.get(cellIndex(nx, ny));
        if (owner !== undefined && owner !== a.idx) nbIds.add(owner);
      }
    }
    const nb = [...nbIds].map((i) => layout.anchorByIdx.get(i)?.def).filter(Boolean) as ModuleDef[];
    const count = (fn: (m: ModuleDef) => boolean) => nb.filter(fn).length;
    const noisyN = count((m) => !!m.tags?.includes('noisy'));
    const hotN = count((m) => !!m.tags?.includes('hot'));
    const coldN = count((m) => !!m.tags?.includes('cold'));
    const cozyN = count((m) => (m.comfort ?? 0) > 0);
    const plantN = count((m) => m.id === 'plant' || m.id === 'hedge');
    const edge = a.cells.some((c) => {
      const x = cellX(c), y = cellY(c);
      return x === 0 || y === 0 || x === gw - 1 || y === gh - 1;
    });
    const e: CellEff = { idx, def: d, gx, gy, edge, cells: a.cells.slice(), mul: 1, range: 1, rate: 1, burn: 1, power: 1, notes: [] };

    if (d.tags?.includes('edge')) {
      if (edge) e.notes.push({ text: 'Mounted on the hull edge', good: true });
      else {
        if (d.harvest || d.weapon) { e.range = 0.6; e.notes.push({ text: 'Stuck inside the hull: −40% reach', good: false }); }
        if (d.hp && d.hp > 0) { e.mul = 0.5; e.notes.push({ text: 'Inner plating: only half the hull bonus', good: false }); }
        if (d.spikes) e.notes.push({ text: 'Spikes do nothing inside the hull!', good: false });
      }
    }
    if ((d.comfort ?? 0) > 0) {
      let m = 1;
      if (cozyN) { m += 0.25 * cozyN; e.notes.push({ text: `Cozy corner: +${25 * cozyN}% (${cozyN} comfy neighbour${cozyN > 1 ? 's' : ''})`, good: true }); }
      if (hotN && !d.tags?.includes('hot')) { m += 0.2; e.notes.push({ text: 'Toasty warmth: +20%', good: true }); }
      if (noisyN) { m -= 0.4 * noisyN; e.notes.push({ text: `Racket next door: −${40 * noisyN}%`, good: false }); }
      if (d.id === 'library' && noisyN) { m = 0; e.notes.push({ text: "Too noisy to read! (no comfort)", good: false }); }
      e.mul = d.id === 'library' ? Math.max(0, m) : Math.max(0.2, m);
    }
    if (d.process?.heatLoving && hotN) { e.rate = Math.min(2, 1 + 0.5 * hotN); e.notes.push({ text: `Shared heat: ${Math.round(e.rate * 100)}% speed`, good: true }); }
    if (d.weapon && coldN) { e.rate *= 1.25; e.notes.push({ text: 'Coolant nearby: +25% fire rate', good: true }); }
    if (d.burns && d.tags?.includes('hot') && coldN) { e.burn = 0.7; e.notes.push({ text: 'Cooled: burns 30% less fuel', good: true }); }
    if (d.id === 'frost' && hotN) { e.power = 1.3; e.notes.push({ text: 'Heat exchange: +30% power', good: true }); }
    if (d.id === 'hamster' && plantN) { e.power = 1.4; e.notes.push({ text: 'Happy hamster (plants!): +40% power', good: true }); }
    if (d.solar && s.solarMul > 1) { e.power *= s.solarMul; e.notes.push({ text: `Glass dome: ×${s.solarMul} sunlight`, good: true }); }
    if (d.id === 'balloon' && hotN) { e.mul = 1.6; e.notes.push({ text: 'Hot air! +60% lift', good: true }); }
    if (d.id === 'balloon' && noisyN === 0 && hotN === 0) e.notes.push({ text: 'Tip: put something hot next to it for more lift', good: true });
    if (d.tags?.includes('noisy') && cozyN) e.notes.push({ text: 'Noisy: bothering comfy neighbours', good: false });

    cells.set(idx, e);
    s.weight += d.weight < 0 ? d.weight * e.mul : d.weight;
    if (d.power) s.powerMax += d.power > 0 ? d.power * e.power : d.power;
    if (d.cargo) s.cargoCap += d.cargo;
    if (d.hp) s.maxHp += d.hp > 0 && d.tags?.includes('edge') ? d.hp * e.mul : d.hp;
    if (d.regen) s.regen += d.regen;
    if (d.comfort) s.comfort += d.comfort > 0 ? d.comfort * e.mul : d.comfort;
    if (d.spikes && edge) s.spikes += d.spikes;
    if (d.harvest?.magnet) s.magnet += d.harvest.magnet;
    if (d.shield) s.shield += d.shield;
    if (d.scare) s.scare += d.scare;
    if (d.light) s.light += d.light;
    if (d.preserve) s.preserve = true;
    if (d.weapon) s.dps += d.weapon.dmg * d.weapon.rate * e.rate * (d.weapon.splash ? 1.6 : 1);
    if (d.burns) s.upkeep[d.burns.res] = (s.upkeep[d.burns.res] ?? 0) + d.burns.rate * e.burn;
  }
  s.maxHp = Math.max(30, Math.round(s.maxHp));
  s.comfort = Math.round(s.comfort * 10) / 10;
  s.weight = Math.max(1, s.weight);
  return s;
}

// ---- short neighbour-effect labels for the workshop preview ----
const NOTE_SHORT: [string, string][] = [
  ['Cozy corner', 'cozier'],
  ['Toasty warmth', 'warmer'],
  ['Racket next door', 'noisier here'],
  ['Too noisy to read', 'too noisy to read'],
  ['Shared heat', 'faster cycles'],
  ['Coolant nearby', 'faster fire rate'],
  ['Cooled:', 'burns less fuel'],
  ['Heat exchange', 'more power'],
  ['Happy hamster', 'happier hamster'],
  ['Glass dome', 'more solar power'],
  ['Hot air!', 'more lift'],
  ['Mounted on the hull edge', 'on the rail'],
  ['Stuck inside the hull', 'out of reach'],
  ['Inner plating', 'weaker plating'],
  ['Spikes do nothing', 'spikes useless'],
  ['Noisy: bothering', 'disturbing neighbours'],
  ['Tip: put something hot', 'wants a hot neighbour'],
];

function shortNote(text: string): string {
  for (const [prefix, label] of NOTE_SHORT) if (text.startsWith(prefix)) return label;
  return text;
}

/**
 * A short, readable label for the effect of a previewed layout on one existing cell
 * (e.g. "Smelter: faster cycles" or "Bunk: noisier here"). Null when nothing changed.
 * The exact numbers stay in CellEff.notes / the Inspector.
 */
export function cellChangeLabel(a: CellEff, b: CellEff): string | null {
  if (a.def.id !== b.def.id) return null;
  const aNotes = new Set(a.notes.map((n) => n.text));
  const bNotes = new Set(b.notes.map((n) => n.text));
  const added = b.notes.filter((n) => !aNotes.has(n.text));
  const removed = a.notes.filter((n) => !bNotes.has(n.text));
  const labels: string[] = [];
  if (added.length) labels.push(...added.map((n) => shortNote(n.text)));
  else if (removed.length) labels.push(...removed.map((n) => `no longer ${shortNote(n.text)}`));
  if (!labels.length) {
    if (b.def.process && b.rate !== a.rate) labels.push(b.rate > a.rate ? 'faster cycles' : 'slower cycles');
    else if (b.def.weapon && b.rate !== a.rate) labels.push(b.rate > a.rate ? 'faster fire rate' : 'slower fire rate');
    else if ((b.def.comfort ?? 0) > 0 && b.mul !== a.mul) labels.push(b.mul > a.mul ? 'cozier' : 'less cozy');
    else if (b.power !== a.power) labels.push(b.power > a.power ? 'more power' : 'less power');
    else if (b.range !== a.range) labels.push(b.range > a.range ? 'more reach' : 'less reach');
    else if (b.burn !== a.burn) labels.push(b.burn > a.burn ? 'burns more fuel' : 'burns less fuel');
  }
  return labels.length ? `${b.def.name}: ${labels.slice(0, 2).join(', ')}` : null;
}
