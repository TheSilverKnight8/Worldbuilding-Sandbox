import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Dices, Maximize } from 'lucide-react';
import { alertDialog } from '../components/dialogs';
import { Button, Segmented } from '../components/ui';
import { generateCity, sizeRange } from '../lib/city/generate';
import { cityPlace } from '../lib/city/place';
import type { CityDrawOptions } from '../lib/city/render';
import { KINDS } from '../lib/map/terrain';
import { newSeed } from '../lib/rng';
import { cityDistrictsShownFor, lookFor, onLookChange, setLook } from '../lib/session';
import { endCity, getWorldMap, keepCity } from '../lib/store';
import type { CityMap, WorldDoc } from '../lib/world/types';
import { CityCanvas, type CityCanvasHandle } from './CityCanvas';
import { km } from './CityView';

// Making a settlement's city map (format 15, Caleb): laid out by the app from the settlement and
// the ground round its place on the world map, shown here to lay out again before it is kept.
// Its size (how much of the ground round the town it shows) and the water brought to the town
// are chosen here.

export function CityMaker({ world, settlement }: { world: WorldDoc; settlement: string }) {
  const entry = world.records[settlement];
  const name = entry?.name || 'Untitled settlement';
  // What it is laid out from: read once, when making starts (the world map is not changed meanwhile: this view is over it).
  const place = useMemo(() => {
    const data = getWorldMap();
    return data ? cityPlace(world, data, settlement) : null;
  }, [settlement]); // eslint-disable-line react-hooks/exhaustive-deps
  const range = place ? sizeRange(place.kind, place.population) : null;
  const [sizeDraft, setSizeDraft] = useState(range?.initial ?? 600);
  const [size, setSize] = useState(sizeDraft);
  const [water, setWater] = useState<boolean[]>(() => place?.water.map(() => true) ?? []);
  const [seed, setSeed] = useState(newSeed);
  const look = useSyncExternalStore(onLookChange, () => lookFor(world.id));
  const options: CityDrawOptions = useMemo(() => ({ look, districts: cityDistrictsShownFor(world.id), elevation: false }), [look, world.id]);
  const canvas = useRef<CityCanvasHandle>(null);

  // The slider lays it out again once it stops moving.
  useEffect(() => {
    const t = window.setTimeout(() => setSize(sizeDraft), 250);
    return () => window.clearTimeout(t);
  }, [sizeDraft]);

  // Escape stops.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') endCity();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const layout = useMemo(() => (place ? generateCity({ place, water: place.water.filter((_, i) => water[i]).map(({ label: _label, ...w }) => w), size, seed }) : null), [place, water, size, seed]);
  const preview: CityMap | null = useMemo(() => (layout ? { ...layout, id: 'preview', settlement, createdAt: new Date().toISOString() } : null), [layout, settlement]);
  // A new size fits the new map in the window.
  useEffect(() => canvas.current?.fit(), [size]);

  if (!place || !preview || !range) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-muted">
        <p>{name} is not on the world map, so its city map cannot be made. Place it there first.</p>
        <Button size="sm" onClick={() => endCity()}>
          Back to the map
        </Button>
      </div>
    );
  }

  const keep = () => {
    if (!layout) return;
    const r = keepCity(settlement, layout);
    if (!r.ok) void alertDialog({ title: 'Could not keep the city map', body: r.reason });
  };
  const kindLabel = KINDS[place.kind].label.toLowerCase();

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-3">
        <span className="text-sm text-muted">Laid out from {name}’s place on the world map. Lay it out again until it suits, then keep it.</span>
      </div>
      <div className="relative min-h-0 flex-1 bg-raised">
        <CityCanvas handle={canvas} city={preview} options={options} />
        <div className="absolute left-3 top-3 z-10 w-[24rem] space-y-3 rounded-xl border border-line bg-surface/95 p-3 shadow-pop" role="group" aria-label="New city map" data-testid="city-maker">
          <div>
            <p className="text-sm font-semibold">City map of {name}</p>
            <p className="mt-0.5 text-xs text-muted" data-testid="city-maker-facts">
              A {kindLabel} on the world map, of {place.population.toLocaleString()} people
              {place.populationGiven ? '.' : ` (the usual for a ${kindLabel}: a population on its page changes it).`}
            </p>
          </div>
          <label className="block space-y-1">
            <span className="flex items-baseline justify-between text-xs font-medium">
              Size
              <span className="font-mono text-ink" data-testid="city-size">
                {km(sizeDraft)} × {km(sizeDraft)}
              </span>
            </span>
            <input
              type="range"
              className="slider w-full"
              aria-label="Size"
              min={range.min}
              max={range.max}
              step={range.step}
              value={sizeDraft}
              style={{ ['--fill' as string]: `${((sizeDraft - range.min) / (range.max - range.min)) * 100}%` }}
              onChange={(e) => setSizeDraft(Number(e.target.value))}
            />
            <span className="block text-xs text-muted">How much of the ground round the town the map shows. The town itself is sized by its population.</span>
          </label>
          <div className="space-y-1">
            <span className="block text-xs font-medium">Water</span>
            {place.water.length ? (
              place.water.map((w, i) => (
                <label key={i} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" checked={water[i]} onChange={() => setWater((v) => v.map((x, j) => (j === i ? !x : x)))} />
                  {w.label}
                  {w.kind === 'river' && w.width ? <span className="text-xs text-muted">({w.width} m wide)</span> : null}
                </label>
              ))
            ) : (
              <p className="text-xs text-muted">No coast, lake or river touches its polygon on the world map.</p>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button size="sm" variant="ghost" onClick={() => endCity()}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => setSeed(newSeed())}>
              <Dices className="size-4" />
              Lay out again
            </Button>
            <Button size="sm" variant="primary" onClick={keep}>
              Keep this map
            </Button>
          </div>
        </div>
        <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-xl border border-line bg-surface/95 p-1 shadow-card">
          <Segmented<'atlas' | 'painterly'>
            value={look}
            onChange={(v) => setLook(world.id, v)}
            size="sm"
            options={[
              { value: 'atlas', label: 'Atlas', title: 'Fantasy atlas, in ink' },
              { value: 'painterly', label: 'Painterly', title: 'Colorful painted map' },
            ]}
          />
          <button type="button" aria-label="Fit the map in the window" title="Fit the map in the window" onClick={() => canvas.current?.fit()} className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition hover:bg-surface hover:text-ink">
            <Maximize className="size-4" />
          </button>
        </div>
      </div>
      <div className="flex h-8 shrink-0 items-center gap-4 border-t border-line bg-surface px-3 text-xs text-muted">
        {preview.buildings.length.toLocaleString()} buildings
      </div>
    </div>
  );
}
