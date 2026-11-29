import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, ChevronDown, ChevronRight, Maximize, Plus, Trash2, X, ZoomIn } from 'lucide-react';
import { confirmDialog } from '../components/dialogs';
import { Button, IconButton, Input, Segmented, cx } from '../components/ui';
import { eventDates } from '../entries/EventsSection';
import { FieldEditor } from '../entries/fields';
import { paperUrl } from '../lib/map/paper';
import { addEntry, deleteEntry, updateEntry } from '../lib/store';
import { FIELDS, KIND_LABEL, MONTHS, formatDate, readDate } from '../lib/world/entries';
import { foundings, inAge, timelineAges, timelineEvents, yearLabel, type Age } from '../lib/world/timeline';
import type { WorldDoc, WorldRecord } from '../lib/world/types';

// The master timeline (Stage 10, Caleb: a view of its own; one master timeline with expandable
// ages; shown as a horizontal line or a list, switchable; events may span time; founding dates
// shown too, with a switch). An age collapsed hides the events dated inside it (unless another
// age they fall in is open), in both the line and the list.
//
// The line and the list are drawn in the atlas style, always (Caleb): on the atlas's parchment,
// in its inks and type (ages in small capitals, events in Garamond). The toolbar and the panel
// at the right stay in the app's style.

type Mode = 'line' | 'list';

/** The atlas's inks: text and lines, a softer brown for dates and founding dates, a selection, and the paper (behind dots). */
const INK = '#3b2f22';
const DARK = '#2c2217';
const SEPIA = '#6e5b41';
const MARK = '#7c2f1d';
const PAPER = '#f3ead4';

interface Item {
  id: string;
  kind: 'event' | 'founding';
  name: string;
  t0: number;
  t1: number;
  span: boolean;
}

/** Ticks for a scale of `px` pixels per year: years in round steps, or months, or days. */
function ticks(t0: number, t1: number, px: number) {
  const out: { t: number; label: string; major: boolean }[] = [];
  if (px >= 15000) {
    // Days.
    for (let y = Math.floor(t0); y <= Math.ceil(t1); y++)
      for (let m = 0; m < 12; m++)
        for (let d = 0; d < 31; d += px >= 40000 ? 1 : 7) {
          const t = y + (m * 30.44 + d) / 365.25;
          if (t >= t0 && t <= t1) out.push({ t, label: d === 0 ? `${MONTHS[m].slice(0, 3)} ${yearLabel(y)}` : String(d + 1), major: d === 0 });
        }
    return out;
  }
  if (px >= 600) {
    for (let y = Math.floor(t0); y <= Math.ceil(t1); y++)
      for (let m = 0; m < 12; m += px >= 1500 ? 1 : 3) {
        const t = y + m / 12;
        if (t >= t0 && t <= t1) out.push({ t, label: m === 0 ? yearLabel(y) : MONTHS[m].slice(0, 3), major: m === 0 });
      }
    return out;
  }
  // Round calendar years (there is no year 0: 1 BC is just before AD 1), so the BC side reads 100 BC, 200 BC.
  const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
  const step = steps.find((s) => s * px >= 70) ?? 100000;
  const real = (t: number) => (t >= 1 ? t : t - 1);
  for (let y = Math.ceil(real(t0) / step) * step; y <= real(t1); y += step) {
    if (y === 0) continue;
    out.push({ t: y > 0 ? y : y + 1, label: y > 0 ? String(y) : `${-y} BC`, major: y % (step * 5) === 0 });
  }
  return out;
}

/** Packs spans into lanes (no two overlapping in one lane): the lane of each. */
function lanes<T>(list: T[], from: (x: T) => number, to: (x: T) => number) {
  const ends: number[] = [];
  return list.map((x) => {
    let lane = ends.findIndex((e) => e <= from(x));
    if (lane < 0) lane = ends.length;
    ends[lane] = to(x);
    return lane;
  });
}

