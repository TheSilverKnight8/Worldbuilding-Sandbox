import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, generateMap, home, newWorld, openWorld, placeSettlement, saved, type Win } from './helpers';

// Building plans (format 16, Caleb): made from a landmark entry's page, laid out by the app from
// its Kind (and its footprint on a city map, when it is linked there) with a preview to lay out
// again, kept as made; one level shown at a time, in either look, with a grid switch; listed in the
// Map view and shown there; deleted with their landmark. Their levels are stored apart from the
// world's record.

type ViewHook = () => { x: number; y: number; scale: number; left: number; top: number };
const planView = (page: Page) => page.evaluate(() => (window as unknown as Record<string, ViewHook>).__wbPlanView());

/** A landmark entry with a Kind; returns its ID. */
async function addLandmark(page: Page, name: string, kind: string) {
  return page.evaluate(
    ({ name, kind }) => {
      const wb = (window as unknown as Win).__wb;
      const r = wb.addEntry('landmark', name);
      if (!r.ok) throw new Error(r.reason);
      wb.updateEntry(r.value, { fields: { kind } });
      return r.value;
    },
    { name, kind },
  );
}

test('worlds from before format 16 get no building plans; stored plans are read back (with their water, format 17), and ones that make no sense are left out', async ({ page }) => {
  await home(page);
  const out = await page.evaluate(async () => {
    const F = await import('/src/lib/world/format.ts');
    const records = { l1: { id: 'l1', kind: 'landmark', name: 'Old tower', fields: {} }, s1: { id: 's1', kind: 'settlement', name: 'Harrowgate', fields: {} } };
    const old = F.readWorld({ id: 'w1', name: 'Old world', records, map: null, regionalMaps: [], cityMaps: [] }, 15);
    const level = (id: string, below: boolean, to: string) => ({
      id,
      name: id,
      below,
      walls: [{ id: 'w', points: [[0, 0], [10, 0], [10, 10]], closed: false, thickness: 1 }, { id: 'bad', points: [[0, 0]], closed: false, thickness: 1 }],
      doors: [{ id: 'd', x: 5, y: 0, angle: 0, width: 1, kind: 'secret' }, { id: 'e', x: 5, y: 0, angle: 0, width: 1, kind: 'trapdoor' }],
      windows: [{ id: 'w', x: 10, y: 5, angle: 90, width: 1, kind: 'slit' }],
      stairs: [{ id: 's', x: 2, y: 2, angle: 270, width: 2, length: 2, kind: 'spiral', to }, { id: 't', x: 2, y: 2, angle: 270, width: 2, length: 2, kind: 'spiral', to: 'nowhere' }],
      rooms: [{ id: 'r', name: 'Hall', points: [[0, 0], [10, 0], [10, 10], [0, 10]], floor: 'wood', open: true, fallen: [] }],
      furniture: [],
      rubble: [],
      // Water (format 17) only on the upper level: the lower one has none, as in a format 16 plan.
      ...(below ? {} : { water: [{ id: 'river', points: [[0, 12], [20, 12], [20, 20], [0, 20]] }, { id: 'bad', points: [[0, 0], [1, 1]] }] }),
      texts: [],
      decorations: [],
    });
    const plan = { id: 'p1', landmark: 'l1', createdAt: '2026-12-11T00:00:00.000Z', seed: 7, kind: 'keep', ruined: false, width: 20, height: 20, levels: [level('a', true, 'b'), level('b', false, 'a')] };
    const kept = F.readWorld(
      {
        id: 'w2',
        name: 'New world',
        records,
        map: null,
        regionalMaps: [],
        cityMaps: [],
        // A second plan for the same landmark, one for an entry that is not a landmark, and one with no size: left out.
        buildingPlans: [plan, { ...plan, id: 'p2' }, { ...plan, id: 'p3', landmark: 's1' }, { ...plan, id: 'p4', landmark: 'l1', width: 0 }],
      },
      F.FORMAT_VERSION,
    );
    return {
      current: F.FORMAT_VERSION,
      old: old.ok ? old.data.buildingPlans : old.reason,
      kept: kept.ok
        ? kept.data.buildingPlans.map((p) => ({
            id: p.id,
            kind: p.kind,
            levels: p.levels.map((l) => ({ id: l.id, below: l.below, walls: l.walls.length, doors: l.doors.map((d) => d.kind), stairs: l.stairs.map((s) => s.to), rooms: l.rooms.map((r) => `${r.name} ${'floor' in r} ${r.open}`), water: l.water.map((w) => w.id) })),
          }))
        : kept.reason,
    };
  });
  expect(out.current).toBeGreaterThanOrEqual(17);
  expect(out.old).toEqual([]);
  expect(out.kept).toEqual([
    {
      id: 'p1',
      // A kind the app does not know is laid out as a plain building.
      kind: 'hall',
      levels: [
        // A door of a kind the app does not know is read as a plain door; a stair to no other level is left out.
        // Water with fewer than three points is left out.
        { id: 'a', below: true, walls: 1, doors: ['secret', 'door'], stairs: ['b'], rooms: ['Hall false true'], water: [] },
        { id: 'b', below: false, walls: 1, doors: ['secret', 'door'], stairs: ['a'], rooms: ['Hall false true'], water: ['river'] },
      ],
    },
  ]);
});

