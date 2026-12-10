import { useNavigate } from 'react-router';
import { Castle } from 'lucide-react';
import { alertDialog } from '../components/dialogs';
import { isPlaced } from '../lib/city/place';
import { openCity, startCity } from '../lib/store';
import type { WorldDoc, WorldRecord } from '../lib/world/types';

// A settlement's city map (format 15, Caleb): made from its page, once it is placed on the world
// map (its ground comes from there), and opened from here after.

export function CityMapSection({ entry, doc }: { entry: WorldRecord; doc: WorldDoc }) {
  const navigate = useNavigate();
  if (entry.kind !== 'settlement') return null;
  const city = doc.cityMaps.find((c) => c.settlement === entry.id);
  const placed = isPlaced(doc, entry.id);
  const open = () => {
    if (!city) return;
    openCity(city.id);
    navigate(`/world/${doc.id}`);
  };
  const make = () => {
    const r = startCity(entry.id);
    if (!r.ok) return void alertDialog({ title: 'Could not make a city map', body: r.reason });
    navigate(`/world/${doc.id}`);
  };
  return (
    <section className="entry-section" aria-label="City map">
      <h2 className="entry-h">City map</h2>
      {city ? (
        <p>
          <button type="button" className="entry-backlink inline-flex items-center gap-1" onClick={open}>
            <Castle className="size-3.5" />
            Open the city map
          </button>
          <span className="entry-muted"> laid out on {new Date(city.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
        </p>
      ) : placed ? (
        <p>
          <button type="button" className="entry-backlink inline-flex items-center gap-1" onClick={make}>
            <Castle className="size-3.5" />
            Make a city map
          </button>
          <span className="entry-muted"> laid out from its place on the world map</span>
        </p>
      ) : (
        <p className="entry-muted">{doc.map ? 'Place it on the world map first (in the map’s Nodes mode, link an icon or text to it): its city map is made from the ground round it there.' : 'This world has no map yet: a city map is made from the ground round the settlement on the world map.'}</p>
      )}
    </section>
  );
}
