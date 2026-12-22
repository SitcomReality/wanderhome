import type { ModuleDef, ModCat } from '../../types';
import { POWER } from './power';
import { CARGO } from './cargo';
import { HARVEST } from './harvest';
import { WEAPONS } from './weapons';
import { DEFENSE } from './defense';
import { PROCESSING } from './processing';
import { NETWORK } from './network';
import { COMFORT } from './comfort';

/** Network helper: one logical port of `media`/`dir` on each of the four sides (Home Rework M0: topology picks one cell per side unless a port names an explicit cell). */
const onSides = (media: 'power' | 'heat' | 'fuel', dir: 'in' | 'out' | 'bidir') =>
  (['n', 'e', 's', 'w'] as const).map((side) => ({ media, dir, side }));

/** The cockpit is always present and cannot be removed. */
export const CORE: ModuleDef[] = [
  { id: 'cockpit', name: 'Cockpit', cat: 'core', footprint: { w: 2, h: 2 }, desc: 'The heart of your home. A pedal drive and a trusty pea shooter.', cost: {}, weight: 3, color: '#f4c95d', power: 5, hp: 20, weapon: { kind: 'pea', range: 85, rate: 1.6, dmg: 3 }, stations: [{ id: 'helm', kind: 'helm', x: 0, y: 0, facing: 0 }], ports: onSides('power', 'bidir') },
];

/** All vehicle modules. Add a new category file above and spread it in here. */
export const MODULES: ModuleDef[] = [...CORE, ...POWER, ...CARGO, ...HARVEST, ...WEAPONS, ...DEFENSE, ...PROCESSING, ...NETWORK, ...COMFORT];

export const CAT_INFO: Record<ModCat, { name: string; color: string; blurb: string }> = {
  core: { name: 'Core', color: '#f4c95d', blurb: '' },
  power: { name: 'Power', color: '#e67e22', blurb: 'More power = faster. Each engine has its own appetite.' },
  cargo: { name: 'Cargo', color: '#b5835a', blurb: 'Room for loot. Mind the weight.' },
  harvest: { name: 'Harvest', color: '#e0c030', blurb: 'Tools that gather as you roll. Mount them on the edge.' },
  weapon: { name: 'Weapons', color: '#e74c3c', blurb: 'Automated defense. Most need ammo.' },
  defense: { name: 'Defense', color: '#5dade2', blurb: 'Hull, healing and deterrents.' },
  process: { name: 'Processing', color: '#1abc9c', blurb: 'Turns raw goods into refined ones while you drive.' },
  comfort: { name: 'Comfort', color: '#ff8fab', blurb: 'More harvest yield & away earnings. Hates noise, loves company.' },
  network: { name: 'Network', color: '#4fd1c5', blurb: 'Wires, pipes, ducts and tanks. Connect ports to share power, heat and fuel.' },
};
