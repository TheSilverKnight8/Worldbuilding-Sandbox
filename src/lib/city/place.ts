import { slotLooks } from '../map/biomes';
import { across, cellAt, type Graph } from '../map/graph';
import { nodesOf } from '../map/nodes';
import { DEFAULT_ROOF, KINDS, computeHeights, iconCell } from '../map/terrain';
import type { CityWater, IconSet, MapInfo, PlacedIcon, SettlementKind, WorldDoc } from '../world/types';

// A city map's starting point (format 15, Caleb): the settlement's place on the world map, and
// what lies round it there. A town and its fields cover a few km, while a polygon of the world
// map is tens of km across (about 27 on the default 4,000 by 3,000 km world), with the settlement
// in its middle and coasts and rivers along its edges: so the water is not taken at its true
// distance. Each coast, lake or river touching the settlement's polygon is offered instead, to be
// brought to the town on the side it is on (Caleb: chosen when the city map is made).

/** The world map's data a city map needs. */
export interface WorldMapData {
  graph: Graph;
  land: Uint8Array;
  biome: Uint8Array;
  elevation: Int16Array;
}

/** Water that can be brought to the town, with words for it. */
export interface WaterChoice extends CityWater {
  label: string;
}

/** What a city map is laid out from, read from the world map and the settlement entry. */
export interface CityPlace {
  /** The settlement's place on the world map (its first node there), and the polygon it is in. */
  x: number;
  y: number;
  cell: number;
  /** Its kind: its icon's on the world map, or a town when its node is text. */
  kind: SettlementKind;
  /** Its population: the entry's, or the usual for its kind when none is given. */
  population: number;
  populationGiven: boolean;
  /** Each coast, lake or river touching its polygon. */
  water: WaterChoice[];
  /** The compass directions of the roads leading out of it on the world map, in degrees. */
  roads: number[];
  /** The ground: its height there, which way it rises and by how much across the polygon, and whether there are hills or mountains round it. */
  height: number;
  rise: { toward: number; meters: number };
  hilly: boolean;
  /** Colors for the painterly look: the ground (its biome's) and the roofs (its icon's). */
  groundColor: string | null;
  roofColor: string;
  /** Meters per world map unit, and the world map's polygons' size across in meters. */
  metersPerUnit: number;
  spacingMeters: number;
  /** The plants of its biome (woods round a town in a forest, few fields in a desert), or null with no biome. */
  plants: IconSet | null;
}

/**
 * The population a settlement is laid out for when its entry gives none, by its kind on the world
 * map. The builder's picks, not Caleb's (a population on the entry overrides them): a castle is the
 * castle with the village round it; ruins are laid out as the town they were.
 */
export const KIND_POPULATION: Record<SettlementKind, number> = {
  farm: 15,
  village: 250,
  town: 2500,
  city: 12000,
  'walled-city': 15000,
  castle: 600,
  port: 5000,
  ruins: 2500,
};

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** A compass direction in words. */
export const compassWord = (deg: number) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

/** The compass direction (0 north, 90 east) from (x0, y0) toward (x1, y1), in degrees. */
export const compassOf = (x0: number, y0: number, x1: number, y1: number) => ((Math.atan2(x1 - x0, -(y1 - y0)) * 180) / Math.PI + 360) % 360;

/** The mean of compass directions (weighted), in degrees. */
function meanDirection(dirs: { deg: number; w: number }[]) {
  let sx = 0;
  let sy = 0;
  for (const d of dirs) {
    const r = (d.deg * Math.PI) / 180;
    sx += Math.sin(r) * d.w;
    sy += Math.cos(r) * d.w;
  }
  return ((Math.atan2(sx, sy) * 180) / Math.PI + 360) % 360;
}

/** The settlement's first node on the world map: an icon if it has one there, else text. */
function nodeOf(map: MapInfo, entryId: string): { x: number; y: number; icon: PlacedIcon | null } | null {
  const icon = map.icons.find((i) => i.entry === entryId && KINDS[i.kind].group === 'settlements') ?? map.icons.find((i) => i.entry === entryId);
  if (icon) return { x: icon.x, y: icon.y, icon };
  const spot = nodesOf(map, entryId)[0];
  return spot ? { x: spot.x, y: spot.y, icon: null } : null;
}

