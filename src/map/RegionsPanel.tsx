import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { BookOpen, Eraser, Plus } from 'lucide-react';
import { alertDialog } from '../components/dialogs';
import { Button, Input, Segmented, cx } from '../components/ui';
import { territory } from '../lib/map/regions';
import { addEntry, getMap, getMapVersion, shownMapInfo, updateEntry } from '../lib/store';
import { colorOf } from '../lib/world/colors';
import { KIND_LABEL, KIND_PLURAL, formatNumber } from '../lib/world/entries';
import type { RegionLayer, WorldDoc } from '../lib/world/types';

interface Props {
  world: WorldDoc;
  layer: RegionLayer;
  onLayer: (l: RegionLayer) => void;
  /** The entry being painted with (null = none, the eraser). */
  selected: string | null;
  onSelect: (id: string | null) => void;
}

/** Beside the map in Regions mode: the overlay to paint, its nations (or cultures, or factions) to paint with, their colors and the land painted for each. */
export function RegionsPanel({ world, layer, onLayer, selected, onSelect }: Props) {
  const [name, setName] = useState('');
  const version = getMapVersion();
  const entries = useMemo(
    () =>
      Object.values(world.records)
        .filter((r) => r.kind === layer)
        .sort((a, b) => (a.name || '').localeCompare(b.name || '') || a.id.localeCompare(b.id)),
    [world.records, layer],
  );
  const area = (id: string) => territory(shownMapInfo(world), getMap(), layer, id) ?? 0;
  void version;
  const add = () => {
    const r = addEntry(layer, name.trim() || undefined);
    if (!r.ok) return void alertDialog({ title: 'Could not add it', body: r.reason });
    setName('');
    onSelect(r.value);
  };
  const current = selected ? world.records[selected] : undefined;
  return (
    <aside className="scrollbar-thin flex w-72 shrink-0 flex-col overflow-y-auto border-l border-line bg-surface">
      <section className="border-b border-line px-4 py-4">
        <h2 className="label-caps mb-3 text-muted">Regions</h2>
        <Segmented<RegionLayer>
          value={layer}
          onChange={onLayer}
          size="sm"
          options={[
            { value: 'nation', label: 'Nations' },
            { value: 'culture', label: 'Cultures' },
            { value: 'faction', label: 'Factions' },
          ]}
        />
        <div className="mt-3 space-y-0.5" role="radiogroup" aria-label={`Paint with`}>
          <button
            type="button"
            role="radio"
            aria-checked={!selected}
            onClick={() => onSelect(null)}
            className={cx('flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition', !selected ? 'bg-navy text-on-accent' : 'hover:bg-raised')}
          >
            <Eraser className="size-4" />
            None (erase)
          </button>
          {entries.map((r) => (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={selected === r.id}
              onClick={() => onSelect(r.id)}
              className={cx('flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition', selected === r.id ? 'bg-navy text-on-accent' : 'hover:bg-raised')}
            >
              <span className="size-4 shrink-0 rounded border border-navy/20" style={{ background: colorOf(r.fields) }} />
              <span className="min-w-0 flex-1 truncate">{r.name || 'Untitled'}</span>
              <span className={cx('shrink-0 text-xs', selected === r.id ? 'text-on-accent/80' : 'text-muted')}>{formatNumber(Math.round(area(r.id)))} km²</span>
            </button>
          ))}
        </div>
        {!entries.length && <p className="mt-2 text-xs text-muted">No {KIND_PLURAL[layer].toLowerCase()} yet. Add one below.</p>}
        <div className="mt-3 flex gap-1.5">
          <Input value={name} aria-label={`New ${KIND_LABEL[layer].toLowerCase()} name`} placeholder={`New ${KIND_LABEL[layer].toLowerCase()}`} className="h-8 text-sm" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <Button size="sm" variant="secondary" onClick={add} aria-label={`Add ${KIND_LABEL[layer].toLowerCase()}`}>
            <Plus className="size-4" />
          </Button>
        </div>
      </section>
      {current && (
        <section className="space-y-3 px-4 py-4">
          <h2 className="label-caps text-muted">{current.name || 'Untitled'}</h2>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm">Color on the map</span>
            <input type="color" aria-label="Region color" value={colorOf(current.fields)} onChange={(e) => updateEntry(current.id, { fields: { color: e.target.value } })} className="h-8 w-10 cursor-pointer rounded border border-line bg-raised p-0.5" />
          </label>
          <p className="text-xs text-muted">{formatNumber(Math.round(area(current.id)))} km² painted.</p>
          <Link to={`/world/${world.id}/entries/${current.id}`} className="inline-flex items-center gap-1.5 text-sm text-navy hover:underline">
            <BookOpen className="size-4" />
            Open the entry
          </Link>
        </section>
      )}
      <section className="px-4 py-4">
        <p className="text-xs text-muted">
          Paint land with the brush, or fill a connected area with the same region. Regions are for land; the sea stays unclaimed. A settlement’s nation and culture fields are the truth: painted regions are drawings and may differ.
        </p>
      </section>
    </aside>
  );
}
