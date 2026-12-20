// M5 machine networks — public facade. The per-tick solve lives in network/ (one module
// per pass, orchestrated by network/solve.ts); this file keeps the historical
// './vehicle/machines' import specifier stable for the rest of the game.
export {
  TRACTION_RESERVE,
  TRACTION_MAX,
  STANDALONE_BASELINE,
  processCanRun,
  processOutputBlocked,
  partFactor,
} from './network/partState';
export { solveNetworks } from './network/solve';
export type { NetworkMediaSummary, NetworkSummary } from './network/topology';
