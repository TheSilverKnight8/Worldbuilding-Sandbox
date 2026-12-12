import { ATLAS, PAINTERLY } from '../map/render';
import { PAPER_TILE_PIXELS, paperTexture } from '../map/paper';
import { TEXT_STYLES, drawTexts, fontOf, measureContext } from '../map/text';
import { drawDecorations } from '../map/decorations';
import { seededRandom } from '../rng';
import { centroid, inside, segDist, type P } from '../city/geometry';
import type { BuildingPlan, PlanLevel, PlanRoom } from '../world/types';
import { depthOf, drawFurniture } from './furniture';

// Drawing a building plan (format 16), one level at a time, in the world's look (Caleb: following
// the look switch). The style is the old-school dungeon map (his pick): thick walls, hatching round
// them on the outside, drawn with a finer pen, and a square grid on the floors (a switch, 1.5 m
// squares). Atlas: ink on parchment. Painterly: in color, the walls in stone. Our own code: the
// style is looked at, never copied. What is drawn is worked out once for each level and kept.

/** Where the plan is on screen: meter (mx, my) is at (x + mx * scale, y + my * scale) CSS pixels. */
export interface PlanView {
  x: number;
  y: number;
  scale: number;
}

export interface PlanDrawOptions {
  look: 'atlas' | 'painterly';
  /** The square grid on the floors (Caleb: a switch, off at first). */
  grid: boolean;
}

/** The grid's squares, in meters (Caleb: 1.5 m, five feet). */
export const GRID_METERS = 1.5;
/** The spacing a plan's own text is sized by, in meters (as `CITY_TEXT_SPACING` on a city map). */
export const PLAN_TEXT_SPACING = 1.2;

const PLAN_ATLAS = {
  ink: ATLAS.ink,
  /** Multiplied over the paper outside the walls: above ground and below it (rock). */
  outside: '#e9e1cc',
  rock: '#d8cdb2',
  open: '#eee6d0',
  /** Water: a cool grey over the paper, with wave marks in the ink. */
  water: '#cfd3c6',
};
const PLAN_PAINTERLY = {
  ink: '#3b2f25',
  outside: '#b5b486',
  rock: '#8f8676',
  wall: '#a59c8b',
  wallInk: '#3a342c',
  floors: { stone: '#d6cfbd', wood: '#c9a273', earth: '#b8a07c' } as Record<RoomFloor, string>,
  open: '#c4b78f',
  glass: '#b9d3df',
  sill: '#c9c1af',
  leaf: '#8d5f36',
  rubble: '#b3aa98',
};

// ---------------------------------------------------------------- what is drawn, worked out once

interface Opening {
  x: number;
  y: number;
  angle: number;
  width: number;
  /** The wall's thickness there. */
  t: number;
  /** The side a room is on (+1 the left of the wall's direction, on screen the side its normal points; -1 the other), 0 neither. */
  side: number;
  /** The floor on the side a room is on, and on each side (+ the normal's side, - the other; null outside). */
  floor: Floor | null;
  plus: Floor | null;
  minus: Floor | null;
}
interface StairMark {
  x: number;
  y: number;
  angle: number;
  width: number;
  length: number;
  kind: 'straight' | 'spiral';
  up: boolean;
  down: boolean;
}
interface Prepared {
  /** What the level's floors are made of, when this was worked out. */
  ground: RoomFloor;
  rooms: Path2D;
  byFloor: Map<Floor, Path2D>;
  /** Wood floors' boards (painterly). */
  boards: Path2D;
  walls: { t: number; path: Path2D }[];
  hatch: Path2D;
  doors: (Opening & { kind: PlanLevel['doors'][number]['kind'] })[];
  windows: (Opening & { kind: PlanLevel['windows'][number]['kind'] })[];
  stairs: StairMark[];
  /** Room names: their middle, letter height (meters) and words. */
  names: { x: number; y: number; h: number; text: string }[];
  /** The level's walls and rooms reach no further than this (for the grid). */
  box: [number, number, number, number];
  /** Ruins: where the floors have fallen through, and the stones of the heaps of rubble. */
  fallen: Path2D | null;
  rubble: { stones: Path2D; mounds: Path2D } | null;
  /** Water (format 17): its areas, and their shores (their outlines, but not along the sheet's edge). */
  water: { fill: Path2D; shores: Path2D; waves: Path2D } | null;
}

const prepared = new WeakMap<PlanLevel, Prepared>();

const NAME_FONT = TEXT_STYLES.city;
const LABEL_FONT = TEXT_STYLES.river;

/** The hatching: how far it reaches from the walls, in meters, and the size of its strokes. */
const HATCH_REACH = 2.4;
const HATCH_STEP = 0.46;

function polyPath(into: Path2D, pts: readonly P[], close: boolean) {
  if (pts.length < 2) return;
  into.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) into.lineTo(pts[i][0], pts[i][1]);
  if (close) into.closePath();
}

/** A wall's line: a closed one joined all round (its last point, its first again, left out). */
function wallPath(into: Path2D, w: PlanLevel['walls'][number]) {
  const pts = w.closed && w.points.length > 3 && w.points[0][0] === w.points[w.points.length - 1][0] && w.points[0][1] === w.points[w.points.length - 1][1] ? w.points.slice(0, -1) : w.points;
  polyPath(into, pts, w.closed);
}

/**
 * A level's hatching, kept for its walls and rooms as they are: a change by hand to anything else
 * on the level (its furniture, say) does not work it out again (part 3).
 */
const hatches = new WeakMap<readonly PlanLevel['walls'][number][], WeakMap<readonly PlanRoom[], { key: string; path: Path2D }>>();
function hatchFor(plan: BuildingPlan, level: PlanLevel): Path2D {
  const seed = (plan.seed ^ hashOf(level.id)) >>> 0;
  const key = `${seed} ${plan.width} ${plan.height} ${level.below}`;
  let byRooms = hatches.get(level.walls);
  if (!byRooms) hatches.set(level.walls, (byRooms = new WeakMap()));
  const had = byRooms.get(level.rooms);
  if (had && had.key === key) return had.path;
  const path = hatchOf(plan, level, seed);
  byRooms.set(level.rooms, { key, path });
  return path;
}

