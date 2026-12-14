import { newId } from '../ids';
import { seededRandom } from '../rng';
import { area2, centroid, inside, segDist } from '../city/geometry';
import type { BuildingPlan, CityPoint, PlanDoor, PlanDoorKind, PlanFurniture, PlanLevel, PlanRoom, PlanRubble, PlanStair, PlanWall, PlanWater, PlanWindow, PlanWindowKind } from '../world/types';
import { FURNITURE, depthOf } from './furniture';
import { ORDINALS } from './parts';

// What the tools that change a building plan by hand work out (part 3, Caleb): what is under the
// pointer, where a new point snaps to, a room filling the walls round a click, the outside walls a
// new level starts with, the stairs that go together. In meters, north up. Our own code.

export type P = CityPoint;
export const r2 = (v: number) => Math.round(v * 100) / 100;
export const rp = (p: readonly [number, number]): P => [r2(p[0]), r2(p[1])];

/** A brush's radius in meters, from its slider (0 to 100): from 0.25 m to 12 m. */
export const brushRadius = (step: number) => 0.25 * Math.pow(48, step / 100);

// ---------------------------------------------------------------- lines and outlines

/** A wall's line with its closing side (a closed wall stored without its first point again gets it). */
export function lineOf(w: { points: readonly P[]; closed: boolean }): P[] {
  const pts = w.points;
  if (!w.closed || pts.length < 3) return pts.slice();
  const [a, b] = [pts[0], pts[pts.length - 1]];
  return a[0] === b[0] && a[1] === b[1] ? pts.slice() : [...pts, pts[0]];
}
/** A wall's own corners: a closed wall's without its first again. */
export function cornersOf(w: { points: readonly P[]; closed: boolean }): P[] {
  const pts = w.points;
  if (!w.closed || pts.length < 4) return pts.slice();
  const [a, b] = [pts[0], pts[pts.length - 1]];
  return a[0] === b[0] && a[1] === b[1] ? pts.slice(0, -1) : pts.slice();
}
/** A wall's points from its corners: closed round as the app's own (its first point again at its end). */
export const wallPoints = (corners: readonly P[], closed: boolean): P[] => (closed && corners.length > 2 ? [...corners.map(rp), rp(corners[0])] : corners.map(rp));

/** The nearest point on a line (open), the segment it is on and how far. */
export function nearestOn(pts: readonly P[], x: number, y: number): { at: P; i: number; d: number } {
  let best = { at: (pts[0] ?? [x, y]) as P, i: 0, d: pts.length ? Math.hypot(pts[0][0] - x, pts[0][1] - y) : Infinity };
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l2));
    const q: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const d = Math.hypot(q[0] - x, q[1] - y);
    if (d < best.d) best = { at: q, i: i - 1, d };
  }
  return best;
}
/** An outline closed round (a room's, water's): its last side back to its first point included. */
export const ringLine = (pts: readonly P[]): P[] => (pts.length > 2 ? [...pts, pts[0]] : pts.slice());

/** A shape's points moved. */
export const moved = (pts: readonly P[], dx: number, dy: number): P[] => pts.map(([x, y]) => rp([x + dx, y + dy]));

