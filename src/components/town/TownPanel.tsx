import { Fragment, useState } from 'react';
import type { Game } from '../../game/engine';
import { fmtNum } from '../../game/engine';
import { RES_LIST, RES_INFO, TERRAIN_INFO, PART, TIER_COLOR } from '../../content/index';
import { TILE } from '../../game/world/world';
import { DAY } from '../../game/core/constants';
import type { PanelPrefs } from '../../game/core/types';
import { SETTLEMENT_TIERS, settlementStyle } from '../../game/world/settlement';
import { Modal, Btn, PartIcon, CostView, Bar } from '../common/ui';
import { PartTraits, LocoTerrain } from '../common/PartInfo';
import { LockControl } from './Stores';
import { WorkOrderPanel } from '../workshop/WorkOrder';

type Tab = 'blueprints' | 'market' | 'journal';

const ROLE_LABEL: Record<string, string> = {
  gardener: 'gardener', tinker: 'tinker', kid: 'kid', watch: 'watch', baker: 'baker', courier: 'courier',
};
const selectCls = 'rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-xs font-normal text-stone-100 outline-none focus:border-amber-300 focus-visible:ring-2 focus-visible:ring-amber-300/40';
const toggleCls = (on: boolean) => `rounded-full border px-2.5 py-0.5 text-[10px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50 ${on ? 'border-amber-300 bg-amber-400 text-stone-900' : 'border-white/10 bg-white/5 text-stone-300 hover:bg-white/10'}`;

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

