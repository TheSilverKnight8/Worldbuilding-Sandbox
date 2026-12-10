import type { CityBuilding, CityDistrict, CityLandmark, CityMap, CityPoint, CityStreet, CityTree, CityWall, CityStreetKind } from '../world/types';
import { centroid, clockwise, compassOfStep, crossAt, inside, segDist, type P } from './geometry';
import { ROAD_WIDTH, STREET_WIDTH, LANE_WIDTH, WALL_WIDTH, towersAlong } from './generate';
import { footprintOf, type LandmarkPicture } from './landmarks';

// Editing a city map by hand (part 3, Caleb): buildings and landmarks; streets, walls, gates and
// towers; districts; text and decorations. What the tools work out (a house facing the nearest
// street, what a street runs over, what a brush touches) is here; the tools themselves are in
// `src/city/CityView.tsx`. Every change joins the city map's own undo history.

export const r1 = (v: number) => Math.round(v * 10) / 10;
const r1p = (q: P): CityPoint => [r1(q[0]), r1(q[1])];

// ---------------------------------------------------------------- undo

/** A change that can be undone. Changes with the same `key` made within a second of each other are one step (a slider dragged). */
export interface CityStep {
  undo: () => void;
  redo: () => void;
  key?: string;
}

/** A city map's undo history, kept while it is shown. */
export class CityHistory {
  private undos: CityStep[] = [];
  private redos: CityStep[] = [];
  private last: { key: string; at: number } | null = null;
  private fns = new Set<() => void>();
  private version = 0;
  get canUndo() {
    return this.undos.length > 0;
  }
  get canRedo() {
    return this.redos.length > 0;
  }
  /** Changes each time undo or redo becomes available or not (for React's external stores). */
  get stamp() {
    return this.version;
  }
  subscribe(fn: () => void) {
    this.fns.add(fn);
    return () => void this.fns.delete(fn);
  }
  private emit() {
    this.version++;
    for (const fn of this.fns) fn();
  }
  /** Adds a change already made. */
  push(step: CityStep) {
    const now = Date.now();
    const top = this.undos[this.undos.length - 1];
    if (step.key && top?.key === step.key && this.last?.key === step.key && now - this.last.at < 1000) {
      this.undos[this.undos.length - 1] = { ...step, undo: top.undo };
    } else {
      this.undos.push(step);
      if (this.undos.length > 200) this.undos.shift();
    }
    this.last = step.key ? { key: step.key, at: now } : null;
    this.redos = [];
    this.emit();
  }
  undo() {
    const s = this.undos.pop();
    if (!s) return;
    s.undo();
    this.redos.push(s);
    this.last = null;
    this.emit();
  }
  redo() {
    const s = this.redos.pop();
    if (!s) return;
    s.redo();
    this.undos.push(s);
    this.last = null;
    this.emit();
  }
  clear() {
    this.undos = [];
    this.redos = [];
    this.last = null;
    this.emit();
  }
}

/**
 * Landmarks as they were, keeping the links to entries as they are now: undoing a move does not
 * undo a link made since (links are made in the landmark's panel, and taken off when an entry is
 * deleted). A landmark brought back keeps its old link while its entry is still there.
 */
export function withLinksNow(target: CityLandmark[], now: CityLandmark[], entryExists: (id: string) => boolean): CityLandmark[] {
  const byId = new Map(now.map((l) => [l.id, l]));
  return target.map((l) => {
    const cur = byId.get(l.id);
    const entry = cur ? cur.entry : l.entry && entryExists(l.entry) ? l.entry : undefined;
    if (entry === l.entry) return l;
    const { entry: _old, ...rest } = l;
    void _old;
    return entry ? { ...rest, entry } : rest;
  });
}

// ---------------------------------------------------------------- shapes

