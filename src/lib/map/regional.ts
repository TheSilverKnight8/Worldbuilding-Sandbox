import { newId } from '../ids';
import { mixSeed } from '../rng';
import { REGION_LAYERS, type Cliff, type MapInfo, type PlacedIcon, type RegionLayer, type River, type Road } from '../world/types';
import { borderLine, type Pt } from './borders';
import { cellOutline } from './cells';
import { snapCliff } from './cliffs';
import { fbm, gradientNoise } from './generate';
import { DEFAULT_CELLS, across, cellAt, cellsNear, generateGraph, mapUnitsFor, type Graph } from './graph';
import { NoisyEdges } from './noisy';
import { riverShapes, snapLine } from './rivers';
import { ELEVATION_MAX, KINDS, computeHeights, footOffset } from './terrain';

// A regional map (format 14, Caleb): a box of the world map made again on finer polygons, with
// finer detail made up where the world map has none. It is made once, when Caleb keeps it, and
// stands on its own after that (world map changes do not reach it).
//
// What comes over (the plan Caleb agreed): land and coast, lakes, biomes, regions and elevation,
// read through the world map's shapes as drawn (its wiggly edges), with a finer wiggle of their
// own; the world's mountains as mountain areas, about their real size; hills, volcanoes,
// plateaus, waterfalls and settlements as icons, with their entry links; rivers, cliffs, roads
// and maritime routes, fitted to the new polygons. Text and decorations do not come over, and
// plants come from the biomes.

/** A box on the world map, in its map units. */
export interface RegionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The world map as a regional map is made from it. */
export interface RegionSource {
  map: MapInfo;
  data: { graph: Graph; land: Uint8Array; biome: Uint8Array; elevation: Int16Array; regions: Record<RegionLayer, Uint16Array> };
}

/** The smallest a regional map may be, on each side (the same as any map). */
export const REGIONAL_KM_MIN = 10;
/** How much longer than wide a regional map may be (the same as any map). */
const MAX_ASPECT = 4;

/** A box's real size. */
export function boxKm(world: MapInfo, box: RegionBox) {
  const k = world.widthKm / world.width;
  return { widthKm: box.width * k, heightKm: box.height * k };
}

/** Why a box cannot be made into a regional map, or null if it can. */
export function checkBox(world: MapInfo, box: RegionBox): string | null {
  const { widthKm, heightKm } = boxKm(world, box);
  if (Math.min(widthKm, heightKm) < REGIONAL_KM_MIN) return `A regional map is at least ${REGIONAL_KM_MIN} km on each side.`;
  if (Math.max(widthKm, heightKm) > Math.min(widthKm, heightKm) * MAX_ASPECT) return `A regional map is at most ${MAX_ASPECT} times as long as it is wide.`;
  return null;
}

/** What a regional map is made of, before it is kept. */
export interface RegionalMade {
  widthKm: number;
  heightKm: number;
  width: number;
  height: number;
  seed: number;
  graph: Graph;
  land: Uint8Array;
  biome: Uint8Array;
  elevation: Int16Array;
  regions: Record<RegionLayer, Uint16Array>;
  /** The mountain areas: 1 where a polygon is mountains. */
  mountains: Uint8Array;
  icons: PlacedIcon[];
  rivers: River[];
  cliffs: Cliff[];
  roads: Road[];
}

/** How far the finer detail moves borders, and how wide its wiggles are, in the regional map's polygon spacings. */
const WIGGLE_REACH = 1.8;
const WIGGLE_SPAN = 7;
/** A mountain icon's foot on the ground, as a share of its width: half as wide as the drawing, and its depth. */
const FOOT_HALF_WIDTH = 0.5;
const FOOT_HALF_DEPTH = 0.32;
/** How much wider rivers are drawn on a regional map than on the world map, at most (they grow with the zoom's square root). */
const RIVER_WIDEN_MAX = 3;

