import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { loadMapFonts } from '../lib/map/text';

// A sheet drawn in meters on screen (a city map, format 15; a building plan, format 16): dragged
// to move it, the wheel to zoom. It opens close in on its middle, or fitted; its view stays within
// the sheet, as a regional map's does: no further out than the whole sheet in the window.

/** Where the sheet is on screen: meter (mx, my) is at (x + mx * scale, y + my * scale) CSS pixels. */
export interface SheetView {
  x: number;
  y: number;
  scale: number;
}

/** A point on the sheet under the pointer, in meters; `px` is one screen pixel in meters. */
export interface SheetPointer {
  x: number;
  y: number;
  px: number;
  alt: boolean;
  shift: boolean;
}

export interface SheetCanvasHandle {
  fit(): void;
  /** Centers the view on a point (meters), at least as close as the view opens. */
  focus(x: number, y: number): void;
}

/** How much of the window the sheet fills when fitted. */
const FIT = 0.94;
/** After panning stops for this long, the map is drawn again; after zooming, a little longer (as on the world map). */
const SETTLE_MS = 110;
const ZOOM_SETTLE_MS = 260;
/** How long drawing must have paused before the picture of the whole map is drawn again: after a change to all of it, and after edits only. */
const WHOLE_AFTER_MS = 400;
const WHOLE_AFTER_EDITS_MS = 2000;

