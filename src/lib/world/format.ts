import { pickColor, isHex } from './colors';
import { ICON_KINDS, REGION_LAYERS, RECORD_KINDS, SETTLEMENT_KINDS, type CityBuilding, type CityDistrict, type CityField, type CityGround, type CityLandmark, type CityMap, type CityPoint, type CityStreet, type CityTree, type CityWall, type CityWater, type SettlementKind, PLAN_KINDS, type BuildingPlan, type PlanDoor, type PlanDoorKind, type PlanFurniture, type PlanKind, type PlanLevel, type PlanRoom, type PlanRubble, type PlanStair, type PlanWater, type PlanWall, type PlanWindow, type PlanWindowKind, type Cliff, type MapText, type TextKind, type FieldValue, type IconKind, type MapInfo, type PlacedIcon, type RecordKind, type RegionalMap, type River, type Road, type RoadKind, type Decoration, type DecorationKind, type RegionLayer, type RegionOverlay, type WorldBlob, type WorldDoc, type WorldRecord } from './types';

// Every world carries a format version, both in this browser's storage and in an
// exported file. When the shape of a world changes, FORMAT_VERSION goes up and
// `upgrade` learns to bring older worlds forward, so a world saved today, or a file
// exported today, still opens later. Never break old worlds.
//
// Versions:
//   1  Stage 1: worlds and records.
//   2  Only on the abandoned `stage-2-map` branch: a square-grid map (no longer used).
//   3  Stage 2: the polygon map (WorldDoc.map), with its polygons and land as blobs.
//   4  Stage 3: biomes on the map (a biome grid blob and biome slots).
//   5  Stage 4: elevation (a base elevation blob) and icons placed by hand.
//   6  Stage 5: rivers (each a line of points).
//   7  Rivers along polygon borders: each a chain of polygon corners. A river from format 6
//      keeps its old line (`points`) until its map is opened, when it is moved onto the
//      borders nearest it (that needs the map's polygons, which are stored apart).
//   8  Cliffs along polygon borders (MapInfo.cliffs), each a chain of polygon corners. Cliff
//      icons from earlier formats are removed (Caleb), with the waterfalls the app drew on them.
//   9  Stage 8: map text (MapInfo.texts), settlement icons and their roof colors, and nodes
//      (an icon or text linked to an entry by its ID).
//  10  Stage 8: roads (MapInfo.roads).
//  11  Stage 8: decorations (MapInfo.decorations): compass roses, ships, scale bars.
//  12  Stage 9: region overlays (MapInfo.regions: nations, cultures, factions, a grid each),
//      and a map color on nations, cultures and factions.
//  13  Maritime routes: a road may be marked `water` (over the sea and lakes, along rivers).
//  14  Regional maps (WorldDoc.regionalMaps): sections of the world map, kept as they were.
//  15  City maps (WorldDoc.cityMaps): a settlement's layout, in meters.
//  16  Building plans (WorldDoc.buildingPlans): a landmark's layout, level by level, in meters.
//  17  Water on building plans' levels (PlanLevel.water): the river under a bridge, a port's harbour.

export const FORMAT = 'worldbuilding-sandbox-world';
export const FORMAT_VERSION = 17;

/** The file extension for exported worlds. They are JSON text. */
export const FILE_SUFFIX = '.world.json';

export type Parsed<T> = { ok: true; data: T } | { ok: false; reason: string };

