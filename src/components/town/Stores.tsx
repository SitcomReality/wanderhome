import { useState } from 'react';
import type { Game } from '../../game/engine';
import { fmtNum } from '../../game/engine';
import { RES_LIST, RES_INFO, Res, TIER_COLOR } from '../../content/index';
import { projectInputs, projectNeeds } from '../../game/sim/vehicle/project';
import { wakeTrade } from '../../game/sim/vehicle/navigation';
import { ProjectCard, type ProjectCardActions } from '../workshop/ProjectCard';
import { Modal, Bar } from '../common/ui';

/** The lower bound: keep this much of a resource back from auto-sell. */
export function LockControl({ game, r, onChange }: { game: Game; r: Res; onChange?: () => void }) {
  const [, force] = useState(0);
  const set = (n: number) => {
    const next = Math.max(0, Math.round(n));
    const lowered = next < game.keep[r];
    game.keep[r] = next;
    // Lowering a Lock can make held goods sellable: wake the trade wait so a full hold sets
    // out on the next tick instead of sitting out the short blocked retry.
    if (lowered) wakeTrade(game);
    force((x) => x + 1);
    onChange?.();
  };
  const v = game.keep[r];
  const stateTip = v > 0 ? `Locked: keep ${v} back from auto-sell` : 'Unlocked: auto-sell can take it all';
  return (
    <span className="inline-flex items-center gap-0.5">
      <button className="rounded px-1 text-stone-400 hover:bg-white/10 hover:text-white" title="Lower the lock by 10" onClick={() => set(v - 10)}>−</button>
      <span className={`relative inline-flex items-center rounded-md border px-1 ${v > 0 ? 'border-amber-300/40 bg-amber-400/10' : 'border-white/10 bg-black/30'}`} title={stateTip}>
        <span className="mr-0.5 text-[10px]" title={stateTip}>{v > 0 ? '🔒' : '🔓'}</span>
        <input type="number" min={0} value={v} aria-label={`Lock ${RES_INFO[r].name}`} onChange={(e) => set(+e.target.value || 0)}
          className="w-11 bg-transparent text-right text-xs tabular-nums text-stone-100 outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
      </span>
      <button className="rounded px-1 text-stone-400 hover:bg-white/10 hover:text-white" title="Raise the lock by 10" onClick={() => set(v + 10)}>+</button>
      <button className="ml-0.5 rounded px-1 text-[10px] text-stone-500 hover:bg-white/10 hover:text-white" title="Lock everything you currently hold" onClick={() => set(Math.floor(game.res[r]))}>all</button>
      <button className="rounded px-1 text-[10px] text-stone-500 hover:bg-white/10 hover:text-white" title="Unlock" onClick={() => set(0)}>0</button>
    </span>
  );
}

/** The upper bound: stop voluntarily collecting this resource once you hold this much. */
export function CapControl({ game, r, onChange }: { game: Game; r: Res; onChange?: () => void }) {
  const [, force] = useState(0);
  const v = game.collectCap[r];
  const set = (n: number) => { game.collectCap[r] = n < 0 ? -1 : Math.max(0, Math.round(n)); force((x) => x + 1); onChange?.(); };
  return (
    <span className="inline-flex items-center gap-0.5" title="Stop collecting at this amount. Blank means no limit.">
      <button className="rounded px-1 text-stone-400 hover:bg-white/10 hover:text-white" title="Lower the collection limit by 10" onClick={() => set(v < 0 ? -1 : v - 10)}>−</button>
      <span className={`relative inline-flex items-center rounded-md border px-1 ${v >= 0 ? 'border-sky-300/40 bg-sky-400/10' : 'border-white/10 bg-black/30'}`} title={v >= 0 ? `Collecting stops at ${v}` : 'No collection limit'}>
        <span className="mr-0.5 text-[10px]" title={v >= 0 ? 'Collection limit is on' : 'No collection limit'}>{v >= 0 ? '⏳' : '∞'}</span>
        <input type="text" inputMode="numeric" placeholder="∞" value={v >= 0 ? v : ''} aria-label={`Collect ${RES_INFO[r].name} up to`}
          onChange={(e) => {
            const t = e.target.value.trim();
            if (!/^\d*$/.test(t)) return;
            set(t === '' ? -1 : +t);
          }}
          className="w-11 bg-transparent text-right text-xs tabular-nums text-stone-100 outline-none placeholder:text-stone-500" />
      </span>
      <button className="rounded px-1 text-stone-400 hover:bg-white/10 hover:text-white" title="Raise the collection limit by 10" onClick={() => set((v < 0 ? Math.floor(game.res[r]) : v) + 10)}>+</button>
      <button className="rounded px-1 text-[10px] text-stone-500 hover:bg-white/10 hover:text-white" title="Stop collecting at what you have now" onClick={() => set(Math.floor(game.res[r]))}>now</button>
      <button className="rounded px-1 text-[10px] text-stone-500 hover:bg-white/10 hover:text-white" title="No limit" onClick={() => set(-1)}>∞</button>
    </span>
  );
}

