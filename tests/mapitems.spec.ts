import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { cells, collectErrors, generateMap, newWorld, onScreen, setMode } from './helpers';

/** A PNG's width and height, from its header. */
function pngSize(file: string) {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

async function save(page: Page, button: string, out: string) {
  const downloading = page.waitForEvent('download', { timeout: 60_000 });
  await page.getByRole('button', { name: button }).click();
  const d = await downloading;
  await d.saveAs(out);
  return d.suggestedFilename();
}

test('the map is exported as an image 2,000 pixels wide, and as a heightmap', async ({ page }, info) => {
  await newWorld(page, 'Vael');
  await generateMap(page);
  await page.getByTitle('Export the map as an image or a heightmap').click();
  const menu = page.getByTestId('export-menu');
  await menu.getByRole('radio', { name: /^2,000 ×/ }).check();
  const image = info.outputPath('map.png');
  expect(await save(page, 'Save the map image', image)).toBe('Vael map.png');
  const size = pngSize(image);
  expect(size.width).toBe(2000);
  expect(size.height).toBeGreaterThan(500);

  const heights = info.outputPath('heightmap.png');
  expect(await save(page, 'Save the heightmap', heights)).toMatch(/^Vael heightmap 0-\d+ m\.png$/);
  expect(pngSize(heights)).toEqual(size);
});

test('every map mode opens and answers the mouse over the map without errors', async ({ page }) => {
  const errors = collectErrors(page);
  await newWorld(page);
  await generateMap(page);
  const [spot] = await cells(page, 1, true);
  const p = await onScreen(page, spot.x, spot.y);
  for (const mode of ['Land & water', 'Biomes', 'Elevation', 'Regions', 'Rivers', 'Cliffs', 'Roads', 'Icons', 'Text', 'Decorations', 'Nodes']) {
    await setMode(page, mode);
    await page.mouse.move(p.x - 40, p.y - 20);
    await page.mouse.move(p.x, p.y, { steps: 5 });
    await page.waitForTimeout(150);
  }
  // Panning and zooming far in and back out.
  await page.mouse.move(p.x, p.y);
  for (let n = 0; n < 25; n++) await page.mouse.wheel(0, -240);
  await page.waitForTimeout(600);
  for (let n = 0; n < 25; n++) await page.mouse.wheel(0, 240);
  await page.waitForTimeout(600);
  expect(errors).toEqual([]);
});
