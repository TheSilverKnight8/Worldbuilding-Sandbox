import { Trash2, X } from 'lucide-react';
import { Button, IconButton, Select } from '../components/ui';
import type { RoadDrawing } from '../lib/map/roads';
import type { Road, RoadKind } from '../lib/world/types';
import type { RoadTool } from './MapCanvas';

/** The kinds a stretch can be set to by hand, in the order offered. */
const KIND_NAMES: Record<RoadKind, string> = {
  road: 'Road',
  bridge: 'Bridge',
  pass: 'Mountain pass',
  tunnel: 'Tunnel',
  walled: 'Fortified road',
};
const KINDS = Object.keys(KIND_NAMES) as RoadKind[];

interface Props {
  tool: RoadTool;
  /** New routes are maritime routes. */
  water: boolean;
  selected: Road | null;
  /** The selected road as drawn (its stretches), and its length in km. */
  drawing: RoadDrawing | null;
  lengthKm: number;
  kmPerUnit: number;
  /** A stretch marked by dragging along the selected road. */
  marked: { from: number; to: number } | null;
  /** Sets from..to along the road to a kind, or gives it back to the map (null). */
  onStretch: (from: number, to: number, kind: RoadKind | null) => void;
  onClearMark: () => void;
  onDelete: () => void;
  onDeselect: () => void;
}

const WATER_HELP: Record<RoadTool, string> = {
  polygons: 'Drag along where the route runs: over the sea and lakes it goes through the middles of the water polygons you drag over; along a river it follows the river. Where you drag over other land, it runs straight across.',
  freehand: 'Click each point the route runs through, anywhere; double-click or press Enter to finish (Backspace takes back a point, Escape drops the route).',
  select: 'Click a road or maritime route to select it.',
  erase: 'Brush over maritime routes to erase them: every one the brush touches goes, whole (roads are left alone; pick Road to erase roads). The brush size is set above the map; undo brings back what it took.',
};

const HELP: Record<RoadTool, string> = {
  polygons: 'Drag along where the road runs: it goes through the middles of the polygons you drag over, as in Nortantis, where settlements stand.',
  freehand: 'Click each point the road runs through, anywhere; double-click or press Enter to finish (Backspace takes back a point, Escape drops the road).',
  select: 'Click a road to select it. Then drag along it to mark a stretch, and pick what that stretch is beside the map.',
  erase: 'Brush over roads to erase them: every road the brush touches goes, whole (maritime routes are left alone; pick Maritime to erase them). The brush size is set above the map; undo brings back what it took.',
};

/** A kind picker: Automatic (what the map makes of it), or a kind set by hand. */
function KindSelect({ label, value, water, onChange }: { label: string; value: RoadKind | 'auto'; water?: boolean; onChange: (v: RoadKind | null) => void }) {
  return (
    <Select value={value} aria-label={label} className="h-8 w-full text-sm" onChange={(e) => onChange(e.target.value === 'auto' ? null : (e.target.value as RoadKind))}>
      <option value="auto">Automatic</option>
      {(water ? (['bridge'] as RoadKind[]) : KINDS).map((k) => (
        <option key={k} value={k}>
          {KIND_NAMES[k]}
        </option>
      ))}
    </Select>
  );
}

