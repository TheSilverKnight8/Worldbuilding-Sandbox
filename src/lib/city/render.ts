import { ATLAS, PAINTERLY } from '../map/render';
import { PAPER_TILE_PIXELS, paperTexture } from '../map/paper';
import { TEXT_STYLES, drawTexts, fontOf, measureContext, textHeight, textOutline } from '../map/text';
import { drawDecorations } from '../map/decorations';
import type { CityBuilding, CityLandmark, CityMap, MapText } from '../world/types';
import { drawLandmarks, type PictureColors } from './art';
import { LANDMARK_PICTURES, type LandmarkPicture } from './landmarks';
import { areaOf, centroid, clipHalf, crossAt, insetSides, inside, offsetLine, segDist, sizeAcross, type P } from './geometry';

// Drawing a city map (format 15), in the world's look (Caleb: the same medieval drawn style as
// the maps): the atlas, ink on parchment, and the painterly look, in color. Buildings are drawn
// from above, as plans with their roofs; walls, towers and gates; streets; the fields, woods and
// water round the town. What is drawn is worked out once for each city map and kept while it is
// shown (paths in meters, drawn at any zoom).

/** Where the city map is on screen: meter (mx, my) is at (x + mx * scale, y + my * scale) CSS pixels. */
export interface CityView {
  x: number;
  y: number;
  scale: number;
}

export interface CityDrawOptions {
  look: 'atlas' | 'painterly';
  /** The districts' colors and names. */
  districts: boolean;
  /** Contour lines (as the world map's elevation overlay). */
  elevation: boolean;
  /** The picture each landmark is drawn as (its linked entry's Kind, where that has one); its own kind when not given. */
  pictureOf?: (l: CityLandmark) => LandmarkPicture;
  /** A landmark shown as picked. */
  selected?: string | null;
}

/** The atlas look's tones over the paper, and its building and tree fills. */
const CITY_ATLAS = {
  roof: 'rgba(246, 236, 212, 0.92)',
  crown: 'rgba(238, 230, 204, 0.96)',
  street: 'rgba(246, 238, 218, 0.75)',
  wall: '#4a3b2a',
};
const CITY_PAINTERLY = {
  street: '#d8c8a2',
  road: '#cdb68a',
  square: '#d9ccab',
  wall: '#a39a8a',
  wallInk: '#3f3a33',
  ink: '#3b2a20',
};

// ---------------------------------------------------------------- colors

