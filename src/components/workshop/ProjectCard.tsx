// The one shared project card (M3): the single project model (game.project) shown in the
// Workshop right panel, the Supplies modal and the world HUD. Every mutation goes
// through the optional actions callbacks — without them the card is read-only and
// never touches the project. Costs, labels and statuses come from the project sim
// helpers (sim/vehicle/project.ts); there is no second model in the UI.
import { useState } from 'react';
import type { Game } from '../../game/engine';
import {
  projectActive,
  projectCoins,
  projectEntries,
  projectInputs,
  projectItemCosts,
  projectLabel,
  projectReady,
} from '../../game/sim/vehicle/project';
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

export function ProjectCard({ game, variant = 'workshop', actions }: ProjectCardProps) {
  const [open, setOpen] = useState(true);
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
          <Icon name="target" size={15} className="shrink-0 text-[color:var(--accent)]" />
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
                return (
                  <div key={index} data-project-item={index} className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[length:var(--type-xs)]">
                    <span className="truncate text-[color:var(--fg)]">{projectLabel(game, item)}</span>
                    {costEntry ? <CostChip cost={costEntry.cost} game={game} /> : null}
                    <span className="shrink-0 text-[color:var(--fg-muted)]">{itemStatus(index, active, blocked)}</span>
                    {!armed && typeof actions?.removeItem === 'function' && (
                      <Button size="sm" variant="ghost" data-project-remove={index} onClick={() => actions.removeItem!(index)}>Remove</Button>
                    )}
                    {!armed && typeof actions?.reorderItem === 'function' && index > 0 && (
                      <Button size="sm" variant="ghost" data-project-up={index} onClick={() => actions.reorderItem!(index, index - 1)}>↑</Button>
                    )}
                    {!armed && typeof actions?.reorderItem === 'function' && index < items.length - 1 && (
                      <Button size="sm" variant="ghost" data-project-down={index} onClick={() => actions.reorderItem!(index, index + 1)}>↓</Button>
                    )}
                    {item.kind === 'module' && typeof item.site === 'number' && game.docked && typeof actions?.buyMissing === 'function' && (
                      <Button size="sm" variant="ghost" data-project-buy={index} onClick={() => actions.buyMissing!(index)}>Buy missing here</Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {!armed && items.length > 0 && (
            <Button size="sm" variant="primary" data-project-build disabled={typeof actions?.arm !== 'function'} onClick={() => actions?.arm?.()}>Build</Button>
          )}
          {armed && !paused && (
            <Button size="sm" variant="secondary" data-project-pause disabled={typeof actions?.pause !== 'function'} onClick={() => actions?.pause?.()}>Pause</Button>
          )}
          {armed && paused && (
            <Button size="sm" variant="secondary" data-project-resume disabled={typeof actions?.resume !== 'function'} onClick={() => actions?.resume?.()}>Resume</Button>
          )}
          {armed && (
            <Button size="sm" variant="ghost" data-project-cancel disabled={typeof actions?.cancel !== 'function'} onClick={() => actions?.cancel?.()}>Cancel</Button>
          )}
          {items.length > 0 && (
            <div className="space-y-1 pt-1.5" data-project-totals>
              {entries.map(({ r, need, have }) => (
                <div key={r} className="flex items-center gap-2 text-[length:var(--type-xs)]">
                  <ResourceIcon id={r} size={13} />
                  <ProgressBar value={have} max={need} tone={have >= need ? 'good' : 'accent'} className="min-w-8 flex-1" />
                  <span className="w-16 shrink-0 text-right tabular-nums text-[color:var(--fg)]">{fmtNum(Math.min(have, need))}/{fmtNum(need)}</span>
                </div>
              ))}
              {coins > 0 && (
                <div className="flex items-center gap-2 text-[length:var(--type-xs)]">
                  <CoinIcon size={13} />
                  <ProgressBar value={game.coins} max={coins} tone={game.coins >= coins ? 'good' : 'accent'} className="min-w-8 flex-1" />
                  <span className="w-16 shrink-0 text-right tabular-nums text-[color:var(--fg)]">{fmtNum(Math.floor(game.coins))}/{fmtNum(coins)}</span>
                </div>
              )}
              {Object.keys(inputs).length > 0 && (
                <div className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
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
