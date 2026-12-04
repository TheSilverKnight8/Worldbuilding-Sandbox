import { expect, test, type Page } from '@playwright/test';
import { cells, collectErrors, generateMap, home, mapReady, newWorld, onScreen, openWorld, saved, setMode, type Win } from './helpers';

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

test('a regional map is made from a box dragged on the world map, previewed, made again and kept, with its settlements', async ({ page }) => {
  const errors = collectErrors(page);
  await newWorld(page);
  await generateMap(page);
  // A settlement in the middle of the map, linked to an entry.
  const [spot] = await cells(page, 1, true);
  const entry = await page.evaluate(({ x, y }) => {
    const wb = (window as unknown as Win).__wb;
    const r = wb.addEntry('settlement', 'Harrowgate');
    if (!r.ok) throw new Error(r.reason);
    const s = wb.getState().open;
    if (s.kind !== 'ready') throw new Error('not open');
    wb.setPlacedIcons([...s.world.map!.icons, { id: 'world-town', kind: 'town', x, y, size: 4, variant: 0, color: '#b5523b', entry: r.value }]);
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
  await expect(page.getByTestId('regional-size')).toContainText('times finer');
  await maker.getByRole('textbox', { name: 'Name' }).fill('The heartland');
  await maker.getByRole('button', { name: 'Preview' }).click();
  const preview = page.getByRole('dialog', { name: 'Regional map preview' });
  await expect(preview.getByTestId('regional-preview')).toBeVisible();
  await preview.getByRole('button', { name: 'Make again' }).click();
  await expect(preview.getByRole('button', { name: 'Make again' })).toBeEnabled();
  await preview.getByRole('button', { name: 'Keep this map' }).click();
  await expect(page.getByTestId('map-shown')).toHaveText('The heartland');
  await mapReady(page);
  await saved(page);

  const world = await openWorld(page);
  expect(world.regionalMaps).toHaveLength(1);
  const r = world.regionalMaps[0];
  const kmPerUnit = world.map!.widthKm / world.map!.width;
  expect(r.map.widthKm).toBeCloseTo(r.from.width * kmPerUnit, 3);
  expect(r.map.biomeSlots).toEqual(world.map!.biomeSlots);
  expect(r.map.texts).toEqual([]);
  expect(r.map.decorations).toEqual([]);
  // Mountains became areas, not icons; the settlement came over with its entry link.
  expect(r.map.icons.some((i) => i.kind === 'mountain')).toBe(false);
  expect(r.map.icons.filter((i) => i.entry === entry).map((i) => i.kind)).toEqual(['town']);
  // About as much of it is land as of the box on the world map.
  const share = await page.evaluate((from) => {
    const wb = (window as unknown as Win).__wb;
    const w = wb.getWorldMap()!;
    let inBox = 0;
    let land = 0;
    for (let c = 0; c < w.graph.cellCount; c++) {
      const x = w.graph.centers[c * 2];
      const y = w.graph.centers[c * 2 + 1];
      if (x < from.x || y < from.y || x > from.x + from.width || y > from.y + from.height) continue;
      inBox++;
      land += w.land[c];
    }
    const m = wb.getMap()!;
    return { world: land / inBox, regional: m.land.reduce((n, v) => n + v, 0) / m.land.length, mountains: !!m.mountains };
  }, r.from);
  expect(Math.abs(share.world - share.regional)).toBeLessThan(0.12);
  expect(share.mountains).toBe(true);

  // The entry has a place on both maps.
  await page.goto(`/world/${world.id}/entries/${entry}`);
  await page.waitForFunction(() => (window as unknown as Win).__wb.getState().open.kind === 'ready');
  const onMap = page.getByRole('region', { name: 'On the map' });
  await expect(onMap.getByRole('listitem')).toHaveCount(2);
  await expect(onMap).toContainText('on World map');
  await expect(onMap).toContainText('on The heartland');
  expect(errors).toEqual([]);
});

test('the same box and seed make the same regional map', async ({ page }) => {
  await newWorld(page);
  await generateMap(page);
  const same = await page.evaluate(() => {
    const wb = (window as unknown as Win).__wb;
    const g = wb.getWorldMap()!.graph;
    const box = { x: g.width * 0.3, y: g.height * 0.3, width: g.width * 0.3, height: g.height * 0.25 };
    const a = wb.previewRegional(box, 99)!;
    const b = wb.previewRegional(box, 99)!;
    const eq = (p: ArrayLike<number>, q: ArrayLike<number>) => p.length === q.length && Array.from(p).every((v, i) => v === q[i]);
    return eq(a.land, b.land) && eq(a.biome, b.biome) && eq(a.elevation, b.elevation) && eq(a.mountains, b.mountains) && a.rivers.length === b.rivers.length;
  });
  expect(same).toBe(true);
});

/** How many land polygons of the map shown are mountain areas. */
const mountainCount = (page: Page) =>
  page.evaluate(() => {
    const m = (window as unknown as Win).__wb.getMap()!;
    let n = 0;
    for (let c = 0; c < m.land.length; c++) n += m.land[c] & (m.mountains?.[c] ?? 0);
    return n;
  });

test('mountain areas are painted by hand on a regional map, drawn as ranges with no plants on them, undone and kept', async ({ page }) => {
  const errors = collectErrors(page);
  await newWorld(page);
  await generateMap(page);
  // The world map has no mountain areas (its mountains are icons): the mode is not offered there.
  await expect(page.getByLabel('Mode', { exact: true }).locator('option', { hasText: 'Mountain areas' })).toHaveCount(0);
  await page.evaluate(async () => {
    const wb = (window as unknown as Win).__wb;
    const g = wb.getWorldMap()!.graph;
    const box = { x: g.width * 0.35, y: g.height * 0.35, width: g.width * 0.3, height: g.height * 0.25 };
    const r = await wb.keepRegional(wb.previewRegional(box, 5)!, 'The pass', box);
    if (!r.ok) throw new Error(r.reason);
  });
  await expect(page.getByTestId('map-shown')).toHaveText('The pass');
  await mapReady(page);

  // Land polygons that are not mountains, with no mountains next to them, spread out.
  const spots = await page.evaluate(() => {
    const m = (window as unknown as Win).__wb.getMap()!;
    const g = m.graph;
    const out: { c: number; x: number; y: number }[] = [];
    for (let c = 0; c < g.cellCount; c++) {
      const x = g.centers[c * 2];
      const y = g.centers[c * 2 + 1];
      if (!m.land[c] || m.mountains![c] || x < g.width * 0.1 || x > g.width * 0.9 || y < g.height * 0.1 || y > g.height * 0.9) continue;
      let clear = true;
      for (let k = g.cellEdgeStart[c]; k < g.cellEdgeStart[c + 1]; k++) {
        const e = g.cellEdges[k];
        const n = g.edges[e * 4 + 2] === c ? g.edges[e * 4 + 3] : g.edges[e * 4 + 2];
        if (n < 0 || !m.land[n] || m.mountains![n]) clear = false;
      }
      if (clear && out.every((q) => Math.hypot(q.x - x, q.y - y) > g.spacing * 4)) out.push({ c, x, y });
      if (out.length === 2) break;
    }
    return out;
  });
  expect(spots).toHaveLength(2);
  const before = await mountainCount(page);

  await setMode(page, 'Mountain areas');
  await page.getByLabel('Brush size').fill('0');
  const p = await onScreen(page, spots[0].x, spots[0].y);
  const q = await onScreen(page, spots[1].x, spots[1].y);
  // A click paints the polygon under it (and, at the smallest size, any whose middle is within half a polygon).
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => page.evaluate((c) => (window as unknown as Win).__wb.getMap()!.mountains![c], spots[0].c)).toBe(1);
  const clicked = await mountainCount(page);
  expect(clicked - before).toBeGreaterThanOrEqual(1);
  expect(clicked - before).toBeLessThanOrEqual(3);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(q.x, q.y, { steps: 12 });
  await page.mouse.up();
  await expect.poll(() => mountainCount(page)).toBeGreaterThan(clicked + 1);
  const painted = await mountainCount(page);
  await page.keyboard.press('Control+z');
  await expect.poll(() => mountainCount(page)).toBe(clicked);
  await page.keyboard.press('Control+y');
  await expect.poll(() => mountainCount(page)).toBe(painted);

  // No mountains, with the fill: the stroke's area goes, as one step.
  await page.getByRole('radio', { name: 'No mountains' }).click();
  await page.keyboard.press('f');
  await page.mouse.click(q.x, q.y);
  await expect.poll(() => mountainCount(page)).toBeLessThan(painted);
  expect(await page.evaluate((c) => (window as unknown as Win).__wb.getMap()!.mountains![c], spots[1].c)).toBe(0);
  await page.keyboard.press('Control+z');
  await expect.poll(() => mountainCount(page)).toBe(painted);

  // Drawn as ranges, with no biome plants on them.
  const drawn = await page.evaluate(async () => {
    const wb = (window as unknown as Win).__wb;
    const S = await import('/src/lib/map/scene.ts');
    const N = await import('/src/lib/map/noisy.ts');
    const s = wb.getState().open;
    if (s.kind !== 'ready') throw new Error('not open');
    const info = wb.shownMapInfo(s.world)!;
    const data = wb.getMap()!;
    const scene = S.wholeScene(s.world, info, data, new N.NoisyEdges(data.graph, info.seed));
    // A plant's own polygon is in its key ("p", the polygon, ".", which one).
    const onMountains = scene.icons.filter((i) => i.auto?.startsWith('p') && data.mountains![Number(i.auto.slice(1).split('.')[0])]).length;
    return { count: scene.mountains?.count ?? 0, cells: scene.mountains?.masses.reduce((n, m) => n + m.cells.length, 0) ?? 0, peaks: scene.mountains?.masses.reduce((n, m) => n + m.peaks.length, 0) ?? 0, onMountains };
  });
  expect(drawn.count).toBe(painted);
  expect(drawn.cells).toBe(painted);
  expect(drawn.peaks).toBeGreaterThan(0);
  expect(drawn.onMountains).toBe(0);

  // Kept.
  await saved(page);
  await page.reload();
  await mapReady(page);
  await expect(page.getByTestId('map-shown')).toHaveText('The pass');
  expect(await mountainCount(page)).toBe(painted);
  // Back on the world map, the mode is not offered again.
  await setMode(page, 'Mountain areas');
  await pickMap(page, 'World map');
  await expect(page.getByLabel('Mode', { exact: true })).toHaveValue('land');
  expect(errors).toEqual([]);
});
