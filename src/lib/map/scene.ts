import type { Cliff, MapInfo, PlacedIcon, WorldDoc } from '../world/types';
import { slotLooks, type SlotLook } from './biomes';
import { cliffDrawings, cliffWaterfalls, riversAtFalls, underCliffs, type AutoWaterfall } from './cliffs';
import { buildCoast } from './coast';
import type { NoisyEdges } from './noisy';
import type { Scene } from './render';
import { nearRoads, roadDrawings } from './roads';
import { riverShapes } from './rivers';
import { computeHeights } from './terrain';
import type { Graph } from './graph';
import { placeIcons, placedToPlacement, variantsOf, type Placement } from './icons';
import { underRivers, type RiverShape } from './rivers';
import { underTerrain } from './terrain';

export { placedToPlacement };

/**
 * Every icon the map draws, back to front: a biome's plants (kept off terrain icons placed
 * by hand, the rivers and the cliffs' faces), the waterfalls where rivers go over cliffs out of
 * sight (`falls`; the ones down a cliff's face are drawn with the cliff), and the icons placed
 * by hand. Used by the editor's map and by the preview of a generated map. (The cliffs
 * themselves are drawn before all of these.)
 */
export function mapIcons(g: Graph, land: Uint8Array, biome: Uint8Array, looks: (SlotLook | null)[], seed: number, placed: PlacedIcon[], hidden: ReadonlySet<string>, shapes: RiverShape[], cliffs: Cliff[], falls: AutoWaterfall[]): Placement[] {
  const keepOff = underTerrain(g, placed);
  const wet = underRivers(g, shapes);
  const faces = underCliffs(g, cliffs);
  for (let c = 0; c < keepOff.length; c++) keepOff[c] |= wet[c] | faces[c];
  const all: Placement[] = placeIcons(g, land, biome, looks, seed, keepOff, hidden);
  for (const w of falls) {
    if (w.sheet || hidden.has(w.key)) continue;
    let h = 0;
    for (let i = 0; i < w.key.length; i++) h = (h * 31 + w.key.charCodeAt(i)) | 0;
    all.push({ x: w.x, y: w.y, size: w.size, set: 'waterfall', variant: Math.abs(h) % variantsOf('waterfall'), angle: w.angle, auto: w.key });
  }
  for (const p of placed) all.push(placedToPlacement(p));
  // Back to front by ground point (a waterfall's point is its lip, so it goes by its foot).
  const depth = (p: Placement) => (p.set === 'waterfall' ? p.y + p.size * 0.7 : p.y);
  all.sort((a, b) => depth(a) - depth(b));
  return all;
}

/**
 * The whole map as the renderer draws it, built in one go (for a read-only copy of the map, such
 * as the one under the diplomacy web): land, biomes, rivers and waterfalls, cliffs, roads and
 * icons; no text, decorations or overlays.
 */
export function wholeScene(doc: WorldDoc, map: MapInfo, data: { graph: Graph; land: Uint8Array; biome: Uint8Array; elevation: Int16Array }, noisy: NoisyEdges): Scene {
  const g = data.graph;
  const hidden = new Set(map.hiddenAuto);
  const looks = slotLooks(doc, map);
  const shapes = riverShapes(map.rivers, g, noisy);
  const falls = cliffWaterfalls(g, noisy, data.land, shapes, map.cliffs, hidden);
  const rivers = riversAtFalls(shapes, falls, g.spacing);
  const roads = roadDrawings(map.roads, g, noisy, data.land, map.icons.map(placedToPlacement), rivers, map.cliffs);
  let icons = mapIcons(g, data.land, data.biome, looks, map.seed, map.icons, hidden, shapes, map.cliffs, falls);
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
  };
}
