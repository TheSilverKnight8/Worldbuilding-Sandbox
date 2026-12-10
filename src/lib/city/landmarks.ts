import type { CityLandmark, WorldDoc } from '../world/types';

// Landmarks on a city map (city maps, part 2, Caleb): the important buildings, drawn as pictures
// seen from the south (never turned: the map is seen from the south, as the world map's icons
// are), each standing on its footprint. One may be linked to a landmark entry; its picture then
// follows the entry's Kind where that kind has a town picture (Caleb), worked out each time it is
// drawn, never stored.

/** The landmark kinds that have a picture on a city map, by the landmark entry Kind they match. */
export const LANDMARK_PICTURES = {
  castle: { label: 'Castle', depth: 1 },
  fortress: { label: 'Fortress', depth: 1 },
  temple: { label: 'Temple', depth: 0.55 },
  shrine: { label: 'Shrine', depth: 0.8 },
  tower: { label: 'Tower', depth: 1 },
  monument: { label: 'Monument', depth: 1 },
  lighthouse: { label: 'Lighthouse', depth: 1 },
  tomb: { label: 'Tomb', depth: 0.8 },
} as const;

export type LandmarkPicture = keyof typeof LANDMARK_PICTURES;

const isPicture = (k: string): k is LandmarkPicture => Object.prototype.hasOwnProperty.call(LANDMARK_PICTURES, k);

/** A landmark entry Kind's picture on a city map, if it has one ("Temple" → temple). */
export function pictureOfKind(kind: unknown): LandmarkPicture | null {
  if (typeof kind !== 'string') return null;
  const k = kind.trim().toLowerCase();
  return isPicture(k) ? k : null;
}

/** The picture a landmark is drawn as: its linked entry's Kind where that has a picture, else its own kind. */
export function pictureOf(l: CityLandmark, doc: WorldDoc | null): LandmarkPicture {
  const entry = l.entry && doc ? doc.records[l.entry] : undefined;
  const linked = entry?.kind === 'landmark' ? pictureOfKind(entry.fields?.kind) : null;
  return linked ?? (isPicture(l.kind) ? l.kind : 'tower');
}

/** A landmark's footprint on the ground, in meters: `size` across (east to west), its depth by kind. */
export function footprintOf(l: CityLandmark, picture: LandmarkPicture) {
  const w = l.size;
  const d = l.size * LANDMARK_PICTURES[picture].depth;
  return { x0: l.x - w / 2, y0: l.y - d / 2, x1: l.x + w / 2, y1: l.y + d / 2 };
}

/** The label a landmark is called by on its map: the linked entry's name, or its kind. */
export function landmarkLabel(l: CityLandmark, doc: WorldDoc | null) {
  const entry = l.entry && doc ? doc.records[l.entry] : undefined;
  return entry?.name || LANDMARK_PICTURES[pictureOf(l, doc)].label;
}
