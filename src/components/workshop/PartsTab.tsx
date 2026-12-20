// Workshop side panel: the parts you know how to build, the locker of finished parts, and
// the catalogue of every design. Views remember their last state in game.uiPrefs.workshop.
import { useState } from 'react';
import { CAT_INFO, MOD, ModCat } from '../../content/index';
import type { Cost } from '../../content/index';
import type { Game } from '../../game/engine';
import { PartTraits } from '../common/PartInfo';
import { Btn, Chip, CostView, PartIcon } from '../common/ui';
import { activeCell } from './util';
import { WorkOrderPanel } from './WorkOrder';

type ShelfView = 'locker' | 'buildable' | 'all';

export function PartsTab({ game, pick, setPick, setPickLocker, setSel, refresh, siteFocus, setSiteFocus, edgeMode, dressMode }: {
  game: Game;
  pick: string | null;
  setPick: (id: string | null) => void;
  setPickLocker: (v: boolean) => void;
  setSel: (n: number | null) => void;
  refresh: () => void;
  siteFocus: number | null;
  setSiteFocus: (n: number | null) => void;
  edgeMode: boolean;
  dressMode: boolean;
}) {
  const saved = game.uiPrefs.workshop ?? {};
  const [view, setViewState] = useState<ShelfView>(() => saved.view === 'locker' || saved.view === 'all' ? saved.view : 'buildable');
  const [cat, setCatState] = useState<ModCat | 'all'>(() => (saved.cat === 'all' || (saved.cat && CAT_INFO[saved.cat as ModCat] && saved.cat !== 'core') ? saved.cat as ModCat | 'all' : 'all'));
  const [query, setQueryState] = useState(saved.query ?? '');
  const [salvageId, setSalvageId] = useState<string | null>(null);
  const [fitPart, setFitPart] = useState<string | null>(null);
  // M6 crafting: which row last refused to craft, with the engine's reason. Cleared on success.
  const [craftMsg, setCraftMsg] = useState<{ id: string; msg: string } | null>(null);
  const [fitSite, setFitSite] = useState<number | null>(null);
  const savePref = (patch: { view?: ShelfView; cat?: ModCat | 'all'; query?: string }) => {
    game.uiPrefs.workshop = { ...(game.uiPrefs.workshop ?? {}), ...patch };
  };
  const setView = (v: ShelfView) => { setViewState(v); savePref({ view: v }); };
  const setCat = (c: ModCat | 'all') => { setCatState(c); savePref({ cat: c }); };
  const setQuery = (q: string) => { setQueryState(q); savePref({ query: q }); };

  const active = (idx: number) => activeCell(game, idx);
  const focusSite = siteFocus !== null && active(siteFocus) && !game.grid[siteFocus] ? siteFocus : null;
  const fitsHere = (id: string) => focusSite === null || game.siteFits(focusSite, id);
  const q = query.trim().toLowerCase();
  const matches = (id: string) => {
    const m = MOD[id];
    if (!m) return false;
    if (!q) return true;
    return m.name.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || CAT_INFO[m.cat].name.toLowerCase().includes(q);
  };
  const catOk = (id: string) => cat === 'all' || MOD[id]?.cat === cat;
  const fitsFirst = (a: string, b: string) => Number(fitsHere(b)) - Number(fitsHere(a));
  const cats = (Object.keys(CAT_INFO) as ModCat[]).filter((c) => c !== 'core');
  const knownMods = game.known.filter((id) => MOD[id] && MOD[id].cat !== 'core');
  const shownMods = knownMods
    .filter((id) => catOk(id) && matches(id))
    .sort((a, b) => fitsFirst(a, b) || MOD[a].cat.localeCompare(MOD[b].cat) || MOD[a].name.localeCompare(MOD[b].name));
  const allMods = Object.values(MOD)
    .filter((m) => m.cat !== 'core' && catOk(m.id) && matches(m.id))
    .sort((a, b) => fitsFirst(a.id, b.id) || a.name.localeCompare(b.name));

  // How many copies of each part are installed, in one pass over the grid.
  const counts: Record<string, number> = {};
  for (let i = 0; i < game.grid.length; i++) {
    const g = game.grid[i];
    if (g && active(i)) counts[g] = (counts[g] ?? 0) + 1;
  }
  const lockerIds = Object.keys(game.locker)
    .filter((id) => MOD[id] && (game.locker[id] ?? 0) > 0)
    .sort((a, b) => fitsFirst(a, b) || (game.locker[b] ?? 0) - (game.locker[a] ?? 0) || a.localeCompare(b));
  const shownLocker = lockerIds.filter((id) => catOk(id) && matches(id));
  const docked = game.docked;

  const placeLocker = (id: string) => { if (edgeMode || dressMode) return; setPick(id); setPickLocker(true); setSel(null); refresh(); };
  const salvageLocker = (id: string) => { setSalvageId(id); refresh(); };
  const confirmSalvageLocker = (id: string) => { game.salvageLockerPart(id); setSalvageId(null); refresh(); };
  const pickBuild = (id: string) => {
    if (edgeMode || dressMode) return;
    setPickLocker(false);
    setPick(pick === id ? null : id);
    setSel(null);
    refresh();
  };
  // M6 crafting: pay the recipe, one finished part into the locker. The part is never
  // auto-placed and blueprint knowledge never changes; refusals come back inline.
  const doCraft = (id: string) => {
    const ok = game.craftPart(id);
    setCraftMsg(ok ? null : { id, msg: game.lastPlaceError ?? 'Could not craft that part.' });
    refresh();
  };
  const pickRecent = (id: string) => {
    if ((game.locker[id] ?? 0) > 0) placeLocker(id);
    else if (game.known.includes(id)) pickBuild(id);
  };
  const plannedBadge = (id: string) => {
    if (!(game.goal?.kind === 'module' && game.goal.id === id)) return null;
    const where = typeof game.goal.site === 'number' ? ` at the ${game.siteName(game.goal.site)}` : '';
    return <span className="text-[10px] font-bold text-amber-300" title="Planned build">🎯 planned{where}</span>;
  };
  const fitBadge = (id: string) => {
    if (focusSite === null) return null;
    return fitsHere(id)
      ? <span className="text-[10px] font-bold text-emerald-300" title={`Fits the ${game.siteName(focusSite)}`}>✓ fits here</span>
      : <span className="text-[10px] font-bold text-rose-300" title="This part needs a hull-edge/rail cell">✕ needs a rail</span>;
  };

  // M6 crafting: the recipe line shared by known buildable parts and (in All designs)
  // unknown critical parts whose improvised fallback recipe exists. Improvised recipes are
  // costlier stand-ins used until the real blueprint is found.
  const craftLine = (id: string, craft: { cost: Cost; improvised: boolean }) => (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      <span className="text-[10px] font-semibold text-stone-400">Craft cost:</span>
      <CostView cost={craft.cost} game={game} />
      {craft.improvised && (
        <Chip tone="info" title="Built from an always-available improvised recipe; find the blueprint for the efficient one">
          fallback recipe — no blueprint
        </Chip>
      )}
      <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} data-craft={id}>
        <Btn onClick={() => doCraft(id)} title="Craft one finished part into your locker from the hold's materials (does not place it)">🛠️ Craft to locker</Btn>
      </span>
      {craftMsg?.id === id && <span className="text-[10px] text-rose-300">✕ {craftMsg.msg}</span>}
    </div>
  );

  const rowActions = (id: string) => {
    const m = MOD[id];
    const planned = game.goal?.kind === 'module' && game.goal.id === id;
    const craft = game.craftCost(id);
    return (
      <>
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
        {craft && craftLine(id, craft)}
      </>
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

  const shelf = (label: string, target: ShelfView) => (
    <button onClick={() => setView(target)} aria-pressed={view === target}
      className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50 ${view === target ? 'bg-amber-400 text-stone-900 border-amber-400' : 'border-white/15 text-stone-400 hover:bg-white/10 hover:text-stone-200'}`}
    >
      {label}
    </button>
  );

  const recentIds = game.recentParts.filter((id) => MOD[id] && (game.known.includes(id) || (game.locker[id] ?? 0) > 0)).slice(0, 6);
  const recentStrip = recentIds.length > 0 && view !== 'locker' ? (
    <div className="mb-2 rounded-xl border border-white/10 bg-white/[0.02] p-2">
      <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-stone-400">Recently built / used</div>
      <div className="flex flex-wrap gap-1">
        {recentIds.map((id) => (
          <button key={id} data-recent={id} type="button" title={MOD[id].name}
            onClick={() => pickRecent(id)}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/20 px-1.5 py-0.5 text-[10px] text-stone-300 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50">
            <PartIcon id={id} size={20} />
            <span className="max-w-[110px] truncate">{MOD[id].name}</span>
          </button>
        ))}
      </div>
    </div>
  ) : null;

  return (
    <>
      {edgeMode && (
        <div className="mb-2 rounded-lg border border-white/20 bg-amber-500/10 p-2 text-[11px] text-amber-200">
          Edge mode is active — place walls/partitions/railings on the workbench, or switch off Edge mode in the header to place parts.
        </div>
      )}
      {dressMode && (
        <div className="mb-2 rounded-lg border border-white/20 bg-emerald-500/10 p-2 text-[11px] text-emerald-200">
          Dressing mode is active — part picking is paused. Pick a prop below the workbench and click a quarter of a cell; right-click or ✕ Dress in the header to exit.
        </div>
      )}
      <div className="mb-2 flex flex-wrap items-center gap-1">
        {shelf('📦 My locker', 'locker')}
        {shelf('🛠️ Buildable', 'buildable')}
        {shelf('📖 All designs', 'all')}
      </div>

      <label className="mb-2 block text-[9px] font-bold uppercase tracking-wider text-stone-500">
        Search parts
        <input
          aria-label="Search parts"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name, description or category…"
          className="mt-0.5 w-full rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs font-normal text-stone-100 outline-none placeholder:text-stone-600 focus:border-amber-300 focus-visible:ring-2 focus-visible:ring-amber-300/40"
        />
      </label>
      <div className="mb-2 flex flex-wrap gap-1">
        <button type="button" aria-pressed={cat === 'all'} onClick={() => setCat('all')} className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50 ${cat === 'all' ? 'bg-stone-200 text-stone-900' : 'bg-white/5 text-stone-300'}`}>All categories</button>
        {cats.map((c) => (
          <button type="button" key={c} aria-pressed={cat === c} onClick={() => setCat(c)} className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50 ${cat === c ? 'text-stone-900' : 'bg-white/5 text-stone-300'}`} style={cat === c ? { background: CAT_INFO[c].color } : undefined}>{CAT_INFO[c].name}</button>
        ))}
      </div>
      {cat !== 'all' && <p className="mb-2 text-[11px] text-stone-500">{CAT_INFO[cat].blurb}</p>}

      {focusSite !== null && (
        <div className="mb-2 rounded-lg border border-sky-300/25 bg-sky-400/10 p-2 text-[11px] text-sky-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Fitting at <b>{game.siteName(focusSite)}</b> — parts that fit here are listed first.</span>
            <button type="button" onClick={() => setSiteFocus(null)} className="rounded border border-sky-300/25 px-1.5 py-0.5 text-[10px] font-bold hover:bg-sky-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50">Clear fitting</button>
          </div>
        </div>
      )}
      {recentStrip}

      {/* ---- My locker: finished parts you own ---- */}
      {view === 'locker' && (
        <div className="space-y-1.5">
          {lockerIds.length === 0 ? (
            <p className="mb-2 text-[11px] text-stone-500">Your locker is empty. Buy finished parts in a town workshop, or receive one as a gift. They wait here until you fit them.</p>
          ) : shownLocker.length === 0 ? (
            <p className="mb-2 text-[11px] text-stone-500">No locker parts match these filters.</p>
          ) : null}
          {shownLocker.map((id) => {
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
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-bold text-stone-100">{m.name}</span>
                    <span className="text-[10px] font-bold text-stone-400">×{count}</span>
                    {installed > 0 && <span className="text-[10px] font-bold text-emerald-300" title="Fitted on your caravan">✓ installed ×{installed}</span>}
                    {plannedBadge(id)}
                    {fitBadge(id)}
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
          <div className="space-y-1.5">
            {shownMods.length === 0 && <p className="text-[11px] text-stone-500">No known designs match these filters.</p>}
            {shownMods.map((id) => {
              const m = MOD[id];
              const on = pick === id;
              const count = counts[id] ?? 0;
              const choose = () => pickBuild(id);
              return (
                <div key={id} role="button" tabIndex={0} data-part={id} onClick={choose}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } }}
                  className={`flex w-full cursor-pointer items-start gap-2.5 rounded-xl border p-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50 ${on ? 'border-emerald-300/70 bg-emerald-400/10' : 'border-white/8 bg-white/[0.03] hover:bg-white/[0.07]'}${game.goal?.kind === 'module' && game.goal.id === id ? ' border-amber-300/40 bg-amber-400/[0.05]' : ''}`}>
                  <div className="shrink-0 rounded-lg bg-black/30 p-0.5" style={{ boxShadow: `inset 0 0 0 1px ${CAT_INFO[m.cat].color}55` }}><PartIcon id={id} size={42} animate={on} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-sm font-bold text-stone-100">{m.name}</span>
                      {count > 0 && <span className="text-[10px] text-stone-500">×{count}</span>}
                      {plannedBadge(id)}
                      {fitBadge(id)}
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
            {allMods.length === 0 && <p className="text-[11px] text-stone-500">No designs match these filters.</p>}
            {allMods.map((m) => {
              const id = m.id;
              const known = game.known.includes(id);
              const installed = counts[id] ?? 0;
              const inLocker = (game.locker[id] ?? 0) > 0;
              const on = pick === id;
              const canAct = inLocker || known;
              // M6: an unknown critical part can still be crafted from its improvised
              // fallback recipe; known parts craft from the Buildable view instead.
              const craft = game.craftCost(id);
              const choose = () => {
                if (inLocker) { placeLocker(id); return; }
                if (known) pickBuild(id);
              };
              return (
                <div key={id} data-part={id} role={canAct ? 'button' : undefined} tabIndex={canAct ? 0 : undefined}
                  onClick={choose}
                  onKeyDown={(e) => { if (canAct && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); choose(); } }}
                  className={`flex w-full items-start gap-2.5 rounded-xl border p-2 text-left transition ${canAct ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50' : ''} ${on ? 'border-emerald-300/70 bg-emerald-400/10' : 'border-white/8 bg-white/[0.03] hover:bg-white/[0.07]'}`}>
                  <div className="shrink-0 rounded-lg bg-black/30 p-0.5" style={{ boxShadow: `inset 0 0 0 1px ${CAT_INFO[m.cat].color}55` }}><PartIcon id={id} size={36} animate={on} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-sm font-bold text-stone-100">{m.name}</span>
                      {known ? <span className="text-[10px] font-bold text-emerald-300">✓ known</span> : <span className="text-[10px] font-bold text-rose-300">unknown blueprint</span>}
                      {installed > 0 && <span className="text-[10px] font-bold text-emerald-300">fitted ×{installed}</span>}
                      {inLocker && installed === 0 && <span className="text-[10px] font-bold text-stone-300">in locker ×{game.locker[id]}</span>}
                      {plannedBadge(id)}
                      {fitBadge(id)}
                    </div>
                    <div className="mb-1 text-[11px] text-stone-400">{m.desc}</div>
                    <PartTraits id={id} compact />
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {inLocker ? (
                        <Btn onClick={() => { placeLocker(id); }}>Place from locker</Btn>
                      ) : known ? (
                        <>
                          <CostView cost={m.cost} game={game} />
                          <Btn onClick={() => pickBuild(id)}>Build</Btn>
                        </>
                      ) : craft ? (
                        craftLine(id, craft)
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
