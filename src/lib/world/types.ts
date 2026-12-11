// The shape of a world. Agreed with Caleb in Stage 1 (docs/decisions.md, "Data structure"),
// because it is costly to change once material is entered.
//
// - Everything in a world is a record with an ID and a kind.
// - Records point at each other only by ID, so renaming never breaks a link, and a
//   name never changes because something else changed.
// - Structured fields live on the record. Free write and images are optional, so a
//   map node nobody wrote up costs only its fields and location.
// - Big binary data (images, map data) is stored apart from the records, as blobs, and
//   records refer to it by blob ID.

/** Every kind of record the spec names (SPEC.md, "Entry types and fields"). Each kind's fields are added in the stage that builds it. */
export type RecordKind =
  // On the map
  | 'settlement'
  | 'feature'
  | 'landmark'
  | 'road'
  | 'info'
  | 'group'
  | 'biome'
  // Peoples and diplomacy
  | 'nation'
  | 'culture'
  | 'faction'
  | 'strand'
  // Time
  | 'timeline'
  | 'event'
  // Language
  | 'language';

export const RECORD_KINDS: readonly RecordKind[] = [
  'settlement',
  'feature',
  'landmark',
  'road',
  'info',
  'group',
  'biome',
  'nation',
  'culture',
  'faction',
  'strand',
  'timeline',
  'event',
  'language',
];

/** Values a structured field can hold. Each kind's stage narrows this to real field types. */
export type FieldValue = string | number | boolean | null | string[] | number[] | { [key: string]: FieldValue };

export interface WorldRecord {
  id: string;
  kind: RecordKind;
  name: string;
  /** Structured fields for this kind: only details Caleb would filter or compare by. Everything else is free write. */
  fields: Record<string, FieldValue>;
  /** Free write. Left out when the record is not written up. */
  text?: string;
  /** Blob IDs of attached images. */
  images?: string[];
  /** IDs of other records this entry links to. */
  links?: string[];
}

/**
 * The map (Stage 2). A graph of irregular polygons (cells), made once when the map is set
 * up and stored as a blob, plus one byte per cell saying whether it is land.
 * Positions are in map units (the long side is 1000); kilometers come from widthKm and heightKm.
 */
export interface MapInfo {
  /** The map's real size, set by Caleb. */
  widthKm: number;
  heightKm: number;
  /** The same size in map units. */
  width: number;
  height: number;
  cellCount: number;
  /** Seeds the wiggle of coastlines (noisy edges), so they come out the same every time. */
  seed: number;
  /** Blob ID of the polygon graph (see lib/map/graph.ts). */
  graphBlob: string;
  /** Blob ID of the land grid: one byte per cell, 1 = land, 0 = water. */
  landBlob: string;
  /** Blob ID of the biome grid (Stage 3): one byte per cell, an index into biomeSlots (0 = no biome). */
  biomeBlob: string;
  /** Biome record IDs by grid index. Slot 0 is always null (no biome); a deleted biome leaves its slot null. */
  biomeSlots: (string | null)[];
  /** True once the starter biomes were added, so they are not added again after Caleb deletes them. */
  biomesSeeded: boolean;
  /** Blob ID of the base elevation (Stage 4): Int16 meters above sea level per cell, as painted. Land only. */
  elevationBlob: string;
  /** Icons placed one by one by hand (Stage 4), in the order they were placed. */
  icons: PlacedIcon[];
  /**
   * Icons the app draws by itself (hills and mountains on high ground, a biome's plants) that
   * Caleb took over by selecting them: they are drawn from `icons` now, so the app's own copy
   * is left out. Keys are made in lib/map/terrain.ts and lib/map/icons.ts.
   */
  hiddenAuto: string[];
  /** Rivers (Stage 5), drawn by hand or routed downhill by the app, along polygon borders. */
  rivers: River[];
  /** Cliffs, along polygon borders (format 8; before, cliffs were icons). */
  cliffs: Cliff[];
  /** Text on the map (Stage 8), drawn in the order listed (later ones on top). */
  texts: MapText[];
  /** Roads (Stage 8), through polygon middles or drawn freehand. */
  roads: Road[];
  /** Decorations (Stage 8): compass roses, ships and scale bars, placed anywhere, drawn in the order listed. */
  decorations: Decoration[];
  /** Region overlays (Stage 9), painted by hand on land: one for nations, one for cultures, one for factions. */
  regions: Record<RegionLayer, RegionOverlay>;
}