/** Brings an older world up to the current format, one version at a time. */
function upgrade(raw: Record<string, unknown>, from: number): Record<string, unknown> {
  let o = raw;
  // 1 -> 3: Stage 1 worlds have no map yet.
  // 2 -> 3: the abandoned branch's square-grid map is dropped (its grids stay unused in
  // storage), along with its ocean biomes; the spec has no ocean biomes.
  if (from < 3) {
    const records = { ...rec(o.records) };
    if (from === 2)
      for (const [id, r] of Object.entries(records)) {
        const x = rec(r);
        if (x.kind === 'biome' && rec(x.fields).realm === 'ocean') delete records[id];
      }
    o = { ...o, records, map: null };
  }
  // 3 -> 4: a map gets an empty biome grid (no blob yet, read as all "no biome"), and the
  // starter biomes are added the next time the world opens.
  if (from < 4 && o.map) {
    const m = rec(o.map);
    o = { ...o, map: { ...m, biomeBlob: `${String(m.landBlob)}-biomes`, biomeSlots: [null], biomesSeeded: false } };
  }
  // 4 -> 5: a map gets a base elevation (no blob yet: land is read as low plains) and no placed icons.
  if (from < 5 && o.map) {
    const m = rec(o.map);
    o = { ...o, map: { ...m, elevationBlob: `${String(m.landBlob)}-elevation`, icons: [], hiddenAuto: [] } };
  }
  // 5 -> 6: a map gets no rivers yet.
  if (from < 6 && o.map) o = { ...o, map: { ...rec(o.map), rivers: [] } };
  // Format 6 rivers were lines: kept as their `points`, with no corners yet (see above).
  if (from < 7 && o.map && Array.isArray(rec(o.map).rivers))
    o = { ...o, map: { ...rec(o.map), rivers: (rec(o.map).rivers as unknown[]).map((r) => ({ ...rec(r), vertices: [] })) } };
  // 7 -> 8: cliffs become lines along borders. Cliff icons are removed (Caleb), and so are the
  // keys of the app's waterfalls on them that were taken over (keys starting with "w").
  if (from < 8 && o.map) {
    const m = rec(o.map);
    const icons = Array.isArray(m.icons) ? (m.icons as unknown[]).filter((i) => rec(i).kind !== 'cliff') : [];
    const hiddenAuto = Array.isArray(m.hiddenAuto) ? (m.hiddenAuto as unknown[]).filter((k) => !(typeof k === 'string' && k.startsWith('w'))) : [];
    o = { ...o, map: { ...m, icons, hiddenAuto, cliffs: [] } };
  }
  // 8 -> 9: a map gets no text yet.
  if (from < 9 && o.map) o = { ...o, map: { ...rec(o.map), texts: [] } };
  // 9 -> 10: no roads yet.
  if (from < 10 && o.map) o = { ...o, map: { ...rec(o.map), roads: [] } };
  // 10 -> 11: no decorations yet.
  if (from < 11 && o.map) o = { ...o, map: { ...rec(o.map), decorations: [] } };
  // 11 -> 12: empty region overlays, and a map color for each nation, culture and faction (each kind picked to differ).
  if (from < 12) {
    if (o.map) o = { ...o, map: { ...rec(o.map), regions: emptyRegions(String(rec(o.map).landBlob)) } };
    const records = { ...rec(o.records) };
    for (const kind of ['nation', 'culture', 'faction']) {
      const used: unknown[] = [];
      for (const [id, raw] of Object.entries(records)) {
        const r = rec(raw);
        if (r.kind !== kind) continue;
        const fields = rec(r.fields);
        if (isHex(fields.color)) used.push(fields.color);
        else {
          const color = pickColor(used);
          used.push(color);
          records[id] = { ...r, fields: { ...fields, color } };
        }
      }
    }
    o = { ...o, records };
  }
  // 12 -> 13: roads may be maritime routes (`water`); older ones are all land roads, so nothing changes.
  // 13 -> 14: a world may hold regional maps; older ones have none.
  if (from < 14) o = { ...o, regionalMaps: [] };
  // 14 -> 15: no city maps yet.
  if (from < 15) o = { ...o, cityMaps: [] };
  // 15 -> 16: no building plans yet.
  if (from < 16) o = { ...o, buildingPlans: [] };
  // 16 -> 17: a plan's levels may hold water. Its levels are stored apart from the world (in the
  // plan's blob), so they are not here: a level with none is read as having no water.
  return o;
}

const ICON_SET = new Set<string>(ICON_KINDS);

/**
 * The most icons placed by hand a map is read back with: above what the tools can make (16,000
 * polygons, each with up to 8 plants from the brush and up to 4 of a biome's plants taken over),
 * so a world is never read back with fewer than it was saved with. It was 20,000 until Caleb's
 * go-ahead, which a map planted with the brush could pass.
 */
export const MAX_PLACED_ICONS = 200_000;

