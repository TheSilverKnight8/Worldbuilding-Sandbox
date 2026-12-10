import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, generateMap, home, newWorld, openWorld, placeSettlement, saved, type Win } from './helpers';

// City maps (format 15, Caleb): made from a settlement's page once it is on the world map, laid
// out by the app with a preview to lay out again, kept as made; listed in the Map view and shown
// there; deleted with their settlement. Their buildings, ground, streets, squares, walls, fields
// and trees are stored apart from the world's record.

test('worlds from before format 15 get no city maps; stored city maps are read back, and ones that make no sense are left out', async ({ page }) => {
  await home(page);
  const out = await page.evaluate(async () => {
    const F = await import('/src/lib/world/format.ts');
    const records = { s1: { id: 's1', kind: 'settlement', name: 'Harrowgate', fields: {} }, l1: { id: 'l1', kind: 'landmark', name: 'Old tower', fields: {} } };
    const old = F.readWorld({ id: 'w1', name: 'Old world', records, map: null, regionalMaps: [] }, 14);
    const city = {
      id: 'c1',
      settlement: 's1',
      createdAt: '2026-12-01T00:00:00.000Z',
      at: { x: 1, y: 2 },
      width: 600,
      height: 600,
      seed: 5,
      kind: 'walled-city',
      population: 2500,
      roof: '#123456',
      water: [{ kind: 'river', side: 90, flow: 180, width: 30 }, { kind: 'pond', side: 0 }],
      streets: [{ id: 's', kind: 'street', points: [[0, 0], [10, 10]], width: 5 }],
      squares: [[[0, 0], [10, 0], [10, 10]]],
      walls: [],
      districts: [{ id: 'd', name: 'Market', color: '#c0504d', areas: [[[0, 0], [10, 0], [10, 10]]] }],
      landmarks: [{ id: 'a', kind: 'temple', x: 1, y: 1, size: 20, entry: 'l1' }, { id: 'b', kind: 'temple', x: 1, y: 1, size: 20, entry: 's1' }],
      fields: [],
      trees: [{ x: 1, y: 1, r: 3 }],
      texts: [],
      decorations: [],
      buildings: [{ points: [[0, 0], [5, 0], [5, 5], [0, 5]] }, { points: [[0, 0], [5, 0], [5, 5]], roofless: true }, { points: [[0, 0], [5, 0], [5, 5]], gone: true, roofless: 'yes' }],
      ground: { elevation: { cols: 2, rows: 2, values: [1, 2, 3, 4] }, water: [], rivers: [], color: '#a9c070' },
    };
    const kept = F.readWorld(
      {
        id: 'w2',
        name: 'New world',
        records,
        map: null,
        regionalMaps: [],
        cityMaps: [
          city,
          // A second city map for the same settlement, one for an entry that is not a settlement, and one with no size: left out.
          { ...city, id: 'c2' },
          { ...city, id: 'c3', settlement: 'l1' },
          { ...city, id: 'c4', settlement: 's1', width: 0 },
        ],
      },
      F.FORMAT_VERSION,
    );
    return {
      current: F.FORMAT_VERSION,
      old: old.ok ? old.data.cityMaps : old.reason,
      kept: kept.ok ? kept.data.cityMaps.map((c) => ({ id: c.id, kind: c.kind, roof: c.roof, water: c.water, landmarks: c.landmarks.map((l) => l.entry ?? null), buildings: c.buildings.map((b) => `${b.roofless ? 'roofless' : ''}${b.gone ? 'gone' : ''}`), values: c.ground.elevation.values })) : kept.reason,
    };
  });
  expect(out.current).toBeGreaterThanOrEqual(15);
  expect(out.old).toEqual([]);
  expect(out.kept).toEqual([{ id: 'c1', kind: 'walled-city', roof: '#123456', water: [{ kind: 'river', side: 90, flow: 180, width: 30 }], landmarks: ['l1', null], buildings: ['', 'roofless', 'gone'], values: [1, 2, 3, 4] }]);
});