/** A rectangle's corners, clockwise on screen: middle (cx, cy), `w` along (ux, uy), `d` across. */
export function rectAt(cx: number, cy: number, w: number, d: number, ux: number, uy: number): CityPoint[] {
  const vx = -uy;
  const vy = ux;
  return clockwise([
    [cx - ux * (w / 2) - vx * (d / 2), cy - uy * (w / 2) - vy * (d / 2)],
    [cx + ux * (w / 2) - vx * (d / 2), cy + uy * (w / 2) - vy * (d / 2)],
    [cx + ux * (w / 2) + vx * (d / 2), cy + uy * (w / 2) + vy * (d / 2)],
    [cx - ux * (w / 2) + vx * (d / 2), cy - uy * (w / 2) + vy * (d / 2)],
  ]).map(r1p);
}

/** The nearest point on a polyline to (x, y): the point, the stretch it is on (from point `i`), and the distance. */
export function nearestOn(pts: readonly CityPoint[], x: number, y: number): { at: P; i: number; d: number } {
  let best = { at: (pts[0] ?? [x, y]) as P, i: 0, d: Infinity };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l2));
    const q: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const d = Math.hypot(q[0] - x, q[1] - y);
    if (d < best.d) best = { at: q, i: i - 1, d };
  }
  if (pts.length === 1) best = { at: [pts[0][0], pts[0][1]], i: 0, d: Math.hypot(pts[0][0] - x, pts[0][1] - y) };
  return best;
}

/** The way the nearest street runs where it passes (x, y), as a unit step, or east when there are none. */
export function streetWay(streets: readonly CityStreet[], x: number, y: number): [number, number] {
  let best: CityStreet | null = null;
  let near = { at: [x, y] as P, i: 0, d: Infinity };
  for (const s of streets) {
    const n = nearestOn(s.points, x, y);
    if (n.d < near.d) {
      near = n;
      best = s;
    }
  }
  if (!best || best.points.length < 2) return [1, 0];
  const a = best.points[near.i];
  const b = best.points[near.i + 1] ?? a;
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

/** Densely built kinds, whose houses are larger and stand to the street. */
const dense = (city: CityMap) => city.kind === 'town' || city.kind === 'city' || city.kind === 'walled-city' || city.kind === 'port' || city.kind === 'ruins';

/** A house dropped at (x, y) (Caleb: one at a time): the usual size for the town, its long side along the nearest street. */
export function houseAt(city: CityMap, x: number, y: number): CityPoint[] {
  const [ux, uy] = streetWay(city.streets, x, y);
  return dense(city) ? rectAt(x, y, 11, 8.5, ux, uy) : rectAt(x, y, 9.5, 7, ux, uy);
}

/** The smallest a house drawn by hand may be across, in meters (as the app's own). */
export const HOUSE_MIN = 2.6;

/** A house drawn by dragging from a to b: a rectangle with its sides along and across the nearest street at a; null while too small. */
export function houseFromDrag(city: CityMap, a: P, b: P): CityPoint[] | null {
  const [ux, uy] = streetWay(city.streets, a[0], a[1]);
  const vx = -uy;
  const vy = ux;
  const du = (b[0] - a[0]) * ux + (b[1] - a[1]) * uy;
  const dv = (b[0] - a[0]) * vx + (b[1] - a[1]) * vy;
  if (Math.abs(du) < HOUSE_MIN || Math.abs(dv) < HOUSE_MIN) return null;
  return rectAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(du), Math.abs(dv), ux, uy);
}

/** A plan turned `deg` degrees clockwise round (cx, cy). */
export function turned(pts: readonly CityPoint[], cx: number, cy: number, deg: number): CityPoint[] {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return pts.map(([x, y]) => r1p([cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]));
}

/** A plan moved by (dx, dy). */
export const moved = (pts: readonly CityPoint[], dx: number, dy: number): CityPoint[] => pts.map(([x, y]) => r1p([x + dx, y + dy]));

// ---------------------------------------------------------------- what is where

