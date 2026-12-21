// Part traits as drawn chips. Shared by the Workshop catalogue/inspector and the town
// blueprint cards; M1 replaces the structural emoji with the icon family and the resource
// glyphs, and reads semantic surface vars so it works on paper and ink.
import type { ReactNode } from 'react';
import { MOD, LOCO, FRAME, PART, RES_INFO, Res, GROUNDS, BIOMES } from '../../content/index';
import { Chip } from './ui-kit';
import { Icon, type IconName } from './icons';
import { ResourceIcon } from './resourceIcons';

const rn = (r: Res) => RES_INFO[r]?.name ?? r;
// Every trait chip names the stat its glyph carries; the glyph repeats the chip tooltip
// as its native <title>, so hovering the icon says as much as hovering the chip.
const resIcon = (r: Res, title?: string) => <ResourceIcon id={r} size={12} title={title} />;

export function PartTraits({ id, compact = false }: { id: string; compact?: boolean }) {
  const p = PART[id];
  if (!p) return null;
  const chips: ReactNode[] = [];
  const add = (k: string, tone: 'neutral' | 'good' | 'bad' | 'hot' | 'cold' | 'info' | 'amber', text: ReactNode, title?: string) =>
    chips.push(<Chip key={k} tone={tone} title={title}>{text}</Chip>);
  const ico = (name: IconName, title?: string) => <Icon name={name} size={11} title={title} />;

  if (p.kind === 'module') {
    const m = MOD[id];
    if (m.power && m.power > 0) {
      const tip = `Power: +${m.power}${m.solar ? ' in daylight' : m.sail ? ' scaled by wind' : ''}`;
      add('pw', 'good', <>{ico('power', tip)} +{m.power}{m.solar ? ' by day' : m.sail ? ' × wind' : ''}</>, tip);
    }
    if (m.power && m.power < 0) {
      const tip = `Power: ${m.power} drain`;
      add('pwd', 'bad', <>{ico('power', tip)} {m.power} drain</>, tip);
    }
    if (m.burns) {
      const fuel = rn(m.burns.res);
      const rate = (m.burns.rate * 60).toFixed(1);
      add('burn', 'neutral', <>burns {resIcon(m.burns.res, `Burns ${fuel}`)} {fuel} {rate}/min</>, `Burns ${fuel} at ${rate}/min`);
    }
    if (!m.burns && m.power && m.power > 0 && !m.solar && !m.sail) add('free', 'good', 'no fuel');
    if (m.cargo) {
      const tip = `Cargo: +${m.cargo} capacity`;
      add('cg', 'good', <>{ico('cargo', tip)} +{m.cargo}</>, tip);
    }
    if (m.hp) {
      const tip = `Hull: ${m.hp > 0 ? '+' : ''}${m.hp}`;
      add('hp', m.hp > 0 ? 'good' : 'bad', <>{ico('hull', tip)} {m.hp > 0 ? '+' : ''}{m.hp} hull</>, tip);
    }
    if (m.regen) {
      const tip = `Hull regen: +${m.regen}/s`;
      add('rg', 'good', <>{ico('repair', tip)} +{m.regen}/s</>, tip);
    }
    if (m.comfort) {
      const tip = `Comfort: ${m.comfort > 0 ? '+' : ''}${m.comfort}`;
      add('cf', m.comfort > 0 ? 'good' : 'bad', <>{ico('comfort', tip)} {m.comfort > 0 ? '+' : ''}{m.comfort} comfort</>, tip);
    }
    if (m.harvest?.bonus) {
      const mul = m.harvest.bonusMul ?? 1;
      add('hv', 'good', <>{m.harvest.bonus.map((r) => resIcon(r, `Harvest bonus: ${rn(r)} ×${mul}`))} ×{mul}</>, `Harvest bonus: ${m.harvest.bonus.map(rn).join(', ')} ×${mul}`);
    }
    if (m.harvest?.rate && !compact) add('rng', 'neutral', `reach ${m.harvest.range}`);
    if (m.harvest?.find) {
      add('find', 'info', <>finds {m.harvest.find.map((f) => resIcon(f.res, `Can find: ${rn(f.res)}`))}</>, `Finds: ${m.harvest.find.map((f) => rn(f.res)).join(', ')}`);
    }
    if (m.harvest?.magnet) {
      const tip = `Magnet: +${m.harvest.magnet} pull`;
      add('mg', 'good', <>{ico('compass', tip)} +{m.harvest.magnet} pull</>, tip);
    }
    if (m.weapon) {
      const dps = (m.weapon.dmg * m.weapon.rate).toFixed(0);
      const dpsTip = `Firepower: ${dps} dps${m.weapon.splash ? ' (splash)' : ''}`;
      add('dps', 'neutral', <>{ico('firepower', dpsTip)} {dps} dps{m.weapon.splash ? ' splash' : ''}</>, dpsTip);
      if (!compact) add('wr', 'neutral', `range ${m.weapon.range}`);
      const ammoTip = m.weapon.ammo ? `Ammo: ${rn(m.weapon.ammo.res)}` : 'Ammo: none needed';
      add('ammo', m.weapon.ammo ? 'neutral' : 'good', m.weapon.ammo ? <>ammo: {resIcon(m.weapon.ammo.res, ammoTip)} {rn(m.weapon.ammo.res)}</> : 'no ammo', ammoTip);
      if (m.weapon.effect === 'poison') add('fx', 'info', <>{ico('warn', 'Weapon effect: poisons')} poisons</>, 'Weapon effect: poisons');
      if (m.weapon.effect === 'slow' || m.weapon.kind === 'bubble') add('fx', 'cold', <>{ico('wind', 'Weapon effect: slows')} slows</>, 'Weapon effect: slows');
      if (m.weapon.effect === 'burn') add('fx', 'hot', <>{ico('heat', 'Weapon effect: ignites')} ignites</>, 'Weapon effect: ignites');
    }
    if (m.process) {
      const inTxt = Object.entries(m.process.input).map(([r, n]) => `${n} ${rn(r as Res)}`).join(' + ');
      const outTxt = Object.entries(m.process.output).map(([r, n]) => `${n} ${rn(r as Res)}`).join(' + ');
      add('pr', 'info', <>{Object.entries(m.process.input).map(([r, n]) => <span key={r}>{n}{resIcon(r as Res, `Processor input: ${rn(r as Res)}`)}</span>)} → {Object.entries(m.process.output).map(([r, n]) => <span key={r}>{n}{resIcon(r as Res, `Processor output: ${rn(r as Res)}`)}</span>)} /{m.process.every}s</>, `Processor: ${inTxt} → ${outTxt} every ${m.process.every}s`);
    }
    if (m.shield) add('sh', 'good', <>{ico('hull', 'Shield: blocks hits')} blocks hits</>, 'Shield: blocks hits');
    if (m.scare) add('sc', 'good', <>{ico('warn', 'Scares critters away')} fewer critters</>, 'Scares critters away');
    if (m.preserve) add('pres', 'good', <>{ico('coin', 'Rare goods sell for +15%')} rare goods +15% value</>, 'Rare goods sell for +15%');
    if (m.light) add('lt', 'good', <>{ico('sun', 'Lights up the night')} big night light</>, 'Lights up the night');
    for (const t of m.tags ?? []) {
      if (t === 'noisy') add('t' + t, 'bad', <>{ico('horn', 'Annoys comfort parts next to it')} noisy</>, 'Annoys comfort parts next to it');
      if (t === 'hot') add('t' + t, 'hot', <>{ico('heat', 'Speeds up heat-loving neighbours, warms comfort, lifts balloons')} hot</>, 'Speeds up heat-loving neighbours, warms comfort, lifts balloons');
      if (t === 'cold') add('t' + t, 'cold', <>{ico('wind', 'Cools weapons (+fire rate) and hot engines (−fuel)')} cold</>, 'Cools weapons (+fire rate) and hot engines (−fuel)');
      if (t === 'edge') add('t' + t, 'neutral', <>{ico('grid', 'Weaker when placed away from the hull edge')} edge-mounted</>, 'Weaker when placed away from the hull edge');
      if (t === 'quiet' && !compact) add('t' + t, 'good', <>{ico('comfort', 'Quiet: no racket for its neighbours')} quiet</>, 'Quiet: no racket for its neighbours');
    }
    add('wt', m.weight < 0 ? 'good' : m.weight >= 3 ? 'bad' : 'neutral', <>{ico('weight', `Weight: ${m.weight}`)} {m.weight}</>, `Weight: ${m.weight}`);
  } else if (p.kind === 'loco') {
    const l = LOCO[id];
    add('sp', l.speed >= 1 ? 'good' : 'neutral', <>{ico('speed', `Speed: ×${l.speed}`)} ×{l.speed}</>, `Speed: ×${l.speed}`);
    add('wt', l.weight >= 4 ? 'bad' : 'neutral', <>{ico('weight', `Weight: ${l.weight}`)} {l.weight}</>, `Weight: ${l.weight}`);
    if (l.hp) add('hp', l.hp > 0 ? 'good' : 'bad', <>{ico('hull', `Hull: ${l.hp > 0 ? '+' : ''}${l.hp}`)} {l.hp > 0 ? '+' : ''}{l.hp}</>, `Hull: ${l.hp > 0 ? '+' : ''}${l.hp}`);
  } else {
    const f = FRAME[id];
    add('wt', f.wpc <= 0.2 ? 'good' : f.wpc >= 0.8 ? 'bad' : 'neutral', <>{ico('weight', `Weight: ${f.wpc} per tile`)} {f.wpc}/cell</>, `Weight: ${f.wpc} per tile`);
    if (f.hpc) add('hp', f.hpc > 0 ? 'good' : 'bad', <>{ico('hull', `Hull: ${f.hpc > 0 ? '+' : ''}${f.hpc} per tile`)} {f.hpc > 0 ? '+' : ''}{f.hpc}/cell</>, `Hull: ${f.hpc > 0 ? '+' : ''}${f.hpc} per tile`);
    if (f.comfort) add('cf', 'good', <>{ico('comfort', `Comfort: +${f.comfort}`)} +{f.comfort}</>, `Comfort: +${f.comfort}`);
    if (f.solarMul) add('sol', 'good', <>{ico('sun', `Solar power: ×${f.solarMul}`)} ×{f.solarMul}</>, `Solar power: ×${f.solarMul}`);
    if (f.rpc) add('rpc', 'good', <>{ico('repair', `Hull regen: +${f.rpc}/s per tile`)} +{f.rpc}/s per cell</>, `Hull regen: +${f.rpc}/s per tile`);
  }
  return <div className="flex flex-wrap gap-1">{chips}</div>;
}