test('a settlement’s city map is made from its page, kept, listed and shown in the Map view, and stored apart', async ({ page }, info) => {
  const errors = collectErrors(page);
  const id = await newWorld(page, 'City world');
  await generateMap(page);

  // Not on the world map yet: its page says to place it first.
  const loose = await page.evaluate(() => {
    const r = (window as unknown as Win).__wb.addEntry('settlement', 'Nowhere');
    if (!r.ok) throw new Error(r.reason);
    return r.value;
  });
  await saved(page);
  await page.goto(`/world/${id}/entries/${loose}`);
  await expect(page.getByRole('region', { name: 'City map' })).toContainText('Place it on the world map first');
  await expect(page.getByRole('button', { name: 'Make a city map' })).toHaveCount(0);

  const settlement = await placeSettlement(page, 'Harrowgate');
  await saved(page);
  await page.goto(`/world/${id}/entries/${settlement}`);
  await page.getByRole('button', { name: 'Make a city map' }).click();

  // The maker: its facts, its size, the water touching its polygon (it is by the coast), a preview.
  const maker = page.getByTestId('city-maker');
  await expect(maker).toContainText('A town on the world map, of 2,500 people');
  await expect(page.getByTestId('city-size')).toHaveText('0.6 km × 0.6 km');
  const coast = maker.getByRole('checkbox', { name: /The coast to the|A lake shore to the/ }).first();
  await expect(coast).toBeChecked();
  const first = await page.evaluate(() => ((window as unknown as Record<string, () => { scale: number }>).__wbCityView?.() ? 1 : 0));
  expect(first).toBe(1);
  // Laid out again, and with the water left out (all of it: a river may touch the polygon as well as the coast).
  await maker.getByRole('button', { name: 'Lay out again' }).click();
  for (const water of await maker.getByRole('checkbox').all()) await water.uncheck();
  await maker.getByRole('button', { name: 'Keep this map' }).click();
  await expect(page.getByTestId('city-note')).toContainText('The city map of Harrowgate');

  const world = await openWorld(page);
  expect(world.cityMaps).toHaveLength(1);
  const city = world.cityMaps[0];
  expect(city.settlement).toBe(settlement);
  expect(city.kind).toBe('town');
  expect(city.population).toBe(2500);
  expect(city.roof).toBe('#3c6aa8');
  expect(city.width).toBe(600);
  expect(city.water).toEqual([]);
  expect(city.ground.water).toEqual([]);
  expect(city.buildings.length).toBeGreaterThan(100);
  expect(city.streets.some((s) => s.kind === 'street')).toBe(true);
  expect(city.districts.length).toBeGreaterThan(0);

  // It opens close in (Caleb: like SimCity's default view, from above), on the town's middle; Fit shows the whole map.
  type CityViewHook = () => { x: number; y: number; scale: number };
  const box = (await page.getByTestId('city-canvas').boundingBox())!;
  const opened = await page.evaluate(() => (window as unknown as Record<string, CityViewHook>).__wbCityView());
  expect(opened.scale).toBeCloseTo(5, 5);
  expect((box.width / 2 - opened.x) / opened.scale).toBeCloseTo(city.width / 2, 0);
  expect((box.height / 2 - opened.y) / opened.scale).toBeCloseTo(city.height / 2, 0);
  await page.getByRole('button', { name: 'Fit the map in the window' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as Record<string, CityViewHook>).__wbCityView().scale)).toBeLessThan(2);

  // Both looks, with every switch, draw without errors.
  await page.getByRole('radio', { name: 'Painterly' }).click();
  await page.getByRole('button', { name: 'Elevation' }).click();
  await page.getByRole('button', { name: 'Districts' }).click();
  await page.mouse.move(800, 500);
  await page.mouse.wheel(0, -600);
  await expect(page.getByTestId('city-readout')).toContainText(/m E, .* m S/);
  await page.getByRole('radio', { name: 'Atlas' }).click();

  // The map list has it under its settlement's name, and switches back and forth.
  await page.getByTitle('The world’s maps').click();
  await page.getByRole('group', { name: 'City maps' }).getByRole('menuitem', { name: 'Harrowgate' }).isVisible();
  await page.getByRole('menuitem', { name: 'World map' }).click();
  await expect(page.getByTestId('city-note')).toHaveCount(0);
  await page.getByTitle('The world’s maps').click();
  await page.getByRole('group', { name: 'City maps' }).getByRole('menuitem', { name: 'Harrowgate' }).click();
  await expect(page.getByTestId('city-note')).toBeVisible();

  // Its page now opens it.
  await page.goto(`/world/${id}/entries/${settlement}`);
  await page.getByRole('button', { name: 'Open the city map' }).click();
  await expect(page.getByTestId('city-note')).toContainText('Harrowgate');

  // In storage: its buildings, ground, streets, squares, walls, fields and trees in a blob of their
  // own, not in the world's record; its landmarks (which link to entries) in the record.
  const BULK = ['buildings', 'ground', 'streets', 'squares', 'walls', 'fields', 'trees'];
  const inStorage = () =>
    page.evaluate(
      async ({ worldId, bulk }) => {
        const db = (window as unknown as Win).__wb.db;
        const doc = (await db.readDoc(worldId))!.doc as { cityMaps: Record<string, unknown>[] };
        const c = doc.cityMaps[0];
        const b = await db.getBlob(worldId, c.itemsBlob as string);
        const v = b ? JSON.parse(await b.data.text()) : null;
        return { inRecord: bulk.filter((f) => f in c), landmarks: Array.isArray(c.landmarks), blob: c.itemsBlob, inBlob: bulk.filter((f) => v && f in v), buildings: v?.buildings?.length ?? 0, streets: v?.streets?.length ?? 0 };
      },
      { worldId: id, bulk: BULK },
    );
  const storedApart = { inRecord: [], landmarks: true, blob: `${city.id}-city`, inBlob: BULK, buildings: city.buildings.length, streets: city.streets.length };
  await saved(page);
  expect(await inStorage()).toEqual(storedApart);

  // Reopened: the same, and shown again (the map shown last).
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Win).__wb?.getState().open.kind === 'ready');
  await expect(page.getByTestId('city-note')).toBeVisible();
  const again = (await openWorld(page)).cityMaps[0];
  expect(again.buildings).toEqual(city.buildings);
  expect(again.ground).toEqual(city.ground);
  expect(again.streets).toEqual(city.streets);
  expect(again.fields).toEqual(city.fields);
  expect(again.trees).toEqual(city.trees);
  await expect(page.getByRole('status')).toHaveCount(0);

  // Stored as city maps were at first (only the buildings and ground in the blob, the rest in the
  // record): read whole, and stored apart at the next save.
  await page.evaluate(
    async ({ worldId, rest }) => {
      const db = (window as unknown as Win).__wb.db;
      const stored = (await db.readDoc(worldId))!;
      const c = (stored.doc as { cityMaps: Record<string, unknown>[] }).cityMaps[0];
      const b = (await db.getBlob(worldId, c.itemsBlob as string))!;
      const v = JSON.parse(await b.data.text());
      for (const f of rest) {
        c[f] = v[f];
        delete v[f];
      }
      await db.putBlob({ ...b, data: new Blob([JSON.stringify(v)], { type: 'application/json' }) });
      await db.writeWorld((await db.listWorlds()).find((m) => m.id === worldId)!, stored);
    },
    { worldId: id, rest: BULK.slice(2) },
  );
  expect((await inStorage()).inBlob).toEqual(['buildings', 'ground']);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Win).__wb?.getState().open.kind === 'ready');
  const read = (await openWorld(page)).cityMaps[0];
  expect(read.streets).toEqual(city.streets);
  expect(read.trees).toEqual(city.trees);
  expect(read.buildings).toEqual(city.buildings);
  await saved(page);
  expect(await inStorage()).toEqual(storedApart);
  await expect(page.getByRole('status')).toHaveCount(0);

  // An exported file has them in the world; imported, they are stored apart again.
  await home(page);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const file = info.outputPath((await downloading).suggestedFilename());
  await (await downloading).saveAs(file);
  const exported = JSON.parse(readFileSync(file, 'utf8'));
  expect(exported.blobs.filter((b: { id: string }) => b.id.endsWith('-city'))).toHaveLength(0);
  expect(exported.world.cityMaps[0].buildings).toHaveLength(city.buildings.length);
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete world' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'City world.world.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await page.getByRole('button', { name: 'Open' }).click();
  await page.waitForFunction(() => (window as unknown as Win).__wb?.getState().open.kind === 'ready');
  await saved(page);
  expect(await inStorage()).toEqual(storedApart);

  // Only the city map shown is kept in memory (Caleb, after size testing): with the world map shown
  // instead, it is let go of once saved, keeping only what is in the record; shown, it is read again whole.
  await expect(page.getByTestId('city-note')).toBeVisible();
  await page.getByTitle('The world’s maps').click();
  await page.getByRole('menuitem', { name: 'World map' }).click();
  await expect(page.getByTestId('city-note')).toHaveCount(0);
  await saved(page);
  const hidden = (await openWorld(page)).cityMaps[0];
  expect({ buildings: hidden.buildings.length, streets: hidden.streets.length, landmarks: hidden.landmarks }).toEqual({ buildings: 0, streets: 0, landmarks: city.landmarks });
  await page.getByTitle('The world’s maps').click();
  await page.getByRole('group', { name: 'City maps' }).getByRole('menuitem', { name: 'Harrowgate' }).click();
  await expect(page.getByTestId('city-note')).toBeVisible();
  const shown = (await openWorld(page)).cityMaps[0];
  expect(shown.buildings).toEqual(city.buildings);
  expect(shown.streets).toEqual(city.streets);
  expect(shown.trees).toEqual(city.trees);
  expect(shown.ground).toEqual(city.ground);
  expect(errors).toEqual([]);
});

