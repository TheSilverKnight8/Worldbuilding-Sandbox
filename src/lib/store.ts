import { useSyncExternalStore } from 'react';
import { MAX_WORLDS } from '../config';
import { addWorld, deleteBlob, deleteWorldData, getBlob, listBlobs, listWorlds, putBlob, readDoc, saveWorld, storageMessage, writeWorld } from './db';
import { newId } from './ids';
import { MAX_BIOMES, biomeRecord, seedBiomes, slotFor } from './map/biomes';
import { DEFAULT_CELLS, elevationFromBlob, elevationToBlob, generateGraph, graphFromBlob, graphToBlob, landFromBlob, landToBlob, mapUnitsFor, regionFromBlob, regionToBlob, type Graph } from './map/graph';
import { pickColor } from './world/colors';
import { GEN_BIOMES, type GeneratedMap } from './map/generate';
import { fitCliffs } from './map/cliffs';
import { fitRivers } from './map/rivers';
import { DEFAULT_LAND_ELEVATION } from './map/terrain';
import { newSeed } from './rng';
import { FORMAT_VERSION, download, emptyRegions, exportFile, exportFileName, readCityBulk, readExportFile, readPlanBulk, readWorld } from './world/format';
import { KIND_LABEL, linksIn, withoutRef, type EntryKind } from './world/entries';
import { WORLD_MAP, mapInfoOf, withEveryMap, withMapInfo } from './world/maps';
import { lastMapFor } from './session';
import { checkBox, sectionItems, type RegionBox } from './map/regional';
import type { CityLayout } from './city/generate';
import { isPlaced } from './city/place';
import { LANDMARK_PICTURES, pictureOf } from './city/landmarks';
import type { PlanLayout } from './plan/generate';
import { metaOf, type BiomeFields, type BuildingPlan, type CityMap, type Cliff, type MapText, type FieldValue, type IconSet, type MapInfo, type PlacedIcon, type RegionalMap, type River, type Road, type Decoration, type RegionLayer, REGION_LAYERS, type WorldBlob, type WorldDoc, type WorldMeta, type WorldRecord } from './world/types';

export interface SaveStatus {
  state: 'saved' | 'saving' | 'error';
  message?: string;
}

/** The world on screen, if any. Only one world is open at a time. */
export type OpenWorld =
  | { kind: 'none' }
  | { kind: 'loading'; id: string }
  | { kind: 'ready'; world: WorldDoc }
  | { kind: 'missing'; id: string }
  /** Open in another tab or window of the app, which would overwrite changes made here. */
  | { kind: 'elsewhere'; id: string }
  | { kind: 'error'; id: string; message: string };

export interface StorageInfo {
  /** Whether Chrome has agreed to keep this site's storage when the disk runs low. null: not known. */
  persisted: boolean | null;
  /** Bytes used by this site, as the browser reports it. */
  usage: number | null;
}

export interface AppState {
  boot: { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string };
  /** Oldest first, so each world keeps its slot. */
  worlds: WorldMeta[];
  open: OpenWorld;
  save: SaveStatus;
  storage: StorageInfo;
  /** A message about the open world, shown until dismissed. */
  notice: string | null;
  /** The map shown (format 14): WORLD_MAP, or a regional map's key. */
  mapKey: string;
  /** Goes up each time a map's data finishes loading (for views that read a map other than the one shown). */
  mapsLoaded: number;
  /** A regional map is being made: its box is being chosen on the world map. */
  makingRegional: boolean;
  /** The city map shown in the Map view instead of the map (format 15), or null. */
  cityKey: string | null;
  /** The settlement whose city map is being made (its preview shown in the Map view), or null. */
  makingCity: string | null;
  /** The building plan shown in the Map view instead of the map (format 16), or null. */
  planKey: string | null;
  /** The landmark entry whose building plan is being made (its preview shown in the Map view), or null. */
  makingPlan: string | null;
}

let state: AppState = {
  boot: { kind: 'loading' },
  worlds: [],
  open: { kind: 'none' },
  save: { state: 'saved' },
  storage: { persisted: null, usage: null },
  notice: null,
  mapKey: WORLD_MAP,
  mapsLoaded: 0,
  makingRegional: false,
  cityKey: null,
  makingCity: null,
  planKey: null,
  makingPlan: null,
};

/** The Map view showing a map: no city map or building plan shown or being made. */
const NO_SHEET = { cityKey: null, makingCity: null, planKey: null, makingPlan: null } as const;

export function dismissNotice() {
  set({ notice: null });
}

