import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Grid3x3, Hand, Maximize, Redo2, Undo2 } from 'lucide-react';
import { Segmented, Select, cx } from '../components/ui';
import { inside } from '../lib/city/geometry';
import { CityHistory } from '../lib/city/edit';
import * as E from '../lib/plan/edit';
import { PLAN_LABEL } from '../lib/plan/place';
import { PLAN_TEXT_SPACING, type PlanDrawOptions } from '../lib/plan/render';
import { lookFor, onLookChange, planGridShownFor, setLook, setPlanGridShown } from '../lib/session';
import { getPlan, setPlanLevels } from '../lib/store';
import { newId } from '../lib/ids';
import { TEXT_STYLES, measureContext, textAt, textFromDrag, textOutline } from '../lib/map/text';
import { decorationAt, decorationBox, defaultDecorationSize } from '../lib/map/decorations';
import type { BuildingPlan, Decoration, MapText, PlanDoor, PlanLevel, PlanRoom, PlanRubble, PlanStair, PlanWall, PlanWindow, TextKind, WorldDoc } from '../lib/world/types';
import { MapList } from '../map/MapList';
import { TextPanel } from '../map/TextPanel';
import { DecorationsPanel, type DecoSettings } from '../map/DecorationsPanel';
import type { DecoTool, TextTool } from '../map/MapCanvas';
import { PlanCanvas, type PlanCanvasHandle, type PlanPointer } from './PlanCanvas';
import {
  FurniturePanel,
  LevelsPanel,
  OpeningsPanel,
  RoomsPanel,
  RuinPanel,
  StairsPanel,
  WallsPanel,
  WaterPanel,
  type FurnitureTool,
  type NextStair,
  type OpeningTool,
  type RoomTool,
  type RuinTool,
  type StairTool,
  type WallTool,
  type WaterTool,
} from './PlanPanels';

// A building plan shown in the Map view (format 16), in place of the map: one level at a time,
// chosen over it, with the grid (Caleb: a switch, off at first, remembered per world) and the look.
// Edited by hand (part 3, Caleb), mode by mode as a city map is: its levels; walls; doors and
// windows; rooms (a click inside walls fills them); stairs (each with its other end on the level it
// leads to); furniture; water; ruin damage; text and decorations. Every change joins the plan's own
// undo history, kept while the app is open.

/** A footprint in meters: 30 × 16.5 m. */
export const planSize = (w: number, d: number) => `${Number(w.toFixed(1)).toLocaleString()} × ${Number(d.toFixed(1)).toLocaleString()} m`;

/** The level shown, chosen from the plan's levels, the highest first (as a building is read). */
export function LevelSelect({ plan, level, onLevel }: { plan: BuildingPlan; level: string; onLevel: (id: string) => void }) {
  return (
    <Select aria-label="Level" value={level} onChange={(e) => onLevel(e.target.value)} className="h-8 py-0 text-xs font-medium" wrapperClassName="w-40">
      {[...plan.levels].reverse().map((l) => (
        <option key={l.id} value={l.id}>
          {l.name || 'Untitled level'}
        </option>
      ))}
    </Select>
  );
}

type PlanMode = 'view' | 'levels' | 'walls' | 'openings' | 'rooms' | 'stairs' | 'furniture' | 'water' | 'ruin' | 'text' | 'decorations';
const MODES: { value: PlanMode; label: string }[] = [
  { value: 'view', label: 'View' },
  { value: 'levels', label: 'Levels' },
  { value: 'walls', label: 'Walls' },
  { value: 'openings', label: 'Doors and windows' },
  { value: 'rooms', label: 'Rooms' },
  { value: 'stairs', label: 'Stairs' },
  { value: 'furniture', label: 'Furniture' },
  { value: 'water', label: 'Water' },
  { value: 'ruin', label: 'Ruin damage' },
  { value: 'text', label: 'Text' },
  { value: 'decorations', label: 'Decorations' },
];

type P = E.P;
/** What a press on the plan is doing until it is let go. */
type Gesture =
  | { kind: 'move'; what: 'opening' | 'stair' | 'furniture' | 'text' | 'decoration'; id: string; a: P; b: P }
  | { kind: 'point'; id: string; i: number; at: P }
  | { kind: 'erase'; ids: Set<string>; last: P }
  | { kind: 'stair'; a: P; b: P }
  | { kind: 'text'; pts: P[] }
  | { kind: 'rubble'; heaps: PlanRubble[]; last: P };

const NAVY = '#002657';
const RED = '#fc3f3f';
const CREAM = '#fffaf0';

/** The plans' undo histories, by plan, kept while the app is open. */
const histories = new Map<string, CityHistory>();
const historyFor = (id: string) => {
  let h = histories.get(id);
  if (!h) histories.set(id, (h = new CityHistory()));
  return h;
};

/** Snapping reach, in screen pixels. */
const SNAP_PX = 9;

