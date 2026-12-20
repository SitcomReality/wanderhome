// Details for the hovered / selected part, including its neighbour effects and (M5) its live
// network status chips.
import { useState } from 'react';
import { CAT_INFO, MOD } from '../../content/index';
import type { Game } from '../../game/engine';
import type { NetMedia, NetSeverity, NetworkPartStatus } from '../../game/sim/vehicle/network';
import { CellEff } from '../../game/vehicleStats';
import { PartTraits } from '../common/PartInfo';
import { Btn, Chip, CostView, PartIcon } from '../common/ui';

const NET_ICON: Record<NetMedia, string> = { power: '⚡', heat: '♨️', fuel: '⛽' };
const SEV_TONE: Record<NetSeverity, 'good' | 'hot' | 'bad' | 'neutral'> = { ok: 'good', warn: 'hot', bad: 'bad', idle: 'neutral' };

export function Inspector({ game, focusEff, pick, sel, setSel, refresh }: { game: Game; focusEff?: CellEff; pick: string | null; sel: number | null; setSel: (n: number | null) => void; refresh: () => void }) {
  const selDef = sel !== null && game.grid[sel] ? MOD[game.grid[sel]!] : null;
  const [salvageSel, setSalvageSel] = useState<number | null>(null);
  // M5: compact network status chips for the focused part (fitted parts only — a previewed
  // placement has no live status yet). Fine statuses without numbers stay hidden to keep the
  // inspector quiet; throttles, standalone modes, tanks and faults all show.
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
    <div className="min-h-[92px]">
      {focusEff ? (
        <>
          <div className="flex items-center gap-2">
            <PartIcon id={focusEff.def.id} size={36} animate />
            <div className="min-w-0 flex-1">
              <div className="font-black text-stone-100">{focusEff.def.name} <span className="text-[10px] font-semibold text-stone-500">{CAT_INFO[focusEff.def.cat].name}</span></div>
              <div className="truncate text-[11px] text-stone-400">{focusEff.def.desc}</div>
            </div>
            {selDef && sel !== null && selDef.id !== 'cockpit' && (
              <>
                <Btn onClick={() => { game.unfitModule(sel); setSel(null); refresh(); }}>Store</Btn>
                {salvageSel === sel ? (
                  <>
                    <span className="text-[10px] text-stone-400">Salvage returns: <CostView cost={game.salvageYield(selDef.id)} game={game} /></span>
                    <Btn active onClick={() => { game.salvageModule(sel); setSalvageSel(null); setSel(null); refresh(); }}>Yes, salvage</Btn>
                    <Btn onClick={() => setSalvageSel(null)}>Cancel</Btn>
                  </>
                ) : (
                  <Btn onClick={() => setSalvageSel(sel)}>Salvage → materials</Btn>
                )}
              </>
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {focusEff.notes.length ? focusEff.notes.map((n, i) => <Chip key={i} tone={n.good ? 'good' : 'bad'}>{n.text}</Chip>) : <span className="text-[11px] text-stone-500">No neighbour effects.</span>}
          </div>
          {netChips.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {netChips.map(({ media, ps }) => (
                <Chip key={media} tone={SEV_TONE[ps.severity]} title={ps.status}>
                  {NET_ICON[media]}{' '}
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
          <PartIcon id={pick} size={36} animate />
          <div><div className="font-black text-stone-100">{MOD[pick].name}</div><div className="text-[11px] text-stone-400">{MOD[pick].desc}</div><PartTraits id={pick} compact /></div>
        </div>
      ) : (
        <div className="text-[11px] leading-relaxed text-stone-500">
          <b className="text-stone-300">Placement matters:</b> tools and weapons work best on the <b>hull edge</b>. <b className="text-orange-300">Hot</b> parts speed up smelters and kilns, warm comfort parts and lift balloons.
          <b className="text-sky-300"> Cold</b> parts cool weapons and engines. <b className="text-rose-300">Noisy</b> parts ruin comfort, and comfort parts love company.
        </div>
      )}
    </div>
  );
}
