import { useEffect, useState, type ReactNode } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { Button, IconButton, Input, Select, Segmented, cx } from '../components/ui';
import { LANDMARK_PICTURES, type LandmarkPicture } from '../lib/city/landmarks';
import { STREET_KINDS, lengthOf, planSize } from '../lib/city/edit';
import type { CityBuilding, CityDistrict, CityStreet, CityStreetKind, CityWall } from '../lib/world/types';
import { meters } from './CityView';

// Beside a city map while it is edited by hand (part 3, Caleb): what each mode's tools make next,
// and the settings of what is selected.

export type BuildingTool = 'add' | 'select' | 'erase';
export type LandmarkTool = 'place' | 'select' | 'erase';
export type StreetTool = 'draw' | 'select' | 'erase';
export type WallTool = 'draw' | 'select' | 'gate' | 'tower' | 'erase';

export const PICTURES = Object.keys(LANDMARK_PICTURES) as LandmarkPicture[];

export function Aside({ children }: { children: ReactNode }) {
  return <aside className="scrollbar-thin flex w-72 shrink-0 flex-col overflow-y-auto border-l border-line bg-surface">{children}</aside>;
}

export function Selected({ title, onDeselect, children }: { title: string; onDeselect: () => void; children: ReactNode }) {
  return (
    <section aria-label={title} className="border-b border-line px-4 py-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="label-caps text-accent">{title}</h2>
        <IconButton label="Done (Esc)" className="size-7" onClick={onDeselect}>
          <X className="size-4" />
        </IconButton>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function DeleteButton({ onClick }: { onClick: () => void }) {
  return (
    <Button size="sm" variant="danger" onClick={onClick}>
      <Trash2 className="size-4" />
      Delete
    </Button>
  );
}

/** A length in meters that keeps what is typed until it is a number in range. */
export function MetersField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const shown = (v: number) => String(Math.round(v * 10) / 10);
  const [text, setText] = useState(shown(value));
  useEffect(() => setText(shown(value)), [value]);
  const commit = (t: string) => {
    const n = Number(t);
    if (t.trim() === '' || !Number.isFinite(n)) return setText(shown(value));
    const v = Math.max(min, Math.min(max, n));
    onChange(v);
    setText(shown(v));
  };
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      <span className="relative">
        <Input
          type="number"
          value={text}
          min={min}
          max={max}
          step={1}
          aria-label={label}
          className="h-8 w-28 pr-8 font-mono text-sm"
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isFinite(n) && n >= min && n <= max) onChange(n);
          }}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">m</span>
      </span>
    </label>
  );
}

// ---------------------------------------------------------------- buildings

/** A length to the nearest half meter, as written: 11, 8.5 (a plan's corners are kept to a tenth of a meter, so its sides may be a little off). */
const tenth = (m: number) => (Math.round(m * 2) / 2).toLocaleString();

const BUILDING_HELP: Record<BuildingTool, string> = {
  add: 'Click to drop a house, its long side along the nearest street; drag to draw one of any size.',
  select: 'Click a building to select it; drag it to move it.',
  erase: 'Brush over buildings: each one touched goes.',
};

export function BuildingsPanel({ tool, selected, ruins, turn, onTurn, onDelete, onDeselect }: { tool: BuildingTool; selected: CityBuilding | null; ruins: boolean; turn: number; onTurn: (deg: number) => void; onDelete: () => void; onDeselect: () => void }) {
  const size = selected ? planSize(selected.points) : null;
  return (
    <Aside>
      {selected && size && (
        <Selected title="Selected building" onDeselect={onDeselect}>
          <p className="text-sm">
            {tenth(size.length)} m × {tenth(size.depth)} m{ruins && selected.gone ? ', its foundations left' : ruins && selected.roofless ? ', its roof gone' : ''}.
          </p>
          <label className="block space-y-1.5">
            <span className="flex items-center justify-between text-sm">
              Turn
              <span className="font-mono text-xs text-muted">{turn > 0 ? '+' : ''}{turn}°</span>
            </span>
            <input
              type="range"
              className="slider w-full"
              min={-180}
              max={180}
              value={turn}
              aria-label="Turn"
              style={{ ['--fill' as string]: `${((turn + 180) / 360) * 100}%` }}
              onChange={(e) => onTurn(Number(e.target.value))}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <DeleteButton onClick={onDelete} />
          </div>
        </Selected>
      )}
      <section className="px-4 py-4">
        <h2 className="label-caps mb-3 text-muted">Buildings</h2>
        <p className="text-xs text-muted">{BUILDING_HELP[tool]}</p>
        <p className="mt-2 text-xs text-muted">Houses are drawn from above, as plans with their roofs, in the town’s roof color.</p>
      </section>
    </Aside>
  );
}

