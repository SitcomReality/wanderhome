// Machine-network topology: parts expose ports on their footprint sides; compatible
// facing ports across a cell boundary auto-couple into a per-medium graph. This module is
// pure over the derived layout so previews can build the same topology with no side effects.
import { CELL } from '../../../core/constants';
import type { BufferDef, ModuleDef, NetworkMedia, PortDir, PortSide } from '../../../../content/types';
import { anchorLocalCell, cellIndex, cellX, cellY, type Layout, type PartAnchor } from '../layout';

export const NET_MEDIA: NetMedia[] = ['power', 'heat', 'fuel'];
export type NetMedia = NetworkMedia;

export interface NetPort {
  idx: number; media: NetMedia; dir: PortDir;
  /** Active cell the port belongs to. */
  cell: number;
  /** Active side of that cell. */
  side: PortSide;
  /** Port nub position in vehicle-local coordinates (boundary midpoint). */
  x: number; y: number;
  connected: boolean;
}

export interface NetJoint {
  media: NetMedia;
  /** Anchor cell indices of the two parts. */
  a: number; b: number;
  /** Active cell coordinates of the two port cells touching the boundary. */
  ax: number; ay: number; bx: number; by: number;
  /** Side of part A facing part B. */
  side: PortSide;
  dirA: PortDir; dirB: PortDir;
  /** Vehicle-local boundary midpoint where the connector sits. */
  x: number; y: number;
}

export interface NetComponent {
  id: string;
  media: NetMedia;
  anchors: number[];
  joints: NetJoint[];
}

export interface NetworkTopology {
  rev: number;
  w: number; h: number;
  components: Record<NetMedia, NetComponent[]>;
  /** anchor cell idx -> component index per media. */
  componentOf: Record<NetMedia, Map<number, number>>;
  /** anchors with at least one joint for the media (actually coupled to something). */
  connected: Record<NetMedia, Set<number>>;
  ports: NetPort[];
  joints: NetJoint[];
}

const SIDE_ORDER: PortSide[] = ['n', 'e', 's', 'w'];
const OPPOSITE: Record<PortSide, PortSide> = { n: 's', s: 'n', e: 'w', w: 'e' };

export function rotatePortSide(side: PortSide, rot: number): PortSide {
  return SIDE_ORDER[(SIDE_ORDER.indexOf(side) + (rot & 3)) % 4];
}

export function oppositeSide(side: PortSide): PortSide { return OPPOSITE[side]; }

/** Can a port with direction `a` couple to one with direction `b`? */
export function dirCompatible(a: PortDir, b: PortDir): boolean {
  if (a === 'bidir' || b === 'bidir') return true;
  return a !== b; // one in + one out
}

function portPoint(layout: Layout, cell: number, side: PortSide): { x: number; y: number } {
  const cx = (cellX(cell) - (layout.w - 1) / 2) * CELL;
  const cy = (cellY(cell) - (layout.h - 1) / 2) * CELL;
  if (side === 'n') return { x: cx, y: cy - CELL / 2 };
  if (side === 's') return { x: cx, y: cy + CELL / 2 };
  if (side === 'w') return { x: cx - CELL / 2, y: cy };
  return { x: cx + CELL / 2, y: cy };
}

/**
 * Active cells/sides a content port covers after the part's rotation.
 *
 * Home Rework M0: omitting `cell` is ONE logical port on that side of the footprint, not one per
 * footprint cell. With a 2×2 machine that keeps a side's connection deterministic and
 * prevents ports multiplying as footprints grow. Explicit `cell` coordinates add more.
 */