/** The building whose plan is under (x, y), the one drawn last where they overlap; -1 for none. */
export function buildingAt(buildings: readonly CityBuilding[], x: number, y: number): number {
  for (let i = buildings.length - 1; i >= 0; i--) if (inside(buildings[i].points, x, y)) return i;
  return -1;
}

/** How far (x, y) is from a plan: 0 inside it. */
function distToPlan(pts: readonly CityPoint[], x: number, y: number) {
  if (inside(pts, x, y)) return 0;
  let m = Infinity;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k];
    const b = pts[(k + 1) % pts.length];
    m = Math.min(m, segDist(x, y, a[0], a[1], b[0], b[1]));
  }
  return m;
}

/** The buildings a brush of radius r at (x, y) touches. */
export function buildingsTouched(buildings: readonly CityBuilding[], x: number, y: number, r: number): number[] {
  const out: number[] = [];
  buildings.forEach((b, i) => {
    if (distToPlan(b.points, x, y) <= r) out.push(i);
  });
  return out;
}

/** A landmark's footprint (the ground its picture stands on), in meters. */
export const footprint = footprintOf;

/** The landmarks a brush touches: those whose picture's box (`box`) it reaches. */
export function landmarksTouched(landmarks: readonly CityLandmark[], box: (l: CityLandmark) => { x0: number; y0: number; x1: number; y1: number }, x: number, y: number, r: number): string[] {
  return landmarks
    .filter((l) => {
      const b = box(l);
      return Math.hypot(Math.max(b.x0, Math.min(x, b.x1)) - x, Math.max(b.y0, Math.min(y, b.y1)) - y) <= r;
    })
    .map((l) => l.id);
}

/** The street under (x, y), within `tol` meters of its edge; the narrowest wins where they meet. */
export function streetAt(streets: readonly CityStreet[], x: number, y: number, tol: number): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const s of streets) {
    const d = nearestOn(s.points, x, y).d - s.width / 2;
    if (d <= tol && d < bestD) {
      bestD = d;
      best = s.id;
    }
  }
  return best;
}

/** The streets a brush touches. */
export const streetsTouched = (streets: readonly CityStreet[], x: number, y: number, r: number) => streets.filter((s) => nearestOn(s.points, x, y).d - s.width / 2 <= r).map((s) => s.id);

/** The wall under (x, y), within `tol` meters of its edge. */
export function wallAt(walls: readonly CityWall[], x: number, y: number, tol: number): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const w of walls) {
    const d = nearestOn(w.points, x, y).d - WALL_WIDTH / 2;
    if (d <= tol && d < bestD) {
      bestD = d;
      best = w.id;
    }
  }
  return best;
}

/** The walls a brush touches. */
export const wallsTouched = (walls: readonly CityWall[], x: number, y: number, r: number) => walls.filter((w) => nearestOn(w.points, x, y).d - WALL_WIDTH / 2 <= r).map((w) => w.id);

// ---------------------------------------------------------------- making way

/** Whether a plan meets a band `half` meters either side of a line (closed: back to its start). */
function meetsLine(pts: readonly CityPoint[], line: readonly CityPoint[], half: number, closed: boolean) {
  const ring = closed && line.length > 2 ? [...line, line[0]] : line;
  for (const q of pts) if (nearestOn(ring, q[0], q[1]).d <= half) return true;
  for (const q of ring) if (inside(pts, q[0], q[1])) return true;
  for (let i = 1; i < ring.length; i++)
    for (let k = 0; k < pts.length; k++) if (crossAt(ring[i - 1] as P, ring[i] as P, pts[k] as P, pts[(k + 1) % pts.length] as P) !== null) return true;
  return false;
}

/**
 * The houses and trees a street or wall of width `width` along `line` runs over, taken away
 * (Caleb: they make way; nothing else changes). The same arrays where nothing is in the way.
 */
