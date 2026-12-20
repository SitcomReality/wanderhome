// The in-game HUD: wallet & cargo, log, minimap and menu buttons, vehicle panel and help.
// M1 visual language: warm dark ink panels, one amber accent, token type/spacing and the
// drawn icon family. Layout, help copy and event log stay as they are until M7.
import { useState } from 'react';
import type { Game } from '../../game/engine';
import { RES_INFO, RES_LIST, TIER_COLOR } from '../../content/index';
import { fmtNum } from '../../game/engine';
import { coffeeReady, drinkCoffee, retireProgress } from '../../game/family/index';
import { meta } from '../../game/family/meta';
import { goalCoins, goalEntries, goalLabel, goalReady } from '../../game/sim/vehicle/plan';
import { Button, Card, IconButton, KeyCap, ProgressBar } from '../common/ui-kit';
import { Icon } from '../common/icons';
import { CoinIcon, ResourceIcon } from '../common/resourceIcons';
import { PinCard } from '../workshop/PinCard';
import { Minimap } from './Minimap';
import { VehiclePanel } from './VehiclePanel';

export type ModalKind = 'garage' | 'trade' | 'settings' | 'stores' | 'memories' | 'legacy';

export function HUD({ game, tick, open, onHide }: { game: Game; tick: number; open: (m: ModalKind) => void; onHide: () => void }) {
  const [help, setHelp] = useState(true);
  const [, force] = useState(0);
  const used = game.cargoUsed();
  const cpm = (game.rates.coins ?? 0) * 60;

  const logs = game.log.filter((l) => game.time - l.t < 14).slice(-6);
  const resShown = RES_LIST.filter((r) => game.res[r] >= 1 || (game.keep[r] > 0 && game.seenRes.includes(r) && game.res[r] > 0));

  return (
    <div
      className="surface-ink pointer-events-none absolute inset-0 select-none text-[color:var(--fg)]"
      data-surface="ink"
      style={{ background: 'transparent' }}
    >
      {/* top-left */}
      <div className="absolute left-2 top-2 flex max-w-[calc(100%-210px)] flex-col gap-1.5 sm:left-3 sm:top-3">
        <Card className="pointer-events-auto flex w-fit items-end gap-3 px-3 py-2 backdrop-blur" data-hud="wallet">
          <div>
            <div className="coin-pop flex items-center gap-1.5 text-[length:var(--type-xl)] font-black leading-none tracking-tight text-[color:var(--accent)] drop-shadow" key={Math.floor(game.coins)}>
              <CoinIcon size={22} />
              <span className="tabular-nums">{fmtNum(Math.floor(game.coins))}</span>
            </div>
            <div className="mt-1 text-[length:var(--type-xs)] tabular-nums text-[color:var(--fg-muted)]">net worth {fmtNum(game.netWorth())} · {cpm >= 0.1 ? `~${fmtNum(Math.round(cpm * 10) / 10)}/min` : 'warming up'}</div>
            <div className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">Generation {meta.generation} · the {meta.family}s{meta.cat ? ` · 🐈 ${meta.cat.name}` : ''}</div>
          </div>
        </Card>
        <button
          onClick={() => open('stores')}
          title="Supplies: locks, collection limits & build plans (I)"
          data-hud="cargo"
          className="pointer-events-auto max-w-md rounded-[var(--radius-lg)] border border-[color:var(--line)] bg-[var(--card)] px-2.5 py-1.5 text-left shadow-[var(--shadow-1)] backdrop-blur transition-colors hover:border-[color:var(--line-strong)]"
        >
          <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[length:var(--type-sm)]">
            {resShown.length === 0 && <span className="text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">Empty cargo</span>}
            {resShown.map((r) => (
              <span key={r} title={`${RES_INFO[r].name}${game.keep[r] ? ` · locked ${game.keep[r]}` : ''}`} className="inline-flex items-center gap-1 tabular-nums">
                <ResourceIcon id={r} size={14} />
                <b style={{ color: RES_INFO[r].tier === 'common' ? undefined : TIER_COLOR[RES_INFO[r].tier] }}>{fmtNum(Math.floor(game.res[r]))}</b>
                {game.keep[r] > 0 && (
                  <span className={`inline-flex ${game.res[r] >= game.keep[r] ? 'text-[color:var(--accent)]' : 'text-[color:var(--fg-muted)]'}`}>
                    <Icon name="lock" size={11} />
                  </span>
                )}
              </span>
            ))}
          </div>
          <div className="mt-1 flex items-center gap-2 text-[length:var(--type-xs)] text-[color:var(--fg-muted)]">
            <Icon name="cargo" size={14} />
            <ProgressBar value={used} max={game.cargoCap} tone={used >= game.cargoCap ? 'bad' : used > game.cargoCap * 0.8 ? 'hot' : 'cold'} className="min-w-8 flex-1" />
            <span className="whitespace-nowrap tabular-nums text-[color:var(--fg)]">{Math.floor(used)}/{game.cargoCap}</span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap text-[color:var(--fg-muted)]"><Icon name="target" size={12} /> plan &amp; locks</span>
          </div>
        </button>
        {game.moveOffer && (
          <button
            onClick={() => open('trade')}
            title="A resident is waiting for a lift; open the town panel"
            data-hud="move-offer"
            className="pointer-events-auto w-fit max-w-md rounded-[var(--radius-md)] border border-[color:color-mix(in_srgb,var(--accent)_45%,transparent)] bg-[color:color-mix(in_srgb,var(--accent)_12%,var(--card))] px-2 py-1 text-left text-[length:var(--type-xs)] text-[color:var(--fg)] backdrop-blur transition-colors hover:border-[color:var(--accent)]"
          >
            <span className="font-black text-[color:var(--accent)]"><Icon name="wander" size={13} className="inline" /> {game.moveOffer.def.name}</span>
            <span className="text-[color:var(--fg-muted)]"> wants a lift to {game.moveOffer.toName}</span>
          </button>
        )}
        {game.movers.length > 0 && (
          <button
            onClick={() => open('trade')}
            title="Passengers riding with the house"
            data-hud="riders"
            className="pointer-events-auto w-fit max-w-md rounded-[var(--radius-md)] border border-[color:color-mix(in_srgb,var(--cold)_45%,transparent)] bg-[color:color-mix(in_srgb,var(--cold)_12%,var(--card))] px-2 py-1 text-left text-[length:var(--type-xs)] text-[color:var(--fg)] backdrop-blur transition-colors hover:border-[color:var(--cold)]"
          >
            <span className="font-black text-[color:var(--cold)]"><Icon name="board" size={13} className="inline" /> {game.movers.map((m) => m.def.name).join(', ')}</span>
            <span className="text-[color:var(--fg-muted)]"> riding to {game.movers.map((m) => m.toName).join(', ')}</span>
          </button>
        )}
        {game.goal && (
          <button
            onClick={() => open('stores')}
            title="Open Supplies & Plans (I)"
            data-hud="goal"
            className={`pointer-events-auto w-fit max-w-md rounded-[var(--radius-md)] border px-2 py-1.5 text-left backdrop-blur transition-colors ${
              goalReady(game)
                ? 'border-[color:color-mix(in_srgb,var(--good)_55%,transparent)] bg-[color:color-mix(in_srgb,var(--good)_14%,var(--card))]'
                : 'border-[color:color-mix(in_srgb,var(--accent)_40%,transparent)] bg-[color:color-mix(in_srgb,var(--accent)_9%,var(--card))]'
            }`}
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[length:var(--type-xs)]">
              <span className="inline-flex items-center gap-1 font-black text-[color:var(--accent)]"><Icon name="target" size={13} /> {goalLabel(game)}</span>
              <span className={goalReady(game) ? 'font-bold text-[color:var(--good)]' : 'text-[color:var(--fg-muted)]'}>{goalReady(game) ? 'Ready to build!' : 'Gathering…'}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[length:var(--type-xs)] tabular-nums">
              {goalEntries(game).map(({ r, need, have }) => (
                <span key={r} className={`inline-flex items-center gap-1 ${have >= need ? 'text-[color:var(--good)]' : 'text-[color:var(--fg)]'}`}>
                  <ResourceIcon id={r} size={12} /> {fmtNum(Math.min(have, need))}/{fmtNum(need)}
                </span>
              ))}
              {goalCoins(game) > 0 && (
                <span className={`inline-flex items-center gap-1 ${game.coins >= goalCoins(game) ? 'text-[color:var(--good)]' : 'text-[color:var(--fg)]'}`}>
                  <CoinIcon size={12} /> {fmtNum(Math.floor(game.coins))}/{fmtNum(goalCoins(game))}
                </span>
              )}
            </div>
          </button>
        )}
        {game.pins.length > 0 && (
          <div className="pointer-events-auto flex max-w-xs flex-col gap-1">
            {game.pins.slice(0, 2).map((id) => <PinCard key={id} game={game} id={id} small onChange={() => force((n) => n + 1)} />)}
            {game.pins.length > 2 && (
              <button onClick={() => open('garage')} className="inline-flex w-fit items-center gap-1 text-[length:var(--type-xs)] text-[color:var(--cold)] hover:underline">
                +{game.pins.length - 2} more in Workshop → Leads <Icon name="chevron-right" size={12} />
              </button>
            )}
          </div>
        )}
        <div className="mt-1 flex flex-col gap-1">
          {logs.map((l) => (
            <div key={l.id} className="w-fit max-w-sm rounded-[var(--radius-md)] border border-[color:var(--line)] bg-[var(--card)] px-2 py-1 text-[length:var(--type-xs)] shadow-[var(--shadow-1)] backdrop-blur" style={{ color: l.color, opacity: Math.min(1, (14 - (game.time - l.t)) / 3) }}>{l.msg}</div>
          ))}
        </div>
      </div>

      {/* top-right */}
      <div className="absolute right-2 top-2 flex flex-col items-end gap-2 sm:right-3 sm:top-3">
        <Minimap game={game} tick={tick} />
        <div className="pointer-events-auto flex gap-1.5">
          <Button variant="primary" data-hud="workshop" onClick={() => open('garage')} title="Open the Workshop (G)">
            <Icon name="workshop" size={18} /> Workshop <KeyCap className="ml-0.5 opacity-60">G</KeyCap>
          </Button>
          <Button
            variant="secondary"
            data-hud="town"
            onClick={() => open('trade')}
            title={game.docked ? 'Open the town panel (B)' : 'Open the travel journal (B)'}
            className={game.docked ? '!border-[color:color-mix(in_srgb,var(--good)_60%,transparent)] !bg-[color:color-mix(in_srgb,var(--good)_18%,var(--card))]' : ''}
          >
            <Icon name={game.docked ? 'town' : 'journal'} size={18} /> {game.docked ? 'Town' : 'Journal'} <KeyCap className="ml-0.5 opacity-60">B</KeyCap>
          </Button>
        </div>
        <div className="pointer-events-auto flex items-center gap-1.5">
          {coffeeReady() && (
            <IconButton label="Morning coffee: a small cozy buff, once a day. No streaks." data-hud="coffee" onClick={() => { drinkCoffee(game); force((n) => n + 1); }} className="border border-[color:var(--line)] bg-[var(--card)] backdrop-blur">
              <Icon name="coffee" size={18} />
            </IconButton>
          )}
          <IconButton label="Supplies, collection limits & build plans (I)" data-hud="plan" onClick={() => open('stores')} className={`border border-[color:var(--line)] bg-[var(--card)] backdrop-blur ${game.goal ? '!text-[color:var(--accent)]' : ''}`}>
            <Icon name="target" size={18} />
          </IconButton>
          <IconButton label="Scrapbook, postcards & milestones (J)" data-hud="memories" onClick={() => open('memories')} className="border border-[color:var(--line)] bg-[var(--card)] backdrop-blur">
            <Icon name="memories" size={18} />
          </IconButton>
          <IconButton label="Family & legacy (L)" data-hud="legacy" onClick={() => open('legacy')} className={`border border-[color:var(--line)] bg-[var(--card)] backdrop-blur ${retireProgress(game).ready ? '!text-[color:var(--accent)]' : ''}`}>
            <Icon name="legacy" size={18} />
          </IconButton>
          <IconButton label="Settings" data-hud="settings" onClick={() => open('settings')} className="border border-[color:var(--line)] bg-[var(--card)] backdrop-blur">
            <Icon name="settings" size={18} />
          </IconButton>
          <Button variant="secondary" size="sm" data-hud="hide" onClick={onHide} title="Hide the interface (H)" className="border-[color:var(--line)] bg-[var(--card)] backdrop-blur">
            <Icon name="eye-off" size={16} /> Hide UI <KeyCap className="ml-0.5 opacity-60">H</KeyCap>
          </Button>
        </div>
      </div>

      {/* bottom-left: vehicle */}
      <VehiclePanel game={game} />

      {/* bottom-right */}
      <div className="pointer-events-auto absolute bottom-2 right-2 max-w-[290px] sm:bottom-3 sm:right-3">
        {help ? (
          <Card className="p-2.5 text-[length:var(--type-xs)] leading-relaxed text-[color:var(--fg-muted)] backdrop-blur" data-hud="help">
            <div className="mb-1 flex items-center justify-between gap-2">
              <b className="inline-flex items-center gap-1.5 text-[color:var(--fg)]"><Icon name="help" size={14} /> How to (not) play</b>
              <IconButton label="Close help" data-hud="help-close" onClick={() => setHelp(false)} className="-mr-1 -mt-1"><Icon name="close" size={14} /></IconButton>
            </div>
            Do nothing: your home drives, harvests, fights &amp; trades by itself.<br />
            <b>WASD</b> walk inside · walk off the edge (or <b>E</b>) to go outside<br />
            <b>Right-click</b> world (or click minimap): waypoint · <b>Wheel</b>: zoom · <b>T</b>: drive · <b>P</b>: park<br />
            <b>G</b> workshop · <b>B</b> town · <b>I</b> supplies &amp; plans · <b>J</b> memories · <b>L</b> family · <b>H</b> hide UI · <b>K</b> command palette
          </Card>
        ) : (
          <IconButton label="Help: how to (not) play" data-hud="help-open" onClick={() => setHelp(true)} className="border border-[color:var(--line)] bg-[var(--card)] backdrop-blur">
            <Icon name="help" size={18} />
          </IconButton>
        )}
      </div>
    </div>
  );
}
