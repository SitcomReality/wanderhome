// Shared resident constants, activity lines and palette data.
import type { ResidentRole } from '../../../content/index';

/** Homeport's key; kept as a named anchor for old save memory and the home cat. */
export const RESIDENT_TOWN_KEY = 'home';

export const WALK_SPEED = 18;

export const LOOT_SPEED = 30;

export const FLEE_SPEED = 34;

export const SPOIL_LIFE = 90;

export const LOOT_RANGE = 320;

export const THREAT_RANGE = 120;

export const WATCHDOG_RANGE = 80;

export const CAT_WALK = 12;

export const CAT_RUN = 30;

export const ACTIVE_RADIUS = 1400;

export const DROP_RADIUS = 1700;

export const MAX_RESIDENTS = 220;

export const ROLE_PATTERN: ResidentRole[] = ['watch', 'gardener', 'tinker', 'kid', 'baker', 'courier', 'gardener', 'tinker', 'kid', 'watch', 'baker', 'courier'];

export const CAT_COLORS = [['#c98b4b', '#f3e3c3'], ['#8d8d8d', '#e8e8e8'], ['#3f3f46', '#d6d3d1'], ['#d9b88a', '#fff1d0'], ['#b07cff', '#f0e6ff'], ['#f0e2c0', '#8d6e63']];

export const GARDEN_LINES = ['tending the bean rows', 'weeding between the rows', 'planting something hopeful', 'having a word with a stubborn sprout'];

export const TINKER_LINES = ['mending a kettle', 'sorting a jar of bolts', 'oiling something small', 'measuring twice'];

export const KID_LINES = ['playing tag with a beetle', 'chasing a leaf', 'practising cartwheels', 'building a stick fort'];

export const WATCH_LINES = ['watching the treeline', 'pacing the watchtower', 'scanning the horizon'];

export const BAKER_LINES = ['coaxing a stubborn starter', 'dusting a loaf with flour', 'telling the oven to be reasonable', 'braiding dough very seriously'];

export const COURIER_LINES = ['sorting the morning parcels', 'checking the road for news', 'reading an address twice', 'delivering something important and small'];

export const BREAK_LINES = ['taking a breather by the well', 'watching the clouds', 'sitting on the green', 'stretching out a knee', 'sharing a snack'];
