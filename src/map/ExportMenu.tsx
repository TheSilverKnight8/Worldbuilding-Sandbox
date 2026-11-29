import { useEffect, useRef, useState } from 'react';
import { Download, ImageDown, Mountain } from 'lucide-react';
import { notify } from '../components/dialogs';
import { Spinner, cx } from '../components/ui';
import { EXPORT_WIDTHS, exportSize, fileName, heightmapImage, highestPoint, mapImage } from '../lib/map/export';
import type { MapStyle, Scene } from '../lib/map/render';
import { download } from '../lib/world/format';
import type { RegionLayer } from '../lib/world/types';

// Exporting the map (after Stage 11, Caleb): the map as an image in the look on screen and with
// what is on screen, at a width picked here; and a heightmap to look at or edit.

const LAYER_WORD: Record<RegionLayer, string> = { nation: 'nations', culture: 'cultures', faction: 'factions' };

/** A list in words: "a", "a and b", "a, b and c". */
const listed = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);

/** What an exported image shows, in words, from what the map draws now. */
function shows(scene: Scene, style: MapStyle) {
  const extra: string[] = [];
  if (scene.regions?.length) extra.push(`the ${listed(scene.regions.map((r) => LAYER_WORD[r.layer]))} overlay${scene.regions.length > 1 ? 's' : ''}`);
  if (scene.overlay) extra.push('the elevation overlay');
  return `The whole map in the ${style === 'atlas' ? 'atlas' : 'painterly'} look, as it is shown now${extra.length ? `, with ${listed(extra)}` : ''}.`;
}

export function ExportMenu({ worldName, getScene }: { worldName: string; getScene: () => { scene: Scene; style: MapStyle } | null }) {
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState<number>(4000);
  const [busy, setBusy] = useState<'image' | 'heightmap' | null>(null);
  const [now, setNow] = useState<{ scene: Scene; style: MapStyle } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // What the map shows is read when the menu opens.
  useEffect(() => {
    if (!open) return;
    const s = getScene();
    setNow(s);
    if (s && !exportSize(s.scene.graph, width).ok) setWidth(EXPORT_WIDTHS.find((w) => exportSize(s.scene.graph, w).ok) ?? EXPORT_WIDTHS[0]);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // A click outside closes it.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', away);
    return () => window.removeEventListener('pointerdown', away);
  }, [open]);

  const save = async (what: 'image' | 'heightmap') => {
    const s = getScene();
    if (!s || busy) return;
    setBusy(what);
    // Let the spinner show before the drawing takes over.
    await new Promise((r) => window.setTimeout(r, 40));
    try {
      if (what === 'image') download(await mapImage(s.scene, s.style, width), fileName(worldName, 'map'));
      else {
        const { blob, top } = await heightmapImage(s.scene, width);
        download(blob, fileName(worldName, `heightmap 0-${top} m`));
      }
    } catch (e) {
      notify(`The ${what === 'image' ? 'map image' : 'heightmap'} could not be made: ${(e as Error).message}`, 'warn');
    } finally {
      setBusy(null);
    }
  };

  const top = now ? highestPoint(now.scene) : null;
  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        aria-expanded={open}
        title="Export the map as an image or a heightmap"
        onClick={() => setOpen((v) => !v)}
        className={cx('flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition', open ? 'border-navy bg-navy text-on-accent' : 'border-line bg-raised text-muted hover:text-ink')}
      >
        <Download className="size-4" />
        Export
      </button>
      {open && now && (
        <div className="absolute right-0 top-full z-20 mt-1 w-80 rounded-xl border border-line bg-surface p-3 shadow-pop" role="group" aria-label="Export the map" data-testid="export-menu">
          <p className="label-caps mb-1.5 text-muted">Size</p>
          <div className="space-y-0.5" role="radiogroup" aria-label="Export size">
            {EXPORT_WIDTHS.map((w) => {
              const sz = exportSize(now.scene.graph, w);
              return (
                <label key={w} className={cx('flex items-center gap-2 rounded-lg px-2 py-1 text-sm', sz.ok ? 'cursor-pointer hover:bg-raised' : 'text-muted')}>
                  <input type="radio" name="export-size" checked={width === w} disabled={!sz.ok || !!busy} onChange={() => setWidth(w)} />
                  <span className="font-mono text-xs">
                    {w.toLocaleString()} × {sz.height.toLocaleString()} px
                  </span>
                  {!sz.ok && <span className="text-xs">too large to make</span>}
                </label>
              );
            })}
          </div>
          <div className="mt-3 border-t border-line pt-3">
            <button type="button" disabled={!!busy} onClick={() => void save('image')} className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-navy px-3 text-sm font-medium text-on-accent hover:bg-navy/90 disabled:opacity-60">
              {busy === 'image' ? <Spinner className="size-4 text-on-accent" /> : <ImageDown className="size-4" />}
              {busy === 'image' ? 'Making the image…' : 'Save the map image'}
            </button>
            <p className="mt-1.5 text-xs text-muted">{shows(now.scene, now.style)}</p>
          </div>
          <div className="mt-3 border-t border-line pt-3">
            <button type="button" disabled={!!busy} onClick={() => void save('heightmap')} className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-line bg-raised px-3 text-sm font-medium text-ink hover:bg-surface disabled:opacity-60">
              {busy === 'heightmap' ? <Spinner className="size-4" /> : <Mountain className="size-4" />}
              {busy === 'heightmap' ? 'Making the heightmap…' : 'Save the heightmap'}
            </button>
            <p className="mt-1.5 text-xs text-muted">
              In grey: black is sea level, white the highest point ({top?.toLocaleString()} m). The sea is black.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
