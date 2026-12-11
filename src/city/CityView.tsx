import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Hand, Layers, Map as MapIcon, Maximize, Redo2, Trash2, Undo2 } from 'lucide-react';
import { Button, Segmented, Select, cx } from '../components/ui';
import { cityDistrictsShownFor, lookFor, onLookChange, setCityDistrictsShown, setLook } from '../lib/session';
import { heightAt, waterAt } from '../lib/city/ground';
import { CITY_TEXT_SPACING, type CityDrawOptions } from '../lib/city/render';
import { pictureBox } from '../lib/city/art';
import { landmarkLabel, pictureOf, pictureOfKind, type LandmarkPicture } from '../lib/city/landmarks';
import * as E from '../lib/city/edit';
import { centroid, inside, type P } from '../lib/city/geometry';
import { WALL_WIDTH } from '../lib/city/generate';
import { getCity, getState, setCityParts, type CityParts } from '../lib/store';
import { newId } from '../lib/ids';
import { pickColor } from '../lib/world/colors';
import { TEXT_STYLES, measureContext, textAt, textFromDrag, textOutline } from '../lib/map/text';
import { decorationAt, decorationBox, defaultDecorationSize } from '../lib/map/decorations';
import type { CityBuilding, CityDistrict, CityLandmark, CityMap, CityStreet, CityStreetKind, CityWall, Decoration, MapText, TextKind, WorldDoc } from '../lib/world/types';
import { LandmarkPanel } from './LandmarkPanel';
import { BuildingsPanel, DistrictsPanel, LANDMARK_MAX, LANDMARK_MIN, LandmarksPanel, MetersField, PictureSelect, StreetsPanel, WallsPanel, type BuildingTool, type LandmarkTool, type StreetTool, type WallTool } from './CityPanels';
import { MapList } from '../map/MapList';
import { TextPanel } from '../map/TextPanel';
import { DecorationsPanel, type DecoSettings } from '../map/DecorationsPanel';
import type { DecoTool, TextTool } from '../map/MapCanvas';
import { CityCanvas, type CityCanvasHandle, type CityPointer } from './CityCanvas';

// A city map shown in the Map view (format 15), in place of the map, with the same switches over
// it: its districts, the ground's contours (as the world map's elevation overlay), the look.
// Edited by hand (part 3, Caleb), mode by mode as the world map is: buildings and landmarks;
// streets, walls, gates and towers; districts; text and decorations. Every change joins the city
// map's own undo history, kept while the world is open.

