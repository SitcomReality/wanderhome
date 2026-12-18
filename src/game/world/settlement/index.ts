// Deterministic settlement layout shared by town art, residents and travel.
// A settlement is a small path network first: radial streets, a ring or two, and footpaths
// to every door. Residents follow those paths, then walk the last few steps in a straight line.

export * from './types';
export { settlementStyle } from './style';
export { planSettlement } from './layout';
export { routeAlongPaths } from './paths';
