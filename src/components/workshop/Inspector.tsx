// Details for the hovered / selected part, including its neighbour effects and (M5) its live
// network status chips. M1: paper/ink tokens and drawn icons; the default prose placeholder
// is replaced by a quiet empty state (the catalogue is the right panel's resting view).
import { useState } from 'react';
import { CAT_INFO, MOD } from '../../content/index';
import type { Game } from '../../game/engine';
import type { NetMedia, NetSeverity, NetworkPartStatus } from '../../game/sim/vehicle/network';
import { CellEff } from '../../game/vehicleStats';
import { PartTraits } from '../common/PartInfo';
import { Button, Chip } from '../common/ui-kit';
import { CostChip } from '../common/cost';
import { Icon, type IconName } from '../common/icons';
import { PartIcon } from '../common/ui';

const NET_ICON: Record<NetMedia, IconName> = { power: 'power', heat: 'heat', fuel: 'fuel' };
const SEV_TONE: Record<NetSeverity, 'good' | 'hot' | 'bad' | 'neutral'> = { ok: 'good', warn: 'hot', bad: 'bad', idle: 'neutral' };

export function Inspector({ game, focusEff, pick, sel, setSel, refresh }: { game: Game; focusEff?: CellEff; pick: string | null; sel: number | null; setSel: (n: number | null) => void; refresh: () => void }) {
  const selDef = sel !== null && game.grid[sel] ? MOD[game.grid[sel]!] : null;
  const [salvageSel, setSalvageSel] = useState<number | null>(null);
  // Compact network status chips for the focused part (fitted parts only — a previewed
  // placement has no live status yet). Fine statuses without numbers stay hidden to keep
  // the inspector quiet; throttles, standalone modes, tanks and faults all show.
  const netChips: { media: NetMedia; ps: NetworkPartStatus }[] = [];
  if (focusEff && game.grid[focusEff.idx]) {
    const per = game.network.parts[focusEff.idx];
    if (per) {
      for (const m of ['power', 'heat', 'fuel'] as const) {
        const ps = per[m];
        if (ps && (ps.severity !== 'ok' || ps.stored !== undefined)) netChips.push({ media: m, ps });
      }
    }
  }
  return (
    <div className="min-h-[72px]">
      {focusEff ? (
        <>
          <div className="flex items-start gap-2">
            <span className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5">
              <PartIcon id={focusEff.def.id} size={38} animate />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-1.5">
                <span className="font-black text-[color:var(--fg)]">{focusEff.def.name}</span>
                <span className="text-[length:var(--type-xs)] font-semibold text-[color:var(--fg-muted)]">{CAT_INFO[focusEff.def.cat].name}</span>
              </div>
              <div className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{focusEff.def.desc}</div>
            </div>
          </div>
          {selDef && sel !== null && selDef.id !== 'cockpit' && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Button size="sm" variant="secondary" onClick={() => { game.unfitModule(sel); setSel(null); refresh(); }}>Store</Button>
              {salvageSel === sel ? (
                <>
                  <span className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">Salvage returns: <CostChip cost={game.salvageYield(selDef.id)} game={game} /></span>
                  <Button size="sm" variant="danger" onClick={() => { game.salvageModule(sel); setSalvageSel(null); setSel(null); refresh(); }}>Yes, salvage</Button>
                  <Button size="sm" variant="ghost" onClick={() => setSalvageSel(null)}>Cancel</Button>
                </>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setSalvageSel(sel)}>Salvage → materials</Button>
              )}
            </div>
          )}
          <div className="mt-1.5 flex flex-wrap gap-1">
            {focusEff.notes.length ? focusEff.notes.map((n, i) => <Chip key={i} tone={n.good ? 'good' : 'bad'}>{n.text}</Chip>) : <span className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">No neighbour effects.</span>}
          </div>
          {netChips.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {netChips.map(({ media, ps }) => (
                <Chip key={media} tone={SEV_TONE[ps.severity]} title={ps.status}>
                  <Icon name={NET_ICON[media]} size={12} />
                  {media === 'fuel' && ps.stored !== undefined && ps.capacity
                    ? `${Math.round(ps.stored)}/${ps.capacity}`
                    : ps.status}
                </Chip>
              ))}
            </div>
          )}
        </>
      ) : pick ? (
        <div className="flex items-start gap-2">
          <span className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5">
            <PartIcon id={pick} size={38} animate />
          </span>
          <div className="min-w-0">
            <div className="font-black text-[color:var(--fg)]">{MOD[pick].name}</div>
            <div className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{MOD[pick].desc}</div>
            <PartTraits id={pick} compact />
          </div>
        </div>
      ) : (
        <div className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">Select a part on the home to inspect it.</div>
      )}
    </div>
  );
}
