import { useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Grid3x3, Maximize } from 'lucide-react';
import { Segmented, Select, cx } from '../components/ui';
import { inside } from '../lib/city/geometry';
import { PLAN_LABEL } from '../lib/plan/place';
import type { PlanDrawOptions } from '../lib/plan/render';
import { lookFor, onLookChange, planGridShownFor, setLook, setPlanGridShown } from '../lib/session';
import type { BuildingPlan, WorldDoc } from '../lib/world/types';
import { MapList } from '../map/MapList';
import { PlanCanvas, type PlanCanvasHandle, type PlanPointer } from './PlanCanvas';

// A building plan shown in the Map view (format 16), in place of the map: one level at a time,
// chosen over it, with the grid (Caleb: a switch, off at first, remembered per world) and the look.

/** A footprint in meters: 30 × 16.5 m. */
export const planSize = (w: number, d: number) => `${Number(w.toFixed(1)).toLocaleString()} × ${Number(d.toFixed(1)).toLocaleString()} m`;

/** The level shown, chosen from the plan's levels, the highest first (as a building is read). */
export function LevelSelect({ plan, level, onLevel }: { plan: BuildingPlan; level: string; onLevel: (id: string) => void }) {
  return (
    <Select aria-label="Level" value={level} onChange={(e) => onLevel(e.target.value)} className="h-8 py-0 text-xs font-medium" wrapperClassName="w-40">
      {[...plan.levels].reverse().map((l) => (
        <option key={l.id} value={l.id}>
          {l.name}
        </option>
      ))}
    </Select>
  );
}

export function PlanView({ world, plan }: { world: WorldDoc; plan: BuildingPlan }) {
  const look = useSyncExternalStore(onLookChange, () => lookFor(world.id));
  const [grid, setGrid] = useState(() => planGridShownFor(world.id));
  const ground = Math.max(0, plan.levels.findIndex((l) => !l.below));
  const [levelId, setLevelId] = useState(() => plan.levels[ground]?.id ?? '');
  const level = plan.levels.find((l) => l.id === levelId) ?? plan.levels[ground] ?? plan.levels[0];
  const [hover, setHover] = useState<PlanPointer | null>(null);
  const canvas = useRef<PlanCanvasHandle>(null);
  const options: PlanDrawOptions = useMemo(() => ({ look, grid }), [look, grid]);
  const entry = world.records[plan.landmark];
  const name = entry?.name || 'Untitled landmark';
  const made = new Date(plan.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
  const room = hover && level ? [...level.rooms].reverse().find((r) => inside(r.points, hover.x, hover.y)) : undefined;

  const toggleGrid = () => {
    setGrid((v) => {
      setPlanGridShown(world.id, !v);
      return !v;
    });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-3">
        <span className="min-w-0 truncate text-sm text-muted" data-testid="plan-note">
          The building plan of{' '}
          <Link to={`/world/${world.id}/entries/${plan.landmark}`} className="font-medium text-ink underline decoration-line underline-offset-2 hover:decoration-ink">
            {name}
          </Link>
          , laid out on {made} as {plan.ruined ? `a ruined ${PLAN_LABEL[plan.kind].toLowerCase()}` : `a ${PLAN_LABEL[plan.kind].toLowerCase()}`}.
        </span>
      </div>
      <div className="relative min-h-0 flex-1 bg-raised">
        {level && <PlanCanvas handle={canvas} plan={plan} level={level.id} options={options} onHover={setHover} />}
        <MapList world={world} />
        <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-xl border border-line bg-surface/95 p-1 shadow-card">
          {level && <LevelSelect plan={plan} level={level.id} onLevel={setLevelId} />}
          <Switch on={grid} onClick={toggleGrid} title="Grid: 1.5 m squares on the floors" icon={<Grid3x3 className="size-4" />}>
            Grid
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
          <button type="button" aria-label="Fit the plan in the window" title="Fit the plan in the window" onClick={() => canvas.current?.fit()} className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition hover:bg-surface hover:text-ink">
            <Maximize className="size-4" />
          </button>
        </div>
      </div>
      <div className="flex h-8 shrink-0 items-center gap-4 border-t border-line bg-surface px-3 text-xs text-muted" data-testid="plan-readout">
        {hover ? (
          <span className="text-ink">
            {room?.name && (
              <>
                <span className="font-medium">{room.name}</span>
                <span className="mx-2 text-line">|</span>
              </>
            )}
            <span className="font-mono">
              {hover.x.toFixed(1)} m E, {hover.y.toFixed(1)} m S
            </span>
          </span>
        ) : (
          <span>
            {level?.name}
            <span className="mx-2 text-line">|</span>
            {plan.levels.length} {plan.levels.length === 1 ? 'level' : 'levels'}
            <span className="mx-2 text-line">|</span>
            {planSize(plan.width, plan.height)} sheet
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
