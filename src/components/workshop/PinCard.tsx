// A wishlisted blueprint: where it's sold, or what it costs to build once known. Theme-
// adaptive: reads the semantic surface vars so it works on the paper Workshop and the
// warm-ink HUD.
import { useMemo } from 'react';
import { PART } from '../../content/index';
import type { Game } from '../../game/engine';
import { fmtNum } from '../../game/engine';
import { PartIcon } from '../common/ui';
import { Button, IconButton } from '../common/ui-kit';
import { Icon } from '../common/icons';
import { CostChip } from '../common/cost';
import { projectHas } from '../../game/sim/vehicle/project';
import { CoinIcon } from '../common/resourceIcons';

export function PinCard({ game, id, onChange, small = false }: { game: Game; id: string; onChange?: () => void; small?: boolean }) {
  const p = PART[id];
  if (!p) return null;
  const known = game.known.includes(id);
  // whereSold() scans every town; cache it until the town roster or known set changes.
  const where = useMemo(() => game.whereSold(id), [game.known.join(','), Object.keys(game.towns).join(',')]);
  const owned = (p.kind === 'loco' && game.ownedLocos.includes(id)) || (p.kind === 'frame' && game.ownedFrames.includes(id));
  const inProject = projectHas(game, p.kind, id);
  return (
    <div className={`flex items-start gap-2 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] ${small ? 'p-1.5' : 'p-2'}`}>
      <PartIcon id={id} size={small ? 28 : 36} />
      <div className="min-w-0 flex-1 text-[length:var(--type-xs)]">
        <div className="flex items-center justify-between gap-1">
          <b className="truncate text-[color:var(--fg)]">{p.name}</b>
          <IconButton label={`Unpin ${p.name}`} title="Unpin" onClick={() => { game.togglePin(id); onChange?.(); }} className="-mr-1 -mt-1 h-6 w-6">
            <Icon name="close" size={12} />
          </IconButton>
        </div>
        {owned ? (
          <div className="inline-flex items-center gap-1 text-[color:var(--good)]"><Icon name="check" size={12} title="Built: owned and ready on the house" /> Built</div>
        ) : known ? (
          <>
            <div className="text-[color:var(--good)]">Blueprint known · build cost:</div>
            <CostChip cost={p.cost} game={game} className="mt-0.5" />
            {p.kind !== 'module' && (
              <div className="mt-1 flex gap-1">
                {inProject ? (
                  <Button size="sm" variant="ghost" data-remove-project={`pin:${id}`} onClick={() => {
                    const idxs: number[] = [];
                    game.project.items.forEach((it, i) => { if (it.kind === p.kind && it.id === id) idxs.push(i); });
                    for (let k = idxs.length - 1; k >= 0; k--) game.removeProjectItem(idxs[k]);
                    onChange?.();
                  }}>Remove from project</Button>
                ) : (
                  <Button size="sm" variant="ghost" data-add-project={`pin:${id}`} onClick={() => {
                    const r = game.addProjectItem({ kind: p.kind, id });
                    if (r.ok) onChange?.();
                  }}>Add to project</Button>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <div className="text-[color:var(--fg-muted)]">
              {where ? (
                <>Sold at <b className="text-[color:var(--fg)]">{where.name}</b> · {Math.round(where.d)}t · <span className="inline-flex items-center gap-0.5 text-[color:var(--warn)]"><CoinIcon size={12} title={`Blueprint price at ${where.name}: ${fmtNum(game.blueprintPrice(where, id))} coins`} />{fmtNum(game.blueprintPrice(where, id))}</span></>
              ) : 'Location unknown'}
            </div>
            {where && (
              <div className="mt-1">
                <Button size="sm" variant="ghost" title={`Set a waypoint to ${where.name}`} onClick={() => { game.setWaypoint(where.x, where.y); onChange?.(); }}>
                  <Icon name="flag" size={13} /> Go there
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