test('deleting a settlement deletes its city map, and says so first', async ({ page }) => {
  const id = await newWorld(page);
  await generateMap(page);
  const settlement = await placeSettlement(page, 'Harrowgate', 'village');
  await saved(page);
  await page.goto(`/world/${id}/entries/${settlement}`);
  await page.getByRole('button', { name: 'Make a city map' }).click();
  await expect(page.getByTestId('city-maker')).toContainText('A village on the world map, of 250 people');
  await page.getByRole('button', { name: 'Keep this map' }).click();
  await expect(page.getByTestId('city-note')).toBeVisible();
  await saved(page);
  const cityId = (await openWorld(page)).cityMaps[0].id;

  await page.goto(`/world/${id}/entries/${settlement}`);
  await page.getByRole('button', { name: 'Delete entry' }).click();
  await expect(page.getByRole('dialog')).toContainText('and its city map with them');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await page.waitForURL(new RegExp(`/world/${id}/entries$`));
  await saved(page);
  const after = await page.evaluate(
    async ({ id, cityId }) => {
      const wb = (window as unknown as Win).__wb;
      const s = wb.getState();
      return { cities: s.open.kind === 'ready' ? s.open.world.cityMaps.length : -1, shown: s.cityKey, blob: !!(await wb.db.getBlob(id, `${cityId}-city`)) };
    },
    { id, cityId },
  );
  expect(after).toEqual({ cities: 0, shown: null, blob: false });
});