const listeners = new Set<() => void>();
function set(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function getState() {
  return state;
}

/** Reads part of the app state and re-renders when it changes. The selector must return something already in the state (not a new object). */
export function useApp<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

const byCreated = (a: WorldMeta, b: WorldMeta) => a.createdAt.localeCompare(b.createdAt);

function setWorldMeta(meta: WorldMeta) {
  const rest = state.worlds.filter((w) => w.id !== meta.id);
  set({ worlds: [...rest, meta].sort(byCreated) });
}

// ---------------------------------------------------------------- start

export async function initApp() {
  try {
    const worlds = await listWorlds();
    set({ boot: { kind: 'ready' }, worlds: worlds.sort(byCreated) });
  } catch (e) {
    set({ boot: { kind: 'error', message: storageMessage(e) } });
    return;
  }
  void refreshStorage();
}

/**
 * Asks Chrome to keep this site's storage even when the disk runs low (persistent
 * storage). Chrome decides on its own whether to agree; asking again later can change
 * the answer. Also reads how much space the site uses.
 */
export async function refreshStorage() {
  const s = navigator.storage;
  if (!s) return;
  try {
    let persisted = s.persisted ? await s.persisted() : null;
    if (!persisted && state.worlds.length > 0 && s.persist) persisted = await s.persist();
    const estimate = s.estimate ? await s.estimate() : undefined;
    set({ storage: { persisted, usage: estimate?.usage ?? null } });
  } catch {
    // Unknown; the line on Home just says less.
  }
}

// ---------------------------------------------------------------- worlds

export type Result<T = undefined> = { ok: true; value: T } | { ok: false; reason: string; full?: boolean };

const FULL = `There are already ${MAX_WORLDS} worlds, the most the app holds. Delete one first.`;

export async function createWorld(name: string): Promise<Result<string>> {
  if (state.worlds.length >= MAX_WORLDS) return { ok: false, reason: FULL, full: true };
  const now = new Date().toISOString();
  const doc: WorldDoc = { id: newId(), name: name.trim() || 'Untitled world', createdAt: now, updatedAt: now, records: {}, map: null, regionalMaps: [], cityMaps: [], buildingPlans: [] };
  try {
    await writeWorld(metaOf(doc), { id: doc.id, version: FORMAT_VERSION, doc });
  } catch (e) {
    return { ok: false, reason: storageMessage(e) };
  }
  setWorldMeta(metaOf(doc));
  void refreshStorage();
  return { ok: true, value: doc.id };
}

export async function deleteWorld(id: string): Promise<Result> {
  const o = state.open;
  if (o.kind !== 'none' && (o.kind === 'ready' ? o.world.id : o.id) === id) await closeWorld();
  try {
    await deleteWorldData(id);
  } catch (e) {
    return { ok: false, reason: storageMessage(e) };
  }
  set({ worlds: state.worlds.filter((w) => w.id !== id) });
  void refreshStorage();
  return { ok: true, value: undefined };
}

// ---------------------------------------------------------------- the open world

let openToken = 0;
let releaseLock: (() => void) | null = null;

/**
 * Holds a lock on the world while it is open, so the same world cannot be open in two
 * tabs or windows at once (each would save over the other's changes). Resolves to the
 * function that lets go of it, or null if another tab holds it. It waits a moment first,
 * because a lock let go of a moment ago (leaving and reopening the same world) can take
 * a little while to become free.
 */
function lockWorld(id: string): Promise<(() => void) | null> {
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise((acquired) => {
    navigator.locks
      .request(`world:${id}`, { signal: AbortSignal.timeout(1500) }, () => new Promise<void>((release) => acquired(release)))
      .catch(() => acquired(null));
  });
}

function unlock() {
  releaseLock?.();
  releaseLock = null;
}

export async function openWorld(id: string) {
  const o = state.open;
  if (o.kind === 'ready' && o.world.id === id) return;
  await closeWorld();
  const token = ++openToken;
  // Another world was asked for (or this one closed) while this one was loading.
  const stale = () => token !== openToken;
  set({ open: { kind: 'loading', id } });
  const release = await lockWorld(id);
  if (!release) {
    if (!stale()) set({ open: { kind: 'elsewhere', id } });
    return;
  }
  if (stale()) return release();
  releaseLock = release;
  try {
    const stored = await readDoc(id);
    if (stale()) return; // closeWorld has already let go of the lock
    if (!stored) {
      unlock();
      return set({ open: { kind: 'missing', id } });
    }
    // Only the city map or building plan shown last is read now; the others when shown (Caleb, after
    // size testing). A world in an older format has them all read, to be saved again whole in the current one.
    const lastShown = lastMapFor(id).get();
    const keep = lastShown?.startsWith(CITY_PREFIX) ? lastShown.slice(CITY_PREFIX.length) : lastShown?.startsWith(PLAN_PREFIX) ? lastShown.slice(PLAN_PREFIX.length) : null;
    const whole = await withItems(id, stored.doc, stored.version === FORMAT_VERSION ? { keep } : undefined);
    if (stale()) return;
    const parsed = readWorld(whole.doc, stored.version);
    if (!parsed.ok) {
      unlock();
      return set({ open: { kind: 'error', id, message: parsed.reason } });
    }
    unloaded = new Set(whole.deferred);
    let world = parsed.data;
    let lostMap = false;
    let seeded = false;
    if (world.map) {
      const loaded = await loadMap(id, world.map);
      if (stale()) return;
      if (loaded) loadedMaps.set(WORLD_MAP, loaded.data);
      else {
        // The map's stored data is unreadable. Show the setup screen rather than a broken map.
        world = { ...world, map: null };
        lostMap = true;
      }
      if (loaded?.reset) {
        dirtyLayers.add(WORLD_MAP);
        lostMap = true;
      }
    }
    // Rivers follow polygon borders: ones saved before that (or with a gap) are fitted to this map's borders.
    let riversFitted = false;
    const mapData = loadedMaps.get(WORLD_MAP);
    if (world.map && mapData && world.map.rivers.length) {
      const fit = fitRivers(mapData.graph, mapData.land, world.map.rivers);
      if (fit.changed) {
        world = { ...world, map: { ...world.map, rivers: fit.rivers } };
        riversFitted = true;
      }
    }
    // Cliffs are chains of this map's corners: one with a gap is joined up, one that does not fit is left out.
    if (world.map && mapData && world.map.cliffs.length) {
      const fit = fitCliffs(mapData.graph, world.map.cliffs);
      if (fit.changed) {
        world = { ...world, map: { ...world.map, cliffs: fit.cliffs } };
        riversFitted = true;
      }
    }
    // A map from before Stage 3 gets the starter biomes, once.
    if (world.map && !world.map.biomesSeeded) {
      const s = seedBiomes(world, world.map);
      world = { ...s.doc, map: s.map };
      seeded = true;
    }
    set({ open: { kind: 'ready', world }, save: { state: 'saved' }, mapKey: WORLD_MAP, makingRegional: false, ...NO_SHEET });
    emitMap('all');
    // The regional maps' items read from their own blobs are saved as they are. Those that were not
    // (in the record, from an imported file; or unreadable), and all of them when the world was
    // saved in an older format, are written to their blobs at the next save.
    let itemsToWrite = false;
    for (const r of world.regionalMaps) {
      if (stored.version === FORMAT_VERSION && whole.fromBlob.has(r.id)) savedItems.set(r.id, itemsOf(r.map));
      else itemsToWrite = true;
    }
    for (const k of APART_KINDS)
      for (const c of apartOf(world, k)) {
        if (unloaded.has(c.id)) continue;
        if (stored.version === FORMAT_VERSION && whole.fromBlob.has(c.id)) savedItems.set(c.id, partsOf(k, c));
        else itemsToWrite = true;
      }
    // A world saved by an older version of the app is saved again in the current format.
    if (stored.version < FORMAT_VERSION || lostMap || seeded || riversFitted || itemsToWrite) markDirty();
    const notices: string[] = [];
    if (lostMap) notices.push('Part of this map’s stored data could not be read and was reset.');
    if (whole.lost) notices.push(`The icons, rivers, roads and text of ${whole.lost === 1 ? 'a regional map' : `${whole.lost} regional maps`} could not be read.`);
    for (const k of APART_KINDS) {
      const n = whole.lostApart[k];
      if (n) notices.push(`${APART[k].what} ${n === 1 ? `a ${APART[k].one}` : `${n} ${APART[k].many}`} could not be read.`);
    }
    if (notices.length) set({ notice: notices.join(' ') });
    // The map shown last time, if it was a regional map that is still there.
    const last = lastShown;
    if (last && last !== WORLD_MAP && world.regionalMaps.some((r) => r.id === last)) await openMap(last);
    else if (last?.startsWith(CITY_PREFIX) && world.cityMaps.some((c) => c.id === last.slice(CITY_PREFIX.length))) openCity(last.slice(CITY_PREFIX.length));
    else if (last?.startsWith(PLAN_PREFIX) && world.buildingPlans.some((c) => c.id === last.slice(PLAN_PREFIX.length))) openPlan(last.slice(PLAN_PREFIX.length));
  } catch (e) {
    if (stale()) return;
    unlock();
    set({ open: { kind: 'error', id, message: storageMessage(e) } });
  }
}

export async function closeWorld() {
  openToken++;
  await flushSaves();
  unlock();
  loadedMaps.clear();
  loadingMaps.clear();
  dirtyLayers.clear();
  savedItems.clear();
  unloaded = new Set();
  loading.clear();
  if (state.open.kind !== 'none') set({ open: { kind: 'none' }, notice: null, mapKey: WORLD_MAP, makingRegional: false, ...NO_SHEET });
}

/** Changes the open world. Every change goes through here, and saves by itself. */
export function updateWorld(fn: (doc: WorldDoc) => WorldDoc) {
  const o = state.open;
  if (o.kind !== 'ready') return;
  const next = fn(o.world);
  if (next === o.world) return;
  const world = { ...next, updatedAt: new Date().toISOString() };
  set({ open: { kind: 'ready', world } });
  setWorldMeta(metaOf(world));
  markDirty();
}

/** Renames the open world (Caleb: from its name in the header). An empty name keeps the old one. */
export function renameWorld(name: string) {
  const next = name.trim();
  if (next) updateWorld((d) => (d.name === next ? d : { ...d, name: next }));
}

// ---------------------------------------------------------------- saving

// Changes save by themselves half a second after the last edit.
let dirty = false;
let timer: number | undefined;
let flushing: Promise<void> | null = null;

function markDirty() {
  dirty = true;
  set({ save: { state: 'saving' } });
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void flushSaves(), 500);
}

export function flushSaves(): Promise<void> {
  window.clearTimeout(timer);
  if (flushing) return flushing.then(() => (dirty ? flushSaves() : undefined));
  const o = state.open;
  if (!dirty || o.kind !== 'ready') return Promise.resolve();
  const doc = o.world;
  // Each map's land, biomes, elevation and regions save with the doc, in the same transaction, when they changed.
  const blobs: WorldBlob[] = [];
  const saved = [...dirtyLayers];
  for (const key of saved) {
    const data = loadedMaps.get(key);
    const info = mapInfoOf(doc, key);
    if (data && info) blobs.push(...layerBlobs(doc.id, info, data));
  }
  // The regional maps' items go in their own blobs, those changed since the last save only.
  const items = changedItems(doc);
  for (const c of items) blobs.push(c.blob);
  dirty = false;
  dirtyLayers.clear();
  savingLayers = new Set(saved);
  flushing = (async () => {
    try {
      await saveWorld(metaOf(doc), { id: doc.id, version: FORMAT_VERSION, doc: storedForm(doc) }, blobs);
      for (const c of items) savedItems.set(c.id, c.refs);
      set({ save: { state: dirty ? 'saving' : 'saved' } });
      unloadHidden();
    } catch (e) {
      dirty = true;
      for (const key of saved) dirtyLayers.add(key);
      set({ save: { state: 'error', message: storageMessage(e) } });
    } finally {
      savingLayers = new Set();
      flushing = null;
    }
  })();
  return flushing;
}

export function hasUnsavedChanges() {
  return dirty || flushing !== null;
}

// ---------------------------------------------------------------- regional maps' items, stored apart

// A regional map's icons, rivers, cliffs, text, roads and decorations are a copy of the world
// map's, and on a dense world map they are large. They are stored apart from the world's record
// (Caleb, after size testing): each regional map's in a blob of its own, written when the regional
// map is made and again only when they change (an entry deleted takes its links off), so a save
// stays as quick with many regional maps as with none. In the record a regional map has them
// left out and the blob's ID (`itemsBlob`); they are put back before the world is read
// (`withItems`), so the world is upgraded whole, and an exported file has them in the world as
// before. They are always written with the record in the format it is saved in.

const ITEM_FIELDS = ['icons', 'hiddenAuto', 'rivers', 'cliffs', 'texts', 'roads', 'decorations'] as const;

/** The blob a regional map's items are stored in. */
const itemsBlobOf = (map: MapInfo) => `${map.landBlob}-items`;

/** Each regional map's items as last saved (the lists themselves: a change to one makes a new list). */
const savedItems = new Map<string, unknown[]>();

const itemsOf = (map: MapInfo): unknown[] => ITEM_FIELDS.map((f) => map[f]);

/** The regional maps whose items changed since they were last saved, with their blobs. */
function changedItems(doc: WorldDoc) {
  const out: { id: string; refs: unknown[]; blob: WorldBlob }[] = [];
  for (const r of doc.regionalMaps) {
    const refs = itemsOf(r.map);
    const last = savedItems.get(r.id);
    if (last && last.every((v, i) => v === refs[i])) continue;
    const body: Record<string, unknown> = { version: FORMAT_VERSION };
    ITEM_FIELDS.forEach((f, i) => (body[f] = refs[i]));
    out.push({ id: r.id, refs, blob: { worldId: doc.id, id: itemsBlobOf(r.map), type: 'application/json', data: new Blob([JSON.stringify(body)], { type: 'application/json' }) } });
  }
  for (const k of APART_KINDS)
    for (const c of apartOf(doc, k)) {
      // Not in memory: stored as it is.
      if (unloaded.has(c.id)) continue;
      const refs = partsOf(k, c);
      const last = savedItems.get(c.id);
      if (last && last.every((v, i) => v === refs[i])) continue;
      const body: Record<string, unknown> = { version: FORMAT_VERSION };
      APART[k].fields.forEach((f, i) => (body[f] = refs[i]));
      out.push({ id: c.id, refs, blob: { worldId: doc.id, id: APART[k].blobOf(c.id), type: 'application/json', data: new Blob([JSON.stringify(body)], { type: 'application/json' }) } });
    }
  return out;
}