function readIcons(v: unknown): PlacedIcon[] {
  if (!Array.isArray(v)) return [];
  const out: PlacedIcon[] = [];
  const ids = new Set<string>();
  for (const item of v.slice(0, MAX_PLACED_ICONS)) {
    const r = rec(item);
    if (!isStr(r.id) || ids.has(r.id) || !isStr(r.kind) || !ICON_SET.has(r.kind) || !isNum(r.x) || !isNum(r.y) || !isPos(r.size)) continue;
    ids.add(r.id);
    const icon: PlacedIcon = { id: r.id, kind: r.kind as IconKind, x: r.x, y: r.y, size: r.size };
    if (isNum(r.variant) && r.variant >= 0) icon.variant = Math.floor(r.variant);
    if (isNum(r.angle)) icon.angle = r.angle;
    if (isNum(r.meters)) icon.meters = r.meters;
    if (isStr(r.color) && /^#[0-9a-f]{6}$/i.test(r.color)) icon.color = r.color.toLowerCase();
    if (isStr(r.entry) && r.entry) icon.entry = r.entry;
    out.push(icon);
  }
  return out;
}

const isStr = (v: unknown): v is string => typeof v === 'string';
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const isDate = (v: unknown): v is string => isStr(v) && !Number.isNaN(Date.parse(v));
const isPos = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const KINDS = new Set<string>(RECORD_KINDS);

function readMap(v: unknown): MapInfo | null {
  const m = rec(v);
  if (!isPos(m.widthKm) || !isPos(m.heightKm) || !isPos(m.width) || !isPos(m.height) || !Number.isInteger(m.cellCount) || !isPos(m.cellCount)) return null;
  if (!isStr(m.graphBlob) || !isStr(m.landBlob) || !Number.isInteger(m.seed)) return null;
  const slots = Array.isArray(m.biomeSlots) ? m.biomeSlots.slice(0, 256).map((s, i) => (i > 0 && isStr(s) ? s : null)) : [];
  if (!slots.length) slots.push(null);
  return {
    widthKm: m.widthKm,
    heightKm: m.heightKm,
    width: m.width,
    height: m.height,
    cellCount: m.cellCount as number,
    seed: (m.seed as number) >>> 0,
    graphBlob: m.graphBlob,
    landBlob: m.landBlob,
    biomeBlob: isStr(m.biomeBlob) ? m.biomeBlob : `${m.landBlob}-biomes`,
    biomeSlots: slots,
    biomesSeeded: m.biomesSeeded !== false,
    elevationBlob: isStr(m.elevationBlob) ? m.elevationBlob : `${m.landBlob}-elevation`,
    icons: readIcons(m.icons),
    hiddenAuto: Array.isArray(m.hiddenAuto) ? (m.hiddenAuto as unknown[]).filter(isStr).slice(0, 200000) : [],
    rivers: readRivers(m.rivers, m.width, m.height),
    cliffs: readCliffs(m.cliffs),
    texts: readTexts(m.texts),
    roads: readRoads(m.roads, m.width, m.height),
    decorations: readDecorations(m.decorations),
    regions: readRegions(m.regions, String(m.landBlob)),
  };
}

/** Regional maps that make sense: an ID, a name, the box they were made from, and a map that reads. */
function readRegionalMaps(v: unknown): RegionalMap[] {
  if (!Array.isArray(v)) return [];
  const out: RegionalMap[] = [];
  const ids = new Set<string>();
  const now = new Date().toISOString();
  for (const item of v.slice(0, 10000)) {
    const r = rec(item);
    const map = readMap(r.map);
    const f = rec(r.from);
    if (!isStr(r.id) || !r.id || ids.has(r.id) || !map) continue;
    ids.add(r.id);
    out.push({
      id: r.id,
      name: isStr(r.name) && r.name.trim() ? r.name : 'Regional map',
      createdAt: isDate(r.createdAt) ? r.createdAt : now,
      from: { x: isNum(f.x) ? f.x : 0, y: isNum(f.y) ? f.y : 0, width: isPos(f.width) ? f.width : 0, height: isPos(f.height) ? f.height : 0 },
      map,
    });
  }
  return out;
}

// ---------------------------------------------------------------- city maps (format 15)

/** The most buildings a city map is read back with: above what the largest city it makes has. */
export const MAX_CITY_BUILDINGS = 200_000;
const SETTLEMENT_SET = new Set<string>(SETTLEMENT_KINDS);
const STREET_KINDS = new Set<string>(['road', 'street', 'lane']);

/** Points that make sense (two numbers each), at most `max`. */
function readPoints(v: unknown, max = 20000): CityPoint[] {
  if (!Array.isArray(v)) return [];
  const out: CityPoint[] = [];
  for (const p of v.slice(0, max)) if (Array.isArray(p) && isNum(p[0]) && isNum(p[1])) out.push([p[0], p[1]]);
  return out;
}

/** The ground of a city map: an empty one when it does not read. */
function readCityGround(v: unknown): CityGround {
  const g = rec(v);
  const e = rec(g.elevation);
  const cols = Number.isInteger(e.cols) && (e.cols as number) >= 2 && (e.cols as number) <= 1025 ? (e.cols as number) : 0;
  const rows = Number.isInteger(e.rows) && (e.rows as number) >= 2 && (e.rows as number) <= 1025 ? (e.rows as number) : 0;
  const values = Array.isArray(e.values) && cols && rows && e.values.length === cols * rows && e.values.every(isNum) ? (e.values as number[]) : null;
  return {
    elevation: values ? { cols, rows, values } : { cols: 2, rows: 2, values: [0, 0, 0, 0] },
    water: (Array.isArray(g.water) ? g.water.slice(0, 1000) : [])
      .map((w) => rec(w))
      .filter((w) => (w.kind === 'sea' || w.kind === 'lake') && Array.isArray(w.points))
      .map((w) => ({ kind: w.kind as 'sea' | 'lake', points: readPoints(w.points) }))
      .filter((w) => w.points.length >= 3),
    rivers: (Array.isArray(g.rivers) ? g.rivers.slice(0, 1000) : [])
      .map((r) => rec(r))
      .map((r) => ({ points: readPoints(r.points), width: isPos(r.width) ? r.width : 10 }))
      .filter((r) => r.points.length >= 2),
    color: isHex(g.color) ? (g.color as string) : '#a9c070',
  };
}

/** The bulk of a city map (stored in its blob, `CITY_FIELDS` in the store): what reads of its buildings, ground, streets, squares, walls, fields and trees. */
export function readCityBulk(r: Record<string, unknown>): Pick<CityMap, 'buildings' | 'ground' | 'streets' | 'squares' | 'walls' | 'fields' | 'trees'> {
  const streets: CityStreet[] = (Array.isArray(r.streets) ? r.streets.slice(0, 100000) : [])
    .map((x) => rec(x))
    .filter((x) => isStr(x.id) && isStr(x.kind) && STREET_KINDS.has(x.kind))
    .map((x) => ({ id: x.id as string, kind: x.kind as CityStreet['kind'], points: readPoints(x.points), width: isPos(x.width) ? x.width : 4 }))
    .filter((x) => x.points.length >= 2);
  const walls: CityWall[] = (Array.isArray(r.walls) ? r.walls.slice(0, 1000) : [])
    .map((x) => rec(x))
    .filter((x) => isStr(x.id))
    .map((x) => ({
      id: x.id as string,
      points: readPoints(x.points),
      closed: x.closed === true,
      towers: readPoints(x.towers),
      gates: (Array.isArray(x.gates) ? x.gates.slice(0, 1000) : []).map((q) => rec(q)).filter((q) => isNum(q.x) && isNum(q.y)).map((q) => ({ x: q.x as number, y: q.y as number, angle: isNum(q.angle) ? q.angle : 0 })),
    }))
    .filter((x) => x.points.length >= 2);
  const fields: CityField[] = (Array.isArray(r.fields) ? r.fields.slice(0, 100000) : [])
    .map((x) => rec(x))
    .map((x) => {
      const f: CityField = { points: readPoints(x.points, 1000) };
      if (isNum(x.furrows)) f.furrows = x.furrows;
      return f;
    })
    .filter((f) => f.points.length >= 3);
  const trees: CityTree[] = (Array.isArray(r.trees) ? r.trees.slice(0, 200000) : [])
    .map((x) => rec(x))
    .filter((x) => isNum(x.x) && isNum(x.y) && isPos(x.r))
    .map((x) => ({ x: x.x as number, y: x.y as number, r: x.r as number }));
  const buildings: CityBuilding[] = (Array.isArray(r.buildings) ? r.buildings.slice(0, MAX_CITY_BUILDINGS) : [])
    .map((x) => rec(x))
    .map((x) => {
      const b: CityBuilding = { points: readPoints(x.points, 64) };
      if (isStr(x.district)) b.district = x.district;
      if (x.roofless === true) b.roofless = true;
      if (x.gone === true) b.gone = true;
      return b;
    })
    .filter((b) => b.points.length >= 3);
  return {
    streets,
    squares: (Array.isArray(r.squares) ? r.squares.slice(0, 1000) : []).map((a) => readPoints(a, 1000)).filter((a) => a.length >= 3),
    walls,
    fields,
    trees,
    buildings,
    ground: readCityGround(r.ground),
  };
}

/** City maps that make sense: an ID, a settlement entry that is there (at most one map each), a size, and what reads of the rest. */
function readCityMaps(v: unknown, records: Record<string, WorldRecord>): CityMap[] {
  if (!Array.isArray(v)) return [];
  const out: CityMap[] = [];
  const ids = new Set<string>();
  const settlements = new Set<string>();
  const now = new Date().toISOString();
  for (const item of v.slice(0, 10000)) {
    const r = rec(item);
    if (!isStr(r.id) || !r.id || ids.has(r.id) || !isStr(r.settlement) || records[r.settlement]?.kind !== 'settlement' || settlements.has(r.settlement)) continue;
    if (!isPos(r.width) || !isPos(r.height)) continue;
    ids.add(r.id);
    settlements.add(r.settlement);
    const at = rec(r.at);
    const water: CityWater[] = (Array.isArray(r.water) ? r.water.slice(0, 50) : [])
      .map((w) => rec(w))
      .filter((w) => (w.kind === 'sea' || w.kind === 'lake' || w.kind === 'river') && isNum(w.side))
      .map((w) => {
        const out: CityWater = { kind: w.kind as CityWater['kind'], side: w.side as number };
        if (isNum(w.flow)) out.flow = w.flow;
        if (isPos(w.width)) out.width = w.width;
        return out;
      });
    const districts: CityDistrict[] = (Array.isArray(r.districts) ? r.districts.slice(0, 1000) : [])
      .map((x) => rec(x))
      .filter((x) => isStr(x.id))
      .map((x) => ({
        id: x.id as string,
        name: isStr(x.name) ? x.name : '',
        color: isHex(x.color) ? (x.color as string) : '#8a8a8a',
        areas: (Array.isArray(x.areas) ? x.areas.slice(0, 1000) : []).map((a) => readPoints(a)).filter((a) => a.length >= 3),
      }));
    const landmarks: CityLandmark[] = (Array.isArray(r.landmarks) ? r.landmarks.slice(0, 10000) : [])
      .map((x) => rec(x))
      .filter((x) => isStr(x.id) && isStr(x.kind) && isNum(x.x) && isNum(x.y) && isPos(x.size))
      .map((x) => {
        const l: CityLandmark = { id: x.id as string, kind: x.kind as string, x: x.x as number, y: x.y as number, size: x.size as number };
        if (isStr(x.entry) && records[x.entry]?.kind === 'landmark') l.entry = x.entry;
        return l;
      });
    const bulk = readCityBulk(r);
    out.push({
      id: r.id,
      settlement: r.settlement,
      createdAt: isDate(r.createdAt) ? r.createdAt : now,
      at: { x: isNum(at.x) ? at.x : 0, y: isNum(at.y) ? at.y : 0 },
      width: r.width,
      height: r.height,
      seed: Number.isInteger(r.seed) ? (r.seed as number) >>> 0 : 0,
      kind: isStr(r.kind) && SETTLEMENT_SET.has(r.kind) ? (r.kind as SettlementKind) : 'town',
      population: isNum(r.population) && r.population >= 0 ? r.population : 0,
      // The settlement icons' own roof color when it has none (DEFAULT_ROOF in map/terrain.ts).
      roof: isHex(r.roof) ? (r.roof as string) : '#a8553c',
      water,
      streets: bulk.streets,
      squares: bulk.squares,
      walls: bulk.walls,
      districts,
      landmarks,
      fields: bulk.fields,
      trees: bulk.trees,
      texts: readTexts(r.texts),
      decorations: readDecorations(r.decorations),
      buildings: bulk.buildings,
      ground: bulk.ground,
    });
  }
  return out;
}

const PLAN_KIND_SET = new Set<string>(PLAN_KINDS);
const DOOR_KINDS = new Set<string>(['door', 'double', 'secret', 'arch', 'portcullis']);
const WINDOW_KINDS = new Set<string>(['window', 'slit']);
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []).map((x) => rec(x));

