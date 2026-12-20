// The Home inspector: the whole-home view the top-bar home summary (or an empty-stage home
// click) opens — size & growth, frame, and locomotion. Replaces the old side tab; every
// action goes through the Workshop controller so the shell keeps it undoable, refusals
// show inline, and the data-plan / data-grow / data-build-* test hooks stay in place.
import { FRAMES, GRID_MAX_H, GRID_MAX_W, LOCOS, alcoveCost, canExpand, expandCost, frameSupport } from '../../content/index';
import { LocoTerrain, PartTraits } from '../common/PartInfo';
import { PartIcon } from '../common/ui';
import { Button, Card } from '../common/ui-kit';
import { CostChip } from '../common/cost';
import { Icon } from '../common/icons';
import type { WorkshopController } from './types';

const SECTION = 'mb-1 flex items-center gap-1.5 text-[length:var(--type-xs)] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]';

export function HomeInspector({ controller }: { controller: WorkshopController }) {
  const game = controller.game;
  const ec = expandCost(game.gridW, game.gridH);
  const ac = alcoveCost(game.gridW, game.gridH);
  const canW = canExpand(game, 'w');
  const canH = canExpand(game, 'h');
  const canAlcove = canExpand(game, 'alcove');
  const support = frameSupport(game.frame);
  const area = game.gridW * game.gridH;
  const frameFull = area >= support;
  const maxed = !canW && !canH;
  const alcoveMaxed = !canAlcove;
  const expansionPlanned = game.goal?.kind === 'expand';
  const alcovePlanned = game.goal?.kind === 'alcove';
  const frameName = FRAMES.find((f) => f.id === game.frame)?.name ?? game.frame;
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
          <Button size="sm" variant="secondary" disabled={!canW || !game.canAfford(ec)} data-grow="w" onClick={() => { controller.expand('w'); }}>Lengthen (+column)</Button>
          <Button size="sm" variant="secondary" disabled={!canH || !game.canAfford(ec)} data-grow="h" onClick={() => { controller.expand('h'); }}>Widen (+row)</Button>
          <Button size="sm" variant="ghost" disabled={maxed} active={expansionPlanned} data-plan="expand" onClick={() => { controller.planGoal('expand', 'next'); controller.refresh(); }} title="Gather the missing resources for one more row or column">
            <Icon name="target" size={14} /> {expansionPlanned ? 'Planned' : 'Plan'}
          </Button>
        </div>
        <CostChip cost={ec} game={game} />
        <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">Bigger homes hold more, but every tile adds frame weight. Max {GRID_MAX_W}×{GRID_MAX_H}; this {frameName} supports {support} tiles{frameFull ? ' (full)' : ` (${area}/${support} used)`}.</p>
        <div className="mt-2 rounded-[var(--radius-sm)] border border-[color:var(--line)] bg-[var(--card)] p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="secondary" disabled={alcoveMaxed || !game.canAfford(ac)} data-grow="alcove" onClick={() => { controller.expandAlcove(); }}>Build rear alcove</Button>
            <Button size="sm" variant="ghost" disabled={alcoveMaxed} active={alcovePlanned} data-plan="alcove" onClick={() => { controller.planGoal('alcove', 'alcove'); controller.refresh(); }} title="Gather the missing resources for a cozy rear alcove">
              <Icon name="target" size={14} /> {alcovePlanned ? 'Alcove planned' : 'Plan alcove'}
            </Button>
            <CostChip cost={ac} game={game} />
          </div>
          <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">{alcoveMaxed
            ? 'The house is as long as it gets — no room for an alcove behind.'
            : `Moves the rear wall back one bay (to ${game.gridW + 1}×${game.gridH}) and fits a second window edge on the new rear hull.`}</p>
        </div>
      </div>
      <h3 className={SECTION}><Icon name="layers" size={13} /> Frame</h3>
      <div className="mb-3 space-y-1.5">
        {FRAMES.filter((f) => game.known.includes(f.id)).map((f) => {
          const owned = game.ownedFrames.includes(f.id), eq = game.frame === f.id;
          const planned = game.goal?.kind === 'frame' && game.goal.id === f.id;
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
                      <Button size="sm" variant="secondary" data-build-frame={f.id} onClick={() => { controller.buildFrame(f.id); }}>Swap to this</Button>
                    ) : (
                      <>
                        <Button size="sm" variant="secondary" disabled={!game.canAfford(f.cost)} data-build-frame={f.id} onClick={() => { controller.buildFrame(f.id); }}>Build</Button>
                        <CostChip cost={f.cost} game={game} />
                        <Button size="sm" variant="ghost" active={planned} data-plan={`frame:${f.id}`} onClick={() => { controller.planGoal('frame', f.id); controller.refresh(); }} title="Gather the missing resources for this frame">
                          <Icon name="target" size={14} /> {planned ? 'Planned' : 'Plan'}
                        </Button>
                      </>
                    )}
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
          const planned = game.goal?.kind === 'loco' && game.goal.id === l.id;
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
                      <Button size="sm" variant="secondary" data-build-loco={l.id} onClick={() => { controller.buildLoco(l.id); }}>Swap to this</Button>
                    ) : (
                      <>
                        <Button size="sm" variant="secondary" disabled={!game.canAfford(l.cost)} data-build-loco={l.id} onClick={() => { controller.buildLoco(l.id); }}>Build</Button>
                        <CostChip cost={l.cost} game={game} />
                        <Button size="sm" variant="ghost" active={planned} data-plan={`loco:${l.id}`} onClick={() => { controller.planGoal('loco', l.id); controller.refresh(); }} title="Gather the missing resources for this locomotion">
                          <Icon name="target" size={14} /> {planned ? 'Planned' : 'Plan'}
                        </Button>
                      </>
                    )}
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
