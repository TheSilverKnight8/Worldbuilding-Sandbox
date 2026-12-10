import type { MapInfo, RegionalMap, WorldDoc } from './types';

// A world's maps (format 14): the world map, and the regional maps made from it (Caleb). Each is
// called by a key: WORLD_MAP for the world map, a regional map's own ID for the others.

/** The world map's key. Regional maps' keys are their IDs, which never take this form. */
export const WORLD_MAP = 'world';

/** A map's stored description, by key (null if the world has no such map). */
export function mapInfoOf(doc: WorldDoc, key: string): MapInfo | null {
  if (key === WORLD_MAP) return doc.map;
  return doc.regionalMaps.find((r) => r.id === key)?.map ?? null;
}

/** The regional map with this key, if there is one. */
export function regionalMapOf(doc: WorldDoc, key: string): RegionalMap | undefined {
  return key === WORLD_MAP ? undefined : doc.regionalMaps.find((r) => r.id === key);
}

/** The world with one map's description changed by `fn` (the same world when there is no such map or nothing changed). */
export function withMapInfo(doc: WorldDoc, key: string, fn: (m: MapInfo) => MapInfo): WorldDoc {
  if (key === WORLD_MAP) {
    if (!doc.map) return doc;
    const map = fn(doc.map);
    return map === doc.map ? doc : { ...doc, map };
  }
  const i = doc.regionalMaps.findIndex((r) => r.id === key);
  if (i < 0) return doc;
  const r = doc.regionalMaps[i];
  const map = fn(r.map);
  if (map === r.map) return doc;
  const regionalMaps = [...doc.regionalMaps];
  regionalMaps[i] = { ...r, map };
  return { ...doc, regionalMaps };
}

/** Every map of the world, the world map first: its key, its name, and its description. */
export function allMaps(doc: WorldDoc): { key: string; name: string; info: MapInfo }[] {
  const out: { key: string; name: string; info: MapInfo }[] = [];
  if (doc.map) out.push({ key: WORLD_MAP, name: 'World map', info: doc.map });
  for (const r of doc.regionalMaps) out.push({ key: r.id, name: r.name, info: r.map });
  return out;
}

/** The world with every map's description changed by `fn` (kept as the same objects where nothing changed). */
export function withEveryMap(doc: WorldDoc, fn: (m: MapInfo, key: string) => MapInfo): WorldDoc {
  let next = doc;
  for (const { key } of allMaps(doc)) next = withMapInfo(next, key, (m) => fn(m, key));
  return next;
}
