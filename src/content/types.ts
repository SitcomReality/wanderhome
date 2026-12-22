/**
 * Content type definitions.
 * Every list in /src/content is typed against these interfaces, so your editor will
 * autocomplete fields and flag typos. Ids are plain strings: add a new id in one file
 * and reference it from any other. The registry (index.ts) warns in the console about
 * any reference that doesn't resolve.
 */

export type ResId = string;
export type BiomeId = string;
export type GroundId = string;
export type NodeId = string;
export type Tier = 'common' | 'uncommon' | 'rare' | 'epic' | 'refined';

/** A thing you can carry, trade and build with. */
export interface ResourceDef {
  id: ResId; name: string; icon: string; color: string;
  /** base trade value in coins (before biome/town modifiers) */
  base: number; tier: Tier;
  /** shown in the Stores panel as a hint */
  found: string;
}

/** Ground types decide how fast each locomotion moves. Biomes pick one ground. */
export interface GroundDef { id: GroundId; name: string; color: string }

// ---------------------------------------------------------------- biomes
/** Elevation band. The world picks a band from height, then the closest biome in that band by climate. */
export type Band = 'deep' | 'shallow' | 'shore' | 'land' | 'high' | 'summit';
export type TextureStyle = 'plain' | 'water' | 'grass' | 'sand' | 'rock' | 'peak' | 'snow' | 'swamp' | 'crystal' | 'cracked' | 'ash' | 'stripes';
export type AmbientKind = 'snow' | 'leaves' | 'petals' | 'ash' | 'sand' | 'fireflies' | 'spores' | 'bubbles' | 'mist';
export interface AmbientDef { kind: AmbientKind; /** particles per second */ rate: number; color?: string; /** only after dusk */ night?: boolean }
/** [nodeId, chance per tile, options]. `rich` scales the chance up the farther you are from home. */
export type NodeSpawn = [node: NodeId, chance: number, opts?: { rich?: boolean; minDist?: number }];

export interface BiomeDef {
  id: BiomeId; name: string; band: Band;
  /** temperature & moisture, each roughly -1..1. The biome nearest to the local climate wins within its band. */
  climate?: { temp: number; moist: number };
  /** Patch biomes override 'land' wherever their own noise exceeds `threshold` (and the climate fits the ranges). */
  patch?: { seed: number; scale: number; threshold: number; temp?: [number, number]; moist?: [number, number] };
  color: [number, number, number]; jitter: number;
  ground: GroundId;
  /** free-form tags. Shops and landmarks can target '#tag' instead of listing biome ids. */
  tags?: string[];
  texture: {
    style: TextureStyle;
    /** [hex color, chance per pixel] — legacy 1px noise specks, superseded by motifs. */
    specks?: [string, number][];
    /** Clustered organic motifs (grass blades, snow drifts, pebble flecks...) drawn instead of 1px noise. */
    motifs?: { color: string; chance: number; shape: 'dot' | 'blade' | 'fleck' | 'drift'; size: number; salt: number }[];
  };
  nodes: NodeSpawn[];
  /** resources this biome's towns buy cheaply / pay a premium for */
  goods?: { cheap: ResId[]; dear: ResId[] };
  /** wind exposure for sails (1 = open) */ wind?: number;
  /** walking speed multiplier for your avatar */ walk?: number;
  noWalk?: boolean; noTowns?: boolean;
  /** extra mob ids that spawn here (mobs can also list biomes themselves) */
  mobs?: string[];
  ambient?: AmbientDef;
}

// ---------------------------------------------------------------- world nodes
export type NodeShape =
  | 'tree' | 'bigtree' | 'pine' | 'palm' | 'dead' | 'bush' | 'flower' | 'grass' | 'cactus' | 'drift'
  | 'rock' | 'crystal' | 'pool' | 'ruin' | 'dune' | 'vent' | 'clam' | 'meteor' | 'hive' | 'mushroom'
  | 'bones' | 'skull' | 'coral' | 'web';
export interface NodeDef {
  id: NodeId; shape: NodeShape;
  /** colour palette; the meaning of each slot depends on the shape (see game/nodeArt.ts) */
  colors: string[];
  res: ResId; hp: number;
  /** bonus drop rolled on every hit */
  find?: { res: ResId; chance: number };
  /** night glow colour, e.g. 'rgba(180,120,255,1)' */
  glow?: string;
  scale?: number;
  /** spawns rarely in ANY land biome beyond minDist tiles from home */
  global?: { chance: number; minDist: number };
}

