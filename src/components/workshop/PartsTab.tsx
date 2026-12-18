// Workshop side panel: the parts you know how to build, plus the locker of finished parts.
// Views: Buildable (default), My locker, All designs.
import { useState } from 'react';
import { CAT_INFO, MOD, ModCat, PART } from '../../content/index';
import type { Game } from '../../game/engine';
import { PartTraits } from '../common/PartInfo';
import { Btn, CostView, PartIcon } from '../common/ui';
import { activeCell } from './util';
import { WorkOrderPanel } from './WorkOrder';

type ShelfView = 'locker' | 'buildable' | 'all';

export function PartsTab({ game, pick, setPick, setPickLocker, setSel, refresh }: { game: Game; pick: string | null; setPick: (id: string | null) => void; setPickLocker: (v: boolean) => void; setSel: (n: number | null) => void; refresh: () => void }) {
  const [view, setView] = useState<ShelfView>('buildable');
  const [cat, setCat] = useState<ModCat | 'all'>('all');
  const [salvageId, setSalvageId] = useState<string | null>(null);
  const [fitPart, setFitPart] = useState<string | null>(null);
  const [fitSite, setFitSite] = useState<number | null>(null);
  const active = (idx: number) => activeCell(game, idx);
  const knownMods = game.known.filter((id) => PART[id]?.kind === 'module');
  const cats = (Object.keys(CAT_INFO) as ModCat[]).filter((c) => c !== 'core' && knownMods.some((id) => MOD[id].cat === c));
  const shownMods = knownMods.filter((id) => cat === 'all' || MOD[id].cat === cat).sort((a, b) => MOD[a].cat.localeCompare(MOD[b].cat));

  // How many copies of each part are installed, in one pass over the grid.
  const counts: Record<string, number> = {};
  for (let i = 0; i < game.grid.length; i++) {
    const g = game.grid[i];
    if (g && active(i)) counts[g] = (counts[g] ?? 0) + 1;
  }
  const lockerIds = Object.keys(game.locker)
    .filter((id) => MOD[id] && (game.locker[id] ?? 0) > 0)
    .sort((a, b) => (game.locker[b] ?? 0) - (game.locker[a] ?? 0) || a.localeCompare(b));
  const docked = game.docked;

  const placeLocker = (id: string) => { setPick(id); setPickLocker(true); setSel(null); refresh(); };
  const salvageLocker = (id: string) => { setSalvageId(id); refresh(); };
  const confirmSalvageLocker = (id: string) => { game.salvageLockerPart(id); setSalvageId(null); refresh(); };

  const rowActions = (id: string) => {
    const m = MOD[id];
    const planned = game.goal?.kind === 'module' && game.goal.id === id;
    return (
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <CostView cost={m.cost} game={game} />
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {docked ? (
            <>
              <Btn onClick={() => { setFitPart(id); setFitSite((game.goal?.kind === 'module' && game.goal.id === id && typeof game.goal.site === 'number') ? game.goal.site : null); refresh(); }} title="Choose a fitting site on your caravan and fit this part here">🔧 Fit to my caravan</Btn>
              <Btn onClick={() => { game.planGoal('module', id); refresh(); }} active={planned} title="Gather the missing resources for this part">🎯 {planned ? 'Planned' : 'Plan'}</Btn>
            </>
          ) : (
            <Btn onClick={() => { game.planGoal('module', id); refresh(); }} active={planned} title="Gather the missing resources for this part">🎯 {planned ? 'Planned' : 'Plan'}</Btn>
          )}
        </span>
      </div>
    );
  };

  // Work order overlay (replaces the shelf while a part is being fitted in town).
  if (fitPart && docked) {
    return (
      <div className="space-y-2">
        <button onClick={() => { setFitPart(null); refresh(); }} className="mb-2 text-[10px] text-stone-400 hover:text-white underline-offset-4 hover:underline">← Back to parts</button>
        <WorkOrderPanel game={game} town={game.docked!} part={fitPart} site={fitSite ?? 0} setSite={setFitSite} refresh={refresh} onAction={() => { setFitPart(null); refresh(); }} />
      </div>
    );
  }

  const shelf = (label: string, onClick: () => void, activeView: ShelfView) => (
    <button onClick={onClick}
      className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${view === activeView ? 'bg-amber-400 text-stone-900 border-amber-400' : 'border-white/15 text-stone-400 hover:bg-white/10 hover:text-stone-200'}`}
    >
      {label}
    </button>
  );

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-1">
        {shelf('📦 My locker', () => setView('locker'), 'locker')}
        {shelf('🛠️ Buildable', () => setView('buildable'), 'buildable')}
        {shelf('📖 All designs', () => setView('all'), 'all')}
      </div>

      {/* ---- My locker: finished parts you own ---- */}
      {view === 'locker' && (
        <div className="space-y-1.5">
          {lockerIds.length === 0 ? (
            <p className="mb-2 text-[11px] text-stone-500">Your locker is empty. Buy finished parts in a town workshop, or receive one as a gift. They wait here until you fit them.</p>
          ) : null}
          {lockerIds.map((id) => {
            const m = MOD[id];
            const count = game.locker[id] ?? 0;
            const installed = counts[id] ?? 0;
            const from = game.lockerFrom[id] ?? 'crafted';
            const on = pick === id;
            const confirm = salvageId === id;
            return (
              <div key={id} role="button" tabIndex={0} data-part={id}
                aria-label={`${m.name} in locker`}
                onClick={() => { if (confirm) return; placeLocker(id); }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (confirm) return; placeLocker(id); } }}
                className={`flex w-full cursor-pointer items-start gap-2.5 rounded-xl border p-2 text-left transition ${on ? 'border-emerald-300/70 bg-emerald-400/10' : 'border-white/8 bg-white/[0.03] hover:bg-white/[0.07]'}`}
              >
                <div className="shrink-0 rounded-lg bg-black/30 p-0.5" style={{ boxShadow: `inset 0 0 0 1px ${CAT_INFO[m.cat].color}55` }}><PartIcon id={id} size={42} animate={on} /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold text-stone-100">{m.name}</span>
                    <span className="text-[10px] font-bold text-stone-400">×{count}</span>
                    {installed > 0 && <span className="text-[10px] font-bold text-emerald-300" title="Fitted on your caravan">✓ installed ×{installed}</span>}
                  </div>
                  <div className="mb-1 text-[11px] text-stone-400">{m.desc}</div>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <ChipTone tone={from === 'gifted' ? 'info' : from === 'bought' ? 'neutral' : 'good'}>{from === 'gifted' ? '🎁 gifted' : from === 'bought' ? '🪙 bought' : '🔨 crafted'}</ChipTone>
                    {installed > 0 && <span className="text-[10px] text-stone-500">· fitted ×{installed}</span>}
                  </div>
                  <PartTraits id={id} compact />
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <Btn active={on} onClick={() => { placeLocker(id); }}>Place</Btn>
                    {confirm ? (
                      <>
                        <span className="text-[10px] text-stone-400">Salvage returns: <CostView cost={game.salvageYield(id)} game={game} /></span>
                        <Btn active onClick={() => { confirmSalvageLocker(id); }}>Yes, salvage</Btn>
                        <Btn onClick={() => { setSalvageId(null); }}>Cancel</Btn>
                      </>
                    ) : (
                      <Btn onClick={() => { salvageLocker(id); }}>Salvage → materials</Btn>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ---- Buildable: known blueprints you can build ---- */}
      {view === 'buildable' && (
        <>
          {lockerIds.length > 0 && (
            <div className="mb-2 border border-white/10 bg-white/[0.02] rounded-xl p-2">
              <div className="mb-1 flex items-center gap-2">
                <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-stone-400">My locker</span>
                <span className="text-xs text-stone-400">quick-place a finished part you already own</span>
              </div>
              <div className="flex gap-1 overflow-x-auto pb-1">
                {lockerIds.map((id) => {
                  const m = MOD[id];
                  const count = game.locker[id] ?? 0;
                  return (
                    <button key={id} onClick={() => { placeLocker(id); }} className="shrink-0 flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/20 px-2 py-1 text-left hover:bg-white/5">
                      <PartIcon id={id} size={26} />
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-stone-100 truncate" title={m.name}>{m.name}</div>
                        <div className="text-[9px] text-stone-500">×{count} · {(game.lockerFrom[id] ?? 'crafted')}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="mb-2 flex flex-wrap gap-1">
            <button onClick={() => setCat('all')} className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${cat === 'all' ? 'bg-stone-200 text-stone-900' : 'bg-white/5 text-stone-300'}`}>All</button>
            {cats.map((c) => (
              <button key={c} onClick={() => setCat(c)} className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${cat === c ? 'text-stone-900' : 'bg-white/5 text-stone-300'}`} style={cat === c ? { background: CAT_INFO[c].color } : undefined}>{CAT_INFO[c].name}</button>
            ))}
          </div>
          {cat !== 'all' && <p className="mb-2 text-[11px] text-stone-500">{CAT_INFO[cat].blurb}</p>}
          <div className="space-y-1.5">
            {shownMods.map((id) => {
              const m = MOD[id];
              const on = pick === id;
              const planned = game.goal?.kind === 'module' && game.goal.id === id;
              const count = counts[id] ?? 0;
              const choose = () => { setPickLocker(false); setPick(on ? null : id); setSel(null); };
              const plannedSite = planned && typeof game.goal?.site === 'number' ? ` at the ${game.siteName(game.goal.site)}` : '';
              return (
                <div key={id} role="button" tabIndex={0} onClick={choose}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } }}
                  className={`flex w-full cursor-pointer items-start gap-2.5 rounded-xl border p-2 text-left transition ${on ? 'border-emerald-300/70 bg-emerald-400/10' : 'border-white/8 bg-white/[0.03] hover:bg-white/[0.07]'}${planned ? ' border-amber-300/40 bg-amber-400/[0.05]' : ''}`}>
                  <div className="shrink-0 rounded-lg bg-black/30 p-0.5" style={{ boxShadow: `inset 0 0 0 1px ${CAT_INFO[m.cat].color}55` }}><PartIcon id={id} size={42} animate={on} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-bold text-stone-100">{m.name}</span>
                      {count > 0 && <span className="text-[10px] text-stone-500">×{count}</span>}
                      {planned && <span className="text-[10px] font-bold text-amber-300" title="Planned build">🎯 planned{plannedSite}</span>}
                    </div>
                    <div className="mb-1 text-[11px] text-stone-400">{m.desc}</div>
                    <PartTraits id={id} compact />
                    {rowActions(id)}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 rounded-xl border border-dashed border-white/10 p-3 text-center text-[11px] text-stone-500">
            📐 {game.known.length} blueprints known. Each region's towns sell different ones, so travel to find more.
          </div>
        </>
      )}

      {/* ---- All designs: every module design, known or not ---- */}
      {view === 'all' && (
        <div className="space-y-1.5">
          <p className="mb-2 text-[11px] text-stone-500">Every module design. Known ones can be built; locker ones can be placed; unknown ones need a blueprint first.</p>
          <div className="space-y-1">
            {Object.values(MOD)
              .filter((m) => m.cat !== 'core')
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((m) => {
                const id = m.id;
                const known = game.known.includes(id);
                const installed = counts[id] ?? 0;
                const inLocker = (game.locker[id] ?? 0) > 0;
                const on = pick === id;
                return (
                  <div key={id} role="button" tabIndex={0}
                    onClick={() => {
                      if (inLocker) { placeLocker(id); return; }
                      if (!known) return;
                      setPickLocker(false);
                      setPick(on ? null : id);
                      setSel(null);
                      refresh();
                    }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (inLocker) { placeLocker(id); return; } if (!known) return; setPickLocker(false); setPick(on ? null : id); setSel(null); refresh(); } }}
                    className={`flex w-full cursor-pointer items-start gap-2.5 rounded-xl border p-2 text-left transition ${on ? 'border-emerald-300/70 bg-emerald-400/10' : 'border-white/8 bg-white/[0.03] hover:bg-white/[0.07]'}`}>
                    <div className="shrink-0 rounded-lg bg-black/30 p-0.5" style={{ boxShadow: `inset 0 0 0 1px ${CAT_INFO[m.cat].color}55` }}><PartIcon id={id} size={36} animate={on} /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-bold text-stone-100">{m.name}</span>
                        {known ? <span className="text-[10px] font-bold text-emerald-300">✓ known</span> : <span className="text-[10px] font-bold text-rose-300">unknown blueprint</span>}
                        {installed > 0 && <span className="text-[10px] font-bold text-emerald-300">fitted ×{installed}</span>}
                        {inLocker && installed === 0 && <span className="text-[10px] font-bold text-stone-300">in locker ×{game.locker[id]}</span>}
                      </div>
                      <div className="mb-1 text-[11px] text-stone-400">{m.desc}</div>
                      <PartTraits id={id} compact />
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {inLocker ? (
                          <Btn onClick={() => { placeLocker(id); }}>Place from locker</Btn>
                        ) : known ? (
                          <>
                            <CostView cost={m.cost} game={game} />
                            <Btn onClick={() => { setPickLocker(false); setPick(on ? null : id); setSel(null); refresh(); }}>Build</Btn>
                          </>
                        ) : (
                          <span className="text-[10px] text-stone-500">Learn the blueprint in a town workshop</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </>
  );
}

function ChipTone({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'good' | 'neutral' | 'info' }) {
  const cls = { good: 'bg-emerald-400/10 text-emerald-200 border-emerald-300/20', neutral: 'bg-white/8 text-stone-300 border-white/10', info: 'bg-violet-400/10 text-violet-200 border-violet-300/20' }[tone];
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-[1px] text-[10px] font-semibold ${cls}`}>{children}</span>;
}
