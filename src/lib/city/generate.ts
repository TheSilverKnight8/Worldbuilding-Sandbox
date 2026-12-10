import { Delaunay } from 'd3-delaunay';
import { chaikin, displace } from '../map/art/ink';
import { newId } from '../ids';
import { seededRandom } from '../rng';
import { pickColor } from '../world/colors';
import type { CityBuilding, CityDistrict, CityLandmark, CityField, CityGround, CityMap, CityStreet, CityTree, CityWall, CityWater, SettlementKind } from '../world/types';
import { area2, areaOf, centroid, clipHalf, clockwise, compassOfStep, insetSides, inside, lineDist, sizeAcross, squarish, stepOf, type Labelled, type P } from './geometry';
import { LANDMARK_PICTURES, type LandmarkPicture } from './landmarks';
import { type CityPlace } from './place';

// Laying out a city map (format 15, Caleb: generated, then edited by hand). Our own code, using
// the general techniques of town generators such as Watabou's Medieval Fantasy City Generator
// (a style and technique reference only: none of its code is used): the ground is cut into
// patches (Voronoi polygons, smaller toward the middle); the patches inside the town's edge are
// its wards, with streets between them, cut into lots and built on along the streets; those
// outside are fields and woods, with the roads running out between them. Everything is in
// meters, from the map's top-left corner, with north up. The result is stored as it is made
// (nothing here runs again on a kept city map).

/** Built-up people per hectare in a town: the builder's working figure, not from a checked source (see docs/decisions.md). */
export const PEOPLE_PER_HECTARE = 150;
/** People per hectare in a village, whose houses stand in gardens; and round a castle. */
export const VILLAGE_PEOPLE_PER_HECTARE = 40;
export const CASTLE_PEOPLE_PER_HECTARE = 60;

/** Street widths in meters: roads through the town and out of it, streets, and lanes (the builder's picks). */
export const ROAD_WIDTH = 8;
export const STREET_WIDTH = 5;
export const LANE_WIDTH = 3;
/** A town wall's thickness, in meters. */
export const WALL_WIDTH = 3.5;

/** What a city map is laid out from. */
export interface CityInput {
  place: CityPlace;
  /** The water brought to the town (Caleb: chosen when it is made). */
  water: CityWater[];
  /** The map's side, in meters (it is square). */
  size: number;
  seed: number;
}

/** A city map as laid out, before it is kept (its ID, settlement and date are added then). */
export type CityLayout = Omit<CityMap, 'id' | 'settlement' | 'createdAt'>;

const peoplePerHectare = (kind: SettlementKind) => (kind === 'village' || kind === 'farm' ? VILLAGE_PEOPLE_PER_HECTARE : kind === 'castle' ? CASTLE_PEOPLE_PER_HECTARE : PEOPLE_PER_HECTARE);

/** The radius of a settlement's built-up area, in meters, from its kind and population. */
export function townRadius(kind: SettlementKind, population: number) {
  const ha = Math.max(1, population) / peoplePerHectare(kind);
  return Math.max(30, Math.sqrt((ha * 10000) / Math.PI));
}

/** The map's side a settlement is shown on at first, in meters (Caleb: closer in, the town filling more of the map). */
export function defaultSize(kind: SettlementKind, population: number) {
  const s = townRadius(kind, population) * 2.6;
  return Math.max(300, Math.round(s / 50) * 50);
}

/** The sizes the maker offers, in meters: from half the first size to three times it. */
export function sizeRange(kind: SettlementKind, population: number) {
  const d = defaultSize(kind, population);
  return { min: Math.max(200, Math.round(d / 2 / 50) * 50), max: Math.round((d * 3) / 50) * 50, step: 50, initial: d };
}

// ---------------------------------------------------------------- small tools

type Rand = () => number;

/** Smooth random values on a grid over [0, n] by [0, n]. */
function valueNoise(rand: Rand, n: number) {
  const g = new Float32Array((n + 2) * (n + 2));
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return (u: number, v: number) => {
    const x = Math.max(0, Math.min(n, u));
    const y = Math.max(0, Math.min(n, v));
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = x - x0;
    const ty = y - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const at = (i: number, j: number) => g[j * (n + 2) + i];
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
}

/** A line made rough between its points (midpoint displacement). */
function roughen(pts: P[], rough: number, depth: number, rand: Rand): P[] {
  const out: P[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) displace(rand, pts[i - 1], pts[i], rough, depth, out);
  return out;
}

/** A grid over the map telling land (0), sea or lake (1) and river (2). */
class WaterMask {
  readonly cols: number;
  readonly rows: number;
  readonly data: Uint8Array;
  constructor(
    readonly size: number,
    readonly res: number,
  ) {
    this.cols = Math.ceil(size / res);
    this.rows = this.cols;
    this.data = new Uint8Array(this.cols * this.rows);
  }
  at(x: number, y: number) {
    const i = Math.min(this.cols - 1, Math.max(0, Math.floor(x / this.res)));
    const j = Math.min(this.rows - 1, Math.max(0, Math.floor(y / this.res)));
    return this.data[j * this.cols + i];
  }
  fillPolygon(pts: P[], v: number) {
    const xs: number[] = [];
    for (let j = 0; j < this.rows; j++) {
      const y = (j + 0.5) * this.res;
      xs.length = 0;
      for (let i = 0, k = pts.length - 1; i < pts.length; k = i++) {
        const [x0, y0] = pts[k];
        const [x1, y1] = pts[i];
        if (y0 > y !== y1 > y) xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const a = Math.max(0, Math.ceil(xs[k] / this.res - 0.5));
        const b = Math.min(this.cols - 1, Math.floor(xs[k + 1] / this.res - 0.5));
        for (let i = a; i <= b; i++) this.data[j * this.cols + i] = v;
      }
    }
  }
  fillLine(pts: P[], r: number, v: number) {
    for (let s = 1; s < pts.length; s++) {
      const [ax, ay] = pts[s - 1];
      const [bx, by] = pts[s];
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - r) / this.res));
      const i1 = Math.min(this.cols - 1, Math.floor((Math.max(ax, bx) + r) / this.res));
      const j0 = Math.max(0, Math.floor((Math.min(ay, by) - r) / this.res));
      const j1 = Math.min(this.rows - 1, Math.floor((Math.max(ay, by) + r) / this.res));
      const dx = bx - ax;
      const dy = by - ay;
      const l = dx * dx + dy * dy || 1;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const k = j * this.cols + i;
          if (this.data[k]) continue;
          const px = (i + 0.5) * this.res;
          const py = (j + 0.5) * this.res;
          const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l));
          if (Math.hypot(px - ax - dx * t, py - ay - dy * t) <= r) this.data[k] = v;
        }
    }
  }
}

/** A binary heap of (cost, value) pairs, cheapest first. */
class Heap {
  private costs: number[] = [];
  private values: number[] = [];
  get size() {
    return this.costs.length;
  }
  push(cost: number, value: number) {
    const c = this.costs;
    const v = this.values;
    let i = c.length;
    c.push(cost);
    v.push(value);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p] <= cost) break;
      c[i] = c[p];
      v[i] = v[p];
      i = p;
    }
    c[i] = cost;
    v[i] = value;
  }
  pop(): [number, number] {
    const c = this.costs;
    const v = this.values;
    const top: [number, number] = [c[0], v[0]];
    const lc = c.pop()!;
    const lv = v.pop()!;
    if (c.length) {
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        if (l >= c.length) break;
        const r = l + 1;
        const m = r < c.length && c[r] < c[l] ? r : l;
        if (c[m] >= lc) break;
        c[i] = c[m];
        v[i] = v[m];
        i = m;
      }
      c[i] = lc;
      v[i] = lv;
    }
    return top;
  }
}

// ---------------------------------------------------------------- the patches

type CellKind = 'water' | 'inner' | 'plaza' | 'citadel' | 'outer';

interface Patches {
  sites: P[];
  vertices: P[];
  /** Each cell's corners (vertex indices, clockwise on screen) and the edge along each of its sides. */
  rings: number[][];
  sides: number[][];
  /** Each edge: its two corners and the cells on either side (-1 at the map's edge). */
  edgeA: number[];
  edgeB: number[];
  edgeL: number[];
  edgeR: number[];
  /** The edges at each corner. */
  at: number[][];
}

