// The Workshop overlay: a warm paper drafting-table workspace. Top bar, large central
// home stage, right catalogue/inspector/project panel, and a four-stat bottom strip.
// M1 keeps the existing interaction mechanics (parts/Chassis/Leads tabs, Edge/Dress mode
// and the net overlays) but presents them in the final visual hierarchy; M2 rewrites the
// hand and removes the old modes, M3 adds ghosts/Project/Build/Run. Memoised: the 200 ms
// session tick re-renders App and every overlay, but the Workshop is expensive.
import { memo, useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { DRESSING, EDGE_ITEMS, FRAMES, LOCOS, MOD } from '../../content/index';
import type { Game } from '../../game/engine';
import { nominalSpeed } from '../../game/engine';
import type { PanelPrefs } from '../../game/core/types';
import { Stats, computeStats } from '../../game/vehicleStats';
import { TILE } from '../../game/world/world';
import { meta } from '../../game/family/meta';
import { ChassisTab } from './ChassisTab';
import { Inspector } from './Inspector';
import { LeadsTab } from './LeadsTab';
import { NetworkPanel } from './NetworkPanel';
import { PartsTab } from './PartsTab';
import { ProjectCard } from './ProjectCard';
import { SpecSheet } from './SpecSheet';
import { Workbench } from './Workbench';
import type { NetOverlayMedia } from './networkOverlay';
import { activeCell } from './util';
import { Button, Card, IconButton, StatBar } from '../common/ui-kit';
import { Icon, type IconName } from '../common/icons';

type Tab = 'parts' | 'chassis' | 'leads';

const ROOF_MODES: { id: 'auto' | 'closed' | 'cutaway'; label: string; hint: string }[] = [
  { id: 'auto', label: 'Auto', hint: 'cutaway in the workshop, closed while driving' },
  { id: 'closed', label: 'Closed', hint: 'roof on, interior hidden' },
  { id: 'cutaway', label: 'Cutaway', hint: 'roof off, deck visible' },
];

// M5 network overlay: one medium at a time on the workbench canvas. The titles are also
// the test hooks (`title^="heat network"` etc.), so keep the medium name first.
const NET_MODES: { id: NetOverlayMedia; label: string; icon?: IconName; hint: string }[] = [
  { id: 'off', label: 'Off', hint: 'hide the network overlay' },
  { id: 'power', label: 'Power', icon: 'power', hint: 'power network: wires, supply and throttle' },
  { id: 'heat', label: 'Heat', icon: 'heat', hint: 'heat network: ducts, warmth and throttle' },
  { id: 'fuel', label: 'Fuel', icon: 'fuel', hint: 'fuel network: pipes, tanks and flow' },
];

function WorkshopComponent({ game, onClose, preselectPart }: { game: Game; onClose: () => void; preselectPart?: string | null }) {
  const savedPrefs = game.uiPrefs.workshop ?? {};
  const [tab, setTabState] = useState<Tab>(() => (savedPrefs.tab === 'chassis' || savedPrefs.tab === 'leads' || savedPrefs.tab === 'parts' ? savedPrefs.tab : 'parts'));
  const [pick, setPick] = useState<string | null>(null);
  const [pickLocker, setPickLocker] = useState<boolean>(false);
  const [sel, setSel] = useState<number | null>(null);
  // Chosen rotation for the part being placed or moved (0/90/180/270).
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
  // M5 network overlay medium ('off' hides it). Session-only.
  const [netMedia, setNetMedia] = useState<NetOverlayMedia>('off');
  // The full six-bar spec sheet is on demand; the persistent strip is the four key stats.
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [, force] = useState(0);
  // Stable callback: memo bails on parent re-renders, so this must not change identity.
  const refresh = useCallback(() => force((n) => n + 1), []);
  // An open Workshop surfaces a driver's blocked-route warning as soon as it happens.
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
  const focusSite = siteFocus !== null && active(siteFocus) && !game.grid[siteFocus] ? siteFocus : null;

  const roofMode = game.roofMode;
  const setRoofMode = (id: 'auto' | 'closed' | 'cutaway') => {
    game.roofMode = id;
    setPlaceError(null);
    refresh();
  };

  const st = game.st;
  const nst = preview?.st;
  const spd = (s: Stats) => nominalSpeed(s, game.loco) / TILE;
  const frameName = FRAMES.find((f) => f.id === game.frame)?.name ?? game.frame;
  const locoName = LOCOS.find((l) => l.id === game.loco)?.name ?? game.loco;
  const homeName = `The ${meta.family}s' home`;
  const tabs: { id: Tab; label: string; icon: IconName }[] = [
    { id: 'parts', label: 'Parts', icon: 'crates' },
    { id: 'chassis', label: 'Chassis', icon: 'layers' },
    { id: 'leads', label: `Leads${game.pins.length + game.rumors.length ? ` · ${game.pins.length + game.rumors.length}` : ''}`, icon: 'pin' },
  ];

  const pickName = sel !== null && game.grid[sel] ? MOD[game.grid[sel]!].name : 'part';
  const statusText = placeError
    ?? (edgeMode ? 'Edge mode — click a boundary to place; click an edge to remove.'
      : dressMode ? 'Dressing — click a quarter of a cell to place; click a prop to remove.'
        : pick ? `Placing ${MOD[pick].name} — click an empty cell · R rotates · right-click cancels.`
          : sel !== null ? `Moving ${pickName} — click a cell · R rotates · right-click cancels.`
            : focusSite !== null ? `Fitting at ${game.siteName(focusSite)} — the catalogue leads with parts that fit here.`
              : '');

  const toggleEdge = () => {
    setEdgeMode((v) => {
      const next = !v;
      if (next) { setPick(null); setSel(null); setDressMode(false); setDressPick(null); }
      return next;
    });
    setPlaceError(null);
  };
  const toggleDress = () => {
    setDressMode((v) => {
      const next = !v;
      if (next) { setPick(null); setSel(null); setEdgeMode(false); setEdgePick(null); }
      return next;
    });
    setPlaceError(null);
  };

  return (
    <div className="surface-paper fixed inset-0 z-40 flex flex-col overflow-hidden text-[color:var(--fg)]" data-surface="paper" data-workshop-root>
      {/* top bar */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--line)] bg-[color:var(--bg-2)] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <IconButton label="Back to the road" data-workshop-close onClick={onClose} className="border border-[color:var(--line)] bg-[var(--card)]">
            <Icon name="back" size={18} />
          </IconButton>
          <div className="min-w-0">
            <h2 className="flex items-baseline gap-2 text-[length:var(--type-lg)] font-black leading-none text-[color:var(--fg)]">
              Workshop
              <span className="hidden truncate text-[length:var(--type-xs)] font-semibold text-[color:var(--fg-muted)] sm:inline">· {homeName}</span>
            </h2>
            <div className="mt-1 truncate text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">{frameName} · {locoName} · {game.gridW}×{game.gridH} tiles</div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="primary" data-workshop-close onClick={onClose} title="Close the Workshop (Esc)">
            <Icon name="check" size={16} /> Done
          </Button>
        </div>
      </header>

      {/* stage + right panel */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px]">
        <main className="flex min-h-0 min-w-0 flex-col">
          {/* stage controls: roof view, network overlay and the old edge/dress toggles */}
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 border-b border-[color:var(--line)] bg-[color:var(--bg-2)] px-3 py-1.5">
            <div className="flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[color:var(--card)] p-0.5 shadow-[var(--shadow-1)]">
              <span className="inline-flex items-center gap-1 px-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[color:var(--fg-muted)]"><Icon name="roof" size={12} /> Roof</span>
              {ROOF_MODES.map((m) => (
                <Button key={m.id} size="sm" variant={roofMode === m.id ? 'secondary' : 'ghost'} active={roofMode === m.id} data-roof={m.id} onClick={() => setRoofMode(m.id)} title={m.hint}>{m.label}</Button>
              ))}
            </div>
            <div className="flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[color:var(--card)] p-0.5 shadow-[var(--shadow-1)]">
              <span className="px-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[color:var(--fg-muted)]">Net</span>
              <Button size="sm" variant={netMedia === 'off' ? 'secondary' : 'ghost'} active={netMedia === 'off'} data-net="off" onClick={() => setNetMedia('off')} title="hide the network overlay">Off</Button>
              {NET_MODES.filter((m) => m.id !== 'off').map((m) => (
                <Button
                  key={m.id}
                  size="sm"
                  variant={netMedia === m.id ? 'secondary' : 'ghost'}
                  active={netMedia === m.id}
                  data-net={m.id}
                  aria-label={`${m.label} network overlay`}
                  onClick={() => setNetMedia(netMedia === m.id ? 'off' : m.id)}
                  title={m.hint}
                >
                  <Icon name={m.icon!} size={14} />
                </Button>
              ))}
            </div>
            <div className="flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] p-0.5 shadow-[var(--shadow-1)]">
              <Button size="sm" variant={edgeMode ? 'secondary' : 'ghost'} active={edgeMode} data-mode="edge" aria-pressed={edgeMode} onClick={toggleEdge} title="Edge mode: doors and windows on the hull; walls, partitions, doorways and railings on interior boundaries">
                <Icon name="grid" size={14} /> Edge
              </Button>
              <Button size="sm" variant={dressMode ? 'secondary' : 'ghost'} active={dressMode} data-mode="dress" aria-pressed={dressMode} onClick={toggleDress} title="Dressing mode: cozy props on the quarters of a deck cell — no cost, no stats">
                <Icon name="sparkle" size={14} /> Dress
              </Button>
            </div>
          </div>
          <div className="relative flex min-h-0 flex-1">
            <Workbench
              game={game} pick={pick} pickLocker={pickLocker} setPick={setPick} setPickLocker={setPickLocker}
              sel={sel} hover={hover} siteFocus={siteFocus} setSiteFocus={setSiteFocus} preview={preview}
              setSel={setSel} setHover={setHover} refresh={refresh} rot={rot}
              edgeMode={edgeMode} setEdgeMode={setEdgeMode} edgePick={edgePick} setEdgePick={setEdgePick}
              dressMode={dressMode} setDressMode={setDressMode} dressPick={dressPick} setDressPick={setDressPick}
              setPlaceError={setPlaceError} net={netMedia}
            />

          </div>

          {/* bottom strip: four persistent stats + on-demand details + one action/status line */}
          <div className="shrink-0 border-t border-[color:var(--line)] bg-[color:var(--bg-2)] px-3 py-2">
            {/* edge palette */}
            {edgeMode && (
              <div className="mb-1.5 flex flex-wrap items-center gap-1 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1.5">
                <span className="inline-flex items-center gap-1 px-1 text-[length:var(--type-xs)] font-bold text-[color:var(--fg)]"><Icon name="grid" size={13} /> Place an edge</span>
                {EDGE_ITEMS.map((e) => (
                  <Button key={e.id} size="sm" variant={edgePick === e.id ? 'primary' : 'ghost'} data-edge={e.id} onClick={() => setEdgePick(e.id)} title={e.desc}>
                    {e.name}
                  </Button>
                ))}
                <span className="px-1 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">hull rim: doors &amp; windows · interior: walls, doorways, railings · click an edge to remove</span>
              </div>
            )}
            {/* dressing palette */}
            {dressMode && (
              <div className="mb-1.5 flex flex-wrap items-center gap-1 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1.5">
                <span className="inline-flex items-center gap-1 px-1 text-[length:var(--type-xs)] font-bold text-[color:var(--fg)]"><Icon name="sparkle" size={13} /> Dressing</span>
                {DRESSING.map((d) => (
                  <Button key={d.id} size="sm" variant={dressPick === d.id ? 'primary' : 'ghost'} data-dressing={d.id} onClick={() => setDressPick(dressPick === d.id ? null : d.id)} title={d.name}>
                    {d.name}
                  </Button>
                ))}
                <span className="px-1 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">pick a prop · click a quarter of a cell to place · click a prop to remove · right-click to exit</span>
              </div>
            )}
            <div className="flex items-center gap-2">
              <div className="grid min-w-0 flex-1 grid-cols-2 gap-1.5 sm:grid-cols-4" data-stat-strip>
                <div data-stat="speed" className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1">
                  <StatBar compact label="Speed" value={spd(st)} next={nst ? spd(nst) : undefined} max={4} format={(n) => `${n.toFixed(2)}t/s`} />
                </div>
                <div data-stat="comfort" className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1">
                  <StatBar compact label="Comfort" value={st.comfort} next={nst?.comfort} max={40} format={(n) => n.toFixed(1)} />
                </div>
                <div data-stat="cargo" className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1">
                  <StatBar compact label="Cargo" value={st.cargoCap} next={nst?.cargoCap} max={800} />
                </div>
                <div data-stat="power" className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1">
                  <StatBar compact label="Power" value={st.powerMax} next={nst?.powerMax} max={80} />
                </div>
              </div>
              <Button size="sm" variant="ghost" data-stat-details active={detailsOpen} aria-expanded={detailsOpen} onClick={() => setDetailsOpen((v) => !v)} title="Show the full spec sheet">
                <Icon name="details" size={14} /> Details
              </Button>
            </div>
            {detailsOpen && (
              <div className="mt-2 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] p-3">
                <SpecSheet game={game} nst={nst} />
              </div>
            )}
            <div className="mt-1 flex min-h-[18px] items-center gap-1.5 text-[length:var(--type-xs)]" data-status-line>
              {statusText ? (
                placeError ? (
                  <><Icon name="warn" size={12} className="shrink-0 text-[color:var(--bad)]" /><span className="text-[color:var(--bad)]">{statusText}</span></>
                ) : (
                  <span className="text-[color:var(--fg-muted)]">{statusText}</span>
                )
              ) : null}
            </div>
          </div>
        </main>

        {/* right panel: project, inspector when selected/held, networks, catalogue */}
        <aside className="flex min-h-0 flex-col border-t border-[color:var(--line)] bg-[color:var(--bg-2)] lg:border-l lg:border-t-0">
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
            <ProjectCard game={game} />
            {(pick || sel !== null) && (
              <Card className="p-3" data-inspector>
                <Inspector game={game} focusEff={focusEff} pick={pick} sel={sel} setSel={setSel} refresh={refresh} />
              </Card>
            )}
            <NetworkPanel game={game} media={netMedia} preview={preview} />
            <Card className="p-3">
              <div className="mb-2 flex flex-wrap items-center gap-1" role="tablist" aria-label="Workshop catalogue">
                {tabs.map((t) => (
                  <Button key={t.id} size="sm" variant={tab === t.id ? 'secondary' : 'ghost'} active={tab === t.id} data-tab={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                    <Icon name={t.icon} size={14} /> {t.label}
                  </Button>
                ))}
              </div>
              {tab === 'parts' && (
                <PartsTab game={game} pick={pick} setPick={setPick} setPickLocker={setPickLocker} setSel={setSel} refresh={refresh} siteFocus={siteFocus} setSiteFocus={setSiteFocus} edgeMode={edgeMode} dressMode={dressMode} />
              )}
              {tab === 'chassis' && <ChassisTab game={game} refresh={refresh} />}
              {tab === 'leads' && <LeadsTab game={game} refresh={refresh} onClose={onClose} />}
            </Card>
          </div>
        </aside>
      </div>
    </div>
  );
}

export const Workshop = memo(WorkshopComponent);
