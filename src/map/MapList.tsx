import { useEffect, useRef, useState } from 'react';
import { Castle, Check, ChevronDown, DraftingCompass, Map as MapIcon, Pencil, Plus, Trash2 } from 'lucide-react';
import { alertDialog, confirmDialog, promptDialog } from '../components/dialogs';
import { cx } from '../components/ui';
import { deleteCityMap, deletePlan, deleteRegionalMap, openCity, openMap, openPlan, renameRegionalMap, startRegional, useApp } from '../lib/store';
import { WORLD_MAP, allMaps } from '../lib/world/maps';
import type { WorldDoc } from '../lib/world/types';

// The world's maps (format 14, Caleb: the Map view lists the world map and its regional maps;
// format 15: and its city maps, by their settlements' names; format 16: and its building plans, by
// their landmarks' names), over the map's top-left corner: the one shown, and a list to switch to
// another, rename a regional map or delete one.

export function MapList({ world }: { world: WorldDoc }) {
  const mapKey = useApp((s) => s.mapKey);
  const cityKey = useApp((s) => s.cityKey);
  const planKey = useApp((s) => s.planKey);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const maps = allMaps(world);
  const shown = maps.find((m) => m.key === mapKey);
  const cityName = (settlement: string) => world.records[settlement]?.name || 'Untitled settlement';
  const shownCity = cityKey ? world.cityMaps.find((c) => c.id === cityKey) : undefined;
  const planName = (landmark: string) => world.records[landmark]?.name || 'Untitled landmark';
  const shownPlan = planKey ? world.buildingPlans.find((p) => p.id === planKey) : undefined;
  const sheet = !!cityKey || !!planKey;

  // A click anywhere else closes the list.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [open]);

  const show = async (key: string) => {
    setOpen(false);
    const r = await openMap(key);
    if (!r.ok) void alertDialog({ title: 'Could not open that map', body: r.reason });
  };
  const rename = async (key: string, name: string) => {
    setOpen(false);
    const next = await promptDialog({ title: 'Rename the map', label: 'Name', value: name });
    if (next !== null) renameRegionalMap(key, next);
  };
  const startNew = async () => {
    setOpen(false);
    const r = await startRegional();
    if (!r.ok) void alertDialog({ title: 'Could not start a regional map', body: r.reason });
  };
  const showCity = (id: string) => {
    setOpen(false);
    openCity(id);
  };
  const removeCity = async (id: string, name: string) => {
    setOpen(false);
    const ok = await confirmDialog({
      title: `Delete the city map of ${name}?`,
      body: 'The city map and everything on it go for good. The settlement, its page and its places on the maps stay.',
      confirm: 'Delete the city map',
      danger: true,
    });
    if (ok) await deleteCityMap(id);
  };
  const showPlan = (id: string) => {
    setOpen(false);
    openPlan(id);
  };
  const removePlan = async (id: string, name: string) => {
    setOpen(false);
    const ok = await confirmDialog({
      title: `Delete the building plan of ${name}?`,
      body: 'The building plan and all its levels go for good. The landmark, its page and its places on the maps stay.',
      confirm: 'Delete the building plan',
      danger: true,
    });
    if (ok) await deletePlan(id);
  };
  const remove = async (key: string, name: string) => {
    setOpen(false);
    const ok = await confirmDialog({
      title: `Delete ${name || 'this map'}?`,
      body: 'The regional map and everything drawn on it go for good. The world map and the entries stay; entries linked to its icons and text keep their places on other maps.',
      confirm: 'Delete the map',
      danger: true,
    });
    if (ok) await deleteRegionalMap(key);
  };

  return (
    <div ref={box} className="absolute left-3 top-3 z-10" data-testid="map-list">
      <button
        type="button"
        aria-expanded={open}
        title="The world’s maps"
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 max-w-72 items-center gap-2 rounded-xl border border-line bg-surface/95 px-3 text-sm font-medium shadow-card transition hover:bg-raised"
      >
        <MapIcon className="size-4 shrink-0 text-muted" />
        <span className="truncate" data-testid="map-shown">
          {shownCity ? `${cityName(shownCity.settlement)} (city map)` : shownPlan ? `${planName(shownPlan.landmark)} (building plan)` : shown ? shown.name || 'Untitled map' : 'World map'}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted" />
      </button>
      {open && (
        <div className="mt-1 w-72 rounded-xl border border-line bg-surface p-1.5 shadow-pop" role="menu" aria-label="Maps">
          {maps.map((m) => (
            <div key={m.key} className={cx('group flex items-center gap-1 rounded-lg pr-1', m.key === mapKey && !sheet ? 'bg-raised' : 'hover:bg-raised')}>
              <button type="button" role="menuitem" className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-sm" onClick={() => void show(m.key)}>
                <Check className={cx('size-4 shrink-0', m.key === mapKey && !sheet ? 'text-navy' : 'invisible')} />
                <span className="truncate">{m.name || 'Untitled map'}</span>
                {m.key === WORLD_MAP && maps.length > 1 && <span className="shrink-0 text-xs text-muted">whole world</span>}
              </button>
              {m.key !== WORLD_MAP && (
                <>
                  <button type="button" aria-label={`Rename ${m.name}`} title="Rename" className="rounded-md p-1 text-muted hover:text-ink" onClick={() => void rename(m.key, m.name)}>
                    <Pencil className="size-3.5" />
                  </button>
                  <button type="button" aria-label={`Delete ${m.name}`} title="Delete" className="rounded-md p-1 text-muted hover:text-danger" onClick={() => void remove(m.key, m.name)}>
                    <Trash2 className="size-3.5" />
                  </button>
                </>
              )}
            </div>
          ))}
          {maps.length === 1 && <p className="px-2 pb-1 pt-1.5 text-xs text-muted">No regional maps yet.</p>}
          {world.cityMaps.length > 0 && (
            <div className="mt-1 border-t border-line pt-1" role="group" aria-label="City maps">
              <p className="px-2 pb-0.5 pt-1 text-xs font-medium text-muted">City maps</p>
              {world.cityMaps.map((c) => (
                <div key={c.id} className={cx('group flex items-center gap-1 rounded-lg pr-1', c.id === cityKey ? 'bg-raised' : 'hover:bg-raised')}>
                  <button type="button" role="menuitem" className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-sm" onClick={() => showCity(c.id)}>
                    <Check className={cx('size-4 shrink-0', c.id === cityKey ? 'text-navy' : 'invisible')} />
                    <Castle className="size-3.5 shrink-0 text-muted" />
                    <span className="truncate">{cityName(c.settlement)}</span>
                  </button>
                  <button type="button" aria-label={`Delete the city map of ${cityName(c.settlement)}`} title="Delete" className="rounded-md p-1 text-muted hover:text-danger" onClick={() => void removeCity(c.id, cityName(c.settlement))}>
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {world.buildingPlans.length > 0 && (
            <div className="mt-1 border-t border-line pt-1" role="group" aria-label="Building plans">
              <p className="px-2 pb-0.5 pt-1 text-xs font-medium text-muted">Building plans</p>
              {world.buildingPlans.map((p) => (
                <div key={p.id} className={cx('group flex items-center gap-1 rounded-lg pr-1', p.id === planKey ? 'bg-raised' : 'hover:bg-raised')}>
                  <button type="button" role="menuitem" className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-sm" onClick={() => showPlan(p.id)}>
                    <Check className={cx('size-4 shrink-0', p.id === planKey ? 'text-navy' : 'invisible')} />
                    <DraftingCompass className="size-3.5 shrink-0 text-muted" />
                    <span className="truncate">{planName(p.landmark)}</span>
                  </button>
                  <button type="button" aria-label={`Delete the building plan of ${planName(p.landmark)}`} title="Delete" className="rounded-md p-1 text-muted hover:text-danger" onClick={() => void removePlan(p.id, planName(p.landmark))}>
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {world.map && (
            <div className="mt-1 border-t border-line pt-1">
              <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-raised" onClick={() => void startNew()}>
                <Plus className="size-4 shrink-0 text-muted" />
                New regional map…
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
