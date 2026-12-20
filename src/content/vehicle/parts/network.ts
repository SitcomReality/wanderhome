import { ModuleDef } from '../../types';

/** M5 network helper: one port of `media`/`dir` on every footprint cell of all four sides. */
const onSides = (media: 'power' | 'heat' | 'fuel', dir: 'in' | 'out' | 'bidir' = 'bidir') =>
  (['n', 'e', 's', 'w'] as const).map((side) => ({ media, dir, side }));

/** M5 machine-network parts: wires, pipes, ducts and tanks. No `shop` — these are starter-known parts. */
export const NETWORK: ModuleDef[] = [
  { id: 'wire', name: 'Power Wire', cat: 'network', desc: 'A short run of copper wire. Carries power between ports across a cell.', cost: { copper: 2 }, weight: 0.2, color: '#d4a84b', ports: onSides('power') },
  { id: 'pipe', name: 'Fuel Pipe', cat: 'network', desc: 'A copper pipe. Carries liquid fuel from a still to a tank or engine.', cost: { copper: 2 }, weight: 0.2, color: '#c97a4a', ports: onSides('fuel') },
  { id: 'duct', name: 'Heat Duct', cat: 'network', desc: 'A tin duct. Carries waste heat to smelters, stills and other machines.', cost: { metal: 2 }, weight: 0.3, color: '#b8c0c8', ports: onSides('heat') },
  { id: 'tank', name: 'Fuel Tank', cat: 'network', desc: 'A riveted tank that stores liquid fuel on the pipe network. A full tank rides out a supply gap.', cost: { metal: 4, gears: 1 }, recipe: { metal: 4, gears: 1 }, weight: 2, color: '#7a8a9a', footprint: { w: 1, h: 1 }, height: 2, walkable: 'block', ports: onSides('fuel'), buffers: { fuel: { capacity: 80 } } },
];
