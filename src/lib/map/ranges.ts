import { mixSeed } from '../rng';
import { LINE, displace, rng, type Pt } from './art/ink';
import { buildCoast } from './coast';
import { fbm, gradientNoise } from './generate';
import { across, cellAt, cellsNear, type Graph } from './graph';
import type { NoisyEdges } from './noisy';

// Mountain areas on a regional map (format 14), drawn in the manner of the Fire Emblem maps on
// the Game Boy Advance (FE7 and FE8, Caleb's inspiration; only their shape and scale, not pixel
// art, and none of their art is used). Each painted area is one mountain, "more or less just one
// giant ridge rather than a smatter of small peaks" (Caleb): a spine runs along the area's
// length, following its middle, and great peaks stand along it, each about as tall as the area
// is wide there, overlapping into one jagged crest with higher summits and lower saddles. Each
// peak has its west face lit and its east face shaded (and hatched), split by its ridge, with
// creases down the lit face; lower shoulders stand against the highest, and a few small peaks
// at the foot. The area's ground under them is the mountain's lower slopes. Worked out from the
// painted areas each time they change, never stored.

/** One peak, ready to draw, in map units. */
export interface RangePeak {
  /** The polygon it stands on. */
  cell: number;
  /** Its half-width, for leaving out its detail when it is small on the screen. */
  w: number;
  box: [number, number, number, number];
  /** The space between its hatching lines (set from its size, as on an icon). */
  gap: number;
  /** The ragged ground at its foot, under its faces. */
  skirt: Path2D;
  lit: Path2D;
  shade: Path2D;
  /** Its outline against the sky: up the west slope, over the top, down the east slope. */
  edge: Path2D;
  /** From the top down between the faces. */
  ridge: Path2D;
  /** Creases down the lit face. */
  creases: Path2D;
  /** Hatching on the shaded face, in tiers (the later ones left out when zoomed out). */
  hatch: Path2D[];
}

/** One mountain: a painted area. */
export interface RangeMass {
  box: [number, number, number, number];
  /** Its polygons (its main biome colors it on the painterly map). */
  cells: Int32Array;
  /** The area's ground, its lower slopes, under the peaks (filled even-odd). */
  ground: Path2D;
  /** Back to front. */
  peaks: RangePeak[];
}

export interface RangeDrawing {
  /** Back to front. */
  masses: RangeMass[];
  /** Line widths, in map units (see LINE_SPACINGS). */
  lines: { outline: number; ridge: number; crease: number; hatch: number };
  /** How many polygons are mountains (none: nothing to draw). */
  count: number;
  /** The polygons no biome plants grow on: the mountain areas and the land the peaks stand in front of (1). */
  under: Uint8Array;
}

/** Line weights are set as for a drawing this many polygon spacings wide (the plants' are set from 1.4, a mountain icon's from 5.5). */
const LINE_SPACINGS = 3;
/** The space between hatching lines on a peak, as a share of its width (as on a mountain icon), and at least this many polygon spacings. */
const HATCH_SHARE = LINE.hatchGap * 2.2;
const HATCH_MIN = 5.5 * LINE.hatchGap * 2.2;
/** How many tiers of hatching (as for cliffs). */
export const RANGE_HATCH_TIERS = 3;

