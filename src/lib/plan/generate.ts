import { newId } from '../ids';
import { seededRandom } from '../rng';
import type { BuildingPlan, CityPoint, PlanDoorKind, PlanKind, PlanLevel, PlanRoom, PlanWindowKind } from '../world/types';

// Laying out a building plan (format 16, Caleb): the app's own code. A plan is laid out from its
// landmark's kind and footprint, level by level (lowest first), with its rooms, walls, doors,
// windows and the stairs between levels; it is then kept as made and changed by hand. Units are
// meters, north up; a building's entrance faces south (the viewer, as on the maps) unless its kind
// says otherwise (a temple's is at its west end).

export type PlanLayout = Omit<BuildingPlan, 'id' | 'landmark' | 'createdAt'>;

type P = CityPoint;
interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Levels a plan can have: floors from the ground up, and levels below ground. */
export const MAX_FLOORS = 8;
export const MAX_BELOW = 3;

/** The levels a kind is laid out with at first (Caleb: by kind, changeable in the maker): floors from the ground up, and below ground. */
export const KIND_LEVELS: Record<PlanKind, { floors: number; below: number }> = {
  castle: { floors: 3, below: 1 },
  fortress: { floors: 2, below: 1 },
  temple: { floors: 1, below: 1 },
  shrine: { floors: 1, below: 0 },
  tower: { floors: 4, below: 0 },
  lighthouse: { floors: 5, below: 0 },
  tomb: { floors: 1, below: 1 },
  hall: { floors: 2, below: 1 },
  // Laid out as a plain building until they have layouts of their own (part 2).
  mine: { floors: 1, below: 2 },
  bridge: { floors: 1, below: 0 },
  port: { floors: 1, below: 0 },
  battlefield: { floors: 1, below: 0 },
  monument: { floors: 1, below: 0 },
};

/** The kinds that have a layout of their own so far; the others are laid out as a plain building. */
export const LAID_OUT: ReadonlySet<PlanKind> = new Set<PlanKind>(['castle', 'fortress', 'temple', 'shrine', 'tower', 'lighthouse', 'tomb', 'hall']);

export interface PlanInput {
  kind: PlanKind;
  ruined: boolean;
  /** The building's footprint, in meters. */
  width: number;
  depth: number;
  /** Floors from the ground up (at least 1), and levels below ground. */
  floors: number;
  below: number;
  seed: number;
}

/** The room round the building on its plan, in meters: for the hatching outside its walls, and a crypt reaching past them. */
export const sheetMargin = (width: number, depth: number) => Math.round(Math.max(4, Math.min(12, Math.max(width, depth) * 0.3)));

// ---------------------------------------------------------------- small helpers

const r2 = (v: number) => Math.round(v * 100) / 100;
const rp = (p: P): P => [r2(p[0]), r2(p[1])];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** A direction in degrees, clockwise from east (y runs south), from 0 to 360. */
const deg = (rad: number) => r2(((((rad * 180) / Math.PI) % 360) + 360) % 360);
const rectPts = (r: Rect): P[] => [
  [r.x0, r.y0],
  [r.x1, r.y0],
  [r.x1, r.y1],
  [r.x0, r.y1],
];
const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, y0: r.y0 + d, x1: r.x1 - d, y1: r.y1 - d });
const wOf = (r: Rect) => r.x1 - r.x0;
const hOf = (r: Rect) => r.y1 - r.y0;
/** Points with those next to each other at the same spot taken out. */
const dedupe = (pts: P[]): P[] => pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-3);
const circlePts = (cx: number, cy: number, r: number, n = 32): P[] => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r] as P);
const ORDINALS = ['Ground floor', 'Second floor', 'Third floor', 'Fourth floor', 'Fifth floor', 'Sixth floor', 'Seventh floor', 'Eighth floor'];

