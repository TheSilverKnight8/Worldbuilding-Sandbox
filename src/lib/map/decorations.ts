import type { Decoration, DecorationKind } from '../world/types';
import { ATLAS_DECO, PAINTERLY_DECO, compassRose, scaleBar, ship } from './art/decorations';
import { minLineWidth, setMinLine } from './art/ink';
import type { IconStyle } from './icons';

// Decorations (Stage 8, Caleb: a compass rose, ships and a scale bar, placed anywhere by hand,
// then moved, resized, mirrored or deleted): their sizes, boxes and drawing on the map. They
// are drawn over the icons and under the text, at the map's scale (they grow with zooming).

export const DECORATION_KINDS: readonly DecorationKind[] = ['compass', 'ship', 'scale'];
export const DECORATION_LABEL: Record<DecorationKind, string> = { compass: 'Compass rose', ship: 'Ship', scale: 'Scale bar' };
/** The ship drawings (Caleb kept all four). */
export const SHIP_NAMES = ['Galleon', 'Cog', 'Longship', 'Sailing boat'] as const;

/** A new decoration's width in map units: a compass rose 12 polygons across, a ship 3.5, a scale bar up to about a fifth of the map. */
export function defaultDecorationSize(kind: DecorationKind, spacing: number, mapWidth: number) {
  return kind === 'compass' ? spacing * 12 : kind === 'ship' ? spacing * 3.5 : mapWidth * 0.22;
}

/** A scale bar's row height, from its width. */
const barHeight = (size: number) => size * 0.025;

/** A decoration's box in map units (what it covers, for picking it and showing it selected). */
export function decorationBox(d: Decoration) {
  const half = d.size / 2;
  if (d.kind === 'compass') return { x0: d.x - half * 1.05, y0: d.y - half * 1.05, x1: d.x + half * 1.05, y1: d.y + half * 1.05 };
  if (d.kind === 'ship') return { x0: d.x - half, y0: d.y - d.size * 0.45, x1: d.x + half, y1: d.y + d.size * 0.45 };
  const h = barHeight(d.size);
  return { x0: d.x - half - h, y0: d.y - h * 3.2, x1: d.x + half + h * 5, y1: d.y + h * 3.2 };
}

/** The decoration on top at map point (x, y), or null. */
export function decorationAt(list: Decoration[], x: number, y: number): string | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const b = decorationBox(list[i]);
    if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return list[i].id;
  }
  return null;
}

/** Draws the decorations onto ctx, which is set to map units; `s` is a map unit's size in pixels. */
export function drawDecorations(ctx: CanvasRenderingContext2D, list: Decoration[], kmPerUnit: number, style: IconStyle, s: number) {
  const painterly = style === 'painterly';
  const c = painterly ? PAINTERLY_DECO : ATLAS_DECO;
  const before = minLineWidth();
  // The thinnest line: about 0.6 pixels.
  setMinLine(0.6 / s);
  for (const d of list) {
    if (d.size * s < 8) continue;
    ctx.save();
    if (d.kind === 'compass') {
      ctx.translate(d.x - d.size / 2, d.y - d.size / 2);
      compassRose(ctx, d.size, d.size * 0.5, c, painterly);
    } else if (d.kind === 'ship') {
      const H = d.size * 0.9;
      ctx.translate(d.x - d.size / 2, d.y - H / 2);
      if (d.mirror) {
        ctx.translate(d.size, 0);
        ctx.scale(-1, 1);
      }
      ship(ctx, d.variant ?? 0, d.size, H, d.size * 0.44, c, painterly);
    } else {
      const h = barHeight(d.size);
      scaleBar(ctx, d.x - d.size / 2, d.y - h, d.size, h, kmPerUnit, c, painterly);
    }
    ctx.restore();
  }
  setMinLine(before);
}