/** Whether a settlement is placed on the world map (a city map needs its place: Caleb). */
export const isPlaced = (doc: WorldDoc, entryId: string) => !!doc.map && !!nodeOf(doc.map, entryId);

/** Which water cells are sea: those joined to the map's edge (or, when none is, the largest body of water); the rest are lakes. */
function seaOf(g: Graph, land: Uint8Array, start: number): boolean {
  const seen = new Uint8Array(g.cellCount);
  const stack = [start];
  seen[start] = 1;
  let size = 0;
  let edge = false;
  while (stack.length) {
    const c = stack.pop()!;
    size++;
    for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1]; k++) {
      const n = across(g, g.cellEdges[k], c);
      if (n < 0) {
        edge = true;
        continue;
      }
      if (!land[n] && !seen[n]) {
        seen[n] = 1;
        stack.push(n);
      }
    }
  }
  if (edge) return true;
  // No water reaches the edge: the largest body is the sea.
  let water = 0;
  for (let c = 0; c < g.cellCount; c++) if (!land[c]) water++;
  return size * 2 >= water;
}

/** A river's width in meters at a city map, from its width on the world map (drawn far wider than true, as maps are): the builder's scale. */
const riverMeters = (drawn: number, spacing: number) => Math.max(6, Math.min(400, 40 * (drawn / (spacing * 0.2))));