export function Stores({ game, onClose }: { game: Game; onClose: () => void }) {
  const [, force] = useState(0);
  const refresh = () => force((n) => n + 1);
  const seen = RES_LIST.filter((r) => game.seenRes.includes(r));
  const hidden = RES_LIST.length - seen.length;
  const used = game.cargoUsed();
  const needs = projectNeeds(game);
  const inputs = projectInputs(game);

  // The Supplies modal shows the same shared project card as the Workshop and the HUD.
  const storesActions: ProjectCardActions = {
    arm: () => { game.armProject(); refresh(); },
    pause: () => { game.pauseProject(); wakeTrade(game); refresh(); },
    resume: () => { game.resumeProject(); refresh(); },
    cancel: () => { game.cancelProject(); wakeTrade(game); refresh(); },
    removeItem: (index: number) => { game.removeProjectItem(index); refresh(); },
    reorderItem: (index: number, to: number) => { game.reorderProjectItem(index, to); refresh(); },
    buyMissing: (index: number) => { game.buyMissingHere(index); refresh(); },
  };

  return (
    <Modal title="📦 Supplies" onClose={onClose} wide>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-stone-400">
        <span className="font-bold text-stone-200">Cargo {Math.floor(used)}/{game.cargoCap}</span>
        <div className="w-40"><Bar value={used} max={game.cargoCap} color="#7fd1e8" /></div>
        <span className="max-w-xl"><b className="text-amber-200">🔒 Lock</b> is never auto-sold. <b className="text-sky-200">⏳ Collect up to</b> stops gathering at a limit. The project reserves cargo room and sends the house after a specific build. A full hold pauses gathering while nothing is sellable — unlock, tick Auto-sell or turn on Trade runs to make room.</span>
        <span className="ml-auto flex gap-1">
          <button className={`rounded-lg border px-2 py-1 font-bold ${game.settings.autoSell ? 'border-emerald-300/50 bg-emerald-400/15 text-emerald-200' : 'border-white/10 text-stone-400'}`} title="Sell unlocked goods automatically whenever parked in a town" onClick={() => { game.settings.autoSell = !game.settings.autoSell; if (game.settings.autoSell) wakeTrade(game); refresh(); }}>💰 Auto-sell {game.settings.autoSell ? 'ON' : 'OFF'}</button>
          <button className={`rounded-lg border px-2 py-1 font-bold ${game.settings.returnWhenFull ? 'border-emerald-300/50 bg-emerald-400/15 text-emerald-200' : 'border-white/10 text-stone-400'}`} title="Drive to a town when cargo is ~90% full and something can be auto-sold" onClick={() => { game.settings.returnWhenFull = !game.settings.returnWhenFull; if (game.settings.returnWhenFull) wakeTrade(game); refresh(); }}>🛒 Trade runs {game.settings.returnWhenFull ? 'ON' : 'OFF'}</button>
        </span>
      </div>

      <ProjectCard game={game} variant="supplies" actions={storesActions} />

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-[10px] uppercase tracking-wider text-stone-500">
            <tr>
              <th className="py-1">Resource</th><th>Have</th><th>Lock</th><th>Collect up to</th><th>Project</th><th className="text-center">Auto-sell</th><th>Sellable</th>
              {game.docked && <th>Here</th>}<th>Best known · sell / buy</th><th>Where to find</th>
            </tr>
          </thead>
          <tbody>
            {seen.map((r) => {
              const info = RES_INFO[r];
              const bestSell = game.bestSell(r);
              const bestBuy = game.bestBuy(r);
              const rate = (game.rates[r] ?? 0) * 60;
              const have = Math.floor(game.res[r]);
              const target = needs[r] ?? 0;
              const needed = target > 0;
              const isInput = (inputs[r] ?? 0) > 0;
              const capBlocks = needed && game.collectCap[r] >= 0 && game.collectCap[r] < target;
              return (
                <tr key={r} className={`border-t border-white/5 align-middle ${needed ? 'bg-amber-400/[0.04]' : ''}`}>
                  <td className="py-1.5 pr-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-base" title={`${info.name} — ${info.tier} resource`}>{info.icon}</span>
                      <div><div className="font-bold text-stone-100">{info.name}</div><div className="text-[9px] font-bold uppercase tracking-wider" style={{ color: TIER_COLOR[info.tier] }}>{info.tier}</div></div>
                    </div>
                  </td>
                  <td className="tabular-nums text-stone-200">{fmtNum(have)}{rate > 0.05 && <div className="text-[10px] text-emerald-300/80">+{rate.toFixed(1)}/min</div>}</td>
                  <td><LockControl game={game} r={r} onChange={refresh} /></td>
                  <td><CapControl game={game} r={r} onChange={refresh} /></td>
                  <td className="text-[11px] tabular-nums">
                    {needed ? (
                      <span className={have >= target ? 'font-bold text-emerald-300' : 'text-amber-200'} title={[capBlocks ? 'Your collection limit is below the project target, so gathering will pause here' : '', isInput ? 'Input for a processor making a project resource' : '', 'Needed for the project'].filter(Boolean).join(' · ')}>
                        {fmtNum(Math.min(have, target))}/{fmtNum(target)}{isInput ? <> <span title="Input for a processor making a project resource">⚙️</span></> : null}{capBlocks ? <> <span title="Your collection limit is below the project target, so gathering will pause here">⚠</span></> : null}
                      </span>
                    ) : <span className="text-stone-600">—</span>}
                  </td>
                  <td className="text-center"><input type="checkbox" data-autosell={r} title={`Auto-sell ${info.name} when in a town`} className="h-4 w-4 accent-amber-400" checked={game.autoSellRes[r]} onChange={(e) => { const on = e.target.checked; game.autoSellRes[r] = on; if (on) wakeTrade(game); refresh(); }} /></td>
                  <td className="tabular-nums text-stone-400">{game.autoSellRes[r] ? game.sellable(r) : '—'}</td>
                  {game.docked && <td className="tabular-nums text-stone-200">{game.townPrice(game.docked, r).toFixed(1)}</td>}
                  <td className="text-[11px] text-stone-400">
                    <div className="flex flex-col items-start gap-1">
                      {bestSell ? (
                        <button type="button"
                          title={`Best known place to sell ${info.name}: ${bestSell.price.toFixed(1)} at ${bestSell.name}`}
                          onClick={() => { game.setWaypoint(bestSell.x, bestSell.y); onClose(); }}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-emerald-300/20 bg-emerald-400/10 px-1.5 py-[1px] text-[10px] font-semibold text-emerald-200 transition hover:bg-emerald-400/20">
                          Sell {bestSell.price.toFixed(1)} @ {bestSell.name}
                        </button>
                      ) : null}
                      {bestBuy ? (
                        <button type="button"
                          title={`Best known place to buy ${info.name}: ${bestBuy.price} at ${bestBuy.name}`}
                          onClick={() => { game.setWaypoint(bestBuy.x, bestBuy.y); onClose(); }}
                          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-sky-300/20 bg-sky-400/10 px-1.5 py-[1px] text-[10px] font-semibold text-sky-200 transition hover:bg-sky-400/20">
                          Buy {bestBuy.price} @ {bestBuy.name}
                        </button>
                      ) : null}
                      {!bestSell && !bestBuy && '—'}
                    </div>
                  </td>
                  <td className="max-w-[220px] text-[11px] text-stone-500">{info.found}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {hidden > 0 && <p className="mt-3 text-center text-xs text-stone-500">…and {hidden} resource{hidden > 1 ? 's' : ''} you haven't discovered yet.</p>}
    </Modal>
  );
}