export function TownPanel({ game, onClose }: { game: Game; onClose: () => void }) {
  const town = game.docked;
  const savedPrefs = game.uiPrefs.town ?? {};
  const [tab, setTab] = useState<Tab>(() => {
    if (!town) return 'journal';
    const p = savedPrefs.tab;
    return p === 'blueprints' || p === 'market' || p === 'journal' ? p : 'blueprints';
  });
  const [, force] = useState(0);
  const refresh = () => force((n) => n + 1);
  const [fitPart, setFitPart] = useState<string | null>(null);
  const [fitSite, setFitSite] = useState<number | null>(null);
  const dist = (x: number, y: number) => Math.round(Math.hypot(x - game.v.x, y - game.v.y) / TILE);
  const goTown = (key: string, x: number, y: number) => {
    let t = key === 'home' ? game.world.homeTown : game.world.townInRegion(...key.split(':').map(Number) as [number, number]);
    if (!t) t = game.nearTowns.find((q) => q.key === key) ?? null;
    const p = t ? game.townApproach(t) : null;
    game.setWaypoint(p?.x ?? x, p?.y ?? y);
    onClose();
  };
  const known = Object.entries(game.towns);
  const knownSet = new Set(game.known);
  const tabs: Tab[] = town ? ['blueprints', 'market', 'journal'] : ['journal'];
  const seenRes = RES_LIST.filter((r) => game.seenRes.includes(r));
  const savePref = (patch: Partial<PanelPrefs>) => { game.uiPrefs.town = { ...(game.uiPrefs.town ?? {}), ...patch }; };
  const changeTab = (t: Tab) => { setTab(t); savePref({ tab: t }); };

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
  const defense = town ? game.townDefense(town) : null;
  const prosperity = town ? game.townProsperity(town) : null;
  const style = town ? settlementStyle(town) : null;
  const info = town ? SETTLEMENT_TIERS[town.tier] : null;
  const residents = town ? game.residents.filter((r) => r.townKey === town.key) : [];
  const cat = town ? game.townCats[town.key] : undefined;
  const memory = town ? game.townMemory[town.key] : undefined;
  const offer = town && game.moveOffer?.fromKey === town.key ? game.moveOffer : null;

  return (
    <Modal wide onClose={onClose} title={town ? <span>🏘️ {town.name} <span className="text-sm font-normal text-stone-400">· {info?.label ?? 'settlement'} · {TERRAIN_INFO[town.biome].name}</span></span> : '📒 Travel Journal'}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {tabs.map((t) => (
          <button key={t} onClick={() => changeTab(t)} className={`rounded-lg px-3 py-1 text-xs font-black uppercase tracking-wider ${tab === t ? 'bg-amber-400 text-stone-900' : 'bg-white/5 text-stone-300 hover:bg-white/10'}`}>
            {t === 'blueprints' ? '📐 Blueprints' : t === 'market' ? '⚖️ Market' : '📒 Journal'}
          </button>
        ))}
        {defense && <span className="rounded-md border border-sky-300/20 bg-sky-400/10 px-1.5 py-0.5 text-[10px] font-bold text-sky-200" title={`${defense.name}: about ${defense.damage} damage per shot at ${Math.round(defense.range)}px range. Armed from local goods, prosperity and the workshop's wares.`}>🛡️ {defense.name}</span>}
        <span className="ml-auto text-xs text-stone-400">🪙 <b className="text-amber-200">{fmtNum(Math.floor(game.coins))}</b> · 📦 {Math.floor(game.cargoUsed())}/{game.cargoCap}</span>
      </div>

      {town && info && prosperity && style && (
        <div className="mb-3 grid gap-2 md:grid-cols-[1.15fr_1fr]">
          <div className="rounded-xl border border-amber-300/15 bg-amber-400/5 px-3 py-2">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <b className="text-sm text-amber-100">{info.icon} {info.label === 'city' ? 'A proper city' : info.label === 'town' ? 'A busy town' : info.label === 'village' ? 'A village' : 'A tiny hamlet'}</b>
              <span className="text-[10px] text-stone-400">{game.residentTowns[town.key] ? residents.length : town.pop} {(game.residentTowns[town.key] ? residents.length : town.pop) === 1 ? 'resident' : 'residents'} · {info.blurb}</span>
            </div>
            <div className="mt-1 text-[11px] text-stone-300"><b className="text-stone-200">{style.name}</b> · local character: {style.specialty}.</div>
            <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] text-stone-500">
              <span title="Visits and trades are remembered per town">🧠 {memory?.visits ?? 0} visit{memory?.visits === 1 ? '' : 's'} · {memory?.trades ?? 0} traded</span>
              {(memory?.visits ?? 0) > 1 && <span className="font-bold text-amber-200">👋 familiar face</span>}
              {(game.townRep[town.key] ?? 0) > 0 && (
                <span className="font-bold text-violet-200" title={`Reputation: ${Math.round(game.townRep[town.key] ?? 0)} / 100. Word travels along trade roads and never changes prices.`}>
                  {game.townRep[town.key] >= 50 ? '🏆 renowned' : game.townRep[town.key] >= 25 ? '👋 heard of on the road' : `👋 ${Math.round(game.townRep[town.key] ?? 0)} rep`}
                </span>
              )}
              {game.movers.length > 0 && <span className="text-sky-200">🚚 {game.movers.length} passenger{game.movers.length > 1 ? 's' : ''} aboard</span>}
            </div>
          </div>
          <div className="rounded-xl border border-emerald-300/15 bg-emerald-400/5 px-3 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-200/90">{prosperity.icon} {prosperity.label}</span>
              <span className="text-[10px] tabular-nums text-stone-400">{Math.round(prosperity.value)} / 100</span>
            </div>
            <Bar value={prosperity.value} max={100} color="#6ee7b7" className="my-1.5" />
            <div className="text-[10px] leading-relaxed text-stone-400">{prosperity.blurb}. {prosperity.value >= 100 ? 'This town is as comfortable as it gets.' : `Trading here fills the town's little budget; at ${prosperity.next} it will feel a change.`}</div>
          </div>
        </div>
      )}

      {offer && (
        <div className="mb-3 rounded-xl border border-sky-300/25 bg-sky-400/10 px-3 py-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <b className="text-sm text-sky-100">🧳 {offer.def.name} would like a lift to {offer.toName}</b>
            <span className="text-[10px] uppercase tracking-wider text-sky-300/80">{ROLE_LABEL[offer.def.role]} · {offer.def.trait}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-stone-300">They have people in {offer.toName}, or at least a very good excuse.</div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <Btn active onClick={() => { game.takeMover(); refresh(); }}>Take them aboard</Btn>
            <Btn onClick={() => { game.dismissMoveOffer(); refresh(); }}>Not today</Btn>
            <span className="text-[10px] text-stone-500">They will ride along until you dock at {offer.toName}.</span>
          </div>
        </div>
      )}

      {town && residents.length > 0 && (
        <div className="mb-3 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-stone-300">🏡 Around {town.name}</span>
            <span className="text-[10px] text-stone-500">{game.residentPhase === 'night' ? '🌙 mostly in for the night' : game.residentPhase === 'dusk' ? '🌆 gathering for the evening' : '☀️ out and about'}</span>
          </div>
          <div className="grid max-h-48 gap-x-4 gap-y-1 overflow-y-auto pr-1 sm:grid-cols-2">
            {residents.map((r) => {
              const bond = game.residentBonds[r.def.id];
              return (
                <div key={r.def.id} className="flex items-baseline gap-1.5 text-[11px]" title={`${ROLE_LABEL[r.def.role] ?? r.def.role} · ${r.def.trait}${r.def.quirk ? ` · ${r.def.quirk}` : ''}`}>
                  <b className="shrink-0" style={{ color: r.def.color }}>{r.def.name}</b>
                  <span className="shrink-0 text-[9px] uppercase tracking-wide text-stone-600">{ROLE_LABEL[r.def.role] ?? r.def.role}</span>
                  <span className="truncate text-stone-400">{r.activity}</span>
                  {(bond?.met ?? 0) > 1 && <span className="shrink-0 text-[9px] text-amber-300" title={`You have met ${bond?.met} days · ${bond?.honks ?? 0} honks · ${bond?.rides ?? 0} rides`}>👋</span>}
                </div>
              );
            })}
          </div>
          {cat && (
            <div className="mt-1 flex items-baseline gap-1.5 border-t border-white/5 pt-1 text-[11px]">
              <b className="shrink-0 text-amber-200">🐈 {cat.name}</b>
              <span className="truncate text-stone-400">{cat.activity}</span>
            </div>
          )}
        </div>
      )}

      {town && tab === 'blueprints' && (
        <>
          {fitPart ? (
            <>
              <button
                onClick={() => { setFitPart(null); refresh(); }}
                className="mb-2 text-[10px] text-stone-400 hover:text-white underline-offset-4 hover:underline"
              >
                ← Back to blueprints
              </button>
              <WorkOrderPanel
                game={game}
                town={town}
                part={fitPart}
                site={fitSite ?? 0}
                setSite={setFitSite}
                refresh={refresh}
                onAction={() => { setFitPart(null); refresh(); }}
              />
            </>
          ) : (
            <>
              <p className="mb-3 text-xs text-stone-400">This town's tinkers sell blueprints. Learn one, then “Fit to my caravan” to choose a fitting site and buy & install it here — no need to match icons across panels. Every region stocks different designs, and rarer ones only turn up far from home.</p>

              {town && (
                <div className="mb-3 rounded-xl border border-violet-300/20 bg-violet-400/5 p-2.5">
                  <p className="mb-2 text-[10px] font-black uppercase tracking-wider text-violet-200">Finished parts in the workshop</p>
                  <div className="space-y-1.5">
                    {game.townPartStock(town).map((id) => {
                      const p = PART[id];
                      if (!p || p.kind !== 'module') return null;
                      const price = game.partPrice(town, id);
                      const inLocker = (game.locker[id] ?? 0) > 0;
                      const installed = game.grid.some((x) => x === id);
                      const known = game.known.includes(id);
                      const affordable = game.coins >= price;
                      return (
                        <div key={id} className={`flex items-center gap-2 rounded-lg border p-2 ${inLocker || installed ? 'border-emerald-200/30 bg-emerald-400/5' : 'border-white/10 bg-white/[0.03]'}`}>
                          <div className="shrink-0 rounded-lg bg-black/30 p-1"><PartIcon id={id} size={34} animate /></div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-1.5">
                              <b className="text-sm text-stone-100 truncate">{p.name}</b>
                              <span className="text-[9px] text-stone-400">{p.catName}</span>
                            </div>
                            <div className="text-[10px] leading-none text-stone-400">{p.desc}</div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                              <span className={`text-[9px] font-bold ${installed ? 'text-emerald-300' : inLocker ? 'text-stone-300' : 'text-violet-300'}`}>
                                {installed ? '✓ fitted on your caravan' : inLocker ? '✓ in your locker' : known ? 'known blueprint' : 'new part'}
                              </span>
                              <span className="text-[10px] text-stone-500">· 🪙{fmtNum(price)}</span>
                            </div>
                          </div>
                          <Btn disabled={!affordable} onClick={() => { game.buyPart(town, id); refresh(); }}>Buy part · 🪙{fmtNum(price)}</Btn>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="grid gap-2 md:grid-cols-2">
                {game.townStock(town).map((id) => {
                  const p = PART[id];
                  const k = game.known.includes(id);
                  const price = game.blueprintPrice(town, id);
                  const pinned = game.pins.includes(id);
                  const planned = game.goal?.kind === 'module' && game.goal.id === id;
                  return (
                    <div key={id} className={`flex gap-3 rounded-xl border p-2.5 ${k ? 'border-emerald-300/20 bg-emerald-400/5' : 'border-white/10 bg-white/[0.03]'}`}>
                      <div className="shrink-0 rounded-lg bg-black/30 p-1"><PartIcon id={id} size={52} animate /></div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2"><b className="text-stone-100">{p.name}</b><span className="text-[10px] uppercase tracking-wider text-stone-500">{p.catName}{p.shop && p.shop.tier > 1 ? ` · tier ${p.shop.tier}` : ''}</span></div>
                        <div className="mb-1 text-[11px] text-stone-400">{p.desc}</div>
                        <PartTraits id={id} compact />
                        {p.kind === 'loco' && <LocoTerrain id={id} />}
                        <div className="mt-1 text-[10px] text-stone-500">Build cost: <CostView cost={p.cost} game={game} /></div>
                        <div className="mt-1.5 flex items-center gap-1.5">
                          {k ? (
                            <>
                              <span className="text-xs font-bold text-emerald-300">✓ Blueprint known</span>
                              {p.kind === 'module' && (
                                <Btn active={planned} onClick={() => { setFitPart(id); setFitSite((game.goal?.kind === 'module' && game.goal.id === id && typeof game.goal.site === 'number') ? game.goal.site : null); refresh(); }} title="Choose a fitting site on your caravan and fit this part here">🔧 Fit to my caravan</Btn>
                              )}
                              <Btn active={pinned} onClick={() => { game.togglePin(id); refresh(); }} title="Add to wishlist">📌 {pinned ? 'Pinned' : 'Pin'}</Btn>
                            </>
                          ) : (
                            <>
                              <Btn active disabled={game.coins < price} onClick={() => { game.buyBlueprint(town, id); refresh(); }}>Learn for 🪙{fmtNum(price)}</Btn>
                              <Btn active={pinned} onClick={() => { game.togglePin(id); refresh(); }} title="Add to wishlist">📌 {pinned ? 'Pinned' : 'Pin'}</Btn>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      {town && tab === 'market' && (
        <>
          <p className="mb-2 text-[11px] text-stone-500">Selling lots floods the local market, and prices recover over time. Every sale also fills this town's budget, which slowly improves its market, watch and streets. Locked amounts are never auto-sold. Press <b className="text-stone-300">I</b> anywhere to edit locks, collection limits, and build plans in Supplies.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-[10px] uppercase tracking-wider text-stone-500">
                <tr><th className="py-1">Resource</th><th>Have</th><th>Lock</th><th>Sell</th><th>Buy</th><th>Best elsewhere</th><th className="text-right">Trade</th><th className="text-center">Auto</th></tr>
              </thead>
              <tbody>
                {seenRes.map((r) => {
                  const sp = game.townPrice(town, r), bp = game.buyPrice(town, r);
                  const best = game.bestSell(r, town.key);
                  const margin = best ? best.price / bp : 0;
                  const have = Math.floor(game.res[r]);
                  const unl = game.sellable(r);
                  return (
                    <tr key={r} className="border-t border-white/5">
                      <td className="py-1.5 font-bold text-stone-100">{RES_INFO[r].icon} {RES_INFO[r].name} <span className="text-[9px] uppercase" style={{ color: TIER_COLOR[RES_INFO[r].tier] }}>{RES_INFO[r].tier}</span></td>
                      <td className="tabular-nums text-stone-300">{have}</td>
                      <td><LockControl game={game} r={r} onChange={refresh} /></td>
                      <td className={sp > RES_INFO[r].base * 1.2 ? 'font-bold text-emerald-300' : sp < RES_INFO[r].base * 0.8 ? 'text-rose-300' : 'text-stone-200'}>{sp.toFixed(1)}</td>
                      <td className="text-stone-300">{Math.ceil(bp)}</td>
                      <td className="text-[11px]">
                        {best ? (
                          <span className={margin > 1.1 ? 'text-emerald-300' : 'text-stone-500'}>
                            {best.price.toFixed(1)} @ {best.name} ({dist(best.x, best.y)}t){margin > 1.1 && <b> +{Math.round((margin - 1) * 100)}%</b>}
                            <button className="ml-1 rounded bg-sky-400/20 px-1 text-sky-200 hover:bg-sky-400/40" onClick={() => goTown(best.key, best.x, best.y)}>go</button>
                          </span>
                        ) : <span className="text-stone-600">—</span>}
                      </td>
                      <td className="whitespace-nowrap text-right">
                        <span className="inline-flex gap-1">
                          <Btn disabled={have < 1} onClick={() => { game.sell(town, r, 10); refresh(); }}>−10</Btn>
                          <Btn disabled={unl < 1} onClick={() => { game.sell(town, r, unl); refresh(); }} title="Sell everything above your lock">Sell unlocked</Btn>
                          <Btn disabled={game.coins < bp || game.cargoFree() < 1} onClick={() => { game.buy(town, r, 1); refresh(); }}>+1</Btn>
                          <Btn disabled={game.coins < bp * 10 || game.cargoFree() < 10} onClick={() => { game.buy(town, r, 10); refresh(); }}>+10</Btn>
                        </span>
                      </td>
                      <td className="text-center"><input type="checkbox" className="h-4 w-4 accent-amber-400" checked={game.autoSellRes[r]} onChange={(e) => { game.autoSellRes[r] = e.target.checked; refresh(); }} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'journal' && (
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
                        <tr><th className="py-1">Town</th><th>Kind</th><th>Biome</th><th>Dist</th><th>Places</th>{seenRes.map((r) => <th key={r} title={RES_INFO[r].name}>{RES_INFO[r].icon}</th>)}<th>Blueprints</th><th>Pin / Hide</th><th></th></tr>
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
                                  <td className="text-stone-400">{kt.pop ?? '—'} · {wealth >= 75 ? '✨' : wealth >= 50 ? '🏮' : wealth >= 25 ? '🪴' : '🌱'}</td>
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
                                  <td><button type="button" className="rounded bg-sky-400/20 px-1.5 text-sky-200 hover:bg-sky-400/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/50" onClick={() => goTown(k, kt.x, kt.y)}>go</button></td>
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
      )}
    </Modal>
  );
}