/** Beside the map in Roads mode: how to draw roads, and the selected road's stretches. */
export function RoadsPanel({ tool, water, selected, drawing, lengthKm, kmPerUnit, marked, onStretch, onClearMark, onDelete, onDeselect }: Props) {
  const total = selected && drawing ? Math.max(...drawing.line.map((q) => q[2])) : 0;
  const km = (units: number) => {
    const v = units * kmPerUnit;
    return v >= 10 ? `${Math.round(v).toLocaleString()} km` : `${v.toFixed(1)} km`;
  };
  // The road's stretches as drawn, leaving out slivers.
  const rows = (drawing?.pieces ?? []).filter((p) => p.to - p.from > 0.05 * (total / Math.max(1, drawing!.pieces.length)) || p.hand);
  const whole = selected?.stretches?.length === 1 && selected.stretches[0].from <= 1e-6 && selected.stretches[0].to >= total - 1e-6 ? selected.stretches[0].kind : selected?.stretches?.length ? null : 'auto';
  return (
    <aside className="scrollbar-thin flex w-72 shrink-0 flex-col overflow-y-auto border-l border-line bg-surface">
      {selected?.water && (
        <section className="border-b border-line px-4 py-4" data-testid="selected-water-route">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="label-caps text-accent">Selected maritime route</h2>
            <IconButton label="Done (Esc)" className="size-7" onClick={onDeselect}>
              <X className="size-4" />
            </IconButton>
          </div>
          <div className="space-y-4">
            <p className="text-xs text-muted">{lengthKm >= 10 ? Math.round(lengthKm).toLocaleString() : lengthKm.toFixed(1)} km long.</p>
            <Button size="sm" variant="danger" onClick={onDelete}>
              <Trash2 className="size-4" />
              Delete
            </Button>
          </div>
        </section>
      )}
      {selected && !selected.water && (
        <section className="border-b border-line px-4 py-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="label-caps text-accent">Selected road</h2>
            <IconButton label="Done (Esc)" className="size-7" onClick={onDeselect}>
              <X className="size-4" />
            </IconButton>
          </div>
          <div className="space-y-4">
            <p className="text-xs text-muted">{lengthKm >= 10 ? Math.round(lengthKm).toLocaleString() : lengthKm.toFixed(1)} km long.</p>
            <label className="block space-y-1">
              <span className="block text-sm">The whole road</span>
              <Select
                value={whole ?? 'mixed'}
                aria-label="The whole road"
                className="h-8 w-full text-sm"
                onChange={(e) => e.target.value !== 'mixed' && onStretch(0, total, e.target.value === 'auto' ? null : (e.target.value as RoadKind))}
              >
                <option value="auto">Automatic</option>
                {whole === null && <option value="mixed">Set by stretches</option>}
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_NAMES[k]}
                  </option>
                ))}
              </Select>
            </label>
            {marked && (
              <div className="space-y-1.5 rounded-lg border border-accent/40 bg-accent/5 p-2.5" data-testid="marked-panel">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">Marked stretch</span>
                  <button type="button" className="text-xs text-muted hover:text-ink" onClick={onClearMark}>
                    Clear
                  </button>
                </div>
                <p className="text-xs text-muted">{km(marked.to - marked.from)} of the road.</p>
                <KindSelect label="Marked stretch is" value="auto" onChange={(k) => onStretch(marked.from, marked.to, k)} />
              </div>
            )}
            <div className="space-y-1.5">
              <h3 className="text-sm font-medium">Stretches</h3>
              <ul className="space-y-2" aria-label="Stretches">
                {rows.map((p, i) => (
                  <li key={i} className="space-y-1">
                    <span className="block text-xs text-muted">
                      {p.kind === 'water' ? 'Over water (not drawn)' : p.kind === 'face' ? 'Down a cliff (switchbacks)' : KIND_NAMES[p.kind]}
                      {p.hand ? ', set by hand' : ''} · {km(p.to - p.from)}
                    </span>
                    {p.kind !== 'face' && <KindSelect label={`Stretch ${i + 1}`} value={p.hand ? (p.kind === 'water' ? 'auto' : (p.kind as RoadKind)) : 'auto'} water={p.kind === 'water'} onChange={(k) => onStretch(p.from, p.to, k)} />}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">Automatic: a bridge where it crosses a river, a tunnel under a mountain or volcano, a mountain pass among mountains, and nothing over water. Bridges over a lake or the sea, and fortified roads, are set by hand.</p>
            </div>
            <Button size="sm" variant="danger" onClick={onDelete}>
              <Trash2 className="size-4" />
              Delete
            </Button>
          </div>
        </section>
      )}
      <section className="px-4 py-4">
        <h2 className="label-caps mb-2 text-muted">{water ? 'Maritime routes' : 'Roads'}</h2>
        <p className="text-xs text-muted">{water ? WATER_HELP[tool] : HELP[tool]}</p>
        <p className="mt-2 text-xs text-muted">
          {water
            ? 'A maritime route runs over the sea and lakes and along rivers, as boats went; where it crosses land (round a waterfall, or from one waterway to the next) the boat was carried. It is drawn in longer, finer dashes than a road.'
            : "A road is drawn in dashes. Where it goes down a cliff's face it zigzags down it; plants are kept off it."}
        </p>
        <p className="mt-2 text-xs text-muted">Routes (over the map) shows or hides roads and maritime routes everywhere but here.</p>
      </section>
    </aside>
  );
}
