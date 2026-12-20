// The pinned, collapsible Project card. M1 keeps the existing plan/goal model: this is the
// one place in the Workshop that shows the current collection plan (goalLabel / goalEntries
// / goalCoins / goalReady from plan.ts) as the "Project" space. The full checklist and
// collection limits still live in Supplies & Plans; Build/ghosts arrive in M3.
import { useState } from 'react';
import type { Game } from '../../game/engine';
import { fmtNum } from '../../game/engine';
import { goalCoins, goalEntries, goalLabel, goalReady } from '../../game/sim/vehicle/plan';
import { Card, IconButton, ProgressBar } from '../common/ui-kit';
import { Icon } from '../common/icons';
import { CoinIcon, ResourceIcon } from '../common/resourceIcons';

export function ProjectCard({ game }: { game: Game }) {
  const [open, setOpen] = useState(true);
  const goal = game.goal;
  return (
    <Card className="p-3" data-project-card>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[length:var(--type-sm)] font-black text-[color:var(--fg)]">
          <Icon name="target" size={15} className="text-[color:var(--accent)]" /> Project
        </div>
        <IconButton label={open ? 'Collapse project' : 'Expand project'} data-project-toggle onClick={() => setOpen((v) => !v)}>
          <Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} />
        </IconButton>
      </div>
      {open ? (
        goal ? (
          <div className="mt-1.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[length:var(--type-xs)] font-bold text-[color:var(--fg)]">{goalLabel(game)}</span>
              <span className={`shrink-0 text-[length:var(--type-xs)] font-bold ${goalReady(game) ? 'text-[color:var(--good)]' : 'text-[color:var(--warn)]'}`}>
                {goalReady(game) ? 'Ready to build' : 'Gathering…'}
              </span>
            </div>
            {goalEntries(game).map(({ r, need, have }) => (
              <div key={r} className="flex items-center gap-2 text-[length:var(--type-xs)]">
                <ResourceIcon id={r} size={13} />
                <ProgressBar value={have} max={need} tone={have >= need ? 'good' : 'accent'} className="min-w-8 flex-1" />
                <span className="w-16 shrink-0 text-right tabular-nums text-[color:var(--fg)]">{fmtNum(Math.min(have, need))}/{fmtNum(need)}</span>
              </div>
            ))}
            {goalCoins(game) > 0 && (
              <div className="flex items-center gap-2 text-[length:var(--type-xs)]">
                <CoinIcon size={13} />
                <ProgressBar value={game.coins} max={goalCoins(game)} tone={game.coins >= goalCoins(game) ? 'good' : 'accent'} className="min-w-8 flex-1" />
                <span className="w-16 shrink-0 text-right tabular-nums text-[color:var(--fg)]">{fmtNum(Math.floor(game.coins))}/{fmtNum(goalCoins(game))}</span>
              </div>
            )}
            <div className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
              The current collection plan; Supplies &amp; Plans holds the full checklist.
            </div>
          </div>
        ) : (
          <div className="mt-1.5 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">No project yet — plan a part or growth from the catalogue.</div>
        )
      ) : null}
    </Card>
  );
}
