// M2 catalogue: one dense, scannable surface for finished parts, structure fittings, decor
// and the Wishlist. There are no tabs or authoring modes here — cards have exactly one
// primary action, hover teaches the design, and the shell decides whether the catalogue or
// an inspector occupies the right panel.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CAT_INFO, DRESSING, DRESSING_DEF, EDGE, EDGE_ITEMS, GRID_MAX_W, MOD, PART } from '../../../content/index';
import type { ModCat } from '../../../content/index';
import type { Game } from '../../../game/engine';
import { TILE } from '../../../game/world/world';
import { PartPorts, PartTraits, dressingTeachingLine, edgeTeachingLine, teachingLine } from '../../common/PartInfo';
import { Button, Card, Chip, TextInput } from '../../common/ui-kit';
import { CostChip } from '../../common/cost';
import { Icon, type IconName } from '../../common/icons';
import { PartIcon } from '../../common/ui';
import { PinCard } from '../PinCard';
import { WorkOrderPanel } from '../WorkOrder';
import type { WorkshopController } from '../types';
import { projectModuleItems } from '../../../game/sim/vehicle/project';

type ShelfView = 'locker' | 'buildable' | 'all' | 'wishlist';
type CatFilter = ModCat | 'all' | 'structure' | 'decor';
export type HoverKey = { kind: 'part' | 'edge' | 'dressing'; id: string } | null;

const SHELVES: { id: ShelfView; label: string; icon: IconName }[] = [
  { id: 'locker', label: 'My locker', icon: 'crates' },
  { id: 'buildable', label: 'Buildable', icon: 'workshop' },
  { id: 'all', label: 'All designs', icon: 'blueprint' },
  { id: 'wishlist', label: 'Wishlist', icon: 'pin' },
];

const EDGE_ICON: Record<string, IconName> = { door: 'back', window: 'sun', wall: 'grid', partition: 'layers', doorway: 'arrow-right', railing: 'hull' };
const DRESS_ICON: Record<string, IconName> = { mug: 'coffee', books: 'journal', lamp: 'sun', pot: 'heat', plant: 'forage', bowl: 'sparkle' };
const ROW_ON = 'border-[color:var(--accent)] bg-[color:color-mix(in_srgb,var(--accent)_10%,var(--card))]';
const ROW_IDLE = 'border-[color:var(--line)] bg-[var(--card)] hover:border-[color:var(--line-strong)]';

function active(game: Game, idx: number): boolean {
  return idx % GRID_MAX_W < game.gridW && Math.floor(idx / GRID_MAX_W) < game.gridH;
}

function searchMatch(m: { id: string; name: string; desc: string }, q: string, catName = ''): boolean {
  if (!q) return true;
  return m.name.toLowerCase().includes(q) || m.desc.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || catName.toLowerCase().includes(q);
}

/** A grouped port gist for the hover slip ("Power in ×4"), keeping long port lists out of
 *  the peek. The full per-port chips stay in the Details panel and inspector. */
function portGist(id: string): ReactNode {
  const m = MOD[id];
  if (!m?.ports?.length) return null;
  const groups = new Map<string, { media: 'power' | 'heat' | 'fuel'; dir: string; n: number }>();
  for (const p of m.ports) {
    const key = `${p.media}:${p.dir}`;
    const g = groups.get(key);
    if (g) g.n += 1;
    else groups.set(key, { media: p.media, dir: p.dir, n: 1 });
  }
  const dirLabel = (d: string) => (d === 'in' ? 'in' : d === 'out' ? 'out' : 'in/out');
  const mediaLabel = (m: 'power' | 'heat' | 'fuel') => (m === 'power' ? 'Power' : m === 'heat' ? 'Heat' : 'Fuel');
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-semibold leading-tight text-[color:var(--fg-muted)]">
      <span className="font-bold uppercase tracking-wider">Ports</span>
      {[...groups.entries()].map(([key, g]) => {
        // The icon names the medium and the text only says in/out, so the tooltip says both.
        const tip = `${mediaLabel(g.media)} ports: ${g.n} ${dirLabel(g.dir)}`;
        return (
          <span key={key} title={tip} className="inline-flex items-center gap-0.5">
            <Icon name={g.media} size={11} title={tip} /> {dirLabel(g.dir)}{g.n > 1 ? ` ×${g.n}` : ''}
          </span>
        );
      })}
    </span>
  );
}

