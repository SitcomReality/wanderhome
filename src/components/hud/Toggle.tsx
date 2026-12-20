// Legacy HUD toggle wrapper; M1's shared Switch carries the warm-ink styling.
import type { ReactNode } from 'react';
import { Switch } from '../common/ui-kit';

export function Toggle({ on, onClick, title, children }: { on: boolean; onClick: () => void; title?: string; children: ReactNode }) {
  return <Switch checked={on} onClick={onClick} title={title} label={children} />;
}
