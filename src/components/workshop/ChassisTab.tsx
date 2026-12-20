// Workshop side panel: chassis size, frames and locomotion.
import { FRAMES, GRID_MAX_H, GRID_MAX_W, LOCOS, alcoveCost, canExpand, expandCost, frameSupport } from '../../content/index';
import type { Game } from '../../game/engine';
import { LocoTerrain, PartTraits } from '../common/PartInfo';
import { Btn, CostView, PartIcon } from '../common/ui';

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
        <h3 className="mb-1 text-xs font-black uppercase tracking-widest text-amber-300">Size</h3>
        <div className="mb-3 rounded-xl bg-white/[0.03] p-2.5">
          <div className="mb-1.5 flex flex-wrap gap-1.5">
            <Btn disabled={!canW || !game.canAfford(ec)} onClick={() => { game.expand('w'); refresh(); }}>Lengthen (+column)</Btn>
            <Btn disabled={!canH || !game.canAfford(ec)} onClick={() => { game.expand('h'); refresh(); }}>Widen (+row)</Btn>
            <Btn disabled={maxed} active={expansionPlanned} onClick={() => { game.planGoal('expand', 'next'); refresh(); }} title="Gather the missing resources for one more row or column">🎯 {expansionPlanned ? 'Planned' : 'Plan'}</Btn>
          </div>
          <CostView cost={ec} game={game} />
          <p className="mt-1 text-[10px] text-stone-500">Bigger homes hold more, but every tile adds frame weight. Max {GRID_MAX_W}×{GRID_MAX_H}; this {FRAMES.find((f) => f.id === game.frame)?.name ?? 'frame'} supports {support} tiles{frameFull ? ' (full)' : ` (${area}/${support} used)`}.</p>
          <div className="mt-2 rounded-lg border border-white/8 bg-black/20 p-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Btn disabled={alcoveMaxed || !game.canAfford(ac)} onClick={() => { game.expandAlcove(); refresh(); }}>Build rear alcove</Btn>
              <Btn disabled={alcoveMaxed} active={alcovePlanned} onClick={() => { game.planGoal('alcove', 'alcove'); refresh(); }} title="Gather the missing resources for a cozy rear alcove">🎯 {alcovePlanned ? 'Alcove planned' : 'Plan alcove'}</Btn>
              <CostView cost={ac} game={game} />
            </div>
            <p className="mt-1 text-[10px] text-stone-500">{alcoveMaxed
              ? 'The house is as long as it gets — no room for an alcove behind.'
              : `Moves the rear wall back one bay (to ${game.gridW + 1}×${game.gridH}) and fits a second window edge on the new rear hull.`}</p>
          </div>
        </div>
        <h3 className="mb-1 text-xs font-black uppercase tracking-widest text-amber-300">Frame</h3>
        <div className="mb-3 space-y-1.5">
          {FRAMES.filter((f) => game.known.includes(f.id)).map((f) => {
            const owned = game.ownedFrames.includes(f.id), eq = game.frame === f.id;
            const planned = game.goal?.kind === 'frame' && game.goal.id === f.id;
            return (
              <div key={f.id} className={`flex gap-2.5 rounded-xl border p-2 ${eq ? 'border-amber-300/60 bg-amber-400/10' : 'border-white/8 bg-white/[0.03]'}`}>
                <PartIcon id={f.id} size={42} />
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between"><b className="text-sm text-stone-100">{f.name}</b>{eq && <span className="text-[10px] font-bold text-amber-300">EQUIPPED</span>}</div>
                  <div className="mb-1 text-[11px] text-stone-400">{f.desc} Supports {f.support ?? '—'} tiles.</div>
                  <PartTraits id={f.id} />
                  {!eq && <div className="mt-1 flex flex-wrap items-center gap-2">{owned ? <Btn onClick={() => { game.buildFrame(f.id); refresh(); }}>Swap to this</Btn> : <><Btn disabled={!game.canAfford(f.cost)} onClick={() => { game.buildFrame(f.id); refresh(); }}>Build</Btn><CostView cost={f.cost} game={game} /><Btn active={planned} onClick={() => { game.planGoal('frame', f.id); refresh(); }} title="Gather the missing resources for this frame">🎯 {planned ? 'Planned' : 'Plan'}</Btn></>}</div>}
                </div>
              </div>
            );
          })}
        </div>
        <h3 className="mb-1 text-xs font-black uppercase tracking-widest text-amber-300">Locomotion</h3>
        <div className="space-y-1.5">
          {LOCOS.filter((l) => game.known.includes(l.id)).map((l) => {
            const owned = game.ownedLocos.includes(l.id), eq = game.loco === l.id;
            const planned = game.goal?.kind === 'loco' && game.goal.id === l.id;
            return (
              <div key={l.id} className={`flex gap-2.5 rounded-xl border p-2 ${eq ? 'border-amber-300/60 bg-amber-400/10' : 'border-white/8 bg-white/[0.03]'}`}>
                <PartIcon id={l.id} size={42} animate={eq} />
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between"><b className="text-sm text-stone-100">{l.name}</b>{eq && <span className="text-[10px] font-bold text-amber-300">EQUIPPED</span>}</div>
                  <div className="mb-1 text-[11px] text-stone-400">{l.desc}</div>
                  <PartTraits id={l.id} />
                  <LocoTerrain id={l.id} />
                  {!eq && <div className="mt-1 flex flex-wrap items-center gap-2">{owned ? <Btn onClick={() => { game.buildLoco(l.id); refresh(); }}>Swap to this</Btn> : <><Btn disabled={!game.canAfford(l.cost)} onClick={() => { game.buildLoco(l.id); refresh(); }}>Build</Btn><CostView cost={l.cost} game={game} /><Btn active={planned} onClick={() => { game.planGoal('loco', l.id); refresh(); }} title="Gather the missing resources for this locomotion">🎯 {planned ? 'Planned' : 'Plan'}</Btn></>}</div>}
                </div>
              </div>
            );
          })}
        </div>
      </>
  );
}