/** One compact "hover slip" for a design: traits, ports, cost and a single teaching line.
 *  The Workshop pins it to the top of the right panel, beside the scrolling catalogue, so
 *  showing it never moves a card and it stays readable however far the catalogue is
 *  scrolled. The old in-flow slip pushed the whole grid down and could flicker when a card
 *  slid out from under the pointer. */
export function HoverSlip({ game, hover }: { game: Game; hover: HoverKey }) {
  if (!hover) return null;
  let content: ReactNode = null;
  if (hover.kind === 'part') {
    const m = MOD[hover.id];
    if (!m) return null;
    content = (
      <>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <b className="text-[length:var(--type-sm)] text-[color:var(--fg)]">{m.name}</b>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--fg-muted)]">{CAT_INFO[m.cat].name}</span>
          <span className="ml-auto"><CostChip cost={m.cost} game={game} /></span>
        </div>
        <div className="mt-1 flex flex-wrap items-start gap-x-2 gap-y-1">
          <PartTraits id={hover.id} compact />
          {portGist(hover.id)}
        </div>
        <div className="mt-1 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]" data-teaching-line>{teachingLine(hover.id)}</div>
      </>
    );
  } else if (hover.kind === 'edge') {
    const e = EDGE[hover.id];
    if (!e) return null;
    content = (
      <>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <b className="text-[length:var(--type-sm)] text-[color:var(--fg)]">{e.name}</b>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--fg-muted)]">Structure</span>
          <span className="ml-auto">{e.cost && Object.keys(e.cost).length > 0 ? <CostChip cost={e.cost} game={game} /> : <Chip tone="neutral">Free</Chip>}</span>
        </div>
        <div className="mt-1 flex flex-wrap gap-1">
          <Chip tone={e.mount === 'hull' ? 'info' : 'neutral'}>{e.mount === 'hull' ? 'hull rim' : 'interior boundary'}</Chip>
          {!!e.weight && <Chip tone="neutral">weight {e.weight}</Chip>}
          {!!e.comfort && <Chip tone="good">comfort +{e.comfort}</Chip>}
        </div>
        <div className="mt-1 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]" data-teaching-line>{edgeTeachingLine(hover.id)}</div>
      </>
    );
  } else {
    const d = DRESSING_DEF[hover.id];
    if (!d) return null;
    content = (
      <>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <b className="text-[length:var(--type-sm)] text-[color:var(--fg)]">{d.name}</b>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--fg-muted)]">Decor</span>
          <span className="ml-auto"><Chip tone="neutral">Free</Chip></span>
        </div>
        <div className="mt-1 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]" data-teaching-line>{dressingTeachingLine(hover.id)}</div>
      </>
    );
  }
  if (!content) return null;
  return (
    <div
      className="pointer-events-none absolute inset-x-3 top-3 z-30 rounded-[var(--radius-md)] border border-[color:var(--line-strong)] bg-[var(--card)] p-2.5 shadow-[var(--shadow-2)]"
      data-part-hover
    >
      {content}
    </div>
  );
}

