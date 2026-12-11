import { newId } from '../ids';
import { seededRandom } from '../rng';
import { centroid, inside, segDist, type P } from '../city/geometry';
import type { PlanLevel, PlanRoom } from '../world/types';
import { FURNITURE, depthOf } from './furniture';

// Furnishing a laid-out building plan (part 2, Caleb: furniture and fittings): each room gets what
// its name says it holds (a bed in a chamber, a hearth and long tables in a hall, barrels in a
// cellar, an altar in a sanctuary), placed clear of the walls, the doors' swing, the stairs and each
// other; what does not fit is left out. Our own code. Run once the rooms are laid out, with a random
// of its own, so the layout itself is the same with or without it.

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  t: number;
}
/** A turned rectangle: its middle, its turn (radians), and half its width and depth. */
interface Box {
  x: number;
  y: number;
  a: number;
  hw: number;
  hd: number;
}
interface Spot {
  x: number;
  y: number;
  /** Radians: the piece's front faces (−sin a, cos a). */
  a: number;
  /** For a spot against a wall: the wall's segment, and how far along it (0 to 1). */
  seg?: Seg;
  along?: number;
}
type Zone = { kind: 'circle'; x: number; y: number; r: number } | { kind: 'box'; box: Box };

const deg = (rad: number) => Math.round(((((rad * 180) / Math.PI) % 360) + 360) % 360 * 100) / 100;
const r2 = (v: number) => Math.round(v * 100) / 100;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** A point in a box's own frame (x along its width, y along its depth). */
function local(b: Box, x: number, y: number): P {
  const dx = x - b.x;
  const dy = y - b.y;
  const c = Math.cos(b.a);
  const s = Math.sin(b.a);
  return [dx * c + dy * s, -dx * s + dy * c];
}
function cornersOf(b: Box): P[] {
  const c = Math.cos(b.a);
  const s = Math.sin(b.a);
  return [
    [-b.hw, -b.hd],
    [b.hw, -b.hd],
    [b.hw, b.hd],
    [-b.hw, b.hd],
  ].map(([u, v]) => [b.x + u * c - v * s, b.y + u * s + v * c] as P);
}
/** The distance from a point to a box (0 inside it). */
function pointBoxDist(b: Box, x: number, y: number) {
  const [u, v] = local(b, x, y);
  return Math.hypot(Math.max(Math.abs(u) - b.hw, 0), Math.max(Math.abs(v) - b.hd, 0));
}
/** The distance from a segment to a box (0 where they meet). */
function segBoxDist(b: Box, s: Seg) {
  const [ax, ay] = local(b, s.ax, s.ay);
  const [bx, by] = local(b, s.bx, s.by);
  // Clipped to the box (Liang–Barsky): they meet if any part of the segment is in it.
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  if (clip(-dx, ax + b.hw) && clip(dx, b.hw - ax) && clip(-dy, ay + b.hd) && clip(dy, b.hd - ay) && t0 <= t1) return 0;
  let m = Math.min(pointBoxDist({ ...b, x: 0, y: 0, a: 0 }, ax, ay), pointBoxDist({ ...b, x: 0, y: 0, a: 0 }, bx, by));
  for (const [cx, cy] of [
    [-b.hw, -b.hd],
    [b.hw, -b.hd],
    [b.hw, b.hd],
    [-b.hw, b.hd],
  ])
    m = Math.min(m, segDist(cx, cy, ax, ay, bx, by));
  return m;
}
/** Whether two boxes, each grown by pad, overlap (separating axes). */
function boxesMeet(p: Box, q: Box, pad: number) {
  const axes = [p.a, p.a + Math.PI / 2, q.a, q.a + Math.PI / 2];
  for (const ax of axes) {
    const c = Math.cos(ax);
    const s = Math.sin(ax);
    const reach = (b: Box) => Math.abs(b.hw * Math.cos(b.a - ax)) + Math.abs(b.hd * Math.sin(b.a - ax));
    const gap = Math.abs((q.x - p.x) * c + (q.y - p.y) * s) - reach(p) - reach(q) - pad;
    if (gap >= 0) return false;
  }
  return true;
}

