import { NO_BIOME_COLOR, type SlotLook } from './biomes';
import { addCell, cellShapes, type CellShapes } from './cells';
import type { Coast } from './coast';
import type { Graph } from './graph';
import { beginIconFrame, flush, iconSprite, minPixels, placementLook, warmSprite, type IconStyle, type Placement } from './icons';
import type { NoisyEdges } from './noisy';
import type { RiverShape } from './rivers';
import { HATCH_TIERS, type CliffDrawing } from './cliffs';
import { RANGE_HATCH_TIERS, rangeColors, type RangeDrawing, type RangePeak } from './ranges';
import { drawTexts } from './text';
import type { RoadDrawing } from './roads';
import { drawDecorations } from './decorations';
import type { RegionDrawing } from './regions';
import type { Decoration } from '../world/types';
import type { MapText } from '../world/types';
import { PAPER_TILE_PIXELS, PAPER_TILE_UNITS, paperTexture } from './paper';

// Draws the map with the browser's 2D canvas, in map units, in one of two looks:
//
// Fantasy atlas (Stage 2, matched to Caleb's own Nortantis map in Stage 4): parchment;
//   a pale sea and darker olive-tan land; land darkened in a band just inside the coast,
//   a thin shadow just off it; an inked coastline; icons in ink; a frame.
// Painterly (Stage 3): a blue sea, lighter along the coast; land in its biome colors,
//   blended softly into each other; a soft coastline; biome icons in color; the paper's
//   texture showing through, like paint on paper; a frame.
//
// Sizes are in map units (the map's long side is 1000), so the look scales like a
// printed map when zooming. Thin lines never get thinner than about one screen pixel.

/** Where the map is on screen: map point (mx, my) is at (x + mx * scale, y + my * scale) CSS pixels. */
export interface View {
  x: number;
  y: number;
  scale: number;
}

export type MapStyle = IconStyle;

export const ATLAS = {
  ink: '#3b2f22',
  /** A river's water between its ink banks: the sea's tone over the paper. */
  riverWater: '#dccbaa',
  /**
   * Multiplied over the paper. Matched to Caleb's own Nortantis map: the sea pale (about
   * #d8c5a6 there) and the land a darker olive tan (about #b7a97e).
   */
  sea: '#ece6e4',
  land: '#c8c6ae',
  /** A thin shadow just off the coast, and a darker band just inside it. In map units. */
  seaShade: 'rgba(70, 56, 36, 0.3)',
  seaShadeWidth: 3,
  seaShadeBlur: 0.8,
  landShade: 'rgba(78, 62, 36, 0.45)',
  landShadeWidth: 10,
  landShadeBlur: 2.2,
  coastInk: 0.75,
  frame: 1.4,
};

/** Map text: the ink, and the soft edge behind it. */
const ATLAS_TEXT = { ink: '#2a241c', edge: 'rgba(240, 228, 200, 0.42)' };
const PAINTERLY_TEXT = { ink: '#2e2618', edge: 'rgba(250, 240, 215, 0.55)' };

export const PAINTERLY = {
  /** Roads: the line, a bridge's deck and a fortified road's stone. */
  road: '#6a4428',
  roadInk: '#4a3826',
  bridge: '#dccdb0',
  ledge: '#cdbf9c',
  /** A cliff's rock face, darker toward its rim, and its ink. */
  cliffFace: '#b3a383',
  cliffShade: 'rgba(62, 52, 38, 0.2)',
  cliffInk: '#3e3426',
  /** A waterfall's water, lighter than the sea's blue. */
  fallWater: '#cfe3ee',
  /** A river's banks; its water is the sea's blue. */
  riverBank: 'rgba(38, 56, 72, 0.75)',
  /** Open sea, and the lighter water along the coast (Caleb: blue on the painterly map). */
  sea: '#7ea6c6',
  shallows: 'rgba(196, 222, 236, 0.55)',
  shallowsWidth: 14,
  shallowsBlur: 5,
  coast: 'rgba(38, 56, 72, 0.7)',
  coastLine: 0.55,
  /** How soft the edges between biome colors are, in map units. */
  blend: 2.4,
  /** How strongly the paper texture shows through (multiplied). */
  paper: 0.45,
  frame: 1.4,
  frameColor: '#2f3a44',
};

/** The painterly land colors, one per cell, kept in a picture that is repainted only where land or biomes change. */
const FIELD_PER_UNIT = 2;
/** How long drawing must have paused before the look not shown is got ready in idle time. */
const WARM_AFTER_MS = 400;
/** The longest stretch of getting ready at a time, in milliseconds. */
const WARM_SLICE_MS = 10;
/** While zooming: the longest wait for idle time before a stretch of getting the icons ready is done anyway. */
const PREPARE_WAIT_MS = 4;

const looksKeyOf = (scene: Scene) => scene.looks.map((l) => (l ? l.color : '')).join(',');

/** A cell's color in the field picture: land in its biome's color; water next to land takes that land's color, so blending never pulls a pale fringe into the coast. */
function fieldColor(g: Graph, looks: (SlotLook | null)[], land: Uint8Array, biome: Uint8Array) {
  return (c: number) => {
    if (land[c]) return looks[biome[c]]?.color ?? NO_BIOME_COLOR;
    for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1]; k++) {
      const e = g.cellEdges[k];
      const n = g.edges[e * 4 + 2] === c ? g.edges[e * 4 + 3] : g.edges[e * 4 + 2];
      if (n >= 0 && land[n]) return looks[biome[n]]?.color ?? NO_BIOME_COLOR;
    }
    return NO_BIOME_COLOR;
  };
}

/** How many cells of one color the field picture is painted with at a time. */
const FIELD_BATCH = 200;

/**
 * The full paint of the field picture, in the order it is painted: each color's cells (in the
 * order the colors first appear), a few hundred at a time. Painting it all at once and painting
 * it in idle time go through the same batches, so both give exactly the same picture.
 */
function fieldBatches(g: Graph, colorOf: (c: number) => string) {
  const groups = new Map<string, number[]>();
  for (let c = 0; c < g.cellCount; c++) {
    const color = colorOf(c);
    if (color === NO_BIOME_COLOR) continue;
    let cells = groups.get(color);
    if (!cells) groups.set(color, (cells = []));
    cells.push(c);
  }
  const out: { color: string; cells: number[] }[] = [];
  for (const [color, cells] of groups) for (let i = 0; i < cells.length; i += FIELD_BATCH) out.push({ color, cells: cells.slice(i, i + FIELD_BATCH) });
  return out;
}

/** Paints cells in their colors on the field picture (set to draw in map units). */
function paintField(f: CanvasRenderingContext2D, shapes: CellShapes, cells: Iterable<number>, colorOf: (c: number) => string) {
  const paths = new Map<string, Path2D>();
  for (const c of cells) {
    const color = colorOf(c);
    let p = paths.get(color);
    if (!p) paths.set(color, (p = new Path2D()));
    addCell(p, shapes, c);
  }
  for (const [color, p] of paths) {
    f.fillStyle = color;
    f.fill(p);
    // A hairline of the same color closes tiny gaps between neighboring cells.
    f.strokeStyle = color;
    f.lineWidth = 0.6;
    f.stroke(p);
  }
}