/** Machine ports of a module as compact chips: media + direction (side on hover). */
export function PartPorts({ id, className }: { id: string; className?: string }) {
  const m = MOD[id];
  if (!m) return null;
  const chips: ReactNode[] = [];
  for (const p of m.ports ?? []) {
    const arrow = p.dir === 'in' ? 'in ←' : p.dir === 'out' ? '→ out' : '↔ in/out';
    const side = { n: 'top', e: 'right', s: 'bottom', w: 'left' }[p.side];
    const tip = `${p.media} port on the ${side} edge of the footprint`;
    chips.push(
      <Chip key={`${p.media}${p.dir}${p.side}${p.cell ? `${p.cell.x},${p.cell.y}` : ''}`} tone={p.media === 'power' ? 'good' : p.media === 'heat' ? 'hot' : 'amber'}
        title={tip}>
        <Icon name={p.media} size={11} title={tip} /> {arrow}
      </Chip>,
    );
  }
  if (m.buffers?.fuel) chips.push(<Chip key="buf-fuel" tone="amber" title="Stores fuel for the network"><Icon name="fuel" size={11} title="Stores fuel for the network" /> tank {m.buffers.fuel.capacity}</Chip>);
  if (m.buffers?.heat) chips.push(<Chip key="buf-heat" tone="hot" title="Stores heat for the network"><Icon name="heat" size={11} title="Stores heat for the network" /> heat store {m.buffers.heat.capacity}</Chip>);
  if (!chips.length) return null;
  return <div className={className ?? 'flex flex-wrap gap-1'}>{chips}</div>;
}

