/**
 * Game: the simulation entrypoint. It owns all run state and orchestrates one tick in update().
 * The actual behaviour lives in focused modules (sim/*, render/*); public methods below are thin
 * delegators so the UI can keep calling game.sell(), game.render(), etc.
 */
import type { OfflineReport } from './sim/offline';
import { CELL, DAY, SAVE_KEY, TAU, nominalSpeed, noCaps, zeroRes } from './core/constants';
import type { ActiveBuff, Beam, Bolt, BuildFx, Cloud, DayPhase, DressingPlacement, DriveMode, HarvState, JourneyEntry, KnownTown, LogMsg, Mob, MoveOffer, Mover, Particle, Pickup, Popup, ProcState, Projectile, Project, ProjectItem, Resident, ResidentBond, ResidentMemory, Rumor, Settings, Spoils, TownCat, TownIntel, TownMemory, VisitedMark, WeaponState, WorkOrder, PartSource, PanelPrefs } from './core/types';
import { BIOME, BuffDef, BuffStat, Cost, GRID_MAX_H, GRID_MAX_W, MobDef, RES_INFO, RES_LIST, Res, ResidentDef, STARTER_GRID_H, STARTER_GRID_W, STARTER_PARTS, Terrain, locoSpeed } from '../content/index';
import type { EdgeSide } from '../content/types';
import { ActiveVisitor, Crew, Toast, applyNewRunPerks, extraCargo, extraComfort, legacyTick, meta, onDiscover, permMul, syncBook } from './family/index';
import { hashString } from './world/noise';
import { sfxState } from './sfx';
import { Stats, computeStats } from './vehicleStats';
import { Landmark, ResNode, TILE, Town, World } from './world/world';
import { clearSpriteCache } from './art/spriteCache';
import type { SettlementPlan } from './world/settlement';
import * as Driving from './sim/vehicle/driving';
import * as Navigation from './sim/vehicle/navigation';
import * as Avatar from './sim/avatar';
import * as Harvest from './sim/harvest';
import * as Weapons from './sim/weapons';
import * as Critters from './sim/critters';
import * as Towns from './sim/towns';
import * as Exploration from './sim/exploration';
import * as Explored from './sim/explored';
import * as Effects from './sim/effects';
import * as Input from './sim/vehicle/input';
import * as Workshop from './sim/vehicle/workshop';
import * as Dressing from './sim/vehicle/dressing';
import * as Plan from './sim/vehicle/plan';
import * as ProjectSim from './sim/vehicle/project';
import { buyMissingHere, fitWorkOrder, workOrderFor, validSite, siteFits, siteName, validSiteFor } from './sim/vehicle/workOrder';
import { placeEdge as placeEdgeItem, removeEdge as removeEdgeItem, moveEdge as moveEdgeItem } from './sim/vehicle/edges';
import { computeLayout, cellIndex, walkableCell, nearestWalkable, localToCell, type Layout } from './sim/vehicle/layout';
import type { EdgePlacement } from './sim/vehicle/layout';
import * as Rest from './sim/vehicle/rest';
import * as Residents from './sim/residents';
import * as Settlement from './world/settlement';
import * as Persistence from './sim/persistence';
import * as Minimap from './render/minimap';
import * as VehicleRender from './render/vehicleRender';
import * as WorldRender from './render/worldRender';
import { buildNav, canStand, nearestStandPoint, type NavGrid } from './sim/vehicle/nav';
import type { DriverGoal } from './sim/vehicle/stations';
import { createCatState, updateCat, type CatState } from './sim/cat';
import * as Inhabitants from './sim/inhabitants';
import { emptyNetworkSummary, type BufferTable, type NetworkSummary } from './sim/vehicle/network';

// Re-exported so UI code can keep importing these from the engine entrypoint.
export { CELL, SAVE_KEY, nominalSpeed } from './core/constants';
export { angDiff } from './core/math';
export { fmtNum } from './core/format';
export type { Settings, ActiveBuff, VisitedMark, DriveMode, LogMsg, KnownTown, Rumor, Project, ProjectItem } from './core/types';
export type { ProjectCostEntry, ProjectEntry, ProjectNeeds } from './sim/vehicle/project';
export type { RunReport, RunProblem, RunMedia, RunMedium } from './sim/vehicle/run';