function portTargets(a: PartAnchor, port: { side: PortSide; cell?: { x: number; y: number } }): { cell: number; side: PortSide }[] {
  const side = rotatePortSide(port.side, a.rot);
  if (port.cell) return [{ cell: anchorLocalCell(a, port.cell.x, port.cell.y), side }];
  // One anchor cell per side in the rotated footprint: n/w -> top-left, e -> top-right,
  // s -> bottom-left. (1×1 parts make all four the same cell.)
  const cell = side === 'e' ? cellIndex(a.x + a.fp.w - 1, a.y)
    : side === 's' ? cellIndex(a.x, a.y + a.fp.h - 1)
    : cellIndex(a.x, a.y);
  return [{ cell, side }];
}

export function buildTopology(layout: Layout, rev = 0): NetworkTopology {
  const ports: NetPort[] = [];
  const byCellSide = new Map<string, NetPort[]>();
  const anchorsWithPorts: Record<NetMedia, number[]> = { power: [], heat: [], fuel: [] };
  for (const media of NET_MEDIA) anchorsWithPorts[media] = [];

  for (const a of layout.anchors) {
    for (const media of NET_MEDIA) {
      if ((a.def.ports ?? []).some((p) => p.media === media)) anchorsWithPorts[media].push(a.idx);
    }
    for (const p of a.def.ports ?? []) {
      for (const t of portTargets(a, p)) {
        const pt = portPoint(layout, t.cell, t.side);
        const port: NetPort = { idx: a.idx, media: p.media, dir: p.dir, cell: t.cell, side: t.side, x: pt.x, y: pt.y, connected: false };
        ports.push(port);
        const key = `${t.cell}|${t.side}`;
        const list = byCellSide.get(key);
        if (list) list.push(port); else byCellSide.set(key, [port]);
      }
    }
  }

  const joints: NetJoint[] = [];
  const seenJoint = new Set<string>();
  const addJointsBetween = (cellA: number, cellB: number, sideA: PortSide, sideB: PortSide) => {
    const ownerA = layout.occupancy.get(cellA);
    const ownerB = layout.occupancy.get(cellB);
    if (ownerA === undefined || ownerB === undefined || ownerA === ownerB) return;
    const pa = byCellSide.get(`${cellA}|${sideA}`);
    const pb = byCellSide.get(`${cellB}|${sideB}`);
    if (!pa || !pb) return;
    for (const a of pa) for (const b of pb) {
      if (a.media !== b.media || !dirCompatible(a.dir, b.dir)) continue;
      const key = `${a.media}|${Math.min(a.idx, b.idx)}|${Math.max(a.idx, b.idx)}|${cellA}|${sideA}`;
      if (seenJoint.has(key)) continue;
      seenJoint.add(key);
      const mid = portPoint(layout, cellA, sideA);
      const joint: NetJoint = {
        media: a.media, a: a.idx, b: b.idx,
        ax: cellX(cellA), ay: cellY(cellA), bx: cellX(cellB), by: cellY(cellB),
        side: sideA, dirA: a.dir, dirB: b.dir, x: mid.x, y: mid.y,
      };
      joints.push(joint);
      a.connected = true; b.connected = true;
    }
  };

  for (let y = 0; y < layout.h; y++) for (let x = 0; x < layout.w; x++) {
    const cell = cellIndex(x, y);
    if (x + 1 < layout.w) addJointsBetween(cell, cellIndex(x + 1, y), 'e', 'w');
    if (y + 1 < layout.h) addJointsBetween(cell, cellIndex(x, y + 1), 's', 'n');
  }

  const components: Record<NetMedia, NetComponent[]> = { power: [], heat: [], fuel: [] };
  const componentOf: Record<NetMedia, Map<number, number>> = { power: new Map(), heat: new Map(), fuel: new Map() };
  const connected: Record<NetMedia, Set<number>> = { power: new Set(), heat: new Set(), fuel: new Set() };
  for (const j of joints) { connected[j.media].add(j.a); connected[j.media].add(j.b); }

  for (const media of NET_MEDIA) {
    const anchors = anchorsWithPorts[media];
    const parent = new Map<number, number>();
    for (const a of anchors) parent.set(a, a);
    const find = (a: number): number => {
      let r = a;
      while (parent.get(r) !== r) r = parent.get(r)!;
      let c = a;
      while (parent.get(c) !== r) { const n = parent.get(c)!; parent.set(c, r); c = n; }
      return r;
    };
    const union = (a: number, b: number) => {
      if (!parent.has(a) || !parent.has(b)) return;
      const ra = find(a), rb = find(b);
      if (ra !== rb) parent.set(rb, ra);
    };
    for (const j of joints) if (j.media === media) union(j.a, j.b);
    const groups = new Map<number, number[]>();
    for (const a of anchors) {
      const r = find(a);
      const list = groups.get(r);
      if (list) list.push(a); else groups.set(r, [a]);
    }
    const comps: NetComponent[] = [];
    for (const list of groups.values()) {
      list.sort((a, b) => a - b);
      const comp: NetComponent = {
        id: `${media}:${list[0]}`,
        media,
        anchors: list,
        joints: joints.filter((j) => j.media === media && list.includes(j.a) && list.includes(j.b)),
      };
      const ci = comps.length;
      comps.push(comp);
      for (const a of list) componentOf[media].set(a, ci);
    }
    comps.sort((a, b) => a.id.localeCompare(b.id));
    // Re-index after sorting.
    componentOf[media].clear();
    comps.forEach((c, i) => { for (const a of c.anchors) componentOf[media].set(a, i); });
    components[media] = comps;
  }

  return { rev, w: layout.w, h: layout.h, components, componentOf, connected, ports, joints };
}