/** The hatching round the outside of the walls, from a mask of the level drawn small. */
function hatchOf(plan: BuildingPlan, level: PlanLevel, seed: number): Path2D {
  const out = new Path2D();
  const W = plan.width;
  const H = plan.height;
  const c = Math.max(0.2, Math.max(W, H) / 900);
  const cols = Math.ceil(W / c);
  const rows = Math.ceil(H / c);
  if (typeof document === 'undefined' || cols < 2 || rows < 2) return out;
  const cv = document.createElement('canvas');
  cv.width = cols;
  cv.height = rows;
  const x = cv.getContext('2d', { willReadFrequently: true });
  if (!x) return out;
  x.setTransform(1 / c, 0, 0, 1 / c, 0, 0);
  x.fillStyle = '#000';
  x.strokeStyle = '#000';
  x.lineJoin = 'miter';
  x.lineCap = 'butt';
  for (const r of level.rooms) {
    const p = new Path2D();
    polyPath(p, r.points, true);
    x.fill(p);
  }
  for (const w of level.walls) {
    const p = new Path2D();
    wallPath(p, w);
    x.lineWidth = w.thickness;
    x.stroke(p);
  }
  const img = x.getImageData(0, 0, cols, rows).data;
  const n = cols * rows;
  const solid = new Uint8Array(n);
  let any = false;
  for (let i = 0; i < n; i++)
    if (img[i * 4 + 3] > 60) {
      solid[i] = 1;
      any = true;
    }
  if (!any) return out;
  // The distance from the walls and rooms, in cells (a two-pass chamfer).
  const INF = 1e9;
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = solid[i] ? 0 : INF;
  const D1 = 1;
  const D2 = Math.SQRT2;
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      let v = d[k];
      if (i > 0) v = Math.min(v, d[k - 1] + D1);
      if (j > 0) {
        v = Math.min(v, d[k - cols] + D1);
        if (i > 0) v = Math.min(v, d[k - cols - 1] + D2);
        if (i < cols - 1) v = Math.min(v, d[k - cols + 1] + D2);
      }
      d[k] = v;
    }
  for (let j = rows - 1; j >= 0; j--)
    for (let i = cols - 1; i >= 0; i--) {
      const k = j * cols + i;
      let v = d[k];
      if (i < cols - 1) v = Math.min(v, d[k + 1] + D1);
      if (j < rows - 1) {
        v = Math.min(v, d[k + cols] + D1);
        if (i < cols - 1) v = Math.min(v, d[k + cols + 1] + D2);
        if (i > 0) v = Math.min(v, d[k + cols - 1] + D2);
      }
      d[k] = v;
    }
  // Clusters of three strokes on a jittered grid, each turned its own way (fixed sizes in meters).
  const rand = seededRandom(seed);
  const reach = level.below ? HATCH_REACH * 1.3 : HATCH_REACH;
  for (let gy = 0; gy < H; gy += HATCH_STEP)
    for (let gx = 0; gx < W; gx += HATCH_STEP) {
      const px = gx + rand() * HATCH_STEP;
      const py = gy + rand() * HATCH_STEP;
      const a = rand() * Math.PI;
      const len = 0.5 + rand() * 0.3;
      const ragged = rand() * rand() * 1.2;
      const ci = Math.min(cols - 1, Math.floor(px / c));
      const cj = Math.min(rows - 1, Math.floor(py / c));
      const k = cj * cols + ci;
      // Outside the walls, and in walled spaces open to the sky (a courtyard seen from above), near the walls only.
      if (solid[k] || d[k] * c > reach - ragged) continue;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      for (const o of rand() < 0.35 ? [-0.18, -0.06, 0.06, 0.18] : [-0.13, 0, 0.13]) {
        const l = (len * (0.85 + rand() * 0.3)) / 2;
        const ox = px - uy * o;
        const oy = py + ux * o;
        out.moveTo(ox - ux * l, oy - uy * l);
        out.lineTo(ox + ux * l, oy + uy * l);
      }
    }
  return out;
}

/**
 * What a level's floors are made of (drawn in the painterly look), worked out each time, never
 * stored (Caleb): earth below ground, stone on the ground floor (the lowest level above ground),
 * wood on the floors above it.
 */
export function levelFloor(plan: BuildingPlan, level: PlanLevel): RoomFloor {
  if (level.below) return 'earth';
  // A monument's terraces are stone all the way up.
  if (plan.kind === 'monument') return 'stone';
  const ground = plan.levels.find((l) => !l.below);
  return !ground || ground.id === level.id ? 'stone' : 'wood';
}