// ---------------------------------------------------------------- landmarks

const LANDMARK_HELP: Record<LandmarkTool, string> = {
  place: 'Click where its ground is to be; houses and trees standing there make way.',
  select: 'Click a landmark to select it; drag it to move it.',
  erase: 'Brush over landmarks: each one touched goes.',
};

export function PictureSelect({ value, onChange, disabled, label = 'Picture' }: { value: LandmarkPicture; onChange: (p: LandmarkPicture) => void; disabled?: boolean; label?: string }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      <Select value={value} onChange={(e) => onChange(e.target.value as LandmarkPicture)} aria-label={label} wrapperClassName="w-40" className="h-8 text-sm" disabled={disabled}>
        {PICTURES.map((p) => (
          <option key={p} value={p}>
            {LANDMARK_PICTURES[p].label}
          </option>
        ))}
      </Select>
    </label>
  );
}

export function LandmarksPanel({ tool, picture, onPicture, size, onSize, selected }: { tool: LandmarkTool; picture: LandmarkPicture; onPicture: (p: LandmarkPicture) => void; size: number; onSize: (m: number) => void; selected: ReactNode }) {
  return (
    <Aside>
      {selected}
      <section className="space-y-3 px-4 py-4">
        <h2 className="label-caps text-muted">New landmark</h2>
        <PictureSelect value={picture} onChange={onPicture} />
        <MetersField label="Width" value={size} min={LANDMARK_MIN} max={LANDMARK_MAX} onChange={onSize} />
        <p className="text-xs text-muted">{LANDMARK_HELP[tool]}</p>
        <p className="text-xs text-muted">Landmarks are pictures seen from the south, never turned. One linked to a landmark entry takes its picture from the entry’s Kind, where that kind has one.</p>
      </section>
    </Aside>
  );
}

export const LANDMARK_MIN = 3;
export const LANDMARK_MAX = 120;

// ---------------------------------------------------------------- streets

const STREET_HELP: Record<StreetTool, string> = {
  draw: 'Click each point; it joins streets and walls it comes near. Click the last point again, double-click or press Enter to finish; Backspace takes the last point off, Esc stops.',
  select: 'Click a street to select it. Drag its points to reshape it; double-click on it to put in a point; Alt+click a point to take it out.',
  erase: 'Brush over streets: each one touched goes.',
};

export function StreetKinds({ value, onChange }: { value: CityStreetKind; onChange: (k: CityStreetKind) => void }) {
  return (
    <Segmented<CityStreetKind>
      value={value}
      onChange={onChange}
      size="sm"
      options={STREET_KINDS.map((s) => ({ value: s.kind, label: s.label, title: `${s.label}: ${s.width} m wide` }))}
    />
  );
}

export function StreetsPanel({ tool, kind, onKind, selected, onSelectedKind, onDelete, onDeselect }: { tool: StreetTool; kind: CityStreetKind; onKind: (k: CityStreetKind) => void; selected: CityStreet | null; onSelectedKind: (k: CityStreetKind) => void; onDelete: () => void; onDeselect: () => void }) {
  return (
    <Aside>
      {selected && (
        <Selected title="Selected street" onDeselect={onDeselect}>
          <StreetKinds value={selected.kind} onChange={onSelectedKind} />
          <p className="text-sm">
            {meters(lengthOf(selected.points))} long, {selected.width} m wide.
          </p>
          <div className="flex flex-wrap gap-2">
            <DeleteButton onClick={onDelete} />
          </div>
        </Selected>
      )}
      <section className="space-y-3 px-4 py-4">
        <h2 className="label-caps text-muted">New street</h2>
        <StreetKinds value={kind} onChange={onKind} />
        <p className="text-xs text-muted">{STREET_HELP[tool]}</p>
        <p className="text-xs text-muted">Houses and trees a street runs over make way; nothing else changes. Where it crosses water it goes over a bridge.</p>
      </section>
    </Aside>
  );
}

// ---------------------------------------------------------------- walls

const WALL_HELP: Record<WallTool, string> = {
  draw: 'Click each point; click the first point again to close the wall round, or click the last point again, double-click or press Enter to leave it open. Backspace takes the last point off, Esc stops.',
  select: 'Click a wall to select it. Drag its points to reshape it; double-click on it to put in a point; Alt+click a point to take it out.',
  gate: 'Click a wall to put a gate there, or click a gate to take it out.',
  tower: 'Click a wall to put a tower there, or click a tower to take it out.',
  erase: 'Brush over walls: each one touched goes, with its towers and gates.',
};

