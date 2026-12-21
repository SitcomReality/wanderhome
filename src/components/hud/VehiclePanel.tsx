// Bottom-left HUD card: biome, clock, hull, status, buffs, crew and autopilot controls.
// M1: warm ink surfaces, token type, drawn icons. The layout and behavior are unchanged.
import { useState } from 'react';
import type { Game, DriveMode } from '../../game/engine';
import { BuffDef, RES_INFO, TERRAIN_INFO, describeBuff, locoSpeed } from '../../content/index';
import { fmtNum } from '../../game/engine';
import { TILE } from '../../game/world/world';
import { holdView, type HoldBlock, type HoldView } from '../../game/sim/vehicle/plan';
import { wakeTrade } from '../../game/sim/vehicle/navigation';
import { Button, Card, ProgressBar, Switch } from '../common/ui-kit';
import { Icon, type IconName } from '../common/icons';

function parkClock(game: Game) {
  const s = Math.max(0, Math.ceil(game.parkUntil - game.time));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * One-line description of what the house is up to right now (plain words; the icon carries
 * the state). Normal states keep their own wording (Parked, Trade run, Docked, Manual, …);
 * only the plain forage/wander autopilot substitutes the blocked-hold line, because a full
 * hold that cannot be sold is not "Foraging" any more.
 */
export function driveStatus(game: Game, view: HoldView = holdView(game)) {
  const v = game.v;
  const { info: hold, block } = view;
  let status = '';
  let blockedStatus = false;
  if (v.disabledT > 0) status = `Repairing… ${Math.ceil(v.disabledT)}s`;
  else if (game.parked) {
    status = `Parked${game.docked ? ` in ${game.docked.name}` : ''} · ${parkClock(game)} left`;
    if (game.inTownSafeZone()) status += ' · town watch';
    if (!game.av.inside) status += ' · on foot';
  } else if (!game.av.inside) status = game.av.returning ? 'Wanderer heading home…' : 'On foot. The house is waiting';
  else if (game.manual) status = 'Manual driving';
  else if (game.waypoint) status = `To waypoint (${Math.round(Math.hypot(game.waypoint.x - v.x, game.waypoint.y - v.y) / TILE)}t)${game.nav.follow ? ' · finding a way around…' : ''}`;
  else if (game.tradeRun) status = `Trade run → ${game.tradeRun.name}${game.nav.follow ? ' · detouring…' : ''}`;
  else if (game.docked) status = `Passing through ${game.docked.name}${game.inTownSafeZone() ? ' · town watch' : ''}`;
  else {
    const label = { forage: 'Foraging', wander: 'Wandering', heading: 'Holding heading' }[game.mode];
    if (block && game.mode !== 'heading') {
      // Full: the blocked line replaces "Foraging · FULL" and says why. Nearly full: keep
      // the activity up front so the player knows the house is still gathering the last slots.
      if (block.full) { status = block.status; blockedStatus = true; }
      else status = `${label} · cargo ${block.pct}% — ${block.phrase}`;
    } else status = label;
  }
  if (hold.full && !blockedStatus) status += ' · FULL';
  return status;
}

function statusIcon(game: Game, block: HoldBlock | null): IconName {
  const v = game.v;
  if (v.disabledT > 0) return 'repair';
  if (game.parked) return 'pause';
  if (!game.av.inside) return 'wander';
  if (game.manual) return 'drive';
  if (game.waypoint || game.mode === 'heading') return 'compass';
  if (game.tradeRun || game.docked) return 'town';
  if (block) return 'cargo';
  if (game.mode === 'forage') return 'forage';
  return 'wander';
}

export function VehiclePanel({ game }: { game: Game }) {
  const [, force] = useState(0);
  const terr = game.world.terrainAt(game.v.x, game.v.y);
  const day = game.daylight();
  const v = game.v;
  const hasSail = game.hasModule('sail');
  const dry = [...new Set(game.weapons.filter((w) => w.dry).map((w) => (w.def.weapon!.ammo ? RES_INFO[w.def.weapon!.ammo.res].name : '')))].filter(Boolean);
  const starved = [...new Set(game.starved)];
  const terrSpeed = locoSpeed(game.loco, terr);
  const terrTip = `Terrain: ${TERRAIN_INFO[terr].name} — travel speed ${terrSpeed ? `×${terrSpeed}` : 'impassable'}`;
  const fuelTip = `Out of fuel: ${starved.join(', ')} — these parts will not run until their fuel is in the hold.`;
  const ammoTip = `Out of ammo: ${dry.join(', ')} — weapons will not fire until their ammo is in the hold.`;
  const hold = holdView(game);
  const block = hold.block;
  const status = driveStatus(game, hold);
  const setMode = (m: DriveMode, ang?: number) => {
    game.mode = m; game.manual = false; game.waypoint = null;
    game.parked = false; game.parkUntil = 0;
    if (ang !== undefined) game.headingAngle = ang;
    game.lastInput = game.time;
  };
  const modeBtn = (active: boolean) => (active ? 'secondary' : 'ghost') as 'secondary' | 'ghost';
  return (
    <Card className="pointer-events-auto absolute bottom-2 left-2 w-[min(360px,calc(100%-16px))] p-2.5 shadow-[var(--shadow-2)] backdrop-blur sm:bottom-3 sm:left-3" data-hud="vehicle">
      <div className="flex items-center justify-between gap-2 text-[length:var(--type-xs)]">
        <span className="inline-flex items-center gap-1 font-black text-[color:var(--fg)]">
          <Icon name="compass" size={13} className="text-[color:var(--accent)]" title={terrTip} />
          {TERRAIN_INFO[terr].name}{' '}
          <span className="font-normal text-[color:var(--fg-muted)]">{terrSpeed ? `×${terrSpeed}` : '✕'}</span>
        </span>
        <span className="inline-flex items-center gap-1 tabular-nums text-[color:var(--fg-muted)]">
          <Icon name={day > 0.5 ? 'sun' : day > 0.15 ? 'sun' : 'moon'} size={12} title={`Daylight: ${Math.round(day * 100)}%`} />
          {game.clockString()}
          {hasSail && <><Icon name="wind" size={12} title={`Wind: ${Math.round(game.wind() * 100)}% — sails scale with it`} /> {Math.round(game.wind() * 100)}%</>}
          {' · '}{fmtNum(Math.floor(game.distTiles()))}t from home
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-2 text-[length:var(--type-xs)]">
        <span className="inline-flex w-[42px] shrink-0 items-center gap-1 text-[color:var(--fg-muted)]"><Icon name="hull" size={12} title={`Hull: ${Math.ceil(v.hp)} / ${game.maxHp}`} /> Hull</span>
        <ProgressBar value={v.hp} max={game.maxHp} tone={v.hp < game.maxHp * 0.3 ? 'bad' : 'good'} className="min-w-8 flex-1" />
        <span className="w-14 shrink-0 text-right tabular-nums text-[color:var(--fg)]">{Math.ceil(v.hp)}/{game.maxHp}</span>
      </div>
      {!game.av.inside && (
        <div className="mt-1 flex items-center gap-2 text-[length:var(--type-xs)]">
          <span className="w-[42px] shrink-0 text-[color:var(--fg-muted)]">You</span>
          <ProgressBar value={game.av.hp} max={game.av.maxHp} tone="hot" className="min-w-8 flex-1" />
          <span className="w-14 shrink-0 text-right tabular-nums text-[color:var(--fg)]">{Math.ceil(game.av.hp)}/{game.av.maxHp}</span>
        </div>
      )}
      <div className="mt-1 flex items-center justify-between gap-2 text-[length:var(--type-xs)] tabular-nums text-[color:var(--fg-muted)]">
        <span className="inline-flex items-center gap-1"><Icon name="speed" size={12} title={`Speed: ${(game.speedNow / TILE).toFixed(2)} tiles/s`} /> {(game.speedNow / TILE).toFixed(2)} t/s</span>
        <span className="inline-flex items-center gap-1"><Icon name="power" size={12} title={`Power: ${game.power.toFixed(0)} supplied`} /> {game.power.toFixed(0)} <span className="opacity-60">/</span> <Icon name="weight" size={12} title={`Weight: ${game.weight.toFixed(0)}`} /> {game.weight.toFixed(0)}</span>
        <span className="inline-flex items-center gap-1"><Icon name="comfort" size={12} title={`Comfort: ${game.comfort}`} /> {game.comfort}</span>
      </div>
      {game.starved.length > 0 && (
        <div title={fuelTip} className="mt-1 inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[color:color-mix(in_srgb,var(--bad)_45%,transparent)] bg-[color:color-mix(in_srgb,var(--bad)_14%,transparent)] px-1.5 py-0.5 text-[length:var(--type-xs)] text-[color:var(--bad)]">
          <Icon name="fuel" size={12} title={fuelTip} /> Out of fuel: {starved.join(', ')}
        </div>
      )}
      {dry.length > 0 && (
        <div title={ammoTip} className="mt-1 inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[color:color-mix(in_srgb,var(--accent)_45%,transparent)] bg-[color:color-mix(in_srgb,var(--accent)_12%,transparent)] px-1.5 py-0.5 text-[length:var(--type-xs)] text-[color:var(--warn)]">
          <Icon name="firepower" size={12} title={ammoTip} /> Out of ammo: {dry.join(', ')}
        </div>
      )}
      <div data-hud="status" title={block?.hint ?? status} className="mt-1.5 flex items-start gap-1.5 rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--bg-2)] px-2 py-1 text-[length:var(--type-xs)] font-bold leading-snug text-[color:var(--fg)]">
        <Icon name={statusIcon(game, block)} size={13} className="mt-[1px] shrink-0 text-[color:var(--accent)]" title={block?.hint ?? status} />
        <span className="min-w-0 break-words">{status}</span>
      </div>
      {block?.hint && (
        <div data-hud="cargo-notice" title={block.hint} className="mt-1 flex items-start gap-1 rounded-[var(--radius-sm)] border border-[color:color-mix(in_srgb,var(--warn)_45%,transparent)] bg-[color:color-mix(in_srgb,var(--warn)_12%,transparent)] px-1.5 py-0.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--warn)]">
          <Icon name="cargo" size={12} className="mt-[1px] shrink-0" title={block.hint} />
          <span>{block.hint}</span>
        </div>
      )}
      {game.crew && (
        <div className="mt-1 inline-flex items-center gap-1 truncate text-[length:var(--type-xs)] text-[color:var(--cold)]">
          <Icon name="board" size={12} title={`Passenger: ${game.crew.name} the ${game.crew.role} is riding along`} /> {game.crew.name} the {game.crew.role} is riding along ({Math.ceil((game.crew.until - game.time) / 60)}m)
        </div>
      )}
      {game.buffs.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {game.buffs.map((b) => (
            <span key={b.id} title={describeBuff(b as unknown as BuffDef)} className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:color-mix(in_srgb,var(--cold)_45%,transparent)] bg-[color:color-mix(in_srgb,var(--cold)_12%,transparent)] px-1.5 py-0.5 text-[length:var(--type-xs)] font-bold text-[color:var(--cold)]">
              {b.icon} {b.name} <span className="font-normal opacity-75">{Math.ceil((b.until - game.time) / 60)}m</span>
            </span>
          ))}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <Button size="sm" variant={modeBtn(!game.manual && game.mode === 'forage')} active={!game.manual && game.mode === 'forage'} data-hud="forage" onClick={() => setMode('forage')} title="Forage: harvest nodes and gather resources">
          <Icon name="forage" size={14} /> Forage
        </Button>
        <Button size="sm" variant={modeBtn(!game.manual && game.mode === 'wander')} active={!game.manual && game.mode === 'wander'} data-hud="wander" onClick={() => setMode('wander')} title="Wander: no harvesting — just drive around">
          <Icon name="wander" size={14} /> Wander
        </Button>
        <span className="ml-1 inline-flex gap-0.5" title="Hold a compass heading, great for long trips">
          {(['N', 'E', 'S', 'W'] as const).map((d, i) => {
            const ang = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][i];
            const active = !game.manual && game.mode === 'heading' && Math.abs(game.headingAngle - ang) < 0.01;
            return <Button key={d} size="sm" variant={modeBtn(active)} active={active} onClick={() => setMode('heading', ang)} title={`Hold a heading ${d}`} className="!px-2">{d}</Button>;
          })}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        <Switch
          checked={game.settings.autoSell}
          data-hud="auto-sell"
          onChange={(next) => { game.settings.autoSell = next; if (next) wakeTrade(game); force((n) => n + 1); }}
          title="Sell unlocked goods automatically when in a town"
          label={<span className="inline-flex items-center gap-1"><Icon name="coin" size={12} /> Auto-sell</span>}
        />
        <Switch
          checked={game.settings.returnWhenFull}
          data-hud="trade-runs"
          onChange={(next) => { game.settings.returnWhenFull = next; if (next) wakeTrade(game); force((n) => n + 1); }}
          title="Drive to a town when cargo is ~90% full and something can be auto-sold"
          label={<span className="inline-flex items-center gap-1"><Icon name="shop" size={12} /> Trade runs</span>}
        />
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1">
        <Button size="sm" variant={modeBtn(game.manual)} active={game.manual} data-hud="drive" onClick={() => game.toggleManual()} title="Drive manually (T)">
          <Icon name="drive" size={14} /> Drive <span className="opacity-50">T</span>
        </Button>
        <Button size="sm" variant={modeBtn(game.parked)} active={game.parked} data-hud="park" onClick={() => game.togglePark()} title={game.parked ? 'Resume the autopilot (P)' : 'Park for a while (P)'}>
          <Icon name={game.parked ? 'play' : 'pause'} size={14} /> {game.parked ? 'Resume' : 'Park'} <span className="opacity-50">P</span>
        </Button>
        <Button size="sm" variant="ghost" data-hud="step" onClick={() => game.keyDown('e')} title={game.av.inside ? 'Step out of the house (E)' : 'Board the house (E)'}>
          <Icon name="board" size={14} /> {game.av.inside ? 'Step out' : 'Board'} <span className="opacity-50">E</span>
        </Button>
        <Button size="sm" variant="ghost" data-hud="action" onClick={() => game.action()} title={game.av.inside ? 'Honk the horn (Space)' : 'Swing at what is in front of you (Space)'}>
          <Icon name={game.av.inside ? 'horn' : 'strike'} size={14} /> {game.av.inside ? 'Honk' : 'Swing'} <span className="opacity-50">Space</span>
        </Button>
      </div>
    </Card>
  );
}
