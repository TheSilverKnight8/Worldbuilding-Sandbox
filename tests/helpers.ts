import { expect, type Page } from '@playwright/test';
import type { WorldDoc } from '../src/lib/world/types';

// Helpers shared by the tests. The app is driven through its screens; `window.__wb` (the store and
// the database, development only) and `window.__wbView` (the map's view) are read to check
// what the screen cannot show.

type Win = Window & {
  __wb: typeof import('../src/lib/store') & { db: typeof import('../src/lib/db') };
  __wbView?: () => { x: number; y: number; scale: number; left: number; top: number } | null;
};
export type { Win };

/** Opens the worlds page, with the app started. */
export async function home(page: Page) {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as Win).__wb);
  await expect(page.getByRole('heading', { name: 'Your worlds' })).toBeVisible();
}

/** Makes a world from the worlds page and opens it; returns its ID. */
export async function newWorld(page: Page, name = 'Test world') {
  await home(page);
  await page.getByRole('button', { name: 'New world' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New world' });
  await dialog.getByLabel('Name').fill(name);
  await dialog.getByRole('button', { name: 'Create world' }).click();
  await page.waitForURL(/\/world\/[^/]+$/);
  await page.waitForFunction(() => (window as unknown as Win).__wb.getState().open.kind === 'ready');
  return page.url().split('/world/')[1];
}

/** In a world with no map yet: a generated map, kept as it first comes out. */
export async function generateMap(page: Page) {
  await page.getByRole('radio', { name: 'A generated map' }).click();
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await page.getByRole('button', { name: 'Keep this map' }).click();
  await mapReady(page);
}

/** In a world with no map yet: a map of open water. */
export async function openWaterMap(page: Page) {
  await page.getByRole('radio', { name: 'Open water' }).click();
  await page.getByRole('button', { name: 'Create map' }).click();
  await mapReady(page);
}

/** Waits for the map editor to be up. */
export async function mapReady(page: Page) {
  await page.waitForFunction(() => !!(window as unknown as Win).__wbView?.());
  await expect(page.getByTitle('Rename this world')).toBeVisible();
}

/** Picks a map mode by its name ("Land & water", "Biomes", "Icons", …), from the Mode dropdown or the mode buttons. */
export async function setMode(page: Page, label: string) {
  const select = page.getByLabel('Mode', { exact: true });
  if (await select.count()) await select.selectOption({ label });
  else await page.getByRole('radio', { name: label, exact: true }).click();
}

/** The open world, as stored. */
export async function openWorld(page: Page): Promise<WorldDoc> {
  return page.evaluate(() => {
    const s = (window as unknown as Win).__wb.getState().open;
    if (s.kind !== 'ready') throw new Error('No world is open');
    return s.world;
  });
}

/** Waits until every change has been saved. */
export async function saved(page: Page) {
  await page.evaluate(() => (window as unknown as Win).__wb.flushSaves());
}

/** How many of the map's polygons are land. */
export async function landCount(page: Page) {
  return page.evaluate(() => (window as unknown as Win).__wb.getMap()!.land.reduce((n, v) => n + v, 0));
}

/** The screen point of map point (x, y). */
export async function onScreen(page: Page, x: number, y: number) {
  return page.evaluate(
    ([x, y]) => {
      const v = (window as unknown as Win).__wbView!()!;
      return { x: v.left + v.x + x * v.scale, y: v.top + v.y + y * v.scale };
    },
    [x, y],
  );
}

/**
 * The middles of `n` polygons that are land (or water), with every neighbor the same, spread
 * over the map, nearest the middle of the window first.
 */
export async function cells(page: Page, n: number, land: boolean) {
  return page.evaluate(
    ([n, land]) => {
      const data = (window as unknown as Win).__wb.getMap()!;
      const g = data.graph;
      const out: { c: number; x: number; y: number }[] = [];
      for (let c = 0; c < g.cellCount; c++) {
        if (!!data.land[c] !== land) continue;
        let alike = true;
        for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1]; k++) {
          const e = g.cellEdges[k];
          const m = g.edges[e * 4 + 2] === c ? g.edges[e * 4 + 3] : g.edges[e * 4 + 2];
          if (m < 0 || !!data.land[m] !== land) alike = false;
        }
        const x = g.centers[c * 2];
        const y = g.centers[c * 2 + 1];
        // Away from the map's edges.
        if (alike && x > g.width * 0.08 && x < g.width * 0.92 && y > g.height * 0.08 && y < g.height * 0.92) out.push({ c, x, y });
      }
      out.sort((a, b) => Math.hypot(a.x - g.width / 2, a.y - g.height / 2) - Math.hypot(b.x - g.width / 2, b.y - g.height / 2));
      // Spread out: no two within three polygons of each other.
      const picked: typeof out = [];
      for (const p of out) if (picked.length < n && picked.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > g.spacing * 3)) picked.push(p);
      return picked;
    },
    [n, land] as const,
  );
}

/** Errors the page reports, collected from now on. */
export function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return errors;
}

/** Adds a settlement and places it on the world map: a land polygon by the coast when there is one. Returns its ID. */
export async function placeSettlement(page: Page, name: string, kind = 'town') {
  return page.evaluate(
    ({ name, kind }) => {
      const wb = (window as unknown as Win).__wb;
      const data = wb.getMap()!;
      const g = data.graph;
      let spot: { x: number; y: number } | null = null;
      for (let c = 0; c < g.cellCount && !spot; c++) {
        if (!data.land[c]) continue;
        for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1]; k++) {
          const e = g.cellEdges[k];
          const m = g.edges[e * 4 + 2] === c ? g.edges[e * 4 + 3] : g.edges[e * 4 + 2];
          if (m >= 0 && !data.land[m]) spot = { x: g.centers[c * 2], y: g.centers[c * 2 + 1] };
        }
      }
      if (!spot) throw new Error('No coast');
      const r = wb.addEntry('settlement', name);
      if (!r.ok) throw new Error(r.reason);
      const s = wb.getState().open;
      if (s.kind !== 'ready') throw new Error('not open');
      wb.setPlacedIcons([...s.world.map!.icons, { id: `icon-${r.value}`, kind: kind as 'town', x: spot.x, y: spot.y, size: 4, variant: 0, color: '#3c6aa8', entry: r.value }]);
      return r.value;
    },
    { name, kind },
  );
}

/** A new world with a town of 2,500 people on its world map, and its city map made and shown. */
export async function cityShown(page: Page) {
  const id = await newWorld(page);
  await generateMap(page);
  const settlement = await placeSettlement(page, 'Harrowgate');
  await saved(page);
  await page.goto(`/world/${id}/entries/${settlement}`);
  await page.getByRole('button', { name: 'Make a city map' }).click();
  await page.getByRole('button', { name: 'Keep this map' }).click();
  await expect(page.getByTestId('city-note')).toBeVisible();
  return id;
}
