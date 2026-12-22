// One row of the expanded Workshop spec sheet: current value with a preview of a hovered
// change. M1: the shared StatBar supplies the paper/ink colours and tabular type.
import { StatBar } from '../../common/ui-kit';

export function StatRow({ label, cur, next, fmt = (n: number) => n.toFixed(0), invert = false, max }: { label: string; cur: number; next?: number; fmt?: (n: number) => string; invert?: boolean; max: number }) {
  return <StatBar label={label} value={cur} next={next} invert={invert} max={max} format={fmt} compact />;
}