/** Mountains on the atlas: washes over the land's own paper and tint (the lower slopes, a peak's foot and its shaded face darker), and the hatching's ink. */
const RANGE_ATLAS = { ground: 'rgba(96, 76, 46, 0.1)', shade: 'rgba(96, 76, 46, 0.3)', foot: 'rgba(110, 90, 58, 0.12)', hatch: 'rgba(59, 47, 34, 0.7)' };

/** Everything the renderer needs to draw a map. */
export interface Scene {
  graph: Graph;
  land: Uint8Array;
  biome: Uint8Array;
  coast: Coast | null;
  looks: (SlotLook | null)[];
  /** All icons to draw (biome plants, the app's hills and mountains, icons placed by hand), sorted top to bottom. */
  icons: Placement[];
  /** Final elevation per cell, in meters (Stage 4). */
  heights: Int16Array;
  /** Draw the elevation overlay (height colors and contour lines). */
  overlay: boolean;
  rivers: RiverShape[];
  /** The cliffs (along polygon borders), north first. */
  cliffs: CliffDrawing[];
  /** Mountain areas drawn as ranges (regional maps, format 14). */
  mountains?: RangeDrawing | null;
  /** Text on the map (Stage 8), drawn over everything else. */
  texts?: MapText[];
  /** Roads (Stage 8), as drawn. */
  roads?: RoadDrawing[];
  /** Region overlays shown (Stage 9), nations first. */
  regions?: RegionDrawing[];
  /** Decorations (Stage 8), over the icons and under the text; kmPerUnit measures the scale bars. */
  decorations?: { list: Decoration[]; kmPerUnit: number };
  noisy: NoisyEdges;
}

/**
 * The elevation overlay: land colored by height (covering the biome colors while it is on,
 * so it cannot be mistaken for them), and a contour line every `contour` meters (heavier
 * every `contourMajor`). The key under the map shows the same stops.
 */
export const OVERLAY = {
  stops: [
    [0, '#4f8c6c'],
    [250, '#8db87c'],
    [600, '#d9d58f'],
    [1000, '#e8bb76'],
    [1500, '#cf8d55'],
    [2500, '#9a6447'],
    [3500, '#7d6a64'],
    [5000, '#f3f1ed'],
  ] as [number, string][],
  alpha: 0.94,
  blend: 1.6,
  contour: 250,
  contourMajor: 1000,
  line: 'rgba(60, 38, 20, 0.6)',
  /** How solid the icons are drawn over the overlay. */
  iconAlpha: 0.5,
};

function heightColor(h: number) {
  const stops = OVERLAY.stops;
  if (h <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (h > stops[i][0]) continue;
    const [h0, c0] = stops[i - 1];
    const [h1, c1] = stops[i];
    const t = (h - h0) / (h1 - h0);
    const a = parseInt(c0.slice(1), 16);
    const b = parseInt(c1.slice(1), 16);
    const mix = (shift: number) => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t);
    return `rgb(${mix(16)}, ${mix(8)}, ${mix(0)})`;
  }
  return stops[stops.length - 1][1];
}

export function polyPath(path: Path2D, pts: Float32Array, close: boolean) {
  if (pts.length < 4) return;
  path.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i], pts[i + 1]);
  if (close) path.closePath();
}

