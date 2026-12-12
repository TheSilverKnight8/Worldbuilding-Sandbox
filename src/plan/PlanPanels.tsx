import { useEffect, useState } from 'react';
import { ArrowDownToLine, ArrowUpToLine, Trash2 } from 'lucide-react';
import { Button, Input, Select, Segmented, cx } from '../components/ui';
import { Aside, DeleteButton, Selected } from '../city/CityPanels';
import { FURNITURE_KINDS, OPENING_KINDS, areaOfRoom, furnitureLabel, isWindowKind, lineOf, openingLabel, type OpeningKind } from '../lib/plan/edit';
import type { BuildingPlan, PlanFurniture, PlanRoom, PlanStair, PlanWall, PlanWater } from '../lib/world/types';

// Beside a building plan while it is edited by hand (part 3, Caleb): what each mode's tools make
// next, and the settings of what is selected.

export type WallTool = 'draw' | 'select' | 'erase';
export type OpeningTool = 'place' | 'select' | 'erase';
export type RoomTool = 'fill' | 'draw' | 'select' | 'erase';
export type StairTool = 'place' | 'select' | 'erase';
export type FurnitureTool = 'place' | 'select' | 'erase';
export type WaterTool = 'draw' | 'select' | 'erase';
export type RuinTool = 'rubble' | 'fallen' | 'erase';

/** A length to a hundredth of a meter, as written: 0.6, 1.25. */
export const m2 = (v: number) => Number(v.toFixed(2)).toLocaleString();
const lineLength = (pts: readonly [number, number][]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

/** A length in meters to a hundredth, keeping what is typed until it is a number in range. */
export function LengthField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const shown = (v: number) => String(Math.round(v * 100) / 100);
  const [text, setText] = useState(shown(value));
  useEffect(() => setText(shown(value)), [value]);
  const commit = (t: string) => {
    const n = Number(t);
    if (t.trim() === '' || !Number.isFinite(n)) return setText(shown(value));
    const v = Math.round(Math.max(min, Math.min(max, n)) * 100) / 100;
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
          step={0.1}
          aria-label={label}
          className="h-8 w-28 pr-8 font-mono text-sm"
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isFinite(n) && n >= min && n <= max) onChange(Math.round(n * 100) / 100);
          }}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
        />
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted">m</span>
      </span>
    </label>
  );
}

/** A name typed in, given at each change. */
function NameField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm">{label}</span>
      <Input value={value} aria-label={label} placeholder={placeholder} className="h-8 text-sm" onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** A turn from where it was when picked, from -180° to 180°. */
function TurnSlider({ value, onChange }: { value: number; onChange: (deg: number) => void }) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center justify-between text-sm">
        Turn
        <span className="font-mono text-xs text-muted">
          {value > 0 ? '+' : ''}
          {value}°
        </span>
      </span>
      <input type="range" className="slider w-full" min={-180} max={180} step={1} value={value} aria-label="Turn" style={{ ['--fill' as string]: `${((value + 180) / 360) * 100}%` }} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function Help({ children }: { children: string }) {
  return <p className="text-xs text-muted">{children}</p>;
}

// ---------------------------------------------------------------- levels

