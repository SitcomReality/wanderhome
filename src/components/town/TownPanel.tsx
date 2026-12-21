import { useState } from 'react';
import type { Game } from '../../game/engine';
import { fmtNum } from '../../game/engine';
import { RES_LIST, TERRAIN_INFO } from '../../content/index';
import { TILE } from '../../game/world/world';
import type { PanelPrefs } from '../../game/core/types';
import { SETTLEMENT_TIERS, settlementStyle } from '../../game/world/settlement';
import { Modal, Btn, Bar } from '../common/ui';
import { TownBlueprints } from './TownBlueprints';
import { TownMarket } from './TownMarket';
import { TownJournal } from './TownJournal';

type Tab = 'blueprints' | 'market' | 'journal';

const ROLE_LABEL: Record<string, string> = {
  gardener: 'gardener', tinker: 'tinker', kid: 'kid', watch: 'watch', baker: 'baker', courier: 'courier',
};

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
  const dist = (x: number, y: number) => Math.round(Math.hypot(x - game.v.x, y - game.v.y) / TILE);
  const goTown = (key: string, x: number, y: number) => {
    let t = key === 'home' ? game.world.homeTown : game.world.townInRegion(...key.split(':').map(Number) as [number, number]);
    if (!t) t = game.nearTowns.find((q) => q.key === key) ?? null;
    const p = t ? game.townApproach(t) : null;
    game.setWaypoint(p?.x ?? x, p?.y ?? y);
    onClose();
  };
  const tabs: Tab[] = town ? ['blueprints', 'market', 'journal'] : ['journal'];
  const seenRes = RES_LIST.filter((r) => game.seenRes.includes(r));
  const savePref = (patch: Partial<PanelPrefs>) => { game.uiPrefs.town = { ...(game.uiPrefs.town ?? {}), ...patch }; };
  const changeTab = (t: Tab) => { setTab(t); savePref({ tab: t }); };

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
        <span className="ml-auto text-xs text-stone-400"><span title={`Coins on hand: ${fmtNum(Math.floor(game.coins))}`}>🪙 <b className="text-amber-200">{fmtNum(Math.floor(game.coins))}</b></span> · <span title={`Cargo hold: ${Math.floor(game.cargoUsed())} / ${game.cargoCap} used`}>📦 {Math.floor(game.cargoUsed())}/{game.cargoCap}</span></span>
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

      {/* Tab bodies stay mounted across tab switches so their state survives; each child
          runs its hooks first, then returns null while its tab is inactive. */}
      <TownBlueprints game={game} town={town} active={tab === 'blueprints'} refresh={refresh} />
      <TownMarket game={game} town={town} active={tab === 'market'} refresh={refresh} seenRes={seenRes} dist={dist} goTown={goTown} />
      <TownJournal game={game} town={town} active={tab === 'journal'} refresh={refresh} seenRes={seenRes} dist={dist} goTown={goTown} />
    </Modal>
  );
}
