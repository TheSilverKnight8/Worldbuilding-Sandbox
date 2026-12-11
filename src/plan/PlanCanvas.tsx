import { useCallback, useMemo, type ComponentProps } from 'react';
import { drawPlan, type PlanDrawOptions, type PlanView } from '../lib/plan/render';
import type { BuildingPlan } from '../lib/world/types';
import { SheetCanvas, type SheetCanvasHandle, type SheetPointer } from '../components/SheetCanvas';

// A building plan on screen (format 16), one level at a time: dragged to move it, the wheel to
// zoom, as a city map (`SheetCanvas`). It opens fitted: the whole building in the window.

export type PlanPointer = SheetPointer;
export type PlanCanvasHandle = SheetCanvasHandle;

/** The closest zoom, in screen pixels per meter (a grid square about 180 pixels across). */
const MAX_SCALE = 120;

type SheetProps = ComponentProps<typeof SheetCanvas>;

export function PlanCanvas({
  plan,
  level,
  options,
  ...rest
}: { plan: BuildingPlan; level: string; options: PlanDrawOptions } & Omit<SheetProps, 'sheet' | 'paint' | 'look' | 'keys' | 'openScale' | 'maxScale' | 'testId' | 'backdropTestId' | 'hook'>) {
  const paint = useCallback((ctx: CanvasRenderingContext2D, view: PlanView, dpr: number) => drawPlan(ctx, plan, level, view, dpr, options), [plan, level, options]);
  const keys = useMemo(() => ({ all: [options.look, options.grid, level], edits: [plan] }), [plan, level, options]);
  return <SheetCanvas sheet={plan} paint={paint} look={`${options.look}:${level}`} keys={keys} openScale={null} maxScale={MAX_SCALE} testId="plan-canvas" backdropTestId="plan-backdrop" hook="__wbPlanView" {...rest} />;
}