/** A building plan's levels (stored in its blob, `PLAN_FIELDS` in the store): what reads of them, lowest first. */
export function readPlanBulk(r: Record<string, unknown>): Pick<BuildingPlan, 'levels'> {
  const levels: PlanLevel[] = [];
  const ids = new Set<string>();
  for (const l of list(r.levels, 64)) {
    if (!isStr(l.id) || !l.id || ids.has(l.id)) continue;
    ids.add(l.id);
    const walls: PlanWall[] = list(l.walls, 20000)
      .filter((x) => isStr(x.id))
      .map((x) => ({ id: x.id as string, points: readPoints(x.points, 4000), closed: x.closed === true, thickness: isPos(x.thickness) ? Math.min(x.thickness, 20) : 0.5 }))
      .filter((x) => x.points.length >= 2);
    const opening = (x: Record<string, unknown>) => ({ id: x.id as string, x: x.x as number, y: x.y as number, angle: isNum(x.angle) ? x.angle : 0, width: isPos(x.width) ? Math.min(x.width, 50) : 1 });
    const placed = (x: Record<string, unknown>) => isStr(x.id) && isNum(x.x) && isNum(x.y);
    const doors: PlanDoor[] = list(l.doors, 20000)
      .filter(placed)
      .map((x) => ({ ...opening(x), kind: (isStr(x.kind) && DOOR_KINDS.has(x.kind) ? x.kind : 'door') as PlanDoorKind }));
    const windows: PlanWindow[] = list(l.windows, 20000)
      .filter(placed)
      .map((x) => ({ ...opening(x), kind: (isStr(x.kind) && WINDOW_KINDS.has(x.kind) ? x.kind : 'window') as PlanWindowKind }));
    const stairs: PlanStair[] = list(l.stairs, 2000)
      .filter((x) => placed(x) && isStr(x.to))
      .map((x) => {
        const width = isPos(x.width) ? Math.min(x.width, 50) : 1.2;
        return { id: x.id as string, x: x.x as number, y: x.y as number, angle: isNum(x.angle) ? x.angle : 0, width, length: isPos(x.length) ? Math.min(x.length, 100) : width, kind: x.kind === 'spiral' ? 'spiral' : 'straight', to: x.to as string };
      });
    const rooms: PlanRoom[] = list(l.rooms, 20000)
      .filter((x) => isStr(x.id))
      .map((x) => ({
        id: x.id as string,
        name: isStr(x.name) ? x.name : '',
        points: readPoints(x.points, 4000),
        open: x.open === true,
        fallen: (Array.isArray(x.fallen) ? x.fallen.slice(0, 100) : []).map((a) => readPoints(a, 1000)).filter((a) => a.length >= 3),
      }))
      .filter((x) => x.points.length >= 3);
    const furniture: PlanFurniture[] = list(l.furniture, 50000)
      .filter((x) => placed(x) && isStr(x.kind))
      .map((x) => ({ id: x.id as string, kind: x.kind as string, x: x.x as number, y: x.y as number, angle: isNum(x.angle) ? x.angle : 0, size: isPos(x.size) ? Math.min(x.size, 100) : 1 }));
    const rubble: PlanRubble[] = list(l.rubble, 50000)
      .filter((x) => isNum(x.x) && isNum(x.y) && isPos(x.r))
      .map((x) => ({ x: x.x as number, y: x.y as number, r: Math.min(x.r as number, 50) }));
    const water: PlanWater[] = list(l.water, 2000)
      .filter((x) => isStr(x.id))
      .map((x) => ({ id: x.id as string, points: readPoints(x.points, 4000) }))
      .filter((x) => x.points.length >= 3);
    levels.push({
      id: l.id,
      name: isStr(l.name) ? l.name : '',
      below: l.below === true,
      walls,
      doors,
      windows,
      stairs,
      rooms,
      furniture,
      rubble,
      water,
      texts: readTexts(l.texts),
      decorations: readDecorations(l.decorations),
    });
  }
  // Stairs lead to a level of the same plan.
  for (const l of levels) l.stairs = l.stairs.filter((s) => s.to !== l.id && ids.has(s.to));
  return { levels };
}

