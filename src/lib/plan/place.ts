import { LANDMARK_PICTURES, footprintOf, pictureOf, type LandmarkPicture } from '../city/landmarks';
import type { PlanKind, WorldDoc } from '../world/types';

// What a building plan (format 16, Caleb) is laid out from: its landmark entry's Kind, and the
// footprint of the landmark it is linked to on a city map (the first), when it is: a plan follows
// it there. Otherwise its size comes from its kind, the same as a landmark placed by hand on a
// city map at its first size, so the two match.

/** The landmark entry Kinds (Caleb's starter list) and the layout each is laid out as; a Ruin is laid out as a building kind picked in the maker, then made ruined. */
const KIND_LAYOUT: Record<string, PlanKind | 'ruin'> = {
  castle: 'castle',
  fortress: 'fortress',
  temple: 'temple',
  shrine: 'shrine',
  tower: 'tower',
  lighthouse: 'lighthouse',
  tomb: 'tomb',
  mine: 'mine',
  bridge: 'bridge',
  port: 'port',
  battlefield: 'battlefield',
  monument: 'monument',
  ruin: 'ruin',
};

/** The building kinds a Ruin can be laid out as before it is made ruined (Caleb: picked in the maker). */
export const RUIN_KINDS = ['castle', 'fortress', 'temple', 'shrine', 'tower', 'lighthouse', 'tomb'] as const satisfies readonly PlanKind[];

/** How each layout is called in the maker. */
export const PLAN_LABEL: Record<PlanKind, string> = {
  castle: 'Castle',
  fortress: 'Fortress',
  temple: 'Temple',
  shrine: 'Shrine',
  tower: 'Tower',
  lighthouse: 'Lighthouse',
  tomb: 'Tomb',
  mine: 'Mine',
  bridge: 'Bridge',
  port: 'Port',
  battlefield: 'Battlefield',
  monument: 'Monument',
  hall: 'Plain building',
};

/** A layout's footprint when the landmark is not on a city map, in meters (east to west, north to south). */
const KIND_SIZE: Record<PlanKind, [number, number]> = {
  castle: [30, 30],
  fortress: [36, 36],
  temple: [30, 30 * LANDMARK_PICTURES.temple.depth],
  shrine: [8, 8 * LANDMARK_PICTURES.shrine.depth],
  tower: [9, 9],
  lighthouse: [10, 10],
  tomb: [8, 8 * LANDMARK_PICTURES.tomb.depth],
  monument: [6, 6],
  mine: [60, 60],
  bridge: [40, 8],
  port: [80, 60],
  battlefield: [200, 150],
  hall: [24, 16],
};

/** The layout a landmark Kind is laid out as: its own where it has one, a plain building (a hall with rooms) for a Wonder and any kind typed in. */
export function layoutOfKind(kind: unknown): PlanKind | 'ruin' {
  const k = typeof kind === 'string' ? kind.trim().toLowerCase() : '';
  return KIND_LAYOUT[k] ?? 'hall';
}

export interface PlanPlace {
  /** The entry's Kind as written, and the layout it gives. */
  kindText: string;
  layout: PlanKind | 'ruin';
  /** The footprint, in meters, east to west and north to south. */
  width: number;
  depth: number;
  /** The city map it was taken from, if any: its settlement's name. */
  from: { city: string; settlement: string; picture: LandmarkPicture } | null;
}

/** What a landmark entry's building plan is laid out from, now. */
export function planPlace(doc: WorldDoc, landmark: string): PlanPlace | null {
  const entry = doc.records[landmark];
  if (entry?.kind !== 'landmark') return null;
  const kindText = typeof entry.fields?.kind === 'string' ? entry.fields.kind.trim() : '';
  const layout = layoutOfKind(kindText);
  for (const c of doc.cityMaps)
    for (const l of c.landmarks) {
      if (l.entry !== landmark) continue;
      const picture = pictureOf(l, doc);
      const f = footprintOf(l, picture);
      return { kindText, layout, width: f.x1 - f.x0, depth: f.y1 - f.y0, from: { city: c.id, settlement: doc.records[c.settlement]?.name || 'Untitled settlement', picture } };
    }
  const [width, depth] = KIND_SIZE[layout === 'ruin' ? 'castle' : layout];
  return { kindText, layout, width, depth, from: null };
}

/** A layout's footprint when not taken from a city map. */
export function kindSize(kind: PlanKind): [number, number] {
  return KIND_SIZE[kind];
}
