import type { MapInfo, PlacedIcon } from '../world/types';
import type { Graph } from './graph';
import { iconBox, placedToPlacement, placementLook } from './icons';

// A regional map (format 14, Caleb): a section of the world map, kept as the world map was when
// it was made, and not edited. It is drawn by the map's own renderer from its own copy of the
// world map, shown only within its box (zoomed and moved within it, Caleb), so it looks as the
// world map did there, its icons blown up with the zoom. Later changes to the world map do not
// reach it.
//
// What is kept: the world map's land, biomes, elevation and regions (a copy of each; the polygons
// are shared, as a world map's polygons never change), its rivers, cliffs, roads, text and
// decorations (all of them: they are few, and how each is drawn can depend on the others), and
// the icons placed by hand whose drawings reach into the box.

/** A box on the world map, in its map units. */
export interface RegionBox {
  x: number;
  y: number;
  width: number;
  height: number;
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

/** Whether an icon placed by hand may show in the box: its drawing, with room for the parts that reach past its frame. */
export function iconReaches(i: PlacedIcon, box: RegionBox) {
  const p = placedToPlacement(i);
  const b = iconBox(p, placementLook(p));
  const m = i.size * 0.5;
  return i.x + b.left + b.width + m >= box.x && i.x + b.left - m <= box.x + box.width && i.y + b.top + b.height + m >= box.y && i.y + b.top - m <= box.y + box.height;
}

/** A biome's plant taken over by hand (its key in MapInfo.hiddenAuto) is kept when its polygon is near the box; other keys are kept. */
const PLANT_KEY = /^p(\d+)\./;

/** The world map's items as a regional map of `box` keeps them. */
export function sectionItems(map: MapInfo, graph: Graph, box: RegionBox): Pick<MapInfo, 'icons' | 'hiddenAuto' | 'rivers' | 'cliffs' | 'texts' | 'roads' | 'decorations'> {
  const near = graph.spacing * 3;
  const hiddenAuto = map.hiddenAuto.filter((key) => {
    const m = PLANT_KEY.exec(key);
    if (!m) return true;
    const c = Number(m[1]);
    if (c >= graph.cellCount) return false;
    const x = graph.centers[c * 2];
    const y = graph.centers[c * 2 + 1];
    return x >= box.x - near && x <= box.x + box.width + near && y >= box.y - near && y <= box.y + box.height + near;
  });
  return {
    icons: map.icons.filter((i) => iconReaches(i, box)).map((i) => ({ ...i })),
    hiddenAuto,
    rivers: map.rivers.map((r) => ({ ...r, vertices: [...r.vertices] })),
    cliffs: map.cliffs.map((c) => ({ ...c, vertices: [...c.vertices] })),
    texts: map.texts.map((t) => ({ ...t })),
    roads: map.roads.map((r) => ({ ...r })),
    decorations: map.decorations.map((d) => ({ ...d })),
  };
}
