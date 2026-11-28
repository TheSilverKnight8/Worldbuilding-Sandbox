import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, Maximize, Trash2, X } from 'lucide-react';
import { confirmDialog } from '../components/dialogs';
import { Button, IconButton, Select } from '../components/ui';
import { STRAND_STYLE } from '../lib/diplomacy';
import { slotLooks } from '../lib/map/biomes';
import { NoisyEdges } from '../lib/map/noisy';
import { regionMiddles } from '../lib/map/regions';
import { MapRenderer, type View } from '../lib/map/render';
import { wholeScene } from '../lib/map/scene';
import { addStrand, deleteEntry, getMap, getMapVersion, updateEntry } from '../lib/store';
import { colorOf } from '../lib/world/colors';
import { KIND_LABEL, KIND_PLURAL, STRAND_TYPES, nameOf, readRef, readStrandType, relationsOf, strandLabel, type StrandType } from '../lib/world/entries';
import type { WorldDoc } from '../lib/world/types';

// The diplomacy web (Stage 9, Caleb): a view of its own, beside the map and the entries. Each
// nation, culture and faction sits at the middle of its painted region on a faded copy of the
// map (always the atlas); ones not painted sit in a strip at the side. Strands are lines between
// them, colored by type (Caleb took the proposal). Drag from one to another to make a strand;
// click one, or a line, to see it. The web changes only when Caleb changes it.

type Side = 'nation' | 'culture' | 'faction';
const SIDES: Side[] = ['nation', 'culture', 'faction'];
/** The strip at the right for entries not painted on the map, in pixels. */
const STRIP = 200;
const SETTLE_MS = 120;

interface Marker {
  id: string;
  kind: Side;
  name: string;
  color: string;
  /** On screen, in pixels. */
  x: number;
  y: number;
  side: boolean;
}

/** A marker's shape: a circle for a nation, a diamond for a culture, a square for a faction. */
function MarkerShape({ m, selected }: { m: Marker; selected: boolean }) {
  const stroke = '#2a241c';
  const ring = selected ? <circle cx={m.x} cy={m.y} r={15} fill="none" stroke="#002657" strokeWidth={3} /> : null;
  if (m.kind === 'nation')
    return (
      <>
        {ring}
        <circle cx={m.x} cy={m.y} r={9} fill={m.color} stroke={stroke} strokeWidth={1.6} />
      </>
    );
  if (m.kind === 'culture')
    return (
      <>
        {ring}
        <polygon points={`${m.x},${m.y - 11} ${m.x + 11},${m.y} ${m.x},${m.y + 11} ${m.x - 11},${m.y}`} fill={m.color} stroke={stroke} strokeWidth={1.6} />
      </>
    );
  return (
    <>
      {ring}
      <rect x={m.x - 8} y={m.y - 8} width={16} height={16} fill={m.color} stroke={stroke} strokeWidth={1.6} />
    </>
  );
}

/** A small swatch of a kind's marker, for the filters. */
function KindSwatch({ kind }: { kind: Side }) {
  return (
    <svg width="16" height="16" viewBox="0 0 26 26" aria-hidden className="shrink-0">
      <MarkerShape m={{ id: '', kind, name: '', color: '#d8cfbf', x: 13, y: 13, side: false }} selected={false} />
    </svg>
  );
}

function LineSwatch({ type }: { type: StrandType }) {
  const s = STRAND_STYLE[type];
  return (
    <svg width="28" height="10" aria-hidden className="shrink-0">
      <line x1="2" y1="5" x2="26" y2="5" stroke={s.color} strokeWidth={s.width} strokeDasharray={s.dash?.join(' ')} strokeLinecap={s.round ? 'round' : 'butt'} />
    </svg>
  );
}

/** Distance from p to the segment a-b. */
function toSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

