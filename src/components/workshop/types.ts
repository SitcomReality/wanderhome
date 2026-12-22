// Home Rework M2/M3 shared Workshop vocabulary. Kept in its own module so the shell
// (Workshop + Workbench), the catalogue, the inspectors and the project card agree on one
// explicit state model and one controller surface.
import type { EdgeSide } from '../../content/types';
import type { Game } from '../../game/engine';
import type { Project, ProjectItem, WorkOrder } from '../../game/core/types';
import type { DesignPreview } from '../../game/sim/vehicle/design';

/** Player-facing roof view. `open` maps onto the existing internal `roofMode: 'cutaway'`. */
export type RoofView = 'auto' | 'open' | 'closed';

/** One lens at a time. Space and Comfort overlays arrive with Home Rework M5. */
export type Overlay = 'none' | 'power' | 'heat' | 'fuel';

/** What the pointer is currently holding. There is no authoring mode. `projectPart` is a
 *  known unowned blueprint ghost: clicking a valid site adds it to the build project. */
export type Hand =
  | { kind: 'empty' }
  | { kind: 'part'; id: string; rot: number }
  | { kind: 'projectPart'; id: string; rot: number }
  | { kind: 'edge'; id: string }
  | { kind: 'dressing'; id: string };

/** What is selected on the home, if anything. `site` keeps the Home Rework M1 fitting context;
 *  `project` selects one ghost item of the build project (index into game.project.items). */
export type Selection =
  | null
  | { kind: 'part'; idx: number }
  | { kind: 'edge'; cell: number; side: EdgeSide }
  | { kind: 'dressing'; index: number }
  | { kind: 'site'; idx: number }
  | { kind: 'project'; index: number }
  | { kind: 'home' };

/** The one explicit Workshop state: hand, selection, view, overlay and build project. */
export interface WorkshopState {
  hand: Hand;
  selection: Selection;
  view: RoofView;
  overlay: Overlay;
  /** Home Rework M3: the one build project (ghost items + armed/paused), straight from the sim. */
  project: Project;
}

/** Pointer position in the Workshop, with every target flavour the hand can ask for. */
export interface PointerTarget {
  /** Active grid cell under the pointer, or null when outside the home. */
  cell: number | null;
  /** Tile-local offset from the cell centre in CELL units (-0.5..0.5). */
  x: number;
  y: number;
  /** Vehicle-local world px under the pointer. */
  lx: number;
  ly: number;
  insideGrid: boolean;
  insideStage: boolean;
  /** Nearest cell boundary, for edge/opening targeting. */
  edge: { cell: number; side: EdgeSide } | null;
  /** Whether the pointer is close enough to that boundary to pick an edge item. */
  edgeNear: boolean;
  /** Dressing prop under the pointer (index in game.dressing), when near enough. */
  prop: number | null;
  /** Project ghost under the pointer (index in game.project.items) — a module ghost whose
   *  footprint covers the cell; later items win. Ghosts never overlap real parts, so this
   *  does not compete with the part target. */
  ghost: number | null;
  /** Pointer position in stage-local CSS px, clamped inside the stage so a reason chip
   *  pinned to it stays readable. Shell-only (used to place the site-reason chip). */
  px: number;
  py: number;
}

/** A short refusal pinned to the site that caused it. */
export interface WorkshopFailure {
  message: string;
  target: PointerTarget | null;
}

/**
 * The callbacks the right-hand catalogue, inspectors, project card and home panel use.
 * Only the shell (Workshop.tsx) mutates game state or the undo stack; panels ask this
 * controller. Project ghost edits are undoable before Build; the controller refuses them
 * (with a readable reason) once the project is armed.
 */
export interface WorkshopController {
  game: Game;
  state: WorkshopState;
  canUndo: boolean;
  canRedo: boolean;
  /** Latest refusal message (also shown at the site / status line), or null. */
  failure: string | null;
  /** Force a React refresh after a project/town action rather than a design commit. */
  refresh: () => void;

