import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { cells, collectErrors, generateMap, home, landCount, mapReady, newWorld, onScreen, openWorld, saved, type Win } from './helpers';

// Regional maps (format 14, Caleb): a world keeps its world map and the regional maps made from
// it, each a section of the world map kept as it was, shown within its box and not edited; the
// Map view lists them (over the map's top-left corner) to switch, rename and delete; an entry can
// have places on several maps; deleting a biome or an entry reaches every map.

/** Keeps a regional map that is a copy of the world map's data, with no items, through the store; returns its key. */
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
          { id: 'r1', name: 'The north', createdAt: '2026-12-01T00:00:00.000Z', from: { x: 10, y: 20, width: 100, height: 75 }, map: { ...map, graphBlob: 'g2', landBlob: 'l2' } },
          // Not a regional map: left out, the rest kept.
          { name: 'No ID', from: { x: 0, y: 0, width: 1, height: 1 }, map },
        ],
      },
      F.FORMAT_VERSION,
    );
    return {
      current: F.FORMAT_VERSION,
      old: old.ok ? old.data.regionalMaps : old.reason,
      kept: kept.ok ? kept.data.regionalMaps.map((r) => ({ id: r.id, name: r.name, from: r.from, landBlob: r.map.landBlob, rivers: r.map.rivers })) : kept.reason,
    };
  });
  expect(out.current).toBeGreaterThanOrEqual(14);
  expect(out.old).toEqual([]);
  expect(out.kept).toEqual([{ id: 'r1', name: 'The north', from: { x: 10, y: 20, width: 100, height: 75 }, landBlob: 'l2', rivers: [] }]);
});