/** Building plans that make sense: an ID, a landmark entry that is there (at most one plan each), a size, and what reads of the rest. */
function readBuildingPlans(v: unknown, records: Record<string, WorldRecord>): BuildingPlan[] {
  if (!Array.isArray(v)) return [];
  const out: BuildingPlan[] = [];
  const ids = new Set<string>();
  const landmarks = new Set<string>();
  const now = new Date().toISOString();
  for (const item of v.slice(0, 10000)) {
    const r = rec(item);
    if (!isStr(r.id) || !r.id || ids.has(r.id) || !isStr(r.landmark) || records[r.landmark]?.kind !== 'landmark' || landmarks.has(r.landmark)) continue;
    if (!isPos(r.width) || !isPos(r.height)) continue;
    ids.add(r.id);
    landmarks.add(r.landmark);
    out.push({
      id: r.id,
      landmark: r.landmark,
      createdAt: isDate(r.createdAt) ? r.createdAt : now,
      seed: Number.isInteger(r.seed) ? (r.seed as number) >>> 0 : 0,
      kind: (isStr(r.kind) && PLAN_KIND_SET.has(r.kind) ? r.kind : 'hall') as PlanKind,
      ruined: r.ruined === true,
      width: r.width,
      height: r.height,
      levels: readPlanBulk(r).levels,
    });
  }
  return out;
}

