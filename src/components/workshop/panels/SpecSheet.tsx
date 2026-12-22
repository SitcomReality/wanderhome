// Live vehicle stats with a preview of the hovered change. M1: expanded "Details" view
// only (the persistent bottom strip carries Speed / Comfort / Cargo / Power).
import { RES_INFO, Res } from '../../../content/index';
import type { Game } from '../../../game/engine';
import { nominalSpeed } from '../../../game/engine';
import type { NetMedia } from '../../../game/sim/vehicle/network';
import { Stats } from '../../../game/vehicleStats';
import { TILE } from '../../../game/world/world';
import { Chip } from '../../common/ui-kit';
import { Icon, type IconName } from '../../common/icons';
import { ResourceIcon } from '../../common/resourceIcons';
import { StatRow } from './StatRow';

const NET_ICON: Record<NetMedia, IconName> = { power: 'power', heat: 'heat', fuel: 'fuel' };
const NET_LABEL: Record<NetMedia, string> = { power: 'Power', heat: 'Heat', fuel: 'Fuel' };

export function SpecSheet({ game, nst }: { game: Game; nst?: Stats }) {
  const st = game.st;
  const spd = (s: Stats) => nominalSpeed(s, game.loco) / TILE;
  return (
    <div className="space-y-1.5">
      <div className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
        <StatRow label="Speed" cur={spd(st)} next={nst && spd(nst)} fmt={(n) => `${n.toFixed(2)}t/s`} max={4} />
        <StatRow label="Power" cur={st.powerMax} next={nst?.powerMax} max={80} />
        <StatRow label="Weight" cur={st.weight} next={nst?.weight} fmt={(n) => n.toFixed(1)} invert max={60} />
        <StatRow label="Cargo" cur={st.cargoCap} next={nst?.cargoCap} max={800} />
        <StatRow label="Hull" cur={st.maxHp} next={nst?.maxHp} max={600} />
        <StatRow label="Firepower" cur={st.dps} next={nst?.dps} max={150} />
        <StatRow label="Comfort" cur={st.comfort} next={nst?.comfort} fmt={(n) => n.toFixed(1)} max={40} />
      </div>
      <div className="flex flex-wrap items-center gap-1 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
        <span>Upkeep:</span>
        {Object.entries((nst ?? st).upkeep).length ? (
          Object.entries((nst ?? st).upkeep).map(([r, v]) => {
            const rate = ((v as number) * 60).toFixed(1);
            const tip = `${RES_INFO[r as Res].name} upkeep: ${rate}/min`;
            return (
              <Chip key={r} title={tip}>
                <ResourceIcon id={r} size={12} title={tip} /> {rate}/min
              </Chip>
            );
          })
        ) : (
          <Chip tone="good" title="No upkeep from the fitted parts">none</Chip>
        )}
        <span className="ml-1">Regen {(nst ?? st).regen.toFixed(1)}/s · Pull {(nst ?? st).magnet}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
        <span>Net:</span>
        {(['power', 'heat', 'fuel'] as NetMedia[]).map((m) => {
          const s = game.network[m];
          const live = s.components.length > 0;
          const tone: 'good' | 'hot' | 'bad' | 'neutral' = !live ? 'neutral' : s.throttle >= 0.999 ? 'good' : s.throttle > 0.01 ? 'hot' : 'bad';
          const tip = live
            ? `${NET_LABEL[m]} network: ${s.supply.toFixed(1)} supply · ${s.demand.toFixed(1)} demand${s.bottleneck ? ` · ${s.bottleneck}` : ''}`
            : `${NET_LABEL[m]} network: not wired yet`;
          return (
            <Chip key={m} tone={tone} title={tip}>
              <Icon name={NET_ICON[m]} size={12} title={tip} /> {live ? `${Math.round(s.throttle * 100)}%` : '—'}
            </Chip>
          );
        })}
        {nst && nst.network !== game.st.network && <span className="text-[color:var(--cold)]" title="the hovered change rewires the network">preview</span>}
      </div>
    </div>
  );
}