export class Game {
  world: World;
  seedStr: string;
  coins = 150;
  res: Record<Res, number> = { ...zeroRes(), wood: 15, stone: 20, fiber: 10, scrap: 15 };
  keep: Record<Res, number> = { ...zeroRes(), wood: 20, stone: 15, fiber: 10, fuel: 15, iron: 10, ice: 10, sulfur: 5, rope: 5 };
  /** Voluntary collection limit per resource. -1 = no limit. */
  collectCap: Record<Res, number> = noCaps();
  /** The one build project: ordered ghost additions the crew builds once armed (Home Rework M3). */
  project: Project = { items: [], armed: false, paused: false };
  /** Incremented for each crew-built item, so the Workshop can clear its undo history. */
  buildSerial = 0;
  /** Transient build ceremony entries (decay each update, never saved). */
  buildFx: BuildFx[] = [];
  /** Transient: readable reason the armed project cannot build its next item right now. */
  projectBlocked: string | null = null;
  // Auto-sell is on for every resource by default (rare and refined goods included): a full
  // hold should never deadlock the autopilot on goods it cannot sell. Locking a resource,
  // or having it reserved by the armed project, is the deliberate way to hold it back.
  autoSellRes: Record<Res, boolean> = Object.fromEntries(RES_LIST.map((r) => [r, true])) as Record<Res, boolean>;
  seenRes: Res[] = ['wood', 'stone', 'fiber', 'scrap'];
  gridW = STARTER_GRID_W; gridH = STARTER_GRID_H;
  grid: (string | null)[] = new Array(GRID_MAX_W * GRID_MAX_H).fill(null);
  loco = 'wheels';
  frame = 'f_timber';
  ownedLocos: string[] = ['wheels'];
  ownedFrames: string[] = ['f_timber'];
  known: string[] = [...STARTER_PARTS];
  /** Finished parts the player owns, counted, distinct from cargo. Never auto-sold. */
  locker: Record<string, number> = {};
  /** Provenance for the most recent locker copy of each locker id. */
  lockerFrom: Record<string, PartSource> = {};
  /** Provenance for each fitted cell, parallel to `grid`. */
  gridFrom: Record<number, PartSource> = {};
  /** Rotation per fitted anchor cell (parallel to `grid`). Rotation 1/3 swap footprint w/h. */
  gridRot: Record<number, number> = {};
  /** Edge layer: boundary placements (canonical west/north cell + side). Not part of the grid. */
  edgeLayer: EdgePlacement[] = [];
  /** Transient layout cache (derived; never trusted from the save). */
  layoutCache: Layout | null = null;
  /** Monotonic counter bumped whenever the derived layout is rebuilt (nav/path caches key off it). */
  layoutRev = 0;
  /** Cached fine driver-navigation grid (transient, keyed by navRev = layoutRev). */
  navCache: NavGrid | null = null;
  navRev = -1;
  /** Current transient driver objective; null while wandering/direct-controlled. */
  driverGoal: DriverGoal | null = null;
  /** Bumped when the driver's route is blocked, so an open Workshop can surface the warning. */
  navWarnSeq = 0;
  /** Live machine-network summary (transient; recomputed each tick). */
  network: NetworkSummary = emptyNetworkSummary();
  /** Stored fuel/heat buffers keyed by anchor idx (persists in the run save). */
  mediaBuffers: BufferTable = {};
  /** Component signatures whose completion flourish already played this run (persisted). */
  networkSeen: string[] = [];
  /** Transient completion-flourish timer and the cells whose lamps wake in sequence. */
  flourishT = 0;
  flourishCells: number[] = [];
  /** Stat-free free-position dressing props (persist in the run save). */
  dressing: DressingPlacement[] = [];
  /** Expansion staging timer/direction for the short scaffold/dust feedback. */
  expandFxT = 0;
  expandFxDir: 'w' | 'h' = 'w';
  /** Power delivered to the drivetrain this tick (speed uses this, not total supply). */
  tractionPower = 0;
  /** Effective share (0..1) of installed shield capacity that is actually powered. */
  shieldPower = 1;
  /** The deck cat agent. Transient; identity comes from meta.cat and position is not saved. */
  cat: CatState = createCatState();
  /** Transient: last placement/move refusal reason (not saved). */
  lastPlaceError: string | null = null;
  /** Roof mode preference: 'auto' | 'closed' | 'cutaway' — internal `cutaway` is the
   *  player-facing "Roof: Open". */
  roofMode: 'auto' | 'closed' | 'cutaway' = 'auto';
  /** Transient: most-recently built/fit/stored/salvaged part ids, most-recent-first, cap 8. Not saved. */
  recentParts: string[] = [];
  pins: string[] = [];
  rumors: Rumor[] = [];
  towns: Record<string, KnownTown> = {};
  unreachable: Record<string, number> = {};
  v = { x: 0, y: 0, angle: 0, speed: 0, hp: 80, flash: 0, disabledT: 0, invulnT: 0, shieldT: 0 };
  av = {
    inside: true, lx: 0, ly: 0, x: 0, y: 0, hp: 30, maxHp: 30, tx: 0, ty: 0, hasTarget: false, enterOnArrive: false,
    facing: 0, walk: 0, flash: 0, stunT: 0, exitCd: 0, idleT: 0, swingCd: 0, slingCd: 0, harvCd: 0,
    returning: false, sitting: false, vignette: '', idleSit: false, idleMood: '',
    // Driver agent state (transient; not saved)
    path: null as { x: number; y: number }[] | null, pathI: 0, pathRev: -1, exitReq: false,
    blockLogT: -99, badGoalKey: '', badGoalRev: -1,
  };
  mobs: Mob[] = []; pickups: Pickup[] = []; particles: Particle[] = []; projectiles: Projectile[] = [];
  popups: Popup[] = []; beams: Beam[] = []; bolts: Bolt[] = []; clouds: Cloud[] = [];
  cam = { x: 0, y: 0, zoom: 3 };
  shakeAmt = 0;
  time = 0;
  mode: DriveMode = 'forage';
  headingAngle = 0;
  waypoint: { x: number; y: number } | null = null;
  manual = false;
  settings: Settings = { shake: 1, particles: 1, dmgNumbers: true, sound: false, clouds: true, autoSell: true, returnWhenFull: true, volume: 0.35, ambient: true };
  stats = { distance: 0, kills: 0, harvested: 0, earned: 0, playTime: 0, breakdowns: 0, townsVisited: 0, landmarks: 0 };
  buffs: ActiveBuff[] = [];
  // legacy / scrapbook / visitors
  runBiomes: string[] = [];
  biomeTime: Record<string, number> = {};
  crew: Crew | null = null;
  visitor: ActiveVisitor | null = null;
  visitorT = 300;
  toasts: Toast[] = [];
  sky: { kind: 'aurora' | 'meteors'; until: number } | null = null;
  offlineSeen = false;
  /** family systems (milestones, visitors, scrapbook) only tick during real play, not behind the title screen */
  legacyOn = false;
  /** true once the player has actually played this run (or it came from a save) */
  played = false;
  /** set once this run has been retired / folded into lifetime stats, so it can never count twice */
  retired = false;
  folded = false;
  visited: Record<string, VisitedMark> = {};
  nearLandmarks: Landmark[] = [];
  lmT = 0;
  view = { w: 400, h: 300 };
  rates: Record<string, number> = {};
  townSat: Record<string, Partial<Record<Res, number>>> = {};
  docked: Town | null = null;
  /** Temporary stop requested by the player. Always auto-resumes when `parkUntil` passes. */
  parked = false;
  parkUntil = 0;
  /** Transient town-watch cooldowns & chatter throttles, keyed by town key. */
  townDefCd: Record<string, number> = {};
  townDefLog: Record<string, number> = {};
  /** Transient approach points for towns that sit on unreachable ground, keyed by town + locomotion. */
  townGates: Record<string, { x: number; y: number } | null> = {};
  /** Residents of all settlements near the house. Transient, rebuilt from the clock on load. */
  residents: Resident[] = [];
  residentSpoils: Spoils[] = [];
  residentChatterT = 45;
  residentGreeted = false;
  residentPhase: DayPhase = 'day';
  /** Kept for save compatibility; Homeport's memory now also lives in townMemory.home. */
  residentMemory: ResidentMemory = { visits: 0, honks: 0, firstDay: -1, lastDay: -1, lastVisit: 0, lastHonk: 0 };
  residentHonkLog = 0;
  residentWatchReact = 0;
  /** Per-town memory, trade prosperity, and the people who remember the house. */
  townMemory: Record<string, TownMemory> = {};
  residentBonds: Record<string, ResidentBond> = {};
  townWealth: Record<string, number> = {};
  /** Bumped whenever town price data changes (recordKnown), so cached intel rebuilds. */
  townsRev = 0;
  /** Cached best-known buy/sell intel per resource (not saved). */
  townIntel: TownIntel | null = null;
  townIntelRev = 0;
  /** Pinned towns (journal/filtering only; never affects trading or docking). */
  townPins: string[] = [];
  /** Hidden towns (excluded from normal journal; skippable in palette). */
  townHidden: string[] = [];
  /** Remembered per-panel state: tab, sort, query, page, etc. */
  uiPrefs: Record<string, PanelPrefs> = {};
  /** Word of your trading that travels along the roads, keyed by town key (0–100, cosmetic). */
  townRep: Record<string, number> = {};
  /** The road behind you, in the order settlements were first discovered. */
  journey: JourneyEntry[] = [];
  /** Transient: town key → simulation time until which its first-visit celebration is drawn. */
  celebration: Record<string, number> = {};
  /** Active settlement context for residents, keyed by town. */
  residentTowns: Record<string, Town> = {};
  townCats: Record<string, TownCat> = {};
  movers: Mover[] = [];
  moveOffer: MoveOffer | null = null;
  /** Residents who have left (and arrived) by house; persisted so a moving day stays moved. */
  departedByTown: Record<string, string[]> = {};
  movedIn: Record<string, ResidentDef[]> = {};
  /** Transient: don't pester the same town for a lift twice in one afternoon. */
  moveCooldown: Record<string, number> = {};
  settlementPlans: Record<string, SettlementPlan> = {};
  log: LogMsg[] = [];
  lastInput = 0;
  keys = new Set<string>();
  offlineReport: OfflineReport | null = null;
  /** wall-clock ms up to which away time has already been credited (see sim/offline.ts) */
  offlineClock = 0;
  dpr = 1;