const PORT_WORDS: Record<string, string> = { in: 'in', out: 'out', bidir: 'in/out' };

/** A list of "power out, heat in" fragments for prose lines. */
export function portSummary(id: string): string | null {
  const m = MOD[id];
  if (!m?.ports?.length) return null;
  return m.ports.map((p) => `${p.media} ${PORT_WORDS[p.dir] ?? p.dir}`).join(', ');
}

/**
 * One generated teaching line for a design: the most useful thing to know when placing it,
 * built from site, tags, ports and role. Kept to a single sentence on purpose — the traits
 * chips carry the numbers.
 */
export function teachingLine(id: string): string | null {
  const p = PART[id];
  if (!p) return null;
  if (p.kind === 'module') {
    const m = MOD[id];
    if (!m) return null;
    const ports = portSummary(id);
    if (m.site === 'exterior' || m.tags?.includes('edge')) {
      return ports
        ? `Wants the hull rim: place it on an edge cell, then set ${ports} against a matching port.`
        : 'Wants the hull rim: place it on an edge cell so it works at full strength.';
    }
    if (m.tags?.includes('noisy')) return 'Noisy: keep it away from the bunk and the reading chair.';
    if (ports) return `Ports: ${ports} — place it next to a matching port.`;
    if (m.burns) return `Burns ${rn(m.burns.res)}: keep some in the hold or it sits cold.`;
    if (m.weapon) {
      return m.weapon.ammo
        ? `Fires at anything in range; it eats ${rn(m.weapon.ammo.res)}, so keep ammo aboard.`
        : 'Fires at anything that comes close — no ammo needed.';
    }
    if (m.process) return 'Feed it raw goods and it refines them while you drive.';
    if (m.harvest) return `Reaches ${m.harvest.range} tiles to gather while you park or roll past.`;
    if (m.solar) return 'Runs on daylight — point the roof at the sun and skip the fuel.';
    if ((m.power ?? 0) > 0) return 'Adds engine power: more speed on every ground.';
    if (m.comfort && m.comfort > 0) return 'Cozy anywhere inside; it likes quiet company.';
    if (m.cargo) return 'Adds hold space — stack it near the door for long hauls.';
    if (m.shield || m.spikes) return 'Guard duty: set it on the side that gets bitten.';
    return 'A plain good room: any free floor tile works.';
  }
  if (p.kind === 'loco') return 'How the home rolls. Swap it here — the deck stays as it is.';
  return 'The deck itself: it sets weight, hull and how many tiles the home can hold.';
}