function prepare(plan: BuildingPlan, level: PlanLevel): Prepared {
  const lf = levelFloor(plan, level);
  const had = prepared.get(level);
  // Worked out again when the level's floor has changed (levels added or deleted below it).
  if (had && had.ground === lf) return had;
  const rooms = new Path2D();
  const byFloor = new Map<Floor, Path2D>();
  const boards = new Path2D();
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const grow = (pts: readonly P[], m: number) => {
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x - m);
      y0 = Math.min(y0, y - m);
      x1 = Math.max(x1, x + m);
      y1 = Math.max(y1, y + m);
    }
  };
  for (const r of level.rooms) {
    if (r.points.length < 3) continue;
    polyPath(rooms, r.points, true);
    const f: Floor = r.open ? 'open' : lf;
    let p = byFloor.get(f);
    if (!p) byFloor.set(f, (p = new Path2D()));
    polyPath(p, r.points, true);
    grow(r.points, 0);
    // Boards along the room's longer side, 0.3 m apart.
    if (f === 'wood') {
      let bx0 = Infinity;
      let by0 = Infinity;
      let bx1 = -Infinity;
      let by1 = -Infinity;
      for (const [x, y] of r.points) {
        bx0 = Math.min(bx0, x);
        by0 = Math.min(by0, y);
        bx1 = Math.max(bx1, x);
        by1 = Math.max(by1, y);
      }
      const along = bx1 - bx0 >= by1 - by0;
      if (along) for (let y = by0 + 0.3; y < by1; y += 0.3) polyPath(boards, [[bx0, y], [bx1, y]], false);
      else for (let x = bx0 + 0.3; x < bx1; x += 0.3) polyPath(boards, [[x, by0], [x, by1]], false);
    }
  }
  const wallGroups = new Map<number, Path2D>();
  const segs: { ax: number; ay: number; bx: number; by: number; t: number }[] = [];
  for (const w of level.walls) {
    const t = Math.round(w.thickness * 20) / 20;
    let p = wallGroups.get(t);
    if (!p) wallGroups.set(t, (p = new Path2D()));
    wallPath(p, w);
    grow(w.points, w.thickness / 2);
    for (let i = 1; i < w.points.length; i++) segs.push({ ax: w.points[i - 1][0], ay: w.points[i - 1][1], bx: w.points[i][0], by: w.points[i][1], t: w.thickness });
  }
  const walls = [...wallGroups].map(([t, path]) => ({ t, path })).sort((a, b) => b.t - a.t);
  /** The room a point is in, if any (the last drawn, as it is drawn over the others). */
  const roomAt = (x: number, y: number) => {
    for (let i = level.rooms.length - 1; i >= 0; i--) if (inside(level.rooms[i].points, x, y)) return level.rooms[i];
    return null;
  };
  const opening = (o: { x: number; y: number; angle: number; width: number }): Opening => {
    let t = 0.5;
    let best = Infinity;
    for (const s of segs) {
      const dd = segDist(o.x, o.y, s.ax, s.ay, s.bx, s.by);
      if (dd < best || (Math.abs(dd - best) < 1e-6 && s.t > t)) {
        best = dd;
        t = s.t;
      }
    }
    const a = (o.angle * Math.PI) / 180;
    const nx = -Math.sin(a);
    const ny = Math.cos(a);
    const off = t / 2 + 0.25;
    const plus = roomAt(o.x + nx * off, o.y + ny * off);
    const minus = roomAt(o.x - nx * off, o.y - ny * off);
    const side = plus && !minus ? 1 : minus && !plus ? -1 : plus ? 1 : 0;
    const r = side > 0 ? plus : side < 0 ? minus : null;
    const fl = (x: PlanRoom | null): Floor | null => (x ? (x.open ? 'open' : lf) : null);
    return { x: o.x, y: o.y, angle: o.angle, width: o.width, t, side, floor: fl(r), plus: fl(plus), minus: fl(minus) };
  };
  // Stairs: up, down, or both where two come to the same spot (a spiral through several levels).
  const stairs: StairMark[] = [];
  for (const s of level.stairs) {
    const up = !!s.to && levelIndex(plan, s.to) > levelIndex(plan, level.id);
    const same = stairs.find((m) => m.kind === s.kind && Math.hypot(m.x - s.x, m.y - s.y) < 0.05 && (s.kind === 'spiral' || m.angle === s.angle));
    if (same) {
      if (up) same.up = true;
      else same.down = true;
      continue;
    }
    stairs.push({ x: s.x, y: s.y, angle: s.angle, width: s.width, length: s.length, kind: s.kind, up, down: !up });
  }
  // Room names: as large as fits the room, clear of its walls and of the stairs and their words.
  const m = measureContext();
  m.font = fontOf(NAME_FONT, 100);
  const names: Prepared['names'] = [];
  const stairBoxes = stairs.flatMap((st) => {
    // A spiral's circle; a straight stair's box as it is turned.
    const q = (st.angle * Math.PI) / 180;
    const ex = st.kind === 'spiral' ? st.width / 2 : Math.abs((st.length / 2) * Math.cos(q)) + Math.abs((st.width / 2) * Math.sin(q));
    const ey = st.kind === 'spiral' ? st.width / 2 : Math.abs((st.length / 2) * Math.sin(q)) + Math.abs((st.width / 2) * Math.cos(q));
    const h = stairWordsHeight(st);
    const [lx, ly] = stairLabelAt(st, h);
    const half = (stairWords(st).length * h * 0.45) / 2;
    return [
      [st.x - ex, st.y - ey, st.x + ex, st.y + ey],
      [lx - half, ly - h * 0.6, lx + half, ly + h * 0.6],
    ] as [number, number, number, number][];
  });
  // The furniture's boxes: a name keeps off them where it can.
  const furnitureBoxes = level.furniture.map((f) => {
    const q = (f.angle * Math.PI) / 180;
    const hw = f.size / 2;
    const hd = depthOf(f.kind, f.size) / 2;
    const ex = Math.abs(hw * Math.cos(q)) + Math.abs(hd * Math.sin(q));
    const ey = Math.abs(hw * Math.sin(q)) + Math.abs(hd * Math.cos(q));
    return [f.x - ex, f.y - ey, f.x + ex, f.y + ey] as [number, number, number, number];
  });
  /** Whether a name's box (middle x, y; half its width and height) is clear of the walls and stairs (and the furniture). */
  const clear = (x: number, y: number, hw: number, hh: number, furniture: boolean) => {
    for (const sg of segs) if (boxSegDist(x - hw, y - hh, x + hw, y + hh, sg.ax, sg.ay, sg.bx, sg.by) < sg.t / 2 + 0.08) return false;
    for (const [bx0, by0, bx1, by1] of stairBoxes) if (x + hw > bx0 && x - hw < bx1 && y + hh > by0 && y - hh < by1) return false;
    if (furniture) for (const [bx0, by0, bx1, by1] of furnitureBoxes) if (x + hw > bx0 && x - hw < bx1 && y + hh > by0 && y - hh < by1) return false;
    return true;
  };
  for (const r of level.rooms) {
    if (!r.name || r.points.length < 3) continue;
    let ry0 = Infinity;
    let ry1 = -Infinity;
    let rx0 = Infinity;
    let rx1 = -Infinity;
    for (const [x, y] of r.points) {
      ry0 = Math.min(ry0, y);
      ry1 = Math.max(ry1, y);
      rx0 = Math.min(rx0, x);
      rx1 = Math.max(rx1, x);
    }
    const per = m.measureText(r.name).width / 100;
    const [cx, cy] = centroid(r.points);
    let placed: Prepared['names'][number] | null = null;
    // Clear of the furniture first, at no less than half the largest size; then over it if it must.
    // On a large sheet (a battlefield's camps), larger, so they can still be read with the whole sheet in view.
    const top = Math.min(Math.max(1.3, Math.max(plan.width, plan.height) * 0.012), (ry1 - ry0) * 0.16);
    // Over its middle and above or below it; failing that, to either side (a room changed by hand
    // may have a stair across its middle).
    const across = (rx1 - rx0) * 0.25;
    for (const furniture of [true, false])
      for (let h = top; h >= (furniture ? Math.max(0.22, top * 0.5) : 0.22) && !placed; h *= 0.88)
        for (const dx of [0, -across, across]) {
          for (const dy of [0, 1.3, -1.3, 2.6, -2.6, 3.9, -3.9]) {
            const x = cx + dx;
            const y = cy + dy * h;
            const hw = (per * h) / 2 + h * 0.15;
            if (!inside(r.points, x, y) || (dx && (!inside(r.points, x - hw, y) || !inside(r.points, x + hw, y)))) continue;
            if (clear(x, y, hw, h * 0.62, furniture)) {
              placed = { x, y, h, text: r.name };
              break;
            }
          }
          if (placed) break;
        }
    if (placed) names.push(placed);
  }
  const p: Prepared = {
    ground: lf,
    rooms,
    byFloor,
    boards,
    walls,
    hatch: hatchFor(plan, level),
    doors: level.doors.map((d) => ({ ...opening(d), kind: d.kind })),
    windows: level.windows.map((d) => ({ ...opening(d), kind: d.kind })),
    stairs,
    names,
    box: Number.isFinite(x0) ? [x0, y0, x1, y1] : [0, 0, plan.width, plan.height],
    fallen: fallenOf(level),
    rubble: rubbleOf(level),
    water: waterOf(plan, level),
  };
  prepared.set(level, p);
  return p;
}