/** One level as it is laid out. */
class Level {
  readonly id = newId();
  readonly level: PlanLevel;
  constructor(name: string, below: boolean) {
    this.level = { id: this.id, name, below, walls: [], doors: [], windows: [], stairs: [], rooms: [], furniture: [], rubble: [], texts: [], decorations: [] };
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
  room(name: string, points: P[], floor: PlanRoom['floor'] = 'stone', open = false) {
    this.level.rooms.push({ id: newId(), name, points: points.map(rp), floor, open, fallen: [] });
  }
  door(x: number, y: number, angle: number, width: number, kind: PlanDoorKind = 'door') {
    this.level.doors.push({ id: newId(), x: r2(x), y: r2(y), angle: r2(angle), width: r2(width), kind });
  }
  window(x: number, y: number, angle: number, width: number, kind: PlanWindowKind = 'window') {
    this.level.windows.push({ id: newId(), x: r2(x), y: r2(y), angle: r2(angle), width: r2(width), kind });
  }
}

/** Stairs between levels i and j (j = i + 1): each has its own, going up on the lower and coming down on the upper. */
function stair(levels: Level[], i: number, x: number, y: number, kind: 'straight' | 'spiral', angle: number, width: number, length: number) {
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
function spiralUp(levels: Level[], from: number, to: number, x: number, y: number, r: number) {
  for (let i = Math.max(0, from); i < Math.min(to, levels.length - 1); i++) stair(levels, i, x, y, 'spiral', 270, r * 2, r * 2);
}

/** The level names, lowest first: below ground (a crypt under a temple, tomb or shrine; a cellar elsewhere), then the floors. */
function makeLevels(kind: PlanKind, floors: number, below: number): Level[] {
  const crypt = kind === 'temple' || kind === 'tomb' || kind === 'shrine';
  const under = crypt ? ['Crypt', 'Lower crypt', 'Deep crypt'] : ['Cellar', 'Lower cellar', 'Deep cellar'];
  const out: Level[] = [];
  for (let i = below; i >= 1; i--) out.push(new Level(under[i - 1] ?? `Cellar ${i}`, true));
  for (let i = 0; i < floors; i++) out.push(new Level(kind === 'lighthouse' && i === floors - 1 && floors > 1 ? 'Lantern' : (ORDINALS[i] ?? `Floor ${i + 1}`), false));
  return out;
}

// ---------------------------------------------------------------- rooms split from a rectangle

interface Cut {
  /** A wall between rooms, along the middle of it: x = at (vertical) or y = at (horizontal), from a to b. */
  vertical: boolean;
  at: number;
  a: number;
  b: number;
}

/**
 * Splits a rectangle into rooms, across its longer side, until each is no larger than `max`
 * across and none would be smaller than `min`. Each cut is a wall with a door in it, so every
 * room can be reached.
 */
function splitRooms(r: Rect, rand: () => number, min: number, max: number): { rooms: Rect[]; cuts: Cut[] } {
  const rooms: Rect[] = [];
  const cuts: Cut[] = [];
  const go = (q: Rect, depth: number) => {
    const w = wOf(q);
    const h = hOf(q);
    const long = Math.max(w, h);
    const fits = w <= max && h <= max;
    if (long < min * 2 || depth > 8 || (fits && (rand() < 0.75 || w * h < min * min * 4))) return void rooms.push(q);
    const vertical = w >= h;
    const span = vertical ? w : h;
    const t = clamp(0.35 + rand() * 0.3, min / span, 1 - min / span);
    if (vertical) {
      const at = q.x0 + span * t;
      cuts.push({ vertical, at, a: q.y0, b: q.y1 });
      go({ ...q, x1: at }, depth + 1);
      go({ ...q, x0: at }, depth + 1);
    } else {
      const at = q.y0 + span * t;
      cuts.push({ vertical, at, a: q.x0, b: q.x1 });
      go({ ...q, y1: at }, depth + 1);
      go({ ...q, y0: at }, depth + 1);
    }
  };
  go(r, 0);
  return { rooms, cuts };
}

/** Puts a wall along each cut, with a door in it clear of the walls meeting it and of the spots given. */
function wallCuts(l: Level, cuts: Cut[], thickness: number, doorWidth: number, rand: () => number, clear: { x: number; y: number; r: number }[] = []) {
  for (const c of cuts) {
    l.wall(c.vertical ? [[c.at, c.a], [c.at, c.b]] : [[c.a, c.at], [c.b, c.at]], thickness);
    // The walls meeting this one, and the ends: the door keeps clear of them.
    const stops = [c.a, c.b];
    for (const o of cuts) if (o !== c && o.vertical !== c.vertical && (Math.abs(o.a - c.at) < 1e-6 || Math.abs(o.b - c.at) < 1e-6) && o.at > c.a && o.at < c.b) stops.push(o.at);
    stops.sort((a, b) => a - b);
    const keep = doorWidth / 2 + thickness + 0.25;
    let best: { at: number; room: number } | null = null;
    for (let i = 1; i < stops.length; i++) {
      const lo = stops[i - 1] + keep;
      const hi = stops[i] - keep;
      if (hi < lo) continue;
      const at = lo + (hi - lo) * (0.3 + rand() * 0.4);
      const [x, y] = c.vertical ? [c.at, at] : [at, c.at];
      if (clear.some((s) => Math.hypot(s.x - x, s.y - y) < s.r + doorWidth / 2 + 0.2)) continue;
      const room = hi - lo;
      if (!best || room > best.room) best = { at, room };
    }
    if (best) l.door(c.vertical ? c.at : best.at, c.vertical ? best.at : c.at, c.vertical ? 90 : 0, doorWidth);
  }
}

/** Names rooms, the largest first, from a list; the rest by the last name, numbered. */
function nameBySize(rects: Rect[], names: string[]): string[] {
  const order = rects.map((r, i) => ({ i, a: wOf(r) * hOf(r) })).sort((a, b) => b.a - a.a);
  const out: string[] = new Array(rects.length).fill('');
  const used = new Map<string, number>();
  order.forEach(({ i }, k) => {
    const n = names[Math.min(k, names.length - 1)];
    const count = (used.get(n) ?? 0) + 1;
    used.set(n, count);
    out[i] = n;
  });
  // Names used more than once are numbered, in order of size.
  const seen = new Map<string, number>();
  order.forEach(({ i }) => {
    const n = out[i];
    if ((used.get(n) ?? 0) < 2) return;
    const k = (seen.get(n) ?? 0) + 1;
    seen.set(n, k);
    out[i] = `${n} ${k}`;
  });
  return out;
}

/** Windows along a wall from a to b, about every `every` meters, clear of its ends and of the points given. */
function windowsAlong(l: Level, a: P, b: P, every: number, width: number, kind: PlanWindowKind, avoid: P[] = [], endRoom = 1) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const room = len - endRoom * 2;
  if (room < width) return;
  const n = Math.max(1, Math.floor(room / every));
  const angle = deg(Math.atan2(b[1] - a[1], b[0] - a[0]));
  for (let i = 0; i < n; i++) {
    const t = (endRoom + room * ((i + 0.5) / n)) / len;
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    if (avoid.some((p) => Math.hypot(p[0] - x, p[1] - y) < width + 1)) continue;
    l.window(x, y, angle, width, kind);
  }
}

/** The four sides of a rectangle, each as [from, to] and whether it is on the outside (the rest is inside the building). */
function sidesOf(r: Rect): [P, P][] {
  return [
    [
      [r.x0, r.y0],
      [r.x1, r.y0],
    ],
    [
      [r.x1, r.y0],
      [r.x1, r.y1],
    ],
    [
      [r.x0, r.y1],
      [r.x1, r.y1],
    ],
    [
      [r.x0, r.y0],
      [r.x0, r.y1],
    ],
  ];
}

/** Of a room's sides, the parts lying along the outline given (the outer walls), for windows. */
function outerSides(room: Rect, outline: Rect): [P, P][] {
  const e = 1e-6;
  const out: [P, P][] = [];
  for (const [a, b] of sidesOf(room)) {
    const onX = Math.abs(a[0] - b[0]) < e && (Math.abs(a[0] - outline.x0) < e || Math.abs(a[0] - outline.x1) < e);
    const onY = Math.abs(a[1] - b[1]) < e && (Math.abs(a[1] - outline.y0) < e || Math.abs(a[1] - outline.y1) < e);
    if (onX || onY) out.push([a, b]);
  }
  return out;
}

// ---------------------------------------------------------------- a plain building: a hall with rooms

/** A plain rectangular building (also a keep): rooms split afresh on each level, a spiral stair in its north-east corner through every level. */
function plainBuilding(levels: Level[], F: Rect, rand: () => number, o: { outer: number; names: { below: string[]; ground: string[]; upper: string[]; top?: string[] }; slits?: boolean; minRoom?: number }) {
  const t = o.outer;
  const C = inset(F, t / 2);
  const ground = levels.findIndex((l) => !l.below);
  const stairR = clamp(Math.min(wOf(C), hOf(C)) * 0.09, 0.8, 1.2);
  const sx = C.x1 - t / 2 - stairR - 0.15;
  const sy = C.y0 + t / 2 + stairR + 0.15;
  const min = Math.max(o.minRoom ?? 3.5, stairR * 2 + 1.4);
  const max = Math.max(min * 1.6, Math.min(wOf(C), hOf(C)) * 0.75);
  levels.forEach((l, i) => {
    l.wall(rectPts(C), t, true);
    const { rooms, cuts } = splitRooms(C, rand, min, max);
    wallCuts(l, cuts, clamp(t * 0.4, 0.25, 0.6), 1, rand, [{ x: sx, y: sy, r: stairR }]);
    const top = i === levels.length - 1 && i > ground;
    const list = l.below ? o.names.below : i === ground ? o.names.ground : top && o.names.top ? o.names.top : o.names.upper;
    const names = nameBySize(rooms, list);
    rooms.forEach((r, k) => l.room(names[k], rectPts(r), l.below ? 'earth' : i === ground ? 'stone' : 'wood'));
    // The way in: the middle of the room most to the south along the south wall.
    const doorAt: P[] = [];
    if (i === ground) {
      const south = rooms.filter((r) => Math.abs(r.y1 - C.y1) < 1e-6).sort((a, b) => wOf(b) - wOf(a))[0];
      if (south) {
        const x = clamp((south.x0 + south.x1) / 2 + (rand() - 0.5) * wOf(south) * 0.3, south.x0 + 1.4, south.x1 - 1.4);
        const wide = wOf(south) > 6;
        l.door(x, C.y1, 0, wide ? 1.8 : 1.1, wide ? 'double' : 'door');
        doorAt.push([x, C.y1]);
      }
    }
    if (!l.below) for (const r of rooms) for (const [a, b] of outerSides(r, C)) windowsAlong(l, a, b, 3.5, o.slits && i <= ground ? 0.6 : 1.1, o.slits && i <= ground ? 'slit' : 'window', [...doorAt, [sx, sy]], 1 + t / 2);
  });
  spiralUp(levels, 0, levels.length - 1, sx, sy, stairR);
}

// ---------------------------------------------------------------- towers and lighthouses

function roundTower(levels: Level[], F: Rect, rand: () => number, kind: 'tower' | 'lighthouse') {
  const cx = (F.x0 + F.x1) / 2;
  const cy = (F.y0 + F.y1) / 2;
  const R = Math.min(wOf(F), hOf(F)) / 2;
  const t = clamp(R * (kind === 'tower' ? 0.28 : 0.2), 0.6, 2.4);
  const rc = R - t / 2;
  const rIn = rc - t / 2;
  const stairR = clamp(rIn * 0.36, 0.7, 1.3);
  // The stair against the wall to the north-east, the door to the south.
  const a = -Math.PI / 4 - rand() * 0.4;
  const sx = cx + Math.cos(a) * (rIn - stairR - 0.1);
  const sy = cy + Math.sin(a) * (rIn - stairR - 0.1);
  const ground = levels.findIndex((l) => !l.below);
  const names =
    kind === 'tower'
      ? { below: 'Dungeon', ground: 'Guardroom', mid: ['Storeroom', 'Chamber', 'Upper chamber', 'Chamber'], top: 'Lookout' }
      : { below: 'Cellar', ground: 'Store', mid: ['Oil store', 'Keeper’s room', 'Watch room', 'Stair room'], top: 'Lantern' };
  const turn = rand() * Math.PI * 2;
  levels.forEach((l, i) => {
    l.wall(circlePts(cx, cy, rc, 36), t, true);
    const top = i === levels.length - 1 && i > ground;
    const name = l.below ? names.below : i === ground ? names.ground : top ? names.top : names.mid[(i - ground - 1) % names.mid.length];
    l.room(name, circlePts(cx, cy, rc, 36), l.below ? 'earth' : i === ground ? 'stone' : 'wood');
    if (i === ground) l.door(cx, cy + rc, 0, clamp(rIn * 0.5, 1, 1.6));
    if (l.below) return;
    // Arrow slits on a tower; windows higher up, and all round a lighthouse's lantern.
    const lantern = kind === 'lighthouse' && top;
    const n = lantern ? 8 : kind === 'tower' ? 4 : 3;
    for (let k = 0; k < n; k++) {
      const q = turn + (k / n) * Math.PI * 2 + (lantern ? 0 : (i % 2) * (Math.PI / n));
      // Not over the door or the stair.
      if (i === ground && Math.abs(Math.atan2(Math.sin(q - Math.PI / 2), Math.cos(q - Math.PI / 2))) < 0.6) continue;
      if (Math.abs(Math.atan2(Math.sin(q - a), Math.cos(q - a))) < 0.5) continue;
      const slit = kind === 'tower' && !top && i <= ground + 1;
      l.window(cx + Math.cos(q) * rc, cy + Math.sin(q) * rc, deg(q + Math.PI / 2), lantern ? clamp(rc * 0.55, 0.8, 2) : slit ? 0.5 : clamp(rIn * 0.35, 0.6, 1.2), slit ? 'slit' : 'window');
    }
  });
  spiralUp(levels, 0, levels.length - 1, sx, sy, stairR);
}

// ---------------------------------------------------------------- shrines and tombs

function shrine(levels: Level[], F: Rect, rand: () => number) {
  const t = clamp(Math.min(wOf(F), hOf(F)) * 0.09, 0.35, 0.8);
  const C = inset(F, t / 2);
  const ground = levels.findIndex((l) => !l.below);
  const porch = hOf(C) >= 5 && wOf(C) >= 3.5;
  const pd = clamp(hOf(C) * 0.28, 1.4, 2.6);
  const stairR = clamp(Math.min(wOf(C), hOf(C) - (porch ? pd : 0)) * 0.12, 0.6, 0.9);
  const sx = C.x1 - t / 2 - stairR - 0.1;
  const sy = C.y0 + t / 2 + stairR + 0.1;
  levels.forEach((l, i) => {
    l.wall(rectPts(C), t, true);
    if (i === ground) {
      if (porch) {
        const y = C.y1 - pd;
        l.wall(
          [
            [C.x0, y],
            [C.x1, y],
          ],
          t * 0.7,
        );
        l.room('Sanctum', rectPts({ ...C, y1: y }));
        l.room('Porch', rectPts({ ...C, y0: y }));
        l.door((C.x0 + C.x1) / 2, y, 0, clamp(wOf(C) * 0.3, 1, 1.8), 'double');
        l.door((C.x0 + C.x1) / 2, C.y1, 0, clamp(wOf(C) * 0.55, 1.2, 3), 'arch');
        windowsAlong(l, [C.x0, C.y0], [C.x0, y], 2.5, 0.8, 'window', [], 0.8);
        windowsAlong(l, [C.x1, C.y0], [C.x1, y], 2.5, 0.8, 'window', [[sx, sy]], 0.8);
      } else {
        l.room('Sanctum', rectPts(C));
        l.door((C.x0 + C.x1) / 2, C.y1, 0, clamp(wOf(C) * 0.3, 1, 1.6), 'double');
        windowsAlong(l, [C.x0, C.y0], [C.x0, C.y1], 2.5, 0.8, 'window', [], 0.8);
      }
    } else if (l.below) l.room('Crypt', rectPts(C), 'earth');
    else {
      l.room(i === levels.length - 1 ? 'Bell chamber' : 'Upper room', rectPts(C), 'wood');
      for (const [a, b] of sidesOf(C)) windowsAlong(l, a, b, 3, 0.8, 'window', [[sx, sy]], 0.8);
    }
  });
  spiralUp(levels, 0, levels.length - 1, sx, sy, stairR);
  void rand;
}

function tomb(levels: Level[], F: Rect, sheet: Rect, rand: () => number) {
  const t = clamp(Math.min(wOf(F), hOf(F)) * 0.1, 0.4, 0.9);
  const C = inset(F, t / 2);
  const ground = levels.findIndex((l) => !l.below);
  const split = C.y1 - clamp(hOf(C) * 0.36, 1.6, 4);
  // Below ground the crypt reaches past the tomb above it: a passage down its middle, vaults off it on both sides.
  const reach = Math.min(1.6, (F.x0 - sheet.x0) * 0.5);
  const V = { x0: F.x0 - reach, y0: F.y0 - reach, x1: F.x1 + reach, y1: F.y1 + reach };
  const pw = clamp(wOf(V) * 0.26, 1.4, 2.4);
  const px0 = (V.x0 + V.x1) / 2 - pw / 2 + (rand() - 0.5) * Math.min(0.6, wOf(C) * 0.1);
  const px1 = px0 + pw;
  // The stairs down: from the burial chamber's north end, going down to the north into the passage.
  const sw = Math.min(1, pw - 0.3);
  const sl = clamp((split - C.y0) * 0.6, 1.6, 3.5);
  const stx = (px0 + px1) / 2;
  const sty = C.y0 + t / 2 + sl / 2 + 0.2;
  levels.forEach((l, i) => {
    if (i === ground) {
      l.wall(rectPts(C), t, true);
      l.wall(
        [
          [C.x0, split],
          [C.x1, split],
        ],
        t * 0.6,
      );
      l.room('Burial chamber', rectPts({ ...C, y1: split }));
      l.room('Antechamber', rectPts({ ...C, y0: split }));
      l.door((C.x0 + C.x1) / 2, split, 0, clamp(wOf(C) * 0.25, 0.9, 1.4));
      l.door((C.x0 + C.x1) / 2, C.y1, 0, clamp(wOf(C) * 0.35, 1.1, 2), 'double');
    } else if (l.below) {
      const vt = 0.5;
      l.wall(rectPts(V), vt * 1.6, true);
      l.wall(
        [
          [px0, V.y0],
          [px0, V.y1],
        ],
        vt,
      );
      l.wall(
        [
          [px1, V.y0],
          [px1, V.y1],
        ],
        vt,
      );
      l.room('Passage', rectPts({ ...V, x0: px0, x1: px1 }), 'stone');
      const n = Math.max(2, Math.round(hOf(V) / 3.2));
      for (const [x0, x1, side] of [
        [V.x0, px0, -1],
        [px1, V.x1, 1],
      ] as const) {
        for (let k = 0; k < n; k++) {
          const y0 = V.y0 + (hOf(V) * k) / n;
          const y1 = V.y0 + (hOf(V) * (k + 1)) / n;
          if (k > 0)
            l.wall(
              [
                [x0, y0],
                [x1, y0],
              ],
              vt,
            );
          l.room(n > 2 && k === n - 1 && side > 0 ? 'Ossuary' : 'Vault', rectPts({ x0, y0, x1, y1 }), 'earth');
          l.door(side < 0 ? px0 : px1, (y0 + y1) / 2, 90, 0.9, rand() < 0.15 ? 'secret' : 'door');
        }
      }
    }
  });
  const gi = ground;
  if (gi > 0) stair(levels, gi - 1, stx, sty, 'straight', 90, sw, sl);
  // Deeper crypts: a spiral at the passage's south end.
  const sr = Math.min(0.8, pw / 2 - 0.15);
  for (let i = 0; i < gi - 1; i++) stair(levels, i, stx, V.y1 - 0.4 - sr - 0.1, 'spiral', 270, sr * 2, sr * 2);
}

// ---------------------------------------------------------------- temples

function temple(levels: Level[], F: Rect, sheet: Rect, rand: () => number) {
  const t = clamp(hOf(F) * 0.06, 0.6, 1.4);
  const C = inset(F, t / 2);
  const ti = clamp(t * 0.55, 0.35, 0.8);
  const ground = levels.findIndex((l) => !l.below);
  const W = wOf(C);
  const D = hOf(C);
  const cy = (C.y0 + C.y1) / 2;
  // West to east: the porch (narthex), the nave, the sanctuary with its apse; a vestry and a chapel beside the sanctuary.
  const nx = C.x0 + clamp(W * 0.14, 2.4, 6);
  const sx = C.x1 - clamp(W * 0.24, 3, 10);
  const sides = D >= 9;
  const sw = sides ? D * 0.5 : D;
  const sy0 = cy - sw / 2;
  const sy1 = cy + sw / 2;
  const apseR = Math.min(sw / 2, (C.x1 - sx) * 0.8);
  const ax = C.x1 - apseR;
  const apse: P[] = [];
  for (let k = 0; k <= 12; k++) {
    const q = -Math.PI / 2 + (k / 12) * Math.PI;
    apse.push([ax + Math.cos(q) * apseR, cy + Math.sin(q) * apseR]);
  }
  // The apse's wall runs on from the sanctuary's sides, so there is no gap where the apse is narrower than they are apart.
  const apseWall = dedupe([[ax, sy0], ...apse, [ax, sy1]]);
  const sanctuary: P[] = dedupe([[sx, sy0], ...apseWall, [sx, sy1]]);
  // A tower over the porch, for the floors above the ground (a gallery, then the belfry).
  const tw = clamp(Math.min(D * 0.5, (nx - C.x0) * 1.6), 3, 8);
  const T: Rect = { x0: C.x0, y0: cy - tw / 2, x1: C.x0 + tw, y1: cy + tw / 2 };
  const stairR = clamp(tw * 0.14, 0.7, 1.1);
  const tsx = T.x0 + t / 2 + stairR + 0.1;
  const tsy = T.y0 + t / 2 + stairR + 0.1;
  levels.forEach((l, i) => {
    if (i === ground) {
      // The outer walls: round the apse where the sanctuary reaches the east end.
      if (sides) {
        l.wall(
          [
            [ax, C.y0],
            [C.x0, C.y0],
            [C.x0, C.y1],
            [ax, C.y1],
          ],
          t,
        );
        l.wall(
          [
            [ax, C.y0],
            [ax, sy0],
          ],
          t,
        );
        l.wall(
          [
            [ax, C.y1],
            [ax, sy1],
          ],
          t,
        );
      } else
        l.wall(
          [
            [ax, C.y0],
            [C.x0, C.y0],
            [C.x0, C.y1],
            [ax, C.y1],
          ],
          t,
        );
      l.wall(apseWall, t);
      l.wall(
        [
          [nx, C.y0],
          [nx, C.y1],
        ],
        ti,
      );
      l.wall(
        [
          [sx, C.y0],
          [sx, C.y1],
        ],
        ti,
      );
      if (sides) {
        l.wall(
          [
            [sx, sy0],
            [ax, sy0],
          ],
          ti,
        );
        l.wall(
          [
            [sx, sy1],
            [ax, sy1],
          ],
          ti,
        );
        l.room('Vestry', rectPts({ x0: sx, y0: C.y0, x1: ax, y1: sy0 }));
        l.room('Chapel', rectPts({ x0: sx, y0: sy1, x1: ax, y1: C.y1 }));
        l.door(sx + (ax - sx) * 0.5, sy0, 0, 1);
        l.door(sx + (ax - sx) * 0.5, sy1, 0, 1);
      }
      l.room('Narthex', rectPts({ x0: C.x0, y0: C.y0, x1: nx, y1: C.y1 }));
      l.room('Nave', rectPts({ x0: nx, y0: C.y0, x1: sx, y1: C.y1 }));
      l.room('Sanctuary', sanctuary);
      // The great door at the west end, the nave's doors, the arch to the sanctuary, a door on the south side.
      l.door(C.x0, cy, 90, clamp(D * 0.2, 1.6, 3.2), 'double');
      l.door(nx, cy, 90, clamp(D * 0.2, 1.6, 3.2), 'double');
      l.door(sx, cy, 90, clamp(sw * 0.6, 1.6, 6), 'arch');
      l.door(nx + (sx - nx) * (0.2 + rand() * 0.15), C.y1, 0, 1.3);
      windowsAlong(l, [nx, C.y0], [sx, C.y0], 3.2, 1.2, 'window', [], 1.2);
      windowsAlong(l, [nx, C.y1], [sx, C.y1], 3.2, 1.2, 'window', [[nx + (sx - nx) * 0.27, C.y1]], 1.2);
      for (const q of [-0.55, 0, 0.55]) l.window(ax + Math.cos(q) * apseR, cy + Math.sin(q) * apseR, deg(q + Math.PI / 2), 1);
    } else if (l.below) {
      // The crypt under the sanctuary and the east of the nave.
      const reach = Math.min(1.2, (F.y0 - sheet.y0) * 0.4);
      const K: Rect = { x0: nx + (sx - nx) * 0.45, y0: C.y0 - (sides ? 0 : reach), x1: ax, y1: C.y1 + (sides ? 0 : reach) };
      l.wall(rectPts(K), t, true);
      const n = Math.max(1, Math.round(wOf(K) / 6));
      for (let k = 1; k < n; k++) {
        const x = K.x0 + (wOf(K) * k) / n;
        l.wall(
          [
            [x, K.y0],
            [x, K.y1],
          ],
          ti,
        );
        l.door(x, (K.y0 + K.y1) / 2, 90, 1.2, 'arch');
      }
      for (let k = 0; k < n; k++) l.room(k === n - 1 ? 'Crypt' : 'Undercroft', rectPts({ ...K, x0: K.x0 + (wOf(K) * k) / n, x1: K.x0 + (wOf(K) * (k + 1)) / n }), 'earth');
    } else {
      const top = i === levels.length - 1;
      l.wall(rectPts(T), t, true);
      l.room(top ? 'Belfry' : i === ground + 1 ? 'Gallery' : 'Ringing chamber', rectPts(T), 'wood');
      for (const [a, b] of sidesOf(T)) windowsAlong(l, a, b, 3, top ? 1.4 : 0.8, top ? 'window' : 'slit', [[tsx, tsy]], 0.9);
    }
  });
  // The crypt's stair: down from the vestry (or the nave's north-east corner), along the north wall.
  if (ground > 0) {
    const len = clamp((sides ? ax - sx : sx - nx) * 0.6, 2, 4);
    const x = sides ? sx + ti / 2 + 0.3 + len / 2 : sx - ti / 2 - 0.3 - len / 2;
    const y = C.y0 + t / 2 + 0.7;
    stair(levels, ground - 1, x, y, 'straight', 180, 1.1, len);
    for (let i = 0; i < ground - 1; i++) stair(levels, i, x, y + 1.6, 'straight', 0, 1.1, len);
  }
  if (levels.length - 1 > ground) spiralUp(levels, ground, levels.length - 1, tsx, tsy, stairR);
}

// ---------------------------------------------------------------- castles and fortresses

/** A rectangle's outline with a notch where a corner is a tower's middle: a quarter circle (round towers) or a square (square ones), the tower's wall line. */
function notched(r: Rect, towers: P[], radius: number, round: boolean): P[] {
  const out: P[] = [];
  const corners = rectPts(r);
  const e = 1e-6;
  corners.forEach((c, i) => {
    const t = towers.find((p) => Math.abs(p[0] - c[0]) < e && Math.abs(p[1] - c[1]) < e);
    if (!t) return void out.push(c);
    const prev = corners[(i + 3) % 4];
    const next = corners[(i + 1) % 4];
    const toPrev: P = [Math.sign(prev[0] - c[0]), Math.sign(prev[1] - c[1])];
    const toNext: P = [Math.sign(next[0] - c[0]), Math.sign(next[1] - c[1])];
    const a: P = [c[0] + toPrev[0] * radius, c[1] + toPrev[1] * radius];
    const b: P = [c[0] + toNext[0] * radius, c[1] + toNext[1] * radius];
    if (!round) {
      out.push(a, [c[0] + (toPrev[0] + toNext[0]) * radius, c[1] + (toPrev[1] + toNext[1]) * radius], b);
      return;
    }
    const qa = Math.atan2(a[1] - c[1], a[0] - c[0]);
    let qb = Math.atan2(b[1] - c[1], b[0] - c[0]);
    // The short way round, through the inside of the rectangle.
    let dq = qb - qa;
    while (dq > Math.PI) dq -= Math.PI * 2;
    while (dq < -Math.PI) dq += Math.PI * 2;
    qb = qa + dq;
    for (let k = 0; k <= 6; k++) {
      const q = qa + ((qb - qa) * k) / 6;
      out.push([c[0] + Math.cos(q) * radius, c[1] + Math.sin(q) * radius]);
    }
  });
  return out;
}

/** Splits a band of a range of buildings into rooms along its length, with walls between them. */
function rangeRooms(band: Rect, alongX: boolean, n: number, rand: () => number): { rooms: Rect[]; walls: number[] } {
  const len = alongX ? wOf(band) : hOf(band);
  const cuts: number[] = [];
  let at = 0;
  for (let k = 1; k < n; k++) {
    const left = len - at;
    const step = (left / (n - k + 1)) * (0.75 + rand() * 0.5);
    at += step;
    cuts.push(at);
  }
  const edges = [0, ...cuts, len];
  const rooms: Rect[] = [];
  for (let k = 0; k < n; k++) rooms.push(alongX ? { ...band, x0: band.x0 + edges[k], x1: band.x0 + edges[k + 1] } : { ...band, y0: band.y0 + edges[k], y1: band.y0 + edges[k + 1] });
  return { rooms, walls: cuts.map((c) => (alongX ? band.x0 : band.y0) + c) };
}

/**
 * A castle (or fortress) round a courtyard: curtain walls between towers at its corners (round on a
 * castle, square bastions on a fortress), a gatehouse in the south wall, ranges of buildings
 * along the north (and on a large one the east, and on a fortress the west) walls. Small ones are
 * a keep instead (a tower house).
 */
function courtyardCastle(levels: Level[], F: Rect, rand: () => number, fortress: boolean) {
  const m = Math.min(wOf(F), hOf(F));
  const round = !fortress;
  const rt = clamp(m * (fortress ? 0.11 : 0.1), 2.6, 7);
  const tt = clamp(rt * 0.32, 0.9, 2.2);
  const rtc = rt - tt / 2;
  const G = inset(F, rt);
  const tc = clamp(m * 0.04, 1.4, 3.2);
  const ti = 0.7;
  const ground = levels.findIndex((l) => !l.below);
  const towers: P[] = [
    [G.x0, G.y0],
    [G.x1, G.y0],
    [G.x1, G.y1],
    [G.x0, G.y1],
  ];
  const towerNames = fortress ? ['North-west bastion', 'North-east bastion', 'South-east bastion', 'South-west bastion'] : ['North-west tower', 'North-east tower', 'South-east tower', 'South-west tower'];
  const cx = (G.x0 + G.x1) / 2;
  const ccy = (G.y0 + G.y1) / 2;
  // Ranges: along the north wall; on a large one the east wall too; on a fortress the west wall too.
  const rd = clamp(hOf(G) * 0.3, Math.max(rtc + 2, 5), 14);
  const east = wOf(G) >= 34 || fortress;
  const rd2 = clamp(wOf(G) * 0.22, Math.max(rtc + 1.5, 5), 12);
  const west = fortress && wOf(G) >= 30;
  const N: Rect = { x0: G.x0, y0: G.y0, x1: G.x1, y1: G.y0 + rd };
  const E: Rect | null = east ? { x0: G.x1 - rd2, y0: N.y1, x1: G.x1, y1: G.y1 } : null;
  const Wr: Rect | null = west ? { x0: G.x0, y0: N.y1, x1: G.x0 + rd2, y1: G.y1 } : null;
  const yard: Rect = { x0: Wr ? Wr.x1 : G.x0, y0: N.y1, x1: E ? E.x0 : G.x1, y1: G.y1 };
  // The gatehouse: a passage through the south wall between two guardrooms, reaching out to the south.
  const gp = clamp(m * 0.09, 3, 5);
  const gr = clamp(m * 0.08, 2.4, 5);
  const gb = gp + gr * 2;
  const gatehouse = wOf(yard) - 2 * rtc >= gb + 1 && hOf(F) - hOf(G) > 3;
  const gx = clamp((yard.x0 + yard.x1) / 2, G.x0 + rtc + gb / 2 + 0.5, G.x1 - rtc - gb / 2 - 0.5);
  const gy1 = F.y1 - tc * 0.4;
  const nN = clamp(Math.round(wOf(N) / 9), 2, 5);
  const northRooms = rangeRooms(N, true, nN, rand);
  const northNames = nameBySize(northRooms.rooms, fortress ? ['Barracks', 'Mess hall', 'Kitchen', 'Store'] : ['Great hall', 'Kitchen', 'Solar', 'Chapel', 'Buttery']);
  const eastRooms = E ? rangeRooms(E, false, clamp(Math.round(hOf(E) / 8), 2, 4), rand) : null;
  const eastNames = eastRooms ? nameBySize(eastRooms.rooms, fortress ? ['Commander’s quarters', 'Armoury', 'Guardroom', 'Store'] : ['Stables', 'Barracks', 'Smithy', 'Store']) : [];
  const westRooms = Wr ? rangeRooms(Wr, false, clamp(Math.round(hOf(Wr) / 8), 2, 4), rand) : null;
  const westNames = westRooms ? nameBySize(westRooms.rooms, ['Storehouse', 'Granary', 'Stables', 'Smithy']) : [];
  const upperNames = fortress ? ['Officers’ quarters', 'Barracks', 'Store'] : ['Lord’s chamber', 'Solar', 'Chamber', 'Wardrobe'];
  // A tower's stair: against its outer wall, away from the courtyard.
  const towerStair = (p: P, k: number) => {
    const out = Math.atan2(p[1] - ccy, p[0] - cx);
    const rIn = rtc - tt / 2;
    const r = clamp(rIn * 0.4, 0.75, 1.3);
    const d = round ? rIn - r - 0.1 : (rIn - r - 0.1) * 1.2;
    void k;
    return { x: p[0] + Math.cos(out) * d, y: p[1] + Math.sin(out) * d, r };
  };
  const tower = (l: Level, p: P, name: string, floor: PlanRoom['floor']) => {
    if (round) {
      l.wall(circlePts(p[0], p[1], rtc, 32), tt, true);
      l.room(name, circlePts(p[0], p[1], rtc, 32), floor);
    } else {
      const sq: Rect = { x0: p[0] - rtc, y0: p[1] - rtc, x1: p[0] + rtc, y1: p[1] + rtc };
      l.wall(rectPts(sq), tt, true);
      l.room(name, rectPts(sq), floor);
    }
  };
  /** A door in a tower's wall, the way given from its middle (round: on the circle; square: on the side facing it). */
  const towerDoor = (l: Level, p: P, q: number, width: number) => {
    if (round) return void l.door(p[0] + Math.cos(q) * rtc, p[1] + Math.sin(q) * rtc, deg(q + Math.PI / 2), width);
    const c = Math.cos(q);
    const s = Math.sin(q);
    if (Math.abs(c) >= Math.abs(s)) l.door(p[0] + Math.sign(c) * rtc, p[1] + (s / Math.abs(c)) * rtc * 0.5, 90, width);
    else l.door(p[0] + (c / Math.abs(s)) * rtc * 0.5, p[1] + Math.sign(s) * rtc, 0, width);
  };
  const curtain = (l: Level) => {
    l.wall(
      [
        [G.x0 + rtc, G.y0],
        [G.x1 - rtc, G.y0],
      ],
      tc,
    );
    l.wall(
      [
        [G.x1, G.y0 + rtc],
        [G.x1, G.y1 - rtc],
      ],
      tc,
    );
    l.wall(
      [
        [G.x0 + rtc, G.y1],
        [G.x1 - rtc, G.y1],
      ],
      tc,
    );
    l.wall(
      [
        [G.x0, G.y0 + rtc],
        [G.x0, G.y1 - rtc],
      ],
      tc,
    );
  };
  /** A range's rooms on one level: its inner wall facing the courtyard, the walls between rooms, the rooms (notched round the towers). */
  const range = (l: Level, band: Rect, side: 'n' | 'e' | 'w', rooms: { rooms: Rect[]; walls: number[] }, names: string[], floor: PlanRoom['floor'], doorsOut: boolean) => {
    if (side === 'n')
      l.wall(
        [
          [band.x0, band.y1],
          [band.x1, band.y1],
        ],
        ti,
      );
    else
      l.wall(
        side === 'e'
          ? [
              [band.x0, band.y0],
              [band.x0, band.y1],
            ]
          : [
              [band.x1, band.y0],
              [band.x1, band.y1],
            ],
        ti,
      );
    for (const at of rooms.walls)
      l.wall(
        side === 'n'
          ? [
              [at, band.y0],
              [at, band.y1],
            ]
          : [
              [band.x0, at],
              [band.x1, at],
            ],
        ti * 0.8,
      );
    rooms.rooms.forEach((r, k) => {
      l.room(names[k], notched(r, towers, rtc, round), floor);
      if (!doorsOut) return;
      // A door onto the courtyard, where the room faces it.
      if (side === 'n') {
        const lo = Math.max(r.x0, yard.x0) + 1.2;
        const hi = Math.min(r.x1, yard.x1) - 1.2;
        if (hi > lo) l.door(lo + (hi - lo) * (0.3 + rand() * 0.4), band.y1, 0, wOf(r) > 9 ? 1.8 : 1.2, wOf(r) > 9 ? 'double' : 'door');
        else if (k > 0) l.door(r.x0, (r.y0 + r.y1) / 2, 90, 1);
      } else {
        const lo = Math.max(r.y0, yard.y0) + 1.2;
        const hi = Math.min(r.y1, yard.y1) - 1.2 - (Math.abs(r.y1 - G.y1) < 1e-6 ? rtc : 0);
        if (hi > lo) l.door(side === 'e' ? band.x0 : band.x1, lo + (hi - lo) * 0.5, 90, 1.2);
      }
    });
    // The rooms open into each other along a range.
    for (let k = 1; k < rooms.rooms.length; k++) {
      if (rand() < 0.4) continue;
      const at = rooms.walls[k - 1];
      if (side === 'n') l.door(at, (band.y0 + band.y1) / 2 + (rand() - 0.5) * hOf(band) * 0.3, 90, 1);
      else l.door((band.x0 + band.x1) / 2, at, 0, 1);
    }
  };
  const top = levels.length - 1;
  levels.forEach((l, i) => {
    const upper = i - ground;
    // Towers on every level: dungeons below, chambers above.
    towers.forEach((p, k) => {
      const name = l.below ? (k === 2 ? 'Dungeon' : 'Tower cellar') : i === top && upper > 0 ? (fortress ? 'Bastion top' : 'Tower top') : towerNames[k];
      tower(l, p, name, l.below ? 'earth' : upper > 0 ? 'wood' : 'stone');
      const toYard = Math.atan2(ccy - p[1], cx - p[0]);
      if (l.below) {
        if (k < 2) towerDoor(l, p, toYard, 1);
      } else if (upper === 0) towerDoor(l, p, toYard, 1.1);
      else if (upper <= 1) {
        // Onto the wall walks either side.
        towerDoor(l, p, Math.atan2(0, cx - p[0]), 0.9);
        towerDoor(l, p, Math.atan2(ccy - p[1], 0), 0.9);
        if (k < 2) towerDoor(l, p, toYard, 1);
      }
      if (!l.below) {
        const out = Math.atan2(p[1] - ccy, p[0] - cx);
        for (const dq of [-0.75, 0, 0.75]) {
          const q = out + dq;
          if (round) l.window(p[0] + Math.cos(q) * rtc, p[1] + Math.sin(q) * rtc, deg(q + Math.PI / 2), upper > 1 && i === top ? 1 : 0.5, upper > 1 && i === top ? 'window' : 'slit');
          else if (dq !== 0) {
            const c = Math.cos(q);
            const s = Math.sin(q);
            if (Math.abs(c) >= Math.abs(s)) l.window(p[0] + Math.sign(c) * rtc, p[1] + Math.sign(s) * rtc * 0.45, 90, 0.5, 'slit');
            else l.window(p[0] + Math.sign(c) * rtc * 0.45, p[1] + Math.sign(s) * rtc, 0, 0.5, 'slit');
          }
        }
      }
    });
    if (l.below) {
      // Cellars under the north range.
      l.wall(
        [
          [N.x0 + rtc, N.y0],
          [N.x1 - rtc, N.y0],
        ],
        tc,
      );
      l.wall(
        [
          [N.x0, N.y0 + rtc],
          [N.x0, N.y1],
        ],
        tc,
      );
      l.wall(
        [
          [N.x1, N.y0 + rtc],
          [N.x1, N.y1],
        ],
        tc,
      );
      range(l, N, 'n', northRooms, nameBySize(northRooms.rooms, ['Cellar', 'Storeroom', 'Wine cellar', 'Well room']), 'earth', false);
      for (let k = 1; k < northRooms.rooms.length; k++) l.door(northRooms.walls[k - 1], (N.y0 + N.y1) / 2, 90, 1.1);
      return;
    }
    if (upper <= 1) curtain(l);
    if (upper === 0) {
      range(l, N, 'n', northRooms, northNames, 'stone', true);
      if (E && eastRooms) range(l, E, 'e', eastRooms, eastNames, 'stone', true);
      if (Wr && westRooms) range(l, Wr, 'w', westRooms, westNames, 'stone', true);
      l.room('Courtyard', notched(yard, towers, rtc, round), 'earth', true);
      // Arrow slits through the curtain into the ranges.
      for (const r of northRooms.rooms) windowsAlong(l, [Math.max(r.x0, G.x0 + rtc), G.y0], [Math.min(r.x1, G.x1 - rtc), G.y0], 4.5, 0.5, 'slit', [], 1);
      if (E && eastRooms) for (const r of eastRooms.rooms) windowsAlong(l, [G.x1, r.y0], [G.x1, Math.min(r.y1, G.y1 - rtc)], 4.5, 0.5, 'slit', [], 1);
      if (Wr && westRooms) for (const r of westRooms.rooms) windowsAlong(l, [G.x0, r.y0], [G.x0, Math.min(r.y1, G.y1 - rtc)], 4.5, 0.5, 'slit', [], 1);
      if (gatehouse) {
        const x0 = gx - gb / 2;
        const x1 = gx + gb / 2;
        const tg = tc * 0.8;
        l.wall(
          [
            [x0, G.y1],
            [x0, gy1],
            [x1, gy1],
            [x1, G.y1],
          ],
          tg,
        );
        l.wall(
          [
            [gx - gp / 2, G.y1],
            [gx - gp / 2, gy1],
          ],
          ti,
        );
        l.wall(
          [
            [gx + gp / 2, G.y1],
            [gx + gp / 2, gy1],
          ],
          ti,
        );
        l.room('Guardroom', rectPts({ x0, y0: G.y1, x1: gx - gp / 2, y1: gy1 }));
        l.room('Gate passage', rectPts({ x0: gx - gp / 2, y0: G.y1, x1: gx + gp / 2, y1: gy1 }));
        l.room('Guardroom', rectPts({ x0: gx + gp / 2, y0: G.y1, x1, y1: gy1 }));
        l.door(gx, gy1, 0, gp - 0.6, 'portcullis');
        l.door(gx, G.y1, 0, gp - 0.6, 'arch');
        l.door(gx - gp / 2, (G.y1 + gy1) / 2, 90, 0.9);
        l.door(gx + gp / 2, (G.y1 + gy1) / 2, 90, 0.9);
        windowsAlong(l, [x0, gy1], [gx - gp / 2, gy1], 2, 0.45, 'slit', [], 0.6);
        windowsAlong(l, [gx + gp / 2, gy1], [x1, gy1], 2, 0.45, 'slit', [], 0.6);
      } else l.door(gx, G.y1, 0, clamp(gp - 0.4, 2.4, 4.4), 'portcullis');
    } else if (upper === 1) {
      // The ranges' upper floor.
      range(l, N, 'n', northRooms, nameBySize(northRooms.rooms, upperNames), 'wood', false);
      for (let k = 1; k < northRooms.rooms.length; k++) l.door(northRooms.walls[k - 1], (N.y0 + N.y1) / 2, 90, 1);
      for (const r of northRooms.rooms) windowsAlong(l, [Math.max(r.x0, yard.x0), N.y1], [Math.min(r.x1, yard.x1), N.y1], 3.5, 1.2, 'window', [], 1);
      if (gatehouse) {
        const R: Rect = { x0: gx - gb / 2, y0: G.y1, x1: gx + gb / 2, y1: gy1 };
        l.wall(
          [
            [R.x0, R.y0],
            [R.x0, R.y1],
            [R.x1, R.y1],
            [R.x1, R.y0],
          ],
          tc * 0.8,
        );
        l.room('Gate chamber', rectPts(R), 'wood');
        windowsAlong(l, [R.x0, R.y1], [R.x1, R.y1], 2.2, 0.45, 'slit', [], 0.8);
      }
    }
  });
  // Stairs: a spiral in each tower through every level; one in the gatehouse's west guardroom.
  towers.forEach((p, k) => {
    const s = towerStair(p, k);
    spiralUp(levels, 0, top, s.x, s.y, s.r);
  });
  if (gatehouse && top > ground) {
    const r = clamp(gr * 0.28, 0.7, 1);
    spiralUp(levels, ground, ground + 1, gx - gb / 2 + tc * 0.4 + r + 0.15, gy1 - tc * 0.4 - r - 0.15, r);
  }
}

// ---------------------------------------------------------------- laying it out

/** Lays out a building plan. */
export function generatePlan(input: PlanInput): PlanLayout {
  const rand = seededRandom(input.seed);
  const width = clamp(input.width, 3, 400);
  const depth = clamp(input.depth, 3, 400);
  const margin = sheetMargin(width, depth);
  const F: Rect = { x0: margin, y0: margin, x1: margin + width, y1: margin + depth };
  const sheet: Rect = { x0: 0, y0: 0, x1: width + margin * 2, y1: depth + margin * 2 };
  const floors = clamp(Math.round(input.floors), 1, MAX_FLOORS);
  const below = clamp(Math.round(input.below), 0, MAX_BELOW);
  const kind = LAID_OUT.has(input.kind) ? input.kind : 'hall';
  const levels = makeLevels(kind, floors, below);
  const m = Math.min(width, depth);
  switch (kind) {
    case 'tower':
    case 'lighthouse':
      roundTower(levels, F, rand, kind);
      break;
    case 'shrine':
      shrine(levels, F, rand);
      break;
    case 'tomb':
      tomb(levels, F, sheet, rand);
      break;
    case 'temple':
      temple(levels, F, sheet, rand);
      break;
    case 'castle':
    case 'fortress':
      // Too small for a courtyard: a keep.
      if (m < 26)
        plainBuilding(levels, F, rand, {
          outer: clamp(m * 0.09, 1.2, 3),
          slits: true,
          names: { below: ['Storeroom', 'Well room', 'Cellar', 'Store'], ground: ['Guardroom', 'Kitchen', 'Store', 'Armoury'], upper: ['Great hall', 'Solar', 'Chamber', 'Garderobe'], top: ['Chamber', 'Bedchamber', 'Garderobe', 'Chamber'] },
        });
      else courtyardCastle(levels, F, rand, kind === 'fortress');
      break;
    default:
      plainBuilding(levels, F, rand, {
        outer: clamp(m * 0.04, 0.45, 0.9),
        minRoom: 4,
        names: { below: ['Cellar', 'Storeroom', 'Wine cellar', 'Larder', 'Well room', 'Store'], ground: ['Hall', 'Kitchen', 'Pantry', 'Workshop', 'Scullery', 'Store'], upper: ['Chamber', 'Bedchamber', 'Study', 'Wardrobe', 'Chamber', 'Store'] },
      });
  }
  return { seed: input.seed >>> 0, kind: input.kind, ruined: input.ruined, width: r2(sheet.x1), height: r2(sheet.y1), levels: levels.map((l) => l.level) };
}
