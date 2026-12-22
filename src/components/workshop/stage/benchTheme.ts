// Paper/ink palette and small drawing constants shared by the Workshop stage. These match
// the tokens in index.css; keep drawing helpers and the stage component reading one set.
export const TAU = Math.PI * 2;
export const SAGE = '#7C9A62';
export const CLAY = '#C75B3F';
export const AMBER = '#B8792A';
export const GOLD = '#E8A33D';
export const INK = '#2E2418';
export const SLATE = 'rgba(91,123,140,0.8)';
export const SAGE_RGB = '124,154,98';
export const CLAY_RGB = '199,91,63';
export const INK_RGB = '46,36,24';
export const PAPER_RGB = '244,235,221';
export const MEDIA_COLOR: Record<'power' | 'heat' | 'fuel', string> = {
  power: '#b8792a', heat: '#c75b3f', fuel: '#5b7b8c',
};

/** Dashed ring used by the magnet/selection pulses. */
export const RING_DASH: number[] = [2.2, 2.0];
