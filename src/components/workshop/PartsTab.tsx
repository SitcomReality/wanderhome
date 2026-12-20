// Workshop side panel: the parts you know how to build, the locker of finished parts, and
// the catalogue of every design. Views remember their last state in game.uiPrefs.workshop.
// M1 restyle: paper/ink tokens, drawn icons and cost glyphs, dense scannable rows. All
// interaction rules and test hooks (data-part, data-recent, data-craft, data-plan, ...) stay.
import { useState } from 'react';
import { CAT_INFO, MOD, ModCat } from '../../content/index';
import type { Cost } from '../../content/index';
import type { Game } from '../../game/engine';
import { PartTraits } from '../common/PartInfo';
import { PartIcon } from '../common/ui';
import { Button, Chip, TextInput } from '../common/ui-kit';
import { CostChip } from '../common/cost';
import { Icon, type IconName } from '../common/icons';
import { activeCell } from './util';
import { WorkOrderPanel } from './WorkOrder';

type ShelfView = 'locker' | 'buildable' | 'all';

const ROW = 'flex w-full items-start gap-2.5 rounded-[var(--radius-md)] border p-2 text-left transition';
const ROW_IDLE = 'border-[color:var(--line)] bg-[var(--card)] hover:border-[color:var(--line-strong)]';
const ROW_ON = 'border-[color:var(--accent)] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--card))]';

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
    return <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[color:var(--warn)]" title="Planned build"><Icon name="target" size={11} /> planned{where}</span>;
  };
  const fitBadge = (id: string) => {
    if (focusSite === null) return null;
    return fitsHere(id)
      ? <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[color:var(--good)]" title={`Fits the ${game.siteName(focusSite)}`}><Icon name="check" size={11} /> fits here</span>
      : <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[color:var(--bad)]" title="This part needs a hull-edge/rail cell"><Icon name="warn" size={11} /> needs a rail</span>;
  };

  // M6 crafting: the recipe line shared by known buildable parts and (in All designs)
  // unknown critical parts whose improvised fallback recipe exists. Improvised recipes are
  // costlier stand-ins used until the real blueprint is found.
  const craftLine = (id: string, craft: { cost: Cost; improvised: boolean }) => (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      <span className="text-[10px] font-semibold text-[color:var(--fg-muted)]">Craft cost:</span>
      <CostChip cost={craft.cost} game={game} />
      {craft.improvised && (
        <Chip tone="info" title="Built from an always-available improvised recipe; find the blueprint for the efficient one">
          fallback recipe — no blueprint
        </Chip>
      )}
      <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} data-craft={id}>
        <Button size="sm" variant="ghost" onClick={() => doCraft(id)} title="Craft one finished part into your locker from the hold's materials (does not place it)">
          <Icon name="repair" size={13} /> Craft to locker
        </Button>
      </span>
      {craftMsg?.id === id && <span className="inline-flex items-center gap-1 text-[10px] text-[color:var(--bad)]"><Icon name="warn" size={11} /> {craftMsg.msg}</span>}
    </div>
  );

  const rowActions = (id: string) => {
    const m = MOD[id];
    const planned = game.goal?.kind === 'module' && game.goal.id === id;
    const craft = game.craftCost(id);
    return (
      <>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <CostChip cost={m.cost} game={game} />
          <span className="inline-flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            {docked && (
              <Button size="sm" variant="secondary" onClick={() => { setFitPart(id); setFitSite((game.goal?.kind === 'module' && game.goal.id === id && typeof game.goal.site === 'number') ? game.goal.site : null); refresh(); }} title="Choose a fitting site on your caravan and fit this part here">
                <Icon name="repair" size={13} /> Fit to my caravan
              </Button>
            )}
            <Button size="sm" variant={planned ? 'secondary' : 'ghost'} active={planned} data-plan={`module:${id}`} onClick={() => { game.planGoal('module', id); refresh(); }} title="Gather the missing resources for this part">
              <Icon name="target" size={13} /> {planned ? 'Planned' : 'Plan'}
            </Button>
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
        <Button size="sm" variant="ghost" onClick={() => { setFitPart(null); refresh(); }} className="mb-2">
          <Icon name="back" size={13} /> Back to parts
        </Button>
        <WorkOrderPanel game={game} town={game.docked!} part={fitPart} site={fitSite ?? 0} setSite={setFitSite} refresh={refresh} onAction={() => { setFitPart(null); refresh(); }} />
      </div>
    );
  }

  const shelf = (label: string, target: ShelfView, icon: IconName) => (
    <Button size="sm" variant={view === target ? 'secondary' : 'ghost'} active={view === target} aria-pressed={view === target} data-shelf={target} onClick={() => setView(target)}>
      <Icon name={icon} size={14} /> {label}
    </Button>
  );

  const recentIds = game.recentParts.filter((id) => MOD[id] && (game.known.includes(id) || (game.locker[id] ?? 0) > 0)).slice(0, 6);
  const recentStrip = recentIds.length > 0 && view !== 'locker' ? (
    <div className="mb-2 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-2">
      <div className="mb-1 text-[length:var(--type-xs)] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]">Recently built / used</div>
      <div className="flex flex-wrap gap-1">
        {recentIds.map((id) => (
          <button key={id} data-recent={id} type="button" title={MOD[id].name}
            onClick={() => pickRecent(id)}
            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[color:var(--line)] bg-[var(--card)] px-1.5 py-0.5 text-[length:var(--type-xs)] text-[color:var(--fg)] hover:border-[color:var(--line-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]">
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
        <div className="mb-2 flex items-start gap-1.5 rounded-[var(--radius-md)] border border-[color:color-mix(in_srgb,var(--accent)_45%,transparent)] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--card))] p-2 text-[length:var(--type-xs)] text-[color:var(--fg)]">
          <Icon name="warn" size={13} className="mt-0.5 shrink-0 text-[color:var(--warn)]" />
          <span>Edge mode is active — place walls/partitions/railings on the workbench, or switch off Edge mode in the header to place parts.</span>
        </div>
      )}
      {dressMode && (
        <div className="mb-2 flex items-start gap-1.5 rounded-[var(--radius-md)] border border-[color:color-mix(in_srgb,var(--good)_45%,transparent)] bg-[color:color-mix(in_srgb,var(--good)_10%,var(--card))] p-2 text-[length:var(--type-xs)] text-[color:var(--fg)]">
          <Icon name="sparkle" size={13} className="mt-0.5 shrink-0 text-[color:var(--good)]" />
          <span>Dressing mode is active — part picking is paused. Pick a prop below the workbench and click a quarter of a cell; right-click or Dress in the header to exit.</span>
        </div>
      )}
      <div className="mb-2 flex flex-wrap items-center gap-1">
        {shelf('My locker', 'locker', 'crates')}
        {shelf('Buildable', 'buildable', 'workshop')}
        {shelf('All designs', 'all', 'blueprint')}
      </div>

      <label className="mb-2 block text-[length:var(--type-xs)] font-bold text-[color:var(--fg-muted)]">
        Search parts
        <TextInput
          aria-label="Search parts"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name, description or category…"
          className="mt-1 w-full text-[length:var(--type-xs)] font-normal"
        />
      </label>
      <div className="mb-2 flex flex-wrap gap-1">
        <Button size="sm" variant={cat === 'all' ? 'secondary' : 'ghost'} active={cat === 'all'} aria-pressed={cat === 'all'} data-cat="all" onClick={() => setCat('all')}>All categories</Button>
        {cats.map((c) => (
          <Button key={c} size="sm" variant={cat === c ? 'secondary' : 'ghost'} active={cat === c} aria-pressed={cat === c} data-cat={c} onClick={() => setCat(c)}>{CAT_INFO[c].name}</Button>
        ))}
      </div>
      {cat !== 'all' && <p className="mb-2 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">{CAT_INFO[cat].blurb}</p>}

      {focusSite !== null && (
        <div className="mb-2 rounded-[var(--radius-md)] border border-[color:color-mix(in_srgb,var(--cold)_55%,transparent)] bg-[color:color-mix(in_srgb,var(--cold)_10%,var(--card))] p-2 text-[length:var(--type-xs)] text-[color:var(--fg)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1"><Icon name="target" size={13} className="text-[color:var(--cold)]" /> Fitting at <b>{game.siteName(focusSite)}</b> — parts that fit here are listed first.</span>
            <Button size="sm" variant="ghost" onClick={() => setSiteFocus(null)}>Clear fitting</Button>
          </div>
        </div>
      )}
      {recentStrip}

      {/* ---- My locker: finished parts you own ---- */}
      {view === 'locker' && (
        <div className="space-y-1.5">
          {lockerIds.length === 0 ? (
            <p className="mb-2 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">Your locker is empty. Buy finished parts in a town workshop, or receive one as a gift. They wait here until you fit them.</p>
          ) : shownLocker.length === 0 ? (
            <p className="mb-2 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">No locker parts match these filters.</p>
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
                className={`${ROW} cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] ${on ? ROW_ON : ROW_IDLE}`}
              >
                <div className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5"><PartIcon id={id} size={42} animate={on} /></div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-[length:var(--type-sm)] font-bold text-[color:var(--fg)]">{m.name}</span>
                    <span className="text-[10px] font-bold text-[color:var(--fg-muted)]">×{count}</span>
                    {installed > 0 && <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[color:var(--good)]" title="Fitted on your caravan"><Icon name="check" size={11} /> installed ×{installed}</span>}
                    {plannedBadge(id)}
                    {fitBadge(id)}
                  </div>
                  <div className="mb-1 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">{m.desc}</div>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <Chip tone={from === 'gifted' ? 'info' : from === 'bought' ? 'neutral' : 'good'}>
                      <Icon name={from === 'gifted' ? 'sparkle' : from === 'bought' ? 'coin' : 'repair'} size={11} /> {from === 'gifted' ? 'gifted' : from === 'bought' ? 'bought' : 'crafted'}
                    </Chip>
                    {installed > 0 && <span className="text-[10px] text-[color:var(--fg-muted)]">· fitted ×{installed}</span>}
                  </div>
                  <PartTraits id={id} compact />
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <Button size="sm" variant={on ? 'secondary' : 'ghost'} active={on} onClick={() => { placeLocker(id); }}>Place</Button>
                    {confirm ? (
                      <>
                        <span className="inline-flex items-center gap-1 text-[10px] text-[color:var(--fg-muted)]">Salvage returns: <CostChip cost={game.salvageYield(id)} game={game} /></span>
                        <Button size="sm" variant="danger" onClick={() => { confirmSalvageLocker(id); }}>Yes, salvage</Button>
                        <Button size="sm" variant="ghost" onClick={() => { setSalvageId(null); }}>Cancel</Button>
                      </>
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => { salvageLocker(id); }}>Salvage → materials</Button>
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
            <div className="mb-2 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-2">
              <div className="mb-1 flex items-center gap-2">
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]">My locker</span>
                <span className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">quick-place a finished part you already own</span>
              </div>
              <div className="flex gap-1 overflow-x-auto pb-1">
                {lockerIds.map((id) => {
                  const m = MOD[id];
                  const count = game.locker[id] ?? 0;
                  return (
                    <button key={id} onClick={() => { placeLocker(id); }} className="flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1 text-left hover:border-[color:var(--line-strong)]">
                      <PartIcon id={id} size={26} />
                      <div className="min-w-0">
                        <div className="truncate text-[10px] font-bold text-[color:var(--fg)]" title={m.name}>{m.name}</div>
                        <div className="text-[9px] text-[color:var(--fg-muted)]">×{count} · {game.lockerFrom[id] ?? 'crafted'}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            {shownMods.length === 0 && <p className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">No known designs match these filters.</p>}
            {shownMods.map((id) => {
              const m = MOD[id];
              const on = pick === id;
              const count = counts[id] ?? 0;
              const choose = () => pickBuild(id);
              return (
                <div key={id} role="button" tabIndex={0} data-part={id} onClick={choose}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } }}
                  className={`${ROW} cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)] ${on ? ROW_ON : ROW_IDLE}${game.goal?.kind === 'module' && game.goal.id === id ? ' border-[color:var(--warn)]' : ''}`}>
                  <div className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5"><PartIcon id={id} size={42} animate={on} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-[length:var(--type-sm)] font-bold text-[color:var(--fg)]">{m.name}</span>
                      {count > 0 && <span className="text-[10px] text-[color:var(--fg-muted)]">×{count}</span>}
                      {plannedBadge(id)}
                      {fitBadge(id)}
                    </div>
                    <div className="mb-1 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">{m.desc}</div>
                    <PartTraits id={id} compact />
                    {rowActions(id)}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-dashed border-[color:var(--line)] p-3 text-center text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
            <Icon name="blueprint" size={14} /> {game.known.length} blueprints known. Each region's towns sell different ones, so travel to find more.
          </div>
        </>
      )}

      {/* ---- All designs: every module design, known or not ---- */}
      {view === 'all' && (
        <div className="space-y-1.5">
          <p className="mb-2 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">Every module design. Known ones can be built; locker ones can be placed; unknown ones need a blueprint first.</p>
          <div className="space-y-1">
            {allMods.length === 0 && <p className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">No designs match these filters.</p>}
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
                  className={`${ROW} ${canAct ? 'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]' : ''} ${on ? ROW_ON : ROW_IDLE}`}>
                  <div className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5"><PartIcon id={id} size={36} animate={on} /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-[length:var(--type-sm)] font-bold text-[color:var(--fg)]">{m.name}</span>
                      {known
                        ? <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[color:var(--good)]"><Icon name="check" size={11} /> known</span>
                        : <span className="text-[10px] font-bold text-[color:var(--bad)]">unknown blueprint</span>}
                      {installed > 0 && <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[color:var(--good)]"><Icon name="check" size={11} /> fitted ×{installed}</span>}
                      {inLocker && installed === 0 && <span className="text-[10px] font-bold text-[color:var(--fg-muted)]">in locker ×{game.locker[id]}</span>}
                      {plannedBadge(id)}
                      {fitBadge(id)}
                    </div>
                    <div className="mb-1 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">{m.desc}</div>
                    <PartTraits id={id} compact />
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {inLocker ? (
                        <Button size="sm" variant="secondary" onClick={() => { placeLocker(id); }}>Place from locker</Button>
                      ) : known ? (
                        <>
                          <CostChip cost={m.cost} game={game} />
                          <Button size="sm" variant="ghost" onClick={() => pickBuild(id)}>Build</Button>
                        </>
                      ) : craft ? (
                        craftLine(id, craft)
                      ) : (
                        <span className="text-[10px] text-[color:var(--fg-muted)]">Learn the blueprint in a town workshop</span>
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