export function DiplomacyView({ world }: { world: WorldDoc }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<MapRenderer | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const [drawn, setDrawn] = useState<View | null>(null);
  const [shownKinds, setShownKinds] = useState<Record<Side, boolean>>({ nation: true, culture: true, faction: true });
  const [shownTypes, setShownTypes] = useState<Record<StrandType, boolean>>(() => Object.fromEntries(STRAND_TYPES.map((t) => [t.value, true])) as Record<StrandType, boolean>);
  const [selected, setSelected] = useState<{ kind: 'marker' | 'strand'; id: string } | null>(null);
  const [pending, setPending] = useState<{ a: string; b: string } | null>(null);
  const [rubber, setRubber] = useState<{ from: string; x: number; y: number } | null>(null);
  const drag = useRef<{ kind: 'pan' | 'link'; x: number; y: number; vx: number; vy: number; from?: string; moved: boolean } | null>(null);

  const map = world.map;
  const data = getMap();
  const version = getMapVersion();

  // The faded atlas under the web: the map as the renderer draws it, without text or overlays.
  const noisy = useMemo(() => (map && data ? new NoisyEdges(data.graph, map.seed) : null), [map?.seed, data]); // eslint-disable-line react-hooks/exhaustive-deps
  const looksKey = map ? JSON.stringify(slotLooks(world, map)) : '';
  const scene = useMemo(
    () => (map && data && noisy ? wholeScene(world, map, data, noisy) : null),
    // The world's other changes (entries, strands) do not change the map's drawing.
    [map, data, noisy, looksKey, version], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Size, and the view fitted to the space left of the strip.
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  const fit = useCallback(() => {
    if (!map || !size.w) return;
    const aw = Math.max(100, size.w - STRIP);
    const scale = Math.min(aw / map.width, size.h / map.height) * 0.94;
    setView({ scale, x: (aw - map.width * scale) / 2, y: (size.h - map.height * scale) / 2 });
  }, [map, size.w, size.h]);
  useEffect(() => {
    if (!view && size.w) fit();
  }, [view, size.w, fit]);

  // Draw the map when it or the size changes, and once a pan or zoom settles.
  useEffect(() => {
    if (!canvas.current || !scene || !view) return;
    renderer.current ??= new MapRenderer(canvas.current);
    const t = window.setTimeout(() => {
      renderer.current!.draw(view, scene, 'atlas');
      setDrawn(view);
    }, drawn ? SETTLE_MS : 0);
    return () => window.clearTimeout(t);
  }, [scene, view, size]); // eslint-disable-line react-hooks/exhaustive-deps

  // The markers: at the middle of their painted region, or in the strip.
  const middles = useMemo(() => {
    const empty = { nation: new Map<string, [number, number]>(), culture: new Map<string, [number, number]>(), faction: new Map<string, [number, number]>() };
    if (!map || !data) return empty;
    return { nation: regionMiddles(map, data, 'nation'), culture: regionMiddles(map, data, 'culture'), faction: regionMiddles(map, data, 'faction') };
  }, [map, data, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const markers = useMemo(() => {
    const list = Object.values(world.records)
      .filter((r): r is typeof r & { kind: Side } => (SIDES as string[]).includes(r.kind) && shownKinds[r.kind as Side])
      .sort((a, b) => SIDES.indexOf(a.kind) - SIDES.indexOf(b.kind) || (a.name || '').localeCompare(b.name || ''));
    const out: Marker[] = [];
    let row = 0;
    for (const r of list) {
      const at = middles[r.kind].get(r.id);
      const base = { id: r.id, kind: r.kind, name: r.name || 'Untitled', color: colorOf(r.fields) };
      if (at && view) out.push({ ...base, x: view.x + at[0] * view.scale, y: view.y + at[1] * view.scale, side: false });
      else out.push({ ...base, x: size.w - STRIP + 26, y: 64 + row++ * 38, side: true });
    }
    // Markers on the map that land on each other are nudged apart.
    const onMap = out.filter((m) => !m.side);
    for (let pass = 0; pass < 12; pass++)
      for (let i = 0; i < onMap.length; i++)
        for (let j = i + 1; j < onMap.length; j++) {
          const a = onMap[i];
          const b = onMap[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d >= 26) continue;
          const push = (26 - d) / 2;
          const ux = d ? dx / d : 1;
          const uy = d ? dy / d : 0;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;
        }
    return out;
  }, [world.records, middles, view, size.w, shownKinds]);
  const byId = useMemo(() => new Map(markers.map((m) => [m.id, m])), [markers]);

  // The strands drawn: both sides shown and the type shown; a pair with several, side by side.
  const lines = useMemo(() => {
    const strands = Object.values(world.records).filter((r) => r.kind === 'strand');
    const pairs = new Map<string, string[]>();
    for (const s of strands) {
      const a = readRef(s.fields.a);
      const b = readRef(s.fields.b);
      if (!a || !b || !byId.has(a) || !byId.has(b) || !shownTypes[readStrandType(s.fields.type)]) continue;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      pairs.set(key, [...(pairs.get(key) ?? []), s.id]);
    }
    const out: { id: string; type: StrandType; x1: number; y1: number; x2: number; y2: number }[] = [];
    for (const [key, ids] of pairs) {
      const [a, b] = key.split('|');
      const A = byId.get(a)!;
      const B = byId.get(b)!;
      const len = Math.hypot(B.x - A.x, B.y - A.y) || 1;
      const nx = -(B.y - A.y) / len;
      const ny = (B.x - A.x) / len;
      ids.forEach((id, i) => {
        const o = (i - (ids.length - 1) / 2) * 6;
        out.push({ id, type: readStrandType(world.records[id].fields.type), x1: A.x + nx * o, y1: A.y + ny * o, x2: B.x + nx * o, y2: B.y + ny * o });
      });
    }
    return out;
  }, [world.records, byId, shownTypes]);

  const markerAt = (x: number, y: number) => {
    let best: Marker | null = null;
    let bd = 14;
    for (const m of markers) {
      const d = Math.hypot(m.x - x, m.y - y);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    return best;
  };
  const lineAt = (x: number, y: number) => {
    let best: string | null = null;
    let bd = 7;
    for (const l of lines) {
      const d = toSegment(x, y, l.x1, l.y1, l.x2, l.y2);
      if (d < bd) {
        bd = d;
        best = l.id;
      }
    }
    return best;
  };

  const local = (e: React.PointerEvent | React.WheelEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.button !== 1) return;
    const p = local(e);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const m = e.button === 0 ? markerAt(p.x, p.y) : null;
    if (m) {
      drag.current = { kind: 'link', x: p.x, y: p.y, vx: 0, vy: 0, from: m.id, moved: false };
      return;
    }
    const l = e.button === 0 ? lineAt(p.x, p.y) : null;
    if (l) {
      setSelected({ kind: 'strand', id: l });
      setPending(null);
      return;
    }
    if (view) drag.current = { kind: 'pan', x: p.x, y: p.y, vx: view.x, vy: view.y, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = local(e);
    if (Math.hypot(p.x - d.x, p.y - d.y) > 4) d.moved = true;
    if (d.kind === 'pan' && view) setView({ ...view, x: d.vx + p.x - d.x, y: d.vy + p.y - d.y });
    else if (d.kind === 'link' && d.moved) setRubber({ from: d.from!, x: p.x, y: p.y });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setRubber(null);
    if (!d) return;
    const p = local(e);
    if (d.kind === 'link') {
      const to = markerAt(p.x, p.y);
      if (d.moved && to && to.id !== d.from) {
        setPending({ a: d.from!, b: to.id });
        setSelected(null);
      } else if (!d.moved) {
        setSelected({ kind: 'marker', id: d.from! });
        setPending(null);
      }
    } else if (!d.moved) {
      setSelected(null);
      setPending(null);
    }
  };
  const onWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      const r = box.current!.getBoundingClientRect();
      const mx = e.clientX - r.left;
      const my = e.clientY - r.top;
      setView((v) => {
        if (!v || !map) return v;
        const min = Math.min((size.w - STRIP) / map.width, size.h / map.height) * 0.3;
        const scale = Math.max(min, Math.min(60, v.scale * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))));
        const k = scale / v.scale;
        return { scale, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k };
      });
    },
    [map, size.w, size.h],
  );
  useEffect(() => {
    const el = box.current!;
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onWheel]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPending(null);
      setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // A strand or entry deleted elsewhere stops being selected.
  useEffect(() => {
    if (selected && !world.records[selected.id]) setSelected(null);
    if (pending && (!world.records[pending.a] || !world.records[pending.b])) setPending(null);
  }, [world.records, selected, pending]);

  // Until the map is drawn again, the last drawing is moved and scaled to match the view.
  let transform: string | undefined;
  if (view && drawn && (view.x !== drawn.x || view.y !== drawn.y || view.scale !== drawn.scale)) {
    const k = view.scale / drawn.scale;
    transform = `translate(${view.x - k * drawn.x}px, ${view.y - k * drawn.y}px) scale(${k})`;
  }

  const make = (type: StrandType) => {
    if (!pending) return;
    const r = addStrand(pending.a, pending.b, type);
    setPending(null);
    if (r.ok) setSelected({ kind: 'strand', id: r.value });
  };
  const strand = selected?.kind === 'strand' ? world.records[selected.id] : undefined;
  const entry = selected?.kind === 'marker' ? world.records[selected.id] : undefined;
  const removeStrand = async () => {
    if (!strand) return;
    const ok = await confirmDialog({ title: 'Delete this strand?', body: 'Its type and free write are deleted.', confirm: 'Delete', danger: true });
    if (ok) await deleteEntry(strand.id);
  };
  const anyEntries = Object.values(world.records).some((r) => (SIDES as string[]).includes(r.kind));
  const sideCount = markers.filter((m) => m.side).length;
  const from = rubber ? byId.get(rubber.from) : undefined;

  return (
    <div className="flex h-full bg-bg">
      <div
        ref={box}
        className="relative min-w-0 flex-1 touch-none select-none overflow-hidden bg-[#efe6d2]"
        style={{ cursor: drag.current?.kind === 'pan' ? 'grabbing' : 'default' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        data-testid="diplomacy-web"
      >
        <canvas ref={canvas} className="absolute inset-0 h-full w-full origin-top-left" style={{ transform }} />
        {/* Faded, so the web stands out. */}
        <div className="pointer-events-none absolute inset-0 bg-[#f7f0e1]/60" />
        {map && (
          <button
            type="button"
            title="Fit the map in the window"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={fit}
            className="absolute left-3 top-3 z-10 flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface/95 px-2.5 text-xs font-medium text-muted shadow-card hover:text-ink"
          >
            <Maximize className="size-4" />
            Fit
          </button>
        )}
        {!map && <p className="absolute left-6 top-6 max-w-sm text-sm text-muted">This world has no map yet: everything sits at the side. Set up the map and paint regions to place them on it.</p>}
        <div className="pointer-events-none absolute inset-y-0 right-0 border-l border-line bg-surface/90" style={{ width: STRIP }}>
          <p className="label-caps px-4 pt-4 text-muted">Not on the map</p>
          {!sideCount && <p className="px-4 pt-2 text-xs text-muted">Everything shown is painted on the map.</p>}
        </div>
        <svg className="absolute inset-0 h-full w-full" aria-label="Diplomacy web">
          {lines.map((l) => {
            const s = STRAND_STYLE[l.type];
            const on = selected?.kind === 'strand' && selected.id === l.id;
            return (
              <g key={l.id} data-testid="strand-line" data-type={l.type}>
                {on && <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke="#002657" strokeOpacity={0.35} strokeWidth={s.width + 7} strokeLinecap="round" />}
                <line x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={s.color} strokeWidth={s.width} strokeDasharray={s.dash?.join(' ')} strokeLinecap={s.round ? 'round' : 'butt'} />
              </g>
            );
          })}
          {from && rubber && <line x1={from.x} y1={from.y} x2={rubber.x} y2={rubber.y} stroke="#002657" strokeWidth={2} strokeDasharray="6 4" data-testid="strand-draft" />}
          {pending && byId.get(pending.a) && byId.get(pending.b) && (
            <line x1={byId.get(pending.a)!.x} y1={byId.get(pending.a)!.y} x2={byId.get(pending.b)!.x} y2={byId.get(pending.b)!.y} stroke="#002657" strokeWidth={2} strokeDasharray="6 4" />
          )}
          {markers.map((m) => (
            <g key={m.id} data-testid="web-marker" data-id={m.id} data-side={m.side ? 'yes' : 'no'} style={{ cursor: 'pointer' }}>
              <MarkerShape m={m} selected={selected?.kind === 'marker' && selected.id === m.id} />
              <text
                x={m.side ? m.x + 18 : m.x}
                y={m.side ? m.y + 4 : m.y + 24}
                textAnchor={m.side ? 'start' : 'middle'}
                className="text-[12px] font-medium"
                fill="#2a241c"
                stroke="#fbf6ea"
                strokeWidth={3}
                paintOrder="stroke"
              >
                {m.name}
              </text>
            </g>
          ))}
        </svg>
      </div>

      <aside className="scrollbar-thin flex w-72 shrink-0 flex-col overflow-y-auto border-l border-line bg-surface">
        {pending && (
          <section className="border-b border-line px-4 py-4" data-testid="new-strand">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="label-caps text-accent">New relation</h2>
              <IconButton label="Cancel (Esc)" className="size-7" onClick={() => setPending(null)}>
                <X className="size-4" />
              </IconButton>
            </div>
            <p className="mb-3 text-sm">
              {nameOf(world, pending.a)} and {nameOf(world, pending.b)}
            </p>
            <div className="grid grid-cols-1 gap-1" role="group" aria-label="Relation type">
              {STRAND_TYPES.map((t) => (
                <button key={t.value} type="button" onClick={() => make(t.value)} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-raised">
                  <LineSwatch type={t.value} />
                  {t.label}
                </button>
              ))}
            </div>
          </section>
        )}
        {strand && (
          <section className="border-b border-line px-4 py-4" data-testid="selected-strand">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="label-caps text-accent">Strand</h2>
              <IconButton label="Done (Esc)" className="size-7" onClick={() => setSelected(null)}>
                <X className="size-4" />
              </IconButton>
            </div>
            <p className="mb-3 text-sm">
              {readRef(strand.fields.a) ? nameOf(world, readRef(strand.fields.a)!) : 'Not set'} and {readRef(strand.fields.b) ? nameOf(world, readRef(strand.fields.b)!) : 'Not set'}
            </p>
            <label className="mb-3 block space-y-1">
              <span className="block text-sm">Type</span>
              <Select value={readStrandType(strand.fields.type)} aria-label="Strand type" className="h-9 w-full text-sm" onChange={(e) => updateEntry(strand.id, { fields: { type: e.target.value } })}>
                {STRAND_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </label>
            <div className="flex flex-wrap gap-2">
              <Link to={`/world/${world.id}/entries/${strand.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-navy px-3 text-sm font-medium text-on-accent hover:bg-navy/90">
                <BookOpen className="size-4" />
                Open the strand
              </Link>
              <Button size="sm" variant="danger" onClick={() => void removeStrand()}>
                <Trash2 className="size-4" />
                Delete
              </Button>
            </div>
          </section>
        )}
        {entry && (
          <section className="border-b border-line px-4 py-4" data-testid="selected-marker">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="label-caps text-accent">{KIND_LABEL[entry.kind]}</h2>
              <IconButton label="Done (Esc)" className="size-7" onClick={() => setSelected(null)}>
                <X className="size-4" />
              </IconButton>
            </div>
            <p className="mb-2 flex items-center gap-2 text-sm font-medium">
              <span className="size-4 rounded border border-navy/20" style={{ background: colorOf(entry.fields) }} />
              {entry.name || 'Untitled'}
            </p>
            <ul className="mb-3 space-y-1 text-sm" aria-label="Its relations">
              {relationsOf(world, entry.id).map(({ strand: s, other, type }) => (
                <li key={s.id}>
                  <button type="button" className="flex w-full items-center gap-2 rounded-lg px-1 py-0.5 text-left hover:bg-raised" onClick={() => setSelected({ kind: 'strand', id: s.id })}>
                    <LineSwatch type={type} />
                    <span className="truncate">
                      {strandLabel(type)}: {other ? nameOf(world, other) : 'not set'}
                    </span>
                  </button>
                </li>
              ))}
              {!relationsOf(world, entry.id).length && <li className="text-xs text-muted">No relations yet. Drag from it to another to add one.</li>}
            </ul>
            <Link to={`/world/${world.id}/entries/${entry.id}`} className="inline-flex items-center gap-1.5 text-sm text-navy hover:underline">
              <BookOpen className="size-4" />
              Open the entry
            </Link>
          </section>
        )}
        <section className="space-y-4 px-4 py-4">
          <div>
            <h2 className="label-caps mb-2 text-muted">Show</h2>
            <div className="space-y-1">
              {SIDES.map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={shownKinds[k]} onChange={() => setShownKinds((s) => ({ ...s, [k]: !s[k] }))} />
                  <KindSwatch kind={k} />
                  {KIND_PLURAL[k]}
                </label>
              ))}
            </div>
          </div>
          <div>
            <h2 className="label-caps mb-2 text-muted">Strands</h2>
            <div className="space-y-1">
              {STRAND_TYPES.map((t) => (
                <label key={t.value} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={shownTypes[t.value]} onChange={() => setShownTypes((s) => ({ ...s, [t.value]: !s[t.value] }))} />
                  <LineSwatch type={t.value} />
                  {t.label}
                </label>
              ))}
            </div>
          </div>
          <p className="text-xs text-muted">
            {anyEntries
              ? 'Drag from one nation, culture or faction to another to add a relation, then pick its type. Click one, or a line, to see it. Drag the map to move it; the wheel zooms.'
              : 'No nations, cultures or factions yet. Add them in Entries, or paint them in the map’s Regions mode.'}
          </p>
        </section>
      </aside>
    </div>
  );
}
