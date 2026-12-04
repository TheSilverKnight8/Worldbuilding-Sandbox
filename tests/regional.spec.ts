import { expect, test, type Page } from '@playwright/test';
import { cells, collectErrors, generateMap, home, mapReady, newWorld, openWorld, saved, type Win } from './helpers';

// Regional maps (format 14, Caleb): a world keeps its world map and the regional maps made from
// it; the Map view lists them (over the map's top-left corner) to switch, rename and delete; an
// entry can have places on several maps; deleting a biome or an entry reaches every map.

/** Keeps a regional map that is a copy of the world map's data (the tool that makes one from a box comes next); returns its key. */
async function copyAsRegional(page: Page, name: string) {
  return page.evaluate(async (name) => {
    const wb = (window as unknown as Win).__wb;
    const s = wb.getState().open;
    if (s.kind !== 'ready' || !s.world.map) throw new Error('No world map');
    const m = s.world.map;
    const d = wb.getWorldMap()!;
    const r = await wb.addRegionalMap({
      name,
      from: { x: 0, y: 0, width: m.width / 2, height: m.height / 2 },
      map: {
        widthKm: m.widthKm,
        heightKm: m.heightKm,
        width: m.width,
        height: m.height,
        seed: m.seed,
        biomeSlots: [...m.biomeSlots],
        biomesSeeded: true,
        icons: [],
        hiddenAuto: [],
        rivers: [],
        cliffs: [],
        texts: [],
        roads: [],
        decorations: [],
        regionSlots: { nation: [...m.regions.nation.slots], culture: [...m.regions.culture.slots], faction: [...m.regions.faction.slots] },
      },
      data: {
        graph: d.graph,
        land: d.land.slice(),
        biome: d.biome.slice(),
        elevation: d.elevation.slice(),
        regions: { nation: d.regions.nation.slice(), culture: d.regions.culture.slice(), faction: d.regions.faction.slice() },
        mountains: new Uint8Array(d.graph.cellCount),
      },
    });
    if (!r.ok) throw new Error(r.reason);
    return r.value;
  }, name);
}

/** Picks a map from the list over the map's top-left corner. */
async function pickMap(page: Page, name: string) {
  await page.getByTestId('map-shown').click();
  await page.getByRole('menu', { name: 'Maps' }).getByRole('menuitem', { name }).click();
  await expect(page.getByTestId('map-shown')).toHaveText(name);
  await mapReady(page);
}

test('worlds from before format 14 get no regional maps; stored regional maps are read back', async ({ page }) => {
  await home(page);
  const out = await page.evaluate(async () => {
    const F = await import('/src/lib/world/format.ts');
    const map = { widthKm: 2000, heightKm: 1500, width: 1000, height: 750, cellCount: 4000, seed: 7, graphBlob: 'g1', landBlob: 'l1' };
    const old = F.readWorld({ id: 'w1', name: 'Old world', records: {}, map }, 13);
    const kept = F.readWorld(
      {
        id: 'w2',
        name: 'New world',
        records: {},
        map,
        regionalMaps: [
          { id: 'r1', name: 'The north', createdAt: '2026-12-01T00:00:00.000Z', from: { x: 10, y: 20, width: 100, height: 75 }, map: { ...map, graphBlob: 'g2', landBlob: 'l2', mountainBlob: 'l2-mountains' } },
          // Not a regional map: left out, the rest kept.
          { name: 'No ID', from: { x: 0, y: 0, width: 1, height: 1 }, map },
        ],
      },
      F.FORMAT_VERSION,
    );
    return {
      current: F.FORMAT_VERSION,
      old: old.ok ? old.data.regionalMaps : old.reason,
      kept: kept.ok ? kept.data.regionalMaps.map((r) => ({ id: r.id, name: r.name, from: r.from, mountainBlob: r.map.mountainBlob, rivers: r.map.rivers })) : kept.reason,
    };
  });
  expect(out.current).toBe(14);
  expect(out.old).toEqual([]);
  expect(out.kept).toEqual([{ id: 'r1', name: 'The north', from: { x: 10, y: 20, width: 100, height: 75 }, mountainBlob: 'l2-mountains', rivers: [] }]);
});

