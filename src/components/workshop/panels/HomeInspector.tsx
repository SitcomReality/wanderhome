// The Home inspector: the whole-home view the top-bar home summary (or an empty-stage home
// click) opens — size & growth, frame, and locomotion. Growth, frame and locomotion
// become project ghosts: add one (controller.addProjectItem) or remove the existing
// ghost (controller.removeProjectItem). Owned frames/locomotion that are not equipped
// swap immediately (controller.buildFrame / buildLoco). All project checks read the
// project model (game.project); the project is the only build list.
import { FRAMES, GRID_MAX_H, GRID_MAX_W, LOCOS, alcoveCost, canExpand, expandCost, frameSupport, type Cost } from '../../../content/index';
import type { ProjectItem } from '../../../game/core/types';
import { LocoTerrain, PartTraits } from '../../common/PartInfo';
import { PartIcon } from '../../common/ui';
import { Button, Card } from '../../common/ui-kit';
import { CostChip } from '../../common/cost';
import { Icon } from '../../common/icons';
import { projectHas, projectItemCosts } from '../../../game/sim/vehicle/project';
import type { WorkshopController } from '../types';

const SECTION = 'mb-1 flex items-center gap-1.5 text-[length:var(--type-xs)] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]';

export function HomeInspector({ controller }: { controller: WorkshopController }) {
  const game = controller.game;
  const canW = canExpand(game, 'w');
  const canH = canExpand(game, 'h');
  const canAlcove = canExpand(game, 'alcove');
  const support = frameSupport(game.frame);
  const area = game.gridW * game.gridH;
  const frameFull = area >= support;
  const frameName = FRAMES.find((f) => f.id === game.frame)?.name ?? game.frame;

  /** Sequential cost of a project item when the project already prices it; otherwise
   *  the current content cost. */
  const costForItem = (kind: 'expand' | 'frame' | 'loco' | 'alcove', id: string): Cost => {
    const entry = projectItemCosts(game).find((e) => e.item.kind === kind && e.item.id === id);
    if (entry) return entry.cost;
    if (kind === 'alcove') return alcoveCost(game.gridW, game.gridH);
    if (kind === 'frame') return FRAMES.find((f) => f.id === id)?.cost ?? {};
    if (kind === 'loco') return LOCOS.find((l) => l.id === id)?.cost ?? {};
    return expandCost(game.gridW, game.gridH);
  };

  /** Add a ghost through the controller (refresh on success). */
  const addGhost = (item: ProjectItem) => {
    const r = controller.addProjectItem(item);
    if (r) controller.refresh();
  };

  /** Remove the ghost(s) for one kind+id through the controller. */
  const removeGhost = (kind: 'expand' | 'frame' | 'loco' | 'alcove', id: string) => {
    const idxs: number[] = [];
    game.project.items.forEach((it, i) => { if (it.kind === kind && it.id === id) idxs.push(i); });
    for (let k = idxs.length - 1; k >= 0; k--) {
      if (!controller.removeProjectItem(idxs[k])) break;
    }
    controller.refresh();
  };

  // One growth row: add the ghost when absent, remove it when present.
  const growthRow = (dir: 'w' | 'h', label: string) => {
    const present = projectHas(game, 'expand', dir);
    const can = dir === 'w' ? canW : canH;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {present ? (
          <Button size="sm" variant="primary" data-remove-project={`expand:${dir}`}
            onClick={() => removeGhost('expand', dir)}>Remove from project</Button>
        ) : (
          <Button size="sm" variant="primary" data-add-project={`expand:${dir}`} disabled={!can}
            onClick={() => addGhost({ kind: 'expand', id: dir })}>{label}</Button>
        )}
        <CostChip cost={costForItem('expand', dir)} game={game} />
        {!can && <span className="text-[10px] text-[color:var(--fg-muted)]">The frame can only carry {support} tiles.</span>}
      </div>
    );
  };

  // One alcove row.
  const alcoveRow = () => {
    const present = projectHas(game, 'alcove', 'alcove');
    const can = canAlcove;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {present ? (
          <Button size="sm" variant="primary" data-remove-project="alcove"
            onClick={() => removeGhost('alcove', 'alcove')}>Remove from project</Button>
        ) : (
          <Button size="sm" variant="primary" data-add-project="alcove" disabled={!can}
            onClick={() => addGhost({ kind: 'alcove', id: 'alcove' })}>Add alcove to project</Button>
        )}
        <CostChip cost={costForItem('alcove', 'alcove')} game={game} />
        {!can && <span className="text-[10px] text-[color:var(--fg-muted)]">The frame can only carry {support} tiles.</span>}
      </div>
    );
  };

  return (
    <Card className="p-3" data-home-inspector>
      <div className="mb-2 flex items-center gap-1.5 text-[length:var(--type-sm)] font-black text-[color:var(--fg)]">
        <Icon name="roof" size={15} className="text-[color:var(--accent)]" /> Home
        <span className="truncate text-[length:var(--type-xs)] font-semibold text-[color:var(--fg-muted)]">
          · {game.gridW}×{game.gridH} tiles · {frameName}
        </span>
      </div>
      {controller.failure && (
        <div className="mb-2 flex items-start gap-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--bad)]">
          <Icon name="warn" size={12} className="mt-0.5 shrink-0" />
          <span>{controller.failure}</span>
        </div>
      )}
      <h3 className={SECTION}><Icon name="grid" size={13} /> Size</h3>
      <div className="mb-3 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-2.5">
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          {growthRow('w', 'Add column to project')}
          {growthRow('h', 'Add row to project')}
        </div>
        <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">Bigger homes hold more, but every tile adds frame weight. Max {GRID_MAX_W}×{GRID_MAX_H}; this {frameName} supports {support} tiles{frameFull ? ' (full)' : ` (${area}/${support} used)`}.</p>
        <div className="mt-2 rounded-[var(--radius-sm)] border border-[color:var(--line)] bg-[var(--card)] p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {alcoveRow()}
          </div>
          <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{!canAlcove ? 'The house is as long as it gets — no room for an alcove behind.' : `Moves the rear wall back one bay (to ${game.gridW + 1}×${game.gridH}) and fits a second window edge on the new rear hull.`}</p>
        </div>
      </div>
      <h3 className={SECTION}><Icon name="layers" size={13} /> Frame</h3>
      <div className="mb-3 space-y-1.5">
        {FRAMES.filter((f) => game.known.includes(f.id)).map((f) => {
          const owned = game.ownedFrames.includes(f.id), eq = game.frame === f.id;
          const inProject = projectHas(game, 'frame', f.id);
          return (
            <div key={f.id} className={`flex gap-2.5 rounded-[var(--radius-md)] border p-2 ${eq ? 'border-[color:var(--accent)] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--card))]' : 'border-[color:var(--line)] bg-[var(--card)]'}`}>
              <PartIcon id={f.id} size={42} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-[length:var(--type-sm)] text-[color:var(--fg)]">{f.name}</b>
                  {eq && <span className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--accent)]">Equipped</span>}
                </div>
                <div className="mb-1 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">{f.desc} Supports {f.support ?? '—'} tiles.</div>
                <PartTraits id={f.id} />
                {!eq && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {owned ? (
                      <Button size="sm" variant="secondary" data-build-frame={f.id} onClick={() => { controller.buildFrame(f.id); controller.refresh(); }}>Swap to this</Button>
                    ) : inProject ? (
                      <Button size="sm" variant="ghost" data-remove-project={`frame:${f.id}`} onClick={() => removeGhost('frame', f.id)}>Remove from project</Button>
                    ) : (
                      <Button size="sm" variant="primary" data-add-project={`frame:${f.id}`} onClick={() => addGhost({ kind: 'frame', id: f.id })}>Add to project</Button>
                    )}
                    <CostChip cost={f.cost} game={game} />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <h3 className={SECTION}><Icon name="speed" size={13} /> Locomotion</h3>
      <div className="space-y-1.5">
        {LOCOS.filter((l) => game.known.includes(l.id)).map((l) => {
          const owned = game.ownedLocos.includes(l.id), eq = game.loco === l.id;
          const inProject = projectHas(game, 'loco', l.id);
          return (
            <div key={l.id} className={`flex gap-2.5 rounded-[var(--radius-md)] border p-2 ${eq ? 'border-[color:var(--accent)] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--card))]' : 'border-[color:var(--line)] bg-[var(--card)]'}`}>
              <PartIcon id={l.id} size={42} animate={eq} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <b className="text-[length:var(--type-sm)] text-[color:var(--fg)]">{l.name}</b>
                  {eq && <span className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--accent)]">Equipped</span>}
                </div>
                <div className="mb-1 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">{l.desc}</div>
                <PartTraits id={l.id} />
                <LocoTerrain id={l.id} />
                {!eq && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {owned ? (
                      <Button size="sm" variant="secondary" data-build-loco={l.id} onClick={() => { controller.buildLoco(l.id); controller.refresh(); }}>Swap to this</Button>
                    ) : inProject ? (
                      <Button size="sm" variant="ghost" data-remove-project={`loco:${l.id}`} onClick={() => removeGhost('loco', l.id)}>Remove from project</Button>
                    ) : (
                      <Button size="sm" variant="primary" data-add-project={`loco:${l.id}`} onClick={() => addGhost({ kind: 'loco', id: l.id })}>Add to project</Button>
                    )}
                    <CostChip cost={l.cost} game={game} />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
