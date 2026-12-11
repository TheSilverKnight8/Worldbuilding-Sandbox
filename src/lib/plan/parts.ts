import { newId } from '../ids';
import type { CityPoint, PlanDoorKind, PlanLevel, PlanWindowKind } from '../world/types';

// The parts building plans are laid out from (format 16): small helpers, a level as it is laid
// out, and the stairs between levels. Shared by the buildings (`generate.ts`) and the sites that
// are not one building (`sites.ts`). Units are meters, north up.

export type P = CityPoint;
export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

// ---------------------------------------------------------------- small helpers

export const r2 = (v: number) => Math.round(v * 100) / 100;
export const rp = (p: P): P => [r2(p[0]), r2(p[1])];
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** A direction in degrees, clockwise from east (y runs south), from 0 to 360. */
export const deg = (rad: number) => r2(((((rad * 180) / Math.PI) % 360) + 360) % 360);
export const rectPts = (r: Rect): P[] => [
  [r.x0, r.y0],
  [r.x1, r.y0],
  [r.x1, r.y1],
  [r.x0, r.y1],
];
export const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, y0: r.y0 + d, x1: r.x1 - d, y1: r.y1 - d });
export const wOf = (r: Rect) => r.x1 - r.x0;
export const hOf = (r: Rect) => r.y1 - r.y0;
/** Points with those next to each other at the same spot taken out. */
export const dedupe = (pts: P[]): P[] => pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-3);
export const circlePts = (cx: number, cy: number, r: number, n = 32): P[] => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r] as P);
export const ORDINALS = ['Ground floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor', 'Sixth floor', 'Seventh floor', 'Eighth floor'];

/** One level as it is laid out. */
export class Level {
  readonly id = newId();
  readonly level: PlanLevel;
  constructor(name: string, below: boolean) {
    this.level = { id: this.id, name, below, walls: [], doors: [], windows: [], stairs: [], rooms: [], furniture: [], rubble: [], water: [], texts: [], decorations: [] };
  }
  get below() {
    return this.level.below;
  }
  /** A wall along points; closed round when `closed` (its last point is its first again). */
  wall(points: P[], thickness: number, closed = false) {
    const pts = points.map(rp);
    if (closed && pts.length > 2) pts.push(pts[0]);
    this.level.walls.push({ id: newId(), points: pts, closed, thickness: r2(thickness) });
  }
  room(name: string, points: P[], open = false) {
    this.level.rooms.push({ id: newId(), name, points: points.map(rp), open, fallen: [] });
  }
  door(x: number, y: number, angle: number, width: number, kind: PlanDoorKind = 'door') {
    this.level.doors.push({ id: newId(), x: r2(x), y: r2(y), angle: r2(angle), width: r2(width), kind });
  }
  /** An area of water (format 17): its outline. */
  water(points: P[]) {
    this.level.water.push({ id: newId(), points: points.map(rp) });
  }
  window(x: number, y: number, angle: number, width: number, kind: PlanWindowKind = 'window') {
    this.level.windows.push({ id: newId(), x: r2(x), y: r2(y), angle: r2(angle), width: r2(width), kind });
  }
}

/** Stairs between levels i and j (j = i + 1): each has its own, going up on the lower and coming down on the upper. */
export function stair(levels: Level[], i: number, x: number, y: number, kind: 'straight' | 'spiral', angle: number, width: number, length: number) {
  const a = levels[i];
  const b = levels[i + 1];
  if (!a || !b) return;
  for (const [l, to] of [
    [a, b],
    [b, a],
  ] as const)
    l.level.stairs.push({ id: newId(), x: r2(x), y: r2(y), angle: r2(angle), width: r2(width), length: r2(length), kind, to: to.id });
}
/** A spiral stair at one spot through levels from..to (inclusive). */
export function spiralUp(levels: Level[], from: number, to: number, x: number, y: number, r: number) {
  for (let i = Math.max(0, from); i < Math.min(to, levels.length - 1); i++) stair(levels, i, x, y, 'spiral', 270, r * 2, r * 2);
}

/**
 * Turns laid-out levels a quarter turn clockwise k times, in place, on a sheet w by h (as laid out;
 * after an odd number of turns it is h by w): a layout made one way round (a bridge running east to
 * west, a port's water to the south) set the way it is wanted.
 */
export function turnLevels(levels: PlanLevel[], k: number, w: number, h: number) {
  for (let n = 0; n < ((k % 4) + 4) % 4; n++) {
    // The sheet's height before this turn: its width after it.
    const H = n % 2 ? w : h;
    const pt = ([x, y]: P): P => [r2(H - y), r2(x)];
    const turn = (a: number) => r2((a + 90) % 360);
    const at = <T extends { x: number; y: number }>(o: T): T => {
      const [x, y] = pt([o.x, o.y]);
      return { ...o, x, y };
    };
    for (const l of levels) {
      l.walls = l.walls.map((x) => ({ ...x, points: x.points.map(pt) }));
      l.rooms = l.rooms.map((x) => ({ ...x, points: x.points.map(pt), fallen: x.fallen.map((f) => f.map(pt)) }));
      l.water = l.water.map((x) => ({ ...x, points: x.points.map(pt) }));
      l.doors = l.doors.map((x) => ({ ...at(x), angle: turn(x.angle) }));
      l.windows = l.windows.map((x) => ({ ...at(x), angle: turn(x.angle) }));
      l.stairs = l.stairs.map((x) => ({ ...at(x), angle: turn(x.angle) }));
      l.furniture = l.furniture.map((x) => ({ ...at(x), angle: turn(x.angle) }));
      l.rubble = l.rubble.map(at);
    }
  }
}