/** Points over the map, closer together toward the town's middle, then evened out a little. */
function scatter(S: number, R: number, b: number, rand: Rand): P[] {
  const C = S / 2;
  const spacing = (r: number) => (r < R ? b * (0.8 + 0.35 * (r / R)) : Math.min(Math.max(b * 4, 170), b * 1.15 + (r - R) * 0.5));
  const rMax = Math.hypot(C, C) + b * 2;
  // How many points fall within each radius, a meter at a time; the n-th point goes where that reaches n.
  const pts: P[] = [[C + (rand() - 0.5) * b * 0.2, C + (rand() - 0.5) * b * 0.2]];
  const golden = Math.PI * (3 - Math.sqrt(5));
  let count = 0;
  let k = 1;
  const turn = rand() * Math.PI * 2;
  for (let r = 0.5; r < rMax; r += 0.5) {
    const s = spacing(r);
    count += (2 * Math.PI * r * 0.5) / (s * s * 0.866);
    while (count >= k) {
      const a = turn + k * golden;
      const j = s * 0.28;
      const x = C + Math.cos(a) * r + (rand() - 0.5) * j * 2;
      const y = C + Math.sin(a) * r + (rand() - 0.5) * j * 2;
      if (x > -b && y > -b && x < S + b && y < S + b) pts.push([Math.min(S - 0.5, Math.max(0.5, x)), Math.min(S - 0.5, Math.max(0.5, y))]);
      k++;
    }
  }
  // Evened out (Lloyd's relaxation) in and round the town only, so the fields stay larger.
  for (let pass = 0; pass < 2; pass++) {
    const v = Delaunay.from(pts).voronoi([0, 0, S, S]);
    for (let i = 0; i < pts.length; i++) {
      if (Math.hypot(pts[i][0] - C, pts[i][1] - C) > R * 1.3) continue;
      const poly = v.cellPolygon(i);
      if (!poly) continue;
      const c = centroid(poly.slice(0, -1) as P[]);
      pts[i] = [(pts[i][0] + c[0]) / 2, (pts[i][1] + c[1]) / 2];
    }
  }
  return pts;
}

/** The patches: Voronoi cells of the points, with their shared corners and edges worked out. */
function patchesOf(sites: P[], S: number): Patches {
  const vor = Delaunay.from(sites).voronoi([0, 0, S, S]);
  const vertices: P[] = [];
  const index = new Map<string, number>();
  const Q = 0.02;
  const vertexOf = (x: number, y: number) => {
    const qx = Math.round(x / Q);
    const qy = Math.round(y / Q);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const v = index.get(`${qx + dx},${qy + dy}`);
        if (v !== undefined) return v;
      }
    const v = vertices.length;
    vertices.push([x, y]);
    index.set(`${qx},${qy}`, v);
    return v;
  };
  const rings: number[][] = [];
  for (let i = 0; i < sites.length; i++) {
    const poly = vor.cellPolygon(i);
    if (!poly) {
      rings.push([]);
      continue;
    }
    let pts = poly.slice(0, -1) as P[];
    pts = clockwise(pts);
    const ring: number[] = [];
    for (const p of pts) {
      const v = vertexOf(p[0], p[1]);
      if (ring[ring.length - 1] !== v && ring[0] !== v) ring.push(v);
    }
    rings.push(ring.length >= 3 ? ring : []);
  }
  const edgeA: number[] = [];
  const edgeB: number[] = [];
  const edgeL: number[] = [];
  const edgeR: number[] = [];
  const edgeIndex = new Map<string, number>();
  const sides: number[][] = rings.map(() => []);
  rings.forEach((ring, c) => {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      let e = edgeIndex.get(key);
      if (e === undefined) {
        e = edgeA.length;
        edgeIndex.set(key, e);
        edgeA.push(a);
        edgeB.push(b);
        edgeL.push(c);
        edgeR.push(-1);
      } else edgeR[e] = c;
      sides[c].push(e);
    }
  });
  const at: number[][] = vertices.map(() => []);
  for (let e = 0; e < edgeA.length; e++) {
    at[edgeA[e]].push(e);
    at[edgeB[e]].push(e);
  }
  return { sites, vertices, rings, sides, edgeA, edgeB, edgeL, edgeR, at };
}

const otherCell = (p: Patches, e: number, c: number) => (p.edgeL[e] === c ? p.edgeR[e] : p.edgeL[e]);
const otherEnd = (p: Patches, e: number, v: number) => (p.edgeA[e] === v ? p.edgeB[e] : p.edgeA[e]);

/**
 * Edges joined into lines: each line runs on through a corner along the straightest edge of the
 * set left there, and stops where none turns less than `maxTurn` degrees.
 */
function chainEdges(p: Patches, edges: Iterable<number>, maxTurn = 50): number[][] {
  const set = new Set(edges);
  const used = new Set<number>();
  const deg = (v: number) => p.at[v].filter((e) => set.has(e)).length;
  const dir = (a: number, b: number) => Math.atan2(p.vertices[b][1] - p.vertices[a][1], p.vertices[b][0] - p.vertices[a][0]);
  const walk = (v0: number, e0: number) => {
    const seq = [v0];
    let v = v0;
    let e = e0;
    for (;;) {
      used.add(e);
      const w = otherEnd(p, e, v);
      seq.push(w);
      const heading = dir(v, w);
      let best = -1;
      let bestTurn = maxTurn;
      for (const f of p.at[w]) {
        if (!set.has(f) || used.has(f)) continue;
        const x = otherEnd(p, f, w);
        let t = Math.abs(dir(w, x) - heading) * (180 / Math.PI);
        if (t > 180) t = 360 - t;
        if (t < bestTurn) {
          bestTurn = t;
          best = f;
        }
      }
      if (best < 0) break;
      v = w;
      e = best;
    }
    return seq;
  };
  const out: number[][] = [];
  const ordered = [...set];
  for (const e of ordered) {
    if (used.has(e)) continue;
    // Lines start at their loose ends where they have one.
    const a = p.edgeA[e];
    const b = p.edgeB[e];
    if (deg(a) === 1) out.push(walk(a, e));
    else if (deg(b) === 1) out.push(walk(b, e));
  }
  for (const e of ordered) if (!used.has(e)) out.push(walk(p.edgeA[e], e));
  return out;
}

// ---------------------------------------------------------------- the layout

/** Names for districts, after the ones that come from what is there (the market, the harbor and so on). */
const DISTRICT_NAMES = [
  'Old Town',
  'Temple Quarter',
  'Craftsmen’s Quarter',
  'Merchants’ Quarter',
  'Weavers’ Quarter',
  'Tanners’ Quarter',
  'Smiths’ Quarter',
  'New Town',
  'Guild Quarter',
  'Scholars’ Quarter',
  'Potters’ Quarter',
  'Low Town',
];

const DENSE: SettlementKind[] = ['town', 'city', 'walled-city', 'port', 'ruins'];

