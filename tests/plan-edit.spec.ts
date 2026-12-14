import { expect, test, type Page } from '@playwright/test';
import type { PlanLevel } from '../src/lib/world/types';
import { collectErrors, newWorld, openWorld, saved, type Win } from './helpers';

// Building plans, part 3 (Caleb): edited by hand from a Mode dropdown over the plan. Levels added on
// top or below ground (each starting with the outside walls of the level next to it), renamed and
// deleted; walls drawn and reshaped (their doors and windows follow them) and erased (theirs go
// with them); rooms filled to the walls around a click, or drawn; doors and windows put in walls;
// stairs (each flight a stair on both levels, at the same spot); furniture, water, rubble, fallen
// floors, text and decorations. Every change is one undo step.

type ViewHook = () => { x: number; y: number; scale: number; left: number; top: number };

/** Where a point of the plan (meters) is on the page. */
async function at(page: Page, x: number, y: number) {
  const v = await page.evaluate(() => (window as unknown as Record<string, ViewHook>).__wbPlanView());
  return { x: v.left + v.x + x * v.scale, y: v.top + v.y + y * v.scale };
}
async function click(page: Page, x: number, y: number) {
  const p = await at(page, x, y);
  await page.mouse.click(p.x, p.y);
}
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const a = await at(page, ...from);
  const b = await at(page, ...to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
}
const levelsOf = async (page: Page) => (await openWorld(page)).buildingPlans[0].levels;
const near = (a: number[][], b: number[][], d = 0.05) => a.length === b.length && a.every((p, i) => Math.abs(p[0] - b[i][0]) <= d && Math.abs(p[1] - b[i][1]) <= d);

const empty = { doors: [], windows: [], stairs: [], rooms: [], furniture: [], rubble: [], water: [], texts: [], decorations: [] };
/** A walled square 20 × 14 m, its walls 0.6 m thick. */
const square = (id: string) => ({ id, points: [[10, 10], [30, 10], [30, 24], [10, 24], [10, 10]] as [number, number][], closed: true, thickness: 0.6 });

/** A castle's plan, made and kept from its page, then given the levels set here; returns its ID. */
async function planWith(page: Page, levels: PlanLevel[]) {
  const id = await newWorld(page, 'Edit world');
  const keep = await page.evaluate(() => {
    const wb = (window as unknown as Win).__wb;
    const r = wb.addEntry('landmark', 'Keep');
    if (!r.ok) throw new Error(r.reason);
    wb.updateEntry(r.value, { fields: { kind: 'Castle' } });
    return r.value;
  });
  await saved(page);
  await page.goto(`/world/${id}/entries/${keep}`);
  await page.getByRole('region', { name: 'Building plan' }).getByRole('button', { name: 'Make a building plan' }).click();
  await page.getByTestId('plan-maker').getByRole('button', { name: 'Keep this plan' }).click();
  await expect(page.getByTestId('plan-note')).toBeVisible();
  await page.evaluate((levels) => {
    const wb = (window as unknown as Win).__wb;
    wb.setPlanLevels(wb.getState().open.world.buildingPlans[0].id, levels);
  }, levels);
  await expect(page.getByTestId('plan-readout')).toContainText('Ground floor');
  return id;
}

