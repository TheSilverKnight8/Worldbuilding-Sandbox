import { cellAt, type Graph } from './graph';
import { MapRenderer, polyPath, type MapStyle, type Scene } from './render';
import { loadMapFonts } from './text';

// Exporting the map (after Stage 11, Caleb): the map as an image, in the look on screen and with
// what is on screen (text, roads, decorations, the region overlays and the elevation overlay that
// are switched on), the whole map at a width picked when saving; and a heightmap to look at or
// edit, an ordinary grayscale image (Caleb's use), at the same width: black is sea level, white
// the map's highest point. Both are drawn from the map as it is, never stored.

/** The widths offered, in pixels; the height follows the map's shape. */
export const EXPORT_WIDTHS = [2000, 4000, 8000] as const;
/** The largest picture made: under Chrome's canvas limits (32,767 pixels a side, about 268 million in all), with room to spare for memory. */
const MAX_SIDE = 16384;
const MAX_AREA = 8000 * 8000;

/** An export's size in pixels for a width, and whether the browser can make a picture that large. */
export function exportSize(g: Pick<Graph, 'width' | 'height'>, width: number) {
  const height = Math.max(1, Math.round((width * g.height) / g.width));
  return { width, height, ok: height <= MAX_SIDE && width <= MAX_SIDE && width * height <= MAX_AREA };
}

function png(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The browser could not make a picture that large.'))), 'image/png'));
}

/** The whole map as drawn on screen (its look, and what is shown), `width` pixels wide, as a PNG. */
export async function mapImage(scene: Scene, style: MapStyle, width: number): Promise<Blob> {
  await loadMapFonts();
  const g = scene.graph;
  const { height } = exportSize(g, width);
  const canvas = document.createElement('canvas');
  new MapRenderer(canvas).draw({ x: 0, y: 0, scale: width / g.width }, scene, style, false, { width, height });
  return png(canvas);
}

/** The highest land in meters (at least 1). */
export function highestPoint(scene: Pick<Scene, 'land' | 'heights'>) {
  let top = 1;
  for (let c = 0; c < scene.land.length; c++) if (scene.land[c] && scene.heights[c] > top) top = scene.heights[c];
  return top;
}

/**
 * The heightmap, `width` pixels wide, as a PNG: black is sea level, white the highest point.
 * Heights are each polygon's own at its middle and run smoothly between neighboring middles
 * (across the triangles between them), so a peak is exactly white and the land slopes down to
 * the sea; the sea and lakes, which have no depth, are black. The land is cut to the coast as
 * drawn (the wiggly one).
 */
export async function heightmapImage(scene: Scene, width: number): Promise<{ blob: Blob; top: number }> {
  const g = scene.graph;
  const { height } = exportSize(g, width);
  const top = highestPoint(scene);
  const k = width / g.width;
  // Each polygon's grey (0 to 255) at its middle: water at sea level.
  const grey = new Float32Array(g.cellCount);
  for (let c = 0; c < g.cellCount; c++) grey[c] = scene.land[c] ? (255 * Math.max(0, Math.min(top, scene.heights[c]))) / top : 0;
  // The polygons around each corner: the triangles between their middles.
  const vertexCount = g.vertices.length / 2;
  const around: number[][] = Array.from({ length: vertexCount }, () => []);
  for (let e = 0; e < g.edgeCount; e++)
    for (const v of [g.edges[e * 4], g.edges[e * 4 + 1]])
      for (const c of [g.edges[e * 4 + 2], g.edges[e * 4 + 3]]) if (c >= 0 && !around[v].includes(c)) around[v].push(c);
  const img = new ImageData(width, height);
  const px = img.data;
  const fill = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, a: number, b: number, c: number) => {
    const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    if (Math.abs(d) < 1e-9) return;
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1, x2)));
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)));
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const qx = x + 0.5;
        const w0 = ((y1 - y2) * (qx - x2) + (x2 - x1) * (py - y2)) / d;
        const w1 = ((y2 - y0) * (qx - x2) + (x0 - x2) * (py - y2)) / d;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        const i = (y * width + x) * 4;
        const v = w0 * a + w1 * b + w2 * c;
        px[i] = px[i + 1] = px[i + 2] = v;
        px[i + 3] = 255;
      }
    }
  };
  for (let v = 0; v < vertexCount; v++) {
    const cells = around[v];
    if (cells.length < 3) continue;
    // Round the corner in order, then a fan of triangles (a corner usually has three polygons).
    const vx = g.vertices[v * 2];
    const vy = g.vertices[v * 2 + 1];
    cells.sort((p, q) => Math.atan2(g.centers[p * 2 + 1] - vy, g.centers[p * 2] - vx) - Math.atan2(g.centers[q * 2 + 1] - vy, g.centers[q * 2] - vx));
    const [c0] = cells;
    for (let j = 1; j + 1 < cells.length; j++) {
      const c1 = cells[j];
      const c2 = cells[j + 1];
      fill(g.centers[c0 * 2] * k, g.centers[c0 * 2 + 1] * k, g.centers[c1 * 2] * k, g.centers[c1 * 2 + 1] * k, g.centers[c2 * 2] * k, g.centers[c2 * 2 + 1] * k, grey[c0], grey[c1], grey[c2]);
    }
  }
  // Along the map's edge, outside the outermost middles: each polygon's own height.
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (px[i + 3]) continue;
      const c = cellAt(g, (x + 0.5) / k, (y + 0.5) / k);
      px[i] = px[i + 1] = px[i + 2] = c >= 0 ? grey[c] : 0;
      px[i + 3] = 255;
    }
  // The pixel holding each land polygon's middle gets its height exactly (a pixel's center seldom
  // falls on the middle itself), so the highest point is white.
  for (let c = 0; c < g.cellCount; c++) {
    if (!scene.land[c]) continue;
    const x = Math.min(width - 1, Math.max(0, Math.floor(g.centers[c * 2] * k)));
    const y = Math.min(height - 1, Math.max(0, Math.floor(g.centers[c * 2 + 1] * k)));
    const i = (y * width + x) * 4;
    px[i] = px[i + 1] = px[i + 2] = Math.round(grey[c]);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(img, 0, 0);
  // The land cut to the coast; the sea black.
  const land = new Path2D();
  for (const poly of scene.coast?.fill ?? []) polyPath(land, poly, true);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fill(land, 'evenodd');
  ctx.globalCompositeOperation = 'destination-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  return { blob: await png(canvas), top };
}

/** A file name from the world's name: characters files cannot have are left out. */
export function fileName(world: string, what: string) {
  const base = (world || 'World').replace(/[\\/:*?"<>|]+/g, '').trim() || 'World';
  return `${base} ${what}.png`;
}