test('every kind is laid out level by level, with stairs between the levels at the same spot', async ({ page }) => {
  await home(page);
  const out = await page.evaluate(async () => {
    const G = await import('/src/lib/plan/generate.ts');
    const R = await import('/src/lib/plan/render.ts');
    const kinds = ['castle', 'fortress', 'temple', 'shrine', 'tower', 'lighthouse', 'tomb', 'hall', 'mine', 'bridge', 'port', 'battlefield', 'monument'] as const;
    return kinds.map((kind) => {
      const sizes: Record<string, [number, number]> = { castle: [40, 34], fortress: [36, 36], temple: [30, 16.5], shrine: [8, 6.4], tower: [9, 9], lighthouse: [10, 10], tomb: [8, 6.4] };
      const [width, depth] = sizes[kind] ?? [24, 16];
      const { floors, below } = G.KIND_LEVELS[kind];
      const p = G.generatePlan({ kind, ruined: false, width, depth, floors, below, seed: 42 });
      const again = G.generatePlan({ kind, ruined: false, width, depth, floors, below, seed: 42 });
      const index = new Map(p.levels.map((l, i) => [l.id, i]));
      // Each stair leads to the level next to it, which has its own at the same spot leading back.
      const stairsMatch = p.levels.every((l, i) =>
        l.stairs.every((s) => {
          const j = index.get(s.to);
          if (j === undefined || Math.abs(j - i) !== 1) return false;
          return p.levels[j].stairs.some((o) => o.to === l.id && Math.abs(o.x - s.x) < 1e-6 && Math.abs(o.y - s.y) < 1e-6);
        }),
      );
      const linked = p.levels.every((l, i) => i === 0 || p.levels[i - 1].stairs.some((s) => s.to === l.id));
      const inSheet = p.levels.every((l) => l.walls.every((w) => w.points.every(([x, y]) => x >= 0 && y >= 0 && x <= p.width && y <= p.height)));
      return {
        kind,
        levels: p.levels.length === floors + below,
        names: p.levels.map((l) => l.name),
        // What the floors are made of is worked out from the level, not stored (Caleb).
        floors: p.levels.map((l) => R.levelFloor({ ...p, id: 'p', landmark: 'l', createdAt: '' }, l)),
        stored: p.levels.some((l) => l.rooms.some((r) => 'floor' in r)),
        below: p.levels.filter((l) => l.below).length,
        // Walls on every level but a mine's, whose tunnels are cut from the rock.
        rooms: p.levels.every((l) => l.rooms.length > 0 && (l.walls.length > 0 || (kind === 'mine' && l.below))),
        // A way in on the ground; a monument's base is stepped all round.
        ground: p.levels[below].doors.length > 0 || kind === 'monument',
        stairsMatch,
        linked,
        inSheet,
        same: JSON.stringify(p.levels.map((l) => [l.walls.map((w) => w.points), l.rooms.map((r) => r.name)])) === JSON.stringify(again.levels.map((l) => [l.walls.map((w) => w.points), l.rooms.map((r) => r.name)])),
      };
    });
  });
  for (const k of out) {
    expect(k, k.kind).toMatchObject({ levels: true, rooms: true, ground: true, stairsMatch: true, linked: true, inSheet: true, same: true, stored: false });
  }
  expect(out.find((k) => k.kind === 'lighthouse')!.names.at(-1)).toBe('Lantern');
  expect(out.find((k) => k.kind === 'temple')!.names).toEqual(['Crypt', 'Ground floor']);
  expect(out.find((k) => k.kind === 'castle')!.names).toEqual(['Cellar', 'Ground floor', 'Second floor', 'Third floor']);
  expect(out.find((k) => k.kind === 'castle')!.floors).toEqual(['earth', 'stone', 'wood', 'wood']);
  // The kinds that are not one building have their own levels (part 2).
  expect(out.find((k) => k.kind === 'mine')!.names).toEqual(['Second level', 'First level', 'Pithead']);
  expect(out.find((k) => k.kind === 'battlefield')!.names).toEqual(['The field']);
  expect(out.find((k) => k.kind === 'monument')!.names).toEqual(['Base']);
  expect(out.find((k) => k.kind === 'bridge')!.names).toEqual(['Deck', 'Tower tops']);
  expect(out.find((k) => k.kind === 'port')!.names).toEqual(['Quayside']);
});

