import type { ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { AlertTriangle, BookOpen, Check, Globe2, History, Loader2, Map as MapIcon, Network, Pencil } from 'lucide-react';
import { AppMark } from '../graphics/AppMark';
import { CroswellLogo, CroswellMark } from '../graphics/Logo';
import { APP_NAME } from '../config';
import { flushSaves, renameWorld, useApp } from '../lib/store';
import { promptDialog } from './dialogs';
import { cx } from './ui';

const navClass = ({ isActive }: { isActive: boolean }) =>
  cx(
    'flex items-center gap-2 rounded-xl px-3 py-1.5 font-display text-[1.0625rem] uppercase tracking-[0.05em] transition',
    isActive ? 'bg-accent text-on-accent' : 'text-ink hover:bg-raised',
  );

const viewClass = ({ isActive }: { isActive: boolean }) =>
  cx('flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-medium transition', isActive ? 'bg-navy text-on-accent shadow-card' : 'text-muted hover:text-ink');

/**
 * The frame around every screen. Home (the world list) is a page: stripes at the top,
 * and the full logo beside the bottom stripes. Inside a world is a work area, so it
 * fills the screen and keeps a slim stripe with the C mark at the bottom.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const open = useApp((s) => s.open);
  const isHome = !pathname.startsWith('/world/');

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="z-30 flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-4">
        <NavLink to="/" className="mr-3 flex items-center gap-2.5">
          <AppMark size={32} />
          <span className="font-display text-xl uppercase leading-none tracking-wide">{APP_NAME}</span>
        </NavLink>
        <nav className="flex min-w-0 items-center gap-1">
          <NavLink to="/" end className={navClass}>
            Worlds
          </NavLink>
          {open.kind === 'ready' && (
            <>
              {/* The world's name: click it to rename the world (Caleb). */}
              <button
                type="button"
                className={cx(navClass({ isActive: true }), 'group')}
                title="Rename this world"
                aria-label={`Rename ${open.world.name}`}
                onClick={async () => {
                  const name = await promptDialog({ title: 'Rename world', label: 'Name', value: open.world.name, confirm: 'Rename' });
                  if (name !== null) renameWorld(name);
                }}
              >
                <Globe2 className="size-4" />
                <span className="max-w-64 truncate">{open.world.name}</span>
                <Pencil className="size-3.5 opacity-60 group-hover:opacity-100" />
              </button>
              {/* The world's views: the map, the entries, the diplomacy web, the timeline. */}
              <div className="ml-2 flex rounded-xl border border-line bg-raised p-0.5" aria-label="View">
                <NavLink to={`/world/${open.world.id}`} end className={viewClass}>
                  <MapIcon className="size-4" />
                  Map
                </NavLink>
                <NavLink to={`/world/${open.world.id}/entries`} className={viewClass}>
                  <BookOpen className="size-4" />
                  Entries
                </NavLink>
                <NavLink to={`/world/${open.world.id}/diplomacy`} className={viewClass}>
                  <Network className="size-4" />
                  Diplomacy
                </NavLink>
                <NavLink to={`/world/${open.world.id}/timeline`} className={viewClass}>
                  <History className="size-4" />
                  Timeline
                </NavLink>
              </div>
            </>
          )}
        </nav>
        <div className="flex-1" />
        {open.kind === 'ready' && <SaveIndicator />}
      </header>

      {isHome ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="stripes stripes-tl mt-5 shrink-0" aria-hidden />
          <main className="mx-auto w-full max-w-5xl flex-1 px-6 pb-14 pt-8 lg:px-10">{children}</main>
          <footer className="mb-5 shrink-0">
            <div className="relative">
              <div className="stripes stripes-br" aria-hidden />
              {/* The logo sits in the gap between the left edge and the bars, centered.
                  The longest bar reaches 77% of the way, which leaves 23%. */}
              <div className="absolute inset-y-0 left-0 flex w-[23%] items-center justify-center">
                <CroswellLogo className="w-[85%] max-w-[15rem] text-ink" />
              </div>
            </div>
          </footer>
        </div>
      ) : (
        <>
          <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
          <footer className="relative shrink-0 border-t border-line bg-bg py-1.5">
            <div className="stripes stripes-br stripes-sm" aria-hidden />
            <div className="absolute inset-y-0 left-0 flex w-[23%] items-center justify-center">
              <CroswellMark className="h-5 text-ink" />
            </div>
          </footer>
        </>
      )}
    </div>
  );
}

function SaveIndicator() {
  const save = useApp((s) => s.save);
  if (save.state === 'error')
    return (
      <button onClick={() => void flushSaves()} className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-warn hover:bg-raised" title={save.message}>
        <AlertTriangle className="size-4" />
        Could not save. Try again
      </button>
    );
  return (
    <span className="flex items-center gap-1.5 text-sm text-muted" aria-live="polite">
      {save.state === 'saving' ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
      {save.state === 'saving' ? 'Saving' : 'Saved'}
    </span>
  );
}