/** A level's water: its areas, and their shores (their outlines where they are not on or past the sheet's edge, where the water runs on). */
function waterOf(plan: BuildingPlan, level: PlanLevel): { fill: Path2D; shores: Path2D; waves: Path2D } | null {
  if (!level.water?.length) return null;
  const fill = new Path2D();
  const shores = new Path2D();
  const waves = new Path2D();
  const e = 0.05;
  const off = ([x, y]: P) => ({ l: x <= e, t: y <= e, r: x >= plan.width - e, b: y >= plan.height - e });
  for (const w of level.water) {
    const pts = w.points;
    if (pts.length < 3) continue;
    const area = new Path2D();
    polyPath(area, pts, true);
    fill.addPath(area);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const p = off(a);
      const q = off(b);
      // Along the edge of the sheet (or past it): no shore.
      if ((p.l && q.l) || (p.t && q.t) || (p.r && q.r) || (p.b && q.b)) continue;
      shores.moveTo(a[0], a[1]);
      shores.lineTo(b[0], b[1]);
    }
    // Wave marks (atlas) on a jittered grid, seeded by the water's own ID so they stay put.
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
    const rand = seededRandom(hashOf(w.id));
    const step = 2.6;
    for (let gy = Math.max(0, y0); gy < Math.min(plan.height, y1); gy += step)
      for (let gx = Math.max(0, x0); gx < Math.min(plan.width, x1); gx += step * 1.4) {
        const cx = gx + rand() * step * 1.4;
        const cy = gy + rand() * step;
        const len = 0.7 + rand() * 0.5;
        if (rand() < 0.35 || !inside(pts, cx - len / 2, cy) || !inside(pts, cx + len / 2, cy)) continue;
        // A small wave: two crests.
        const wave = new Path2D();
        wave.moveTo(cx - len / 2, cy);
        wave.quadraticCurveTo(cx - len / 4, cy - 0.16, cx, cy);
        wave.quadraticCurveTo(cx + len / 4, cy - 0.16, cx + len / 2, cy);
        waves.addPath(wave);
      }
  }
  return { fill, shores, waves };
}

/** Where a ruin's floors have fallen through: one outline for each hole. */
function fallenOf(level: PlanLevel): Path2D | null {
  let out: Path2D | null = null;
  for (const r of level.rooms)
    for (const h of r.fallen) {
      if (h.length < 3) continue;
      out ??= new Path2D();
      polyPath(out, h, true);
    }
  return out;
}

/** A ruin's heaps of fallen stone, as the stones in them: each heap's own, seeded by where it lies, so it is the same each time. */
function rubbleOf(level: PlanLevel): { stones: Path2D; mounds: Path2D } | null {
  if (!level.rubble.length) return null;
  const out = new Path2D();
  const mounds = new Path2D();
  for (const h of level.rubble) {
    const rand = seededRandom((Math.round(h.x * 100) * 73856093) ^ (Math.round(h.y * 100) * 19349663) ^ 0x51ed27);
    // The heap under its stones: a ragged mound.
    const mound = new Path2D();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const k = h.r * (0.8 + rand() * 0.25);
      if (i === 0) mound.moveTo(h.x + Math.cos(a) * k, h.y + Math.sin(a) * k);
      else mound.lineTo(h.x + Math.cos(a) * k, h.y + Math.sin(a) * k);
    }
    mound.closePath();
    mounds.addPath(mound);
    const n = Math.round(Math.max(7, Math.min(70, h.r * h.r * 20)));
    for (let k = 0; k < n; k++) {
      // Thicker toward the middle, the larger stones there.
      const d = Math.sqrt(rand()) * h.r * 0.92;
      const q = rand() * Math.PI * 2;
      const cx = h.x + Math.cos(q) * d;
      const cy = h.y + Math.sin(q) * d;
      const size = Math.max(0.08, Math.min(0.5, h.r * (0.12 + rand() * 0.13) * (1.3 - (0.7 * d) / h.r)));
      const m = 5 + Math.floor(rand() * 2);
      const turn = rand() * Math.PI;
      const stone = new Path2D();
      for (let i = 0; i < m; i++) {
        const a = turn + (i / m) * Math.PI * 2;
        const k2 = size * (0.65 + rand() * 0.45);
        const x = cx + Math.cos(a) * k2;
        const y = cy + Math.sin(a) * k2 * 0.8;
        if (i === 0) stone.moveTo(x, y);
        else stone.lineTo(x, y);
      }
      stone.closePath();
      out.addPath(stone);
    }
  }
  return { stones: out, mounds };
}