export class MapRenderer {
  private ctx: CanvasRenderingContext2D;
  private layer = document.createElement('canvas');
  private lctx: CanvasRenderingContext2D;
  private field = document.createElement('canvas');
  private fieldState: { graph: Graph; looksKey: string; land: Uint8Array; biome: Uint8Array } | null = null;
  private heightField = document.createElement('canvas');
  private heightState: { graph: Graph; land: Uint8Array; heights: Int16Array } | null = null;
  private contours: { heights: Int16Array; land: Uint8Array; minor: Path2D; major: Path2D } | null = null;
  private pattern: CanvasPattern | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.lctx = this.layer.getContext('2d')!;
  }

  /** Drawing a picture to save (`pixels` given): every icon's sprite is made before it is drawn. */
  private whole = false;

  /**
   * Draws the whole visible map. `quick` leaves out the blurred shading and the
   * soft blending, for drawing while a brush stroke is under way. `pixels` draws at that size,
   * `dpr` pixels (1 if not given) to a unit of the view, instead of the canvas's size on screen
   * (exporting the map, the picture of the whole map).
   */
  draw(view: View, scene: Scene, style: MapStyle, quick = false, pixels?: { width: number; height: number; dpr?: number }) {
    this.whole = !!pixels;
    const dpr = pixels ? (pixels.dpr ?? 1) : window.devicePixelRatio || 1;
    const cw = pixels ? pixels.width : Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    const ch = pixels ? pixels.height : Math.max(1, Math.round(this.canvas.clientHeight * dpr));
    for (const c of [this.canvas, this.layer])
      if (c.width !== cw || c.height !== ch) {
        c.width = cw;
        c.height = ch;
      }
    const ctx = this.ctx;
    const g = scene.graph;
    const s = view.scale * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);

    const land = new Path2D();
    const shore = new Path2D();
    if (scene.coast) {
      for (const f of scene.coast.fill) polyPath(land, f, true);
      for (const l of scene.coast.lines) polyPath(shore, l.pts, l.closed);
    }
    const sea = new Path2D();
    sea.rect(0, 0, g.width, g.height);
    sea.addPath(land);

    ctx.save();
    const rect = new Path2D();
    rect.rect(0, 0, g.width, g.height);
    ctx.clip(rect);
    if (style === 'atlas') this.drawAtlas(view, dpr, scene, land, shore, sea, quick);
    else this.drawPainterly(view, dpr, scene, land, shore, sea, quick);
    ctx.restore();

    if (scene.overlay) {
      ctx.save();
      ctx.clip(rect);
      this.drawOverlay(view, dpr, scene, land);
      ctx.restore();
    }

    if (scene.regions?.length) {
      ctx.save();
      ctx.clip(land, 'evenodd');
      this.drawRegions(ctx, view, dpr, scene, style);
      ctx.restore();
    }

    if (scene.rivers.length) {
      // Rivers stop at the shore: they are drawn on land only (so also not across a lake).
      ctx.save();
      ctx.clip(land, 'evenodd');
      this.drawRivers(ctx, view, dpr, scene, style);
      ctx.restore();
    }

    if (scene.mountains?.count) {
      ctx.save();
      ctx.clip(rect);
      this.drawRanges(ctx, view, dpr, scene, style);
      ctx.restore();
    }

    if (scene.roads?.length) {
      ctx.save();
      ctx.clip(rect);
      this.drawRoads(ctx, view, dpr, scene, style);
      ctx.restore();
    }

    this.drawIcons(view, dpr, scene, style, quick);

    // Decorations over the icons.
    if (scene.decorations?.list.length) {
      ctx.save();
      ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
      ctx.clip(rect);
      drawDecorations(ctx, scene.decorations.list, scene.decorations.kmPerUnit, style, s);
      ctx.restore();
    }

    // Text over everything, with a soft paper-colored edge so it reads over icons.
    if (scene.texts?.length) {
      ctx.save();
      ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
      ctx.clip(rect);
      drawTexts(ctx, scene.texts, g.spacing, style === 'atlas' ? ATLAS_TEXT : PAINTERLY_TEXT, s);
      ctx.restore();
    }

    // Frame.
    ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
    ctx.strokeStyle = style === 'atlas' ? ATLAS.ink : PAINTERLY.frameColor;
    ctx.lineWidth = Math.max(ATLAS.frame, 1.5 / s);
    ctx.strokeRect(0, 0, g.width, g.height);
  }

  private paper(ctx: CanvasRenderingContext2D) {
    if (!this.pattern) this.pattern = ctx.createPattern(paperTexture(), 'repeat');
    if (!this.pattern) return '#efe3c4';
    this.pattern.setTransform(new DOMMatrix().scaleSelf(PAPER_TILE_UNITS / PAPER_TILE_PIXELS));
    return this.pattern;
  }

  private drawAtlas(view: View, dpr: number, scene: Scene, land: Path2D, shore: Path2D, sea: Path2D, quick: boolean) {
    const ctx = this.ctx;
    const g = scene.graph;
    const s = view.scale * dpr;
    ctx.fillStyle = this.paper(ctx);
    ctx.fillRect(0, 0, g.width, g.height);

    // Sea: a pale tint, and a thin shadow just off the coast.
    ctx.save();
    ctx.clip(sea, 'evenodd');
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = ATLAS.sea;
    ctx.fillRect(0, 0, g.width, g.height);
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (!quick) {
      ctx.filter = `blur(${ATLAS.seaShadeBlur * s}px)`;
      ctx.strokeStyle = ATLAS.seaShade;
      ctx.lineWidth = ATLAS.seaShadeWidth;
      ctx.stroke(shore);
      ctx.filter = 'none';
    }
    ctx.restore();

    // Land: a darker olive-tan tint, darker still in a band just inside the coast.
    ctx.save();
    ctx.clip(land, 'evenodd');
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = ATLAS.land;
    ctx.fillRect(0, 0, g.width, g.height);
    ctx.globalCompositeOperation = 'source-over';
    if (!quick) {
      ctx.lineJoin = 'round';
      ctx.filter = `blur(${ATLAS.landShadeBlur * s}px)`;
      ctx.strokeStyle = ATLAS.landShade;
      ctx.lineWidth = ATLAS.landShadeWidth;
      ctx.stroke(shore);
      ctx.filter = 'none';
    }
    ctx.restore();

    // Ink.
    ctx.strokeStyle = ATLAS.ink;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(ATLAS.coastInk, 1.1 / s);
    ctx.stroke(shore);
  }

  private drawPainterly(view: View, dpr: number, scene: Scene, land: Path2D, shore: Path2D, sea: Path2D, quick: boolean) {
    const ctx = this.ctx;
    const g = scene.graph;
    const s = view.scale * dpr;

    // Sea: blue, lighter along the coast.
    ctx.save();
    ctx.clip(sea, 'evenodd');
    ctx.fillStyle = PAINTERLY.sea;
    ctx.fillRect(0, 0, g.width, g.height);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (!quick) ctx.filter = `blur(${PAINTERLY.shallowsBlur * s}px)`;
    ctx.strokeStyle = PAINTERLY.shallows;
    ctx.lineWidth = PAINTERLY.shallowsWidth;
    ctx.stroke(shore);
    ctx.filter = 'none';
    ctx.restore();

    // Land: biome colors, blended softly.
    this.updateField(scene);
    ctx.save();
    ctx.clip(land, 'evenodd');
    if (!quick) ctx.filter = `blur(${PAINTERLY.blend * s}px)`;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.field, 0, 0, g.width, g.height);
    ctx.filter = 'none';
    ctx.restore();

    // Paper texture through the paint.
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = PAINTERLY.paper;
    ctx.fillStyle = this.paper(ctx);
    ctx.fillRect(0, 0, g.width, g.height);
    ctx.restore();

    // Coastline.
    ctx.strokeStyle = PAINTERLY.coast;
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(PAINTERLY.coastLine, 1 / s);
    ctx.stroke(shore);
  }

  /** Whether the field picture was fully painted for this graph, these colors and this size (it may still lack cells changed since). */
  private fieldCurrent(scene: Scene) {
    const g = scene.graph;
    const st = this.fieldState;
    return !!st && st.graph === g && st.looksKey === looksKeyOf(scene) && this.field.width === Math.ceil(g.width * FIELD_PER_UNIT) && this.field.height === Math.ceil(g.height * FIELD_PER_UNIT);
  }

  /** Clears the field picture for a full paint (stopping one being done in idle time), set to draw in map units. */
  private startField(g: Graph) {
    this.fieldGen++;
    this.fieldState = null;
    this.field.width = Math.ceil(g.width * FIELD_PER_UNIT);
    this.field.height = Math.ceil(g.height * FIELD_PER_UNIT);
    const f = this.field.getContext('2d')!;
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.fillStyle = NO_BIOME_COLOR;
    f.fillRect(0, 0, this.field.width, this.field.height);
    f.setTransform(FIELD_PER_UNIT, 0, 0, FIELD_PER_UNIT, 0, 0);
    return f;
  }

  /**
   * Keeps the field picture (each cell in its painterly color) up to date. After the first
   * full paint, only cells whose land or biome changed are repainted, with their
   * neighbors, so painting stays quick. Colors changing means a full repaint.
   */
  private updateField(scene: Scene) {
    const g = scene.graph;
    const shapes = cellShapes(g);
    const colorOf = fieldColor(g, scene.looks, scene.land, scene.biome);
    if (!this.fieldCurrent(scene)) {
      const f = this.startField(g);
      for (const b of fieldBatches(g, colorOf)) paintField(f, shapes, b.cells, () => b.color);
      this.fieldState = { graph: g, looksKey: looksKeyOf(scene), land: scene.land.slice(), biome: scene.biome.slice() };
      return;
    }
    const st = this.fieldState!;
    const affected = new Set<number>();
    for (let c = 0; c < g.cellCount; c++) {
      if (st.land[c] === scene.land[c] && st.biome[c] === scene.biome[c]) continue;
      st.land[c] = scene.land[c];
      st.biome[c] = scene.biome[c];
      affected.add(c);
      for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1]; k++) {
        const e = g.cellEdges[k];
        const n = g.edges[e * 4 + 2] === c ? g.edges[e * 4 + 3] : g.edges[e * 4 + 2];
        if (n >= 0) affected.add(n);
      }
    }
    if (affected.size) {
      const f = this.field.getContext('2d')!;
      f.setTransform(FIELD_PER_UNIT, 0, 0, FIELD_PER_UNIT, 0, 0);
      paintField(f, shapes, affected, colorOf);
    }
  }

  // ---------------------------------------------------------------- getting ready in idle time

  /** Counts full paints of the field picture, so one being done in idle time stops when a drawing paints it first. */
  private fieldGen = 0;
  /** What is left to get ready: each step does a little and says whether it is finished. */
  private warmSteps: ((d: IdleDeadline) => boolean)[] = [];
  private warmTimer = 0;
  private warmIdle = 0;

  /**
   * Gets ready, while the browser is idle, for drawing this view in look `style` (the look not
   * shown): the painterly land colors, and every visible icon's drawing at the size this view
   * shows it. Switching looks then draws about as quickly as any other drawing (Caleb: the first
   * painterly drawing took 420 ms). Starts once drawing has paused; asking again replaces what
   * was asked before. Nothing on the screen changes.
   */
  warm(view: View, scene: Scene, style: MapStyle) {
    this.stopWarm();
    this.warmTimer = window.setTimeout(() => {
      this.warmTimer = 0;
      const steps: ((d: IdleDeadline) => boolean)[] = [];
      if (style === 'painterly') steps.push(this.warmField(scene));
      steps.push(this.warmIcons(view, scene, style));
      this.runSteps(steps);
    }, WARM_AFTER_MS);
  }

  /**
   * While zooming: makes the drawings of the icons in this view at the sizes it shows them, in
   * look `style` (the look shown), in idle time from now on, so the drawing made once zooming
   * stops has them all (Caleb: icons were drawn from another size first, then sharpened a moment
   * later). Replaces what was being got ready.
   */
  prepare(view: View, scene: Scene, style: MapStyle) {
    this.stopWarm();
    this.runSteps([this.warmIcons(view, scene, style)], PREPARE_WAIT_MS);
  }

  /**
   * Does `steps` in short slices of idle time, one after another. With `wait`, a slice is done
   * after at most that long even when the browser offers no idle time: right after a turn of the
   * wheel, Chrome was found to offer none for about 200 ms.
   */
  private runSteps(steps: ((d: IdleDeadline) => boolean)[], wait?: number) {
    this.warmSteps = steps;
    const ask = () => (this.warmIdle = requestIdleCallback(step, wait ? { timeout: wait } : undefined));
    const step = (idle: IdleDeadline) => {
      this.warmIdle = 0;
      // A short slice of the idle time, so a click or key press meanwhile is answered at once.
      const ends = performance.now() + WARM_SLICE_MS;
      const d = { timeRemaining: () => Math.min(idle.didTimeout ? Infinity : idle.timeRemaining(), ends - performance.now()) } as IdleDeadline;
      while (this.warmSteps.length && d.timeRemaining() > 0) if (this.warmSteps[0](d)) this.warmSteps.shift();
      if (this.warmSteps.length) ask();
    };
    ask();
  }

  /**
   * Draws the whole map on `target`, `scale` CSS pixels to a unit, at the screen's pixels: the
   * picture kept behind the map and shown while it is zoomed out or moved, until it is drawn
   * again (Caleb: zooming out showed nothing round the last drawing). Drawn as the screen would
   * draw it at that zoom (the same icons left out as too small). It uses what this renderer keeps
   * between drawings (the land colors, the heights); every icon's drawing is made first, as for a
   * saved image. It has a layer for its icons of its own, so the screen's is not made another
   * size and back each time.
   */
  drawWhole(target: HTMLCanvasElement, scene: Scene, style: MapStyle, scale: number) {
    const g = scene.graph;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(g.width * scale * dpr));
    const height = Math.max(1, Math.round(g.height * scale * dpr));
    const { canvas, ctx, layer, lctx } = this;
    this.wholeLayer ??= document.createElement('canvas');
    this.canvas = target;
    this.ctx = target.getContext('2d')!;
    this.layer = this.wholeLayer;
    this.lctx = this.wholeLayer.getContext('2d')!;
    this.behind = true;
    try {
      this.draw({ x: 0, y: 0, scale }, scene, style, false, { width, height, dpr });
    } finally {
      this.canvas = canvas;
      this.ctx = ctx;
      this.layer = layer;
      this.lctx = lctx;
      this.behind = false;
    }
  }

  /** The icons' layer for drawing the whole map behind the screen's (made when first needed). */
  private wholeLayer: HTMLCanvasElement | null = null;
  /** True while drawing the picture of the whole map: its sprites count as used in the screen's last frame. */
  private behind = false;

  /** Stops getting ready (a new view, or the map closed). */
  stopWarm() {
    window.clearTimeout(this.warmTimer);
    if (this.warmIdle) cancelIdleCallback(this.warmIdle);
    this.warmTimer = this.warmIdle = 0;
    this.warmSteps = [];
  }

  /** The field picture, painted a part at a time from the map as it is now (changes made meanwhile are painted by the next drawing). */
  private warmField(scene: Scene) {
    if (this.fieldCurrent(scene))
      return () => {
        this.updateField(scene);
        flush(this.field);
        return true;
      };
    const g = scene.graph;
    const shapes = cellShapes(g);
    const land = scene.land.slice();
    const biome = scene.biome.slice();
    const looksKey = looksKeyOf(scene);
    let batches: { color: string; cells: number[] }[] | null = null;
    let gen = -1;
    let i = 0;
    return (d: IdleDeadline) => {
      if (!batches) {
        batches = fieldBatches(g, fieldColor(g, scene.looks, land, biome));
        this.startField(g);
        gen = this.fieldGen;
      }
      // A drawing in the painterly look painted it in full first.
      if (gen !== this.fieldGen) return true;
      // A batch at a time, painted at once (not held back), until the slice is used up.
      const f = this.field.getContext('2d')!;
      // (A map of open water has no batches at all.)
      while (i < batches.length) {
        const b = batches[i++];
        paintField(f, shapes, b.cells, () => b.color);
        flush(this.field);
        if (d.timeRemaining() <= 0) break;
      }
      if (i < batches.length) return false;
      this.fieldState = { graph: g, looksKey, land, biome };
      return true;
    };
  }

  /** The drawings of the icons in view, at the sizes this view shows them. */
  private warmIcons(view: View, scene: Scene, style: MapStyle) {
    const dpr = window.devicePixelRatio || 1;
    // Listed in the first slice of idle time, not when asked (asked at every notch of the wheel).
    let todo: { p: Placement; px: number }[] | null = null;
    let i = 0;
    return (d: IdleDeadline) => {
      if (!todo) {
        todo = [];
        for (const p of scene.icons) {
          const px = this.onScreen(p, view, dpr, 0);
          if (px !== null) todo.push({ p, px });
        }
      }
      while (i < todo.length && d.timeRemaining() > 0) {
        const { p, px } = todo[i++];
        if (warmSprite(p.set, p.variant, style, px, placementLook(p)) === 'full') return true;
      }
      return i >= todo.length;
    };
  }

  /** The elevation overlay: land tinted by height (softly blended), with contour lines along cell edges. */
  private drawOverlay(view: View, dpr: number, scene: Scene, land: Path2D) {
    const ctx = this.ctx;
    const g = scene.graph;
    const s = view.scale * dpr;
    this.updateHeightField(scene);
    ctx.save();
    ctx.clip(land, 'evenodd');
    ctx.globalAlpha = OVERLAY.alpha;
    ctx.filter = `blur(${OVERLAY.blend * s}px)`;
    ctx.drawImage(this.heightField, 0, 0, g.width, g.height);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
    const c = this.contourPaths(scene);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = OVERLAY.line;
    ctx.lineWidth = Math.max(0.35, 0.9 / s);
    ctx.stroke(c.minor);
    ctx.lineWidth = Math.max(0.8, 1.8 / s);
    ctx.stroke(c.major);
    ctx.restore();
  }

  /** Height colors per cell, repainted only where heights or land changed. */
  private updateHeightField(scene: Scene) {
    const g = scene.graph;
    const fw = Math.ceil(g.width * FIELD_PER_UNIT);
    const fh = Math.ceil(g.height * FIELD_PER_UNIT);
    const f = this.heightField.getContext('2d')!;
    const shapes = cellShapes(g);
    const st = this.heightState;
    const colorOf = (c: number) => {
      if (scene.land[c]) return heightColor(scene.heights[c]);
      for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1]; k++) {
        const e = g.cellEdges[k];
        const n = g.edges[e * 4 + 2] === c ? g.edges[e * 4 + 3] : g.edges[e * 4 + 2];
        if (n >= 0 && scene.land[n]) return heightColor(scene.heights[n]);
      }
      return heightColor(0);
    };
    const paint = (cells: Iterable<number>) => {
      const paths = new Map<string, Path2D>();
      for (const c of cells) {
        const color = colorOf(c);
        let p = paths.get(color);
        if (!p) paths.set(color, (p = new Path2D()));
        addCell(p, shapes, c);
      }
      for (const [color, p] of paths) {
        f.fillStyle = color;
        f.fill(p);
        f.strokeStyle = color;
        f.lineWidth = 0.6;
        f.stroke(p);
      }
    };
    if (!st || st.graph !== g || this.heightField.width !== fw || this.heightField.height !== fh) {
      this.heightField.width = fw;
      this.heightField.height = fh;
      f.setTransform(FIELD_PER_UNIT, 0, 0, FIELD_PER_UNIT, 0, 0);
      const all: number[] = [];
      for (let c = 0; c < g.cellCount; c++) all.push(c);
      paint(all);
      this.heightState = { graph: g, land: scene.land.slice(), heights: scene.heights.slice() };
      return;
    }
    const affected = new Set<number>();
    for (let c = 0; c < g.cellCount; c++) {
      if (st.land[c] === scene.land[c] && st.heights[c] === scene.heights[c]) continue;
      st.land[c] = scene.land[c];
      st.heights[c] = scene.heights[c];
      affected.add(c);
      for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1]; k++) {
        const e = g.cellEdges[k];
        const n = g.edges[e * 4 + 2] === c ? g.edges[e * 4 + 3] : g.edges[e * 4 + 2];
        if (n >= 0) affected.add(n);
      }
    }
    if (affected.size) {
      f.setTransform(FIELD_PER_UNIT, 0, 0, FIELD_PER_UNIT, 0, 0);
      paint(affected);
    }
  }

  /** Contour lines: the (wiggly) edges between land cells whose heights fall in different bands. */
  private contourPaths(scene: Scene) {
    const c = this.contours;
    if (c && c.heights === scene.heights && c.land === scene.land) return c;
    const g = scene.graph;
    const minor = new Path2D();
    const major = new Path2D();
    for (let e = 0; e < g.edgeCount; e++) {
      const a = g.edges[e * 4 + 2];
      const b = g.edges[e * 4 + 3];
      if (b < 0 || !scene.land[a] || !scene.land[b]) continue;
      const ha = scene.heights[a];
      const hb = scene.heights[b];
      const ba = Math.floor(ha / OVERLAY.contour);
      const bb = Math.floor(hb / OVERLAY.contour);
      if (ba === bb) continue;
      const isMajor = Math.floor(ha / OVERLAY.contourMajor) !== Math.floor(hb / OVERLAY.contourMajor);
      const path = isMajor ? major : minor;
      const pts = scene.noisy.get(e);
      path.moveTo(pts[0], pts[1]);
      for (let i = 2; i < pts.length; i += 2) path.lineTo(pts[i], pts[i + 1]);
    }
    this.contours = { heights: scene.heights, land: scene.land, minor, major };
    return this.contours;
  }

  /**
   * Rivers, widening toward their mouths: on the atlas, water-colored channels between ink
   * banks (thin ones are just an ink line); on the painterly map, blue between darker banks.
   * The banks of every river are drawn first and the water after, so rivers that join run
   * into each other without a line across.
   */
  private drawRivers(ctx: CanvasRenderingContext2D, view: View, dpr: number, scene: Scene, style: MapStyle) {
    const s = view.scale * dpr;
    ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const bank = style === 'atlas' ? ATLAS.ink : PAINTERLY.riverBank;
    const water = style === 'atlas' ? ATLAS.riverWater : PAINTERLY.sea;
    // A bank line about 0.9 screen pixels, at least.
    const edge = Math.max(0.9 / s, 0.12);
    for (const pass of ['bank', 'water'] as const) {
      ctx.strokeStyle = pass === 'bank' ? bank : water;
      for (const r of scene.rivers)
        for (let i = 1; i < r.pts.length; i++) {
          const w = (r.widths[i - 1] + r.widths[i]) / 2;
          const lw = pass === 'bank' ? Math.max(w + edge * 2, 1.1 / s) : w;
          if (pass === 'water' && w * s < 1.2) continue;
          ctx.lineWidth = lw;
          ctx.beginPath();
          ctx.moveTo(r.pts[i - 1][0], r.pts[i - 1][1]);
          ctx.lineTo(r.pts[i][0], r.pts[i][1]);
          ctx.stroke();
        }
    }
  }

  /**
   * The cliffs, on the icons' layer before the icons (so icons in front of a cliff hide it):
   * the rock face hides what is behind it (rivers, the coast), as land on the atlas and as
   * rock on the painterly map; then the hatching (less of it when zoomed out, so the face does
   * not fill in), loose rock at the foot, and the rim and cracks.
   */
  private drawCliffs(ctx: CanvasRenderingContext2D, view: View, dpr: number, scene: Scene, style: MapStyle) {
    if (!scene.cliffs.length) return;
    const s = view.scale * dpr;
    const x0 = -view.x / view.scale;
    const y0 = -view.y / view.scale;
    const x1 = x0 + this.canvas.width / s;
    const y1 = y0 + this.canvas.height / s;
    const thin = 0.6 / s;
    const ink = style === 'atlas' ? ATLAS.ink : PAINTERLY.cliffInk;
    ctx.save();
    ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const c of scene.cliffs) {
      const [bx0, by0, bx1, by1] = c.box;
      if (bx1 < x0 || by1 < y0 || bx0 > x1 || by0 > y1) continue;
      // As land on the atlas (paper under the land's tint), as rock on the painterly map.
      const fill = (path: Path2D) => {
        if (style === 'atlas') {
          ctx.fillStyle = this.paper(ctx);
          ctx.fill(path);
          ctx.globalCompositeOperation = 'multiply';
          ctx.fillStyle = ATLAS.land;
          ctx.fill(path);
          ctx.globalCompositeOperation = 'source-over';
        } else {
          ctx.fillStyle = PAINTERLY.cliffFace;
          ctx.fill(path);
        }
      };
      fill(c.face);
      if (style !== 'atlas') {
        ctx.fillStyle = PAINTERLY.cliffShade;
        ctx.fill(c.faceTop);
      }
      ctx.strokeStyle = ink;
      const tiers = Math.max(1, Math.min(HATCH_TIERS, Math.ceil((HATCH_TIERS * c.gap * s) / 2.4)));
      for (const h of c.hatch) {
        if (h.tier >= tiers) continue;
        ctx.lineWidth = Math.max(h.width, thin);
        ctx.stroke(h.path);
      }
      if (c.rockLine * s > 0.25) {
        fill(c.rocks);
        ctx.lineWidth = Math.max(c.rockLine, thin);
        ctx.stroke(c.rocks);
      }
      // Waterfalls down the face: the river's water, falling, with spray where it lands.
      ctx.fillStyle = style === 'atlas' ? ATLAS.riverWater : PAINTERLY.fallWater;
      ctx.fill(c.water);
      ctx.fill(c.spray);
      for (const l of c.waterLines) {
        ctx.lineWidth = Math.max(l.width, thin);
        ctx.stroke(l.path);
      }
      ctx.lineWidth = Math.max(c.rockLine * 0.8, thin);
      ctx.stroke(c.spray);
      for (const l of c.lines) {
        ctx.lineWidth = Math.max(l.width, thin);
        ctx.stroke(l.path);
      }
    }
    ctx.restore();
  }

  /**
   * Region overlays (Stage 9), on the land under the rivers and icons, as Nortantis draws them:
   * a light wash of each region's color, stronger in a band just inside its edge, and a line along
   * the borders between regions (nations solid, cultures dashed, factions dotted). The more
   * overlays shown, the lighter each wash, so their colors blend. On the atlas the wash is
   * multiplied into the paper.
   */
  private drawRegions(ctx: CanvasRenderingContext2D, view: View, dpr: number, scene: Scene, style: MapStyle) {
    const layers = scene.regions ?? [];
    const s = view.scale * dpr;
    const sp = scene.graph.spacing;
    const k = layers.length === 1 ? 1 : layers.length === 2 ? 0.72 : 0.6;
    const wash = (style === 'atlas' ? 0.3 : 0.32) * k;
    const band = (style === 'atlas' ? 0.32 : 0.3) * k;
    ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
    ctx.lineJoin = 'round';
    for (const d of layers) {
      if (style === 'atlas') ctx.globalCompositeOperation = 'multiply';
      for (const r of d.shapes) {
        ctx.globalAlpha = wash;
        ctx.fillStyle = r.color;
        ctx.fill(r.path, 'evenodd');
        // The band just inside the region's edge.
        ctx.save();
        ctx.clip(r.path, 'evenodd');
        ctx.globalAlpha = band;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = sp * 1.1;
        ctx.stroke(r.path);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    // Borders, factions under cultures under nations.
    const ink = style === 'atlas' ? 'rgba(59, 47, 34, 0.85)' : 'rgba(40, 34, 28, 0.75)';
    for (const d of [...layers].reverse()) {
      ctx.strokeStyle = ink;
      if (d.layer === 'nation') {
        ctx.lineCap = 'round';
        ctx.setLineDash([]);
        ctx.lineWidth = Math.max(sp * 0.14, 1.4 / s);
      } else if (d.layer === 'culture') {
        ctx.lineCap = 'butt';
        ctx.setLineDash([sp * 0.6, sp * 0.34]);
        ctx.lineWidth = Math.max(sp * 0.11, 1.2 / s);
      } else {
        ctx.lineCap = 'round';
        ctx.setLineDash([0.0001, sp * 0.3]);
        ctx.lineWidth = Math.max(sp * 0.15, 1.8 / s);
      }
      ctx.stroke(d.borders);
    }
    ctx.setLineDash([]);
  }

  /** Fills (or strokes) a shape as the land looks: on the atlas the paper under the land's tint, on the painterly map in `color`. */
  private asLand(ctx: CanvasRenderingContext2D, style: MapStyle, color: string, draw: (paint: string | CanvasPattern) => void) {
    if (style === 'atlas') {
      draw(this.paper(ctx));
      ctx.globalCompositeOperation = 'multiply';
      draw(ATLAS.land);
      ctx.globalCompositeOperation = 'source-over';
    } else draw(color);
  }

  /** The roads that are on the screen. */
  private shownRoads(view: View, dpr: number, scene: Scene) {
    const s = view.scale * dpr;
    const x0 = -view.x / view.scale;
    const y0 = -view.y / view.scale;
    const x1 = x0 + this.canvas.width / s;
    const y1 = y0 + this.canvas.height / s;
    return (scene.roads ?? []).filter((d) => !(d.box[2] < x0 || d.box[3] < y0 || d.box[0] > x1 || d.box[1] > y1));
  }

  /** A road's line: dashes (Caleb's pick from the samples). */
  private roadLine(ctx: CanvasRenderingContext2D, pts: [number, number][], s: number, sp: number) {
    const q = new Path2D();
    q.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) q.lineTo(pts[i][0], pts[i][1]);
    ctx.lineCap = 'butt';
    ctx.lineWidth = Math.max(sp * 0.085, 1 / s);
    ctx.setLineDash([sp * 0.42, sp * 0.26]);
    ctx.stroke(q);
    ctx.setLineDash([]);
  }

  /** A maritime route's line: longer, finer dashes than a road's, in the same ink (Caleb's pick). */
  private waterLine(ctx: CanvasRenderingContext2D, pts: [number, number][], s: number, sp: number) {
    const q = new Path2D();
    q.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) q.lineTo(pts[i][0], pts[i][1]);
    ctx.lineCap = 'butt';
    ctx.lineWidth = Math.max(sp * 0.05, 0.75 / s);
    ctx.setLineDash([sp * 0.85, sp * 0.5]);
    ctx.stroke(q);
    ctx.setLineDash([]);
  }

  /**
   * Roads (Stage 8), over the rivers and under the icons: a pass's rock walls and a fortified
   * road's built walls, the road's line (not over water, not in a tunnel), and bridges over
   * rivers and other water.
   */
  private drawRoads(ctx: CanvasRenderingContext2D, view: View, dpr: number, scene: Scene, style: MapStyle) {
    const s = view.scale * dpr;
    const sp = scene.graph.spacing;
    const thin = 0.6 / s;
    const ink = style === 'atlas' ? ATLAS.ink : PAINTERLY.roadInk;
    const line = style === 'atlas' ? ATLAS.ink : PAINTERLY.road;
    ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
    ctx.lineJoin = 'round';
    for (const d of this.shownRoads(view, dpr, scene)) {
      if (d.water) {
        ctx.strokeStyle = line;
        this.waterLine(
          ctx,
          d.line.map((q) => [q[0], q[1]]),
          s,
          sp,
        );
        continue;
      }
      // Walls first: rock for a pass, stone for a fortified road.
      ctx.strokeStyle = ink;
      ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(sp * 0.02, thin * 0.8);
      ctx.stroke(d.slopes);
      ctx.lineWidth = Math.max(sp * 0.022, thin * 0.8);
      ctx.stroke(d.faces);
      ctx.lineWidth = Math.max(sp * 0.045, thin);
      ctx.stroke(d.rims);
      ctx.lineWidth = Math.max(sp * 0.045, thin);
      ctx.stroke(d.walls);
      ctx.lineWidth = Math.max(sp * 0.022, thin * 0.8);
      ctx.stroke(d.battlements);
      for (const [x, y] of d.towers) {
        const t = new Path2D();
        t.arc(x, y, sp * 0.12, 0, Math.PI * 2);
        this.asLand(ctx, style, PAINTERLY.bridge, (paint) => {
          ctx.fillStyle = paint;
          ctx.fill(t);
        });
        ctx.lineWidth = Math.max(sp * 0.035, thin);
        ctx.stroke(t);
        const inner = new Path2D();
        inner.arc(x, y, sp * 0.06, 0, Math.PI * 2);
        ctx.lineWidth = Math.max(sp * 0.018, thin * 0.7);
        ctx.stroke(inner);
      }
      // The line.
      ctx.strokeStyle = line;
      // Dashes along it; nothing in a tunnel, over water with no bridge, or down a cliff's face (drawn over the face).
      // The dashes run on from one stretch to the next.
      const shown: [number, number][][] = [];
      for (const p of d.pieces) {
        if (p.kind !== 'road' && p.kind !== 'pass' && p.kind !== 'walled') continue;
        const last = shown[shown.length - 1];
        const end = last?.[last.length - 1];
        if (end && Math.hypot(end[0] - p.pts[0][0], end[1] - p.pts[0][1]) < sp * 0.2) last.push(...p.pts.slice(1));
        else shown.push([...p.pts]);
      }
      for (const pts of shown) this.roadLine(ctx, pts, s, sp);
      // Bridges: a deck in the land's color between ink rails, flaring at the ends; arches under a long one's side that faces the viewer.
      for (const b of d.bridges) {
        const deck = new Path2D();
        deck.moveTo(b.pts[0][0], b.pts[0][1]);
        for (let i = 1; i < b.pts.length; i++) deck.lineTo(b.pts[i][0], b.pts[i][1]);
        ctx.lineCap = 'butt';
        ctx.strokeStyle = ink;
        ctx.lineWidth = b.width + Math.max(sp * 0.05, thin) * 2;
        ctx.stroke(deck);
        this.asLand(ctx, style, PAINTERLY.bridge, (paint) => {
          ctx.strokeStyle = paint;
          ctx.lineWidth = b.width;
          ctx.stroke(deck);
        });
        ctx.strokeStyle = ink;
        ctx.lineWidth = Math.max(sp * 0.035, thin);
        ctx.lineCap = 'round';
        for (const [end, next] of [
          [b.pts[0], b.pts[1]],
          [b.pts[b.pts.length - 1], b.pts[b.pts.length - 2]],
        ] as const) {
          const a = Math.atan2(end[1] - next[1], end[0] - next[0]);
          for (const side of [1, -1]) {
            const ox = Math.sin(a) * side * (b.width / 2 + sp * 0.03);
            const oy = -Math.cos(a) * side * (b.width / 2 + sp * 0.03);
            ctx.beginPath();
            ctx.moveTo(end[0] + ox, end[1] + oy);
            ctx.lineTo(end[0] + ox * 1.9 + Math.cos(a) * sp * 0.14, end[1] + oy * 1.9 + Math.sin(a) * sp * 0.14);
            ctx.stroke();
          }
        }
        // Arches under the side that faces the viewer, where the bridge runs across the page.
        if (b.pts.length > 2) {
          ctx.lineWidth = Math.max(sp * 0.025, thin * 0.8);
          let run = 0;
          for (let i = 1; i < b.pts.length; i++) {
            const [ax, ay] = b.pts[i - 1];
            const [bx, by] = b.pts[i];
            const seg = Math.hypot(bx - ax, by - ay);
            run += seg;
            if (run < sp * 0.55) continue;
            run = 0;
            const a = Math.atan2(by - ay, bx - ax);
            if (Math.abs(Math.cos(a)) < 0.55) continue;
            const side = Math.cos(a) > 0 ? 1 : -1; // the south edge: to the right when running east
            const ex = bx - Math.sin(a) * side * (b.width / 2 + sp * 0.05);
            const ey = by + Math.cos(a) * side * (b.width / 2 + sp * 0.05);
            ctx.beginPath();
            ctx.ellipse(ex, ey + sp * 0.11, sp * 0.13, sp * 0.1, 0, Math.PI, 0);
            ctx.stroke();
          }
        }
      }
    }
    ctx.setLineDash([]);
  }

  /** Roads going down a cliff's face: on the icons' layer, over the face (a ledge, then the road). */
  private drawSwitchbacks(ctx: CanvasRenderingContext2D, view: View, dpr: number, scene: Scene, style: MapStyle) {
    const s = view.scale * dpr;
    const sp = scene.graph.spacing;
    ctx.save();
    ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const d of this.shownRoads(view, dpr, scene))
      for (const z of d.switchbacks) {
        const q = new Path2D();
        q.moveTo(z[0][0], z[0][1]);
        for (let i = 1; i < z.length; i++) q.lineTo(z[i][0], z[i][1]);
        this.asLand(ctx, style, PAINTERLY.ledge, (paint) => {
          ctx.strokeStyle = paint;
          ctx.lineWidth = sp * 0.17;
          ctx.stroke(q);
        });
        ctx.strokeStyle = style === 'atlas' ? ATLAS.ink : PAINTERLY.roadInk;
        ctx.lineWidth = Math.max(sp * 0.025, 0.6 / s);
        // The ledge's outer edge, then the road along it.
        const edge = new Path2D();
        edge.moveTo(z[0][0], z[0][1] + sp * 0.08);
        for (let i = 1; i < z.length; i++) edge.lineTo(z[i][0], z[i][1] + sp * 0.08);
        ctx.stroke(edge);
        ctx.strokeStyle = style === 'atlas' ? ATLAS.ink : PAINTERLY.road;
        ctx.lineWidth = Math.max(sp * 0.06, 0.9 / s);
        ctx.stroke(q);
      }
    ctx.restore();
  }

  /** Tunnel mouths, over the icons: an arch of stone around a dark opening, standing upright (the map is seen from the south). */
  private drawPortals(ctx: CanvasRenderingContext2D, view: View, dpr: number, scene: Scene, style: MapStyle) {
    const s = view.scale * dpr;
    const sp = scene.graph.spacing;
    const arch = (x: number, y: number, w: number, h: number) => {
      const p = new Path2D();
      p.moveTo(x - w / 2, y);
      p.lineTo(x - w / 2, y - h * 0.45);
      p.ellipse(x, y - h * 0.45, w / 2, h * 0.55, 0, Math.PI, 0);
      p.lineTo(x + w / 2, y);
      p.closePath();
      return p;
    };
    ctx.save();
    ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
    ctx.lineJoin = 'round';
    for (const d of this.shownRoads(view, dpr, scene))
      for (const p of d.portals) {
        const outer = arch(p.x, p.y + sp * 0.04, sp * 0.5, sp * 0.44);
        this.asLand(ctx, style, PAINTERLY.bridge, (paint) => {
          ctx.fillStyle = paint;
          ctx.fill(outer);
        });
        ctx.strokeStyle = style === 'atlas' ? ATLAS.ink : PAINTERLY.roadInk;
        ctx.lineWidth = Math.max(sp * 0.035, 0.6 / s);
        ctx.stroke(outer);
        ctx.fillStyle = style === 'atlas' ? 'rgba(40, 32, 22, 0.88)' : 'rgba(34, 28, 22, 0.9)';
        ctx.fill(arch(p.x, p.y + sp * 0.04, sp * 0.28, sp * 0.28));
      }
    ctx.restore();
  }

  /** Where an icon's sprite goes on the screen, in pixels; null when it is too small to draw at this zoom, off the screen, or not made yet. */
  private stamp(p: Placement, view: View, dpr: number, style: MapStyle, smallest: number) {
    const px = this.onScreen(p, view, dpr, smallest);
    if (px === null) return null;
    const sp = iconSprite(p.set, p.variant, style, px, placementLook(p));
    if (!sp) return null;
    const s = view.scale * dpr;
    const x = view.x * dpr + p.x * s;
    const y = view.y * dpr + p.y * s;
    const k = px / sp.w;
    return { sp, px, left: x - sp.ax * k, top: y - sp.ay * k, w: sp.canvas.width * k, h: sp.canvas.height * k };
  }

  /** An icon's width on the screen in pixels; null when it is too small to draw at this zoom, or off the screen. */
  private onScreen(p: Placement, view: View, dpr: number, smallest: number) {
    const s = view.scale * dpr;
    const px = p.size * s;
    if (px < Math.max(minPixels(p.set), smallest) * dpr) return null;
    const x = view.x * dpr + p.x * s;
    const y = view.y * dpr + p.y * s;
    if (x < -px * 1.3 || y < -px * 1.2 || x > this.canvas.width + px * 1.3 || y > this.canvas.height + px * 1.6) return null;
    return px;
  }

  /** The atlas's land (its paper, tinted as the land is), as one pattern: the inside of a mountain's faces. */
  private landPattern: CanvasPattern | null = null;
  private landPaper(ctx: CanvasRenderingContext2D) {
    if (!this.landPattern) {
      const tex = paperTexture();
      const c = document.createElement('canvas');
      c.width = tex.width;
      c.height = tex.height;
      const x = c.getContext('2d')!;
      x.drawImage(tex, 0, 0);
      x.globalCompositeOperation = 'multiply';
      x.fillStyle = ATLAS.land;
      x.fillRect(0, 0, c.width, c.height);
      this.landPattern = ctx.createPattern(c, 'repeat');
    }
    if (!this.landPattern) return ATLAS.land;
    this.landPattern.setTransform(new DOMMatrix().scaleSelf(PAPER_TILE_UNITS / PAPER_TILE_PIXELS));
    return this.landPattern;
  }

  /**
   * Mountain areas (regional maps; FE7 and FE8 were Caleb's inspiration), each one mountain:
   * the area's ground (its lower slopes), then its peaks back to front, each with its foot, lit
   * and shaded faces, hatching, creases, ridge and outline. On the atlas in the land's paper and
   * ink; on the painterly map in rock mixed with the mountain's main biome color.
   */
  private drawRanges(ctx: CanvasRenderingContext2D, view: View, dpr: number, scene: Scene, style: MapStyle) {
    const m = scene.mountains!;
    const s = view.scale * dpr;
    const x0 = -view.x / view.scale;
    const y0 = -view.y / view.scale;
    const x1 = x0 + this.canvas.width / s;
    const y1 = y0 + this.canvas.height / s;
    const out = (b: [number, number, number, number]) => b[2] < x0 || b[3] < y0 || b[0] > x1 || b[1] > y1;
    const thin = 0.6 / s;
    ctx.save();
    ctx.setTransform(s, 0, 0, s, view.x * dpr, view.y * dpr);
    if (scene.overlay) ctx.globalAlpha = OVERLAY.iconAlpha;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const atlas = style === 'atlas';
    for (const mass of m.masses) {
      if (out(mass.box)) continue;
      // The mountain's main biome colors it (painterly).
      let c: ReturnType<typeof rangeColors> | null = null;
      if (!atlas) {
        const counts = new Map<number, number>();
        let best = 0;
        let most = -1;
        for (const cell of mass.cells) {
          const b = scene.biome[cell];
          const n = (counts.get(b) ?? 0) + 1;
          counts.set(b, n);
          if (n > most) {
            most = n;
            best = b;
          }
        }
        c = rangeColors(scene.looks[best]?.color ?? NO_BIOME_COLOR);
      }
      if (c) ctx.fillStyle = c.ground;
      else ctx.fillStyle = this.landPaper(ctx);
      ctx.fill(mass.ground, 'evenodd');
      if (!c) {
        ctx.fillStyle = RANGE_ATLAS.ground;
        ctx.fill(mass.ground, 'evenodd');
      }
      for (const p of mass.peaks) if (!out(p.box)) this.drawPeak(ctx, p, m, s, thin, c);
    }
    ctx.restore();
  }

  /** A mountain's peak. */
  private drawPeak(ctx: CanvasRenderingContext2D, p: RangePeak, m: RangeDrawing, s: number, thin: number, c: ReturnType<typeof rangeColors> | null) {
    const px = p.w * s;
    if (!c) {
      ctx.fillStyle = this.landPaper(ctx);
      ctx.fill(p.skirt);
      ctx.fill(p.lit);
      ctx.fill(p.shade);
      ctx.fillStyle = RANGE_ATLAS.foot;
      ctx.fill(p.skirt);
      ctx.fillStyle = RANGE_ATLAS.shade;
      ctx.fill(p.shade);
    } else {
      ctx.fillStyle = c.foot;
      ctx.fill(p.skirt);
      ctx.fillStyle = c.lit;
      ctx.fill(p.lit);
      ctx.fillStyle = c.shade;
      ctx.fill(p.shade);
    }
    if (px < 1.5) return;
    const tiers = Math.max(0, Math.min(RANGE_HATCH_TIERS, Math.floor((RANGE_HATCH_TIERS * p.gap * s) / 2.2)));
    ctx.strokeStyle = c ? c.hatch : RANGE_ATLAS.hatch;
    ctx.lineWidth = Math.max(m.lines.hatch, thin);
    for (let t = 0; t < tiers; t++) ctx.stroke(p.hatch[t]);
    ctx.strokeStyle = c ? c.ink : ATLAS.ink;
    if (px >= 3) {
      ctx.lineWidth = Math.max(m.lines.crease, thin);
      ctx.stroke(p.creases);
    }
    ctx.lineWidth = Math.max(m.lines.ridge, thin);
    ctx.stroke(p.ridge);
    ctx.lineWidth = Math.max(m.lines.outline, thin);
    ctx.stroke(p.edge);
  }

  /**
   * The icons, back to front, stamped in screen pixels from sprites made at the nearest size.
   * They are drawn on a layer of their own and laid over the map: on the atlas each icon's
   * mask first erases the icons behind it, so the land shows through its inside. With the
   * elevation overlay on, the layer goes on half see-through, so the height colors show under
   * the mountains. Icons too small to read at this zoom are left out.
   */
  private drawIcons(view: View, dpr: number, scene: Scene, style: MapStyle, quick: boolean) {
    // While a brush stroke is under way, icons under 8 pixels wide are left out (they come back when it ends), so painting stays quick.
    const smallest = quick ? 8 : 0;
    if (!scene.icons.length && !scene.cliffs.length && !scene.roads?.length) return;
    beginIconFrame(this.whole ? Infinity : undefined, this.behind);
    const ctx = this.lctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.restore();
    this.drawCliffs(ctx, view, dpr, scene, style);
    if (scene.roads?.length) this.drawSwitchbacks(ctx, view, dpr, scene, style);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    for (const p of scene.icons) {
      const at = this.stamp(p, view, dpr, style, smallest);
      if (!at) continue;
      const { sp, px, left, top, w, h } = at;
      if (sp.mask && px >= 10) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(sp.mask, left, top, w, h);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.drawImage(sp.canvas, left, top, w, h);
    }
    ctx.restore();
    if (scene.roads?.length) this.drawPortals(ctx, view, dpr, scene, style);
    const main = this.ctx;
    main.save();
    main.setTransform(1, 0, 0, 1, 0, 0);
    if (scene.overlay) main.globalAlpha = OVERLAY.iconAlpha;
    main.drawImage(this.layer, 0, 0);
    main.restore();
  }
}