// ---------------------------------------------------------------- mobs
export type MobShape = 'blob' | 'bug' | 'scorp' | 'yeti' | 'wisp' | 'drone' | 'croc' | 'bat' | 'crab' | 'golem' | 'spider' | 'skeleton';
export interface MobDef {
  id: string; name: string; shape: MobShape; color: string;
  hp: number; speed: number; dmg: number; r: number; coins: number;
  biomes: BiomeId[];
  drop?: ResId; flying?: boolean; swims?: boolean; night?: boolean;
  /** won't appear closer than this to home (tiles) */ minDist?: number;
  /** chance per spawn to appear in ANY biome (beyond minDist) */ roam?: number;
}

// ---------------------------------------------------------------- landmarks
export type LandmarkShape =
  | 'stones' | 'statue' | 'skeleton' | 'airship' | 'lighthouse' | 'windmill' | 'hut' | 'shrine' | 'spring'
  | 'ring' | 'obelisk' | 'chest' | 'crater' | 'totem' | 'wreck' | 'camp';
export type BuffStat = 'speed' | 'yield' | 'regen' | 'luck' | 'damage';
export interface BuffDef { id: string; name: string; icon: string; stat: BuffStat; mult: number; /** seconds */ duration: number }
/** Where something appears: 'any', or a list of biome ids and/or '#tags'. */
export type Where = (BiomeId | `#${string}`)[] | 'any';
export interface LandmarkDef {
  id: string; name: string; shape: LandmarkShape; where: Where;
  /** relative pick weight among landmarks that fit the spot */ weight: number;
  minDist?: number; radius: number; colors?: string[];
  /** a random line is logged on each visit */ lines: string[];
  /** given on the first visit only */ reward?: { coins?: [number, number]; res?: Record<ResId, [number, number]> };
  buff?: BuffDef;
  /** whisper a blueprint rumour */ rumor?: boolean;
  /** add towns within this many px to your journal */ reveal?: number;
  /** can be revisited for its buff/rumour after N seconds */ repeat?: number;
}

// ---------------------------------------------------------------- vehicle parts
export type ModCat = 'core' | 'power' | 'cargo' | 'harvest' | 'weapon' | 'defense' | 'process' | 'comfort' | 'network';
export type Tag = 'noisy' | 'hot' | 'cold' | 'edge' | 'quiet';
export type WeaponKind = 'pea' | 'mg' | 'flame' | 'rocket' | 'tesla' | 'bubble' | 'lob' | 'harpoon' | 'frost';
export type WeaponEffect = 'burn' | 'slow' | 'poison';
export type Cost = Partial<Record<ResId | 'coins', number>>;
/** Parts with a `shop` are learned as blueprints in matching towns. Parts without one are starters. */
export interface Shop { where: Where; /** 1: anywhere, 2: 60+ tiles out, 3: 200+ */ tier: 1 | 2 | 3; price: number }
export const shop = (where: Where, tier: 1 | 2 | 3, price: number): Shop => ({ where, tier, price });

/** Where a part is meant to live on the house: open floor, the hull edge, or a small domestic spot. */
export type SiteKind = 'floor' | 'exterior' | 'domestic';

// ---------------------------------------------------------------- machine-network annotations
/** What flows through a machine port: engine power, waste heat, or liquid fuel. */
export type NetworkMedia = 'power' | 'heat' | 'fuel';
export type PortDir = 'in' | 'out' | 'bidir';
export type PortSide = 'n' | 'e' | 's' | 'w';
/**
 * A machine port on a footprint edge. `cell` is footprint-local (unrotated). Omitting
 * `cell` means one logical port on that side of the footprint (Home Rework M0: n/w -> (0,0),
 * e -> (w-1,0), s -> (0,h-1)); use explicit cells when a larger machine needs more than
 * one port per side. Ports never multiply per footprint cell by accident.
 */
export interface PortDef { id?: string; media: NetworkMedia; dir: PortDir; side: PortSide; cell?: { x: number; y: number } }
/** A stored medium buffer; `capacity` is in units of the medium (fuel units / heat units). `initial` is a fill fraction 0..1, default 0. */
export interface BufferDef { capacity: number; initial?: number }
export type PowerTier = 'traction' | 'shield' | 'weapon' | 'tool' | 'process' | 'comfort';