/** A length in meters, or km from a kilometer up. */
export const meters = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 2)} km` : `${Math.round(m)} m`);

/** A map's side in km (Caleb: the size shown in km), to the nearest 10 m: 0.6 km, 1.25 km. */
export const km = (m: number) => `${Number((m / 1000).toFixed(2)).toLocaleString()} km`;

type CityMode = 'view' | 'buildings' | 'landmarks' | 'streets' | 'walls' | 'districts' | 'text' | 'decorations';
const MODES: { value: CityMode; label: string }[] = [
  { value: 'view', label: 'View' },
  { value: 'buildings', label: 'Buildings' },
  { value: 'landmarks', label: 'Landmarks' },
  { value: 'streets', label: 'Streets' },
  { value: 'walls', label: 'Walls' },
  { value: 'districts', label: 'Districts' },
  { value: 'text', label: 'Text' },
  { value: 'decorations', label: 'Decorations' },
];

/** What a press on the map is doing until it is let go. */
type Gesture =
  | { kind: 'house'; a: P; b: P }
  | { kind: 'move'; what: 'building' | 'landmark' | 'text' | 'decoration'; id: string; a: P; b: P }
  | { kind: 'text'; pts: P[] }
  | { kind: 'point'; id: string; i: number; at: P }
  | { kind: 'erase'; ids: Set<string>; last: P }
  | { kind: 'paint'; before: CityDistrict[]; buildings: CityBuilding[]; last: P };

const NAVY = '#002657';
const RED = '#fc3f3f';
const CREAM = '#fffaf0';

/** The city maps' undo histories, by city map, kept while the app is open. */
const histories = new Map<string, E.CityHistory>();
const historyFor = (id: string) => {
  let h = histories.get(id);
  if (!h) histories.set(id, (h = new E.CityHistory()));
  return h;
};

const recordsNow = () => {
  const o = getState().open;
  return o.kind === 'ready' ? o.world.records : {};
};

export function CityView({ world, city }: { world: WorldDoc; city: CityMap }) {
  const look = useSyncExternalStore(onLookChange, () => lookFor(world.id));
  const [districtsShown, setDistrictsShown] = useState(() => cityDistrictsShownFor(world.id));
  const [elevation, setElevation] = useState(false);
  const [hover, setHover] = useState<CityPointer | null>(null);
  const canvas = useRef<CityCanvasHandle>(null);
  const settlement = world.records[city.settlement];
  const name = settlement?.name || 'Untitled settlement';
  const cityId = city.id;
  const ruins = city.kind === 'ruins';

  const [mode, setModeRaw] = useState<CityMode>('view');
  const [hand, setHand] = useState(false);
  const [brushStep, setBrushStep] = useState(40);
  const radius = E.brushRadius(brushStep);

  // ------------------------------------------------------------ undo

  const history = useMemo(() => historyFor(cityId), [cityId]);
  const subscribe = useCallback((fn: () => void) => history.subscribe(fn), [history]);
  useSyncExternalStore(subscribe, () => history.stamp);

  const [selBuilding, setSelBuilding] = useState<number | null>(null);
  const [turnBase, setTurnBase] = useState<{ i: number; pts: CityBuilding['points']; deg: number } | null>(null);

  /** Puts parts back as they were (an undo or redo), keeping links to entries made since. */
  const apply = useCallback(
    (p: CityParts) => {
      const cur = getCity(cityId);
      if (!cur) return;
      const q = p.landmarks ? { ...p, landmarks: E.withLinksNow(p.landmarks, cur.landmarks, (id) => recordsNow()[id]?.kind === 'landmark') } : p;
      setCityParts(cityId, q);
      // A building is selected by its place in the list, which an undo may change.
      setSelBuilding(null);
      setTurnBase(null);
    },
    [cityId],
  );
  /** Changes parts of the city map as one undo step (steps with the same key a moment apart are one). */
  const commit = useCallback(
    (patch: CityParts, key?: string) => {
      const cur = getCity(cityId);
      if (!cur) return;
      const before: CityParts = {};
      for (const k of Object.keys(patch) as (keyof CityParts)[]) (before as Record<string, unknown>)[k] = cur[k];
      setCityParts(cityId, patch);
      history.push({ undo: () => apply(before), redo: () => apply(patch), key });
    },
    [cityId, history, apply],
  );
  /** Only the parts that differ from what is there now. */
  const changed = (cur: CityMap, patch: CityParts): CityParts => {
    const out: CityParts = {};
    for (const k of Object.keys(patch) as (keyof CityParts)[]) if (patch[k] !== cur[k]) (out as Record<string, unknown>)[k] = patch[k];
    return out;
  };

  // ------------------------------------------------------------ tools and selections

  const [bTool, setBTool] = useState<BuildingTool>('add');
  const [lTool, setLTool] = useState<LandmarkTool>('place');
  const [newPicture, setNewPicture] = useState<LandmarkPicture>('temple');
  const [newSize, setNewSize] = useState<number>(E.LANDMARK_SIZE.temple);
  const [selected, setSelected] = useState<string | null>(null);
  const [sTool, setSTool] = useState<StreetTool>('draw');
  const [sKind, setSKind] = useState<CityStreetKind>('street');
  const [selStreet, setSelStreet] = useState<string | null>(null);
  const [wTool, setWTool] = useState<WallTool>('draw');
  const [selWall, setSelWall] = useState<string | null>(null);
  const [line, setLine] = useState<P[] | null>(null);
  const [district, setDistrict] = useState<string | null>(null);
  const [tTool, setTTool] = useState<TextTool>('add');
  const [textKind, setTextKind] = useState<TextKind>('city');
  const [selText, setSelText] = useState<string | null>(null);
  const [dTool, setDTool] = useState<DecoTool>('place');
  const [selDeco, setSelDeco] = useState<string | null>(null);
  const [decoSettings, setDecoSettings] = useState<DecoSettings>(() => ({
    kind: 'compass',
    sizeKm: {
      compass: Math.round(defaultDecorationSize('compass', CITY_TEXT_SPACING, city.width)) / 1000,
      ship: Math.round(defaultDecorationSize('ship', CITY_TEXT_SPACING, city.width)) / 1000,
      scale: Math.round(defaultDecorationSize('scale', CITY_TEXT_SPACING, city.width)) / 1000,
    },
    variant: 0,
    mirror: false,
  }));

  const gesture = useRef<Gesture | null>(null);
  const [tick, setTick] = useState(0);
  const setGesture = (g: Gesture | null) => {
    gesture.current = g;
    setTick((t) => t + 1);
  };

  const clearSelections = useCallback(() => {
    setSelBuilding(null);
    setTurnBase(null);
    setSelected(null);
    setSelStreet(null);
    setSelWall(null);
    setSelText(null);
    setSelDeco(null);
  }, []);
  const setMode = (m: CityMode) => {
    setModeRaw(m);
    setLine(null);
    gesture.current = null;
    clearSelections();
  };

  // A different city map shown: nothing picked or being drawn (declared before the focus below, which may pick one).
  useEffect(() => {
    clearSelections();
    setLine(null);
    gesture.current = null;
  }, [cityId, clearSelections]);

  // What is selected must still be there (an undo, or a change elsewhere, may take it away).
  const building = selBuilding !== null ? (city.buildings[selBuilding] ?? null) : null;
  const picked = selected ? city.landmarks.find((l) => l.id === selected) : undefined;
  const street = selStreet ? (city.streets.find((s) => s.id === selStreet) ?? null) : null;
  const wall = selWall ? (city.walls.find((w) => w.id === selWall) ?? null) : null;
  const textItem = selText ? (city.texts.find((t) => t.id === selText) ?? null) : null;
  const deco = selDeco ? (city.decorations.find((d) => d.id === selDeco) ?? null) : null;
  useEffect(() => {
    if (selBuilding !== null && !building) setSelBuilding(null);
    if (selected && !picked) setSelected(null);
    if (selStreet && !street) setSelStreet(null);
    if (selWall && !wall) setSelWall(null);
    if (selText && !textItem) setSelText(null);
    if (selDeco && !deco) setSelDeco(null);
  }, [selBuilding, building, selected, picked, selStreet, street, selWall, wall, selText, textItem, selDeco, deco]);

  // The district painted with: the first, until another is chosen.
  useEffect(() => {
    if (!city.districts.some((d) => d.id === district)) setDistrict(city.districts[0]?.id ?? null);
  }, [city.districts, district]);

  const selectBuilding = (i: number | null) => {
    setSelBuilding(i);
    const cur = getCity(cityId);
    setTurnBase(i !== null && cur?.buildings[i] ? { i, pts: cur.buildings[i].points, deg: 0 } : null);
  };

  const pic = useCallback((l: CityLandmark) => pictureOf(l, world), [world]);
  /** The landmark whose picture is under a point (the nearest the front where they overlap). */
  const landmarkAt = (landmarks: CityLandmark[], p: { x: number; y: number }) => {
    let best: CityLandmark | null = null;
    for (const l of landmarks) {
      const b = pictureBox(l, pic(l));
      if (p.x < b.x0 || p.x > b.x1 || p.y < b.y0 || p.y > b.y1) continue;
      if (!best || l.y > best.y) best = l;
    }
    return best;
  };

  const options: CityDrawOptions = useMemo(
    () => ({ look, districts: districtsShown || mode === 'districts', elevation, pictureOf: pic, selected: mode === 'view' || mode === 'landmarks' ? selected : null }),
    [look, districtsShown, elevation, pic, selected, mode],
  );

  // Coming from a landmark entry's page: the landmark picked and the map centered on it.
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const focus = (location.state as { cityLandmark?: string } | null)?.cityLandmark;
    if (!focus) return;
    const l = city.landmarks.find((x) => x.id === focus);
    if (l) {
      if (mode !== 'view' && mode !== 'landmarks') setMode('view');
      setSelected(l.id);
      const b = pictureBox(l, pictureOf(l, world));
      requestAnimationFrame(() => canvas.current?.focus(l.x, (b.y0 + b.y1) / 2));
    }
    navigate(location.pathname, { replace: true, state: null });
  }, [location.key, location.state, location.pathname, city, navigate]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------ what each tool does

  const erasing = (mode === 'buildings' && bTool === 'erase') || (mode === 'landmarks' && lTool === 'erase') || (mode === 'streets' && sTool === 'erase') || (mode === 'walls' && wTool === 'erase') || (mode === 'text' && tTool === 'erase') || (mode === 'decorations' && dTool === 'erase');
  const brushing = erasing || mode === 'districts';

  /** What an erase brush at (x, y) reaches (buildings by their place in the list). */
  const touchedAt = (cur: CityMap, x: number, y: number, r: number): string[] => {
    switch (mode) {
      case 'buildings':
        return E.buildingsTouched(cur.buildings, x, y, r).map(String);
      case 'landmarks':
        return E.landmarksTouched(cur.landmarks, (l) => pictureBox(l, pic(l)), x, y, r);
      case 'streets':
        return E.streetsTouched(cur.streets, x, y, r);
      case 'walls':
        return E.wallsTouched(cur.walls, x, y, r);
      case 'text':
        return cur.texts
          .filter((t) => {
            const o = textOutline(measureContext(), t, CITY_TEXT_SPACING);
            return Math.hypot(t.x - x, t.y - y) <= r || inside(o, x, y) || E.nearestOn([...o, o[0]], x, y).d <= r;
          })
          .map((t) => t.id);
      case 'decorations':
        return cur.decorations
          .filter((d) => {
            const b = decorationBox(d);
            return Math.hypot(Math.max(b.x0, Math.min(x, b.x1)) - x, Math.max(b.y0, Math.min(y, b.y1)) - y) <= r;
          })
          .map((d) => d.id);
      default:
        return [];
    }
  };
  /** Takes away what an erase stroke touched, as one undo step. */
  const eraseTouched = (ids: Set<string>) => {
    const cur = getCity(cityId);
    if (!cur || !ids.size) return;
    if (mode === 'buildings') {
      commit({ buildings: cur.buildings.filter((_, i) => !ids.has(String(i))) });
      selectBuilding(null);
    } else if (mode === 'landmarks') commit({ landmarks: cur.landmarks.filter((l) => !ids.has(l.id)) });
    else if (mode === 'streets') commit({ streets: cur.streets.filter((s) => !ids.has(s.id)) });
    else if (mode === 'walls') commit({ walls: cur.walls.filter((w) => !ids.has(w.id)) });
    else if (mode === 'text') commit({ texts: cur.texts.filter((t) => !ids.has(t.id)) });
    else if (mode === 'decorations') commit({ decorations: cur.decorations.filter((d) => !ids.has(d.id)) });
  };
  /** Each point a brush passes between two places, a fraction of its size apart. */
  const along = (a: P, b: P, fn: (x: number, y: number) => void) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(0.5, radius * 0.5)));
    for (let k = 1; k <= n; k++) fn(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
  };
  /** One dab of the district brush: the blocks it reaches given to the district chosen, as it goes (one undo step for the stroke). */
  const paintDab = (x: number, y: number) => {
    const cur = getCity(cityId);
    if (!cur || !district) return;
    const next = E.paintBlocks(cur.districts, E.blocksUnder(cur.districts, x, y, radius), district);
    if (next !== cur.districts) setCityParts(cityId, { districts: next });
  };

  const clampPt = (x: number, y: number): P => [Math.max(0, Math.min(city.width, x)), Math.max(0, Math.min(city.height, y))];

  // Houses.
  const addHouse = (points: CityBuilding['points']) => {
    const cur = getCity(cityId);
    if (!cur) return;
    const [b] = E.withDistricts([{ points }], cur.districts);
    commit({ buildings: [...cur.buildings, b] });
  };
  const deleteBuilding = () => {
    const cur = getCity(cityId);
    if (!cur || selBuilding === null) return;
    commit({ buildings: cur.buildings.filter((_, i) => i !== selBuilding) });
    selectBuilding(null);
  };
  const turnBuilding = (deg: number) => {
    const cur = getCity(cityId);
    if (!cur || !turnBase || !cur.buildings[turnBase.i]) return;
    const [cx0, cy0] = centroid(turnBase.pts);
    const buildings = cur.buildings.slice();
    buildings[turnBase.i] = { ...buildings[turnBase.i], points: E.turned(turnBase.pts, cx0, cy0, deg) };
    commit({ buildings }, `turn ${cityId} ${turnBase.i}`);
    setSelBuilding(turnBase.i);
    setTurnBase({ ...turnBase, deg });
  };
  /** Keeps a building selected after it is moved, its turn starting again from where it is. */
  const selectBuildingAfter = (i: number, buildings: CityBuilding[]) => {
    setSelBuilding(i);
    setTurnBase({ i, pts: buildings[i].points, deg: 0 });
  };

  // Landmarks.
  const placeLandmark = (x: number, y: number) => {
    const cur = getCity(cityId);
    if (!cur) return;
    const l: CityLandmark = { id: newId(), kind: newPicture, x: E.r1(x), y: E.r1(y), size: newSize };
    commit({ landmarks: [...cur.landmarks, l], ...changed(cur, E.clearFootprint(cur, l, newPicture)) });
    setSelected(l.id);
  };
  /** Changes a landmark; houses and trees under its new footprint make way. */
  const patchLandmark = (id: string, patch: Partial<CityLandmark>, key?: string) => {
    const cur = getCity(cityId);
    const l = cur?.landmarks.find((q) => q.id === id);
    if (!cur || !l) return;
    const next = { ...l, ...patch };
    commit({ landmarks: cur.landmarks.map((q) => (q.id === id ? next : q)), ...changed(cur, E.clearFootprint(cur, next, pic(next))) }, key);
  };
  const deleteLandmark = () => {
    const cur = getCity(cityId);
    if (!cur || !selected) return;
    commit({ landmarks: cur.landmarks.filter((l) => l.id !== selected) });
    setSelected(null);
  };

  // Streets and walls.
  const finishLine = (closed: boolean) => {
    const cur = getCity(cityId);
    const pts = (line ?? []).map(([x, y]) => [E.r1(x), E.r1(y)] as P);
    setLine(null);
    if (!cur || pts.length < (closed ? 3 : 2)) return;
    if (mode === 'streets') {
      const s: CityStreet = { id: newId(), kind: sKind, points: pts, width: E.widthOf(sKind) };
      commit({ streets: [...cur.streets, s], ...changed(cur, E.makeWay(cur, pts, s.width)) });
    } else {
      const w = E.newWall(cur, newId(), pts, closed);
      commit({ walls: [...cur.walls, w], ...changed(cur, E.makeWay(cur, w.points, WALL_WIDTH)) });
    }
  };
  /** A street or wall given new points; houses and trees it now runs over make way. */
  const reshape = (id: string, points: CityStreet['points']) => {
    const cur = getCity(cityId);
    if (!cur) return;
    if (mode === 'streets') {
      const s = cur.streets.find((q) => q.id === id);
      if (s) commit({ streets: cur.streets.map((q) => (q.id === id ? { ...q, points } : q)), ...changed(cur, E.makeWay(cur, points, s.width)) });
    } else {
      const w = cur.walls.find((q) => q.id === id);
      if (w) commit({ walls: cur.walls.map((q) => (q.id === id ? E.reshapedWall(q, points) : q)), ...changed(cur, E.makeWay(cur, points, WALL_WIDTH)) });
    }
  };
  const setStreetKind = (k: CityStreetKind) => {
    const cur = getCity(cityId);
    const s = cur?.streets.find((q) => q.id === selStreet);
    if (!cur || !s || s.kind === k) return;
    const next = { ...s, kind: k, width: E.widthOf(k) };
    commit({ streets: cur.streets.map((q) => (q.id === s.id ? next : q)), ...changed(cur, E.makeWay(cur, next.points, next.width)) });
  };
  const deleteStreet = () => {
    const cur = getCity(cityId);
    if (!cur || !selStreet) return;
    commit({ streets: cur.streets.filter((s) => s.id !== selStreet) });
    setSelStreet(null);
  };
  const deleteWall = () => {
    const cur = getCity(cityId);
    if (!cur || !selWall) return;
    commit({ walls: cur.walls.filter((w) => w.id !== selWall) });
    setSelWall(null);
  };
  /** The selected street or wall: its points and whether it closes on itself. */
  const lineSel = (cur: CityMap): { id: string; points: CityStreet['points']; closed: boolean } | null => {
    if (mode === 'streets') {
      const s = cur.streets.find((q) => q.id === selStreet);
      return s ? { id: s.id, points: s.points, closed: false } : null;
    }
    const w = cur.walls.find((q) => q.id === selWall);
    return w ? { id: w.id, points: w.points, closed: w.closed } : null;
  };
  /** The city map without one street or wall (so a point being moved does not snap onto its own line). */
  const withoutLine = (cur: CityMap, id: string): CityMap => ({ ...cur, streets: cur.streets.filter((s) => s.id !== id), walls: cur.walls.filter((w) => w.id !== id) });

  // Districts.
  const patchDistrict = (id: string, patch: Partial<CityDistrict>, key?: string) => {
    const cur = getCity(cityId);
    if (cur) commit({ districts: cur.districts.map((d) => (d.id === id ? { ...d, ...patch } : d)) }, key);
  };
  const addDistrict = (n: string) => {
    const cur = getCity(cityId);
    if (!cur) return;
    const d: CityDistrict = { id: newId(), name: n, color: pickColor(cur.districts.map((q) => q.color)), areas: [] };
    commit({ districts: [...cur.districts, d] });
    setDistrict(d.id);
  };
  const deleteDistrict = (id: string) => {
    const cur = getCity(cityId);
    if (!cur || cur.districts.length < 2) return;
    const districts = E.withoutDistrict(cur.districts, id);
    commit({ districts, ...changed(cur, { buildings: E.withDistricts(cur.buildings, districts) }) });
  };

  // Text.
  const addText = (x: number, y: number, curve?: [number, number][]) => {
    const cur = getCity(cityId);
    if (!cur) return;
    const t: MapText = { id: newId(), kind: textKind, text: TEXT_STYLES[textKind].label, x: E.r1(x), y: E.r1(y) };
    if (curve) t.curve = curve.map(([cx0, cy0]) => [E.r1(cx0), E.r1(cy0)]);
    commit({ texts: [...cur.texts, t] });
    setSelText(t.id);
  };
  const patchText = (patch: Partial<MapText>, key?: string) => {
    const cur = getCity(cityId);
    if (cur && selText) commit({ texts: cur.texts.map((t) => (t.id === selText ? { ...t, ...patch } : t)) }, key);
  };
  const deleteText = () => {
    const cur = getCity(cityId);
    if (!cur || !selText) return;
    commit({ texts: cur.texts.filter((t) => t.id !== selText) });
    setSelText(null);
  };

  // Decorations.
  const placeDeco = (x: number, y: number) => {
    const cur = getCity(cityId);
    if (!cur) return;
    const k = decoSettings.kind;
    const d: Decoration = { id: newId(), kind: k, x: E.r1(x), y: E.r1(y), size: Math.max(1, decoSettings.sizeKm[k] * 1000) };
    if (k === 'ship') {
      d.variant = decoSettings.variant;
      if (decoSettings.mirror) d.mirror = true;
    }
    commit({ decorations: [...cur.decorations, d] });
    setSelDeco(d.id);
  };
  const patchDeco = (patch: Partial<Decoration>, key?: string) => {
    const cur = getCity(cityId);
    if (!cur || !selDeco) return;
    commit(
      {
        decorations: cur.decorations.map((d) => {
          if (d.id !== selDeco) return d;
          const next = { ...d, ...patch };
          if (patch.mirror === false) delete next.mirror;
          return next;
        }),
      },
      key,
    );
  };
  const deleteDeco = () => {
    const cur = getCity(cityId);
    if (!cur || !selDeco) return;
    commit({ decorations: cur.decorations.filter((d) => d.id !== selDeco) });
    setSelDeco(null);
  };

  // ------------------------------------------------------------ the pointer

  const onDown = (p: CityPointer): boolean => {
    const cur = getCity(cityId);
    if (!cur) return false;
    const pt: P = [p.x, p.y];
    const onMap = p.x >= 0 && p.y >= 0 && p.x <= cur.width && p.y <= cur.height;
    if (erasing) {
      setGesture({ kind: 'erase', ids: new Set(touchedAt(cur, p.x, p.y, radius)), last: pt });
      return true;
    }
    switch (mode) {
      case 'buildings': {
        if (bTool === 'add') {
          if (!onMap) return false;
          setGesture({ kind: 'house', a: pt, b: pt });
          return true;
        }
        const i = E.buildingAt(cur.buildings, p.x, p.y);
        selectBuilding(i >= 0 ? i : null);
        if (i < 0) return false;
        setGesture({ kind: 'move', what: 'building', id: String(i), a: pt, b: pt });
        return true;
      }
      case 'landmarks': {
        if (lTool === 'place') {
          if (onMap) placeLandmark(p.x, p.y);
          return false;
        }
        const l = landmarkAt(cur.landmarks, p);
        setSelected(l?.id ?? null);
        if (!l) return false;
        setGesture({ kind: 'move', what: 'landmark', id: l.id, a: pt, b: pt });
        return true;
      }
      case 'streets':
      case 'walls': {
        const tool = mode === 'streets' ? sTool : wTool;
        const tol = 9 * p.px;
        if (tool === 'draw') {
          if (!onMap && !line) return false;
          if (line && line.length >= 3 && mode === 'walls' && Math.hypot(p.x - line[0][0], p.y - line[0][1]) < tol) {
            finishLine(true);
            return false;
          }
          if (line && Math.hypot(p.x - line[line.length - 1][0], p.y - line[line.length - 1][1]) < tol * 0.7) {
            finishLine(false);
            return false;
          }
          const q = E.snapPoint(cur, ...clampPt(p.x, p.y), tol);
          setLine([...(line ?? []), q]);
          return false;
        }
        if (tool === 'select') {
          const sel = lineSel(cur);
          if (sel) {
            const hs = E.handlesOf(sel.points, sel.closed);
            const i = hs.findIndex((h) => Math.hypot(h[0] - p.x, h[1] - p.y) < 7 * p.px);
            if (i >= 0) {
              if (p.alt) {
                const pts = E.withoutPoint(sel.points, sel.closed, i);
                if (pts) reshape(sel.id, pts);
                return false;
              }
              setGesture({ kind: 'point', id: sel.id, i, at: [hs[i][0], hs[i][1]] });
              return true;
            }
          }
          if (mode === 'streets') setSelStreet(E.streetAt(cur.streets, p.x, p.y, 5 * p.px));
          else setSelWall(E.wallAt(cur.walls, p.x, p.y, 5 * p.px));
          return false;
        }
        // Gates and towers: one at a click on a wall, or taken out.
        const wid = E.wallAt(cur.walls, p.x, p.y, 6 * p.px);
        const w = cur.walls.find((q) => q.id === wid);
        if (!w) return false;
        const near = Math.max(tool === 'gate' ? 8 : 5, 10 * p.px);
        let next: CityWall;
        if (tool === 'gate') {
          const k = w.gates.findIndex((g) => Math.hypot(g.x - p.x, g.y - p.y) < near);
          next = { ...w, gates: k >= 0 ? w.gates.filter((_, j) => j !== k) : [...w.gates, E.gateOn(cur, w, p.x, p.y)] };
        } else {
          const k = w.towers.findIndex((t) => Math.hypot(t[0] - p.x, t[1] - p.y) < near);
          const at = E.nearestOn(w.points, p.x, p.y).at;
          next = { ...w, towers: k >= 0 ? w.towers.filter((_, j) => j !== k) : [...w.towers, [E.r1(at[0]), E.r1(at[1])]] };
        }
        commit({ walls: cur.walls.map((q) => (q.id === w.id ? next : q)) });
        return false;
      }
      case 'districts': {
        if (!district || !cur.districts.length) return false;
        setGesture({ kind: 'paint', before: cur.districts, buildings: cur.buildings, last: pt });
        paintDab(p.x, p.y);
        return true;
      }
      case 'text': {
        if (tTool === 'add') {
          if (!onMap) return false;
          setGesture({ kind: 'text', pts: [pt] });
          return true;
        }
        const id = textAt(measureContext(), cur.texts, p.x, p.y, CITY_TEXT_SPACING);
        setSelText(id);
        if (!id) return false;
        setGesture({ kind: 'move', what: 'text', id, a: pt, b: pt });
        return true;
      }
      case 'decorations': {
        if (dTool === 'place') {
          if (onMap) placeDeco(p.x, p.y);
          return false;
        }
        const id = decorationAt(cur.decorations, p.x, p.y);
        setSelDeco(id);
        if (!id) return false;
        setGesture({ kind: 'move', what: 'decoration', id, a: pt, b: pt });
        return true;
      }
      default:
        return false;
    }
  };

  const onDrag = (p: CityPointer) => {
    const g = gesture.current;
    if (!g) return;
    const pt: P = [p.x, p.y];
    if (g.kind === 'house' || g.kind === 'move') setGesture({ ...g, b: pt });
    else if (g.kind === 'point') setGesture({ ...g, at: clampPt(p.x, p.y) });
    else if (g.kind === 'text') {
      const last = g.pts[g.pts.length - 1];
      if (Math.hypot(p.x - last[0], p.y - last[1]) > 4 * p.px) setGesture({ ...g, pts: [...g.pts, clampPt(p.x, p.y)] });
    } else if (g.kind === 'erase') {
      const cur = getCity(cityId);
      if (!cur) return;
      along(g.last, pt, (x, y) => touchedAt(cur, x, y, radius).forEach((id) => g.ids.add(id)));
      setGesture({ ...g, last: pt });
    } else if (g.kind === 'paint') {
      along(g.last, pt, paintDab);
      gesture.current = { ...g, last: pt };
    }
  };

  const onUp = (p: CityPointer) => {
    const g = gesture.current;
    setGesture(null);
    const cur = getCity(cityId);
    if (!g || !cur) return;
    const moved = g.kind === 'house' || g.kind === 'move' ? Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) > 3 * p.px : false;
    if (g.kind === 'house') {
      // A click drops a house; a drag draws one (too small to be a house, nothing).
      const drawn = moved ? E.houseFromDrag(cur, g.a, g.b) : null;
      if (moved && !drawn) return;
      addHouse(drawn ?? E.houseAt(cur, g.a[0], g.a[1]));
    } else if (g.kind === 'move') {
      if (!moved) return;
      const dx = g.b[0] - g.a[0];
      const dy = g.b[1] - g.a[1];
      if (g.what === 'building') {
        const i = Number(g.id);
        const b = cur.buildings[i];
        if (!b) return;
        const buildings = cur.buildings.slice();
        [buildings[i]] = E.withDistricts([{ ...b, points: E.moved(b.points, dx, dy) }], cur.districts);
        commit({ buildings });
        selectBuildingAfter(i, buildings);
      } else if (g.what === 'landmark') {
        const l = cur.landmarks.find((q) => q.id === g.id);
        if (l) patchLandmark(l.id, { x: E.r1(l.x + dx), y: E.r1(l.y + dy) });
      } else if (g.what === 'text') commit({ texts: cur.texts.map((t) => (t.id === g.id ? { ...t, x: E.r1(t.x + dx), y: E.r1(t.y + dy) } : t)) });
      else commit({ decorations: cur.decorations.map((d) => (d.id === g.id ? { ...d, x: E.r1(d.x + dx), y: E.r1(d.y + dy) } : d)) });
    } else if (g.kind === 'point') {
      const sel = lineSel(cur);
      if (!sel || sel.id !== g.id) return;
      const old = E.handlesOf(sel.points, sel.closed)[g.i];
      if (old && Math.hypot(old[0] - g.at[0], old[1] - g.at[1]) < 2 * p.px) return;
      reshape(sel.id, E.withPoint(sel.points, sel.closed, g.i, E.snapPoint(withoutLine(cur, sel.id), g.at[0], g.at[1], 9 * p.px)));
    } else if (g.kind === 'text') {
      const t = textFromDrag(g.pts, Math.max(CITY_TEXT_SPACING * 1.5, 30 * p.px));
      addText(t.x, t.y, t.curve);
    } else if (g.kind === 'erase') eraseTouched(g.ids);
    else if (g.kind === 'paint') {
      // The stroke's blocks are painted as it goes; at its end, the buildings' districts follow, and the stroke is one undo step.
      const after = getCity(cityId);
      if (!after || after.districts === g.before) return;
      const buildings = E.withDistricts(after.buildings, after.districts);
      if (buildings !== after.buildings) setCityParts(cityId, { buildings });
      const done = { districts: after.districts, buildings };
      history.push({ undo: () => apply({ districts: g.before, buildings: g.buildings }), redo: () => apply(done) });
    }
  };

  const onDouble = (p: CityPointer) => {
    const cur = getCity(cityId);
    if (!cur) return;
    // A double-click on the selected street or wall puts a point in there.
    if ((mode === 'streets' && sTool === 'select') || (mode === 'walls' && wTool === 'select')) {
      const sel = lineSel(cur);
      if (!sel) return;
      const n = E.nearestOn(sel.points, p.x, p.y);
      const half = mode === 'streets' ? (cur.streets.find((s) => s.id === sel.id)?.width ?? 0) / 2 : WALL_WIDTH / 2;
      if (n.d > 8 * p.px + half) return;
      if (E.handlesOf(sel.points, sel.closed).some((h) => Math.hypot(h[0] - p.x, h[1] - p.y) < 7 * p.px)) return;
      reshape(sel.id, E.withPointAt(sel.points, p.x, p.y).points);
    }
  };

  // ------------------------------------------------------------ keys

  // Ctrl+Z undo, Ctrl+Shift+Z or Ctrl+Y redo; Esc stops what is being drawn or lets go of what is
  // selected; Enter finishes a street or wall, Backspace takes its last point off; Delete removes
  // what is selected; H moves the map; [ and ] size the brush.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Keys typed into a field are the field's (sliders, checkboxes and buttons do not take typing).
      if (e.target instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button', 'color'].includes(e.target.type)) return;
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.target instanceof HTMLElement && e.target.isContentEditable) return;
      if (document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) history.redo();
        else history.undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === 'y') {
        e.preventDefault();
        history.redo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') {
        if (line) setLine(null);
        else if (gesture.current) setGesture(null);
        else clearSelections();
        return;
      }
      if (mode === 'view') return;
      if (line && e.key === 'Enter') {
        e.preventDefault();
        finishLine(false);
      } else if (line && e.key === 'Backspace') {
        e.preventDefault();
        setLine(line.length > 1 ? line.slice(0, -1) : null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (mode === 'buildings') deleteBuilding();
        else if (mode === 'landmarks') deleteLandmark();
        else if (mode === 'streets') deleteStreet();
        else if (mode === 'walls') deleteWall();
        else if (mode === 'text') deleteText();
        else if (mode === 'decorations') deleteDeco();
      } else if (k === 'h') setHand((v) => !v);
      else if (e.key === '[') setBrushStep((s) => Math.max(0, s - 6));
      else if (e.key === ']') setBrushStep((s) => Math.min(100, s + 6));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ------------------------------------------------------------ what is drawn over the map

  const overlay = useCallback(
    (ctx: CanvasRenderingContext2D, px: number) => {
      const g = gesture.current;
      const cur = city;
      const polygon = (pts: readonly (readonly [number, number])[], close = true) => {
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        if (close) ctx.closePath();
      };
      const box = (b: { x0: number; y0: number; x1: number; y1: number }) =>
        polygon([
          [b.x0, b.y0],
          [b.x1, b.y0],
          [b.x1, b.y1],
          [b.x0, b.y1],
        ]);
      const outline = (color: string, width: number, dash = false) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width * px;
        ctx.setLineDash(dash ? [5 * px, 4 * px] : []);
        ctx.stroke();
        ctx.setLineDash([]);
      };
      const ghost = () => {
        ctx.fillStyle = 'rgba(0, 38, 87, 0.18)';
        ctx.fill();
        outline(NAVY, 1.5);
      };
      const handles = (pts: readonly (readonly [number, number])[]) => {
        for (const [x, y] of pts) {
          ctx.beginPath();
          ctx.arc(x, y, 4 * px, 0, Math.PI * 2);
          ctx.fillStyle = CREAM;
          ctx.fill();
          outline(NAVY, 1.5);
        }
      };
      const band = (pts: readonly (readonly [number, number])[], width: number, color: string, alpha: number) => {
        polygon(pts, false);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(width, 3 * px);
        ctx.stroke();
        ctx.globalAlpha = 1;
      };
      const textBox = (t: MapText) => textOutline(measureContext(), t, CITY_TEXT_SPACING);
      const shift = (what: string) => (g?.kind === 'move' && g.what === what ? [g.b[0] - g.a[0], g.b[1] - g.a[1]] : [0, 0]);

      // What an erase brush would take: under the cursor, and what the stroke has touched.
      if (erasing) {
        const ids = new Set(g?.kind === 'erase' ? g.ids : []);
        if (hover && !hand) touchedAt(cur, hover.x, hover.y, radius).forEach((id) => ids.add(id));
        for (const id of ids) {
          if (mode === 'buildings') {
            const b = cur.buildings[Number(id)];
            if (!b) continue;
            polygon(b.points);
            outline(RED, 1.6);
          } else if (mode === 'landmarks') {
            const l = cur.landmarks.find((q) => q.id === id);
            if (!l) continue;
            box(pictureBox(l, pic(l)));
            outline(RED, 1.6);
          } else if (mode === 'streets') {
            const s = cur.streets.find((q) => q.id === id);
            if (s) band(s.points, s.width, RED, 0.45);
          } else if (mode === 'walls') {
            const w = cur.walls.find((q) => q.id === id);
            if (w) band(w.points, WALL_WIDTH + 2, RED, 0.45);
          } else if (mode === 'text') {
            const t = cur.texts.find((q) => q.id === id);
            if (!t) continue;
            polygon(textBox(t));
            outline(RED, 1.6);
          } else if (mode === 'decorations') {
            const d = cur.decorations.find((q) => q.id === id);
            if (!d) continue;
            box(decorationBox(d));
            outline(RED, 1.6);
          }
        }
      }
      // The district brush: the blocks it reaches.
      if (mode === 'districts' && hover && !hand && district) {
        for (const ref of E.blocksUnder(cur.districts, hover.x, hover.y, radius)) {
          polygon(cur.districts[ref.district].areas[ref.area]);
          outline(RED, 1.6);
        }
      }

      // What is selected (moved with the pointer while it is dragged).
      if (mode === 'buildings' && building) {
        const [dx, dy] = shift('building');
        polygon(E.moved(building.points, dx, dy));
        if (dx || dy) ghost();
        else outline(NAVY, 1.8, true);
      }
      if (mode === 'landmarks' && picked) {
        const [dx, dy] = shift('landmark');
        const at = { ...picked, x: picked.x + dx, y: picked.y + dy };
        box(pictureBox(at, pic(at)));
        outline(NAVY, 1.5, true);
        if (dx || dy) {
          box(E.footprint(at, pic(at)));
          ghost();
        }
      }
      if ((mode === 'streets' && street) || (mode === 'walls' && wall)) {
        const sel = (mode === 'streets' ? street : wall)!;
        const closed = mode === 'walls' && !!wall?.closed;
        let pts = sel.points;
        if (g?.kind === 'point' && g.id === sel.id) pts = E.withPoint(pts, closed, g.i, g.at);
        polygon(pts, false);
        outline(NAVY, 1.5, true);
        handles(E.handlesOf(pts, closed));
      }
      if (mode === 'text' && textItem) {
        const [dx, dy] = shift('text');
        polygon(textBox({ ...textItem, x: textItem.x + dx, y: textItem.y + dy }));
        outline(NAVY, 1.5, true);
      }
      if (mode === 'decorations' && deco) {
        const [dx, dy] = shift('decoration');
        box(decorationBox({ ...deco, x: deco.x + dx, y: deco.y + dy }));
        outline(NAVY, 1.5, true);
      }

      // What is being drawn.
      if (g?.kind === 'house') {
        const pts = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) > 3 * px ? E.houseFromDrag(cur, g.a, g.b) : null;
        if (pts) {
          polygon(pts);
          ghost();
        }
      } else if (mode === 'buildings' && bTool === 'add' && hover && !hand && !g) {
        polygon(E.houseAt(cur, hover.x, hover.y));
        outline(NAVY, 1.2, true);
      }
      if (g?.kind === 'text' && g.pts.length > 1) {
        polygon(g.pts, false);
        outline(NAVY, 2);
      }
      if (line) {
        const end = hover && !hand ? E.snapPoint(cur, ...clampPt(hover.x, hover.y), 9 * px) : null;
        const pts = end ? [...line, end] : line;
        band(pts, mode === 'streets' ? E.widthOf(sKind) : WALL_WIDTH, NAVY, 0.25);
        polygon(pts, false);
        outline(NAVY, 2, true);
        handles(line);
      } else if (((mode === 'streets' && sTool === 'draw') || (mode === 'walls' && wTool === 'draw')) && hover && !hand) {
        const q = E.snapPoint(cur, ...clampPt(hover.x, hover.y), 9 * px);
        ctx.beginPath();
        ctx.arc(q[0], q[1], 3.5 * px, 0, Math.PI * 2);
        outline(NAVY, 1.5);
      }
    },
    // The gesture is read from its ref; `tick` changes with it.
    [tick, city, erasing, hover, hand, mode, radius, district, building, picked, street, wall, textItem, deco, line, bTool, sTool, wTool, sKind, pic], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ------------------------------------------------------------ the page

  const made = new Date(city.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const toggleDistricts = () => {
    setCityDistrictsShown(world.id, !districtsShown);
    setDistrictsShown(!districtsShown);
  };
  const water = hover ? waterAt(city, hover.x, hover.y) : null;
  const hovered = hover && (mode === 'view' || mode === 'landmarks') ? landmarkAt(city.landmarks, hover) : null;
  /** A tool chosen: the map no longer moved by hand, nothing half drawn, and what was selected let go when the tool changes. */
  const choose =
    <T extends string>(now: T, set: (v: T) => void) =>
    (v: T) => {
      setHand(false);
      setLine(null);
      gesture.current = null;
      if (v !== now) clearSelections();
      set(v);
    };
  const cursor =
    gesture.current?.kind === 'move'
      ? 'grabbing'
      : brushing
        ? 'crosshair'
        : (mode === 'buildings' && bTool === 'add') || (mode === 'landmarks' && lTool === 'place') || (mode === 'decorations' && dTool === 'place')
          ? 'copy'
          : mode === 'text' && tTool === 'add'
            ? 'text'
            : (mode === 'streets' && sTool !== 'select') || (mode === 'walls' && wTool !== 'select')
              ? 'crosshair'
              : 'default';

  const sizeControl = (
    <label className="flex items-center gap-2 text-sm text-muted" title="Brush size: [ and ]">
      Size
      <input type="range" className="slider w-20" min={0} max={100} value={brushStep} aria-label="Brush size" style={{ ['--fill' as string]: `${brushStep}%` }} onChange={(e) => setBrushStep(Number(e.target.value))} />
      <span className="w-12 font-mono text-xs text-ink">{Math.round(radius * 2)} m</span>
    </label>
  );
  const handButton = (
    <ToolButton label="Move the map (H, or hold Space)" active={hand} onClick={() => setHand((v) => !v)}>
      <Hand className="size-4" />
    </ToolButton>
  );
  const hint = (t: string) => (
    <span className="min-w-0 truncate text-sm text-muted" style={{ flexShrink: 1 }}>
      {t}
    </span>
  );

  // The selected landmark's own settings, beside the map in Landmarks mode.
  const linkedPicture = picked?.entry ? pictureOfKind(world.records[picked.entry]?.fields?.kind) : null;
  const landmarkSettings = picked && (
    <LandmarkPanel key={picked.id} world={world} city={city} landmark={picked} onClose={() => setSelected(null)} docked>
      <div className="space-y-2.5">
        <PictureSelect value={pic(picked)} disabled={!!linkedPicture} onChange={(v) => patchLandmark(picked.id, { kind: v })} />
        {linkedPicture && <p className="-mt-1 text-xs text-muted">Its picture follows its entry’s Kind.</p>}
        <MetersField label="Width" value={picked.size} min={LANDMARK_MIN} max={LANDMARK_MAX} onChange={(v) => patchLandmark(picked.id, { size: E.r1(v) }, `size ${picked.id}`)} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="danger" onClick={deleteLandmark}>
            <Trash2 className="size-4" />
            Delete
          </Button>
        </div>
      </div>
    </LandmarkPanel>
  );

  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="scrollbar-thin flex h-12 shrink-0 items-center gap-3 overflow-x-auto overflow-y-hidden border-b border-line bg-surface px-3 whitespace-nowrap [&>*]:shrink-0">
          <label className="flex items-center gap-1.5 text-sm text-muted">
            Mode
            <Select aria-label="Mode" value={mode} onChange={(e) => setMode(e.target.value as CityMode)} className="h-9 text-sm font-medium text-ink" wrapperClassName="w-40">
              {MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </label>
          {mode === 'view' ? (
            <span className="min-w-0 truncate text-sm text-muted" style={{ flexShrink: 1 }} data-testid="city-note">
              The city map of{' '}
              <Link to={`/world/${world.id}/entries/${city.settlement}`} className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
                {name}
              </Link>
              , laid out on {made} from its place on the world map.
            </span>
          ) : mode === 'buildings' ? (
            <>
              <Segmented<BuildingTool>
                value={bTool}
                onChange={choose(bTool, setBTool)}
                size="sm"
                options={[
                  { value: 'add', label: 'Add', title: 'Click to drop a house; drag to draw one' },
                  { value: 'select', label: 'Select', title: 'Click a building to select it; drag it to move it' },
                  { value: 'erase', label: 'Erase', title: 'Brush over buildings to erase them' },
                ]}
              />
              {handButton}
              {bTool === 'erase' && sizeControl}
              {hint(bTool === 'add' ? 'Click to drop a house, or drag to draw one.' : bTool === 'erase' ? 'Brush over buildings: each one touched goes.' : 'Click a building; drag to move it.')}
            </>
          ) : mode === 'landmarks' ? (
            <>
              <Segmented<LandmarkTool>
                value={lTool}
                onChange={choose(lTool, setLTool)}
                size="sm"
                options={[
                  { value: 'place', label: 'Place', title: 'Click to place the landmark chosen beside the map' },
                  { value: 'select', label: 'Select', title: 'Click a landmark to select it; drag it to move it' },
                  { value: 'erase', label: 'Erase', title: 'Brush over landmarks to erase them' },
                ]}
              />
              {handButton}
              {lTool === 'erase' && sizeControl}
              {hint(lTool === 'place' ? 'Click to place it.' : lTool === 'erase' ? 'Brush over landmarks: each one touched goes.' : 'Click a landmark; drag to move it.')}
            </>
          ) : mode === 'streets' ? (
            <>
              <Segmented<StreetTool>
                value={sTool}
                onChange={choose(sTool, setSTool)}
                size="sm"
                options={[
                  { value: 'draw', label: 'Draw', title: 'Click each point of a new street' },
                  { value: 'select', label: 'Select', title: 'Click a street to select it and reshape it' },
                  { value: 'erase', label: 'Erase', title: 'Brush over streets to erase them' },
                ]}
              />
              {handButton}
              {sTool === 'erase' && sizeControl}
              {hint(sTool === 'draw' ? 'Click its points; click the last again, double-click or Enter to finish.' : sTool === 'erase' ? 'Brush over streets: each one touched goes.' : 'Click a street; drag its points.')}
            </>
          ) : mode === 'walls' ? (
            <>
              <Segmented<WallTool>
                value={wTool}
                onChange={choose(wTool, setWTool)}
                size="sm"
                options={[
                  { value: 'draw', label: 'Draw', title: 'Click each point of a new wall' },
                  { value: 'select', label: 'Select', title: 'Click a wall to select it and reshape it' },
                  { value: 'gate', label: 'Gate', title: 'Click a wall to put a gate in it, or a gate to take it out' },
                  { value: 'tower', label: 'Tower', title: 'Click a wall to put a tower on it, or a tower to take it out' },
                  { value: 'erase', label: 'Erase', title: 'Brush over walls to erase them' },
                ]}
              />
              {handButton}
              {wTool === 'erase' && sizeControl}
              {hint(wTool === 'draw' ? 'Click its points; click the first again to close it round.' : wTool === 'gate' ? 'Click a wall for a gate; click a gate to take it out.' : wTool === 'tower' ? 'Click a wall for a tower; click a tower to take it out.' : wTool === 'erase' ? 'Brush over walls: each one touched goes.' : 'Click a wall; drag its points.')}
            </>
          ) : mode === 'districts' ? (
            <>
              {handButton}
              {sizeControl}
              {hint(city.districts.length ? 'Brush over blocks to give them to the district chosen.' : 'This map has no districts.')}
            </>
          ) : mode === 'text' ? (
            <>
              <Segmented<TextTool>
                value={tTool}
                onChange={choose(tTool, setTTool)}
                size="sm"
                options={[
                  { value: 'add', label: 'Add', title: 'Click to add text; drag along a line to add text that follows it' },
                  { value: 'select', label: 'Select', title: 'Click text to select it; drag it to move it' },
                  { value: 'erase', label: 'Erase', title: 'Brush over text to erase it' },
                ]}
              />
              {handButton}
              {tTool === 'erase' && sizeControl}
              {hint(tTool === 'add' ? 'Click to add text, or drag along a line.' : tTool === 'erase' ? 'Brush over text: each piece touched goes.' : 'Click text to select it; drag to move it.')}
            </>
          ) : (
            <>
              <Segmented<DecoTool>
                value={dTool}
                onChange={choose(dTool, setDTool)}
                size="sm"
                options={[
                  { value: 'place', label: 'Place', title: 'Click anywhere to place the decoration chosen beside the map' },
                  { value: 'select', label: 'Select', title: 'Click a decoration to select it; drag it to move it' },
                  { value: 'erase', label: 'Erase', title: 'Brush over decorations to erase them' },
                ]}
              />
              {handButton}
              {dTool === 'erase' && sizeControl}
              {hint(dTool === 'place' ? 'Click to place it.' : dTool === 'erase' ? 'Brush over decorations: each one touched goes.' : 'Click a decoration; drag to move it.')}
            </>
          )}
          <div className="flex-1" />
          <div className="flex items-center gap-0.5">
            <ToolButton label="Undo (Ctrl+Z)" disabled={!history.canUndo} onClick={() => history.undo()}>
              <Undo2 className="size-4" />
            </ToolButton>
            <ToolButton label="Redo (Ctrl+Shift+Z)" disabled={!history.canRedo} onClick={() => history.redo()}>
              <Redo2 className="size-4" />
            </ToolButton>
          </div>
        </div>
        <div className="relative min-h-0 flex-1 bg-raised">
          <CityCanvas
            handle={canvas}
            city={city}
            options={options}
            onHover={setHover}
            onPick={(p) => setSelected(landmarkAt(city.landmarks, p)?.id ?? null)}
            pointer={!!hovered}
            mode={mode === 'view' ? 'view' : hand ? 'hand' : 'edit'}
            onDown={onDown}
            onDrag={onDrag}
            onUp={onUp}
            onDouble={onDouble}
            onCancel={() => setGesture(null)}
            overlay={mode === 'view' ? undefined : overlay}
            cursor={cursor}
          />
          <MapList world={world} />
          {mode === 'view' && picked && <LandmarkPanel key={picked.id} world={world} city={city} landmark={picked} onClose={() => setSelected(null)} />}
          <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-xl border border-line bg-surface/95 p-1 shadow-card">
            {city.districts.length > 0 && mode !== 'districts' && (
              <Switch on={districtsShown} onClick={toggleDistricts} title="Districts: their colors and names" icon={<MapIcon className="size-4" />}>
                Districts
              </Switch>
            )}
            <Switch on={elevation} onClick={() => setElevation((v) => !v)} title="Elevation: contour lines" icon={<Layers className="size-4" />}>
              Elevation
            </Switch>
            <Segmented<'atlas' | 'painterly'>
              value={look}
              onChange={(v) => setLook(world.id, v)}
              size="sm"
              options={[
                { value: 'atlas', label: 'Atlas', title: 'Fantasy atlas, in ink' },
                { value: 'painterly', label: 'Painterly', title: 'Colorful painted map' },
              ]}
            />
            <button type="button" aria-label="Fit the map in the window" title="Fit the map in the window" onClick={() => canvas.current?.fit()} className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition hover:bg-surface hover:text-ink">
              <Maximize className="size-4" />
            </button>
          </div>
        </div>
        <div className="flex h-8 shrink-0 items-center gap-4 border-t border-line bg-surface px-3 text-xs text-muted" data-testid="city-readout">
          {hover ? (
            <span className="text-ink">
              {hovered && (
                <>
                  <span className="font-medium">{landmarkLabel(hovered, world)}</span>
                  <span className="mx-2 text-line">|</span>
                </>
              )}
              <span className="font-mono">
                {meters(hover.x)} E, {meters(hover.y)} S
              </span>
              <span className="mx-2 text-line">|</span>
              {water ?? 'Land'}
              {!water && (
                <>
                  <span className="mx-2 text-line">|</span>
                  <span className="font-mono">{Math.round(heightAt(city, hover.x, hover.y)).toLocaleString()} m</span>
                </>
              )}
            </span>
          ) : (
            <span>
              {km(city.width)} × {km(city.height)}
              <span className="mx-2 text-line">|</span>
              {city.population.toLocaleString()} people
              <span className="mx-2 text-line">|</span>
              {city.buildings.filter((b) => !b.gone).length.toLocaleString()} buildings
            </span>
          )}
        </div>
      </div>
      {mode === 'buildings' ? (
        <BuildingsPanel tool={bTool} selected={building} ruins={ruins} turn={turnBase?.deg ?? 0} onTurn={turnBuilding} onDelete={deleteBuilding} onDeselect={() => selectBuilding(null)} />
      ) : mode === 'landmarks' ? (
        <LandmarksPanel
          tool={lTool}
          picture={newPicture}
          onPicture={(p) => {
            setNewPicture(p);
            setNewSize(E.LANDMARK_SIZE[p]);
          }}
          size={newSize}
          onSize={(v) => setNewSize(E.r1(v))}
          selected={landmarkSettings}
        />
      ) : mode === 'streets' ? (
        <StreetsPanel tool={sTool} kind={sKind} onKind={setSKind} selected={street} onSelectedKind={setStreetKind} onDelete={deleteStreet} onDeselect={() => setSelStreet(null)} />
      ) : mode === 'walls' ? (
        <WallsPanel tool={wTool} selected={wall} onDelete={deleteWall} onDeselect={() => setSelWall(null)} />
      ) : mode === 'districts' ? (
        <DistrictsPanel
          districts={city.districts}
          current={district}
          onCurrent={setDistrict}
          onName={(id, n) => patchDistrict(id, { name: n }, `name ${id}`)}
          onColor={(id, c) => patchDistrict(id, { color: c }, `color ${id}`)}
          onAdd={addDistrict}
          onDelete={deleteDistrict}
        />
      ) : mode === 'text' ? (
        <TextPanel
          tool={tTool}
          kind={textKind}
          onKind={setTextKind}
          selected={textItem}
          onChange={patchText}
          onStraighten={() => {
            if (!textItem?.curve) return;
            // Straight, turned as the line ran from end to end.
            const c = textItem.curve;
            const [a, b] = [c[0], c[c.length - 1]];
            let angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
            if (angle > 90) angle -= 180;
            if (angle < -90) angle += 180;
            const next: MapText = { ...textItem, angle: (Math.round(angle) + 360) % 360 };
            delete next.curve;
            const cur = getCity(cityId);
            if (cur) commit({ texts: cur.texts.map((t) => (t.id === textItem.id ? next : t)) });
          }}
          onDelete={deleteText}
          onDeselect={() => setSelText(null)}
        />
      ) : mode === 'decorations' ? (
        <DecorationsPanel tool={dTool} settings={decoSettings} onSettings={setDecoSettings} selected={deco} kmPerUnit={0.001} onChange={patchDeco} onDelete={deleteDeco} onDeselect={() => setSelDeco(null)} meters />
      ) : null}
    </div>
  );
}

function Switch({ on, onClick, title, icon, children }: { on: boolean; onClick: () => void; title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={cx('flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition', on ? 'border-navy bg-navy text-on-accent' : 'border-line bg-raised text-muted hover:text-ink')}
    >
      {icon}
      {children}
    </button>
  );
}

function ToolButton({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cx('inline-flex size-8 items-center justify-center rounded-lg transition disabled:pointer-events-none disabled:opacity-35', active ? 'bg-navy text-on-accent shadow-card' : 'text-muted hover:bg-surface hover:text-ink')}
    >
      {children}
    </button>
  );
}