/**
 * A regional map (format 14, Caleb): a section of the world map, kept as the world map was when it
 * was made, and not edited (later changes to the world map do not reach it). Its polygons are the
 * world map's; entries are the world's, shared by every map.
 */
export interface RegionalMap {
  id: string;
  name: string;
  /** ISO timestamp. */
  createdAt: string;
  /** The box on the world map it was made from, in the world map's units: for reference only. */
  from: { x: number; y: number; width: number; height: number };
  map: MapInfo;
}

/** A point in a city map's units (meters from its top-left corner). */
export type CityPoint = [number, number];

/**
 * A city map (format 15, Caleb): the layout of a settlement, made from its settlement's page and
 * then a map of its own. It is laid out by the app from the settlement (its kind and population)
 * and the ground round its place on the world map, taken then and kept as made (later changes to
 * the world map do not reach it), and is then changed by hand. Its units are meters, from its
 * top-left corner. A world has at most one for each settlement, and it is deleted with it.
 */
export interface CityMap {
  id: string;
  /** The settlement entry it belongs to. */
  settlement: string;
  /** ISO timestamp. */
  createdAt: string;
  /** The settlement's place on the world map when it was made, in the world map's units: for reference only. */
  at: { x: number; y: number };
  /** Its size in meters. */
  width: number;
  height: number;
  /** What it was laid out from: the seed, the settlement's kind on the world map, and the population it was sized for. */
  seed: number;
  kind: SettlementKind;
  population: number;
  /** Its roofs' color on the painterly look: its settlement icon's when it was made. */
  roof: string;
  /** The water brought to the town when it was made (Caleb: chosen then). */
  water: CityWater[];
  streets: CityStreet[];
  /** Open squares (the market place): their outlines. */
  squares: CityPoint[][];
  walls: CityWall[];
  districts: CityDistrict[];
  /** The important buildings, drawn as pictures seen from the south (Caleb); one may be linked to a landmark entry. */
  landmarks: CityLandmark[];
  /** The outskirts: fields, and clumps of trees. */
  fields: CityField[];
  trees: CityTree[];
  texts: MapText[];
  decorations: Decoration[];
  /** Stored apart from the world's record (a blob of its own, like a regional map's items): the buildings, and the ground. */
  buildings: CityBuilding[];
  ground: CityGround;
}

/** Water brought to a town from the world map: a coast, a lake shore, or a river. */
export interface CityWater {
  kind: 'sea' | 'lake' | 'river';
  /** The compass direction from the town's middle toward it, in degrees (0 north, 90 east). */
  side: number;
  /** Rivers: the compass direction it runs toward, in degrees, and its width in meters. */
  flow?: number;
  width?: number;
}

export type CityStreetKind = 'road' | 'street' | 'lane';

/** A street, as the line along its middle. Roads lead out of the town. */
export interface CityStreet {
  id: string;
  kind: CityStreetKind;
  points: CityPoint[];
  /** Meters. */
  width: number;
}

/** A town wall: the line along its middle, its towers and its gates. */
export interface CityWall {
  id: string;
  points: CityPoint[];
  /** Whether it goes all the way round. */
  closed: boolean;
  towers: CityPoint[];
  gates: { x: number; y: number; /** The compass direction through it, in degrees. */ angle: number }[];
}

/** A district (Caleb: named and colored on the city map itself, not an entry): its name, its color, and the ground it covers. */
export interface CityDistrict {
  id: string;
  name: string;
  /** #rrggbb */
  color: string;
  /** Its outlines (more than one where it is in parts). */
  areas: CityPoint[][];
}

/** An important building, drawn as a picture seen from the south: its kind, its middle, its width in meters, and the landmark entry it is linked to, if any. */
export interface CityLandmark {
  id: string;
  kind: string;
  x: number;
  y: number;
  size: number;
  entry?: string;
}

/**
 * A building plan (format 16, Caleb): the layout of a single building, belonging to a landmark
 * entry, with a view for each level (its floors, or common elevation planes), one shown at a
 * time. Laid out by the app from the landmark's kind, and its footprint on a city map when the
 * entry is linked to one there (the first), taken then and kept as made; then changed by hand.
 * Its units are meters from its top-left corner, north up. A world has at most one for each
 * landmark entry, and it is deleted with it.
 */
