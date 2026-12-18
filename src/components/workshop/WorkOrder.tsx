// Work order UI: fit a known part at a chosen site in one town visit.
// Used from the town panel (Blueprints tab) and, where practical, the home workshop.
import { useEffect, useMemo, useState } from 'react';
import { PART, RES_INFO, Res } from '../../content/index';
import type { Game } from '../../game/engine';
import type { Town } from '../../game/world/world';
import { fmtNum } from '../../game/engine';
import { Btn, PartIcon } from '../common/ui';
export interface WorkOrderPanelProps {
  game: Game;
  /** The docked town, or null when not in town (buying actions are then unavailable). */
  town: Town | null;
  part: string;
  site: number;
  setSite: (site: number) => void;
  refresh: () => void;
  /** Called when a fit commits and the fit UI should close. */
  onAction: () => void;
}

const EMPTY_SITE = -1;

export function WorkOrderPanel({ game, town, part, site, setSite, refresh, onAction }: WorkOrderPanelProps) {
  const p = PART[part];
  const docked = !!town;
  const order = docked ? game.quoteWorkOrder(part, site) : null;
  const goal = game.goal;
  const activePlanned = goal && goal.kind === 'module' && goal.id === part;
  // Replacing a different active plan needs an explicit confirmation.
  const wouldReplace = Boolean(goal && !activePlanned);
  const [confirmed, setConfirmed] = useState(!wouldReplace);
  const [error, setError] = useState<string | null>(null);
  const [planNote, setPlanNote] = useState<string | null>(null);
  const needsConfirm = wouldReplace && !confirmed;
  const affordable = Boolean(order && game.coins >= order.price);

  // Reset the confirmation whenever the active goal changes: a new plan (or a new
  // site on it) is a fresh decision, and confirming for one goal must not silently
  // authorize replacing another.
  const goalKey = useMemo(() => (!goal ? '' : `${goal.kind}:${goal.id}:${goal.site ?? '-'}`), [goal]);
  useEffect(() => { setConfirmed(!wouldReplace); }, [goalKey]);

  const sites = useMemo(() => {
    const out: number[] = [];
    for (let i = 0; i < game.grid.length; i++) {
      // Only sites that suit this part's kind of space (exterior fittings need a hull edge).
      if (game.validSiteFor(i, part)) out.push(i);
    }
    return out;
  }, [game.grid.join(','), game.gridW, game.gridH, part]);

  const current = sites.includes(site) ? site : sites[0] ?? EMPTY_SITE;
  useEffect(() => { if (current !== site) setSite(current); }, [current, site, setSite]);

  const missingEntries = order
    ? (Object.entries(order.missing) as [Res, number][]).filter(([, n]) => n > 0)
    : [];

  // Expected cost of buying everything this town can supply for the order, at
  // current per-unit prices, plus what coins/cargo would actually allow.
  let buyHereCost = 0, buyHereQty = 0;
  if (town && order) {
    for (const [r, short] of Object.entries(order.buyHere)) {
      const s = Math.ceil(short ?? 0);
      if (s <= 0) continue;
      buyHereQty += s;
      buyHereCost += s * Math.ceil(game.buyPrice(town, r as Res));
    }
  }
  const buyHereAffordable = buyHereQty === 0 || (game.coins >= buyHereCost && game.cargoFree() >= buyHereQty);

  const fitNow = () => {
    if (!order || needsConfirm) return;
    const r = game.fitWorkOrder(order);
    if (!r.ok) { setError(r.reason); return; }
    // A confirmed replacement drops the old goal so the house is not silently
    // redirected to a new plan; fitting the same part clears via completeGoal.
    if (wouldReplace) game.clearGoal();
    setError(null);
    refresh();
    onAction();
  };

  // Reserve the chosen site first, then buy what coins and cargo allow straight
  // into the hold (protected by the plan). Never buys fewer units silently — the
  // result is reported in the log and a note below the buttons.
  const buyHereAndPlan = () => {
    if (!town || !order || needsConfirm) return;
    game.planGoal('module', part, current);

    const coinsBefore = game.coins;
    let remaining = game.coins;
    let cargoFree = game.cargoFree();
    let boughtTotal = 0, shortTotal = 0;
    const lines: string[] = [];
    for (const [r, short] of Object.entries(order.buyHere ?? {})) {
      const s = Math.ceil(short ?? 0);
      if (s <= 0) continue;
      shortTotal += s;
      const price = Math.ceil(game.buyPrice(town, r as Res));
      const qty = Math.min(s, Math.floor(remaining / price), cargoFree);
      if (qty <= 0) {
        lines.push(`none for ${RES_INFO[r as Res].name}`);
        continue;
      }
      const bought = game.buy(town, r as Res, qty);
      remaining = game.coins;
      cargoFree = game.cargoFree();
      boughtTotal += bought;
      lines.push(bought < s ? `bought ${bought}/${s}x ${RES_INFO[r as Res].name}` : `bought ${bought}x ${RES_INFO[r as Res].name}`);
    }
    const spent = coinsBefore - game.coins;
    setPlanNote(shortTotal > 0
      ? `Bought ${boughtTotal}/${shortTotal} units for 🪙${fmtNum(spent)} at the ${game.siteName(current)} — ${lines.join('; ')}. The ghost stays until the rest is aboard.`
      : `Nothing to buy; the ghost waits at the ${game.siteName(current)}.`);
    game.addLog(`🛒 ${p.name}: bought ${boughtTotal}/${shortTotal} materials for 🪙${fmtNum(spent)} at ${game.siteName(current)}; ghost left for the rest.`, '#7fd1e8');
    refresh();
  };

  const gatherInstead = () => {
    // Reserve the chosen site even when the player can't afford anything yet,
    // so the ghost waits at the fitted site while they save.
    game.planGoal('module', part, current);
    refresh();
  };

  if (!p) return null;
  if (current === EMPTY_SITE) {
    return (
      <div className="rounded-xl border border-rose-400/20 bg-rose-400/5 p-3 text-[11px] text-stone-600">
        No free fitting site on the house to learn this into. Expand the chassis or move a part first.
      </div>
    );
  }

  return (
    <div className="mb-3 rounded-xl border p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <PartIcon id={part} size={34} animate />
          <div>
            <div className="font-black text-stone-100">{p.name}</div>
            <div className="text-[10px] text-stone-400">{p.desc}</div>
          </div>
        </div>
        <div className="text-right text-[11px]">
          <div className="font-bold text-stone-100">{game.siteName(current)}</div>
          <div className="text-stone-500">fitting site</div>
        </div>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-1 text-[10px] uppercase tracking-wider text-stone-500">
        <span>🏠 Sites</span>
        {sites.map((s) => (
          <button
            key={s}
            onClick={() => setSite(s)}
            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold transition ${current === s ? 'border-amber-400 bg-amber-400/20 text-amber-900' : 'border-white/10 bg-white/[0.03] text-stone-400 hover:bg-white/10'}`}
            title={game.siteName(s)}
          >
            {game.siteName(s)}
          </button>
        ))}
      </div>

      {order ? (
        <div className="mb-2 space-y-1">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="text-stone-300">Missing materials</span>
            <span className="text-stone-100">{missingEntries.length === 0 ? 'None aboard needed' : `${missingEntries.length}`}</span>
          </div>
          <div className="space-y-0.5">
            {missingEntries.map(([r, short]) => {
              const have = Math.floor(game.res[r]);
              const need = Math.ceil(p.cost[r] ?? 0);
              const info = RES_INFO[r];
              const unit = town ? Math.ceil(game.buyPrice(town, r)) : 0;
              return (
                <div key={r} className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span className="text-stone-300">{info.icon} {info.name}</span>
                  <span className="tabular-nums text-stone-200">{fmtNum(Math.min(have, need))}/{fmtNum(need)}</span>
                  <span className={`text-[10px] ${affordable ? 'text-amber-200' : 'text-rose-400'}`}>buy {fmtNum(short ?? 0)} here · 🪙{unit} each</span>
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2 border-t border-white/10 pt-1">
            <span className="text-stone-100">Total to fit now</span>
            <span className={`font-black text-amber-300 text-xs`}>🪙 {fmtNum(order.price)}</span>
            <span className={`text-[10px] ${affordable ? 'text-emerald-400' : 'text-rose-400'}`}>
              {affordable ? 'You can afford this now.' : 'Not enough coins.'}
            </span>
          </div>
          {buyHereQty > 0 && (
            <div className="mt-1 flex items-baseline justify-between gap-2 text-[10px]">
              <span className="text-stone-300">Buy what’s here now</span>
              <span className={`text-stone-200`}>🪙 {fmtNum(buyHereCost)}</span>
              <span className={`text-stone-400`}>{buyHereAffordable ? 'affordable' : 'buys what coins and cargo allow'}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border border-white/10 bg-black/30 p-2 text-[11px] text-stone-500">
          Not enough information to quote this fit (part unknown or site taken).
        </div>
      )}

      {needsConfirm && (
        <div className="mb-2 rounded-lg border border-amber-300/25 bg-amber-400/[0.08] p-2 text-[11px]">
          <div className="mb-1 text-stone-200">You already have a plan: <b className="text-amber-300">{game.goalLabel()}</b>.</div>
          <div className="text-stone-400">Planning or buying-for-a-plan below replaces it. That’s deliberate — only one plan is active at a time.</div>
          <div className="mt-1.5">
            <Btn active onClick={() => setConfirmed(true)}>Yes, replace plan</Btn>
          </div>
        </div>
      )}

      {error && <p className="mb-2 text-[11px] text-rose-300">{error}</p>}
      {planNote && <p className="mb-2 text-[11px] text-stone-300">{planNote}</p>}

      <div className="mt-2 flex flex-wrap gap-1.5">
        {docked && order ? (
          <>
            <Btn active disabled={needsConfirm || !affordable} onClick={fitNow}>
              {affordable ? `Buy missing & fit · 🪙{fmtNum(order.price)}` : 'Buy missing & fit'}
            </Btn>
            <Btn disabled={needsConfirm} onClick={buyHereAndPlan}>
              Buy what’s here · 🪙{fmtNum(buyHereCost)}
            </Btn>
            <Btn disabled={needsConfirm} onClick={gatherInstead}>Gather instead</Btn>
          </>
        ) : (
          <Btn disabled={needsConfirm} onClick={gatherInstead}>Gather instead</Btn>
        )}
        {!docked && <span className="text-[10px] text-stone-500">Dock at a town to buy and fit here.</span>}
      </div>

      {docked && order && !affordable && (
        <p className="mt-1 text-[10px] text-stone-500">
          Pick a site and “Gather instead” to leave a ghost here while you save up; the ghost waits at the
          {game.siteName(current)} until the materials are aboard.
        </p>
      )}
    </div>
  );
}