test('rooms fill to the walls round a click; walls drawn by hand split them; doors and windows go in walls and follow them; a wall erased takes its own with it', async ({ page }) => {
  const errors = collectErrors(page);
  await planWith(page, [{ id: 'g', name: 'Ground floor', below: false, walls: [square('w')], ...empty }]);
  const ground = async () => (await levelsOf(page))[0];

  // A click inside the walls: a room filling them, its outline along the walls' middles (as the app lays rooms out).
  await page.getByLabel('Mode').selectOption('rooms');
  await expect(page.getByRole('radio', { name: 'Fill' })).toHaveAttribute('aria-checked', 'true');
  await click(page, 20, 17);
  let g = await ground();
  expect(g.rooms).toHaveLength(1);
  expect(g.rooms[0].name).toBe('Room');
  expect(near(g.rooms[0].points, [[10, 10], [30, 10], [30, 24], [10, 24]])).toBe(true);
  // Outside them: nothing, and why.
  await click(page, 5, 5);
  await expect(page.getByTestId('plan-hint')).toContainText('do not close round that spot');
  expect((await ground()).rooms).toHaveLength(1);

  // A wall across, clicked point by point and finished with Enter; its ends go onto the walls.
  await page.getByLabel('Mode').selectOption('walls');
  await click(page, 20, 10);
  await click(page, 20, 24);
  await page.keyboard.press('Enter');
  g = await ground();
  expect(g.walls).toHaveLength(2);
  expect(g.walls[1]).toMatchObject({ points: [[20, 10], [20, 24]], closed: false, thickness: 0.5 });
  // The room does not change by itself; filled again, it fits its half; the other half is a new room.
  expect(g.rooms[0].points).toHaveLength(4);
  await page.getByLabel('Mode').selectOption('rooms');
  await click(page, 15, 17);
  await page.getByRole('region', { name: 'New room' }).getByLabel('Name').fill('Study');
  await click(page, 25, 17);
  g = await ground();
  expect(g.rooms.map((r) => r.name)).toEqual(['Room', 'Study']);
  expect(near(g.rooms[0].points, [[10, 10], [20, 10], [20, 24], [10, 24]])).toBe(true);
  expect(near(g.rooms[1].points, [[20, 10], [30, 10], [30, 24], [20, 24]])).toBe(true);

  // A door in the new wall, a window in the outside one: each along its wall.
  await page.getByLabel('Mode').selectOption('openings');
  await click(page, 20.1, 17);
  await page.getByRole('region', { name: 'New door or window' }).getByLabel('Kind').selectOption({ label: 'Window' });
  await click(page, 25, 10.1);
  g = await ground();
  expect(g.doors).toEqual([expect.objectContaining({ x: 20, y: 17, angle: 90, width: 1, kind: 'door' })]);
  expect(g.windows).toEqual([expect.objectContaining({ x: 25, y: 10, angle: 0, kind: 'window' })]);
  // Off the walls: nothing, and why.
  await click(page, 15, 15);
  await expect(page.getByTestId('plan-hint')).toContainText('doors and windows go into walls');
  expect((await ground()).doors).toHaveLength(1);

  // The wall reshaped: its door follows it; undone and done again.
  await page.getByLabel('Mode').selectOption('walls');
  await page.getByRole('radio', { name: 'Select' }).click();
  await click(page, 20, 14);
  await expect(page.locator('aside')).toContainText('Selected wall');
  await drag(page, [20, 24], [22, 24]);
  g = await ground();
  expect(g.walls[1].points).toEqual([[20, 10], [22, 24]]);
  // (to the nearest spot on it)
  expect(g.doors[0].x).toBeCloseTo(20.98, 1);
  expect(g.doors[0].y).toBeCloseTo(16.86, 1);
  expect(g.doors[0].angle).toBeCloseTo(81.87, 1);
  await page.keyboard.press('Control+z');
  g = await ground();
  expect(g.walls[1].points).toEqual([[20, 10], [20, 24]]);
  expect(g.doors[0]).toMatchObject({ x: 20, y: 17, angle: 90 });
  await page.keyboard.press('Control+Shift+z');
  expect((await ground()).walls[1].points).toEqual([[20, 10], [22, 24]]);

  // Erased with the brush: the wall goes whole, with its door; the rooms stay as they are.
  await page.getByRole('radio', { name: 'Erase' }).click();
  await drag(page, [19, 16], [23, 16]);
  g = await ground();
  expect(g.walls.map((w) => w.id)).toEqual(['w']);
  expect(g.doors).toEqual([]);
  expect(g.windows).toHaveLength(1);
  expect(g.rooms).toHaveLength(2);
  expect(errors).toEqual([]);
});

