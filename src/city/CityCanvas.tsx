import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { drawCity, type CityDrawOptions, type CityView } from '../lib/city/render';
import { loadMapFonts } from '../lib/map/text';
import type { CityMap } from '../lib/world/types';

// A city map on screen (format 15): dragged to move it, the wheel to zoom. Its view stays within
// the map, as a regional map's does: no further out than the whole map in the window.

export interface CityCanvasHandle {
  fit(): void;
}

/** How much of the window the map fills when fitted, and the closest zoom (screen pixels per meter). */
const FIT = 0.94;
const MAX_SCALE = 12;

export function CityCanvas({
  city,
  options,
  onHover,
  handle,
}: {
  city: CityMap;
  options: CityDrawOptions;
  /** The point under the cursor, in meters, or null off the map. */
  onHover?: (p: { x: number; y: number } | null) => void;
  handle?: Ref<CityCanvasHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<CityView>({ x: 0, y: 0, scale: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [fonts, setFonts] = useState(false);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  useEffect(() => {
    let live = true;
    void loadMapFonts().then(() => live && setFonts(true));
    return () => {
      live = false;
    };
  }, []);

  const fitScale = useCallback((w: number, h: number) => Math.min(w / city.width, h / city.height) * FIT, [city]);

  /** The view kept within the map: no further out than fitted, and not moved past its edges. */
  const clampView = useCallback(
    (v: CityView): CityView => {
      const el = box.current;
      if (!el || !el.clientWidth || !el.clientHeight) return v;
      const W = el.clientWidth;
      const H = el.clientHeight;
      const min = fitScale(W, H);
      const scale = Math.min(Math.max(MAX_SCALE, min), Math.max(min, v.scale));
      const axis = (at: number, size: number, room: number) => {
        const len = size * scale;
        if (len <= room) return (room - len) / 2;
        return Math.min(0, Math.max(room - len, at));
      };
      return { scale, x: axis(v.x, city.width, W), y: axis(v.y, city.height, H) };
    },
    [city, fitScale],
  );

  const fit = useCallback(() => {
    const el = box.current;
    if (!el) return;
    setView(clampView({ scale: fitScale(el.clientWidth, el.clientHeight), x: 0, y: 0 }));
  }, [clampView, fitScale]);
  useImperativeHandle(handle, () => ({ fit }), [fit]);
  useEffect(fit, [fit]);

  // Development only: lets automated tests turn meters into points on the screen.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as Record<string, unknown>;
    w.__wbCityView = () => {
      const r = box.current?.getBoundingClientRect();
      return r ? { ...viewRef.current, left: r.left, top: r.top } : null;
    };
    return () => void delete w.__wbCityView;
  }, []);

  // Drawn once a frame at most.
  const frame = useRef(0);
  const draw = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = box.current;
      const c = canvas.current;
      if (!el || !c) return;
      const dpr = window.devicePixelRatio || 1;
      const W = Math.max(1, Math.round(el.clientWidth * dpr));
      const H = Math.max(1, Math.round(el.clientHeight * dpr));
      if (c.width !== W || c.height !== H) {
        c.width = W;
        c.height = H;
      }
      const ctx = c.getContext('2d');
      if (ctx) drawCity(ctx, city, viewRef.current, dpr, options);
    });
  }, [city, options]);
  useEffect(draw, [draw, view, fonts]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  useEffect(() => {
    const ro = new ResizeObserver(() => {
      setView((v) => clampView(v));
      draw();
    });
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, [clampView, draw]);

  // The wheel zooms round the cursor (a native listener, so the page itself never zooms).
  useEffect(() => {
    const el = box.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      const speed = e.ctrlKey ? 0.01 : 0.0015;
      setView((v) => {
        const scale = Math.max(fitScale(r.width, r.height), Math.min(MAX_SCALE, v.scale * Math.exp(-e.deltaY * speed)));
        const k = scale / v.scale;
        return clampView({ scale, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k });
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [clampView, fitScale]);

  const at = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (e.clientX - r.left - v.x) / v.scale, y: (e.clientY - r.top - v.y) / v.scale };
  };

  return (
    <div
      ref={box}
      className="absolute inset-0 cursor-grab touch-none overflow-hidden active:cursor-grabbing"
      data-testid="city-canvas"
      onPointerDown={(e) => {
        if (e.button !== 0 && e.button !== 1) return;
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) setView((v) => clampView({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
        const p = at(e);
        onHover?.(p.x >= 0 && p.y >= 0 && p.x <= city.width && p.y <= city.height ? p : null);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onPointerLeave={() => onHover?.(null)}
    >
      <canvas ref={canvas} className="absolute inset-0 size-full" />
    </div>
  );
}
