import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Layers, Map as MapIcon, Maximize } from 'lucide-react';
import { Segmented, cx } from '../components/ui';
import { cityDistrictsShownFor, lookFor, onLookChange, setCityDistrictsShown, setLook } from '../lib/session';
import { heightAt, waterAt } from '../lib/city/ground';
import type { CityDrawOptions } from '../lib/city/render';
import { pictureBox } from '../lib/city/art';
import { landmarkLabel, pictureOf } from '../lib/city/landmarks';
import type { CityLandmark, CityMap, WorldDoc } from '../lib/world/types';
import { LandmarkPanel } from './LandmarkPanel';
import { MapList } from '../map/MapList';
import { CityCanvas, type CityCanvasHandle } from './CityCanvas';

// A city map shown in the Map view (format 15), in place of the map, with the same switches over
// it: its districts, the ground's contours (as the world map's elevation overlay), the look.
// Editing it by hand comes in a later part.

/** A length in meters, or km from a kilometer up. */
export const meters = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(m >= 10000 ? 0 : 2)} km` : `${Math.round(m)} m`);

/** A map's side in km (Caleb: the size shown in km), to the nearest 10 m: 0.6 km, 1.25 km. */
export const km = (m: number) => `${Number((m / 1000).toFixed(2)).toLocaleString()} km`;

export function CityView({ world, city }: { world: WorldDoc; city: CityMap }) {
  const look = useSyncExternalStore(onLookChange, () => lookFor(world.id));
  const [districts, setDistricts] = useState(() => cityDistrictsShownFor(world.id));
  const [elevation, setElevation] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const canvas = useRef<CityCanvasHandle>(null);
  const settlement = world.records[city.settlement];
  const name = settlement?.name || 'Untitled settlement';
  const [selected, setSelected] = useState<string | null>(null);
  const options: CityDrawOptions = useMemo(() => ({ look, districts, elevation, pictureOf: (l: CityLandmark) => pictureOf(l, world), selected }), [look, districts, elevation, world, selected]);
  /** The landmark whose picture is under a point (the nearest the front where they overlap). */
  const landmarkAt = (p: { x: number; y: number }) => {
    let best: CityLandmark | null = null;
    for (const l of city.landmarks) {
      const b = pictureBox(l, pictureOf(l, world));
      if (p.x < b.x0 || p.x > b.x1 || p.y < b.y0 || p.y > b.y1) continue;
      if (!best || l.y > best.y) best = l;
    }
    return best;
  };
  const picked = selected ? city.landmarks.find((l) => l.id === selected) : undefined;
  const hovered = hover ? landmarkAt(hover) : null;

  // A different city map shown: nothing picked (declared before the focus below, which may pick one).
  useEffect(() => setSelected(null), [city.id]);

  // Coming from a landmark entry's page: the landmark picked and the map centered on it.
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const focus = (location.state as { cityLandmark?: string } | null)?.cityLandmark;
    if (!focus) return;
    const l = city.landmarks.find((x) => x.id === focus);
    if (l) {
      setSelected(l.id);
      const b = pictureBox(l, pictureOf(l, world));
      requestAnimationFrame(() => canvas.current?.focus(l.x, (b.y0 + b.y1) / 2));
    }
    navigate(location.pathname, { replace: true, state: null });
  }, [location.key, location.state, location.pathname, city, navigate]); // eslint-disable-line react-hooks/exhaustive-deps

  // Escape lets go of the landmark picked.
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);
  const made = new Date(city.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const toggleDistricts = () => {
    setCityDistrictsShown(world.id, !districts);
    setDistricts(!districts);
  };
  const water = hover ? waterAt(city, hover.x, hover.y) : null;

  return (
    <div className="flex h-full flex-col">
      <div className="scrollbar-thin flex h-12 shrink-0 items-center gap-3 overflow-x-auto overflow-y-hidden border-b border-line bg-surface px-3 whitespace-nowrap">
        <span className="text-sm text-muted" data-testid="city-note">
          The city map of{' '}
          <Link to={`/world/${world.id}/entries/${city.settlement}`} className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
            {name}
          </Link>
          , laid out on {made} from its place on the world map.
        </span>
      </div>
      <div className="relative min-h-0 flex-1 bg-raised">
        <CityCanvas handle={canvas} city={city} options={options} onHover={setHover} onPick={(p) => setSelected(landmarkAt(p)?.id ?? null)} pointer={!!hovered} />
        <MapList world={world} />
        {picked && <LandmarkPanel key={picked.id} world={world} city={city} landmark={picked} onClose={() => setSelected(null)} />}
        <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-xl border border-line bg-surface/95 p-1 shadow-card">
          {city.districts.length > 0 && (
            <Switch on={districts} onClick={toggleDistricts} title="Districts: their colors and names" icon={<MapIcon className="size-4" />}>
              Districts
            </Switch>
          )}
          <Switch on={elevation} onClick={() => setElevation((v) => !v)} title="Elevation: contour lines" icon={<Layers className="size-4" />}>
            Elevation
          </Switch>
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
      <div className="flex h-8 shrink-0 items-center gap-4 border-t border-line bg-surface px-3 text-xs text-muted" data-testid="city-readout">
        {hover ? (
          <span className="text-ink">
            {hovered && (
              <>
                <span className="font-medium">{landmarkLabel(hovered, world)}</span>
                <span className="mx-2 text-line">|</span>
              </>
            )}
            <span className="font-mono">
              {meters(hover.x)} E, {meters(hover.y)} S
            </span>
            <span className="mx-2 text-line">|</span>
            {water ?? 'Land'}
            {!water && (
              <>
                <span className="mx-2 text-line">|</span>
                <span className="font-mono">{Math.round(heightAt(city, hover.x, hover.y)).toLocaleString()} m</span>
              </>
            )}
          </span>
        ) : (
          <span>
            {km(city.width)} × {km(city.height)}
            <span className="mx-2 text-line">|</span>
            {city.population.toLocaleString()} people
            <span className="mx-2 text-line">|</span>
            {city.buildings.filter((b) => !b.gone).length.toLocaleString()} buildings
          </span>
        )}
      </div>
    </div>
  );
}

function Switch({ on, onClick, title, icon, children }: { on: boolean; onClick: () => void; title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={cx('flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition', on ? 'border-navy bg-navy text-on-accent' : 'border-line bg-raised text-muted hover:text-ink')}
    >
      {icon}
      {children}
    </button>
  );
}
