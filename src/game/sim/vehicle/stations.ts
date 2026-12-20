// Station spots derived from part content (M4). A station is an authored interaction
// point on a part (`ModuleDef.stations`). This module maps them onto active cells with
// footprint rotation, gives each a small default pose/mood, and works out where the
// driver has to stand to use one (on the cell when it is walkable, otherwise on a
// walkable cardinal neighbour for solid furniture like a boiler or smelter).
import { EDGE } from '../../../content/index';
import type { EdgeItemDef, EdgeSide, ModuleDef, StationDef, StationKind } from '../../../content/types';
import { anchorLocalCell, cellX, cellY, cellIndex, edgeStationOf, walkableCell, type Layout, type PartAnchor } from './layout';

export interface StationSpot {
  /** Stable per-layout key: `${anchorIdx}:${stationIndex}:${id ?? kind}`. */
  key: string;
  kind: StationKind;
  /** Anchor index, or -1 for a door/window station supplied by a hull-edge item. */
  anchorIdx: number;
  def: ModuleDef | EdgeItemDef;
  station: StationDef;
  /** Cell the station itself occupies (the part's authored interaction cell). */
  cell: number;
  /** Local facing in radians, rotated with the part. 0 = vehicle front (+x). */
  facing: number;
  /** Default pose id for the driver: sit / stand / tend / helm / pet. */
  pose: string;
  /** Default bubble/vignette text for the driver ('' when the station has none). */
  vignette: string;
  /** Human-readable name for messages. */
  label: string;
  /** Set for door/window edge stations: the boundary the opening sits on. */
  edge?: { cell: number; side: EdgeSide };
}

const KIND_POSE: Partial<Record<StationKind, string>> = {
  helm: 'helm', bed: 'sit', window: 'sit', door: 'stand', stove: 'tend', boiler: 'tend', plant: 'tend', cat: 'pet',
};
const KIND_VIGNETTE: Partial<Record<StationKind, string>> = {
  helm: '', bed: '😴', window: '☕', door: '🚪', stove: '🔥', boiler: '♨️', plant: '🌿', cat: '🐈',
};

/** Default vignette for a station, keeping the authored home-life moods for common furniture. */
export function stationVignette(spot: { def: ModuleDef | EdgeItemDef; kind: StationKind; station: StationDef }): string {
  if (spot.station.vignette) return spot.station.vignette;
  if (spot.station.mood) return spot.station.mood;
  // The hearth is tagged/stationed as a boiler but was always the fireplace ('🔥') in the
  // authored idle vignettes; keep that reading for the home.
  if (spot.kind === 'boiler' && spot.def.id === 'hearth') return '🔥';
  return KIND_VIGNETTE[spot.kind] ?? '';
}

export function stationPose(spot: { kind: StationKind; station: StationDef }): string {
  return spot.station.pose ?? KIND_POSE[spot.kind] ?? 'stand';
}

/** A transient driver objective: where to stand, what to do there, and where to look. */
export interface DriverGoal {
  /** Stable key: `station:<anchorIdx>:<stationIdx>:<id>`, `cell:<cellIdx>` or `cat`. */
  key: string;
  kind: 'station' | 'cell' | 'cat';
  /** Vehicle-local point to stand on. */
  x: number; y: number;
  /** Active cell the point belongs to (diagnostics). */
  cell: number;
  sit: boolean;
  vignette: string;
  pose: string;
  facing: number;
}

/** All stations in a layout, in stable grid order (anchor order, then station order). */
/** Local facing of a hull edge: the direction a person looks when facing out. */
const EDGE_FACING: Record<EdgeSide, number> = { e: 0, s: Math.PI / 2, w: Math.PI, n: -Math.PI / 2 };

export function collectStations(layout: Layout, kinds?: StationKind[]): StationSpot[] {
  const out: StationSpot[] = [];
  for (const a of layout.anchors) {
    const stations = a.def.stations ?? [];
    for (let i = 0; i < stations.length; i++) {
      const s = stations[i];
      if (kinds && !kinds.includes(s.kind)) continue;
      out.push({
        key: `${a.idx}:${i}:${s.id ?? s.kind}`,
        kind: s.kind,
        anchorIdx: a.idx,
        def: a.def,
        station: s,
        cell: anchorLocalCell(a, s.x, s.y),
        facing: (s.facing ?? 0) + (a.rot * Math.PI) / 2,
        pose: stationPose({ kind: s.kind, station: s }),
        vignette: stationVignette({ def: a.def, kind: s.kind, station: s }),
        label: a.def.name,
      });
    }
  }
  // Doors and windows live on the hull edge layer; their station is the interior cell
  // beside the opening. These replace the old floor-door/window stations.
  for (const e of layout.edgeItems) {
    const def = EDGE[e.id];
    if (!def) continue;
    const kind = edgeStationOf(def);
    if (!kind || (kinds && !kinds.includes(kind))) continue;
    const station: StationDef = { id: def.id, kind, x: 0, y: 0, facing: EDGE_FACING[e.side] };
    out.push({
      key: `edge:${e.cell}:${e.side}:${kind}`,
      kind,
      anchorIdx: -1,
      def,
      station,
      cell: e.cell,
      facing: EDGE_FACING[e.side],
      pose: stationPose({ kind, station }),
      vignette: stationVignette({ def, kind, station }),
      label: def.name,
      edge: { cell: e.cell, side: e.side },
    });
  }
  return out;
}

/** Extra conditions a station may require before the driver idles there. */
export function stationAvailable(g: { daylight(): number; docked: unknown; speedNow: number }, spot: StationSpot): boolean {
  for (const c of spot.station.conditions ?? []) {
    if (c === 'day' && g.daylight() < 0.45) return false;
    if (c === 'night' && g.daylight() > 0.35) return false;
    if (c === 'docked' && !g.docked) return false;
    if (c === 'parked' && g.speedNow >= 1) return false;
    if (c === 'moving' && g.speedNow < 1) return false;
  }
  return true;
}

/**
 * Where the driver stands to use a station: its own cell when that cell is walkable,
 * otherwise a walkable cardinal neighbour (boiler/smelter are solid). Returns the first
 * acceptable candidate, preferring one in `reachable` when provided.
 */
export function stationStandCell(layout: Layout, spot: StationSpot, reachable?: Set<number>): number | null {
  const ok = (c: number) => walkableCell(layout, c) && (!reachable || reachable.has(c));
  if (ok(spot.cell)) return spot.cell;
  const x = cellX(spot.cell), y = cellY(spot.cell);
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as [number, number][]) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= layout.w || ny >= layout.h) continue;
    const c = cellIndex(nx, ny);
    if (ok(c)) return c;
  }
  return null;
}

/** Exported helper for callers that only have an anchor: local cell -> active cell. */
export function partCell(a: PartAnchor, x: number, y: number): number {
  return anchorLocalCell(a, x, y);
}

export type { StationDef };
