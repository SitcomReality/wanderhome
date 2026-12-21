// Command palette: open with K or Ctrl/Cmd+K. Search towns, parts & resources, then
// open the right panel or set a waypoint. Keyboard-first (arrows / Enter / Esc) and
// computed during render, so there is no per-frame work.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Game } from '../../game/engine';
import { PARTS, RES_INFO, RES_LIST, TERRAIN_INFO } from '../../content/index';
import { fmtNum } from '../../game/engine';
import type { ModalKind } from '../hud/HUD';
import { Modal, PartIcon } from '../common/ui';

type HitScope = 'town' | 'part' | 'resource' | 'panel';

export interface Hit {
  scope: HitScope;
  id: string;
  label: string;
  sub: string;
  hint?: string;
  /** World coords for a waypoint target (towns, blueprint sellers). */
  x?: number;
  y?: number;
  /** Part id to preselect in the Workshop Parts tab. */
  partId?: string;
  panel?: ModalKind;
  hideUi?: boolean;
  disabled?: boolean;
  /** Internal match score for sorting; higher is better. */
  s?: number | null;
}

/** 2 = starts with the query, 1 = contains it, null = no match; 0 with no query. */
function rank(text: string, q: string): number | null {
  if (!q) return 0;
  const t = text.toLowerCase();
  const i = t.indexOf(q);
  if (i < 0) return null;
  return i === 0 ? 2 : 1;
}

function bestRank(texts: string[], q: string): number | null {
  if (!q) return 0;
  let best: number | null = null;
  for (const t of texts) {
    const r = rank(t, q);
    if (r != null && (best === null || r > best)) best = r;
  }
  return best;
}

function townHit(key: string, kt: { name: string; biome: string; x: number; y: number; t: number }, game: Game): Hit {
  return {
    scope: 'town', id: key, label: kt.name,
    sub: `${TERRAIN_INFO[kt.biome]?.name ?? ''} · ${Math.round(game.townDist(kt))}t${game.docked?.key === key ? ' · docked' : ''}`,
    x: kt.x, y: kt.y,
  };
}

function buildSections(game: Game, q: string): { title: string; items: Hit[] }[] {
  const known = new Set(game.known);
  const hiddenTowns = new Set(game.townHidden);
  const counts: Record<string, number> = {};
  for (const cell of game.grid) if (cell) counts[cell] = (counts[cell] ?? 0) + 1;

  const panels: Hit[] = [
    { scope: 'panel', id: 'garage', label: 'Workshop', sub: 'Fit parts, build the caravan', hint: '(G)', panel: 'garage' },
    { scope: 'panel', id: 'trade', label: 'Town & Journal', sub: game.docked ? 'Open this town' : 'Travel journal', hint: '(B)', panel: 'trade' },
    { scope: 'panel', id: 'stores', label: 'Supplies', sub: 'Locks, collection limits & build project', hint: '(I)', panel: 'stores' },
    { scope: 'panel', id: 'memories', label: 'Memories', sub: 'Scrapbook, postcards & milestones', hint: '(J)', panel: 'memories' },
    { scope: 'panel', id: 'legacy', label: 'Family & Legacy', sub: 'Generations, perks & inheritance', hint: '(L)', panel: 'legacy' },
    { scope: 'panel', id: 'settings', label: 'Settings', sub: 'Sound, particles & save', panel: 'settings' },
    { scope: 'panel', id: 'hide-ui', label: 'Hide UI', sub: 'Canvas only', hint: '(H)', hideUi: true },
  ];

  const parts = PARTS.map((p) => {
    const owned = known.has(p.id) || game.ownedLocos.includes(p.id) || game.ownedFrames.includes(p.id);
    const seller = game.whereSold(p.id);
    const sub = owned
      ? `×${counts[p.id] ?? 0} installed · ${p.catName}`
      : p.kind === 'module' && seller
        ? `Blueprint · sold at ${seller.name}`
        : p.kind === 'module'
          ? 'Blueprint · not sold in shops'
          : 'Not owned';
    return {
      scope: 'part' as const, id: p.id, label: p.name, sub,
      partId: owned ? p.id : undefined,
      x: !owned && seller ? seller.x : undefined,
      y: !owned && seller ? seller.y : undefined,
      s: bestRank([p.name, p.desc, p.id], q),
    };
  });

  const resources = RES_LIST.filter((r) => game.seenRes.includes(r)).map((r) => ({
    scope: 'resource' as const, id: r, label: RES_INFO[r].name,
    sub: `${fmtNum(game.res[r] ?? 0)} on hand${game.keep[r] > 0 ? ' · locked' : ''}`,
    s: bestRank([RES_INFO[r].name, r], q),
  }));

  const towns = Object.entries(game.towns)
    .filter(([key]) => !hiddenTowns.has(key))
    .map(([key, kt]) => ({ ...townHit(key, kt, game), s: bestRank([kt.name, TERRAIN_INFO[kt.biome]?.name ?? ''], q) }));

  const filter = (hits: Hit[]) => hits
    .filter((h) => (h.s ?? -1) > 0)
    .sort((a, b) => (b.s ?? 0) - (a.s ?? 0) || a.label.localeCompare(b.label));

  if (!q) {
    const recent = Object.entries(game.towns)
      .filter(([key]) => !hiddenTowns.has(key))
      .sort((a, b) => b[1].t - a[1].t).slice(0, 6).map(([key, kt]) => townHit(key, kt, game));
    return [
      { title: 'Panels', items: panels },
      { title: 'Recent towns', items: recent },
    ];
  }

  const sections: { title: string; items: Hit[] }[] = [];
  const t = filter(towns).slice(0, 8);
  if (t.length) sections.push({ title: 'Towns', items: t });
  const p = filter(parts).slice(0, 10);
  if (p.length) sections.push({ title: 'Parts & blueprints', items: p });
  const r = filter(resources).slice(0, 8);
  if (r.length) sections.push({ title: 'Resources', items: r });
  const pan = panels.filter((h) => (bestRank([h.label, h.hint ?? ''], q) ?? -1) > 0);
  if (pan.length) sections.push({ title: 'Panels', items: pan });
  return sections;
}