  // ---- hand ----
  takePart(id: string): void;
  /** Take a known unowned blueprint as a project ghost (one ghost per pick). */
  takeProjectPart(id: string): void;
  takeEdge(id: string): void;
  takeDressing(id: string): void;
  cancelHand(): void;

  // ---- selection ----
  selectHome(): void;
  selectPart(idx: number): void;
  selectSite(idx: number | null): void;
  clearSelection(): void;

  // ---- catalogue / project ----
  craft(id: string): boolean;
  salvageLocker(id: string): boolean;
  fitWorkOrder(order: WorkOrder): { ok: boolean; reason?: string };

  // ---- project ghosts (undoable before Build) ----
  addProjectItem(item: ProjectItem): boolean;
  moveProjectItem(index: number, site: number, rot?: number): boolean;
  rotateProjectItem(index: number, rot: number): boolean;
  removeProjectItem(index: number): boolean;
  reorderProjectItem(index: number, to: number): boolean;

  // ---- build (arm / pause / resume / cancel) ----
  armProject(): boolean;
  pauseProject(): boolean;
  resumeProject(): boolean;
  cancelProject(): boolean;
  /** Atomic "buy missing here" for the project item at `index` (module ghosts, docked). */
  buyProjectMissing(index: number): { ok: boolean; reason?: string };

  // ---- inspector actions ----
  rotatePart(idx: number): void;
  storePart(idx: number): void;
  salvagePart(idx: number): void;
  removeEdge(cell: number, side: EdgeSide): void;
  removeDressing(index: number): void;

  // ---- home inspector ----
  expand(dir: 'w' | 'h'): boolean;
  expandAlcove(): boolean;
  buildFrame(id: string): boolean;
  buildLoco(id: string): boolean;

  // ---- history ----
  undo(): void;
  redo(): void;
}

// ---- transient shell ↔ workbench signals (not part of the saved/panel contract) ----

/** What a pointer gesture is doing right now. The shell owns the details; the workbench
 *  only reads `kind` to decide hover propagation and ghost drawing. */
export type GestureKind = 'move-part' | 'move-edge' | 'move-dressing' | 'paint-edge' | 'paint-dressing' | 'move-project';
export interface GestureInfo {
  kind: GestureKind;
}

/** One-shot canvas feedback ring: settle on commit, soft refusal, quiet undo. */
export interface WorkshopFx {
  kind: 'settle' | 'refuse' | 'undo';
  /** performance.now() stamp of when the feedback started. */
  at: number;
  /** Vehicle-local world px anchor (null = home centre, e.g. for the quiet undo ring). */
  lx: number | null;
  ly: number | null;
}


/** Pointer event info the shell needs for gestures and drag-release handling. */
export interface PointerInfo {
  clientX: number;
  clientY: number;
  /** Whether the release/point sits inside the workbench stage. */
  insideStage: boolean;
  button: number;
  /** Whether the pointer has moved past the drag threshold since pointer-down. */
  moved: boolean;
}

/**
 * Props the shell passes to Workbench. Workbench is the canvas + pointer surface: it
 * computes targets, draws previews/feedback, and reports pointer/click events; the shell
 * owns the state, preview decision, history and the actual actions.
 */
export interface WorkbenchProps {
  game: Game;
  state: WorkshopState;
  hover: PointerTarget | null;
  preview: DesignPreview | null;
  /** Live refusal text for the current target (preview or last failure), or null. */
  siteReason: string | null;
  failure: WorkshopFailure | null;
  /** One-shot settle/refuse/undo feedback ring. */
  fx: WorkshopFx | null;
  gestureKind: GestureKind | null;
  onPointerMove: (target: PointerTarget | null, info: PointerInfo) => void;
  /** Returns true when the shell starts a drag/paint gesture; Workbench then tracks the
   *  pointer until release and suppresses the following click. */
  onPointerDown: (target: PointerTarget, info: PointerInfo) => boolean;
  onPointerUp: (target: PointerTarget | null, info: PointerInfo) => void;
  onClick: (target: PointerTarget | null) => void;
  onContextMenu: () => void;
  onRoof: (view: RoofView) => void;
  onOverlay: (overlay: Overlay) => void;
}