export interface BuildingPlan {
  id: string;
  /** The landmark entry it belongs to. */
  landmark: string;
  /** ISO timestamp. */
  createdAt: string;
  /** What it was laid out from: the seed, the kind of building, and whether it was then made ruined (a Ruin: laid out as the kind picked, then ruined). */
  seed: number;
  kind: PlanKind;
  ruined: boolean;
  /** Its size in meters. */
  width: number;
  height: number;
  /** Stored apart from the world's record (a blob of its own): its levels, lowest first. */
  levels: PlanLevel[];
}

/** The layouts a building plan can be laid out as: the landmark kinds that have one, and a plain building (a hall with rooms) for the others. */
export const PLAN_KINDS = ['castle', 'fortress', 'temple', 'shrine', 'tower', 'lighthouse', 'tomb', 'mine', 'bridge', 'port', 'battlefield', 'monument', 'hall'] as const;
export type PlanKind = (typeof PLAN_KINDS)[number];

/** One level of a building plan: a floor, a cellar or crypt below ground, or a level of a mine. */
export interface PlanLevel {
  id: string;
  /** Ground floor, First floor, Cellar… */
  name: string;
  /** Below ground: drawn in the rock. */
  below: boolean;
  walls: PlanWall[];
  doors: PlanDoor[];
  windows: PlanWindow[];
  stairs: PlanStair[];
  rooms: PlanRoom[];
  furniture: PlanFurniture[];
  /** Ruins: heaps of fallen stone. */
  rubble: PlanRubble[];
  /** Water on the level (format 17, Caleb): the river under a bridge, the harbour at a port. */
  water: PlanWater[];
  texts: MapText[];
  decorations: Decoration[];
}

/** A wall: the line along its middle (closed round, or not), and its thickness in meters. In ruins, the stretches still standing. */
export interface PlanWall {
  id: string;
  points: CityPoint[];
  closed: boolean;
  thickness: number;
}

export type PlanDoorKind = 'door' | 'double' | 'secret' | 'arch' | 'portcullis';
export type PlanWindowKind = 'window' | 'slit';

/** A door in a wall: its middle, the way the wall runs there (degrees, clockwise from east, as text is turned), its width in meters, and its kind. */
export interface PlanDoor {
  id: string;
  x: number;
  y: number;
  angle: number;
  width: number;
  kind: PlanDoorKind;
}

/** A window in a wall, as a door. */
export interface PlanWindow {
  id: string;
  x: number;
  y: number;
  angle: number;
  width: number;
  kind: PlanWindowKind;
}

/**
 * Stairs: their middle, the way they go up (degrees, clockwise from east), how wide and long
 * they are (a spiral stair: `width` across, `length` the same), straight or spiral, and the
 * level they lead to (each level has its own: going up on the lower, coming down on the upper).
 */
export interface PlanStair {
  id: string;
  x: number;
  y: number;
  angle: number;
  width: number;
  length: number;
  kind: 'straight' | 'spiral';
  to: string;
}

/**
 * A room: its name and its outline (along the middle of its walls). Beside the agreed shape:
 * whether it is open to the sky (a yard). In ruins, where its floor has fallen through. What its
 * floor is made of (drawn in the painterly look) is worked out from its level each time it is
 * drawn, never stored (Caleb).
 */
export interface PlanRoom {
  id: string;
  name: string;
  points: CityPoint[];
  open: boolean;
  fallen: CityPoint[][];
}

/** A piece of furniture or a fitting (a bed, a table, an altar, a hearth…): its kind, its middle, how it is turned (degrees), its size across in meters. */
export interface PlanFurniture {
  id: string;
  kind: string;
  x: number;
  y: number;
  angle: number;
  size: number;
}

/** An area of water on a plan's level: its outline, in meters. Where it meets the sheet's edge it runs on past it. */
export interface PlanWater {
  id: string;
  points: CityPoint[];
}

/** A heap of fallen stone: its middle and radius in meters. */
export interface PlanRubble {
  x: number;
  y: number;
  r: number;
}

/** A field: its outline, and the compass direction its furrows run, in degrees (none for meadow). */
export interface CityField {
  points: CityPoint[];
  furrows?: number;
}

/** A clump of trees: its middle and its radius, in meters. */
export interface CityTree {
  x: number;
  y: number;
  r: number;
}