/** Configured capacity of a stored medium on a part, or 0. */
export function bufferCapacity(def: ModuleDef, media: 'fuel' | 'heat'): number {
  const b: BufferDef | undefined = def.buffers?.[media];
  return b && Number.isFinite(b.capacity) && b.capacity > 0 ? b.capacity : 0;
}

export function initialBuffer(def: ModuleDef, media: 'fuel' | 'heat'): number {
  const b = def.buffers?.[media];
  if (!b) return 0;
  const frac = Number.isFinite(b.initial) ? Math.max(0, Math.min(1, b.initial ?? 0)) : 0;
  return bufferCapacity(def, media) * frac;
}

export interface BufferEntry { id: string; fuel?: number; heat?: number }
export type BufferTable = Record<number, BufferEntry>;

/** Ensure every fitted buffer part has a buffer entry, drop stale ones, and clamp values. */
export function sanitizeBuffers(layout: Layout, table: BufferTable): void {
  const present = new Set<number>();
  for (const a of layout.anchors) {
    const caps = { fuel: bufferCapacity(a.def, 'fuel'), heat: bufferCapacity(a.def, 'heat') };
    if (!caps.fuel && !caps.heat) continue;
    present.add(a.idx);
    let entry = table[a.idx];
    if (!entry || entry.id !== a.def.id) {
      entry = { id: a.def.id };
      if (caps.fuel) entry.fuel = initialBuffer(a.def, 'fuel');
      if (caps.heat) entry.heat = initialBuffer(a.def, 'heat');
      table[a.idx] = entry;
    }
    for (const media of ['fuel', 'heat'] as const) {
      if (!caps[media]) { delete entry[media]; continue; }
      const raw = entry[media];
      const v = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
      entry[media] = Math.max(0, Math.min(caps[media], v));
    }
  }
  for (const k of Object.keys(table)) {
    const idx = Number(k);
    if (!present.has(idx)) delete table[idx];
  }
}

/** Capacity and stored totals for one component of a buffered medium. */
export function componentBufferTotals(media: 'fuel' | 'heat', comp: NetComponent, layout: Layout, table: BufferTable): { stored: number; capacity: number } {
  let stored = 0, capacity = 0;
  for (const idx of comp.anchors) {
    const a = layout.anchorByIdx.get(idx);
    if (!a) continue;
    capacity += bufferCapacity(a.def, media);
    const e = table[idx];
    if (e && e.id === a.def.id) stored += e[media] ?? 0;
  }
  return { stored, capacity };
}