function rgbOf(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const hexOf = (c: number[]) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
/** A color moved toward white (t > 0) or black (t < 0). */
function shade(hex: string, t: number) {
  const c = rgbOf(hex);
  return hexOf(c.map((v) => (t >= 0 ? v + (255 - v) * t : v * (1 + t))));
}
/** Two colors mixed (t of b). */
function mix(a: string, b: string, t: number) {
  const x = rgbOf(a);
  const y = rgbOf(b);
  return hexOf(x.map((v, i) => v + (y[i] - v) * t));
}

/** A number from 0 to 1 for the i-th thing (the same each time). */
const hash = (i: number) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// ---------------------------------------------------------------- what is drawn, worked out once

/** The square tiles a city map's many small pieces are split into, by where each stands (see `Tiled`). */
interface Grid {
  size: number;
  cols: number;
  rows: number;
}
const gridOf = (city: CityMap): Grid => {
  const size = Math.max(150, Math.max(city.width, city.height) / 16);
  return { size, cols: Math.max(1, Math.ceil(city.width / size)), rows: Math.max(1, Math.ceil(city.height / size)) };
};

/**
 * A layer of many small pieces (buildings, trees, fields) split into square tiles by where each
 * piece stands (size testing, part 4: Chrome strokes all of a path, even what is off the screen, so
 * a close drawing of a big city spent most of its time on what was not seen). A drawing takes only
 * the tiles whose pieces reach the window, put together in one path, so it looks just as one path
 * of them all would.
 */
class Tiled {
  private readonly paths: (Path2D | null)[];
  /** How far each tile's pieces reach: x0, y0, x1, y1 in meters. */
  private readonly reach: Float64Array;
  private all: Path2D | null = null;
  private last: { key: string; path: Path2D } | null = null;
  constructor(private readonly grid: Grid) {
    this.paths = new Array<Path2D | null>(grid.cols * grid.rows).fill(null);
    this.reach = new Float64Array(grid.cols * grid.rows * 4);
  }

  /** The path to add a piece reaching from (x0, y0) to (x1, y1) to: its tile's, which then reaches it. */
  at(x0: number, y0: number, x1: number, y1: number): Path2D {
    const g = this.grid;
    const i = Math.min(g.cols - 1, Math.max(0, Math.floor((x0 + x1) / 2 / g.size)));
    const j = Math.min(g.rows - 1, Math.max(0, Math.floor((y0 + y1) / 2 / g.size)));
    const n = j * g.cols + i;
    const r = this.reach;
    let p = this.paths[n];
    if (!p) {
      p = this.paths[n] = new Path2D();
      r[n * 4] = x0;
      r[n * 4 + 1] = y0;
      r[n * 4 + 2] = x1;
      r[n * 4 + 3] = y1;
    } else {
      r[n * 4] = Math.min(r[n * 4], x0);
      r[n * 4 + 1] = Math.min(r[n * 4 + 1], y0);
      r[n * 4 + 2] = Math.max(r[n * 4 + 2], x1);
      r[n * 4 + 3] = Math.max(r[n * 4 + 3], y1);
    }
    return p;
  }

  /** The pieces reaching the box, as one path (kept while the same tiles are asked for). */
  within(x0: number, y0: number, x1: number, y1: number): Path2D {
    const r = this.reach;
    const shown: number[] = [];
    let every = true;
    this.paths.forEach((p, n) => {
      if (!p) return;
      if (r[n * 4] <= x1 && r[n * 4 + 2] >= x0 && r[n * 4 + 1] <= y1 && r[n * 4 + 3] >= y0) shown.push(n);
      else every = false;
    });
    if (every) return (this.all ??= this.join(shown));
    const key = shown.join(',');
    if (this.last?.key !== key) this.last = { key, path: this.join(shown) };
    return this.last.path;
  }

  private join(tiles: number[]) {
    const out = new Path2D();
    for (const n of tiles) out.addPath(this.paths[n]!);
    return out;
  }
}

interface Prepared {
  ground: { sea: Path2D; shores: P[][]; rivers: { line: P[]; width: number; banks: [P[], P[]] }[] };
  fields: { outline: Tiled; furrows: Tiled; byCrop: Tiled[] };
  trees: { crowns: Tiled; shadows: Tiled; lights: Tiled };
  streets: { kind: string; width: number; path: Path2D }[];
  squares: Path2D;
  bridges: Path2D;
  bridgeEdges: Path2D;
  buildings: { plans: Tiled; byShade: Tiled[]; shaded: Tiled; ridges: Tiled; hatch: Tiled };
  /** Ruins: roofless buildings' floors and broken walls (a line along the plan, inside it), gone ones' foundations, rubble by the gaps, and what grows in them. */
  ruin: { floors: Tiled; walls: Tiled; foundations: Tiled; rubble: Tiled; growth: Tiled; tufts: Tiled } | null;
  walls: { line: Path2D; towers: Path2D; gates: Path2D };
  /** Ruins: stones fallen at the town wall's broken ends. */
  wallRubble: Path2D | null;
  /** Ruins: grass and bushes over the streets and squares. */
  streetGrowth: { streets: Tiled; tufts: Tiled } | null;
  districts: { color: string; path: Path2D; edge: Path2D; label: MapText | null }[];
  contours: { minor: Path2D; major: Path2D };
}

/** One building's drawing, in meters: the paths it adds to the city's (only those it has), and its roof's shade. */
interface BuildingDrawing {
  plan?: Path2D;
  shade?: number;
  shaded?: Path2D;
  ridges?: Path2D;
  hatch?: Path2D;
  tufts?: Path2D;
  foundations?: Path2D;
  floors?: Path2D;
  walls?: Path2D;
  rubble?: Path2D;
  growth?: Path2D;
}
const drawings = new WeakMap<CityBuilding, BuildingDrawing>();

/** A building's own seed, from where it stands (not its place in the list, so taking one away changes no other). */
const seedOf = (pts: readonly P[]) => Math.abs(Math.round(pts[0][0] * 10) * 7919 + Math.round(pts[0][1] * 10) * 104729 + pts.length * 31) % 1000003;

/** A building's drawing, worked out once for each building. */
function buildingDrawing(b: CityBuilding): BuildingDrawing {
  const kept = drawings.get(b);
  if (kept) return kept;
  const d: BuildingDrawing = {};
  drawings.set(b, d);
  const pts = cw(b.points);
  if (pts.length < 3) return d;
  const k = seedOf(pts) * 97;
  if (b.gone) {
    // Gone: its foundations, low and broken, in the grass.
    d.foundations = new Path2D();
    d.tufts = new Path2D();
    brokenSides(d.foundations, null, pts, FOUNDATION / 2, 0.6, k);
    const [gx, gy] = centroid(pts);
    for (let q = 0; q < 2; q++) tuft(d.tufts, gx + (hash(k + 50 + q) - 0.5) * 4, gy + (hash(k + 60 + q) - 0.5) * 4, 0.7 + hash(k + 70 + q) * 0.4, k + q * 3);
    return d;
  }
  if (b.roofless) {
    // Its floor, and its walls broken; grass or a bush grown up inside some.
    d.floors = new Path2D();
    d.walls = new Path2D();
    d.rubble = new Path2D();
    d.tufts = new Path2D();
    line(d.floors, pts, true);
    brokenSides(d.walls, d.rubble, pts, RUIN_WALL / 2, 0.72, k);
    const [gx, gy] = centroid(pts);
    if (hash(k + 41) < 0.45) clump((d.growth = new Path2D()), gx + (hash(k + 42) - 0.5) * 2, gy + (hash(k + 43) - 0.5) * 2, Math.min(2.6, 0.8 + hash(k + 44) * 2), k + 45);
    for (let q = 0; q < 3; q++) tuft(d.tufts, gx + (hash(k + 50 + q) - 0.5) * 4, gy + (hash(k + 60 + q) - 0.5) * 4, 0.7 + hash(k + 70 + q) * 0.4, k + q * 3);
    return d;
  }
  d.plan = new Path2D();
  line(d.plan, pts, true);
  d.shade = Math.floor(hash(k) * 5);
  d.ridges = new Path2D();
  const { ux, uy } = sizeAcross(pts);
  const vx = -uy;
  const vy = ux;
  let s0 = Infinity;
  let s1 = -Infinity;
  let t0 = Infinity;
  let t1 = -Infinity;
  for (const q of pts) {
    const s = q[0] * ux + q[1] * uy;
    const t = q[0] * vx + q[1] * vy;
    s0 = Math.min(s0, s);
    s1 = Math.max(s1, s);
    t0 = Math.min(t0, t);
    t1 = Math.max(t1, t);
  }
  const w = t1 - t0;
  const tm = (t0 + t1) / 2;
  const sm = (s0 + s1) / 2;
  const ra = s1 - s0 > w ? s0 + w / 2 : sm;
  const rb = s1 - s0 > w ? s1 - w / 2 : sm;
  const at = (s: number, t: number): P => [ux * s + vx * t, uy * s + vy * t];
  const r1 = at(ra, tm);
  const r2 = at(rb, tm);
  if (rb > ra) line(d.ridges, [r1, r2]);
  for (const q of pts) {
    const s = q[0] * ux + q[1] * uy;
    line(d.ridges, [q, s < sm ? r1 : r2]);
  }
  // The side away from the light (it comes from the north-west).
  const away = vx + vy > 0 ? 1 : -1;
  const half = clipHalf({ pts, labels: pts.map(() => 0) }, vx * away, vy * away, tm * away, 0);
  if (half.pts.length >= 3) {
    d.shaded = new Path2D();
    d.hatch = new Path2D();
    line(d.shaded, half.pts, true);
    // Hatching along the ridge on that side (atlas, zoomed in).
    for (let t = tm + away * 0.9; away > 0 ? t < t1 : t > t0; t += away * 0.9) {
      const c = chordOf(half.pts, vx * t, vy * t, ux, uy);
      if (c) line(d.hatch, c);
    }
  }
  return d;
}

/** The parts worked out so far, by what each is made from (an array or object of the city map) and its name. */
const parts = new WeakMap<object, Map<string, unknown>>();
function part<T>(key: object, name: string, make: () => T): T {
  let m = parts.get(key);
  if (!m) parts.set(key, (m = new Map()));
  if (!m.has(name)) m.set(name, make());
  return m.get(name) as T;
}

/**
 * Adds a closed outline to `into`. In Chrome, closing an outline costs more the more the path
 * already holds, so it is made and closed in a small path of its own, then added (size testing,
 * part 4: 199,000 tree crowns took ten minutes closed in one path, and part of a second this way).
 */
function closed(into: Path2D, make: (p: Path2D) => void) {
  const p = new Path2D();
  make(p);
  p.closePath();
  into.addPath(p);
}

const line = (path: Path2D, pts: readonly P[], close = false) => {
  if (!pts.length) return;
  const draw = (p: Path2D) => {
    p.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
  };
  if (close) closed(path, draw);
  else draw(path);
};

/** Where line (p, direction u) crosses a convex polygon: the stretch inside it, or null. */
function chordOf(poly: readonly P[], px: number, py: number, ux: number, uy: number): [P, P] | null {
  let lo = -Infinity;
  let hi = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    // Inward normal (corners clockwise on screen).
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / l;
    const ny = (b[0] - a[0]) / l;
    const den = nx * ux + ny * uy;
    const num = nx * (px - a[0]) + ny * (py - a[1]);
    if (Math.abs(den) < 1e-12) {
      if (num < 0) return null;
      continue;
    }
    const t = -num / den;
    if (den > 0) lo = Math.max(lo, t);
    else hi = Math.min(hi, t);
  }
  if (!(hi > lo)) return null;
  return [
    [px + ux * lo, py + uy * lo],
    [px + ux * hi, py + uy * hi],
  ];
}