/** A building's plan (its corners), the district it is in, and, in ruins, whether its roof has gone, or the whole building, its foundations left. */
export interface CityBuilding {
  points: CityPoint[];
  district?: string;
  roofless?: boolean;
  gone?: boolean;
}

/** The ground at the city's scale, made from the world map when the city map is made. */
export interface CityGround {
  /** The height of the ground above sea level, in meters, on a grid over the map (corner to corner). */
  elevation: { cols: number; rows: number; values: number[] };
  /** The sea and lakes: their outlines. */
  water: { kind: 'sea' | 'lake'; points: CityPoint[] }[];
  /** Rivers: the line along the middle and the width, in meters. */
  rivers: { points: CityPoint[]; width: number }[];
  /** The ground's color on the painterly look: its biome's on the world map when it was made. */
  color: string;
}

/** The region overlays (Caleb: each on its own). */
export type RegionLayer = 'nation' | 'culture' | 'faction';
export const REGION_LAYERS: readonly RegionLayer[] = ['nation', 'culture', 'faction'];

/**
 * A region overlay: its grid (a blob of two bytes per cell, an index into `slots`; 0 = none) and
 * the entries its slots stand for. Slot 0 is always null; a deleted entry leaves its slot null.
 */
export interface RegionOverlay {
  blob: string;
  slots: (string | null)[];
}

/** The decorations (Caleb: a compass rose, ships and a scale bar). */
export type DecorationKind = 'compass' | 'ship' | 'scale';

/** A decoration placed on the map (Stage 8): anywhere, at any size. */
export interface Decoration {
  id: string;
  kind: DecorationKind;
  /** Its middle, in map units. */
  x: number;
  y: number;
  /** Its width in map units (a scale bar: the longest it may be; it shows the round distance within that). */
  size: number;
  /** A ship: which drawing (0 galleon, 1 cog, 2 longship, 3 sailing boat). */
  variant?: number;
  /** A ship: mirrored, facing west. */
  mirror?: boolean;
}

/** What a stretch of road is (Stage 8). Bridges, passes and tunnels are worked out from the map; a stretch can be set to any kind by hand. */
export type RoadKind = 'road' | 'bridge' | 'pass' | 'tunnel' | 'walled';

/** A stretch of a road set by hand, from `from` to `to` along its points (map units), overriding what the map would make of it. */
export interface RoadStretch {
  from: number;
  to: number;
  kind: RoadKind;
}

/** A road (Stage 8): the points it runs through, in map units (polygon middles for a road drawn on polygons, anywhere for a freehand road). */
export interface Road {
  id: string;
  points: [number, number][];
  /** Stretches set by hand, in order along the road. */
  stretches?: RoadStretch[];
  /**
   * A maritime route (format 13, Caleb): over the sea and lakes and along rivers, carried over
   * land where it crosses it; drawn in longer, finer dashes, with no stretches.
   */
  water?: true;
}

/** The kinds of map text, as in Nortantis (Caleb), each with its own font and size. */
export type TextKind = 'title' | 'region' | 'range' | 'mountain' | 'city' | 'lake' | 'river' | 'road';

/** A piece of text on the map (Stage 8). */
export interface MapText {
  id: string;
  kind: TextKind;
  /** The words; a line break starts a new line (straight text only). */
  text: string;
  /** Its middle, in map units. */
  x: number;
  y: number;
  /** Straight text: turned this many degrees clockwise. */
  angle?: number;
  /** Its size, as a multiple of its kind's size. */
  scale?: number;
  /** Curved text: the line it follows, in map units from (x, y). */
  curve?: [number, number][];
  /** A node (Stage 8): the ID of the entry this text stands for on the map. */
  entry?: string;
}

/**
 * A cliff (Caleb, after Stage 7: along the borders between polygons, like a river, rather than
 * an icon): its chain of polygon corners. The drop is on the right of the line as it runs from
 * its first corner to its last (seen on the map, north up), so reversing the chain turns the
 * drop the other way. A cliff whose first and last corners are the same is a ring.
 */
export interface Cliff {
  id: string;
  /** Its chain of polygon corners (vertex indices of the map's graph). */
  vertices: number[];
  /** How far it drops, in meters. */
  meters: number;
}

/**
 * A river: it runs along the borders between polygons (format 7), from its source to its
 * mouth. It widens toward the mouth, and below where other rivers join it.
 */