  // derived
  st!: Stats;
  power = 0;
  starved: string[] = [];
  harvs: HarvState[] = []; weapons: WeaponState[] = []; procs: ProcState[] = [];
  hw = 13.5; hh = 9;
  speedNow = 0;
  get maxHp() { return this.st.maxHp; }
  get cargoCap() { return this.st.cargoCap; }
  get comfort() { return this.st.comfort; }
  get weight() { return this.st.weight; }

  // internal
  mobId = 0; logId = 0; rumorId = 0;
  nearNodes: ResNode[] = []; viewNodes: ResNode[] = [];
  nearTowns: Town[] = [];
  steerAngle = 0; steerT = 0; avoidSide = 1; wanderA = 0;
  forageTarget: ResNode | null = null; forageT = 0;
  nodeBlacklist = new Map<string, number>();
  nav = { follow: false, side: 1, bestD: 1e9, startD: 0, noProg: 0, followT: 0, key: '' };
  tradeRun: Town | null = null; tradeCd = 0; tradeRunT = 0;
  stuckT = 0; lastPos = { x: 0, y: 0 }; stuckCheckT = 0;
  spawnT = 25; secT = 0; rateT = 0; rateSnap: Record<string, number> = {};
  dockPause = 0; autoSellT = 0; lastDockKey = '';
  lossWindow = { start: -9999, budget: 0 };
  townT = 0;
  stockCache = new Map<string, string[]>();
  minimapCanvas: HTMLCanvasElement | null = null; mmCenter = { x: 1e9, y: 1e9 };
  /** Serial of the explored set the minimap bitmap was last painted from; -1 forces a paint. */
  mmRev = -1;
  /** Revealed 4-tile cells for the minimap fog, packed as integer keys (persisted, capped). */
  explored: Set<number> = new Set();
  /** Bumped whenever `explored` changes; the minimap repaints when it does. */
  exploreRev = 0;
  /** Transient: where the fog was last revealed (the reveal is throttled to movement). */
  exploreLast = { x: 1e9, y: 1e9 };
  homeX = 0; homeY = 0;

