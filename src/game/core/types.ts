// Runtime entity shapes used by the simulation (mobs, particles, projectiles…) plus a few shared records.
import { BuffStat, MobDef, ModuleDef, Res, ResidentDef, Terrain } from '../../content/index';

export interface Settings {
  shake: number; particles: number; dmgNumbers: boolean; sound: boolean; clouds: boolean;
  autoSell: boolean; returnWhenFull: boolean; volume: number; ambient: boolean;
}
export interface ActiveBuff { id: string; name: string; icon: string; stat: BuffStat; mult: number; until: number }
export interface VisitedMark { t: number; x: number; y: number; id: string }
export type DriveMode = 'forage' | 'wander' | 'heading';
/** Provenance of a finished part copy: where it came from. */
export type PartSource = 'crafted' | 'bought' | 'gifted' | 'found';

export interface Mob {
  id: number; def: MobDef; x: number; y: number; vx: number; vy: number; hp: number; maxHp: number; dmg: number; speed: number;
  slowT: number; burnT: number; burnKind: 'fire' | 'poison'; flash: number; atkCd: number; wanderA: number; facing: number; fleeT: number;
}
export interface Pickup { x: number; y: number; vx: number; vy: number; kind: Res | 'coins'; amt: number; age: number; home: 'v' | 'a' | null; /** dropped by a town watch kill; residents may race for it */ town?: boolean }
export interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; kind: number; grav: number; drag: number }
export interface Projectile {
  kind: 'bullet' | 'rocket' | 'bubble' | 'pebble' | 'stone' | 'harpoon' | 'frost'; x: number; y: number; vx: number; vy: number; dmg: number; life: number; target: Mob | null;
  sx?: number; sy?: number; tx?: number; ty?: number; t?: number; T?: number; splash?: number; color?: string;
  /** Fired by a town watch; ignores the player's damage buffs. */
  town?: boolean;
}
export interface Popup { x: number; y: number; text: string; color: string; life: number; max: number; big: boolean; key?: string; amt?: number; icon?: string }
export interface Beam { x1: number; y1: number; x2: number; y2: number; life: number; color: string }
export interface Bolt { pts: number[]; life: number }
export interface Cloud { x: number; y: number; parts: { dx: number; dy: number; r: number }[]; speed: number; canvas?: HTMLCanvasElement }
export interface LogMsg { id: number; t: number; msg: string; color: string }
export interface WeaponState { idx: number; def: ModuleDef; cd: number; angle: number; recoil: number; range: number; rate: number; dry: boolean; /** Machine network: has a target this tick (active power draw). */ active: boolean }
export interface HarvState { idx: number; def: ModuleDef; cd: number; range: number; /** Machine network: has work this tick (active power draw). */ active: boolean }

/** A stat-free dressing prop (Home Rework M2 free placement). `x`/`y` are the tile-local offset from
 *  the cell centre in CELL units, clamped to about ±0.40 so the art stays inside its tile
 *  (0 = centred; the old quarter-cell slots sit at x,y ∈ {−0.25, +0.25}). */
export interface DressingPlacement { id: string; cell: number; x: number; y: number }
export interface ProcState { idx: number; def: ModuleDef; t: number; rate: number }
export interface KnownTown { name: string; x: number; y: number; biome: Terrain; sell: Record<Res, number>; t: number; stock: string[]; tier?: 'hamlet' | 'village' | 'town' | 'city'; pop?: number }

/** One place remembered on the road behind you, in discovery order. */
export interface JourneyEntry {
  key: string; name: string; x: number; y: number; biome: Terrain;
  tier?: 'hamlet' | 'village' | 'town' | 'city';
  /** simulation time of discovery */
  t: number;
  /** whole day of discovery */
  day: number;
}

/** Cached best-known price reference for one resource at one town. `price` is the
 * stored sell price for "best sell", or `Math.ceil(sell * 1.3)` for "best buy". */
export interface TownPriceRef { key: string; name: string; x: number; y: number; price: number }

/** One pass over `g.towns` computes the best and second-best town per resource for
 * both sell (highest stored sell price) and buy (lowest buy price), good enough to
 * answer "best excluding town X" in O(1). Not saved; rebuilt when townsRev bumps. */
export interface TownIntel {
  sell: Record<Res, { best: TownPriceRef | null; second: TownPriceRef | null }>;
  buy: Record<Res, { best: TownPriceRef | null; second: TownPriceRef | null }>;
}

/** Remembered panel state, persisted with the run save. All fields optional; absent
 * means "use the default". */
export interface PanelPrefs {
  tab?: string;
  sort?: string;
  query?: string;
  biome?: string;
  tier?: string;
  minProsperity?: number;
  unknown?: boolean;
  pinned?: boolean;
  recent?: boolean;
  showHidden?: boolean;
  page?: number;
  view?: string;
  cat?: string;
}

export interface Rumor { id: number; text: string; partId: string; where: string; t: number }

/** The one build project (Home Rework M3): ordered ghost additions the crew builds once armed.
 *  Costs are always derived from content, never stored. */
export type ProjectItemKind = 'module' | 'frame' | 'loco' | 'expand' | 'alcove';
/**
 * One planned addition. `id` is the module/frame/loco content id, `'w'`/`'h'` for a
 * chassis expansion and `'alcove'` for the rear alcove. `site` (module ghosts only)
 * reserves a fitting site on the house — a padded grid index with stride GRID_MAX_W —
 * so a work order can target the place the part is meant to go. `rot` is a module
 * ghost's quarter-turn (0..3).
 */
