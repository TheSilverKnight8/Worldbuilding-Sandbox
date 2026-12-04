import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { alertDialog } from '../components/dialogs';
import { Button, Input } from '../components/ui';
import { boxKm, checkBox, type RegionBox } from '../lib/map/regional';
import { endRegional, makeRegionalMap } from '../lib/store';
import type { WorldDoc } from '../lib/world/types';

// Making a regional map (format 14, Caleb): a box dragged over the world map, a name, and Make.
// The map is a section of the world map as it is now, not edited after. Over the map, while its
// box is being chosen.

const km = (v: number) => (v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(1));

export function RegionalMaker({ world, box }: { world: WorldDoc; box: RegionBox | null }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const map = world.map;
  const problem = box && map ? checkBox(map, box) : null;
  const size = box && map ? boxKm(map, box) : null;
  const fallbackName = `Regional map ${world.regionalMaps.length + 1}`;

  // Escape stops.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) endRegional();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy]);

  const make = async (from: RegionBox) => {
    setBusy(true);
    const r = await makeRegionalMap(name.trim() || fallbackName, from);
    setBusy(false);
    if (!r.ok) void alertDialog({ title: 'Could not make the regional map', body: r.reason });
  };

  return (
    <div className="absolute left-3 top-16 z-10 w-[24rem] rounded-xl border border-line bg-surface/95 p-3 shadow-pop" data-testid="regional-maker" role="group" aria-label="New regional map">
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <p className="text-sm font-semibold">New regional map</p>
          <p className="mt-0.5 text-xs text-muted">
            {box ? 'Drag again to choose another area.' : 'Drag a box over the area of the world map it should show. It keeps that area as it is now, and is not edited.'}
          </p>
        </div>
        <button type="button" aria-label="Stop making a regional map" title="Stop (Esc)" className="rounded-md p-1 text-muted hover:text-ink" onClick={() => endRegional()}>
          <X className="size-4" />
        </button>
      </div>
      {box && size && (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!problem && !busy) void make(box);
          }}
        >
          <label className="block space-y-1">
            <span className="block text-xs font-medium">Name</span>
            <Input value={name} maxLength={80} placeholder={fallbackName} onChange={(e) => setName(e.target.value)} />
          </label>
          <p className="text-xs text-muted" data-testid="regional-size">
            {km(size.widthKm)} × {km(size.heightKm)} km
          </p>
          {problem && <p className="text-xs text-warn">{problem}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => endRegional()}>
              Cancel
            </Button>
            <Button type="submit" size="sm" variant="primary" loading={busy} disabled={!!problem || busy}>
              Make this map
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
