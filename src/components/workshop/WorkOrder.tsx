// Work order UI: quote a known part at a chosen site. Two actions, both acting on
// the project model (M3): "Buy missing here" atomically buys the shortfall at this
// town and fits the part (satisfying the matching project ghost); "Add to project"
// leaves a project ghost at the chosen site (the project gathers the rest once
// Build is armed). There is no partial buy flow.
// Used from the town panel (Blueprints tab) and, where practical, the home workshop.
// M1 restyle: semantic paper/ink tokens, drawn resource/coin glyphs and icons.
import { useEffect, useMemo, useState } from 'react';
import { PART, RES_INFO, Res } from '../../content/index';
import type { Game } from '../../game/engine';
import type { Town } from '../../game/world/world';
import type { ProjectItem } from '../../game/core/types';
import { fmtNum } from '../../game/engine';
import { PartIcon } from '../common/ui';
import { Button } from '../common/ui-kit';
import { Icon } from '../common/icons';
import { CoinIcon, ResourceIcon } from '../common/resourceIcons';
import type { WorkshopController } from './types';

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
  /** Optional Workshop controller: when present, fits go through it so the shell shares its
   *  failure state and clears its undo stack after a successful fit (D7: completed
   *  construction is not undoable). The town panel passes none. */
  controller?: WorkshopController;
}

const EMPTY_SITE = -1;

