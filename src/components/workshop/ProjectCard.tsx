// The one shared project card (M3): the single project model (game.project) shown in the
// Workshop right panel, the Supplies modal and the world HUD. Every mutation goes
// through the optional actions callbacks — without them the card is read-only and
// never touches the project. Costs, labels and statuses come from the project sim
// helpers (sim/vehicle/project.ts); there is no second model in the UI.
//
// "Buy missing here" works for every costed item while docked: modules buy-and-fit at
// their planned site, while frame/loco/expand/alcove buy-and-build only the NEXT item
// (index 0) through the real Workshop primitives (see workOrder.ts). Later non-module rows
// keep a disabled button whose tooltip says why; a failed buy is surfaced from
// game.lastPlaceError right after the synchronous action so the same card works in the
// Workshop, Supplies and HUD (where the action callbacks return void).
import { useState } from 'react';
import type { Game } from '../../game/engine';
import { RES_INFO } from '../../content/index';
import {
  itemReady,
  projectActive,
  projectCoins,
  projectEntries,
  projectInputs,
  projectItemCosts,
  projectLabel,
  projectReady,
} from '../../game/sim/vehicle/project';
import { EARLIER_PROJECT_ITEMS, projectBuyRefusal } from '../../game/sim/vehicle/workOrder';
import { Card, Button, IconButton, ProgressBar } from '../common/ui-kit';
import { Icon } from '../common/icons';
import { CostChip } from '../common/cost';
import { CoinIcon, ResourceIcon } from '../common/resourceIcons';
import { fmtNum } from '../../game/engine';

export interface ProjectCardActions {
  arm?: () => void;
  pause?: () => void;
  resume?: () => void;
  cancel?: () => void;
  removeItem?: (index: number) => void;
  reorderItem?: (index: number, to: number) => void;
  buyMissing?: (index: number) => void;
  openSupplies?: () => void;
}

export interface ProjectCardProps {
  game: Game;
  variant?: 'workshop' | 'supplies' | 'hud';
  actions?: ProjectCardActions;
}

/** Per-item status for one row of the project list. */
function itemStatus(index: number, active: boolean, blocked: string | null): string {
  if (blocked && index === 0) return 'blocked';
  if (active && index === 0) return 'next';
  return 'in project';
}

/** Native tooltip for one progress row: name, have/need and what is still to gather. */
function resourceRowTitle(r: string, have: number, need: number): string {
  const name = RES_INFO[r]?.name ?? r;
  const short = Math.max(0, need - have);
  return `${name}: ${fmtNum(have)} aboard / ${fmtNum(need)} needed for the project` +
    (short > 0 ? ` (${fmtNum(short)} still to gather)` : ' (enough aboard)');
}

/** Native tooltip for the coin progress row (same have/need shape as resources). */
function coinRowTitle(have: number, need: number): string {
  const short = Math.max(0, need - have);
  return `Coins: ${fmtNum(have)} in the purse / ${fmtNum(need)} needed for the project` +
    (short > 0 ? ` (${fmtNum(short)} more to earn)` : ' (enough coins)');
}

