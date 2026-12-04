import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { AlertTriangle } from 'lucide-react';
import { getMap, onMapChange } from '../lib/store';
import type { SlotLook } from '../lib/map/biomes';
import { cellOutline } from '../lib/map/cells';
import { buildCoast, type Coast } from '../lib/map/coast';
import { cellAt, cellsNear, type Graph } from '../lib/map/graph';
import { iconBox, iconHit, minPixels, onSpritesReady, placementLook, type Placement } from '../lib/map/icons';
import { NoisyEdges } from '../lib/map/noisy';
import { borderLine } from '../lib/map/borders';
import { cliffAt, cliffDrawings, cliffWaterfalls, riversAtFalls, snapCliff, type AutoWaterfall, type CliffDrawing } from '../lib/map/cliffs';
import { riverAt, riverShapes, routeRiver, snapLine, type RiverShape } from '../lib/map/rivers';
import { mapIcons, placedToPlacement } from '../lib/map/scene';
import type { Brush, MapPainter } from '../lib/map/paint';
import { MapRenderer, boundsOf, type MapStyle, type Scene, type View } from '../lib/map/render';
import { computeHeights, iconCell } from '../lib/map/terrain';
import { loadMapFonts, measureContext, textAt, textOutline } from '../lib/map/text';
import type { NodeTarget } from '../lib/map/nodes';
import type { Cliff, Decoration, MapText, PlacedIcon, RegionLayer, River, Road } from '../lib/world/types';
import { regionDrawing, type RegionDrawing } from '../lib/map/regions';
import { decorationAt, decorationBox } from '../lib/map/decorations';
import { nearRoads, roadAt, roadDrawings, roadLineBetween, roadPosition, snapRoad, snapWaterRoute, type RoadDrawing } from '../lib/map/roads';

export type Tool = 'brush' | 'fill' | 'hand';
/** In Icons mode: place new icons (terrain and plants with a brush), select any icon (the app's own ones included), or erase icons with a brush. */
export type IconTool = 'place' | 'select' | 'erase';
/** In Rivers mode: draw a river by hand, click a source to route one downhill, select one, or erase the ones a brush touches. */
export type RiverTool = 'draw' | 'route' | 'select' | 'erase';
/** In Cliffs mode: draw a cliff along borders, select one, or erase the ones a brush touches. */
export type CliffTool = 'draw' | 'select' | 'erase';
/** In Decorations mode: place a decoration anywhere, select one (and drag it), or erase the ones a brush touches. */
export type DecoTool = 'place' | 'select' | 'erase';
/** In Roads mode: drag a road through polygon middles, click its points freehand, select one (and mark a stretch of it), or erase the ones a brush touches. */
export type RoadTool = 'polygons' | 'freehand' | 'select' | 'erase';
/** In Text mode: add text (a click: straight; a drag: along the line dragged), select and move it, or erase the text a brush touches. */
export type TextTool = 'add' | 'select' | 'erase';
/** A brush stroke (icon brush, erase): its first dab, the ones as it moves, and its end. */
export type StrokePhase = 'start' | 'move' | 'end';
/** What an erase dab touched: the IDs of the mode's things, and (in Icons mode) the keys of the app's own icons. */
export interface Erased {
  ids: string[];
  autos: string[];
}

/** What is under the cursor: map position (map units), the cell, and what is there. */
export interface Hover {
  x: number;
  y: number;
  cell: number;
  land: boolean;
  /** Biome slot (0 = none). */
  biomeSlot: number;
  /** Final elevation in meters (land only). */
  elevation: number;
}

