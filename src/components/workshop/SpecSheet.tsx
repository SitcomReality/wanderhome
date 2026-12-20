// Live vehicle stats with a preview of the hovered change.
import { RES_INFO, Res } from '../../content/index';
import type { Game } from '../../game/engine';
import { nominalSpeed } from '../../game/engine';
import type { NetMedia } from '../../game/sim/vehicle/network';
import { Stats } from '../../game/vehicleStats';
import { TILE } from '../../game/world/world';
import { Chip } from '../common/ui';
import { StatRow } from './StatRow';

const NET_ICON: Record<NetMedia, string> = { power: '⚡', heat: '♨️', fuel: '⛽' };

export function SpecSheet({ game, nst }: { game: Game; nst?: Stats }) {
  const st = game.st;
  const spd = (s: Stats) => nominalSpeed(s, game.loco) / TILE;
  return (
    <div className="space-y-1">
      <StatRow label="Speed" cur={spd(st)} next={nst && spd(nst)} fmt={(n) => `${n.toFixed(2)}t/s`} max={4} />
      <StatRow label="Power" cur={st.powerMax} next={nst?.powerMax} max={80} />
      <StatRow label="Weight" cur={st.weight} next={nst?.weight} fmt={(n) => n.toFixed(1)} invert max={60} />
      <StatRow label="Cargo" cur={st.cargoCap} next={nst?.cargoCap} max={800} />
      <StatRow label="Hull" cur={st.maxHp} next={nst?.maxHp} max={600} />
      <StatRow label="Firepower" cur={st.dps} next={nst?.dps} max={150} />
      <StatRow label="Comfort" cur={st.comfort} next={nst?.comfort} fmt={(n) => n.toFixed(1)} max={40} />
      <div className="flex flex-wrap gap-1 pt-0.5 text-[10px] text-stone-400">
        <span>Upkeep:</span>
        {Object.entries((nst ?? st).upkeep).length ? Object.entries((nst ?? st).upkeep).map(([r, v]) => <Chip key={r}>{RES_INFO[r as Res].icon} {((v as number) * 60).toFixed(1)}/min</Chip>) : <Chip tone="good">none</Chip>}
        <span className="ml-1">Regen {(nst ?? st).regen.toFixed(1)}/s · Pull {(nst ?? st).magnet}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1 pt-0.5 text-[10px] text-stone-400">
        <span>Net:</span>
        {(['power', 'heat', 'fuel'] as NetMedia[]).map((m) => {
          const s = game.network[m];
          const live = s.components.length > 0;
          const tone: 'good' | 'hot' | 'bad' | 'neutral' = !live ? 'neutral' : s.throttle >= 0.999 ? 'good' : s.throttle > 0.01 ? 'hot' : 'bad';
          return (
            <Chip key={m} tone={tone} title={live ? `${s.supply.toFixed(1)} supply · ${s.demand.toFixed(1)} demand${s.bottleneck ? ` · ${s.bottleneck}` : ''}` : 'not wired yet'}>
              {NET_ICON[m]} {live ? `${Math.round(s.throttle * 100)}%` : '—'}
            </Chip>
          );
        })}
        {nst && nst.network !== game.st.network && <span className="text-cyan-300/80" title="the hovered change rewires the network">◇ preview</span>}
      </div>
    </div>
  );
}
