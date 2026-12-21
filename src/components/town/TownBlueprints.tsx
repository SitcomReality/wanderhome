import { useState } from 'react';
import type { Game } from '../../game/engine';
import { fmtNum } from '../../game/engine';
import { PART } from '../../content/index';
import { projectModuleItems } from '../../game/sim/vehicle/project';
import type { Town } from '../../game/world/world';
import { Btn, CostView, PartIcon } from '../common/ui';
import { PartTraits, LocoTerrain } from '../common/PartInfo';
import { WorkOrderPanel } from '../workshop/WorkOrder';

/** Blueprints tab: blueprint stock, finished workshop parts, and the fit-to-caravan flow. */
export function TownBlueprints({ game, town, active, refresh }: { game: Game; town: Town | null; active: boolean; refresh: () => void }) {
  const [fitPart, setFitPart] = useState<string | null>(null);
  const [fitSite, setFitSite] = useState<number | null>(null);

  // The parent renders this component unconditionally so a half-finished fit survives
  // tab switches; the hooks above must run before this early return.
  if (!active || !town) return null;

  return (
    <>
      {fitPart ? (
        <>
          <button
            onClick={() => { setFitPart(null); refresh(); }}
            className="mb-2 text-[10px] text-stone-400 hover:text-white underline-offset-4 hover:underline"
          >
            ← Back to blueprints
          </button>
          <WorkOrderPanel
            game={game}
            town={town}
            part={fitPart}
            site={fitSite ?? 0}
            setSite={setFitSite}
            refresh={refresh}
            onAction={() => { setFitPart(null); refresh(); }}
          />
        </>
      ) : (
        <>
          <p className="mb-3 text-xs text-stone-400">This town's tinkers sell blueprints. Learn one, then “Fit to my caravan” to choose a fitting site and buy & install it here — no need to match icons across panels. Every region stocks different designs, and rarer ones only turn up far from home.</p>

          {town && (
            <div className="mb-3 rounded-xl border border-violet-300/20 bg-violet-400/5 p-2.5">
              <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-violet-200">Finished parts in the workshop</p>
              <div className="space-y-1.5">
                {game.townPartStock(town).map((id) => {
                  const p = PART[id];
                  if (!p || p.kind !== 'module') return null;
                  const price = game.partPrice(town, id);
                  const inLocker = (game.locker[id] ?? 0) > 0;
                  const installed = game.grid.some((x) => x === id);
                  const known = game.known.includes(id);
                  const affordable = game.coins >= price;
                  return (
                    <div key={id} className={`flex items-center gap-2 rounded-lg border p-2 ${inLocker || installed ? 'border-emerald-200/30 bg-emerald-400/5' : 'border-white/10 bg-white/[0.03]'}`}>
                      <div className="shrink-0 rounded-lg bg-black/30 p-1"><PartIcon id={id} size={34} animate /></div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-1.5">
                          <b className="text-sm text-stone-100 truncate">{p.name}</b>
                          <span className="text-[9px] text-stone-400">{p.catName}</span>
                        </div>
                        <div className="text-[10px] leading-none text-stone-400">{p.desc}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          <span className={`text-[9px] font-bold ${installed ? 'text-emerald-300' : inLocker ? 'text-stone-300' : 'text-violet-300'}`}>
                            {installed ? '✓ fitted on your caravan' : inLocker ? '✓ in your locker' : known ? 'known blueprint' : 'new part'}
                          </span>
                          <span className="text-[10px] text-stone-500">· <span title={`Price: ${fmtNum(price)} coins`}>🪙</span>{fmtNum(price)}</span>
                        </div>
                      </div>
                      <Btn disabled={!affordable} onClick={() => { game.buyPart(town, id); refresh(); }} title={`Buy a finished ${p.name} for your locker at ${fmtNum(price)} coins`}>Buy part · <span title={`Price: ${fmtNum(price)} coins`}>🪙</span>{fmtNum(price)}</Btn>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="grid gap-2 md:grid-cols-2">
            {game.townStock(town).map((id) => {
              const p = PART[id];
              const k = game.known.includes(id);
              const price = game.blueprintPrice(town, id);
              const pinned = game.pins.includes(id);
              const inProject = projectModuleItems(game, id).length > 0;
              return (
                <div key={id} className={`flex gap-3 rounded-xl border p-2.5 ${k ? 'border-emerald-300/20 bg-emerald-400/5' : 'border-white/10 bg-white/[0.03]'}`}>
                  <div className="shrink-0 rounded-lg bg-black/30 p-1"><PartIcon id={id} size={52} animate /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2"><b className="text-stone-100">{p.name}</b><span className="text-[10px] uppercase tracking-wider text-stone-500">{p.catName}{p.shop && p.shop.tier > 1 ? ` · tier ${p.shop.tier}` : ''}</span></div>
                    <div className="mb-1 text-[11px] text-stone-400">{p.desc}</div>
                    <PartTraits id={id} compact />
                    {p.kind === 'loco' && <LocoTerrain id={id} />}
                    <div className="mt-1 text-[10px] text-stone-500">Build cost: <CostView cost={p.cost} game={game} /></div>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      {k ? (
                        <>
                          <span className="text-xs font-bold text-emerald-300">✓ Blueprint known</span>
                          {p.kind === 'module' && (
                            <Btn active={inProject} onClick={() => { setFitPart(id); setFitSite(game.project.items.find((it) => it.kind === 'module' && it.id === id && typeof it.site === 'number')?.site ?? null); refresh(); }} title="Choose a fitting site on your caravan and fit this part here">🔧 Fit to my caravan</Btn>
                          )}
                          <Btn active={pinned} onClick={() => { game.togglePin(id); refresh(); }} title="Add to wishlist">📌 {pinned ? 'Pinned' : 'Pin'}</Btn>
                        </>
                      ) : (
                        <>
                          <Btn active disabled={game.coins < price} onClick={() => { game.buyBlueprint(town, id); refresh(); }} title={`Learn the ${p.name} blueprint for ${fmtNum(price)} coins`}>Learn for <span title={`Price: ${fmtNum(price)} coins`}>🪙</span>{fmtNum(price)}</Btn>
                          <Btn active={pinned} onClick={() => { game.togglePin(id); refresh(); }} title="Add to wishlist">📌 {pinned ? 'Pinned' : 'Pin'}</Btn>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
