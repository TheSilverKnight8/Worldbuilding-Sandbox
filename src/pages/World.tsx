import { Suspense, lazy, useEffect } from 'react';
import { useParams } from 'react-router';
import { AlertTriangle, ArrowLeft, X } from 'lucide-react';
import { ScreenError } from '../components/ScreenError';
import { ButtonLink, Spinner, cx } from '../components/ui';
// The entries (and their editor) load only when first opened, so the map opens as quickly as before.
const EntriesView = lazy(() => import('../entries/EntriesView').then((m) => ({ default: m.EntriesView })));
const DiplomacyView = lazy(() => import('../diplomacy/DiplomacyView').then((m) => ({ default: m.DiplomacyView })));
const TimelineView = lazy(() => import('../timeline/TimelineView').then((m) => ({ default: m.TimelineView })));
import { cityLoaded, closeWorld, dismissNotice, getMap, openWorld, planLoaded, shownMapInfo, useApp } from '../lib/store';
import { WORLD_MAP } from '../lib/world/maps';
import { MapEditor } from '../map/MapEditor';
import { MapSetup } from '../map/MapSetup';
import { CityMaker } from '../city/CityMaker';
import { CityView } from '../city/CityView';
import { PlanMaker } from '../plan/PlanMaker';
import { PlanView } from '../plan/PlanView';

/** Inside one world: the map (or setting it up), or the entries. */
export function WorldPage() {
  const { id = '', '*': rest = '' } = useParams();
  const parts = rest.split('/').filter(Boolean);
  const view = parts[0] === 'entries' ? 'entries' : parts[0] === 'diplomacy' ? 'diplomacy' : parts[0] === 'timeline' ? 'timeline' : 'map';
  const entryId = view === 'entries' ? (parts[1] ?? null) : null;
  const open = useApp((s) => s.open);
  const notice = useApp((s) => s.notice);
  // The map shown: the world map or one of its regional maps (format 14). Its editor starts afresh for each map.
  const mapKey = useApp((s) => s.mapKey);
  // Or a city map (format 15), or one being made.
  const cityKey = useApp((s) => s.cityKey);
  const makingCity = useApp((s) => s.makingCity);
  // Or a building plan (format 16), or one being made.
  const planKey = useApp((s) => s.planKey);
  const makingPlan = useApp((s) => s.makingPlan);

  useEffect(() => {
    void openWorld(id);
  }, [id]);
  // Leaving the world screen saves and lets go of the world.
  useEffect(() => () => void closeWorld(), []);

  if (open.kind === 'ready' && open.world.id === id) {
    const map = shownMapInfo(open.world);
    const data = getMap();
    const city = cityKey ? (open.world.cityMaps.find((c) => c.id === cityKey) ?? null) : null;
    const plan = planKey ? (open.world.buildingPlans.find((p) => p.id === planKey) ?? null) : null;
    return (
      <div className="relative h-full">
        {/* The map stays as it was (view, tools, undo) while the entries are shown. */}
        {/* Each view has its own crash safety: one failing leaves the others (and the map's view and undo history) as they were. */}
        <div className={cx('h-full', view !== 'map' && 'hidden')}>
          <ScreenError what="the map" resetKey={`${mapKey}:${cityKey ?? ''}:${makingCity ?? ''}:${planKey ?? ''}:${makingPlan ?? ''}`}>{makingCity ? (
            <CityMaker key={makingCity} world={open.world} settlement={makingCity} />
          ) : makingPlan ? (
            <PlanMaker key={makingPlan} world={open.world} landmark={makingPlan} />
          ) : plan && planLoaded(plan.id) ? (
            <PlanView key={plan.id} world={open.world} plan={plan} />
          ) : plan ? (
            // Only the building plan shown is kept in memory, as a city map.
            <div className="flex h-full items-center justify-center gap-3 text-muted" data-testid="plan-opening">
              <Spinner />
              Opening the building plan…
            </div>
          ) : city && cityLoaded(city.id) ? (
            <CityView key={city.id} world={open.world} city={city} />
          ) : city ? (
            // Only the city map shown is kept in memory: another is read when shown (Caleb, after size testing).
            <div className="flex h-full items-center justify-center gap-3 text-muted" data-testid="city-opening">
              <Spinner />
              Opening the city map…
            </div>
          ) : map && data ? (
            <MapEditor key={mapKey} world={open.world} map={map} graph={data.graph} active={view === 'map'} />
          ) : (
            view === 'map' && mapKey === WORLD_MAP && !open.world.map && <MapSetup />
          )}</ScreenError>
        </div>
        {view === 'entries' && (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center gap-3 text-muted">
                <Spinner />
                Opening the entries
              </div>
            }
          >
            <ScreenError what="the entries" resetKey={entryId ?? ''}>
              <EntriesView world={open.world} entryId={entryId} />
            </ScreenError>
          </Suspense>
        )}
        {view === 'diplomacy' && (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center gap-3 text-muted">
                <Spinner />
                Opening the diplomacy web
              </div>
            }
          >
            <ScreenError what="the diplomacy web">
              <DiplomacyView world={open.world} />
            </ScreenError>
          </Suspense>
        )}
        {view === 'timeline' && (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center gap-3 text-muted">
                <Spinner />
                Opening the timeline
              </div>
            }
          >
            <ScreenError what="the timeline">
              <TimelineView world={open.world} />
            </ScreenError>
          </Suspense>
        )}
        {notice && (
          <div role="status" className="absolute left-1/2 top-16 z-20 flex max-w-lg -translate-x-1/2 items-start gap-2 rounded-xl border border-warn/40 bg-surface px-4 py-3 text-sm shadow-pop">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warn" />
            <span className="flex-1">{notice}</span>
            <button aria-label="Dismiss" className="opacity-70 hover:opacity-100" onClick={dismissNotice}>
              <X className="size-4" />
            </button>
          </div>
        )}
      </div>
    );
  }

  if (open.kind === 'missing' || open.kind === 'elsewhere' || open.kind === 'error')
    return (
      <div className="flex h-full flex-col items-center justify-center px-6 text-center">
        <div className="max-w-lg animate-rise">
          <AlertTriangle className="mx-auto size-8 text-warn" />
          <h1 className="mt-4 text-4xl">
            {open.kind === 'missing' ? 'This world is not here' : open.kind === 'elsewhere' ? 'Open in another window' : 'This world could not be opened'}
          </h1>
          <p className="mt-3 text-muted">
            {open.kind === 'missing'
              ? 'It may have been deleted. Your worlds are listed on the Worlds page.'
              : open.kind === 'elsewhere'
                ? 'This world is already open in another tab or window of the app. Close it there, then reload this page. (Two copies open at once would save over each other.)'
                : open.message}
          </p>
          <ButtonLink to="/" className="mt-6">
            <ArrowLeft className="size-4" />
            Back to worlds
          </ButtonLink>
        </div>
      </div>
    );

  return (
    <div className="flex h-full items-center justify-center gap-3 text-muted">
      <Spinner />
      Opening
    </div>
  );
}