  constructor(seedStr: string, save?: any) {
    // Cached art depends on palette/seed variations; a new run must never inherit stale sprites.
    clearSpriteCache();
    this.seedStr = seedStr;
    this.world = new World(hashString(seedStr));
    this.homeX = (this.world.spawnTX + 0.5) * TILE; this.homeY = (this.world.spawnTY + 0.5) * TILE;
    this.v.x = this.homeX; this.v.y = this.homeY;
    // Home Rework M0 furnished 6×4 starter (G0 lineup): a 2×2 cockpit at the front, a 1×2 bunk and a
    // crate in the room, and a claw on the front rail. The door and window are hull-edge
    // items and consume no floor tile; the aisle stays open so the driver reaches the
    // helm, the door and both window and bed stations.
    this.setCell(4, 0, 'cockpit'); this.setCell(0, 0, 'bunk');
    this.setCell(2, 0, 'crate'); this.setCell(5, 2, 'claw');
    this.gridFrom = {
      [this.cellIndex(4, 0)]: 'crafted', [this.cellIndex(0, 0)]: 'crafted',
      [this.cellIndex(2, 0)]: 'crafted', [this.cellIndex(5, 2)]: 'crafted',
    };
    this.edgeLayer = [
      { id: 'door', cell: this.cellIndex(2, 3), side: 's', from: 'crafted' },
      { id: 'window', cell: this.cellIndex(2, 0), side: 'n', from: 'crafted' },
    ];
    if (save) { Persistence.applySave(this, save); this.played = true; Workshop.repairLayout(this); }
    // A retiring family picks perks & inheritance on the inheritance screen instead (see InheritancePick).
    else if (!meta.pendingInheritance) applyNewRunPerks(this);
    this.computeStats();
    this.relocateDriver();
    syncBook(this);
    if (!save) this.v.hp = this.maxHp;
    this.cam.x = this.v.x; this.cam.y = this.v.y;
    this.steerAngle = this.v.angle; this.wanderA = this.v.angle;
    this.lastPos = { x: this.v.x, y: this.v.y };
    // Fog of war: a new game charts the area around the home; a loaded save keeps its
    // charted cells as-is and only fills in when the saved map is missing or damaged
    // around the house (see sim/explored.ts).
    if (save) Explored.ensureLoaded(this); else Explored.update(this, true);
    this.rateSnap = this.snapshotTotals();
    if (!save) {
      this.addLog('Welcome to Wanderhome. Your tiny home has started rolling.', '#ffd166');
      this.addLog('Towns sell blueprints for new parts. Every region stocks different things.', '#7fd1e8');
    }
  }

  /** Called when the player starts (or continues) playing this run: family systems switch on. */
  beginPlay() {
    this.legacyOn = true;
    this.played = true;
    this.offlineClock = Math.max(this.offlineClock, Date.now());
    syncBook(this);
  }