/** Makes a regional map of `box` on the world map. The same box and seed give the same map. */
export function makeRegional(world: RegionSource, box: RegionBox, seed: number): RegionalMade {
  const wm = world.map;
  const wd = world.data;
  const wg = wd.graph;
  const { widthKm, heightKm } = boxKm(wm, box);
  const units = mapUnitsFor(widthKm, heightKm);
  const W = units.width;
  const H = units.height;
  // Regional map units per world map unit.
  const z = W / box.width;
  const g = generateGraph(W, H, DEFAULT_CELLS, seed);
  const sp = g.spacing;
  const N = g.cellCount;
  const toWorld = (x: number, y: number): Pt => [Math.max(0, Math.min(wg.width, box.x + x / z)), Math.max(0, Math.min(wg.height, box.y + y / z))];
  const toRegional = (x: number, y: number): Pt => [(x - box.x) * z, (y - box.y) * z];

  // The world polygon a point is in, as the world map draws it (with its wiggly edges).
  const wNoisy = new NoisyEdges(wg, wm.seed);
  const drawnCell = drawnCellFinder(wg, wNoisy);

  // The finer detail: points are moved a little by smooth noise before the world map is read
  // there, so borders wiggle at the regional map's own scale.
  const nx = gradientNoise(mixSeed(seed, 11));
  const ny = gradientNoise(mixSeed(seed, 12));
  const nh = gradientNoise(mixSeed(seed, 13));
  const mx = gradientNoise(mixSeed(seed, 14));
  const my = gradientNoise(mixSeed(seed, 15));
  const f = 1 / (sp * WIGGLE_SPAN);
  const reach = sp * WIGGLE_REACH * 2;

  // The world's ground as its mountains leave it (hills, volcanoes, plateaus and cliffs come over
  // as themselves and shape the regional map's ground there as they do on the world map).
  const worldMountains = wm.icons.filter((i) => i.kind === 'mountain');
  const wHeights = computeHeights(wg, wd.land, wd.elevation, worldMountains);
  const wsp = wg.spacing;
  const sigma2 = (wsp * 0.55) ** 2;
  const heightAt = (x: number, y: number) => {
    let sw = 0;
    let sh = 0;
    cellsNear(wg, x, y, wsp * 1.6, (c) => {
      const dx = wg.centers[c * 2] - x;
      const dy = wg.centers[c * 2 + 1] - y;
      const w = Math.exp(-(dx * dx + dy * dy) / sigma2);
      sw += w;
      sh += w * (wd.land[c] ? wHeights[c] : 0);
    });
    if (sw > 1e-9) return sh / sw;
    const c = cellAt(wg, x, y);
    return c >= 0 && wd.land[c] ? wHeights[c] : 0;
  };

  // Each mountain's foot, in regional units (only those reaching into the box).
  const feet = worldMountains
    .map((i) => {
      const [cx, cy] = toRegional(i.x, i.y - i.size * 0.22);
      return { cx, cy, rx: i.size * FOOT_HALF_WIDTH * z, ry: i.size * FOOT_HALF_DEPTH * z };
    })
    .filter((m) => m.cx + m.rx > -reach && m.cx - m.rx < W + reach && m.cy + m.ry > -reach && m.cy - m.ry < H + reach);

  const land = new Uint8Array(N);
  const biome = new Uint8Array(N);
  const elevation = new Int16Array(N);
  const mountains = new Uint8Array(N);
  const regions = {} as Record<RegionLayer, Uint16Array>;
  for (const l of REGION_LAYERS) regions[l] = new Uint16Array(N);
  for (let c = 0; c < N; c++) {
    const x = g.centers[c * 2];
    const y = g.centers[c * 2 + 1];
    const qx = x + reach * fbm(nx, x * f, y * f, 3);
    const qy = y + reach * fbm(ny, x * f, y * f, 3);
    const [wx, wy] = toWorld(qx, qy);
    const wc = drawnCell(wx, wy);
    if (wc < 0 || !wd.land[wc]) continue;
    land[c] = 1;
    biome[c] = wd.biome[wc];
    for (const l of REGION_LAYERS) regions[l][c] = wd.regions[l][wc];
    const h = heightAt(wx, wy);
    // Finer rises and dips, more in high ground than on plains.
    const rough = fbm(nh, x * f * 1.6, y * f * 1.6, 4) * (30 + h * 0.12);
    elevation[c] = Math.round(Math.max(0, Math.min(ELEVATION_MAX, h + rough)));
    // Mountain areas: within a world mountain's foot, read with a wiggle of their own so the foot is ragged.
    const ux = x + reach * 0.8 * fbm(mx, x * f * 1.3, y * f * 1.3, 3);
    const uy = y + reach * 0.8 * fbm(my, x * f * 1.3, y * f * 1.3, 3);
    for (const m of feet) {
      const dx = (ux - m.cx) / m.rx;
      const dy = (uy - m.cy) / m.ry;
      if (dx * dx + dy * dy <= 1) {
        mountains[c] = 1;
        break;
      }
    }
  }

  // Cliffs first, so rivers over them run down their faces.
  const cliffs: Cliff[] = [];
  for (const cl of wm.cliffs) {
    if (cl.vertices.length < 2) continue;
    const line = borderLine(wg, wNoisy, cl.vertices).pts.map(([x, y]) => toRegional(x, y));
    for (const piece of clipLine(line, W, H)) {
      if (lineLength(piece) < sp * 1.5) continue;
      const path = snapCliff(g, land, piece);
      if (path) cliffs.push({ id: newId(), vertices: path, meters: cl.meters });
    }
  }

  // Rivers: the rivers others join first, so the ones joining them meet them again.
  const rivers: River[] = [];
  const shapes = riverShapes(wm.rivers, wg, wNoisy);
  const own = new Map(wm.rivers.map((r) => [r.id, r]));
  const depth = riverDepths(shapes);
  const order = shapes.map((_, i) => i).sort((a, b) => depth[a] - depth[b]);
  const widen = Math.min(RIVER_WIDEN_MAX, Math.max(1, Math.sqrt(z))) * (sp / wsp);
  for (const i of order) {
    const s = shapes[i];
    const line = s.pts.map(([x, y]) => toRegional(x, y));
    for (const piece of clipLine(line, W, H)) {
      if (lineLength(piece) < sp * 1.5) continue;
      const path = snapLine(g, land, piece, rivers, sp * 0.6, cliffs);
      if (path) rivers.push({ id: newId(), vertices: path, width: (own.get(s.id)?.width ?? wsp * 0.2) * widen });
    }
  }

  // Roads: those drawn on polygons run through the regional map's polygon middles along the same
  // line; freehand roads and maritime routes keep their points. Stretches set by hand stay on the world map.
  const roads: Road[] = [];
  for (const r of wm.roads) {
    const onPolygons = !r.water && r.points.every(([x, y]) => {
      const c = cellAt(wg, x, y);
      return c >= 0 && Math.abs(wg.centers[c * 2] - x) < 1e-3 && Math.abs(wg.centers[c * 2 + 1] - y) < 1e-3;
    });
    const line = r.points.map(([x, y]) => toRegional(x, y));
    for (const piece of clipLine(line, W, H)) {
      const points = onPolygons ? throughMiddles(g, piece) : piece;
      if (points.length < 2) continue;
      roads.push({ id: newId(), points, ...(r.water ? { water: true as const } : {}) });
    }
  }

  // Icons: settlements, hills, volcanoes, plateaus and waterfalls, and any icon linked to an
  // entry (a node), one per polygon in its middle, as when placed by hand. Mountains became areas.
  const icons: PlacedIcon[] = [];
  const taken = new Set<number>();
  for (const i of wm.icons) {
    const info = KINDS[i.kind];
    if (i.kind === 'mountain') continue;
    if (info.group === 'plants' && !i.entry) continue;
    // Settlements keep their fixed size; the others keep their size beside the polygons.
    const size = info.group === 'settlements' ? i.size : (i.size / wsp) * sp;
    const [px, py] = toRegional(i.x, i.y - footOffset(i.kind, i.size, wsp));
    if (px < 0 || py < 0 || px > W || py > H) continue;
    if (info.group === 'plants') {
      const [fx, fy] = toRegional(i.x, i.y);
      icons.push({ ...i, id: newId(), x: fx, y: fy, size });
      continue;
    }
    let c = cellAt(g, px, py);
    if (c < 0) continue;
    // On land (but a waterfall), and alone on its polygon: the nearest polygon that is, if this one is not.
    const ok = (n: number) => !taken.has(n) && (info.group === 'water' || !!land[n]);
    if (!ok(c)) {
      let best = -1;
      let bd = Infinity;
      cellsNear(g, px, py, sp * 2.5, (n) => {
        const d = Math.hypot(g.centers[n * 2] - px, g.centers[n * 2 + 1] - py);
        if (ok(n) && d < bd) {
          bd = d;
          best = n;
        }
      });
      if (best < 0) continue;
      c = best;
    }
    taken.add(c);
    icons.push({ ...i, id: newId(), x: g.centers[c * 2], y: g.centers[c * 2 + 1] + footOffset(i.kind, size, sp), size });
  }

  return { widthKm, heightKm, width: W, height: H, seed, graph: g, land, biome, elevation, regions, mountains, icons, rivers, cliffs, roads };
}

