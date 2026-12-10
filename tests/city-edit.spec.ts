import { expect, test, type Page } from '@playwright/test';
import type { CityMap } from '../src/lib/world/types';
import { collectErrors, generateMap, newWorld, openWorld, placeSettlement, saved, setMode } from './helpers';

// City maps edited by hand (part 3, Caleb): buildings and landmarks; streets, walls, gates and
// towers; districts; text and decorations. Streets and walls drawn or reshaped over houses make
// them give way; every change can be undone.

type View = { x: number; y: number; scale: number; left: number; top: number };
type Pt = [number, number];

/** A new world with a town of 2,500 people on its world map, and its city map made and shown. */
async function cityShown(page: Page) {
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

const cityNow = async (page: Page): Promise<CityMap> => (await openWorld(page)).cityMaps[0];

/** Meters on the city map to a point on the screen. */
async function screen(page: Page, x: number, y: number) {
  const v = await page.evaluate(() => (window as unknown as Record<string, () => View>).__wbCityView());
  return { x: v.left + v.x + x * v.scale, y: v.top + v.y + y * v.scale };
}

/** A point in view, in meters, with no building, street, wall or landmark within r meters, and away from the points given. */
async function emptySpot(page: Page, r: number, avoid: Pt[] = []): Promise<Pt> {
  const box = (await page.getByTestId('city-canvas').boundingBox())!;
  return page.evaluate(
    ({ r, avoid, w, h }) => {
      const v = (window as unknown as Record<string, () => View>).__wbCityView();
      const o = (window as unknown as { __wb: { getState: () => { open: { kind: string; world?: { cityMaps: CityMap[] } } } } }).__wb.getState().open;
      const c = o.world!.cityMaps[0];
      const seg = (x: number, y: number, a: number[], b: number[]) => {
        const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l2));
        return Math.hypot(a[0] + (b[0] - a[0]) * t - x, a[1] + (b[1] - a[1]) * t - y);
      };
      const lineDist = (pts: number[][], x: number, y: number) => {
        let m = Infinity;
        for (let i = 1; i < pts.length; i++) m = Math.min(m, seg(x, y, pts[i - 1], pts[i]));
        return m;
      };
      const free = (x: number, y: number) =>
        c.buildings.every((b) => lineDist([...b.points, b.points[0]], x, y) > r && !(Math.min(...b.points.map((q) => q[0])) < x && Math.max(...b.points.map((q) => q[0])) > x && Math.min(...b.points.map((q) => q[1])) < y && Math.max(...b.points.map((q) => q[1])) > y)) &&
        c.streets.every((s) => lineDist(s.points, x, y) - s.width / 2 > r) &&
        c.walls.every((wl) => lineDist(wl.points, x, y) > r + 3) &&
        c.landmarks.every((l) => Math.hypot(l.x - x, l.y - y) > r + l.size) &&
        avoid.every(([ax, ay]) => Math.hypot(ax - x, ay - y) > r + 20);
      // In view, clear of the panels over the map's corners.
      const x0 = (220 - v.x) / v.scale;
      const x1 = (w - 40 - v.x) / v.scale;
      const y0 = (90 - v.y) / v.scale;
      const y1 = (h - 40 - v.y) / v.scale;
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      let best: Pt | null = null;
      let bestD = Infinity;
      for (let y = y0; y <= y1; y += 2)
        for (let x = x0; x <= x1; x += 2) {
          const d = Math.hypot(x - mx, y - my);
          if (d < bestD && free(x, y)) {
            best = [x, y];
            bestD = d;
          }
        }
      if (!best) throw new Error('No empty spot in view');
      return best;
    },
    { r, avoid, w: box.width, h: box.height },
  );
}

const segDist = (x: number, y: number, a: number[], b: number[]) => {
  const l2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l2));
  return Math.hypot(a[0] + (b[0] - a[0]) * t - x, a[1] + (b[1] - a[1]) * t - y);
};
/** How far a point is from the edges of the streets given. */
const clearOf = (streets: CityMap['streets'], x: number, y: number) => Math.min(Infinity, ...streets.map((s) => Math.min(...s.points.slice(1).map((q, i) => segDist(x, y, s.points[i], q))) - s.width / 2));

