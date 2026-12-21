import { Fragment, useState } from 'react';
import type { Game } from '../../game/engine';
import { PART, RES_INFO, TERRAIN_INFO } from '../../content/index';
import type { Res } from '../../content/index';
import { DAY } from '../../game/core/constants';
import type { PanelPrefs } from '../../game/core/types';
import { SETTLEMENT_TIERS } from '../../game/world/settlement';
import type { Town } from '../../game/world/world';
import { PartIcon } from '../common/ui';

const selectCls = 'rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs font-normal text-stone-100 outline-none focus:border-amber-300 focus-visible:ring-2 focus-visible:ring-amber-300/40';
const toggleCls = (on: boolean) => `rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50 ${on ? 'border-amber-300 bg-amber-400 text-stone-900' : 'border-white/10 bg-white/5 text-stone-300 hover:bg-white/10'}`;
/** One glyph for a town's prosperity band (the number is in the tooltip). */
const wealthMark = (w: number) => (w >= 75 ? '✨' : w >= 50 ? '🏮' : w >= 25 ? '🪴' : '🌱');

/** Coarse geographic group for the journal: Homeport, then compass quadrant + near/far band. */
function journalRegion(key: string): string {
  if (key === 'home') return '🏡 Homeport';
  const [rx, ry] = key.split(':').map(Number);
  if (!Number.isFinite(rx) || !Number.isFinite(ry)) return 'Far away';
  const ns = ry < 0 ? 'north' : ry > 0 ? 'south' : '';
  const ew = rx < 0 ? 'west' : rx > 0 ? 'east' : '';
  const dir = `${ns}${ew}` || 'central';
  const band = Math.max(Math.abs(rx), Math.abs(ry)) <= 4 ? 'Near' : 'Far';
  return `${band} ${dir}`;
}

