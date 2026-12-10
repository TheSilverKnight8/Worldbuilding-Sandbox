import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { collectErrors, generateMap, home, newWorld, openWorld, saved, type Win } from './helpers';

// City maps (format 15, Caleb): made from a settlement's page once it is on the world map, laid
// out by the app with a preview to lay out again, kept as made; listed in the Map view and shown
// there; deleted with their settlement. Their buildings and ground are stored apart from the
// world's record.

/** Adds a settlement and places it on the world map: a land polygon by the coast when there is one. Returns its ID. */
async function placeSettlement(page: Page, name: string, kind = 'town') {
  return page.evaluate(
    ({ name, kind }) => {
      const wb = (window as unknown as Win).__wb;
      const data = wb.getMap()!;
      const g = data.graph;
      let spot: { x: number; y: number } | null = null;
      for (let c = 0; c < g.cellCount && !spot; c++) {
        if (!data.land[c]) continue;
        for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1]; k++) {
          const e = g.cellEdges[k];
          const m = g.edges[e * 4 + 2] === c ? g.edges[e * 4 + 3] : g.edges[e * 4 + 2];
          if (m >= 0 && !data.land[m]) spot = { x: g.centers[c * 2], y: g.centers[c * 2 + 1] };
        }
      }
      if (!spot) throw new Error('No coast');
      const r = wb.addEntry('settlement', name);
      if (!r.ok) throw new Error(r.reason);
      const s = wb.getState().open;
      if (s.kind !== 'ready') throw new Error('not open');
      wb.setPlacedIcons([...s.world.map!.icons, { id: `icon-${r.value}`, kind: kind as 'town', x: spot.x, y: spot.y, size: 4, variant: 0, color: '#3c6aa8', entry: r.value }]);
      return r.value;
    },
    { name, kind },
  );
}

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
      buildings: [{ points: [[0, 0], [5, 0], [5, 5], [0, 5]] }],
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
      kept: kept.ok ? kept.data.cityMaps.map((c) => ({ id: c.id, kind: c.kind, roof: c.roof, water: c.water, landmarks: c.landmarks.map((l) => l.entry ?? null), buildings: c.buildings.length, values: c.ground.elevation.values })) : kept.reason,
    };
  });
  expect(out.current).toBeGreaterThanOrEqual(15);
  expect(out.old).toEqual([]);
  expect(out.kept).toEqual([{ id: 'c1', kind: 'walled-city', roof: '#123456', water: [{ kind: 'river', side: 90, flow: 180, width: 30 }], landmarks: ['l1', null], buildings: 1, values: [1, 2, 3, 4] }]);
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
  // Laid out again, and with the water left out.
  await maker.getByRole('button', { name: 'Lay out again' }).click();
  await coast.uncheck();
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

  // In storage: its buildings and ground in a blob of their own, not in the world's record.
  await saved(page);
  const stored = await page.evaluate(async (worldId) => {
    const db = (window as unknown as Win).__wb.db;
    const doc = (await db.readDoc(worldId))!.doc as { cityMaps: Record<string, unknown>[] };
    const c = doc.cityMaps[0];
    const b = await db.getBlob(worldId, c.itemsBlob as string);
    const v = b ? JSON.parse(await b.data.text()) : null;
    return { inRecord: ['buildings', 'ground'].filter((f) => f in c), streets: Array.isArray(c.streets), blob: c.itemsBlob, buildings: v?.buildings?.length ?? 0, ground: !!v?.ground };
  }, id);
  expect(stored).toEqual({ inRecord: [], streets: true, blob: `${city.id}-city`, buildings: city.buildings.length, ground: true });

  // Reopened: the same, and shown again (the map shown last).
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Win).__wb?.getState().open.kind === 'ready');
  await expect(page.getByTestId('city-note')).toBeVisible();
  const again = (await openWorld(page)).cityMaps[0];
  expect(again.buildings).toEqual(city.buildings);
  expect(again.ground).toEqual(city.ground);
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
  expect((await openWorld(page)).cityMaps[0].buildings).toEqual(city.buildings);
  await saved(page);
  const restored = await page.evaluate(async (worldId) => {
    const db = (window as unknown as Win).__wb.db;
    const doc = (await db.readDoc(worldId))!.doc as { cityMaps: Record<string, unknown>[] };
    return { inRecord: 'buildings' in doc.cityMaps[0], blob: !!(await db.getBlob(worldId, doc.cityMaps[0].itemsBlob as string)) };
  }, id);
  expect(restored).toEqual({ inRecord: false, blob: true });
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