export function PlanView({ world, plan }: { world: WorldDoc; plan: BuildingPlan }) {
  const look = useSyncExternalStore(onLookChange, () => lookFor(world.id));
  const [grid, setGrid] = useState(() => planGridShownFor(world.id));
  const ground = Math.max(0, plan.levels.findIndex((l) => !l.below));
  const [levelId, setLevelId] = useState(() => plan.levels[ground]?.id ?? '');
  const level = plan.levels.find((l) => l.id === levelId) ?? plan.levels[ground] ?? plan.levels[0];
  const shown = level?.id ?? '';
  const [hover, setHover] = useState<PlanPointer | null>(null);
  const canvas = useRef<PlanCanvasHandle>(null);
  const options: PlanDrawOptions = useMemo(() => ({ look, grid }), [look, grid]);
  const entry = world.records[plan.landmark];
  const name = entry?.name || 'Untitled landmark';
  const made = new Date(plan.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const planId = plan.id;
  const W = plan.width;
  const H = plan.height;

  const [mode, setModeRaw] = useState<PlanMode>('view');
  const [hand, setHand] = useState(false);
  const [brushStep, setBrushStep] = useState(40);
  const radius = E.brushRadius(brushStep);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(t);
  }, [notice]);

  // ------------------------------------------------------------ undo

  const history = useMemo(() => historyFor(planId), [planId]);
  const subscribe = useCallback((fn: () => void) => history.subscribe(fn), [history]);
  useSyncExternalStore(subscribe, () => history.stamp);

  /** Puts the levels back as they were (an undo or redo), showing the level the step changed. */
  const apply = useCallback(
    (levels: PlanLevel[], show: string) => {
      setPlanLevels(planId, levels);
      if (levels.some((l) => l.id === show)) setLevelId(show);
    },
    [planId],
  );
  /** Changes the plan's levels as one undo step (steps with the same key a moment apart are one). */
  const commitLevels = useCallback(
    (levels: PlanLevel[], show: string, key?: string) => {
      const cur = getPlan(planId);
      if (!cur) return;
      const before = cur.levels;
      setPlanLevels(planId, levels);
      history.push({ undo: () => apply(before, show), redo: () => apply(levels, show), key });
    },
    [planId, history, apply],
  );
  /** The level shown, as it is now. */
  const now = (): PlanLevel | null => getPlan(planId)?.levels.find((l) => l.id === shown) ?? null;
  /** Changes the level shown as one undo step. */
  const commit = (patch: Partial<PlanLevel>, key?: string) => {
    const cur = getPlan(planId);
    if (!cur) return;
    commitLevels(
      cur.levels.map((l) => (l.id === shown ? { ...l, ...patch } : l)),
      shown,
      key,
    );
  };

  // ------------------------------------------------------------ tools and selections

  const [wTool, setWTool] = useState<WallTool>('draw');
  const [thickness, setThickness] = useState(0.5);
  const [selWall, setSelWall] = useState<string | null>(null);
  const [oTool, setOTool] = useState<OpeningTool>('place');
  const [openKind, setOpenKind] = useState<E.OpeningKind>('door');
  const [openWidth, setOpenWidth] = useState(1);
  const [selOpening, setSelOpening] = useState<string | null>(null);
  const [rTool, setRTool] = useState<RoomTool>('fill');
  const [roomName, setRoomName] = useState('Room');
  const [selRoom, setSelRoom] = useState<string | null>(null);
  const [sTool, setSTool] = useState<StairTool>('place');
  const [nextStair, setNextStair] = useState<NextStair>({ kind: 'straight', width: 1.2, length: 3, angle: 270, to: null });
  const [selStair, setSelStair] = useState<string | null>(null);
  const [fTool, setFTool] = useState<FurnitureTool>('place');
  const [furnKind, setFurnKind] = useState('table');
  const [furnSize, setFurnSize] = useState(E.furnitureSize('table'));
  const [facing, setFacing] = useState(0);
  const [selFurn, setSelFurn] = useState<string | null>(null);
  const [turnBase, setTurnBase] = useState<{ id: string; angle: number; deg: number } | null>(null);
  const [waTool, setWaTool] = useState<WaterTool>('draw');
  const [selWater, setSelWater] = useState<string | null>(null);
  const [ruTool, setRuTool] = useState<RuinTool>('rubble');
  const [ruinSize, setRuinSize] = useState(1.6);
  const [tTool, setTTool] = useState<TextTool>('add');
  const [textKind, setTextKind] = useState<TextKind>('city');
  const [selText, setSelText] = useState<string | null>(null);
  const [dTool, setDTool] = useState<DecoTool>('place');
  const [selDeco, setSelDeco] = useState<string | null>(null);
  const size10 = (m: number) => Math.round(m * 10) / 10 / 1000;
  const [decoSettings, setDecoSettings] = useState<DecoSettings>(() => ({
    kind: 'compass',
    sizeKm: {
      compass: size10(defaultDecorationSize('compass', PLAN_TEXT_SPACING, plan.width)),
      ship: size10(defaultDecorationSize('ship', PLAN_TEXT_SPACING, plan.width)),
      scale: size10(defaultDecorationSize('scale', PLAN_TEXT_SPACING, plan.width)),
    },
    variant: 0,
    mirror: false,
  }));
  const [line, setLine] = useState<P[] | null>(null);

  const gesture = useRef<Gesture | null>(null);
  const [tick, setTick] = useState(0);
  const setGesture = (g: Gesture | null) => {
    gesture.current = g;
    setTick((t) => t + 1);
  };

  const clearSelections = useCallback(() => {
    setSelWall(null);
    setSelOpening(null);
    setSelRoom(null);
    setSelStair(null);
    setSelFurn(null);
    setTurnBase(null);
    setSelWater(null);
    setSelText(null);
    setSelDeco(null);
  }, []);
  const setMode = (m: PlanMode) => {
    setModeRaw(m);
    setLine(null);
    gesture.current = null;
    setHand(false);
    clearSelections();
  };
  const showLevel = (id: string) => {
    setLevelId(id);
    setLine(null);
    gesture.current = null;
    clearSelections();
  };

  // Another plan shown: nothing picked or being drawn, and its ground floor shown.
  useEffect(() => {
    clearSelections();
    setLine(null);
    gesture.current = null;
  }, [planId, clearSelections]);

  // What is selected must still be there (an undo, or a change elsewhere, may take it away).
  const wall = selWall ? (level?.walls.find((w) => w.id === selWall) ?? null) : null;
  const opening: { o: PlanDoor | PlanWindow; window: boolean } | null = (() => {
    if (!selOpening || !level) return null;
    const d = level.doors.find((x) => x.id === selOpening);
    if (d) return { o: d, window: false };
    const w = level.windows.find((x) => x.id === selOpening);
    return w ? { o: w, window: true } : null;
  })();
  const room = selRoom ? (level?.rooms.find((r) => r.id === selRoom) ?? null) : null;
  const stair = selStair ? (level?.stairs.find((s) => s.id === selStair) ?? null) : null;
  const furn = selFurn ? (level?.furniture.find((f) => f.id === selFurn) ?? null) : null;
  const water = selWater ? (level?.water.find((w) => w.id === selWater) ?? null) : null;
  const textItem = selText ? (level?.texts.find((t) => t.id === selText) ?? null) : null;
  const deco = selDeco ? (level?.decorations.find((d) => d.id === selDeco) ?? null) : null;
  useEffect(() => {
    if (selWall && !wall) setSelWall(null);
    if (selOpening && !opening) setSelOpening(null);
    if (selRoom && !room) setSelRoom(null);
    if (selStair && !stair) setSelStair(null);
    if (selFurn && !furn) setSelFurn(null);
    if (selWater && !water) setSelWater(null);
    if (selText && !textItem) setSelText(null);
    if (selDeco && !deco) setSelDeco(null);
  }, [selWall, wall, selOpening, opening, selRoom, room, selStair, stair, selFurn, furn, selWater, water, selText, textItem, selDeco, deco]);

  const toggleGrid = () => {
    setGrid((v) => {
      setPlanGridShown(world.id, !v);
      return !v;
    });
  };

  const clampPt = (x: number, y: number): P => [Math.max(0, Math.min(W, x)), Math.max(0, Math.min(H, y))];

  // ------------------------------------------------------------ levels

  const addLevel = (top: boolean) => {
    const cur = getPlan(planId);
    if (!cur?.levels.length) return;
    const next = top ? cur.levels[cur.levels.length - 1] : cur.levels[0];
    const l = E.newLevel(E.levelName(cur, top), !top, E.outerWalls(next));
    commitLevels(top ? [...cur.levels, l] : [l, ...cur.levels], l.id);
    showLevel(l.id);
  };
  const deleteLevel = (id: string) => {
    const cur = getPlan(planId);
    if (!cur || cur.levels.length < 2) return;
    const i = cur.levels.findIndex((l) => l.id === id);
    const levels = E.withoutLevel(cur.levels, id);
    // The undo shows the level deleted again; after it, the one above it (or below).
    const show = (cur.levels[i + 1] ?? cur.levels[i - 1]).id;
    const before = cur.levels;
    setPlanLevels(planId, levels);
    history.push({ undo: () => apply(before, id), redo: () => apply(levels, show) });
    showLevel(show);
  };
  const renameLevel = (id: string, n: string) => {
    const cur = getPlan(planId);
    if (cur)
      commitLevels(
        cur.levels.map((l) => (l.id === id ? { ...l, name: n } : l)),
        id,
        `level name ${id}`,
      );
  };

  // ------------------------------------------------------------ walls, rooms and water drawn point by point

  const snapTol = (px: number) => SNAP_PX * px;
  /** Where the next point of a line being drawn goes (Shift: 45° steps from the last). */
  const nextPoint = (p: PlanPointer): P => {
    const L = now();
    if (p.shift && line?.length) return E.rp(clampPt(...E.constrain(line[line.length - 1], [p.x, p.y])));
    const q = L ? E.snapPoint(L, p.x, p.y, snapTol(p.px)) : E.rp([p.x, p.y]);
    return E.rp(clampPt(q[0], q[1]));
  };
  const finishLine = (closed: boolean) => {
    const pts = line ?? [];
    setLine(null);
    const L = now();
    if (!L) return;
    if (mode === 'walls') {
      if (pts.length < (closed ? 3 : 2)) return;
      const w: PlanWall = { id: newId(), points: E.wallPoints(pts, closed), closed, thickness: E.r2(thickness) };
      commit({ walls: [...L.walls, w] });
      setSelWall(null);
    } else if (mode === 'rooms') {
      if (pts.length < 3) return;
      const r: PlanRoom = { id: newId(), name: roomName.trim(), points: pts.map(E.rp), open: false, fallen: [] };
      commit({ rooms: [...L.rooms, r] });
      setSelRoom(r.id);
    } else if (mode === 'water') {
      if (pts.length < 3) return;
      const w = { id: newId(), points: pts.map(E.rp) };
      commit({ water: [...L.water, w] });
      setSelWater(w.id);
    }
  };
  /** Walls changed: the doors and windows in walls taken away go, those in walls reshaped follow. */
  const setWalls = (walls: PlanWall[], key?: string) => {
    const L = now();
    if (!L) return;
    commit({ walls, ...E.openingsAfter(L, walls) }, key);
  };
  /** The selected line (wall, room or water): its points, and whether it closes on itself. */
  const lineSel = (L: PlanLevel): { id: string; points: P[]; closed: boolean } | null => {
    if (mode === 'walls') {
      const w = L.walls.find((q) => q.id === selWall);
      return w ? { id: w.id, points: w.points, closed: w.closed } : null;
    }
    if (mode === 'rooms') {
      const r = L.rooms.find((q) => q.id === selRoom);
      return r ? { id: r.id, points: r.points, closed: true } : null;
    }
    if (mode === 'water') {
      const w = L.water.find((q) => q.id === selWater);
      return w ? { id: w.id, points: w.points, closed: true } : null;
    }
    return null;
  };
  const reshape = (id: string, points: P[]) => {
    const L = now();
    if (!L) return;
    if (mode === 'walls') setWalls(L.walls.map((w) => (w.id === id ? { ...w, points } : w)));
    else if (mode === 'rooms') commit({ rooms: L.rooms.map((r) => (r.id === id ? { ...r, points } : r)) });
    else if (mode === 'water') commit({ water: L.water.map((w) => (w.id === id ? { ...w, points } : w)) });
  };
  const deleteWall = () => {
    const L = now();
    if (L && selWall) setWalls(L.walls.filter((w) => w.id !== selWall));
    setSelWall(null);
  };

  // ------------------------------------------------------------ doors and windows

  const patchOpening = (patch: Partial<Omit<PlanDoor, 'kind'>> & { kind?: E.OpeningKind }, key?: string) => {
    const L = now();
    if (!L || !selOpening) return;
    if (L.doors.some((d) => d.id === selOpening)) commit({ doors: L.doors.map((d) => (d.id === selOpening ? ({ ...d, ...patch } as PlanDoor) : d)) }, key);
    else commit({ windows: L.windows.map((d) => (d.id === selOpening ? ({ ...d, ...patch } as PlanWindow) : d)) }, key);
  };
  const deleteOpening = () => {
    const L = now();
    if (!L || !selOpening) return;
    commit({ doors: L.doors.filter((d) => d.id !== selOpening), windows: L.windows.filter((d) => d.id !== selOpening) });
    setSelOpening(null);
  };
  const openingReach = (px: number) => Math.max(0.6, 12 * px);

  // ------------------------------------------------------------ rooms

  const fillAt = (x: number, y: number) => {
    const L = now();
    if (!L) return;
    const r = E.fillRoom(L, W, H, x, y);
    if ('error' in r) {
      setNotice(r.error === 'wall' ? 'That is in a wall: click inside the walls.' : r.error === 'open' ? 'The walls do not close round that spot: draw the room point by point, or close the walls.' : 'That space is too small for a room.');
      return;
    }
    const inRoom = E.roomAt(L.rooms, x, y);
    if (inRoom) {
      commit({ rooms: L.rooms.map((q) => (q.id === inRoom.id ? { ...q, points: r.points } : q)) });
      setSelRoom(inRoom.id);
    } else {
      const nr: PlanRoom = { id: newId(), name: roomName.trim(), points: r.points, open: false, fallen: [] };
      commit({ rooms: [...L.rooms, nr] });
      setSelRoom(nr.id);
    }
  };
  const patchRoom = (patch: Partial<PlanRoom>, key?: string) => {
    const L = now();
    if (L && selRoom) commit({ rooms: L.rooms.map((r) => (r.id === selRoom ? { ...r, ...patch } : r)) }, key);
  };
  const deleteRoom = () => {
    const L = now();
    if (L && selRoom) commit({ rooms: L.rooms.filter((r) => r.id !== selRoom) });
    setSelRoom(null);
  };

  // ------------------------------------------------------------ stairs

  const levelsNow = () => getPlan(planId)?.levels ?? [];
  /** The level a new stair leads to: the one chosen, or the one above (below on the top level). */
  const stairTo = (): string | null => {
    const levels = levelsNow();
    if (nextStair.to && nextStair.to !== shown && levels.some((l) => l.id === nextStair.to)) return nextStair.to;
    const i = levels.findIndex((l) => l.id === shown);
    return levels[i + 1]?.id ?? levels[i - 1]?.id ?? null;
  };
  const placeStair = (s: Omit<PlanStair, 'id' | 'to'>) => {
    const to = stairTo();
    const levels = levelsNow();
    if (!to) return setNotice('Stairs lead from one level to another: add a level first (Levels mode).');
    const next = E.addFlight(levels, shown, to, s);
    commitLevels(next, shown);
    const mine = next.find((l) => l.id === shown)?.stairs;
    setSelStair(mine?.[mine.length - 1]?.id ?? null);
    setTurnBase(null);
  };
  /** The selected stair with what goes with it changed (its other ends, a spiral's flights through other levels). */
  const changeStairs = (change: (s: PlanStair) => PlanStair, key?: string) => {
    const L = now();
    const s = L?.stairs.find((q) => q.id === selStair);
    if (!L || !s) return;
    const levels = levelsNow();
    commitLevels(E.withStairs(levels, E.chainOf(levels, shown, s), change), shown, key);
  };
  const turnStair = (deg: number) => {
    const s = stair;
    if (!s) return;
    const base = turnBase && turnBase.id === s.id ? turnBase : { id: s.id, angle: s.angle, deg: 0 };
    changeStairs((q) => ({ ...q, angle: E.r2((((base.angle + deg) % 360) + 360) % 360) }), `turn ${s.id}`);
    setTurnBase({ ...base, deg });
  };
  const deleteStair = () => {
    const L = now();
    const s = L?.stairs.find((q) => q.id === selStair);
    if (!L || !s) return;
    const levels = levelsNow();
    commitLevels(E.withStairs(levels, E.flightsOf(levels, shown, s), () => null), shown);
    setSelStair(null);
  };
  /** The selected stair (one flight) led to another level: its other end moved there. */
  const leadTo = (to: string) => {
    const L = now();
    const s = L?.stairs.find((q) => q.id === selStair);
    if (!L || !s || s.to === to) return;
    let levels = levelsNow();
    const partner = E.partnerOf(levels, shown, s);
    if (partner) levels = E.withStairs(levels, new Map([[partner.level, new Set([partner.stair.id])]]), () => null);
    levels = levels.map((l) => (l.id === shown ? { ...l, stairs: l.stairs.map((q) => (q.id === s.id ? { ...q, to } : q)) } : l.id === to ? { ...l, stairs: [...l.stairs, { ...s, id: newId(), to: shown }] } : l));
    commitLevels(levels, shown);
  };
  const flightWords = (s: PlanStair | null): string[] => {
    if (!s || !level) return [];
    const levels = plan.levels;
    const i = levels.findIndex((l) => l.id === shown);
    return E.groupOf(level, s).flatMap((q) => {
      const j = levels.findIndex((l) => l.id === q.to);
      return j < 0 ? [] : [`${levels[j].name || 'an untitled level'} (${j > i ? 'up' : 'down'})`];
    });
  };

  // ------------------------------------------------------------ furniture

  const patchFurn = (patch: Partial<PlanLevel['furniture'][number]>, key?: string) => {
    const L = now();
    if (L && selFurn) commit({ furniture: L.furniture.map((f) => (f.id === selFurn ? { ...f, ...patch } : f)) }, key);
  };
  const turnFurn = (deg: number) => {
    if (!furn) return;
    const base = turnBase && turnBase.id === furn.id ? turnBase : { id: furn.id, angle: furn.angle, deg: 0 };
    patchFurn({ angle: E.r2((((base.angle + deg) % 360) + 360) % 360) }, `turn ${furn.id}`);
    setTurnBase({ ...base, deg });
  };
  const deleteFurn = () => {
    const L = now();
    if (L && selFurn) commit({ furniture: L.furniture.filter((f) => f.id !== selFurn) });
    setSelFurn(null);
  };

  // ------------------------------------------------------------ water

  const deleteWater = () => {
    const L = now();
    if (L && selWater) commit({ water: L.water.filter((w) => w.id !== selWater) });
    setSelWater(null);
  };

  // ------------------------------------------------------------ text and decorations

  const addText = (x: number, y: number, curve?: [number, number][]) => {
    const L = now();
    if (!L) return;
    const t: MapText = { id: newId(), kind: textKind, text: TEXT_STYLES[textKind].label, x: E.r2(x), y: E.r2(y) };
    if (curve) t.curve = curve.map(([a, b]) => [E.r2(a), E.r2(b)]);
    commit({ texts: [...L.texts, t] });
    setSelText(t.id);
  };
  const patchText = (patch: Partial<MapText>, key?: string) => {
    const L = now();
    if (L && selText) commit({ texts: L.texts.map((t) => (t.id === selText ? { ...t, ...patch } : t)) }, key);
  };
  const deleteText = () => {
    const L = now();
    if (L && selText) commit({ texts: L.texts.filter((t) => t.id !== selText) });
    setSelText(null);
  };
  const placeDeco = (x: number, y: number) => {
    const L = now();
    if (!L) return;
    const k = decoSettings.kind;
    const d: Decoration = { id: newId(), kind: k, x: E.r2(x), y: E.r2(y), size: Math.max(0.1, decoSettings.sizeKm[k] * 1000) };
    if (k === 'ship') {
      d.variant = decoSettings.variant;
      if (decoSettings.mirror) d.mirror = true;
    }
    commit({ decorations: [...L.decorations, d] });
    setSelDeco(d.id);
  };
  const patchDeco = (patch: Partial<Decoration>, key?: string) => {
    const L = now();
    if (!L || !selDeco) return;
    commit(
      {
        decorations: L.decorations.map((d) => {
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
    const L = now();
    if (L && selDeco) commit({ decorations: L.decorations.filter((d) => d.id !== selDeco) });
    setSelDeco(null);
  };

  // ------------------------------------------------------------ erasing

  const erasing =
    (mode === 'walls' && wTool === 'erase') ||
    (mode === 'openings' && oTool === 'erase') ||
    (mode === 'rooms' && rTool === 'erase') ||
    (mode === 'stairs' && sTool === 'erase') ||
    (mode === 'furniture' && fTool === 'erase') ||
    (mode === 'water' && waTool === 'erase') ||
    (mode === 'ruin' && ruTool === 'erase') ||
    (mode === 'text' && tTool === 'erase') ||
    (mode === 'decorations' && dTool === 'erase');

  /** What an erase brush at (x, y) reaches (rubble by its place in the list, holes by their room and place). */
  const touchedAt = (L: PlanLevel, x: number, y: number, r: number): string[] => {
    switch (mode) {
      case 'walls':
        return E.wallsTouched(L.walls, x, y, r);
      case 'openings':
        return E.openingsTouched(L, x, y, r);
      case 'rooms':
        return E.roomsTouched(L.rooms, x, y, r);
      case 'stairs':
        return E.stairsTouched(L.stairs, x, y, r);
      case 'furniture':
        return E.furnitureTouched(L.furniture, x, y, r);
      case 'water':
        return E.waterTouched(L.water, x, y, r);
      case 'ruin':
        return [...E.rubbleTouched(L.rubble, x, y, r).map((i) => `r ${i}`), ...E.holesTouched(L.rooms, x, y, r).map((h) => `h ${h.i} ${h.room}`)];
      case 'text':
        return L.texts
          .filter((t) => {
            const o = textOutline(measureContext(), t, PLAN_TEXT_SPACING);
            return Math.hypot(t.x - x, t.y - y) <= r || inside(o, x, y) || E.nearestOn(E.ringLine(o), x, y).d <= r;
          })
          .map((t) => t.id);
      case 'decorations':
        return L.decorations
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
    const L = now();
    if (!L || !ids.size) return;
    switch (mode) {
      case 'walls':
        return setWalls(L.walls.filter((w) => !ids.has(w.id)));
      case 'openings':
        return commit({ doors: L.doors.filter((d) => !ids.has(d.id)), windows: L.windows.filter((d) => !ids.has(d.id)) });
      case 'rooms':
        return commit({ rooms: L.rooms.filter((r) => !ids.has(r.id)) });
      case 'stairs': {
        const levels = levelsNow();
        const which = new Map<string, Set<string>>();
        for (const s of L.stairs)
          if (ids.has(s.id))
            for (const [lid, set] of E.flightsOf(levels, shown, s)) {
              const into = which.get(lid) ?? new Set<string>();
              set.forEach((v) => into.add(v));
              which.set(lid, into);
            }
        return commitLevels(E.withStairs(levels, which, () => null), shown);
      }
      case 'furniture':
        return commit({ furniture: L.furniture.filter((f) => !ids.has(f.id)) });
      case 'water':
        return commit({ water: L.water.filter((w) => !ids.has(w.id)) });
      case 'ruin':
        return commit({
          rubble: L.rubble.filter((_, i) => !ids.has(`r ${i}`)),
          rooms: L.rooms.map((r) => (r.fallen.some((_, i) => ids.has(`h ${i} ${r.id}`)) ? { ...r, fallen: r.fallen.filter((_, i) => !ids.has(`h ${i} ${r.id}`)) } : r)),
        });
      case 'text':
        return commit({ texts: L.texts.filter((t) => !ids.has(t.id)) });
      case 'decorations':
        return commit({ decorations: L.decorations.filter((d) => !ids.has(d.id)) });
    }
  };
  /** Each point a brush passes between two places, a fraction of its size apart. */
  const along = (a: P, b: P, fn: (x: number, y: number) => void) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(0.05, radius * 0.5)));
    for (let k = 1; k <= n; k++) fn(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
  };

  // ------------------------------------------------------------ the pointer

  const onDown = (p: PlanPointer): boolean => {
    const L = now();
    if (!L) return false;
    const pt: P = [p.x, p.y];
    const onSheet = p.x >= 0 && p.y >= 0 && p.x <= W && p.y <= H;
    if (erasing) {
      setGesture({ kind: 'erase', ids: new Set(touchedAt(L, p.x, p.y, radius)), last: pt });
      return true;
    }
    const tol = snapTol(p.px);
    switch (mode) {
      case 'walls':
      case 'rooms':
      case 'water': {
        const tool = mode === 'walls' ? wTool : mode === 'rooms' ? rTool : waTool;
        if (tool === 'draw') {
          // A point clicked past the sheet's edge goes onto it (water runs on past it there).
          if (line && line.length >= 3 && Math.hypot(p.x - line[0][0], p.y - line[0][1]) < tol) {
            finishLine(true);
            return false;
          }
          if (line && Math.hypot(p.x - line[line.length - 1][0], p.y - line[line.length - 1][1]) < tol * 0.7) {
            finishLine(mode !== 'walls');
            return false;
          }
          setLine([...(line ?? []), nextPoint(p)]);
          return false;
        }
        if (tool === 'fill') {
          if (onSheet) fillAt(p.x, p.y);
          return false;
        }
        // Select: a point of the selected line dragged, or taken out (Alt); else what is clicked selected.
        const sel = lineSel(L);
        if (sel) {
          const hs = E.handlesOf(sel.points, sel.closed);
          const i = hs.findIndex((h) => Math.hypot(h[0] - p.x, h[1] - p.y) < 7 * p.px);
          if (i >= 0) {
            if (p.alt) {
              const pts = E.withoutPoint(sel.points, sel.closed, i);
              if (pts) reshape(sel.id, pts);
              return false;
            }
            setGesture({ kind: 'point', id: sel.id, i, at: hs[i] });
            return true;
          }
        }
        if (mode === 'walls') setSelWall(E.wallAt(L.walls, p.x, p.y, 5 * p.px));
        else if (mode === 'rooms') setSelRoom(E.roomAt(L.rooms, p.x, p.y)?.id ?? null);
        else setSelWater(E.waterAt(L.water, p.x, p.y));
        return false;
      }
      case 'openings': {
        if (oTool === 'place') {
          const at = E.onWall(L.walls, p.x, p.y, openingReach(p.px));
          if (!at) {
            setNotice('Click on or beside a wall: doors and windows go into walls.');
            return false;
          }
          const o = { id: newId(), x: at.at[0], y: at.at[1], angle: at.angle, width: E.r2(openWidth) };
          if (E.isWindowKind(openKind)) commit({ windows: [...L.windows, { ...o, kind: openKind }] });
          else commit({ doors: [...L.doors, { ...o, kind: openKind }] });
          setSelOpening(o.id);
          return false;
        }
        const hit = E.openingAt(L, p.x, p.y, 4 * p.px);
        setSelOpening(hit?.id ?? null);
        if (!hit) return false;
        setGesture({ kind: 'move', what: 'opening', id: hit.id, a: pt, b: pt });
        return true;
      }
      case 'stairs': {
        if (sTool === 'place') {
          if (!onSheet) return false;
          setGesture({ kind: 'stair', a: pt, b: pt });
          return true;
        }
        const s = E.stairAt(L.stairs, p.x, p.y, 4 * p.px);
        setSelStair(s?.id ?? null);
        setTurnBase(s ? { id: s.id, angle: s.angle, deg: 0 } : null);
        if (!s) return false;
        setGesture({ kind: 'move', what: 'stair', id: s.id, a: pt, b: pt });
        return true;
      }
      case 'furniture': {
        if (fTool === 'place') {
          if (!onSheet) return false;
          const f = { id: newId(), kind: furnKind, x: E.r2(p.x), y: E.r2(p.y), angle: facing, size: E.r2(furnSize) };
          commit({ furniture: [...L.furniture, f] });
          setSelFurn(f.id);
          setTurnBase({ id: f.id, angle: f.angle, deg: 0 });
          return false;
        }
        const id = E.furnitureAt(L.furniture, p.x, p.y, 3 * p.px);
        setSelFurn(id);
        const f = L.furniture.find((q) => q.id === id);
        setTurnBase(f ? { id: f.id, angle: f.angle, deg: 0 } : null);
        if (!id) return false;
        setGesture({ kind: 'move', what: 'furniture', id, a: pt, b: pt });
        return true;
      }
      case 'ruin': {
        if (!onSheet) return false;
        if (ruTool === 'rubble') {
          setGesture({ kind: 'rubble', heaps: [E.heap(p.x, p.y, ruinSize / 2)], last: pt });
          return true;
        }
        const h = E.holeAt(L, p.x, p.y, ruinSize / 2);
        if (!h) {
          setNotice('Click in a room (not one open to the sky), where the hole fits inside it.');
          return false;
        }
        commit({ rooms: L.rooms.map((r) => (r.id === h.room ? { ...r, fallen: [...r.fallen, h.points] } : r)) });
        return false;
      }
      case 'text': {
        if (tTool === 'add') {
          if (!onSheet) return false;
          setGesture({ kind: 'text', pts: [pt] });
          return true;
        }
        const id = textAt(measureContext(), L.texts, p.x, p.y, PLAN_TEXT_SPACING);
        setSelText(id);
        if (!id) return false;
        setGesture({ kind: 'move', what: 'text', id, a: pt, b: pt });
        return true;
      }
      case 'decorations': {
        if (dTool === 'place') {
          if (onSheet) placeDeco(p.x, p.y);
          return false;
        }
        const id = decorationAt(L.decorations, p.x, p.y);
        setSelDeco(id);
        if (!id) return false;
        setGesture({ kind: 'move', what: 'decoration', id, a: pt, b: pt });
        return true;
      }
      default:
        return false;
    }
  };

  const onDrag = (p: PlanPointer) => {
    const g = gesture.current;
    if (!g) return;
    const pt: P = [p.x, p.y];
    if (g.kind === 'move' || g.kind === 'stair') setGesture({ ...g, b: pt });
    else if (g.kind === 'point') setGesture({ ...g, at: mode === 'water' ? clampPt(p.x, p.y) : pt });
    else if (g.kind === 'text') {
      const last = g.pts[g.pts.length - 1];
      if (Math.hypot(p.x - last[0], p.y - last[1]) > 4 * p.px) setGesture({ ...g, pts: [...g.pts, clampPt(p.x, p.y)] });
    } else if (g.kind === 'erase') {
      const L = now();
      if (!L) return;
      along(g.last, pt, (x, y) => touchedAt(L, x, y, radius).forEach((id) => g.ids.add(id)));
      setGesture({ ...g, last: pt });
    } else if (g.kind === 'rubble') {
      // Heaps laid along the way, a little closer than their size.
      const step = ruinSize * 0.6;
      let last = g.last;
      const heaps = g.heaps.slice();
      while (Math.hypot(p.x - last[0], p.y - last[1]) >= step) {
        const d = Math.hypot(p.x - last[0], p.y - last[1]);
        last = [last[0] + ((p.x - last[0]) * step) / d, last[1] + ((p.y - last[1]) * step) / d];
        heaps.push(E.heap(last[0], last[1], (ruinSize / 2) * (0.8 + ((heaps.length * 37) % 10) / 25)));
      }
      setGesture({ ...g, heaps, last });
    }
  };

  const onUp = (p: PlanPointer) => {
    const g = gesture.current;
    setGesture(null);
    const L = now();
    if (!g || !L) return;
    const moved = g.kind === 'move' || g.kind === 'stair' ? Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) > 3 * p.px : false;
    if (g.kind === 'move') {
      if (!moved) return;
      const dx = g.b[0] - g.a[0];
      const dy = g.b[1] - g.a[1];
      if (g.what === 'opening') {
        // Along the walls: to the nearest point of a wall near where it was let go.
        const o = [...L.doors, ...L.windows].find((q) => q.id === g.id);
        const at = o && E.onWall(L.walls, o.x + dx, o.y + dy, openingReach(p.px));
        if (at) patchOpening({ x: at.at[0], y: at.at[1], angle: at.angle });
      } else if (g.what === 'stair') {
        changeStairs((s) => ({ ...s, x: E.r2(s.x + dx), y: E.r2(s.y + dy) }));
      } else if (g.what === 'furniture') {
        commit({ furniture: L.furniture.map((f) => (f.id === g.id ? { ...f, x: E.r2(f.x + dx), y: E.r2(f.y + dy) } : f)) });
      } else if (g.what === 'text') commit({ texts: L.texts.map((t) => (t.id === g.id ? { ...t, x: E.r2(t.x + dx), y: E.r2(t.y + dy) } : t)) });
      else commit({ decorations: L.decorations.map((d) => (d.id === g.id ? { ...d, x: E.r2(d.x + dx), y: E.r2(d.y + dy) } : d)) });
    } else if (g.kind === 'stair') {
      const a = g.a;
      if (moved && nextStair.kind === 'straight') {
        const b = p.shift ? E.constrain(a, g.b) : g.b;
        const len = Math.max(0.6, Math.hypot(b[0] - a[0], b[1] - a[1]));
        placeStair({ kind: 'straight', x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, angle: E.degOf(b[0] - a[0], b[1] - a[1]), width: nextStair.width, length: len });
      } else if (nextStair.kind === 'spiral') {
        // Clicked in a spiral already there: this one goes through it.
        const there = L.stairs.find((s) => s.kind === 'spiral' && Math.hypot(s.x - a[0], s.y - a[1]) <= s.width / 2);
        const c = there ? [there.x, there.y] : a;
        const wd = there ? there.width : nextStair.width;
        placeStair({ kind: 'spiral', x: c[0], y: c[1], angle: there?.angle ?? 270, width: wd, length: wd });
      } else placeStair({ kind: 'straight', x: a[0], y: a[1], angle: nextStair.angle, width: nextStair.width, length: nextStair.length });
    } else if (g.kind === 'point') {
      const sel = lineSel(L);
      if (!sel || sel.id !== g.id) return;
      const old = E.handlesOf(sel.points, sel.closed)[g.i];
      if (old && Math.hypot(old[0] - g.at[0], old[1] - g.at[1]) < 2 * p.px) return;
      const q = E.snapPoint(L, g.at[0], g.at[1], snapTol(p.px), sel.id);
      reshape(sel.id, E.withPoint(sel.points, sel.closed, g.i, mode === 'water' ? clampPt(q[0], q[1]) : q));
    } else if (g.kind === 'text') {
      const t = textFromDrag(g.pts, Math.max(PLAN_TEXT_SPACING * 1.5, 30 * p.px));
      addText(t.x, t.y, t.curve);
    } else if (g.kind === 'erase') eraseTouched(g.ids);
    else if (g.kind === 'rubble') commit({ rubble: [...L.rubble, ...g.heaps] });
  };

  const onDouble = (p: PlanPointer) => {
    const L = now();
    if (!L) return;
    if (line) {
      if (mode === 'walls') finishLine(false);
      else finishLine(true);
      return;
    }
    // A double-click on the selected wall, room or water puts a point in there.
    const select = (mode === 'walls' && wTool === 'select') || (mode === 'rooms' && rTool === 'select') || (mode === 'water' && waTool === 'select');
    if (!select) return;
    const sel = lineSel(L);
    if (!sel) return;
    const n = E.nearestOn(E.lineOf(sel), p.x, p.y);
    const half = mode === 'walls' ? (L.walls.find((w) => w.id === sel.id)?.thickness ?? 0) / 2 : 0;
    if (n.d > 8 * p.px + half) return;
    if (E.handlesOf(sel.points, sel.closed).some((h) => Math.hypot(h[0] - p.x, h[1] - p.y) < 7 * p.px)) return;
    reshape(sel.id, E.withPointAt(sel.points, sel.closed, p.x, p.y));
  };

  // ------------------------------------------------------------ keys

  // Ctrl+Z undo, Ctrl+Shift+Z or Ctrl+Y redo; Esc stops what is being drawn or lets go of what is
  // selected; Enter finishes a line, Backspace takes its last point off; Delete removes what is
  // selected; H moves the plan; [ and ] size the brush.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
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
      if (mode === 'view' || mode === 'levels') return;
      if (line && e.key === 'Enter') {
        e.preventDefault();
        finishLine(mode !== 'walls');
      } else if (line && e.key === 'Backspace') {
        e.preventDefault();
        setLine(line.length > 1 ? line.slice(0, -1) : null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (mode === 'walls') deleteWall();
        else if (mode === 'openings') deleteOpening();
        else if (mode === 'rooms') deleteRoom();
        else if (mode === 'stairs') deleteStair();
        else if (mode === 'furniture') deleteFurn();
        else if (mode === 'water') deleteWater();
        else if (mode === 'text') deleteText();
        else if (mode === 'decorations') deleteDeco();
      } else if (k === 'h') setHand((v) => !v);
      else if (e.key === '[') setBrushStep((s) => Math.max(0, s - 6));
      else if (e.key === ']') setBrushStep((s) => Math.min(100, s + 6));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ------------------------------------------------------------ what is drawn over the plan

  const overlay = useCallback(
    (ctx: CanvasRenderingContext2D, px: number) => {
      const g = gesture.current;
      const L = level;
      if (!L) return;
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
      const band = (pts: readonly (readonly [number, number])[], width: number, color: string, alpha: number, close = false) => {
        polygon(pts, close);
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(width, 3 * px);
        ctx.stroke();
        ctx.globalAlpha = 1;
      };
      const circle = (x: number, y: number, r: number) => {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
      };
      const textBox = (t: MapText) => textOutline(measureContext(), t, PLAN_TEXT_SPACING);
      const shift = (what: string) => (g?.kind === 'move' && g.what === what ? [g.b[0] - g.a[0], g.b[1] - g.a[1]] : [0, 0]);
      const live = !hand && hover;

      // What an erase brush would take: under the cursor, and what the stroke has touched.
      if (erasing) {
        const ids = new Set(g?.kind === 'erase' ? g.ids : []);
        if (live) touchedAt(L, hover.x, hover.y, radius).forEach((id) => ids.add(id));
        for (const id of ids) {
          if (mode === 'walls') {
            const w = L.walls.find((q) => q.id === id);
            if (w) band(E.lineOf(w), w.thickness + 0.3, RED, 0.45, w.closed);
          } else if (mode === 'openings') {
            const o = [...L.doors, ...L.windows].find((q) => q.id === id);
            if (!o) continue;
            polygon(E.openingBox(o, E.thicknessAt(L.walls, o.x, o.y) + 0.2));
            outline(RED, 1.6);
          } else if (mode === 'rooms') {
            const r = L.rooms.find((q) => q.id === id);
            if (!r) continue;
            polygon(r.points);
            outline(RED, 1.6);
          } else if (mode === 'stairs') {
            const s = L.stairs.find((q) => q.id === id);
            if (!s) continue;
            polygon(E.stairOutline(s));
            outline(RED, 1.6);
          } else if (mode === 'furniture') {
            const f = L.furniture.find((q) => q.id === id);
            if (!f) continue;
            polygon(E.furnitureBox(f));
            outline(RED, 1.6);
          } else if (mode === 'water') {
            const w = L.water.find((q) => q.id === id);
            if (!w) continue;
            polygon(w.points);
            outline(RED, 1.6);
          } else if (mode === 'ruin') {
            const [k, a, rid] = id.split(' ');
            if (k === 'r') {
              const h = L.rubble[Number(a)];
              if (!h) continue;
              circle(h.x, h.y, h.r);
            } else {
              const hole = L.rooms.find((q) => q.id === rid)?.fallen[Number(a)];
              if (!hole) continue;
              polygon(hole);
            }
            outline(RED, 1.6);
          } else if (mode === 'text') {
            const t = L.texts.find((q) => q.id === id);
            if (!t) continue;
            polygon(textBox(t));
            outline(RED, 1.6);
          } else if (mode === 'decorations') {
            const d = L.decorations.find((q) => q.id === id);
            if (!d) continue;
            box(decorationBox(d));
            outline(RED, 1.6);
          }
        }
      }

      // What is selected (moved with the pointer while it is dragged).
      const lineShown = (pts: readonly P[], closed: boolean, id: string) => {
        let shownPts = pts;
        if (g?.kind === 'point' && g.id === id) shownPts = E.withPoint(pts, closed, g.i, g.at);
        polygon(closed ? E.handlesOf(shownPts, closed) : shownPts, closed);
        outline(NAVY, 1.5, true);
        handles(E.handlesOf(shownPts, closed));
      };
      if (mode === 'walls' && wall) lineShown(wall.points, wall.closed, wall.id);
      if (mode === 'rooms' && room) lineShown(room.points, true, room.id);
      if (mode === 'water' && water) lineShown(water.points, true, water.id);
      if (mode === 'openings' && opening) {
        const [dx, dy] = shift('opening');
        const t = E.thicknessAt(L.walls, opening.o.x, opening.o.y);
        if (dx || dy) {
          const at = E.onWall(L.walls, opening.o.x + dx, opening.o.y + dy, openingReach(px));
          if (at) {
            polygon(E.openingBox({ ...opening.o, x: at.at[0], y: at.at[1], angle: at.angle }, at.t + 0.2));
            ghost();
          }
        }
        polygon(E.openingBox(opening.o, t + 0.2));
        outline(NAVY, 1.5, true);
      }
      if (mode === 'stairs' && stair) {
        const [dx, dy] = shift('stair');
        polygon(E.stairOutline({ ...stair, x: stair.x + dx, y: stair.y + dy }));
        if (dx || dy) ghost();
        else outline(NAVY, 1.8, true);
      }
      if (mode === 'furniture' && furn) {
        const [dx, dy] = shift('furniture');
        polygon(E.furnitureBox({ ...furn, x: furn.x + dx, y: furn.y + dy }));
        if (dx || dy) ghost();
        else outline(NAVY, 1.8, true);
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

      // What is being drawn, and where the next thing would go.
      if (line) {
        const end = live ? (hover.shift && line.length ? E.constrain(line[line.length - 1], [hover.x, hover.y]) : E.snapPoint(L, hover.x, hover.y, SNAP_PX * px)) : null;
        const pts = end ? [...line, clampPt(end[0], end[1])] : line;
        if (mode === 'walls') band(pts, thickness, NAVY, 0.25);
        polygon(pts, false);
        outline(NAVY, 2, true);
        handles(line);
      } else if (live && ((mode === 'walls' && wTool === 'draw') || (mode === 'rooms' && rTool === 'draw') || (mode === 'water' && waTool === 'draw'))) {
        const q = E.snapPoint(L, hover.x, hover.y, SNAP_PX * px);
        circle(q[0], q[1], 3.5 * px);
        outline(NAVY, 1.5);
      }
      if (live && !g && mode === 'openings' && oTool === 'place') {
        const at = E.onWall(L.walls, hover.x, hover.y, openingReach(px));
        if (at) {
          polygon(E.openingBox({ x: at.at[0], y: at.at[1], angle: at.angle, width: openWidth }, at.t + 0.2));
          outline(NAVY, 1.4, true);
        }
      }
      if (mode === 'stairs' && sTool === 'place') {
        if (g?.kind === 'stair' && nextStair.kind === 'straight' && Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) > 3 * px) {
          const len = Math.max(0.6, Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]));
          polygon(E.stairOutline({ kind: 'straight', x: (g.a[0] + g.b[0]) / 2, y: (g.a[1] + g.b[1]) / 2, angle: E.degOf(g.b[0] - g.a[0], g.b[1] - g.a[1]), width: nextStair.width, length: len }));
          ghost();
        } else if (live && !g) {
          polygon(E.stairOutline({ kind: nextStair.kind, x: hover.x, y: hover.y, angle: nextStair.angle, width: nextStair.width, length: nextStair.kind === 'spiral' ? nextStair.width : nextStair.length }));
          outline(NAVY, 1.2, true);
        }
      }
      if (live && !g && mode === 'furniture' && fTool === 'place') {
        polygon(E.furnitureBox({ kind: furnKind, x: hover.x, y: hover.y, angle: facing, size: furnSize }));
        outline(NAVY, 1.2, true);
      }
      if (mode === 'ruin' && ruTool !== 'erase') {
        if (g?.kind === 'rubble')
          for (const h of g.heaps) {
            circle(h.x, h.y, h.r);
            ghost();
          }
        else if (live) {
          circle(hover.x, hover.y, ruinSize / 2);
          outline(NAVY, 1.2, true);
        }
      }
      if (g?.kind === 'text' && g.pts.length > 1) {
        polygon(g.pts, false);
        outline(NAVY, 2);
      }
    },
    // The gesture is read from its ref; `tick` changes with it.
    [tick, level, erasing, hover, hand, mode, radius, wall, opening?.o, room, stair, furn, water, textItem, deco, line, thickness, wTool, oTool, rTool, waTool, sTool, fTool, ruTool, openWidth, nextStair, furnKind, furnSize, facing, ruinSize], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // ------------------------------------------------------------ the page

  const hoveredRoom = hover && level ? [...level.rooms].reverse().find((r) => inside(r.points, hover.x, hover.y)) : undefined;
  /** A tool chosen: the plan no longer moved by hand, nothing half drawn, and what was selected let go when the tool changes. */
  const choose =
    <T extends string>(cur: T, set: (v: T) => void) =>
    (v: T) => {
      setHand(false);
      setLine(null);
      gesture.current = null;
      if (v !== cur) clearSelections();
      set(v);
    };
  const drawing = (mode === 'walls' && wTool === 'draw') || (mode === 'rooms' && rTool === 'draw') || (mode === 'water' && waTool === 'draw');
  const cursor =
    gesture.current?.kind === 'move'
      ? 'grabbing'
      : erasing || drawing
        ? 'crosshair'
        : (mode === 'openings' && oTool === 'place') || (mode === 'stairs' && sTool === 'place') || (mode === 'furniture' && fTool === 'place') || (mode === 'decorations' && dTool === 'place') || (mode === 'ruin' && ruTool !== 'erase')
          ? 'copy'
          : mode === 'rooms' && rTool === 'fill'
            ? 'cell'
            : mode === 'text' && tTool === 'add'
              ? 'text'
              : 'default';

  const sizeControl = (
    <label className="flex items-center gap-2 text-sm text-muted" title="Brush size: [ and ]">
      Size
      <input type="range" className="slider w-20" min={0} max={100} value={brushStep} aria-label="Brush size" style={{ ['--fill' as string]: `${brushStep}%` }} onChange={(e) => setBrushStep(Number(e.target.value))} />
      <span className="w-14 font-mono text-xs text-ink">{E.r2(radius * 2) >= 10 ? Math.round(radius * 2) : (radius * 2).toFixed(1)} m</span>
    </label>
  );
  const handButton = (
    <ToolButton label="Move the plan (H, or hold Space)" active={hand} onClick={() => setHand((v) => !v)}>
      <Hand className="size-4" />
    </ToolButton>
  );
  const hint = (t: string) => (
    <span className={cx('min-w-0 truncate text-sm', notice ? 'text-accent' : 'text-muted')} style={{ flexShrink: 1 }} data-testid="plan-hint">
      {notice ?? t}
    </span>
  );
  const tools = <T extends string>(value: T, set: (v: T) => void, options: { value: T; label: string; title: string }[], erase: boolean, help: string) => (
    <>
      <Segmented<T> value={value} onChange={choose(value, set)} size="sm" options={options} />
      {handButton}
      {erase && sizeControl}
      {hint(help)}
    </>
  );
  const eraseOption = (what: string) => ({ value: 'erase' as const, label: 'Erase', title: `Brush over ${what} to erase them` });

  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="scrollbar-thin flex h-12 shrink-0 items-center gap-3 overflow-x-auto overflow-y-hidden border-b border-line bg-surface px-3 whitespace-nowrap [&>*]:shrink-0">
          <label className="flex items-center gap-1.5 text-sm text-muted">
            Mode
            <Select aria-label="Mode" value={mode} onChange={(e) => setMode(e.target.value as PlanMode)} className="h-9 text-sm font-medium text-ink" wrapperClassName="w-48">
              {MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </label>
          {mode === 'view' ? (
            <span className="min-w-0 truncate text-sm text-muted" style={{ flexShrink: 1 }} data-testid="plan-note">
              The building plan of{' '}
              <Link to={`/world/${world.id}/entries/${plan.landmark}`} className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
                {name}
              </Link>
              , laid out on {made} as {plan.ruined ? `a ruined ${PLAN_LABEL[plan.kind].toLowerCase()}` : `a ${PLAN_LABEL[plan.kind].toLowerCase()}`}.
            </span>
          ) : mode === 'levels' ? (
            hint('Add, rename and delete levels beside the plan.')
          ) : mode === 'walls' ? (
            tools(
              wTool,
              setWTool,
              [
                { value: 'draw', label: 'Draw', title: 'Click each point of a new wall' },
                { value: 'select', label: 'Select', title: 'Click a wall to select it and reshape it' },
                eraseOption('walls'),
              ],
              wTool === 'erase',
              wTool === 'draw' ? 'Click its points; click the first again to close it round, the last again or Enter to leave it open.' : wTool === 'erase' ? 'Brush over walls: each one touched goes.' : 'Click a wall; drag its points.',
            )
          ) : mode === 'openings' ? (
            tools(
              oTool,
              setOTool,
              [
                { value: 'place', label: 'Place', title: 'Click a wall to put the door or window chosen beside the plan in it' },
                { value: 'select', label: 'Select', title: 'Click a door or window to select it; drag it along the walls to move it' },
                eraseOption('doors and windows'),
              ],
              oTool === 'erase',
              oTool === 'place' ? 'Click on or beside a wall to put it in.' : oTool === 'erase' ? 'Brush over doors and windows: each one touched goes.' : 'Click a door or window; drag it along the walls.',
            )
          ) : mode === 'rooms' ? (
            tools(
              rTool,
              setRTool,
              [
                { value: 'fill', label: 'Fill', title: 'Click inside walls to make a room filling them' },
                { value: 'draw', label: 'Draw', title: 'Click each point of a new room’s outline' },
                { value: 'select', label: 'Select', title: 'Click a room to select it, rename it and reshape it' },
                eraseOption('rooms'),
              ],
              rTool === 'erase',
              rTool === 'fill' ? 'Click inside walls: a room fills them.' : rTool === 'draw' ? 'Click its points; click the first again, double-click or Enter to finish.' : rTool === 'erase' ? 'Brush over rooms: each one touched goes.' : 'Click a room; drag its points.',
            )
          ) : mode === 'stairs' ? (
            tools(
              sTool,
              setSTool,
              [
                { value: 'place', label: 'Place', title: 'Click to place a stair; drag from its foot to its top to draw a straight one' },
                { value: 'select', label: 'Select', title: 'Click a stair to select it; drag it to move it' },
                eraseOption('stairs'),
              ],
              sTool === 'erase',
              sTool === 'place' ? 'Click to place a stair, or drag from its foot to its top.' : sTool === 'erase' ? 'Brush over stairs: each one touched goes, with its other end.' : 'Click a stair; drag to move it.',
            )
          ) : mode === 'furniture' ? (
            tools(
              fTool,
              setFTool,
              [
                { value: 'place', label: 'Place', title: 'Click to place the piece chosen beside the plan' },
                { value: 'select', label: 'Select', title: 'Click a piece to select it; drag it to move it' },
                eraseOption('furniture'),
              ],
              fTool === 'erase',
              fTool === 'place' ? 'Click to place it.' : fTool === 'erase' ? 'Brush over furniture: each piece touched goes.' : 'Click a piece; drag to move it.',
            )
          ) : mode === 'water' ? (
            tools(
              waTool,
              setWaTool,
              [
                { value: 'draw', label: 'Draw', title: 'Click each point of an area of water' },
                { value: 'select', label: 'Select', title: 'Click water to select it and reshape it' },
                eraseOption('water'),
              ],
              waTool === 'erase',
              waTool === 'draw' ? 'Click its points; click the first again, double-click or Enter to finish.' : waTool === 'erase' ? 'Brush over water: each area touched goes.' : 'Click water; drag its points.',
            )
          ) : mode === 'ruin' ? (
            tools(
              ruTool,
              setRuTool,
              [
                { value: 'rubble', label: 'Rubble', title: 'Click to drop a heap of fallen stone; drag to lay heaps' },
                { value: 'fallen', label: 'Fallen floor', title: 'Click in a room to open a hole where its floor has fallen through' },
                eraseOption('rubble and fallen floors'),
              ],
              ruTool === 'erase',
              ruTool === 'rubble' ? 'Click to drop a heap; drag to lay heaps.' : ruTool === 'fallen' ? 'Click in a room to open a hole in its floor.' : 'Brush over rubble and holes: each one touched goes.',
            )
          ) : mode === 'text' ? (
            tools(
              tTool,
              setTTool,
              [
                { value: 'add', label: 'Add', title: 'Click to add text; drag along a line to add text that follows it' },
                { value: 'select', label: 'Select', title: 'Click text to select it; drag it to move it' },
                eraseOption('text'),
              ],
              tTool === 'erase',
              tTool === 'add' ? 'Click to add text, or drag along a line.' : tTool === 'erase' ? 'Brush over text: each piece touched goes.' : 'Click text to select it; drag to move it.',
            )
          ) : (
            tools(
              dTool,
              setDTool,
              [
                { value: 'place', label: 'Place', title: 'Click to place the decoration chosen beside the plan' },
                { value: 'select', label: 'Select', title: 'Click a decoration to select it; drag it to move it' },
                eraseOption('decorations'),
              ],
              dTool === 'erase',
              dTool === 'place' ? 'Click to place it.' : dTool === 'erase' ? 'Brush over decorations: each one touched goes.' : 'Click a decoration; drag to move it.',
            )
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
          {level && (
            <PlanCanvas
              handle={canvas}
              plan={plan}
              level={level.id}
              options={options}
              onHover={setHover}
              mode={mode === 'view' || mode === 'levels' ? 'view' : hand ? 'hand' : 'edit'}
              onDown={onDown}
              onDrag={onDrag}
              onUp={onUp}
              onDouble={onDouble}
              onCancel={() => setGesture(null)}
              overlay={mode === 'view' || mode === 'levels' ? undefined : overlay}
              cursor={cursor}
            />
          )}
          <MapList world={world} />
          <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-xl border border-line bg-surface/95 p-1 shadow-card">
            {level && <LevelSelect plan={plan} level={level.id} onLevel={showLevel} />}
            <Switch on={grid} onClick={toggleGrid} title="Grid: 1.5 m squares on the floors" icon={<Grid3x3 className="size-4" />}>
              Grid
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
            <button type="button" aria-label="Fit the plan in the window" title="Fit the plan in the window" onClick={() => canvas.current?.fit()} className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition hover:bg-surface hover:text-ink">
              <Maximize className="size-4" />
            </button>
          </div>
        </div>
        <div className="flex h-8 shrink-0 items-center gap-4 border-t border-line bg-surface px-3 text-xs text-muted" data-testid="plan-readout">
          {hover ? (
            <span className="text-ink">
              {hoveredRoom?.name && (
                <>
                  <span className="font-medium">{hoveredRoom.name}</span>
                  <span className="mx-2 text-line">|</span>
                </>
              )}
              <span className="font-mono">
                {hover.x.toFixed(1)} m E, {hover.y.toFixed(1)} m S
              </span>
            </span>
          ) : (
            <span>
              {level?.name}
              <span className="mx-2 text-line">|</span>
              {plan.levels.length} {plan.levels.length === 1 ? 'level' : 'levels'}
              <span className="mx-2 text-line">|</span>
              {planSize(plan.width, plan.height)} sheet
            </span>
          )}
        </div>
      </div>
      {mode === 'levels' ? (
        <LevelsPanel plan={plan} shown={shown} onShow={showLevel} onRename={renameLevel} onAdd={addLevel} onDelete={deleteLevel} />
      ) : mode === 'walls' ? (
        <WallsPanel tool={wTool} thickness={thickness} onThickness={setThickness} selected={wall} onSelectedThickness={(v) => wall && setWalls((now()?.walls ?? []).map((w) => (w.id === wall.id ? { ...w, thickness: v } : w)), `thickness ${wall.id}`)} onDelete={deleteWall} onDeselect={() => setSelWall(null)} />
      ) : mode === 'openings' ? (
        <OpeningsPanel
          tool={oTool}
          kind={openKind}
          onKind={(k) => {
            setOpenKind(k);
            setOpenWidth(E.OPENING_KINDS.find((o) => o.kind === k)?.width ?? 1);
          }}
          width={openWidth}
          onWidth={setOpenWidth}
          selected={opening ? { kind: opening.o.kind, width: opening.o.width } : null}
          onSelectedKind={(k) => patchOpening({ kind: k })}
          onSelectedWidth={(v) => opening && patchOpening({ width: v }, `width ${opening.o.id}`)}
          onDelete={deleteOpening}
          onDeselect={() => setSelOpening(null)}
        />
      ) : mode === 'rooms' ? (
        <RoomsPanel tool={rTool} name={roomName} onName={setRoomName} selected={room} onRename={(v) => room && patchRoom({ name: v }, `name ${room.id}`)} onOpen={(v) => patchRoom({ open: v })} onDelete={deleteRoom} onDeselect={() => setSelRoom(null)} />
      ) : mode === 'stairs' ? (
        <StairsPanel
          tool={sTool}
          plan={plan}
          level={shown}
          next={nextStair}
          onNext={setNextStair}
          selected={stair}
          flights={flightWords(stair)}
          turn={turnBase && stair && turnBase.id === stair.id ? turnBase.deg : 0}
          onTurn={turnStair}
          onSelected={(patch, key) => changeStairs((s) => ({ ...s, ...patch }), key)}
          onLeadsTo={leadTo}
          onDelete={deleteStair}
          onDeselect={() => setSelStair(null)}
        />
      ) : mode === 'furniture' ? (
        <FurniturePanel
          tool={fTool}
          kind={furnKind}
          onKind={(k) => {
            setFurnKind(k);
            setFurnSize(E.furnitureSize(k));
          }}
          size={furnSize}
          onSize={setFurnSize}
          facing={facing}
          onFacing={setFacing}
          selected={furn}
          turn={turnBase && furn && turnBase.id === furn.id ? turnBase.deg : 0}
          onTurn={turnFurn}
          onSelected={patchFurn}
          onDelete={deleteFurn}
          onDeselect={() => setSelFurn(null)}
        />
      ) : mode === 'water' ? (
        <WaterPanel tool={waTool} selected={water} onDelete={deleteWater} onDeselect={() => setSelWater(null)} />
      ) : mode === 'ruin' ? (
        <RuinPanel tool={ruTool} size={ruinSize} onSize={setRuinSize} />
      ) : mode === 'text' ? (
        <TextPanel
          tool={tTool}
          kind={textKind}
          onKind={setTextKind}
          selected={textItem}
          onChange={patchText}
          onStraighten={() => {
            if (!textItem?.curve) return;
            const c = textItem.curve;
            const [a, b] = [c[0], c[c.length - 1]];
            let angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
            if (angle > 90) angle -= 180;
            if (angle < -90) angle += 180;
            const next: MapText = { ...textItem, angle: (Math.round(angle) + 360) % 360 };
            delete next.curve;
            const L = now();
            if (L) commit({ texts: L.texts.map((t) => (t.id === textItem.id ? next : t)) });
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