/** A map's region overlays, before any are painted: a grid blob each (named after the land's) and no slots. */
export function emptyRegions(landBlob: string): Record<RegionLayer, RegionOverlay> {
  return { nation: { blob: `${landBlob}-nations`, slots: [null] }, culture: { blob: `${landBlob}-cultures`, slots: [null] }, faction: { blob: `${landBlob}-factions`, slots: [null] } };
}

/** Region overlays that make sense: a blob ID and slots (entry IDs or null, slot 0 always null) for each layer. */
function readRegions(v: unknown, landBlob: string): Record<RegionLayer, RegionOverlay> {
  const out = emptyRegions(landBlob);
  const r = rec(v);
  for (const layer of REGION_LAYERS) {
    const o = rec(r[layer]);
    if (isStr(o.blob)) out[layer].blob = o.blob;
    if (Array.isArray(o.slots)) out[layer].slots = o.slots.slice(0, 65535).map((s, i) => (i > 0 && isStr(s) ? s : null));
    if (!out[layer].slots.length) out[layer].slots = [null];
  }
  return out;
}

const DECORATION_KINDS = new Set<string>(['compass', 'ship', 'scale']);

/** Decorations that make sense: an ID, a known kind, a place and a size; a ship's drawing and mirroring where given. */
function readDecorations(v: unknown): Decoration[] {
  if (!Array.isArray(v)) return [];
  const out: Decoration[] = [];
  const ids = new Set<string>();
  for (const item of v.slice(0, 2000)) {
    const r = rec(item);
    if (!isStr(r.id) || ids.has(r.id) || !isStr(r.kind) || !DECORATION_KINDS.has(r.kind) || !isNum(r.x) || !isNum(r.y) || !isPos(r.size)) continue;
    ids.add(r.id);
    const d: Decoration = { id: r.id, kind: r.kind as DecorationKind, x: r.x, y: r.y, size: r.size };
    if (d.kind === 'ship') {
      d.variant = Number.isInteger(r.variant) && (r.variant as number) >= 0 && (r.variant as number) < 4 ? (r.variant as number) : 0;
      if (r.mirror === true) d.mirror = true;
    }
    out.push(d);
  }
  return out;
}

const ROAD_KINDS = new Set<string>(['road', 'bridge', 'pass', 'tunnel', 'walled']);

