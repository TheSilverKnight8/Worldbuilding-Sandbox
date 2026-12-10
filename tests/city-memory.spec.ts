import { expect, test, type Page } from '@playwright/test';
import { collectErrors, generateMap, newWorld, placeSettlement, saved, type Win } from './helpers';

// Only the city map shown is kept in memory (Caleb, after size testing: "only the map shown
// loaded"). The others keep what is in the world's record (landmarks, districts, text) and are
// read again when shown; one with changes not saved yet is let go of once they are; one not in
// memory is never saved over, nor changed by hand.

type CityNow = { id: string; buildings: number; landmarks: { id: string; entry?: string }[] };

/** Each city map as it is in memory now, and whether it is whole there. */
const cities = (page: Page) =>
  page.evaluate(() => {
    const wb = (window as unknown as Win).__wb;
    const o = wb.getState().open;
    if (o.kind !== 'ready') throw new Error('not open');
    return o.world.cityMaps.map((c) => ({ id: c.id, settlement: c.settlement, buildings: c.buildings.length, landmarks: c.landmarks, loaded: wb.cityLoaded(c.id) }));
  });

/** How many buildings a city map's blob holds in storage. */
const storedBuildings = (page: Page, worldId: string, cityId: string) =>
  page.evaluate(
    async ({ worldId, cityId }) => {
      const b = await (window as unknown as Win).__wb.db.getBlob(worldId, `${cityId}-city`);
      return b ? (JSON.parse(await b.data.text()).buildings?.length ?? -1) : -1;
    },
    { worldId, cityId },
  );

async function makeCity(page: Page, worldId: string, settlement: string) {
  await page.goto(`/world/${worldId}/entries/${settlement}`);
  await page.getByRole('button', { name: 'Make a city map' }).click();
  await page.getByRole('button', { name: 'Keep this map' }).click();
  await expect(page.getByTestId('city-note')).toBeVisible();
  // Saved before the next page is loaded.
  await saved(page);
}

test('only the city map shown is kept in memory; others are read when shown, kept until saved, and never saved over', async ({ page }) => {
  const errors = collectErrors(page);
  const worldId = await newWorld(page);
  await generateMap(page);
  const harrow = await placeSettlement(page, 'Harrowgate');
  const elm = await placeSettlement(page, 'Elmstead');
  await saved(page);
  await makeCity(page, worldId, harrow);
  await makeCity(page, worldId, elm);
  await saved(page);

  // Elmstead shown and whole; Harrowgate, saved and not shown, let go of (its landmarks kept).
  let now = await cities(page);
  const H = now.find((c) => c.settlement === harrow)!;
  const E = now.find((c) => c.settlement === elm)!;
  expect(E).toMatchObject({ loaded: true });
  expect(E.buildings).toBeGreaterThan(100);
  expect(H).toMatchObject({ loaded: false, buildings: 0 });
  expect(H.landmarks.length).toBeGreaterThan(0);
  const hBuildings = await storedBuildings(page, worldId, H.id);
  expect(hBuildings).toBeGreaterThan(100);

  // Elmstead changed (a building taken away, a landmark linked to an entry), and Harrowgate shown
  // before that is saved: Elmstead is kept until it is, then let go of, its change in storage.
  const landmarkEntry = await page.evaluate(
    ({ cityId }) => {
      const wb = (window as unknown as Win).__wb;
      const c = wb.getCity(cityId)!;
      wb.setCityParts(cityId, { buildings: c.buildings.slice(1) });
      const entry = wb.addEntry('landmark', 'The old tower');
      if (!entry.ok) throw new Error(entry.reason);
      wb.linkLandmark(cityId, c.landmarks[0].id, entry.value);
      wb.openCity(wb.getState().open.kind === 'ready' ? wb.getState().open.world.cityMaps.find((x) => x.id !== cityId)!.id : '');
      return entry.value;
    },
    { cityId: E.id },
  );
  await expect(page.getByTestId('city-note')).toContainText('Harrowgate');
  now = await cities(page);
  expect(now.find((c) => c.id === E.id)).toMatchObject({ loaded: true, buildings: E.buildings - 1 });
  expect(now.find((c) => c.id === H.id)).toMatchObject({ loaded: true, buildings: hBuildings });
  await saved(page);
  now = await cities(page);
  expect(now.find((c) => c.id === E.id)).toMatchObject({ loaded: false, buildings: 0 });
  expect(now.find((c) => c.id === E.id)!.landmarks[0].entry).toBe(landmarkEntry);
  expect(await storedBuildings(page, worldId, E.id)).toBe(E.buildings - 1);

  // Not in memory, it is not changed by hand; and the entry deleted takes its link off in the
  // record, saved without touching its blob.
  await page.evaluate(
    async ({ cityId, entry }) => {
      const wb = (window as unknown as Win).__wb;
      wb.setCityParts(cityId, { buildings: [] });
      await wb.deleteEntry(entry);
    },
    { cityId: E.id, entry: landmarkEntry },
  );
  await saved(page);
  now = await cities(page);
  expect(now.find((c) => c.id === E.id)!.landmarks[0].entry).toBeUndefined();
  expect(await storedBuildings(page, worldId, E.id)).toBe(E.buildings - 1);

  // Reopened, on Harrowgate (shown last): Elmstead is read when shown, with its change.
  await page.reload();
  await page.waitForFunction(() => (window as unknown as Win).__wb?.getState().open.kind === 'ready');
  await expect(page.getByTestId('city-note')).toContainText('Harrowgate');
  now = await cities(page);
  expect(now.find((c) => c.id === E.id)).toMatchObject({ loaded: false, buildings: 0 });
  await page.getByTitle('The world’s maps').click();
  await page.getByRole('group', { name: 'City maps' }).getByRole('menuitem', { name: 'Elmstead' }).click();
  await expect(page.getByTestId('city-note')).toContainText('Elmstead');
  now = await cities(page);
  expect(now.find((c) => c.id === E.id)).toMatchObject({ loaded: true, buildings: E.buildings - 1 });
  expect(now.find((c) => c.id === E.id)!.landmarks[0].entry).toBeUndefined();
  await saved(page);
  expect((await cities(page)).find((c) => c.id === H.id)).toMatchObject({ loaded: false, buildings: 0 });
  expect(await storedBuildings(page, worldId, H.id)).toBe(hBuildings);
  expect(errors).toEqual([]);
});