const PANEL_EMOJI: Record<string, string> = { garage: '🔧', trade: '🏘️', stores: '🎯', memories: '📖', legacy: '🌳', settings: '⚙️', 'hide-ui': '🙈' };

export function CommandPalette({ game, openPanel, closePalette, selectPart, hideUi }: {
  game: Game;
  openPanel: (m: ModalKind) => void;
  closePalette: () => void;
  selectPart: (id: string) => void;
  hideUi: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const sections = useMemo(() => buildSections(game, query), [game, query]);
  const inputRef = useRef<HTMLInputElement>(null);
  const btnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const flat = useMemo(() => sections.flatMap((s) => s.items.map((it) => ({ s, it }))), [sections]);

  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { setSelected(0); }, [query]);
  useEffect(() => {
    const cur = flat[selected];
    if (cur) btnRefs.current.get(`${cur.it.scope}:${cur.it.id}`)?.focus();
  }, [selected, flat]);

  const activate = useCallback((hit: Hit) => {
    closePalette();
    if (hit.scope === 'town') {
      if (game.docked?.key === hit.id) openPanel('trade');
      else if (hit.x != null && hit.y != null) game.setWaypoint(hit.x, hit.y);
    } else if (hit.scope === 'part') {
      if (hit.partId) { selectPart(hit.partId); openPanel('garage'); }
      else if (hit.x != null && hit.y != null) game.setWaypoint(hit.x, hit.y); // blueprint: travel to the seller
      else openPanel('garage');
    } else if (hit.scope === 'resource') {
      openPanel('stores');
    } else if (hit.hideUi) {
      hideUi();
    } else if (hit.panel) {
      openPanel(hit.panel);
    }
  }, [closePalette, game, openPanel, selectPart, hideUi]);

  let pointer = 0;
  const rows = sections.flatMap((section) => {
    const first = pointer === 0;
    const header = (
      <h3 key={`h-${section.title}`} className={`text-[10px] uppercase tracking-wider text-stone-500 px-1 mb-1 ${first ? 'mt-0' : 'mt-4'}`}>
        {section.title}
      </h3>
    );
    const items = section.items.map((it) => {
      const active = pointer === selected;
      const lead = it.scope === 'town' ? <span className="shrink-0 text-stone-400" title="Town" aria-hidden="true">🏘️</span>
        : it.scope === 'part' ? <span className="inline-flex shrink-0" title={`Part: ${it.label}`}><PartIcon id={it.partId ?? it.id} size={22} /></span>
        : it.scope === 'resource' ? <span className="shrink-0" title={`Resource: ${RES_INFO[it.id].name}`} aria-hidden="true">{RES_INFO[it.id].icon}</span>
        : <span className="shrink-0 text-stone-400" title={`Panel: ${it.label}`} aria-hidden="true">{PANEL_EMOJI[it.id]}</span>;
      const el = (
        <button
          key={`r-${pointer}`}
          role="option"
          aria-selected={active}
          tabIndex={active ? 0 : -1}
          ref={(el) => { if (el) btnRefs.current.set(`${it.scope}:${it.id}`, el); }}
          onClick={() => activate(it)}
          onMouseEnter={() => setSelected(pointer)}
          className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-left text-sm transition ${active
            ? 'border-amber-400/60 bg-amber-400/10 shadow-sm'
            : 'border-transparent bg-white/5 text-stone-300 hover:bg-white/10 hover:border-white/20'}`}
        >
          {lead}
          <div className="min-w-0 flex-1">
            <span className={active ? 'text-stone-100 font-bold' : 'text-stone-200 font-bold'}>{it.label}</span>
            <div className={`text-[10px] ${active ? 'text-stone-300' : 'text-stone-500'}`}>{it.sub}</div>
            {it.hint && <span className="ml-auto text-[10px] text-stone-500">{it.hint}</span>}
          </div>
        </button>
      );
      pointer++;
      return el;
    });
    return [header, ...items];
  });

  return (
    <Modal title="Command palette" onClose={closePalette}>
      <p className="mx-4 mb-2 text-[10px] text-stone-500">
        <span className="text-amber-200 font-bold">K</span> <span className="text-stone-400 font-normal">/</span> <span className="text-amber-200 font-bold">Ctrl+K</span> to reopen &nbsp;·&nbsp; Esc to close &nbsp;·&nbsp; ↑↓ navigate &nbsp;·&nbsp; Enter to open
      </p>
      <div className="mx-4 mb-3">
        <input
          ref={inputRef}
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search towns, parts, resources…"
          aria-label="Search towns, parts and resources"
          className="w-full bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400"
          onKeyDown={(e) => {
            if (!flat.length) return;
            if (e.key === 'ArrowDown') { e.preventDefault(); setSelected((s) => (s + 1) % flat.length); return; }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSelected((s) => (s - 1 + flat.length) % flat.length); return; }
            if (e.key === 'Enter') {
              const cur = flat[selected];
              if (cur && !cur.it.disabled) { e.preventDefault(); activate(cur.it); }
              return;
            }
          }}
        />
      </div>
      <div className="mx-4 mb-2" role="group" aria-label="Palette results">
        {rows.length === 0 ? (
          <div className="rounded-lg border border-transparent px-3 py-2 text-stone-500 text-[11px]">No towns, parts or resources match</div>
        ) : rows}
      </div>
    </Modal>
  );
}