export function SheetCanvas({
  sheet,
  paint,
  look,
  keys,
  openScale,
  maxScale: MAX_SCALE,
  testId,
  backdropTestId,
  hook,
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
  /** What is shown: its ID (another one opens afresh) and its size in meters. */
  sheet: { id: string; width: number; height: number };
  /** Draws the sheet at a view on a canvas (`width` by `height` device pixels). A new function draws it again. */
  paint: (ctx: CanvasRenderingContext2D, view: SheetView, dpr: number) => void;
  /** What the picture of the whole sheet must have been drawn for, to be shown behind it while it moves (the look; a plan's level too). */
  look: string;
  /** What the picture of the whole sheet was drawn from: what changes all of it (drawn again soon), and edits (drawn again after a pause). */
  keys: { all: unknown[]; edits: unknown[] };
  /** How close it opens, in screen pixels per meter, on its middle; null: fitted. */
  openScale: number | null;
  /** The closest zoom, in screen pixels per meter. */
  maxScale: number;
  testId: string;
  backdropTestId: string;
  /** The development hook's name, for automated tests (`window[hook]()` gives the view). */
  hook: string;
  /** The point under the cursor, in meters, or null off the sheet. */
  onHover?: (p: SheetPointer | null) => void;
  /** A click on the map (not a drag), in meters, while looking (mode 'view'). */
  onPick?: (p: { x: number; y: number }) => void;
  /** Something that can be clicked is under the cursor. */
  pointer?: boolean;
  handle?: Ref<SheetCanvasHandle>;
  /**
   * What the left button does: 'view' drags the map and clicks pick; 'hand' only drags the map;
   * 'edit' gives the press to the tool (holding Space, or the middle button, drags the map).
   */
  mode?: 'view' | 'hand' | 'edit';
  /** The tool's press, in meters: true if it takes the drag that follows. */
  onDown?: (p: SheetPointer) => boolean;
  onDrag?: (p: SheetPointer) => void;
  onUp?: (p: SheetPointer) => void;
  /** A double-click while editing. */
  onDouble?: (p: SheetPointer) => void;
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
  const [view, setView] = useState<SheetView>({ x: 0, y: 0, scale: 1 });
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

  const fitScale = useCallback((w: number, h: number) => Math.min(w / sheet.width, h / sheet.height) * FIT, [sheet.width, sheet.height]);

  /** The view kept within the map: no further out than fitted, and not moved past its edges. */
  const clampView = useCallback(
    (v: SheetView): SheetView => {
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
      return { scale, x: axis(v.x, sheet.width, W), y: axis(v.y, sheet.height, H) };
    },
    [sheet.width, sheet.height, fitScale, MAX_SCALE],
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
      const scale = Math.max(viewRef.current.scale, fitScale(W, H), Math.min(MAX_SCALE, openScale ?? 0));
      setView(clampView({ scale, x: W / 2 - x * scale, y: H / 2 - y * scale }));
    },
    [clampView, fitScale, openScale, MAX_SCALE],
  );
  useImperativeHandle(handle, () => ({ fit, focus }), [fit, focus]);

  // A sheet opens close in on its middle (a city map, on the town's), or fitted. The maker's preview
  // laid out again keeps the view; laid out at another size, it is fitted, so the new size is seen.
  const shown = useRef<{ id: string; width: number; height: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const W = el.clientWidth;
    const H = el.clientHeight;
    const before = shown.current;
    shown.current = { id: sheet.id, width: sheet.width, height: sheet.height };
    if (before && before.id === sheet.id) {
      if (before.width !== sheet.width || before.height !== sheet.height) fit();
      return;
    }
    const scale = Math.max(fitScale(W, H), Math.min(MAX_SCALE, openScale ?? 0));
    setView(clampView({ scale, x: W / 2 - (sheet.width / 2) * scale, y: H / 2 - (sheet.height / 2) * scale }));
  }, [sheet, clampView, fit, fitScale, openScale, MAX_SCALE]);

  // Development only: lets automated tests turn meters into points on the screen.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as Record<string, unknown>;
    w[hook] = () => {
      const r = box.current?.getBoundingClientRect();
      return r ? { ...viewRef.current, left: r.left, top: r.top } : null;
    };
    return () => void delete w[hook];
  }, [hook]);

  // While the view moves, the last drawing is moved and scaled to match it, with a picture of the
  // whole map behind it, and the map is drawn again once the view stops (Caleb, after size testing:
  // "as the world map").
  /** The view the canvas was last drawn at; until the next drawing, the canvas is moved and scaled to the view. */
  const [drawn, setDrawn] = useState<SheetView | null>(null);
  const drawnRef = useRef<SheetView | null>(null);
  /** A picture of the whole map, kept behind the canvas and shown while it is moved and scaled. */
  const backdrop = useRef<HTMLCanvasElement>(null);
  /** The picture's scale (screen pixels to a meter) and look. */
  const [whole, setWhole] = useState<{ scale: number; look: string } | null>(null);
  /** What the picture was drawn from: what changes all of it, and the map's own changes (see `keepWhole`). */
  const wholeFrom = useRef<{ all: unknown[]; edits: unknown[] } | null>(null);
  const wholeWait = useRef({ timer: 0, idle: 0 });
  const frame = useRef(0);
  const settle = useRef(0);

  /** The picture's scale for this window: the whole map fitted, at no more than 4,096 pixels a side. */
  const wholeScale = useCallback(
    (el: HTMLElement) => {
      const dpr = window.devicePixelRatio || 1;
      return Math.min(fitScale(el.clientWidth, el.clientHeight), 4096 / dpr / sheet.width, 4096 / dpr / sheet.height);
    },
    [sheet.width, sheet.height, fitScale],
  );
  const wholeKeys = useCallback(
    (el: HTMLElement) => ({
      all: [...keys.all, look, sheet.id, sheet.width, sheet.height, el.clientWidth, el.clientHeight, window.devicePixelRatio],
      edits: keys.edits,
    }),
    [keys, look, sheet.id, sheet.width, sheet.height],
  );
  const stopWhole = useCallback(() => {
    window.clearTimeout(wholeWait.current.timer);
    if (wholeWait.current.idle) cancelIdleCallback(wholeWait.current.idle);
    wholeWait.current = { timer: 0, idle: 0 };
  }, []);
  /** Draws the picture of the whole map; or copies it from the canvas, when that has just drawn the whole map at its scale. */
  const drawWhole = useCallback(
    (from?: { canvas: HTMLCanvasElement; view: SheetView }) => {
      const el = box.current;
      const c = backdrop.current;
      if (!el || !c || !el.clientWidth || !el.clientHeight) return;
      const dpr = window.devicePixelRatio || 1;
      const scale = wholeScale(el);
      const w = Math.max(1, Math.round(sheet.width * scale * dpr));
      const h = Math.max(1, Math.round(sheet.height * scale * dpr));
      if (c.width !== w || c.height !== h) {
        c.width = w;
        c.height = h;
      }
      const ctx = c.getContext('2d');
      if (!ctx) return;
      if (from) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(from.canvas, from.view.x * dpr, from.view.y * dpr, w, h, 0, 0, w, h);
      } else paint(ctx, { x: 0, y: 0, scale }, dpr);
      wholeFrom.current = wholeKeys(el);
      setWhole({ scale, look });
    },
    [sheet.width, sheet.height, paint, look, wholeScale, wholeKeys],
  );
  /**
   * After a drawing: when the map may now differ from the picture of the whole map, the picture is
   * drawn again in idle time once drawing has paused: soon when all of it changed (the look, say),
   * after a longer pause when the map was edited, so it is not drawn again between edits.
   */
  const keepWhole = useCallback(() => {
    stopWhole();
    const el = box.current;
    if (!el) return;
    const keys = wholeKeys(el);
    const w = wholeFrom.current;
    const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);
    const allSame = !!w && same(w.all, keys.all);
    if (allSame && same(w.edits, keys.edits)) return;
    wholeWait.current.timer = window.setTimeout(
      () => {
        wholeWait.current.timer = 0;
        // In idle time, or after another second at most.
        wholeWait.current.idle = requestIdleCallback(
          () => {
            wholeWait.current.idle = 0;
            drawWhole();
          },
          { timeout: 1000 },
        );
      },
      allSame ? WHOLE_AFTER_EDITS_MS : WHOLE_AFTER_MS,
    );
  }, [wholeKeys, drawWhole, stopWhole]);

  const draw = useCallback(() => {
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
    if (!ctx) return;
    const v = viewRef.current;
    paint(ctx, v, dpr);
    drawnRef.current = v;
    // The whole map drawn at the picture's scale: the picture is copied from it.
    if (Math.abs(v.scale - wholeScale(el)) < 1e-9 && v.x >= 0 && v.y >= 0) {
      stopWhole();
      drawWhole({ canvas: c, view: v });
    } else keepWhole();
    // The canvas stops being moved and scaled in the same moment as it is drawn again, so the new
    // drawing is never shown for a frame moved and scaled a second time.
    flushSync(() => setDrawn(v));
  }, [paint, wholeScale, drawWhole, keepWhole, stopWhole]);

  /** Draws on the next frame (the map or how it is drawn changed). */
  const drawSoon = useCallback(() => {
    window.clearTimeout(settle.current);
    settle.current = 0;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      draw();
    });
  }, [draw]);
  /** Draws once the view has stopped moving, unless it was drawn at this view meanwhile. */
  const drawSettled = useCallback(
    (ms: number) => {
      window.clearTimeout(settle.current);
      settle.current = window.setTimeout(() => {
        settle.current = 0;
        const d = drawnRef.current;
        const v = viewRef.current;
        if (d && d.x === v.x && d.y === v.y && d.scale === v.scale) return;
        draw();
      }, ms);
    },
    [draw],
  );
  useEffect(() => drawSoon(), [drawSoon, fonts]);
  const lastScale = useRef<number | null>(null);
  useEffect(() => {
    const zoomed = lastScale.current !== null && view.scale !== lastScale.current;
    lastScale.current = view.scale;
    drawSettled(zoomed ? ZOOM_SETTLE_MS : SETTLE_MS);
  }, [view, drawSettled]);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      window.clearTimeout(settle.current);
      stopWhole();
    },
    [stopWhole],
  );
  // Another map: the picture is of the old one, so it is not shown until drawn again.
  useEffect(() => {
    wholeFrom.current = null;
    setWhole(null);
  }, [sheet.id]);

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
      drawSoon();
      drawTop();
    });
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, [clampView, drawSoon, drawTop]);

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

  const at = (e: React.MouseEvent): SheetPointer => {
    const r = box.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (e.clientX - r.left - v.x) / v.scale, y: (e.clientY - r.top - v.y) / v.scale, px: 1 / v.scale, alt: e.altKey, shift: e.shiftKey };
  };
  // Until it is drawn again, the last drawing moved and scaled to the view, and the picture of the whole map round it (in the same look).
  let transform: string | undefined;
  if (drawn && (drawn.x !== view.x || drawn.y !== view.y || drawn.scale !== view.scale)) {
    const k = view.scale / drawn.scale;
    transform = `translate(${view.x - k * drawn.x}px, ${view.y - k * drawn.y}px) scale(${k})`;
  }
  const showWhole = !!transform && !!whole && whole.look === look;
  const pans = mode === 'hand' || space;
  const shownCursor = panning ? 'grabbing' : pans ? 'grab' : mode === 'edit' ? (cursor ?? 'default') : pointer ? 'pointer' : 'grab';

  return (
    <div
      ref={box}
      className="absolute inset-0 touch-none overflow-hidden"
      style={{ cursor: shownCursor }}
      data-testid={testId}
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
        onHover?.(p.x >= 0 && p.y >= 0 && p.x <= sheet.width && p.y <= sheet.height ? p : null);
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
      <canvas
        ref={backdrop}
        className="pointer-events-none absolute top-0 left-0 origin-top-left"
        data-testid={backdropTestId}
        data-look={whole?.look}
        style={{
          width: whole ? sheet.width * whole.scale : 0,
          height: whole ? sheet.height * whole.scale : 0,
          transform: whole ? `translate(${view.x}px, ${view.y}px) scale(${view.scale / whole.scale})` : undefined,
          visibility: showWhole ? 'visible' : 'hidden',
        }}
      />
      <canvas ref={canvas} className="absolute inset-0 size-full origin-top-left" style={{ transform }} />
      <canvas ref={top} className="pointer-events-none absolute inset-0 size-full" />
    </div>
  );
}
