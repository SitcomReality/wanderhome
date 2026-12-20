// The Workshop overlay: workbench + inspector + spec sheet on the left, tabbed side panel on the right.
// Memoised: the 200 ms session tick re-renders App and every overlay, but the workshop is expensive
// (every known part is drawn with a canvas icon), so it should only re-render when the player
// actually interacts with it. All mutations that change what it shows call `refresh()`.
import { memo, useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { MOD, EDGE_ITEMS, DRESSING } from '../../content/index';
import type { Game } from '../../game/engine';
import type { PanelPrefs } from '../../game/core/types';
import { Stats, computeStats } from '../../game/vehicleStats';
import { ChassisTab } from './ChassisTab';
import { Inspector } from './Inspector';
import { LeadsTab } from './LeadsTab';
import { NetworkPanel } from './NetworkPanel';
import { PartsTab } from './PartsTab';
import { SpecSheet } from './SpecSheet';
import { Workbench } from './Workbench';
import type { NetOverlayMedia } from './networkOverlay';
import { activeCell } from './util';

type Tab = 'parts' | 'chassis' | 'leads';

const ROOF_MODES: { id: 'auto' | 'closed' | 'cutaway'; label: string; hint: string }[] = [
  { id: 'auto', label: 'Auto', hint: 'cutaway in the workshop, closed while driving' },
  { id: 'closed', label: 'Closed', hint: 'roof on, interior hidden' },
  { id: 'cutaway', label: 'Cutaway', hint: 'roof off, deck visible' },
];

// M5 network overlay: one medium at a time on the workbench canvas.
const NET_MODES: { id: NetOverlayMedia; label: string; hint: string }[] = [
  { id: 'off', label: 'Off', hint: 'hide the network overlay' },
  { id: 'power', label: '⚡', hint: 'power network: wires, supply and throttle' },
  { id: 'heat', label: '♨️', hint: 'heat network: ducts, warmth and throttle' },
  { id: 'fuel', label: '⛽', hint: 'fuel network: pipes, tanks and flow' },
];

function WorkshopComponent({ game, onClose, preselectPart }: { game: Game; onClose: () => void; preselectPart?: string | null }) {
  const savedPrefs = game.uiPrefs.workshop ?? {};
  const [tab, setTabState] = useState<Tab>(() => (savedPrefs.tab === 'chassis' || savedPrefs.tab === 'leads' || savedPrefs.tab === 'parts' ? savedPrefs.tab : 'parts'));
  const [pick, setPick] = useState<string | null>(null);
  const [pickLocker, setPickLocker] = useState<boolean>(false);
  const [sel, setSel] = useState<number | null>(null);
  // Chosen rotation for the part being placed or moved (0/90/180/270). Placement and moves
  // apply it via placeModule/installPart/moveModule; an existing selection is rotated with
  // rotateModule(sel, rot).
  const [rot, setRot] = useState<number>(0);
  const [siteFocus, setSiteFocus] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [appliedPreselect, setAppliedPreselect] = useState<string | null>(null);
  // Edge mode: doors/windows on the hull and walls/partitions/doorways/railings on interior boundaries.
  const [edgeMode, setEdgeMode] = useState<boolean>(false);
  const [edgePick, setEdgePick] = useState<string | null>(null);
  // M6 dressing mode: stat-free quarter-cell props on the deck. Mutually exclusive with
  // edge mode and part picking; the chosen prop lives in dressPick (null = none).
  const [dressMode, setDressMode] = useState<boolean>(false);
  const [dressPick, setDressPick] = useState<string | null>(null);
  // Transient refusal reason shown after a failed placement / edge fit; cleared on success.
  const [placeError, setPlaceError] = useState<string | null>(null);
  // M5 network overlay medium ('off' hides it). Session-only: PanelPrefs has no field for it
  // and core types are off-limits, so this stays component state.
  const [netMedia, setNetMedia] = useState<NetOverlayMedia>('off');
  const [, force] = useState(0);
  // Stable callback: memo bails on parent re-renders, so this must not change identity.
  const refresh = useCallback(() => force((n) => n + 1), []);
  // An open Workshop surfaces a driver's blocked-route warning as soon as it happens,
  // even though the panel itself (deliberately) does not re-render on every tick.
  const navWarnRef = useRef(game.navWarnSeq);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (game.navWarnSeq === navWarnRef.current) return;
      navWarnRef.current = game.navWarnSeq;
      if (game.lastPlaceError) setPlaceError(game.lastPlaceError);
    }, 250);
    return () => window.clearInterval(id);
  }, [game]);
  const active = (idx: number) => activeCell(game, idx);
  const savePref = (patch: Partial<PanelPrefs>) => { game.uiPrefs.workshop = { ...(game.uiPrefs.workshop ?? {}), ...patch }; };
  const setTab = (t: Tab) => { setTabState(t); savePref({ tab: t }); };

  // Rotation tracks the part being handled: placement starts at 0°, moving takes the part's
  // current rotation. Any change clears a stale refusal reason.
  useEffect(() => {
    if (sel !== null) setRot((game.gridRot[sel] ?? 0) & 3);
    setPlaceError(null);
  }, [sel, game.gridRot]);

  useEffect(() => {
    if (pick) { setSel(null); setEdgeMode(false); setDressMode(false); setDressPick(null); setRot(0); setPlaceError(null); }
  }, [pick]);

  // Open the Parts tab and pick a part sent in from the command palette.
  useEffect(() => {
    if (preselectPart && preselectPart !== appliedPreselect && game.known.includes(preselectPart)) {
      setTab('parts');
      setPick(preselectPart);
      setPickLocker(false);
      setSel(null);
      setEdgeMode(false);
      setDressMode(false);
      setDressPick(null);
      setAppliedPreselect(preselectPart);
    }
  }, [preselectPart, appliedPreselect, game.known]);

  /** Cycle the chosen rotation 0° → 90° → 180° → 270° → 0°. Applied to a selection immediately. */
  const rotateChosen = useCallback(() => {
    const next = (rot + 1) & 3;
    if (sel !== null) {
      const ok = game.rotateModule(sel, next);
      if (!ok) { setPlaceError(game.lastPlaceError ?? 'That orientation will not fit here.'); }
      else { setRot(next); setPlaceError(null); }
      refresh();
    } else {
      setRot(next);
      setPlaceError(null);
    }
  }, [rot, sel, game, refresh]);

  // Documented key: R cycles rotation while the workshop is open and a part is picked or selected.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'r') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      rotateChosen();
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [rotateChosen]);

  // hypothetical stats preview
  const preview = useMemo<{ st: Stats; grid: (string | null)[] } | null>(() => {
    if (hover === null || !active(hover)) return null;
    const g = [...game.grid];
    if (sel !== null && sel !== hover) { const a = g[sel]; g[sel] = g[hover]; g[hover] = a; }
    else if (pick && !g[hover] && MOD[pick]) g[hover] = pick;
    else return null;
    return { st: computeStats(g, game.gridW, game.gridH, game.loco, game.frame, game.gridRot, game.edgeLayer), grid: g };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover, sel, pick, game.grid.join(','), game.gridW, game.gridH, game.loco, game.frame, game.edgeLayer.map((e) => `${e.id}:${e.cell}:${e.side}`).join(',')]);

  const focusIdx = sel ?? hover;
  const focusEff = focusIdx !== null ? (preview && hover === focusIdx ? preview.st.cells.get(focusIdx) : game.st.cells.get(focusIdx)) : undefined;

  const roofMode = game.roofMode;
  const setRoofMode = (id: 'auto' | 'closed' | 'cutaway') => {
    game.roofMode = id;
    setPlaceError(null);
    refresh();
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-2 sm:p-4" onMouseDown={onClose}>
      <div className="relative flex h-full max-h-[900px] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-amber-200/20 bg-[#17151c] shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r from-amber-900/40 via-stone-900/40 to-sky-900/30 px-4 py-2.5">
          <div>
            <h2 className="text-lg font-black tracking-wide text-amber-100">Workshop</h2>
            <p className="text-[11px] text-stone-400">Click a part to pick it up, then click a cell to move or swap it. Doors and windows are fitted on the hull in Edge mode. Hover to preview a change before you commit.</p>
          </div>
          <div className="flex items-center gap-1">
            {(['parts', 'chassis', 'leads'] as Tab[]).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-3 py-1.5 text-xs font-black uppercase tracking-wider transition ${tab === t ? 'bg-amber-400 text-stone-900' : 'text-stone-300 hover:bg-white/10'}`}>
                {t === 'parts' ? 'Parts' : t === 'chassis' ? 'Chassis' : `Leads${game.pins.length + game.rumors.length ? ` · ${game.pins.length + game.rumors.length}` : ''}`}
              </button>
            ))}
            <div className="h-4 bg-white/10 w-px mx-2" />
            <div className="flex items-center gap-1 text-[10px]">
              <span className="text-stone-500">Roof:</span>
              {ROOF_MODES.map((m) => (
                <button key={m.id} onClick={() => setRoofMode(m.id)} title={m.hint}
                  className={`rounded-lg px-2 py-1 text-xs transition ${roofMode === m.id ? 'bg-amber-400 text-stone-900' : 'text-stone-300 hover:bg-white/10'}`}>{m.label}</button>
              ))}
            </div>
            <div className="h-4 bg-white/10 w-px mx-2" />
            <div className="flex items-center gap-1 text-[10px]">
              <span className="text-stone-500">Net:</span>
              {NET_MODES.map((m) => (
                <button key={m.id} onClick={() => setNetMedia(netMedia === m.id ? 'off' : m.id)} title={m.hint}
                  className={`rounded-lg px-2 py-1 text-xs transition ${netMedia === m.id ? 'bg-amber-400 text-stone-900' : 'text-stone-300 hover:bg-white/10'}`}>{m.label}</button>
              ))}
            </div>
            <div className="h-4 bg-white/10 w-px mx-2" />
            <button onClick={() => { setEdgeMode((v) => !v); if (!edgeMode) { setPick(null); setSel(null); setDressMode(false); setDressPick(null); } setPlaceError(null); }}
              className={`ml-2 rounded-lg px-2 py-1 text-xs transition ${edgeMode ? 'bg-amber-400 text-stone-900' : 'text-stone-300 hover:bg-white/10'}`} title="Edge mode: doors and windows on the hull; walls, partitions, doorways and railings on interior boundaries">
              {edgeMode ? '✕ Edge' : '🧱 Edge'}
            </button>
            <button onClick={() => { setDressMode((v) => !v); if (!dressMode) { setPick(null); setSel(null); setEdgeMode(false); setEdgePick(null); } setPlaceError(null); }}
              className={`ml-2 rounded-lg px-2 py-1 text-xs transition ${dressMode ? 'bg-amber-400 text-stone-900' : 'text-stone-300 hover:bg-white/10'}`} title="Dressing mode: cozy props on the quarters of a deck cell — no cost, no stats">
              {dressMode ? '✕ Dress' : '🪴 Dress'}
            </button>
            <button onClick={onClose} className="ml-2 rounded-lg px-2 py-1 text-stone-300 hover:bg-white/10">✕</button>
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-rows-[minmax(220px,1fr)_auto] lg:grid-cols-[1fr_400px] lg:grid-rows-1">
          {/* workbench */}
          <div className="flex min-h-0 flex-col">
            <Workbench game={game} pick={pick} pickLocker={pickLocker} setPick={setPick} setPickLocker={setPickLocker} sel={sel} hover={hover} siteFocus={siteFocus} setSiteFocus={setSiteFocus} preview={preview} setSel={setSel} setHover={setHover} refresh={refresh}
              rot={rot} setRot={setRot}
              edgeMode={edgeMode} setEdgeMode={setEdgeMode}
              edgePick={edgePick} setEdgePick={setEdgePick}
              dressMode={dressMode} setDressMode={setDressMode}
              dressPick={dressPick} setDressPick={setDressPick}
              placeError={placeError} setPlaceError={setPlaceError}
              net={netMedia} />
            {/* inspector + spec sheet */}
            <div className="grid gap-3 border-t border-white/10 bg-black/20 p-3 md:grid-cols-2">
              <Inspector game={game} focusEff={focusEff} pick={pick} sel={sel} setSel={setSel} refresh={refresh} />
              <SpecSheet game={game} nst={preview?.st} />
            </div>
          </div>

          {/* side panel */}
          <div className="min-h-0 overflow-y-auto border-l border-white/10 bg-[#1c1922] p-3">
            {/* M5 network diagnostics: compact always-visible section above the tabs. */}
            <NetworkPanel game={game} media={netMedia} preview={preview} />
            <div className="mt-2.5">
              {tab === 'parts' && <PartsTab game={game} pick={pick} setPick={setPick} setPickLocker={setPickLocker} setSel={setSel} refresh={refresh} siteFocus={siteFocus} setSiteFocus={setSiteFocus} edgeMode={edgeMode} dressMode={dressMode} />}

              {tab === 'chassis' && <ChassisTab game={game} refresh={refresh} />}

              {tab === 'leads' && <LeadsTab game={game} refresh={refresh} onClose={onClose} />}
            </div>
          </div>
        </div>

        {edgeMode && (
          <div className="absolute bottom-1 left-1/2 -translate-x-1/2 flex max-w-[95%] flex-wrap justify-center gap-1">
            <span className="px-2 py-1 rounded bg-black/70 text-[10px] text-stone-300">Place an edge</span>
            {EDGE_ITEMS.map((e) => (
              <button key={e.id} onClick={() => setEdgePick(e.id)} title={e.desc}
                className={`rounded px-2 py-1 text-[10px] border transition ${edgePick === e.id ? 'bg-amber-400 text-stone-900 border-amber-400' : 'border-white/10 text-stone-300 hover:bg-white/10'}`} style={{ borderColor: e.color }}>
                {e.name}
              </button>
            ))}
            <span className="px-2 py-1 rounded bg-black/70 text-[10px] text-stone-400">hull edges take doors/windows · interior boundaries take walls/doorways · click an edge to remove</span>
          </div>
        )}
        {dressMode && (
          <div className="absolute bottom-1 left-1/2 -translate-x-1/2 flex max-w-[95%] flex-wrap justify-center gap-1">
            <span className="px-2 py-1 rounded bg-black/70 text-[10px] text-stone-300">Dressing</span>
            {DRESSING.map((d) => (
              <button key={d.id} data-dressing={d.id} onClick={() => setDressPick(dressPick === d.id ? null : d.id)} title={d.name}
                className={`rounded px-2 py-1 text-[10px] border transition ${dressPick === d.id ? 'bg-amber-400 text-stone-900 border-amber-400' : 'border-white/10 text-stone-300 hover:bg-white/10'}`} style={{ borderColor: d.color }}>
                {d.name}
              </button>
            ))}
            <span className="px-2 py-1 rounded bg-black/70 text-[10px] text-stone-400">pick a prop · click a quarter of a cell to place · click a prop to remove · right-click to exit</span>
          </div>
        )}
      </div>
    </div>
  );
}

export const Workshop = memo(WorkshopComponent);