test('the app places landmarks by the settlement’s kind, clear of the plans, and lays ruins out ruined', async ({ page }) => {
  await home(page);
  const out = await page.evaluate(async () => {
    const gen = await import('/src/lib/city/generate.ts');
    const ren = await import('/src/lib/city/render.ts');
    const geo = await import('/src/lib/city/geometry.ts');
    const cases = [
      { kind: 'town', pop: 2500, water: [] },
      { kind: 'city', pop: 12000, water: [] },
      { kind: 'walled-city', pop: 15000, water: [] },
      { kind: 'village', pop: 250, water: [] },
      { kind: 'castle', pop: 600, water: [] },
      { kind: 'farm', pop: 15, water: [] },
      { kind: 'port', pop: 5000, water: [{ kind: 'sea', side: 180 }] },
      { kind: 'ruins', pop: 2500, water: [] },
    ] as const;
    const result: Record<string, unknown> = {};
    for (const c of cases) {
      const place = { x: 0, y: 0, cell: 0, kind: c.kind, population: c.pop, populationGiven: true, water: [], roads: [0, 200], height: 40, rise: { toward: 30, meters: 150 }, hilly: true, groundColor: '#a9c070', roofColor: '#a8553c', metersPerUnit: 4000, spacingMeters: 27000, plants: 'deciduous' };
      const layout = gen.generateCity({ place: place as never, water: c.water as never, size: gen.defaultSize(c.kind, c.pop), seed: 7 });
      const kinds = layout.landmarks.map((l) => l.kind).sort();
      // No plan building stands where a landmark is.
      const covered = layout.landmarks.filter((l) => layout.buildings.some((b) => geo.inside(b.points, l.x, l.y))).length;
      const all = Math.max(1, layout.buildings.length);
      const gone = layout.buildings.filter((b) => b.gone).length;
      const roofless = layout.buildings.filter((b) => b.roofless).length;
      result[c.kind] = { kinds, covered, gone: gone / all, roofless: roofless / Math.max(1, all - gone), furrows: layout.fields.filter((f) => f.furrows !== undefined).length, walls: layout.walls.length, open: layout.walls.every((w) => !w.closed) };
      if (c.kind === 'ruins') {
        // Drawn in both looks without errors.
        const canvas = document.createElement('canvas');
        canvas.width = 400;
        canvas.height = 400;
        const city = { ...layout, id: 'x', settlement: 'y', createdAt: '' };
        for (const look of ['atlas', 'painterly'] as const) ren.drawCity(canvas.getContext('2d')!, city, { x: -400, y: -400, scale: 4 }, 1, { look, districts: true, elevation: true });
      }
    }
    return result;
  });
  type Case = { kinds: string[]; covered: number; gone: number; roofless: number; furrows: number; walls: number; open: boolean };
  const r = out as Record<string, Case>;
  for (const c of Object.values(r)) expect(c.covered).toBe(0);
  // Towns: a monument in the square, a temple by the market.
  expect(r.town.kinds).toEqual(['monument', 'temple']);
  // Cities: a castle on high ground, more temples, a tower or two.
  for (const k of ['city', 'walled-city']) {
    expect(r[k].kinds.filter((x) => x === 'castle')).toHaveLength(1);
    expect(r[k].kinds.filter((x) => x === 'temple').length).toBeGreaterThanOrEqual(2);
    expect(r[k].kinds).toContain('monument');
    expect(r[k].kinds.filter((x) => x === 'tower').length).toBeGreaterThanOrEqual(1);
  }
  expect(r.village.kinds).toEqual(['shrine']);
  expect(r.castle.kinds).toEqual(['castle']);
  expect(r.farm.kinds).toEqual([]);
  expect(r.port.kinds).toContain('lighthouse');
  // Ruins: laid out as a town, some buildings gone (their foundations kept), most of the rest
  // roofless, the town wall broken into stretches (Caleb), the fields left to meadow.
  expect(r.ruins.kinds).toEqual(['monument', 'temple']);
  expect(r.ruins.gone).toBeGreaterThan(0.2);
  expect(r.ruins.gone).toBeLessThan(0.4);
  expect(r.ruins.roofless).toBeGreaterThan(0.6);
  expect(r.ruins.roofless).toBeLessThan(0.98);
  expect(r.ruins.walls).toBeGreaterThan(5);
  expect(r.ruins.open).toBe(true);
  expect(r.ruins.furrows).toBe(0);
  expect(r.town.roofless).toBe(0);
  expect(r.town.gone).toBe(0);
  expect(r.town.walls).toBe(0);
  expect(r.town.furrows).toBeGreaterThan(0);
});

