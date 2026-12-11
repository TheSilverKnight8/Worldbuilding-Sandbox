import { useCallback, useMemo, type ComponentProps } from 'react';
import { drawCity, type CityDrawOptions, type CityView } from '../lib/city/render';
import type { CityMap } from '../lib/world/types';
import { SheetCanvas, type SheetCanvasHandle, type SheetPointer } from '../components/SheetCanvas';

// A city map on screen (format 15): dragged to move it, the wheel to zoom (`SheetCanvas`). It
// opens close in on the town's middle; its view stays within the map, as a regional map's does: no
// further out than the whole map in the window.

export type CityPointer = SheetPointer;
export type CityCanvasHandle = SheetCanvasHandle;

/** The closest zoom (screen pixels per meter). */
const MAX_SCALE = 12;
/**
 * How close a city map opens, in screen pixels per meter, on the town's middle (Caleb: "like the
 * default SimCity view but top down"; his pick from four zooms: about 330 m across a window 1,600
 * pixels wide). Fit shows the whole map.
 */
export const OPEN_SCALE = 5;

type SheetProps = ComponentProps<typeof SheetCanvas>;

export function CityCanvas({
  city,
  options,
  ...rest
}: { city: CityMap; options: CityDrawOptions } & Omit<SheetProps, 'sheet' | 'paint' | 'look' | 'keys' | 'openScale' | 'maxScale' | 'testId' | 'backdropTestId' | 'hook'>) {
  const paint = useCallback((ctx: CanvasRenderingContext2D, view: CityView, dpr: number) => drawCity(ctx, city, view, dpr, options), [city, options]);
  const keys = useMemo(() => ({ all: [options.look, options.districts, options.elevation, options.pictureOf], edits: [city, options.selected] }), [city, options]);
  return <SheetCanvas sheet={city} paint={paint} look={options.look} keys={keys} openScale={OPEN_SCALE} maxScale={MAX_SCALE} testId="city-canvas" backdropTestId="city-backdrop" hook="__wbCityView" {...rest} />;
}
