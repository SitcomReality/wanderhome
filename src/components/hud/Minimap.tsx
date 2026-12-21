// Minimap: charted terrain and the places the player already knows, plus the waypoint/trade-run
// and the house. Unexplored country is deep ink: no terrain and no unknown markers until the
// house travels there. Known places are shown even over fog — visited or journal-known towns
// (including map reveals), every visited sight, and home — so the map never hides a place the
// player has already found. Clicking or right-clicking anywhere, charted or not, sets a
// waypoint: the map stays a long-distance destination tool even over fog.
import { useEffect, useRef } from 'react';
import type { Game } from '../../game/engine';
import { LANDMARK } from '../../content/index';
import { TILE } from '../../game/world/world';
import { Card } from '../common/ui-kit';

const MM = 150, TPP = 4;

export function Minimap({ game, tick }: { game: Game; tick: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    game.updateMinimap(MM, TPP);
    const cv = ref.current;
    if (!cv || !game.minimapCanvas) return;
    const ctx = cv.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, MM, MM);
    ctx.drawImage(game.minimapCanvas, 0, 0);
    const c = game.mmCenterWorld;
    const toM = (x: number, y: number) => [(x - c.x) / (TILE * TPP) + MM / 2, (y - c.y) / (TILE * TPP) + MM / 2];
    for (const t of game.world.townsNear(c.x, c.y, MM * TILE * TPP * 0.75)) {
      // Known places (visited or in the journal, e.g. from a map reveal) stay on the map
      // even over fog; an unknown town only appears once its own tile has been charted.
      if (!game.towns[t.key] && !game.isExplored(t.x, t.y)) continue;
      const [x, y] = toM(t.x, t.y);
      const kt = game.towns[t.key];
      const hasPin = kt?.stock.some((id) => game.pins.includes(id) && !game.known.includes(id));
      const size = t.tier === 'city' ? 3.4 : t.tier === 'town' ? 2.7 : t.tier === 'village' ? 2.1 : 1.6;
      ctx.fillStyle = '#000'; ctx.fillRect(x - size - 1, y - size - 1, size * 2 + 2, size * 2 + 2);
      ctx.fillStyle = hasPin ? '#7fd1e8' : kt ? '#ffd166' : '#b8b8b8'; ctx.fillRect(x - size, y - size, size * 2, size * 2);
      if (t.tier === 'city') { ctx.fillStyle = '#ffd166'; ctx.fillRect(x - 0.6, y - 3.4, 1.2, 1.2); }
    }
    const span = (MM / 2) * TILE * TPP;
    for (const k in game.visited) {
      const v = game.visited[k];
      if (Math.abs(v.x - c.x) > span || Math.abs(v.y - c.y) > span) continue;
      // A visited sight is remembered regardless of fog.
      const [x, y] = toM(v.x, v.y);
      ctx.fillStyle = LANDMARK[v.id]?.repeat ? '#c8a0ff' : '#ffffff';
      ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    // The destination marker is always drawn — even over uncharted ink — so clicking into
    // the unseen still gives feedback.
    const wp = game.waypoint ?? game.tradeRun;
    if (wp) { const [x, y] = toM(wp.x, wp.y); ctx.strokeStyle = '#7fd1e8'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.stroke(); }
    // Home is always known to the player.
    const [hx, hy] = toM(game.homeX, game.homeY);
    ctx.fillStyle = '#ff6b9a'; ctx.fillRect(hx - 1, hy - 1, 2, 2);
    const [vx, vy] = toM(game.v.x, game.v.y);
    ctx.save(); ctx.translate(vx, vy); ctx.rotate(game.v.angle);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-3, -3.5); ctx.lineTo(-3, 3.5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }, [tick, game]);
  // Left-click and right-click share one handler: both map the same pixel to the same world
  // point and call setWaypoint (the minimap's click-to-world mapping is unchanged).
  const setWaypointAt = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * MM, my = ((e.clientY - r.top) / r.height) * MM;
    const c = game.mmCenterWorld;
    game.setWaypoint(c.x + (mx - MM / 2) * TILE * TPP, c.y + (my - MM / 2) * TILE * TPP);
    game.lastInput = game.time;
  };
  // Right-click on the map must not open the browser menu; it sets the destination exactly
  // like a left-click. (The world canvas keeps its own right-click handler in App.tsx.)
  const onContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => { e.preventDefault(); setWaypointAt(e); };
  return (
    <Card
      className="pointer-events-auto p-1.5 shadow-[var(--shadow-2)] backdrop-blur"
      data-hud="minimap"
      title="Minimap — click or right-click to set a waypoint (dark = uncharted)"
      // The legend stays just the marker key; the click/right-click hint and the meaning of
      // the dark ink live in the canvas/Card tooltips and the HUD help line. Right-clicking
      // the legend/padding should not open the browser menu either; only the map itself
      // turns a click into a destination.
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas ref={ref} width={MM} height={MM} onClick={setWaypointAt} onContextMenu={onContextMenu} className="block h-[140px] w-[140px] cursor-crosshair rounded-[var(--radius-md)] sm:h-[170px] sm:w-[170px]" style={{ imageRendering: 'pixelated' }} title="Click or right-click to set a waypoint (dark = uncharted)" />
      <div className="mt-1 flex w-[140px] items-center gap-1.5 px-1 text-[length:var(--type-xs)] text-[color:var(--fg-muted)] sm:w-[170px]">
        <span className="inline-flex items-center gap-0.5" title="Town: a settlement you know — grey ones are charted but not in your journal"><span className="text-[color:var(--accent)]">■</span> town</span>
        <span className="inline-flex items-center gap-0.5" title="Wish: a town that stocks a wishlisted blueprint"><span className="text-[color:var(--cold)]">■</span> wish</span>
        <span className="inline-flex items-center gap-0.5" title="Sight: a landmark you have visited — purple ones can be found again"><span style={{ color: '#c8a0ff' }}>●</span> sight</span>
      </div>
    </Card>
  );
}