/** Roads that make sense: an ID and at least two points on the map; stretches set by hand where they are in order and of a known kind. */
function readRoads(v: unknown, width: unknown, height: unknown): Road[] {
  if (!Array.isArray(v)) return [];
  const W = isNum(width) ? width : Infinity;
  const H = isNum(height) ? height : Infinity;
  const out: Road[] = [];
  const ids = new Set<string>();
  for (const item of v.slice(0, 5000)) {
    const r = rec(item);
    if (!isStr(r.id) || ids.has(r.id) || !Array.isArray(r.points)) continue;
    const points = (r.points as unknown[])
      .slice(0, 20000)
      .filter((p): p is [number, number] => Array.isArray(p) && isNum(p[0]) && isNum(p[1]) && p[0] >= 0 && p[1] >= 0 && p[0] <= W && p[1] <= H)
      .map(([x, y]) => [x, y] as [number, number]);
    if (points.length < 2) continue;
    ids.add(r.id);
    const road: Road = { id: r.id, points };
    if (r.water === true) {
      // A maritime route has no stretches.
      road.water = true;
      out.push(road);
      continue;
    }
    if (Array.isArray(r.stretches)) {
      const stretches = (r.stretches as unknown[])
        .slice(0, 2000)
        .map(rec)
        .filter((s) => isNum(s.from) && isNum(s.to) && s.from >= 0 && s.to > s.from && isStr(s.kind) && ROAD_KINDS.has(s.kind))
        .map((s) => ({ from: s.from as number, to: s.to as number, kind: s.kind as RoadKind }))
        .sort((a, b) => a.from - b.from);
      if (stretches.length) road.stretches = stretches;
    }
    out.push(road);
  }
  return out;
}

const TEXT_KINDS = new Set<string>(['title', 'region', 'range', 'mountain', 'city', 'lake', 'river', 'road']);

/** Map text that makes sense: an ID, a kind, words, a place; a turn, a size and a curve where given and sensible. */
function readTexts(v: unknown): MapText[] {
  if (!Array.isArray(v)) return [];
  const out: MapText[] = [];
  const ids = new Set<string>();
  for (const item of v.slice(0, 20000)) {
    const r = rec(item);
    if (!isStr(r.id) || ids.has(r.id) || !isStr(r.kind) || !TEXT_KINDS.has(r.kind) || !isStr(r.text) || !isNum(r.x) || !isNum(r.y)) continue;
    ids.add(r.id);
    const t: MapText = { id: r.id, kind: r.kind as TextKind, text: r.text.slice(0, 500), x: r.x, y: r.y };
    if (isNum(r.angle)) t.angle = ((r.angle % 360) + 360) % 360;
    if (isPos(r.scale)) t.scale = Math.min(4, Math.max(0.3, r.scale));
    if (Array.isArray(r.curve)) {
      const curve = (r.curve as unknown[]).slice(0, 400).filter((p): p is [number, number] => Array.isArray(p) && isNum(p[0]) && isNum(p[1])).map(([x, y]) => [x, y] as [number, number]);
      if (curve.length >= 2) t.curve = curve;
    }
    if (isStr(r.entry) && r.entry) t.entry = r.entry;
    out.push(t);
  }
  return out;
}

/** Cliffs that make sense: an ID, a drop, and a chain of at least two polygon corners. Whether the corners are on this map is checked when it is opened. */
function readCliffs(v: unknown): Cliff[] {
  if (!Array.isArray(v)) return [];
  const out: Cliff[] = [];
  const ids = new Set<string>();
  for (const item of v.slice(0, 5000)) {
    const r = rec(item);
    if (!isStr(r.id) || ids.has(r.id) || !isPos(r.meters)) continue;
    const vertices = Array.isArray(r.vertices) ? (r.vertices as unknown[]).slice(0, 50000).filter((x): x is number => Number.isInteger(x) && (x as number) >= 0) : [];
    if (vertices.length < 2) continue;
    ids.add(r.id);
    out.push({ id: r.id, vertices, meters: Math.min(r.meters, 9000) });
  }
  return out;
}

/**
 * Rivers that make sense: an ID, a width, and a chain of at least two polygon corners (or,
 * for a river from format 6 not yet moved onto borders, at least two points on the map).
 * Others are left out. Whether the corners are on this map is checked when it is opened.
 */
