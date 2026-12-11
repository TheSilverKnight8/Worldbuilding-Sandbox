import { useNavigate } from 'react-router';
import { Castle, DraftingCompass } from 'lucide-react';
import { alertDialog } from '../components/dialogs';
import { LANDMARK_PICTURES, pictureOf } from '../lib/city/landmarks';
import { isPlaced } from '../lib/city/place';
import { openCity, openPlan, startCity, startPlan } from '../lib/store';
import type { WorldDoc, WorldRecord } from '../lib/world/types';

// A settlement's city map (format 15, Caleb): made from its page, once it is placed on the world
// map (its ground comes from there), and opened from here after. A landmark's building plan
// (format 16) likewise.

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

/** A landmark entry's places on city maps (part 2, Caleb): the landmarks linked to it, each opened on its city map. */
export function LandmarkCityMaps({ entry, doc }: { entry: WorldRecord; doc: WorldDoc }) {
  const navigate = useNavigate();
  if (entry.kind !== 'landmark') return null;
  const spots = doc.cityMaps.flatMap((c) => c.landmarks.filter((l) => l.entry === entry.id).map((l) => ({ city: c, l })));
  if (!spots.length && !doc.cityMaps.length) return null;
  const show = (cityId: string, landmarkId: string) => {
    openCity(cityId);
    navigate(`/world/${doc.id}`, { state: { cityLandmark: landmarkId } });
  };
  return (
    <section className="entry-section" aria-label="On city maps">
      <h2 className="entry-h">On city maps</h2>
      {spots.length ? (
        <ul className="entry-backlinks">
          {spots.map(({ city, l }) => (
            <li key={l.id}>
              <span>{LANDMARK_PICTURES[pictureOf(l, doc)].label}</span>
              <span className="entry-muted"> on the city map of {doc.records[city.settlement]?.name || 'Untitled settlement'}</span>{' '}
              <button type="button" className="entry-backlink inline-flex items-center gap-1" onClick={() => show(city.id, l.id)}>
                <Castle className="size-3.5" />
                Show it
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="entry-muted">Not on a city map yet: click a landmark on a city map to link it here.</p>
      )}
    </section>
  );
}

/** A landmark entry's building plan (format 16, Caleb): made from its page, and opened from here after (and from a linked landmark on a city map). */
export function LandmarkPlanSection({ entry, doc }: { entry: WorldRecord; doc: WorldDoc }) {
  const navigate = useNavigate();
  if (entry.kind !== 'landmark') return null;
  const plan = doc.buildingPlans.find((p) => p.landmark === entry.id);
  const open = () => {
    if (!plan) return;
    openPlan(plan.id);
    navigate(`/world/${doc.id}`);
  };
  const make = () => {
    const r = startPlan(entry.id);
    if (!r.ok) return void alertDialog({ title: 'Could not make a building plan', body: r.reason });
    navigate(`/world/${doc.id}`);
  };
  return (
    <section className="entry-section" aria-label="Building plan">
      <h2 className="entry-h">Building plan</h2>
      {plan ? (
        <p>
          <button type="button" className="entry-backlink inline-flex items-center gap-1" onClick={open}>
            <DraftingCompass className="size-3.5" />
            Open the building plan
          </button>
          <span className="entry-muted">
            {' '}
            {plan.levels.length} {plan.levels.length === 1 ? 'level' : 'levels'}, laid out on {new Date(plan.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}
          </span>
        </p>
      ) : (
        <p>
          <button type="button" className="entry-backlink inline-flex items-center gap-1" onClick={make}>
            <DraftingCompass className="size-3.5" />
            Make a building plan
          </button>
          <span className="entry-muted"> laid out from its Kind{doc.cityMaps.some((c) => c.landmarks.some((l) => l.entry === entry.id)) ? ' and its footprint on a city map' : ''}</span>
        </p>
      )}
    </section>
  );
}