export function Catalogue({ controller, onHover }: { controller: WorkshopController; onHover: (hover: HoverKey) => void }) {
  const game = controller.game;
  const saved = game.uiPrefs.workshop ?? {};
  // The preview lives beside the scrolling panel (see HoverSlip); this component only
  // reports which design the pointer/focus is on. If the catalogue unmounts (a card was
  // clicked, or the inspector opened), clear it so no stale preview lingers.
  const setHover = onHover;
  useEffect(() => () => onHover(null), [onHover]);
  const [view, setViewState] = useState<ShelfView>(() => (saved.view === 'locker' || saved.view === 'all' || saved.view === 'wishlist' ? saved.view : 'buildable'));
  const [cat, setCatState] = useState<CatFilter>(() => {
    const c = saved.cat;
    if (c === 'all' || c === 'structure' || c === 'decor') return c;
    if (c && CAT_INFO[c as ModCat] && c !== 'core') return c as ModCat;
    return 'all';
  });
  const [query, setQueryState] = useState(saved.query ?? '');
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [craftMsg, setCraftMsg] = useState<{ id: string; msg: string } | null>(null);
  const [fitPart, setFitPart] = useState<string | null>(null);
  const [fitSite, setFitSite] = useState<number | null>(null);

  const savePref = (patch: { view?: ShelfView; cat?: CatFilter; query?: string }) => {
    game.uiPrefs.workshop = { ...(game.uiPrefs.workshop ?? {}), ...patch };
  };
  const setView = (v: ShelfView) => {
    setViewState(v);
    if ((v === 'locker' || v === 'wishlist') && (cat === 'structure' || cat === 'decor')) {
      setCatState('all');
      savePref({ view: v, cat: 'all' });
    } else savePref({ view: v });
    setHover(null);
  };
  const setCat = (c: CatFilter) => { setCatState(c); savePref({ cat: c }); };
  const setQuery = (q: string) => { setQueryState(q); savePref({ query: q }); };

  const selection = controller.state.selection;
  const siteFocus = selection?.kind === 'site' ? selection.idx : null;
  const docked = game.docked;
  const q = query.trim().toLowerCase();

  const counts: Record<string, number> = {};
  for (let i = 0; i < game.grid.length; i++) {
    const g = game.grid[i];
    if (g && active(game, i)) counts[g] = (counts[g] ?? 0) + 1;
  }
  const lockerIds = Object.keys(game.locker)
    .filter((id) => MOD[id] && (game.locker[id] ?? 0) > 0)
    .sort((a, b) => (game.locker[b] ?? 0) - (game.locker[a] ?? 0) || a.localeCompare(b));
  const knownMods = game.known.filter((id) => MOD[id] && MOD[id].cat !== 'core');
  const allMods = Object.values(MOD).filter((m) => m.cat !== 'core').map((m) => m.id);
  const cats = (Object.keys(CAT_INFO) as ModCat[]).filter((c) => c !== 'core');
  const catOk = (id: string) => cat === 'all' || MOD[id]?.cat === cat;
  const fitsHere = (id: string) => siteFocus === null || game.siteFits(siteFocus, id);
  const fitsFirst = (a: string, b: string) => Number(fitsHere(b)) - Number(fitsHere(a));
  const shownMods = (view === 'all' ? allMods : knownMods)
    .filter((id) => catOk(id) && searchMatch(MOD[id], q, CAT_INFO[MOD[id].cat].name))
    .sort((a, b) => fitsFirst(a, b) || MOD[a].cat.localeCompare(MOD[b].cat) || MOD[a].name.localeCompare(MOD[b].name));
  const shownLocker = lockerIds.filter((id) => catOk(id) && searchMatch(MOD[id], q, CAT_INFO[MOD[id].cat].name));
  const recentIds = game.recentParts.filter((id) => MOD[id] && (game.locker[id] ?? 0) > 0).slice(0, 6);

  // Wishlist: pinned blueprints plus designs seen in town, filtered by the same search/category.
  const knownSet = new Set(game.known);
  const seen = useMemo(() => {
    const out = new Map<string, { town: string; x: number; y: number; d: number }>();
    for (const k in game.towns) {
      const kt = game.towns[k];
      const dist = Math.hypot(kt.x - game.v.x, kt.y - game.v.y) / TILE;
      for (const id of kt.stock) if (!knownSet.has(id)) {
        const s = out.get(id);
        if (!s || dist < s.d) out.set(id, { town: kt.name, x: kt.x, y: kt.y, d: dist });
      }
    }
    return out;
  }, [game.known.join(','), Object.keys(game.towns).join(',')]);

  const showStructure = view === 'buildable' || view === 'all';
  const showDecor = showStructure;
  const categoryChips: { id: CatFilter; label: string }[] = [
    { id: 'all', label: 'All categories' },
    ...(showStructure ? [{ id: 'structure' as CatFilter, label: 'Structure' }] : []),
    ...(showDecor ? [{ id: 'decor' as CatFilter, label: 'Decor' }] : []),
    ...cats.map((c) => ({ id: c as CatFilter, label: CAT_INFO[c].name })),
  ];

  const takePart = (id: string) => { setCraftMsg(null); controller.takePart(id); };
  const craft = (id: string) => {
    const ok = controller.craft(id);
    setCraftMsg(ok ? null : { id, msg: game.lastPlaceError ?? controller.failure ?? 'Could not make that part.' });
  };
  const pickEdge = (id: string) => { setCraftMsg(null); controller.takeEdge(id); };
  const pickDressing = (id: string) => { setCraftMsg(null); controller.takeDressing(id); };
  const toggleDetails = (id: string) => setDetailsId((cur) => (cur === id ? null : id));

  if (fitPart && docked) {
    return (
      <div className="space-y-2">
        <Button size="sm" variant="ghost" onClick={() => { setFitPart(null); controller.refresh(); }} className="mb-2">
          <Icon name="back" size={13} /> Back to the catalogue
        </Button>
        <WorkOrderPanel
          game={game}
          town={game.docked!}
          part={fitPart}
          site={fitSite ?? 0}
          setSite={setFitSite}
          refresh={controller.refresh}
          controller={controller}
          onAction={() => { setFitPart(null); controller.refresh(); }}
        />
      </div>
    );
  }

  /** Remove every project ghost for one module id (indices descending so earlier
   *  removals do not shift the ones still to remove). */
  const removeProjectPart = (id: string) => {
    const idxs: number[] = [];
    game.project.items.forEach((it, i) => { if (it.kind === 'module' && it.id === id) idxs.push(i); });
    for (let k = idxs.length - 1; k >= 0; k--) {
      if (!controller.removeProjectItem(idxs[k])) break;
    }
    controller.refresh();
  };

  const primaryForModule = (id: string) => {
    const owned = (game.locker[id] ?? 0) > 0;
    const known = game.known.includes(id);
    const craftCost = game.craftCost(id);
    if (owned) {
      return (
        <Button size="sm" variant="primary" data-primary={`part:${id}`} title={`Place ${MOD[id].name} from the locker`}
          onClick={(e) => { e.stopPropagation(); takePart(id); }}>
          <Icon name="plus" size={13} /> Place
        </Button>
      );
    }
    if (known) {
      const inProject = projectModuleItems(game, id).length > 0;
      if (inProject) {
        return (
          <Button size="sm" variant="primary" data-primary={`part:${id}`} data-remove-project={id}
            title="Remove this part's project ghosts"
            onClick={(e) => { e.stopPropagation(); removeProjectPart(id); }}>
            <Icon name="trash" size={13} /> Remove from project
          </Button>
        );
      }
      return (
        <Button size="sm" variant="primary" data-primary={`part:${id}`} data-add-project={id}
          title="Add this blueprint as a project ghost (click a fitting site to place it)"
          onClick={(e) => { e.stopPropagation(); controller.takeProjectPart(id); }}>
          <Icon name="plus" size={13} /> Add to project
        </Button>
      );
    }
    if (craftCost) {
      return (
        <Button size="sm" variant="primary" data-primary={`part:${id}`}
          title="Make one with the improvised fallback recipe"
          onClick={(e) => { e.stopPropagation(); craft(id); }}>
          <Icon name="repair" size={13} /> Make for locker
        </Button>
      );
    }
    return <span className="text-[10px] text-[color:var(--fg-muted)]">Learn the blueprint in a town</span>;
  };

  const moduleCard = (id: string, showKnownState = false) => {
    const m = MOD[id];
    const owned = (game.locker[id] ?? 0) > 0;
    const known = game.known.includes(id);
    const installed = counts[id] ?? 0;
    const craftCost = game.craftCost(id);
    const inHand = controller.state.hand.kind === 'part' && controller.state.hand.id === id;
    const inProject = projectModuleItems(game, id).length > 0;
    const details = detailsId === id;
    const fallback = !known && !!craftCost;
    const choose = () => { if (owned) takePart(id); else if (known) controller.takeProjectPart(id); else if (craftCost) craft(id); };
    return (
      <div key={id} data-part={id} role="button" tabIndex={0}
        onMouseEnter={() => setHover({ kind: 'part', id })} onMouseLeave={() => setHover(null)}
        onFocus={() => setHover({ kind: 'part', id })} onBlur={() => setHover(null)}
        onClick={choose}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } }}
        className={`flex flex-col gap-1.5 rounded-[var(--radius-md)] border p-2 text-left transition ${inHand ? ROW_ON : ROW_IDLE}`}
      >
        <div className="flex items-start gap-2">
          <span className="shrink-0 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-0.5">
            <PartIcon id={id} size={38} animate={inHand} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <b className="truncate text-[length:var(--type-sm)] text-[color:var(--fg)]">{m.name}</b>
              {installed > 0 && <span className="text-[10px] font-bold text-[color:var(--good)]">×{installed} fitted</span>}
              {owned && <span className="text-[10px] font-bold text-[color:var(--fg-muted)]">×{game.locker[id]} in locker</span>}
            </div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--fg-muted)]">{CAT_INFO[m.cat].name}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1">
              {inProject && <span title="Already planned in the project — Build arms it." className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[color:var(--good)]"><Icon name="check" size={11} /> in project</span>}
              {siteFocus !== null && (fitsHere(id)
                ? <span title="Fits the focused fitting site." className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[color:var(--good)]"><Icon name="check" size={11} /> fits here</span>
                : <span title="This part must sit on the hull edge — pick a site on the home's outer rim." className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[color:var(--bad)]"><Icon name="warn" size={11} /> needs a rail</span>)}
              {fallback && <Chip tone="info" className="!px-1 !py-0 text-[9px]">fallback recipe</Chip>}
              {showKnownState && !known && !fallback && <span className="text-[10px] text-[color:var(--fg-muted)]">unknown blueprint</span>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <CostChip cost={m.cost} game={game} />
          <div className="flex items-center gap-1">
            {primaryForModule(id)}
            <Button size="sm" variant="ghost" aria-label={`Details for ${m.name}`} aria-expanded={details}
              onClick={(e) => { e.stopPropagation(); toggleDetails(id); }} title="Details">
              <Icon name="details" size={13} />
            </Button>
          </div>
        </div>
        {craftMsg?.id === id && (
          <div className="flex items-start gap-1 text-[10px] text-[color:var(--bad)]"><Icon name="warn" size={11} className="mt-0.5 shrink-0" /><span>{craftMsg.msg}</span></div>
        )}
        {details && (
          <div className="mt-0.5 space-y-1.5 border-t border-[color:var(--line)] pt-1.5 text-[length:var(--type-xs)]">
            <div className="leading-snug text-[color:var(--fg-muted)]">{m.desc}</div>
            <PartTraits id={id} compact />
            <PartPorts id={id} />
            {craftCost && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); craft(id); controller.refresh(); }} title="Make one finished part into the locker">
                  <Icon name="repair" size={13} /> Make for locker
                </Button>
                <CostChip cost={craftCost.cost} game={game} />
                {craftCost.improvised && <Chip tone="info">fallback recipe — no blueprint</Chip>}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5">
              {owned && (
                <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); const ok = controller.salvageLocker(id); if (ok) controller.refresh(); }}>
                  <Icon name="trash" size={13} /> Salvage locker copy
                </Button>
              )}
              {known && !owned && (
                <Button size="sm" variant="ghost" data-add-project={`detail:${id}`} title="Add another copy of this blueprint as a project ghost"
                  onClick={(e) => { e.stopPropagation(); controller.takeProjectPart(id); }}>
                  <Icon name="plus" size={13} /> Add another to project
                </Button>
              )}
              {docked && known && (
                <Button size="sm" variant="ghost" data-fit={id} title="Pick a fitting site to buy the missing materials and fit, or add a project ghost" onClick={(e) => { e.stopPropagation(); setFitPart(id); setFitSite(game.project.items.find((it) => it.kind === 'module' && it.id === id && typeof it.site === 'number')?.site ?? null); controller.refresh(); }}>
                  <Icon name="repair" size={13} /> Fit to my caravan
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const edgeCard = (id: string) => {
    const e = EDGE[id];
    const inHand = controller.state.hand.kind === 'edge' && controller.state.hand.id === id;
    return (
      <button key={id} type="button" data-edge={id} data-primary={`edge:${id}`}
        onMouseEnter={() => setHover({ kind: 'edge', id })} onMouseLeave={() => setHover(null)}
        onFocus={() => setHover({ kind: 'edge', id })} onBlur={() => setHover(null)}
        onClick={() => pickEdge(id)}
        className={`flex w-full items-center gap-2 rounded-[var(--radius-md)] border p-2 text-left transition ${inHand ? ROW_ON : ROW_IDLE}`}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)]" style={{ color: e.color }}>
          <Icon name={EDGE_ICON[id] ?? 'grid'} size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-1.5">
            <b className="text-[length:var(--type-sm)] leading-tight text-[color:var(--fg)]">{e.name}</b>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[color:var(--fg-muted)]">{e.mount === 'hull' ? 'hull' : 'interior'}</span>
          </span>
          <span className="mt-0.5 block truncate text-[10px] text-[color:var(--fg-muted)]">{e.desc}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[color:var(--fg)]"><Icon name="plus" size={12} /> Place</span>
          {e.cost && Object.keys(e.cost).length > 0 && <CostChip cost={e.cost} game={game} />}
        </span>
      </button>
    );
  };

  const decorCard = (id: string) => {
    const d = DRESSING_DEF[id];
    const inHand = controller.state.hand.kind === 'dressing' && controller.state.hand.id === id;
    return (
      <button key={id} type="button" data-dressing={id} data-primary={`dressing:${id}`}
        onMouseEnter={() => setHover({ kind: 'dressing', id })} onMouseLeave={() => setHover(null)}
        onFocus={() => setHover({ kind: 'dressing', id })} onBlur={() => setHover(null)}
        onClick={() => pickDressing(id)}
        className={`flex w-full flex-col gap-1.5 rounded-[var(--radius-md)] border p-2 text-left transition ${inHand ? ROW_ON : ROW_IDLE}`}>
        <span className="flex w-full items-center gap-2">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)]" style={{ color: d.color }}>
            <Icon name={DRESS_ICON[id] ?? 'sparkle'} size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block text-[length:var(--type-sm)] leading-tight text-[color:var(--fg)]">{d.name}</b>
            <span className="block text-[10px] text-[color:var(--fg-muted)]">Free · no stats</span>
          </span>
        </span>
        <span className="inline-flex w-full items-center justify-end gap-1 text-[10px] font-bold text-[color:var(--fg)]"><Icon name="plus" size={12} /> Place</span>
      </button>
    );
  };

  const pinRow = (id: string, s: { town: string; x: number; y: number; d: number }) => (
    <div key={id} className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] p-1.5">
      <PartIcon id={id} size={30} />
      <div className="min-w-0 flex-1 text-[length:var(--type-xs)]">
        <b className="text-[color:var(--fg)]">{PART[id]?.name ?? id}</b> <span className="text-[color:var(--fg-muted)]">{PART[id]?.catName ?? ''}</span>
        <div className="text-[color:var(--fg-muted)]">{s.town} · {Math.round(s.d)}t away</div>
      </div>
      <Button size="sm" variant={game.pins.includes(id) ? 'secondary' : 'ghost'} active={game.pins.includes(id)} aria-label={`Pin ${PART[id]?.name ?? id}`} title="Pin to the wishlist"
        onClick={() => { game.togglePin(id); controller.refresh(); }}>
        <Icon name="pin" size={14} />
      </Button>
      <Button size="sm" variant="ghost" data-go={id} title="Set a waypoint to this town" onClick={() => { game.setWaypoint(s.x, s.y); controller.refresh(); }}>
        <Icon name="flag" size={13} /> Go
      </Button>
    </div>
  );

  const wishlist = () => {
    const pinned = game.pins.filter((id) => PART[id] && searchMatch({ id, name: PART[id].name, desc: PART[id].desc ?? '' }, q, PART[id].catName ?? ''));
    const seenRows = [...seen.entries()]
      .filter(([id]) => PART[id] && searchMatch({ id, name: PART[id].name, desc: PART[id].desc ?? '' }, q, PART[id].catName ?? ''))
      .sort((a, b) => a[1].d - b[1].d);
    return (
      <div className="space-y-3">
        <div>
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]"><Icon name="pin" size={12} /> Pinned blueprints</div>
          {pinned.length === 0 ? (
            <p className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">Pin blueprints you spot in town workshops to track them here. The Wishlist is a lens on the catalogue, not a separate list.</p>
          ) : (
            <div className="space-y-1.5">{pinned.map((id) => <PinCard key={id} game={game} id={id} onChange={controller.refresh} />)}</div>
          )}
        </div>
        <div>
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]"><Icon name="search" size={12} /> Seen in town workshops</div>
          {seenRows.length === 0 ? (
            <p className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">Nothing yet. Visit towns to browse their workshops.</p>
          ) : (
            <div className="space-y-1">{seenRows.map(([id, s]) => pinRow(id, s))}</div>
          )}
        </div>
        <div>
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]"><Icon name="journal" size={12} /> Rumours</div>
          {game.rumors.length === 0 ? (
            <p className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">Townsfolk gossip about far-off workshops. Discover new towns to hear more.</p>
          ) : (
            <div className="space-y-1">
              {game.rumors.map((r) => (
                <div key={r.id} className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] p-2 text-[length:var(--type-xs)] italic text-[color:var(--fg)]">
                  “{r.text}” <span className="not-italic text-[color:var(--fg-muted)]">· {r.where}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <Card className="p-3" data-catalogue>
      <div className="mb-1.5">
        <div className="mb-1.5 flex flex-nowrap items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Catalogue views">
          {SHELVES.map((s) => (
            <Button key={s.id} size="sm" variant={view === s.id ? 'secondary' : 'ghost'} active={view === s.id} aria-pressed={view === s.id} data-shelf={s.id}
              className="shrink-0 !px-1.5" onClick={() => setView(s.id)}>
              {s.label}
            </Button>
          ))}
        </div>
        <div className="mb-1.5 flex items-center gap-1.5">
          <Icon name="search" size={14} className="shrink-0 text-[color:var(--fg-muted)]" />
          <TextInput aria-label="Search parts" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search parts — hover a card for details" className="w-full text-[length:var(--type-xs)] font-normal" />
        </div>
        {view !== 'wishlist' && (
          <div className="relative">
            <div className="flex flex-nowrap gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {categoryChips.map((c) => (
                <Button key={c.id} size="sm" variant={cat === c.id ? 'secondary' : 'ghost'} active={cat === c.id} aria-pressed={cat === c.id} data-cat={c.id}
                  className="shrink-0" onClick={() => setCat(c.id)}>{c.label}</Button>
              ))}
            </div>
            {/* The row scrolls horizontally; the fade tells the eye there is more. */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-[var(--card)] to-transparent" />
          </div>
        )}
      </div>
      {view !== 'wishlist' && cat !== 'all' && cat !== 'structure' && cat !== 'decor' && (
        <p className="mb-2 mt-1.5 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">{CAT_INFO[cat as ModCat].blurb}</p>
      )}

      {siteFocus !== null && view !== 'wishlist' && (
        <div className="mb-2 rounded-[var(--radius-md)] border border-[color:color-mix(in_srgb,var(--cold)_55%,transparent)] bg-[color:color-mix(in_srgb,var(--cold)_10%,var(--card))] p-2 text-[length:var(--type-xs)] text-[color:var(--fg)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1"><Icon name="target" size={13} className="text-[color:var(--cold)]" /> Fitting at <b>{game.siteName(siteFocus)}</b> — parts that fit here are listed first.</span>
            <Button size="sm" variant="ghost" onClick={() => controller.selectSite(null)}>Clear fitting</Button>
          </div>
        </div>
      )}

      {view === 'wishlist' ? (
        wishlist()
      ) : (
        <>
          {view !== 'locker' && recentIds.length > 0 && (
            <div className="mb-2 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-2">
              <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]">Recently built / used</div>
              <div className="flex flex-wrap gap-1">
                {recentIds.map((id) => (
                  <button key={id} data-recent={id} type="button" title={MOD[id].name}
                    onClick={() => takePart(id)}
                    className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[color:var(--line)] bg-[var(--card)] px-1.5 py-0.5 text-[length:var(--type-xs)] text-[color:var(--fg)] hover:border-[color:var(--line-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]">
                    <PartIcon id={id} size={20} />
                    <span className="max-w-[110px] truncate">{MOD[id].name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {view === 'locker' && (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {shownLocker.length === 0 && (
                <p className="col-span-full mb-2 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">
                  {lockerIds.length === 0 ? 'Your locker is empty. Make a design here or buy a finished part in a town workshop; it waits here until you place it.' : 'No locker parts match these filters.'}
                </p>
              )}
              {shownLocker.map((id) => moduleCard(id))}
            </div>
          )}

          {view === 'buildable' && cat === 'structure' && (
            <div className="grid grid-cols-1 gap-1.5">
              {EDGE_ITEMS.filter((e) => searchMatch(e, q, 'Structure')).map((e) => edgeCard(e.id))}
            </div>
          )}
          {view === 'buildable' && cat === 'decor' && (
            <div className="grid grid-cols-2 gap-1.5">
              {DRESSING.filter((d) => searchMatch({ id: d.id, name: d.name, desc: 'decor prop' }, q, 'Decor')).map((d) => decorCard(d.id))}
            </div>
          )}
          {(view === 'buildable' || view === 'all') && cat !== 'structure' && cat !== 'decor' && (
            <>
              {view === 'buildable' && lockerIds.length > 0 && (
                <div className="mb-2 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] p-2">
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]">Owned · quick place</div>
                  <div className="flex gap-1 overflow-x-auto pb-1">
                    {lockerIds.filter((id) => catOk(id)).map((id) => (
                      <button key={id} type="button" onClick={() => takePart(id)} className="flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1 text-left hover:border-[color:var(--line-strong)]">
                        <PartIcon id={id} size={26} />
                        <div className="min-w-0">
                          <div className="max-w-[110px] truncate text-[10px] font-bold text-[color:var(--fg)]" title={MOD[id].name}>{MOD[id].name}</div>
                          <div className="text-[9px] text-[color:var(--fg-muted)]">×{game.locker[id]} · {game.lockerFrom[id] ?? 'crafted'}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {shownMods.length === 0 && <p className="col-span-full text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">{view === 'buildable' ? 'No known designs match these filters.' : 'No designs match these filters.'}</p>}
                {shownMods.map((id) => moduleCard(id, view === 'all'))}
              </div>
              {view === 'buildable' && (
                <div className="mt-3 flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-dashed border-[color:var(--line)] p-2.5 text-center text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
                  <Icon name="blueprint" size={14} /> {game.known.length} blueprints known. Each region's towns sell different ones, so travel to find more.
                </div>
              )}
            </>
          )}
          {view === 'all' && cat === 'structure' && (
            <div className="grid grid-cols-1 gap-1.5">
              {EDGE_ITEMS.filter((e) => searchMatch(e, q, 'Structure')).map((e) => edgeCard(e.id))}
            </div>
          )}
          {view === 'all' && cat === 'decor' && (
            <div className="grid grid-cols-2 gap-1.5">
              {DRESSING.filter((d) => searchMatch({ id: d.id, name: d.name, desc: 'decor prop' }, q, 'Decor')).map((d) => decorCard(d.id))}
            </div>
          )}
        </>
      )}
    </Card>
  );
}