export interface River {
  id: string;
  /** Its chain of polygon corners (vertex indices of the map's graph), from source to mouth: the borders it follows. */
  vertices: number[];
  /** Its own width at the mouth, in map units (rivers joining it add to the width below them). */
  width: number;
  /**
   * Only on a river saved before rivers followed borders (format 6): its old line, x, y in map
   * units, from source to mouth. When its map is opened it is moved onto the borders nearest
   * this line, and this is dropped.
   */
  points?: [number, number][];
}

/** How a biome shows on the fantasy atlas (Stage 3): a set of icons drawn in code, or nothing. */
export type IconSet = 'deciduous' | 'pine' | 'jungle' | 'cactus' | 'shrub' | 'grass' | 'dunes' | 'reeds' | 'none';

/**
 * Elevation-based geography (Stage 4): the terrain icons. (Valleys, canyons and passes were
 * dropped at Caleb's request; cliffs became lines along polygon borders, see Cliff.)
 */
export type TerrainKind = 'hill' | 'mountain' | 'volcano' | 'plateau';

/** Settlement icons (Stage 8), picked by hand when placing. */
export type SettlementKind = 'farm' | 'village' | 'town' | 'city' | 'walled-city' | 'castle' | 'port' | 'ruins';
export const SETTLEMENT_KINDS: readonly SettlementKind[] = ['farm', 'village', 'town', 'city', 'walled-city', 'castle', 'port', 'ruins'];

/** Anything that can be placed as a single icon: terrain, a biome's plants and ground, a waterfall (Stage 5) or a settlement (Stage 8). */
export type IconKind = TerrainKind | Exclude<IconSet, 'none'> | 'waterfall' | SettlementKind;

export const TERRAIN_KINDS: readonly TerrainKind[] = ['mountain', 'hill', 'volcano', 'plateau'];
export const ICON_KINDS: readonly IconKind[] = [...TERRAIN_KINDS, 'deciduous', 'pine', 'jungle', 'cactus', 'shrub', 'grass', 'dunes', 'reeds', 'waterfall', ...SETTLEMENT_KINDS];

/**
 * An icon placed by hand. It stays exactly where Caleb put it. Terrain icons also shape
 * the elevation around them, and win over it ("icons come before elevation").
 */
export interface PlacedIcon {
  id: string;
  kind: IconKind;
  /** Ground point, in map units. */
  x: number;
  y: number;
  /** Width in map units. */
  size: number;
  /** Which of the kind's drawings. */
  variant?: number;
  /** Waterfalls: the compass direction the water falls toward, in degrees (0 north, 90 east, 180 south, toward the viewer). One taken over from a cliff keeps the way it fell there. */
  angle?: number;
  /** Meters: the top of a hill, mountain, volcano or plateau. */
  meters?: number;
  /** Settlements: the roofs' color on the painterly map, #rrggbb (Caleb: chosen for each). */
  color?: string;
  /** A node (Stage 8): the ID of the entry this icon stands for on the map. */
  entry?: string;
}

/** A biome's structured fields. Biomes are for land only. */
export interface BiomeFields {
  /** Color on the painterly map, #rrggbb. */
  color: string;
  /** Icons on both maps (in ink on the atlas, in color on the painterly map). */
  icons: IconSet;
}

/** One world: everything except its blobs. */
export interface WorldDoc {
  id: string;
  name: string;
  /** ISO timestamps. */
  createdAt: string;
  updatedAt: string;
  records: Record<string, WorldRecord>;
  /** The world map: null until it is set up. */
  map: MapInfo | null;
  /** Regional maps (format 14), in the order they were made. */
  regionalMaps: RegionalMap[];
  /** City maps (format 15), in the order they were made: at most one for each settlement. */
  cityMaps: CityMap[];
  /** Building plans (format 16), in the order they were made: at most one for each landmark entry. */
  buildingPlans: BuildingPlan[];
}

/** What the world list on Home needs, kept apart so Home does not load whole worlds. */
export interface WorldMeta {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

/** An image or other binary file that belongs to a world. */
export interface WorldBlob {
  worldId: string;
  id: string;
  /** Media type, e.g. image/webp. */
  type: string;
  data: Blob;
}

export function metaOf(doc: WorldDoc): WorldMeta {
  return { id: doc.id, name: doc.name, createdAt: doc.createdAt, updatedAt: doc.updatedAt };
}