export interface ProjectItem { kind: ProjectItemKind; id: string; site?: number; rot?: number }
/** The project lives on Game, is saved with the run, and is the single build list. */
export interface Project { items: ProjectItem[]; /** Build was pressed. */ armed: boolean; /** Armed but paused. */ paused: boolean }
/** Transient build ceremony for one crew-built item: decays in Game.update, never saved. */
export interface BuildFx { kind: ProjectItemKind; id: string; site?: number; rot?: number; t: number; life: number }

/** A work order quoted in a town: fit `part` at `site`, buying `buyHere` now and
 * gathering the rest. `price` is the total coin quote at current town prices. */
export interface WorkOrder {
  part: string;                    // module id to fit
  site: number;                    // grid index of the fitting site
  missing: Partial<Record<Res, number>>; // resources still needed beyond what is aboard
  buyHere: Partial<Record<Res, number>>; // resources to buy from this town to cover the shortfall
  price: number;                   // total coin quote (part coin cost + buying buyHere)
}


// ---------------------------------------------------------------- residents
export type DayPhase = 'day' | 'dusk' | 'night';
export type ResidentState = 'walk' | 'work' | 'play' | 'gather' | 'rest' | 'social' | 'react' | 'home' | 'loot' | 'flee';
/** A transient person in one of the nearby settlements. */
export interface Resident {
  def: ResidentDef;
  /** Which settlement this person belongs to. */
  townKey: string;
  x: number; y: number;
  tx: number; ty: number;
  /** Path-following route to the current target, followed one waypoint at a time. */
  route: { x: number; y: number }[];
  routeAt: number;
  home: { x: number; y: number };
  activity: string;
  spot: 'home' | 'field' | 'workshop' | 'well' | 'green' | 'watch' | 'wild' | 'gate';
  state: ResidentState;
  phase: DayPhase;
  walk: number;
  /** animation clock for working, resting and idle fidgets */
  anim: number;
  facing: number;
  walking: boolean;
  indoors: boolean;
  shakenUntil: number;
  seed: number;
  /** the current day's routine, derived from day + seed (not saved) */
  day: number;
  workX: number; workY: number;
  workSpot: 'home' | 'field' | 'workshop' | 'well' | 'green' | 'watch' | 'wild' | 'gate';
  workActivity: string;
  breakAt: number; breakUntil: number; breakFor: number;
  breakX: number; breakY: number;
  breakSpot: 'home' | 'field' | 'workshop' | 'well' | 'green' | 'watch' | 'wild' | 'gate';
  wanderAt: number;
  /** what this walk ends in, so a break or a potter can have its own arrival pose */
  nextState: ResidentState;
  nextActivity: string;
  /** Street errands: a small loop of anchor points residents cycle through during the day,
   *  so streets feel lived-in instead of everyone standing at one static work spot. */
  errands: { x: number; y: number; spot: Resident['spot']; activity: string }[];
  errandAt: number;
  errandUntil: number;
  /** when a resident who slept through dawn actually steps outside */
  wakeAt: number;
  /** transient reaction pose: a wave, a look, a curious inspection, or Pip's latest game */
  reactUntil: number;
  reactKind: 'wave' | 'look' | 'curious' | 'play' | 'startle' | null;
  /** next chance for a trait-driven exception */
  traitAt: number;
}
/** A town-watch kill outside the ring, waiting for a brave resident or a careful one. */
export interface Spoils { x: number; y: number; t: number; claimed: boolean; hesitated: boolean; townKey: string }

/** Homeport's original memory record; still persisted for save compatibility. */
export interface ResidentMemory {
  visits: number;
  honks: number;
  firstDay: number;
  lastDay: number;
  lastVisit: number;
  lastHonk: number;
}

/** What a settlement remembers about the player, persisted across sessions. */
export interface TownMemory {
  visits: number;
  honks: number;
  trades: number;
  firstDay: number;
  lastDay: number;
  lastVisit: number;
  lastHonk: number;
}

/** What one resident remembers about the player. Sparse: only people actually met. */
export interface ResidentBond {
  met: number;
  honks: number;
  rides: number;
  lastDay: number;
}

/** A resident who has asked for, and been given, a lift to another settlement. */
export interface Mover {
  def: ResidentDef;
  fromKey: string;
  fromName: string;
  toKey: string;
  toName: string;
  /** Directional goal for forward-pointing hitchhiker rides (e.g. 'coastal', 'warmer', 'city'). */
  toGoal?: string;
  acceptedAt: number;
  gift: { coins?: number; res?: { kind: Res; amt: number } };
}

/** A resident waiting at the dock for a ride. */
export interface MoveOffer {
  def: ResidentDef;
  fromKey: string;
  fromName: string;
  toKey: string;
  toName: string;
  /** Directional goal for forward-pointing hitchhiker rides. */
  toGoal?: string;
  since: number;
}

/** The town cat. Transient, like the residents, but with strong opinions. */
export interface TownCat {
  townKey: string;
  name: string;
  color: string;
  accent: string;
  x: number; y: number;
  tx: number; ty: number;
  facing: number;
  walk: number;
  anim: number;
  state: 'sleep' | 'wander' | 'sit' | 'follow' | 'startle';
  until: number;
  nextAt: number;
  activity: string;
}