/** A direction in degrees, clockwise from east (y runs south), from 0 to 360. */
export const degOf = (dx: number, dy: number) => r2(((((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360);
/** A wall's direction as a door's or window's angle (either way along it will do): 0 to 180. */
export const wallAngle = (dx: number, dy: number) => r2(degOf(dx, dy) % 180);

/** A point kept to steps of 45° from another (Shift while drawing). */
export function constrain(from: P, to: P): P {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy);
  const q = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
  return [from[0] + Math.cos(q) * len, from[1] + Math.sin(q) * len];
}

// ---------------------------------------------------------------- a line's points, by hand

/** The points that can be dragged: a closed line's corners (not its first point again). */
export const handlesOf = (pts: readonly P[], closed: boolean): P[] => cornersOf({ points: pts, closed });
/** A line with one of its points moved (a closed wall's first, and its last with it). */
export function withPoint(pts: readonly P[], closed: boolean, i: number, q: P): P[] {
  const c = handlesOf(pts, closed);
  c[i] = rp(q);
  const repeat = closed && pts.length > 3 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
  return repeat ? [...c, c[0]] : c;
}
/** A line without one of its points, or null when too few would be left. */
export function withoutPoint(pts: readonly P[], closed: boolean, i: number): P[] | null {
  const c = handlesOf(pts, closed);
  if (c.length <= (closed ? 3 : 2)) return null;
  c.splice(i, 1);
  const repeat = closed && pts.length > 3 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
  return repeat ? [...c, c[0]] : c;
}
/** A line with a point put in on it, nearest (x, y). */
export function withPointAt(pts: readonly P[], closed: boolean, x: number, y: number): P[] {
  const line = closed ? lineOf({ points: pts, closed }) : pts.slice();
  const n = nearestOn(line, x, y);
  const c = handlesOf(pts, closed);
  c.splice(n.i + 1, 0, rp(n.at));
  const repeat = closed && pts.length > 3 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
  return repeat ? [...c, c[0]] : c;
}

// ---------------------------------------------------------------- snapping

/**
 * Where a point drawn by hand goes: onto a corner of a wall, room or water within `tol` (or where
 * two walls meet), else onto a wall's line within `tol`, else where it is.
 */
export function snapPoint(level: PlanLevel, x: number, y: number, tol: number, skip?: string): P {
  let best: P | null = null;
  let bd = tol;
  const consider = (p: readonly [number, number]) => {
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d < bd) {
      bd = d;
      best = [p[0], p[1]];
    }
  };
  for (const w of level.walls) if (w.id !== skip) for (const p of w.points) consider(p);
  for (const r of level.rooms) if (r.id !== skip) for (const p of r.points) consider(p);
  for (const a of level.water) if (a.id !== skip) for (const p of a.points) consider(p);
  for (const p of meetings(level.walls.filter((w) => w.id !== skip), 0)) consider(p.at);
  if (best) return rp(best);
  bd = tol;
  for (const w of level.walls) {
    if (w.id === skip) continue;
    const n = nearestOn(lineOf(w), x, y);
    if (n.d < bd) {
      bd = n.d;
      best = n.at;
    }
  }
  return rp(best ?? [x, y]);
}

const meetCache = new WeakMap<readonly PlanWall[], { extra: number; list: { at: P; reach: number }[] }>();

/** Where walls' lines meet or cross (a wall's end reaching another's line, within half its thickness past it). Kept for a level's walls as they are. */
function meetings(walls: readonly PlanWall[], extra: number): { at: P; reach: number }[] {
  const had = meetCache.get(walls);
  if (had && had.extra === extra) return had.list;
  const list = meetingsOf(walls, extra);
  meetCache.set(walls, { extra, list });
  return list;
}
function meetingsOf(walls: readonly PlanWall[], extra: number): { at: P; reach: number }[] {
  const segs: { a: P; b: P; t: number }[] = [];
  for (const w of walls) {
    const line = lineOf(w);
    for (let i = 1; i < line.length; i++) segs.push({ a: line[i - 1], b: line[i], t: w.thickness });
  }
  const out: { at: P; reach: number }[] = [];
  if (segs.length > 3000) return out;
  for (let i = 0; i < segs.length; i++)
    for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i];
      const q = segs[j];
      const rx = s.b[0] - s.a[0];
      const ry = s.b[1] - s.a[1];
      const sx = q.b[0] - q.a[0];
      const sy = q.b[1] - q.a[1];
      const den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((q.a[0] - s.a[0]) * sy - (q.a[1] - s.a[1]) * sx) / den;
      const u = ((q.a[0] - s.a[0]) * ry - (q.a[1] - s.a[1]) * rx) / den;
      const ls = Math.hypot(rx, ry) || 1;
      const lq = Math.hypot(sx, sy) || 1;
      const es = (s.t / 2 + extra) / ls;
      const eq = (q.t / 2 + extra) / lq;
      if (t < -eq || t > 1 + eq || u < -es || u > 1 + es) continue;
      out.push({ at: [s.a[0] + rx * t, s.a[1] + ry * t], reach: Math.max(s.t, q.t) / 2 });
    }
  return out;
}

// ---------------------------------------------------------------- walls

/** The wall under a point (within its thickness and `tol`), the nearest. */
export function wallAt(walls: readonly PlanWall[], x: number, y: number, tol: number): string | null {
  let best: string | null = null;
  let bd = Infinity;
  for (const w of walls) {
    const d = nearestOn(lineOf(w), x, y).d - w.thickness / 2;
    if (d <= tol && d < bd) {
      bd = d;
      best = w.id;
    }
  }
  return best;
}
export const wallsTouched = (walls: readonly PlanWall[], x: number, y: number, r: number) => walls.filter((w) => nearestOn(lineOf(w), x, y).d - w.thickness / 2 <= r).map((w) => w.id);

/** The nearest point on a wall's line within reach (half its thickness and `reach`): where a door or window there goes, and which way it runs. */
export function onWall(walls: readonly PlanWall[], x: number, y: number, reach: number): { wall: PlanWall; at: P; angle: number; t: number } | null {
  let best: { wall: PlanWall; at: P; angle: number; t: number } | null = null;
  let bd = Infinity;
  for (const w of walls) {
    const line = lineOf(w);
    const n = nearestOn(line, x, y);
    const d = n.d - w.thickness / 2;
    if (d > reach || d >= bd || line.length < 2) continue;
    bd = d;
    const a = line[n.i];
    const b = line[n.i + 1] ?? a;
    best = { wall: w, at: rp(n.at), angle: wallAngle(b[0] - a[0], b[1] - a[1]), t: w.thickness };
  }
  return best;
}

/** Whether a door or window is in a wall (its middle on the wall's line). */
export const inWall = (o: { x: number; y: number }, w: PlanWall) => nearestOn(lineOf(w), o.x, o.y).d <= Math.max(0.05, w.thickness / 2);

