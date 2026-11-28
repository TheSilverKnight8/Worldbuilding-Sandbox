import type { RegionLayer, WorldDoc } from '../world/types';
import { cellShapes } from './cells';
import type { Graph } from './graph';
import type { NoisyEdges } from './noisy';

// Region overlays (Stage 9, Caleb): nations, cultures and factions painted by hand on land,
// polygon by polygon, each overlay on its own. Drawn as Nortantis does: a light wash of each
// region's color (a little stronger in a band just inside its edge) and a line along the borders
// between regions, following the same wiggly polygon edges as the coast. Several overlays can
// be shown at once (Caleb left how they combine to the builder): each overlay's borders have
// their own line (nations solid, cultures dashed, factions dotted), and the washes are lighter
// the more overlays are shown, so their colors blend.

/** A region overlay as drawn: each region's shape and color, and the borders between regions. */
export interface RegionDrawing {
  layer: RegionLayer;
  shapes: { slot: number; color: string; path: Path2D }[];
  borders: Path2D;
}

function reversed(p: Float32Array) {
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 2) {
    out[i] = p[p.length - 2 - i];
    out[i + 1] = p[p.length - 1 - i];
  }
  return out;
}

/** Adds a chain of edges (each with its direction) to a path, as one line. */
function addChain(path: Path2D, noisy: NoisyEdges, edges: number[], forward: boolean[], close: boolean) {
  edges.forEach((e, k) => {
    const p = forward[k] ? noisy.get(e) : reversed(noisy.get(e));
    if (k === 0) path.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) path.lineTo(p[i], p[i + 1]);
  });
  if (close) path.closePath();
}

/**
 * Chains edges into lines: from each end (a corner where one or three of them meet) to the next,
 * then the loops that are left. Returns each chain's edges and the way each runs.
 */
function chains(g: Graph, edges: number[]) {
  const at = new Map<number, number[]>();
  for (const e of edges)
    for (const v of [g.edges[e * 4], g.edges[e * 4 + 1]]) {
      let l = at.get(v);
      if (!l) at.set(v, (l = []));
      l.push(e);
    }
  const used = new Set<number>();
  const out: { edges: number[]; forward: boolean[]; closed: boolean }[] = [];
  const walk = (start: number, from: number) => {
    const list: number[] = [];
    const fwd: boolean[] = [];
    let v = from;
    let e = start;
    for (let guard = 0; guard < edges.length + 1; guard++) {
      used.add(e);
      const f = g.edges[e * 4] === v;
      list.push(e);
      fwd.push(f);
      const end = f ? g.edges[e * 4 + 1] : g.edges[e * 4];
      const next = at.get(end)!;
      if (next.length !== 2) break;
      const n = next[0] === e ? next[1] : next[0];
      if (used.has(n)) break;
      v = end;
      e = n;
    }
    const last = list[list.length - 1];
    const endV = fwd[fwd.length - 1] ? g.edges[last * 4 + 1] : g.edges[last * 4];
    out.push({ edges: list, forward: fwd, closed: endV === from && list.length > 2 });
  };
  for (const [v, l] of at) if (l.length !== 2) for (const e of l) if (!used.has(e)) walk(e, v);
  for (const e of edges) if (!used.has(e)) walk(e, g.edges[e * 4]);
  return out;
}

/** An overlay as drawn: `values` (a slot per cell), `colors` (a color per slot, null for none). Only land counts. */
export function regionDrawing(layer: RegionLayer, g: Graph, noisy: NoisyEdges, land: Uint8Array, values: Uint16Array, colors: (string | null)[]): RegionDrawing {
  const of = (c: number) => (c >= 0 && land[c] ? values[c] : 0);
  // Each region's outline (where it meets anything else, the sea and the map's edge included), and the borders between regions on land.
  const outline = new Map<number, number[]>();
  const borders: number[] = [];
  for (let e = 0; e < g.edgeCount; e++) {
    const a = of(g.edges[e * 4 + 2]);
    const b = of(g.edges[e * 4 + 3]);
    if (a === b) continue;
    for (const s of [a, b]) {
      if (!s) continue;
      let l = outline.get(s);
      if (!l) outline.set(s, (l = []));
      l.push(e);
    }
    const ca = g.edges[e * 4 + 2];
    const cb = g.edges[e * 4 + 3];
    if (cb >= 0 && land[ca] && land[cb]) borders.push(e);
  }
  const shapes: RegionDrawing['shapes'] = [];
  for (const [slot, edges] of outline) {
    const color = colors[slot];
    if (!color) continue;
    const path = new Path2D();
    for (const ch of chains(g, edges)) addChain(path, noisy, ch.edges, ch.forward, true);
    shapes.push({ slot, color, path });
  }
  const borderPath = new Path2D();
  for (const ch of chains(g, borders)) addChain(borderPath, noisy, ch.edges, ch.forward, ch.closed);
  return { layer, shapes, borders: borderPath };
}