export function LevelsPanel({
  plan,
  shown,
  onShow,
  onRename,
  onAdd,
  onDelete,
}: {
  plan: BuildingPlan;
  shown: string;
  onShow: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onAdd: (top: boolean) => void;
  onDelete: (id: string) => void;
}) {
  const level = plan.levels.find((l) => l.id === shown);
  return (
    <Aside>
      <section aria-label="Levels" className="border-b border-line px-4 py-4">
        <h2 className="label-caps mb-3 text-muted">Levels</h2>
        <div className="space-y-0.5" role="radiogroup" aria-label="Level shown">
          {[...plan.levels].reverse().map((l) => (
            <button
              key={l.id}
              type="button"
              role="radio"
              aria-checked={shown === l.id}
              onClick={() => onShow(l.id)}
              className={cx('flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition', shown === l.id ? 'bg-navy text-on-accent' : 'hover:bg-raised')}
            >
              <span className="min-w-0 flex-1 truncate">{l.name || 'Untitled level'}</span>
              {l.below && <span className={cx('shrink-0 text-xs', shown === l.id ? 'text-on-accent/80' : 'text-muted')}>below ground</span>}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-col gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => onAdd(true)}>
            <ArrowUpToLine className="size-4" />
            Add a floor on top
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onAdd(false)}>
            <ArrowDownToLine className="size-4" />
            Add a level below ground
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted">A new level starts with the outside walls of the level next to it, and nothing inside them.</p>
      </section>
      {level && (
        <section aria-label="Level shown" className="space-y-3 px-4 py-4">
          <h2 className="label-caps text-accent">Level shown</h2>
          <NameField label="Name" value={level.name} onChange={(v) => onRename(level.id, v)} />
          <p className="text-sm text-muted">{level.below ? 'Below ground.' : 'Above ground.'}</p>
          <Button size="sm" variant="danger" disabled={plan.levels.length < 2} onClick={() => onDelete(level.id)}>
            <Trash2 className="size-4" />
            Delete this level
          </Button>
          {plan.levels.length < 2 ? <Help>A plan keeps at least one level.</Help> : <Help>The stairs on the other levels that lead to it go with it.</Help>}
        </section>
      )}
    </Aside>
  );
}

// ---------------------------------------------------------------- walls

const WALL_HELP: Record<WallTool, string> = {
  draw: 'Click each point; points go onto the corners and lines of walls near them, and Shift keeps the next to steps of 45°. Click the first point again to close the wall round, or click the last point again, double-click or press Enter to leave it open. Backspace takes the last point off, Esc stops.',
  select: 'Click a wall to select it. Drag its points to reshape it; double-click on it to put in a point; Alt+click a point to take it out. Its doors and windows follow it.',
  erase: 'Brush over walls: each one touched goes, with the doors and windows in it.',
};

export function WallsPanel({ tool, thickness, onThickness, selected, onSelectedThickness, onDelete, onDeselect }: { tool: WallTool; thickness: number; onThickness: (v: number) => void; selected: PlanWall | null; onSelectedThickness: (v: number) => void; onDelete: () => void; onDeselect: () => void }) {
  return (
    <Aside>
      {selected && (
        <Selected title="Selected wall" onDeselect={onDeselect}>
          <p className="text-sm">
            {m2(lineLength(lineOf(selected)))} m long{selected.closed ? ', all the way round' : ''}.
          </p>
          <LengthField label="Thickness" value={selected.thickness} min={0.05} max={6} onChange={onSelectedThickness} />
          <div className="flex flex-wrap gap-2">
            <DeleteButton onClick={onDelete} />
          </div>
        </Selected>
      )}
      <section aria-label="New wall" className="space-y-3 px-4 py-4">
        <h2 className="label-caps text-muted">New wall</h2>
        <LengthField label="Thickness" value={thickness} min={0.05} max={6} onChange={onThickness} />
        <Help>{WALL_HELP[tool]}</Help>
      </section>
    </Aside>
  );
}

// ---------------------------------------------------------------- doors and windows

const OPENING_HELP: Record<OpeningTool, string> = {
  place: 'Click on or beside a wall: the door or window goes into the nearest wall, along it.',
  select: 'Click a door or window to select it; drag it along the walls to move it.',
  erase: 'Brush over doors and windows: each one touched goes.',
};

function OpeningKinds({ value, onChange, only }: { value: OpeningKind; onChange: (k: OpeningKind) => void; only?: 'door' | 'window' }) {
  const list = OPENING_KINDS.filter((o) => !only || (only === 'window') === o.window);
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-sm">Kind</span>
      <Select aria-label="Kind" value={value} onChange={(e) => onChange(e.target.value as OpeningKind)} className="h-8 py-0 text-sm" wrapperClassName="w-40">
        {list.map((o) => (
          <option key={o.kind} value={o.kind}>
            {o.label}
          </option>
        ))}
      </Select>
    </label>
  );
}

export function OpeningsPanel({
  tool,
  kind,
  onKind,
  width,
  onWidth,
  selected,
  onSelectedKind,
  onSelectedWidth,
  onDelete,
  onDeselect,
}: {
  tool: OpeningTool;
  kind: OpeningKind;
  onKind: (k: OpeningKind) => void;
  width: number;
  onWidth: (v: number) => void;
  selected: { kind: OpeningKind; width: number } | null;
  onSelectedKind: (k: OpeningKind) => void;
  onSelectedWidth: (v: number) => void;
  onDelete: () => void;
  onDeselect: () => void;
}) {
  return (
    <Aside>
      {selected && (
        <Selected title={`Selected ${openingLabel(selected.kind).toLowerCase()}`} onDeselect={onDeselect}>
          <OpeningKinds value={selected.kind} onChange={onSelectedKind} only={isWindowKind(selected.kind) ? 'window' : 'door'} />
          <LengthField label="Width" value={selected.width} min={0.2} max={12} onChange={onSelectedWidth} />
          <div className="flex flex-wrap gap-2">
            <DeleteButton onClick={onDelete} />
          </div>
        </Selected>
      )}
      <section aria-label="New door or window" className="space-y-3 px-4 py-4">
        <h2 className="label-caps text-muted">New door or window</h2>
        <OpeningKinds value={kind} onChange={onKind} />
        <LengthField label="Width" value={width} min={0.2} max={12} onChange={onWidth} />
        <Help>{OPENING_HELP[tool]}</Help>
      </section>
    </Aside>
  );
}

