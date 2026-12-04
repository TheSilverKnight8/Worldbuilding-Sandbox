import { expect, test } from '@playwright/test';
import { cells, generateMap, newWorld, onScreen, openWorld, setMode, type Win } from './helpers';

/** The icons placed by hand standing on polygon c. */
async function iconsOn(page: import('@playwright/test').Page, c: number) {
  return page.evaluate(async (c) => {
    const wb = (window as unknown as Win).__wb;
    const T = await import('/src/lib/map/terrain.ts');
    const g = wb.getMap()!.graph;
    const s = wb.getState().open;
    return s.kind === 'ready' ? s.world.map!.icons.filter((i) => T.iconCell(g, i) === c) : [];
  }, c);
}

test('a settlement is placed one per polygon: clicking again gives the same one another drawing', async ({ page }) => {
  await newWorld(page);
  await generateMap(page);
  // An empty polygon: no icon placed by hand on it.
  const spots = await cells(page, 12, true);
  let spot = spots[0];
  for (const s of spots)
    if (!(await iconsOn(page, s.c)).length) {
      spot = s;
      break;
    }
  await setMode(page, 'Icons');
  await page.getByRole('button', { name: 'Place village' }).click();
  const p = await onScreen(page, spot.x, spot.y);
  await page.mouse.click(p.x, p.y);
  await expect.poll(async () => (await iconsOn(page, spot.c)).map((i) => i.kind)).toEqual(['village']);
  const first = (await iconsOn(page, spot.c))[0];
  // Clicking it again (a few times, as a new drawing may by chance be the same one): still one village, with another drawing.
  const variants = new Set([first.variant]);
  for (let k = 0; k < 4; k++) {
    await page.mouse.click(p.x, p.y);
    await expect.poll(async () => (await iconsOn(page, spot.c)).length).toBe(1);
    variants.add((await iconsOn(page, spot.c))[0].variant);
  }
  expect(variants.size).toBeGreaterThan(1);
  expect((await iconsOn(page, spot.c))[0].kind).toBe('village');
});

test('the plant brush puts as many plants on an empty polygon as the density says, and the erase brush takes them away', async ({ page }) => {
  await newWorld(page);
  await generateMap(page);
  // No biome plants or icons in the way: one polygon cleared of icons placed by hand.
  const spots = await cells(page, 12, true);
  let spot = spots[0];
  for (const s of spots)
    if (!(await iconsOn(page, s.c)).length) {
      spot = s;
      break;
    }
  await setMode(page, 'Icons');
  await page.getByRole('button', { name: 'Place pine tree' }).click();
  await page.getByLabel('Plant density').fill('5');
  await page.getByLabel('Brush size').fill('0');
  const p = await onScreen(page, spot.x, spot.y);
  await page.mouse.click(p.x, p.y);
  await expect.poll(async () => (await iconsOn(page, spot.c)).map((i) => i.kind)).toEqual(['pine', 'pine', 'pine', 'pine', 'pine']);
  // A polygon with icons on it gets no more.
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(300);
  expect((await iconsOn(page, spot.c)).length).toBe(5);

  await page.getByRole('radio', { name: 'Erase', exact: true }).click();
  await page.getByLabel('Brush size').fill('0');
  await page.mouse.click(p.x, p.y);
  await expect.poll(async () => (await iconsOn(page, spot.c)).length).toBe(0);
  // One stroke is one undo step.
  await page.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click();
  await expect.poll(async () => (await iconsOn(page, spot.c)).length).toBe(5);
  expect((await openWorld(page)).map!.icons.length).toBeGreaterThan(0);
});
