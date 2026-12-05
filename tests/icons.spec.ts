import { expect, test } from '@playwright/test';
import { cells, generateMap, mapReady, newWorld, onScreen, openWorld, saved, setMode, type Win } from './helpers';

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

test('a map with many more icons placed by hand than the old limit (20,000) opens again with all of them', async ({ page }) => {
  await newWorld(page);
  await generateMap(page);
  // 30,000 plants over the land (as a map planted with the brush at a high density could have), through the store.
  const placed = await page.evaluate(() => {
    const wb = (window as unknown as Win).__wb;
    const s = wb.getState().open;
    const d = wb.getMap()!;
    if (s.kind !== 'ready' || !s.world.map) throw new Error('No map');
    const land: number[] = [];
    for (let c = 0; c < d.graph.cellCount; c++) if (d.land[c]) land.push(c);
    const icons = [...s.world.map.icons];
    for (let i = 0; i < 30000; i++) {
      const c = land[i % land.length];
      icons.push({ id: `many-${i}`, kind: 'pine', x: d.graph.centers[c * 2] + ((i % 5) - 2), y: d.graph.centers[c * 2 + 1] + ((i % 3) - 1), size: 6, variant: i % 10 });
    }
    wb.setPlacedIcons(icons);
    return icons.length;
  });
  await saved(page);
  await page.reload();
  await mapReady(page);
  const back = await openWorld(page);
  expect(back.map!.icons.length).toBe(placed);
  expect(back.map!.icons.at(-1)!.id).toBe('many-29999');
});