/** The mountains of a map's mountain areas. */
export function rangeDrawing(g: Graph, noisy: NoisyEdges, land: Uint8Array, mountains: Uint8Array, seed: number): RangeDrawing {
  const N = g.cellCount;
  const sp = g.spacing;
  const U = LINE_SPACINGS * sp;
  const isM = (c: number) => c >= 0 && land[c] === 1 && mountains[c] === 1;
  const lines = { outline: U * LINE.outline, ridge: U * LINE.ridge, crease: U * LINE.lit * 1.4, hatch: U * LINE.hatch * 1.2 };

  const cells: number[] = [];
  for (let c = 0; c < N; c++) if (isM(c)) cells.push(c);
  const under = new Uint8Array(N);
  for (const c of cells) under[c] = 1;
  if (!cells.length) return { masses: [], lines, count: 0, under };

  // The areas: polygons of mountains joined by an edge, each a mountain.
  const comp = new Int32Array(N).fill(-1);
  const areas: number[][] = [];
  for (const c of cells) {
    if (comp[c] >= 0) continue;
    const list = [c];
    comp[c] = areas.length;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let k = g.cellEdgeStart[a]; k < g.cellEdgeStart[a + 1]; k++) {
        const n = across(g, g.cellEdges[k], a);
        if (isM(n) && comp[n] < 0) {
          comp[n] = areas.length;
          list.push(n);
        }
      }
    }
    areas.push(list);
  }

  const masses = areas.map((list, ai) => massOf(list, ai));
  // Back to front: the mountain reaching furthest south last.
  masses.sort((p, q) => p.box[3] - q.box[3]);

  function massOf(list: number[], ai: number): RangeMass {
    const r = rng(mixSeed(seed, 0x6d0 + ai));
    const noise = gradientNoise(mixSeed(seed, 0xb3d + ai));
    // The area's length and breadth (its main axis), and its middle.
    let mx = 0;
    let my = 0;
    for (const c of list) {
      mx += g.centers[c * 2];
      my += g.centers[c * 2 + 1];
    }
    mx /= list.length;
    my /= list.length;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (const c of list) {
      const dx = g.centers[c * 2] - mx;
      const dy = g.centers[c * 2 + 1] - my;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }
    // Along the longer way; an area about as wide as it is long runs east and west.
    const angle = Math.abs(sxx - syy) + Math.abs(sxy) > (sxx + syy) * 0.15 ? 0.5 * Math.atan2(2 * sxy, sxx - syy) : 0;
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const vx = -uy;
    const vy = ux;
    let a0 = Infinity;
    let a1 = -Infinity;
    for (const c of list) {
      const a = (g.centers[c * 2] - mx) * ux + (g.centers[c * 2 + 1] - my) * uy;
      a0 = Math.min(a0, a);
      a1 = Math.max(a1, a);
    }
    // The spine: across each slice of the area, its middle and half its breadth, smoothed.
    const slice = sp * 1.2;
    const nS = Math.max(1, Math.ceil((a1 - a0) / slice) + 1);
    const lo = new Float32Array(nS).fill(Infinity);
    const hi = new Float32Array(nS).fill(-Infinity);
    for (const c of list) {
      const dx = g.centers[c * 2] - mx;
      const dy = g.centers[c * 2 + 1] - my;
      const i = Math.min(nS - 1, Math.floor((dx * ux + dy * uy - a0) / slice));
      const b = dx * vx + dy * vy;
      lo[i] = Math.min(lo[i], b);
      hi[i] = Math.max(hi[i], b);
    }
    const mid = new Float32Array(nS);
    const half = new Float32Array(nS);
    for (let i = 0; i < nS; i++) {
      let m = 0;
      let h = 0;
      let wsum = 0;
      for (let j = Math.max(0, i - 2); j <= Math.min(nS - 1, i + 2); j++) {
        if (!Number.isFinite(lo[j])) continue;
        const wt = 3 - Math.abs(i - j);
        m += ((lo[j] + hi[j]) / 2) * wt;
        h += ((hi[j] - lo[j]) / 2 + sp * 0.5) * wt;
        wsum += wt;
      }
      mid[i] = wsum ? m / wsum : NaN;
      half[i] = wsum ? h / wsum : 0;
    }

    // Great peaks along the spine, each standing at the area's south side there and about as
    // tall as the area is wide, a little apart so they overlap into one crest.
    const spots: { x: number; y: number; h: number; w: number; c: number }[] = [];
    let a = a0 + r() * sp * 0.6;
    while (a <= a1) {
      const i = Math.min(nS - 1, Math.max(0, Math.floor((a - a0) / slice)));
      const hw = half[i];
      if (!Number.isNaN(mid[i]) && hw > 0) {
        const px = mx + ux * a + vx * mid[i];
        const py = my + uy * a + vy * mid[i];
        // How far south the area reaches from the spine, seen from the south.
        const south = hw * Math.abs(vy) * 0.85;
        const crest = Math.min(1, Math.max(0, 0.5 + fbm(noise, a / Math.max(sp * 4, hw * 3), ai * 7.1, 2) * 1.2));
        const h = Math.max(sp * 1.2, (hw * Math.abs(vy) + hw * 0.9) * (0.8 + crest * 0.55) * (0.92 + r() * 0.16));
        const w = Math.max(sp * 1, h * (0.62 + r() * 0.16));
        const x = px + (r() - 0.5) * w * 0.2;
        const y = py + south;
        spots.push({ x, y, h, w, c: cellAt(g, px, py) });
        // A high summit has a lower shoulder against it, in front, to one side.
        if (crest > 0.65 && h > sp * 3) {
          const side = r() < 0.5 ? -1 : 1;
          const sh = h * (0.4 + r() * 0.15);
          spots.push({ x: x + side * w * (0.55 + r() * 0.25), y: y + h * 0.06, h: sh, w: sh * (0.7 + r() * 0.2), c: cellAt(g, px, py) });
        }
        a += Math.max(sp * 1.2, w * (0.85 + r() * 0.35));
      } else a += slice;
    }
    // A few small peaks along the foot, on the south side.
    for (const c of list) {
      let southEdge = false;
      for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1] && !southEdge; k++) {
        const n = across(g, g.cellEdges[k], c);
        if (n >= 0 && !isM(n) && g.centers[n * 2 + 1] > g.centers[c * 2 + 1] + sp * 0.3) southEdge = true;
      }
      if (!southEdge || r() > 0.08) continue;
      const h = sp * (0.7 + r() * 0.5);
      spots.push({ x: g.centers[c * 2] + (r() - 0.5) * sp * 0.5, y: g.centers[c * 2 + 1] + sp * (0.15 + r() * 0.2), h, w: h * (0.75 + r() * 0.2), c });
    }
    spots.sort((p, q) => p.y - q.y || p.x - q.x);
    const peaks = spots.map((s, i) => peakAt(s.c, s.x, s.y, s.h, s.w, mixSeed(seed, 0x9e37 + ai * 977 + i)));

    // The ground: the area's outline, traced as a coast is (filled even-odd: land inside it that is not mountains is a hole).
    // (One shape per polygon was tried: with thousands of them, building the path took seconds.)
    const mask = new Uint8Array(N);
    for (const c of list) mask[c] = 1;
    const ground = new Path2D();
    const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const o of buildCoast(g, mask, noisy).fill) {
      ground.moveTo(o[0], o[1]);
      for (let i = 2; i < o.length; i += 2) {
        ground.lineTo(o[i], o[i + 1]);
        box[0] = Math.min(box[0], o[i]);
        box[1] = Math.min(box[1], o[i + 1]);
        box[2] = Math.max(box[2], o[i]);
        box[3] = Math.max(box[3], o[i + 1]);
      }
      ground.closePath();
    }
    for (const p of peaks) {
      box[0] = Math.min(box[0], p.box[0]);
      box[1] = Math.min(box[1], p.box[1]);
      box[2] = Math.max(box[2], p.box[2]);
      box[3] = Math.max(box[3], p.box[3]);
    }
    return { box, cells: Int32Array.from(list), ground, peaks };
  }

  /** A peak standing at (x, y), h tall and 2w wide at its foot. */
  function peakAt(c: number, x: number, y: number, h: number, w: number, key: number): RangePeak {
    const r = rng(key);
    const apex: Pt = [x + (r() - 0.5) * w * 0.25, y - h];
    const L: Pt = [x - w, y + w * 0.06];
    const R: Pt = [x + w * (0.92 + r() * 0.16), y + w * 0.05];
    const D: Pt = [x + w * (0.1 + r() * 0.25), y + w * 0.1];
    // Jagged slopes and ridge (rock, not a smooth triangle).
    const west: Pt[] = [L];
    displace(r, L, apex, 0.12, 4, west);
    const east: Pt[] = [apex];
    displace(r, apex, R, 0.1, 4, east);
    const ridge: Pt[] = [apex];
    displace(r, apex, D, 0.16, 4, ridge);
    const bottomW: Pt[] = [D, [x - w * 0.4, y + w * 0.13], L];
    const bottomE: Pt[] = [R, [x + w * 0.6, y + w * 0.12], D];
    // The foot: a ragged edge a little below the faces.
    const skirt = new Path2D();
    const rag: Pt[] = [L];
    for (let k = 1; k < 7; k++) {
      const t = k / 7;
      rag.push([L[0] + (R[0] - L[0]) * t + (r() - 0.5) * w * 0.08, y + w * (0.12 + 0.06 * Math.sin(Math.PI * t) + r() * 0.08)]);
    }
    poly(skirt, [...rag, R, apex]);
    const lit = new Path2D();
    poly(lit, [...west, ...ridge.slice(1), ...bottomW.slice(1)]);
    const shade = new Path2D();
    poly(shade, [...east, ...bottomE.slice(1), ...ridge.slice(0, -1).reverse()]);
    const edge = new Path2D();
    line(edge, [...west, ...east.slice(1)]);
    const ridgePath = new Path2D();
    line(ridgePath, ridge);
    // The land it stands in front of grows no plants (they would be drawn over it).
    const outline = [...west, ...east.slice(1), D];
    let bx0 = Infinity;
    let by0 = Infinity;
    let bx1 = -Infinity;
    let by1 = -Infinity;
    for (const [px, py] of outline) {
      bx0 = Math.min(bx0, px);
      by0 = Math.min(by0, py);
      bx1 = Math.max(bx1, px);
      by1 = Math.max(by1, py);
    }
    cellsNear(g, (bx0 + bx1) / 2, (by0 + by1) / 2, Math.hypot(bx1 - bx0, by1 - by0) / 2, (n) => {
      if (!under[n] && land[n] && inside(outline, g.centers[n * 2], g.centers[n * 2 + 1])) under[n] = 1;
    });
    // Creases down the lit face, toward the east, as the faces of those maps are folded.
    const creases = new Path2D();
    const nCrease = h > sp * 3 ? 2 + Math.floor(r() * 3) : 1;
    for (let k = 0; k < nCrease; k++) {
      const from = west[Math.round((0.2 + r() * 0.6) * (west.length - 1))];
      const len = h * (0.2 + r() * 0.3);
      const to: Pt = [from[0] + len * 0.5, from[1] + len * 0.86];
      // Kept on the lit face: no further east than the ridge at that height.
      const ridgeX = apex[0] + ((D[0] - apex[0]) * (to[1] - apex[1])) / (D[1] - apex[1] || 1);
      if (to[0] > ridgeX - w * 0.06) to[0] = ridgeX - w * 0.06;
      const pts: Pt[] = [from];
      displace(r, from, to, 0.2, 3, pts);
      line(creases, pts);
    }
    // Hatching on the shaded face, from the east slope down toward the foot.
    const gap = Math.max(HATCH_MIN * sp, w * 2 * HATCH_SHARE);
    const hatch: Path2D[] = Array.from({ length: RANGE_HATCH_TIERS }, () => new Path2D());
    const n = Math.max(2, Math.round(Math.hypot(R[0] - apex[0], R[1] - apex[1]) / gap));
    for (let k = 1; k < n; k++) {
      const t = k / n;
      const p: Pt = [apex[0] + (R[0] - apex[0]) * t, apex[1] + (R[1] - apex[1]) * t];
      const q: Pt = [D[0] + (R[0] - D[0]) * t, D[1] + (R[1] - D[1]) * t];
      const tier = k % 4 === 0 ? 0 : k % 2 === 0 ? 1 : 2;
      hatch[tier].moveTo(p[0], p[1]);
      hatch[tier].lineTo(p[0] + (q[0] - p[0]) * (0.6 + r() * 0.38), p[1] + (q[1] - p[1]) * (0.6 + r() * 0.38));
    }
    return { cell: c, w, gap, box: [L[0] - w * 0.1, apex[1] - w * 0.1, R[0] + w * 0.1, y + w * 0.3], skirt, lit, shade, edge, ridge: ridgePath, creases, hatch };
  }

  return { masses, lines, count: cells.length, under };
}