// ------------------------------------------------------------------ helpers

/** The polygon of `g` a point is in, as drawn (its noisy edges), not just the nearest middle. */
function drawnCellFinder(g: Graph, noisy: NoisyEdges) {
  const outlines = new Map<number, number[]>();
  const outline = (c: number) => {
    let o = outlines.get(c);
    if (!o) {
      o = cellOutline(g, noisy, c);
      outlines.set(c, o);
    }
    return o;
  };
  return (x: number, y: number) => {
    const c = cellAt(g, x, y);
    if (c < 0 || inPolygon(outline(c), x, y)) return c;
    for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1]; k++) {
      const n = across(g, g.cellEdges[k], c);
      if (n >= 0 && inPolygon(outline(n), x, y)) return n;
    }
    return c;
  };
}

/** Whether (x, y) is inside a polygon given as x, y pairs. */
function inPolygon(poly: number[], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i];
    const yi = poly[i + 1];
    const xj = poly[j];
    const yj = poly[j + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A line cut to the box [0, W] × [0, H]: the parts of it inside, each from where it comes in to where it goes out. */
export function clipLine(pts: Pt[], W: number, H: number): Pt[][] {
  const out: Pt[][] = [];
  let cur: Pt[] | null = null;
  for (let i = 1; i < pts.length; i++) {
    const s = clipSegment(pts[i - 1], pts[i], W, H);
    if (!s) {
      if (cur) out.push(cur);
      cur = null;
      continue;
    }
    const [t0, t1, a, b] = s;
    if (!cur || t0 > 0) {
      if (cur) out.push(cur);
      cur = [a];
    }
    cur.push(b);
    if (t1 < 1) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  return out.filter((p) => p.length >= 2);
}

/** The part of segment a–b inside the box (Liang and Barsky's method): where it starts and ends along the segment, and those points. */
function clipSegment(a: Pt, b: Pt, W: number, H: number): [number, number, Pt, Pt] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const p = [-dx, dx, -dy, dy];
  const q = [a[0], W - a[0], a[1], H - a[1]];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return null;
      continue;
    }
    const r = q[i] / p[i];
    if (p[i] < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }
  return [t0, t1, [a[0] + dx * t0, a[1] + dy * t0], [a[0] + dx * t1, a[1] + dy * t1]];
}