/** The world as it is stored: its regional maps without their items, its city maps without their buildings, ground and the rest of their bulk, and its building plans without their levels, which are in their blobs. */
function storedForm(doc: WorldDoc): unknown {
  if (!doc.regionalMaps.length && !doc.cityMaps.length && !doc.buildingPlans.length) return doc;
  const out: Record<string, unknown> = {
    ...doc,
    regionalMaps: doc.regionalMaps.map((r) => {
      const map: Partial<MapInfo> = { ...r.map };
      for (const f of ITEM_FIELDS) delete map[f];
      return { ...r, map, itemsBlob: itemsBlobOf(r.map) };
    }),
  };
  for (const k of APART_KINDS)
    out[APART[k].list] = apartOf(doc, k).map((c) => {
      const rest: Record<string, unknown> = { ...c };
      for (const f of APART[k].fields) delete rest[f];
      return { ...rest, itemsBlob: APART[k].blobOf(c.id) };
    });
  return out;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * A world as stored, with each regional map's items, each city map's bulk and each building
 * plan's levels put back from their blobs, ready to read. Also the IDs of those blobs, those whose
 * parts came from them, and how many could not be read (left without them). With `lazy`, the city
 * maps' and building plans' blobs are not read, except `keep`'s (the one shown last) and those of
 * city maps stored as at first (some of their bulk in the record, to be saved apart whole); the
 * others are `deferred`, read when shown (`loadApart`).
 */
async function withItems(worldId: string, raw: unknown, lazy?: { keep: string | null }) {
  const blobs = new Set<string>();
  const fromBlob = new Set<string>();
  const deferred = new Set<string>();
  let lost = 0;
  const lostApart: Record<ApartKind, number> = { city: 0, plan: 0 };
  if (!isObj(raw)) return { doc: raw, blobs, fromBlob, deferred, lost, lostApart };
  // City maps' buildings, ground, streets, squares, walls, fields and trees (format 15), and building plans' levels (format 16).
  const apart: Record<string, unknown> = {};
  for (const k of APART_KINDS) {
    const { list, fields } = APART[k];
    const items = raw[list];
    apart[list] = !Array.isArray(items)
      ? items
      : await Promise.all(
          items.map(async (item: unknown) => {
            if (!isObj(item) || typeof item.itemsBlob !== 'string') return item;
            blobs.add(item.itemsBlob);
            if (lazy && typeof item.id === 'string' && item.id !== lazy.keep && !fields.some((f) => f in item)) {
              deferred.add(item.id);
              return item;
            }
            try {
              const b = await getBlob(worldId, item.itemsBlob);
              const v: unknown = b ? JSON.parse(await b.data.text()) : null;
              if (!isObj(v)) throw new Error('unreadable');
              const whole: Record<string, unknown> = { ...item };
              // A city map's blob written before the rest was stored apart has only the buildings and
              // ground: the rest is in the record, and it is all written to the blob at the next save.
              for (const f of fields) if (f in v) whole[f] = v[f];
              if (typeof item.id === 'string' && fields.every((f) => f in v)) fromBlob.add(item.id);
              return whole;
            } catch {
              lostApart[k]++;
              return item;
            }
          }),
        );
  }
  if (!Array.isArray(raw.regionalMaps)) return { doc: { ...raw, ...apart }, blobs, fromBlob, deferred, lost, lostApart };
  const regionalMaps = await Promise.all(
    raw.regionalMaps.map(async (item: unknown) => {
      if (!isObj(item) || !isObj(item.map) || typeof item.itemsBlob !== 'string') return item;
      blobs.add(item.itemsBlob);
      try {
        const b = await getBlob(worldId, item.itemsBlob);
        const v: unknown = b ? JSON.parse(await b.data.text()) : null;
        if (!isObj(v)) throw new Error('unreadable');
        const map = { ...item.map };
        for (const f of ITEM_FIELDS) map[f] = v[f];
        if (typeof item.id === 'string') fromBlob.add(item.id);
        return { ...item, map };
      } catch {
        lost++;
        return item;
      }
    }),
  );
  return { doc: { ...raw, regionalMaps, ...apart }, blobs, fromBlob, deferred, lost, lostApart };
}

// A city map's buildings, ground, streets, squares, walls, fields and trees (format 15) are stored
// apart the same way: they are the bulk of it, and change only when it is edited (Caleb, after size
// testing: at first only the buildings and ground were, and the rest made saves slow with many
// city maps). What other screens need of a city map (its landmarks, which link to entries) stays
// in the record. A building plan's levels (format 16) are stored apart too: all of a plan but its
// description.
const CITY_FIELDS = ['buildings', 'ground', 'streets', 'squares', 'walls', 'fields', 'trees'] as const;
const PLAN_FIELDS = ['levels'] as const;
const cityBlobOf = (id: string) => `${id}-city`;
const planBlobOf = (id: string) => `${id}-plan`;

/** City maps and building plans: each one's bulk kept in a blob of its own, and in memory only while it is shown. */
type ApartKind = 'city' | 'plan';
const APART_KINDS: readonly ApartKind[] = ['city', 'plan'];
const APART: Record<ApartKind, { list: 'cityMaps' | 'buildingPlans'; fields: readonly string[]; blobOf: (id: string) => string; read: (v: Record<string, unknown>) => object; shown: () => string | null; what: string; one: string; many: string }> = {
  city: { list: 'cityMaps', fields: CITY_FIELDS, blobOf: cityBlobOf, read: readCityBulk, shown: () => state.cityKey, what: 'The buildings, streets, walls, fields, trees and ground of', one: 'city map', many: 'city maps' },
  plan: { list: 'buildingPlans', fields: PLAN_FIELDS, blobOf: planBlobOf, read: readPlanBulk, shown: () => state.planKey, what: 'The levels of', one: 'building plan', many: 'building plans' },
};
type Apart = { id: string } & Record<string, unknown>;
const apartOf = (doc: WorldDoc, k: ApartKind) => doc[APART[k].list] as unknown as Apart[];
const partsOf = (k: ApartKind, x: object): unknown[] => APART[k].fields.map((f) => (x as Record<string, unknown>)[f]);

// Only the city map or building plan shown is kept in memory whole (Caleb, after size testing:
// "only the map shown loaded", as regional maps' grids): the others keep what is in the world's
// record (a city map's landmarks, districts and text; a plan's description), with their bulk
// empty, and are read again when shown. One with changes not saved yet is let go once they are.
// One not in memory is never saved (its blob stays as it is) and is not changed by hand.

/** The city maps and building plans whose bulk is not in memory now. */
let unloaded = new Set<string>();
const loading = new Map<string, Promise<void>>();

/** True when a city map's buildings, ground and the rest are in memory (it can be shown and changed). */
export function cityLoaded(id: string) {
  return !unloaded.has(id);
}

/** True when a building plan's levels are in memory (it can be shown and changed). */
export function planLoaded(id: string) {
  return !unloaded.has(id);
}

/** Puts city maps or building plans in the open world without it counting as a change (what was stored, read back; or let go). */
function replaceApart(k: ApartKind, fn: (c: Apart) => Apart) {
  const o = state.open;
  if (o.kind !== 'ready') return;
  let changed = false;
  const items = apartOf(o.world, k).map((c) => {
    const next = fn(c);
    if (next !== c) changed = true;
    return next;
  });
  if (changed) set({ open: { kind: 'ready', world: { ...o.world, [APART[k].list]: items } } });
}

/** Reads a city map's or building plan's bulk from its blob, to show it. */
function loadApart(k: ApartKind, id: string): Promise<void> {
  const busy = loading.get(id);
  if (busy) return busy;
  const doc = openDoc();
  if (!doc || !unloaded.has(id)) return Promise.resolve();
  const worldId = doc.id;
  const spec = APART[k];
  const p = (async () => {
    let v: Record<string, unknown> | null = null;
    try {
      const b = await getBlob(worldId, spec.blobOf(id));
      const parsed: unknown = b ? JSON.parse(await b.data.text()) : null;
      if (isObj(parsed)) v = parsed;
    } catch {
      v = null;
    }
    if (openDoc()?.id !== worldId || !unloaded.has(id)) return;
    unloaded.delete(id);
    if (!v) set({ notice: `${spec.what} this ${spec.one} could not be read.` });
    replaceApart(k, (c) => {
      if (c.id !== id || !v) return c;
      const whole = { ...c, ...spec.read(v) };
      savedItems.set(id, partsOf(k, whole));
      return whole;
    });
  })().finally(() => loading.delete(id));
  loading.set(id, p);
  return p;
}

/** Lets go of the city maps and building plans not shown, those saved as they are. */
function unloadHidden() {
  for (const k of APART_KINDS) {
    const empty = APART[k].read({});
    const shown = APART[k].shown();
    replaceApart(k, (c) => {
      if (c.id === shown || unloaded.has(c.id)) return c;
      const last = savedItems.get(c.id);
      const refs = partsOf(k, c);
      if (!last || !last.every((x, i) => x === refs[i])) return c;
      unloaded.add(c.id);
      savedItems.delete(c.id);
      return { ...c, ...empty };
    });
  }
}

// ---------------------------------------------------------------- export and import

export async function exportWorld(id: string): Promise<Result> {
  const o = state.open;
  if (o.kind === 'ready' && o.world.id === id) await flushSaves();
  try {
    const stored = await readDoc(id);
    if (!stored) return { ok: false, reason: 'The world was not found in storage.' };
    // The regional maps' items go back in the world in the file, and their blobs are left out.
    const whole = await withItems(id, stored.doc);
    const parsed = readWorld(whole.doc, stored.version);
    if (!parsed.ok) return { ok: false, reason: parsed.reason };
    const blobs = (await listBlobs(id)).filter((b) => !whole.blobs.has(b.id));
    download(await exportFile(parsed.data, blobs), exportFileName(parsed.data.name));
    return { ok: true, value: undefined };
  } catch (e) {
    return { ok: false, reason: storageMessage(e) };
  }
}

/** Adds a world from an exported file. Refused when all slots are full. */
export async function importWorld(file: File): Promise<Result<WorldMeta>> {
  if (state.worlds.length >= MAX_WORLDS) return { ok: false, reason: FULL, full: true };
  const read = await readExportFile(file);
  if (!read.ok) return { ok: false, reason: read.reason };
  if (state.worlds.length >= MAX_WORLDS) return { ok: false, reason: FULL, full: true };
  let doc = read.data.doc;
  // The same world is already here (e.g. imported twice): the file becomes a separate copy.
  if (state.worlds.some((w) => w.id === doc.id)) doc = { ...doc, id: newId() };
  const meta = metaOf(doc);
  try {
    await addWorld(
      meta,
      { id: doc.id, version: FORMAT_VERSION, doc },
      read.data.blobs.map((b) => ({ ...b, worldId: doc.id })),
    );
  } catch (e) {
    return { ok: false, reason: storageMessage(e) };
  }
  setWorldMeta(meta);
  void refreshStorage();
  return { ok: true, value: meta };
}

// ---------------------------------------------------------------- the map (Stages 2 and 3)

// The open world's polygons, land and biomes live here, outside React state: painting
// changes them many times a second. The renderer listens for changes.
export interface MapData {
  graph: Graph;
  /** One byte per cell: 1 = land, 0 = water. Changed in place by the painting tools. */
  land: Uint8Array;
  /** One byte per cell: an index into MapInfo.biomeSlots (0 = no biome). Only land cells have biomes. */
  biome: Uint8Array;
  /** The painted base elevation in meters per cell (Stage 4). Only land cells count. Terrain icons shape it further (see lib/map/terrain.ts). */
  elevation: Int16Array;
  /** The region overlays (Stage 9): per layer, two bytes per cell, an index into MapInfo.regions[layer].slots (0 = none). Only land cells count. */
  regions: Record<RegionLayer, Uint16Array>;
}

/** The maps loaded so far, by key (format 14): the world map always, once the world opens; a regional map once shown or read. */
const loadedMaps = new Map<string, MapData>();
/** Regional maps being loaded, so each is loaded once. */
const loadingMaps = new Map<string, Promise<MapData | null>>();
/** The maps whose land, biomes, elevation or regions changed since the last save. */
const dirtyLayers = new Set<string>();
/** The maps whose land, biomes, elevation or regions are being saved (put back in dirtyLayers if the save fails). */
let savingLayers = new Set<string>();

/** A map's grids, as blobs to store. */
function layerBlobs(worldId: string, info: MapInfo, data: MapData): WorldBlob[] {
  const type = 'application/octet-stream';
  const out: WorldBlob[] = [
    { worldId, id: info.landBlob, type, data: landToBlob(data.land) },
    { worldId, id: info.biomeBlob, type, data: landToBlob(data.biome) },
    { worldId, id: info.elevationBlob, type, data: elevationToBlob(data.elevation) },
  ];
  for (const layer of REGION_LAYERS) out.push({ worldId, id: info.regions[layer].blob, type, data: regionToBlob(data.regions[layer]) });
  return out;
}

/** 'land': cells changed land or water. 'biome': cells changed biome. 'elevation': the painted elevation changed. 'regions': cells changed region. 'all': a different map (opened, set up, closed) or a biome deleted. */
export type MapChange = 'land' | 'biome' | 'elevation' | 'regions' | 'all';
type MapListener = (change: MapChange) => void;
const mapListeners = new Set<MapListener>();

/** The data of the map shown (the world map or a regional map), or null when there is none. */
export function getMap(): MapData | null {
  return loadedMaps.get(state.mapKey) ?? null;
}

/** The world map's data, whichever map is shown (the diplomacy web and the timeline are on the world map). */
export function getWorldMap(): MapData | null {
  return loadedMaps.get(WORLD_MAP) ?? null;
}

/** A map's data if it is loaded; otherwise starts loading it (state.mapsLoaded goes up when it is ready) and returns null. */
export function mapDataFor(key: string): MapData | null {
  const data = loadedMaps.get(key);
  if (data) return data;
  void ensureMap(key);
  return null;
}

/** The description of the map shown, in the open world. */
export function shownMapInfo(doc: WorldDoc): MapInfo | null {
  return mapInfoOf(doc, state.mapKey);
}

/** Goes up every time the map data changes in place (a dab of paint, an undo), for caches of what is worked out from it. */
let mapVersion = 0;
export const getMapVersion = () => mapVersion;

export function onMapChange(fn: MapListener) {
  mapListeners.add(fn);
  return () => {
    mapListeners.delete(fn);
  };
}

/** Tells the renderer the map changed. The painting tools call it after every dab. */
export function emitMap(change: MapChange) {
  mapVersion++;
  for (const fn of mapListeners) fn(change);
}

/** A painting step (stroke, fill, undo) is finished: save the map's land, biomes and the rest. */
export function mapEdited() {
  dirtyLayers.add(state.mapKey);
  updateWorld((d) => ({ ...d }));
}

/** Loads a regional map's data (once), clearing out what was deleted while it was not loaded. */
function ensureMap(key: string): Promise<MapData | null> {
  const have = loadedMaps.get(key);
  if (have) return Promise.resolve(have);
  const busy = loadingMaps.get(key);
  if (busy) return busy;
  const doc = openDoc();
  const info = doc ? mapInfoOf(doc, key) : null;
  if (!doc || !info) return Promise.resolve(null);
  const token = openToken;
  const job = (async () => {
    try {
      const loaded = await loadMap(doc.id, info);
      if (token !== openToken || !loaded) return null;
      loadedMaps.set(key, loaded.data);
      if (loaded.reset) dirtyLayers.add(key);
      scrubDeleted(key, loaded.data);
      set({ mapsLoaded: state.mapsLoaded + 1 });
      return loaded.data;
    } catch {
      return null;
    } finally {
      loadingMaps.delete(key);
    }
  })();
  loadingMaps.set(key, job);
  return job;
}

/**
 * A map just loaded: a biome, nation, culture or faction deleted while it was not loaded is still
 * in its slots. Its cells go back to none and its slot is freed, as on the maps that were loaded.
 */
function scrubDeleted(key: string, data: MapData) {
  const doc = openDoc();
  const info = doc ? mapInfoOf(doc, key) : null;
  if (!doc || !info) return;
  const gone = (id: string | null, kind: string) => !!id && doc.records[id]?.kind !== kind;
  let next = info;
  info.biomeSlots.forEach((id, slot) => {
    if (slot === 0 || !gone(id, 'biome')) return;
    for (let i = 0; i < data.biome.length; i++) if (data.biome[i] === slot) data.biome[i] = 0;
    const slots = [...next.biomeSlots];
    slots[slot] = null;
    next = { ...next, biomeSlots: slots };
  });
  for (const layer of REGION_LAYERS)
    info.regions[layer].slots.forEach((id, slot) => {
      if (slot === 0 || !gone(id, layer)) return;
      const v = data.regions[layer];
      for (let i = 0; i < v.length; i++) if (v[i] === slot) v[i] = 0;
      const slots = [...next.regions[layer].slots];
      slots[slot] = null;
      next = { ...next, regions: { ...next.regions, [layer]: { ...next.regions[layer], slots } } };
    });
  if (next === info) return;
  dirtyLayers.add(key);
  updateWorld((d) => withMapInfo(d, key, () => next));
}

/** Shows another map of the open world (the world map, or a regional map), loading it first if needed. */
export async function openMap(key: string): Promise<Result> {
  const doc = openDoc();
  if (!doc) return { ok: false, reason: 'No world is open.' };
  if (key === state.mapKey && !state.cityKey && !state.makingCity && !state.planKey && !state.makingPlan) return { ok: true, value: undefined };
  if (!mapInfoOf(doc, key)) return { ok: false, reason: 'That map is not in this world.' };
  const data = await ensureMap(key);
  const now = openDoc();
  if (!now || now.id !== doc.id) return { ok: false, reason: 'The world was closed.' };
  if (!data) {
    set({ notice: 'This map’s stored data could not be read.' });
    return { ok: false, reason: 'This map’s stored data could not be read.' };
  }
  // A regional map's box is chosen on the world map: showing another map stops choosing it.
  set({ mapKey: key, ...NO_SHEET, ...(key !== WORLD_MAP ? { makingRegional: false } : {}) });
  lastMapFor(doc.id).set(key === WORLD_MAP ? null : key);
  // Only the world map and the map shown stay loaded (Caleb, after size testing); another is read again when needed. One not saved yet stays until it is.
  for (const k of [...loadedMaps.keys()]) if (k !== WORLD_MAP && k !== key && !dirtyLayers.has(k) && !savingLayers.has(k)) loadedMaps.delete(k);
  // And a city map or building plan shown before is let go of (once saved).
  unloadHidden();
  emitMap('all');
  return { ok: true, value: undefined };
}

/** Renames a regional map. An empty name keeps the old one. */
export function renameRegionalMap(key: string, name: string) {
  const next = name.trim();
  if (!next) return;
  updateWorld((d) => {
    const i = d.regionalMaps.findIndex((r) => r.id === key);
    if (i < 0 || d.regionalMaps[i].name === next) return d;
    const regionalMaps = [...d.regionalMaps];
    regionalMaps[i] = { ...regionalMaps[i], name: next };
    return { ...d, regionalMaps };
  });
}

/** Deletes a regional map and its stored data. Entries linked to its icons and text keep their other places. */
export async function deleteRegionalMap(key: string) {
  const doc = openDoc();
  const r = doc?.regionalMaps.find((m) => m.id === key);
  if (!doc || !r) return;
  if (state.mapKey === key) await openMap(WORLD_MAP);
  loadedMaps.delete(key);
  dirtyLayers.delete(key);
  updateWorld((d) => ({ ...d, regionalMaps: d.regionalMaps.filter((m) => m.id !== key) }));
  await flushSaves();
  savedItems.delete(key);
  const m = r.map;
  // Its polygons are the world map's, kept for both (and for the other regional maps).
  const shared = new Set([doc.map?.graphBlob, ...doc.regionalMaps.filter((o) => o.id !== key).map((o) => o.map.graphBlob)]);
  const ids = [m.graphBlob, m.landBlob, m.biomeBlob, m.elevationBlob, ...REGION_LAYERS.map((l) => m.regions[l].blob), itemsBlobOf(m)].filter((id) => !shared.has(id));
  for (const id of ids) await deleteBlob(doc.id, id).catch(() => undefined);
  void refreshStorage();
}

/**
 * A regional map ready to keep (a section of the world map, on its polygons): its name, the box,
 * its stored description without the blob IDs (filled in here), and its data.
 */
export interface RegionalDraft {
  name: string;
  from: RegionalMap['from'];
  map: Omit<MapInfo, 'cellCount' | 'graphBlob' | 'landBlob' | 'biomeBlob' | 'elevationBlob' | 'regions'> & { regionSlots: Record<RegionLayer, (string | null)[]> };
  data: MapData;
}

/**
 * Keeps a regional map in the open world. Its polygons are the world map's (stored once, for
 * both: a world map's polygons never change); the rest saves with the world. Returns its key.
 */
export async function addRegionalMap(draft: RegionalDraft): Promise<Result<string>> {
  const doc = openDoc();
  if (!doc) return { ok: false, reason: 'No world is open.' };
  if (!doc.map) return { ok: false, reason: 'A regional map is made from the world map, and this world has none yet.' };
  if (draft.data.graph.cellCount !== doc.map.cellCount) return { ok: false, reason: 'A regional map is on the world map’s polygons.' };
  const worldId = doc.id;
  const id = newId();
  const landBlob = newId();
  const { regionSlots, ...rest } = draft.map;
  const regions = emptyRegions(landBlob);
  for (const l of REGION_LAYERS) regions[l] = { ...regions[l], slots: [null, ...regionSlots[l].slice(1)] };
  const info: MapInfo = {
    ...rest,
    cellCount: doc.map.cellCount,
    graphBlob: doc.map.graphBlob,
    landBlob,
    biomeBlob: `${landBlob}-biomes`,
    elevationBlob: `${landBlob}-elevation`,
    regions,
  };
  // Its own copy of the polygons in memory (as when it is loaded), so the screen takes it for another map.
  const graph = await graphFromBlob(graphToBlob(draft.data.graph));
  if (!graph) return { ok: false, reason: 'The world map’s polygons could not be read.' };
  if (openDoc()?.id !== worldId) return { ok: false, reason: 'The world was closed.' };
  loadedMaps.set(id, { ...draft.data, graph });
  dirtyLayers.add(id);
  updateWorld((d) => ({ ...d, regionalMaps: [...d.regionalMaps, { id, name: draft.name.trim() || 'Regional map', createdAt: new Date().toISOString(), from: draft.from, map: info }] }));
  // A biome or region entry deleted while the map was being made leaves no trace on it.
  scrubDeleted(id, draft.data);
  set({ mapsLoaded: state.mapsLoaded + 1 });
  return { ok: true, value: id };
}

/** Starts making a regional map: the world map is shown, to choose its box on. */
export async function startRegional(): Promise<Result> {
  const doc = openDoc();
  if (!doc?.map) return { ok: false, reason: 'A regional map is made from the world map, and this world has none yet.' };
  const r = await openMap(WORLD_MAP);
  if (!r.ok) return r;
  set({ makingRegional: true });
  return { ok: true, value: undefined };
}

/** Stops making a regional map (kept or not). */
export function endRegional() {
  if (state.makingRegional) set({ makingRegional: false });
}

/**
 * Makes a regional map of `box` on the world map (a section of it, as it is now: Caleb), names
 * it, and shows it.
 */
export async function makeRegionalMap(name: string, box: RegionBox): Promise<Result<string>> {
  const doc = openDoc();
  const m = doc?.map;
  const data = getWorldMap();
  if (!m || !data) return { ok: false, reason: 'This world has no world map.' };
  const problem = checkBox(m, box);
  if (problem) return { ok: false, reason: problem };
  const r = await addRegionalMap({
    name,
    from: { x: box.x, y: box.y, width: box.width, height: box.height },
    map: {
      widthKm: m.widthKm,
      heightKm: m.heightKm,
      width: m.width,
      height: m.height,
      seed: m.seed,
      biomeSlots: [...m.biomeSlots],
      biomesSeeded: m.biomesSeeded,
      ...sectionItems(m, data.graph, box),
      regionSlots: { nation: [...m.regions.nation.slots], culture: [...m.regions.culture.slots], faction: [...m.regions.faction.slots] },
    },
    data: {
      graph: data.graph,
      land: data.land.slice(),
      biome: data.biome.slice(),
      elevation: data.elevation.slice(),
      regions: { nation: data.regions.nation.slice(), culture: data.regions.culture.slice(), faction: data.regions.faction.slice() },
    },
  });
  if (!r.ok) return r;
  endRegional();
  const shown = await openMap(r.value);
  if (!shown.ok) return shown;
  return r;
}

// ---------------------------------------------------------------- city maps (format 15)

/** How a city map and a building plan are remembered as the map last shown (`lastMapFor`). */
const CITY_PREFIX = 'city:';
const PLAN_PREFIX = 'plan:';

/** Shows a city map in the Map view, in place of the map. */
export function openCity(id: string) {
  const doc = openDoc();
  if (!doc?.cityMaps.some((c) => c.id === id)) return;
  set({ ...NO_SHEET, cityKey: id, makingRegional: false });
  lastMapFor(doc.id).set(`${CITY_PREFIX}${id}`);
  void loadApart('city', id);
  unloadHidden();
}

/** Starts making a settlement's city map: its preview is shown in the Map view. It needs its place on the world map (Caleb). */
export function startCity(settlement: string): Result {
  const doc = openDoc();
  if (!doc) return { ok: false, reason: 'No world is open.' };
  if (doc.records[settlement]?.kind !== 'settlement') return { ok: false, reason: 'A city map is made for a settlement.' };
  if (doc.cityMaps.some((c) => c.settlement === settlement)) return { ok: false, reason: 'This settlement already has a city map.' };
  if (!doc.map || !getWorldMap()) return { ok: false, reason: 'A city map is made from the world map, and this world has none yet.' };
  if (!isPlaced(doc, settlement)) return { ok: false, reason: 'Place the settlement on the world map first: its city map is made from the ground round it there.' };
  set({ makingCity: settlement, makingPlan: null, makingRegional: false });
  return { ok: true, value: undefined };
}

/** Stops making a city map (kept or not). */
export function endCity() {
  if (state.makingCity) set({ makingCity: null });
}

/** Keeps a city map laid out for a settlement, and shows it. Returns its ID. */
export function keepCity(settlement: string, layout: CityLayout): Result<string> {
  const doc = openDoc();
  if (!doc) return { ok: false, reason: 'No world is open.' };
  if (doc.records[settlement]?.kind !== 'settlement') return { ok: false, reason: 'The settlement is no longer in this world.' };
  if (doc.cityMaps.some((c) => c.settlement === settlement)) return { ok: false, reason: 'This settlement already has a city map.' };
  const id = newId();
  const city: CityMap = { ...layout, id, settlement, createdAt: new Date().toISOString() };
  updateWorld((d) => ({ ...d, cityMaps: [...d.cityMaps, city] }));
  openCity(id);
  return { ok: true, value: id };
}

/**
 * Links a landmark on a city map to a landmark entry, or takes its link off (null). Its picture
 * then follows the entry's Kind, where that kind has one (Caleb), when it is drawn.
 */
export function linkLandmark(cityId: string, landmarkId: string, entryId: string | null): Result {
  const doc = openDoc();
  const city = doc?.cityMaps.find((c) => c.id === cityId);
  if (!doc || !city?.landmarks.some((l) => l.id === landmarkId)) return { ok: false, reason: 'That landmark is no longer on the map.' };
  if (entryId && doc.records[entryId]?.kind !== 'landmark') return { ok: false, reason: 'A landmark is linked to a landmark entry.' };
  updateWorld((d) => ({
    ...d,
    cityMaps: d.cityMaps.map((c) =>
      c.id !== cityId
        ? c
        : {
            ...c,
            landmarks: c.landmarks.map((l) => {
              if (l.id !== landmarkId) return l;
              const { entry: _entry, ...rest } = l;
              return entryId ? { ...rest, entry: entryId } : rest;
            }),
          },
    ),
  }));
  return { ok: true, value: undefined };
}

/** A city map of the open world, as it is now. */
export function getCity(id: string): CityMap | null {
  return openDoc()?.cityMaps.find((c) => c.id === id) ?? null;
}

/** The parts of a city map that are changed by hand (part 3, Caleb). */
export type CityParts = Partial<Pick<CityMap, 'buildings' | 'landmarks' | 'streets' | 'walls' | 'districts' | 'trees' | 'texts' | 'decorations'>>;

/** Changes parts of a city map by hand. Its buildings, when changed, are written to its blob with the next save. */
export function setCityParts(cityId: string, patch: CityParts) {
  if (unloaded.has(cityId)) return;
  updateWorld((d) => (d.cityMaps.some((c) => c.id === cityId) ? { ...d, cityMaps: d.cityMaps.map((c) => (c.id === cityId ? { ...c, ...patch } : c)) } : d));
}

/** Makes a landmark entry for a landmark on a city map, its Kind the landmark's picture's, and links them. Returns the entry's ID. */
export function newLandmarkEntry(cityId: string, landmarkId: string, name: string): Result<string> {
  const doc = openDoc();
  const l = doc?.cityMaps.find((c) => c.id === cityId)?.landmarks.find((x) => x.id === landmarkId);
  if (!doc || !l) return { ok: false, reason: 'That landmark is no longer on the map.' };
  const r = addEntry('landmark', name.trim() || undefined);
  if (!r.ok) return r;
  updateEntry(r.value, { fields: { kind: LANDMARK_PICTURES[pictureOf(l, doc)].label } });
  const linked = linkLandmark(cityId, landmarkId, r.value);
  return linked.ok ? r : linked;
}

/** Deletes a city map and its stored buildings, ground and the rest of its bulk. */
export async function deleteCityMap(id: string) {
  const doc = openDoc();
  if (!doc?.cityMaps.some((c) => c.id === id)) return;
  if (state.cityKey === id) {
    set({ cityKey: null });
    lastMapFor(doc.id).set(state.mapKey === WORLD_MAP ? null : state.mapKey);
  }
  updateWorld((d) => ({ ...d, cityMaps: d.cityMaps.filter((c) => c.id !== id) }));
  await flushSaves();
  savedItems.delete(id);
  unloaded.delete(id);
  await deleteBlob(doc.id, cityBlobOf(id)).catch(() => undefined);
  void refreshStorage();
}

// ---------------------------------------------------------------- building plans (format 16)

/** Shows a building plan in the Map view, in place of the map. */
export function openPlan(id: string) {
  const doc = openDoc();
  if (!doc?.buildingPlans.some((p) => p.id === id)) return;
  set({ ...NO_SHEET, planKey: id, makingRegional: false });
  lastMapFor(doc.id).set(`${PLAN_PREFIX}${id}`);
  void loadApart('plan', id);
  unloadHidden();
}

/** Starts making a landmark entry's building plan: its preview is shown in the Map view. */
export function startPlan(landmark: string): Result {
  const doc = openDoc();
  if (!doc) return { ok: false, reason: 'No world is open.' };
  if (doc.records[landmark]?.kind !== 'landmark') return { ok: false, reason: 'A building plan is made for a landmark.' };
  if (doc.buildingPlans.some((p) => p.landmark === landmark)) return { ok: false, reason: 'This landmark already has a building plan.' };
  set({ makingPlan: landmark, makingCity: null, makingRegional: false });
  return { ok: true, value: undefined };
}

/** Stops making a building plan (kept or not). */
export function endPlan() {
  if (state.makingPlan) set({ makingPlan: null });
}

/** Keeps a building plan laid out for a landmark entry, and shows it. Returns its ID. */
export function keepPlan(landmark: string, layout: PlanLayout): Result<string> {
  const doc = openDoc();
  if (!doc) return { ok: false, reason: 'No world is open.' };
  if (doc.records[landmark]?.kind !== 'landmark') return { ok: false, reason: 'The landmark is no longer in this world.' };
  if (doc.buildingPlans.some((p) => p.landmark === landmark)) return { ok: false, reason: 'This landmark already has a building plan.' };
  const id = newId();
  const plan: BuildingPlan = { ...layout, id, landmark, createdAt: new Date().toISOString() };
  updateWorld((d) => ({ ...d, buildingPlans: [...d.buildingPlans, plan] }));
  openPlan(id);
  return { ok: true, value: id };
}

/** A building plan of the open world, as it is now. */
export function getPlan(id: string): BuildingPlan | null {
  return openDoc()?.buildingPlans.find((p) => p.id === id) ?? null;
}

/**
 * Changes a building plan's levels by hand (part 3, Caleb): all of them given, the ones not
 * changed as they were. Written to its blob with the next save. A plan not in memory is not changed.
 */
export function setPlanLevels(planId: string, levels: BuildingPlan['levels']) {
  if (unloaded.has(planId)) return;
  updateWorld((d) => (d.buildingPlans.some((p) => p.id === planId) ? { ...d, buildingPlans: d.buildingPlans.map((p) => (p.id === planId ? { ...p, levels } : p)) } : d));
}

/** Deletes a building plan and its stored levels. */
export async function deletePlan(id: string) {
  const doc = openDoc();
  if (!doc?.buildingPlans.some((p) => p.id === id)) return;
  if (state.planKey === id) {
    set({ planKey: null });
    lastMapFor(doc.id).set(state.mapKey === WORLD_MAP ? null : state.mapKey);
  }
  updateWorld((d) => ({ ...d, buildingPlans: d.buildingPlans.filter((p) => p.id !== id) }));
  await flushSaves();
  savedItems.delete(id);
  unloaded.delete(id);
  await deleteBlob(doc.id, planBlobOf(id)).catch(() => undefined);
  void refreshStorage();
}

async function loadMap(worldId: string, m: MapInfo): Promise<{ data: MapData; reset: boolean } | null> {
  const [g, l, b, e] = await Promise.all([getBlob(worldId, m.graphBlob), getBlob(worldId, m.landBlob), getBlob(worldId, m.biomeBlob), getBlob(worldId, m.elevationBlob)]);
  const graph = g ? await graphFromBlob(g.data) : null;
  if (!graph || graph.cellCount !== m.cellCount) return null;
  const n = graph.cellCount;
  const land = (await landFromBlob(l?.data, n)) ?? null;
  // A map from before Stage 3 has no biome grid, and one from before Stage 4 no elevation: that is expected, not damage.
  const biome = b ? await landFromBlob(b.data, n) : new Uint8Array(n);
  let elevation = e ? await elevationFromBlob(e.data, n) : null;
  const elevationDamaged = !!e && !elevation;
  const landOk = land ?? new Uint8Array(n);
  if (!elevation) {
    // Land with no elevation yet starts as low plains.
    elevation = new Int16Array(n);
    for (let c = 0; c < n; c++) if (landOk[c]) elevation[c] = DEFAULT_LAND_ELEVATION;
  }
  // A map from before Stage 9 has no region grids: that is expected too. One that cannot be read is reset.
  const regions = {} as Record<RegionLayer, Uint16Array>;
  let regionsDamaged = false;
  for (const layer of REGION_LAYERS) {
    const blob = await getBlob(worldId, m.regions[layer].blob);
    const v = blob ? await regionFromBlob(blob.data, n) : null;
    if (blob && !v) regionsDamaged = true;
    regions[layer] = v ?? new Uint16Array(n);
  }
  return { data: { graph, land: landOk, biome: biome ?? new Uint8Array(n), elevation, regions }, reset: !land || !biome || elevationDamaged || regionsDamaged };
}

/** Limits for a map's size, in kilometers. */
export const MAP_KM_MIN = 10;
export const MAP_KM_MAX = 40000;
/** The long side may be at most this many times the short side, so polygons stay even. */
export const MAP_MAX_ASPECT = 4;

export function checkMapSize(widthKm: number, heightKm: number): string | null {
  if (!Number.isFinite(widthKm) || !Number.isFinite(heightKm)) return 'Enter a width and a height.';
  if (widthKm < MAP_KM_MIN || heightKm < MAP_KM_MIN) return `Each side must be at least ${MAP_KM_MIN} km.`;
  if (widthKm > MAP_KM_MAX || heightKm > MAP_KM_MAX) return `Each side can be at most ${MAP_KM_MAX.toLocaleString()} km.`;
  if (Math.max(widthKm, heightKm) / Math.min(widthKm, heightKm) > MAP_MAX_ASPECT) return `The long side can be at most ${MAP_MAX_ASPECT} times the short side.`;
  return null;
}

/** Sets up the open world's map: a new polygon graph of the given size in km, all water, with the starter biomes. */
/** A generated map waiting to be kept: its polygons (and their seed) and what the generator made on them. */
export interface MapDraft {
  widthKm: number;
  heightKm: number;
  graph: Graph;
  seed: number;
  generated: GeneratedMap;
}

/** New polygons for a map of this size (for a generated map's preview; a blank map makes its own). */
export function makeMapGraph(widthKm: number, heightKm: number, seed: number) {
  const units = mapUnitsFor(widthKm, heightKm);
  return generateGraph(units.width, units.height, DEFAULT_CELLS, seed);
}

/** Sets up the open world's map: blank (open water), or the generated `draft`. */
export async function setupMap(widthKm: number, heightKm: number, draft?: MapDraft): Promise<Result> {
  const doc = state.open.kind === 'ready' ? state.open.world : null;
  if (!doc || doc.map) return { ok: false, reason: 'This world already has a map.' };
  const problem = checkMapSize(widthKm, heightKm);
  if (problem) return { ok: false, reason: problem };
  if (draft && (draft.widthKm !== widthKm || draft.heightKm !== heightKm)) return { ok: false, reason: 'The generated map is for another size.' };
  const worldId = doc.id;
  // Let the screen show that the map is being made before the heavy work starts.
  await new Promise((r) => window.setTimeout(r, 30));
  const units = mapUnitsFor(widthKm, heightKm);
  const seed = draft ? draft.seed : newSeed();
  const graph = draft ? draft.graph : generateGraph(units.width, units.height, DEFAULT_CELLS, seed);
  const landBlob = newId();
  const map: MapInfo = {
    widthKm,
    heightKm,
    width: units.width,
    height: units.height,
    cellCount: graph.cellCount,
    seed,
    graphBlob: newId(),
    landBlob,
    biomeBlob: `${landBlob}-biomes`,
    biomeSlots: [null],
    biomesSeeded: false,
    elevationBlob: `${landBlob}-elevation`,
    icons: [],
    hiddenAuto: [],
    rivers: [],
    cliffs: [],
    texts: [],
    roads: [],
    decorations: [],
    regions: emptyRegions(landBlob),
  };
  try {
    // The polygons are written once, now; land and biomes save with the world from here on.
    await putBlob({ worldId, id: map.graphBlob, type: 'application/octet-stream', data: graphToBlob(graph) });
  } catch (e) {
    return { ok: false, reason: storageMessage(e) };
  }
  if (state.open.kind !== 'ready' || state.open.world.id !== worldId) return { ok: false, reason: 'The world was closed.' };
  const seeded = seedBiomes(state.open.world, map);
  const biome = new Uint8Array(graph.cellCount);
  if (draft) {
    // The generator paints with the starter biomes by name; each goes in the slot of the biome of that name.
    const slotOf = GEN_BIOMES.map((name) => seeded.map.biomeSlots.findIndex((id, i) => i > 0 && !!id && seeded.doc.records[id]?.kind === 'biome' && seeded.doc.records[id].name === name));
    draft.generated.biome.forEach((b, c) => (biome[c] = b ? Math.max(0, slotOf[b - 1]) : 0));
  }
  loadedMaps.set(WORLD_MAP, {
    graph,
    land: draft ? draft.generated.land.slice() : new Uint8Array(graph.cellCount),
    biome,
    elevation: draft ? draft.generated.elevation.slice() : new Int16Array(graph.cellCount),
    regions: { nation: new Uint16Array(graph.cellCount), culture: new Uint16Array(graph.cellCount), faction: new Uint16Array(graph.cellCount) },
  });
  dirtyLayers.add(WORLD_MAP);
  updateWorld(() => ({ ...seeded.doc, map: draft ? { ...seeded.map, icons: draft.generated.icons, rivers: draft.generated.rivers, cliffs: draft.generated.cliffs } : seeded.map }));
  emitMap('all');
  return { ok: true, value: undefined };
}

// ---------------------------------------------------------------- biomes (Stage 3)

const openDoc = () => (state.open.kind === 'ready' ? state.open.world : null);

export function addBiome(name: string, color: string, icons: IconSet): Result<string> {
  const doc = openDoc();
  if (!doc) return { ok: false, reason: 'No world is open.' };
  if (Object.values(doc.records).filter((r) => r.kind === 'biome').length >= MAX_BIOMES) return { ok: false, reason: `A world can hold up to ${MAX_BIOMES} biomes.` };
  const r = biomeRecord(name.trim() || 'New biome', color, icons);
  // A slot on every map, so it can be painted on any of them.
  let full = false;
  const next = withEveryMap(doc, (m) => {
    const s = slotFor(m, r.id);
    if (!s) full = true;
    return s ? s.map : m;
  });
  if (full) return { ok: false, reason: `A world can hold up to ${MAX_BIOMES} biomes.` };
  updateWorld(() => ({ ...next, records: { ...next.records, [r.id]: r } }));
  return { ok: true, value: r.id };
}

export function updateBiome(id: string, patch: { name?: string } & Partial<BiomeFields>) {
  const r = openDoc()?.records[id];
  if (!r || r.kind !== 'biome') return;
  const fields = { ...r.fields, ...(patch.color ? { color: patch.color } : {}), ...(patch.icons ? { icons: patch.icons } : {}) };
  const name = patch.name !== undefined ? patch.name.trim() || r.name : r.name;
  updateWorld((d) => ({ ...d, records: { ...d.records, [id]: { ...r, name, fields } } }));
}

/** Deletes a biome. Cells painted with it go back to no biome. */
export function deleteBiome(id: string) {
  const doc = openDoc();
  if (!doc?.records[id]) return;
  // On the maps loaded, its cells go back to no biome and its slot is freed. A map not loaded keeps
  // the slot until it is next loaded (scrubDeleted), so the slot is not given to another biome first.
  const next = withEveryMap(doc, (map, key) => {
    const data = loadedMaps.get(key);
    const slot = map.biomeSlots.indexOf(id);
    if (!data || slot <= 0) return map;
    const b = data.biome;
    for (let i = 0; i < b.length; i++) if (b[i] === slot) b[i] = 0;
    const slots = [...map.biomeSlots];
    slots[slot] = null;
    dirtyLayers.add(key);
    return { ...map, biomeSlots: slots };
  });
  updateWorld(() => {
    const records = { ...next.records };
    delete records[id];
    return { ...next, records };
  });
  // 'all' also clears the undo history, which could otherwise paint the deleted biome's slot back.
  emitMap('all');
}

// ---------------------------------------------------------------- region overlays (Stage 9)

/** The slot an entry paints with in a region overlay, given one if it has none yet. -1 if there is no map or no room. */
export function regionSlotFor(layer: RegionLayer, entryId: string): number {
  const doc = openDoc();
  const map = doc ? shownMapInfo(doc) : null;
  if (!map) return -1;
  const slots = map.regions[layer].slots;
  const at = slots.indexOf(entryId);
  if (at > 0) return at;
  const free = slots.findIndex((s, i) => i > 0 && s === null);
  const slot = free > 0 ? free : slots.length;
  if (slot > 65535) return -1;
  const next = [...slots];
  next[slot] = entryId;
  updateWorld((d) => withMapInfo(d, state.mapKey, (m) => ({ ...m, regions: { ...m.regions, [layer]: { ...m.regions[layer], slots: next } } })));
  return slot;
}

/** Deletes a nation, culture or faction: its painted region goes back to none. */
function deleteRegionEntry(id: string, layer: RegionLayer) {
  const doc = openDoc();
  if (!doc) return;
  // As for a biome: freed on the maps loaded, and on the others when they are next loaded.
  const next = withEveryMap(doc, (map, key) => {
    const data = loadedMaps.get(key);
    const slot = map.regions[layer].slots.indexOf(id);
    if (!data || slot <= 0) return map;
    const v = data.regions[layer];
    for (let i = 0; i < v.length; i++) if (v[i] === slot) v[i] = 0;
    const slots = [...map.regions[layer].slots];
    slots[slot] = null;
    dirtyLayers.add(key);
    return { ...map, regions: { ...map.regions, [layer]: { ...map.regions[layer], slots } } };
  });
  updateWorld(() => {
    const records = { ...next.records };
    delete records[id];
    return { ...next, records };
  });
  // 'all' also clears the undo history, which could otherwise paint the deleted entry's slot back.
  emitMap('all');
}

// ---------------------------------------------------------------- icons placed by hand (Stage 4)

/** Replaces the open map's placed icons (placing, moving, editing, deleting all go through here; undo keeps the arrays). */
/** Sets the map's rivers. */
export function setRivers(rivers: River[]) {
  updateWorld((d) => withMapInfo(d, state.mapKey, (m) => ({ ...m, rivers })));
}

/** Sets the map's text. */
export function setTexts(texts: MapText[]) {
  updateWorld((d) => withMapInfo(d, state.mapKey, (m) => ({ ...m, texts })));
}

export function setRoads(roads: Road[]) {
  updateWorld((d) => withMapInfo(d, state.mapKey, (m) => ({ ...m, roads })));
}

export function setDecorations(decorations: Decoration[]) {
  updateWorld((d) => withMapInfo(d, state.mapKey, (m) => ({ ...m, decorations })));
}

/** Sets the map's cliffs (they shape the ground, so the map is redrawn as for an elevation change). */
export function setCliffs(cliffs: Cliff[]) {
  updateWorld((d) => withMapInfo(d, state.mapKey, (m) => ({ ...m, cliffs })));
}

/** Sets the icons placed by hand, and (if given) the keys of the app's own icons that were taken over. */
export function setPlacedIcons(icons: PlacedIcon[], hiddenAuto?: string[]) {
  updateWorld((d) => withMapInfo(d, state.mapKey, (m) => ({ ...m, icons, hiddenAuto: hiddenAuto ?? m.hiddenAuto })));
}

// ---------------------------------------------------------------- entries (Stage 7)

/** Adds an entry of `kind` and returns its ID. A biome entry is also a biome to paint with (see addBiome). */
export function addEntry(kind: EntryKind, name?: string): Result<string> {
  if (kind === 'biome') return addBiome(name ?? 'New biome', '#9fb07c', 'none');
  const doc = openDoc();
  if (!doc) return { ok: false, reason: 'No world is open.' };
  // A nation, culture or faction starts with a map color that differs from the others of its kind (Caleb).
  const fields: WorldRecord['fields'] = {};
  if (kind === 'nation' || kind === 'culture' || kind === 'faction' || kind === 'timeline') fields.color = pickColor(Object.values(doc.records).filter((o) => o.kind === kind).map((o) => o.fields.color));
  const r: WorldRecord = { id: newId(), kind, name: name ?? `New ${KIND_LABEL[kind].toLowerCase()}`, fields };
  updateWorld((d) => ({ ...d, records: { ...d.records, [r.id]: r } }));
  return { ok: true, value: r.id };
}

/** Makes a diplomacy strand between two nations, cultures or factions (Stage 9). Strands have no name of their own: they are called by their sides. */
export function addStrand(a: string, b: string, type: string): Result<string> {
  const doc = openDoc();
  if (!doc) return { ok: false, reason: 'No world is open.' };
  const ok = (id: string) => ['nation', 'culture', 'faction'].includes(doc.records[id]?.kind ?? '');
  if (!ok(a) || !ok(b)) return { ok: false, reason: 'A strand joins two nations, cultures or factions.' };
  if (a === b) return { ok: false, reason: 'A strand joins two different entries.' };
  const r: WorldRecord = { id: newId(), kind: 'strand', name: '', fields: { a, b, type } };
  updateWorld((d) => ({ ...d, records: { ...d.records, [r.id]: r } }));
  return { ok: true, value: r.id };
}

export interface EntryPatch {
  name?: string;
  /** Fields to set; undefined, null or '' clears one. */
  fields?: Record<string, FieldValue | undefined>;
  /** The free write, as simple formatted HTML; its entry links become the record's links. */
  text?: string;
}

/** A free write with no words and no links in it counts as not written. */
const isBlankText = (html: string) => !html.includes('data-entry-link') && !html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();

export function updateEntry(id: string, patch: EntryPatch) {
  updateWorld((d) => {
    const r = d.records[id];
    if (!r) return d;
    const next: WorldRecord = { ...r };
    if (patch.name !== undefined) next.name = patch.name;
    if (patch.fields) {
      const fields = { ...r.fields };
      for (const [k, v] of Object.entries(patch.fields)) {
        if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) delete fields[k];
        else fields[k] = v;
      }
      next.fields = fields;
    }
    if (patch.text !== undefined) {
      if (isBlankText(patch.text)) {
        delete next.text;
        delete next.links;
      } else {
        next.text = patch.text;
        const links = linksIn(patch.text);
        if (links.length) next.links = links;
        else delete next.links;
      }
    }
    return { ...d, records: { ...d.records, [id]: next } };
  });
}