/** One teaching line for a boundary fitting (walls, doors, windows, railings). */
export function edgeTeachingLine(id: string): string {
  switch (id) {
    case 'door': return 'A hull-rim opening; every home needs a door.';
    case 'window': return 'A hull-rim window: +1 comfort, and the road gets to look in.';
    case 'doorway': return 'An opening, not a wall — driver and cat pass straight through.';
    case 'railing': return 'Blocks the driver; the cat climbs right over it.';
    case 'partition': return 'A free-standing wall; the cat cannot cross it either.';
    default: return 'Blocks the driver and the cat; add a doorway to keep rooms connected.';
  }
}

/** One teaching line for a dressing prop. */
export function dressingTeachingLine(_id: string): string {
  return 'Decor is free and never blocks anyone.';
}

/** Speed chip per ground type. Hover a chip to see which biomes use that ground. */
export function LocoTerrain({ id }: { id: string }) {
  const l = LOCO[id];
  return (
    <div className="mt-1 flex flex-wrap gap-[3px]">
      {GROUNDS.map((g) => {
        const m = l.ground[g.id] ?? 0;
        const n = parseInt(g.color.slice(1), 16), lum = ((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255);
        const biomes = BIOMES.filter((b) => b.ground === g.id).map((b) => b.name).join(', ');
        return (
          <div key={g.id} title={`${g.name}: ${m ? `×${m}` : 'impassable'}\n(${biomes})`} className="flex min-w-[30px] flex-col items-center rounded-[4px] border border-black/20 px-0.5 text-[9px] font-bold leading-tight"
            style={{ background: g.color, opacity: m ? 1 : 0.35, color: lum > 520 ? '#222' : '#fff' }}>
            <span className="text-[7px] font-semibold opacity-80">{g.name.split(' ')[0]}</span>
            <span>{m ? m.toFixed(1) : '—'}</span>
          </div>
        );
      })}
    </div>
  );
}
