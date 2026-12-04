import { expect, test, type Page } from '@playwright/test';
import { cells, collectErrors, generateMap, landCount, mapReady, newWorld, onScreen, openWaterMap, openWorld, saved, setMode, type Win } from './helpers';

/** How varied the map canvas's pixels are (0 for a blank canvas). */
async function canvasVariety(page: Page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas')!;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
    return seen.size;
  });
}

test('land painted on open water can be undone and redone, and is still there after a reload', async ({ page }) => {
  await newWorld(page);
  await openWaterMap(page);
  expect(await landCount(page)).toBe(0);
  await setMode(page, 'Land & water');
  await page.getByLabel('Brush size').fill('0');
  const [a, b] = await cells(page, 2, false);
  const p = await onScreen(page, a.x, a.y);
  const q = await onScreen(page, b.x, b.y);
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => landCount(page)).toBeGreaterThan(0);
  const one = await landCount(page);
  // A stroke.
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(q.x, q.y, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => landCount(page)).toBeGreaterThan(one);
  const two = await landCount(page);

  await page.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click();
  await expect.poll(() => landCount(page)).toBe(one);
  await page.getByRole('button', { name: 'Redo (Ctrl+Shift+Z)' }).click();
  await expect.poll(() => landCount(page)).toBe(two);
  // The keys too.
  await page.keyboard.press('Control+z');
  await expect.poll(() => landCount(page)).toBe(one);
  await page.keyboard.press('Control+y');
  await expect.poll(() => landCount(page)).toBe(two);

  await saved(page);
  await page.reload();
  await mapReady(page);
  expect(await landCount(page)).toBe(two);
});

test('water painted over an icon takes it away, and undo brings both back', async ({ page }) => {
  await newWorld(page);
  await generateMap(page);
  const [spot] = await cells(page, 1, true);
  // A village placed by hand on that polygon.
  await page.evaluate(async ({ x, y }) => {
    const wb = (window as unknown as Win).__wb;
    const T = await import('/src/lib/map/terrain.ts');
    const g = wb.getMap()!.graph;
    const size = g.spacing * 0.6;
    const s = wb.getState().open;
    if (s.kind !== 'ready') return;
    wb.setPlacedIcons([...s.world.map!.icons, { id: 'test-village', kind: 'village', x, y: y + T.footOffset('village', size, g.spacing), size, variant: 0, color: '#b5523b' }]);
  }, spot);
  const placed = async () => (await openWorld(page)).map!.icons.some((i) => i.id === 'test-village');
  await expect.poll(placed).toBe(true);

  await setMode(page, 'Land & water');
  await page.getByRole('radio', { name: 'Water', exact: true }).click();
  await page.getByLabel('Brush size').fill('0');
  const p = await onScreen(page, spot.x, spot.y);
  await page.mouse.click(p.x, p.y);
  const isLand = () => page.evaluate((c) => (window as unknown as Win).__wb.getMap()!.land[c], spot.c);
  await expect.poll(isLand).toBe(0);
  await expect.poll(placed).toBe(false);

  await page.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click();
  await expect.poll(isLand).toBe(1);
  await expect.poll(placed).toBe(true);
});

test('the map draws in both looks, and every view of the world opens, without errors', async ({ page }) => {
  const errors = collectErrors(page);
  const id = await newWorld(page);
  await generateMap(page);
  for (const look of ['Painterly', 'Atlas']) {
    await page.getByRole('radio', { name: look, exact: true }).click();
    await expect.poll(() => canvasVariety(page)).toBeGreaterThan(20);
  }
  await page.getByRole('link', { name: 'Entries' }).click();
  await expect(page).toHaveURL(new RegExp(`/world/${id}/entries`));
  await expect(page.getByRole('button', { name: 'New entry' })).toBeVisible();
  await page.getByRole('link', { name: 'Diplomacy' }).click();
  await expect(page.getByTestId('diplomacy-web')).toBeVisible();
  await page.getByRole('link', { name: 'Timeline' }).click();
  await expect(page.getByRole('link', { name: 'Timeline' })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Map', exact: true }).click();
  await mapReady(page);
  expect(errors).toEqual([]);
});