/** Whether (x, y) is inside the polygon given by its corners. */
function insidePolygon(pts: readonly (readonly number[])[], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export interface MapCanvasHandle {
  fit: () => void;
  /** Centers the map on (x, y), zoomed in to show the land around it. */
  focus: (x: number, y: number) => void;
  /** The map as it is drawn now, and its look (for exporting it as an image). */
  scene: () => { scene: Scene; style: MapStyle } | null;
}

interface Props {
  handle: Ref<MapCanvasHandle>;
  graph: Graph;
  seed: number;
  style: MapStyle;
  looks: (SlotLook | null)[];
  placed: PlacedIcon[];
  /** Keys of the app's own icons that were taken over (MapInfo.hiddenAuto). */
  hiddenAuto: string[];
  overlay: boolean;
  /** Icons mode: clicks place and select icons instead of painting. */
  iconMode: boolean;
  iconTool: IconTool;
  rivers: River[];
  /** Rivers mode: clicks draw, route and select rivers instead of painting. */
  riverMode: boolean;
  riverTool: RiverTool;
  selectedRiver: string | null;
  /** A new river: its points from source to mouth, in map units. */
  /** A new river: its chain of polygon corners, from source to mouth. */
  onAddRiver: (vertices: number[]) => void;
  onSelectRiver: (id: string | null) => void;
  cliffs: Cliff[];
  /** Cliffs mode: clicks draw and select cliffs instead of painting. */
  cliffMode: boolean;
  cliffTool: CliffTool;
  selectedCliff: string | null;
  /** A new cliff: its chain of polygon corners, the drop on its right. */
  onAddCliff: (vertices: number[]) => void;
  onSelectCliff: (id: string | null) => void;
  /** Roads mode: clicks draw and select roads instead of painting. */
  roadMode: boolean;
  roadTool: RoadTool;
  /** Roads mode: new routes are maritime routes (over water and along rivers), not roads. */
  roadWater: boolean;
  selectedRoad: string | null;
  /** A stretch of the selected road marked by dragging along it (how far along its points). */
  markedStretch: { from: number; to: number } | null;
  onAddRoad: (points: [number, number][]) => void;
  onSelectRoad: (id: string | null) => void;
  onMarkStretch: (stretch: { from: number; to: number } | null) => void;
  /** The region overlays shown (Stage 9), nations first: each with its color per slot. */
  regionLayers: { layer: RegionLayer; colors: (string | null)[] }[];
  /** Decorations mode: clicks place and select decorations instead of painting. */
  decorations: Decoration[];
  decoMode: boolean;
  decoTool: DecoTool;
  selectedDeco: string | null;
  /** Kilometers per map unit, for the scale bars. */
  kmPerUnit: number;
  onPlaceDeco: (x: number, y: number) => void;
  onSelectDeco: (id: string | null) => void;
  onMoveDeco: (id: string, x: number, y: number) => void;
  texts: MapText[];
  roads: Road[];
  /** Text mode: clicks add, select and move text instead of painting. */
  textMode: boolean;
  textTool: TextTool;
  selectedText: string | null;
  /** New text at (x, y), straight, or along `curve` (map units from (x, y)). */
  onAddText: (x: number, y: number, curve?: [number, number][]) => void;
  onSelectText: (id: string | null) => void;
  onMoveText: (id: string, x: number, y: number) => void;
  /** Nodes mode: clicks pick an icon or text to link to an entry. */
  nodeMode: boolean;
  selectedNode: NodeTarget | null;
  onPickNode: (t: NodeTarget | null) => void;
  selectedIcon: string | null;
  brush: Brush;
  tool: Tool;
  painter: MapPainter;
  onHover: (h: Hover | null) => void;
  onPick: (h: Hover) => void;
  onZoom: (scale: number) => void;
  onPlaceIcon: (x: number, y: number) => void;
  /** Icons mode, Place: the icon chosen is put on with a brush (terrain and plants, Caleb) rather than one click at a time. */
  iconBrush: boolean;
  /** The polygons under each dab of an icon brush stroke. */
  onIconBrush: (cells: number[], phase: StrokePhase) => void;
  /** What each dab of an erase stroke touches (in the mode shown). */
  onErase: (hit: Erased, phase: StrokePhase) => void;
  onSelectIcon: (id: string | null) => void;
  onMoveIcon: (id: string, x: number, y: number) => void;
  /** Takes over an icon the app drew by itself (it becomes a placed icon); returns the new icon's ID. `meters` is the ground's height under it. */
  onAdoptIcon: (p: Placement, meters: number) => string;
  /** Choosing a regional map's area (format 14): a drag draws a box on the map, which `onBox` is given (null for a click). */
  boxMode?: boolean;
  /** The box chosen, shown with the rest of the map dimmed. */
  areaBox?: AreaBox | null;
  onBox?: (box: AreaBox | null) => void;
  /** A regional map (Caleb): only this box of the map is shown, and the view stays within it. */
  bounds?: AreaBox | null;
}

/** A box on the map, in map units. */
export interface AreaBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MAX_SCALE = 60;
/** How much of the window the map fills when fitted. */
const FIT = 0.94;
/** The scale at which a box fills the window, fitted. */
const fitScale = (w: number, h: number, b: { width: number; height: number }) => Math.min(w / b.width, h / b.height) * FIT;
/** After zooming or panning stops for this long, the map is drawn again at full quality. */
const SETTLE_MS = 110;
/** After zooming, a little longer: a wheel's notches come further apart than a drag's moves, and the map should not be drawn again between them (Caleb). */
const ZOOM_SETTLE_MS = 260;
/** How long drawing must have paused before the picture of the whole map is drawn again: after a change to all of it, and after edits only. */
const WHOLE_AFTER_MS = 400;
const WHOLE_AFTER_EDITS_MS = 2000;

/** A seed for the little wander of a river routed from (x, y), so routing the same spot twice comes out the same. */

export { placedToPlacement };

/** The map on screen, in the atlas or painterly look. */
export function MapCanvas(props: Props) {
  const { handle, graph, seed, style, looks, placed, hiddenAuto, overlay, iconMode, iconTool, rivers, riverMode, riverTool, selectedRiver, cliffs, cliffMode, cliffTool, selectedCliff, texts, roads, roadMode, roadTool, selectedRoad, markedStretch, regionLayers, decorations, decoMode, decoTool, selectedDeco, kmPerUnit, textMode, textTool, selectedText, nodeMode, selectedNode, selectedIcon, brush, tool, painter, onHover, onPick, onZoom } = props;
  const pb = props.bounds;
  const bounds = useMemo(() => (pb ? { x: pb.x, y: pb.y, width: pb.width, height: pb.height } : null), [pb?.x, pb?.y, pb?.width, pb?.height]); // eslint-disable-line react-hooks/exhaustive-deps
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<MapRenderer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  /** The view the canvas was last drawn at. Until the next full drawing, the canvas is moved and scaled to match the current view. */
  const [drawn, setDrawn] = useState<View | null>(null);
  /**
   * A picture of the whole map, kept behind the canvas and shown while the canvas is moved and
   * scaled, so zooming out or moving the map shows the map round the last drawing, not nothing
   * (Caleb). Drawn again in idle time when what it shows has changed.
   */
  const backdrop = useRef<HTMLCanvasElement>(null);
  /** The picture's scale (CSS pixels to a map unit) and look. */
  const [whole, setWhole] = useState<{ scale: number; style: MapStyle } | null>(null);
  /**
   * What the picture was drawn from, to tell whether it still shows the map as it is: what
   * changes all of it (the look, the biome colors, the overlays shown, the window's size), and
   * what changes only where the map is edited.
   */
  const wholeFrom = useRef<{ all: unknown[]; edits: unknown[] } | null>(null);
  /** The picture's next drawing, waiting for drawing to pause. */
  const wholeWait = useRef({ timer: 0, idle: 0 });
  /** Counts changes to the map's land, biomes, elevation and regions (made in place, so not seen in the scene). */
  const mapTick = useRef(0);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  /** The map point under the cursor (for the highlight of what the tool works on). */
  const [hoverPoint, setHoverPoint] = useState<{ x: number; y: number } | null>(null);
  /** An icon brush or erase stroke: where its last dab was. */
  const strokeLast = useRef<{ x: number; y: number } | null>(null);
  /** Cliffs as drawn, worked out once per erase stroke. */
  const cliffLines = useRef<{ id: string; pts: [number, number][] }[] | null>(null);
  const [hoverCell, setHoverCell] = useState(-1);
  const [space, setSpace] = useState(false);
  const drag = useRef<{ kind: 'pan' | 'paint' | 'stroke' | 'icon' | 'river' | 'cliff' | 'text' | 'move-text' | 'road' | 'mark' | 'deco' | 'box'; x: number; y: number; vx: number; vy: number; id?: string; ox?: number; oy?: number } | null>(null);
  /** While a regional map's box is dragged: its first corner and the corner under the pointer. */
  const [boxDraft, setBoxDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  /** While an icon is dragged: its new position (committed when the drag ends). */
  const [moving, setMoving] = useState<{ id: string; x: number; y: number } | null>(null);
  /** Nodes mode: the icon or text under the cursor. */
  const [hoverItem, setHoverItem] = useState<{ kind: 'icon' | 'text'; id: string; hit: Placement | null } | null>(null);
  useEffect(() => {
    if (!nodeMode) setHoverItem(null);
  }, [nodeMode]);
  /** While a text is dragged: its new position. */
  const [movingText, setMovingText] = useState<{ id: string; x: number; y: number } | null>(null);
  const shownTexts = useMemo(() => (movingText ? texts.map((t) => (t.id === movingText.id ? { ...t, x: movingText.x, y: movingText.y } : t)) : texts), [texts, movingText]);
  const noisy = useMemo(() => new NoisyEdges(graph, seed), [graph, seed]);
  const frame = useRef(0);
  const settle = useRef(0);
  /** True during a brush stroke: the map is drawn quickly until the stroke ends. */
  const painting = useRef(false);

  // What the drawing is built from, rebuilt only when its inputs change.
  const coast = useRef<Coast | null>(null);
  const coastStale = useRef(true);
  const heights = useRef<Int16Array | null>(null);
  const heightsStale = useRef(true);
  const icons = useRef<Placement[]>([]);
  const iconsStale = useRef(true);
  const shownIcons = useMemo(() => (moving ? placed.map((i) => (i.id === moving.id ? { ...i, x: moving.x, y: moving.y } : i)) : placed), [placed, moving]);
  const hidden = useMemo(() => new Set(hiddenAuto), [hiddenAuto]);
  const shapes = useMemo(() => riverShapes(rivers, graph, noisy), [rivers, graph, noisy]);
  /** While a decoration is dragged: its new middle. */
  const [movingDeco, setMovingDeco] = useState<{ id: string; x: number; y: number } | null>(null);
  const shownDecos = useMemo(() => (movingDeco ? decorations.map((d) => (d.id === movingDeco.id ? { ...d, x: movingDeco.x, y: movingDeco.y } : d)) : decorations), [decorations, movingDeco]);
  /** A freehand road being clicked out, point by point (finished with a double-click or Enter). */
  const [freeDraft, setFreeDraft] = useState<[number, number][] | null>(null);
  /** While dragging along the selected road: the stretch being marked. */
  const [marking, setMarking] = useState<{ from: number; to: number } | null>(null);
  useEffect(() => {
    if (!roadMode || roadTool !== 'freehand') setFreeDraft(null);
  }, [roadMode, roadTool]);
  /** Finishes the freehand road being clicked out (two points at least). */
  const finishFreehand = () => {
    if (freeDraft && freeDraft.length >= 2) props.onAddRoad(freeDraft);
    setFreeDraft(null);
  };
  const finishRef = useRef(finishFreehand);
  finishRef.current = finishFreehand;
  // Freehand: Enter finishes the road, Escape drops it, Backspace takes back the last point.
  useEffect(() => {
    if (!freeDraft) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Enter') finishRef.current();
      else if (e.key === 'Escape') setFreeDraft(null);
      else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        setFreeDraft((pts) => (pts && pts.length > 1 ? pts.slice(0, -1) : null));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [freeDraft]);
  /** A river or cliff being drawn by hand (map units), until the pointer is let go. */
  const [draft, setDraft] = useState<[number, number][] | null>(null);
  const live = useRef({ style, looks, placed: shownIcons, overlay, hidden, shapes, cliffs, texts: shownTexts, roads, decos: shownDecos, kmPerUnit, regionLayers, bounds });
  live.current = { style, looks, placed: shownIcons, overlay, hidden, shapes, cliffs, texts: shownTexts, roads, decos: shownDecos, kmPerUnit, regionLayers, bounds };

  /** The region overlays as drawn, per overlay: made again when its cells, the land or its colors change. */
  const regionArt = useRef<Partial<Record<RegionLayer, { tick: number; colors: string; art: RegionDrawing }>>>({});
  const regionTick = useRef(0);
  const deriveRegions = useCallback(() => {
    const map = getMap();
    if (!map) return [];
    return live.current.regionLayers.map(({ layer, colors }) => {
      const key = colors.join(',');
      const hit = regionArt.current[layer];
      if (hit && hit.tick === regionTick.current && hit.colors === key) return hit.art;
      const art = regionDrawing(layer, graph, noisy, map.land, map.regions[layer], colors);
      regionArt.current[layer] = { tick: regionTick.current, colors: key, art };
      return art;
    });
  }, [graph, noisy]);

  /** The waterfalls where rivers go over cliffs, the rivers as drawn (widening up to them) and the cliffs as drawn: made again when the rivers, cliffs or land change. */
  const derived = useRef<{ shapes: RiverShape[]; cliffs: Cliff[]; hidden: Set<string>; land: number; falls: AutoWaterfall[]; rivers: RiverShape[]; art: CliffDrawing[] } | null>(null);
  const landTick = useRef(0);
  const derive = useCallback(() => {
    const map = getMap();
    const l = live.current;
    const d = derived.current;
    if (d && d.shapes === l.shapes && d.cliffs === l.cliffs && d.hidden === l.hidden && d.land === landTick.current) return d;
    const falls = map ? cliffWaterfalls(map.graph, noisy, map.land, l.shapes, l.cliffs, l.hidden) : [];
    const next = { shapes: l.shapes, cliffs: l.cliffs, hidden: l.hidden, land: landTick.current, falls, rivers: riversAtFalls(l.shapes, falls, graph.spacing), art: cliffDrawings(l.cliffs, graph, noisy, falls) };
    derived.current = next;
    return next;
  }, [graph, noisy]);

  /** The roads as drawn: made again when the roads, or what they cross (icons, rivers, cliffs, land), change. */
  const roadsDerived = useRef<{ roads: Road[]; placed: PlacedIcon[]; rivers: RiverShape[]; cliffs: Cliff[]; land: number; art: RoadDrawing[] } | null>(null);
  const deriveRoads = useCallback(() => {
    const map = getMap();
    const l = live.current;
    const d = roadsDerived.current;
    const rivers = derive().rivers;
    if (d && d.roads === l.roads && d.placed === l.placed && d.rivers === rivers && d.cliffs === l.cliffs && d.land === landTick.current) return d.art;
    const art = map && l.roads.length ? roadDrawings(l.roads, graph, noisy, map.land, l.placed.map(placedToPlacement), rivers, l.cliffs) : [];
    roadsDerived.current = { roads: l.roads, placed: l.placed, rivers, cliffs: l.cliffs, land: landTick.current, art };
    return art;
  }, [graph, noisy, derive]);

  /** What the icon list was last made from. */
  const builtFrom = useRef<{ placed: PlacedIcon[]; hidden: Set<string>; shapes: RiverShape[]; cliffs: Cliff[]; roads: RoadDrawing[] } | null>(null);
  /** The icons as the map draws them, back to front: made again when anything they depend on has changed. */
  const buildIcons = useCallback(() => {
    const map = getMap();
    const l = live.current;
    const b = builtFrom.current;
    const roadArt = deriveRoads();
    if (!map || (!iconsStale.current && b && b.placed === l.placed && b.hidden === l.hidden && b.shapes === l.shapes && b.cliffs === l.cliffs && b.roads === roadArt)) return icons.current;
    // Icons on polygons the stroke under way has turned into water are not drawn (they are taken away when it ends).
    const drowned = painter.drowned();
    const keep = drowned.size ? (i: PlacedIcon) => !drowned.has(iconCell(graph, i)) : undefined;
    let all = mapIcons(map.graph, map.land, map.biome, l.looks, seed, l.placed, l.hidden, l.shapes, l.cliffs, derive().falls, keep);
    // A biome's plants are kept off the roads.
    if (roadArt.length) {
      const near = nearRoads(roadArt, graph.spacing);
      all = all.filter((p) => !(p.auto?.startsWith('p') && near(p.x, p.y)));
    }
    icons.current = all;
    iconsStale.current = false;
    builtFrom.current = { placed: l.placed, hidden: l.hidden, shapes: l.shapes, cliffs: l.cliffs, roads: roadArt };
    return all;
  }, [seed, derive, deriveRoads, graph, painter]);

  /** Everything drawn on the map now: what the canvas draws, and what an exported image shows. */
  const currentScene = useCallback((): Scene | null => {
    const map = getMap();
    if (!map) return null;
    const l = live.current;
    if (coastStale.current) {
      coast.current = buildCoast(map.graph, map.land, noisy);
      coastStale.current = false;
    }
    if (heightsStale.current || !heights.current) {
      heights.current = computeHeights(map.graph, map.land, map.elevation, l.placed, l.cliffs);
      heightsStale.current = false;
    }
    return { graph: map.graph, land: map.land, biome: map.biome, coast: coast.current, looks: l.looks, icons: buildIcons(), heights: heights.current, overlay: l.overlay, noisy, rivers: derive().rivers, cliffs: derive().art, texts: l.texts, roads: deriveRoads(), regions: deriveRegions(), decorations: { list: l.decos, kmPerUnit: l.kmPerUnit }, ...(l.bounds ? { bounds: l.bounds } : {}) };
  }, [noisy, buildIcons, derive, deriveRoads, deriveRegions]);

  /** What the picture of the whole map would be drawn from now (see `wholeFrom`). */
  const wholeKeys = useCallback(
    (scene: Scene, style: MapStyle, el: HTMLElement) => ({
      all: [style, scene.graph, scene.looks, scene.overlay, live.current.regionLayers, el.clientWidth, el.clientHeight, window.devicePixelRatio, scene.bounds],
      edits: [mapTick.current, scene.coast, scene.icons, scene.heights, scene.rivers, scene.cliffs, scene.texts, scene.roads, scene.decorations?.list, scene.decorations?.kmPerUnit, ...(scene.regions ?? [])],
    }),
    [],
  );

  /** Draws the picture of the whole map kept behind the canvas. */
  const drawWhole = useCallback(
    (scene: Scene, style: MapStyle) => {
      const r = renderer.current;
      const c = backdrop.current;
      const el = box.current;
      if (!r || !c || !el || !el.clientWidth || !el.clientHeight) return;
      // The whole map (a regional map's box) fitted to the window, at the screen's pixels (no more than 4,096 a side).
      const b = boundsOf(scene);
      const dpr = window.devicePixelRatio || 1;
      const scale = Math.min(el.clientWidth / b.width, el.clientHeight / b.height, 4096 / dpr / b.width, 4096 / dpr / b.height);
      r.drawWhole(c, scene, style, scale);
      wholeFrom.current = wholeKeys(scene, style, el);
      setWhole({ scale, style });
    },
    [wholeKeys],
  );

  const stopWhole = useCallback(() => {
    window.clearTimeout(wholeWait.current.timer);
    if (wholeWait.current.idle) cancelIdleCallback(wholeWait.current.idle);
    wholeWait.current = { timer: 0, idle: 0 };
  }, []);

  /**
   * After a full drawing: when the map may now differ from the picture of the whole map, the
   * picture is drawn again in idle time once drawing has paused. Soon when all of it changed (the
   * look, say); after a longer pause when the map was edited, so it is not drawn again between
   * strokes (edits can reach beyond the screen: a fill, a river routed downhill, an undo).
   * Copying the part on the screen into the picture was tried and left out: the paper's texture,
   * drawn far out, does not match a closer drawing made smaller, and the copied parts showed.
   */
  const keepWhole = useCallback(
    (scene: Scene, style: MapStyle) => {
      stopWhole();
      const el = box.current;
      if (!el) return;
      const keys = wholeKeys(scene, style, el);
      const w = wholeFrom.current;
      const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);
      const allSame = !!w && same(w.all, keys.all);
      if (allSame && same(w.edits, keys.edits)) return;
      wholeWait.current.timer = window.setTimeout(
        () => {
          wholeWait.current.timer = 0;
          // In idle time, or after another second at most (Chrome sometimes offers none for a long while).
          wholeWait.current.idle = requestIdleCallback(
            () => {
              wholeWait.current.idle = 0;
              drawWhole(scene, style);
            },
            { timeout: 1000 },
          );
        },
        allSame ? WHOLE_AFTER_EDITS_MS : WHOLE_AFTER_MS,
      );
    },
    [wholeKeys, drawWhole, stopWhole],
  );

  const draw = useCallback(() => {
    const r = renderer.current;
    if (!r) return;
    const scene = currentScene();
    if (!scene) return;
    const v = viewRef.current;
    const style = live.current.style;
    r.draw(v, scene, style, painting.current);
    // Not during a stroke: the picture of the whole map behind the canvas is kept up to date, and
    // the look not shown is got ready in idle time once drawing pauses, so switching looks is quick.
    if (painting.current) {
      r.stopWarm();
      stopWhole();
    } else {
      keepWhole(scene, style);
      r.warm(v, scene, style === 'atlas' ? 'painterly' : 'atlas');
    }
    // The canvas stops being moved and scaled in the same moment as it is drawn again: otherwise the
    // new drawing could be shown for a frame moved and scaled a second time (Caleb: zooming "blipped").
    flushSync(() => setDrawn(v));
  }, [currentScene, keepWhole, stopWhole]);

  /** Draws on the next animation frame (painting). */
  const drawSoon = useCallback(() => {
    // The drawing waiting for the view to settle is not needed now: forgotten, so drawings made in the background draw the map again.
    window.clearTimeout(settle.current);
    settle.current = 0;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      draw();
    });
  }, [draw]);

  /** Draws once zooming or panning has paused. */
  const drawSettled = useCallback(
    (ms = SETTLE_MS) => {
      window.clearTimeout(settle.current);
      settle.current = window.setTimeout(() => {
        settle.current = 0;
        draw();
      }, ms);
    },
    [draw],
  );

  useEffect(() => {
    try {
      renderer.current = new MapRenderer(canvas.current!);
    } catch (e) {
      setError((e as Error).message);
    }
    const off = onMapChange((change) => {
      mapTick.current++;
      if (change === 'land' || change === 'all') {
        coastStale.current = true;
        landTick.current++;
      }
      if (change === 'land' || change === 'all' || change === 'regions') regionTick.current++;
      // Painting regions changes neither the heights nor the plants.
      if (change !== 'biome' && change !== 'regions') heightsStale.current = true;
      if (change !== 'regions') iconsStale.current = true;
      if (change === 'all') painter.clearHistory();
      drawSoon();
    });
    return () => {
      off();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      window.clearTimeout(settle.current);
      renderer.current?.stopWarm();
      stopWhole();
      renderer.current = null;
    };
  }, [painter, drawSoon, stopWhole]);

  // Another map: the picture of the whole map is of the old one, so it is not shown until drawn again.
  useEffect(() => {
    wholeFrom.current = null;
    setWhole(null);
  }, [graph]);

  // A new graph or seed means new coastline wiggles and icon spots.
  useEffect(() => {
    coastStale.current = true;
    heightsStale.current = true;
    iconsStale.current = true;
    drawSoon();
  }, [noisy, drawSoon]);

  // Biome colors or icon sets changed.
  useEffect(() => {
    iconsStale.current = true;
    drawSoon();
  }, [looks, drawSoon]);

  // Icons placed by hand changed (or one is being dragged), or one of the app's own was taken over.
  useEffect(() => {
    heightsStale.current = true;
    iconsStale.current = true;
    drawSoon();
  }, [shownIcons, hidden, shapes, cliffs, drawSoon]);

  // Icon drawings made in the background are ready: draw again.
  useEffect(() => {
    // Sprites made in the background: draw again, unless the view is still moving (it is drawn once it settles).
    return onSpritesReady(() => {
      if (!settle.current) drawSoon();
    });
  }, [drawSoon]);

  useEffect(() => drawSoon(), [style, overlay, shownTexts, roads, shownDecos, regionLayers, drawSoon]);
  // The map's fonts: draw again once they are in.
  useEffect(() => {
    let live = true;
    loadMapFonts().then(() => live && drawSoon());
    return () => {
      live = false;
    };
  }, [drawSoon]);
  const lastScale = useRef(view.scale);
  useEffect(() => {
    const zoomed = view.scale !== lastScale.current;
    lastScale.current = view.scale;
    // While zooming, the icons' drawings at the sizes this view shows them are made meanwhile in
    // idle time, so the drawing made once it stops is sharp at once (Caleb).
    if (zoomed && renderer.current && !painting.current) {
      const scene = currentScene();
      if (scene) renderer.current.prepare(view, scene, live.current.style);
    }
    drawSettled(zoomed ? ZOOM_SETTLE_MS : SETTLE_MS);
  }, [view, drawSettled, currentScene]);

  /**
   * A regional map's view, kept within its box: no further out than the box fitted to the window
   * (centered there), and not moved past its edges (Caleb). Other maps' views are as given.
   */
  const clampView = useCallback(
    (v: View): View => {
      const el = box.current;
      if (!bounds || !el || !el.clientWidth || !el.clientHeight) return v;
      const W = el.clientWidth;
      const H = el.clientHeight;
      const scale = Math.min(Math.max(MAX_SCALE, fitScale(W, H, bounds)), Math.max(fitScale(W, H, bounds), v.scale));
      const axis = (at: number, start: number, size: number, room: number) => {
        const len = size * scale;
        if (len <= room) return (room - len) / 2 - start * scale;
        return Math.min(-start * scale, Math.max(room - (start + size) * scale, at));
      };
      return { scale, x: axis(v.x, bounds.x, bounds.width, W), y: axis(v.y, bounds.y, bounds.height, H) };
    },
    [bounds],
  );

  const fit = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const scale = fitScale(el.clientWidth, el.clientHeight, graph);
    const v = clampView({ scale, x: (el.clientWidth - graph.width * scale) / 2, y: (el.clientHeight - graph.height * scale) / 2 });
    viewRef.current = v;
    setView(v);
    drawSoon();
  }, [graph, drawSoon, clampView]);
  const focus = useCallback(
    (x: number, y: number) => {
      const el = box.current;
      if (!el) return;
      // About forty polygons across, or closer if already closer.
      const scale = Math.max(viewRef.current.scale, el.clientWidth / (graph.spacing * 40));
      const v = clampView({ scale, x: el.clientWidth / 2 - x * scale, y: el.clientHeight / 2 - y * scale });
      viewRef.current = v;
      setView(v);
      drawSoon();
    },
    [graph, drawSoon, clampView],
  );
  const sceneNow = useCallback(() => {
    const scene = currentScene();
    return scene ? { scene, style: live.current.style } : null;
  }, [currentScene]);
  useImperativeHandle(handle, () => ({ fit, focus, scene: sceneNow }), [fit, focus, sceneNow]);
  useEffect(fit, [fit]);
  useEffect(() => onZoom(view.scale), [view.scale, onZoom]);
  // Development only: lets automated tests turn map points into points on the screen.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as Record<string, unknown>;
    w.__wbView = () => {
      const r = box.current?.getBoundingClientRect();
      return r ? { ...viewRef.current, left: r.left, top: r.top } : null;
    };
    return () => void delete w.__wbView;
  }, []);

  useEffect(() => {
    const ro = new ResizeObserver(() => {
      // A regional map stays within its box at the window's new size.
      if (bounds) setView((v) => clampView(v));
      drawSoon();
    });
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, [drawSoon, bounds, clampView]);

  // The wheel zooms around the cursor (native listener, so Ctrl+wheel and pinch do not zoom the page).
  useEffect(() => {
    const el = box.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const speed = e.ctrlKey ? 0.01 : 0.0015;
      setView((v) => {
        // A regional map: no further out than its box fitted to the window.
        const min = bounds ? fitScale(r.width, r.height, bounds) : Math.min(r.width / graph.width, r.height / graph.height) * 0.3;
        const scale = Math.max(min, Math.min(MAX_SCALE, v.scale * Math.exp(-e.deltaY * speed)));
        const k = scale / v.scale;
        return clampView({ scale, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k });
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [graph, bounds, clampView]);

  // Holding Space pans with the left button.
  useEffect(() => {
    const typing = (e: KeyboardEvent) =>
      e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || (e.target instanceof HTMLElement && e.target.isContentEditable);
    const down = (e: KeyboardEvent) => {
      // Not while the map is hidden (the Entries view is shown), nor while typing anywhere.
      if (e.code === 'Space' && !typing(e) && box.current?.offsetParent) {
        e.preventDefault();
        setSpace(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpace(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const toMap = (clientX: number, clientY: number) => {
    const r = box.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (clientX - r.left - v.x) / v.scale, y: (clientY - r.top - v.y) / v.scale };
  };

  const hoverAt = (clientX: number, clientY: number): Hover | null => {
    const map = getMap();
    if (!map) return null;
    const p = toMap(clientX, clientY);
    const cell = cellAt(map.graph, p.x, p.y);
    if (cell < 0) return null;
    const land = map.land[cell] === 1;
    return { ...p, cell, land, biomeSlot: map.biome[cell], elevation: land ? (heights.current?.[cell] ?? map.elevation[cell]) : 0 };
  };

  /** The icon or text on top at map point (x, y), as drawn at this zoom (text is drawn over icons). */
  const itemAt = (x: number, y: number): { kind: 'icon' | 'text'; id: string; placed: boolean; hit: Placement | null } | null => {
    const t = textAt(measureContext(), live.current.texts, x, y, graph.spacing);
    if (t) return { kind: 'text', id: t, placed: true, hit: null };
    let hit: Placement | null = null;
    const scale = viewRef.current.scale;
    for (const q of buildIcons()) if (q.size * scale >= minPixels(q.set) && iconHit(q, x, y)) hit = q;
    if (!hit) return null;
    return { kind: 'icon', id: hit.placed ?? hit.auto ?? '', placed: !!hit.placed, hit };
  };

  /** The tool shown is an erase brush (Caleb: in each mode, for that mode's things). */
  const erasing = (iconMode && iconTool === 'erase') || (riverMode && riverTool === 'erase') || (cliffMode && cliffTool === 'erase') || (roadMode && roadTool === 'erase') || (textMode && textTool === 'erase') || (decoMode && decoTool === 'erase');
  /** The tool shown is the icon brush (terrain and plants, Caleb). */
  const iconBrushing = iconMode && iconTool === 'place' && props.iconBrush;

  /** The polygons a brush at (x, y) works on: those whose middle is inside it, and the one under its center (as painting does). */
  const cellsUnder = (x: number, y: number, r: number) => {
    const out: number[] = [];
    cellsNear(graph, x, y, r, (c) => out.push(c));
    const under = cellAt(graph, x, y);
    if (under >= 0 && !out.includes(under)) out.push(under);
    return out;
  };

  /** What an erase brush at (x, y) touches, in the mode shown (Caleb: a river, cliff or road it touches goes whole). */
  const erasedAt = (x: number, y: number): Erased => {
    const r = Math.max(brush.radius, graph.spacing * 0.3);
    const near = (pts: Iterable<readonly [number, number] | readonly number[]>) => {
      for (const q of pts) if (Math.hypot(q[0] - x, q[1] - y) <= r) return true;
      return false;
    };
    const ids: string[] = [];
    const autos: string[] = [];
    if (iconMode) {
      // Any icon whose ground point is under the brush: placed ones by ID, the app's own by key.
      for (const q of buildIcons()) {
        if (Math.hypot(q.x - x, q.y - y) > r) continue;
        if (q.placed) ids.push(q.placed);
        else if (q.auto) autos.push(q.auto);
      }
    } else if (riverMode) {
      for (const sh of shapes) if (near(sh.pts)) ids.push(sh.id);
    } else if (cliffMode) {
      cliffLines.current ??= cliffs.map((c) => ({ id: c.id, pts: c.vertices.length > 1 ? borderLine(graph, noisy, c.vertices).pts : [] }));
      for (const c of cliffLines.current) if (near(c.pts)) ids.push(c.id);
    } else if (roadMode) {
      // Roads, or maritime routes when Maritime is picked.
      for (const d of deriveRoads()) if (!!d.water === props.roadWater && near(d.line)) ids.push(d.id);
    } else if (textMode) {
      for (const t of texts) {
        const o = textOutline(measureContext(), t, graph.spacing);
        if (Math.hypot(t.x - x, t.y - y) <= r || near(o) || insidePolygon(o, x, y)) ids.push(t.id);
      }
    } else if (decoMode) {
      for (const d of decorations) {
        const b = decorationBox(d);
        if (Math.hypot(Math.max(b.x0, Math.min(x, b.x1)) - x, Math.max(b.y0, Math.min(y, b.y1)) - y) <= r) ids.push(d.id);
      }
    }
    return { ids, autos };
  };

  /** The polygons the icon brush works on: as a painting brush's, except that at its smallest it is just the polygon under it, so a single icon can be placed. */
  const iconCellsUnder = (x: number, y: number) => {
    if (brush.radius > graph.spacing * 0.55) return cellsUnder(x, y, brush.radius);
    const c = cellAt(graph, x, y);
    return c >= 0 ? [c] : [];
  };

  /** One dab of an icon brush or erase stroke. */
  const strokeDab = (x: number, y: number, phase: StrokePhase) => {
    if (erasing) props.onErase(erasedAt(x, y), phase);
    else props.onIconBrush(iconCellsUnder(x, y), phase);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (error) return;
    const pan = e.button === 1 || (e.button === 0 && (tool === 'hand' || space));
    if (pan) {
      e.preventDefault();
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      drag.current = { kind: 'pan', x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y };
      return;
    }
    if (e.button !== 0) return;
    // Working on the map lets go of any field in the side panel (which saves what was typed there), so keys like Delete reach the map.
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
    const p = toMap(e.clientX, e.clientY);
    if (props.boxMode) {
      const x = Math.max(0, Math.min(graph.width, p.x));
      const y = Math.max(0, Math.min(graph.height, p.y));
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      drag.current = { kind: 'box', x: e.clientX, y: e.clientY, vx: 0, vy: 0 };
      setBoxDraft({ x0: x, y0: y, x1: x, y1: y });
      return;
    }
    if (e.altKey) {
      const h = hoverAt(e.clientX, e.clientY);
      if (h) onPick(h);
      return;
    }
    if (erasing || iconBrushing) {
      if (p.x < 0 || p.y < 0 || p.x > graph.width || p.y > graph.height) return;
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
      drag.current = { kind: 'stroke', x: e.clientX, y: e.clientY, vx: 0, vy: 0 };
      strokeLast.current = { x: p.x, y: p.y };
      cliffLines.current = null;
      strokeDab(p.x, p.y, 'start');
      return;
    }
    if (riverMode) {
      const inside = p.x >= 0 && p.y >= 0 && p.x <= graph.width && p.y <= graph.height;
      if (riverTool === 'select') props.onSelectRiver(riverAt(shapes, p.x, p.y, 5 / viewRef.current.scale));
      else if (riverTool === 'route' && inside) {
        const map = getMap();
        const route = map && heights.current ? routeRiver(map.graph, map.land, heights.current, p.x, p.y, rivers, cliffs) : null;
        if (route) props.onAddRiver(route);
      } else if (riverTool === 'draw' && inside) {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        drag.current = { kind: 'river', x: e.clientX, y: e.clientY, vx: 0, vy: 0 };
        setDraft([[p.x, p.y]]);
      }
      return;
    }
    if (decoMode) {
      const inside = p.x >= 0 && p.y >= 0 && p.x <= graph.width && p.y <= graph.height;
      if (decoTool === 'place') {
        if (inside) props.onPlaceDeco(p.x, p.y);
        return;
      }
      const id = decorationAt(decorations, p.x, p.y);
      props.onSelectDeco(id);
      if (id) {
        const d = decorations.find((q) => q.id === id)!;
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        drag.current = { kind: 'deco', x: e.clientX, y: e.clientY, vx: 0, vy: 0, id, ox: d.x - p.x, oy: d.y - p.y };
      }
      return;
    }
    if (roadMode) {
      const inside = p.x >= 0 && p.y >= 0 && p.x <= graph.width && p.y <= graph.height;
      if (roadTool === 'select') {
        const art = deriveRoads();
        const tol = 7 / viewRef.current.scale;
        const sel = selectedRoad ? art.find((d) => d.id === selectedRoad) : undefined;
        if (sel && !sel.water && roadAt([sel], p.x, p.y, tol)) {
          // Dragging along the selected road marks a stretch of it.
          const s = roadPosition(sel, p.x, p.y);
          (e.currentTarget as Element).setPointerCapture(e.pointerId);
          drag.current = { kind: 'mark', x: e.clientX, y: e.clientY, vx: s, vy: s, id: sel.id };
          setMarking({ from: s, to: s });
        } else {
          props.onSelectRoad(roadAt(art, p.x, p.y, tol));
          props.onMarkStretch(null);
        }
      } else if (roadTool === 'polygons' && inside) {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        drag.current = { kind: 'road', x: e.clientX, y: e.clientY, vx: 0, vy: 0 };
        setDraft([[p.x, p.y]]);
      } else if (roadTool === 'freehand' && inside)
        setFreeDraft((pts) => {
          const q = pts ?? [];
          const last = q[q.length - 1];
          return last && Math.hypot(last[0] - p.x, last[1] - p.y) < graph.spacing * 0.3 ? q : [...q, [p.x, p.y]];
        });
      return;
    }
    if (nodeMode) {
      const t = itemAt(p.x, p.y);
      if (t && t.kind === 'icon' && !t.placed && t.hit) {
        // One of the app's own icons (a biome's plants, a waterfall) is taken over first, as with Select.
        const map = getMap();
        const cell = map ? cellAt(map.graph, t.hit.x, t.hit.y - t.hit.size * 0.22) : -1;
        props.onPickNode({ kind: 'icon', id: props.onAdoptIcon(t.hit, cell >= 0 ? (heights.current?.[cell] ?? 0) : 0) });
      } else props.onPickNode(t ? { kind: t.kind, id: t.id } : null);
      return;
    }
    if (textMode) {
      const inside = p.x >= 0 && p.y >= 0 && p.x <= graph.width && p.y <= graph.height;
      if (textTool === 'add') {
        if (!inside) return;
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        drag.current = { kind: 'text', x: e.clientX, y: e.clientY, vx: 0, vy: 0 };
        setDraft([[p.x, p.y]]);
        return;
      }
      const id = textAt(measureContext(), texts, p.x, p.y, graph.spacing);
      props.onSelectText(id);
      if (id) {
        const t = texts.find((q) => q.id === id)!;
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        drag.current = { kind: 'move-text', x: e.clientX, y: e.clientY, vx: 0, vy: 0, id, ox: t.x - p.x, oy: t.y - p.y };
      }
      return;
    }
    if (cliffMode) {
      const inside = p.x >= 0 && p.y >= 0 && p.x <= graph.width && p.y <= graph.height;
      if (cliffTool === 'select') props.onSelectCliff(cliffAt(graph, cliffs, p.x, p.y, 6 / viewRef.current.scale));
      else if (inside) {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        drag.current = { kind: 'cliff', x: e.clientX, y: e.clientY, vx: 0, vy: 0 };
        setDraft([[p.x, p.y]]);
      }
      return;
    }
    if (iconMode) {
      // Place: always places, on the polygon clicked (the editor rerolls or replaces an icon already
      // standing on it). Select: the icon on top under the cursor, any icon.
      if (iconTool === 'place') {
        if (p.x >= 0 && p.y >= 0 && p.x <= graph.width && p.y <= graph.height) props.onPlaceIcon(p.x, p.y);
        return;
      }
      let hit: Placement | null = null;
      // Only icons drawn at this zoom: too small to see is too small to pick.
      const scale = viewRef.current.scale;
      // As the map shows them now, even if a change (an undo, say) has not been drawn yet.
      for (const q of buildIcons()) if (q.size * scale >= minPixels(q.set) && iconHit(q, p.x, p.y)) hit = q;
      if (hit) {
        let id = hit.placed;
        if (!id) {
          const map = getMap();
          const cell = map ? cellAt(map.graph, hit.x, hit.y - hit.size * 0.22) : -1;
          id = props.onAdoptIcon(hit, cell >= 0 ? (heights.current?.[cell] ?? 0) : 0);
        }
        props.onSelectIcon(id);
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        drag.current = { kind: 'icon', x: e.clientX, y: e.clientY, vx: 0, vy: 0, id, ox: hit.x - p.x, oy: hit.y - p.y };
      } else props.onSelectIcon(null);
      return;
    }
    if (tool === 'fill') {
      painter.fill(brush, p.x, p.y);
      return;
    }
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { kind: 'paint', x: e.clientX, y: e.clientY, vx: 0, vy: 0 };
    painting.current = true;
    painter.begin(brush, p.x, p.y);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    setCursor({ x: e.clientX - r.left, y: e.clientY - r.top });
    if (nodeMode && !drag.current) {
      const p = toMap(e.clientX, e.clientY);
      const t = itemAt(p.x, p.y);
      setHoverItem(t ? { kind: t.kind, id: t.id, hit: t.hit } : null);
    }
    const h = hoverAt(e.clientX, e.clientY);
    setHoverCell(h ? h.cell : -1);
    setHoverPoint(h ? { x: h.x, y: h.y } : null);
    onHover(h);
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'stroke') {
      // Dabs close enough together to leave no gaps.
      const p = toMap(e.clientX, e.clientY);
      const last = strokeLast.current;
      if (!last) return;
      const step = Math.max(Math.max(brush.radius, graph.spacing * 0.3) * 0.35, graph.spacing * 0.3);
      const dist = Math.hypot(p.x - last.x, p.y - last.y);
      if (dist < step) return;
      const n = Math.floor(dist / step);
      for (let k = 1; k <= n; k++) strokeDab(last.x + ((p.x - last.x) * k) / n, last.y + ((p.y - last.y) * k) / n, 'move');
      strokeLast.current = { x: p.x, y: p.y };
      return;
    }
    if (d.kind === 'pan') setView((v) => clampView({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
    else if (d.kind === 'box') {
      const p = toMap(e.clientX, e.clientY);
      setBoxDraft((b) => (b ? { ...b, x1: Math.max(0, Math.min(graph.width, p.x)), y1: Math.max(0, Math.min(graph.height, p.y)) } : b));
    } else if (d.kind === 'move-text' && d.id) {
      const p = toMap(e.clientX, e.clientY);
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3) setMovingText({ id: d.id, x: p.x + (d.ox ?? 0), y: p.y + (d.oy ?? 0) });
    } else if (d.kind === 'deco' && d.id) {
      const p = toMap(e.clientX, e.clientY);
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3) setMovingDeco({ id: d.id, x: p.x + (d.ox ?? 0), y: p.y + (d.oy ?? 0) });
    } else if (d.kind === 'mark' && d.id) {
      const sel = deriveRoads().find((q) => q.id === d.id);
      if (sel) {
        const p = toMap(e.clientX, e.clientY);
        setMarking({ from: d.vx, to: roadPosition(sel, p.x, p.y) });
      }
    } else if (d.kind === 'river' || d.kind === 'cliff' || d.kind === 'text' || d.kind === 'road') {
      const p = toMap(e.clientX, e.clientY);
      setDraft((pts) => {
        if (!pts) return pts;
        const [lx, ly] = pts[pts.length - 1];
        return Math.hypot(p.x - lx, p.y - ly) < graph.spacing * 0.25 ? pts : [...pts, [Math.max(0, Math.min(graph.width, p.x)), Math.max(0, Math.min(graph.height, p.y))]];
      });
    }
    else if (d.kind === 'icon' && d.id) {
      const p = toMap(e.clientX, e.clientY);
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 3) setMoving({ id: d.id, x: p.x + (d.ox ?? 0), y: p.y + (d.oy ?? 0) });
    } else {
      const p = toMap(e.clientX, e.clientY);
      painter.move(brush, p.x, p.y);
    }
  };

  const onPointerUp = () => {
    const d = drag.current;
    if (d?.kind === 'box') {
      drag.current = null;
      const b = boxDraft;
      setBoxDraft(null);
      // A click (a box too small to see) chooses nothing.
      if (!b || Math.abs(b.x1 - b.x0) * viewRef.current.scale < 6 || Math.abs(b.y1 - b.y0) * viewRef.current.scale < 6) props.onBox?.(null);
      else props.onBox?.({ x: Math.min(b.x0, b.x1), y: Math.min(b.y0, b.y1), width: Math.abs(b.x1 - b.x0), height: Math.abs(b.y1 - b.y0) });
      return;
    }
    if (d?.kind === 'stroke') {
      if (erasing) props.onErase({ ids: [], autos: [] }, 'end');
      else props.onIconBrush([], 'end');
      strokeLast.current = null;
      cliffLines.current = null;
      drag.current = null;
      return;
    }
    if (d?.kind === 'paint') {
      painter.end();
      // The stroke is done: draw the full look (shading, waves, soft blending) again.
      painting.current = false;
      drawSettled();
    } else if (d?.kind === 'icon' && moving) {
      props.onMoveIcon(moving.id, moving.x, moving.y);
      setMoving(null);
    } else if (d?.kind === 'river' && draft) {
      // A river drawn by hand: moved onto the borders nearest the stroke; it joins a river it meets or ends near.
      let length = 0;
      for (let i = 1; i < draft.length; i++) length += Math.hypot(draft[i][0] - draft[i - 1][0], draft[i][1] - draft[i - 1][1]);
      const map = getMap();
      const path = map && length >= graph.spacing * 1.5 ? snapLine(map.graph, map.land, draft, rivers, graph.spacing * 0.6, cliffs) : null;
      if (path) props.onAddRiver(path);
      setDraft(null);
    } else if (d?.kind === 'move-text' && movingText) {
      props.onMoveText(movingText.id, movingText.x, movingText.y);
      setMovingText(null);
    } else if (d?.kind === 'text' && draft) {
      // A click adds straight text; a drag adds text along the line dragged (smoothed, its middle at the middle of the line).
      let length = 0;
      for (let i = 1; i < draft.length; i++) length += Math.hypot(draft[i][0] - draft[i - 1][0], draft[i][1] - draft[i - 1][1]);
      if (length < graph.spacing * 1.5) props.onAddText(draft[0][0], draft[0][1]);
      else {
        const run = [0];
        for (let i = 1; i < draft.length; i++) run.push(run[i - 1] + Math.hypot(draft[i][0] - draft[i - 1][0], draft[i][1] - draft[i - 1][1]));
        const at = (s: number): [number, number] => {
          let i = 1;
          while (i < draft.length - 1 && run[i] < s) i++;
          const t = (s - run[i - 1]) / (run[i] - run[i - 1] || 1);
          return [draft[i - 1][0] + (draft[i][0] - draft[i - 1][0]) * t, draft[i - 1][1] + (draft[i][1] - draft[i - 1][1]) * t];
        };
        const n = 24;
        let pts = Array.from({ length: n + 1 }, (_, k) => at((length * k) / n));
        for (let pass = 0; pass < 3; pass++) pts = pts.map((q, k) => (k === 0 || k === n ? q : [(pts[k - 1][0] + 2 * q[0] + pts[k + 1][0]) / 4, (pts[k - 1][1] + 2 * q[1] + pts[k + 1][1]) / 4]));
        const [mx, my] = at(length / 2);
        props.onAddText(mx, my, pts.map(([x, y]) => [x - mx, y - my]));
      }
      setDraft(null);
    } else if (d?.kind === 'deco' && movingDeco) {
      props.onMoveDeco(movingDeco.id, movingDeco.x, movingDeco.y);
      setMovingDeco(null);
    } else if (d?.kind === 'road' && draft) {
      // A road drawn on polygons: through the middles of the polygons the stroke passes over. A
      // maritime route: through the middles of water polygons, and along rivers.
      const land = getMap()?.land;
      const points = props.roadWater && land ? snapWaterRoute(graph, land, derive().rivers, draft) : snapRoad(graph, draft);
      if (points) props.onAddRoad(points);
      setDraft(null);
    } else if (d?.kind === 'mark') {
      // A stretch marked along the selected road; a click (no stretch) just keeps it selected.
      if (marking && Math.abs(marking.to - marking.from) >= graph.spacing * 0.6) props.onMarkStretch({ from: Math.min(marking.from, marking.to), to: Math.max(marking.from, marking.to) });
      else props.onMarkStretch(null);
      setMarking(null);
    } else if (d?.kind === 'cliff' && draft) {
      // A cliff drawn by hand: moved onto the borders nearest the stroke, the drop on its right.
      let length = 0;
      for (let i = 1; i < draft.length; i++) length += Math.hypot(draft[i][0] - draft[i - 1][0], draft[i][1] - draft[i - 1][1]);
      const map = getMap();
      const path = map && length >= graph.spacing * 1.5 ? snapCliff(map.graph, map.land, draft) : null;
      if (path) props.onAddCliff(path);
      setDraft(null);
    }
    drag.current = null;
  };

  // Until the next full drawing, move and scale the last drawing to match the current view.
  let transform: string | undefined;
  if (drawn && (drawn.x !== view.x || drawn.y !== view.y || drawn.scale !== view.scale)) {
    const k = view.scale / drawn.scale;
    transform = `translate(${view.x - k * drawn.x}px, ${view.y - k * drawn.y}px) scale(${k})`;
  }
  // Meanwhile, the picture of the whole map behind it shows round it (in the same look).
  const showWhole = !!transform && !!whole && whole.style === style;

  // What the tool works on, outlined under the cursor (Caleb): whole polygons where it paints or
  // places on polygons (a brush, the erase brushes included: every polygon it reaches, with no
  // circle, as Nortantis), the polygon edge under the cursor where it draws along borders (rivers,
  // cliffs), nothing where it works on things one at a time (text, decorations, nodes, freehand
  // roads, selecting).
  const highlight: 'brush' | 'cell' | 'edge' | null = (() => {
    if (tool === 'hand' || space) return null;
    if (erasing) return 'brush';
    if (iconMode) return iconTool === 'place' ? (props.iconBrush ? 'brush' : 'cell') : null;
    if (riverMode) return riverTool === 'draw' || riverTool === 'route' ? 'edge' : null;
    if (cliffMode) return cliffTool === 'draw' ? 'edge' : null;
    if (roadMode) return roadTool === 'polygons' ? 'cell' : null;
    if (textMode || decoMode || nodeMode || props.boxMode) return null;
    return tool === 'fill' ? 'cell' : 'brush';
  })();
  // The outline of the cell under the cursor: its wiggly edges, as the map draws them.
  const hoverShape = useMemo(() => (hoverCell < 0 || highlight !== 'cell' ? null : cellOutline(graph, noisy, hoverCell)), [hoverCell, graph, noisy, highlight]);
  // A brush: the polygons it works on, their outer edge strong and the edges between them light.
  const hoverBrush = useMemo(() => {
    if (highlight !== 'brush' || !hoverPoint) return null;
    const cells = new Set(iconBrushing ? iconCellsUnder(hoverPoint.x, hoverPoint.y) : cellsUnder(hoverPoint.x, hoverPoint.y, brush.radius));
    const line = (e: number) => {
      const q = noisy.get(e);
      let d = '';
      for (let i = 0; i < q.length; i += 2) d += `${i ? 'L' : 'M'}${(view.x + q[i] * view.scale).toFixed(1)},${(view.y + q[i + 1] * view.scale).toFixed(1)}`;
      return d;
    };
    let outer = '';
    let inner = '';
    for (const c of cells)
      for (let k = graph.cellEdgeStart[c]; k < graph.cellEdgeStart[c + 1]; k++) {
        const e = graph.cellEdges[k];
        const o = graph.edges[e * 4 + 2] === c ? graph.edges[e * 4 + 3] : graph.edges[e * 4 + 2];
        if (o >= 0 && cells.has(o)) {
          if (c < o) inner += line(e);
        } else outer += line(e);
      }
    return { outer, inner, count: cells.size };
  }, [highlight, hoverPoint, brush.radius, graph, noisy, view]); // eslint-disable-line react-hooks/exhaustive-deps
  // Rivers and cliffs: the polygon edge nearest the cursor, the one a stroke would follow.
  const hoverEdge = useMemo(() => {
    if (highlight !== 'edge' || !hoverPoint || hoverCell < 0) return null;
    const { x, y } = hoverPoint;
    let best = -1;
    let bd = Infinity;
    for (let k = graph.cellEdgeStart[hoverCell]; k < graph.cellEdgeStart[hoverCell + 1]; k++) {
      const e = graph.cellEdges[k];
      const ax = graph.vertices[graph.edges[e * 4] * 2];
      const ay = graph.vertices[graph.edges[e * 4] * 2 + 1];
      const bx = graph.vertices[graph.edges[e * 4 + 1] * 2];
      const by = graph.vertices[graph.edges[e * 4 + 1] * 2 + 1];
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(x - (ax + dx * t), y - (ay + dy * t));
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    if (best < 0) return null;
    const q = noisy.get(best);
    const pts: string[] = [];
    for (let i = 0; i < q.length; i += 2) pts.push(`${(view.x + q[i] * view.scale).toFixed(1)},${(view.y + q[i + 1] * view.scale).toFixed(1)}`);
    return pts.join(' ');
  }, [highlight, hoverPoint, hoverCell, graph, noisy, view]);
  const hoverOutline = useMemo(() => {
    if (!hoverShape) return null;
    const pts: string[] = [];
    for (let i = 0; i < hoverShape.length; i += 2) pts.push(`${(view.x + hoverShape[i] * view.scale).toFixed(1)},${(view.y + hoverShape[i + 1] * view.scale).toFixed(1)}`);
    return pts.join(' ');
  }, [hoverShape, view]);

  const selected = selectedIcon ? shownIcons.find((i) => i.id === selectedIcon) : undefined;
  // A dashed line along the selected river.
  const selectedShape = (() => {
    const r = selectedRiver ? shapes.find((q) => q.id === selectedRiver) : undefined;
    return r ? r.pts.map(([x, y]) => `${(view.x + x * view.scale).toFixed(1)},${(view.y + y * view.scale).toFixed(1)}`).join(' ') : null;
  })();
  // The selected cliff: a dashed line along its rim, with short marks on the drop side.
  const toScreen = ([x, y]: [number, number]) => `${(view.x + x * view.scale).toFixed(1)},${(view.y + y * view.scale).toFixed(1)}`;
  const dropTicks = (pts: [number, number][], every: number) => {
    let d = '';
    let run = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const len = Math.hypot(bx - ax, by - ay);
      run += len;
      if (run < every || len === 0) continue;
      run = 0;
      const mx = view.x + ((ax + bx) / 2) * view.scale;
      const my = view.y + ((ay + by) / 2) * view.scale;
      const nx = -(by - ay) / len;
      const ny = (bx - ax) / len;
      d += `M${mx.toFixed(1)},${my.toFixed(1)}L${(mx + nx * 7).toFixed(1)},${(my + ny * 7).toFixed(1)}`;
    }
    return d;
  };
  const selectedCliffLine = (() => {
    const c = selectedCliff ? cliffs.find((q) => q.id === selectedCliff) : undefined;
    if (!c || c.vertices.length < 2) return null;
    const { pts } = borderLine(graph, noisy, c.vertices);
    return { line: pts.map(toScreen).join(' '), ticks: dropTicks(pts, 14 / view.scale) };
  })();
  const draftTicks = draft && drag.current?.kind === 'cliff' && draft.length > 1 ? dropTicks(draft, 14 / view.scale) : null;
  // A dashed box around the selected icon's drawing.
  const selectedBox = (() => {
    if (!selected) return null;
    const q = placedToPlacement(selected);
    const b = iconBox(q, placementLook(q));
    const sx = view.x + q.x * view.scale;
    const sy = view.y + q.y * view.scale;
    return { left: sx + b.left * view.scale, top: sy + b.top * view.scale, width: b.width * view.scale, height: b.height * view.scale };
  })();
  // Nodes mode: an outline around the icon or text under the cursor and the one picked, and a mark on each node.
  const outlineOf = (t: { kind: 'icon' | 'text'; id: string; hit?: Placement | null } | null): string | null => {
    if (!t) return null;
    if (t.kind === 'text') {
      const x = shownTexts.find((q) => q.id === t.id);
      return x ? textOutline(measureContext(), x, graph.spacing).map(toScreen).join(' ') : null;
    }
    const placedIcon = shownIcons.find((i) => i.id === t.id);
    const q = placedIcon ? placedToPlacement(placedIcon) : t.hit;
    if (!q) return null;
    const b = iconBox(q, placementLook(q));
    const corners: [number, number][] = [[q.x + b.left, q.y + b.top], [q.x + b.left + b.width, q.y + b.top], [q.x + b.left + b.width, q.y + b.top + b.height], [q.x + b.left, q.y + b.top + b.height]];
    return corners.map(toScreen).join(' ');
  };
  const hoverNodeLine = nodeMode ? outlineOf(hoverItem) : null;
  const pickedNodeLine = nodeMode ? outlineOf(selectedNode) : null;
  // Node marks: at an icon's foot; under a text's middle, clear of its letters.
  const underText = (t: MapText): [number, number] => {
    const o = textOutline(measureContext(), t, graph.spacing);
    if (t.curve && o.length === 26) return o[19];
    return [(o[2][0] + o[3][0]) / 2, (o[2][1] + o[3][1]) / 2];
  };
  const nodeMarks = nodeMode
    ? [...shownIcons.filter((i) => i.entry).map((i) => [i.x, i.y] as [number, number]), ...shownTexts.filter((t) => t.entry).map(underText)].map(([x, y]) => ({ x: view.x + x * view.scale, y: view.y + y * view.scale }))
    : [];
  const panning = tool === 'hand' || space;
  // A brush (painting, the icon brush, erasing) is shown by the polygons it works on, outlined, with no circle (Caleb, as Nortantis); the pointer is a crosshair.
  const showBrush = cursor && !panning && !error && !props.boxMode && (erasing || iconBrushing || (!iconMode && !riverMode && !cliffMode && !roadMode && !decoMode && !textMode && !nodeMode && tool === 'brush'));
  // The selected road (a dashed line along it), the stretch marked on it, and a freehand road being clicked out.
  const selectedRoadArt = roadMode && selectedRoad ? deriveRoads().find((d) => d.id === selectedRoad) : undefined;
  const selectedRoadLine = selectedRoadArt ? selectedRoadArt.line.map(([x, y]) => toScreen([x, y])).join(' ') : null;
  const markShown = marking ?? markedStretch;
  // The selected decoration: a dashed box around it.
  const selectedDecoBox = (() => {
    const d = decoMode && selectedDeco ? shownDecos.find((q) => q.id === selectedDeco) : undefined;
    if (!d) return null;
    const b = decorationBox(d);
    return ([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]] as [number, number][]).map(toScreen).join(' ');
  })();
  const markedLine = selectedRoadArt && markShown ? roadLineBetween(selectedRoadArt, markShown.from, markShown.to).map(toScreen).join(' ') : null;
  // The selected text: a dashed line around it.
  const selectedTextLine = (() => {
    const t = selectedText ? shownTexts.find((q) => q.id === selectedText) : undefined;
    return t ? textOutline(measureContext(), t, graph.spacing).map(toScreen).join(' ') : null;
  })();

  // A regional map's box, being dragged or chosen, with its size in km.
  const areaShown = (() => {
    if (!props.boxMode) return null;
    const b = boxDraft ? { x: Math.min(boxDraft.x0, boxDraft.x1), y: Math.min(boxDraft.y0, boxDraft.y1), width: Math.abs(boxDraft.x1 - boxDraft.x0), height: Math.abs(boxDraft.y1 - boxDraft.y0) } : props.areaBox;
    if (!b) return null;
    const km = (u: number) => {
      const v = u * kmPerUnit;
      return v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(1);
    };
    return { l: view.x + b.x * view.scale, t: view.y + b.y * view.scale, w: b.width * view.scale, h: b.height * view.scale, label: `${km(b.width)} × ${km(b.height)} km` };
  })();
  const boxSize = { w: box.current?.clientWidth ?? 0, h: box.current?.clientHeight ?? 0 };

  return (
    <div
      ref={box}
      className="relative h-full w-full touch-none overflow-hidden select-none"
      style={{
        cursor: panning ? (drag.current?.kind === 'pan' ? 'grabbing' : 'grab') : showBrush || props.boxMode ? 'crosshair' : decoMode ? (decoTool === 'place' ? 'copy' : drag.current?.kind === 'deco' ? 'grabbing' : 'default') : roadMode ? (roadTool === 'select' ? 'default' : 'crosshair') : riverMode ? (riverTool === 'select' ? 'default' : 'crosshair') : cliffMode ? (cliffTool === 'select' ? 'default' : 'crosshair') : textMode ? (textTool === 'select' ? (drag.current?.kind === 'move-text' ? 'grabbing' : 'default') : 'text') : nodeMode ? (hoverItem ? 'pointer' : 'default') : iconMode ? (drag.current?.kind === 'icon' ? 'grabbing' : iconTool === 'select' ? 'default' : 'copy') : tool === 'fill' ? 'cell' : 'crosshair',
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={() => finishFreehand()}
      onPointerLeave={() => {
        setCursor(null);
        setHoverCell(-1);
        setHoverPoint(null);
        onHover(null);
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <canvas
        ref={backdrop}
        className="pointer-events-none absolute top-0 left-0 origin-top-left"
        data-testid="map-backdrop"
        data-look={whole?.style}
        style={{
          width: whole ? (bounds?.width ?? graph.width) * whole.scale : 0,
          height: whole ? (bounds?.height ?? graph.height) * whole.scale : 0,
          transform: whole ? `translate(${view.x + (bounds?.x ?? 0) * view.scale}px, ${view.y + (bounds?.y ?? 0) * view.scale}px) scale(${view.scale / whole.scale})` : undefined,
          visibility: showWhole ? 'visible' : 'hidden',
        }}
      />
      <canvas ref={canvas} className="pointer-events-none absolute inset-0 h-full w-full origin-top-left" style={{ transform }} />
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        {areaShown && (
          <g data-testid="area-box">
            <path d={`M0,0H${boxSize.w}V${boxSize.h}H0Z M${areaShown.l},${areaShown.t}h${areaShown.w}v${areaShown.h}h${-areaShown.w}Z`} fill="#002657" fillOpacity={0.28} fillRule="evenodd" />
            <rect x={areaShown.l} y={areaShown.t} width={areaShown.w} height={areaShown.h} fill="none" stroke="#fffaf0" strokeWidth={3} />
            <rect x={areaShown.l} y={areaShown.t} width={areaShown.w} height={areaShown.h} fill="none" stroke="#002657" strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={areaShown.l + 6} y={areaShown.t - 8} fill="#002657" stroke="#fffaf0" strokeWidth={4} paintOrder="stroke" fontSize={13} fontWeight={600} data-testid="area-size">
              {areaShown.label}
            </text>
          </g>
        )}
        {hoverOutline && <polygon points={hoverOutline} fill="none" stroke="#fc3f3f" strokeWidth={1.6} strokeLinejoin="round" data-testid="hover-cell" />}
        {hoverBrush && (
          <g data-testid="hover-cells" data-count={hoverBrush.count}>
            <path d={hoverBrush.inner} fill="none" stroke="#fc3f3f" strokeOpacity={0.4} strokeWidth={1} strokeLinejoin="round" />
            <path d={hoverBrush.outer} fill="none" stroke="#fc3f3f" strokeWidth={1.6} strokeLinejoin="round" />
          </g>
        )}
        {hoverEdge && <polyline points={hoverEdge} fill="none" stroke="#fc3f3f" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" data-testid="hover-edge" />}
        {draft && draft.length > 1 && (
          <polyline points={draft.map(([x, y]) => `${(view.x + x * view.scale).toFixed(1)},${(view.y + y * view.scale).toFixed(1)}`).join(' ')} fill="none" stroke="#002657" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" data-testid="river-draft" />
        )}
        {selectedDecoBox && <polygon points={selectedDecoBox} fill="none" stroke="#002657" strokeWidth={1.5} strokeDasharray="5 4" data-testid="selected-decoration" />}
        {selectedRoadLine && <polyline points={selectedRoadLine} fill="none" stroke="#002657" strokeWidth={1.5} strokeDasharray="5 4" strokeLinecap="round" data-testid="selected-road" />}
        {markedLine && <polyline points={markedLine} fill="none" stroke="#fc3f3f" strokeOpacity={0.55} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" data-testid="marked-stretch" />}
        {freeDraft && (
          <>
            <polyline points={[...freeDraft.map(toScreen), ...(cursor ? [`${cursor.x.toFixed(1)},${cursor.y.toFixed(1)}`] : [])].join(' ')} fill="none" stroke="#002657" strokeWidth={2} strokeDasharray="6 4" strokeLinecap="round" strokeLinejoin="round" data-testid="road-draft" />
            {freeDraft.map((q, i) => {
              const [x, y] = toScreen(q).split(',').map(Number);
              return <circle key={i} cx={x} cy={y} r={4} fill="#fffaf0" stroke="#002657" strokeWidth={1.5} data-testid="road-point" />;
            })}
          </>
        )}
        {draftTicks && <path d={draftTicks} fill="none" stroke="#002657" strokeWidth={2} strokeLinecap="round" data-testid="cliff-draft-drop" />}
        {hoverNodeLine && <polygon points={hoverNodeLine} fill="none" stroke="#fc3f3f" strokeWidth={1.5} strokeDasharray="4 3" data-testid="hover-node" />}
        {pickedNodeLine && <polygon points={pickedNodeLine} fill="none" stroke="#002657" strokeWidth={1.8} strokeDasharray="5 4" data-testid="picked-node" />}
        {nodeMarks.map((m, i) => (
          <circle key={i} cx={m.x} cy={m.y} r={5} fill="#002657" stroke="#fffaf0" strokeWidth={2} data-testid="node-mark" />
        ))}
        {selectedTextLine && <polygon points={selectedTextLine} fill="none" stroke="#002657" strokeWidth={1.5} strokeDasharray="5 4" data-testid="selected-text" />}
        {selectedCliffLine && (
          <>
            <polyline points={selectedCliffLine.line} fill="none" stroke="#002657" strokeWidth={1.5} strokeDasharray="5 4" strokeLinecap="round" data-testid="selected-cliff" />
            <path d={selectedCliffLine.ticks} fill="none" stroke="#002657" strokeWidth={1.5} strokeLinecap="round" />
          </>
        )}
        {selectedShape && (
          <polyline points={selectedShape} fill="none" stroke="#002657" strokeWidth={1.5} strokeDasharray="5 4" strokeLinecap="round" data-testid="selected-river" />
        )}
        {selectedBox && (
          <rect
            x={selectedBox.left}
            y={selectedBox.top}
            width={selectedBox.width}
            height={selectedBox.height}
            fill="none"
            stroke="#002657"
            strokeWidth={1.5}
            strokeDasharray="5 4"
            data-testid="selected-icon"
          />
        )}
      </svg>
      {error && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <p className="flex max-w-md items-start gap-2 rounded-xl border border-warn/35 bg-surface p-4 text-sm text-warn shadow-pop">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {error}
          </p>
        </div>
      )}
    </div>
  );
}