export function WorkOrderPanel({ game, town, part, site, setSite, refresh, onAction, controller }: WorkOrderPanelProps) {
  const p = PART[part];
  const docked = !!town;
  const order = docked ? game.quoteWorkOrder(part, site) : null;
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const affordable = Boolean(order && game.coins >= order.price);
  // A module ghost for this part already waiting at the chosen site.
  const ghostAtSite = game.project.items.some((it) => it.kind === 'module' && it.id === part && it.site === site);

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

  // "Buy missing here": one atomic quote/fit for the order.
  const buyMissingHere = () => {
    if (!order || !affordable) return;
    const r = controller ? controller.fitWorkOrder(order) : game.fitWorkOrder(order);
    if (!r.ok) { setError(r.reason ?? null); return; }
    setError(null);
    setNote(null);
    refresh();
    onAction();
  };

  // "Add to project": leave a project ghost at the chosen site (no arm).
  const addToProject = () => {
    if (ghostAtSite) {
      // The ghost is already waiting at this site — nothing to add.
      refresh();
      onAction();
      return;
    }
    const item: ProjectItem = { kind: 'module', id: part, site: current };
    let r: { ok: boolean; reason?: string | null };
    if (controller) {
      const ok = controller.addProjectItem(item);
      r = ok ? { ok: true, reason: null } : { ok: false, reason: 'That part cannot be added to the project.' };
    } else {
      r = game.addProjectItem(item);
    }
    if (!r.ok) { setError(r.reason ?? null); return; }
    setError(null);
    setNote('The ghost joins the project — Build starts gathering.');
    refresh();
  };

  if (!p) return null;
  if (current === EMPTY_SITE) {
    return (
      <div className="rounded-[var(--radius-md)] border border-[color:color-mix(in_srgb,var(--bad)_40%,transparent)] bg-[color:color-mix(in_srgb,var(--bad)_10%,var(--card))] p-3 text-[length:var(--type-xs)] text-[color:var(--bad)]">
        No free fitting site on the house to learn this into. Expand the chassis or move a part first.
      </div>
    );
  }

  return (
    <div data-work-order className="mb-3 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <PartIcon id={part} size={34} animate />
          <div>
            <div className="font-black text-[color:var(--fg)]">{p.name}</div>
            <div className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">{p.desc}</div>
          </div>
        </div>
        <div className="text-right text-[length:var(--type-xs)]">
          <div className="font-bold text-[color:var(--fg)]">{game.siteName(current)}</div>
          <div className="text-[color:var(--fg-muted)]">fitting site</div>
        </div>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-1 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
        <span className="inline-flex items-center gap-1 font-bold uppercase tracking-[0.12em]"><Icon name="grid" size={12} /> Sites</span>
        {sites.map((s) => (
          <Button key={s} size="sm" variant={current === s ? 'secondary' : 'ghost'} active={current === s} onClick={() => setSite(s)} title={game.siteName(s)}>
            {game.siteName(s)}
          </Button>
        ))}
      </div>

      {order ? (
        <div className="mb-2 space-y-1">
          <div className="flex items-baseline justify-between gap-2 text-[length:var(--type-xs)]">
            <span className="text-[color:var(--fg-muted)]">Missing materials</span>
            <span className="text-[color:var(--fg)]">{missingEntries.length === 0 ? 'None aboard needed' : `${missingEntries.length}`}</span>
          </div>
          <div className="space-y-0.5">
            {missingEntries.map(([r, short]) => {
              const have = Math.floor(game.res[r]);
              const need = Math.ceil(p.cost[r] ?? 0);
              const info = RES_INFO[r];
              const unit = town ? Math.ceil(game.buyPrice(town, r)) : 0;
              const rowTitle = `${info.name}: ${fmtNum(Math.min(have, need))} aboard / ${fmtNum(need)} needed — buying ${fmtNum(short ?? 0)} here at ${unit} coins each`;
              return (
                <div key={r} data-workorder-missing={r} title={rowTitle} className="flex items-baseline justify-between gap-2 text-[length:var(--type-xs)]">
                  <span className="inline-flex items-center gap-1 text-[color:var(--fg)]"><ResourceIcon id={r} size={13} title={rowTitle} /> {info.name}</span>
                  <span className="tabular-nums text-[color:var(--fg)]">{fmtNum(Math.min(have, need))}/{fmtNum(need)}</span>
                  <span className={`text-[10px] ${affordable ? 'text-[color:var(--warn)]' : 'text-[color:var(--bad)]'}`}>buy {fmtNum(short ?? 0)} here · <CoinIcon size={11} title={`${unit} coins each at ${town?.name ?? 'this town'}`} />{unit} each</span>
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2 border-t border-[color:var(--line)] pt-1">
            <span className="text-[color:var(--fg)]">Total to fit now</span>
            <span className="inline-flex items-center gap-1 text-[length:var(--type-xs)] font-black text-[color:var(--accent)]"><CoinIcon size={13} title={`${fmtNum(order.price)} coins to buy the missing materials and fit now`} /> {fmtNum(order.price)}</span>
            <span className={`text-[10px] ${affordable ? 'text-[color:var(--good)]' : 'text-[color:var(--bad)]'}`}>
              {affordable ? 'You can afford this now.' : 'Not enough coins.'}
            </span>
          </div>
          {(buyHereQty > 0 || buyHereAffordable) && (
            <div className="mt-1 flex items-baseline justify-between gap-2 text-[10px]">
              <span className="text-[color:var(--fg)]">Buy here: {fmtNum(buyHereQty)} unit{buyHereQty === 1 ? '' : 's'} · <CoinIcon size={11} title={`${fmtNum(buyHereCost)} coins for ${fmtNum(buyHereQty)} missing unit${buyHereQty === 1 ? '' : 's'} here`} />{fmtNum(buyHereCost)}</span>
              <span className="text-[color:var(--fg-muted)]">{buyHereAffordable ? 'affordable' : 'buys what coins and cargo allow'}</span>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-2 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
          Not enough information to quote this fit (part unknown or site taken).
        </div>
      )}

      {error && <p className="mb-2 text-[length:var(--type-xs)] text-[color:var(--bad)]">{error}</p>}
      {note && <p className="mb-2 text-[length:var(--type-xs)] text-[color:var(--fg)]">{note}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {docked && order ? (
          <>
            <Button variant="secondary" data-workorder-buy disabled={!affordable} onClick={buyMissingHere}
              title={affordable ? "Buy-and-fit: buy the missing materials at this town's prices and fit the part now." : 'Not enough coins for the full quote.'}>
              {affordable ? <>Buy missing here · <CoinIcon size={13} title={`${fmtNum(order.price)} coins for the missing materials and fit`} />{fmtNum(order.price)}</> : 'Buy missing here'}
            </Button>
            <Button variant="ghost" onClick={addToProject}
              title={ghostAtSite ? 'A project ghost is already waiting at this site.' : 'Add a project ghost at this site; the project gathers it after Build.'}>
              Add to project
            </Button>
          </>
        ) : (
          <span className="text-[10px] text-[color:var(--fg-muted)]">Dock at a town to buy and fit here.</span>
        )}
      </div>

      {docked && order && !affordable && (
        <p className="mt-1 text-[10px] leading-snug text-[color:var(--fg-muted)]">
          Not enough coins for the full quote — add a project ghost at this site to gather the rest later.
        </p>
      )}
    </div>
  );
}
