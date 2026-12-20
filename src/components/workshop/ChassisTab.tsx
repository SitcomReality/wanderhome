// Workshop side panel: chassis size, frames and locomotion. M1 paper/ink restyle; behavior
// and copy are unchanged. Plan buttons carry data-plan hooks for the M1 scenarios.
import { FRAMES, GRID_MAX_H, GRID_MAX_W, LOCOS, alcoveCost, canExpand, expandCost, frameSupport } from '../../content/index';
import type { Game } from '../../game/engine';
import { LocoTerrain, PartTraits } from '../common/PartInfo';
import { PartIcon } from '../common/ui';
import { Button } from '../common/ui-kit';
import { CostChip } from '../common/cost';
import { Icon } from '../common/icons';

const SECTION = 'mb-1 flex items-center gap-1.5 text-[length:var(--type-xs)] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]';

export function ChassisTab({ game, refresh }: { game: Game; refresh: () => void }) {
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
  return (
    <>
      <h3 className={SECTION}><Icon name="grid" size={13} /> Size</h3>
      <div className="mb-3 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-2.5">
        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="secondary" disabled={!canW || !game.canAfford(ec)} onClick={() => { game.expand('w'); refresh(); }}>Lengthen (+column)</Button>
          <Button size="sm" variant="secondary" disabled={!canH || !game.canAfford(ec)} onClick={() => { game.expand('h'); refresh(); }}>Widen (+row)</Button>
          <Button size="sm" variant="ghost" disabled={maxed} active={expansionPlanned} data-plan="expand" onClick={() => { game.planGoal('expand', 'next'); refresh(); }} title="Gather the missing resources for one more row or column">
            <Icon name="target" size={14} /> {expansionPlanned ? 'Planned' : 'Plan'}
          </Button>
        </div>
        <CostChip cost={ec} game={game} />
        <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">Bigger homes hold more, but every tile adds frame weight. Max {GRID_MAX_W}×{GRID_MAX_H}; this {FRAMES.find((f) => f.id === game.frame)?.name ?? 'frame'} supports {support} tiles{frameFull ? ' (full)' : ` (${area}/${support} used)`}.</p>
        <div className="mt-2 rounded-[var(--radius-sm)] border border-[color:var(--line)] bg-[var(--card)] p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="secondary" disabled={alcoveMaxed || !game.canAfford(ac)} onClick={() => { game.expandAlcove(); refresh(); }}>Build rear alcove</Button>
            <Button size="sm" variant="ghost" disabled={alcoveMaxed} active={alcovePlanned} data-plan="alcove" onClick={() => { game.planGoal('alcove', 'alcove'); refresh(); }} title="Gather the missing resources for a cozy rear alcove">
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
                      <Button size="sm" variant="secondary" onClick={() => { game.buildFrame(f.id); refresh(); }}>Swap to this</Button>
                    ) : (
                      <>
                        <Button size="sm" variant="secondary" disabled={!game.canAfford(f.cost)} onClick={() => { game.buildFrame(f.id); refresh(); }}>Build</Button>
                        <CostChip cost={f.cost} game={game} />
                        <Button size="sm" variant="ghost" active={planned} data-plan={`frame:${f.id}`} onClick={() => { game.planGoal('frame', f.id); refresh(); }} title="Gather the missing resources for this frame">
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
                      <Button size="sm" variant="secondary" onClick={() => { game.buildLoco(l.id); refresh(); }}>Swap to this</Button>
                    ) : (
                      <>
                        <Button size="sm" variant="secondary" disabled={!game.canAfford(l.cost)} onClick={() => { game.buildLoco(l.id); refresh(); }}>Build</Button>
                        <CostChip cost={l.cost} game={game} />
                        <Button size="sm" variant="ghost" active={planned} data-plan={`loco:${l.id}`} onClick={() => { game.planGoal('loco', l.id); refresh(); }} title="Gather the missing resources for this locomotion">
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
    </>
  );
}