const lineLength = (pts: Pt[]) => {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return s;
};

/** The polygon middles a line passes, in order, each once. */
function throughMiddles(g: Graph, pts: Pt[]): Pt[] {
  const step = g.spacing * 0.4;
  const seq: number[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[Math.min(pts.length - 1, i + 1)];
    const n = i === pts.length - 1 ? 1 : Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let j = 0; j < n; j++) {
      const c = cellAt(g, ax + ((bx - ax) * j) / n, ay + ((by - ay) * j) / n);
      if (c < 0 || c === seq[seq.length - 1]) continue;
      // Passing a polygon again cuts out the loop between.
      if (seen.has(c)) {
        const at = seq.lastIndexOf(c);
        for (const u of seq.splice(at + 1)) seen.delete(u);
        continue;
      }
      seen.add(c);
      seq.push(c);
    }
  }
  return seq.map((c) => [g.centers[c * 2], g.centers[c * 2 + 1]]);
}

/** How many rivers down each river joins before it reaches its own mouth (0 for a river that joins none). */
function riverDepths(shapes: { vertices: number[] }[]): number[] {
  const into = shapes.map((s, a) => {
    const mouth = s.vertices[s.vertices.length - 1];
    return shapes.findIndex((o, b) => b !== a && o.vertices.indexOf(mouth) >= 0 && o.vertices.indexOf(mouth) < o.vertices.length - 1);
  });
  return shapes.map((_, i) => {
    let d = 0;
    for (let j = into[i]; j >= 0 && d < 50; j = into[j]) d++;
    return d;
  });
}
