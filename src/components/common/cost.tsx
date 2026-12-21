// Compact cost display for M1 surfaces: drawn coin/resource glyphs + tabular amounts,
// with unaffordable entries in the surface's warning tone. Replaces the legacy emoji
// CostView inside the paper Workshop and warm-ink HUD; non-M1 screens keep CostView until
// M7. Hovering an entry names the resource and shows have / need.
import type { Cost, Res } from '../../content/index';
import { RES_INFO } from '../../content/index';
import type { Game } from '../../game/engine';
import { fmtNum } from '../../game/engine';
import { cn } from '../../utils/cn';
import { CoinIcon, ResourceIcon } from './resourceIcons';

export interface CostChipProps {
  cost: Cost;
  game: Game;
  className?: string;
}

export function CostChip({ cost, game, className }: CostChipProps) {
  const entries = (Object.entries(cost) as [string, number | undefined][])
    .filter(([, v]) => typeof v === 'number' && v > 0) as [string, number][];
  if (!entries.length) {
    return <span data-cost-chip="free" title="No materials or coins needed" className={cn('text-[length:var(--type-xs)] font-semibold text-[color:var(--good)]', className)}>Free</span>;
  }
  return (
    <span data-cost-chip className={cn('inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[length:var(--type-xs)] font-semibold tabular-nums', className)}>
      {entries.map(([k, v]) => {
        const have = k === 'coins' ? game.coins : (game.res[k as Res] ?? 0);
        const ok = have >= v;
        const name = k === 'coins' ? 'Coins' : (RES_INFO[k as Res]?.name ?? k);
        // The per-entry tooltip names the resource and its have / need; the glyph carries the
        // same text as its native `<title>` so hovering the icon says as much as the number.
        const tip = `${name}: ${fmtNum(have)} / ${fmtNum(v)}`;
        return (
          <span
            key={k}
            data-cost-entry={k}
            title={tip}
            className="inline-flex items-center gap-1"
            style={{ color: ok ? 'var(--fg)' : 'var(--bad)' }}
          >
            {k === 'coins' ? <CoinIcon size={14} title={tip} /> : <ResourceIcon id={k} size={14} title={tip} />}
            <span>{fmtNum(v)}</span>
          </span>
        );
      })}
    </span>
  );
}