// ---------------------------------------------------------------- territory

const areas = new WeakMap<Graph, Float64Array>();

/** Each cell's area in map units². */
export function cellAreas(g: Graph): Float64Array {
  let a = areas.get(g);
  if (a) return a;
  const s = cellShapes(g);
  a = new Float64Array(g.cellCount);
  for (let c = 0; c < g.cellCount; c++) {
    let sum = 0;
    for (let i = s.start[c]; i < s.start[c + 1]; i += 2) {
      const j = i + 2 < s.start[c + 1] ? i + 2 : s.start[c];
      sum += s.coords[i] * s.coords[j + 1] - s.coords[j] * s.coords[i + 1];
    }
    a[c] = Math.abs(sum) / 2;
  }
  areas.set(g, a);
  return a;
}

/** The land painted for an entry in an overlay, in km² (shown, not stored). Null if the world has no map. */
export function territory(doc: WorldDoc, data: { graph: Graph; land: Uint8Array; regions: Record<RegionLayer, Uint16Array> } | null, layer: RegionLayer, entryId: string): number | null {
  const map = doc.map;
  if (!map || !data) return null;
  const slot = map.regions[layer].slots.indexOf(entryId);
  if (slot <= 0) return 0;
  const a = cellAreas(data.graph);
  const v = data.regions[layer];
  let sum = 0;
  for (let c = 0; c < v.length; c++) if (v[c] === slot && data.land[c]) sum += a[c];
  const k = map.widthKm / map.width;
  return sum * k * k;
}

/** The overlay an entry kind is painted on. */
export const layerOf = (kind: string): RegionLayer | null => (kind === 'nation' || kind === 'culture' || kind === 'faction' ? kind : null);

/**
 * The middle of each painted region in an overlay (for the diplomacy web, Caleb: each sits at
 * the middle of its painted region): the painted polygon nearest the region's center of area, so
 * it always falls on the region even when it is curved or in pieces. By entry ID.
 */
export function regionMiddles(map: { regions: Record<RegionLayer, { slots: (string | null)[] }> }, data: { graph: Graph; land: Uint8Array; regions: Record<RegionLayer, Uint16Array> }, layer: RegionLayer): Map<string, [number, number]> {
  const g = data.graph;
  const a = cellAreas(g);
  const v = data.regions[layer];
  const sum = new Map<number, [number, number, number]>();
  for (let c = 0; c < v.length; c++) {
    const s = v[c];
    if (!s || !data.land[c]) continue;
    const t = sum.get(s) ?? [0, 0, 0];
    t[0] += g.centers[c * 2] * a[c];
    t[1] += g.centers[c * 2 + 1] * a[c];
    t[2] += a[c];
    sum.set(s, t);
  }
  const best = new Map<number, { c: number; d: number }>();
  for (let c = 0; c < v.length; c++) {
    const s = v[c];
    if (!s || !data.land[c]) continue;
    const t = sum.get(s)!;
    const d = Math.hypot(g.centers[c * 2] - t[0] / t[2], g.centers[c * 2 + 1] - t[1] / t[2]);
    const b = best.get(s);
    if (!b || d < b.d) best.set(s, { c, d });
  }
  const out = new Map<string, [number, number]>();
  for (const [s, { c }] of best) {
    const id = map.regions[layer].slots[s];
    if (id) out.set(id, [g.centers[c * 2], g.centers[c * 2 + 1]]);
  }
  return out;
}