test('rooms are furnished by what they are; a mine, a monument, a battlefield, a bridge and a port have layouts of their own; a ruin is made ruined', async ({ page }) => {
  await home(page);
  const out = await page.evaluate(async () => {
    const G = await import('/src/lib/plan/generate.ts');
    const plan = (kind: string, width: number, depth: number, floors: number, below: number, ruined = false, seed = 42) => G.generatePlan({ kind: kind as never, ruined, width, depth, floors, below, seed });
    const inRoom = (pts: [number, number][], x: number, y: number) => {
      let c = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if (pts[i][1] > y !== pts[j][1] > y && x < ((pts[j][0] - pts[i][0]) * (y - pts[i][1])) / (pts[j][1] - pts[i][1]) + pts[i][0]) c = !c;
      return c;
    };
    /** The kinds of furniture in the rooms with that name, on any level. */
    const inRooms = (p: ReturnType<typeof plan>, name: string) =>
      p.levels.flatMap((l) => l.rooms.filter((r) => r.name === name).flatMap((r) => l.furniture.filter((f) => inRoom(r.points as [number, number][], f.x, f.y)).map((f) => f.kind)));
    const castle = plan('castle', 40, 34, 3, 1);
    const temple = plan('temple', 30, 16.5, 1, 1);
    const hall = plan('hall', 24, 16, 2, 1);
    const mine = plan('mine', 60, 60, 2, 2);
    const smallMine = plan('mine', 14, 12, 1, 1);
    const monument = plan('monument', 20, 20, 3, 1);
    const field = plan('battlefield', 200, 150, 1, 0);
    const bridge = plan('bridge', 40, 8, 3, 0);
    const across = plan('bridge', 8, 40, 2, 0);
    const smallBridge = plan('bridge', 12, 5, 2, 0);
    const harbour = plan('port', 80, 60, 2, 1);
    /** How far a level's walls reach east to west and north to south. */
    const reach = (l: ReturnType<typeof plan>['levels'][number]) => {
      const xs = l.walls.flatMap((w) => w.points.map((p) => p[0]));
      const ys = l.walls.flatMap((w) => w.points.map((p) => p[1]));
      return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
    };
    /** The side of the sheet a level's water is on: where the middle of its points lies. */
    const waterSide = (p: ReturnType<typeof plan>) => {
      const pts = p.levels.find((l) => !l.below)!.water[0].points;
      const mx = pts.reduce((a, q) => a + q[0], 0) / pts.length - p.width / 2;
      const my = pts.reduce((a, q) => a + q[1], 0) / pts.length - p.height / 2;
      return Math.abs(mx) > Math.abs(my) ? (mx > 0 ? 'east' : 'west') : my > 0 ? 'south' : 'north';
    };
    const whole = plan('castle', 40, 34, 3, 1, false, 7);
    const ruined = plan('castle', 40, 34, 3, 1, true, 7);
    const wallLength = (p: ReturnType<typeof plan>) => p.levels.reduce((a, l) => a + l.walls.reduce((b, w) => b + w.points.slice(1).reduce((c, q, i) => c + Math.hypot(q[0] - w.points[i][0], q[1] - w.points[i][1]), 0), 0), 0);
    const count = (p: ReturnType<typeof plan>, kind: string) => p.levels.reduce((a, l) => a + l.furniture.filter((f) => f.kind === kind).length, 0);
    return {
      // The same seed, the same furniture.
      same: JSON.stringify(castle.levels.map((l) => l.furniture.map((f) => [f.kind, f.x, f.y]))) === JSON.stringify(plan('castle', 40, 34, 3, 1).levels.map((l) => l.furniture.map((f) => [f.kind, f.x, f.y]))),
      greatHall: inRooms(castle, 'Great hall'),
      kitchen: inRooms(castle, 'Kitchen').concat(inRooms(hall, 'Kitchen')),
      sanctuary: inRooms(temple, 'Sanctuary'),
      nave: inRooms(temple, 'Nave'),
      // Nothing on the stairs.
      clearOfStairs: [castle, temple, hall].every((p) => p.levels.every((l) => l.furniture.every((f) => l.stairs.every((s) => Math.hypot(f.x - s.x, f.y - s.y) > Math.min(s.width, s.length) / 2)))),
      mine: {
        tunnels: mine.levels.filter((l) => l.below).every((l) => l.rooms.length >= 3 && l.walls.length === 0),
        rooms: mine.levels.flatMap((l) => l.rooms.map((r) => r.name)).filter(Boolean),
        ladder: mine.levels.slice(0, -1).every((l) => l.stairs.length > 0),
        headframe: count(mine, 'headframe'),
        carts: count(mine, 'cart'),
        smallTunnels: smallMine.levels[0].rooms.length,
        smallSheet: [smallMine.width, smallMine.height],
      },
      monument: {
        rooms: monument.levels.map((l) => l.rooms.map((r) => r.name)),
        statue: monument.levels.at(-1)!.furniture.some((f) => f.kind === 'statue'),
      },
      field: {
        camps: field.levels[0].rooms.map((r) => `${r.name} ${r.open}`),
        tents: count(field, 'tent'),
        pavilions: count(field, 'pavilion'),
        stakes: count(field, 'stakes'),
      },
      bridge: {
        rooms: bridge.levels.map((l) => [...new Set(l.rooms.map((r) => r.name).filter(Boolean))].sort()),
        // Water on every level, under the deck and round the towers.
        water: bridge.levels.map((l) => l.water.length),
        gates: bridge.levels[0].doors.filter((d) => d.kind === 'portcullis').length,
        // Along the footprint's longer side.
        runs: [reach(bridge.levels[0]), reach(across.levels[0])].map(([w, h]) => (w > h ? 'east-west' : 'north-south')),
        smallTowers: smallBridge.levels[0].rooms.filter((r) => r.name === 'Gate passage').length,
      },
      port: {
        rooms: [...new Set(harbour.levels.flatMap((l) => l.rooms.map((r) => r.name)))].sort(),
        water: harbour.levels.map((l) => l.water.length),
        warehouseGoods: inRooms(harbour, 'Warehouse').length,
        bollards: count(harbour, 'bollard'),
        cranes: count(harbour, 'crane'),
        // The water's side is picked at random: across seeds it falls on more than one side.
        sides: [...new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => waterSide(plan('port', 80, 60, 1, 0, false, seed))))].length,
      },
      ruin: {
        flagged: ruined.ruined,
        rubble: ruined.levels.reduce((a, l) => a + l.rubble.length, 0),
        wholeRubble: whole.levels.reduce((a, l) => a + l.rubble.length, 0),
        fallen: ruined.levels.reduce((a, l) => a + l.rooms.reduce((b, r) => b + r.fallen.length, 0), 0),
        standing: wallLength(ruined) / wallLength(whole),
        // The same rooms and stairs: only made ruined.
        sameRooms: JSON.stringify(ruined.levels.map((l) => l.rooms.map((r) => r.points))) === JSON.stringify(whole.levels.map((l) => l.rooms.map((r) => r.points))),
        sameStairs: JSON.stringify(ruined.levels.map((l) => l.stairs.length)) === JSON.stringify(whole.levels.map((l) => l.stairs.length)),
        // Doors rotted away to their doorways (a secret door stays one).
        doors: [...new Set(ruined.levels.flatMap((l) => l.doors.map((d) => d.kind)))].sort(),
        // Less furniture; what was made of wood mostly gone.
        furniture: [ruined.levels.reduce((a, l) => a + l.furniture.length, 0), whole.levels.reduce((a, l) => a + l.furniture.length, 0)],
        beds: [count(ruined, 'bed'), count(whole, 'bed')],
      },
    };
  });
  expect(out.same).toBe(true);
  expect(out.greatHall).toEqual(expect.arrayContaining(['hearth', 'long table', 'bench', 'high seat']));
  expect(out.kitchen).toEqual(expect.arrayContaining(['hearth', 'table']));
  expect(out.sanctuary).toContain('altar');
  expect(out.nave.filter((k) => k === 'bench').length).toBeGreaterThanOrEqual(6);
  expect(out.clearOfStairs).toBe(true);
  expect(out.mine.tunnels).toBe(true);
  expect(out.mine.rooms).toEqual(expect.arrayContaining(['Yard', 'Winding house', 'Shaft station', 'Ore chamber']));
  expect(out.mine.ladder).toBe(true);
  expect(out.mine.headframe).toBe(1);
  expect(out.mine.carts).toBeGreaterThan(0);
  // A small pithead still has tunnels round it.
  expect(out.mine.smallTunnels).toBeGreaterThan(3);
  expect(Math.min(...out.mine.smallSheet)).toBeGreaterThanOrEqual(30);
  expect(out.monument.rooms).toEqual([['Vault'], ['Terrace'], ['Terrace'], ['Platform']]);
  expect(out.monument.statue).toBe(true);
  expect(out.field.camps).toEqual(['West camp true', 'East camp true']);
  expect(out.field.tents).toBeGreaterThan(50);
  expect(out.field.pavilions).toBe(2);
  expect(out.field.stakes).toBeGreaterThan(4);
  expect(out.bridge.rooms).toEqual([['Deck', 'Gate passage', 'Guardroom'], ['Guardroom'], ['Tower top']]);
  expect(out.bridge.water).toEqual([1, 1, 1]);
  expect(out.bridge.gates).toBe(2);
  expect(out.bridge.runs).toEqual(['east-west', 'north-south']);
  // A short bridge has one tower, in its middle.
  expect(out.bridge.smallTowers).toBe(1);
  expect(out.port.rooms).toEqual(['Cellar', 'Loft', 'Pier', 'Quay', 'Warehouse']);
  // No water below ground.
  expect(out.port.water).toEqual([0, 1, 1]);
  expect(out.port.warehouseGoods).toBeGreaterThan(20);
  expect(out.port.bollards).toBeGreaterThan(6);
  expect(out.port.cranes).toBeGreaterThan(0);
  expect(out.port.sides).toBeGreaterThan(1);
  expect(out.ruin.flagged).toBe(true);
  expect(out.ruin.wholeRubble).toBe(0);
  expect(out.ruin.rubble).toBeGreaterThan(10);
  expect(out.ruin.fallen).toBeGreaterThan(0);
  expect(out.ruin.standing).toBeGreaterThan(0.4);
  expect(out.ruin.standing).toBeLessThan(0.9);
  expect(out.ruin.sameRooms).toBe(true);
  expect(out.ruin.sameStairs).toBe(true);
  expect(out.ruin.doors.every((k) => k === 'arch' || k === 'secret')).toBe(true);
  expect(out.ruin.furniture[0]).toBeLessThan(out.ruin.furniture[1] * 0.6);
  expect(out.ruin.beds[0]).toBeLessThan(out.ruin.beds[1]);
});