/** A door or window in a reshaped wall: moved onto the nearest point of its new line, turned along it. */
export function followWall<T extends { x: number; y: number; angle: number }>(o: T, line: readonly P[]): T {
  const n = nearestOn(line, o.x, o.y);
  const a = line[n.i];
  const b = line[n.i + 1] ?? a;
  return { ...o, x: r2(n.at[0]), y: r2(n.at[1]), angle: wallAngle(b[0] - a[0], b[1] - a[1]) };
}

/**
 * A level's walls changed: doors and windows in walls taken away go with them; those in walls
 * reshaped follow them (as a city wall's gates). `before` is the level as it was.
 */
export function openingsAfter(before: PlanLevel, walls: readonly PlanWall[]): { doors: PlanDoor[]; windows: PlanWindow[] } {
  const now = new Map(walls.map((w) => [w.id, w]));
  const fix = <T extends PlanDoor | PlanWindow>(list: readonly T[]): T[] => {
    const out: T[] = [];
    for (const o of list) {
      const was = before.walls.find((w) => inWall(o, w));
      if (!was) {
        out.push(o);
        continue;
      }
      const w = now.get(was.id);
      if (!w) continue;
      out.push(w === was ? o : followWall(o, lineOf(w)));
    }
    return out;
  };
  return { doors: fix(before.doors), windows: fix(before.windows) };
}

// ---------------------------------------------------------------- doors and windows

export type OpeningKind = PlanDoorKind | PlanWindowKind;
export const OPENING_KINDS: { kind: OpeningKind; label: string; width: number; window: boolean }[] = [
  { kind: 'door', label: 'Door', width: 1, window: false },
  { kind: 'double', label: 'Double door', width: 1.8, window: false },
  { kind: 'arch', label: 'Archway', width: 1.6, window: false },
  { kind: 'portcullis', label: 'Portcullis', width: 2.4, window: false },
  { kind: 'secret', label: 'Secret door', width: 1, window: false },
  { kind: 'window', label: 'Window', width: 1, window: true },
  { kind: 'slit', label: 'Arrow slit', width: 0.5, window: true },
];
export const isWindowKind = (k: OpeningKind): k is PlanWindowKind => k === 'window' || k === 'slit';
export const openingLabel = (k: OpeningKind) => OPENING_KINDS.find((o) => o.kind === k)?.label ?? k;

/** The wall's thickness where an opening is (as it is drawn: the nearest wall's). */
export function thicknessAt(walls: readonly PlanWall[], x: number, y: number) {
  let t = 0.5;
  let bd = Infinity;
  for (const w of walls) {
    const d = nearestOn(lineOf(w), x, y).d;
    if (d < bd) {
      bd = d;
      t = w.thickness;
    }
  }
  return t;
}
/** An opening's outline: along its wall its width, across it the wall's thickness. */
export function openingBox(o: { x: number; y: number; angle: number; width: number }, t: number): P[] {
  const a = (o.angle * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const hw = o.width / 2;
  const ht = t / 2;
  return [
    [o.x - ux * hw + uy * ht, o.y - uy * hw - ux * ht],
    [o.x + ux * hw + uy * ht, o.y + uy * hw - ux * ht],
    [o.x + ux * hw - uy * ht, o.y + uy * hw + ux * ht],
    [o.x - ux * hw - uy * ht, o.y - uy * hw + ux * ht],
  ];
}
/** How far a point is from an opening (0 inside it). */
function openingDist(o: { x: number; y: number; angle: number; width: number }, t: number, x: number, y: number) {
  const a = (o.angle * Math.PI) / 180;
  const dx = x - o.x;
  const dy = y - o.y;
  const u = Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) - o.width / 2;
  const v = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) - t / 2;
  return Math.hypot(Math.max(0, u), Math.max(0, v));
}
/** The door or window under a point, within `tol` (the nearest). */
export function openingAt(level: PlanLevel, x: number, y: number, tol: number): { id: string; window: boolean } | null {
  let best: { id: string; window: boolean } | null = null;
  let bd = Infinity;
  for (const [list, window] of [
    [level.doors, false],
    [level.windows, true],
  ] as const)
    for (const o of list) {
      const d = openingDist(o, thicknessAt(level.walls, o.x, o.y), x, y);
      if (d <= tol && d < bd) {
        bd = d;
        best = { id: o.id, window };
      }
    }
  return best;
}
export const openingsTouched = (level: PlanLevel, x: number, y: number, r: number) =>
  [...level.doors, ...level.windows].filter((o) => openingDist(o, thicknessAt(level.walls, o.x, o.y), x, y) <= r).map((o) => o.id);

// ---------------------------------------------------------------- rooms

/** The room under a point: the last drawn where they overlap (it is drawn over the others). */
export function roomAt(rooms: readonly PlanRoom[], x: number, y: number): PlanRoom | null {
  for (let i = rooms.length - 1; i >= 0; i--) if (rooms[i].points.length > 2 && inside(rooms[i].points, x, y)) return rooms[i];
  return null;
}
export const roomsTouched = (rooms: readonly PlanRoom[], x: number, y: number, r: number) => rooms.filter((q) => q.points.length > 2 && (inside(q.points, x, y) || nearestOn(ringLine(q.points), x, y).d <= r)).map((q) => q.id);
export const areaOfRoom = (pts: readonly P[]) => Math.abs(area2(pts)) / 2;