export function TimelineView({ world }: { world: WorldDoc }) {
  const [mode, setMode] = useState<Mode>('line');
  const [showFoundings, setShowFoundings] = useState(true);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<{ t0: number; px: number } | null>(null);
  const drag = useRef<{ x: number; t0: number; moved: boolean } | null>(null);

  const events = useMemo(() => timelineEvents(world), [world]);
  const ages = useMemo(() => timelineAges(world), [world]);
  const founds = useMemo(() => (showFoundings ? foundings(world) : []), [world, showFoundings]);
  const undated = useMemo(
    () =>
      Object.values(world.records)
        .filter((r) => (r.kind === 'event' && !events.some((e) => e.record.id === r.id)) || (r.kind === 'timeline' && !ages.some((a) => a.record.id === r.id)))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [world.records, events, ages],
  );

  // What is shown: an event (or founding) inside ages that are all collapsed is hidden.
  const items: Item[] = useMemo(() => {
    const list: Item[] = [
      ...events.map((e) => ({ id: e.record.id, kind: 'event' as const, name: e.record.name || 'Untitled', t0: e.t0, t1: e.t1, span: !!e.end })),
      ...founds.map((f) => ({ id: f.record.id, kind: 'founding' as const, name: `${f.record.name || 'Untitled'} founded`, t0: f.t, t1: f.t, span: false })),
    ];
    return list.sort((a, b) => a.t0 - b.t0);
  }, [events, founds]);
  const visible = useCallback(
    (it: { t0: number }) => {
      const holders = ages.filter((a) => inAge(it, a));
      return !holders.length || holders.some((a) => !collapsed.has(a.record.id));
    },
    [ages, collapsed],
  );
  const toggle = (id: string) =>
    setCollapsed((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  // ---------------------------------------------------------------- the horizontal line

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, [mode]);
  const fitTo = useCallback(
    (a: number, b: number) => {
      if (!size.w) return;
      const span = Math.max(b - a, 1 / 365);
      // Room at the right for the names of the last events.
      const px = Math.max(40, size.w - 260) / span;
      setView({ t0: a - 40 / px, px });
    },
    [size.w],
  );
  const fitAll = useCallback(() => {
    const ts = [...items.flatMap((i) => [i.t0, i.t1]), ...ages.flatMap((a) => [a.t0, a.t1])];
    if (!ts.length) return fitTo(0, 100);
    fitTo(Math.min(...ts), Math.max(...ts));
  }, [items, ages, fitTo]);
  useEffect(() => {
    if (!view && size.w && mode === 'line') fitAll();
  }, [view, size.w, mode, fitAll]);
  const onWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const r = box.current!.getBoundingClientRect();
    const mx = e.clientX - r.left;
    setView((v) => {
      if (!v) return v;
      const px = Math.max(1e-4, Math.min(200000, v.px * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))));
      const t = v.t0 + mx / v.px;
      return { px, t0: t - mx / px };
    });
  }, []);
  useEffect(() => {
    const el = box.current;
    if (!el || mode !== 'line') return;
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [onWheel, mode]);

  const xOf = (t: number) => (view ? (t - view.t0) * view.px : 0);
  const tEnd = view ? view.t0 + size.w / view.px : 0;
  const ageLane = useMemo(() => lanes(ages, (a) => a.t0, (a) => a.t1), [ages]);
  const ageRows = ages.length ? Math.max(...ageLane) + 1 : 0;
  const axisY = 28 + ageRows * 34 + 18;
  const shown = items.filter(visible);
  // Events below the axis, in lanes so their labels do not overlap (labels about 7 px a letter).
  const evLane = useMemo(
    () =>
      view
        ? lanes(
            shown,
            (i) => xOf(i.t0),
            (i) => Math.max(xOf(i.t1), xOf(i.t0) + 14 + i.name.length * 7) + 10,
          )
        : [],
    [shown, view], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const sel = selected ? world.records[selected] : undefined;
  const make = (kind: 'event' | 'timeline') => {
    const r = addEntry(kind, kind === 'event' ? 'New event' : 'New age');
    if (r.ok) setSelected(r.value);
  };
  const remove = async (r: WorldRecord) => {
    const ok = await confirmDialog({ title: `Delete ${r.name || 'this'}?`, body: 'Its dates and free write are deleted.', confirm: 'Delete', danger: true });
    if (ok) {
      await deleteEntry(r.id);
      setSelected(null);
    }
  };
  useEffect(() => {
    if (selected && !world.records[selected]) setSelected(null);
  }, [selected, world.records]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelected(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const selAge = sel?.kind === 'timeline' ? ages.find((a) => a.record.id === sel.id) : undefined;

  return (
    <div className="flex h-full bg-bg">
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
          <Segmented<Mode>
            size="sm"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'line', label: 'Line' },
              { value: 'list', label: 'List' },
            ]}
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showFoundings} onChange={() => setShowFoundings((v) => !v)} />
            Founding dates
          </label>
          {mode === 'line' && (
            <Button size="sm" variant="secondary" onClick={fitAll}>
              <Maximize className="size-4" />
              Fit
            </Button>
          )}
          <span className="flex-1" />
          <Button size="sm" variant="secondary" onClick={() => make('timeline')}>
            <Plus className="size-4" />
            New age
          </Button>
          <Button size="sm" variant="primary" onClick={() => make('event')}>
            <Plus className="size-4" />
            New event
          </Button>
        </div>

        {mode === 'line' ? (
          <div
            ref={box}
            className="atlas-sheet relative min-h-0 flex-1 touch-none select-none overflow-hidden"
            style={{ backgroundImage: `url(${paperUrl()})` }}
            onPointerDown={(e) => {
              if (!view || (e.target as Element).closest('[data-item]')) return;
              (e.currentTarget as Element).setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, t0: view.t0, moved: false };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || !view) return;
              if (Math.abs(e.clientX - d.x) > 3) d.moved = true;
              setView({ ...view, t0: d.t0 - (e.clientX - d.x) / view.px });
            }}
            onPointerUp={() => {
              if (drag.current && !drag.current.moved) setSelected(null);
              drag.current = null;
            }}
            data-testid="timeline-line"
          >
            {view && (
              <svg className="absolute inset-0 h-full w-full" aria-label="Timeline">
                {/* Ages: bands in lanes above the line. */}
                {ages.map((a, i) => {
                  const x0 = xOf(a.t0);
                  const x1 = xOf(a.t1);
                  if (x1 < -10 || x0 > size.w + 10) return null;
                  const y = 20 + ageLane[i] * 34;
                  const open = !collapsed.has(a.record.id);
                  const count = items.filter((it) => inAge(it, a)).length;
                  const on = selected === a.record.id;
                  return (
                    <g key={a.record.id} data-item="age" data-id={a.record.id} style={{ cursor: 'pointer' }} onClick={() => setSelected(a.record.id)}>
                      <rect x={x0} y={y} width={Math.max(2, x1 - x0)} height={26} fill={a.color} fillOpacity={0.2} stroke={on ? MARK : a.color} strokeWidth={on ? 2.4 : 1.3} />
                      {x1 - x0 > 8 && <rect x={x0 + 2.5} y={y + 2.5} width={x1 - x0 - 5} height={21} fill="none" stroke={a.color} strokeOpacity={0.7} strokeWidth={0.6} />}
                      <line x1={x0} y1={y + 26} x2={x0} y2={axisY} stroke={a.color} strokeOpacity={0.5} strokeDasharray="3 3" />
                      <line x1={x1} y1={y + 26} x2={x1} y2={axisY} stroke={a.color} strokeOpacity={0.5} strokeDasharray="3 3" />
                      <svg x={Math.max(x0, 0)} y={y} width={Math.max(0, Math.min(x1, size.w) - Math.max(x0, 0))} height={26}>
                        <g
                          data-item="age-toggle"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggle(a.record.id);
                          }}
                        >
                          <rect x={0} y={0} width={22} height={26} fill="transparent" />
                          <path d={open ? 'M7 10 l5 6 l5 -6' : 'M9 8 l6 5 l-6 5'} fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
                        </g>
                        <text x={24} y={18} className="font-fell text-[14.5px]" fill={DARK} letterSpacing="0.03em">
                          {a.record.name || 'Untitled'}
                          {!open && count ? ` (${count} hidden)` : ''}
                        </text>
                      </svg>
                    </g>
                  );
                })}
                {/* The line (a double rule, as under an atlas page's title) and its ticks. */}
                <line x1={0} y1={axisY} x2={size.w} y2={axisY} stroke={INK} strokeWidth={1.6} />
                <line x1={0} y1={axisY + 3.5} x2={size.w} y2={axisY + 3.5} stroke={INK} strokeWidth={0.75} />
                {ticks(view.t0, tEnd, view.px).map((k) => (
                  <g key={k.t}>
                    <line x1={xOf(k.t)} y1={axisY - (k.major ? 8 : 4.5)} x2={xOf(k.t)} y2={axisY} stroke={INK} strokeWidth={1} />
                    <text x={xOf(k.t)} y={axisY + 22} textAnchor="middle" className={cx('font-garamond text-[13.5px]', k.major ? 'font-semibold' : '')} fill={SEPIA}>
                      {k.label}
                    </text>
                  </g>
                ))}
                {/* Events below: a dot, or a bar for one that spans time; founding dates as small diamonds. */}
                {shown.map((it, i) => {
                  const x0 = xOf(it.t0);
                  const x1 = xOf(it.t1);
                  if (Math.max(x1, x0 + it.name.length * 7) < -10 || x0 > size.w + 10) return null;
                  const y = axisY + 40 + evLane[i] * 26;
                  const on = selected === it.id;
                  const color = it.kind === 'founding' ? '#8a6d45' : INK;
                  return (
                    <g key={`${it.kind}${it.id}`} data-item={it.kind} data-id={it.id} style={{ cursor: 'pointer' }} onClick={() => setSelected(it.id)}>
                      <line x1={x0} y1={axisY} x2={x0} y2={y} stroke={color} strokeOpacity={0.3} />
                      {it.span ? (
                        <rect x={x0} y={y - 4.5} width={Math.max(4, x1 - x0)} height={9} fill={color} fillOpacity={on ? 0.85 : 0.55} stroke={on ? MARK : color} strokeWidth={on ? 2 : 0.8} />
                      ) : it.kind === 'founding' ? (
                        <path d={`M${x0} ${y - 5.5} l5.5 5.5 l-5.5 5.5 l-5.5 -5.5 z`} fill={color} stroke={on ? MARK : PAPER} strokeWidth={on ? 2 : 1.2} />
                      ) : (
                        <circle cx={x0} cy={y} r={on ? 5.5 : 4.5} fill={color} stroke={on ? MARK : PAPER} strokeWidth={on ? 2 : 1.2} />
                      )}
                      <text x={(it.span ? Math.max(x1, x0) : x0) + 9} y={y + 4.5} className={cx('font-garamond text-[14.5px]', it.kind === 'founding' ? 'italic' : 'font-medium')} fill={on ? MARK : it.kind === 'founding' ? SEPIA : DARK}>
                        {it.name}
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}
            {!items.length && !ages.length && <p className="absolute left-6 top-6 text-lg italic text-[#6e5b41]">Nothing on the timeline yet. Add an event or an age, then give it a date.</p>}
          </div>
        ) : (
          <TimelineList world={world} ages={ages} items={items} collapsed={collapsed} toggle={toggle} selected={selected} onSelect={setSelected} />
        )}
      </section>

      <aside className="scrollbar-thin flex w-80 shrink-0 flex-col overflow-y-auto border-l border-line bg-surface">
        {sel && (sel.kind === 'event' || sel.kind === 'timeline') ? (
          <section className="panel-fields border-b border-line px-4 py-4" data-testid="timeline-selected">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="label-caps text-accent">{KIND_LABEL[sel.kind]}</h2>
              <IconButton label="Done (Esc)" className="size-7" onClick={() => setSelected(null)}>
                <X className="size-4" />
              </IconButton>
            </div>
            <NameInput key={sel.id} record={sel} />
            <div className="mt-3 space-y-3">
              {FIELDS[sel.kind].map((def) => (
                <div key={def.key} className="space-y-1">
                  <span className="block text-xs text-muted">{def.label}</span>
                  <FieldEditor def={def} entry={sel} doc={world} />
                </div>
              ))}
            </div>
            {selAge && (
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" onClick={() => toggle(selAge.record.id)}>
                  {collapsed.has(selAge.record.id) ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
                  {collapsed.has(selAge.record.id) ? 'Expand' : 'Collapse'}
                </Button>
                {mode === 'line' && (
                  <Button size="sm" variant="secondary" onClick={() => fitTo(selAge.t0, selAge.t1)}>
                    <ZoomIn className="size-4" />
                    Zoom to it
                  </Button>
                )}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to={`/world/${world.id}/entries/${sel.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-navy px-3 text-sm font-medium text-on-accent hover:bg-navy/90">
                <BookOpen className="size-4" />
                Open the page
              </Link>
              <Button size="sm" variant="danger" onClick={() => void remove(sel)}>
                <Trash2 className="size-4" />
                Delete
              </Button>
            </div>
          </section>
        ) : sel ? (
          <section className="border-b border-line px-4 py-4" data-testid="timeline-selected">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="label-caps text-accent">Founded</h2>
              <IconButton label="Done (Esc)" className="size-7" onClick={() => setSelected(null)}>
                <X className="size-4" />
              </IconButton>
            </div>
            <p className="text-sm font-medium">{sel.name || 'Untitled'}</p>
            <p className="mb-3 text-sm text-muted">
              {KIND_LABEL[sel.kind]}, founded {readDate(sel.fields.founded) ? formatDate(readDate(sel.fields.founded)!) : ''}
            </p>
            <Link to={`/world/${world.id}/entries/${sel.id}`} className="inline-flex items-center gap-1.5 text-sm text-navy hover:underline">
              <BookOpen className="size-4" />
              Open the entry
            </Link>
          </section>
        ) : null}
        <section className="px-4 py-4">
          <h2 className="label-caps mb-2 text-muted">Not on the timeline yet</h2>
          {undated.length ? (
            <ul className="space-y-0.5" aria-label="Not on the timeline yet">
              {undated.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setSelected(r.id)} className={cx('flex w-full items-baseline justify-between gap-2 rounded-lg px-2 py-1 text-left text-sm', selected === r.id ? 'bg-navy text-on-accent' : 'hover:bg-raised')}>
                    <span className="truncate">{r.name || 'Untitled'}</span>
                    <span className={cx('shrink-0 text-xs', selected === r.id ? 'text-on-accent/80' : 'text-muted')}>{r.kind === 'event' ? 'needs a date' : 'needs both dates'}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">Every event and age has its dates.</p>
          )}
          <p className="mt-4 text-xs text-muted">
            One timeline for the whole world. Ages are named spans of dates; the events dated inside an age belong to it, and ages may overlap. Collapse an age to hide its events. {mode === 'line' ? 'Drag the line to move along it; the wheel zooms, from millennia down to days.' : ''}
          </p>
        </section>
      </aside>
    </div>
  );
}

/** An event's or age's name, edited beside the timeline (saved when the field is left). */
function NameInput({ record }: { record: WorldRecord }) {
  const [name, setName] = useState(record.name);
  useEffect(() => setName(record.name), [record.name]);
  return (
    <label className="block space-y-1">
      <span className="block text-xs text-muted">{record.kind === 'event' ? 'Title' : 'Name'}</span>
      <Input value={name} aria-label={record.kind === 'event' ? 'Title' : 'Name'} className="h-9 text-sm" onChange={(e) => setName(e.target.value)} onBlur={() => name !== record.name && updateEntry(record.id, { name })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
    </label>
  );
}

/** The timeline as a list: ages as sections that open and close (each with the events dated inside it), events outside every age between them, in date order. */
function TimelineList({
  world,
  ages,
  items,
  collapsed,
  toggle,
  selected,
  onSelect,
}: {
  world: WorldDoc;
  ages: Age[];
  items: Item[];
  collapsed: Set<string>;
  toggle: (id: string) => void;
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const loose = items.filter((it) => !ages.some((a) => inAge(it, a)));
  const rows = [...ages.map((a) => ({ t: a.t0, age: a, item: null as Item | null })), ...loose.map((it) => ({ t: it.t0, age: null as Age | null, item: it }))].sort((a, b) => a.t - b.t);
  const itemRow = (it: Item) => {
    const r = world.records[it.id];
    const when = it.kind === 'founding' ? (readDate(r.fields.founded) ? formatDate(readDate(r.fields.founded)!) : '') : eventDates(r);
    return (
      <li key={`${it.kind}${it.id}`}>
        <button type="button" onClick={() => onSelect(it.id)} data-item={it.kind} data-selected={selected === it.id ? 'yes' : undefined} className="atlas-row">
          <span className="atlas-date">{when}</span>
          <span className={cx('truncate', it.kind === 'founding' ? 'italic text-[#6e5b41]' : 'font-medium text-[#2c2217]')}>{it.name}</span>
        </button>
      </li>
    );
  };
  const paper = { backgroundImage: `url(${paperUrl()})` };
  if (!rows.length)
    return (
      <p className="atlas-sheet min-h-0 flex-1 p-6 text-lg italic" style={paper}>
        Nothing on the timeline yet. Add an event or an age, then give it a date.
      </p>
    );
  return (
    <ul className="atlas-sheet scrollbar-thin min-h-0 flex-1 overflow-y-auto px-8 py-6" style={paper} aria-label="Timeline list" data-testid="timeline-list">
      {rows.map(({ age, item }) =>
        age ? (
          <li key={age.record.id} className="atlas-age" data-item="age" data-id={age.record.id}>
            <div className="atlas-age-head flex items-center gap-2 px-1 py-1.5" data-selected={selected === age.record.id ? 'yes' : undefined}>
              <button type="button" aria-label={collapsed.has(age.record.id) ? `Expand ${age.record.name}` : `Collapse ${age.record.name}`} title={collapsed.has(age.record.id) ? 'Expand' : 'Collapse'} className="atlas-chevron" onClick={() => toggle(age.record.id)}>
                {collapsed.has(age.record.id) ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
              </button>
              <span className="size-3.5 shrink-0 border border-[#3b2f22]/60" style={{ background: age.color }} />
              <button type="button" className="min-w-0 flex-1 truncate text-left font-fell text-[1.4rem] leading-tight tracking-[0.03em] text-[#2c2217]" onClick={() => onSelect(age.record.id)}>
                {age.record.name || 'Untitled'}
              </button>
              <span className="shrink-0 italic text-[#6e5b41]">
                {formatDate(age.start)} – {formatDate(age.end)} · {items.filter((it) => inAge(it, age)).length}
              </span>
            </div>
            {!collapsed.has(age.record.id) && <ul className="pb-2 pl-9">{items.filter((it) => inAge(it, age)).map(itemRow)}</ul>}
          </li>
        ) : (
          itemRow(item!)
        ),
      )}
    </ul>
  );
}
