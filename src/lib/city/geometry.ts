import type { CityPoint } from '../world/types';

// Plane geometry for city maps, in meters: polygons, lines and clipping. Our own code.

export type P = CityPoint;

/** Twice the signed area of a polygon (positive when its corners run clockwise on screen, y down). */
export function area2(pts: readonly P[]) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return a;
}
export const areaOf = (pts: readonly P[]) => Math.abs(area2(pts)) / 2;

/** The middle of a polygon's area. */
export function centroid(pts: readonly P[]): P {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    a += f;
    cx += (pts[j][0] + pts[i][0]) * f;
    cy += (pts[j][1] + pts[i][1]) * f;
  }
  if (Math.abs(a) < 1e-9) {
    let x = 0;
    let y = 0;
    for (const p of pts) {
      x += p[0];
      y += p[1];
    }
    return [x / pts.length, y / pts.length];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

/** Whether a point is inside a polygon (even-odd). */
export function inside(pts: readonly P[], x: number, y: number) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** The distance from a point to a segment. */
export function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

/** The distance from a point to a polyline. */
export function lineDist(pts: readonly P[], x: number, y: number) {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, segDist(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
  return d;
}

/** Where segments ab and cd cross (as the share along ab), or null. */
export function crossAt(a: P, b: P, c: P, d: P): number | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

/** A polygon whose sides are labelled (side i runs from corner i to corner i + 1). */
export interface Labelled {
  pts: P[];
  labels: number[];
}

/**
 * Keeps the part of a convex polygon where nx*x + ny*y >= c, the sides along the cut labelled
 * `label` (Sutherland and Hodgman's clipping, one line at a time).
 */
export function clipHalf(poly: Labelled, nx: number, ny: number, c: number, label: number): Labelled {
  const { pts, labels } = poly;
  const out: P[] = [];
  const outLabels: number[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const fa = nx * a[0] + ny * a[1] - c;
    const fb = nx * b[0] + ny * b[1] - c;
    if (fa >= 0) {
      out.push(a);
      if (fb >= 0) outLabels.push(labels[i]);
      else {
        const t = fa / (fa - fb);
        outLabels.push(labels[i]);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        outLabels.push(label);
      }
    } else if (fb >= 0) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      outLabels.push(labels[i]);
    }
  }
  return dedupe({ pts: out, labels: outLabels });
}

/** Drops corners that sit on the one before them. */
function dedupe(p: Labelled): Labelled {
  const pts: P[] = [];
  const labels: number[] = [];
  for (let i = 0; i < p.pts.length; i++) {
    const a = p.pts[i];
    const prev = pts[pts.length - 1];
    if (prev && Math.abs(prev[0] - a[0]) < 1e-6 && Math.abs(prev[1] - a[1]) < 1e-6) {
      labels[labels.length - 1] = p.labels[i];
      continue;
    }
    pts.push(a);
    labels.push(p.labels[i]);
  }
  if (pts.length > 1) {
    const a = pts[0];
    const z = pts[pts.length - 1];
    if (Math.abs(a[0] - z[0]) < 1e-6 && Math.abs(a[1] - z[1]) < 1e-6) {
      pts.pop();
      labels.pop();
    }
  }
  return { pts, labels };
}

/** A convex polygon (corners clockwise on screen) moved in from each side by its own distance; its sides keep their labels. */
export function insetSides(poly: Labelled, dist: (side: number) => number): Labelled {
  let out = poly;
  const { pts } = poly;
  const n = pts.length;
  for (let i = 0; i < n && out.pts.length >= 3; i++) {
    const d = dist(i);
    if (d <= 0) continue;
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-9) continue;
    // Inward, for corners clockwise on screen (y down).
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    out = clipHalf(out, nx, ny, nx * a[0] + ny * a[1] + d, poly.labels[i]);
  }
  return out;
}

/** A polygon's corners clockwise on screen (y down). */
export function clockwise(pts: P[]): P[] {
  return area2(pts) < 0 ? pts.slice().reverse() : pts;
}

/** The narrowest width of a convex polygon across its longest side, and that side's direction. */
export function sizeAcross(pts: readonly P[]) {
  let best = 0;
  let ux = 1;
  let uy = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l > best) {
      best = l;
      ux = (b[0] - a[0]) / l;
      uy = (b[1] - a[1]) / l;
    }
  }
  let lo = Infinity;
  let hi = -Infinity;
  let lo2 = Infinity;
  let hi2 = -Infinity;
  for (const p of pts) {
    const s = p[0] * ux + p[1] * uy;
    const t = -p[0] * uy + p[1] * ux;
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
    lo2 = Math.min(lo2, t);
    hi2 = Math.max(hi2, t);
  }
  return { along: hi - lo, across: hi2 - lo2, ux, uy };
}

/** Points along a polyline moved sideways by `d` (to the right of the way it runs, on screen). */
export function offsetLine(pts: readonly P[], d: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    out.push([pts[i][0] - ((b[1] - a[1]) / l) * d, pts[i][1] + ((b[0] - a[0]) / l) * d]);
  }
  return out;
}

/** The length of a polyline. */
export function lengthOf(pts: readonly P[]) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return s;
}

/** The compass direction (0 north, 90 east) of a step on the map (y down), in degrees. */
export const compassOfStep = (s: P) => ((Math.atan2(s[0], -s[1]) * 180) / Math.PI + 360) % 360;

/** A compass direction (0 north, 90 east) as a step on the map (y down). */
export const stepOf = (deg: number): P => [Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)];

/** Whether a convex polygon is near enough a rectangle to stand for a building: it fills most of its box, with no sharp corner. */
export function squarish(pts: readonly P[], fill = 0.78, minAngle = 55) {
  const { along, across } = sizeAcross(pts);
  if (along * across <= 0 || areaOf(pts) / (along * across) < fill) return false;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[(i - 1 + pts.length) % pts.length];
    const b = pts[i];
    const c = pts[(i + 1) % pts.length];
    const ux = a[0] - b[0];
    const uy = a[1] - b[1];
    const vx = c[0] - b[0];
    const vy = c[1] - b[1];
    const l = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    if (!l) continue;
    const ang = (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / l))) * 180) / Math.PI;
    if (ang < minAngle) return false;
  }
  return true;
}
