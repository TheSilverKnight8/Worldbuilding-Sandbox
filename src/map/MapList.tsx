import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Map as MapIcon, Pencil, Plus, Trash2 } from 'lucide-react';
import { alertDialog, confirmDialog, promptDialog } from '../components/dialogs';
import { cx } from '../components/ui';
import { deleteRegionalMap, openMap, renameRegionalMap, startRegional, useApp } from '../lib/store';
import { WORLD_MAP, allMaps } from '../lib/world/maps';
import type { WorldDoc } from '../lib/world/types';

// The world's maps (format 14, Caleb: the Map view lists the world map and its regional maps),
// over the map's top-left corner: the one shown, and a list to switch to another, rename a
// regional map or delete it.

export function MapList({ world }: { world: WorldDoc }) {
  const mapKey = useApp((s) => s.mapKey);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const maps = allMaps(world);
  const shown = maps.find((m) => m.key === mapKey);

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
          {shown ? shown.name || 'Untitled map' : 'World map'}
        </span>
        <ChevronDown className="size-4 shrink-0 text-muted" />
      </button>
      {open && (
        <div className="mt-1 w-72 rounded-xl border border-line bg-surface p-1.5 shadow-pop" role="menu" aria-label="Maps">
          {maps.map((m) => (
            <div key={m.key} className={cx('group flex items-center gap-1 rounded-lg pr-1', m.key === mapKey ? 'bg-raised' : 'hover:bg-raised')}>
              <button type="button" role="menuitem" className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-sm" onClick={() => void show(m.key)}>
                <Check className={cx('size-4 shrink-0', m.key === mapKey ? 'text-navy' : 'invisible')} />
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