export function ProjectCard({ game, variant = 'workshop', actions }: ProjectCardProps) {
  const [open, setOpen] = useState(true);
  // The last failed "Buy missing here" refusal. HUD and Stores callbacks return void, so
  // the card reads game.lastPlaceError right after the synchronous action; the equality
  // guard below hides the message as soon as any other action replaces/clears that field.
  const [buyError, setBuyError] = useState<string | null>(null);
  const items = game.project.items;
  const armed = game.project.armed;
  const paused = game.project.paused;
  const active = projectActive(game);
  const blocked = game.projectBlocked;
  const ready = projectReady(game);
  const costs = projectItemCosts(game);
  const entries = projectEntries(game);
  const coins = projectCoins(game);
  const inputs = projectInputs(game);
  // In the HUD the header opens the Supplies modal.
  const openStores = variant === 'hud' && typeof actions?.openSupplies === 'function';
  // The Workshop's empty project is just one compact row, so the catalogue below gets
  // the vertical room; HUD/Supplies keep their fuller empty state.
  const compactEmpty = variant === 'workshop' && items.length === 0;
  const canBuyHere = Boolean(game.docked) && typeof actions?.buyMissing === 'function';
  const showBuyError = buyError !== null && game.lastPlaceError === buyError ? buyError : null;

  /** Run one buy action and capture its (possibly void-returning) refusal reason. */
  const buy = (index: number) => {
    setBuyError(null);
    actions?.buyMissing?.(index);
    setBuyError(game.lastPlaceError ?? null);
  };
  /** Every other project action clears a stale buy refusal; the equality guard handles
   *  actions that overwrite lastPlaceError with something else. */
  const act = (fn?: () => void) => {
    setBuyError(null);
    fn?.();
  };

  let statusText: string;
  if (items.length === 0) statusText = 'No project yet — add a design from the catalogue.';
  else if (!armed) statusText = 'In project — Build starts the work';
  else if (paused) statusText = 'Paused';
  else if (blocked) statusText = blocked;
  else if (ready) statusText = 'Ready to build';
  else statusText = 'Building…';

  const statusNote = items.length === 0
    ? '—'
    : !armed
      ? 'needed'
      : paused
        ? 'Paused'
        : ready
          ? 'Ready to build'
          : 'Building…';

  return (
    <Card className={variant === 'hud' ? 'p-2' : compactEmpty ? 'px-2.5 py-2' : 'p-3'} data-project-card>
      <div
        className="flex items-center justify-between gap-2"
        data-project-open-stores={openStores ? 'stores' : undefined}
        onClick={openStores && actions?.openSupplies ? () => actions.openSupplies!() : undefined}
      >
        <div className="flex min-w-0 items-center gap-1.5 text-[length:var(--type-sm)] font-black text-[color:var(--fg)]">
          <Icon name="target" size={15} className="shrink-0 text-[color:var(--accent)]" title="Current build project" />
          <span className="shrink-0">Project</span>
          {compactEmpty && open && (
            <span className="truncate text-[length:var(--type-xs)] font-normal text-[color:var(--fg-muted)]" data-project-status>
              No project yet — add a design.
            </span>
          )}
        </div>
        <IconButton label={open ? 'Collapse project' : 'Expand project'} data-project-toggle className="shrink-0" onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}>
          <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} />
        </IconButton>
      </div>
      {open && !compactEmpty ? (
        <div className="mt-1.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2" data-project-status>
            <span className="truncate text-[length:var(--type-xs)] font-bold text-[color:var(--fg)]">{statusText}</span>
            <span className={`shrink-0 text-[length:var(--type-xs)] font-bold ${statusNote === 'Ready to build' || statusNote === 'Building…' ? 'text-[color:var(--fg-muted)]' : 'text-[color:var(--accent)]'}`}>
              {statusNote}
            </span>
          </div>
          {items.length > 0 && (
            <div className="space-y-1">
              {items.map((item, index) => {
                const costEntry = costs.find((e) => e.item === item);
                const isModule = item.kind === 'module';
                // Costed items (and a blocked growth row) show the per-item buy action while
                // docked. Modules keep their existing quote + fit path; every non-module row
                // keeps a button, disabled with a reason when it cannot run (later rows,
                // blocked growth), so the capability is never silently hidden.
                const buyHere = canBuyHere && (isModule ? typeof item.site === 'number' : true);
                let buyLabel = 'Buy missing here';
                let buyTitle = '';
                let buyDisabled = false;
                if (buyHere) {
                  if (isModule) {
                    buyTitle = "Buy-and-fit: buy the missing materials at this town's prices and fit the part now.";
                  } else if (index > 0) {
                    buyDisabled = true;
                    buyTitle = projectBuyRefusal(game, index) ?? EARLIER_PROJECT_ITEMS;
                  } else {
                    const refusal = projectBuyRefusal(game, index);
                    if (refusal) {
                      buyDisabled = true;
                      buyTitle = refusal;
                    } else if (itemReady(game, item)) {
                      buyLabel = 'Build here';
                      buyTitle = 'Build here: already affordable — builds it now from what is aboard, buying nothing.';
                    } else {
                      buyTitle = "Buy-and-build: buy the missing materials at this town's prices and build it now.";
                    }
                  }
                }
                return (
                  <div key={index} data-project-item={index} className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[length:var(--type-xs)]">
                    <span className="truncate text-[color:var(--fg)]">{projectLabel(game, item)}</span>
                    {costEntry ? <CostChip cost={costEntry.cost} game={game} /> : null}
                    <span className="shrink-0 text-[color:var(--fg-muted)]">{itemStatus(index, active, blocked)}</span>
                    {!armed && typeof actions?.removeItem === 'function' && (
                      <Button size="sm" variant="ghost" data-project-remove={index} title="Remove this item from the project" onClick={() => act(() => actions.removeItem!(index))}>Remove</Button>
                    )}
                    {!armed && typeof actions?.reorderItem === 'function' && index > 0 && (
                      <Button size="sm" variant="ghost" data-project-up={index} title="Move this item earlier in the build order" onClick={() => act(() => actions.reorderItem!(index, index - 1))}>↑</Button>
                    )}
                    {!armed && typeof actions?.reorderItem === 'function' && index < items.length - 1 && (
                      <Button size="sm" variant="ghost" data-project-down={index} title="Move this item later in the build order" onClick={() => act(() => actions.reorderItem!(index, index + 1))}>↓</Button>
                    )}
                    {buyHere && (buyDisabled ? (
                      // Wrap the disabled button so the reason still appears as a native
                      // tooltip in browsers that do not show titles on disabled controls.
                      <span className="inline-flex" title={buyTitle}>
                        <Button size="sm" variant="ghost" data-project-buy={index} disabled title={buyTitle}>{buyLabel}</Button>
                      </span>
                    ) : (
                      <Button size="sm" variant="ghost" data-project-buy={index} title={buyTitle} onClick={() => buy(index)}>{buyLabel}</Button>
                    ))}
                  </div>
                );
              })}
              {showBuyError && (
                <div data-project-buy-error role="alert" className="flex items-start gap-1 text-[length:var(--type-xs)] leading-snug text-[color:var(--bad)]">
                  <Icon name="warn" size={11} className="mt-0.5 shrink-0" />
                  <span>{showBuyError}</span>
                </div>
              )}
            </div>
          )}
          {!armed && items.length > 0 && (
            <Button size="sm" variant="primary" data-project-build disabled={typeof actions?.arm !== 'function'} title="Start the project: the crew gathers what is missing and builds in order." onClick={() => act(() => actions?.arm?.())}>Build</Button>
          )}
          {armed && !paused && (
            <Button size="sm" variant="secondary" data-project-pause disabled={typeof actions?.pause !== 'function'} title="Pause the armed project — items not yet built wait." onClick={() => act(() => actions?.pause?.())}>Pause</Button>
          )}
          {armed && paused && (
            <Button size="sm" variant="secondary" data-project-resume disabled={typeof actions?.resume !== 'function'} title="Resume the paused project." onClick={() => act(() => actions?.resume?.())}>Resume</Button>
          )}
          {armed && (
            <Button size="sm" variant="ghost" data-project-cancel disabled={typeof actions?.cancel !== 'function'} title="Cancel the project — parts already built stay." onClick={() => act(() => actions?.cancel?.())}>Cancel</Button>
          )}
          {items.length > 0 && (
            <div className="space-y-1 pt-1.5" data-project-totals>
              {entries.map(({ r, need, have }) => {
                const title = resourceRowTitle(r, have, need);
                return (
                  <div key={r} data-project-row={r} title={title} className="flex items-center gap-2 text-[length:var(--type-xs)]">
                    <ResourceIcon id={r} size={13} title={title} />
                    <span data-project-progress={r} title={title} className="inline-flex min-w-8 flex-1">
                      <ProgressBar value={have} max={need} tone={have >= need ? 'good' : 'accent'} className="w-full" />
                    </span>
                    <span className="w-16 shrink-0 text-right tabular-nums text-[color:var(--fg)]">{fmtNum(Math.min(have, need))}/{fmtNum(need)}</span>
                  </div>
                );
              })}
              {coins > 0 && (() => {
                const haveCoins = Math.floor(game.coins);
                const title = coinRowTitle(haveCoins, coins);
                return (
                  <div data-project-row="coins" title={title} className="flex items-center gap-2 text-[length:var(--type-xs)]">
                    <CoinIcon size={13} title={title} />
                    <span data-project-progress="coins" title={title} className="inline-flex min-w-8 flex-1">
                      <ProgressBar value={game.coins} max={coins} tone={game.coins >= coins ? 'good' : 'accent'} className="w-full" />
                    </span>
                    <span className="w-16 shrink-0 text-right tabular-nums text-[color:var(--fg)]">{fmtNum(haveCoins)}/{fmtNum(coins)}</span>
                  </div>
                );
              })()}
              {Object.keys(inputs).length > 0 && (
                <div className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]" title="Installed processors turn these extra hold inputs into the refined materials the project needs.">
                  ⚙️ Also gathering processor inputs: {Object.entries(inputs).map(([r, n]) => `${r} ${n}`).join(' · ')}
                </div>
              )}
              <div className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">{armed ? 'gathering' : 'needed'}</div>
            </div>
          )}
          {blocked && <div className="text-[length:var(--type-xs)] text-[color:var(--bad)]">{blocked}</div>}
        </div>
      ) : null}
    </Card>
  );
}