export function makeWay(city: CityMap, line: readonly CityPoint[], width: number, closed = false): { buildings: CityBuilding[]; trees: CityTree[] } {
  const half = width / 2 + 0.4;
  const buildings = city.buildings.filter((b) => !meetsLine(b.points, line, half, closed));
  const ring = closed && line.length > 2 ? [...line, line[0]] : line;
  const trees = city.trees.filter((t) => nearestOn(ring, t.x, t.y).d > half + t.r * 0.4);
  return { buildings: buildings.length === city.buildings.length ? city.buildings : buildings, trees: trees.length === city.trees.length ? city.trees : trees };
}

/** The houses and trees standing on a landmark's footprint, taken away (as the app does when it lays a town out). */
export function clearFootprint(city: CityMap, l: CityLandmark, picture: LandmarkPicture): { buildings: CityBuilding[]; trees: CityTree[] } {
  const f = footprint(l, picture);
  const pad = 1.5;
  const under = (x: number, y: number) => x >= f.x0 - pad && x <= f.x1 + pad && y >= f.y0 - pad && y <= f.y1 + pad;
  const box: CityPoint[] = [
    [f.x0, f.y0],
    [f.x1, f.y0],
    [f.x1, f.y1],
    [f.x0, f.y1],
  ];
  const buildings = city.buildings.filter((b) => !b.points.some(([x, y]) => under(x, y)) && !under(...centroid(b.points)) && !inside(b.points, l.x, l.y) && !box.some(([x, y]) => inside(b.points, x, y)));
  const trees = city.trees.filter((t) => !under(t.x, t.y));
  return { buildings: buildings.length === city.buildings.length ? city.buildings : buildings, trees: trees.length === city.trees.length ? city.trees : trees };
}

// ---------------------------------------------------------------- streets and walls

export const STREET_KINDS: { kind: CityStreetKind; label: string; width: number }[] = [
  { kind: 'road', label: 'Road', width: ROAD_WIDTH },
  { kind: 'street', label: 'Street', width: STREET_WIDTH },
  { kind: 'lane', label: 'Lane', width: LANE_WIDTH },
];
export const widthOf = (k: CityStreetKind) => STREET_KINDS.find((s) => s.kind === k)?.width ?? STREET_WIDTH;

/**
 * Where a line being drawn goes at (x, y): onto a street's or wall's own point within `tol`
 * meters, else onto its line, so that what is drawn joins what is there.
 */
export function snapPoint(city: CityMap, x: number, y: number, tol: number): P {
  const lines = [...city.streets.map((s) => s.points), ...city.walls.map((w) => w.points)];
  let best: P = [x, y];
  let bestD = tol;
  for (const pts of lines)
    for (const q of pts) {
      const d = Math.hypot(q[0] - x, q[1] - y);
      if (d < bestD) {
        bestD = d;
        best = [q[0], q[1]];
      }
    }
  if (bestD < tol) return best;
  bestD = tol * 0.7;
  for (const pts of lines) {
    const n = nearestOn(pts, x, y);
    if (n.d < bestD) {
      bestD = n.d;
      best = n.at;
    }
  }
  return [r1(best[0]), r1(best[1])];
}

/** The compass direction across a line at point i (its normal), pointing away from (cx, cy). */
function across(pts: readonly CityPoint[], i: number, x: number, y: number, cx: number, cy: number) {
  const a = pts[i];
  const b = pts[i + 1] ?? pts[i];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let nx = -(b[1] - a[1]) / l;
  let ny = (b[0] - a[0]) / l;
  if (nx * (x - cx) + ny * (y - cy) < 0) {
    nx = -nx;
    ny = -ny;
  }
  return Math.round(compassOfStep([nx, ny]));
}