test('the map list switches between the world map and a regional map, renames and deletes it', async ({ page }) => {
  const errors = collectErrors(page);
  await newWorld(page);
  await generateMap(page);
  await expect(page.getByTestId('map-shown')).toHaveText('World map');
  const key = await copyAsRegional(page, 'The north');

  await pickMap(page, 'The north');
  expect(await page.evaluate(() => (window as unknown as Win).__wb.getState().mapKey)).toBe(key);
  // Its data is its own: water over one polygon of the regional map (through the store) leaves the world map's land as it was.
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

  // Deleted from the list (after a warning): the world map is shown, and the regional map's stored data goes (its polygons are the world map's, and stay).
  await page.getByTestId('map-shown').click();
  await page.getByRole('button', { name: 'Delete The northern reach' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete the map' }).click();
  await expect(page.getByTestId('map-shown')).toHaveText('World map');
  await saved(page);
  const after = await openWorld(page);
  expect(after.regionalMaps).toEqual([]);
  // Its blobs are deleted after the save, one by one: waited for.
  const left = () =>
    page.evaluate(async (w) => {
      const blobs = await (window as unknown as Win).__wb.db.listBlobs(w.id);
      const ids = new Set(blobs.map((b) => b.id));
      const r = w.regionalMaps[0].map;
      return { graph: r.graphBlob === w.map!.graphBlob && ids.has(r.graphBlob), rest: [r.landBlob, r.biomeBlob, r.elevationBlob, r.regions.nation.blob].filter((id) => ids.has(id)) };
    }, world);
  await expect.poll(left).toEqual({ graph: true, rest: [] });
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

test('a regional map is a section of the world map, kept as it was: made from a box, shown within it, not edited', async ({ page }) => {
  const errors = collectErrors(page);
  await newWorld(page);
  await generateMap(page);
  // A settlement in the middle of the map, linked to an entry, and a mountain beside it.
  const [spot] = await cells(page, 1, true);
  const entry = await page.evaluate(({ x, y }) => {
    const wb = (window as unknown as Win).__wb;
    const r = wb.addEntry('settlement', 'Harrowgate');
    if (!r.ok) throw new Error(r.reason);
    const s = wb.getState().open;
    if (s.kind !== 'ready') throw new Error('not open');
    const g = wb.getWorldMap()!.graph;
    wb.setPlacedIcons([
      ...s.world.map!.icons,
      { id: 'world-town', kind: 'town', x, y, size: 4, variant: 0, color: '#b5523b', entry: r.value },
      { id: 'world-peak', kind: 'mountain', x: x + g.width * 0.05, y: y + g.height * 0.03, size: g.spacing * 5.5, variant: 0 },
    ]);
    return r.value;
  }, spot);
  const g = await page.evaluate(() => {
    const d = (window as unknown as Win).__wb.getWorldMap()!;
    return { w: d.graph.width, h: d.graph.height };
  });

  await page.getByTestId('map-shown').click();
  await page.getByRole('menuitem', { name: 'New regional map…' }).click();
  const maker = page.getByRole('group', { name: 'New regional map' });
  await expect(maker).toContainText('Drag a box');
  const box = { x: spot.x - g.w * 0.12, y: spot.y - g.h * 0.1, width: g.w * 0.24, height: g.h * 0.2 };
  const a = await onScreen(page, box.x, box.y);
  const b = await onScreen(page, box.x + box.width, box.y + box.height);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByTestId('area-size')).toContainText('km');
  await expect(page.getByTestId('regional-size')).toContainText('km');
  await maker.getByRole('textbox', { name: 'Name' }).fill('The heartland');
  await maker.getByRole('button', { name: 'Make this map' }).click();
  await expect(page.getByTestId('map-shown')).toHaveText('The heartland');
  await mapReady(page);
  await saved(page);

  const world = await openWorld(page);
  expect(world.regionalMaps).toHaveLength(1);
  const r = world.regionalMaps[0];
  const wm = world.map!;
  // The world map's polygons (stored once), size and wiggles; its rivers, cliffs, roads, text and decorations.
  expect(r.map.graphBlob).toBe(wm.graphBlob);
  expect([r.map.width, r.map.height, r.map.widthKm, r.map.seed, r.map.cellCount]).toEqual([wm.width, wm.height, wm.widthKm, wm.seed, wm.cellCount]);
  expect(r.map.landBlob).not.toBe(wm.landBlob);
  expect(r.map.biomeSlots).toEqual(wm.biomeSlots);
  expect([r.map.rivers, r.map.cliffs, r.map.roads, r.map.texts, r.map.decorations]).toEqual([wm.rivers, wm.cliffs, wm.roads, wm.texts, wm.decorations]);
  // The icons placed by hand whose drawings reach into the box, as they are (the settlement with its entry link, the mountain at its size).
  const icons = await page.evaluate(
    async ({ wm, r }) => {
      const R = await import('/src/lib/map/regional.ts');
      return { kept: r.map.icons.map((i) => i.id).sort(), reaching: wm.icons.filter((i) => R.iconReaches(i, r.from)).map((i) => i.id).sort(), all: wm.icons.length };
    },
    { wm, r },
  );
  expect(icons.kept).toEqual(icons.reaching);
  expect(icons.kept.length).toBeLessThan(icons.all);
  expect(r.map.icons.find((i) => i.id === 'world-town')).toEqual(wm.icons.find((i) => i.id === 'world-town'));
  expect(r.map.icons.find((i) => i.id === 'world-peak')).toEqual(wm.icons.find((i) => i.id === 'world-peak'));
  // Its land, biomes, elevation and regions are a copy of the world map's.
  const same = await page.evaluate(() => {
    const wb = (window as unknown as Win).__wb;
    const a = wb.getMap()!;
    const w = wb.getWorldMap()!;
    const eq = (p: ArrayLike<number>, q: ArrayLike<number>) => p.length === q.length && Array.from(p).every((v, i) => v === q[i]);
    return { equal: eq(a.land, w.land) && eq(a.biome, w.biome) && eq(a.elevation, w.elevation) && eq(a.regions.nation, w.regions.nation), copy: a.land !== w.land };
  });
  expect(same).toEqual({ equal: true, copy: true });

  // Not edited: a note where the tools are, no panel of tools, no export; dragging moves it and paints nothing.
  await expect(page.getByTestId('regional-note')).toContainText('not edited');
  await expect(page.getByRole('combobox', { name: 'Mode' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Biomes' })).toHaveCount(0);

  // Shown within its box: fitted to the window, and no further out.
  const view = () =>
    page.evaluate(() => {
      const v = (window as unknown as Win).__wbView!()!;
      const el = document.querySelector('[data-testid="map-backdrop"]')!.parentElement!;
      return { ...v, w: el.clientWidth, h: el.clientHeight };
    });
  const fitted = await view();
  const fit = Math.min(fitted.w / r.from.width, fitted.h / r.from.height) * 0.94;
  expect(fitted.scale).toBeCloseTo(fit, 5);
  expect(fitted.x + (r.from.x + r.from.width / 2) * fitted.scale).toBeCloseTo(fitted.w / 2, 3);
  expect(fitted.y + (r.from.y + r.from.height / 2) * fitted.scale).toBeCloseTo(fitted.h / 2, 3);
  const middle = { x: fitted.left + fitted.w / 2, y: fitted.top + fitted.h / 2 };
  await page.mouse.move(middle.x, middle.y);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 300);
  await expect.poll(async () => (await view()).scale).toBeCloseTo(fit, 5);
  // Zoomed in and dragged far: it stops at the box's edges.
  for (let i = 0; i < 2; i++) await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await view()).scale).toBeGreaterThan(fit * 2);
  const land = await landCount(page);
  // Drags across the map, many times over (each within the window).
  const dragBy = async (dx: number, dy: number) => {
    for (let i = 0; i < 8; i++) {
      await page.mouse.move(middle.x - dx / 2, middle.y - dy / 2);
      await page.mouse.down();
      await page.mouse.move(middle.x + dx / 2, middle.y + dy / 2, { steps: 6 });
      await page.mouse.up();
    }
  };
  await dragBy(fitted.w * 0.8, fitted.h * 0.8);
  const moved = await view();
  expect(moved.x).toBeCloseTo(-r.from.x * moved.scale, 3);
  expect(moved.y).toBeCloseTo(-r.from.y * moved.scale, 3);
  await dragBy(-fitted.w * 0.8, -fitted.h * 0.8);
  const other = await view();
  expect(other.x + (r.from.x + r.from.width) * other.scale).toBeCloseTo(other.w, 3);
  expect(other.y + (r.from.y + r.from.height) * other.scale).toBeCloseTo(other.h, 3);
  expect(await landCount(page)).toBe(land);

  // Kept as it was: changes to the world map afterwards do not reach it.
  await pickMap(page, 'World map');
  await page.evaluate((c) => {
    const wb = (window as unknown as Win).__wb;
    wb.getMap()!.land[c] = 0;
    wb.mapEdited();
    const s = wb.getState().open;
    if (s.kind !== 'ready') throw new Error('not open');
    wb.setPlacedIcons(s.world.map!.icons.filter((i) => i.id !== 'world-peak'));
  }, spot.c);
  await saved(page);
  await pickMap(page, 'The heartland');
  expect(await page.evaluate((c) => (window as unknown as Win).__wb.getMap()!.land[c], spot.c)).toBe(1);
  const later = await openWorld(page);
  expect(later.map!.icons.some((i) => i.id === 'world-peak')).toBe(false);
  expect(later.regionalMaps[0].map.icons.some((i) => i.id === 'world-peak')).toBe(true);

  // The entry has a place on both maps.
  await page.goto(`/world/${world.id}/entries/${entry}`);
  await page.waitForFunction(() => (window as unknown as Win).__wb.getState().open.kind === 'ready');
  const onMap = page.getByRole('region', { name: 'On the map' });
  await expect(onMap.getByRole('listitem')).toHaveCount(2);
  await expect(onMap).toContainText('on World map');
  await expect(onMap).toContainText('on The heartland');
  expect(errors).toEqual([]);
});

test('a regional map’s items are stored apart from the world’s record, and only the map shown stays loaded', async ({ page }, info) => {
  const errors = collectErrors(page);
  await newWorld(page, 'Stored apart');
  await generateMap(page);
  // Two regional maps through the store: the west half and the east half.
  await page.evaluate(async () => {
    const wb = (window as unknown as Win).__wb;
    const s = wb.getState().open;
    if (s.kind !== 'ready' || !s.world.map) throw new Error('No world map');
    const m = s.world.map;
    for (const [name, x] of [['West', 0], ['East', m.width / 2]] as const) {
      const r = await wb.makeRegionalMap(name, { x, y: 0, width: m.width / 2, height: m.height });
      if (!r.ok) throw new Error(r.reason);
    }
  });
  await mapReady(page);
  await saved(page);
  const fields = ['icons', 'hiddenAuto', 'rivers', 'cliffs', 'texts', 'roads', 'decorations'] as const;
  const itemsOf = (w: Awaited<ReturnType<typeof openWorld>>) => w.regionalMaps.map((r) => ({ name: r.name, ...Object.fromEntries(fields.map((f) => [f, r.map[f]])) }));
  const world = await openWorld(page);
  const items = itemsOf(world);
  expect(world.regionalMaps.map((r) => r.name)).toEqual(['West', 'East']);
  for (const r of world.regionalMaps) expect(r.map.icons.length).toBeGreaterThan(0);

  // In storage the record has them left out; each regional map's are in a blob of its own.
  const stored = await page.evaluate(
    async ({ id, fields }) => {
      const db = (window as unknown as Win).__wb.db;
      const s = await db.readDoc(id);
      const doc = s!.doc as { map: Record<string, unknown>; regionalMaps: { name: string; itemsBlob: string; map: Record<string, unknown> }[] };
      const out = [];
      for (const r of doc.regionalMaps) {
        const b = await db.getBlob(id, r.itemsBlob);
        const v = b ? JSON.parse(await b.data.text()) : null;
        out.push({ name: r.name, inRecord: fields.filter((f) => f in r.map), itemsBlob: r.itemsBlob, landBlob: r.map.landBlob, blob: v });
      }
      const F = await import('/src/lib/world/format.ts');
      return { worldIcons: Array.isArray(doc.map.icons), regional: out, current: F.FORMAT_VERSION };
    },
    { id: world.id, fields },
  );
  expect(stored.worldIcons).toBe(true);
  for (const [i, r] of stored.regional.entries()) {
    expect(r.inRecord).toEqual([]);
    expect(r.itemsBlob).toBe(`${r.landBlob}-items`);
    expect(r.blob.version).toBe(stored.current);
    expect({ name: r.name, ...Object.fromEntries(fields.map((f) => [f, r.blob[f]])) }).toEqual(items[i]);
  }

  // Only the world map and the map shown stay loaded: East (shown) is read again after West is shown.
  const mark = (name: string) =>
    page.evaluate((name) => {
      const wb = (window as unknown as Win).__wb;
      (wb.getMap() as unknown as Record<string, string>).mark = name;
      (wb.getWorldMap() as unknown as Record<string, string>).mark = 'world';
      return Array.from(wb.getMap()!.land).join('');
    }, name);
  const marks = () =>
    page.evaluate(() => {
      const wb = (window as unknown as Win).__wb;
      return [(wb.getMap() as unknown as Record<string, string>).mark ?? null, (wb.getWorldMap() as unknown as Record<string, string>).mark ?? null];
    });
  const eastLand = await mark('east');
  await pickMap(page, 'West');
  await mark('west');
  await pickMap(page, 'East');
  expect(await marks()).toEqual([null, 'world']);
  expect(await page.evaluate(() => Array.from((window as unknown as Win).__wb.getMap()!.land).join(''))).toBe(eastLand);

  // Read back the same when the world opens again.
  await page.reload();
  await mapReady(page);
  expect(itemsOf(await openWorld(page))).toEqual(items);
  await expect(page.getByRole('status')).toHaveCount(0);

  // An exported file has them in the world, as before, and no blobs for them; imported, they are stored apart again.
  await home(page);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const file = info.outputPath((await downloading).suggestedFilename());
  await (await downloading).saveAs(file);
  const exported = await page.evaluate(async (text) => {
    const o = JSON.parse(text);
    return { itemsBlobs: o.blobs.filter((b: { id: string }) => b.id.endsWith('-items')).length, keys: o.world.regionalMaps.map((r: Record<string, unknown>) => 'itemsBlob' in r), icons: o.world.regionalMaps.map((r: { map: { icons: unknown[] } }) => r.map.icons.length) };
  }, readFileSync(file, 'utf8'));
  expect(exported).toEqual({ itemsBlobs: 0, keys: [false, false], icons: items.map((r) => (r.icons as unknown[]).length) });
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete world' }).click();
  await expect(page.getByText('Stored apart', { exact: true })).toHaveCount(0);
  // (Given as its contents: the file's path has this test's title in it, with a curly apostrophe, which the file input does not take.)
  await page.locator('input[type=file]').setInputFiles({ name: 'Stored apart.world.json', mimeType: 'application/json', buffer: readFileSync(file) });
  await expect(page.getByText('Stored apart', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open' }).click();
  await mapReady(page);
  expect(itemsOf(await openWorld(page))).toEqual(items);
  await saved(page);
  const restored = await page.evaluate(async (id) => {
    const db = (window as unknown as Win).__wb.db;
    const doc = (await db.readDoc(id))!.doc as { regionalMaps: { itemsBlob?: string; map: Record<string, unknown> }[] };
    return Promise.all(doc.regionalMaps.map(async (r) => ({ inRecord: 'icons' in r.map, blob: !!r.itemsBlob && !!(await db.getBlob(id, r.itemsBlob)) })));
  }, world.id);
  expect(restored).toEqual([
    { inRecord: false, blob: true },
    { inRecord: false, blob: true },
  ]);

  // Written only when they change: a save after another change leaves the blobs alone (West's, taken out, stays out).
  const westBlob = stored.regional[0].itemsBlob;
  const rewritten = await page.evaluate(
    async ({ id, blob }) => {
      const wb = (window as unknown as Win).__wb;
      await wb.db.deleteBlob(id, blob);
      wb.renameWorld('Stored apart, renamed');
      await wb.flushSaves();
      return !!(await wb.db.getBlob(id, blob));
    },
    { id: world.id, blob: westBlob },
  );
  expect(rewritten).toBe(false);

  // One that cannot be read: the world opens with that regional map's items left out, and says so.
  await page.reload();
  await mapReady(page);
  await expect(page.getByRole('status')).toContainText('could not be read');
  const after = itemsOf(await openWorld(page));
  expect(after[0].icons).toEqual([]);
  expect(after[1]).toEqual(items[1]);
  await saved(page);
  expect(await page.evaluate(async ({ id, blob }) => !!(await (window as unknown as Win).__wb.db.getBlob(id, blob)), { id: world.id, blob: westBlob })).toBe(true);
  expect(errors).toEqual([]);
});