/**
 * Deletes an entry and its images. Other entries' fields stop pointing at it; links to it in
 * free write stay, shown as a deleted entry. Deleting a biome also takes it off the map.
 */
export async function deleteEntry(id: string) {
  const doc = openDoc();
  const r = doc?.records[id];
  if (!doc || !r) return;
  // A settlement's city map goes with it (Caleb).
  for (const c of doc.cityMaps) if (c.settlement === id) await deleteCityMap(c.id);
  if (state.makingCity === id) endCity();
  // A landmark's building plan goes with it (Caleb).
  for (const p of doc.buildingPlans) if (p.landmark === id) await deletePlan(p.id);
  if (state.makingPlan === id) endPlan();
  if (r.kind === 'biome') deleteBiome(id);
  else if (r.kind === 'nation' || r.kind === 'culture' || r.kind === 'faction') deleteRegionEntry(id, r.kind);
  else
    updateWorld((d) => {
      const records = { ...d.records };
      delete records[id];
      return { ...d, records };
    });
  updateWorld((d) => {
    let records = d.records;
    for (const o of Object.values(d.records)) {
      const w = withoutRef(o, id);
      if (!w) continue;
      if (records === d.records) records = { ...d.records };
      records[o.id] = w;
    }
    // Its nodes on every map go too (the icons and text stay, as plain ones).
    const drop = <T extends { entry?: string }>(x: T): T => {
      if (x.entry !== id) return x;
      const { entry: _gone, ...rest } = x;
      void _gone;
      return rest as T;
    };
    let next = withEveryMap(d, (map) => (map.icons.some((i) => i.entry === id) || map.texts.some((t) => t.entry === id) ? { ...map, icons: map.icons.map(drop), texts: map.texts.map(drop) } : map));
    // Landmarks on city maps linked to it stay, as plain buildings.
    if (next.cityMaps.some((c) => c.landmarks.some((l) => l.entry === id))) next = { ...next, cityMaps: next.cityMaps.map((c) => (c.landmarks.some((l) => l.entry === id) ? { ...c, landmarks: c.landmarks.map(drop) } : c)) };
    return records === d.records ? next : { ...next, records };
  });
  for (const b of r.images ?? []) await deleteBlob(doc.id, b).catch(() => undefined);
}