/** Lays out a city map. The same input always gives the same layout (apart from its records' IDs). */
export function generateCity(input: CityInput): CityLayout {
  const { place, water: chosen, seed } = input;
  const S = input.size;
  const rand = seededRandom(seed);
  const kind = place.kind;
  const population = place.population;
  const R = townRadius(kind, population);
  const C: P = [S / 2, S / 2];
  const dense = DENSE.includes(kind);
  const ruins = kind === 'ruins';
  // Ruins have a town wall too (Caleb), broken.
  const walled = kind === 'walled-city' || ruins;
  // Blocks: the wards between streets, in meters across.
  const b = kind === 'farm' ? 45 : Math.max(dense ? 48 : 40, Math.min(85, R * 0.28));

  // ---- Water brought to the town.
  const ground: CityGround = { elevation: { cols: 2, rows: 2, values: [0, 0, 0, 0] }, water: [], rivers: [], color: place.groundColor ?? '#a9c070' };
  const shores: P[][] = [];
  for (const w of chosen) {
    const u = stepOf(w.side);
    const v: P = [-u[1], u[0]];
    if (w.kind === 'river') {
      // Across the side it is on, running the way it runs (along the town's side, not into it).
      let f = stepOf(w.flow ?? w.side + 90);
      const dot = f[0] * u[0] + f[1] * u[1];
      f = [f[0] - u[0] * dot, f[1] - u[1] * dot];
      const fl = Math.hypot(f[0], f[1]);
      f = fl > 0.3 ? [f[0] / fl, f[1] / fl] : v;
      const dr = Math.min(S * 0.4, R * (0.15 + rand() * 0.45));
      const L = S * 1.2;
      const a1 = R * (0.12 + rand() * 0.1);
      const l1 = R * (1.8 + rand()) + S * 0.2;
      const p1 = rand() * Math.PI * 2;
      const a2 = R * 0.05;
      const l2 = R * 0.7 + 40;
      const p2 = rand() * Math.PI * 2;
      const pts: P[] = [];
      for (let i = 0; i <= 48; i++) {
        const t = -L + (2 * L * i) / 48;
        const side = a1 * Math.sin((t / l1) * Math.PI * 2 + p1) + a2 * Math.sin((t / l2) * Math.PI * 2 + p2);
        pts.push([C[0] + u[0] * (dr + side) + f[0] * t, C[1] + u[1] * (dr + side) + f[1] * t]);
      }
      const line = chaikin(pts, 2).filter((p) => p[0] > -S * 0.2 && p[1] > -S * 0.2 && p[0] < S * 1.2 && p[1] < S * 1.2);
      if (line.length >= 2) ground.rivers.push({ points: line.map((p) => [round1(p[0]), round1(p[1])]), width: Math.max(4, w.width ?? 30) });
      continue;
    }
    // A coast or a lake shore across the side it is on, the town reaching it.
    const port = kind === 'port';
    const d = Math.min(S * 0.42, R * (port ? 0.45 + rand() * 0.2 : w.kind === 'lake' ? 0.6 + rand() * 0.3 : 0.55 + rand() * 0.3));
    const L = S * 1.3;
    const curve = w.kind === 'lake' ? 1 / (S * (1.2 + rand() * 1.5)) : (rand() - 0.5) / (S * 2.5);
    const amp = (w.kind === 'lake' ? 0.06 : 0.12) * Math.max(R, 80);
    const wav = S * (0.5 + rand() * 0.5);
    const ph = rand() * Math.PI * 2;
    const base: P[] = [];
    for (let i = 0; i <= 24; i++) {
      const t = -L + (2 * L * i) / 24;
      const off = (curve * t * t) / 2 + amp * Math.sin((t / wav) * Math.PI * 2 + ph);
      base.push([C[0] + u[0] * (d + off) + v[0] * t, C[1] + u[1] * (d + off) + v[1] * t]);
    }
    const shore = roughen(base, 0.16, 5, rand);
    const far = d + S * 3;
    const poly: P[] = [...shore, [C[0] + u[0] * far + v[0] * L, C[1] + u[1] * far + v[1] * L], [C[0] + u[0] * far - v[0] * L, C[1] + u[1] * far - v[1] * L]];
    shores.push(shore);
    ground.water.push({ kind: w.kind, points: poly.map((p) => [round1(p[0]), round1(p[1])]) });
  }
  const mask = new WaterMask(S, Math.max(1, S / 1200));
  for (const w of ground.water) mask.fillPolygon(w.points, 1);
  for (const r of ground.rivers) mask.fillLine(r.points, r.width / 2 + 1.5, 2);
  const isSea = (x: number, y: number) => mask.at(x, y) === 1;
  const isWet = (x: number, y: number) => mask.at(x, y) !== 0;

  // ---- The ground's height: the world map's slope here, small hills (more where it is hilly), and down to the water.
  {
    const cols = 33;
    const rows = 33;
    const up = stepOf(place.rise.toward);
    const slope = place.rise.meters / Math.max(1000, place.spacingMeters);
    const amp = place.hilly ? 16 + rand() * 14 : 2.5 + rand() * 3.5;
    const n1 = valueNoise(rand, 6);
    const n2 = valueNoise(rand, 12);
    const values: number[] = [];
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const x = (i / (cols - 1)) * S;
        const y = (j / (rows - 1)) * S;
        if (isSea(x, y)) {
          values.push(0);
          continue;
        }
        let h = place.height + slope * ((x - C[0]) * up[0] + (y - C[1]) * up[1]);
        h += amp * ((n1((x / S) * 4 + 1, (y / S) * 4 + 1) - 0.5) * 2 + (n2((x / S) * 9 + 1, (y / S) * 9 + 1) - 0.5) * 0.6);
        // Down to the shore.
        let shoreD = Infinity;
        for (const s of shores) shoreD = Math.min(shoreD, lineDist(s, x, y));
        if (shoreD < Infinity) h = Math.min(h, 1 + shoreD * 0.08);
        values.push(Math.max(0, Math.round(h * 10) / 10));
      }
    ground.elevation = { cols, rows, values };
  }
  const heightAt = (x: number, y: number) => {
    const { cols, rows, values } = ground.elevation;
    const fx = Math.max(0, Math.min(cols - 1.001, (x / S) * (cols - 1)));
    const fy = Math.max(0, Math.min(rows - 1.001, (y / S) * (rows - 1)));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const tx = fx - i;
    const ty = fy - j;
    const a = values[j * cols + i] + (values[j * cols + i + 1] - values[j * cols + i]) * tx;
    const c = values[(j + 1) * cols + i] + (values[(j + 1) * cols + i + 1] - values[(j + 1) * cols + i]) * tx;
    return a + (c - a) * ty;
  };

  // ---- Patches.
  const sites = scatter(S, R, b, rand);
  const p = patchesOf(sites, S);
  const n = sites.length;
  const kinds: CellKind[] = new Array(n).fill('outer');
  // The town's edge: a circle made uneven.
  const wob = [0, 1, 2].map(() => ({ a: rand() * Math.PI * 2, k: 2 + Math.floor(rand() * 4) }));
  const edgeAt = (ang: number) => 1 + wob.reduce((s, w, i) => s + Math.sin(ang * w.k + w.a) * (0.09 / (i + 1)), 0);
  for (let c = 0; c < n; c++) {
    if (!p.rings[c].length) {
      kinds[c] = 'water';
      continue;
    }
    const [x, y] = sites[c];
    if (isSea(x, y)) kinds[c] = 'water';
    else if (Math.hypot(x - C[0], y - C[1]) < R * edgeAt(Math.atan2(y - C[1], x - C[0]))) kinds[c] = 'inner';
  }
  const neighbors = (c: number) => p.sides[c].map((e) => otherCell(p, e, c)).filter((o) => o >= 0);
  // The town in one piece: its largest part, with no fields shut inside it.
  {
    const seen = new Uint8Array(n);
    let best: number[] = [];
    for (let c = 0; c < n; c++) {
      if (kinds[c] !== 'inner' || seen[c]) continue;
      const part: number[] = [];
      const stack = [c];
      seen[c] = 1;
      while (stack.length) {
        const x = stack.pop()!;
        part.push(x);
        for (const o of neighbors(x))
          if (kinds[o] === 'inner' && !seen[o]) {
            seen[o] = 1;
            stack.push(o);
          }
      }
      if (part.length > best.length) best = part;
    }
    const keep = new Set(best);
    for (let c = 0; c < n; c++) if (kinds[c] === 'inner' && !keep.has(c)) kinds[c] = 'outer';
    // Fields reached from the map's edge or the water are outside; the rest are inside.
    const out = new Uint8Array(n);
    const stack: number[] = [];
    for (let c = 0; c < n; c++)
      if (kinds[c] === 'outer' && p.sides[c].some((e) => otherCell(p, e, c) < 0 || kinds[otherCell(p, e, c)] === 'water')) {
        out[c] = 1;
        stack.push(c);
      }
    while (stack.length) {
      const x = stack.pop()!;
      for (const o of neighbors(x))
        if (kinds[o] === 'outer' && !out[o]) {
          out[o] = 1;
          stack.push(o);
        }
    }
    for (let c = 0; c < n; c++) if (kinds[c] === 'outer' && !out[c]) kinds[c] = 'inner';
  }
  const town = (c: number) => c >= 0 && (kinds[c] === 'inner' || kinds[c] === 'plaza' || kinds[c] === 'citadel');
  const townCells = () => kinds.map((_, c) => c).filter((c) => town(c));
  // The market square: the patch nearest the middle (a farm's yard).
  let plaza = -1;
  {
    let bestD = Infinity;
    for (const c of townCells()) {
      const d = Math.hypot(sites[c][0] - C[0], sites[c][1] - C[1]) + (isWet(sites[c][0], sites[c][1]) ? 1e6 : 0);
      if (d < bestD) {
        bestD = d;
        plaza = c;
      }
    }
    if (plaza < 0) {
      // No town patch left (all water): the nearest dry patch.
      for (let c = 0; c < n; c++) {
        if (kinds[c] === 'water') continue;
        const d = Math.hypot(sites[c][0] - C[0], sites[c][1] - C[1]);
        if (d < bestD) {
          bestD = d;
          plaza = c;
        }
      }
    }
    if (plaza >= 0) kinds[plaza] = 'plaza';
    // A farm is its yard alone, in its fields.
    if (kind === 'farm') for (let c = 0; c < n; c++) if (kinds[c] === 'inner') kinds[c] = 'outer';
  }
  // A castle's walls: a castle's on the highest ground near the middle; a city's or walled city's
  // (Caleb, part 2) on the highest ground in the town, inside it (not on its edge), off the market.
  let citadel = -1;
  if (kind === 'castle' || kind === 'city' || kind === 'walled-city') {
    const own = kind === 'castle';
    let best = -Infinity;
    for (const c of townCells()) {
      if (c === plaza) continue;
      const [x, y] = sites[c];
      const d = Math.hypot(x - C[0], y - C[1]);
      if (isWet(x, y) || neighbors(c).some((o) => kinds[o] === 'water')) continue;
      if (own ? d > R * 0.75 : neighbors(c).includes(plaza) || neighbors(c).some((o) => !town(o))) continue;
      const score = heightAt(x, y) - d * (own ? 0.02 : 0.004);
      if (score > best) {
        best = score;
        citadel = c;
      }
    }
    if (citadel >= 0) kinds[citadel] = 'citadel';
  }

  // ---- Edges: which cross water, and the corners on the map's edge.
  const E = p.edgeA.length;
  const sample = (e: number, test: (x: number, y: number) => boolean) => {
    const [ax, ay] = p.vertices[p.edgeA[e]];
    const [bx, by] = p.vertices[p.edgeB[e]];
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) if (test(ax + (bx - ax) * t, ay + (by - ay) * t)) return true;
    return false;
  };
  const inSea = new Uint8Array(E);
  const overRiver = new Uint8Array(E);
  for (let e = 0; e < E; e++) {
    if (sample(e, isSea) || (kinds[p.edgeL[e]] === 'water' && (p.edgeR[e] < 0 || kinds[p.edgeR[e]] === 'water'))) inSea[e] = 1;
    if (sample(e, (x, y) => mask.at(x, y) === 2)) overRiver[e] = 1;
  }

  // ---- Roads: from the market out to the map's edge, the way the world map's roads go.
  const isRoad = new Uint8Array(E);
  const roadPaths: number[][] = [];
  if (plaza >= 0) {
    let dirs = place.roads.slice();
    if (!dirs.length) {
      const count = kind === 'farm' ? 1 : kind === 'village' || kind === 'castle' ? 2 : kind === 'town' || kind === 'port' ? 3 : 4;
      const start = rand() * 360;
      dirs = Array.from({ length: count }, (_, i) => (start + (i * 360) / count + (rand() - 0.5) * 40 + 360) % 360);
    }
    const onEdge = (v: number) => {
      const [x, y] = p.vertices[v];
      return x < 0.05 || y < 0.05 || x > S - 0.05 || y > S - 0.05;
    };
    const border = p.vertices.map((_, v) => v).filter((v) => onEdge(v) && !isWet(Math.min(S - 1, Math.max(1, p.vertices[v][0])), Math.min(S - 1, Math.max(1, p.vertices[v][1]))));
    const cost = new Float64Array(E);
    for (let e = 0; e < E; e++) {
      const [ax, ay] = p.vertices[p.edgeA[e]];
      const [bx, by] = p.vertices[p.edgeB[e]];
      cost[e] = inSea[e] ? Infinity : Math.hypot(bx - ax, by - ay) * (onEdge(p.edgeA[e]) && onEdge(p.edgeB[e]) ? 4 : 1) + (overRiver[e] ? 150 : 0);
    }
    for (const deg of dirs) {
      const s = stepOf(deg);
      // Where a line that way from the middle leaves the map.
      const t = Math.min(s[0] > 0 ? (S - C[0]) / s[0] : s[0] < 0 ? -C[0] / s[0] : Infinity, s[1] > 0 ? (S - C[1]) / s[1] : s[1] < 0 ? -C[1] / s[1] : Infinity);
      const ex = C[0] + s[0] * t;
      const ey = C[1] + s[1] * t;
      if (isSea(Math.min(S - 1, Math.max(1, ex)), Math.min(S - 1, Math.max(1, ey)))) continue;
      let target = -1;
      let bestD = Infinity;
      for (const v of border) {
        const d = Math.hypot(p.vertices[v][0] - ex, p.vertices[v][1] - ey);
        if (d < bestD) {
          bestD = d;
          target = v;
        }
      }
      if (target < 0 || bestD > S * 0.35) continue;
      const dist = new Float64Array(p.vertices.length).fill(Infinity);
      const via = new Int32Array(p.vertices.length).fill(-1);
      const heap = new Heap();
      for (const v of p.rings[plaza]) {
        dist[v] = 0;
        heap.push(0, v);
      }
      while (heap.size) {
        const [d, v] = heap.pop();
        if (d > dist[v]) continue;
        if (v === target) break;
        for (const e of p.at[v]) {
          const w = otherEnd(p, e, v);
          // Roads already made are cheaper to follow, so they join rather than run side by side.
          const nd = d + cost[e] * (isRoad[e] ? 0.6 : 1);
          if (nd < dist[w]) {
            dist[w] = nd;
            via[w] = e;
            heap.push(nd, w);
          }
        }
      }
      if (!Number.isFinite(dist[target])) continue;
      const path = [target];
      let v = target;
      while (via[v] >= 0) {
        const e = via[v];
        isRoad[e] = 1;
        v = otherEnd(p, e, v);
        path.push(v);
      }
      roadPaths.push(path.reverse());
    }
  }

  // ---- Streets: the edges between the town's patches, and the roads.
  const streetKind: (null | 'road' | 'street')[] = new Array(E).fill(null);
  // A village has lanes only where they lead somewhere: the shortest ways from its green to each of its patches.
  let lanes: Uint8Array | null = null;
  if (!dense && plaza >= 0) {
    lanes = new Uint8Array(E);
    const dist = new Float64Array(p.vertices.length).fill(Infinity);
    const via = new Int32Array(p.vertices.length).fill(-1);
    const heap = new Heap();
    for (const v of p.rings[plaza]) {
      dist[v] = 0;
      heap.push(0, v);
    }
    while (heap.size) {
      const [d, v] = heap.pop();
      if (d > dist[v]) continue;
      for (const e of p.at[v]) {
        if (inSea[e] || overRiver[e] || !(town(p.edgeL[e]) || town(p.edgeR[e]))) continue;
        const w = otherEnd(p, e, v);
        const [ax, ay] = p.vertices[v];
        const [bx, by] = p.vertices[w];
        const nd = d + Math.hypot(bx - ax, by - ay) * (isRoad[e] ? 0.3 : 1);
        if (nd < dist[w]) {
          dist[w] = nd;
          via[w] = e;
          heap.push(nd, w);
        }
      }
    }
    for (const c of townCells()) {
      if (c === plaza) continue;
      let v = p.rings[c].reduce((m, x) => (dist[x] < dist[m] ? x : m), p.rings[c][0]);
      while (v !== undefined && via[v] >= 0) {
        lanes[via[v]] = 1;
        v = otherEnd(p, via[v], v);
      }
    }
  }
  for (let e = 0; e < E; e++) {
    if (isRoad[e]) streetKind[e] = 'road';
    else if (lanes ? lanes[e] : town(p.edgeL[e]) && town(p.edgeR[e]) && !inSea[e] && !overRiver[e]) streetKind[e] = 'street';
  }
  const streets: CityStreet[] = [];
  const toPoints = (seq: number[]) => seq.map((v) => [round1(p.vertices[v][0]), round1(p.vertices[v][1])] as P);
  for (const k of ['road', 'street'] as const) {
    const ids: number[] = [];
    for (let e = 0; e < E; e++) if (streetKind[e] === k) ids.push(e);
    for (const seq of chainEdges(p, ids)) streets.push({ id: newId(), kind: k, points: toPoints(seq), width: k === 'road' ? ROAD_WIDTH : STREET_WIDTH });
  }

  // ---- Walls: round a walled city's (or ruins') edge (not along the water), and round a castle.
  const walls: CityWall[] = [];
  if (walled) {
    const boundary: number[] = [];
    for (let e = 0; e < E; e++) if (town(p.edgeL[e]) !== town(p.edgeR[e])) boundary.push(e);
    const loops = chainEdges(p, boundary, 180);
    const loop = loops.sort((a, c) => c.length - a.length)[0];
    if (loop && loop.length > 3) {
      // Edge by edge, whether it faces land (walled) or water and the map's edge (not).
      const edgeOf = (a: number, c: number) => p.at[a].find((e) => otherEnd(p, e, a) === c) ?? -1;
      const landward = (e: number) => {
        if (e < 0 || inSea[e]) return false;
        const o = town(p.edgeL[e]) ? p.edgeR[e] : p.edgeL[e];
        return o >= 0 && kinds[o] === 'outer';
      };
      const closed = loop[0] === loop[loop.length - 1];
      const seq = closed ? loop.slice(0, -1) : loop;
      const m = seq.length;
      const land = seq.map((v, i) => (closed || i < m - 1 ? landward(edgeOf(v, seq[(i + 1) % m])) : false));
      const runs: number[][] = [];
      if (closed && land.every(Boolean)) runs.push([...seq, seq[0]]);
      else {
        // Start where a run begins, so no run is cut in two.
        let s0 = land.findIndex((l, i) => l && !land[(i - 1 + m) % m]);
        if (s0 < 0) s0 = 0;
        let run: number[] = [];
        for (let k = 0; k < m; k++) {
          const i = (s0 + k) % m;
          if (land[i]) {
            if (!run.length) run.push(seq[i]);
            run.push(seq[(i + 1) % m]);
          } else if (run.length) {
            runs.push(run);
            run = [];
          }
        }
        if (run.length) runs.push(run);
      }
      const roadVertex = new Set<number>();
      for (const path of roadPaths) for (const v of path) roadVertex.add(v);
      for (const run of runs) {
        if (run.length < 2) continue;
        const pts = toPoints(run);
        const isClosed = run[0] === run[run.length - 1];
        const gates: CityWall['gates'] = [];
        for (let i = 0; i < run.length; i++) {
          const v = run[i];
          if (!roadVertex.has(v) || (isClosed && i === run.length - 1)) continue;
          // A road through here going out of the town.
          for (const path of roadPaths) {
            const k = path.indexOf(v);
            if (k < 0 || k === path.length - 1) continue;
            const e = edgeOf(v, path[k + 1]);
            if (e < 0 || town(p.edgeL[e]) || town(p.edgeR[e])) continue;
            const prev = path[Math.max(0, k - 1)];
            const step: P = [p.vertices[path[k + 1]][0] - p.vertices[prev][0], p.vertices[path[k + 1]][1] - p.vertices[prev][1]];
            if (!gates.some((g) => Math.hypot(g.x - p.vertices[v][0], g.y - p.vertices[v][1]) < 15)) gates.push({ x: round1(p.vertices[v][0]), y: round1(p.vertices[v][1]), angle: Math.round(compassOfStep(step)) });
          }
        }
        walls.push({ id: newId(), points: pts, closed: isClosed, towers: towersAlong(pts, isClosed, gates, 70), gates });
      }
    }
  }
  if (ruins) {
    // Ruins' wall broken (Caleb): stretches standing with gaps between, some of the towers fallen; a gate stays only where its stretch does.
    const whole = walls.splice(0);
    for (const w of whole) {
      const along: number[] = [0];
      for (let i = 1; i < w.points.length; i++) along.push(along[i - 1] + Math.hypot(w.points[i][0] - w.points[i - 1][0], w.points[i][1] - w.points[i - 1][1]));
      const L = along[along.length - 1];
      const at = (s: number): P => {
        let i = 1;
        while (i < along.length - 1 && along[i] < s) i++;
        const t = (s - along[i - 1]) / (along[i] - along[i - 1] || 1);
        const a = w.points[i - 1];
        const b = w.points[i];
        return [round1(a[0] + (b[0] - a[0]) * t), round1(a[1] + (b[1] - a[1]) * t)];
      };
      const sOf = (x: number, y: number) => {
        let best = 0;
        let bestD = Infinity;
        for (let i = 1; i < w.points.length; i++) {
          const a = w.points[i - 1];
          const b = w.points[i];
          const l = along[i] - along[i - 1] || 1;
          const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / (l * l)));
          const d = Math.hypot(a[0] + (b[0] - a[0]) * t - x, a[1] + (b[1] - a[1]) * t - y);
          if (d < bestD) {
            bestD = d;
            best = along[i - 1] + l * t;
          }
        }
        return best;
      };
      for (let s = -rand() * 20; s < L; ) {
        const s0 = Math.max(0, s);
        const s1 = Math.min(L, s + 14 + rand() * 36);
        s = s1 + 8 + rand() * 16;
        if (s1 - s0 < 5) continue;
        const pts: P[] = [at(s0)];
        for (let i = 0; i < w.points.length; i++) if (along[i] > s0 && along[i] < s1) pts.push(w.points[i]);
        pts.push(at(s1));
        const on = (x: number, y: number, margin: number) => {
          const v = sOf(x, y);
          return v >= s0 + margin && v <= s1 - margin;
        };
        walls.push({
          id: newId(),
          points: pts,
          closed: false,
          towers: w.towers.filter(([x, y]) => on(x, y, 0) && rand() < 0.55),
          gates: w.gates.filter((g) => on(g.x, g.y, 7)),
        });
      }
    }
  }
  if (citadel >= 0) {
    const ring = clockwise(p.rings[citadel].map((v) => p.vertices[v]));
    const inset = insetSides({ pts: ring, labels: ring.map((_, i) => i) }, () => 2.5);
    if (inset.pts.length >= 3) {
      const pts = inset.pts.map((q) => [round1(q[0]), round1(q[1])] as P);
      // Its gate toward the market.
      let g: CityWall['gates'][number] | null = null;
      let bestD = Infinity;
      const target = plaza >= 0 ? sites[plaza] : C;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const c = pts[(i + 1) % pts.length];
        if (Math.hypot(c[0] - a[0], c[1] - a[1]) < 10) continue;
        const mx = (a[0] + c[0]) / 2;
        const my = (a[1] + c[1]) / 2;
        const d = Math.hypot(mx - target[0], my - target[1]);
        if (d < bestD) {
          bestD = d;
          // Out through the side: its outward normal (corners clockwise on screen).
          const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
          g = { x: round1(mx), y: round1(my), angle: Math.round(compassOfStep([(c[1] - a[1]) / l, -(c[0] - a[0]) / l])) };
        }
      }
      const closedPts = [...pts, pts[0]];
      const gates = g ? [g] : [];
      walls.push({ id: newId(), points: closedPts, closed: true, towers: towersAlong(closedPts, true, gates, 35), gates });
    }
  }

  // ---- Lanes, lots and buildings in the town's wards.
  const buildings: CityBuilding[] = [];
  const trees: CityTree[] = [];
  const squares: P[][] = [];
  const cellBuildings = new Map<number, CityBuilding[]>();
  const LANE = -2;
  const CUT = -1;
  const sideInset = (e: number, c: number) => {
    const k = streetKind[e];
    if (k === 'road') return ROAD_WIDTH / 2 + 0.6;
    if (k === 'street') return STREET_WIDTH / 2 + 0.4;
    const o = otherCell(p, e, c);
    if (o < 0) return 1;
    if (kinds[o] === 'water' || inSea[e]) return 4;
    if (!town(o)) return walled ? WALL_WIDTH / 2 + 4 : 1.5;
    return 1.2;
  };
  const wardOf = (c: number, inset: (e: number) => number): Labelled => {
    const ring = p.rings[c].map((v) => p.vertices[v]);
    const poly: Labelled = { pts: ring, labels: p.sides[c].slice() };
    return insetSides(poly, (i) => inset(p.sides[c][i]));
  };
  // A lot faces a street or a lane; in a village, where houses stand in gardens, any side of its patch will do.
  const frontage = (label: number) => label === LANE || (label >= 0 && (streetKind[label] !== null || !dense));
  const onStreet = (label: number) => label === LANE || (label >= 0 && streetKind[label] !== null);
  const dry = (pts: P[]) => pts.every(([x, y]) => !isWet(x, y)) && !isWet(...centroid(pts));
  const keep = (pts: P[], c: number, out: CityBuilding[]) => {
    if (pts.length < 3 || areaOf(pts) < 14 || sizeAcross(pts).across < 2.6 || !dry(pts)) return;
    const bld: CityBuilding = { points: pts.map((q) => [round1(q[0]), round1(q[1])] as P) };
    out.push(bld);
    let list = cellBuildings.get(c);
    if (!list) cellBuildings.set(c, (list = []));
    list.push(bld);
  };
  /** A house standing at a lot's front, along its longest side on a street. */
  const houseAtFront = (lot: Labelled, w: number, d: number, back: number): P[] | null => {
    let best = -1;
    let bestL = 0;
    let bestScore = 0;
    for (let i = 0; i < lot.pts.length; i++) {
      if (!frontage(lot.labels[i])) continue;
      const a = lot.pts[i];
      const z = lot.pts[(i + 1) % lot.pts.length];
      const l = Math.hypot(z[0] - a[0], z[1] - a[1]);
      // Facing a street rather than a neighbor's garden where it can.
      const score = l * (onStreet(lot.labels[i]) ? 1.6 : 1);
      if (score > bestScore) {
        bestScore = score;
        bestL = l;
        best = i;
      }
    }
    if (best < 0 || bestL < 5) return null;
    const a = lot.pts[best];
    const z = lot.pts[(best + 1) % lot.pts.length];
    const ux = (z[0] - a[0]) / bestL;
    const uy = (z[1] - a[1]) / bestL;
    const nx = -uy;
    const ny = ux;
    const width = Math.min(w, bestL - 1.5);
    const t = 0.5 + (rand() - 0.5) * Math.max(0, (bestL - width) / bestL) * 0.8;
    const cx = a[0] + (z[0] - a[0]) * t + nx * (back + d / 2);
    const cy = a[1] + (z[1] - a[1]) * t + ny * (back + d / 2);
    const rect: P[] = [
      [cx - ux * (width / 2) - nx * (d / 2), cy - uy * (width / 2) - ny * (d / 2)],
      [cx + ux * (width / 2) - nx * (d / 2), cy + uy * (width / 2) - ny * (d / 2)],
      [cx + ux * (width / 2) + nx * (d / 2), cy + uy * (width / 2) + ny * (d / 2)],
      [cx - ux * (width / 2) + nx * (d / 2), cy - uy * (width / 2) + ny * (d / 2)],
    ];
    // Kept inside the lot.
    let cut: Labelled = { pts: clockwise(rect), labels: [0, 0, 0, 0] };
    const lp = lot.pts;
    for (let i = 0; i < lp.length && cut.pts.length >= 3; i++) {
      const q = lp[i];
      const r2 = lp[(i + 1) % lp.length];
      const l = Math.hypot(r2[0] - q[0], r2[1] - q[1]) || 1;
      const ix = -(r2[1] - q[1]) / l;
      const iy = (r2[0] - q[0]) / l;
      cut = clipHalf(cut, ix, iy, ix * q[0] + iy * q[1], 0);
    }
    return cut.pts.length >= 3 ? cut.pts : null;
  };
  /** Cuts a ward into lots across its longest street sides; the first cut of a large ward leaves a lane. */
  const splitLots = (poly: Labelled, target: number, out: Labelled[], depth: number, lanes: boolean) => {
    const a = areaOf(poly.pts);
    if (poly.pts.length < 3 || a < 8) return;
    if (depth > 16 || a < target * (0.6 + rand() * 0.8)) {
      out.push(poly);
      return;
    }
    let best = 0;
    let bestScore = -1;
    for (let i = 0; i < poly.pts.length; i++) {
      const q = poly.pts[i];
      const r2 = poly.pts[(i + 1) % poly.pts.length];
      const l = Math.hypot(r2[0] - q[0], r2[1] - q[1]);
      const score = l * (frontage(poly.labels[i]) ? 1 : 0.55);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    const q = poly.pts[best];
    const r2 = poly.pts[(best + 1) % poly.pts.length];
    const l = Math.hypot(r2[0] - q[0], r2[1] - q[1]) || 1;
    const t = 0.5 + (rand() - 0.5) * 0.3;
    const ang = Math.atan2(r2[1] - q[1], r2[0] - q[0]) + (rand() - 0.5) * 0.18;
    const nx = Math.cos(ang);
    const ny = Math.sin(ang);
    const px = q[0] + (r2[0] - q[0]) * t;
    const py = q[1] + (r2[1] - q[1]) * t;
    const c0 = nx * px + ny * py;
    const lane = lanes && a > 3200 && l > 60;
    const gap = lane ? LANE_WIDTH / 2 : 0;
    const label = lane ? LANE : CUT;
    if (lane) {
      // The lane: where the cut crosses the ward, out to the streets round it.
      const hits: P[] = [];
      for (let i = 0; i < poly.pts.length; i++) {
        const u = poly.pts[i];
        const w = poly.pts[(i + 1) % poly.pts.length];
        const fu = nx * u[0] + ny * u[1] - c0;
        const fw = nx * w[0] + ny * w[1] - c0;
        if (fu >= 0 !== fw >= 0) {
          const s = fu / (fu - fw);
          hits.push([u[0] + (w[0] - u[0]) * s, u[1] + (w[1] - u[1]) * s]);
        }
      }
      if (hits.length === 2) {
        const dx = hits[1][0] - hits[0][0];
        const dy = hits[1][1] - hits[0][1];
        const dl = Math.hypot(dx, dy) || 1;
        const ext = STREET_WIDTH / 2 + 1;
        streets.push({
          id: newId(),
          kind: 'lane',
          points: [
            [round1(hits[0][0] - (dx / dl) * ext), round1(hits[0][1] - (dy / dl) * ext)],
            [round1(hits[1][0] + (dx / dl) * ext), round1(hits[1][1] + (dy / dl) * ext)],
          ],
          width: LANE_WIDTH,
        });
      }
    }
    splitLots(clipHalf(poly, nx, ny, c0 + gap, label), target, out, depth + 1, false);
    splitLots(clipHalf(poly, -nx, -ny, -c0 + gap, label), target, out, depth + 1, false);
  };

  let castleAt: { x: number; y: number; size: number } | null = null;
  const baseLot = dense ? 140 : kind === 'castle' ? 240 : 480;
  const maxHouse = dense ? 210 : 150;
  for (const c of townCells()) {
    if (c === plaza) {
      const sq = wardOf(c, (e) => (streetKind[e] === 'road' ? ROAD_WIDTH / 2 : streetKind[e] === 'street' ? STREET_WIDTH / 2 : 0.5));
      if (sq.pts.length >= 3 && dense) squares.push(sq.pts.map((q) => [round1(q[0]), round1(q[1])] as P));
      if (kind !== 'farm') continue;
    }
    const ward = wardOf(c, (e) => sideInset(e, c));
    if (ward.pts.length < 3 || areaOf(ward.pts) < 40) continue;
    const [cx, cy] = centroid(ward.pts);
    const d = Math.hypot(cx - C[0], cy - C[1]) / R;
    if (kind === 'farm') {
      // A farmstead round its yard: the house, a barn and a shed or two.
      const { ux, uy } = sizeAcross(ward.pts);
      const rect = (ox: number, oy: number, w: number, h: number): P[] => {
        const x = cx + ux * ox - uy * oy;
        const y = cy + uy * ox + ux * oy;
        return clockwise([
          [x - ux * (w / 2) + uy * (h / 2), y - uy * (w / 2) - ux * (h / 2)],
          [x + ux * (w / 2) + uy * (h / 2), y + uy * (w / 2) - ux * (h / 2)],
          [x + ux * (w / 2) - uy * (h / 2), y + uy * (w / 2) + ux * (h / 2)],
          [x - ux * (w / 2) - uy * (h / 2), y - uy * (w / 2) + ux * (h / 2)],
        ]);
      };
      keep(rect(-9, -9, 13 + rand() * 3, 8 + rand() * 2), c, buildings);
      keep(rect(10, -6, 9 + rand() * 2, 18 + rand() * 5), c, buildings);
      keep(rect(-10, 10, 6 + rand() * 2, 5 + rand() * 2), c, buildings);
      if (rand() < 0.6) keep(rect(6, 12, 5, 4 + rand() * 2), c, buildings);
      for (let i = 0; i < 4; i++) trees.push({ x: round1(cx + (rand() - 0.5) * 70), y: round1(cy + (rand() - 0.5) * 70), r: round1(3 + rand() * 2.5) });
      continue;
    }
    if (c === citadel) {
      // A castle's ward: its keep in the yard (the castle's picture, seen from the south), and ranges along the walls.
      const { along, across } = sizeAcross(ward.pts);
      const side = Math.max(14, Math.min(34, Math.sqrt(areaOf(ward.pts)) * 0.42));
      const keepPts: P[] = [
        [cx - side * 0.65, cy - side * 0.65],
        [cx + side * 0.65, cy - side * 0.65],
        [cx + side * 0.65, cy + side * 0.65],
        [cx - side * 0.65, cy + side * 0.65],
      ];
      castleAt = { x: cx, y: cy, size: side };
      const lots: Labelled[] = [];
      splitLots({ pts: ward.pts, labels: ward.labels.map(() => LANE) }, Math.max(160, (along * across) / 10), lots, 0, false);
      for (const lot of lots) {
        if (!lot.labels.some((l) => l === LANE)) continue;
        const h = houseAtFront(lot, 30, 8, 0.3);
        if (h && !h.some(([x, y]) => inside(keepPts, x, y))) keep(h, c, buildings);
      }
      continue;
    }
    const lots: Labelled[] = [];
    const target = baseLot * (1 + 1.6 * Math.max(0, d - 0.55));
    splitLots(ward, target, lots, 0, dense);
    for (const lot of lots) {
      const a = areaOf(lot.pts);
      if (a < 18) continue;
      const front = lot.labels.some(frontage);
      const edge = lot.labels.some((l) => l >= 0);
      if (!front && !edge) {
        // Yards behind the houses; a few back buildings in the busiest middle.
        if (dense && d < 0.35 && rand() < 0.25 && squarish(lot.pts)) keep(insetSides(lot, () => 0.15).pts, c, buildings);
        else if (a > 120 && rand() < (ruins ? 0.45 : dense ? 0.12 : 0.5)) trees.push({ x: round1(centroid(lot.pts)[0]), y: round1(centroid(lot.pts)[1]), r: round1(2.5 + rand() * 2.5) });
        continue;
      }
      if (d > 0.8 && rand() < (d - 0.8) * 1.5) continue;
      if (!front && rand() < 0.5) continue;
      // A lot cut into an odd shape (a triangle, a sharp corner) gets a house of the usual shape at its front instead.
      const odd = !squarish(lot.pts);
      if (a > maxHouse * 1.5 || !dense || odd) {
        const h = houseAtFront(lot, dense ? 9 + rand() * 6 : 8 + rand() * 5, dense ? 8 + rand() * 4 : 6 + rand() * 3, dense ? 0.15 : 1 + rand() * 2);
        if (h && squarish(h, 0.7, 45)) keep(h, c, buildings);
        if (!dense && rand() < 0.55) {
          const [lx, ly] = centroid(lot.pts);
          trees.push({ x: round1(lx + (rand() - 0.5) * 6), y: round1(ly + (rand() - 0.5) * 6), r: round1(2.5 + rand() * 2) });
        }
      } else keep(insetSides(lot, () => 0.15).pts, c, buildings);
    }
  }

  // ---- The outskirts: houses along the roads near the town, then fields, meadows and woods.
  const fields: CityField[] = [];
  const plants = place.plants;
  const woodsShare = plants === 'deciduous' || plants === 'pine' || plants === 'jungle' ? 0.3 : plants === 'reeds' ? 0.12 : plants === 'grass' || plants === 'shrub' ? 0.08 : 0.04;
  const bare = plants === 'dunes' ? 0.6 : plants === 'cactus' ? 0.5 : plants === 'none' ? 0.3 : 0.04;
  // Round ruins the woods have come back (twice as much, and nearer), and the fields are left to meadow.
  const woods = ruins ? woodsShare * 2 : woodsShare;
  for (let c = 0; c < n; c++) {
    if (kinds[c] !== 'outer' || !p.rings[c].length) continue;
    const [sx, sy] = sites[c];
    const d = Math.hypot(sx - C[0], sy - C[1]) / R;
    const onRoad = p.sides[c].some((e) => streetKind[e] === 'road');
    const hedge = (e: number) => (streetKind[e] === 'road' ? ROAD_WIDTH / 2 + 2.5 : otherCell(p, e, c) >= 0 && town(otherCell(p, e, c)) ? (walled ? WALL_WIDTH / 2 + 6 : 3) : 1.2);
    if (onRoad && kind !== 'farm' && d < (walled ? 1.75 : 1.45) && rand() < 0.85) {
      // Houses along the road out, thinning away from the town.
      const ward = wardOf(c, (e) => (streetKind[e] === 'road' ? ROAD_WIDTH / 2 + 0.6 : 2));
      if (ward.pts.length < 3) continue;
      const lots: Labelled[] = [];
      splitLots(ward, dense ? 320 : 600, lots, 0, false);
      for (const lot of lots) {
        if (!lot.labels.some((l) => l >= 0 && streetKind[l] === 'road')) continue;
        if (rand() > 0.95 - (d - 1) * 0.9) continue;
        const h = houseAtFront(lot, 8 + rand() * 5, 6 + rand() * 3, 1 + rand() * 2);
        if (h) keep(h, c, buildings);
        if (rand() < 0.45) {
          const [lx, ly] = centroid(lot.pts);
          if (!isWet(lx, ly)) trees.push({ x: round1(lx), y: round1(ly), r: round1(2.5 + rand() * 2.5) });
        }
      }
      continue;
    }
    if (isWet(sx, sy) && mask.at(sx, sy) === 1) continue;
    if (rand() < bare) continue;
    const area = wardOf(c, hedge);
    if (area.pts.length < 3 || areaOf(area.pts) < 200) continue;
    if (d > (ruins ? 1.1 : 1.3) && rand() < woods * (d > 2 ? 1.6 : 1)) {
      // Woods: trees all over the patch.
      const [x0, y0, x1, y1] = bbox(area.pts);
      const step = 7 + rand() * 2;
      let count = 0;
      for (let y = y0; y < y1 && count < 900; y += step * 0.87)
        for (let x = x0 + ((Math.round((y - y0) / (step * 0.87)) % 2) * step) / 2; x < x1 && count < 900; x += step) {
          const tx = x + (rand() - 0.5) * step * 0.6;
          const ty = y + (rand() - 0.5) * step * 0.6;
          if (!inside(area.pts, tx, ty) || isWet(tx, ty)) continue;
          trees.push({ x: round1(tx), y: round1(ty), r: round1(3.5 + rand() * 2.5) });
          count++;
        }
      continue;
    }
    // Fields, smaller near the town; some left as meadow, some with a farmstead by the road.
    const lots: Labelled[] = [];
    const target = d < 2 ? 2500 + rand() * 4000 : 6000 + rand() * 9000;
    splitLots({ pts: area.pts, labels: area.labels }, target, lots, 0, false);
    let farmstead = onRoad && d > 1.6 && kind !== 'farm' && !ruins && rand() < 0.35;
    for (const lot of lots) {
      const fp = insetSides(lot, (i) => (lot.labels[i] < 0 ? 0.8 : 0));
      if (fp.pts.length < 3 || areaOf(fp.pts) < 150) continue;
      if (!dry(fp.pts)) continue;
      const f: CityField = { points: fp.pts.map((q) => [round1(q[0]), round1(q[1])] as P) };
      const isFarm = farmstead && lot.labels.some((l) => l >= 0 && streetKind[l] === 'road') && areaOf(fp.pts) < 20000;
      if (isFarm) {
        farmstead = false;
        const h = houseAtFront(lot, 12 + rand() * 3, 7 + rand() * 2, 3);
        if (h) keep(h, c, buildings);
        const h2 = houseAtFront(lot, 8, 16 + rand() * 4, 14);
        if (h2) keep(h2, c, buildings);
        const [lx, ly] = centroid(fp.pts);
        trees.push({ x: round1(lx), y: round1(ly), r: round1(3 + rand() * 2) });
      } else if (!ruins && rand() > 0.22) {
        const { ux, uy } = sizeAcross(fp.pts);
        const turn = rand() < 0.3 ? 90 : 0;
        f.furrows = Math.round((compassOfStep([ux, uy]) + turn) % 180);
      }
      fields.push(f);
      // Trees along some hedges.
      for (let i = 0; i < fp.pts.length; i++) {
        const a = fp.pts[i];
        const z = fp.pts[(i + 1) % fp.pts.length];
        const l = Math.hypot(z[0] - a[0], z[1] - a[1]);
        if (l < 30 || rand() > 0.16) continue;
        const gapT = 8 + rand() * 8;
        // Not all the way along, and unevenly.
        const from = rand() * l * 0.4;
        const to = l - rand() * l * 0.4;
        for (let s = from + gapT / 2; s < to; s += gapT * (0.5 + rand())) {
          const tx = a[0] + ((z[0] - a[0]) * s) / l + (rand() - 0.5) * 1.5;
          const ty = a[1] + ((z[1] - a[1]) * s) / l + (rand() - 0.5) * 1.5;
          if (!isWet(tx, ty)) trees.push({ x: round1(tx), y: round1(ty), r: round1(2.4 + rand() * 2.4) });
        }
      }
    }
  }

  // ---- Districts (towns large enough to have them): from what is there, then shared out by nearness.
  const districts: CityDistrict[] = [];
  const all = townCells();
  if (all.length >= 8 && population >= 1000 && kind !== 'farm' && kind !== 'village') {
    const k = Math.max(2, Math.min(12, Math.round(population / 2500) + 1));
    const seeds: { cell: number; name: string }[] = [];
    if (plaza >= 0) seeds.push({ cell: plaza, name: 'Market' });
    if (citadel >= 0) seeds.push({ cell: citadel, name: 'Castle' });
    const waterSide = all.filter((c) => c !== plaza && c !== citadel && neighbors(c).some((o) => kinds[o] === 'water'));
    const nearest = (cells: number[]) => cells.sort((a, c) => Math.hypot(sites[a][0] - C[0], sites[a][1] - C[1]) - Math.hypot(sites[c][0] - C[0], sites[c][1] - C[1]))[0];
    if (waterSide.length) {
      const sea = chosen.some((w) => w.kind === 'sea');
      seeds.push({ cell: nearest(waterSide), name: kind === 'port' ? 'Harbour' : sea ? 'Docks' : 'Lakeside' });
    }
    if (ground.rivers.length) {
      const byRiver = all.filter((c) => c !== plaza && c !== citadel && !seeds.some((s) => s.cell === c) && ground.rivers.some((r) => lineDist(r.points, sites[c][0], sites[c][1]) < r.width / 2 + b * 0.6));
      if (byRiver.length) seeds.push({ cell: nearest(byRiver), name: 'Riverside' });
    }
    const pool = DISTRICT_NAMES.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    if (place.hilly) pool.unshift('High Town');
    while (seeds.length < k + (citadel >= 0 ? 1 : 0)) {
      // The town patch farthest from the seeds so far.
      let best = -1;
      let bestD = -1;
      for (const c of all) {
        if (c === citadel) continue;
        let dmin = Infinity;
        for (const s of seeds) dmin = Math.min(dmin, Math.hypot(sites[c][0] - sites[s.cell][0], sites[c][1] - sites[s.cell][1]));
        dmin *= 0.8 + rand() * 0.4;
        if (dmin > bestD) {
          bestD = dmin;
          best = c;
        }
      }
      if (best < 0 || !pool.length) break;
      let name = pool.shift()!;
      if (name === 'High Town') {
        // On the highest ground instead.
        best = all.filter((c) => c !== citadel && !seeds.some((s) => s.cell === c)).sort((a, c) => heightAt(...sites[c]) - heightAt(...sites[a]))[0] ?? best;
        name = 'High Town';
      }
      seeds.push({ cell: best, name });
    }
    // Each town patch to the seed it is reached from most cheaply, going patch to patch.
    const owner = new Int32Array(n).fill(-1);
    const dist = new Float64Array(n).fill(Infinity);
    const heap = new Heap();
    const noise = all.map(() => 0.75 + rand() * 0.5);
    const noiseOf = new Map(all.map((c, i) => [c, noise[i]]));
    seeds.forEach((s, i) => {
      owner[s.cell] = i;
      dist[s.cell] = 0;
      if (s.cell !== citadel) heap.push(0, s.cell);
    });
    while (heap.size) {
      const [dd, c] = heap.pop();
      if (dd > dist[c]) continue;
      for (const o of neighbors(c)) {
        if (!town(o) || o === citadel) continue;
        const nd = dd + Math.hypot(sites[o][0] - sites[c][0], sites[o][1] - sites[c][1]) * (noiseOf.get(o) ?? 1);
        if (nd < dist[o]) {
          dist[o] = nd;
          owner[o] = owner[c];
          heap.push(nd, o);
        }
      }
    }
    const used: string[] = [];
    seeds.forEach((s, i) => {
      const cells = all.filter((c) => owner[c] === i);
      if (!cells.length) return;
      const color = pickColor(used);
      used.push(color);
      const id = newId();
      districts.push({ id, name: s.name, color, areas: outlineOf(p, new Set(cells)) });
      for (const c of cells) for (const bld of cellBuildings.get(c) ?? []) bld.district = id;
    });
  }

  // ---- Landmarks (Caleb, part 2): the important buildings, drawn as pictures seen from the south,
  // standing on their footprints; the plan buildings and trees there are taken away.
  const landmarks: CityLandmark[] = [];
  const add = (lk: LandmarkPicture, x: number, y: number, size: number) => landmarks.push({ id: newId(), kind: lk, x: round1(x), y: round1(y), size: round1(size) });
  const used = new Set<number>([plaza, citadel]);
  /** A spot in patch c's ward where a footprint `size` across fits, as near `toward` as it will go; smaller if it must. */
  const spotIn = (c: number, lk: LandmarkPicture, size: number, toward: P | null): [number, number, number] | null => {
    const ward = wardOf(c, (e) => sideInset(e, c));
    if (ward.pts.length < 3) return null;
    const [cx, cy] = centroid(ward.pts);
    for (let sz = size; sz >= size * 0.6; sz *= 0.85) {
      const w = sz / 2;
      const d = (sz * LANDMARK_PICTURES[lk].depth) / 2;
      for (const t of toward ? [0.6, 0.45, 0.3, 0.15, 0] : [0]) {
        const x = toward ? cx + (toward[0] - cx) * t : cx;
        const y = toward ? cy + (toward[1] - cy) * t : cy;
        const corners: P[] = [[x - w, y - d], [x + w, y - d], [x + w, y + d], [x - w, y + d]];
        if (corners.every(([qx, qy]) => inside(ward.pts, qx, qy) && !isWet(qx, qy))) return [x, y, sz];
      }
    }
    return null;
  };
  /** The town patch farthest from the landmarks so far (within the town's middle), for the next one. */
  const farthest = () => {
    let best = -1;
    let bestD = -1;
    for (const c of townCells()) {
      if (used.has(c)) continue;
      const [x, y] = sites[c];
      if (Math.hypot(x - C[0], y - C[1]) > R * 0.85 || isWet(x, y)) continue;
      let dmin = Infinity;
      for (const l of landmarks) dmin = Math.min(dmin, Math.hypot(x - l.x, y - l.y));
      for (const u of used) if (u >= 0) dmin = Math.min(dmin, Math.hypot(x - sites[u][0], y - sites[u][1]));
      dmin *= 0.85 + rand() * 0.3;
      if (dmin > bestD) {
        bestD = dmin;
        best = c;
      }
    }
    return best;
  };
  const placeAway = (lk: LandmarkPicture, size: number) => {
    for (let tries = 0; tries < 6; tries++) {
      const c = farthest();
      if (c < 0) return;
      used.add(c);
      const at = spotIn(c, lk, size, null);
      if (at) return void add(lk, at[0], at[1], at[2]);
    }
  };
  // The castle in its walls (a castle's own; a city's or walled city's on its highest ground).
  if (castleAt) add('castle', castleAt.x, castleAt.y, castleAt.size);
  if (dense && plaza >= 0) {
    // A monument in the main square.
    if (squares.length) {
      const [mx, my] = centroid(squares[0]);
      add('monument', mx, my, 5 + rand() * 2);
    }
    // A temple by the market: in the largest patch beside it, toward the square.
    const big = kind === 'city' || kind === 'walled-city';
    const temples = big ? Math.max(2, Math.min(4, 1 + Math.round(population / 6000))) : 1;
    const besideMarket = neighbors(plaza)
      .filter((c) => town(c) && !used.has(c))
      .sort((a, c) => areaOf(wardOf(c, (e) => sideInset(e, c)).pts) - areaOf(wardOf(a, (e) => sideInset(e, a)).pts));
    for (const c of besideMarket) {
      const at = spotIn(c, 'temple', big ? 38 + rand() * 6 : 26 + rand() * 6, sites[plaza]);
      if (!at) continue;
      used.add(c);
      add('temple', at[0], at[1], at[2]);
      break;
    }
    // More temples in a city, and a tower or two in larger towns, spread through the town.
    for (let i = landmarks.filter((l) => l.kind === 'temple').length; i < temples; i++) placeAway('temple', 22 + rand() * 6);
    const towers = population >= 12000 ? 2 : population >= 5000 ? 1 : 0;
    for (let i = 0; i < towers; i++) placeAway('tower', 8 + rand() * 2);
  }
  // A shrine on a village's green.
  if (kind === 'village' && plaza >= 0) add('shrine', sites[plaza][0], sites[plaza][1], 7 + rand() * 2);
  // A port's lighthouse at its harbour: on the shore of the town patch on the sea (or lake) nearest the middle.
  if (kind === 'port' && chosen.some((w) => w.kind !== 'river')) {
    const shore = townCells()
      .filter((c) => neighbors(c).some((o) => kinds[o] === 'water'))
      .sort((a, c) => Math.hypot(sites[a][0] - C[0], sites[a][1] - C[1]) - Math.hypot(sites[c][0] - C[0], sites[c][1] - C[1]));
    for (const c of shore) {
      const wet = neighbors(c).find((o) => kinds[o] === 'water' && mask.at(sites[o][0], sites[o][1]) === 1);
      if (wet === undefined) continue;
      const [ax, ay] = sites[c];
      const [bx, by] = sites[wet];
      const len = Math.hypot(bx - ax, by - ay);
      let last = -1;
      for (let t = 0; t <= 1; t += 0.01) {
        if (mask.at(ax + (bx - ax) * t, ay + (by - ay) * t) !== 0) break;
        last = t;
      }
      if (last < 0) continue;
      const back = Math.min(last * len, 7) / len;
      add('lighthouse', ax + (bx - ax) * (last - back), ay + (by - ay) * (last - back), 9 + rand() * 2);
      break;
    }
  }
  const footprints = landmarks.map((l) => {
    const w = l.size / 2 + 1.5;
    const d = (l.size * LANDMARK_PICTURES[l.kind as LandmarkPicture].depth) / 2 + 1.5;
    return [l.x - w, l.y - d, l.x + w, l.y + d] as const;
  });
  const under = (x: number, y: number) => footprints.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
  const clear = buildings.filter((bl) => !bl.points.some(([x, y]) => under(x, y)) && !under(...centroid(bl.points)) && !landmarks.some((l) => inside(bl.points, l.x, l.y)));
  const clearTrees = trees.filter((t) => !under(t.x, t.y));

  // ---- Ruins (Caleb: laid out like any town, then drawn ruined): about three buildings in ten gone,
  // their foundations left (Caleb), trees grown up on some of them; most of the rest roofless, their
  // walls broken (drawn so); a few still roofed. Trees in the streets too.
  if (ruins) {
    for (const bl of clear) {
      const r = rand();
      if (r < 0.3) {
        bl.gone = true;
        const [x, y] = centroid(bl.points);
        if (rand() < 0.3 && !under(x, y)) clearTrees.push({ x: round1(x), y: round1(y), r: round1(2.5 + rand() * 2.5) });
      } else if (r < 0.85) bl.roofless = true;
    }
    for (const st of streets) {
      const pts = st.points;
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1];
        const [bx, by] = pts[i];
        const l = Math.hypot(bx - ax, by - ay);
        for (let t = rand() * 18; t < l; t += 12 + rand() * 14) {
          if (rand() > 0.16) continue;
          const x = ax + ((bx - ax) * t) / l + (rand() - 0.5) * st.width * 0.6;
          const y = ay + ((by - ay) * t) / l + (rand() - 0.5) * st.width * 0.6;
          if (Math.hypot(x - C[0], y - C[1]) > R * 1.3 || isWet(x, y) || under(x, y)) continue;
          clearTrees.push({ x: round1(x), y: round1(y), r: round1(1.8 + rand() * 1.8) });
        }
      }
    }
  }

  return {
    at: { x: place.x, y: place.y },
    width: S,
    height: S,
    seed,
    kind,
    population,
    roof: place.roofColor,
    water: chosen.map((w) => ({ ...w })),
    streets,
    walls,
    districts,
    squares,
    landmarks,
    fields,
    trees: clearTrees,
    texts: [],
    decorations: [],
    buildings: clear,
    ground,
  };
}