export interface ModuleDef {
  id: string; name: string; cat: ModCat; desc: string; cost: Cost; weight: number; color: string;
  /** Home-crafting recipe for the finished part, placed straight into the locker; defaults to the part's normal `cost` when absent. */
  recipe?: Cost;
  /** Always-available improvised recipe for a critical part, for when its blueprint is not yet known. */
  fallbackRecipe?: Cost;
  /** reuse another part's artwork (id), handy for mods */ art?: string;
  /** the kind of spot this part fits; defaults to 'exterior' for edge-tagged tools, else 'floor' */
  site?: SiteKind;
  tags?: Tag[]; shop?: Shop;
  power?: number; burns?: { res: ResId; rate: number }; solar?: boolean; sail?: boolean;
  cargo?: number; hp?: number; regen?: number; comfort?: number; spikes?: number; shield?: number; scare?: number; preserve?: boolean; light?: number;
  harvest?: { range: number; rate: number; power: number; bonus?: ResId[]; bonusMul?: number; magnet?: number; find?: { res: ResId; chance: number }[] };
  weapon?: { kind: WeaponKind; range: number; rate: number; dmg: number; ammo?: { res: ResId; per: number }; splash?: number; effect?: WeaponEffect; color?: string };
  process?: { input: Partial<Record<ResId, number>>; output: Partial<Record<ResId, number>>; every: number; heatLoving?: boolean };
  // ---- physical annotations (all optional; defaults preserve existing content) ----
  /** Physical footprint in tiles. Every base-content part must set this explicitly; there is no silent 1×1 default (the registry warns). Rotation quarter-turns 1/3 swap w/h. */
  footprint?: Footprint;
  /** Height in cells above the deck (shadows, occlusion, cat perches). Default low (1). */
  height?: number;
  /** Driver walkability over this part's footprint. Default 'pass'. */
  walkable?: WalkMode;
  /** Whether the cat may climb/jump onto this part (use with `perch`). */
  climbable?: boolean;
  /** Cat perch candidates; `x`,`y` are footprint-local cell coords. */
  perch?: PerchPos[];
  /** Interaction stations; `x`,`y` are footprint-local cell coords. */
  stations?: StationDef[];
  /** Visual hints only (roof details, overhang direction, wall material). */
  shell?: ShellHints;
  // ---- machine-network annotations (all optional; defaults preserve existing content) ----
  /** Machine ports on the footprint edges (see PortDef). */
  ports?: PortDef[];
  buffers?: Partial<Record<'fuel' | 'heat', BufferDef>>;
  /** Active power draw while doing its job (overrides harvest.power / -power defaults). */
  powerDraw?: number;
  /** Power draw while installed but idle (default 0: idle consumers draw nothing). */
  powerIdle?: number;
  /** Waste heat output into a heat duct network, heat units per second. */
  heatOutput?: number;
  /** Heat-network demand while working, heat units per second. */
  heatDemand?: number;
  /** Efficiency 0..1 when network-aware but not coupled to anything (default 0.8). */
  standalone?: number;
  /** Optional explicit power priority tier override. */
  powerTier?: PowerTier;
}

// ---------------------------------------------------------------- physical annotations (vehicle deck)
/** Driver walk modes for a part's footprint: 'pass' (default) = drivable, 'slow' = drivable but slowed, 'block' = solid for the driver. */
export type WalkMode = 'pass' | 'slow' | 'block';

/** Physical footprint of a module, in cells. Default 1×1; 2×1 and 2×2 are supported. Rotation quarter-turns 1/3 swap w/h. */
export interface Footprint { w: number; h: number }

/** Station kinds the driver/cat interact with. Positions are footprint-local cell coords. */
export type StationKind = 'helm' | 'bed' | 'window' | 'door' | 'stove' | 'boiler' | 'plant' | 'cat';

/** An interaction spot on a part. `x`,`y` are footprint-local (0-based, inside the footprint). `facing` is radians; 0 = vehicle +x (front). `id` is an optional stable id (defaults to `kind`). */
export interface StationDef {
  id?: string;
  kind: StationKind;
  x: number; y: number;
  /** facing in radians; 0 = vehicle +x (front) */
  facing?: number;
  pose?: string;
  vignette?: string;
  mood?: string;
  conditions?: string[];
}

/** A cat perch candidate on a part; `x`,`y` are footprint-local cell coords. `score` is the authored preference. */
export interface PerchPos { x: number; y: number; score: number }

