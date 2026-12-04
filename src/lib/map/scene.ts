import type { Cliff, MapInfo, PlacedIcon, WorldDoc } from '../world/types';
import { slotLooks, type SlotLook } from './biomes';
import { cliffDrawings, cliffWaterfalls, riversAtFalls, underCliffs, type AutoWaterfall } from './cliffs';
import { buildCoast } from './coast';
import type { NoisyEdges } from './noisy';
import type { Scene } from './render';
import { rangeDrawing } from './ranges';
import { nearRoads, roadDrawings } from './roads';
import { riverShapes } from './rivers';
import { computeHeights } from './terrain';
import type { Graph } from './graph';
import { placeIcons, placedToPlacement, variantsOf, type Placement } from './icons';
import { underRivers, type RiverShape } from './rivers';
import { underTerrain } from './terrain';

export { placedToPlacement };

/** Back to front by ground point (a waterfall's point is its lip, so it goes by its foot). */
const depth = (p: Placement) => (p.set === 'waterfall' ? p.y + p.size * 0.7 : p.y);

/**
 * The icons placed by hand as the map draws them, back to front, each with the icon it came from:
 * worked out once for each list of them. A brush stroke changes the biomes' plants every frame
 * but not these, and on a map with tens of thousands of plants put on by hand, sorting them all
 * again every frame slowed the stroke down.
 */
const placedOrder = new WeakMap<PlacedIcon[], { list: Placement[]; from: PlacedIcon[] }>();
function placedBackToFront(placed: PlacedIcon[]) {
  let o = placedOrder.get(placed);
  if (!o) {
    const all = placed.map(placedToPlacement);
    const order = all.map((_, i) => i).sort((a, b) => depth(all[a]) - depth(all[b]));
    o = { list: order.map((i) => all[i]), from: order.map((i) => placed[i]) };
    placedOrder.set(placed, o);
  }
  return o;
}

/**
 * Every icon the map draws, back to front: a biome's plants (kept off terrain icons placed
 * by hand, the rivers and the cliffs' faces), the waterfalls where rivers go over cliffs out of
 * sight (`falls`; the ones down a cliff's face are drawn with the cliff), and the icons placed
 * by hand (those `keep` says to, when given). Used by the editor's map and by the preview of a
 * generated map. (The cliffs themselves are drawn before all of these.)
 */
export function mapIcons(g: Graph, land: Uint8Array, biome: Uint8Array, looks: (SlotLook | null)[], seed: number, placed: PlacedIcon[], hidden: ReadonlySet<string>, shapes: RiverShape[], cliffs: Cliff[], falls: AutoWaterfall[], keep?: (p: PlacedIcon) => boolean, mountains?: Uint8Array): Placement[] {
  const keepOff = underTerrain(g, keep ? placed.filter(keep) : placed);
  const wet = underRivers(g, shapes);
  const faces = underCliffs(g, cliffs);
  for (let c = 0; c < keepOff.length; c++) keepOff[c] |= wet[c] | faces[c];
  // A regional map's mountains, with no plants on them or on the land their peaks stand in front of.
  if (mountains) for (let c = 0; c < keepOff.length; c++) keepOff[c] |= mountains[c];
  const auto: Placement[] = placeIcons(g, land, biome, looks, seed, keepOff, hidden);
  for (const w of falls) {
    if (w.sheet || hidden.has(w.key)) continue;
    let h = 0;
    for (let i = 0; i < w.key.length; i++) h = (h * 31 + w.key.charCodeAt(i)) | 0;
    auto.push({ x: w.x, y: w.y, size: w.size, set: 'waterfall', variant: Math.abs(h) % variantsOf('waterfall'), angle: w.angle, auto: w.key });
  }
  auto.sort((a, b) => depth(a) - depth(b));
  // The icons placed by hand, already in order, merged in; where two are level, the app's own go first, as one sort of
  // everything (the app's own listed first) puts them.
  const { list, from } = placedBackToFront(placed);
  const all: Placement[] = [];
  let i = 0;
  for (let j = 0; j < list.length; j++) {
    if (keep && !keep(from[j])) continue;
    const d = depth(list[j]);
    while (i < auto.length && depth(auto[i]) <= d) all.push(auto[i++]);
    all.push(list[j]);
  }
  while (i < auto.length) all.push(auto[i++]);
  return all;
}

/**
 * The whole map as the renderer draws it, built in one go (for a read-only copy of the map, such
 * as the one under the diplomacy web): land, biomes, rivers and waterfalls, cliffs, roads and
 * icons; no text, decorations or overlays.
 */
export function wholeScene(doc: WorldDoc, map: MapInfo, data: { graph: Graph; land: Uint8Array; biome: Uint8Array; elevation: Int16Array; mountains?: Uint8Array }, noisy: NoisyEdges): Scene {
  const g = data.graph;
  const hidden = new Set(map.hiddenAuto);
  const looks = slotLooks(doc, map);
  const shapes = riverShapes(map.rivers, g, noisy);
  const falls = cliffWaterfalls(g, noisy, data.land, shapes, map.cliffs, hidden);
  const rivers = riversAtFalls(shapes, falls, g.spacing);
  const roads = roadDrawings(map.roads, g, noisy, data.land, map.icons.map(placedToPlacement), rivers, map.cliffs);
  const mountains = data.mountains ? rangeDrawing(g, noisy, data.land, data.mountains, map.seed) : null;
  let icons = mapIcons(g, data.land, data.biome, looks, map.seed, map.icons, hidden, shapes, map.cliffs, falls, undefined, mountains?.under);
  if (roads.length) {
    const near = nearRoads(roads, g.spacing);
    icons = icons.filter((p) => !(p.auto?.startsWith('p') && near(p.x, p.y)));
  }
  return {
    graph: g,
    land: data.land,
    biome: data.biome,
    coast: buildCoast(g, data.land, noisy),
    looks,
    icons,
    heights: computeHeights(g, data.land, data.elevation, map.icons, map.cliffs),
    overlay: false,
    rivers,
    cliffs: cliffDrawings(map.cliffs, g, noisy, falls),
    roads,
    noisy,
    mountains,
  };
}