test('district names are kept apart, each on its own district, and a district with no blocks has none', async ({ page }) => {
  await home(page);
  const out = await page.evaluate(async () => {
    const gen = await import('/src/lib/city/generate.ts');
    const ren = await import('/src/lib/city/render.ts');
    const geo = await import('/src/lib/city/geometry.ts');
    const text = await import('/src/lib/map/text.ts');
    await text.loadMapFonts();
    const ctx = text.measureContext();
    const towns: { pop: number; seed: number; sea: boolean }[] = [];
    // Large cities, where long names met before (Caleb, after part 3).
    for (let seed = 1; seed <= 8; seed++) towns.push({ pop: 25000, seed, sea: seed % 2 === 1 });
    towns.push({ pop: 40000, seed: 3, sea: false }, { pop: 40000, seed: 5, sea: false });
    const result = { towns: 0, names: 0, overlaps: [] as string[], away: [] as string[], empty: null as unknown };
    for (const t of towns) {
      const place = { x: 0, y: 0, cell: 0, kind: 'city', population: t.pop, populationGiven: true, water: [], roads: [10, 130, 250], height: 40, rise: { toward: 45, meters: 15 }, hilly: false, groundColor: null, roofColor: '#a04a3a', metersPerUnit: 1000, spacingMeters: 27000, plants: null };
      const layout = gen.generateCity({ place: place as never, water: (t.sea ? [{ kind: 'sea', side: 20 }] : []) as never, size: gen.defaultSize('city', t.pop), seed: t.seed });
      const city = { ...layout, id: 'x', settlement: 'y', createdAt: '' };
      const names = ren.districtNames(city);
      // Measured at the largest they are drawn: the whole map in view.
      const spacing = Math.max(city.width, city.height) / 70;
      const boxes = names.map((n) => {
        const o = text.textOutline(ctx, n!, spacing);
        return { name: n!.text, x0: Math.min(...o.map((q) => q[0])), x1: Math.max(...o.map((q) => q[0])), y0: Math.min(...o.map((q) => q[1])), y1: Math.max(...o.map((q) => q[1])) };
      });
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const [a, b] = [boxes[i], boxes[j]];
          if (a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1) result.overlaps.push(`${t.pop}/${t.seed}: ${a.name} / ${b.name}`);
        }
      city.districts.forEach((d, i) => {
        if (!d.areas.some((a) => geo.inside(a, names[i]!.x, names[i]!.y))) result.away.push(`${t.pop}/${t.seed}: ${d.name}`);
      });
      result.towns++;
      result.names += names.length;
      if (t.seed === 1) {
        // A district added by hand has no blocks until it is painted: no name, the others as before.
        const withEmpty = { ...city, districts: [...city.districts, { id: 'new', name: 'Tanners', color: '#888888', areas: [] }] };
        const n = ren.districtNames(withEmpty);
        result.empty = { last: n[n.length - 1], others: n.slice(0, -1).every((x) => !!x) };
      }
    }
    return result;
  });
  expect(out.towns).toBe(10);
  expect(out.names).toBeGreaterThan(80);
  expect(out.overlaps).toEqual([]);
  expect(out.away).toEqual([]);
  expect(out.empty).toEqual({ last: null, others: true });
});