/** Gates where roads and streets cross a wall drawn by hand. */
export function gatesFor(city: CityMap, pts: readonly CityPoint[], closed: boolean): CityWall['gates'] {
  const ring = closed && pts.length > 2 ? [...pts, pts[0]] : pts;
  const gates: CityWall['gates'] = [];
  for (const s of city.streets) {
    if (s.kind === 'lane') continue;
    for (let i = 1; i < s.points.length; i++)
      for (let j = 1; j < ring.length; j++) {
        const t = crossAt(s.points[i - 1] as P, s.points[i] as P, ring[j - 1] as P, ring[j] as P);
        if (t === null) continue;
        const a = s.points[i - 1];
        const b = s.points[i];
        const x = a[0] + (b[0] - a[0]) * t;
        const y = a[1] + (b[1] - a[1]) * t;
        if (gates.some((g) => Math.hypot(g.x - x, g.y - y) < 15)) continue;
        gates.push({ x: r1(x), y: r1(y), angle: across(ring, j - 1, x, y, city.width / 2, city.height / 2) });
      }
  }
  return gates;
}

/** A wall drawn by hand: its gates where roads and streets cross it, and a tower at each corner and every 70 m (as the app's own). */
export function newWall(city: CityMap, id: string, pts: CityPoint[], closed: boolean): CityWall {
  const points = closed ? [...pts, pts[0]] : pts;
  const gates = gatesFor(city, pts, closed);
  return { id, points, closed, towers: towersAlong(points as P[], closed, gates, 70), gates };
}

/** A gate placed by hand on a wall at the point nearest (x, y). */
export function gateOn(city: CityMap, w: CityWall, x: number, y: number) {
  const n = nearestOn(w.points, x, y);
  return { x: r1(n.at[0]), y: r1(n.at[1]), angle: across(w.points, n.i, n.at[0], n.at[1], city.width / 2, city.height / 2) };
}

/** A wall reshaped: its gates and towers kept, each moved onto the nearest point of its new line. */
export function reshapedWall(w: CityWall, points: CityPoint[]): CityWall {
  const onto = (x: number, y: number) => nearestOn(points, x, y).at;
  return {
    ...w,
    points,
    towers: w.towers.map(([x, y]) => r1p(onto(x, y))),
    gates: w.gates.map((g) => {
      const [x, y] = onto(g.x, g.y);
      return { ...g, x: r1(x), y: r1(y) };
    }),
  };
}

// ---------------------------------------------------------------- districts

/** A block: which district holds it and where it is in that district's list. */
export interface BlockRef {
  district: number;
  area: number;
}

/** The blocks a district brush of radius r at (x, y) reaches: the one under it, and those whose middle is within r. */
export function blocksUnder(districts: readonly CityDistrict[], x: number, y: number, r: number): BlockRef[] {
  const out: BlockRef[] = [];
  districts.forEach((d, di) =>
    d.areas.forEach((a, ai) => {
      if (inside(a, x, y)) return void out.push({ district: di, area: ai });
      const [cx, cy] = centroid(a);
      if (Math.hypot(cx - x, cy - y) <= r) out.push({ district: di, area: ai });
    }),
  );
  return out;
}

/** The districts with those blocks given to district `to` (by ID). The same array when nothing moves. */
export function paintBlocks(districts: readonly CityDistrict[], blocks: readonly BlockRef[], to: string): CityDistrict[] {
  const target = districts.findIndex((d) => d.id === to);
  const moving = blocks.filter((b) => b.district !== target);
  if (target < 0 || !moving.length) return districts as CityDistrict[];
  const taken = new Set(moving.map((b) => `${b.district}:${b.area}`));
  const given = moving.map((b) => districts[b.district].areas[b.area]);
  return districts.map((d, di) => {
    const areas = d.areas.filter((_, ai) => !taken.has(`${di}:${ai}`));
    return di === target ? { ...d, areas: [...areas, ...given] } : areas.length === d.areas.length ? d : { ...d, areas };
  });
}

