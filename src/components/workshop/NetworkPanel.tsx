// M5 network diagnostics for the Workshop side panel: per-medium supply/demand, stored
// buffers, throttle and bottleneck, plus warnings for parts that need attention. Reads the
// live NetworkSummary (game.network) on a small interval tick so the numbers stay fresh
// without re-rendering the whole memoised workshop. Compact when the overlay is off (all
// three media), focused on the active medium otherwise.
import { useEffect, useState } from 'react';
import { MOD } from '../../content/index';
import type { Game } from '../../game/engine';
import type { NetMedia, NetSeverity, NetworkMediaSummary } from '../../game/sim/vehicle/network';
import type { Stats } from '../../game/vehicleStats';
import { Chip } from '../common/ui';
import type { NetOverlayMedia } from './networkOverlay';

const MEDIA_META: Record<NetMedia, { icon: string; name: string }> = {
  power: { icon: '⚡', name: 'Power' },
  heat: { icon: '♨️', name: 'Heat' },
  fuel: { icon: '⛽', name: 'Fuel' },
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
    <div className="rounded-lg bg-white/5 px-2 py-1.5">
      <div className="flex items-center gap-1.5">
        <span className="text-xs">{meta.icon}</span>
        <span className="flex-1 text-[11px] font-bold text-stone-200">{meta.name}</span>
        {media === 'fuel' && med.capacity > 0 && (
          <Chip tone={med.stored <= 1e-6 ? 'hot' : 'neutral'} title="stored / tank capacity">🛢 {Math.round(med.stored)}/{Math.round(med.capacity)}</Chip>
        )}
        <Chip tone={live ? throttleTone(med.throttle) : 'neutral'}>{live ? pct(med.throttle) : '—'}</Chip>
      </div>
      <div className="mt-0.5 text-[10.5px] text-stone-400">
        {live ? <span>supply {rateText(media, med.supply, med.demand)}</span>
          : <span className="text-stone-500">no network yet — place ported parts side by side</span>}
      </div>
      {live && med.throttle < 0.999 && (
        <div className={`mt-0.5 text-[10.5px] ${med.throttle <= 0.01 ? 'text-rose-300' : 'text-amber-300'}`}>
          at {pct(med.throttle)} — bottleneck: {med.bottleneck || 'demand exceeds supply'}
        </div>
      )}
      {expanded && live && med.components.length > 1 && (
        <div className="mt-1 space-y-0.5 border-t border-white/10 pt-1">
          {med.components.slice(0, 4).map((c, i) => (
            <div key={c.id} className="flex items-center gap-1.5 text-[10.5px]">
              <span className="text-stone-500">net {i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-stone-400">
                {rateText(media, c.supply, c.demand)}
                {c.bottleneck ? ` · ${c.bottleneck}` : ''}
                {media === 'fuel' && c.capacity > 0 ? ` · ${Math.round(c.stored)}/${Math.round(c.capacity)}` : ''}
              </span>
              <Chip tone={throttleTone(c.throttle)}>{pct(c.throttle)}</Chip>
            </div>
          ))}
          {med.components.length > 4 && <div className="text-[10px] text-stone-500">+{med.components.length - 4} more</div>}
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
      {shown.map((r) => (
        <div key={r.key} className={`flex items-center gap-1.5 text-[10.5px] ${r.severity === 'bad' ? 'text-rose-200' : 'text-amber-200'}`}>
          <span>{MEDIA_META[r.media].icon}</span>
          <span className="font-semibold">{partName(game, r.idx)}</span>
          <span className="min-w-0 flex-1 truncate text-right opacity-80">{r.status}</span>
        </div>
      ))}
      {rows.length > shown.length && <div className="text-[10px] text-stone-500">+{rows.length - shown.length} more needs attention</div>}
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
    <section className="rounded-xl border border-white/10 bg-black/25 p-2">
      <div className="mb-1 flex items-center justify-between">
        <h3 className="text-[10px] font-black uppercase tracking-widest text-stone-400">Networks</h3>
        {previewing && (
          <span className="text-[10px] text-cyan-300/80" title="The hovered change will rewire these links — new couplings are drawn as cyan predictions on the bench.">
            ◇ preview
          </span>
        )}
      </div>
      <div className="space-y-1">
        {medias.map((m) => <MediumBlock key={m} game={game} media={m} expanded={media === m} />)}
      </div>
      <Warnings game={game} medias={medias} />
    </section>
  );
}