function readRivers(v: unknown, w: number, h: number): River[] {
  if (!Array.isArray(v)) return [];
  const out: River[] = [];
  const ids = new Set<string>();
  for (const item of v.slice(0, 5000)) {
    const r = rec(item);
    if (!isStr(r.id) || ids.has(r.id) || !isPos(r.width)) continue;
    const vertices = Array.isArray(r.vertices) ? (r.vertices as unknown[]).slice(0, 50000).filter((x): x is number => Number.isInteger(x) && (x as number) >= 0) : [];
    const points: [number, number][] = [];
    if (vertices.length < 2 && Array.isArray(r.points))
      for (const p of (r.points as unknown[]).slice(0, 20000)) {
        if (!Array.isArray(p) || !isNum(p[0]) || !isNum(p[1])) continue;
        points.push([Math.max(0, Math.min(w, p[0])), Math.max(0, Math.min(h, p[1]))]);
      }
    if (vertices.length < 2 && points.length < 2) continue;
    ids.add(r.id);
    out.push(vertices.length >= 2 ? { id: r.id, vertices, width: r.width } : { id: r.id, vertices: [], width: r.width, points });
  }
  return out;
}

/**
 * Checks a world (from storage or a file) and returns it in the current format.
 * Damaged parts are dropped rather than refusing the whole world; a world with no ID
 * or a version from a newer app is refused.
 */
export function readWorld(raw: unknown, version: number): Parsed<WorldDoc> {
  if (!Number.isInteger(version) || version < 1) return { ok: false, reason: 'Its format version is missing.' };
  if (version > FORMAT_VERSION) return { ok: false, reason: `It was saved by a newer version of the app (format ${version}). Reload the app to update it, then try again.` };
  const o = upgrade(rec(raw), version);
  if (!isStr(o.id) || !o.id) return { ok: false, reason: 'It has no world ID.' };
  const now = new Date().toISOString();
  const records: Record<string, WorldRecord> = {};
  for (const [key, value] of Object.entries(rec(o.records))) {
    const r = rec(value);
    if (!isStr(r.id) || r.id !== key || !isStr(r.kind) || !KINDS.has(r.kind)) continue;
    const out: WorldRecord = { id: r.id, kind: r.kind as RecordKind, name: isStr(r.name) ? r.name : '', fields: rec(r.fields) as Record<string, FieldValue> };
    if (isStr(r.text) && r.text) out.text = r.text;
    if (Array.isArray(r.images)) out.images = r.images.filter(isStr);
    if (Array.isArray(r.links)) out.links = r.links.filter(isStr);
    records[key] = out;
  }
  return {
    ok: true,
    data: {
      id: o.id,
      name: isStr(o.name) && o.name.trim() ? o.name : 'Untitled world',
      createdAt: isDate(o.createdAt) ? o.createdAt : now,
      updatedAt: isDate(o.updatedAt) ? o.updatedAt : now,
      records,
      map: readMap(o.map),
      regionalMaps: readRegionalMaps(o.regionalMaps),
      cityMaps: readCityMaps(o.cityMaps, records),
      buildingPlans: readBuildingPlans(o.buildingPlans, records),
    },
  };
}

// ---------------------------------------------------------------- export file

interface FileBlob {
  id: string;
  type: string;
  /** Base64. */
  data: string;
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function fromBase64(data: string, type: string): Promise<Blob> {
  const res = await fetch(`data:${type || 'application/octet-stream'};base64,${data}`);
  return res.blob();
}

/** One file holding the whole world, its images and map data included. */
export async function exportFile(doc: WorldDoc, blobs: WorldBlob[]): Promise<Blob> {
  const files: FileBlob[] = [];
  for (const b of blobs) files.push({ id: b.id, type: b.type, data: await toBase64(b.data) });
  const body = { format: FORMAT, version: FORMAT_VERSION, exportedAt: new Date().toISOString(), world: doc, blobs: files };
  return new Blob([JSON.stringify(body)], { type: 'application/json' });
}

export function exportFileName(name: string) {
  // Characters Windows and macOS do not allow in file names become a dash.
  const safe = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim() || 'World';
  return safe + FILE_SUFFIX;
}

/** Reads an exported world file. The world keeps its ID here; the caller gives it a new one if that ID is already in use. */
export async function readExportFile(file: File): Promise<Parsed<{ doc: WorldDoc; blobs: Omit<WorldBlob, 'worldId'>[] }>> {
  let raw: unknown;
  try {
    raw = JSON.parse(await file.text());
  } catch {
    return { ok: false, reason: 'It is not a world file (it is not valid JSON).' };
  }
  const o = rec(raw);
  if (o.format !== FORMAT) return { ok: false, reason: 'It is not a Worldbuilding Sandbox world file.' };
  const world = readWorld(o.world, Number(o.version));
  if (!world.ok) return world;
  const blobs: Omit<WorldBlob, 'worldId'>[] = [];
  try {
    for (const item of Array.isArray(o.blobs) ? o.blobs : []) {
      const b = rec(item);
      if (!isStr(b.id) || !isStr(b.data)) continue;
      const type = isStr(b.type) ? b.type : '';
      blobs.push({ id: b.id, type, data: await fromBase64(b.data, type) });
    }
  } catch {
    return { ok: false, reason: 'Its images or map data are damaged.' };
  }
  return { ok: true, data: { doc: world.data, blobs } };
}

/** Saves a file to the computer's Downloads (Chrome asks where, if it is set to). */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
