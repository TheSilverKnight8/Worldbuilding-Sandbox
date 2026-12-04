import { useEffect, useMemo, useRef, useState } from 'react';
import { Shuffle, X } from 'lucide-react';
import { alertDialog } from '../components/dialogs';
import { Button, Input, Segmented } from '../components/ui';
import { onSpritesReady } from '../lib/map/icons';
import { NoisyEdges } from '../lib/map/noisy';
import { boxKm, checkBox, type RegionBox, type RegionalMade } from '../lib/map/regional';
import { MapRenderer, type MapStyle } from '../lib/map/render';
import { wholeScene } from '../lib/map/scene';
import { newSeed } from '../lib/rng';
import { endRegional, keepRegional, previewRegional } from '../lib/store';
import type { MapInfo, WorldDoc } from '../lib/world/types';

// Making a regional map (format 14, Caleb): a box dragged over the world map, a name, a preview
// to make again as often as wanted, and Keep. Over the map, while its box is being chosen.

const km = (v: number) => (v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(1));

export function RegionalMaker({ world, box, look }: { world: WorldDoc; box: RegionBox | null; look: MapStyle }) {
  const [name, setName] = useState('');
  const [preview, setPreview] = useState<{ made: RegionalMade; box: RegionBox } | null>(null);
  const [busy, setBusy] = useState<'make' | 'keep' | null>(null);
  const [style, setStyle] = useState<MapStyle>(look);
  const map = world.map;
  const problem = box && map ? checkBox(map, box) : null;
  const size = box && map ? boxKm(map, box) : null;
  // How much finer its polygons are than the world map's there (both maps have as many polygons).
  const finer = box && map ? Math.sqrt((map.width * map.height) / (box.width * box.height)) : 0;
  const fallbackName = `Regional map ${world.regionalMaps.length + 1}`;

  // Escape stops (or, in the preview, goes back to the box).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return;
      if (preview) setPreview(null);
      else endRegional();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, busy]);

  const make = async (from: RegionBox) => {
    setBusy('make');
    // Let the screen show that it is working before the heavy part.
    await new Promise((r) => window.setTimeout(r, 30));
    try {
      const made = previewRegional(from, newSeed());
      if (!made) return void alertDialog({ title: 'Could not make the regional map', body: 'The world map is not open.' });
      setPreview({ made, box: from });
    } finally {
      setBusy(null);
    }
  };
  const keep = async () => {
    if (!preview) return;
    setBusy('keep');
    const r = await keepRegional(preview.made, name.trim() || fallbackName, preview.box);
    setBusy(null);
    if (!r.ok) void alertDialog({ title: 'Could not keep the regional map', body: r.reason });
  };

  return (
    <>
      <div className="absolute left-3 top-16 z-10 w-[24rem] rounded-xl border border-line bg-surface/95 p-3 shadow-pop" data-testid="regional-maker" role="group" aria-label="New regional map">
        <div className="flex items-start gap-2">
          <div className="flex-1">
            <p className="text-sm font-semibold">New regional map</p>
            <p className="mt-0.5 text-xs text-muted">{box ? 'Drag again to choose another area.' : 'Drag a box over the area of the world map it should show.'}</p>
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
              {km(size.widthKm)} × {km(size.heightKm)} km{finer >= 1.05 ? `, polygons about ${finer >= 10 ? Math.round(finer) : finer.toFixed(1)} times finer than the world map’s` : ''}
            </p>
            {problem && <p className="text-xs text-warn">{problem}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => endRegional()}>
                Cancel
              </Button>
              <Button type="submit" size="sm" variant="primary" loading={busy === 'make' && !preview} disabled={!!problem || busy !== null}>
                Preview
              </Button>
            </div>
          </form>
        )}
      </div>
      {preview && (
        <div className="fixed inset-0 z-40 flex animate-fade items-center justify-center bg-navy/30 p-6">
          <div role="dialog" aria-modal aria-label="Regional map preview" className="flex max-h-full w-full max-w-5xl animate-rise flex-col rounded-2xl border border-line bg-surface p-5 shadow-pop">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="truncate text-2xl">{name.trim() || fallbackName}</h2>
              <span className="shrink-0 font-mono text-xs text-muted">
                {km(preview.made.widthKm)} × {km(preview.made.heightKm)} km
              </span>
            </div>
            <div className="mt-4 min-h-0 flex-1">
              <div className="mx-auto max-h-[68vh] overflow-hidden rounded-xl border border-line bg-raised" style={{ aspectRatio: `${preview.made.width / preview.made.height}` }}>
                <RegionalPreview world={world} made={preview.made} style={style} />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <Segmented<MapStyle>
                size="sm"
                value={style}
                onChange={setStyle}
                options={[
                  { value: 'atlas', label: 'Atlas' },
                  { value: 'painterly', label: 'Painterly' },
                ]}
              />
              <div className="flex gap-2">
                <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => setPreview(null)}>
                  Back
                </Button>
                <Button type="button" variant="secondary" loading={busy === 'make'} disabled={busy !== null} onClick={() => void make(preview.box)}>
                  <Shuffle className="size-4" />
                  Make again
                </Button>
                <Button type="button" variant="primary" loading={busy === 'keep'} disabled={busy !== null} onClick={() => void keep()}>
                  Keep this map
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/** A regional map before it is kept, drawn whole by the map's own renderer. */
function RegionalPreview({ world, made, style }: { world: WorldDoc; made: RegionalMade; style: MapStyle }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useMemo(() => {
    const base = world.map!;
    const info: MapInfo = {
      ...base,
      widthKm: made.widthKm,
      heightKm: made.heightKm,
      width: made.width,
      height: made.height,
      cellCount: made.graph.cellCount,
      seed: made.seed,
      icons: made.icons,
      hiddenAuto: [],
      rivers: made.rivers,
      cliffs: made.cliffs,
      roads: made.roads,
      texts: [],
      decorations: [],
    };
    return wholeScene(world, info, made, new NoisyEdges(made.graph, made.seed));
    // The world's other changes (entries) do not change the preview.
  }, [made]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = canvas.current!;
    const renderer = new MapRenderer(c);
    const draw = () => {
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (!w || !h) return;
      const scale = Math.min(w / made.width, h / made.height);
      renderer.draw({ scale, x: (w - made.width * scale) / 2, y: (h - made.height * scale) / 2 }, scene, style);
    };
    draw();
    // Icon drawings made in the background: draw again once they are ready.
    const stop = onSpritesReady(draw);
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => {
      stop();
      ro.disconnect();
    };
  }, [scene, style, made]);

  return <canvas ref={canvas} className="block h-full w-full" data-testid="regional-preview" />;
}