  cellIndex(x: number, y: number) { return y * GRID_MAX_W + x; }
  setCell(x: number, y: number, id: string | null) { this.grid[this.cellIndex(x, y)] = id; }
  cellLocal(idx: number) {
    const gx = idx % GRID_MAX_W, gy = Math.floor(idx / GRID_MAX_W);
    return { x: (gx - (this.gridW - 1) / 2) * CELL, y: (gy - (this.gridH - 1) / 2) * CELL };
  }
  toWorld(lx: number, ly: number) {
    const c = Math.cos(this.v.angle), s = Math.sin(this.v.angle);
    return { x: this.v.x + lx * c - ly * s, y: this.v.y + lx * s + ly * c };
  }
  toLocal(wx: number, wy: number) {
    const dx = wx - this.v.x, dy = wy - this.v.y;
    const c = Math.cos(-this.v.angle), s = Math.sin(-this.v.angle);
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }
  cargoUsed() { let n = 0; for (const r of RES_LIST) n += this.res[r]; return n; }
  cargoFree() { return Math.max(0, this.cargoCap - this.cargoUsed()); }
  difficulty(x: number, y: number) { return 1 + Math.hypot(x - this.homeX, y - this.homeY) / 4000; }
  distTiles() { return Math.hypot(this.v.x - this.homeX, this.v.y - this.homeY) / TILE; }
  daylight() { const ph = (this.time / DAY + 0.15) % 1; return Math.max(0, Math.min(1, Math.sin(ph * TAU) * 1.6 + 0.55)); }
  wind() { return 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(this.time / 37 + Math.sin(this.time / 91) * 2)); }
  openness(t: Terrain) { return BIOME[t]?.wind ?? 1; }
  buffMul(stat: BuffStat) { let m = permMul(this, stat); for (const b of this.buffs) if (b.stat === stat && b.until > this.time) m *= b.mult; return m; }
  addBuff(d: BuffDef) {
    const ex = this.buffs.find((b) => b.id === d.id);
    if (ex) ex.until = this.time + d.duration; else this.buffs.push({ id: d.id, name: d.name, icon: d.icon, stat: d.stat, mult: d.mult, until: this.time + d.duration });
  }
  mobCanEnter(def: MobDef, t: Terrain) {
    if (def.flying) return true;
    const b = BIOME[t];
    if (!b || b.noWalk || b.band === 'deep') return false;
    if (b.band === 'shallow') return !!def.swims;
    return true;
  }
  hasModule(id: string) { return this.grid.some((g, i) => g === id && i % GRID_MAX_W < this.gridW && Math.floor(i / GRID_MAX_W) < this.gridH); }
  clockString() {
    const ph = (this.time / DAY + 0.15) % 1;
    const hrs = (ph * 24 + 6) % 24;
    return `${String(Math.floor(hrs)).padStart(2, '0')}:${String(Math.floor((hrs % 1) * 60)).padStart(2, '0')}`;
  }
  addLog(msg: string, color = '#fff') { this.log.push({ id: ++this.logId, t: this.time, msg, color }); if (this.log.length > 40) this.log.shift(); }
  get pMul() { return [0.35, 1, 2.6][this.settings.particles] ?? 1; }
  get pMax() { return [300, 1400, 4500][this.settings.particles] ?? 1400; }
  shake(n: number) { this.shakeAmt = Math.min(14, this.shakeAmt + n); }
  isAfk() { return this.time - this.lastInput > 90; }
  canAfford(c: Cost) {
    for (const k in c) { const v = (c as any)[k] as number; if (!v) continue; if (k === 'coins') { if (this.coins < v) return false; } else if (this.res[k as Res] < v) return false; }
    return true;
  }
  pay(c: Cost) { for (const k in c) { const v = (c as any)[k] as number; if (!v) continue; if (k === 'coins') this.coins -= v; else this.res[k as Res] -= v; } }
  refund(c: Cost, f: number) { for (const k in c) { const v = Math.floor(((c as any)[k] as number) * f); if (!v) continue; if (k === 'coins') this.coins += v; else this.addRes(k as Res, v); } }
  addRes(r: Res, n: number) { this.res[r] += n; if (!this.seenRes.includes(r)) { this.seenRes.push(r); this.addLog(`✨ New resource discovered: ${RES_INFO[r].icon} ${RES_INFO[r].name}!`, '#f0a0ff'); } onDiscover(this, 'resources', r); }
  lockFor(c: Cost) { for (const k in c) if (k !== 'coins') this.keep[k as Res] = Math.max(this.keep[k as Res], (c as any)[k]); }
  netWorth() {
    let w = this.coins;
    for (const r of RES_LIST) w += this.res[r] * RES_INFO[r].base;
    return Math.floor(w);
  }

  computeStats() {
    this.st = computeStats(this.grid, this.gridW, this.gridH, this.loco, this.frame, this.gridRot, this.edgeLayer);
    const oldW = new Map(this.weapons.map((w) => [w.idx, w]));
    this.harvs = []; this.weapons = []; this.procs = [];
    for (const e of this.st.cells.values()) {
      const d = e.def;
      if (d.harvest?.rate) this.harvs.push({ idx: e.idx, def: d, cd: Math.random(), range: d.harvest.range * e.range, active: false });
      if (d.weapon) this.weapons.push({ idx: e.idx, def: d, cd: Math.random() * 0.5, angle: oldW.get(e.idx)?.angle ?? this.v.angle, recoil: 0, range: d.weapon.range * e.range, rate: d.weapon.rate * e.rate, dry: false, active: false });
      if (d.process) this.procs.push({ idx: e.idx, def: d, t: 0, rate: e.rate });
    }
    this.st.cargoCap += extraCargo();
    this.st.comfort = Math.round((this.st.comfort + extraComfort()) * 10) / 10;
    this.hw = (this.gridW * CELL) / 2; this.hh = (this.gridH * CELL) / 2;
    this.v.hp = Math.min(this.v.hp, this.maxHp);
    this.recomputeLayout();
  }

  /** Recompute (and cache) the derived layout from grid + gridRot + edgeLayer. */
  recomputeLayout() {
    this.layoutCache = computeLayout(this.grid, this.gridRot, this.gridW, this.gridH, this.edgeLayer);
    this.layoutRev++;
    return this.layoutCache;
  }
  get layout(): Layout | null { return this.layoutCache; }

  /** Cached fine nav grid for the driver; rebuilt only when the layout revision changes. */
  getNav(): NavGrid {
    if (!this.navCache || this.navRev !== this.layoutRev) {
      this.navCache = buildNav(this.layoutCache ?? this.recomputeLayout(), this.edgeLayer);
      this.navRev = this.layoutRev;
    }
    return this.navCache;
  }

  /** Current grid cell of the driver while inside, or null. */
  driverCell(): number | null {
    if (!this.av.inside) return null;
    return localToCell(this.av.lx, this.av.ly, this.gridW, this.gridH);
  }

  /** Step the driver off a cell that became solid; returns true when relocated. */
  relocateDriver(): boolean {
    if (!this.av.inside) return false;
    const layout = this.layoutCache ?? this.recomputeLayout();
    const cell = this.driverCell();
    const onWalkableCell = cell !== null && walkableCell(layout, cell);
    // Coarse cell alone is not enough once walls/solids are near: the collision body is a
    // disc, so a newly fitted wall on the driver's boundary can overlap them mid-stride.
    if (onWalkableCell && canStand(this.getNav(), this.av.lx, this.av.ly)) return false;
    let nx: number, ny: number;
    const stand = nearestStandPoint(this.getNav(), this.av.lx, this.av.ly);
    if (stand) { nx = stand.x; ny = stand.y; }
    else {
      const target = nearestWalkable(layout, cell ?? cellIndex(0, 0));
      if (target === null) return false;
      const p = this.cellLocal(target);
      nx = p.x; ny = p.y;
    }
    this.av.lx = nx; this.av.ly = ny;
    this.av.tx = nx; this.av.ty = ny;
    this.av.sitting = false; this.av.vignette = ''; this.av.idleSit = false; this.av.idleMood = '';
    // The old objective/path may now be invalid; let the driver re-plan from the new spot.
    this.driverGoal = null;
    this.av.path = null; this.av.pathI = 0; this.av.pathRev = -1; this.av.exitReq = false;
    this.addLog('🧍 The driver steps aside as the deck shifts.', '#7fd1e8');
    return true;
  }

  baseSpeed() { return nominalSpeed(this.st, this.loco, this.tractionPower, this.cargoUsed()) * this.buffMul('speed'); }
  terrMult(x: number, y: number) { return locoSpeed(this.loco, this.world.terrainAt(x, y)); }

  update(dt: number) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    this.stats.playTime += dt;
    if (this.flourishT > 0) {
      this.flourishT = Math.max(0, this.flourishT - dt);
      if (this.flourishT === 0) this.flourishCells = [];
    }
    if (this.expandFxT > 0) this.expandFxT = Math.max(0, this.expandFxT - dt);
    for (let i = this.buildFx.length - 1; i >= 0; i--) {
      const fx = this.buildFx[i];
      fx.t -= dt;
      if (fx.t <= 0) this.buildFx.splice(i, 1);
    }
    sfxState.enabled = this.settings.sound; sfxState.volume = this.settings.volume;
    this.secT += dt;
    if (this.secT >= 1) {
      this.secT -= 1;
      if (this.buffs.length) this.buffs = this.buffs.filter((b) => b.until > this.time);
      for (const k in this.townSat) for (const r of RES_LIST) { const s = this.townSat[k][r]; if (s !== undefined) this.townSat[k][r] = s + (1 - s) * 0.008; }
    }
    this.rateT += dt;
    if (this.rateT >= 10) {
      const now = this.snapshotTotals();
      for (const k in now) {
        const d = Math.max(0, now[k] - (this.rateSnap[k] ?? 0)) / this.rateT;
        this.rates[k] = (this.rates[k] ?? d) * 0.85 + d * 0.15;
      }
      this.rateSnap = now; this.rateT = 0;
    }
    this.townT -= dt;
    if (this.townT <= 0) { this.townT = 1; this.nearTowns = this.world.townsNear(this.v.x, this.v.y, 1400); }

    this.nearNodes.length = 0;
    this.world.nodesInRect(this.v.x - 230, this.v.y - 230, this.v.x + 230, this.v.y + 230, this.time, this.nearNodes);
    if (!this.av.inside) this.world.nodesInRect(this.av.x - 60, this.av.y - 60, this.av.x + 60, this.av.y + 60, this.time, this.nearNodes);
    for (const n of this.nearNodes) if (n.shake > 0) n.shake = Math.max(0, n.shake - dt * 4);

    Driving.updateVehicle(this, dt);
    Explored.update(this);
    Avatar.updateAvatar(this, dt);
    updateCat(this, this.cat, dt);
    Harvest.updateHarvest(this, dt);
    Weapons.updateWeapons(this, dt);
    Critters.updateMobs(this, dt);
    Towns.updateTownDefense(this, dt);
    Weapons.updateProjectiles(this, dt);
    Residents.updateResidents(this, dt);
    Harvest.updatePickups(this, dt);
    Harvest.updateProcess(this, dt);
    Exploration.updateLandmarks(this, dt);
    Towns.updateDock(this, dt);
    // The armed project builds through the real primitives as supplies arrive — no timer.
    ProjectSim.updateProject(this);
    Effects.updateFx(this, dt);
    Effects.updateCamera(this, dt);
    Inhabitants.updateInhabitants(this, dt);
    if (this.legacyOn) legacyTick(this, dt);
  }

  snapshotTotals() {
    const o: Record<string, number> = { coins: this.coins };
    for (const r of RES_LIST) o[r] = this.res[r];
    // Network-buffered media are sampled alongside the hold so away-time credit can follow
    // the same throughput (and never sees fuel produced into a tank as "missing").
    let fuel = 0, heat = 0;
    for (const k in this.mediaBuffers) {
      fuel += this.mediaBuffers[k]?.fuel ?? 0;
      heat += this.mediaBuffers[k]?.heat ?? 0;
    }
    o.__buffer_fuel = fuel;
    o.__buffer_heat = heat;
    return o;
  }

  curTarget: { x: number; y: number; key: string } | null = null;

  static loadSave(): any | null { try { const s = localStorage.getItem(SAVE_KEY); return s ? JSON.parse(s) : null; } catch { return null; } }
  static wipe() { localStorage.removeItem(SAVE_KEY); }

  get mmCenterWorld() { return { x: (this.mmCenter.x + 0.5) * TILE, y: (this.mmCenter.y + 0.5) * TILE }; }

  // ---- sim/navigation ----
  hasSellable() { return Navigation.hasSellable(this); }
  townReachable(t: { key?: string; x: number; y: number }) { return Navigation.townReachable(this, t); }
  townApproach(t: { key: string; x: number; y: number }) { return Navigation.townApproach(this, t); }
  settlementPlan(t: Town) { return (this.settlementPlans[t.key] ??= Settlement.planSettlement(this, t)); }
  townStyle(t: Town) { return Settlement.settlementStyle(t); }
  residentsHonk() { return Residents.onHonk(this); }
  residentsWatchFire(t: Town, x: number, y: number) { return Residents.onWatchFire(this, t, x, y); }
  residentsVisit(t?: Town) { return Residents.onVisit(this, t ?? this.docked ?? this.world.homeTown); }
  takeMover() { return Residents.acceptMover(this); }
  dismissMoveOffer() { return Residents.dismissMove(this); }

  // ---- sim/avatar ----
  exitVehicle() { return Avatar.exitVehicle(this); }
  enterVehicle() { return Avatar.enterVehicle(this); }

  // ---- dressing layer and crafting ----
  placeDressing(id: string, cell: number, x: number, y: number) { return Dressing.placeDressing(this, id, cell, x, y); }
  moveDressing(index: number, cell: number, x: number, y: number) { return Dressing.moveDressing(this, index, cell, x, y); }
  removeDressing(index: number) { return Dressing.removeDressing(this, index); }
  dressingAt(cell: number, x: number, y: number) { return Dressing.dressingAt(this, cell, x, y); }
  craftCost(id: string) { return Workshop.craftCostFor(this, id); }
  craftPart(id: string) { return Workshop.craftPart(this, id); }

  // ---- sim/harvest ----
  hitNode(n: ResNode, power: number, yieldMul: number, collector: 'v' | 'a', fromX: number, fromY: number, finds?: { res: Res; chance: number }[]) { return Harvest.hitNode(this, n, power, yieldMul, collector, fromX, fromY, finds); }
  dropPickup(x: number, y: number, kind: Res | 'coins', amt: number, home: 'v' | 'a' | null, town = false) { return Harvest.dropPickup(this, x, y, kind, amt, home, town); }

  // ---- sim/weapons ----
  damageMob(m: Mob, dmg: number, numbers = true, buff = true, byTown = false) { return Weapons.damageMob(this, m, dmg, numbers, buff, byTown); }
  explode(x: number, y: number, r: number, dmg: number, scale = 1) { return Weapons.explode(this, x, y, r, dmg, scale); }

  // ---- sim/towns ----
  townDist(t: { x: number; y: number }) { return Towns.townDist(this, t); }
  townPrice(t: Town, r: Res) { return Towns.townPrice(this, t, r); }
  buyPrice(t: Town, r: Res) { return Towns.buyPrice(this, t, r); }
  townStock(t: Town): string[] { return Towns.townStock(this, t); }
  townPartStock(t: Town): string[] { return Towns.townPartStock(this, t); }
  partPrice(t: Town, id: string): number { return Towns.partPrice(this, t, id); }
  buyPart(t: Town, id: string): boolean { return Towns.buyPart(this, t, id); }
  blueprintPrice(t: { x: number; y: number; mod?: number }, id: string) { return Towns.blueprintPrice(this, t, id); }
  buyBlueprint(t: Town, id: string) { return Towns.buyBlueprint(this, t, id); }
  togglePin(id: string) { return Towns.togglePin(this, id); }
  whereSold(id: string) { return Towns.whereSold(this, id); }
  sell(t: Town, r: Res, n: number) { return Towns.sell(this, t, r, n); }
  buy(t: Town, r: Res, n: number) { return Towns.buy(this, t, r, n); }
  recordKnown(t: Town) { return Towns.recordKnown(this, t); }
  bestKnown(r: Res, excludeKey?: string) { return Towns.bestKnown(this, r, excludeKey); }
  bestSell(r: Res, excludeKey?: string) { return Towns.bestSellTown(this, r, excludeKey); }
  bestBuy(r: Res, excludeKey?: string) { return Towns.bestBuyTown(this, r, excludeKey); }
  toggleTownPin(key: string) { return Towns.toggleTownPin(this, key); }
  toggleTownHide(key: string) { return Towns.toggleTownHide(this, key); }
  sellable(r: Res) { return Towns.sellable(this, r); }
  autoSellNow(t: Town) { return Towns.autoSellNow(this, t); }
  makeRumor(t: { x: number; y: number }) { return Towns.makeRumor(this, t); }
  townDefense(t: Town) { return Towns.townDefense(this, t); }
  townProsperity(t: Town) { return Towns.townProsperity(this, t); }
  townSafeRadius(t: Town) { return Towns.townSafeRadius(t); }
  inTownSafeZone(x = this.v.x, y = this.v.y) { return Towns.inTownSafeZone(this, x, y); }

  // ---- sim/exploration ----
  visitLandmark(lm: Landmark, who: 'v' | 'a') { return Exploration.visitLandmark(this, lm, who); }

  // ---- sim/effects ----
  part(x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, kind = 0, grav = 0, drag = 2) { return Effects.part(this, x, y, vx, vy, life, size, color, kind, grav, drag); }
  burst(x: number, y: number, n: number, colors: string[], speed = 60, life = 0.6, size = 1.5, kind = 0, grav = 0) { return Effects.burst(this, x, y, n, colors, speed, life, size, kind, grav); }
  popup(x: number, y: number, text: string, color: string, big = false) { return Effects.popup(this, x, y, text, color, big); }
  gainPopup(x: number, y: number, kind: Res | 'coins', amt: number) { return Effects.gainPopup(this, x, y, kind, amt); }

  // ---- sim/input ----
  keyDown(k: string) { return Input.keyDown(this, k); }
  keyUp(k: string) { return Input.keyUp(this, k); }
  toggleManual() { return Input.toggleManual(this); }
  action() { return Input.action(this); }
  click(sx: number, sy: number, W: number, H: number) { return Input.click(this, sx, sy, W, H); }
  rightClick(sx: number, sy: number, W: number, H: number) { return Input.rightClick(this, sx, sy, W, H); }
  setWaypoint(wx: number, wy: number) { return Input.setWaypoint(this, wx, wy); }
  zoomBy(d: number) { return Input.zoomBy(this, d); }

  // ---- sim/rest ----
  park(seconds?: number) { return Rest.park(this, seconds); }
  parkAtDock() { return Rest.parkAtDock(this); }
  togglePark() { return Rest.toggle(this); }
  resumePark() { return Rest.resume(this, 'manual'); }
  parkLeft() { return Rest.parkLeft(this); }

  // ---- sim/workshop ----
  placeModule(idx: number, id: string, rot = 0) { return Workshop.placeModule(this, idx, id, rot); }
  installPart(idx: number, id: string, rot = 0) { return Workshop.installPart(this, idx, id, rot); }
  unfitModule(idx: number) { return Workshop.unfitModule(this, idx); }
  salvageModule(idx: number) { return Workshop.salvageModule(this, idx); }
  salvageLockerPart(id: string) { return Workshop.salvageLockerPart(this, id); }
  salvageYield(id: string): Cost { return Workshop.salvageYield(id); }
  moveModule(from: number, to: number, rot?: number) { return Workshop.moveModule(this, from, to, rot); }
  rotateModule(idx: number, rot: number) { return Workshop.rotateModule(this, idx, rot); }
  buildLoco(id: string) { return Workshop.buildLoco(this, id); }
  buildFrame(id: string) { return Workshop.buildFrame(this, id); }
  expand(dir: 'w' | 'h') { return Workshop.expand(this, dir); }
  expandAlcove() { return Workshop.expandAlcove(this); }
  fitWorkOrder(order: WorkOrder) { const t = this.docked; return t ? fitWorkOrder(this, t, order) : { ok: false, reason: 'You must be docked at a town to buy and fit.' }; }
  quoteWorkOrder(part: string, site: number) { const t = this.docked; return t ? workOrderFor(this, t, part, site) : null; }
  /** Atomic "buy missing here" for the project item at `index`: modules buy-and-fit; the
   *  next frame/loco/expand/alcove item buys its shortfall and builds (see workOrder.ts). */
  buyMissingHere(index: number) { return buyMissingHere(this, index); }
  validSite(idx: number) { return validSite(this, idx); }
  siteFits(idx: number, id: string, rot = 0) { return siteFits(this, idx, id, rot); }
  validSiteFor(idx: number, id: string, rot = 0) { return validSiteFor(this, idx, id, rot); }
  siteName(idx: number) { return siteName(this, idx); }
  placeEdge(id: string, cell: number, side: EdgeSide) { return placeEdgeItem(this, id, cell, side); }
  removeEdge(idOrCell: string | number, side?: EdgeSide) { return removeEdgeItem(this, idOrCell, side); }
  moveEdge(from: { cell: number; side: EdgeSide }, to: { cell: number; side: EdgeSide }) { return moveEdgeItem(this, from, to); }

  // ---- sim/vehicle/project ----
  addProjectItem(item: ProjectItem) { return ProjectSim.addProjectItem(this, item); }
  removeProjectItem(index: number) { const ok = ProjectSim.removeProjectItem(this, index); if (ok) Navigation.wakeTrade(this); return ok; }
  moveProjectItem(index: number, site: number, rot?: number) { return ProjectSim.moveProjectItem(this, index, site, rot); }
  rotateProjectItem(index: number, rot: number) { return ProjectSim.rotateProjectItem(this, index, rot); }
  reorderProjectItem(from: number, to: number) { return ProjectSim.reorderProjectItem(this, from, to); }
  armProject() { return ProjectSim.armProject(this); }
  // Pausing, cancelling or dropping an item can release goods the armed project was
  // protecting from auto-sell; wake the trade wait so a full hold can head to town at once.
  pauseProject() { const ok = ProjectSim.pauseProject(this); if (ok) Navigation.wakeTrade(this); return ok; }
  resumeProject() { return ProjectSim.resumeProject(this); }
  cancelProject() { const ok = ProjectSim.cancelProject(this); if (ok) Navigation.wakeTrade(this); return ok; }
  /** Clear the transient build ceremony (the build result is already applied). */
  skipBuildFx() { const had = this.buildFx.length > 0; this.buildFx.length = 0; return had; }

  // ---- sim/plan (active-gated gathering view over the project) ----
  planNeeds() { return Plan.planNeeds(this); }
  wantsResource(r: Res) { return Plan.wantsResource(this, r); }

  // ---- sim/persistence ----
  save() { return Persistence.save(this); }

  // ---- render/minimap ----
  /** True when a world point's 4-tile cell has been revealed by travelling (charted ground). */
  isExplored(wx: number, wy: number) { return Explored.isExplored(this, wx, wy); }
  updateMinimap(size = 150, tilesPerPx = 4) { return Minimap.updateMinimap(this, size, tilesPerPx); }

  // ---- render/vehicleRender ----
  drawVehicleLocal(ctx: CanvasRenderingContext2D, t: number, opts: { garage?: boolean; speed?: number; cutaway?: boolean } = {}) { return VehicleRender.drawVehicleLocal(this, ctx, t, opts); }

  // ---- render/worldRender ----
  render(ctx: CanvasRenderingContext2D, W: number, H: number) { return WorldRender.render(this, ctx, W, H); }
}
