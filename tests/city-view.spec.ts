import { expect, test, type Page } from '@playwright/test';
import { cityShown, collectErrors } from './helpers';

// Moving round a city map (Caleb, after size testing: "as the world map"). While the view moves,
// the last drawing is moved and scaled, with a picture of the whole map behind it, and the map is
// drawn again once the view stops. A drawing close in draws only what reaches the window.

/** Records every drawing of the city map on the screen, and whether the canvas was still moved and scaled in the frame after it. */
async function watchDrawings(page: Page) {
  await page.evaluate(() => {
    // The map's canvas: after the picture of the whole map, before the one drawn over it.
    const canvas = document.querySelector('[data-testid="city-canvas"] > canvas:nth-of-type(2)') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const log: { stretched: string | null }[] = [];
    (window as unknown as { __drawn: typeof log }).__drawn = log;
    // A drawing of the map starts by clearing the canvas.
    const clear = ctx.clearRect.bind(ctx);
    ctx.clearRect = (...a: [number, number, number, number]) => {
      const entry: { stretched: string | null } = { stretched: null };
      log.push(entry);
      requestAnimationFrame(() => (entry.stretched = canvas.style.transform));
      return clear(...a);
    };
  });
}
const drawings = (page: Page) => page.evaluate(() => (window as unknown as { __drawn: { stretched: string | null }[] }).__drawn);
const mapCanvas = (page: Page) => page.locator('[data-testid="city-canvas"] > canvas:nth-of-type(2)');

test('a city map moved or zoomed shows its last drawing moved and scaled, with the whole map behind it, until drawn again', async ({ page }) => {
  const errors = collectErrors(page);
  await cityShown(page);
  const backdrop = page.getByTestId('city-backdrop');
  // The picture of the whole map is drawn once drawing pauses, in the look shown, with the map in it.
  await expect(backdrop).toHaveAttribute('data-look', 'atlas');
  await expect(backdrop).toHaveCSS('visibility', 'hidden');
  const filled = await backdrop.evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3]);
  expect(filled).toBe(255);

  await watchDrawings(page);
  const box = (await page.getByTestId('city-canvas').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

  // Zooming out: the picture shows round the last drawing while the wheel turns; hidden once the map is drawn again.
  const seen: string[] = [];
  for (let n = 0; n < 6; n++) {
    await page.mouse.wheel(0, 120);
    seen.push(await backdrop.evaluate((c) => getComputedStyle(c).visibility));
  }
  expect(seen).toContain('visible');
  await expect(backdrop).toHaveCSS('visibility', 'hidden');
  await expect(mapCanvas(page)).toHaveCSS('transform', 'none');

  // Dragging: the drawing moves with the pointer, and the map is drawn again once it is let go.
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 60, { steps: 6 });
  expect(await mapCanvas(page).evaluate((c) => c.style.transform)).toMatch(/^translate\(/);
  await page.mouse.up();
  await expect(mapCanvas(page)).toHaveCSS('transform', 'none');

  // Each drawing is shown as drawn in the frame after it, never moved and scaled a second time.
  const log = await drawings(page);
  expect(log.length).toBeGreaterThanOrEqual(2);
  for (const d of log) expect(d.stretched).toBe('');

  // After switching looks, the picture is drawn again in the new look.
  await page.getByRole('radio', { name: 'Painterly' }).click();
  await expect(backdrop).toHaveAttribute('data-look', 'painterly');
  expect(errors).toEqual([]);
});

test('a city map drawn close in leaves out nothing that reaches the window', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as { __wb?: unknown }).__wb);
  const rows = await page.evaluate(async () => {
    const gen = await import('/src/lib/city/generate.ts' as string);
    const ren = await import('/src/lib/city/render.ts' as string);
    const text = await import('/src/lib/map/text.ts' as string);
    await text.loadMapFonts();
    const out: { name: string; off: number }[] = [];
    for (const [kind, pop] of [
      ['ruins', 2500],
      ['walled-city', 15000],
    ] as const) {
      const place = { x: 0, y: 0, cell: 0, kind, population: pop, populationGiven: true, water: [], roads: [10, 130, 250], height: 40, rise: { toward: 45, meters: 30 }, hilly: true, groundColor: '#8aa35a', roofColor: '#a04a3a', metersPerUnit: 1000, spacingMeters: 27000, plants: 'deciduous' };
      const c = { ...gen.generateCity({ place, water: [{ kind: 'river', side: 300, flow: 120, width: 40 }], size: gen.defaultSize(kind, pop), seed: 9 }), id: 'x', settlement: 'y', createdAt: '' };
      for (const look of ['atlas', 'painterly'])
        for (const [scale, fx, fy] of [
          [5, 0.31, 0.62],
          [12, 0.5, 0.5],
          [2.2, 0.7, 0.3],
        ]) {
          // The view drawn alone, and inside a window 300 pixels larger all round (which draws more of the map).
          const w = 500;
          const h = 350;
          const m = 300;
          const view = { x: w / 2 - fx * c.width * scale, y: h / 2 - fy * c.height * scale, scale };
          const opts = { look, districts: true, elevation: false };
          const alone = document.createElement('canvas');
          alone.width = w;
          alone.height = h;
          ren.drawCity(alone.getContext('2d')!, c, view, 1, opts);
          const inside = document.createElement('canvas');
          inside.width = w + 2 * m;
          inside.height = h + 2 * m;
          ren.drawCity(inside.getContext('2d')!, c, { ...view, x: view.x + m, y: view.y + m }, 1, opts);
          const a = alone.getContext('2d')!.getImageData(0, 0, w, h).data;
          const b = inside.getContext('2d')!.getImageData(m, m, w, h).data;
          // Pixels far apart. Edges smoothed differently (Chrome smooths a path's edges by how many
          // points it has) come to a few; a building or tree left out, to hundreds.
          let off = 0;
          for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 64) off++;
          out.push({ name: `${kind} ${look} at ${scale}`, off });
        }
    }
    return out;
  });
  for (const r of rows) expect(r.off, r.name).toBeLessThanOrEqual(20);
});
