// Visual constants and the visual-only sky model (rendering-spec §2.2, §3.1, §3.2).
//
// Home Rework M0 scope: this module defines shared tokens — scale calibration, material
// families and the time-of-day palette keys — plus the pure `skyState()` seam. The lighting
// and shadow passes consume it. Gameplay `Game.daylight()` / `dayPhase()` are deliberately
// untouched (PLAN decision: two clocks, one time).
import { CELL, DAY } from '../core/constants';

// ---------------------------------------------------------------- scale calibration
/**
 * Home Rework M0 scale contract (docs/home-rework/scale.md, D1/D2). Everything human/settlement/tree/
 * building is derived from H = 8 world px. Do not bury a new one-off scale ratio in a draw
 * function: consume these fields or a documented local ratio.
 */
export const SCALE = {
  /** One vehicle tile in world px (one adult fits with clearance). */
  cell: CELL,
  /** One adult human (driver and town adults share this height). */
  adultHeight: 8,
  /** Driver height alias (the driver is the reference adult, not a larger species). */
  driverHeight: 8,
  /** A child is 0.75H; age, not role, changes height. */
  childHeight: 6,
  /** Cat height, about half the driver. */
  catHeight: 4,
  /** A real door opening: 1H high, ~0.6H wide. */
  doorHeight: 8,
  doorWidth: 5,
  /** Window: ~0.6H square. */
  windowSize: 5,
  /** One storey is one adult height. */
  storeyHeight: 8,
  /** Small props/critters read at roughly this height. */
  propHeight: 3,
  /** Ground motifs (grass tufts, pebbles) are sized against H, not a 1px noise field. */
  groundMotif: { min: 2, max: 4 },
  /** Cottage ranges: 2.5–3.5H wide, 1.5–2H to eaves, 2.8–3.8H to ridge. */
  cottage: { minWidth: 20, maxWidth: 28, minEaves: 12, maxEaves: 16, minRidge: 22, maxRidge: 30 },
  /** Shop/civic ranges: 3.5–5H wide, 4–5.5H tall; must read larger than a cottage. */
  civic: { minWidth: 28, maxWidth: 40, minHeight: 32, maxHeight: 44 },
  /** Trees: 3–5H normal, 5–7.5H hero/large. */
  tree: { minHeight: 24, maxHeight: 40, heroMinHeight: 40, heroMaxHeight: 60 },
  /** Minimum settlement building height (legacy convenience; keeps houses clearly larger than people). */
  houseMinHeight: 22,
} as const;

// ---------------------------------------------------------------- material families
/** Shared material language for parts, buildings and world props (rendering-spec §2.1).
 *  Saturated colours stay reserved for highlights, danger and emissive sources. */
export interface Material {
  base: string;
  light: string;
  dark: string;
  outline: string;
}

export const MATERIALS: Record<string, Material> = {
  timber: { base: '#8a6a4a', light: '#c9a66b', dark: '#5a3a24', outline: '#3a2a1a' },
  iron: { base: '#5d656c', light: '#9aa3ad', dark: '#3a3f47', outline: '#22262b' },
  brass: { base: '#b87333', light: '#d4a84b', dark: '#7a4a22', outline: '#4a2c10' },
  fabric: { base: '#c39bd3', light: '#f0e8f8', dark: '#8e6a9e', outline: '#4a3a58' },
  glass: { base: '#bfe9f0', light: '#e8f8fc', dark: '#7fb8c9', outline: '#4a7a8a' },
  bone: { base: '#efe6cf', light: '#f8f2e2', dark: '#c9bfa4', outline: '#6a624e' },
  green: { base: '#4fae4a', light: '#8fbe63', dark: '#2e7a34', outline: '#1e4a20' },
} as const;

// ---------------------------------------------------------------- sky palette keys
interface SkyKey {
  /** displayed clock hour this key sits at */
  h: number;
  /** ambient multiply colour (rendering-spec §3.2) */
  ambient: string;
  /** cast-shadow tint */
  shadow: string;
  /** cast-shadow alpha */
  shadowAlpha: number;
}

