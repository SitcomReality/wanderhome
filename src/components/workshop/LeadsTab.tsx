// Workshop side panel: wishlist, blueprints seen in towns, and rumours.
import { useMemo } from 'react';
import { PART } from '../../content/index';
import type { Game } from '../../game/engine';
import { TILE } from '../../game/world/world';
import { PartIcon } from '../common/ui';
import { Button } from '../common/ui-kit';
import { Icon } from '../common/icons';
import { PinCard } from './PinCard';

const SECTION = 'mb-1 flex items-center gap-1.5 text-[length:var(--type-xs)] font-bold uppercase tracking-[0.14em] text-[color:var(--fg-muted)]';

export function LeadsTab({ game, refresh, onClose }: { game: Game; refresh: () => void; onClose: () => void }) {
  const knownSet = new Set(game.known);
  // Recompute only when the set of known blueprints or discovered towns changes; the
  // distances go stale while driving, which is fine for an advisory "t away" hint.
  const seen = useMemo(() => {
    const out = new Map<string, { town: string; x: number; y: number; d: number }>();
    for (const k in game.towns) {
      const kt = game.towns[k];
      const d = Math.hypot(kt.x - game.v.x, kt.y - game.v.y) / TILE;
      for (const id of kt.stock) if (!knownSet.has(id)) { const s = out.get(id); if (!s || d < s.d) out.set(id, { town: kt.name, x: kt.x, y: kt.y, d }); }
    }
    return out;
  }, [game.known.join(','), Object.keys(game.towns).join(',')]);
  return (
    <>
      <h3 className={SECTION}><Icon name="pin" size={13} /> Wishlist</h3>
      {game.pins.length === 0 && <p className="mb-3 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">Pin blueprints you spot in town workshops to track them here, and to save up the resources to build them.</p>}
      <div className="mb-3 space-y-1.5">
        {game.pins.map((id) => <PinCard key={id} game={game} id={id} onChange={refresh} />)}
      </div>
      <h3 className={SECTION}><Icon name="search" size={13} /> Seen in town workshops</h3>
      {seen.size === 0 ? <p className="mb-3 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">Nothing yet. Visit towns to browse their workshops.</p> : (
        <div className="mb-3 space-y-1">
          {[...seen.entries()].sort((a, b) => a[1].d - b[1].d).map(([id, s]) => (
            <div key={id} className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] p-1.5">
              <PartIcon id={id} size={30} />
              <div className="min-w-0 flex-1 text-[length:var(--type-xs)]">
                <b className="text-[color:var(--fg)]">{PART[id].name}</b> <span className="text-[color:var(--fg-muted)]">{PART[id].catName}</span>
                <div className="text-[color:var(--fg-muted)]">{s.town} · {Math.round(s.d)}t away</div>
              </div>
              <Button size="sm" variant={game.pins.includes(id) ? 'secondary' : 'ghost'} active={game.pins.includes(id)} aria-label={`Pin ${PART[id].name}`} title="Pin to the wishlist" onClick={() => { game.togglePin(id); refresh(); }}>
                <Icon name="pin" size={14} />
              </Button>
              <Button size="sm" variant="ghost" onClick={() => { game.setWaypoint(s.x, s.y); onClose(); }}>Go</Button>
            </div>
          ))}
        </div>
      )}
      <h3 className={SECTION}><Icon name="journal" size={13} /> Rumors</h3>
      {game.rumors.length === 0 ? <p className="text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">Townsfolk gossip about far-off workshops. Discover new towns to hear more.</p> : (
        <div className="space-y-1">
          {game.rumors.map((r) => (
            <div key={r.id} className="rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] p-2 text-[length:var(--type-xs)] italic text-[color:var(--fg)]">
              “{r.text}” <span className="not-italic text-[color:var(--fg-muted)]">· {r.where}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