/** Add `amount` of a medium to the buffers in a component; returns how much fit. */
export function fillComponent(
  media: 'fuel' | 'heat', comp: NetComponent, layout: Layout, table: BufferTable, amount: number,
): number {
  let left = Math.max(0, amount);
  // Fill the largest stores first (tanks before small machine buffers) for stable contents.
  const parts = comp.anchors
    .map((idx) => ({ idx, a: layout.anchorByIdx.get(idx), cap: layout.anchorByIdx.get(idx) ? bufferCapacity(layout.anchorByIdx.get(idx)!.def, media) : 0 }))
    .filter((p) => p.a && p.cap > 0)
    .sort((x, y) => y.cap - x.cap || x.idx - y.idx);
  for (const p of parts) {
    if (left <= 0) break;
    const e = table[p.idx];
    if (!e) continue;
    const cur = e[media] ?? 0;
    const room = Math.max(0, p.cap - cur);
    const add = Math.min(room, left);
    if (add > 0) { e[media] = cur + add; left -= add; }
  }
  return amount - left;
}

/** Remove up to `amount` of a medium from the buffers in a component; returns how much was removed. */
export function drainComponent(
  media: 'fuel' | 'heat', comp: NetComponent, layout: Layout, table: BufferTable, amount: number,
): number {
  let left = Math.max(0, amount);
  const parts = comp.anchors
    .map((idx) => ({ idx, a: layout.anchorByIdx.get(idx), cap: layout.anchorByIdx.get(idx) ? bufferCapacity(layout.anchorByIdx.get(idx)!.def, media) : 0 }))
    .filter((p) => p.a && p.cap > 0)
    .sort((x, y) => x.cap - y.cap || x.idx - y.idx);
  let taken = 0;
  for (const p of parts) {
    if (left <= 0) break;
    const e = table[p.idx];
    if (!e) continue;
    const cur = e[media] ?? 0;
    const take = Math.min(cur, left);
    if (take > 0) { e[media] = cur - take; left -= take; taken += take; }
  }
  return taken;
}

// ---------------------------------------------------------------- live summary shapes

export type NetSeverity = 'ok' | 'warn' | 'bad' | 'idle';

export interface NetworkPartStatus {
  media: NetMedia;
  /** 0..1 multiplier applied to the part's work (1 = full operation, 0 = starved/off). */
  factor: number;
  /** Short, direct player-facing line. */
  status: string;
  severity: NetSeverity;
  stored?: number;
  capacity?: number;
  demand?: number;
  supply?: number;
}

export interface NetworkComponentView {
  id: string;
  media: NetMedia;
  anchors: number[];
  joints: NetJoint[];
  supply: number;
  demand: number;
  stored: number;
  capacity: number;
  throttle: number;
  bottleneck: string;
  bottleneckIdx: number | null;
}

export interface NetworkMediaSummary {
  media: NetMedia;
  supply: number;
  demand: number;
  stored: number;
  capacity: number;
  throttle: number;
  bottleneck: string;
  bottleneckIdx: number | null;
  components: NetworkComponentView[];
}

export interface NetworkSummary {
  /** Per anchor cell idx, per medium. Absent means legacy/no network annotation. */
  parts: Record<number, Partial<Record<NetMedia, NetworkPartStatus>>>;
  power: NetworkMediaSummary;
  heat: NetworkMediaSummary;
  fuel: NetworkMediaSummary;
}

function emptyMedia(media: NetMedia): NetworkMediaSummary {
  return { media, supply: 0, demand: 0, stored: 0, capacity: 0, throttle: 1, bottleneck: '', bottleneckIdx: null, components: [] };
}

export function emptyNetworkSummary(): NetworkSummary {
  return { parts: {}, power: emptyMedia('power'), heat: emptyMedia('heat'), fuel: emptyMedia('fuel') };
}