/** Key frames of the visual day. Times follow the existing clock: sunrise ~06:00, sunset ~18:00.
 *  Home Rework M1 night balance: deep night sits at #2c3d64 (was #25355a) so the home keeps its shape
 *  under the warm pool/cabin fill instead of being crushed to a silhouette; the mood
 *  ordering (night < golden < noon) is unchanged. */
const SKY_KEYS: SkyKey[] = [
  { h: 0.0, ambient: '#2c3d64', shadow: '#141c33', shadowAlpha: 0.19 }, // deep night
  { h: 4.5, ambient: '#2c3d64', shadow: '#141c33', shadowAlpha: 0.19 }, // late night
  { h: 5.5, ambient: '#4a4f7e', shadow: '#20264a', shadowAlpha: 0.22 }, // pre-dawn
  { h: 6.25, ambient: '#d8c6d8', shadow: '#4a4a86', shadowAlpha: 0.25 }, // dawn rose
  { h: 7.5, ambient: '#fff0df', shadow: '#586278', shadowAlpha: 0.27 }, // soft morning
  { h: 12.0, ambient: '#fffaf2', shadow: '#5a6478', shadowAlpha: 0.28 }, // noon
  { h: 16.0, ambient: '#ffe0bd', shadow: '#4a4178', shadowAlpha: 0.3 }, // golden hour begins
  { h: 18.3, ambient: '#ffc09a', shadow: '#3d3a6e', shadowAlpha: 0.36 }, // deep golden
  { h: 19.5, ambient: '#777cab', shadow: '#2c3158', shadowAlpha: 0.26 }, // twilight
  { h: 20.5, ambient: '#42507f', shadow: '#1a2340', shadowAlpha: 0.22 }, // dusk fades
  { h: 22.0, ambient: '#2c3d64', shadow: '#141c33', shadowAlpha: 0.19 }, // night
  { h: 24.0, ambient: '#2c3d64', shadow: '#141c33', shadowAlpha: 0.19 }, // wrap
];

const hexCache = new Map<string, [number, number, number]>();
function hexRgb(c: string): [number, number, number] {
  let v = hexCache.get(c);
  if (!v) {
    const n = parseInt(c.slice(1), 16);
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    hexCache.set(c, v);
  }
  return v;
}

function lerpKey(a: SkyKey, b: SkyKey, f: number, out: SkyKey): void {
  const ca = hexRgb(a.ambient), cb = hexRgb(b.ambient);
  const sa = hexRgb(a.shadow), sb = hexRgb(b.shadow);
  out.ambient = `rgb(${Math.round(ca[0] + (cb[0] - ca[0]) * f)},${Math.round(ca[1] + (cb[1] - ca[1]) * f)},${Math.round(ca[2] + (cb[2] - ca[2]) * f)})`;
  out.shadow = `rgb(${Math.round(sa[0] + (sb[0] - sa[0]) * f)},${Math.round(sa[1] + (sb[1] - sa[1]) * f)},${Math.round(sa[2] + (sb[2] - sa[2]) * f)})`;
  out.shadowAlpha = a.shadowAlpha + (b.shadowAlpha - a.shadowAlpha) * f;
}

// ---------------------------------------------------------------- sky state
export interface SkyState {
  /** raw phase of the gameplay day, 0..1 (same seam as clockString) */
  phase: number;
  /** displayed clock hour, 0..24 */
  hour: number;
  /** sun elevation sin(theta); negative below the horizon */
  elevation: number;
  /** direction the sun's light comes from (east → south → west in screen coords) */
  sunDir: { x: number; y: number };
  /** direction shadows point (opposite the sun) */
  shadowDir: { x: number; y: number };
  /** shadow reach multiplier: clamp(cot(elevation), 0.45, 4.5) */
  shadowLenFactor: number;
  /** interpolated ambient multiply colour as a css rgb() string */
  ambient: string;
  /** interpolated cast-shadow colour as a css rgb() string */
  shadowColor: string;
  shadowAlpha: number;
  /** 0..1 how "up" the sun is, for visual-only ramps */
  daylightVisual: number;
  /** 0..1 lamp/emissive strength: lamps fade out in the morning, light up through golden hour */
  emissionStrength: number;
  /** 1 - daylightVisual */
  moonStrength: number;
}

