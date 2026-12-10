import { useEffect, useState } from 'react';
import { FlipHorizontal2, Trash2, X } from 'lucide-react';
import { Button, IconButton, Input, Select, cx } from '../components/ui';
import { DECORATION_KINDS, DECORATION_LABEL, SHIP_NAMES } from '../lib/map/decorations';
import type { Decoration, DecorationKind } from '../lib/world/types';
import type { DecoTool } from './MapCanvas';

/** What the next decoration placed will be. */
export interface DecoSettings {
  kind: DecorationKind;
  /** Width in km, per kind. */
  sizeKm: Record<DecorationKind, number>;
  /** A ship's drawing, and whether it faces west. */
  variant: number;
  mirror: boolean;
}

interface Props {
  tool: DecoTool;
  settings: DecoSettings;
  onSettings: (s: DecoSettings) => void;
  selected: Decoration | null;
  kmPerUnit: number;
  onChange: (patch: Partial<Decoration>, key?: string) => void;
  onDelete: () => void;
  onDeselect: () => void;
  /** Sizes in meters rather than km (a city map), and what the decorations are drawn over. */
  meters?: boolean;
}

/** A km field that keeps what is typed until it is a valid number. */
function KmField({ label, value, onChange, meters = false }: { label: string; value: number; onChange: (v: number) => void; meters?: boolean }) {
  if (meters) return <LengthField label={label} value={value * 1000} onChange={(v) => onChange(v / 1000)} unit="m" />;
  return <LengthField label={label} value={value} onChange={onChange} unit="km" />;
}

/** A length field in one unit that keeps what is typed until it is a valid number. */
function LengthField({ label, value, onChange, unit }: { label: string; value: number; onChange: (v: number) => void; unit: string }) {
  const shown = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  const [text, setText] = useState(String(shown));
  useEffect(() => setText(String(shown)), [shown]);
  const ok = (t: string) => t.trim() !== '' && Number.isFinite(Number(t)) && Number(t) > 0 && Number(t) <= 100000;
  return (
    <label className="block space-y-1">
      <span className="block text-sm">{label}</span>
      <span className="relative block">
        <Input
          type="number"
          value={text}
          min={0.1}
          aria-label={label}
          className="h-9 pr-10 font-mono text-sm"
          onChange={(e) => {
            setText(e.target.value);
            if (ok(e.target.value)) onChange(Number(e.target.value));
          }}
          onBlur={(e) => !ok(e.target.value) && setText(String(shown))}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">{unit}</span>
      </span>
    </label>
  );
}

const sizeLabel = (k: DecorationKind) => (k === 'scale' ? 'Longest length' : 'Width');

const HELP: Record<DecoTool, string> = {
  place: 'Click anywhere on the map, land or sea, to place it there.',
  select: 'Click a decoration to select it; drag it to move it.',
  erase: 'Brush over decorations to erase them: every one the brush touches goes. The brush size is set above the map; undo brings back what it took.',
};

/** Beside the map in Decorations mode: what to place next, and the selected decoration's settings. */
export function DecorationsPanel({ tool, settings, onSettings, selected, kmPerUnit, onChange, onDelete, onDeselect, meters = false }: Props) {
  const ship = (variant: number, mirror: boolean, set: (v: { variant?: number; mirror?: boolean }) => void, id: string) => (
    <div className="space-y-2">
      <label className="block space-y-1">
        <span className="block text-sm">Ship</span>
        <Select value={variant} aria-label={`Ship drawing${id}`} className="h-9 w-full text-sm" onChange={(e) => set({ variant: Number(e.target.value) })}>
          {SHIP_NAMES.map((n, i) => (
            <option key={n} value={i}>
              {n}
            </option>
          ))}
        </Select>
      </label>
      <Button size="sm" variant="secondary" aria-pressed={mirror} onClick={() => set({ mirror: !mirror })}>
        <FlipHorizontal2 className="size-4" />
        {mirror ? 'Faces west' : 'Faces east'}
      </Button>
    </div>
  );
  return (
    <aside className="scrollbar-thin flex w-72 shrink-0 flex-col overflow-y-auto border-l border-line bg-surface">
      {selected && (
        <section className="border-b border-line px-4 py-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="label-caps text-accent">Selected: {DECORATION_LABEL[selected.kind].toLowerCase()}</h2>
            <IconButton label="Done (Esc)" className="size-7" onClick={onDeselect}>
              <X className="size-4" />
            </IconButton>
          </div>
          <div className="space-y-3">
            <KmField meters={meters} label={sizeLabel(selected.kind)} value={selected.size * kmPerUnit} onChange={(v) => onChange({ size: v / kmPerUnit }, `size ${selected.id}`)} />
            {selected.kind === 'scale' && <p className="-mt-1.5 text-xs text-muted">It shows the longest round distance within this, in {meters ? 'meters and in feet (kilometers and miles from a kilometer up)' : 'kilometers and in miles'}.</p>}
            {selected.kind === 'ship' && ship(selected.variant ?? 0, !!selected.mirror, (v) => onChange(v.mirror === false ? { mirror: undefined } : v), ' (selected)')}
            <Button size="sm" variant="danger" onClick={onDelete}>
              <Trash2 className="size-4" />
              Delete
            </Button>
          </div>
        </section>
      )}
      <section className="px-4 py-4">
        <h2 className="label-caps mb-2 text-muted">New decoration</h2>
        <div role="radiogroup" aria-label="Kind of decoration" className="mb-3 space-y-1">
          {DECORATION_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={settings.kind === k}
              onClick={() => onSettings({ ...settings, kind: k })}
              className={cx('flex w-full items-center rounded-lg border px-3 py-1.5 text-left text-sm transition', settings.kind === k ? 'border-navy bg-navy/10' : 'border-transparent hover:bg-raised')}
            >
              {DECORATION_LABEL[k]}
            </button>
          ))}
        </div>
        <div className="space-y-3">
          <KmField meters={meters} label={`New ${sizeLabel(settings.kind).toLowerCase()}`} value={settings.sizeKm[settings.kind]} onChange={(v) => onSettings({ ...settings, sizeKm: { ...settings.sizeKm, [settings.kind]: v } })} />
          {settings.kind === 'ship' && ship(settings.variant, settings.mirror, (v) => onSettings({ ...settings, ...v }), '')}
        </div>
        <p className="mt-3 text-xs text-muted">{HELP[tool]}</p>
        <p className="mt-2 text-xs text-muted">{meters ? 'Decorations are drawn over the buildings and under the text. A scale bar measures the map in meters and feet.' : 'Decorations are drawn over the icons and under the text. A scale bar measures the map in kilometers and miles.'}</p>
      </section>
    </aside>
  );
}
