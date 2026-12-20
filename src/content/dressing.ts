/**
 * Home dressing: stat-free quarter-cell decorations. Pure cozy clutter — no cost, no shop,
 * no blueprint rules, nothing for the vehicle sim to simulate. Art layers pick a shape from
 * `kind` and tint it with `color`.
 */
import type { DressingDef } from './types';

export const DRESSING: DressingDef[] = [
  { id: 'mug', name: 'Warm Mug', kind: 'mug', color: '#e8b27a' },
  { id: 'books', name: 'Stack of Books', kind: 'books', color: '#c0392b' },
  { id: 'lamp', name: 'Tea Light', kind: 'lamp', color: '#ffd166' },
  { id: 'pot', name: 'Copper Pot', kind: 'pot', color: '#b87333' },
  { id: 'plant', name: 'Little Clay Plant', kind: 'plant', color: '#58d68d' },
  { id: 'bowl', name: 'Fruit Bowl', kind: 'bowl', color: '#f39c12' },
];

export const DRESSING_DEF: Record<string, DressingDef> = Object.fromEntries(DRESSING.map((d) => [d.id, d]));