test('a landmark’s building plan is made from its page, kept, shown level by level, listed, stored apart and deleted with it', async ({ page }, info) => {
  const errors = collectErrors(page);
  const id = await newWorld(page, 'Plan world');
  const keep = await addLandmark(page, 'Blackstone Keep', 'Castle');
  await saved(page);
  await page.goto(`/world/${id}/entries/${keep}`);
  await page.getByRole('region', { name: 'Building plan' }).getByRole('button', { name: 'Make a building plan' }).click();

  // The maker: its facts, its levels by its kind (changeable), a preview fitted in the window.
  const maker = page.getByTestId('plan-maker');
  await expect(page.getByTestId('plan-maker-facts')).toContainText('A castle.');
  await expect(page.getByTestId('plan-maker-facts')).toContainText('30 × 30 m');
  await expect(maker.getByLabel('Floors')).toHaveValue('3');
  await expect(maker.getByLabel('Below ground')).toHaveValue('1');
  await expect(page.getByTestId('plan-canvas')).toBeVisible();
  await maker.getByLabel('Floors').selectOption('2');
  await maker.getByRole('button', { name: 'Lay out again' }).click();
  await expect(page.getByTestId('plan-maker-readout')).toContainText('3 levels');
  await maker.getByRole('button', { name: 'Keep this plan' }).click();
  await expect(page.getByTestId('plan-note')).toContainText('The building plan of Blackstone Keep');

  const world = await openWorld(page);
  expect(world.buildingPlans).toHaveLength(1);
  const plan = world.buildingPlans[0];
  expect(plan.landmark).toBe(keep);
  expect(plan.kind).toBe('castle');
  expect(plan.levels.map((l) => l.name)).toEqual(['Cellar', 'Ground floor', 'Second floor']);
  expect(plan.levels.map((l) => l.below)).toEqual([true, false, false]);
  expect(plan.levels[1].rooms.length).toBeGreaterThan(3);

  // It opens fitted, on the ground floor; another level chosen over it; the grid switched on and
  // remembered; both looks draw without errors.
  const box = (await page.getByTestId('plan-canvas').boundingBox())!;
  const opened = await planView(page);
  expect(Math.min(box.width / plan.width, box.height / plan.height) * 0.94).toBeCloseTo(opened.scale, 3);
  await expect(page.getByTestId('plan-readout')).toContainText('Ground floor');
  await page.getByLabel('Level').selectOption({ label: 'Cellar' });
  await expect(page.getByTestId('plan-readout')).toContainText('Cellar');
  const grid = page.getByRole('button', { name: 'Grid' });
  await expect(grid).toHaveAttribute('aria-pressed', 'false');
  await grid.click();
  await expect(grid).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('radio', { name: 'Painterly' }).click();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByTestId('plan-readout')).toContainText(/m E, .* m S/);
  await page.mouse.wheel(0, -800);
  await expect.poll(async () => (await planView(page)).scale).toBeGreaterThan(opened.scale * 1.5);
  await page.getByRole('button', { name: 'Fit the plan in the window' }).click();
  await expect.poll(async () => (await planView(page)).scale).toBeCloseTo(opened.scale, 3);
  await page.getByRole('radio', { name: 'Atlas' }).click();

  // The map list has it under its landmark's name.
  await page.getByTitle('The world’s maps').click();
  await expect(page.getByRole('group', { name: 'Building plans' }).getByRole('menuitem', { name: 'Blackstone Keep' })).toBeVisible();
  await page.keyboard.press('Escape');

  // Its page now opens it; the grid is still on.
  await saved(page);
  await page.goto(`/world/${id}/entries/${keep}`);
  await expect(page.getByRole('region', { name: 'Building plan' })).toContainText('3 levels');
  await page.getByRole('button', { name: 'Open the building plan' }).click();
  await expect(page.getByTestId('plan-note')).toContainText('Blackstone Keep');
  await expect(page.getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'true');

  // In storage: its levels in a blob of their own, not in the world's record.
  const inStorage = (worldId = id) =>
    page.evaluate(async (worldId) => {
      const db = (window as unknown as Win).__wb.db;
      const doc = (await db.readDoc(worldId))!.doc as { buildingPlans: Record<string, unknown>[] };
      const p = doc.buildingPlans[0];
      if (!p) return null;
      const b = await db.getBlob(worldId, p.itemsBlob as string);
      const v = b ? JSON.parse(await b.data.text()) : null;
      return { inRecord: 'levels' in p, blob: p.itemsBlob, levels: v?.levels?.length ?? 0 };
    }, worldId);
  await saved(page);
  expect(await inStorage()).toEqual({ inRecord: false, blob: `${plan.id}-plan`, levels: 3 });

  // Reopened: the same, and shown again (the map shown last).
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Win).__wb?.getState().open.kind === 'ready');
  await expect(page.getByTestId('plan-note')).toBeVisible();
  expect((await openWorld(page)).buildingPlans[0].levels).toEqual(plan.levels);

  // An exported file has its levels in the world; imported, they are stored apart again.
  await home(page);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const file = info.outputPath((await downloading).suggestedFilename());
  await (await downloading).saveAs(file);
  const exported = JSON.parse(readFileSync(file, 'utf8'));
  expect(exported.blobs.filter((b: { id: string }) => b.id.endsWith('-plan'))).toHaveLength(0);
  expect(exported.world.buildingPlans[0].levels).toEqual(plan.levels);
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete world' }).click();
  await expect(page.getByText('Plan world', { exact: true })).toHaveCount(0);
  await page.locator('input[type=file]').setInputFiles({ name: 'Plan world.world.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await page.getByRole('button', { name: 'Open' }).click();
  await page.waitForFunction(() => (window as unknown as Win).__wb?.getState().open.kind === 'ready');
  await saved(page);
  expect((await openWorld(page)).id).toBe(id);
  await expect(page.getByTestId('plan-note')).toBeVisible();
  expect(await inStorage()).toEqual({ inRecord: false, blob: `${plan.id}-plan`, levels: 3 });

  // Deleting the landmark entry: the warning says its plan goes with it, and it does, blob and all.
  await page.goto(`/world/${id}/entries/${keep}`);
  await page.getByRole('button', { name: 'Delete entry' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('and its building plan with them');
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.waitForURL(new RegExp(`/world/${id}/entries$`));
  await saved(page);
  expect((await openWorld(page)).buildingPlans).toEqual([]);
  expect(await inStorage()).toBeNull();
  const blobs = await page.evaluate(async (worldId) => (await (window as unknown as Win).__wb.db.listBlobs(worldId)).map((b) => b.id), id);
  expect(blobs.filter((b) => b.endsWith('-plan'))).toEqual([]);
  expect(errors).toEqual([]);
});

test('a plan follows its landmark’s footprint on a city map, and is opened from that landmark; a Ruin is laid out as the kind picked', async ({ page }) => {
  const errors = collectErrors(page);
  const id = await newWorld(page);
  await generateMap(page);
  const settlement = await placeSettlement(page, 'Harrowgate');
  await saved(page);
  await page.goto(`/world/${id}/entries/${settlement}`);
  await page.getByRole('button', { name: 'Make a city map' }).click();
  await page.getByRole('button', { name: 'Keep this map' }).click();
  await expect(page.getByTestId('city-note')).toBeVisible();
  const city = (await openWorld(page)).cityMaps[0];
  const temple = city.landmarks.find((l) => l.kind === 'temple')!;
  const minster = await addLandmark(page, 'The Old Minster', 'Temple');
  await page.evaluate(([c, l, e]) => (window as unknown as Win).__wb.linkLandmark(c, l, e), [city.id, temple.id, minster]);
  await saved(page);

  // Made from its page: laid out on its footprint on the city map (its width; a temple's depth by its picture).
  await page.goto(`/world/${id}/entries/${minster}`);
  await expect(page.getByRole('region', { name: 'Building plan' })).toContainText('its footprint on a city map');
  await page.getByRole('button', { name: 'Make a building plan' }).click();
  await expect(page.getByTestId('plan-maker-facts')).toContainText('Its footprint on the city map');
  await page.getByRole('button', { name: 'Keep this plan' }).click();
  await expect(page.getByTestId('plan-note')).toBeVisible();
  const plan = (await openWorld(page)).buildingPlans[0];
  const margin = (plan.width - temple.size) / 2;
  expect(margin).toBeGreaterThanOrEqual(4);
  expect(plan.height - margin * 2).toBeCloseTo(temple.size * 0.55, 1);

  // On the city map, the linked landmark opens it.
  await page.getByTitle('The world’s maps').click();
  await page.getByRole('group', { name: 'City maps' }).getByRole('menuitem', { name: 'Harrowgate' }).click();
  await expect(page.getByTestId('city-note')).toBeVisible();
  await page.getByRole('button', { name: 'Fit the map in the window' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as Record<string, () => { scale: number }>).__wbCityView().scale)).toBeLessThan(2);
  const at = await page.evaluate(
    ([x, y]) => {
      const v = (window as unknown as Record<string, ViewHook>).__wbCityView();
      return { x: v.left + v.x + x * v.scale, y: v.top + v.y + y * v.scale };
    },
    [temple.x, temple.y - temple.size * 0.3],
  );
  await page.mouse.click(at.x, at.y);
  await page.getByTestId('city-landmark').getByRole('button', { name: 'Open the building plan' }).click();
  await expect(page.getByTestId('plan-note')).toContainText('The Old Minster');

  // A Ruin: laid out as the kind picked in the maker, with that kind's levels.
  const ruin = await addLandmark(page, 'Fallen Spire', 'Ruin');
  await saved(page);
  await page.goto(`/world/${id}/entries/${ruin}`);
  await page.getByRole('button', { name: 'Make a building plan' }).click();
  const maker = page.getByTestId('plan-maker');
  await expect(page.getByTestId('plan-maker-facts')).toContainText('A ruin.');
  await maker.getByLabel('Laid out as').selectOption({ label: 'Lighthouse' });
  await expect(maker.getByLabel('Floors')).toHaveValue('5');
  await expect(maker.getByLabel('Below ground')).toHaveValue('0');
  await maker.getByRole('button', { name: 'Keep this plan' }).click();
  await expect(page.getByTestId('plan-note')).toContainText('as a ruined lighthouse');
  const ruined = (await openWorld(page)).buildingPlans.find((p) => p.landmark === ruin)!;
  expect(ruined.kind).toBe('lighthouse');
  expect(ruined.ruined).toBe(true);
  expect(ruined.levels.at(-1)!.name).toBe('Lantern');

  // Only the building plan shown is kept in memory, as a city map: the other is let go once saved,
  // and read back when shown.
  await saved(page);
  expect((await openWorld(page)).buildingPlans.find((p) => p.landmark === minster)!.levels).toEqual([]);
  await page.getByTitle('The world’s maps').click();
  await page.getByRole('group', { name: 'Building plans' }).getByRole('menuitem', { name: 'The Old Minster' }).click();
  await expect(page.getByTestId('plan-note')).toContainText('The Old Minster');
  expect((await openWorld(page)).buildingPlans.find((p) => p.landmark === minster)!.levels).toEqual(plan.levels);
  expect(errors).toEqual([]);
});