// ---------------------------------------------------------------- rooms

const ROOM_HELP: Record<RoomTool, string> = {
  fill: 'Click inside walls: a room fills them, its outline along the middle of the walls. Clicking in a room fits its outline to the walls round it again.',
  draw: 'Click each point of its outline; points go onto the corners and lines of walls near them. Click the first point again, double-click or press Enter to finish. Backspace takes the last point off, Esc stops.',
  select: 'Click a room to select it. Drag its points to reshape it; double-click on its outline to put in a point; Alt+click a point to take it out.',
  erase: 'Brush over rooms: each one touched goes.',
};

export function RoomsPanel({
  tool,
  name,
  onName,
  selected,
  onRename,
  onOpen,
  onDelete,
  onDeselect,
}: {
  tool: RoomTool;
  name: string;
  onName: (v: string) => void;
  selected: PlanRoom | null;
  onRename: (v: string) => void;
  onOpen: (v: boolean) => void;
  onDelete: () => void;
  onDeselect: () => void;
}) {
  return (
    <Aside>
      {selected && (
        <Selected title="Selected room" onDeselect={onDeselect}>
          <NameField label="Name" value={selected.name} onChange={onRename} placeholder="No name" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={selected.open} onChange={(e) => onOpen(e.target.checked)} />
            Open to the sky
          </label>
          <p className="text-sm text-muted">{m2(areaOfRoom(selected.points))} m²</p>
          <div className="flex flex-wrap gap-2">
            <DeleteButton onClick={onDelete} />
          </div>
        </Selected>
      )}
      {(tool === 'fill' || tool === 'draw') && (
        <section aria-label="New room" className="space-y-3 border-b border-line px-4 py-4">
          <h2 className="label-caps text-muted">New room</h2>
          <NameField label="Name" value={name} onChange={onName} placeholder="No name" />
        </section>
      )}
      <section className="px-4 py-4">
        <Help>{ROOM_HELP[tool]}</Help>
      </section>
    </Aside>
  );
}

// ---------------------------------------------------------------- stairs

/** The way up of a stair placed with a click: the compass points, as angles. */
export const WAYS = [
  { label: 'North', angle: 270 },
  { label: 'East', angle: 0 },
  { label: 'South', angle: 90 },
  { label: 'West', angle: 180 },
];

export interface NextStair {
  kind: 'straight' | 'spiral';
  width: number;
  length: number;
  angle: number;
  /** The level it leads to (null: the one above, or below on the top level). */
  to: string | null;
}

const STAIR_HELP: Record<StairTool, string> = {
  place: 'Click to place a stair, or drag from its foot to its top to draw a straight one. Its other end is put on the level it leads to, at the same spot. A spiral clicked in another goes through it.',
  select: 'Click a stair to select it; drag it to move it. Its other ends on the levels it leads to move, turn and change with it.',
  erase: 'Brush over stairs: each one touched goes, with its other end.',
};