const centroid = (pts: Pt[]): Pt => [pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length];
const area = (pts: Pt[]) => Math.abs(pts.reduce((s, q, i) => s + q[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * q[1], 0)) / 2;

async function drag(page: Page, from: Pt, to: Pt) {
  const a = await screen(page, ...from);
  const b = await screen(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
}
async function click(page: Page, at: Pt) {
  const s = await screen(page, ...at);
  await page.mouse.click(s.x, s.y);
}

test('houses on a city map are dropped, drawn, moved, turned and erased by hand, and undone', async ({ page }) => {
  const errors = collectErrors(page);
  await cityShown(page);
  await setMode(page, 'Buildings');
  const n0 = (await cityNow(page)).buildings.length;

  // A click drops a house: a town's usual size, its long side along the nearest street.
  const spot = await emptySpot(page, 8);
  await click(page, spot);
  let c = await cityNow(page);
  expect(c.buildings).toHaveLength(n0 + 1);
  const house = c.buildings[n0].points as Pt[];
  expect(Math.hypot(centroid(house)[0] - spot[0], centroid(house)[1] - spot[1])).toBeLessThan(0.5);
  expect(area(house)).toBeCloseTo(11 * 8.5, -1);

  // Undone and done again, with the buttons and the keys.
  await page.getByRole('button', { name: 'Undo (Ctrl+Z)' }).click();
  expect((await cityNow(page)).buildings).toHaveLength(n0);
  await page.keyboard.press('Control+Shift+Z');
  expect((await cityNow(page)).buildings).toHaveLength(n0 + 1);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+y');
  expect((await cityNow(page)).buildings).toHaveLength(n0 + 1);

  // A drag draws one of any size, lined up with the nearest street: dragged along the street's
  // own directions, so its sides are never too short whichever way the street runs.
  const spot2 = await emptySpot(page, 8, [spot]);
  const [ux, uy] = await page.evaluate(async (at) => {
    const E = await import('/src/lib/city/edit.ts');
    const o = (window as unknown as { __wb: { getState: () => { open: { world?: { cityMaps: CityMap[] } } } } }).__wb.getState().open;
    return E.streetWay(o.world!.cityMaps[0].streets, at[0], at[1]);
  }, spot2);
  const corner = (s: number): Pt => [spot2[0] + s * (9 * ux - 7 * uy), spot2[1] + s * (9 * uy + 7 * ux)];
  await drag(page, corner(-1), corner(1));
  c = await cityNow(page);
  expect(c.buildings).toHaveLength(n0 + 2);
  const drawn = c.buildings[n0 + 1].points as Pt[];
  expect(area(drawn)).toBeGreaterThan(60);
  expect(Math.hypot(centroid(drawn)[0] - spot2[0], centroid(drawn)[1] - spot2[1])).toBeLessThan(1);

  // Selected, moved by dragging, turned, deleted.
  await page.getByRole('radio', { name: 'Select', exact: true }).click();
  await click(page, spot);
  await expect(page.locator('aside')).toContainText('Selected building');
  await expect(page.locator('aside')).toContainText('11 m × 8.5 m');
  await drag(page, spot, [spot[0] + 6, spot[1]]);
  c = await cityNow(page);
  const movedTo = centroid(c.buildings[n0].points as Pt[]);
  expect(movedTo[0]).toBeCloseTo(spot[0] + 6, 0);
  expect(movedTo[1]).toBeCloseTo(spot[1], 0);
  const before = c.buildings[n0].points;
  await page.getByLabel('Turn').fill('90');
  c = await cityNow(page);
  expect(c.buildings[n0].points).not.toEqual(before);
  expect(area(c.buildings[n0].points as Pt[])).toBeCloseTo(area(before as Pt[]), 0);
  // Turning the slider again is the same undo step.
  await page.getByLabel('Turn').fill('45');
  await page.keyboard.press('Control+z');
  expect((await cityNow(page)).buildings[n0].points).toEqual(before);
  await click(page, [spot[0] + 6, spot[1]]);
  await expect(page.locator('aside')).toContainText('Selected building');
  await page.keyboard.press('Delete');
  expect((await cityNow(page)).buildings).toHaveLength(n0 + 1);

  // The erase brush takes every building it touches, in one undo step.
  await page.getByRole('radio', { name: 'Erase', exact: true }).click();
  await page.getByLabel('Brush size').fill('60');
  const count = (await cityNow(page)).buildings.length;
  await drag(page, [spot2[0] - 30, spot2[1]], [spot2[0] + 30, spot2[1]]);
  const erased = (await cityNow(page)).buildings.length;
  expect(erased).toBeLessThan(count);
  await page.keyboard.press('Control+z');
  expect((await cityNow(page)).buildings).toHaveLength(count);
  await page.keyboard.press('Control+Shift+z');
  expect((await cityNow(page)).buildings).toHaveLength(erased);

  // Kept: the buildings are stored with the world.
  await saved(page);
  await page.reload();
  await expect(page.getByTestId('city-note')).toBeVisible();
  expect((await cityNow(page)).buildings).toHaveLength(erased);
  expect(errors).toEqual([]);
});

test('landmarks are placed, moved, resized, repictured and deleted by hand; houses under them make way', async ({ page }) => {
  const errors = collectErrors(page);
  await cityShown(page);
  await setMode(page, 'Landmarks');
  const c0 = await cityNow(page);

  // Placed: a temple, 30 m wide by default, where a house stood (the house makes way).
  const house = c0.buildings.map((b) => centroid(b.points as Pt[])).find(([x, y]) => c0.landmarks.every((l) => Math.hypot(l.x - x, l.y - y) > 60))!;
  const view = await screen(page, ...house);
  const box = (await page.getByTestId('city-canvas').boundingBox())!;
  test.skip(view.x < box.x + 230 || view.x > box.x + box.width - 40 || view.y < box.y + 90 || view.y > box.y + box.height - 40, 'No house in view');
  await click(page, house);
  let c = await cityNow(page);
  expect(c.landmarks).toHaveLength(c0.landmarks.length + 1);
  const temple = c.landmarks[c.landmarks.length - 1];
  expect(temple.kind).toBe('temple');
  expect(temple.size).toBe(30);
  expect(c.buildings.length).toBeLessThan(c0.buildings.length);
  expect(c.buildings.every((b) => !(Math.abs(centroid(b.points as Pt[])[0] - temple.x) < 15 && Math.abs(centroid(b.points as Pt[])[1] - temple.y) < 8))).toBe(true);
  const docked = page.getByTestId('city-landmark-docked');
  await expect(docked).toContainText('A temple on the city map.');

  // Its picture and width changed beside the map.
  await docked.getByLabel('Picture').selectOption({ label: 'Tower' });
  await docked.getByLabel('Width').fill('12');
  await docked.getByLabel('Width').blur();
  c = await cityNow(page);
  expect(c.landmarks.find((l) => l.id === temple.id)).toMatchObject({ kind: 'tower', size: 12 });

  // Moved by dragging it (Select).
  await page.getByRole('radio', { name: 'Select', exact: true }).click();
  await drag(page, [temple.x, temple.y - 4], [temple.x + 10, temple.y - 4]);
  c = await cityNow(page);
  expect(c.landmarks.find((l) => l.id === temple.id)!.x).toBeCloseTo(temple.x + 10, 0);

  // Deleted, and brought back by undo with its own ID.
  await expect(docked).toBeVisible();
  await docked.getByRole('button', { name: 'Delete' }).click();
  expect((await cityNow(page)).landmarks.some((l) => l.id === temple.id)).toBe(false);
  await page.keyboard.press('Control+z');
  expect((await cityNow(page)).landmarks.some((l) => l.id === temple.id)).toBe(true);
  expect(errors).toEqual([]);
});

test('streets and walls are drawn and reshaped by hand: houses in their way make way; gates and towers are put in and taken out', async ({ page }) => {
  const errors = collectErrors(page);
  await cityShown(page);
  await setMode(page, 'Streets');
  const c0 = await cityNow(page);
  const view = await page.evaluate(() => (window as unknown as Record<string, () => View>).__wbCityView());
  const box = (await page.getByTestId('city-canvas').boundingBox())!;
  // A line across the middle of the view, through the houses there.
  const cx = (box.width * 0.55 - view.x) / view.scale;
  const cy = (box.height * 0.55 - view.y) / view.scale;
  const span = (box.width * 0.25) / view.scale;
  const pts: Pt[] = [
    [cx - span, cy],
    [cx, cy + 3],
    [cx + span, cy],
  ];

  // Drawn point by point, a lane, finished by clicking its last point again.
  await page.locator('aside').getByRole('radio', { name: 'Lane', exact: true }).click();
  for (const p of pts) await click(page, p);
  await click(page, pts[2]);
  let c = await cityNow(page);
  expect(c.streets).toHaveLength(c0.streets.length + 1);
  const lane = c.streets[c.streets.length - 1];
  expect(lane.kind).toBe('lane');
  expect(lane.width).toBe(3);
  expect(lane.points).toHaveLength(3);
  // Houses it ran over made way; nothing else did.
  expect(c.buildings.length).toBeLessThanOrEqual(c0.buildings.length);
  expect(c.landmarks).toEqual(c0.landmarks);

  // Selected, made a road (wider: more houses make way), a point dragged, then erased.
  await page.getByRole('radio', { name: 'Select', exact: true }).click();
  // Clicked where the lane is farthest from every other street.
  const others = c.streets.filter((s) => s.id !== lane.id);
  const onLane = Array.from({ length: 21 }, (_, k): Pt => {
    const t = k / 20;
    const [a, b] = t < 0.5 ? [lane.points[0], lane.points[1]] : [lane.points[1], lane.points[2]];
    const u = t < 0.5 ? t * 2 : t * 2 - 1;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }).sort((p, q) => clearOf(others, ...q) - clearOf(others, ...p))[0];
  await click(page, onLane);
  const aside = page.locator('aside');
  await expect(aside).toContainText('Selected street');
  await aside.getByRole('radio', { name: 'Road', exact: true }).first().click();
  await expect(aside).toContainText('8 m wide');
  c = await cityNow(page);
  expect(c.streets.find((s) => s.id === lane.id)).toMatchObject({ kind: 'road', width: 8 });
  // A point dragged 12 m. Let go near another street or wall, it would snap onto it to join them,
  // so the way taken is the one that ends farthest from the other lines.
  const lines = [...c.streets.filter((s) => s.id !== lane.id), ...c.walls].map((l) => l.points as Pt[]);
  const fromLines = ([x, y]: Pt) => Math.min(Infinity, ...lines.flatMap((pts) => pts.slice(1).map((q, i) => segDist(x, y, pts[i], q))));
  const bend = lane.points[1] as Pt;
  const to = ([[0, 12], [0, -12], [12, 0], [-12, 0]] as Pt[])
    .map(([dx, dy]): Pt => [bend[0] + dx, bend[1] + dy])
    .sort((p, q) => fromLines(q) - fromLines(p))[0];
  expect(fromLines(to) * view.scale).toBeGreaterThan(9);
  await drag(page, bend, to);
  c = await cityNow(page);
  const moved = c.streets.find((s) => s.id === lane.id)!.points[1];
  expect(moved[0]).toBeCloseTo(to[0], 0);
  expect(moved[1]).toBeCloseTo(to[1], 0);
  // Every house left is clear of the road.
  const road = c.streets.find((s) => s.id === lane.id)!;
  const near = (x: number, y: number) => Math.min(...road.points.slice(1).map((q, i) => segDist(x, y, road.points[i], q)));
  expect(c.buildings.every((b) => b.points.every(([x, y]) => near(x, y) > road.width / 2))).toBe(true);
  await page.keyboard.press('Delete');
  expect((await cityNow(page)).streets.some((s) => s.id === lane.id)).toBe(false);

  // A wall drawn round, closed by clicking its first point again: towers at its corners.
  await setMode(page, 'Walls');
  const ring: Pt[] = [
    [cx - span, cy - span * 0.4],
    [cx + span, cy - span * 0.4],
    [cx + span, cy + span * 0.4],
    [cx - span, cy + span * 0.4],
  ];
  const walls0 = (await cityNow(page)).walls.length;
  for (const p of ring) await click(page, p);
  await click(page, ring[0]);
  c = await cityNow(page);
  expect(c.walls).toHaveLength(walls0 + 1);
  const wall = c.walls[c.walls.length - 1];
  expect(wall.closed).toBe(true);
  expect(wall.points).toHaveLength(5);
  expect(wall.points[4]).toEqual(wall.points[0]);
  // A tower at each corner, or a gate near it where a street crosses there (as the app's own walls).
  for (const q of wall.points.slice(0, 4)) expect(wall.towers.some((t) => Math.hypot(t[0] - q[0], t[1] - q[1]) < 0.5) || wall.gates.some((g) => Math.hypot(g.x - q[0], g.y - q[1]) < 14)).toBe(true);
  for (const t of wall.towers) expect(Math.min(...wall.points.slice(1).map((q, i) => segDist(t[0], t[1], wall.points[i], q)))).toBeLessThan(0.5);

  // A gate put in at a click on the wall, and taken out by clicking it again.
  await page.getByRole('radio', { name: 'Gate', exact: true }).click();
  const gates = wall.gates.length;
  // A point along the wall clear of its gates and towers.
  const along = (k: number): Pt => {
    const i = Math.floor(k * 4) % 4;
    const u = k * 4 - Math.floor(k * 4);
    const [a, b] = [wall.points[i], wall.points[i + 1]];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  };
  const clear = ([x, y]: Pt) => Math.min(...wall.gates.map((g) => Math.hypot(g.x - x, g.y - y)), ...wall.towers.map((t) => Math.hypot(t[0] - x, t[1] - y)));
  const spots = Array.from({ length: 80 }, (_, k) => along(k / 80)).sort((p, q) => clear(q) - clear(p));
  const mid = spots[0];
  expect(clear(mid)).toBeGreaterThan(15);
  await click(page, mid);
  expect((await cityNow(page)).walls.find((w) => w.id === wall.id)!.gates).toHaveLength(gates + 1);
  await click(page, mid);
  expect((await cityNow(page)).walls.find((w) => w.id === wall.id)!.gates).toHaveLength(gates);
  // A tower likewise.
  await page.getByRole('radio', { name: 'Tower', exact: true }).click();
  const towers = wall.towers.length;
  const side = spots.find((p) => Math.hypot(p[0] - mid[0], p[1] - mid[1]) > 20 && clear(p) > 12)!;
  await click(page, side);
  expect((await cityNow(page)).walls.find((w) => w.id === wall.id)!.towers).toHaveLength(towers + 1);
  await click(page, side);
  expect((await cityNow(page)).walls.find((w) => w.id === wall.id)!.towers).toHaveLength(towers);
  expect(errors).toEqual([]);
});

test('districts are renamed, recolored, added and repainted block by block; text and decorations go on city maps', async ({ page }) => {
  const errors = collectErrors(page);
  await cityShown(page);
  const c0 = await cityNow(page);
  expect(c0.districts.length).toBeGreaterThan(1);
  await setMode(page, 'Districts');
  const aside = page.locator('aside');

  // Renamed and recolored: typing is one undo step.
  const first = c0.districts[0];
  await aside.getByRole('radio', { name: new RegExp(first.name) }).click();
  await aside.getByLabel('District name', { exact: true }).fill('Old Town');
  await aside.getByLabel('District color').fill('#aa3355');
  let c = await cityNow(page);
  expect(c.districts[0]).toMatchObject({ name: 'Old Town', color: '#aa3355' });

  // A new district, painted onto a block of another one, in one undo step.
  await aside.getByLabel('New district name').fill('Tanners');
  await aside.getByRole('button', { name: 'Add district' }).click();
  c = await cityNow(page);
  const tanners = c.districts.find((d) => d.name === 'Tanners')!;
  expect(tanners.areas).toHaveLength(0);
  // A block in view of a district other than the new one.
  const box = (await page.getByTestId('city-canvas').boundingBox())!;
  const view = await page.evaluate(() => (window as unknown as Record<string, () => View>).__wbCityView());
  const inView = ([x, y]: Pt) => view.x + x * view.scale > 240 && view.x + x * view.scale < box.width - 40 && view.y + y * view.scale > 90 && view.y + y * view.scale < box.height - 40;
  const block = c.districts.flatMap((d) => d.areas.map((a) => centroid(a as Pt[]))).find(inView)!;
  await page.getByLabel('Brush size').fill('0');
  await drag(page, block, [block[0] + 0.5, block[1]]);
  c = await cityNow(page);
  expect(c.districts.find((d) => d.id === tanners.id)!.areas.length).toBeGreaterThan(0);
  await page.keyboard.press('Control+z');
  expect((await cityNow(page)).districts.find((d) => d.id === tanners.id)!.areas).toHaveLength(0);

  // Text: a click adds a label of the kind chosen.
  await setMode(page, 'Text');
  const spot = await emptySpot(page, 10);
  await click(page, spot);
  c = await cityNow(page);
  expect(c.texts).toHaveLength(1);
  expect(c.texts[0]).toMatchObject({ kind: 'city', text: 'City' });

  // A compass rose placed, its size in meters.
  await setMode(page, 'Decorations');
  await expect(aside.getByLabel('New width')).toHaveValue('144');
  await click(page, [spot[0] + 40, spot[1]]);
  c = await cityNow(page);
  expect(c.decorations).toHaveLength(1);
  expect(c.decorations[0]).toMatchObject({ kind: 'compass', size: 144 });
  expect(errors).toEqual([]);
});
