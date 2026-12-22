// Machine-network diagnostics for the Workshop side panel: per-medium supply/demand, stored
// buffers, throttle and bottleneck, plus warnings for parts that need attention. Reads the
// live NetworkSummary (game.network) on a small interval tick so the numbers stay fresh
// without re-rendering the whole memoised workshop. Compact when the overlay is off (all
// three media), focused on the active medium otherwise.
import { useEffect, useState } from 'react';
import { MOD } from '../../../content/index';
import type { Game } from '../../../game/engine';
import type { NetMedia, NetSeverity, NetworkMediaSummary } from '../../../game/sim/vehicle/network';
import type { Stats } from '../../../game/vehicleStats';
import { Card, Chip } from '../../common/ui-kit';
import { Icon, type IconName } from '../../common/icons';
import { ResourceIcon } from '../../common/resourceIcons';
import type { NetOverlayMedia } from '../stage/networkOverlay';

const MEDIA_META: Record<NetMedia, { icon: IconName; name: string }> = {
  power: { icon: 'power', name: 'Power' },
  heat: { icon: 'heat', name: 'Heat' },
  fuel: { icon: 'fuel', name: 'Fuel' },
};

const fmt = (n: number): string => String(Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
const pct = (t: number): string => `${Math.round(Math.max(0, Math.min(1, t)) * 100)}%`;
const throttleTone = (t: number): 'good' | 'hot' | 'bad' => (t >= 0.999 ? 'good' : t > 0.01 ? 'hot' : 'bad');

/** Flow rates; fuel is a stored resource so it reads per minute, power/heat are continuous. */
const rateText = (media: NetMedia, supply: number, demand: number): string =>
  media === 'fuel' ? `${fmt(supply * 60)} → ${fmt(demand * 60)}/min` : `${fmt(supply)} → ${fmt(demand)}`;

const partName = (game: Game, idx: number): string =>
  game.st.cells.get(idx)?.def.name ?? MOD[game.grid[idx] ?? '']?.name ?? 'part';

function MediumBlock({ game, media, expanded }: { game: Game; media: NetMedia; expanded: boolean }) {
  const med: NetworkMediaSummary = game.network[media];
  const meta = MEDIA_META[media];
  const live = med.components.length > 0;
  return (
    <div className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1.5">
      <div className="flex items-center gap-1.5">
        <Icon name={meta.icon} size={13} className="text-[color:var(--fg-muted)]" title={`${meta.name} network — supply, demand and throttle`} />
        <span className="flex-1 text-[length:var(--type-xs)] font-bold text-[color:var(--fg)]">{meta.name}</span>
        {media === 'fuel' && med.capacity > 0 && (() => {
          const storedTip = `Fuel stored: ${Math.round(med.stored)} / ${Math.round(med.capacity)} (tank capacity)`;
          return (
            <Chip tone={med.stored <= 1e-6 ? 'hot' : 'neutral'} title={storedTip}>
              <ResourceIcon id="fuel" size={12} title={storedTip} /> {Math.round(med.stored)}/{Math.round(med.capacity)}
            </Chip>
          );
        })()}
        <Chip tone={live ? throttleTone(med.throttle) : 'neutral'} title={live ? `${meta.name} throttle: ${pct(med.throttle)} of demand met` : `${meta.name}: no flow yet — place ported parts side by side`}>{live ? pct(med.throttle) : '—'}</Chip>
      </div>
      <div className="mt-0.5 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
        {live ? <span>supply {rateText(media, med.supply, med.demand)}</span>
          : <span>no flow yet — place ported parts side by side</span>}
      </div>
      {live && med.throttle < 0.999 && (
        <div className={`mt-0.5 text-[length:var(--type-xs)] ${med.throttle <= 0.01 ? 'text-[color:var(--bad)]' : 'text-[color:var(--warn)]'}`}>
          at {pct(med.throttle)} — bottleneck: {med.bottleneck || 'demand exceeds supply'}
        </div>
      )}
      {expanded && live && med.components.length > 1 && (
        <div className="mt-1 space-y-0.5 border-t border-[color:var(--line)] pt-1">
          {med.components.slice(0, 4).map((c, i) => (
            <div key={c.id} className="flex items-center gap-1.5 text-[length:var(--type-xs)]">
              <span className="text-[color:var(--fg-muted)]">net {i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-[color:var(--fg-muted)]">
                {rateText(media, c.supply, c.demand)}
                {c.bottleneck ? ` · ${c.bottleneck}` : ''}
                {media === 'fuel' && c.capacity > 0 ? ` · ${Math.round(c.stored)}/${Math.round(c.capacity)}` : ''}
              </span>
              <Chip tone={throttleTone(c.throttle)}>{pct(c.throttle)}</Chip>
            </div>
          ))}
          {med.components.length > 4 && <div className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">+{med.components.length - 4} more</div>}
        </div>
      )}
    </div>
  );
}

function Warnings({ game, medias }: { game: Game; medias: NetMedia[] }) {
  const rows: { key: string; idx: number; media: NetMedia; status: string; severity: NetSeverity }[] = [];
  for (const [k, per] of Object.entries(game.network.parts)) {
    const idx = Number(k);
    for (const m of medias) {
      const ps = per[m];
      if (ps && (ps.severity === 'warn' || ps.severity === 'bad'))
        rows.push({ key: `${idx}:${m}`, idx, media: m, status: ps.status, severity: ps.severity });
    }
  }
  if (!rows.length) return null;
  rows.sort((a, b) => (a.severity === 'bad' ? 0 : 1) - (b.severity === 'bad' ? 0 : 1));
  const shown = rows.slice(0, 6);
  return (
    <div className="mt-1.5 space-y-0.5">
      {shown.map((r) => {
        const medName = MEDIA_META[r.media].name;
        const tip = `${medName} warning: ${partName(game, r.idx)} — ${r.status}`;
        return (
          <div key={r.key} title={tip} className={`flex items-center gap-1.5 text-[length:var(--type-xs)] ${r.severity === 'bad' ? 'text-[color:var(--bad)]' : 'text-[color:var(--warn)]'}`}>
            <Icon name={MEDIA_META[r.media].icon} size={12} title={tip} />
            <span className="font-semibold">{partName(game, r.idx)}</span>
            <span className="min-w-0 flex-1 truncate text-right opacity-80">{r.status}</span>
          </div>
        );
      })}
      {rows.length > shown.length && <div className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">+{rows.length - shown.length} more needs attention</div>}
    </div>
  );
}

export function NetworkPanel({ game, media, preview }: { game: Game; media: NetOverlayMedia; preview: { st: Stats } | null }) {
  // The workshop is memoised and only re-renders on interaction; tick lightly so live
  // supply/demand/throttle stay fresh.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, []);
  const medias: NetMedia[] = media === 'off' ? ['power', 'heat', 'fuel'] : [media];
  const previewing = !!preview && preview.st.network !== game.st.network;
  return (
    <Card className="p-2.5" data-network-panel>
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-[length:var(--type-xs)] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]">Overlay</h3>
        {previewing && (
          <span className="inline-flex items-center gap-1 text-[length:var(--type-xs)] text-[color:var(--cold)]" title="The hovered change will rewire these links — new couplings are drawn as slate predictions on the bench.">
            <Icon name="sparkle" size={12} title="The hovered change will rewire these links — new couplings are drawn as slate predictions on the bench." /> preview
          </span>
        )}
      </div>
      <div className="space-y-1">
        {medias.map((m) => <MediumBlock key={m} game={game} media={m} expanded={media === m} />)}
      </div>
      <Warnings game={game} medias={medias} />
    </Card>
  );
}
