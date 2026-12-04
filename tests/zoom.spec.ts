import { expect, test, type Page } from '@playwright/test';
import { generateMap, newWorld, saved } from './helpers';

// Zooming (Caleb: "zooming in, the screen blips then loads everything; zooming out, the screen
// outside the zoomed in part is blank then suddenly appears"). While the wheel turns, the last
// drawing is moved and scaled, with a picture of the whole map behind it; the map is drawn
// again once the wheel stops.

/** Records every drawing of the map on the screen, and whether the canvas was still moved and scaled in the frame after it. */
async function watchDrawings(page: Page) {
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/lib/map/render.ts')) ?? '/src/lib/map/render.ts';
    const R = await import(/* @vite-ignore */ url);
    const log: { stretched: string | null }[] = [];
    (window as unknown as { __drawn: typeof log }).__drawn = log;
    const draw = R.MapRenderer.prototype.draw;
    R.MapRenderer.prototype.draw = function (this: { canvas: HTMLCanvasElement }, ...a: unknown[]) {
      const out = draw.apply(this, a);
      // A drawing for the screen (not the picture of the whole map, or a saved image).
      if (!a[4]) {
        const entry: { stretched: string | null } = { stretched: null };
        log.push(entry);
        const canvas = this.canvas;
        requestAnimationFrame(() => (entry.stretched = canvas.style.transform));
      }
      return out;
    };
  });
}

const drawings = (page: Page) => page.evaluate(() => (window as unknown as { __drawn: { stretched: string | null }[] }).__drawn);

async function overMap(page: Page) {
  const box = (await page.locator('canvas.inset-0').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
}

test('the map drawn again after zooming is never shown moved and scaled a second time', async ({ page }) => {
  await newWorld(page);
  await generateMap(page);
  await watchDrawings(page);
  await overMap(page);
  for (let n = 0; n < 4; n++) await page.mouse.wheel(0, -120);
  await page.waitForTimeout(900);
  for (let n = 0; n < 6; n++) await page.mouse.wheel(0, 120);
  await page.waitForTimeout(900);
  const log = await drawings(page);
  expect(log.length).toBeGreaterThanOrEqual(2);
  // In the frame after each drawing, the canvas is shown as drawn.
  for (const d of log) expect(d.stretched).toBe('');
});

test('the diplomacy web, drawn again after zooming, is never shown moved and scaled a second time', async ({ page }) => {
  const id = await newWorld(page);
  await generateMap(page);
  await saved(page);
  await page.goto(`/world/${id}/diplomacy`);
  const web = page.getByTestId('diplomacy-web').locator('canvas.inset-0');
  // Drawn once (no longer the canvas's first size).
  await expect.poll(() => web.evaluate((c: HTMLCanvasElement) => c.width)).toBeGreaterThan(300);
  await watchDrawings(page);
  const box = (await web.boundingBox())!;
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
  for (let n = 0; n < 4; n++) await page.mouse.wheel(0, -120);
  await page.waitForTimeout(900);
  for (let n = 0; n < 6; n++) await page.mouse.wheel(0, 120);
  await page.waitForTimeout(900);
  const log = await drawings(page);
  expect(log.length).toBeGreaterThanOrEqual(2);
  for (const d of log) expect(d.stretched).toBe('');
});

test('zooming out shows the whole map round the last drawing, in the look shown, until the map is drawn again', async ({ page }) => {
  await newWorld(page);
  await generateMap(page);
  const backdrop = page.getByTestId('map-backdrop');
  await expect(backdrop).toHaveAttribute('data-look', 'atlas');
  await expect(backdrop).toHaveCSS('visibility', 'hidden');
  // The picture has the map in it (its middle is not see-through).
  const filled = await backdrop.evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3]);
  expect(filled).toBe(255);

  await overMap(page);
  for (let n = 0; n < 6; n++) await page.mouse.wheel(0, -120);
  await page.waitForTimeout(900);
  // While the wheel turns, the picture shows behind the last drawing.
  const seen: string[] = [];
  for (let n = 0; n < 6; n++) {
    await page.mouse.wheel(0, 120);
    seen.push(await backdrop.evaluate((c) => getComputedStyle(c).visibility));
  }
  expect(seen).toContain('visible');
  // Once the map is drawn again, it is hidden.
  await expect(backdrop).toHaveCSS('visibility', 'hidden');

  // After switching looks, it is drawn again in the new look.
  await page.getByRole('radio', { name: 'Painterly' }).click();
  await expect(backdrop).toHaveAttribute('data-look', 'painterly');
});

test('zooming out the diplomacy web shows the whole map round the last drawing, until it is drawn again', async ({ page }) => {
  const id = await newWorld(page);
  await generateMap(page);
  await saved(page);
  await page.goto(`/world/${id}/diplomacy`);
  const backdrop = page.getByTestId('web-backdrop');
  // Drawn once the web has opened (its middle is not see-through), and hidden.
  await expect
    .poll(() => backdrop.evaluate((c: HTMLCanvasElement) => (c.width > 1 ? c.getContext('2d')!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] : 0)))
    .toBe(255);
  await expect(backdrop).toHaveCSS('visibility', 'hidden');

  const box = (await page.getByTestId('diplomacy-web').boundingBox())!;
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 2);
  for (let n = 0; n < 6; n++) await page.mouse.wheel(0, -120);
  await page.waitForTimeout(900);
  // While the wheel turns, the picture shows behind the last drawing.
  const seen: string[] = [];
  for (let n = 0; n < 6; n++) {
    await page.mouse.wheel(0, 120);
    seen.push(await backdrop.evaluate((c) => getComputedStyle(c).visibility));
  }
  expect(seen).toContain('visible');
  // Once the web is drawn again, it is hidden.
  await expect(backdrop).toHaveCSS('visibility', 'hidden');
});