/** Whether (x, y) is inside a polygon (even-odd). */
function inside(pts: Pt[], x: number, y: number) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[j];
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) hit = !hit;
  }
  return hit;
}

function poly(p: Path2D, pts: Pt[]) {
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
  p.closePath();
}

function line(p: Path2D, pts: Pt[]) {
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
}

// ------------------------------------------------------------------ colors

const hex = (c: string): [number, number, number] => {
  const m = /^#([0-9a-f]{6})$/i.exec(c);
  if (!m) return [168, 160, 120];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: [number, number, number], b: [number, number, number], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t)) as [number, number, number];
const css = ([r, g, b]: [number, number, number], alpha = 1) => (alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`);

/** Rock on the painterly map, lit and in shade, mixed with the biome's color under each face (Caleb: mountains colored by biome). */
const ROCK_LIT: [number, number, number] = [222, 204, 160];
const ROCK_SHADE: [number, number, number] = [128, 108, 82];
const ROCK_INK: [number, number, number] = [62, 50, 36];
const colorCache = new Map<string, { lit: string; ground: string; shade: string; foot: string; hatch: string; ink: string }>();

/** A mountain's colors on the painterly map, from the biome color under a face. */
export function rangeColors(biomeColor: string) {
  const hit = colorCache.get(biomeColor);
  if (hit) return hit;
  const b = hex(biomeColor);
  const lit = mix(b, ROCK_LIT, 0.6);
  const shade = mix(mix(b, ROCK_SHADE, 0.62), [0, 0, 0], 0.08);
  const out = {
    lit: css(lit),
    ground: css(mix(lit, shade, 0.45)),
    shade: css(shade),
    foot: css(mix(b, ROCK_SHADE, 0.3), 0.55),
    hatch: css(mix(shade, ROCK_INK, 0.55), 0.55),
    ink: css(mix(shade, ROCK_INK, 0.75), 0.9),
  };
  colorCache.set(biomeColor, out);
  return out;
}