/**
 * A room filling the walls round a point (Caleb: a click inside walls makes a room there): its
 * outline along the middle of the walls, as the app's own rooms. Null with why when the point is in
 * a wall, or the walls do not close round it.
 */
export function fillRoom(level: PlanLevel, W: number, H: number, x: number, y: number): { points: P[] } | { error: 'wall' | 'open' | 'small' } {
  if (x < 0 || y < 0 || x > W || y > H) return { error: 'open' };
  const c = Math.max(0.04, Math.min(0.3, Math.max(W, H) / 1500));
  const cols = Math.ceil(W / c) + 2;
  const rows = Math.ceil(H / c) + 2;
  if (typeof document === 'undefined') return { error: 'open' };
  // The walls drawn small, one cell round the sheet left empty (reaching it means the walls are open).
  const cv = document.createElement('canvas');
  cv.width = cols;
  cv.height = rows;
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) return { error: 'open' };
  g.setTransform(1 / c, 0, 0, 1 / c, 1, 1);
  g.strokeStyle = '#000';
  g.lineJoin = 'miter';
  g.lineCap = 'square';
  for (const w of level.walls) {
    const p = new Path2D();
    const pts = lineOf(w);
    if (pts.length < 2) continue;
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
    if (w.closed) p.closePath();
    g.lineWidth = Math.max(w.thickness, c * 2);
    g.stroke(p);
  }
  const img = g.getImageData(0, 0, cols, rows).data;
  const n = cols * rows;
  const solid = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (img[i * 4 + 3] > 60) solid[i] = 1;
  const ci = Math.floor(x / c) + 1;
  const cj = Math.floor(y / c) + 1;
  const start = cj * cols + ci;
  if (solid[start]) return { error: 'wall' };
  // Flood the cells from the click (four ways); reaching the sheet's edge means the walls are open.
  const fill = new Uint8Array(n);
  const stack = [start];
  fill[start] = 1;
  let count = 0;
  while (stack.length) {
    const k = stack.pop()!;
    count++;
    const i = k % cols;
    const j = (k - i) / cols;
    if (i === 0 || j === 0 || i === cols - 1 || j === rows - 1) return { error: 'open' };
    for (const q of [k - 1, k + 1, k - cols, k + cols])
      if (!fill[q] && !solid[q]) {
        fill[q] = 1;
        stack.push(q);
      }
  }
  if (count * c * c < 0.5) return { error: 'small' };
  // The outline of the cells filled (along the walls' faces), simplified.
  const face = simplify(outlineOf(fill, cols, rows).map(([i, j]) => [(i - 1) * c, (j - 1) * c] as P), c * 1.2);
  if (face.length < 3) return { error: 'small' };
  // Each side of the outline along a wall's face is moved onto that wall's middle: each corner
  // where the lines of the walls along its two sides cross (or onto the one wall's line).
  const segs: { a: P; b: P; t: number }[] = [];
  for (const w of level.walls) {
    const ln = lineOf(w);
    for (let i = 1; i < ln.length; i++) if (Math.hypot(ln[i][0] - ln[i - 1][0], ln[i][1] - ln[i - 1][1]) > 1e-6) segs.push({ a: ln[i - 1], b: ln[i], t: w.thickness });
  }
  const sideWall = face.map((v, i) => {
    const u = face[(i + 1) % face.length];
    const len = Math.hypot(u[0] - v[0], u[1] - v[1]) || 1;
    const dx = (u[0] - v[0]) / len;
    const dy = (u[1] - v[1]) / len;
    const mx = (v[0] + u[0]) / 2;
    const my = (v[1] + u[1]) / 2;
    let best: { a: P; b: P; t: number } | null = null;
    let bd = Infinity;
    for (const sg of segs) {
      const sl = Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]);
      // Along it (within 25°), and its face where the side is.
      if (Math.abs(dx * (sg.b[1] - sg.a[1]) - dy * (sg.b[0] - sg.a[0])) / sl > 0.42) continue;
      const d = segDist(mx, my, sg.a[0], sg.a[1], sg.b[0], sg.b[1]);
      if (d > sg.t / 2 + c * 3) continue;
      const off = Math.abs(d - sg.t / 2);
      if (off < bd) {
        bd = off;
        best = sg;
      }
    }
    return best;
  });
  /** The nearest point to (x, y) on the line through a segment (not only between its ends). */
  const ontoLine = (sg: { a: P; b: P }, x: number, y: number): P => {
    const ex = sg.b[0] - sg.a[0];
    const ey = sg.b[1] - sg.a[1];
    const t = ((x - sg.a[0]) * ex + (y - sg.a[1]) * ey) / (ex * ex + ey * ey);
    return [sg.a[0] + ex * t, sg.a[1] + ey * t];
  };
  const out: P[] = face.map(([px, py], i) => {
    const A = sideWall[(i + face.length - 1) % face.length];
    const B = sideWall[i];
    if (!A && !B) return [px, py];
    if (!A || !B || A === B) return ontoLine((A ?? B)!, px, py);
    const rx = A.b[0] - A.a[0];
    const ry = A.b[1] - A.a[1];
    const sx = B.b[0] - B.a[0];
    const sy = B.b[1] - B.a[1];
    const den = rx * sy - ry * sx;
    const near = (q: P) => Math.hypot(q[0] - px, q[1] - py) <= Math.max(A.t, B.t) * 1.2 + c * 4;
    if (Math.abs(den) > 1e-9) {
      const t = ((B.a[0] - A.a[0]) * sy - (B.a[1] - A.a[1]) * sx) / den;
      const q: P = [A.a[0] + rx * t, A.a[1] + ry * t];
      if (near(q)) return q;
    }
    // Side by side, or crossing far off: onto the nearer of the two.
    const qa = ontoLine(A, px, py);
    const qb = ontoLine(B, px, py);
    return Math.hypot(qa[0] - px, qa[1] - py) <= Math.hypot(qb[0] - px, qb[1] - py) ? qa : qb;
  });
  const pts = straight(out.map(rp));
  return pts.length >= 3 ? { points: pts } : { error: 'small' };
}