export function WallsPanel({ tool, selected, onDelete, onDeselect }: { tool: WallTool; selected: CityWall | null; onDelete: () => void; onDeselect: () => void }) {
  return (
    <Aside>
      {selected && (
        <Selected title="Selected wall" onDeselect={onDeselect}>
          <p className="text-sm">
            {meters(lengthOf(selected.points))} long{selected.closed ? ', all the way round' : ''}; {selected.towers.length} {selected.towers.length === 1 ? 'tower' : 'towers'}, {selected.gates.length} {selected.gates.length === 1 ? 'gate' : 'gates'}.
          </p>
          <div className="flex flex-wrap gap-2">
            <DeleteButton onClick={onDelete} />
          </div>
        </Selected>
      )}
      <section className="px-4 py-4">
        <h2 className="label-caps mb-3 text-muted">Walls</h2>
        <p className="text-xs text-muted">{WALL_HELP[tool]}</p>
        <p className="mt-2 text-xs text-muted">A new wall gets a gate where a road or street crosses it, and a tower at each corner and every 70 m. Houses and trees it runs over make way.</p>
      </section>
    </Aside>
  );
}

// ---------------------------------------------------------------- districts

export function DistrictsPanel({
  districts,
  current,
  onCurrent,
  onName,
  onColor,
  onAdd,
  onDelete,
}: {
  districts: CityDistrict[];
  current: string | null;
  onCurrent: (id: string) => void;
  onName: (id: string, name: string) => void;
  onColor: (id: string, color: string) => void;
  onAdd: (name: string) => void;
  onDelete: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const d = districts.find((x) => x.id === current);
  const add = () => {
    onAdd(name.trim() || 'New district');
    setName('');
  };
  if (!districts.length)
    return (
      <Aside>
        <section className="px-4 py-4">
          <h2 className="label-caps mb-3 text-muted">Districts</h2>
          <p className="text-sm text-muted">This map has no districts. The app gives districts to towns and cities of 1,000 people or more when it lays them out, block by block, and only those blocks can be painted.</p>
        </section>
      </Aside>
    );
  return (
    <Aside>
      <section className="border-b border-line px-4 py-4">
        <h2 className="label-caps mb-3 text-muted">Districts</h2>
        <div className="space-y-0.5" role="radiogroup" aria-label="Paint with">
          {districts.map((x) => (
            <button
              key={x.id}
              type="button"
              role="radio"
              aria-checked={current === x.id}
              onClick={() => onCurrent(x.id)}
              className={cx('flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition', current === x.id ? 'bg-navy text-on-accent' : 'hover:bg-raised')}
            >
              <span className="size-4 shrink-0 rounded border border-navy/20" style={{ background: x.color }} />
              <span className="min-w-0 flex-1 truncate">{x.name || 'Untitled district'}</span>
              <span className={cx('shrink-0 text-xs', current === x.id ? 'text-on-accent/80' : 'text-muted')}>
                {x.areas.length} {x.areas.length === 1 ? 'block' : 'blocks'}
              </span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex gap-1.5">
          <Input value={name} aria-label="New district name" placeholder="New district" className="h-8 text-sm" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <Button size="sm" variant="secondary" onClick={add} aria-label="Add district">
            <Plus className="size-4" />
          </Button>
        </div>
      </section>
      {d && (
        <section className="space-y-3 border-b border-line px-4 py-4">
          <label className="block space-y-1">
            <span className="text-sm">Name</span>
            <Input value={d.name} aria-label="District name" className="h-8 text-sm" onChange={(e) => onName(d.id, e.target.value)} />
          </label>
          <label className="flex items-center justify-between gap-3">
            <span className="text-sm">Color</span>
            <input type="color" aria-label="District color" value={d.color} onChange={(e) => onColor(d.id, e.target.value)} className="h-8 w-10 cursor-pointer rounded border border-line bg-raised p-0.5" />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="danger" onClick={() => onDelete(d.id)} disabled={districts.length < 2} title={districts.length < 2 ? 'A map with districts keeps at least one' : undefined}>
              <Trash2 className="size-4" />
              Delete
            </Button>
          </div>
          {districts.length > 1 && <p className="text-xs text-muted">Deleting a district gives each of its blocks to the district nearest it.</p>}
        </section>
      )}
      <section className="px-4 py-4">
        <p className="text-xs text-muted">Brush over blocks to give them to the district chosen above. A district’s name is drawn where its ground is widest.</p>
      </section>
    </Aside>
  );
}
