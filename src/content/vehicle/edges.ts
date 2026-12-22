/**
 * EDGE ITEMS: boundary-layer content (spec §3.3). These are not ModuleDefs: they are
 * edge-mounted walls, partitions, railings, interior doorways, exterior doors and windows.
 * They live on a cell boundary, do not consume a cell's interior, and carry explicit
 * blocking/mount data so navigation, access and rendering consume them without engine
 * branches.
 *
 * Home Rework M0: door and window moved out of the floor catalogue and onto the hull. They are still
 * real openings at the 1H scale (a 5 px wide opening in a 9 px tile), and the door is the
 * home's one access point. Doors/windows contribute weight/comfort when fitted.
 */
import type { EdgeItemDef, EdgeKind } from '../types';

export const EDGE_ITEMS: EdgeItemDef[] = [
  {
    id: 'door', name: 'Front Door', kind: 'door',
    desc: 'The way in and out. A real 1H opening on the hull; every home needs one.',
    color: '#a06a38', cost: { wood: 10, stone: 5 }, mount: 'hull', station: 'door',
    weight: 1, blocksDriver: false, blocksCat: false, climbable: false,
  },
  {
    id: 'window', name: 'Window', kind: 'window',
    desc: 'A 1H-scale window on the hull. +1 comfort. Lets the road in.',
    color: '#bfe9f0', cost: { wood: 6, fiber: 4 }, mount: 'hull', station: 'window',
    weight: 0.5, comfort: 1, blocksDriver: true, blocksCat: true, climbable: false,
  },
  {
    id: 'wall', name: 'Interior Wall', kind: 'wall',
    desc: 'A solid interior wall. The driver cannot cross; the cat is blocked too.',
    color: '#7d858c', cost: {}, mount: 'interior', blocksDriver: true, blocksCat: true, climbable: false,
  },
  {
    id: 'partition', name: 'Interior Partition', kind: 'partition',
    desc: 'A free-standing partition. Blocks the driver; the cat is blocked too.',
    color: '#b5835a', cost: {}, mount: 'interior', blocksDriver: true, blocksCat: true, climbable: false,
  },
  {
    id: 'doorway', name: 'Interior Doorway', kind: 'doorway',
    desc: 'An interior doorway. Both driver and cat may cross (it is an opening, not a wall).',
    color: '#aee3f5', cost: {}, mount: 'interior', blocksDriver: false, blocksCat: false, climbable: false,
  },
  {
    id: 'railing', name: 'Railing', kind: 'railing',
    desc: 'A railing. Blocks the driver, but the cat can climb over it.',
    color: '#c9a66b', cost: {}, mount: 'interior', blocksDriver: true, blocksCat: false, climbable: true,
  },
];

/** Default blocking semantics per edge kind (used by validation and by consumers). */
export const EDGE_KIND_DEFAULTS: Record<EdgeKind, { blocksDriver: boolean; blocksCat: boolean; climbable?: boolean }> = {
  door: { blocksDriver: false, blocksCat: false },
  window: { blocksDriver: true, blocksCat: true },
  wall: { blocksDriver: true, blocksCat: true },
  partition: { blocksDriver: true, blocksCat: true },
  doorway: { blocksDriver: false, blocksCat: false },
  railing: { blocksDriver: true, blocksCat: false, climbable: true },
};
