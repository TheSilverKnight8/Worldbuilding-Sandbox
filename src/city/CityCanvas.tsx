import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { drawCity, type CityDrawOptions, type CityView } from '../lib/city/render';
import { loadMapFonts } from '../lib/map/text';
import type { CityMap } from '../lib/world/types';

// A city map on screen (format 15): dragged to move it, the wheel to zoom. It opens close in on
// the town's middle; its view stays within the map, as a regional map's does: no further out than
// the whole map in the window.

/** A point on the map under the pointer, in meters; `px` is one screen pixel in meters. */
export interface CityPointer {
  x: number;
  y: number;
  px: number;
  alt: boolean;
  shift: boolean;
}

export interface CityCanvasHandle {
  fit(): void;
  /** Centers the view on a point (meters), at least as close as the view opens. */
  focus(x: number, y: number): void;
}

/** How much of the window the map fills when fitted, and the closest zoom (screen pixels per meter). */
const FIT = 0.94;
const MAX_SCALE = 12;
/**
 * How close a city map opens, in screen pixels per meter, on the town's middle (Caleb: "like the
 * default SimCity view but top down"; his pick from four zooms: about 330 m across a window 1,600
 * pixels wide). Fit shows the whole map.
 */
export const OPEN_SCALE = 5;

export function CityCanvas({
  city,
  options,
  onHover,
  onPick,
  pointer,
  handle,
  mode = 'view',
  onDown,
  onDrag,
  onUp,
  onDouble,
  onCancel,
  overlay,
  cursor,
}: {
  city: CityMap;
  options: CityDrawOptions;
  /** The point under the cursor, in meters, or null off the map. */
  onHover?: (p: CityPointer | null) => void;
  /** A click on the map (not a drag), in meters, while looking (mode 'view'). */
  onPick?: (p: { x: number; y: number }) => void;
  /** Something that can be clicked is under the cursor. */
  pointer?: boolean;
  handle?: Ref<CityCanvasHandle>;
  /**
   * What the left button does: 'view' drags the map and clicks pick; 'hand' only drags the map;
   * 'edit' gives the press to the tool (holding Space, or the middle button, drags the map).
   */
  mode?: 'view' | 'hand' | 'edit';
  /** The tool's press, in meters: true if it takes the drag that follows. */
  onDown?: (p: CityPointer) => boolean;
  onDrag?: (p: CityPointer) => void;
  onUp?: (p: CityPointer) => void;
  /** A double-click while editing. */
  onDouble?: (p: CityPointer) => void;
  /** The tool's drag lost (the window lost the pointer): what it was doing is dropped. */
  onCancel?: () => void;
  /** Drawn over the map, in meters (what a tool will do, what is selected). */
  overlay?: (ctx: CanvasRenderingContext2D, px: number) => void;
  /** The cursor while editing. */
  cursor?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const [space, setSpace] = useState(false);
  const [view, setView] = useState<CityView>({ x: 0, y: 0, scale: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [fonts, setFonts] = useState(false);
  const drag = useRef<{ kind: 'pan' | 'tool'; x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const [panning, setPanning] = useState(false);

  // Holding Space drags the map while editing (as on the world map), unless typing.
  useEffect(() => {
    if (mode !== 'edit') return setSpace(false);
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    };
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !typing(e)) {
        e.preventDefault();
        setSpace(true);
      }
    };
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpace(false);
    const blur = () => setSpace(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [mode]);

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
  const focus = useCallback(
    (x: number, y: number) => {
      const el = box.current;
      if (!el) return;
      const W = el.clientWidth;
      const H = el.clientHeight;
      const scale = Math.max(viewRef.current.scale, fitScale(W, H), Math.min(MAX_SCALE, OPEN_SCALE));
      setView(clampView({ scale, x: W / 2 - x * scale, y: H / 2 - y * scale }));
    },
    [clampView, fitScale],
  );
  useImperativeHandle(handle, () => ({ fit, focus }), [fit, focus]);

  // A city map opens close in on its middle (the town's). The maker's preview laid out again keeps
  // the view; laid out at another size, it is fitted, so the new size is seen.
  const shown = useRef<{ id: string; width: number; height: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const W = el.clientWidth;
    const H = el.clientHeight;
    const before = shown.current;
    shown.current = { id: city.id, width: city.width, height: city.height };
    if (before && before.id === city.id) {
      if (before.width !== city.width || before.height !== city.height) fit();
      return;
    }
    const scale = Math.max(fitScale(W, H), Math.min(MAX_SCALE, OPEN_SCALE));
    setView(clampView({ scale, x: W / 2 - (city.width / 2) * scale, y: H / 2 - (city.height / 2) * scale }));
  }, [city, clampView, fit, fitScale]);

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

  // The overlay: what the tool will do, and what is selected; drawn on its own canvas, so the map is not drawn again for it.
  const topFrame = useRef(0);
  const drawTop = useCallback(() => {
    cancelAnimationFrame(topFrame.current);
    topFrame.current = requestAnimationFrame(() => {
      const el = box.current;
      const c = top.current;
      if (!el || !c) return;
      const dpr = window.devicePixelRatio || 1;
      const W = Math.max(1, Math.round(el.clientWidth * dpr));
      const H = Math.max(1, Math.round(el.clientHeight * dpr));
      if (c.width !== W || c.height !== H) {
        c.width = W;
        c.height = H;
      }
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (!overlay) return;
      const v = viewRef.current;
      ctx.setTransform(v.scale * dpr, 0, 0, v.scale * dpr, v.x * dpr, v.y * dpr);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      overlay(ctx, 1 / v.scale);
    });
  }, [overlay]);
  useEffect(drawTop, [drawTop, view]);
  useEffect(() => () => cancelAnimationFrame(topFrame.current), []);

  useEffect(() => {
    const ro = new ResizeObserver(() => {
      setView((v) => clampView(v));
      draw();
      drawTop();
    });
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, [clampView, draw, drawTop]);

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

  const at = (e: React.MouseEvent): CityPointer => {
    const r = box.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (e.clientX - r.left - v.x) / v.scale, y: (e.clientY - r.top - v.y) / v.scale, px: 1 / v.scale, alt: e.altKey, shift: e.shiftKey };
  };
  const pans = mode === 'hand' || space;
  const shownCursor = panning ? 'grabbing' : pans ? 'grab' : mode === 'edit' ? (cursor ?? 'default') : pointer ? 'pointer' : 'grab';

  return (
    <div
      ref={box}
      className="absolute inset-0 touch-none overflow-hidden"
      style={{ cursor: shownCursor }}
      data-testid="city-canvas"
      onPointerDown={(e) => {
        if (e.button !== 0 && e.button !== 1) return;
        const start = { x: e.clientX, y: e.clientY, vx: viewRef.current.x, vy: viewRef.current.y, moved: false };
        if (e.button === 0 && mode === 'edit' && !space) {
          // The tool's, if it takes it.
          if (onDown?.(at(e))) {
            (e.currentTarget as Element).setPointerCapture(e.pointerId);
            drag.current = { kind: 'tool', ...start };
          }
          return;
        }
        e.preventDefault();
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        drag.current = { kind: 'pan', ...start };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        const p = at(e);
        if (d) {
          if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true;
          if (d.kind === 'tool') onDrag?.(p);
          else if (d.moved) {
            if (!panning) setPanning(true);
            setView((v) => clampView({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
          }
        }
        onHover?.(p.x >= 0 && p.y >= 0 && p.x <= city.width && p.y <= city.height ? p : null);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        setPanning(false);
        if (!d) return;
        if (d.kind === 'tool') onUp?.(at(e));
        else if (!d.moved && e.button === 0 && mode === 'view') onPick?.(at(e));
      }}
      onPointerCancel={() => {
        const d = drag.current;
        drag.current = null;
        setPanning(false);
        if (d?.kind === 'tool') onCancel?.();
      }}
      onDoubleClick={(e) => {
        if (mode === 'edit' && !space && e.button === 0) onDouble?.(at(e));
      }}
      onPointerLeave={() => onHover?.(null)}
    >
      <canvas ref={canvas} className="absolute inset-0 size-full" />
      <canvas ref={top} className="pointer-events-none absolute inset-0 size-full" />
    </div>
  );
}
