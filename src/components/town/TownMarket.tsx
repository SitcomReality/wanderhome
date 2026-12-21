import type { Game } from '../../game/engine';
import { RES_INFO, TIER_COLOR } from '../../content/index';
import type { Res } from '../../content/index';
import type { Town } from '../../game/world/world';
import { wakeTrade } from '../../game/sim/vehicle/navigation';
import { Btn } from '../common/ui';
import { LockControl } from './Stores';

/** Market tab: the resource table with its trade actions and auto-sell toggles. */
export function TownMarket({ game, town, active, refresh, seenRes, dist, goTown }: {
  game: Game;
  town: Town | null;
  active: boolean;
  refresh: () => void;
  seenRes: Res[];
  dist: (x: number, y: number) => number;
  goTown: (key: string, x: number, y: number) => void;
}) {
  // Stateless, but mounted alongside its sibling tabs; hide when inactive or not docked.
  if (!active || !town) return null;

  return (
    <>
      <p className="mb-2 text-[11px] text-stone-500">Selling lots floods the local market, and prices recover over time. Every sale also fills this town's budget, which slowly improves its market, watch and streets. Locked amounts are never auto-sold. Press <b className="text-stone-300">I</b> anywhere to edit locks, collection limits, and the build project in Supplies.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-[10px] uppercase tracking-wider text-stone-500">
            <tr><th className="py-1">Resource</th><th>Have</th><th>Lock</th><th>Sell</th><th>Buy</th><th>Best elsewhere</th><th className="text-right">Trade</th><th className="text-center">Auto</th></tr>
          </thead>
          <tbody>
            {seenRes.map((r) => {
              const sp = game.townPrice(town, r), bp = game.buyPrice(town, r);
              const best = game.bestSell(r, town.key);
              const margin = best ? best.price / bp : 0;
              const have = Math.floor(game.res[r]);
              const unl = game.sellable(r);
              return (
                <tr key={r} className="border-t border-white/5">
                  <td className="py-1.5 font-bold text-stone-100"><span title={`${RES_INFO[r].name} — ${RES_INFO[r].tier} resource`}>{RES_INFO[r].icon}</span> {RES_INFO[r].name} <span className="text-[9px] uppercase" style={{ color: TIER_COLOR[RES_INFO[r].tier] }}>{RES_INFO[r].tier}</span></td>
                  <td className="tabular-nums text-stone-300">{have}</td>
                  <td><LockControl game={game} r={r} onChange={refresh} /></td>
                  <td className={sp > RES_INFO[r].base * 1.2 ? 'font-bold text-emerald-300' : sp < RES_INFO[r].base * 0.8 ? 'text-rose-300' : 'text-stone-200'}>{sp.toFixed(1)}</td>
                  <td className="text-stone-300">{Math.ceil(bp)}</td>
                  <td className="text-[11px]">
                    {best ? (
                      <span className={margin > 1.1 ? 'text-emerald-300' : 'text-stone-500'}>
                        {best.price.toFixed(1)} @ {best.name} ({dist(best.x, best.y)}t){margin > 1.1 && <b> +{Math.round((margin - 1) * 100)}%</b>}
                        <button className="ml-1 rounded bg-sky-400/20 px-1 text-sky-200 hover:bg-sky-400/40" title={`Set a waypoint to ${best.name}`} onClick={() => goTown(best.key, best.x, best.y)}>go</button>
                      </span>
                    ) : <span className="text-stone-600">—</span>}
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <span className="inline-flex gap-1">
                      <Btn disabled={have < 1} onClick={() => { game.sell(town, r, 10); refresh(); }} title="Sell 10">−10</Btn>
                      <Btn disabled={unl < 1} onClick={() => { game.sell(town, r, unl); refresh(); }} title="Sell everything above your lock">Sell unlocked</Btn>
                      <Btn disabled={game.coins < bp || game.cargoFree() < 1} onClick={() => { game.buy(town, r, 1); refresh(); }} title="Buy 1">+1</Btn>
                      <Btn disabled={game.coins < bp * 10 || game.cargoFree() < 10} onClick={() => { game.buy(town, r, 10); refresh(); }} title="Buy 10">+10</Btn>
                    </span>
                  </td>
                  <td className="text-center"><input type="checkbox" data-autosell={r} title={`Auto-sell ${RES_INFO[r].name} when in a town`} className="h-4 w-4 accent-amber-400" checked={game.autoSellRes[r]} onChange={(e) => { const on = e.target.checked; game.autoSellRes[r] = on; if (on) wakeTrade(game); refresh(); }} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
