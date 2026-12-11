import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DraftingCompass, X } from 'lucide-react';
import { alertDialog } from '../components/dialogs';
import { Button, IconButton, Input, Select } from '../components/ui';
import { LANDMARK_PICTURES, landmarkLabel, pictureOf } from '../lib/city/landmarks';
import { linkLandmark, newLandmarkEntry, openPlan } from '../lib/store';
import type { CityLandmark, CityMap, WorldDoc } from '../lib/world/types';

// A landmark picked on a city map (city maps, part 2, Caleb): linked to a landmark entry the world
// has, or to a new one made here, or its link taken off. Its picture follows the linked entry's
// Kind where that kind has one. Shown over the map when looking, and beside it in Landmarks mode
// (`docked`), with the landmark's own settings (`children`). A linked entry's building plan
// (format 16) is opened from here.

export function LandmarkPanel({ world, city, landmark, onClose, docked = false, children }: { world: WorldDoc; city: CityMap; landmark: CityLandmark; onClose: () => void; docked?: boolean; children?: ReactNode }) {
  const [choice, setChoice] = useState('');
  const [name, setName] = useState('');
  const picture = pictureOf(landmark, world);
  const entry = landmark.entry ? world.records[landmark.entry] : undefined;
  const plan = entry ? world.buildingPlans.find((p) => p.landmark === entry.id) : undefined;
  const entries = Object.values(world.records)
    .filter((r) => r.kind === 'landmark')
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const failed = (reason: string) => void alertDialog({ title: 'Could not link the landmark', body: reason });
  const link = () => {
    if (!choice) return;
    const r = linkLandmark(city.id, landmark.id, choice);
    if (!r.ok) failed(r.reason);
    setChoice('');
  };
  const make = () => {
    const r = newLandmarkEntry(city.id, landmark.id, name);
    if (!r.ok) failed(r.reason);
    setName('');
  };
  const unlink = () => {
    const r = linkLandmark(city.id, landmark.id, null);
    if (!r.ok) failed(r.reason);
  };
  const kindOf = (v: unknown) => (typeof v === 'string' && v ? ` (${v})` : '');

  return (
    <div
      className={docked ? 'space-y-3 border-b border-line px-4 py-4' : 'absolute left-3 top-16 z-10 w-[22rem] space-y-3 rounded-xl border border-line bg-surface/95 p-3 shadow-pop'}
      role="group"
      aria-label="Landmark"
      data-testid={docked ? 'city-landmark-docked' : 'city-landmark'}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          {docked && <h2 className="label-caps mb-1 text-accent">Selected landmark</h2>}
          <p className="text-sm font-semibold">{landmarkLabel(landmark, world)}</p>
          <p className="mt-0.5 text-xs text-muted">
            A {LANDMARK_PICTURES[picture].label.toLowerCase()} on the city map{city.kind === 'ruins' ? ', in ruins' : ''}.
          </p>
        </div>
        <IconButton label={docked ? 'Done (Esc)' : 'Close'} onClick={onClose} className="size-7">
          <X className="size-4" />
        </IconButton>
      </div>
      {children}
      {entry ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm">
            Linked to{' '}
            <Link to={`/world/${world.id}/entries/${entry.id}`} className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
              {entry.name || 'Untitled landmark'}
            </Link>
            .
          </p>
          <Button size="xs" onClick={unlink}>
            Unlink
          </Button>
        </div>
      ) : null}
      {entry && plan && (
        <Button size="sm" onClick={() => openPlan(plan.id)} data-testid="open-plan">
          <DraftingCompass className="size-4" />
          Open the building plan
        </Button>
      )}
      {entry ? null : (
        <div className="space-y-2.5">
          <div className="space-y-1">
            <span className="block text-xs font-medium">Link it to a landmark entry</span>
            <div className="flex gap-2">
              <Select value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Landmark entry" wrapperClassName="min-w-0 flex-1" className="h-9 text-sm" disabled={!entries.length}>
                <option value="">{entries.length ? 'Choose an entry…' : 'No landmark entries yet'}</option>
                {entries.map((r) => (
                  <option key={r.id} value={r.id}>
                    {(r.name || 'Untitled landmark') + kindOf(r.fields.kind)}
                  </option>
                ))}
              </Select>
              <Button size="sm" onClick={link} disabled={!choice}>
                Link
              </Button>
            </div>
          </div>
          <div className="space-y-1">
            <span className="block text-xs font-medium">Or make a new landmark entry for it</span>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                make();
              }}
            >
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Its name" aria-label="New landmark entry’s name" className="h-9 text-sm" />
              <Button size="sm" type="submit">
                Make
              </Button>
            </form>
          </div>
        </div>
      )}
      <p className="text-xs text-muted">Its picture follows a linked entry’s Kind, where that kind has one: castle, fortress, temple, shrine, tower, monument, lighthouse or tomb.</p>
    </div>
  );
}
