// Part traits as drawn chips. Shared by the Workshop catalogue/inspector and the town
// blueprint cards; M1 replaces the structural emoji with the icon family and the resource
// glyphs, and reads semantic surface vars so it works on paper and ink.
import type { ReactNode } from 'react';
import { MOD, LOCO, FRAME, PART, RES_INFO, Res, GROUNDS, BIOMES } from '../../content/index';
import { Chip } from './ui-kit';
import { Icon, type IconName } from './icons';
import { ResourceIcon } from './resourceIcons';

const rn = (r: Res) => RES_INFO[r]?.name ?? r;
const resIcon = (r: Res) => <ResourceIcon id={r} size={12} />;

export function PartTraits({ id, compact = false }: { id: string; compact?: boolean }) {
  const p = PART[id];
  if (!p) return null;
  const chips: ReactNode[] = [];
  const add = (k: string, tone: 'neutral' | 'good' | 'bad' | 'hot' | 'cold' | 'info' | 'amber', text: ReactNode, title?: string) =>
    chips.push(<Chip key={k} tone={tone} title={title}>{text}</Chip>);
  const ico = (name: IconName) => <Icon name={name} size={11} />;

  if (p.kind === 'module') {
    const m = MOD[id];
    if (m.power && m.power > 0) add('pw', 'good', <>{ico('power')} +{m.power}{m.solar ? ' by day' : m.sail ? ' × wind' : ''}</>);
    if (m.power && m.power < 0) add('pwd', 'bad', <>{ico('power')} {m.power} drain</>);
    if (m.burns) add('burn', 'neutral', <>burns {resIcon(m.burns.res)} {rn(m.burns.res)} {(m.burns.rate * 60).toFixed(1)}/min</>);
    if (!m.burns && m.power && m.power > 0 && !m.solar && !m.sail) add('free', 'good', 'no fuel');
    if (m.cargo) add('cg', 'good', <>{ico('cargo')} +{m.cargo}</>);
    if (m.hp) add('hp', m.hp > 0 ? 'good' : 'bad', <>{ico('hull')} {m.hp > 0 ? '+' : ''}{m.hp} hull</>);
    if (m.regen) add('rg', 'good', <>{ico('repair')} +{m.regen}/s</>);
    if (m.comfort) add('cf', m.comfort > 0 ? 'good' : 'bad', <>{ico('comfort')} {m.comfort > 0 ? '+' : ''}{m.comfort} comfort</>);
    if (m.harvest?.bonus) add('hv', 'good', <>{m.harvest.bonus.map((r) => <ResourceIcon key={r} id={r} size={12} />)} ×{m.harvest.bonusMul}</>);
    if (m.harvest?.rate && !compact) add('rng', 'neutral', `reach ${m.harvest.range}`);
    if (m.harvest?.find) add('find', 'info', <>finds {m.harvest.find.map((f) => <ResourceIcon key={f.res} id={f.res} size={12} />)}</>);
    if (m.harvest?.magnet) add('mg', 'good', <>{ico('compass')} +{m.harvest.magnet} pull</>);
    if (m.weapon) {
      add('dps', 'neutral', <>{ico('firepower')} {(m.weapon.dmg * m.weapon.rate).toFixed(0)} dps{m.weapon.splash ? ' splash' : ''}</>);
      if (!compact) add('wr', 'neutral', `range ${m.weapon.range}`);
      add('ammo', m.weapon.ammo ? 'neutral' : 'good', m.weapon.ammo ? <>ammo: {resIcon(m.weapon.ammo.res)} {rn(m.weapon.ammo.res)}</> : 'no ammo');
      if (m.weapon.effect === 'poison') add('fx', 'info', <>{ico('warn')} poisons</>);
      if (m.weapon.effect === 'slow' || m.weapon.kind === 'bubble') add('fx', 'cold', <>{ico('wind')} slows</>);
      if (m.weapon.effect === 'burn') add('fx', 'hot', <>{ico('heat')} ignites</>);
    }
    if (m.process) add('pr', 'info', <>{Object.entries(m.process.input).map(([r, n]) => <span key={r}>{n}<ResourceIcon id={r} size={12} /></span>)} → {Object.entries(m.process.output).map(([r, n]) => <span key={r}>{n}<ResourceIcon id={r} size={12} /></span>)} /{m.process.every}s</>);
    if (m.shield) add('sh', 'good', <>{ico('hull')} blocks hits</>);
    if (m.scare) add('sc', 'good', <>{ico('warn')} fewer critters</>);
    if (m.preserve) add('pres', 'good', <>{ico('coin')} rare goods +15% value</>);
    if (m.light) add('lt', 'good', <>{ico('sun')} big night light</>);
    for (const t of m.tags ?? []) {
      if (t === 'noisy') add('t' + t, 'bad', <>{ico('horn')} noisy</>, 'Annoys comfort parts next to it');
      if (t === 'hot') add('t' + t, 'hot', <>{ico('heat')} hot</>, 'Speeds up heat-loving neighbours, warms comfort, lifts balloons');
      if (t === 'cold') add('t' + t, 'cold', <>{ico('wind')} cold</>, 'Cools weapons (+fire rate) and hot engines (−fuel)');
      if (t === 'edge') add('t' + t, 'neutral', <>{ico('grid')} edge-mounted</>, 'Weaker when placed away from the hull edge');
      if (t === 'quiet' && !compact) add('t' + t, 'good', <>{ico('comfort')} quiet</>);
    }
    add('wt', m.weight < 0 ? 'good' : m.weight >= 3 ? 'bad' : 'neutral', <>{ico('weight')} {m.weight}</>);
  } else if (p.kind === 'loco') {
    const l = LOCO[id];
    add('sp', l.speed >= 1 ? 'good' : 'neutral', <>{ico('speed')} ×{l.speed}</>);
    add('wt', l.weight >= 4 ? 'bad' : 'neutral', <>{ico('weight')} {l.weight}</>);
    if (l.hp) add('hp', l.hp > 0 ? 'good' : 'bad', <>{ico('hull')} {l.hp > 0 ? '+' : ''}{l.hp}</>);
  } else {
    const f = FRAME[id];
    add('wt', f.wpc <= 0.2 ? 'good' : f.wpc >= 0.8 ? 'bad' : 'neutral', <>{ico('weight')} {f.wpc}/cell</>);
    if (f.hpc) add('hp', f.hpc > 0 ? 'good' : 'bad', <>{ico('hull')} {f.hpc > 0 ? '+' : ''}{f.hpc}/cell</>);
    if (f.comfort) add('cf', 'good', <>{ico('comfort')} +{f.comfort}</>);
    if (f.solarMul) add('sol', 'good', <>{ico('sun')} ×{f.solarMul}</>);
    if (f.rpc) add('rpc', 'good', <>{ico('repair')} +{f.rpc}/s per cell</>);
  }
  return <div className="flex flex-wrap gap-1">{chips}</div>;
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