/** Images over this size, or wider or taller than this, are scaled down before they are stored. */
const IMAGE_KEEP_BYTES = 2_000_000;
const IMAGE_MAX_SIDE = 2400;

/** An image as it will be stored: kept as it is when small, otherwise scaled down to 2,400 pixels on its long side (WebP, high quality). */
async function prepareImage(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('not an image');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    // Some images (SVG, for one) cannot be decoded here: kept as they are if small.
    if (file.size <= IMAGE_KEEP_BYTES) return file;
    throw new Error('unreadable');
  }
  const long = Math.max(bitmap.width, bitmap.height);
  if (file.size <= IMAGE_KEEP_BYTES && long <= IMAGE_MAX_SIDE) {
    bitmap.close();
    return file;
  }
  const k = Math.min(1, IMAGE_MAX_SIDE / long);
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
}

/** Adds images to an entry's gallery (the first image is its cover). Returns how many files could not be used. */
export async function addEntryImages(id: string, files: File[]): Promise<Result<number>> {
  const doc = openDoc();
  if (!doc?.records[id]) return { ok: false, reason: 'The entry was not found.' };
  const added: string[] = [];
  let skipped = 0;
  for (const file of files) {
    let data: Blob;
    try {
      data = await prepareImage(file);
    } catch {
      skipped++;
      continue;
    }
    const blobId = newId();
    try {
      await putBlob({ worldId: doc.id, id: blobId, type: data.type || file.type, data });
    } catch (e) {
      return { ok: false, reason: storageMessage(e) };
    }
    added.push(blobId);
  }
  if (added.length)
    updateWorld((d) => {
      const r = d.records[id];
      return r ? { ...d, records: { ...d.records, [id]: { ...r, images: [...(r.images ?? []), ...added] } } } : d;
    });
  void refreshStorage();
  return { ok: true, value: skipped };
}

/** Removes an image from an entry's gallery, and from storage. */
export async function removeEntryImage(id: string, blobId: string) {
  const doc = openDoc();
  if (!doc) return;
  updateWorld((d) => {
    const r = d.records[id];
    if (!r) return d;
    const images = (r.images ?? []).filter((b) => b !== blobId);
    const next: WorldRecord = { ...r, images };
    if (!images.length) delete next.images;
    return { ...d, records: { ...d.records, [id]: next } };
  });
  await deleteBlob(doc.id, blobId).catch(() => undefined);
  void refreshStorage();
}

/** Makes an image the entry's cover (the first in its gallery). */
export function setEntryCover(id: string, blobId: string) {
  updateWorld((d) => {
    const r = d.records[id];
    if (!r?.images?.includes(blobId)) return d;
    return { ...d, records: { ...d.records, [id]: { ...r, images: [blobId, ...r.images.filter((b) => b !== blobId)] } } };
  });
}

/** An image stored with the open world, for showing it (null if it is gone). */
export async function readImage(blobId: string): Promise<Blob | null> {
  const doc = openDoc();
  if (!doc) return null;
  return (await getBlob(doc.id, blobId))?.data ?? null;
}