/** The outline round the cells marked (the largest of the outlines, so not round holes), as cell corners. */
function outlineOf(mask: Uint8Array, cols: number, rows: number): P[] {
  // The sides of the cells marked whose neighbour is not, each going clockwise round its cell.
  const next = new Map<number, number[]>();
  const key = (i: number, j: number) => j * (cols + 1) + i;
  const add = (a: number, b: number) => {
    const l = next.get(a);
    if (l) l.push(b);
    else next.set(a, [b]);
  };
  const on = (i: number, j: number) => i >= 0 && j >= 0 && i < cols && j < rows && mask[j * cols + i] === 1;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      if (!on(i, j)) continue;
      if (!on(i, j - 1)) add(key(i, j), key(i + 1, j));
      if (!on(i + 1, j)) add(key(i + 1, j), key(i + 1, j + 1));
      if (!on(i, j + 1)) add(key(i + 1, j + 1), key(i, j + 1));
      if (!on(i - 1, j)) add(key(i, j + 1), key(i, j));
    }
  let best: P[] = [];
  let bestArea = 0;
  for (const [s] of next) {
    const list = next.get(s);
    if (!list?.length) continue;
    const loop: P[] = [];
    let k = s;
    for (let guard = 0; guard < 4_000_000; guard++) {
      const l = next.get(k);
      if (!l?.length) break;
      const to = l.pop()!;
      loop.push([k % (cols + 1), Math.floor(k / (cols + 1))]);
      k = to;
      if (k === s) break;
    }
    const a = Math.abs(area2(loop));
    if (a > bestArea) {
      bestArea = a;
      best = loop;
    }
  }
  return best;
}

/** A closed outline with the points it can do without taken out (Douglas and Peucker's way). */
function simplify(pts: P[], tol: number): P[] {
  if (pts.length < 4) return pts;
  // From the point farthest from the first, so the outline is cut into two halves.
  let far = 0;
  let fd = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]);
    if (d > fd) {
      fd = d;
      far = i;
    }
  }
  const half = (a: number, b: number): P[] => {
    const seg = pts.slice(a, b + 1);
    const keep = new Uint8Array(seg.length);
    keep[0] = keep[seg.length - 1] = 1;
    const stack: [number, number][] = [[0, seg.length - 1]];
    while (stack.length) {
      const [i, j] = stack.pop()!;
      let m = -1;
      let md = tol;
      for (let k = i + 1; k < j; k++) {
        const d = segDist(seg[k][0], seg[k][1], seg[i][0], seg[i][1], seg[j][0], seg[j][1]);
        if (d > md) {
          md = d;
          m = k;
        }
      }
      if (m >= 0) {
        keep[m] = 1;
        stack.push([i, m], [m, j]);
      }
    }
    return seg.filter((_, k) => keep[k]);
  };
  const first = half(0, far);
  const second = half(far, pts.length - 1);
  // Back to the start: the last point's side to the first is kept as it is.
  return [...first, ...second.slice(1)];
}