/** Journal tab: every town you know, with its own filter/sort/pagination state and prefs. */
export function TownJournal({ game, town, active, refresh, seenRes, dist, goTown }: {
  game: Game;
  town: Town | null;
  active: boolean;
  refresh: () => void;
  seenRes: Res[];
  dist: (x: number, y: number) => number;
  goTown: (key: string, x: number, y: number) => void;
}) {
  const savedPrefs = game.uiPrefs.town ?? {};
  const savePref = (patch: Partial<PanelPrefs>) => { game.uiPrefs.town = { ...(game.uiPrefs.town ?? {}), ...patch }; };

  // ---- journal view state (remembered per panel) ----
  const JOURNAL_PAGE_SIZE = 40;
  const [query, setQuery] = useState(savedPrefs.query ?? '');
  const [biomeF, setBiomeF] = useState(savedPrefs.biome ?? 'all');
  const [tierF, setTierF] = useState(savedPrefs.tier ?? 'all');
  const [minPros, setMinPros] = useState(savedPrefs.minProsperity ?? 0);
  const [fUnknown, setFUnknown] = useState(!!savedPrefs.unknown);
  const [fPinned, setFPinned] = useState(!!savedPrefs.pinned);
  const [fRecent, setFRecent] = useState(!!savedPrefs.recent);
  const [showHidden, setShowHidden] = useState(!!savedPrefs.showHidden);
  const [journalSort, setJournalSort] = useState(savedPrefs.sort ?? 'distance');
  const [journalPage, setJournalPage] = useState(savedPrefs.page ?? 0);
  const setPage = (p: number) => { const np = Math.max(0, p); setJournalPage(np); savePref({ page: np }); };

  // The parent renders this component unconditionally so journal state survives tab
  // switches; the hooks above must run before this early return.
  if (!active) return null;

  const known = Object.entries(game.towns);
  const knownSet = new Set(game.known);
  const pinSet = new Set(game.townPins);
  const hiddenSet = new Set(game.townHidden);
  const biomeOptions = Array.from(new Set(known.map(([, kt]) => kt.biome))).sort((a, b) => (TERRAIN_INFO[a]?.name ?? a).localeCompare(TERRAIN_INFO[b]?.name ?? b));
  const recentCutoff = game.time - DAY * 2;
  const journalRows = known
    .map(([k, kt]) => {
      const mem = game.townMemory[k];
      const wealth = game.townWealth[k] ?? 0;
      return {
        k, kt, d: dist(kt.x, kt.y), wealth,
        lastSeen: mem?.lastVisit && mem.lastVisit > 0 ? mem.lastVisit : (kt.t ?? 0),
        hidden: hiddenSet.has(k), pinned: pinSet.has(k),
        unknown: kt.stock.some((id) => !knownSet.has(id)),
        recentlyVisited: !!mem && mem.lastVisit > 0 && mem.lastVisit >= recentCutoff,
      };
    })
    .filter((row) => {
      if (row.hidden && !showHidden) return false;
      if (query.trim() && !row.kt.name.toLowerCase().includes(query.trim().toLowerCase())) return false;
      if (biomeF !== 'all' && row.kt.biome !== biomeF) return false;
      const tier = row.kt.tier ?? (row.k === 'home' ? 'village' : '');
      if (tierF !== 'all' && tier !== tierF) return false;
      if (minPros > 0 && row.wealth < minPros) return false;
      if (fUnknown && !row.unknown) return false;
      if (fPinned && !row.pinned) return false;
      if (fRecent && !row.recentlyVisited) return false;
      return true;
    })
    .sort((a, b) => {
      if (journalSort === 'name') return a.kt.name.localeCompare(b.kt.name);
      if (journalSort === 'prosperity') return b.wealth - a.wealth || a.d - b.d;
      if (journalSort === 'recent') return b.lastSeen - a.lastSeen || a.d - b.d;
      return a.d - b.d;
    });
  const journalPageCount = Math.max(1, Math.ceil(journalRows.length / JOURNAL_PAGE_SIZE));
  const journalPageSafe = Math.min(journalPage, journalPageCount - 1);
  const shownRows = journalRows.slice(journalPageSafe * JOURNAL_PAGE_SIZE, (journalPageSafe + 1) * JOURNAL_PAGE_SIZE);
  const groupMap = new Map<string, typeof shownRows>();
  for (const row of shownRows) {
    const label = journalRegion(row.k);
    const arr = groupMap.get(label);
    if (arr) arr.push(row); else groupMap.set(label, [row]);
  }
  const groups = Array.from(groupMap.entries()).map(([label, rows]) => ({ label, rows }));
  const anyFilter = query.trim() !== '' || biomeF !== 'all' || tierF !== 'all' || minPros > 0 || fUnknown || fPinned || fRecent || showHidden || journalSort !== 'distance';
  const updateJournal = (patch: Partial<PanelPrefs>) => {
    if ('query' in patch) setQuery(patch.query ?? '');
    if ('biome' in patch) setBiomeF(patch.biome ?? 'all');
    if ('tier' in patch) setTierF(patch.tier ?? 'all');
    if ('minProsperity' in patch) setMinPros(patch.minProsperity ?? 0);
    if ('unknown' in patch) setFUnknown(!!patch.unknown);
    if ('pinned' in patch) setFPinned(!!patch.pinned);
    if ('recent' in patch) setFRecent(!!patch.recent);
    if ('showHidden' in patch) setShowHidden(!!patch.showHidden);
    if ('sort' in patch) setJournalSort(patch.sort ?? 'distance');
    setJournalPage(0);
    savePref({ ...patch, page: 0 });
  };
  const clearFilters = () => {
    setQuery(''); setBiomeF('all'); setTierF('all'); setMinPros(0);
    setFUnknown(false); setFPinned(false); setFRecent(false); setShowHidden(false); setJournalSort('distance');
    setJournalPage(0);
    savePref({ query: '', biome: 'all', tier: 'all', minProsperity: 0, unknown: false, pinned: false, recent: false, showHidden: false, sort: 'distance', page: 0 });
  };

  return (
    <>
      {!town && <p className="mb-3 text-sm text-stone-400">Not parked at a town. Roll up to one (🚩) to trade and browse its workshop. Here's everything you've learned on the road:</p>}
      {known.length === 0 ? <p className="text-xs text-stone-500">No towns yet. Homeport is just east of where you started.</p> : (
        <>
          {game.journey.length > 0 && (
            <div className="mb-3 rounded-xl border border-violet-300/15 bg-violet-400/[0.04] p-2.5">
              <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-violet-200">🧭 The road behind you</span>
                <span className="text-[10px] text-stone-500">
                  {game.journey.length} place{game.journey.length === 1 ? '' : 's'} passed
                  {game.movers.length > 0 ? ` · 🚚 ${game.movers.length} passenger${game.movers.length > 1 ? 's' : ''} aboard` : ''}
                  {game.crew ? ` · 🎒 ${game.crew.name} riding along` : ''}
                </span>
              </div>
              <div className="flex gap-1 overflow-x-auto pb-1">
                {game.journey.slice(-24).map((j) => {
                  const ji = TERRAIN_INFO[j.biome];
                  return (
                    <button key={j.key + ':' + j.t} type="button" onClick={() => goTown(j.key, j.x, j.y)}
                      title={`${j.name} · ${ji?.name ?? j.biome} · discovered on day ${j.day + 1}`}
                      className="shrink-0 rounded-lg border border-white/10 bg-black/20 px-2 py-1 text-left text-[10px] text-stone-300 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50">
                      <span className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: ji?.color ? `rgb(${ji.color.join(',')})` : '#8a8f96' }} />
                      <b className="text-stone-100">{j.name}</b>
                      <span className="ml-1 text-stone-500">day {j.day + 1}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="mb-3 rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex min-w-[150px] flex-1 flex-col gap-1 text-[9px] font-bold uppercase tracking-wider text-stone-500">
                Town name
                <input
                  aria-label="Search towns by name"
                  value={query}
                  onChange={(e) => updateJournal({ query: e.target.value })}
                  placeholder="Search towns…"
                  className="rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs font-normal text-stone-100 outline-none placeholder:text-stone-600 focus:border-amber-300 focus-visible:ring-2 focus-visible:ring-amber-300/40"
                />
              </label>
              <label className="flex flex-col gap-1 text-[9px] font-bold uppercase tracking-wider text-stone-500">
                Biome
                <select aria-label="Filter towns by biome" value={biomeF} onChange={(e) => updateJournal({ biome: e.target.value })} className={selectCls}>
                  <option value="all">All biomes</option>
                  {biomeOptions.map((b) => <option key={b} value={b}>{TERRAIN_INFO[b]?.name ?? b}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[9px] font-bold uppercase tracking-wider text-stone-500">
                Kind
                <select aria-label="Filter towns by kind" value={tierF} onChange={(e) => updateJournal({ tier: e.target.value })} className={selectCls}>
                  <option value="all">Any kind</option>
                  <option value="hamlet">Hamlet</option>
                  <option value="village">Village</option>
                  <option value="town">Town</option>
                  <option value="city">City</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[9px] font-bold uppercase tracking-wider text-stone-500">
                Prosperity at least
                <select aria-label="Filter towns by minimum prosperity" value={minPros} onChange={(e) => updateJournal({ minProsperity: Number(e.target.value) })} className={selectCls}>
                  <option value={0}>Any</option>
                  <option value={25}>25+</option>
                  <option value={50}>50+</option>
                  <option value={75}>75+</option>
                  <option value={100}>100</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[9px] font-bold uppercase tracking-wider text-stone-500">
                Sort
                <select aria-label="Sort towns" value={journalSort} onChange={(e) => updateJournal({ sort: e.target.value })} className={selectCls}>
                  <option value="distance">Distance</option>
                  <option value="recent">Recently visited</option>
                  <option value="prosperity">Prosperity</option>
                  <option value="name">Name</option>
                </select>
              </label>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button type="button" aria-pressed={fUnknown} onClick={() => updateJournal({ unknown: !fUnknown })} className={toggleCls(fUnknown)} title="Towns whose workshop has a blueprint you do not know">Unknown blueprints</button>
              <button type="button" aria-pressed={fPinned} onClick={() => updateJournal({ pinned: !fPinned })} className={toggleCls(fPinned)} title="Towns you pinned">Pinned</button>
              <button type="button" aria-pressed={fRecent} onClick={() => updateJournal({ recent: !fRecent })} className={toggleCls(fRecent)} title="Towns you have visited in the last two days">Visited recently</button>
              <button type="button" aria-pressed={showHidden} onClick={() => updateJournal({ showHidden: !showHidden })} className={toggleCls(showHidden)} title="Show towns you hid from the journal">Show hidden</button>
              {anyFilter && <button type="button" onClick={clearFilters} className="rounded-full border border-white/10 px-2.5 py-0.5 text-[10px] font-bold text-stone-400 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50">Clear filters</button>}
            </div>
            <div className="mt-1 text-[10px] text-stone-500">
              {journalRows.length} of {known.length} town{known.length === 1 ? '' : 's'} · grouped by region · sorted by {journalSort}
            </div>
          </div>
          {journalRows.length === 0 ? <p className="text-xs text-stone-500">No towns match these filters. Try clearing them.</p> : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-left uppercase tracking-wider text-stone-500">
                    <tr><th className="py-1">Town</th><th>Kind</th><th>Biome</th><th>Dist</th><th>Places</th>{seenRes.map((r) => <th key={r} title={`${RES_INFO[r].name} — price this town pays`}>{RES_INFO[r].icon}</th>)}<th>Blueprints</th><th>Pin / Hide</th><th></th></tr>
                  </thead>
                  <tbody>
                    {groups.map(({ label, rows }) => (
                      <Fragment key={label}>
                        <tr className="bg-white/[0.03]">
                          <td colSpan={8 + seenRes.length} className="py-1 text-[10px] font-black uppercase tracking-wider text-stone-400">
                            {label} <span className="text-stone-600">· {rows.length}</span>
                          </td>
                        </tr>
                        {rows.map(({ k, kt, pinned, hidden }) => {
                          const tier = kt.tier ? SETTLEMENT_TIERS[kt.tier] : null;
                          const wealth = game.townWealth[k] ?? 0;
                          return (
                            <tr key={k} className={`border-t border-white/5 ${hidden ? 'opacity-50' : ''} ${pinned ? 'bg-amber-400/[0.04]' : ''}`}>
                              <td className="py-1.5 font-bold text-stone-200">{kt.name}{pinned && <span className="ml-1 text-[9px]" title="Pinned">📌</span>}{hidden && <span className="ml-1 text-[9px] text-stone-500">(hidden)</span>}</td>
                              <td className="text-stone-400">{tier ? `${tier.icon} ${tier.label}` : k === 'home' ? '🏡 village' : '—'}</td>
                              <td className="text-stone-400">{TERRAIN_INFO[kt.biome].name}</td>
                              <td className="text-stone-400">{dist(kt.x, kt.y)}t</td>
                              <td className="text-stone-400"><span title={`Population: ${kt.pop ?? '—'}`}>{kt.pop ?? '—'}</span> · <span title={`Prosperity: ${Math.round(wealth)} / 100`}>{wealthMark(wealth)}</span></td>
                              {seenRes.map((r) => {
                                const best = game.bestSell(r);
                                const isBest = best?.key === k && known.length > 1;
                                return <td key={r} className={isBest ? 'font-black text-emerald-300' : 'text-stone-300'} title={isBest ? `Best known seller of ${RES_INFO[r].name}` : undefined}>{kt.sell[r].toFixed(0)}</td>;
                              })}
                              <td>
                                <span className="flex gap-0.5">
                                  {kt.stock.map((id) => <span key={id} title={`${PART[id]?.name}${knownSet.has(id) ? ' (known)' : ''}`} className={knownSet.has(id) ? 'opacity-35' : ''}><PartIcon id={id} size={20} /></span>)}
                                </span>
                              </td>
                              <td className="whitespace-nowrap">
                                <button
                                  type="button"
                                  aria-label={`${pinned ? 'Unpin' : 'Pin'} ${kt.name}`}
                                  aria-pressed={pinned}
                                  title={pinned ? 'Unpin this town' : 'Pin this town'}
                                  className={`rounded border px-1 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50 ${pinned ? 'border-amber-300/50 bg-amber-400/20' : 'border-white/10 hover:bg-white/10'}`}
                                  onClick={() => { game.toggleTownPin(k); refresh(); }}
                                >{pinned ? '📌' : '📍'}</button>
                                <button
                                  type="button"
                                  aria-label={`${hidden ? 'Unhide' : 'Hide'} ${kt.name}`}
                                  title={hidden ? 'Show this town in the journal again' : 'Hide this town from the journal'}
                                  className="ml-1 rounded border border-white/10 px-1 text-[11px] hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50"
                                  onClick={() => { game.toggleTownHide(k); refresh(); }}
                                >{hidden ? '↩' : '🙈'}</button>
                              </td>
                              <td><button type="button" className="rounded bg-sky-400/20 px-1.5 text-sky-200 hover:bg-sky-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50" title={`Set a waypoint to ${kt.name}`} onClick={() => goTown(k, kt.x, kt.y)}>go</button></td>
                            </tr>
                          );
                        })}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              {journalPageCount > 1 && (
                <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-stone-400">
                  <button type="button" disabled={journalPageSafe === 0} onClick={() => setPage(journalPageSafe - 1)} className="rounded border border-white/10 px-2 py-0.5 hover:bg-white/5 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50">prev</button>
                  <span>Page {journalPageSafe + 1} / {journalPageCount}</span>
                  <button type="button" disabled={journalPageSafe >= journalPageCount - 1} onClick={() => setPage(journalPageSafe + 1)} className="rounded border border-white/10 px-2 py-0.5 hover:bg-white/5 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50">next</button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </>
  );
}