/** The distance from a box to a segment (0 where they meet). */
function boxSegDist(x0: number, y0: number, x1: number, y1: number, ax: number, ay: number, bx: number, by: number) {
  const inBox = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  if (inBox(ax, ay) || inBox(bx, by)) return 0;
  const corners: P[] = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  for (let i = 0; i < 4; i++) {
    const c = corners[i];
    const d = corners[(i + 1) % 4];
    const den = (bx - ax) * (d[1] - c[1]) - (by - ay) * (d[0] - c[0]);
    if (Math.abs(den) < 1e-12) continue;
    const t = ((c[0] - ax) * (d[1] - c[1]) - (c[1] - ay) * (d[0] - c[0])) / den;
    const u = ((c[0] - ax) * (by - ay) - (c[1] - ay) * (bx - ax)) / den;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  let m = Infinity;
  for (const [cx, cy] of corners) m = Math.min(m, segDist(cx, cy, ax, ay, bx, by));
  const toBox = (x: number, y: number) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1));
  return Math.min(m, toBox(ax, ay), toBox(bx, by));
}

const levelIndex = (plan: BuildingPlan, id: string) => plan.levels.findIndex((l) => l.id === id);
function hashOf(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------------------------------------------------------------- paper

const tinted = new Map<string, HTMLCanvasElement>();
function tintedPaper(tone: string) {
  let c = tinted.get(tone);
  if (!c) {
    const paper = paperTexture();
    c = document.createElement('canvas');
    c.width = paper.width;
    c.height = paper.height;
    const x = c.getContext('2d')!;
    x.drawImage(paper, 0, 0);
    x.globalCompositeOperation = 'multiply';
    x.fillStyle = tone;
    x.fillRect(0, 0, c.width, c.height);
    tinted.set(tone, c);
  }
  return c;
}
function pattern(ctx: CanvasRenderingContext2D, tone: string | null, tileMeters: number) {
  const p = ctx.createPattern(tone ? tintedPaper(tone) : paperTexture(), 'repeat');
  p?.setTransform(new DOMMatrix().scaleSelf(tileMeters / PAPER_TILE_PIXELS));
  return p;
}

// ---------------------------------------------------------------- drawing

/** Draws one level of a building plan on ctx (its canvas `width` by `height` device pixels). */
export function drawPlan(ctx: CanvasRenderingContext2D, plan: BuildingPlan, levelId: string, view: PlanView, dpr: number, opts: PlanDrawOptions) {
  const level = plan.levels.find((l) => l.id === levelId) ?? plan.levels[0];
  const { width: CW, height: CH } = ctx.canvas;
  const s = view.scale * dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, CW, CH);
  if (!level) return;
  const pr = prepare(plan, level);
  ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
  const lw = (m: number, px: number) => Math.max(m, px / s);
  const atlas = opts.look === 'atlas';
  const W = plan.width;
  const H = plan.height;
  const tile = Math.max(24, Math.max(W, H) / 2);
  const ink = atlas ? PLAN_ATLAS.ink : PLAN_PAINTERLY.ink;
  const paper = pattern(ctx, null, tile) ?? '#f2e8cf';

  ctx.save();
  const sheet = new Path2D();
  sheet.rect(0, 0, W, H);
  ctx.clip(sheet);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Outside the walls: ground, or rock below it.
  if (atlas) {
    ctx.fillStyle = pattern(ctx, level.below ? PLAN_ATLAS.rock : PLAN_ATLAS.outside, tile) ?? PLAN_ATLAS.outside;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = level.below ? PLAN_PAINTERLY.rock : PLAN_PAINTERLY.outside;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = PAINTERLY.paper;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // The hatching, with a finer pen than the walls.
  ctx.strokeStyle = atlas ? ink : PLAN_PAINTERLY.wallInk;
  ctx.globalAlpha = atlas ? 0.78 : 0.5;
  ctx.lineWidth = lw(0.06, 0.55);
  ctx.lineCap = 'butt';
  ctx.stroke(pr.hatch);
  ctx.globalAlpha = 1;
  ctx.lineCap = 'round';

  // Water (format 17): over the ground and its hatching, under the floors (a bridge's deck, a port's quays).
  if (pr.water) {
    ctx.save();
    ctx.clip(pr.water.fill);
    const waterFill = atlas ? (pattern(ctx, PLAN_ATLAS.water, tile) ?? PLAN_ATLAS.water) : PAINTERLY.sea;
    ctx.fillStyle = waterFill;
    ctx.fillRect(0, 0, W, H);
    if (atlas) {
      // Wave marks, then ripples along the shore, fainter outward: the outermost first, as each
      // band's water drawn over its middle would take off the lines nearer the shore drawn before it.
      ctx.strokeStyle = ink;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = lw(0.035, 0.6);
      ctx.stroke(pr.water.waves);
      for (const [d, a] of [
        [2.4, 0.22],
        [1.4, 0.4],
        [0.6, 0.6],
      ] as const) {
        ctx.globalAlpha = a;
        ctx.strokeStyle = ink;
        ctx.lineWidth = d * 2 + lw(0.035, 0.7);
        ctx.stroke(pr.water.shores);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = waterFill;
        ctx.lineWidth = d * 2 - lw(0.035, 0.7);
        ctx.stroke(pr.water.shores);
      }
    } else {
      // Lighter shallows along the shore, in bands that fade outward (no blur: its cost grows with the zoom).
      ctx.strokeStyle = PAINTERLY.shallows;
      for (const [w, a] of [
        [4.2, 0.35],
        [2.8, 0.45],
        [1.5, 0.6],
      ] as const) {
        ctx.globalAlpha = a;
        ctx.lineWidth = w;
        ctx.stroke(pr.water.shores);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    ctx.strokeStyle = atlas ? ink : PAINTERLY.coast;
    ctx.lineWidth = lw(0.07, 1.1);
    ctx.stroke(pr.water.shores);
  }

  // The edge of the floors, in ink: under the walls where there are walls, and alone round rooms with none (a mine's tunnels).
  ctx.strokeStyle = atlas ? ink : PLAN_PAINTERLY.wallInk;
  ctx.lineWidth = lw(0.16, 1.6);
  ctx.stroke(pr.rooms);

  // Floors.
  for (const [f, path] of pr.byFloor) {
    if (atlas) ctx.fillStyle = f === 'open' ? (pattern(ctx, PLAN_ATLAS.open, tile) ?? PLAN_ATLAS.open) : paper;
    else ctx.fillStyle = f === 'open' ? PLAN_PAINTERLY.open : PLAN_PAINTERLY.floors[f];
    ctx.fill(path);
  }
  if (!atlas) {
    ctx.save();
    ctx.globalAlpha = PAINTERLY.paper * 0.8;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = paper;
    ctx.fill(pr.rooms);
    ctx.restore();
    if (s > 6) {
      ctx.strokeStyle = 'rgba(80, 50, 24, 0.22)';
      ctx.lineWidth = lw(0.02, 0.5);
      ctx.stroke(pr.boards);
    }
  }

  // The grid (Caleb: 1.5 m squares, a switch), on the floors only.
  if (opts.grid && GRID_METERS * s >= 4) {
    ctx.save();
    ctx.clip(pr.rooms);
    const g = new Path2D();
    const [bx0, by0, bx1, by1] = pr.box;
    for (let x = Math.floor(bx0 / GRID_METERS) * GRID_METERS; x <= bx1; x += GRID_METERS) polyPath(g, [[x, by0], [x, by1]], false);
    for (let y = Math.floor(by0 / GRID_METERS) * GRID_METERS; y <= by1; y += GRID_METERS) polyPath(g, [[bx0, y], [bx1, y]], false);
    ctx.strokeStyle = ink;
    ctx.globalAlpha = atlas ? 0.3 : 0.24;
    ctx.lineWidth = lw(0.025, 0.6);
    ctx.lineCap = 'butt';
    ctx.stroke(g);
    ctx.restore();
  }

  // Ruins: where the floors have fallen through, a drop into the dark below, its edge ragged.
  if (pr.fallen) {
    ctx.fillStyle = atlas ? 'rgba(46, 36, 26, 0.78)' : 'rgba(40, 30, 22, 0.82)';
    ctx.fill(pr.fallen);
    ctx.strokeStyle = atlas ? ink : PLAN_PAINTERLY.wallInk;
    ctx.lineWidth = lw(0.06, 1);
    ctx.stroke(pr.fallen);
  }

  // Furniture and fittings, on the floors.
  drawFurniture(ctx, level.furniture, { atlas, ink, paper, lw, s });

  // Stairs.
  for (const st of pr.stairs) drawStair(ctx, st, atlas, ink, paper, lw);

  // Walls: solid ink (atlas), or stone outlined in ink (painterly); a wall's ends are cut square.
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 3;
  if (atlas) {
    ctx.strokeStyle = ink;
    for (const w of pr.walls) {
      ctx.lineWidth = w.t;
      ctx.stroke(w.path);
    }
  } else {
    const edge = lw(0.08, 1.2);
    ctx.strokeStyle = PLAN_PAINTERLY.wallInk;
    for (const w of pr.walls) {
      ctx.lineWidth = w.t + edge * 2;
      ctx.stroke(w.path);
    }
    ctx.strokeStyle = PLAN_PAINTERLY.wall;
    for (const w of pr.walls) {
      ctx.lineWidth = Math.max(w.t * 0.3, w.t);
      ctx.stroke(w.path);
    }
  }
  ctx.lineJoin = 'round';

  // Ruins: heaps of fallen stone, over the broken ends of the walls.
  if (pr.rubble) {
    ctx.fillStyle = atlas ? 'rgba(90, 70, 45, 0.16)' : 'rgba(70, 60, 48, 0.22)';
    ctx.fill(pr.rubble.mounds);
    ctx.fillStyle = atlas ? paper : PLAN_PAINTERLY.rubble;
    ctx.fill(pr.rubble.stones);
    ctx.strokeStyle = atlas ? ink : PLAN_PAINTERLY.wallInk;
    ctx.lineWidth = lw(0.025, 0.5);
    ctx.stroke(pr.rubble.stones);
  }

  // Doors and windows, cut into the walls.
  const outsideFill = atlas ? (pattern(ctx, level.below ? PLAN_ATLAS.rock : PLAN_ATLAS.outside, tile) ?? PLAN_ATLAS.outside) : level.below ? PLAN_PAINTERLY.rock : PLAN_PAINTERLY.outside;
  const fillOf = (f: Floor | null) => (atlas ? (f === 'open' ? (pattern(ctx, PLAN_ATLAS.open, tile) ?? paper) : f ? paper : outsideFill) : f === 'open' ? PLAN_PAINTERLY.open : f ? PLAN_PAINTERLY.floors[f] : outsideFill);
  const fills = (o: Opening): Fills => ({ gap: fillOf(o.floor), plus: fillOf(o.plus), minus: fillOf(o.minus) });
  // The cut reaches past the wall's faces by its ink edge (painterly).
  const pad = atlas ? 0.02 : lw(0.08, 1.2) + 0.01;
  for (const o of pr.windows) drawWindow(ctx, o, atlas, ink, fills(o), lw, pad);
  for (const o of pr.doors) drawDoor(ctx, o, atlas, ink, fills(o), lw, s, pad);

  // Room names and the stairs' ways.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const halo = atlas ? 'rgba(244, 236, 214, 0.85)' : 'rgba(248, 240, 220, 0.75)';
  for (const n of pr.names) {
    if (n.h * s < 6) continue;
    ctx.font = fontOf(NAME_FONT, n.h);
    ctx.strokeStyle = halo;
    ctx.lineWidth = n.h * 0.28;
    ctx.strokeText(n.text, n.x, n.y);
    ctx.fillStyle = ink;
    ctx.fillText(n.text, n.x, n.y);
  }
  for (const st of pr.stairs) {
    const h = stairWordsHeight(st);
    if (h * s < 6) continue;
    const words = stairWords(st);
    ctx.font = fontOf(LABEL_FONT, h);
    const [lx, ly] = stairLabelAt(st, h);
    ctx.strokeStyle = halo;
    ctx.lineWidth = h * 0.3;
    ctx.strokeText(words, lx, ly);
    ctx.fillStyle = ink;
    ctx.fillText(words, lx, ly);
  }

  // The plan's own text and decorations (by hand, part 3).
  if (level.decorations.length) drawDecorations(ctx, level.decorations, 0.001, opts.look, s);
  if (level.texts.length) drawTexts(ctx, level.texts, PLAN_TEXT_SPACING, atlas ? { ink: '#2a241c', edge: 'rgba(240, 228, 200, 0.6)' } : { ink: '#2e2618', edge: 'rgba(250, 240, 215, 0.7)' }, s);
  ctx.restore();

  // Frame: 2 pixels on screen.
  ctx.strokeStyle = atlas ? ATLAS.ink : PAINTERLY.frameColor;
  ctx.lineWidth = (2 * dpr) / s;
  ctx.strokeRect(0, 0, W, H);
}

const stairWords = (st: StairMark) => (st.up && st.down ? 'up & down' : st.up ? 'up' : 'down');
const stairWordsHeight = (st: StairMark) => Math.min(0.6, Math.max(0.3, st.width * 0.32));

/** Where a stair's way is written: beside a straight stair, past its top; under a spiral's middle. */
function stairLabelAt(st: StairMark, h: number): P {
  if (st.kind === 'spiral') return [st.x, st.y + st.width / 2 + h * 0.75];
  const a = (st.angle * Math.PI) / 180;
  // Across the stair from its middle, beside it.
  const nx = -Math.sin(a);
  const ny = Math.cos(a);
  const off = st.width / 2 + h * 0.8;
  return [st.x + nx * off, st.y + ny * off];
}

type Lw = (m: number, px: number) => number;

function drawStair(ctx: CanvasRenderingContext2D, st: StairMark, atlas: boolean, ink: string, paper: CanvasPattern | string, lw: Lw) {
  ctx.save();
  ctx.translate(st.x, st.y);
  ctx.strokeStyle = ink;
  ctx.lineCap = 'butt';
  if (st.kind === 'spiral') {
    const r = st.width / 2;
    ctx.fillStyle = atlas ? paper : '#d9ceb3';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = lw(0.05, 0.8);
    ctx.stroke();
    // Steps round a newel post, turning the way up (clockwise, seen from above).
    const post = r * 0.2;
    ctx.beginPath();
    const n = 12;
    for (let k = 0; k < n; k++) {
      const q = ((st.angle * Math.PI) / 180) + (k / n) * Math.PI * 2;
      ctx.moveTo(Math.cos(q) * post, Math.sin(q) * post);
      ctx.lineTo(Math.cos(q + 0.25) * r, Math.sin(q + 0.25) * r);
    }
    ctx.lineWidth = lw(0.03, 0.55);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, post, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
  } else {
    ctx.rotate((st.angle * Math.PI) / 180);
    const L = st.length;
    const Wd = st.width;
    ctx.fillStyle = atlas ? paper : '#d9ceb3';
    ctx.fillRect(-L / 2, -Wd / 2, L, Wd);
    ctx.lineWidth = lw(0.05, 0.8);
    ctx.strokeRect(-L / 2, -Wd / 2, L, Wd);
    ctx.beginPath();
    const steps = Math.max(3, Math.round(L / 0.28));
    for (let k = 1; k < steps; k++) {
      const x = -L / 2 + (L * k) / steps;
      ctx.moveTo(x, -Wd / 2);
      ctx.lineTo(x, Wd / 2);
    }
    ctx.lineWidth = lw(0.03, 0.55);
    ctx.stroke();
    // An arrow the way the stair leads from this level: up toward its top, down toward its foot.
    const dir = st.up && !st.down ? 1 : -1;
    const from = (-dir * L) / 2 + dir * 0.15;
    const to = (dir * L) / 2 - dir * Math.min(0.35, L * 0.12);
    const head = Math.min(Wd * 0.25, 0.35);
    ctx.beginPath();
    ctx.moveTo(from, 0);
    ctx.lineTo(to, 0);
    ctx.lineWidth = lw(0.05, 0.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(to + dir * head, 0);
    ctx.lineTo(to - dir * head * 0.2, -head * 0.7);
    ctx.lineTo(to - dir * head * 0.2, head * 0.7);
    ctx.closePath();
    ctx.fillStyle = ink;
    ctx.fill();
  }
  ctx.restore();
}

/** Cuts an opening through a wall: its gap filled with the floor, its faces' ink taken off (each side's own ground), and ink along its sides (the jambs). */
function cut(ctx: CanvasRenderingContext2D, w: number, t: number, fill: Fills, ink: string, lw: Lw, pad: number) {
  ctx.fillStyle = fill.gap;
  ctx.fillRect(-w / 2, -t / 2, w, t);
  ctx.fillStyle = fill.plus;
  ctx.fillRect(-w / 2, t / 2 - 0.001, w, pad);
  ctx.fillStyle = fill.minus;
  ctx.fillRect(-w / 2, -t / 2 - pad + 0.001, w, pad);
  ctx.strokeStyle = ink;
  ctx.lineWidth = lw(0.06, 1);
  ctx.beginPath();
  ctx.moveTo(-w / 2, -t / 2);
  ctx.lineTo(-w / 2, t / 2);
  ctx.moveTo(w / 2, -t / 2);
  ctx.lineTo(w / 2, t / 2);
  ctx.stroke();
}

function drawDoor(ctx: CanvasRenderingContext2D, o: PlanDrawOpening, atlas: boolean, ink: string, fill: Fills, lw: Lw, s: number, pad: number) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate((o.angle * Math.PI) / 180);
  ctx.lineCap = 'butt';
  const w = o.width;
  const t = o.t;
  if (o.kind === 'secret') {
    // The wall is left whole, with an S across it.
    const h = Math.max(0.6, Math.min(1.4, t * 1.8));
    if (h * s >= 5) {
      ctx.rotate(-(o.angle * Math.PI) / 180);
      ctx.font = fontOf(TEXT_STYLES.range, h);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = atlas ? 'rgba(244, 236, 214, 0.95)' : '#efe4c6';
      ctx.lineWidth = h * 0.3;
      ctx.strokeText('S', 0, 0);
      ctx.fillStyle = ink;
      ctx.fillText('S', 0, 0);
    }
    ctx.restore();
    return;
  }
  cut(ctx, w, t, fill, ink, lw, pad);
  const leafInk = lw(0.05, 0.9);
  if (o.kind === 'door' || o.kind === 'double') {
    // The door: a leaf across the opening.
    const d = Math.min(t * 0.5, 0.32);
    ctx.fillStyle = atlas ? fill.gap : PLAN_PAINTERLY.leaf;
    ctx.fillRect(-w / 2, -d / 2, w, d);
    ctx.strokeStyle = ink;
    ctx.lineWidth = leafInk;
    ctx.strokeRect(-w / 2, -d / 2, w, d);
    if (o.kind === 'double') {
      ctx.beginPath();
      ctx.moveTo(0, -d / 2);
      ctx.lineTo(0, d / 2);
      ctx.stroke();
    }
  } else if (o.kind === 'portcullis') {
    // A grille across the opening.
    ctx.strokeStyle = ink;
    ctx.lineWidth = leafInk;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(w / 2, 0);
    const n = Math.max(3, Math.round(w / 0.3));
    for (let k = 1; k < n; k++) {
      const x = -w / 2 + (w * k) / n;
      ctx.moveTo(x, -0.12);
      ctx.lineTo(x, 0.12);
    }
    ctx.stroke();
  } else if (o.kind === 'arch') {
    // An open archway: its piers marked on the wall's faces.
    ctx.strokeStyle = ink;
    ctx.lineWidth = lw(0.09, 1.2);
    ctx.beginPath();
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        ctx.moveTo((sx * w) / 2, (sy * t) / 2);
        ctx.lineTo((sx * w) / 2 + sx * Math.min(0.25, t * 0.4), (sy * t) / 2);
      }
    ctx.stroke();
  }
  ctx.restore();
}
type PlanDrawOpening = Opening & { kind: string };
type RoomFloor = 'stone' | 'wood' | 'earth';
type Floor = RoomFloor | 'open';
/** What an opening's gap is filled with, and the ground on each side of it. */
interface Fills {
  gap: CanvasPattern | string;
  plus: CanvasPattern | string;
  minus: CanvasPattern | string;
}

function drawWindow(ctx: CanvasRenderingContext2D, o: PlanDrawOpening, atlas: boolean, ink: string, fill: Fills, lw: Lw, pad: number) {
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate((o.angle * Math.PI) / 180);
  ctx.lineCap = 'butt';
  const w = o.width;
  const t = o.t;
  if (o.kind === 'slit') {
    // An arrow slit: narrow on the outer face, splayed wide on the inner.
    const inner = o.side || 1;
    const narrow = Math.min(0.12, w * 0.25);
    ctx.fillStyle = fill.gap;
    ctx.beginPath();
    ctx.moveTo(-narrow / 2, (-inner * t) / 2);
    ctx.lineTo(narrow / 2, (-inner * t) / 2);
    ctx.lineTo(w / 2, inner * (t / 2 + pad));
    ctx.lineTo(-w / 2, inner * (t / 2 + pad));
    ctx.closePath();
    ctx.fill();
    // The outer face's ink taken off over the slit's narrow end.
    ctx.fillStyle = inner > 0 ? fill.minus : fill.plus;
    ctx.fillRect(-narrow / 2, inner > 0 ? -t / 2 - pad : t / 2, narrow, pad);
    ctx.strokeStyle = ink;
    ctx.lineWidth = lw(0.04, 0.8);
    ctx.beginPath();
    ctx.moveTo(-narrow / 2, (-inner * t) / 2);
    ctx.lineTo(-w / 2, (inner * t) / 2);
    ctx.moveTo(narrow / 2, (-inner * t) / 2);
    ctx.lineTo(w / 2, (inner * t) / 2);
    ctx.stroke();
  } else {
    // A window: the wall cut down to its sill, a pane along its middle.
    cut(ctx, w, t, atlas ? fill : { ...fill, gap: PLAN_PAINTERLY.sill }, ink, lw, pad);
    ctx.strokeStyle = atlas ? ink : PLAN_PAINTERLY.glass;
    ctx.lineWidth = atlas ? lw(0.05, 0.9) : lw(Math.min(0.14, t * 0.3), 1.5);
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(w / 2, 0);
    ctx.stroke();
    if (!atlas) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = lw(0.025, 0.5);
      ctx.beginPath();
      ctx.moveTo(-w / 2, -Math.min(0.07, t * 0.15));
      ctx.lineTo(w / 2, -Math.min(0.07, t * 0.15));
      ctx.moveTo(-w / 2, Math.min(0.07, t * 0.15));
      ctx.lineTo(w / 2, Math.min(0.07, t * 0.15));
      ctx.stroke();
    }
  }
  ctx.restore();
}