test('levels are added on top and below ground with the outside walls of the level next to them, renamed and deleted; stairs, furniture, water, ruin damage, text and decorations; all undone and done again', async ({ page }) => {
  const errors = collectErrors(page);
  const start: PlanLevel[] = [
    { id: 'c', name: 'Cellar', below: true, walls: [square('cw')], ...empty, rooms: [{ id: 'cr', name: 'Store', points: [[10, 10], [30, 10], [30, 24], [10, 24]], open: false, fallen: [] }] },
    {
      id: 'g',
      name: 'Ground floor',
      below: false,
      ...empty,
      walls: [square('gw'), { id: 'gp', points: [[20, 10], [20, 24]], closed: false, thickness: 0.5 }],
      doors: [{ id: 'gd', x: 20, y: 17, angle: 90, width: 1, kind: 'door' }],
      rooms: [
        { id: 'r1', name: 'Hall', points: [[10, 10], [20, 10], [20, 24], [10, 24]], open: false, fallen: [] },
        { id: 'r2', name: 'Kitchen', points: [[20, 10], [30, 10], [30, 24], [20, 24]], open: false, fallen: [] },
      ],
      furniture: [{ id: 'gf', kind: 'table', x: 15, y: 17, angle: 0, size: 2 }],
    },
  ];
  await planWith(page, start);

  // A floor on top: the outside walls of the floor below, nothing inside them.
  await page.getByLabel('Mode').selectOption('levels');
  await page.getByRole('button', { name: 'Add a floor on top' }).click();
  let levels = await levelsOf(page);
  expect(levels.map((l) => l.name)).toEqual(['Cellar', 'Ground floor', 'Second floor']);
  const top = levels[2];
  expect(top.below).toBe(false);
  expect(top.walls).toHaveLength(1);
  expect(top.walls[0]).toMatchObject({ points: square('').points, closed: true, thickness: 0.6 });
  expect([top.doors, top.rooms, top.furniture, top.stairs]).toEqual([[], [], [], []]);
  await expect(page.getByTestId('plan-readout')).toContainText('Second floor');
  // A level below ground: the cellar's outside walls; renamed; then deleted.
  await page.getByRole('button', { name: 'Add a level below ground' }).click();
  levels = await levelsOf(page);
  expect(levels.map((l) => `${l.name}${l.below ? ' (below)' : ''}`)).toEqual(['Lower cellar (below)', 'Cellar (below)', 'Ground floor', 'Second floor']);
  expect(levels[0].walls.map((w) => w.points)).toEqual([square('').points]);
  await page.getByRole('region', { name: 'Level shown' }).getByLabel('Name').fill('Crypt');
  expect((await levelsOf(page))[0].name).toBe('Crypt');
  await page.getByRole('button', { name: 'Delete this level' }).click();
  expect((await levelsOf(page)).map((l) => l.name)).toEqual(['Cellar', 'Ground floor', 'Second floor']);

  // On the ground floor: a spiral stair clicked, leading up (both ends at the same spot); a straight one dragged from its foot to its top.
  await page.getByLabel('Level', { exact: true }).selectOption({ label: 'Ground floor' });
  await page.getByLabel('Mode').selectOption('stairs');
  await page.getByRole('region', { name: 'New stair' }).getByRole('radio', { name: 'Spiral' }).click();
  await click(page, 13, 13);
  await page.getByRole('region', { name: 'New stair' }).getByRole('radio', { name: 'Straight' }).click();
  await drag(page, [23, 20], [27, 20]);
  levels = await levelsOf(page);
  const [spiral, straight] = levels[1].stairs;
  expect(spiral).toMatchObject({ kind: 'spiral', x: 13, y: 13, to: levels[2].id });
  expect(straight).toMatchObject({ kind: 'straight', x: 25, y: 20, angle: 0, length: 4, to: levels[2].id });
  expect(levels[2].stairs.map((s) => [s.kind, s.x, s.y, s.to])).toEqual([
    ['spiral', 13, 13, 'g'],
    ['straight', 25, 20, 'g'],
  ]);
  // Deleting a stair deletes its other end too.
  await expect(page.locator('aside')).toContainText('Selected stair');
  await page.locator('aside').getByRole('button', { name: 'Delete' }).click();
  levels = await levelsOf(page);
  expect([levels[1].stairs.length, levels[2].stairs.length]).toEqual([1, 1]);

  // A bed; water drawn outside, closed by clicking its first point again; a heap of rubble; a hole where the floor fell through.
  await page.getByLabel('Mode').selectOption('furniture');
  await page.getByRole('region', { name: 'New piece' }).getByLabel('Kind').selectOption('bed');
  await click(page, 16, 21);
  await page.getByLabel('Mode').selectOption('water');
  for (const [x, y] of [[2, 2], [8, 2], [8, 8], [2, 8], [2, 2]]) await click(page, x, y);
  await page.getByLabel('Mode').selectOption('ruin');
  await click(page, 27, 13);
  await page.getByRole('radio', { name: 'Fallen floor' }).click();
  await click(page, 24, 15);
  // Text and a compass rose.
  await page.getByLabel('Mode').selectOption('text');
  await click(page, 20, 30);
  await page.getByLabel('Text', { exact: true }).fill('Gate yard');
  await page.getByLabel('Mode').selectOption('decorations');
  await page.getByRole('radio', { name: 'Compass rose' }).click();
  await click(page, 40, 40);
  levels = await levelsOf(page);
  const g = levels[1];
  expect(g.furniture.map((f) => [f.kind, f.x, f.y])).toEqual([
    ['table', 15, 17],
    ['bed', 16, 21],
  ]);
  expect(g.water).toHaveLength(1);
  expect(g.water[0].points).toEqual([[2, 2], [8, 2], [8, 8], [2, 8]]);
  expect(g.rubble).toHaveLength(1);
  expect(g.rooms[1].fallen).toHaveLength(1);
  expect(g.texts.map((t) => t.text)).toEqual(['Gate yard']);
  expect(g.decorations.map((d) => d.kind)).toEqual(['compass']);
  await saved(page);
  const done = await levelsOf(page);

  // Every change undone, back to where it started; and all done again.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 20; i++) await page.keyboard.press('Control+z');
  expect(await levelsOf(page)).toEqual(start);
  for (let i = 0; i < 20; i++) await page.keyboard.press('Control+Shift+z');
  expect(await levelsOf(page)).toEqual(done);
  expect(errors).toEqual([]);
});
