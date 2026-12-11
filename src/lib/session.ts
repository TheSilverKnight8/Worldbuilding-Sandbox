// Small things the app remembers on this computer between visits (not part of any world).
// Browser storage can be unavailable, so every read and write is allowed to fail.

function stored(key: string) {
  return {
    get(): string | null {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    set(value: string | null) {
      try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch {
        // not remembered; nothing else depends on it
      }
    },
  };
}

/** Which look (atlas or painterly) a world was last shown in. */
export const mapStyleFor = (worldId: string) => stored(`worldbuilding-sandbox:map-style:${worldId}`);

// The look (atlas or painterly) is shared by the map and the entry pages, and remembered per world.
type Look = 'atlas' | 'painterly';
const lookListeners = new Set<() => void>();
const lookCache = new Map<string, Look>();
export function lookFor(worldId: string): Look {
  let v = lookCache.get(worldId);
  if (!v) {
    v = mapStyleFor(worldId).get() === 'painterly' ? 'painterly' : 'atlas';
    lookCache.set(worldId, v);
  }
  return v;
}
export function setLook(worldId: string, look: Look) {
  lookCache.set(worldId, look);
  mapStyleFor(worldId).set(look);
  for (const fn of lookListeners) fn();
}
export function onLookChange(fn: () => void) {
  lookListeners.add(fn);
  return () => void lookListeners.delete(fn);
}

// The region overlays shown over the map (Stage 9, Caleb: toggled any time), remembered per world.
export interface ShownRegions {
  nation: boolean;
  culture: boolean;
  faction: boolean;
}
const regionsFor = (worldId: string) => stored(`worldbuilding-sandbox:regions-shown:${worldId}`);
export function shownRegionsFor(worldId: string): ShownRegions {
  const v = regionsFor(worldId).get() ?? '';
  return { nation: v.includes('n'), culture: v.includes('c'), faction: v.includes('f') };
}
export function setShownRegions(worldId: string, s: ShownRegions) {
  regionsFor(worldId).set(`${s.nation ? 'n' : ''}${s.culture ? 'c' : ''}${s.faction ? 'f' : ''}`);
}

// Whether roads and maritime routes are shown on the map (Caleb: one switch for both), per world; shown unless switched off.
const routesFor = (worldId: string) => stored(`worldbuilding-sandbox:routes-shown:${worldId}`);
export const routesShownFor = (worldId: string) => routesFor(worldId).get() !== 'off';
export const setRoutesShown = (worldId: string, on: boolean) => routesFor(worldId).set(on ? 'on' : 'off');

/** The map a world was last shown on (format 14: the world map or a regional map's key), remembered per world. */
export const lastMapFor = (worldId: string) => stored(`worldbuilding-sandbox:last-map:${worldId}`);

/** Whether a city map's districts (their colors and names) are shown (format 15), per world; shown unless switched off. */
const cityDistrictsFor = (worldId: string) => stored(`worldbuilding-sandbox:city-districts:${worldId}`);
export const cityDistrictsShownFor = (worldId: string) => cityDistrictsFor(worldId).get() !== 'off';
export const setCityDistrictsShown = (worldId: string, on: boolean) => cityDistrictsFor(worldId).set(on ? 'on' : 'off');

/** Whether a building plan's grid is shown (format 16, Caleb: a switch, off at first), per world. */
const planGridFor = (worldId: string) => stored(`worldbuilding-sandbox:plan-grid:${worldId}`);
export const planGridShownFor = (worldId: string) => planGridFor(worldId).get() === 'on';
export const setPlanGridShown = (worldId: string, on: boolean) => planGridFor(worldId).set(on ? 'on' : 'off');