function LeadsTo({ plan, from, value, onChange }: { plan: BuildingPlan; from: string; value: string; onChange: (id: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-sm">Leads to</span>
      <Select aria-label="Leads to" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 py-0 text-sm" wrapperClassName="w-40">
        {[...plan.levels]
          .reverse()
          .filter((l) => l.id !== from)
          .map((l) => (
            <option key={l.id} value={l.id}>
              {l.name || 'Untitled level'}
            </option>
          ))}
      </Select>
    </label>
  );
}

export function StairsPanel({
  tool,
  plan,
  level,
  next,
  onNext,
  selected,
  flights,
  turn,
  onTurn,
  onSelected,
  onLeadsTo,
  onDelete,
  onDeselect,
}: {
  tool: StairTool;
  plan: BuildingPlan;
  level: string;
  next: NextStair;
  onNext: (n: NextStair) => void;
  selected: PlanStair | null;
  /** The levels the selected stair's group leads to, as words. */
  flights: string[];
  turn: number;
  onTurn: (deg: number) => void;
  onSelected: (patch: Partial<PlanStair>, key?: string) => void;
  onLeadsTo: (id: string) => void;
  onDelete: () => void;
  onDeselect: () => void;
}) {
  const others = plan.levels.filter((l) => l.id !== level);
  const i = plan.levels.findIndex((l) => l.id === level);
  const defaultTo = plan.levels[i + 1]?.id ?? plan.levels[i - 1]?.id ?? '';
  return (
    <Aside>
      {selected && (
        <Selected title="Selected stair" onDeselect={onDeselect}>
          <Segmented<'straight' | 'spiral'>
            value={selected.kind}
            onChange={(k) => onSelected(k === 'spiral' ? { kind: k, length: selected.width } : { kind: k, length: Math.max(selected.length, selected.width * 2) })}
            size="sm"
            options={[
              { value: 'straight', label: 'Straight' },
              { value: 'spiral', label: 'Spiral' },
            ]}
          />
          <LengthField label={selected.kind === 'spiral' ? 'Across' : 'Width'} value={selected.width} min={0.4} max={12} onChange={(v) => onSelected(selected.kind === 'spiral' ? { width: v, length: v } : { width: v }, `width ${selected.id}`)} />
          {selected.kind === 'straight' && <LengthField label="Length" value={selected.length} min={0.6} max={40} onChange={(v) => onSelected({ length: v }, `length ${selected.id}`)} />}
          <TurnSlider value={turn} onChange={onTurn} />
          {flights.length === 1 && others.length > 0 ? (
            <LeadsTo plan={plan} from={level} value={selected.to} onChange={onLeadsTo} />
          ) : (
            <p className="text-sm">{flights.length ? `Leads to ${flights.join(' and ')}.` : 'Leads nowhere: its other end is missing.'}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <DeleteButton onClick={onDelete} />
          </div>
        </Selected>
      )}
      <section aria-label="New stair" className="space-y-3 px-4 py-4">
        <h2 className="label-caps text-muted">New stair</h2>
        {others.length === 0 ? (
          <Help>Stairs lead from one level to another: add a level first (Levels mode).</Help>
        ) : (
          <>
            <Segmented<'straight' | 'spiral'>
              value={next.kind}
              onChange={(k) => onNext({ ...next, kind: k })}
              size="sm"
              options={[
                { value: 'straight', label: 'Straight' },
                { value: 'spiral', label: 'Spiral' },
              ]}
            />
            <LengthField label={next.kind === 'spiral' ? 'Across' : 'Width'} value={next.width} min={0.4} max={12} onChange={(v) => onNext({ ...next, width: v })} />
            {next.kind === 'straight' && (
              <>
                <LengthField label="Length" value={next.length} min={0.6} max={40} onChange={(v) => onNext({ ...next, length: v })} />
                <label className="flex items-center justify-between gap-3">
                  <span className="text-sm">Way up</span>
                  <Select aria-label="Way up" value={String(next.angle)} onChange={(e) => onNext({ ...next, angle: Number(e.target.value) })} className="h-8 py-0 text-sm" wrapperClassName="w-40">
                    {WAYS.map((w) => (
                      <option key={w.angle} value={w.angle}>
                        {w.label}
                      </option>
                    ))}
                  </Select>
                </label>
              </>
            )}
            <LeadsTo plan={plan} from={level} value={next.to && others.some((l) => l.id === next.to) ? next.to : defaultTo} onChange={(id) => onNext({ ...next, to: id })} />
          </>
        )}
        <Help>{STAIR_HELP[tool]}</Help>
      </section>
    </Aside>
  );
}

// ---------------------------------------------------------------- furniture

/** Which way a piece placed with a click faces (its front): angles as stored. */
export const FACINGS = [
  { label: 'South', angle: 0 },
  { label: 'West', angle: 90 },
  { label: 'North', angle: 180 },
  { label: 'East', angle: 270 },
];

const FURNITURE_HELP: Record<FurnitureTool, string> = {
  place: 'Click to place it there.',
  select: 'Click a piece to select it; drag it to move it.',
  erase: 'Brush over furniture: each piece touched goes.',
};

function FurnitureKinds({ value, onChange }: { value: string; onChange: (k: string) => void }) {
  const known = FURNITURE_KINDS.some((k) => k.kind === value);
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-sm">Kind</span>
      <Select aria-label="Kind" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 py-0 text-sm" wrapperClassName="w-40">
        {!known && <option value={value}>{furnitureLabel(value)}</option>}
        {FURNITURE_KINDS.map((k) => (
          <option key={k.kind} value={k.kind}>
            {k.label}
          </option>
        ))}
      </Select>
    </label>
  );
}

export function FurniturePanel({
  tool,
  kind,
  onKind,
  size,
  onSize,
  facing,
  onFacing,
  selected,
  turn,
  onTurn,
  onSelected,
  onDelete,
  onDeselect,
}: {
  tool: FurnitureTool;
  kind: string;
  onKind: (k: string) => void;
  size: number;
  onSize: (v: number) => void;
  facing: number;
  onFacing: (a: number) => void;
  selected: PlanFurniture | null;
  turn: number;
  onTurn: (deg: number) => void;
  onSelected: (patch: Partial<PlanFurniture>, key?: string) => void;
  onDelete: () => void;
  onDeselect: () => void;
}) {
  return (
    <Aside>
      {selected && (
        <Selected title={`Selected: ${furnitureLabel(selected.kind).toLowerCase()}`} onDeselect={onDeselect}>
          <FurnitureKinds value={selected.kind} onChange={(k) => onSelected({ kind: k })} />
          <LengthField label="Size across" value={selected.size} min={0.1} max={30} onChange={(v) => onSelected({ size: v }, `size ${selected.id}`)} />
          <TurnSlider value={turn} onChange={onTurn} />
          <div className="flex flex-wrap gap-2">
            <DeleteButton onClick={onDelete} />
          </div>
        </Selected>
      )}
      <section aria-label="New piece" className="space-y-3 px-4 py-4">
        <h2 className="label-caps text-muted">New piece</h2>
        <FurnitureKinds value={kind} onChange={onKind} />
        <LengthField label="Size across" value={size} min={0.1} max={30} onChange={onSize} />
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm">Facing</span>
          <Select aria-label="Facing" value={String(facing)} onChange={(e) => onFacing(Number(e.target.value))} className="h-8 py-0 text-sm" wrapperClassName="w-40">
            {FACINGS.map((f) => (
              <option key={f.angle} value={f.angle}>
                {f.label}
              </option>
            ))}
          </Select>
        </label>
        <Help>{FURNITURE_HELP[tool]}</Help>
      </section>
    </Aside>
  );
}

// ---------------------------------------------------------------- water

const WATER_HELP: Record<WaterTool, string> = {
  draw: 'Click each point of its outline; points past the sheet’s edge go onto it, and there the water runs on (no shore is drawn). Click the first point again, double-click or press Enter to finish. Backspace takes the last point off, Esc stops.',
  select: 'Click water to select it. Drag its points to reshape it; double-click on its outline to put in a point; Alt+click a point to take it out.',
  erase: 'Brush over water: each area touched goes.',
};

export function WaterPanel({ tool, selected, onDelete, onDeselect }: { tool: WaterTool; selected: PlanWater | null; onDelete: () => void; onDeselect: () => void }) {
  return (
    <Aside>
      {selected && (
        <Selected title="Selected water" onDeselect={onDeselect}>
          <p className="text-sm text-muted">{m2(areaOfRoom(selected.points))} m²</p>
          <div className="flex flex-wrap gap-2">
            <DeleteButton onClick={onDelete} />
          </div>
        </Selected>
      )}
      <section aria-label="Water" className="space-y-3 px-4 py-4">
        <h2 className="label-caps text-muted">Water</h2>
        <Help>{WATER_HELP[tool]}</Help>
        <Help>Water is drawn over the ground and under the floors, walls and everything on them.</Help>
      </section>
    </Aside>
  );
}

// ---------------------------------------------------------------- ruin damage

const RUIN_HELP: Record<RuinTool, string> = {
  rubble: 'Click to drop a heap of fallen stone; drag to lay heaps along the way.',
  fallen: 'Click in a room to open a hole where its floor has fallen through (not in a room open to the sky).',
  erase: 'Brush over heaps of rubble and holes in the floors: each one touched goes.',
};

export function RuinPanel({ tool, size, onSize }: { tool: RuinTool; size: number; onSize: (v: number) => void }) {
  return (
    <Aside>
      <section className="space-y-3 px-4 py-4">
        <h2 className="label-caps text-muted">{tool === 'fallen' ? 'New hole' : tool === 'rubble' ? 'New heap' : 'Ruin damage'}</h2>
        {tool !== 'erase' && <LengthField label="Size across" value={size} min={0.4} max={16} onChange={onSize} />}
        <Help>{RUIN_HELP[tool]}</Help>
      </section>
    </Aside>
  );
}