/** The base of a room's name: what it is, without the number it was given among others of its name. */
const baseName = (name: string) =>
  name
    .toLowerCase()
    .replace(/\s+\d+$/, '')
    .replace(/[’']/g, "'")
    .trim();

/** Furnishes every room of the levels given, round what the layout has placed itself. */
export function furnish(levels: PlanLevel[], seed: number) {
  const rand = seededRandom((seed ^ 0x5f3759df) >>> 0);
  for (const level of levels) {
    const segs: Seg[] = [];
    for (const w of level.walls) for (let i = 1; i < w.points.length; i++) segs.push({ ax: w.points[i - 1][0], ay: w.points[i - 1][1], bx: w.points[i][0], by: w.points[i][1], t: w.thickness });
    const zones: Zone[] = [];
    for (const d of level.doors) zones.push({ kind: 'circle', x: d.x, y: d.y, r: d.width / 2 + 0.75 });
    for (const s of level.stairs) {
      const a = (s.angle * Math.PI) / 180;
      // Its way ("up", "down") is written under a spiral and beside a straight stair (as drawn).
      const h = Math.min(0.6, Math.max(0.3, s.width * 0.32));
      if (s.kind === 'spiral') {
        zones.push({ kind: 'circle', x: s.x, y: s.y, r: s.width / 2 + 0.35 });
        zones.push({ kind: 'box', box: { x: s.x, y: s.y + s.width / 2 + h * 0.75, a: 0, hw: h * 2.2, hd: h * 0.6 } });
      } else {
        // A straight stair, and room to step on and off it at its ends.
        zones.push({ kind: 'box', box: { x: s.x, y: s.y, a, hw: s.length / 2 + 0.9, hd: s.width / 2 + 0.3 } });
        const off = s.width / 2 + h * 0.8;
        zones.push({ kind: 'box', box: { x: s.x - Math.sin(a) * off, y: s.y + Math.cos(a) * off, a: 0, hw: h * 2.2, hd: h * 0.6 } });
      }
    }
    const windows: Zone[] = level.windows.map((w) => ({ kind: 'circle', x: w.x, y: w.y, r: w.width / 2 + 0.15 }));
    level.rooms.forEach((room, i) => {
      if (room.points.length < 3) return;
      // The rooms drawn over this one (a building in a yard): nothing of this room's goes in them.
      new Room(level, room, segs, zones, windows, rand, level.rooms.slice(i + 1)).furnish();
    });
  }
}

class Room {
  readonly pts: P[];
  readonly segs: Seg[];
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly mid: P;
  readonly area: number;
  /** The doors into this room. */
  readonly doors: P[];
  readonly placed: Box[] = [];
  readonly over: PlanRoom[];
  constructor(
    readonly level: PlanLevel,
    readonly room: PlanRoom,
    allSegs: Seg[],
    readonly zones: Zone[],
    readonly windows: Zone[],
    readonly rand: () => number,
    over: PlanRoom[],
  ) {
    this.pts = room.points;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [x, y] of this.pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    this.x0 = x0;
    this.y0 = y0;
    this.x1 = x1;
    this.y1 = y1;
    this.mid = centroid(this.pts);
    let a = 0;
    for (let i = 0, j = this.pts.length - 1; i < this.pts.length; j = i++) a += this.pts[j][0] * this.pts[i][1] - this.pts[i][0] * this.pts[j][1];
    this.area = Math.abs(a) / 2;
    // The walls near the room, and the doors in them that open into it.
    this.segs = allSegs.filter((s) => Math.max(s.ax, s.bx) > x0 - 1.5 && Math.min(s.ax, s.bx) < x1 + 1.5 && Math.max(s.ay, s.by) > y0 - 1.5 && Math.min(s.ay, s.by) < y1 + 1.5);
    this.over = over.filter((r) => r.points.some(([x, y]) => x > x0 - 1 && x < x1 + 1 && y > y0 - 1 && y < y1 + 1) || inside(r.points, this.mid[0], this.mid[1]));
    // What the layout placed itself is kept, and kept clear of.
    for (const f of level.furniture) if (f.x > x0 - 6 && f.x < x1 + 6 && f.y > y0 - 6 && f.y < y1 + 6) this.placed.push({ x: f.x, y: f.y, a: (f.angle * Math.PI) / 180, hw: f.size / 2, hd: depthOf(f.kind, f.size) / 2 });
    this.doors = level.doors
      .filter((d) => {
        const q = (d.angle * Math.PI) / 180;
        const nx = -Math.sin(q);
        const ny = Math.cos(q);
        return inside(this.pts, d.x + nx * 0.6, d.y + ny * 0.6) || inside(this.pts, d.x - nx * 0.6, d.y - ny * 0.6) || inside(this.pts, d.x, d.y);
      })
      .map((d) => [d.x, d.y] as P);
  }

  get w() {
    return this.x1 - this.x0;
  }
  get h() {
    return this.y1 - this.y0;
  }
  /** The short and long sides of the room's box. */
  get short() {
    return Math.min(this.w, this.h);
  }
  get long() {
    return Math.max(this.w, this.h);
  }
  /** The turn that lays a piece's width along the room's long side. */
  get alongLong() {
    return this.w >= this.h ? 0 : Math.PI / 2;
  }
  doorDist(x: number, y: number) {
    let m = Infinity;
    for (const [dx, dy] of this.doors) m = Math.min(m, Math.hypot(dx - x, dy - y));
    return Number.isFinite(m) ? m : 0;
  }

  // ------------------------------------------------------------ fitting

  /** Whether a piece fits there: in the room, clear of its walls, the doors and stairs, and the pieces placed (by pad). */
  fits(b: Box, pad: number, tall: boolean, round = false) {
    if (!inside(this.pts, b.x, b.y)) return false;
    for (const r of this.over) {
      if (inside(r.points, b.x, b.y)) return false;
      if (!round) for (const [x, y] of cornersOf(b)) if (inside(r.points, x, y)) return false;
    }
    if (round) {
      // A round piece: its middle far enough from everything.
      const r = b.hw;
      for (const s of this.segs) if (segDist(b.x, b.y, s.ax, s.ay, s.bx, s.by) < s.t / 2 + 0.02 + r) return false;
      for (const z of this.zones) if (z.kind === 'circle' ? Math.hypot(z.x - b.x, z.y - b.y) < z.r + r : pointBoxDist(z.box, b.x, b.y) < r) return false;
      for (const q of this.placed) if (boxesMeet(b, q, pad)) return false;
      return true;
    }
    for (const [x, y] of cornersOf(b)) if (!inside(this.pts, x, y)) return false;
    for (const s of this.segs) if (segBoxDist(b, s) < s.t / 2 + 0.02) return false;
    const clearOf = (z: Zone) => (z.kind === 'circle' ? pointBoxDist(b, z.x, z.y) >= z.r : !boxesMeet(b, z.box, 0));
    for (const z of this.zones) if (!clearOf(z)) return false;
    if (tall) for (const z of this.windows) if (!clearOf(z)) return false;
    for (const q of this.placed) if (boxesMeet(b, q, pad)) return false;
    return true;
  }

  /** The sides of a room with no walls (a mine's tunnels, cut from the rock), as walls: where they open into another room left out. */
  get edges(): Seg[] {
    if (this.edgeSegs) return this.edgeSegs;
    const out: Seg[] = [];
    const others = this.level.rooms.filter((r) => r !== this.room);
    const n = this.pts.length;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = this.pts[i];
      const [bx, by] = this.pts[(i + 1) % n];
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 0.3) continue;
      // Split at the stretches that open into another room: a step at a time, checking just outside.
      const k = Math.max(1, Math.round(len / 0.3));
      const ux = (bx - ax) / len;
      const uy = (by - ay) / len;
      let from = -1;
      for (let j = 0; j <= k; j++) {
        const px = ax + (bx - ax) * (j / k);
        const py = ay + (by - ay) * (j / k);
        let open = false;
        for (const side of [1, -1]) {
          const ox = px - uy * side * 0.35;
          const oy = py + ux * side * 0.35;
          if (!inside(this.pts, ox, oy) && others.some((r) => inside(r.points, ox, oy))) open = true;
        }
        if (!open && from < 0) from = j;
        if ((open || j === k) && from >= 0) {
          const to = open ? j - 1 : j;
          if (to > from) out.push({ ax: ax + (bx - ax) * (from / k), ay: ay + (by - ay) * (from / k), bx: ax + (bx - ax) * (to / k), by: ay + (by - ay) * (to / k), t: 0.1 });
          from = -1;
        }
      }
    }
    return (this.edgeSegs = out);
  }
  private edgeSegs: Seg[] | null = null;

  /** Spots with a piece's back against a wall of the room (or, with no walls, its sides), every 0.3 m along it. */
  wallSpots(depth: number): Spot[] {
    const out: Spot[] = [];
    for (const s of this.segs.length ? this.segs : this.edges) {
      const dx = s.bx - s.ax;
      const dy = s.by - s.ay;
      const len = Math.hypot(dx, dy);
      if (len < 0.3) continue;
      const ux = dx / len;
      const uy = dy / len;
      const off = s.t / 2 + 0.03 + depth / 2;
      // Along a curved wall (short segments), a little further out as well, clear of its curve.
      const offs = len < 1.2 ? [off, off + 0.12, off + 0.3] : [off];
      const n = Math.max(1, Math.floor(len / 0.3));
      for (let i = 0; i <= n; i++) {
        const along = i / n;
        const px = s.ax + dx * along;
        const py = s.ay + dy * along;
        for (const side of [1, -1]) {
          const nx = -uy * side;
          const ny = ux * side;
          if (!inside(this.pts, px + nx * (s.t / 2 + 0.2), py + ny * (s.t / 2 + 0.2))) continue;
          for (const o of offs) out.push({ x: px + nx * o, y: py + ny * o, a: Math.atan2(-nx, ny), seg: s, along });
        }
      }
    }
    return out;
  }

  /** Spots on a grid over the room, the piece laid along the room's long side or across it. */
  freeSpots(step = 0.3, turns = [this.alongLong]): Spot[] {
    const out: Spot[] = [];
    for (let y = this.y0 + step / 2; y < this.y1; y += step)
      for (let x = this.x0 + step / 2; x < this.x1; x += step) {
        if (!inside(this.pts, x, y)) continue;
        for (const a of turns) out.push({ x, y, a });
      }
    return out;
  }

  /** Places a piece at the best of the spots that fit (lowest score), or none. */
  place(kind: string, size: number, spots: Spot[], score: (s: Spot) => number, pad = 0.15): Box | null {
    const tall = !!FURNITURE[kind]?.tall;
    const round = !!FURNITURE[kind]?.round;
    const d = depthOf(kind, size);
    // The best first: the first that fits wins.
    const ranked = spots.map((s) => ({ s, v: score(s) + this.rand() * 0.25 })).sort((p, q) => p.v - q.v);
    for (const { s } of ranked) if (this.fits({ x: s.x, y: s.y, a: s.a, hw: size / 2, hd: d / 2 }, pad, tall, round)) return this.put(kind, size, s.x, s.y, s.a);
    return null;
  }
  put(kind: string, size: number, x: number, y: number, a: number): Box {
    const b: Box = { x, y, a, hw: size / 2, hd: depthOf(kind, size) / 2 };
    this.placed.push(b);
    this.level.furniture.push({ id: newId(), kind, x: r2(x), y: r2(y), angle: deg(a), size: r2(size) });
    return b;
  }
  /** Places a piece exactly there if it fits. */
  tryAt(kind: string, size: number, x: number, y: number, a: number, pad = 0.03): Box | null {
    const b: Box = { x, y, a, hw: size / 2, hd: depthOf(kind, size) / 2 };
    return this.fits(b, pad, !!FURNITURE[kind]?.tall, !!FURNITURE[kind]?.round) ? this.put(kind, size, x, y, a) : null;
  }

  // ------------------------------------------------------------ what goes where

  /** Against a wall, as far from the doors as it can be. */
  againstFar(kind: string, size: number, pad = 0.15) {
    return this.place(kind, size, this.wallSpots(depthOf(kind, size)), (s) => -this.doorDist(s.x, s.y), pad);
  }
  /** Against a wall, near its middle (a hearth), on the longest walls first. */
  againstMiddle(kind: string, size: number, pad = 0.3) {
    return this.place(kind, size, this.wallSpots(depthOf(kind, size)), (s) => {
      const len = s.seg ? Math.hypot(s.seg.bx - s.seg.ax, s.seg.by - s.seg.ay) : 0;
      return Math.abs((s.along ?? 0.5) - 0.5) * len - len * 0.5;
    }, pad);
  }
  /** Against a wall, anywhere (a little away from the doors). */
  against(kind: string, size: number, pad = 0.15) {
    return this.place(kind, size, this.wallSpots(depthOf(kind, size)), (s) => -Math.min(this.doorDist(s.x, s.y), 3), pad);
  }
  /** Standing free as far from the doors as it can, facing them (an altar before an apse). */
  farFree(kind: string, size: number, pad: number) {
    if (!this.doors.length) return null;
    const dx = this.doors.reduce((a, p) => a + p[0], 0) / this.doors.length;
    const dy = this.doors.reduce((a, p) => a + p[1], 0) / this.doors.length;
    const spots = this.freeSpots(0.3).map((s) => {
      const vx = dx - s.x;
      const vy = dy - s.y;
      return { ...s, a: Math.atan2(-vx, vy) };
    });
    return this.place(kind, size, spots, (s) => -this.doorDist(s.x, s.y), pad);
  }
  /** In the middle of the room, along its long side. */
  middle(kind: string, size: number, pad = 0.6, turns?: number[]) {
    const spots = this.freeSpots(0.3, turns);
    const [mx, my] = this.mid;
    return this.place(kind, size, spots, (s) => Math.hypot(s.x - mx, s.y - my), pad) ?? (pad > 0.3 ? this.place(kind, size, spots, (s) => Math.hypot(s.x - mx, s.y - my), 0.3) : null);
  }
  /** Pieces in a cluster along the walls, starting in a corner (barrels, crates, sacks). */
  cluster(kinds: [string, number][], count: number) {
    let last: Box | null = null;
    for (let i = 0; i < count; i++) {
      const [kind, size] = kinds[i % kinds.length];
      const spots = this.wallSpots(depthOf(kind, size));
      const prev = last;
      const b: Box | null = this.place(
        kind,
        size,
        spots,
        prev
          ? (s) => Math.hypot(s.x - prev.x, s.y - prev.y)
          : (s) => {
              const len = s.seg ? Math.hypot(s.seg.bx - s.seg.ax, s.seg.by - s.seg.ay) : 0;
              return Math.min(s.along ?? 0, 1 - (s.along ?? 0)) * len - Math.min(this.doorDist(s.x, s.y), 4);
            },
        0.05,
      );
      if (!b) break;
      last = b;
    }
  }
  /** Seats round a table: chairs or stools along its long sides (and at its ends), or a bench along each long side. */
  seats(t: Box, kind: 'chair' | 'stool' | 'bench', ends = false) {
    const c = Math.cos(t.a);
    const s = Math.sin(t.a);
    const at = (u: number, v: number): P => [t.x + u * c - v * s, t.y + u * s + v * c];
    if (kind === 'bench') {
      const len = t.hw * 2 - 0.2;
      for (const side of [-1, 1]) {
        const [x, y] = at(0, side * (t.hd + 0.12 + 0.2));
        this.tryAt('bench', len, x, y, t.a + (side > 0 ? Math.PI : 0));
      }
    } else {
      const size = kind === 'chair' ? 0.5 : 0.4;
      const n = Math.max(1, Math.floor((t.hw * 2 - 0.2) / 0.65));
      for (const side of [-1, 1])
        for (let i = 0; i < n; i++) {
          const u = -t.hw + (t.hw * 2 * (i + 0.5)) / n;
          const [x, y] = at(u, side * (t.hd + 0.1 + size / 2));
          this.tryAt(kind, size, x, y, t.a + (side > 0 ? Math.PI : 0));
        }
      if (ends)
        for (const side of [-1, 1]) {
          const [x, y] = at(side * (t.hw + 0.1 + size / 2), 0);
          this.tryAt(kind, size, x, y, t.a + (side > 0 ? Math.PI / 2 : -Math.PI / 2));
        }
    }
  }
  /** A table in the middle with seats round it, sized to the room. */
  table(seat: 'chair' | 'stool' | 'bench', ends = false) {
    const len = clamp(this.long * 0.4, 1.1, 2.4);
    const t = this.middle('table', len, 0.9) ?? this.middle('table', len * 0.75, 0.6);
    if (t) this.seats(t, seat, ends);
    return t;
  }
  /** Repeats a piece along the walls with room between, up to n of them. */
  along(kind: string, size: number, n: number, pad = 0.3) {
    for (let i = 0; i < n; i++) if (!this.against(kind, size, pad)) break;
  }
  /** Something at the foot of a piece placed against a wall (a chest at a bed's foot). */
  atFoot(of: Box, kind: string, size: number) {
    const d = depthOf(kind, size);
    const fx = -Math.sin(of.a);
    const fy = Math.cos(of.a);
    const off = of.hd + 0.1 + d / 2;
    this.tryAt(kind, size, of.x + fx * off, of.y + fy * off, of.a, 0.03);
  }

  furnish() {
    if (this.area < 1.5) return;
    const n = baseName(this.room.name);
    const big = this.area;
    const below = this.level.below;
    switch (n) {
      case 'bedchamber':
      case 'chamber':
      case 'upper chamber':
      case "lord's chamber":
      case "keeper's room":
      case "commander's quarters": {
        const bed = this.againstFar('bed', this.short >= 3.4 ? 1.4 : 1.0);
        if (bed) this.atFoot(bed, 'chest', 0.9);
        this.against('wardrobe', 1.1);
        if (big > 18 && !below) this.againstMiddle('hearth', 1.4);
        if (big > 13) this.table('chair');
        break;
      }
      case "officers' quarters":
        for (let i = 0; i < clamp(Math.round(big / 10), 2, 4); i++) {
          const b = this.againstFar('bed', 1.0, 0.4);
          if (!b) break;
          this.atFoot(b, 'chest', 0.8);
        }
        if (big > 14) this.table('stool');
        break;
      case 'barracks':
        for (let i = 0; i < clamp(Math.round(big / 4), 2, 16); i++) {
          const b = this.against('cot', 0.9, 0.35);
          if (!b) break;
          this.atFoot(b, 'chest', 0.7);
        }
        if (big > 20) this.table('bench');
        this.against('rack', 1.6);
        break;
      case 'hall':
      case 'great hall':
      case 'mess hall': {
        if (!below) this.againstMiddle('hearth', clamp(this.long * 0.18, 1.4, 2.6));
        const len = clamp(this.long - 3.4, 1.6, 8);
        const two = this.short >= 6.4;
        const off = two ? 1.45 : 0;
        // Side by side across the room's short side.
        const [ox, oy] = this.alongLong === 0 ? [0, 1] : [1, 0];
        for (const side of two ? [-1, 1] : [0]) {
          const x = this.mid[0] + ox * side * off;
          const y = this.mid[1] + oy * side * off;
          const t = this.tryAt('long table', len, x, y, this.alongLong, 0.3) ?? this.middle('long table', len * 0.7, 0.5);
          if (t) this.seats(t, 'bench');
        }
        if (n === 'great hall') {
          const seat = this.againstFar('high seat', 0.9, 0.4);
          if (seat) this.atFoot(seat, 'table', 1.6);
        }
        break;
      }
      case 'solar':
        if (!below) this.againstMiddle('hearth', 1.4);
        this.table('chair', true);
        this.against('chest', 1.0);
        this.against('shelf', 1.6);
        break;
      case 'kitchen':
        this.againstMiddle('hearth', clamp(this.long * 0.3, 1.6, 2.8));
        this.table('stool');
        this.cluster([['barrel', 0.7], ['barrel', 0.7], ['sack', 0.6]], 3);
        this.against('shelf', 1.6);
        break;
      case 'pantry':
      case 'larder':
      case 'buttery':
        this.along('shelf', 1.6, 2);
        this.cluster([['barrel', 0.7], ['sack', 0.6], ['barrel', 0.6]], clamp(Math.round(big / 4), 2, 6));
        break;
      case 'wine cellar':
        this.cluster([['barrel', 0.9]], clamp(Math.round(big / 2.5), 3, 14));
        break;
      case 'oil store':
        this.cluster([['barrel', 0.7], ['urn', 0.5]], clamp(Math.round(big / 3), 2, 8));
        break;
      case 'granary':
        this.cluster([['sack', 0.65]], clamp(Math.round(big / 1.6), 4, 24));
        break;
      case 'store':
      case 'storeroom':
      case 'storehouse':
      case 'cellar':
      case 'tower cellar':
        this.cluster([['crate', 0.8], ['barrel', 0.7], ['crate', 0.7], ['sack', 0.6]], clamp(Math.round(big / 3.5), 2, 14));
        break;
      case 'well room':
        this.middle('well', clamp(this.short * 0.35, 1.1, 1.6), 0.6);
        this.cluster([['barrel', 0.6]], 2);
        break;
      case 'guardroom':
      case 'watch room':
        this.table(n === 'guardroom' ? 'bench' : 'stool');
        this.against('rack', 1.4);
        if (n === 'watch room') this.against('brazier', 0.6, 0.4);
        break;
      case 'armoury':
        this.along('rack', 1.6, 4);
        this.along('chest', 1.0, 2);
        break;
      case 'smithy':
        this.againstMiddle('hearth', 1.6);
        this.middle('anvil', 0.6, 0.8);
        this.against('workbench', 2.0);
        this.cluster([['barrel', 0.6]], 1);
        break;
      case 'workshop':
        this.along('workbench', 2.0, 2);
        this.cluster([['barrel', 0.6], ['crate', 0.7]], 2);
        break;
      case 'scullery':
        this.against('basin', 1.0);
        this.cluster([['barrel', 0.6]], 2);
        break;
      case 'chapel':
      case 'sanctuary':
      case 'sanctum': {
        const size = clamp(this.short * 0.4, 1.1, 2.2);
        // A sanctuary's altar stands free toward its far end; a chapel's or shrine's against its far wall.
        const altar = (n === 'sanctuary' ? this.farFree('altar', size, 0.9) : null) ?? this.againstFar('altar', size, 0.4) ?? this.middle('altar', 1.1, 0.4);
        if (altar && n === 'sanctum') this.atFoot(altar, 'brazier', 0.5);
        break;
      }
      case 'nave':
        this.pews();
        break;
      case 'narthex':
        this.middle('font', 0.9, 0.8);
        break;
      case 'porch':
      case 'gallery':
        this.along('bench', clamp(this.long * 0.4, 1.2, 2.4), 2, 0.6);
        break;
      case 'vestry':
        this.against('wardrobe', 1.1);
        this.against('chest', 1.0);
        break;
      case 'crypt':
      case 'undercroft':
      case 'vault':
        this.along('sarcophagus', 1.0, clamp(Math.round(big / 7), 1, 8), 0.5);
        break;
      case 'burial chamber':
        this.middle('sarcophagus', clamp(this.short * 0.32, 0.9, 1.3), 0.4, [this.alongLong + Math.PI / 2]);
        break;
      case 'ossuary':
        this.along('niches', clamp(this.long * 0.45, 1.2, 2.4), 4, 0.2);
        break;
      case 'antechamber':
        this.cluster([['urn', 0.5]], 2);
        this.against('statue', 0.8, 0.4);
        break;
      case 'study': {
        const desk = this.againstFar('desk', 1.3);
        if (desk) {
          const fx = -Math.sin(desk.a);
          const fy = Math.cos(desk.a);
          this.tryAt('chair', 0.5, desk.x + fx * (desk.hd + 0.3), desk.y + fy * (desk.hd + 0.3), desk.a + Math.PI);
        }
        this.along('shelf', 1.6, 2);
        break;
      }
      case 'wardrobe':
        this.along('wardrobe', 1.1, 2);
        this.against('chest', 1.0);
        break;
      case 'garderobe':
        // Against the thickest wall (the outer one).
        this.place('privy', 0.7, this.wallSpots(depthOf('privy', 0.7)), (s) => -(s.seg?.t ?? 0) * 4, 0.1);
        break;
      case 'stables':
        this.along('trough', clamp(this.long * 0.3, 1.6, 3), 3, 0.4);
        this.cluster([['sack', 0.65]], 3);
        break;
      case 'courtyard':
        this.middle('well', 1.6, 1.5);
        break;
      case 'gate chamber':
        this.middle('windlass', clamp(this.long * 0.5, 1.6, 3), 0.3);
        break;
      case 'dungeon':
        this.against('cot', 0.8, 0.5);
        this.against('urn', 0.4, 0.5);
        break;
      case 'lantern':
        this.middle('lamp', clamp(this.short * 0.32, 0.9, 2), 0.2);
        break;
      case 'lookout':
      case 'tower top':
      case 'bastion top':
        this.middle('brazier', 0.7, 0.5);
        break;
      case 'bell chamber':
      case 'belfry':
        this.middle('bell', clamp(this.short * 0.4, 0.8, 1.6), 0.2);
        break;
      case 'upper room':
        this.table('bench');
        this.against('chest', 1.0);
        break;
      // A mine's pithead and its levels.
      case 'yard':
        this.cluster([['crate', 0.8], ['barrel', 0.6], ['crate', 0.7]], 5);
        this.along('trough', 2, 1, 0.5);
        break;
      case 'winding house':
        this.middle('windlass', clamp(this.long * 0.45, 1.6, 3.2), 0.5);
        this.cluster([['barrel', 0.6]], 2);
        break;
      case 'ore store':
        this.along('ore', clamp(this.short * 0.4, 1.2, 2.2), 3, 0.2);
        this.cluster([['sack', 0.65]], 2);
        break;
      case 'office':
        this.againstFar('desk', 1.3);
        this.along('shelf', 1.6, 1);
        this.against('chest', 0.9);
        break;
      case 'shaft station':
      case 'landing':
        this.cluster([['barrel', 0.6], ['crate', 0.8]], below ? 3 : 2);
        break;
      case 'pump room':
        this.middle('windlass', clamp(this.long * 0.4, 1.4, 2.4), 0.3);
        this.against('trough', 1.6, 0.3);
        break;
      case 'ore chamber':
        this.against('ore', clamp(this.short * 0.35, 1.2, 2), 0.3);
        this.against('ore', clamp(this.short * 0.28, 1, 1.6), 0.3);
        this.middle('cart', 0.9, 0.6, [this.alongLong + Math.PI / 2]);
        break;
      case 'stope':
        this.against('ore', clamp(this.short * 0.35, 0.9, 1.6), 0.3);
        break;
      // A port's quays and warehouses.
      case 'quay':
        for (let i = 0; i < clamp(Math.round(this.long / 22), 1, 5); i++) this.cluster([['crate', 0.9], ['barrel', 0.7], ['sack', 0.65], ['crate', 0.8]], 4);
        break;
      case 'warehouse':
        this.stacks();
        break;
      case 'loft':
      case 'upper floor':
        this.cluster([['sack', 0.65], ['crate', 0.8]], 4);
        break;
    }
  }

  /** Goods stacked in blocks across the floor, two deep, with aisles between (a warehouse). */
  stacks() {
    const along = this.w >= this.h;
    const kinds: [string, number][] = [
      ['crate', 0.9],
      ['crate', 0.9],
      ['sack', 0.65],
      ['barrel', 0.75],
    ];
    const cell = 1.0;
    const a0 = (along ? this.x0 : this.y0) + 1.2;
    const a1 = (along ? this.x1 : this.y1) - 1.2;
    const b0 = (along ? this.y0 : this.x0) + 1.2;
    const b1 = (along ? this.y1 : this.x1) - 1.2;
    let row = 0;
    for (let b = b0 + cell / 2; b < b1; b += cell, row++) {
      // Two rows of goods, then an aisle.
      if (row % 3 === 2) continue;
      const [kind, size] = kinds[Math.floor(this.rand() * kinds.length)];
      for (let a = a0 + cell / 2; a < a1; a += cell) {
        if (this.rand() < 0.12) continue;
        const [x, y] = along ? [a, b] : [b, a];
        this.tryAt(kind, size, x, y, along ? 0 : Math.PI / 2, 0.04);
      }
    }
  }

  /** Rows of benches facing the altar end (a temple's east end), with an aisle down the middle. */
  pews() {
    const toEast = this.w >= this.h;
    const span = toEast ? this.h : this.w;
    const aisle = 1.4;
    const len = clamp((span - aisle - 1.4) / 2, 0.9, 4);
    // Front faces east (or south, for a nave running north to south): a = −90° (or 0).
    const a = toEast ? -Math.PI / 2 : 0;
    const from = (toEast ? this.x0 : this.y0) + 1.8;
    const to = (toEast ? this.x1 : this.y1) - 2.2;
    const c = toEast ? this.mid[1] : this.mid[0];
    for (let p = from; p < to; p += 1.0)
      for (const side of [-1, 1]) {
        const q = c + side * (aisle / 2 + len / 2);
        this.tryAt('bench', len, toEast ? p : q, toEast ? q : p, a, 0.05);
      }
  }
}