/** A rounded, uneven clump (grass and bushes) round (x, y), as tree crowns are drawn; its seed from `k`. */
function clump(path: Path2D, x: number, y: number, r: number, k: number) {
  const n = 5 + Math.floor(hash(k) * 3);
  const turn = hash(k + 1) * Math.PI * 2;
  const at = (j: number, f: number): P => {
    const a = turn + (j / n) * Math.PI * 2;
    const rr = r * f * (0.75 + hash(k + 2 + (j % n)) * 0.45);
    return [x + Math.cos(a) * rr, y + Math.sin(a) * rr];
  };
  const v0 = at(0, 0.8);
  closed(path, (p) => {
    p.moveTo(v0[0], v0[1]);
    for (let j = 0; j < n; j++) {
      const c = at(j + 0.5, 1.15);
      const v = at(j + 1, 0.8);
      p.quadraticCurveTo(c[0], c[1], v[0], v[1]);
    }
  });
}

/** A few blades of grass at (x, y), `h` meters tall. */
function tuft(path: Path2D, x: number, y: number, h: number, k: number) {
  for (let j = -1; j <= 1; j++) {
    const lean = (j * 0.45 + (hash(k + j + 9) - 0.5) * 0.3) * h;
    path.moveTo(x + j * h * 0.18, y);
    path.lineTo(x + j * h * 0.18 + lean, y - h * (j === 0 ? 1 : 0.7));
  }
}

/** The thickness of a ruined building's walls, and of a gone one's foundations, in meters. */
const RUIN_WALL = 0.8;
const FOUNDATION = 0.55;

/**
 * A plan's sides broken, as lines `inset` inside it: along each side pieces gone at random (the
 * corners, the strongest, last; about `keep` of the rest standing), sometimes most of a side; stones
 * fallen by the gaps when `stones` is given. The same each time for the same `k`.
 */
function brokenSides(out: Path2D, stones: Path2D | null, pts: P[], inset: number, keep: number, k: number) {
  const sides = insetSides({ pts, labels: pts.map(() => 0) }, () => inset).pts;
  const inner = sides.length >= 3 ? [...sides, sides[0]] : [];
  const fallen = hash(k + 1) < 0.3 ? Math.floor(hash(k + 2) * pts.length) : -1;
  for (let e = 0; e + 1 < inner.length; e++) {
    const a = inner[e];
    const z = inner[e + 1];
    const l = Math.hypot(z[0] - a[0], z[1] - a[1]);
    if (l < 0.5) continue;
    const keepShare = e === fallen ? keep / 4 : keep;
    let from = -1;
    const at = (t: number): P => [a[0] + ((z[0] - a[0]) * t) / l, a[1] + ((z[1] - a[1]) * t) / l];
    const end = (t: number) => {
      if (from < 0) return;
      const p0 = at(from);
      const p1 = at(t);
      out.moveTo(p0[0], p0[1]);
      out.lineTo(p1[0], p1[1]);
      from = -1;
    };
    let j = 0;
    for (let t = 0; t < l; j++) {
      const step = Math.min(l - t, 1.2 + hash(k + e * 13 + j) * 2.8);
      const corner = t < 1 || t + step > l - 1;
      const stands = corner ? hash(k + e * 17 + j + 5) < 0.92 : hash(k + e * 19 + j + 3) < keepShare;
      if (stands && from < 0) from = t;
      if (!stands) {
        end(t);
        if (stones) {
          // Stones fallen from the gap, to one side or the other.
          const [mx, my] = at(t + step / 2);
          for (let q = 0; q < 2; q++) {
            const h = hash(k + e * 23 + j * 3 + q);
            const sz = 0.35 + h * 0.4;
            const ox = (hash(k + e * 29 + j * 5 + q) - 0.5) * 2.4;
            const oy = (hash(k + e * 31 + j * 7 + q) - 0.5) * 2.4;
            stones.rect(mx + ox - sz / 2, my + oy - sz / 2, sz, sz * (0.7 + h * 0.5));
          }
        }
      }
      t += step;
    }
    end(l);
  }
}

/** A polygon's corners clockwise on screen. */
const cw = (pts: P[]): P[] => {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return a < 0 ? pts.slice().reverse() : pts;
};

/** A district's border: its blocks' edges not shared by two of its own blocks (Caleb: districts are repainted block by block). */
function outerEdges(areas: readonly P[][]): [P, P][] {
  const key = (q: P) => `${Math.round(q[0] * 10)},${Math.round(q[1] * 10)}`;
  const edgeKey = (a: P, b: P) => {
    const u = key(a);
    const v = key(b);
    return u < v ? `${u}|${v}` : `${v}|${u}`;
  };
  const count = new Map<string, number>();
  for (const a of areas) for (let k = 0; k < a.length; k++) count.set(edgeKey(a[k], a[(k + 1) % a.length]), (count.get(edgeKey(a[k], a[(k + 1) % a.length])) ?? 0) + 1);
  const outer: [P, P][] = [];
  for (const a of areas) for (let k = 0; k < a.length; k++) if (count.get(edgeKey(a[k], a[(k + 1) % a.length])) === 1) outer.push([a[k], a[(k + 1) % a.length]]);
  return outer;
}

/** Whether the map's fonts have come (names measured before then are measured again after). */
const fontsReady = () => typeof document === 'undefined' || document.fonts.check(fontOf(TEXT_STYLES.region, 20));

/** How much smaller a district's name may be drawn, at most, to keep it clear of the others. */
const NAME_SHRINK = [1, 0.9, 0.8, 0.7, 0.6, 0.5];

/**
 * Where each district's name goes, in the districts' order (null for a district with no blocks).
 * Each name goes where its district has the most room round it (the spot farthest from its
 * border), unless that would put it over another name: then to the roomiest spot of its own
 * ground that is clear (Caleb, after part 3: names moved apart). The districts with the least
 * ground are placed first, as they have the fewest spots. Only where no spot is clear is a name
 * drawn smaller, down to half its size, until one is. Names are measured at the largest they are
 * drawn (the whole map in view: spacing S / 70); closer in they are smaller round the same
 * middles, so they stay apart at every zoom.
 */
export function districtNames(city: CityMap): (MapText | null)[] {
  const S = Math.max(city.width, city.height);
  const spacing = S / 70;
  const ctx = measureContext();
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const items = city.districts.map((d, i) => {
    const outer = outerEdges(d.areas);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const a of d.areas)
      for (const [x, y] of a) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    // Spots on a grid over its ground, the roomiest first.
    const spots: { x: number; y: number; room: number }[] = [];
    if (outer.length)
      for (let j = 1; j < 24; j++)
        for (let k = 1; k < 24; k++) {
          const x = x0 + ((x1 - x0) * k) / 24;
          const y = y0 + ((y1 - y0) * j) / 24;
          if (!d.areas.some((a) => inside(a, x, y))) continue;
          let room = Infinity;
          for (const [a, b] of outer) room = Math.min(room, segDist(x, y, a[0], a[1], b[0], b[1]));
          spots.push({ x, y, room });
        }
    spots.sort((a, b) => b.room - a.room);
    const area = d.areas.reduce((sum, a) => sum + areaOf(a), 0);
    return { i, d, spots, area, scale: Math.max(0.45, Math.min(1, Math.sqrt(area) / (S * 0.35))) };
  });
  const placed: Box[] = [];
  const names: (MapText | null)[] = city.districts.map(() => null);
  const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  for (const it of [...items].sort((a, b) => a.area - b.area)) {
    if (!it.spots.length) continue;
    let chosen: { label: MapText; box: Box } | null = null;
    let least: { label: MapText; box: Box; over: number } | null = null;
    for (const f of NAME_SHRINK) {
      const label: MapText = { id: it.d.id, kind: 'region', text: it.d.name, x: 0, y: 0, scale: it.scale * f };
      const o = textOutline(ctx, label, spacing);
      const hw = Math.max(...o.map((q) => Math.abs(q[0])));
      const hh = Math.max(...o.map((q) => Math.abs(q[1])));
      // A little room between names: a third of a letter's height.
      const gap = textHeight(label, spacing) / 3;
      for (const sp of it.spots) {
        const box = { x0: sp.x - hw, y0: sp.y - hh, x1: sp.x + hw, y1: sp.y + hh };
        const wide = { x0: box.x0 - gap, y0: box.y0 - gap, x1: box.x1 + gap, y1: box.y1 + gap };
        const over = placed.reduce((sum, b) => sum + overlap(wide, b), 0);
        if (over === 0) {
          chosen = { label: { ...label, x: sp.x, y: sp.y }, box };
          break;
        }
        if (f === NAME_SHRINK[NAME_SHRINK.length - 1] && (!least || over < least.over)) least = { label: { ...label, x: sp.x, y: sp.y }, box, over };
      }
      if (chosen) break;
    }
    // No spot clear even at half size: the one where it covers the least.
    const pick = chosen ?? least!;
    placed.push(pick.box);
    names[it.i] = pick.label;
  }
  return names;
}

