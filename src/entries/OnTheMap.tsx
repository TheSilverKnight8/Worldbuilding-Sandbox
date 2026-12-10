import { Link, useNavigate } from 'react-router';
import { MapPin } from 'lucide-react';
import { alertDialog } from '../components/dialogs';
import { NODE_KINDS, PLACE_KINDS, nodesOf, placeOf, spotFacts, type NodeSpot } from '../lib/map/nodes';
import { getMapVersion, getWorldMap, mapDataFor, openMap, updateEntry, useApp } from '../lib/store';
import { layerOf, territory } from '../lib/map/regions';
import { colorOf } from '../lib/world/colors';
import { formatNumber, type EntryKind } from '../lib/world/entries';
import { WORLD_MAP, allMaps } from '../lib/world/maps';
import type { WorldDoc, WorldRecord } from '../lib/world/types';

// An entry's place on the map (Stage 8): the icons and text linked to it (its nodes), with a way
// to see each on the map; and, for place entries (settlements, landmarks, features), the biome
// and elevation at its spot, read from the map (SPEC.md), never stored. With regional maps
// (format 14), nodes on every map are listed, and the facts come from the world map's node, else
// the first regional map's (Caleb).

/** The biome and elevation at a place entry's spot (its first node), as rows among its fields. */
export function PlaceFacts({ entry, doc }: { entry: WorldRecord; doc: WorldDoc }) {
  // A regional map's data loads when first asked for; this draws again once it is in.
  useApp((s) => s.mapsLoaded);
  if (!(PLACE_KINDS as readonly string[]).includes(entry.kind)) return null;
  const place = placeOf(doc, entry.id);
  const data = place ? mapDataFor(place.key) : null;
  const facts = place && data ? spotFacts(place.map, data, getMapVersion(), place.spot.x, place.spot.y) : null;
  const biome = facts?.biome ? doc.records[facts.biome] : undefined;
  const several = place ? nodesOf(place.map, entry.id).length > 1 : false;
  const where = !facts || !place ? '' : place.key !== WORLD_MAP ? ` (on ${place.name || 'Untitled map'}${several ? ', at its first node' : ''})` : several ? ' (at its first node)' : '';
  const none = <span className="entry-muted">{place ? 'Reading the map…' : doc.map ? 'From the map, once it is on it (see On the map).' : 'From the map, once the world has one.'}</span>;
  return (
    <>
      <div className="entry-field">
        <span className="entry-label">Biome</span>
        <span className="entry-value" data-testid="place-biome">
          {!facts ? (
            none
          ) : biome ? (
            <Link to={`/world/${doc.id}/entries/${biome.id}`} className="entry-backlink">
              {biome.name || 'Untitled'}
            </Link>
          ) : (
            <span className="entry-muted">{facts.land ? 'None painted here' : 'None: the spot is on water'}</span>
          )}
        </span>
      </div>
      <div className="entry-field">
        <span className="entry-label">Elevation</span>
        <span className="entry-value" data-testid="place-elevation">
          {!facts ? none : facts.land ? `${formatNumber(facts.elevation)} m` : <span className="entry-muted">Sea level: the spot is on water</span>}
          {where && <span className="entry-muted">{where}</span>}
        </span>
      </div>
    </>
  );
}

/** A nation's, culture's or faction's map color and the land painted for it on the world map (Stage 9: shown, not stored). */
export function RegionFacts({ entry, doc }: { entry: WorldRecord; doc: WorldDoc }) {
  const layer = layerOf(entry.kind);
  if (!layer) return null;
  void getMapVersion();
  const area = territory(doc.map, getWorldMap(), layer, entry.id);
  return (
    <>
      <div className="entry-field">
        <span className="entry-label">Color on the map</span>
        <span className="entry-value">
          <input type="color" aria-label="Color on the map" className="entry-swatch" value={colorOf(entry.fields)} onChange={(e) => updateEntry(entry.id, { fields: { color: e.target.value } })} />
        </span>
      </div>
      <div className="entry-field">
        <span className="entry-label">Territory</span>
        <span className="entry-value" data-testid="territory">
          {area === null ? (
            <span className="entry-muted">From the map, once the world has one.</span>
          ) : area > 0 ? (
            `${formatNumber(Math.round(area))} km²`
          ) : (
            <span className="entry-muted">None painted yet: paint it in the map’s Regions mode.</span>
          )}
        </span>
      </div>
    </>
  );
}

/** The entry's nodes: the icons and text linked to it, on every map of the world. */
export function OnTheMap({ entry, doc }: { entry: WorldRecord; doc: WorldDoc }) {
  const navigate = useNavigate();
  if (!(NODE_KINDS as readonly string[]).includes(entry.kind as EntryKind)) return null;
  const maps = allMaps(doc);
  const spots = maps.flatMap((m) => nodesOf(m.info, entry.id).map((s) => ({ ...s, mapKey: m.key, mapName: m.name })));
  // The map's name is given only when the world has more than one map.
  const named = maps.length > 1;
  const show = async (s: NodeSpot & { mapKey: string }) => {
    const r = await openMap(s.mapKey);
    if (!r.ok) return void alertDialog({ title: 'Could not open that map', body: r.reason });
    navigate(`/world/${doc.id}`, { state: { focus: { x: s.x, y: s.y, node: { kind: s.kind, id: s.id } } } });
  };
  return (
    <section className="entry-section" aria-label="On the map">
      <h2 className="entry-h">On the map</h2>
      {spots.length ? (
        <ul className="entry-backlinks">
          {spots.map((s) => (
            <li key={`${s.mapKey}:${s.kind}:${s.id}`}>
              <span>{s.label}</span>
              {named && <span className="entry-muted"> on {s.mapName || 'Untitled map'}</span>}{' '}
              <button type="button" className="entry-backlink inline-flex items-center gap-1" onClick={() => void show(s)}>
                <MapPin className="size-3.5" />
                Show on the map
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="entry-muted">{doc.map ? 'Not on the map yet. In the map’s Nodes mode, click an icon or text to link it to this entry.' : 'This world has no map yet.'}</p>
      )}
    </section>
  );
}