test('the map list switches between the world map and a regional map, renames and deletes it', async ({ page }) => {
  const errors = collectErrors(page);
  await newWorld(page);
  await generateMap(page);
  await expect(page.getByTestId('map-shown')).toHaveText('World map');
  const key = await copyAsRegional(page, 'The north');

  await pickMap(page, 'The north');
  expect(await page.evaluate(() => (window as unknown as Win).__wb.getState().mapKey)).toBe(key);
  // Painting goes to the map shown: water over one polygon of the regional map leaves the world map's land as it was.
  const [spot] = await cells(page, 1, true);
  await page.evaluate((c) => {
    const wb = (window as unknown as Win).__wb;
    wb.getMap()!.land[c] = 0;
    wb.mapEdited();
  }, spot.c);
  await saved(page);
  expect(await page.evaluate((c) => (window as unknown as Win).__wb.getWorldMap()!.land[c], spot.c)).toBe(1);
  const world = await openWorld(page);
  const blob = await page.evaluate(
    async ({ id, landBlob }) => {
      const b = await (window as unknown as Win).__wb.db.getBlob(id, landBlob);
      return b ? b.data.size : 0;
    },
    { id: world.id, landBlob: world.regionalMaps[0].map.landBlob },
  );
  expect(blob).toBeGreaterThan(0);

  // The map shown is remembered: the world opens on it again.
  await page.reload();
  await mapReady(page);
  await expect(page.getByTestId('map-shown')).toHaveText('The north');
  expect(await page.evaluate((c) => (window as unknown as Win).__wb.getMap()!.land[c], spot.c)).toBe(0);

  // Renamed from the list.
  await page.getByTestId('map-shown').click();
  await page.getByRole('button', { name: 'Rename The north' }).click();
  const prompt = page.getByRole('dialog', { name: 'Rename the map' });
  await prompt.getByLabel('Name').fill('The northern reach');
  await prompt.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('map-shown')).toHaveText('The northern reach');

  // Deleted from the list (after a warning): the world map is shown, and the regional map's stored data goes.
  await page.getByTestId('map-shown').click();
  await page.getByRole('button', { name: 'Delete The northern reach' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete the map' }).click();
  await expect(page.getByTestId('map-shown')).toHaveText('World map');
  await saved(page);
  const after = await openWorld(page);
  expect(after.regionalMaps).toEqual([]);
  const left = await page.evaluate(async (w) => {
    const blobs = await (window as unknown as Win).__wb.db.listBlobs(w.id);
    const ids = new Set(blobs.map((b) => b.id));
    const r = w.regionalMaps[0].map;
    return [r.graphBlob, r.landBlob, r.biomeBlob, r.elevationBlob, r.mountainBlob].filter((id) => id && ids.has(id));
  }, world);
  expect(left).toEqual([]);
  expect(errors).toEqual([]);
});

test('an entry placed on a regional map is listed there, and deleting biomes and entries reaches every map', async ({ page }) => {
  await newWorld(page);
  await generateMap(page);
  const key = await copyAsRegional(page, 'The north');
  await pickMap(page, 'The north');

  // A settlement placed only on the regional map.
  const [spot] = await cells(page, 1, true);
  const entry = await page.evaluate(({ x, y }) => {
    const wb = (window as unknown as Win).__wb;
    const r = wb.addEntry('settlement', 'Harrowgate');
    if (!r.ok) throw new Error(r.reason);
    wb.setPlacedIcons([{ id: 'node-icon', kind: 'town', x, y, size: 4, variant: 0, color: '#b5523b', entry: r.value }]);
    return r.value;
  }, spot);
  let world = await openWorld(page);
  expect(world.map!.icons.some((i) => i.id === 'node-icon')).toBe(false);
  expect(world.regionalMaps[0].map.icons.map((i) => i.entry)).toEqual([entry]);

  // Its page lists the node with its map's name, reads its elevation from that map, and opens that map from there.
  await pickMap(page, 'World map');
  await page.goto(`/world/${world.id}/entries/${entry}`);
  await page.waitForFunction(() => (window as unknown as Win).__wb.getState().open.kind === 'ready');
  const onMap = page.getByRole('region', { name: 'On the map' });
  await expect(onMap).toContainText('on The north');
  await expect(page.getByTestId('place-elevation')).toContainText('m (on The north)');
  await onMap.getByRole('button', { name: 'Show on the map' }).click();
  await mapReady(page);
  await expect(page.getByTestId('map-shown')).toHaveText('The north');

  // Back on the world map, and opened afresh, so the regional map is not loaded: a biome deleted now stays in its slots there until it loads.
  await pickMap(page, 'World map');
  await page.reload();
  await mapReady(page);
  world = await openWorld(page);
  const biome = await page.evaluate(() => {
    const wb = (window as unknown as Win).__wb;
    const d = wb.getWorldMap()!;
    const s = wb.getState().open;
    if (s.kind !== 'ready') throw new Error('not open');
    const counts = new Map<number, number>();
    for (const v of d.biome) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
    const slot = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    return s.world.map!.biomeSlots[slot]!;
  });
  await page.evaluate((id) => (window as unknown as Win).__wb.deleteBiome(id), biome);
  world = await openWorld(page);
  expect(world.map!.biomeSlots).not.toContain(biome);
  expect(world.regionalMaps[0].map.biomeSlots).toContain(biome);
  const slot = world.regionalMaps[0].map.biomeSlots.indexOf(biome);
  await pickMap(page, 'The north');
  const scrubbed = await page.evaluate((slot) => {
    const wb = (window as unknown as Win).__wb;
    return wb.getMap()!.biome.filter((v) => v === slot).length;
  }, slot);
  expect(scrubbed).toBe(0);
  world = await openWorld(page);
  expect(world.regionalMaps[0].map.biomeSlots).not.toContain(biome);

  // Deleting the entry takes its link off the regional map's icon, leaving the icon.
  await page.evaluate((id) => (window as unknown as Win).__wb.deleteEntry(id), entry);
  await saved(page);
  world = await openWorld(page);
  expect(world.regionalMaps[0].map.icons.map((i) => [i.id, i.entry])).toEqual([['node-icon', undefined]]);
  expect(key).toBe(world.regionalMaps[0].id);
});