/** How far a plan reaches: its corners' box, grown by `m` meters. */
function boxOf(pts: readonly P[], m: number): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0 - m, y0 - m, x1 + m, y1 + m];
}

function prepare(city: CityMap): Prepared {
  const S = Math.max(city.width, city.height);
  const grid = gridOf(city);
  const tiled = () => new Tiled(grid);
  // Each part is worked out once for what it is made from, and kept while that is unchanged:
  // an edit by hand works out again only the part it changed.
  const ground = part(city.ground, 'ground', () => {
  // ---- Water.
  const sea = new Path2D();
  const shores: P[][] = [];
  for (const w of city.ground.water) {
    line(sea, w.points, true);
    // Its shore: the part of its outline on or near the map.
    const near = w.points.filter((q) => q[0] > -S && q[1] > -S && q[0] < S * 2 && q[1] < S * 2);
    shores.push(near.slice(0, Math.max(2, near.length - 2)));
  }
  const rivers = city.ground.rivers.map((r) => ({ line: r.points, width: r.width, banks: [offsetLine(r.points, -r.width / 2), offsetLine(r.points, r.width / 2)] as [P[], P[]] }));
    return { sea, shores, rivers };
  });

  const fieldsPart = part(city.fields, 'fieldsPart', () => {
  // ---- Fields: outlines, furrows across each one, and (painterly) colors by crop.
  const outline = tiled();
  const furrows = tiled();
  const byCrop = [tiled(), tiled(), tiled(), tiled(), tiled()];
  city.fields.forEach((f, i) => {
    const pts = cw(f.points);
    const box = boxOf(pts, 0);
    line(outline.at(...box), pts, true);
    if (f.furrows === undefined) {
      line(byCrop[4].at(...box), pts, true);
      return;
    }
    line(byCrop[Math.floor(hash(i) * 4)].at(...box), pts, true);
    const rows = furrows.at(...box);
    const r = (f.furrows * Math.PI) / 180;
    const ux = Math.sin(r);
    const uy = -Math.cos(r);
    const nx = -uy;
    const ny = ux;
    let lo = Infinity;
    let hi = -Infinity;
    for (const q of pts) {
      const t = q[0] * nx + q[1] * ny;
      lo = Math.min(lo, t);
      hi = Math.max(hi, t);
    }
    const gap = 3.2 + hash(i + 7) * 1.6;
    for (let t = lo + gap / 2; t < hi; t += gap) {
      const c = chordOf(pts, nx * t, ny * t, ux, uy);
      if (!c) continue;
      rows.moveTo(c[0][0], c[0][1]);
      rows.lineTo(c[1][0], c[1][1]);
    }
  });
    return { outline, furrows, byCrop };
  });

  const treesPart = part(city.trees, 'treesPart', () => {
  // ---- Trees.
  const crowns = tiled();
  const shadows = tiled();
  const lights = tiled();
  city.trees.forEach((t, i) => {
    // Its crown reaches 1.2 r out, its shadow 1.35 r toward the south-east.
    const box: [number, number, number, number] = [t.x - t.r * 1.2, t.y - t.r * 1.2, t.x + t.r * 1.35, t.y + t.r * 1.35];
    // A crown with a scalloped edge, turned its own way.
    const bumps = 6 + Math.floor(hash(i * 3 + 1) * 3);
    const turn = hash(i * 3 + 2) * Math.PI * 2;
    const valley = (k: number): P => {
      const a = turn + (k / bumps) * Math.PI * 2;
      return [t.x + Math.cos(a) * t.r * 0.84, t.y + Math.sin(a) * t.r * 0.84];
    };
    const v0 = valley(0);
    closed(crowns.at(...box), (p) => {
      p.moveTo(v0[0], v0[1]);
      for (let k = 0; k < bumps; k++) {
        const a = turn + ((k + 0.5) / bumps) * Math.PI * 2;
        const v = valley(k + 1);
        p.quadraticCurveTo(t.x + Math.cos(a) * t.r * 1.2, t.y + Math.sin(a) * t.r * 1.2, v[0], v[1]);
      }
    });
    const o = t.r * 0.35;
    const shadow = shadows.at(...box);
    shadow.moveTo(t.x + o + t.r, t.y + o);
    shadow.arc(t.x + o, t.y + o, t.r, 0, Math.PI * 2);
    const lr = t.r * 0.45;
    const light = lights.at(...box);
    light.moveTo(t.x - t.r * 0.3 + lr, t.y - t.r * 0.3);
    light.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, lr, 0, Math.PI * 2);
  });
    return { crowns, shadows, lights };
  });

  const streetsPart = part(city.streets, 'streetsPart', () => {
  // ---- Streets, by kind and width; squares; bridges where they cross a river.
  const byKind = new Map<string, { kind: string; width: number; path: Path2D }>();
  const bridges = new Path2D();
  const bridgeEdges = new Path2D();
  for (const s of city.streets) {
    const key = `${s.kind}:${s.width}`;
    let b = byKind.get(key);
    if (!b) byKind.set(key, (b = { kind: s.kind, width: s.width, path: new Path2D() }));
    line(b.path, s.points);
    if (s.kind === 'lane') continue;
    for (const r of city.ground.rivers)
      for (let i = 1; i < s.points.length; i++)
        for (let j = 1; j < r.points.length; j++) {
          const t = crossAt(s.points[i - 1], s.points[i], r.points[j - 1], r.points[j]);
          if (t === null) continue;
          const a = s.points[i - 1];
          const z = s.points[i];
          const l = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
          const ux = (z[0] - a[0]) / l;
          const uy = (z[1] - a[1]) / l;
          const cx = a[0] + (z[0] - a[0]) * t;
          const cy = a[1] + (z[1] - a[1]) * t;
          // Long enough to cross the river however it meets it.
          const rx = r.points[j][0] - r.points[j - 1][0];
          const ry = r.points[j][1] - r.points[j - 1][1];
          const sin = Math.abs(ux * ry - uy * rx) / (Math.hypot(rx, ry) || 1);
          const half = (r.width / 2) / Math.max(0.35, sin) + 3;
          const w = s.width / 2 + 0.8;
          const nx = -uy;
          const ny = ux;
          const corners: P[] = [
            [cx - ux * half + nx * w, cy - uy * half + ny * w],
            [cx + ux * half + nx * w, cy + uy * half + ny * w],
            [cx + ux * half - nx * w, cy + uy * half - ny * w],
            [cx - ux * half - nx * w, cy - uy * half - ny * w],
          ];
          line(bridges, corners, true);
          line(bridgeEdges, [corners[0], corners[1]]);
          line(bridgeEdges, [corners[3], corners[2]]);
        }
  }
    return { streets: [...byKind.values()].sort((a, b) => (a.kind === 'road' ? 1 : 0) - (b.kind === 'road' ? 1 : 0)), bridges, bridgeEdges };
  });

  const squaresPart = part(city.streets, 'squaresPart', () => {
  const squares = new Path2D();
  for (const q of city.squares) line(squares, q, true);
  const streetGrowth = tiled();
  const tufts = tiled();
  // (its own grass tufts; the buildings have theirs)
  /** A clump of radius r at (x, y), in its tile (it reaches 1.4 r out); a tuft of height h. */
  const clumpAt = (x: number, y: number, r: number, k: number) => clump(streetGrowth.at(x - r * 1.4, y - r * 1.4, x + r * 1.4, y + r * 1.4), x, y, r, k);
  const tuftAt = (x: number, y: number, h: number, k: number) => tuft(tufts.at(x - h * 1.5, y - h * 1.5, x + h * 1.5, y + h * 0.5), x, y, h, k);
  // Ruins: grass and bushes over the streets and squares.
  if (city.kind === 'ruins') {
    let k = 7;
    for (const st of city.streets) {
      if (st.kind === 'road' && Math.hypot(st.points[0][0] - S / 2, st.points[0][1] - S / 2) > S * 0.45 && Math.hypot(st.points[st.points.length - 1][0] - S / 2, st.points[st.points.length - 1][1] - S / 2) > S * 0.45) continue;
      for (let i = 1; i < st.points.length; i++) {
        const [ax, ay] = st.points[i - 1];
        const [bx, by] = st.points[i];
        const l = Math.hypot(bx - ax, by - ay);
        for (let t = hash(k++) * 6; t < l; t += 3 + hash(k++) * 5) {
          if (hash(k++) < 0.45) continue;
          const side = (hash(k++) - 0.5) * st.width * 0.7;
          const x = ax + ((bx - ax) * t) / l - ((by - ay) / l) * side;
          const y = ay + ((by - ay) * t) / l + ((bx - ax) / l) * side;
          clumpAt(x, y, st.width * (0.18 + hash(k++) * 0.28), k++);
          if (hash(k++) < 0.6) tuftAt(x + (hash(k++) - 0.5) * 2, y + (hash(k++) - 0.5) * 2, 0.6 + hash(k++) * 0.4, k++);
        }
      }
    }
    for (const q of city.squares) {
      const [x0, y0, x1, y1] = q.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
      const count = Math.min(400, Math.round(areaOf(q) / 45));
      for (let j = 0; j < count; j++) {
        const x = x0 + hash(k++) * (x1 - x0);
        const y = y0 + hash(k++) * (y1 - y0);
        if (!inside(q, x, y)) continue;
        clumpAt(x, y, 0.9 + hash(k++) * 1.8, k++);
        tuftAt(x + 1.5, y + 1, 0.7, k++);
      }
    }
  }
    return { squares, growth: city.kind === 'ruins' ? { streets: streetGrowth, tufts } : null };
  });

  const buildingsPart = part(city.buildings, 'buildingsPart', () => {
  // ---- Buildings: plans, roofs (a ridge along each one's length, hips to its corners), the shaded
  // side; in ruins, floors, broken walls and foundations. Each building's drawing is kept (by the
  // building), so a change by hand works out only what it changed, and these are put together.
  const plans = tiled();
  const byShade = [tiled(), tiled(), tiled(), tiled(), tiled()];
  const shaded = tiled();
  const ridges = tiled();
  const hatch = tiled();
  const ruinedOn = city.buildings.some((b) => b.roofless || b.gone) || city.kind === 'ruins';
  const tufts = tiled();
  const foundations = tiled();
  const floors = tiled();
  const ruinWalls = tiled();
  const rubble = tiled();
  const growth = tiled();
  for (const b of city.buildings) {
    const d = buildingDrawing(b);
    // How far its drawing reaches: its plan, and in ruins what grows and has fallen round it.
    const box = boxOf(b.points, 4.5);
    const add = (to: Tiled, p: Path2D | undefined) => p && to.at(...box).addPath(p);
    add(plans, d.plan);
    if (d.plan && d.shade !== undefined) add(byShade[d.shade], d.plan);
    add(shaded, d.shaded);
    add(ridges, d.ridges);
    add(hatch, d.hatch);
    add(tufts, d.tufts);
    add(foundations, d.foundations);
    add(floors, d.floors);
    add(ruinWalls, d.walls);
    add(rubble, d.rubble);
    add(growth, d.growth);
  }
    return { buildings: { plans, byShade, shaded, ridges, hatch }, ruin: ruinedOn ? { floors, walls: ruinWalls, foundations, rubble, growth, tufts } : null };
  });

  const wallsPart = part(city.walls, 'wallsPart', () => {
  // ---- Walls, with their gates left open; towers; the gates' own towers.
  const wallLine = new Path2D();
  const wallRubble = new Path2D();
  const towers = new Path2D();
  const gates = new Path2D();
  for (const w of city.walls) {
    const cuts = w.gates.map((g) => ({ x: g.x, y: g.y }));
    let cur: P[] = [];
    const flush = () => {
      if (cur.length >= 2) line(wallLine, cur);
      cur = [];
    };
    const open = 5.5;
    for (let i = 1; i < w.points.length; i++) {
      const a = w.points[i - 1];
      const b = w.points[i];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!cur.length) cur.push(a);
      // Gates along this stretch, in order.
      const hits = cuts
        .map((g) => {
          const t = l ? ((g.x - a[0]) * (b[0] - a[0]) + (g.y - a[1]) * (b[1] - a[1])) / (l * l) : 0;
          return { t, d: segDist(g.x, g.y, a[0], a[1], b[0], b[1]) };
        })
        .filter((h) => h.d < 3 && h.t >= -0.001 && h.t <= 1.001)
        .sort((x, y) => x.t - y.t);
      for (const h of hits) {
        const t0 = Math.max(0, h.t - open / (l || 1));
        const t1 = Math.min(1, h.t + open / (l || 1));
        cur.push([a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0]);
        flush();
        const g: P = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
        cur.push(g);
        for (const q of [[a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0], g] as P[]) {
          gates.moveTo(q[0] + 2.8, q[1]);
          gates.arc(q[0], q[1], 2.8, 0, Math.PI * 2);
        }
      }
      cur.push(b);
    }
    flush();
    if (city.kind === 'ruins' && !w.closed && w.points.length >= 2) {
      // Ruins: the wall's stones fallen at each broken end.
      const k = Math.round(w.points[0][0] * 31 + w.points[0][1] * 17);
      for (const [q, r] of [
        [w.points[0], w.points[1]],
        [w.points[w.points.length - 1], w.points[w.points.length - 2]],
      ] as [P, P][]) {
        const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
        const ux = (r[0] - q[0]) / l;
        const uy = (r[1] - q[1]) / l;
        for (let j = 0; j < 7; j++) {
          const h = hash(k + j * 7 + (q === w.points[0] ? 0 : 3));
          const out = -0.5 - hash(k + j * 11 + 1) * 3.5;
          const side = (hash(k + j * 13 + 2) - 0.5) * 6;
          const sz = 0.5 + h * 0.8;
          const x = q[0] + ux * out - uy * side;
          const y = q[1] + uy * out + ux * side;
          wallRubble.rect(x - sz / 2, y - sz / 2, sz, sz * (0.7 + h * 0.5));
        }
      }
    }
    for (const t of w.towers) {
      towers.moveTo(t[0] + 4.2, t[1]);
      towers.arc(t[0], t[1], 4.2, 0, Math.PI * 2);
    }
  }
    return { walls: { line: wallLine, towers, gates }, rubble: city.kind === 'ruins' ? wallRubble : null };
  });

  // ---- Districts: their washes, and their names (`districtNames`). Names are measured, so they
  // are worked out again once the map's fonts have come.
  const districtsPart = part(city.districts, fontsReady() ? 'districtsPart' : 'districtsPartEarly', () => {
    const names = districtNames(city);
    return city.districts.map((d, i) => {
      const path = new Path2D();
      for (const a of d.areas) line(path, a, true);
      const edge = new Path2D();
      for (const [a, b] of outerEdges(d.areas)) line(edge, [a, b]);
      return { color: d.color, path, edge, label: names[i] };
    });
  });

  const contours = part(city.ground, 'contours', () => {
  // ---- Contours, from the ground's heights made smoother.
  const minor = new Path2D();
  const major = new Path2D();
  {
    const { cols, rows, values } = city.ground.elevation;
    const up = 4;
    const C2 = (cols - 1) * up + 1;
    const R2 = (rows - 1) * up + 1;
    const fine = new Float32Array(C2 * R2);
    for (let j = 0; j < R2; j++)
      for (let i = 0; i < C2; i++) {
        const fx = i / up;
        const fy = j / up;
        const x0 = Math.min(cols - 2, Math.floor(fx));
        const y0 = Math.min(rows - 2, Math.floor(fy));
        const tx = fx - x0;
        const ty = fy - y0;
        const v = (a: number, b: number) => values[b * cols + a];
        const top = v(x0, y0) + (v(x0 + 1, y0) - v(x0, y0)) * tx;
        const bot = v(x0, y0 + 1) + (v(x0 + 1, y0 + 1) - v(x0, y0 + 1)) * tx;
        fine[j * C2 + i] = top + (bot - top) * ty;
      }
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of values) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    const range = hi - lo;
    const step = [1, 2, 5, 10, 20, 50, 100].find((s) => range / s <= 16) ?? 100;
    const dx = city.width / (C2 - 1);
    const dy = city.height / (R2 - 1);
    if (range > 0)
      for (let level = Math.ceil(Math.max(lo, 0.001) / step) * step; level < hi; level += step) {
        const path = Math.round(level / step) % 5 === 0 ? major : minor;
        for (let j = 0; j < R2 - 1; j++)
          for (let i = 0; i < C2 - 1; i++) {
            const a = fine[j * C2 + i];
            const b = fine[j * C2 + i + 1];
            const c = fine[(j + 1) * C2 + i + 1];
            const d = fine[(j + 1) * C2 + i];
            const pts: P[] = [];
            const edge = (v0: number, v1: number, x0: number, y0: number, x1: number, y1: number) => {
              if (v0 < level !== v1 < level) {
                const t = (level - v0) / (v1 - v0);
                pts.push([(x0 + (x1 - x0) * t) * dx, (y0 + (y1 - y0) * t) * dy]);
              }
            };
            edge(a, b, i, j, i + 1, j);
            edge(b, c, i + 1, j, i + 1, j + 1);
            edge(c, d, i + 1, j + 1, i, j + 1);
            edge(d, a, i, j + 1, i, j);
            for (let k = 0; k + 1 < pts.length; k += 2) line(path, [pts[k], pts[k + 1]]);
          }
      }
  }
    return { minor, major };
  });

  return {
    ground,
    fields: fieldsPart,
    trees: treesPart,
    streets: streetsPart.streets,
    squares: squaresPart.squares,
    bridges: streetsPart.bridges,
    bridgeEdges: streetsPart.bridgeEdges,
    buildings: buildingsPart.buildings,
    ruin: buildingsPart.ruin,
    streetGrowth: squaresPart.growth,
    wallRubble: wallsPart.rubble,
    walls: wallsPart.walls,
    districts: districtsPart,
    contours,
  };
}