test('a landmark on a city map is linked to a landmark entry, its picture follows the entry, and the entry’s page shows it', async ({ page }) => {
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
  expect(temple.entry).toBeUndefined();
  const landmark = async () => (await openWorld(page)).cityMaps[0].landmarks.find((l) => l.id === temple.id)!;

  // Clicked on the map: the panel. The readout names it under the pointer. (The whole map fitted
  // first: the town's landmarks are then toward the window's middle, clear of the panels over its edges.)
  await page.getByRole('button', { name: 'Fit the map in the window' }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as Record<string, () => { scale: number }>).__wbCityView().scale)).toBeLessThan(2);
  const at = await page.evaluate(([x, y]) => {
    const v = (window as unknown as Record<string, () => { x: number; y: number; scale: number; left: number; top: number }>).__wbCityView();
    return { x: v.left + v.x + x * v.scale, y: v.top + v.y + y * v.scale };
  }, [temple.x, temple.y - temple.size * 0.3]);
  await page.mouse.move(at.x, at.y);
  await expect(page.getByTestId('city-readout')).toContainText('Temple');
  await page.mouse.click(at.x, at.y);
  const panel = page.getByTestId('city-landmark');
  await expect(panel).toContainText('A temple on the city map.');

  // A new entry made from it: a landmark entry of its kind, linked.
  await panel.getByLabel('New landmark entry’s name').fill('The Old Minster');
  await panel.getByRole('button', { name: 'Make' }).click();
  await expect(panel).toContainText('Linked to The Old Minster');
  const world = await openWorld(page);
  const entry = Object.values(world.records).find((r) => r.name === 'The Old Minster')!;
  expect(entry.kind).toBe('landmark');
  expect(entry.fields.kind).toBe('Temple');
  expect((await landmark()).entry).toBe(entry.id);

  // Unlinked, then linked again to the entry the world has.
  await panel.getByRole('button', { name: 'Unlink' }).click();
  await expect(panel.getByLabel('Landmark entry', { exact: true })).toBeVisible();
  expect((await landmark()).entry).toBeUndefined();
  await panel.getByLabel('Landmark entry', { exact: true }).selectOption({ label: 'The Old Minster (Temple)' });
  await panel.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(panel).toContainText('Linked to The Old Minster');
  expect((await landmark()).entry).toBe(entry.id);

  // The entry's Kind changed to Tower: the picture follows.
  await page.evaluate((e) => (window as unknown as Win).__wb.updateEntry(e, { fields: { kind: 'Tower' } }), entry.id);
  await expect(panel).toContainText('A tower on the city map.');

  // The entry's page lists it; Show it comes back to it, picked.
  await panel.getByRole('link', { name: 'The Old Minster' }).click();
  await expect(page.getByRole('region', { name: 'On city maps' })).toContainText('Tower on the city map of Harrowgate');
  await page.getByRole('button', { name: 'Show it' }).click();
  await expect(page.getByTestId('city-landmark')).toContainText('The Old Minster');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('city-landmark')).toHaveCount(0);

  // Deleting the entry takes the link off; the landmark stays.
  await page.evaluate((e) => (window as unknown as Win).__wb.deleteEntry(e), entry.id);
  await saved(page);
  const after = await landmark();
  expect(after.entry).toBeUndefined();
  expect(after.kind).toBe('temple');
  expect(errors).toEqual([]);
});
