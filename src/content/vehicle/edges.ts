/**
 * EDGE ITEMS: boundary-layer content (spec §3.3). These are not ModuleDefs: they are
 * edge-mounted interior walls, partitions, railings and interior doorways. They live on
 * a cell boundary, do not consume a cell's interior, and carry explicit blocking data
 * so the M4 driver/cat navigation can consume them without engine branches.
 */
import type { EdgeItemDef, EdgeKind } from '../types';

export const EDGE_ITEMS: EdgeItemDef[] = [
  {
    id: 'wall', name: 'Interior Wall', kind: 'wall',
    desc: 'A solid interior wall. The driver cannot cross; the cat is blocked too.',
    color: '#7d858c', cost: {}, blocksDriver: true, blocksCat: true, climbable: false, art: 'ironplate',
  },
  {
    id: 'partition', name: 'Interior Partition', kind: 'partition',
    desc: 'A free-standing partition. Blocks the driver; the cat is blocked too.',
    color: '#b5835a', cost: {}, blocksDriver: true, blocksCat: true, climbable: false, art: 'crate',
  },
  {
    id: 'doorway', name: 'Interior Doorway', kind: 'doorway',
    desc: 'An interior doorway. Both driver and cat may cross (it is an opening, not a wall).',
    color: '#aee3f5', cost: {}, blocksDriver: false, blocksCat: false, climbable: false, art: 'door',
  },
  {
    id: 'railing', name: 'Railing', kind: 'railing',
    desc: 'A railing. Blocks the driver, but the cat can climb over it.',
    color: '#c9a66b', cost: {}, blocksDriver: true, blocksCat: false, climbable: true,
  },
];

/** Default blocking semantics per edge kind (used by validation and by consumers). */
export const EDGE_KIND_DEFAULTS: Record<EdgeKind, { blocksDriver: boolean; blocksCat: boolean; climbable?: boolean }> = {
  wall: { blocksDriver: true, blocksCat: true },
  partition: { blocksDriver: true, blocksCat: true },
  doorway: { blocksDriver: false, blocksCat: false },
  railing: { blocksDriver: true, blocksCat: false, climbable: true },
};