// ---------------------------------------------------------------- paper

const tinted = new Map<string, HTMLCanvasElement>();
/** The parchment with a tone multiplied over it (the atlas's land or sea). */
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

/** The most a district name's spacing comes to on screen, in pixels (its largest letters about 24 pixels tall). */
const DISTRICT_NAME_SPACING_PX = 16;

/**
 * The spacing a city map's own text is sized by, in meters (what a cell's spacing is on the
 * world map): the same on every city map, so a label is the same size in meters on a village as
 * on a city (a City label's letters about 11 m tall, a house's length, at 100%).
 */
export const CITY_TEXT_SPACING = 12;

/** Draws a city map on ctx (its canvas `width` by `height` device pixels). */

export function drawCity(ctx: CanvasRenderingContext2D, city: CityMap, view: CityView, dpr: number, opts: CityDrawOptions) {
  const pr = prepare(city);
  const { width: W, height: H } = ctx.canvas;
  const s = view.scale * dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
  /** A line width in meters, at least `px` device pixels. */
  const lw = (m: number, px: number) => Math.max(m, px / s);
  // What is in the window, in meters, with room for the widest lines and the shadows: of the
  // layers split into tiles, only the tiles reaching it are drawn.
  const room = 2 + 4 / s;
  const wx0 = -view.x / view.scale - room;
  const wy0 = -view.y / view.scale - room;
  const near = (t: Tiled) => t.within(wx0, wy0, wx0 + W / s + room * 2, wy0 + H / s + room * 2);
  const S = Math.max(city.width, city.height);
  const tile = Math.max(120, S / 2.5);
  const atlas = opts.look === 'atlas';
  const groundColor = city.ground.color;

  ctx.save();
  const rect = new Path2D();
  rect.rect(0, 0, city.width, city.height);
  ctx.clip(rect);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Ground.
  if (atlas) {
    ctx.fillStyle = pattern(ctx, ATLAS.land, tile) ?? ATLAS.land;
    ctx.fillRect(0, 0, city.width, city.height);
  } else {
    ctx.fillStyle = groundColor;
    ctx.fillRect(0, 0, city.width, city.height);
    ctx.globalAlpha = PAINTERLY.paper;
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = pattern(ctx, null, tile) ?? '#efe3c4';
    ctx.fillRect(0, 0, city.width, city.height);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // Fields.
  if (atlas) {
    ctx.strokeStyle = ATLAS.ink;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = lw(0.25, 0.5);
    if (s > 0.25) ctx.stroke(near(pr.fields.furrows));
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = lw(0.45, 0.7);
    ctx.stroke(near(pr.fields.outline));
    ctx.globalAlpha = 1;
  } else {
    const crops = [mix(groundColor, '#d9c27a', 0.55), mix(groundColor, '#9fb35e', 0.45), mix(groundColor, '#b8996a', 0.5), mix(groundColor, '#c7b36a', 0.35), shade(groundColor, 0.12)];
    pr.fields.byCrop.forEach((p, i) => {
      ctx.fillStyle = crops[i];
      ctx.fill(near(p));
    });
    ctx.strokeStyle = 'rgba(70, 58, 30, 0.22)';
    ctx.lineWidth = lw(0.35, 0.5);
    if (s > 0.25) ctx.stroke(near(pr.fields.furrows));
    ctx.strokeStyle = 'rgba(60, 74, 40, 0.45)';
    ctx.lineWidth = lw(0.8, 0.8);
    ctx.stroke(near(pr.fields.outline));
  }

  // Districts' washes.
  if (opts.districts)
    for (const d of pr.districts) {
      ctx.fillStyle = d.color;
      ctx.globalAlpha = atlas ? 0.2 : 0.22;
      if (atlas) ctx.globalCompositeOperation = 'multiply';
      ctx.fill(d.path, 'evenodd');
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.75;
      ctx.strokeStyle = d.color;
      ctx.lineWidth = lw(1.2, 1.5);
      ctx.stroke(d.edge);
      ctx.globalAlpha = 1;
    }

  // Contours (the elevation switch).
  if (opts.elevation) {
    ctx.strokeStyle = atlas ? ATLAS.ink : '#6b4f2a';
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = lw(0.3, 0.7);
    ctx.stroke(pr.contours.minor);
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = lw(0.6, 1.2);
    ctx.stroke(pr.contours.major);
    ctx.globalAlpha = 1;
  }

  // Rivers, then the sea and lakes over them.
  const water = atlas ? (pattern(ctx, ATLAS.sea, tile) ?? ATLAS.sea) : PAINTERLY.sea;
  for (const r of pr.ground.rivers) {
    const p = new Path2D();
    line(p, r.line);
    ctx.strokeStyle = water;
    ctx.lineWidth = r.width;
    ctx.stroke(p);
    ctx.strokeStyle = atlas ? ATLAS.ink : PAINTERLY.riverBank;
    ctx.lineWidth = lw(0.6, 1);
    for (const bank of r.banks) {
      const q = new Path2D();
      line(q, bank);
      ctx.stroke(q);
    }
  }
  if (city.ground.water.length) {
    ctx.save();
    ctx.clip(pr.ground.sea);
    ctx.fillStyle = water;
    ctx.fillRect(0, 0, city.width, city.height);
    // The coast: ripples out from it (atlas), lighter shallows (painterly).
    for (const shore of pr.ground.shores) {
      const p = new Path2D();
      line(p, shore);
      if (atlas) {
        ctx.strokeStyle = ATLAS.ink;
        const k = S / 600;
        for (const [d, a] of [
          [5, 0.42],
          [12, 0.28],
          [22, 0.16],
        ] as const) {
          ctx.globalAlpha = a;
          ctx.lineWidth = d * 2 * k + lw(0.3, 0.6);
          ctx.stroke(p);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = water;
          ctx.lineWidth = d * 2 * k - lw(0.3, 0.6);
          ctx.stroke(p);
          ctx.strokeStyle = ATLAS.ink;
        }
      } else {
        ctx.strokeStyle = PAINTERLY.shallows;
        ctx.lineWidth = S / 40;
        ctx.filter = `blur(${Math.max(1, (S / 160) * s)}px)`;
        ctx.stroke(p);
        ctx.filter = 'none';
      }
    }
    ctx.restore();
    ctx.strokeStyle = atlas ? ATLAS.ink : PAINTERLY.coast;
    ctx.lineWidth = lw(0.8, 1.2);
    for (const shore of pr.ground.shores) {
      const p = new Path2D();
      line(p, shore);
      ctx.stroke(p);
    }
  }

  // Squares, streets and roads, bridges.
  if (!atlas) {
    ctx.fillStyle = CITY_PAINTERLY.square;
    ctx.fill(pr.squares);
  }
  ctx.lineCap = 'butt';
  for (const st of pr.streets) {
    ctx.strokeStyle = atlas ? ATLAS.ink : 'rgba(90, 70, 40, 0.5)';
    ctx.globalAlpha = atlas ? (st.kind === 'road' ? 0.45 : 0.25) : 1;
    ctx.lineWidth = st.width + lw(0.4, 1);
    ctx.stroke(st.path);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = atlas ? CITY_ATLAS.street : st.kind === 'road' ? CITY_PAINTERLY.road : CITY_PAINTERLY.street;
    ctx.lineWidth = st.width;
    ctx.stroke(st.path);
  }
  ctx.lineCap = 'round';
  ctx.fillStyle = atlas ? CITY_ATLAS.roof : PAINTERLY.bridge;
  ctx.fill(pr.bridges);
  ctx.strokeStyle = atlas ? ATLAS.ink : PAINTERLY.roadInk;
  ctx.lineWidth = lw(0.6, 1);
  ctx.stroke(pr.bridgeEdges);
  // Ruins: grass and bushes over the streets.
  const ru = pr.ruin;
  const grass = atlas ? 'rgba(59, 47, 34, 0.08)' : mix(shade(groundColor, -0.12), '#6f8f45', 0.35);
  if (pr.streetGrowth) {
    ctx.fillStyle = grass;
    ctx.globalAlpha = atlas ? 1 : 0.8;
    ctx.fill(near(pr.streetGrowth.streets));
    ctx.globalAlpha = 1;
  }

  // Shadows of trees and buildings, toward the south-east.
  const sh = 1.2;
  ctx.save();
  ctx.translate(sh, sh);
  ctx.fillStyle = atlas ? 'rgba(59, 47, 34, 0.18)' : 'rgba(20, 30, 10, 0.22)';
  ctx.fill(near(pr.buildings.plans));
  if (ru) {
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = RUIN_WALL;
    ctx.lineCap = 'butt';
    ctx.translate(-sh * 0.5, -sh * 0.5);
    ctx.stroke(near(ru.walls));
    ctx.lineCap = 'round';
  }
  ctx.restore();
  ctx.fillStyle = atlas ? 'rgba(59, 47, 34, 0.16)' : 'rgba(20, 40, 10, 0.25)';
  ctx.fill(near(pr.trees.shadows));

  // Trees: their crowns as one mass (only its outer edge inked), with a lighter top.
  ctx.strokeStyle = atlas ? ATLAS.ink : '#24361c';
  ctx.lineWidth = 2 * lw(0.3, 0.7);
  ctx.stroke(near(pr.trees.crowns));
  const leaf = atlas ? CITY_ATLAS.crown : mix(shade(groundColor, -0.35), '#3f6b33', 0.5);
  ctx.fillStyle = leaf;
  ctx.fill(near(pr.trees.crowns));
  if (!atlas) {
    ctx.fillStyle = shade(leaf, 0.18);
    ctx.fill(near(pr.trees.lights));
  }

  // Buildings: roofs, their shaded side, ridges and hips, outlines.
  if (atlas) {
    ctx.fillStyle = CITY_ATLAS.roof;
    ctx.fill(near(pr.buildings.plans));
    if (s > 3) {
      ctx.strokeStyle = ATLAS.ink;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = lw(0.12, 0.45);
      ctx.stroke(near(pr.buildings.hatch));
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = 'rgba(59, 47, 34, 0.2)';
      ctx.fill(near(pr.buildings.shaded));
    }
  } else {
    // In ruins the roofs still standing are weathered, greyer.
    const roof = city.kind === 'ruins' ? mix(city.roof, '#8c8475', 0.4) : city.roof;
    const roofs = [-0.16, -0.08, 0, 0.07, 0.14].map((t) => shade(roof, t));
    pr.buildings.byShade.forEach((p, i) => {
      ctx.fillStyle = roofs[i];
      ctx.fill(near(p));
    });
    ctx.fillStyle = 'rgba(30, 15, 5, 0.22)';
    ctx.fill(near(pr.buildings.shaded));
  }
  if (s > 0.9) {
    ctx.strokeStyle = atlas ? ATLAS.ink : CITY_PAINTERLY.ink;
    ctx.globalAlpha = atlas ? 0.7 : 0.45;
    ctx.lineWidth = lw(0.15, 0.5);
    ctx.stroke(near(pr.buildings.ridges));
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = atlas ? ATLAS.ink : CITY_PAINTERLY.ink;
  ctx.globalAlpha = atlas ? 1 : 0.75;
  ctx.lineWidth = lw(0.3, 0.6);
  ctx.stroke(near(pr.buildings.plans));
  ctx.globalAlpha = 1;

  // Roofless buildings: the floor, what grows there, rubble, the broken walls.
  if (ru) {
    const ink = atlas ? ATLAS.ink : CITY_PAINTERLY.wallInk;
    const stone = atlas ? '#efe5cc' : '#cfc4ab';
    ctx.fillStyle = atlas ? 'rgba(59, 47, 34, 0.07)' : mix(groundColor, '#a59a80', 0.45);
    ctx.fill(near(ru.floors));
    ctx.fillStyle = grass;
    ctx.globalAlpha = atlas ? 1 : 0.85;
    ctx.fill(near(ru.growth));
    ctx.globalAlpha = 1;
    if (s > 1.2) {
      ctx.strokeStyle = atlas ? ATLAS.ink : '#3d5226';
      ctx.globalAlpha = atlas ? 0.4 : 0.55;
      ctx.lineWidth = lw(0.08, 0.45);
      ctx.stroke(near(ru.tufts));
      if (pr.streetGrowth) ctx.stroke(near(pr.streetGrowth.tufts));
      ctx.globalAlpha = 1;
    }
    // Gone buildings' foundations, low in the grass.
    ctx.lineCap = 'butt';
    ctx.globalAlpha = atlas ? 0.55 : 0.45;
    ctx.strokeStyle = ink;
    ctx.lineWidth = FOUNDATION + lw(0.2, 0.6);
    ctx.stroke(near(ru.foundations));
    ctx.globalAlpha = atlas ? 0.9 : 0.8;
    ctx.strokeStyle = stone;
    ctx.lineWidth = Math.max(FOUNDATION * 0.3, FOUNDATION - lw(0.2, 0.6));
    ctx.stroke(near(ru.foundations));
    ctx.globalAlpha = 1;
    ctx.lineCap = 'round';
    ctx.fillStyle = stone;
    ctx.fill(near(ru.rubble));
    if (pr.wallRubble) ctx.fill(pr.wallRubble);
    ctx.strokeStyle = ink;
    ctx.globalAlpha = atlas ? 0.8 : 0.6;
    ctx.lineWidth = lw(0.08, 0.4);
    if (s > 1.2) {
      ctx.stroke(near(ru.rubble));
      if (pr.wallRubble) ctx.stroke(pr.wallRubble);
    }
    ctx.globalAlpha = 1;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = ink;
    ctx.lineWidth = RUIN_WALL + lw(0.25, 0.8);
    ctx.stroke(near(ru.walls));
    ctx.strokeStyle = stone;
    ctx.lineWidth = Math.max(RUIN_WALL * 0.3, RUIN_WALL - lw(0.25, 0.8));
    ctx.stroke(near(ru.walls));
    ctx.lineCap = 'round';
  }

  // Walls and towers.
  ctx.lineCap = 'butt';
  ctx.strokeStyle = atlas ? ATLAS.ink : CITY_PAINTERLY.wallInk;
  ctx.lineWidth = 3.5 + lw(0.6, 1.2);
  ctx.stroke(pr.walls.line);
  ctx.strokeStyle = atlas ? CITY_ATLAS.wall : CITY_PAINTERLY.wall;
  ctx.lineWidth = 3.5 - lw(0.6, 1.2);
  ctx.stroke(pr.walls.line);
  ctx.lineCap = 'round';
  for (const p of [pr.walls.towers, pr.walls.gates]) {
    ctx.fillStyle = atlas ? CITY_ATLAS.wall : CITY_PAINTERLY.wall;
    ctx.fill(p);
    ctx.strokeStyle = atlas ? ATLAS.ink : CITY_PAINTERLY.wallInk;
    ctx.lineWidth = lw(0.6, 1.2);
    ctx.stroke(p);
  }

  // Landmarks: pictures seen from the south, over the plans.
  if (city.landmarks.length) {
    const colors: PictureColors = atlas
      ? { ink: ATLAS.ink, wall: '#f4ecd6', side: '#e3d7b9', roof: '#ece2c8', roofSide: '#dccfae', dark: 'rgba(59, 47, 34, 0.85)', glow: null, green: null }
      : { ink: CITY_PAINTERLY.ink, wall: '#ebe1c8', side: '#c9bb9a', roof: shade(city.roof, -0.06), roofSide: shade(city.roof, -0.22), dark: '#3a2b20', glow: '#f3cf62', green: mix(shade(groundColor, -0.3), '#3f6b33', 0.5) };
    const own = (l: CityLandmark): LandmarkPicture => (l.kind in LANDMARK_PICTURES ? (l.kind as LandmarkPicture) : 'tower');
    const pictureOf = opts.pictureOf ?? own;
    drawLandmarks(ctx, city.landmarks.map((l) => ({ l, picture: pictureOf(l), highlight: opts.selected === l.id })), colors, s, city.kind === 'ruins');
  }

  // Decorations (part 3): over the buildings and under the text, as on the world map.
  if (city.decorations.length) drawDecorations(ctx, city.decorations, 0.001, opts.look, s);

  // District names, and the map's text.
  const textColors = atlas ? { ink: '#2a241c', edge: 'rgba(240, 228, 200, 0.6)' } : { ink: '#2e2618', edge: 'rgba(250, 240, 215, 0.7)' };
  const spacing = S / 70;
  // District names grow with the map until they are a fair size on screen, then stay that size:
  // a city map opens close in, where names sized to the whole map would fill the window.
  const nameSpacing = Math.min(spacing, (DISTRICT_NAME_SPACING_PX * dpr) / s);
  if (opts.districts && pr.districts.length) drawTexts(ctx, pr.districts.flatMap((d) => (d.label ? [d.label] : [])), nameSpacing, textColors, s);
  if (city.texts.length) drawTexts(ctx, city.texts, CITY_TEXT_SPACING, textColors, s);
  ctx.restore();

  // Frame: 2 pixels on screen.
  ctx.strokeStyle = atlas ? ATLAS.ink : PAINTERLY.frameColor;
  ctx.lineWidth = (2 * dpr) / s;
  ctx.strokeRect(0, 0, city.width, city.height);
}