/** An outline without points repeated, or lying on the straight line between their neighbours. */
function straight(pts: P[]): P[] {
  let out = pts.filter((p, i) => {
    const q = pts[(i + pts.length - 1) % pts.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.01;
  });
  for (let pass = 0; pass < 3 && out.length > 3; pass++)
    out = out.filter((p, i) => {
      const a = out[(i + out.length - 1) % out.length];
      const b = out[(i + 1) % out.length];
      return segDist(p[0], p[1], a[0], a[1], b[0], b[1]) > 0.02;
    });
  return out;
}

// ---------------------------------------------------------------- levels

/**
 * The outside walls of a level (Caleb: a new level starts with those of the level next to it): the
 * stretches of its walls with no room on one side, or only one open to the sky. A wall kept whole is
 * kept as it is; the others as the stretches outside.
 */
export function outerWalls(level: PlanLevel): PlanWall[] {
  const indoors = (x: number, y: number) => level.rooms.some((r) => !r.open && r.points.length > 2 && inside(r.points, x, y));
  const out: PlanWall[] = [];
  const STEP = 0.25;
  for (const w of level.walls) {
    const line = lineOf(w);
    if (line.length < 2) continue;
    const off = w.thickness / 2 + 0.3;
    // Along the wall, each bit's middle: outside on one side or the other.
    const bits: { a: P; b: P; keep: boolean }[] = [];
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1];
      const [bx, by] = line[i];
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 1e-6) continue;
      const nx = -(by - ay) / len;
      const ny = (bx - ax) / len;
      const n = Math.max(1, Math.round(len / STEP));
      for (let k = 0; k < n; k++) {
        const t0 = k / n;
        const t1 = (k + 1) / n;
        const tm = (t0 + t1) / 2;
        const mx = ax + (bx - ax) * tm;
        const my = ay + (by - ay) * tm;
        const keep = !indoors(mx + nx * off, my + ny * off) || !indoors(mx - nx * off, my - ny * off);
        bits.push({ a: [ax + (bx - ax) * t0, ay + (by - ay) * t0], b: [ax + (bx - ax) * t1, ay + (by - ay) * t1], keep });
      }
    }
    if (!bits.length) continue;
    if (bits.every((b) => b.keep)) {
      out.push({ ...w, id: newId(), points: w.points.map(rp) });
      continue;
    }
    // The stretches kept, joined along the wall (round its corners), and round its closing point when closed.
    const runs: P[][] = [];
    let cur: P[] | null = null;
    for (const b of bits) {
      if (!b.keep) {
        cur = null;
        continue;
      }
      if (!cur) runs.push((cur = [b.a]));
      const last = cur[cur.length - 1];
      // A corner of the wall's own: kept as a point.
      if (Math.hypot(last[0] - b.a[0], last[1] - b.a[1]) > 1e-6) cur.push(b.a);
      cur.push(b.b);
    }
    if (w.closed && runs.length > 1 && bits[0].keep && bits[bits.length - 1].keep) {
      const first = runs.shift()!;
      runs[runs.length - 1] = [...runs[runs.length - 1], ...first.slice(1)];
    }
    for (const r of runs) {
      // Only the points where it turns.
      const pts = r.filter((p, i) => {
        if (i === 0 || i === r.length - 1) return true;
        const a = r[i - 1];
        const b = r[i + 1];
        return segDist(p[0], p[1], a[0], a[1], b[0], b[1]) > 1e-4;
      });
      const len = pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);
      if (len >= 0.3) out.push({ id: newId(), points: pts.map(rp), closed: false, thickness: w.thickness });
    }
  }
  return out;
}

/** An empty level, named, with the walls given. */
export function newLevel(name: string, below: boolean, walls: PlanWall[]): PlanLevel {
  return { id: newId(), name, below, walls, doors: [], windows: [], stairs: [], rooms: [], furniture: [], rubble: [], water: [], texts: [], decorations: [] };
}

/** A name for a level added on top (the next floor up) or at the bottom (the next one down). */
export function levelName(plan: BuildingPlan, top: boolean): string {
  const names = new Set(plan.levels.map((l) => l.name));
  const free = (n: string) => {
    if (!names.has(n)) return n;
    for (let k = 2; ; k++) if (!names.has(`${n} ${k}`)) return `${n} ${k}`;
  };
  if (top) {
    const above = plan.levels.filter((l) => !l.below).length;
    return free(ORDINALS[above] ?? `Floor ${above + 1}`);
  }
  const below = plan.levels.filter((l) => l.below).length;
  return free(below === 0 ? 'Cellar' : below === 1 ? 'Lower cellar' : `Level ${below + 1} below`);
}

/** A plan without a level: the stairs on the others that led to it go too. */
export function withoutLevel(levels: readonly PlanLevel[], id: string): PlanLevel[] {
  return levels.filter((l) => l.id !== id).map((l) => (l.stairs.some((s) => s.to === id) ? { ...l, stairs: l.stairs.filter((s) => s.to !== id) } : l));
}

// ---------------------------------------------------------------- stairs

const SAME = 0.05;
/** Two stairs at the same spot, the same way (a spiral's way does not matter). */
const together = (a: PlanStair, b: PlanStair) => a.kind === b.kind && Math.hypot(a.x - b.x, a.y - b.y) < SAME && (a.kind === 'spiral' || Math.abs(a.angle - b.angle) < 0.5);

