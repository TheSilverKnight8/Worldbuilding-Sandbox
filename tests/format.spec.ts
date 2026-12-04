import { expect, test } from '@playwright/test';
import { home, type Win } from './helpers';

// Saved worlds and exported files carry a format and a version; older ones are brought forward
// (`upgrade()` in src/lib/world/format.ts) and never broken.

test('worlds saved by every older version are read, brought forward', async ({ page }) => {
  await home(page);
  const out = await page.evaluate(async () => {
    const F = await import('/src/lib/world/format.ts');
    const records = { s1: { id: 's1', kind: 'settlement', name: 'Harrowgate', fields: {}, text: '<p>Old words.</p>' } };
    const results: Record<string, unknown> = { current: F.FORMAT_VERSION };
    for (let v = 1; v <= F.FORMAT_VERSION; v++) {
      const r = F.readWorld({ id: 'w1', name: 'Old world', createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-02T00:00:00.000Z', records, map: null }, v);
      results[v] = r.ok ? `${r.data.name}|${Object.values(r.data.records).map((x) => `${x.kind}:${x.name}:${x.text}`).join()}` : r.reason;
    }
    // Version 2 was the abandoned square-grid map (never to be reused): its map is dropped, the rest kept.
    const v2 = F.readWorld({ id: 'w2', name: 'Grid world', records, map: { cols: 40, rows: 30, cells: 'xxxx' } }, 2);
    results.v2map = v2.ok ? v2.data.map : v2.reason;
    results.v2records = v2.ok ? Object.keys(v2.data.records) : [];
    // A polygon map from version 3 gets everything added since, empty.
    const v3 = F.readWorld({ id: 'w3', name: 'Stage 2 world', records: {}, map: { widthKm: 2000, heightKm: 1500, width: 1000, height: 750, cellCount: 4000, seed: 7, graphBlob: 'g1', landBlob: 'l1' } }, 3);
    const m = v3.ok ? v3.data.map : null;
    results.v3 = m && { biomeBlob: m.biomeBlob, biomesSeeded: m.biomesSeeded, elevationBlob: m.elevationBlob, icons: m.icons, rivers: m.rivers, cliffs: m.cliffs, texts: m.texts, roads: m.roads, decorations: m.decorations, regions: Object.keys(m.regions).sort() };
    return results;
  });
  const current = out.current as number;
  expect(current).toBeGreaterThanOrEqual(13);
  for (let v = 1; v <= current; v++) expect(out[v], `version ${v}`).toBe('Old world|settlement:Harrowgate:<p>Old words.</p>');
  expect(out.v2map).toBeNull();
  expect(out.v2records).toEqual(['s1']);
  expect(out.v3).toEqual({ biomeBlob: 'l1-biomes', biomesSeeded: false, elevationBlob: 'l1-elevation', icons: [], rivers: [], cliffs: [], texts: [], roads: [], decorations: [], regions: ['culture', 'faction', 'nation'] });
});

test('files that are not world files, or come from a newer version, are refused with a reason', async ({ page }) => {
  await home(page);
  const cases: [string, string, RegExp][] = [
    ['not json.world.json', 'this is not json', /not valid JSON/],
    ['other.world.json', JSON.stringify({ format: 'something-else', version: 1, world: {} }), /not a Worldbuilding Sandbox world file/],
    ['newer.world.json', JSON.stringify({ format: 'worldbuilding-sandbox-world', version: 99, world: { id: 'w', name: 'Future', records: {} }, blobs: [] }), /newer version of the app \(format 99\)/],
  ];
  for (const [name, body, reason] of cases) {
    await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(body) });
    const dialog = page.getByRole('dialog', { name: 'Could not import this file' });
    await expect(dialog).toContainText(reason);
    await dialog.getByRole('button').click();
  }
  expect(await page.evaluate(() => (window as unknown as Win).__wb.getState().worlds.length)).toBe(0);
});

test('an exported file says its format and version', async ({ page }) => {
  await home(page);
  const head = await page.evaluate(async () => {
    const F = await import('/src/lib/world/format.ts');
    const blob = await F.exportFile({ id: 'w', name: 'W', createdAt: '2025-01-01T00:00:00.000Z', updatedAt: '2025-01-01T00:00:00.000Z', records: {}, map: null }, []);
    const o = JSON.parse(await blob.text());
    return { format: o.format, version: o.version, current: F.FORMAT_VERSION };
  });
  expect(head.format).toBe('worldbuilding-sandbox-world');
  expect(head.version).toBe(head.current);
});
