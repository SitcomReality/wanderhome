// Settlement residents: every nearby hamlet, village, town and city has its own people.
// They are schedule-driven walkers with a tiny path network, small daily routines, traits,
// reactions and memories. Their bodies and positions are transient: the roster is rebuilt
// from the town seed and clock when a save loads. Only the memories and moving days persist.
export { RESIDENT_TOWN_KEY } from './constants';
export { dayPhase, ensureTownMemory } from './memory';
export { ensureResidents } from './roster';
export { onVisit, onHonk, onWatchFire, onTownKill } from './interactions';
export { acceptMover, dismissMove } from './movers';
export { updateResidents } from './update';