/** How far a point is from a stair (0 on it). */
export function stairDist(s: PlanStair, x: number, y: number) {
  if (s.kind === 'spiral') return Math.max(0, Math.hypot(x - s.x, y - s.y) - s.width / 2);
  const a = (s.angle * Math.PI) / 180;
  const dx = x - s.x;
  const dy = y - s.y;
  const u = Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) - s.length / 2;
  const v = Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) - s.width / 2;
  return Math.hypot(Math.max(0, u), Math.max(0, v));
}
/** The stair under a point within `tol` (the nearest). */
export function stairAt(stairs: readonly PlanStair[], x: number, y: number, tol: number): PlanStair | null {
  let best: PlanStair | null = null;
  let bd = Infinity;
  for (const s of stairs) {
    const d = stairDist(s, x, y);
    if (d <= tol && d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}
export const stairsTouched = (stairs: readonly PlanStair[], x: number, y: number, r: number) => stairs.filter((s) => stairDist(s, x, y) <= r).map((s) => s.id);
/** A stair's outline (a spiral's as a circle of points). */
export function stairOutline(s: { x: number; y: number; angle: number; width: number; length: number; kind: 'straight' | 'spiral' }): P[] {
  if (s.kind === 'spiral') return Array.from({ length: 28 }, (_, i) => [s.x + (Math.cos((i / 28) * Math.PI * 2) * s.width) / 2, s.y + (Math.sin((i / 28) * Math.PI * 2) * s.width) / 2] as P);
  const a = (s.angle * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const hl = s.length / 2;
  const hw = s.width / 2;
  return [
    [s.x - ux * hl + uy * hw, s.y - uy * hl - ux * hw],
    [s.x + ux * hl + uy * hw, s.y + uy * hl - ux * hw],
    [s.x + ux * hl - uy * hw, s.y + uy * hl + ux * hw],
    [s.x - ux * hl - uy * hw, s.y - uy * hl + ux * hw],
  ];
}

/** A stair's group on its level: those at the same spot (a spiral's way up and way down, drawn as one). */
export const groupOf = (level: PlanLevel, s: PlanStair) => level.stairs.filter((q) => together(q, s));

/** The stair at the other end of a flight: on the level it leads to, at the same spot, leading back. */
export function partnerOf(levels: readonly PlanLevel[], from: string, s: PlanStair): { level: string; stair: PlanStair } | null {
  const to = levels.find((l) => l.id === s.to);
  const q = to?.stairs.find((x) => x.to === from && together(x, s));
  return to && q ? { level: to.id, stair: q } : null;
}

/** Every stair that goes with one (its group, the other ends of their flights, and so on): moved, turned and sized together. */
export function chainOf(levels: readonly PlanLevel[], levelId: string, s: PlanStair): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const todo: [string, PlanStair][] = [[levelId, s]];
  while (todo.length) {
    const [lid, st] = todo.pop()!;
    const l = levels.find((x) => x.id === lid);
    if (!l) continue;
    for (const q of groupOf(l, st)) {
      let set = out.get(lid);
      if (!set) out.set(lid, (set = new Set()));
      if (set.has(q.id)) continue;
      set.add(q.id);
      const p = partnerOf(levels, lid, q);
      if (p) todo.push([p.level, p.stair]);
    }
  }
  return out;
}

/** Levels with the stairs given (by level, by ID) changed. */
export function withStairs(levels: readonly PlanLevel[], which: Map<string, Set<string>>, change: (s: PlanStair) => PlanStair | null): PlanLevel[] {
  return levels.map((l) => {
    const ids = which.get(l.id);
    if (!ids?.size) return l;
    const stairs: PlanStair[] = [];
    for (const s of l.stairs) {
      if (!ids.has(s.id)) stairs.push(s);
      else {
        const c = change(s);
        if (c) stairs.push(c);
      }
    }
    return { ...l, stairs };
  });
}

/** The stairs a stair's group and the other ends of their flights (what deleting it takes away). */
export function flightsOf(levels: readonly PlanLevel[], levelId: string, s: PlanStair): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const put = (lid: string, id: string) => {
    let set = out.get(lid);
    if (!set) out.set(lid, (set = new Set()));
    set.add(id);
  };
  const l = levels.find((x) => x.id === levelId);
  if (!l) return out;
  for (const q of groupOf(l, s)) {
    put(levelId, q.id);
    const p = partnerOf(levels, levelId, q);
    if (p) put(p.level, p.stair.id);
  }
  return out;
}

/** A new flight of stairs: one on each level, at the same spot (as the app's own). */
export function addFlight(levels: readonly PlanLevel[], from: string, to: string, s: Omit<PlanStair, 'id' | 'to'>): PlanLevel[] {
  const at = { ...s, x: r2(s.x), y: r2(s.y), angle: r2(s.angle), width: r2(s.width), length: r2(s.length) };
  return levels.map((l) => (l.id === from ? { ...l, stairs: [...l.stairs, { ...at, id: newId(), to }] } : l.id === to ? { ...l, stairs: [...l.stairs, { ...at, id: newId(), to: from }] } : l));
}

// ---------------------------------------------------------------- furniture

/** The sizes pieces are placed at by hand, at first (as the app lays them out, about). */
const FURNITURE_SIZE: Record<string, number> = {
  bed: 1.4, cot: 0.85, table: 1.6, 'long table': 4, bench: 2, chair: 0.5, 'high seat': 0.9, stool: 0.45, hearth: 1.6, altar: 1.1, font: 0.9,
  barrel: 0.7, crate: 0.8, sack: 0.6, shelf: 1.6, chest: 0.9, wardrobe: 1.1, desk: 1.3, rack: 1.5, well: 1.6, sarcophagus: 1, niches: 2,
  privy: 0.7, workbench: 2, trough: 1.8, lamp: 0.4, brazier: 0.6, bell: 1.2, windlass: 1.6, statue: 0.8, urn: 0.45, basin: 1, anvil: 0.6,
  tent: 3, pavilion: 8, campfire: 1.2, wagon: 2.2, cart: 0.9, ore: 1.6, headframe: 4, stakes: 3, bollard: 0.5, crane: 3,
};
export const furnitureSize = (kind: string) => FURNITURE_SIZE[kind] ?? 1;
/** The kinds that can be placed, by their names. */
export const FURNITURE_KINDS = Object.entries(FURNITURE)
  .map(([kind, k]) => ({ kind, label: k.label }))
  .sort((a, b) => a.label.localeCompare(b.label));
export const furnitureLabel = (kind: string) => FURNITURE[kind]?.label ?? kind.charAt(0).toUpperCase() + kind.slice(1);

/** A piece's outline: its size across, its depth front to back, turned. */
export function furnitureBox(f: { kind: string; x: number; y: number; angle: number; size: number }): P[] {
  const a = (f.angle * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const hw = f.size / 2;
  const hd = (FURNITURE[f.kind]?.round ? f.size : depthOf(f.kind, f.size)) / 2;
  return [
    [f.x - ux * hw + uy * hd, f.y - uy * hw - ux * hd],
    [f.x + ux * hw + uy * hd, f.y + uy * hw - ux * hd],
    [f.x + ux * hw - uy * hd, f.y + uy * hw + ux * hd],
    [f.x - ux * hw - uy * hd, f.y - uy * hw + ux * hd],
  ];
}
function furnitureDist(f: PlanFurniture, x: number, y: number) {
  const box = furnitureBox(f);
  if (inside(box, x, y)) return 0;
  return nearestOn(ringLine(box), x, y).d;
}
/** The piece under a point within `tol`: the last drawn (on top) where they overlap. */
export function furnitureAt(list: readonly PlanFurniture[], x: number, y: number, tol: number): string | null {
  for (let i = list.length - 1; i >= 0; i--) if (furnitureDist(list[i], x, y) <= tol) return list[i].id;
  return null;
}
export const furnitureTouched = (list: readonly PlanFurniture[], x: number, y: number, r: number) => list.filter((f) => furnitureDist(f, x, y) <= r).map((f) => f.id);

// ---------------------------------------------------------------- water

export function waterAt(list: readonly PlanWater[], x: number, y: number): string | null {
  for (let i = list.length - 1; i >= 0; i--) if (list[i].points.length > 2 && inside(list[i].points, x, y)) return list[i].id;
  return null;
}
export const waterTouched = (list: readonly PlanWater[], x: number, y: number, r: number) => list.filter((w) => w.points.length > 2 && (inside(w.points, x, y) || nearestOn(ringLine(w.points), x, y).d <= r)).map((w) => w.id);

// ---------------------------------------------------------------- ruin damage

/** Heaps of rubble a brush reaches (by their place in the list: heaps have no IDs). */
export const rubbleTouched = (rubble: readonly PlanRubble[], x: number, y: number, r: number) =>
  rubble.flatMap((h, i) => (Math.hypot(h.x - x, h.y - y) - h.r <= r ? [i] : []));

/** A heap of rubble, its size about `r`, seeded by where it lies. */
export const heap = (x: number, y: number, r: number): PlanRubble => ({ x: r2(x), y: r2(y), r: r2(r) });

/**
 * A hole where the floor has fallen through, about `r` across its middle, in the room under a point
 * (not one open to the sky): a ragged outline kept inside the room, as a ruin's own. Null when there
 * is no room there or it will not fit.
 */
export function holeAt(level: PlanLevel, x: number, y: number, r: number): { room: string; points: P[] } | null {
  const room = roomAt(level.rooms, x, y);
  if (!room || room.open) return null;
  const rand = seededRandom((Math.round(x * 100) * 73856093) ^ (Math.round(y * 100) * 19349663) ^ 0x2f6b1d);
  const n = 11;
  const wob = Array.from({ length: n }, () => 0.65 + rand() * 0.5);
  for (let k = r; k >= 0.25; k *= 0.85) {
    const ring: P[] = wob.map((w, i) => {
      const q = (i / n) * Math.PI * 2;
      return rp([x + Math.cos(q) * k * w, y + Math.sin(q) * k * w]);
    });
    // Inside the room and clear of its walls (as a ruin's own holes).
    const clear = ring.every(([px, py]) => inside(room.points, px, py) && !level.walls.some((w) => nearestOn(lineOf(w), px, py).d < w.thickness / 2 + 0.15));
    if (clear) return { room: room.id, points: ring };
  }
  return null;
}
/** The holes a brush reaches: each by its room and its place in the room's list. */
export function holesTouched(rooms: readonly PlanRoom[], x: number, y: number, r: number): { room: string; i: number }[] {
  const out: { room: string; i: number }[] = [];
  for (const room of rooms)
    room.fallen.forEach((h, i) => {
      if (h.length > 2 && (inside(h, x, y) || nearestOn(ringLine(h), x, y).d <= r)) out.push({ room: room.id, i });
    });
  return out;
}

export { centroid };