/** The districts with one taken away: each of its blocks goes to the district of the nearest other block. */
export function withoutDistrict(districts: readonly CityDistrict[], id: string): CityDistrict[] {
  const gone = districts.find((d) => d.id === id);
  const rest = districts.filter((d) => d.id !== id).map((d) => ({ ...d, areas: [...d.areas] }));
  if (!gone || !rest.length) return rest;
  const middles = rest.map((d) => d.areas.map((a) => centroid(a)));
  for (const a of gone.areas) {
    const [x, y] = centroid(a);
    let best = 0;
    let bestD = Infinity;
    middles.forEach((ms, di) =>
      ms.forEach(([mx, my]) => {
        const d = Math.hypot(mx - x, my - y);
        if (d < bestD) {
          bestD = d;
          best = di;
        }
      }),
    );
    rest[best].areas.push(a);
  }
  return rest;
}

/** Each building's district, from the block its middle stands in (none outside every district). */
export function withDistricts(buildings: readonly CityBuilding[], districts: readonly CityDistrict[]): CityBuilding[] {
  let changed = false;
  const out = buildings.map((b) => {
    const [x, y] = centroid(b.points);
    const d = districts.find((q) => q.areas.some((a) => inside(a, x, y)))?.id;
    if (d === b.district) return b;
    changed = true;
    const { district: _old, ...rest } = b;
    void _old;
    return d ? { ...rest, district: d } : rest;
  });
  return changed ? out : (buildings as CityBuilding[]);
}

/** A new landmark's width in meters for each picture: about what the app gives its own. */
export const LANDMARK_SIZE: Record<LandmarkPicture, number> = { castle: 30, fortress: 36, temple: 30, shrine: 8, tower: 9, monument: 6, lighthouse: 10, tomb: 8 };

// ---------------------------------------------------------------- lines by hand

/** A line's points that can be dragged: a closed wall's last point is its first again, so it is left out. */
export const handlesOf = (pts: readonly CityPoint[], closed: boolean): CityPoint[] => (closed && pts.length > 2 ? pts.slice(0, -1) : pts.slice());

/** The line with its point `i` (a handle) moved to q; a closed wall's last point moves with its first. */
export function withPoint(pts: readonly CityPoint[], closed: boolean, i: number, q: P): CityPoint[] {
  const out = pts.slice();
  out[i] = r1p(q);
  if (closed && i === 0 && out.length > 2) out[out.length - 1] = out[0];
  return out;
}

/** The line without its point `i` (a handle); null when too few would be left (two, or three round a closed wall). */
export function withoutPoint(pts: readonly CityPoint[], closed: boolean, i: number): CityPoint[] | null {
  const h = handlesOf(pts, closed);
  if (h.length <= (closed ? 3 : 2)) return null;
  h.splice(i, 1);
  return closed ? [...h, h[0]] : h;
}

/** The line with a point put in where it passes nearest (x, y), and that point's index. */
export function withPointAt(pts: readonly CityPoint[], x: number, y: number): { points: CityPoint[]; i: number } {
  const n = nearestOn(pts, x, y);
  const out = pts.slice();
  out.splice(n.i + 1, 0, r1p(n.at));
  return { points: out, i: n.i + 1 };
}

/** A line's length in meters. */
export function lengthOf(pts: readonly CityPoint[]) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return l;
}

/** A plan's length along its first side and its depth across it, in meters. */
export function planSize(pts: readonly CityPoint[]): { length: number; depth: number } {
  if (pts.length < 2) return { length: 0, depth: 0 };
  const l = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) || 1;
  const ux = (pts[1][0] - pts[0][0]) / l;
  const uy = (pts[1][1] - pts[0][1]) / l;
  let [a0, a1, b0, b1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of pts) {
    const a = x * ux + y * uy;
    const b = -x * uy + y * ux;
    [a0, a1, b0, b1] = [Math.min(a0, a), Math.max(a1, a), Math.min(b0, b), Math.max(b1, b)];
  }
  return { length: a1 - a0, depth: b1 - b0 };
}

/** The brush's radius in meters, from its size slider (0 to 100): 2 m to 60 m. */
export const brushRadius = (step: number) => 2 * Math.pow(30, step / 100);