const round1 = (v: number) => Math.round(v * 10) / 10;

function bbox(pts: P[]): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

/** Towers along a wall: at its corners, its ends, and every `every` meters along long stretches; none right by a gate. */
function towersAlong(pts: P[], closed: boolean, gates: { x: number; y: number }[], every: number): P[] {
  const out: P[] = [];
  const m = pts.length;
  const add = (x: number, y: number) => {
    if (gates.some((g) => Math.hypot(g.x - x, g.y - y) < 14)) return;
    if (out.some((t) => Math.hypot(t[0] - x, t[1] - y) < 12)) return;
    out.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  };
  for (let i = 0; i < m; i++) {
    const a = pts[i];
    const prev = pts[i - 1] ?? (closed ? pts[m - 2] : null);
    const next = pts[i + 1] ?? (closed ? pts[1] : null);
    if (!prev || !next) {
      add(a[0], a[1]);
      continue;
    }
    const t1 = Math.atan2(a[1] - prev[1], a[0] - prev[0]);
    const t2 = Math.atan2(next[1] - a[1], next[0] - a[0]);
    let turn = Math.abs(t2 - t1) * (180 / Math.PI);
    if (turn > 180) turn = 360 - turn;
    if (turn > 18) add(a[0], a[1]);
  }
  for (let i = 1; i < m; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.floor(l / every);
    for (let j = 1; j <= k; j++) add(a[0] + ((b[0] - a[0]) * j) / (k + 1), a[1] + ((b[1] - a[1]) * j) / (k + 1));
  }
  return out;
}

/** The outlines of a set of patches (more than one where it is in parts or has holes). */
function outlineOf(p: Patches, cells: Set<number>): P[][] {
  const edges: number[] = [];
  for (let e = 0; e < p.edgeA.length; e++) if (cells.has(p.edgeL[e]) !== cells.has(p.edgeR[e])) edges.push(e);
  return chainEdges(p, edges, 180)
    .filter((seq) => seq.length >= 4)
    .map((seq) => {
      const pts = seq.map((v) => [Math.round(p.vertices[v][0] * 10) / 10, Math.round(p.vertices[v][1] * 10) / 10] as P);
      if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
      return pts;
    })
    .filter((pts) => Math.abs(area2(pts)) > 1);
}
