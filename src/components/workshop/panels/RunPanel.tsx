// Transient Run panel (M3): shows one RunReport from diagnoseDesign — the side-effect-free
// diagnostic that materializes the current design's ghosts on a silent clone and solves it
// with the real network solver. The panel is pure presentation: "Show power/heat/fuel" asks
// the shell to turn on that overlay lens; closing discards the report (no save writes).
import type { Game } from '../../../game/engine';
import type { RunMedium, RunReport } from '../../../game/sim/vehicle/run';
import { Card, Chip, ProgressBar } from '../../common/ui-kit';
import { Icon, type IconName } from '../../common/icons';

const MEDIA: { id: RunMedium; icon: IconName; label: string }[] = [
  { id: 'power', icon: 'power', label: 'Power' },
  { id: 'heat', icon: 'heat', label: 'Heat' },
  { id: 'fuel', icon: 'fuel', label: 'Fuel' },
];

const fmt1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

export function RunPanel({ report, game, onShow, onClose }: {
  game: Game;
  report: RunReport;
  onShow: (m: RunMedium) => void;
  onClose: () => void;
}) {
  const problem = report.problem;
  return (
    <Card className="p-3" data-run-panel data-run-ok={report.ok ? 'true' : 'false'}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[length:var(--type-sm)] font-black text-[color:var(--fg)]">
          <Icon name="play" size={14} className="text-[color:var(--accent)]" /> Run
        </div>
        <button type="button" data-run-close title="Discard the run (leaving the Workshop discards it too)" aria-label="Close the run panel"
          className="rounded-[var(--radius-sm)] p-1 text-[color:var(--fg-muted)] hover:text-[color:var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
          onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>

      <p data-run-summary className={`mt-1.5 text-[length:var(--type-xs)] font-semibold leading-snug ${report.ok ? 'text-[color:var(--fg-muted)]' : 'text-[color:var(--fg)]'}`}>
        {report.headline}
      </p>

      {/* per-medium supply/demand summary */}
      <div className="mt-2 space-y-1">
        {MEDIA.map(({ id, icon, label }) => {
          const row = report.media.find((x) => x.media === id);
          if (!row) return null;
          const short = row.demand > row.supply + 1e-6;
          // The icon is the only thing naming the medium here, so the row carries the full
          // supply/demand reading as its tooltip (and the icon repeats it as its <title>).
          const rowTitle = `${label}: ${fmt1(row.supply)} supply / ${fmt1(row.demand)} demand${short ? ' — short of supply' : ' — covered'}`;
          return (
            <div key={id} data-run-media={id} role="group" aria-label={label} title={rowTitle} className="flex items-center gap-2 text-[length:var(--type-xs)]">
              <Icon name={icon} size={12} title={rowTitle} className={`shrink-0 ${short ? 'text-[color:var(--bad)]' : 'text-[color:var(--fg-muted)]'}`} />
              <ProgressBar value={row.supply} max={Math.max(row.demand, row.supply, 1e-6)} tone={short ? 'bad' : 'good'} className="min-w-8 flex-1" />
              <span className={`w-20 shrink-0 text-right tabular-nums ${short ? 'font-bold text-[color:var(--bad)]' : 'text-[color:var(--fg-muted)]'}`}>
                {fmt1(row.supply)}/{fmt1(row.demand)}
              </span>
            </div>
          );
        })}
      </div>

      {problem && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button type="button" data-run-show data-run-show-media={problem.overlay}
            className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[color:var(--line)] bg-[var(--bg-2)] px-2 py-0.5 text-[length:var(--type-xs)] font-bold text-[color:var(--fg)] hover:border-[color:var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--accent)]"
            title={`Show the ${problem.overlay} overlay on the home`}
            onClick={() => onShow(problem.overlay)}>
            <Icon name="eye" size={12} /> Show {problem.overlay}
          </button>
          {problem.partName && <Chip tone={problem.severity === 'bad' ? 'bad' : 'hot'}>{problem.partName}</Chip>}
        </div>
      )}

      {report.starved.length > 0 && (
        <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">
          Out of fuel: {report.starved.slice(0, 4).join(', ')}{report.starved.length > 4 ? '…' : ''}
        </p>
      )}

      <p className="mt-1.5 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">
        {report.ghostCount > 0
          ? `Includes all ${report.ghostCount} ghost addition${report.ghostCount === 1 ? '' : 's'} — nothing was spent or saved.`
          : 'Run of the home as it stands — nothing was spent or saved.'}
      </p>
      {problem === null && report.ok && (
        <p className="mt-1 text-[length:var(--type-xs)] leading-snug text-[color:var(--fg-muted)]">
          The {game.gridW}×{game.gridH} home solves with every part running.
        </p>
      )}
    </Card>
  );
}
