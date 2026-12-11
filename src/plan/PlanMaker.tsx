import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Dices, Maximize } from 'lucide-react';
import { alertDialog } from '../components/dialogs';
import { Button, Segmented, Select } from '../components/ui';
import { KIND_LEVELS, LAID_OUT, generatePlan, levelRange } from '../lib/plan/generate';
import { PLAN_LABEL, RUIN_KINDS, kindSize, planPlace } from '../lib/plan/place';
import type { PlanDrawOptions } from '../lib/plan/render';
import { newSeed } from '../lib/rng';
import { lookFor, onLookChange, planGridShownFor, setLook } from '../lib/session';
import { endPlan, keepPlan } from '../lib/store';
import type { BuildingPlan, PlanKind, WorldDoc } from '../lib/world/types';
import { PlanCanvas, type PlanCanvasHandle } from './PlanCanvas';
import { LevelSelect, planSize } from './PlanView';

// Making a landmark's building plan (format 16, Caleb): laid out by the app from the landmark
// entry's Kind and, when it is on a city map, its footprint there; shown here to lay out again
// before it is kept. Its levels (floors, and below ground) are worked out by its kind and changed
// here; a Ruin's building kind is picked here (one at random at first).

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];

export function PlanMaker({ world, landmark }: { world: WorldDoc; landmark: string }) {
  const entry = world.records[landmark];
  const name = entry?.name || 'Untitled landmark';
  // What it is laid out from: read once, when making starts.
  const place = useMemo(() => planPlace(world, landmark), [landmark]); // eslint-disable-line react-hooks/exhaustive-deps
  const [ruinOf, setRuinOf] = useState<PlanKind>(() => RUIN_KINDS[Math.floor(Math.random() * RUIN_KINDS.length)]);
  const kind: PlanKind = !place || place.layout === 'ruin' ? ruinOf : place.layout;
  const [floors, setFloors] = useState(KIND_LEVELS[kind].floors);
  const [below, setBelow] = useState(KIND_LEVELS[kind].below);
  const [seed, setSeed] = useState(newSeed);
  const [levelAt, setLevelAt] = useState<number | null>(null);
  const look = useSyncExternalStore(onLookChange, () => lookFor(world.id));
  const options: PlanDrawOptions = useMemo(() => ({ look, grid: planGridShownFor(world.id) }), [look, world.id]);
  const canvas = useRef<PlanCanvasHandle>(null);

  // Escape stops.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') endPlan();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [width, depth] = place && (place.from || place.layout !== 'ruin') ? [place.width, place.depth] : kindSize(kind);
  const layout = useMemo(() => (place ? generatePlan({ kind, ruined: place.layout === 'ruin', width, depth, floors, below, seed }) : null), [place, kind, width, depth, floors, below, seed]);
  const preview: BuildingPlan | null = useMemo(() => (layout ? { ...layout, id: 'preview', landmark, createdAt: new Date().toISOString() } : null), [layout, landmark]);

  if (!place || !preview) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-muted">
        <p>{name} is no longer a landmark entry, so its building plan cannot be made.</p>
        <Button size="sm" onClick={() => endPlan()}>
          Back to the map
        </Button>
      </div>
    );
  }

  // The level shown: the ground floor at first; kept by its place in the list when laid out again.
  const ground = below;
  const shownAt = Math.min(preview.levels.length - 1, levelAt ?? ground);
  const level = preview.levels[shownAt];

  const keep = () => {
    if (!layout) return;
    const r = keepPlan(landmark, layout);
    if (!r.ok) void alertDialog({ title: 'Could not keep the building plan', body: r.reason });
  };
  const pickRuin = (k: PlanKind) => {
    setRuinOf(k);
    setFloors(KIND_LEVELS[k].floors);
    setBelow(KIND_LEVELS[k].below);
    setLevelAt(null);
  };
  const kindWord = place.kindText ? place.kindText.toLowerCase() : 'landmark with no Kind';
  const own = LAID_OUT.has(kind);
  // The levels this kind can have (a mine's floors are its pithead and a loft; a battlefield is one field).
  const range = levelRange(kind);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-3">
        <span className="text-sm text-muted">Laid out from {name}’s page{place.from ? ` and its footprint on the city map of ${place.from.settlement}` : ''}. Lay it out again until it suits, then keep it.</span>
      </div>
      <div className="relative min-h-0 flex-1 bg-raised">
        <PlanCanvas handle={canvas} plan={preview} level={level.id} options={options} />
        <div className="absolute left-3 top-3 z-10 w-[24rem] space-y-3 rounded-xl border border-line bg-surface/95 p-3 shadow-pop" role="group" aria-label="New building plan" data-testid="plan-maker">
          <div>
            <p className="text-sm font-semibold">Building plan of {name}</p>
            <p className="mt-0.5 text-xs text-muted" data-testid="plan-maker-facts">
              {place.layout === 'ruin' ? 'A ruin' : `A ${kindWord}`}
              {place.layout === 'hall' ? ', laid out as a plain building: a hall with rooms.' : '.'} {place.from ? `Its footprint on the city map: ${planSize(width, depth)}.` : `It is on no city map, so it is laid out at the usual size for a ${PLAN_LABEL[kind].toLowerCase()}: ${planSize(width, depth)}.`}
            </p>
            {!own && place.layout !== 'hall' && <p className="mt-1 text-xs text-muted">A {PLAN_LABEL[kind].toLowerCase()}’s own layout is not made yet: for now it is laid out as a plain building.</p>}
          </div>
          {place.layout === 'ruin' && (
            <label className="block space-y-1">
              <span className="block text-xs font-medium">Laid out as</span>
              <Select aria-label="Laid out as" value={ruinOf} onChange={(e) => pickRuin(e.target.value as PlanKind)} className="h-9 text-sm" wrapperClassName="w-full">
                {RUIN_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {PLAN_LABEL[k]}
                  </option>
                ))}
              </Select>
              <span className="block text-xs text-muted">The building it was. It is laid out whole, then made ruined: walls fallen, rubble, floors fallen through.</span>
            </label>
          )}
          <div className="flex gap-3">
            <label className="block flex-1 space-y-1">
              <span className="block text-xs font-medium">Floors</span>
              <Select
                aria-label="Floors"
                value={floors}
                onChange={(e) => {
                  setFloors(Number(e.target.value));
                  setLevelAt(null);
                }}
                className="h-9 text-sm"
                wrapperClassName="w-full"
              >
                {Array.from({ length: range.floors[1] - range.floors[0] + 1 }, (_, i) => range.floors[0] + i).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </label>
            <label className="block flex-1 space-y-1">
              <span className="block text-xs font-medium">Below ground</span>
              <Select
                aria-label="Below ground"
                value={below}
                onChange={(e) => {
                  setBelow(Number(e.target.value));
                  setLevelAt(null);
                }}
                className="h-9 text-sm"
                wrapperClassName="w-full"
              >
                {Array.from({ length: range.below[1] - range.below[0] + 1 }, (_, i) => range.below[0] + i).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          <p className="-mt-1 text-xs text-muted">
            The usual for a {PLAN_LABEL[kind].toLowerCase()}: {COUNT_WORDS[KIND_LEVELS[kind].floors]} {KIND_LEVELS[kind].floors === 1 ? 'floor' : 'floors'}, {COUNT_WORDS[KIND_LEVELS[kind].below]} below ground.
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button size="sm" variant="ghost" onClick={() => endPlan()}>
              Cancel
            </Button>
            <Button size="sm" onClick={() => setSeed(newSeed())}>
              <Dices className="size-4" />
              Lay out again
            </Button>
            <Button size="sm" variant="primary" onClick={keep}>
              Keep this plan
            </Button>
          </div>
        </div>
        <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-xl border border-line bg-surface/95 p-1 shadow-card">
          <LevelSelect plan={preview} level={level.id} onLevel={(id) => setLevelAt(preview.levels.findIndex((l) => l.id === id))} />
          <Segmented<'atlas' | 'painterly'>
            value={look}
            onChange={(v) => setLook(world.id, v)}
            size="sm"
            options={[
              { value: 'atlas', label: 'Atlas', title: 'Fantasy atlas, in ink' },
              { value: 'painterly', label: 'Painterly', title: 'Colorful painted map' },
            ]}
          />
          <button type="button" aria-label="Fit the plan in the window" title="Fit the plan in the window" onClick={() => canvas.current?.fit()} className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition hover:bg-surface hover:text-ink">
            <Maximize className="size-4" />
          </button>
        </div>
      </div>
      <div className="flex h-8 shrink-0 items-center gap-4 border-t border-line bg-surface px-3 text-xs text-muted" data-testid="plan-maker-readout">
        {preview.levels.length} {preview.levels.length === 1 ? 'level' : 'levels'}
        <span className="text-line">|</span>
        {level.rooms.length} {level.rooms.length === 1 ? 'room' : 'rooms'} on the {level.name.toLowerCase()}
      </div>
    </div>
  );
}