const _state: SkyState = {
  phase: 0, hour: 0, elevation: 0,
  sunDir: { x: 1, y: 0 }, shadowDir: { x: -1, y: 0 },
  shadowLenFactor: 1, ambient: '#fffaf2', shadowColor: '#5a6478', shadowAlpha: 0.28,
  daylightVisual: 1, emissionStrength: 0, moonStrength: 0,
};
const _key: SkyKey = { h: 0, ambient: '#fffaf2', shadow: '#5a6478', shadowAlpha: 0.28 };
let _cachedTime = Number.NaN;
/** Recompute at most ~4×/game-second; skyState may be queried many times per frame. */
const SKY_CACHE_SLICE = 0.25;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth01 = (v: number) => { const c = clamp01(v); return c * c * (3 - 2 * c); };

/** Minimum elevation the shadow model uses, so dusk shadows reach a finite length
 *  (rendering-spec §3.1: ~12–15°). cot(13°) ≈ 4.33, inside the 0.45–4.5 clamp. */
const MIN_SUN_ELEV = 0.225;

/**
 * Pure visual-only sky model for one gameplay time value. Same clock seam as
 * `Game.clockString()` (ph = (time / DAY + 0.15) % 1, displayed hour = (ph * 24 + 6) % 24).
 * Returns a shared mutable object cached per time slice — read it, don't keep or mutate it.
 */
export function skyState(time: number): SkyState {
  if (!Number.isNaN(_cachedTime) && Math.abs(time - _cachedTime) < SKY_CACHE_SLICE) return _state;
  _cachedTime = time;

  const ph = (time / DAY + 0.15) % 1;
  const hour = (ph * 24 + 6) % 24;
  let theta = 0;
  if (hour >= 6 && hour <= 18) theta = ((hour - 6) / 12) * Math.PI;
  else if (hour > 18) theta = Math.PI; // sun set; blends below handle the rest
  const elevation = Math.sin(theta);

  const s = _state;
  s.phase = ph;
  s.hour = hour;
  s.elevation = elevation;
  s.sunDir.x = Math.cos(theta);
  s.sunDir.y = Math.sin(theta);
  s.shadowDir.x = -s.sunDir.x;
  s.shadowDir.y = -s.sunDir.y;
  const elevC = Math.max(elevation, MIN_SUN_ELEV);
  s.shadowLenFactor = Math.max(0.45, Math.min(4.5, Math.sqrt(1 - elevC * elevC) / elevC));

  s.daylightVisual = smooth01((elevation + 0.06) / 0.36);
  s.moonStrength = 1 - s.daylightVisual;
  // Lamps: fade out through the morning, light up through golden hour, on all night.
  s.emissionStrength = hour < 12
    ? (hour < 5.5 ? 1 : 1 - smooth01((hour - 5.5) / 2))
    : (hour < 16.5 ? 0 : smooth01((hour - 16.5) / 2));

  // Palette interpolation between the surrounding keys.
  let i = 0;
  while (i < SKY_KEYS.length - 1 && SKY_KEYS[i + 1].h <= hour) i++;
  const a = SKY_KEYS[i], b = SKY_KEYS[Math.min(i + 1, SKY_KEYS.length - 1)];
  const span = Math.max(1e-6, b.h - a.h);
  lerpKey(a, b, clamp01((hour - a.h) / span), _key);
  s.ambient = _key.ambient;
  s.shadowColor = _key.shadow;
  s.shadowAlpha = _key.shadowAlpha;
  return s;
}