/** Roof silhouette hints (visual only; the art layer turns these into drawing rules). */
export type RoofDetailTag = 'chimney' | 'mast' | 'balloon' | 'flag' | 'vent';
export type OverhangDir = 'front' | 'rear' | 'left' | 'right';
export type WallMaterial = 'timber' | 'weave' | 'rivets' | 'glass' | 'bone' | 'leaf' | 'iron';
export interface ShellHints {
  roofDetails?: RoofDetailTag[];
  overhang?: OverhangDir;
  wall?: WallMaterial;
}

/**
 * Edge-mounted boundary items (walls, partitions, railings, doorways, doors, windows).
 * These are separate content entries (not ModuleDefs): they live on a cell boundary, do
 * not consume a cell's interior, and carry their own blocking semantics. Doors and
 * windows are exterior `hull` openings; walls/partitions/doorways/railings are `interior`
 * boundaries (Home Rework M0 keeps railings interior; hull mounts arrive with the shaped hull).
 */
export type EdgeKind = 'wall' | 'partition' | 'doorway' | 'railing' | 'door' | 'window';
/** Direction of a boundary from the cell that owns it (interior canonical: e/s; hull: all four). */
export type EdgeSide = 'n' | 'e' | 's' | 'w';
/** Where an edge item may be fitted: an interior cell boundary or the hull rim. */
export type EdgeMount = 'interior' | 'hull';

export interface EdgeItemDef {
  id: string; name: string; kind: EdgeKind; desc: string; color: string;
  cost?: Cost;
  /** Where the fitting may be placed. Defaults to 'interior' for walls/partitions/doorways/railings, 'hull' for door/window. */
  mount?: EdgeMount;
  /** Station kind an opening provides (door/window); defaults from `kind`. */
  station?: 'door' | 'window';
  /** Weight added to the house when fitted (doors/windows consume no floor tile but still weigh). */
  weight?: number;
  /** Comfort added when fitted (a window keeps its +1 comfort). */
  comfort?: number;
  /** whether the driver may cross this edge */
  blocksDriver: boolean;
  /** whether the cat may cross this edge (a railing with climbable lets the cat climb over) */
  blocksCat: boolean;
  /** whether the cat may climb/jump over this edge (railings) */
  climbable?: boolean;
  /** reuse another part's artwork (id) */
  art?: string;
}

export interface LocoDef {
  id: string; name: string; desc: string; cost: Cost; speed: number; weight: number; hp: number;
  /** speed multiplier per ground id; missing = impassable */
  ground: Partial<Record<GroundId, number>>;
  shop?: Shop; art?: string;
}

export type FramePattern = 'planks' | 'weave' | 'rivets' | 'glass' | 'bone' | 'leaf';
export interface FrameDef {
  id: string; name: string; desc: string; cost: Cost;
  /** weight per cell */ wpc: number; /** hull per cell */ hpc: number; /** regen per cell */ rpc?: number;
  comfort?: number; solarMul?: number;
  /** Maximum deck size in tiles this frame can carry. Defaults to the design envelope. */
  support?: number;
  floor: string; floor2: string; rim: string; pattern: FramePattern; shop?: Shop;
}

// ---------------------------------------------------------------- dressing
/** What a quarter-cell decoration depicts. Pure flavor: dressing has no stats and no build rules. */
export type DressingKind = 'mug' | 'books' | 'lamp' | 'pot' | 'plant' | 'bowl';
/** A stat-free quarter-cell decoration. */
export interface DressingDef { id: string; name: string; kind: DressingKind; color: string }

// ---------------------------------------------------------------- residents
/** A settlement's people. Size-neutral: a hamlet and a city district both have residents. */
export type ResidentRole = 'gardener' | 'tinker' | 'kid' | 'watch' | 'baker' | 'courier';
export type ResidentTrait = 'bold' | 'curious' | 'playful' | 'steady' | 'dreamy' | 'wry';
export interface ResidentDef {
  id: string; name: string; role: ResidentRole; trait: ResidentTrait;
  /** body/clothing colour, used by the tiny procedural portrait in residentArt.ts */
  color: string; accent: string;
  /** a quiet line logged now and then while the player is nearby */
  line: string;
  /** a line for a return visit, once the player is a familiar face */
  remember: string;
  /** one small, particular habit. Shown in the town panel and used by generated residents. */
  quirk?: string;
}


/** A small animal that lives in the active settlement. */
export interface CatDef { name: string; color: string; accent: string; }