/** What a city map for this settlement is laid out from, or null if it is not on the world map. */
export function cityPlace(doc: WorldDoc, data: WorldMapData, entryId: string): CityPlace | null {
  const map = doc.map;
  const entry = doc.records[entryId];
  if (!map || !entry) return null;
  const node = nodeOf(map, entryId);
  if (!node) return null;
  const g = data.graph;
  const cell = node.icon ? iconCell(g, node.icon) : cellAt(g, node.x, node.y);
  if (cell < 0) return null;
  const ix = g.centers[cell * 2];
  const iy = g.centers[cell * 2 + 1];
  const kind: SettlementKind = node.icon && KINDS[node.icon.kind].group === 'settlements' ? (node.icon.kind as SettlementKind) : 'town';
  const given = entry.fields.population;
  const populationGiven = typeof given === 'number' && Number.isFinite(given) && given > 0;
  const population = populationGiven ? Math.round(given as number) : KIND_POPULATION[kind];

  // Coasts and lake shores: the polygon's edges with water across them, by body of water.
  const bodies = new Map<string, { kind: 'sea' | 'lake'; dirs: { deg: number; w: number }[] }>();
  const seaCache = new Map<number, boolean>();
  for (let k = g.cellEdgeStart[cell]; k < g.cellEdgeStart[cell + 1]; k++) {
    const e = g.cellEdges[k];
    const n = across(g, e, cell);
    if (n < 0 || data.land[n]) continue;
    let sea = seaCache.get(n);
    if (sea === undefined) {
      sea = seaOf(g, data.land, n);
      seaCache.set(n, sea);
    }
    const v0 = g.edges[e * 4];
    const v1 = g.edges[e * 4 + 1];
    const mx = (g.vertices[v0 * 2] + g.vertices[v1 * 2]) / 2;
    const my = (g.vertices[v0 * 2 + 1] + g.vertices[v1 * 2 + 1]) / 2;
    const len = Math.hypot(g.vertices[v0 * 2] - g.vertices[v1 * 2], g.vertices[v0 * 2 + 1] - g.vertices[v1 * 2 + 1]);
    const key = sea ? 'sea' : `lake`;
    if (!bodies.has(key)) bodies.set(key, { kind: sea ? 'sea' : 'lake', dirs: [] });
    bodies.get(key)!.dirs.push({ deg: compassOf(ix, iy, mx, my), w: len });
  }
  const water: WaterChoice[] = [];
  for (const b of bodies.values()) {
    const side = Math.round(meanDirection(b.dirs));
    water.push({ kind: b.kind, side, label: `${b.kind === 'sea' ? 'The coast' : 'A lake shore'} to the ${compassWord(side)}` });
  }

  // Rivers along the polygon's edges: the side they are on, the way they run, and their width.
  const corners = new Set<number>();
  for (let k = g.cellEdgeStart[cell]; k < g.cellEdgeStart[cell + 1]; k++) {
    const e = g.cellEdges[k];
    corners.add(g.edges[e * 4]);
    corners.add(g.edges[e * 4 + 1]);
  }
  for (const r of map.rivers) {
    const touch: number[] = [];
    for (let i = 1; i < r.vertices.length; i++) if (corners.has(r.vertices[i - 1]) && corners.has(r.vertices[i])) touch.push(i);
    if (!touch.length) continue;
    const a = r.vertices[touch[0] - 1];
    const b = r.vertices[touch[touch.length - 1]];
    const ax = g.vertices[a * 2];
    const ay = g.vertices[a * 2 + 1];
    const bx = g.vertices[b * 2];
    const by = g.vertices[b * 2 + 1];
    const side = Math.round(compassOf(ix, iy, (ax + bx) / 2, (ay + by) / 2));
    const flow = Math.round(compassOf(ax, ay, bx, by));
    // Its width there, narrowing toward its source as it is drawn.
    const t = touch[0] / Math.max(1, r.vertices.length - 1);
    const width = Math.round(riverMeters(r.width * (0.25 + 0.75 * Math.pow(t, 0.7)), g.spacing));
    water.push({ kind: 'river', side, flow, width, label: `A river to the ${compassWord(side)}, running ${compassWord(flow)}` });
  }

  // Roads leading out: where the world map's roads (not maritime routes) go from here.
  const roads: number[] = [];
  const near = g.spacing * 0.6;
  for (const road of map.roads) {
    if (road.water) continue;
    const pts = road.points;
    for (let i = 0; i < pts.length; i++) {
      if (Math.hypot(pts[i][0] - node.x, pts[i][1] - node.y) > near && Math.hypot(pts[i][0] - ix, pts[i][1] - iy) > near) continue;
      for (const j of [i - 1, i + 1]) {
        // The first point along the road far enough away gives its way out.
        let k = j;
        while (k >= 0 && k < pts.length && Math.hypot(pts[k][0] - pts[i][0], pts[k][1] - pts[i][1]) < near) k += j > i ? 1 : -1;
        if (k < 0 || k >= pts.length) continue;
        const deg = compassOf(pts[i][0], pts[i][1], pts[k][0], pts[k][1]);
        if (!roads.some((d) => Math.abs(((d - deg + 540) % 360) - 180) < 25)) roads.push(Math.round(deg));
      }
    }
  }

  // The ground: its height here, and which way it rises toward the polygons round it.
  const heights = computeHeights(g, data.land, data.elevation, map.icons, map.cliffs);
  const height = data.land[cell] ? heights[cell] : 0;
  let gx = 0;
  let gy = 0;
  let count = 0;
  let hilly = false;
  for (let k = g.cellEdgeStart[cell]; k < g.cellEdgeStart[cell + 1]; k++) {
    const n = across(g, g.cellEdges[k], cell);
    if (n < 0 || !data.land[n]) continue;
    const dx = g.centers[n * 2] - ix;
    const dy = g.centers[n * 2 + 1] - iy;
    const d = Math.hypot(dx, dy) || 1;
    gx += ((heights[n] - height) * dx) / d;
    gy += ((heights[n] - height) * dy) / d;
    count++;
  }
  for (const i of map.icons) {
    if (i.kind !== 'hill' && i.kind !== 'mountain' && i.kind !== 'volcano' && i.kind !== 'plateau') continue;
    if (Math.hypot(i.x - ix, i.y - iy) < g.spacing * 1.6) hilly = true;
  }
  const meters = count ? Math.hypot(gx, gy) / count : 0;
  const rise = { toward: meters > 0 ? Math.round(compassOf(0, 0, gx, gy)) : 0, meters: Math.round(meters) };

  const looks = slotLooks(doc, map);
  const look = data.land[cell] ? looks[data.biome[cell]] : null;
  const groundColor = look?.color ?? null;
  const roofColor = node.icon?.color ?? DEFAULT_ROOF;
  const metersPerUnit = (map.widthKm * 1000) / map.width;
  return { x: node.x, y: node.y, cell, kind, population, populationGiven, water, roads, height, rise, hilly, groundColor, roofColor, metersPerUnit, spacingMeters: g.spacing * metersPerUnit, plants: look?.icons ?? null };
}
