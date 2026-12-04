import { expect, test } from '@playwright/test';
import { cells, collectErrors, generateMap, newWorld, openWorld, saved, type Win } from './helpers';

test('an entry is made from New entry, named, written about, and found by searching', async ({ page }) => {
  await newWorld(page);
  await page.getByRole('link', { name: 'Entries' }).click();
  await page.getByRole('button', { name: 'New entry' }).click();
  await page.getByRole('menuitem', { name: 'Settlement' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Harrowgate');
  const write = page.getByLabel('Free write');
  await write.click();
  await page.keyboard.type('A walled town on the salt road.');
  await saved(page);
  await expect
    .poll(async () => {
      const r = Object.values((await openWorld(page)).records).find((r) => r.name === 'Harrowgate');
      return r ? { kind: r.kind, text: r.text ?? '' } : null;
    })
    .toEqual({ kind: 'settlement', text: expect.stringContaining('A walled town on the salt road.') });

  await page.getByLabel('Search entries').fill('salt road');
  await expect(page.getByLabel('Entries').getByText('Harrowgate')).toBeVisible();
  await page.getByLabel('Search entries').fill('nowhere at all');
  await expect(page.getByText('No entries match.')).toBeVisible();
});

test('stored free write is never run as code on the page', async ({ page }) => {
  const errors = collectErrors(page);
  const id = await newWorld(page);
  // As a world file from elsewhere might hold: markup that would run code if it were put into the page as it is.
  const entry = await page.evaluate(() => {
    const wb = (window as unknown as Win).__wb;
    const r = wb.addEntry('landmark', 'Old tower');
    if (!r.ok) throw new Error(r.reason);
    wb.updateEntry(r.value, {
      text: '<p>Safe words.</p><img src="x" onerror="window.__ran = 1"><script>window.__ran = 2</script><p onclick="window.__ran = 3">More words.</p><a href="javascript:window.__ran = 4">a link</a>',
    });
    return r.value;
  });
  await page.goto(`/world/${id}/entries/${entry}`);
  await expect(page.getByLabel('Free write')).toContainText('Safe words.');
  await expect(page.getByLabel('Free write')).toContainText('More words.');
  await page.getByLabel('Free write').getByText('a link').click({ modifiers: ['Control'] }).catch(() => {});
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { __ran?: number }).__ran)).toBeUndefined();
  expect(await page.locator('[onerror], [onclick], script:not([type]), a[href^="javascript"]').count()).toBe(0);
  expect(errors.filter((e) => !e.includes('Failed to load resource'))).toEqual([]);
});

test('deleting an entry takes its links off the map, leaving the icons', async ({ page }) => {
  await newWorld(page);
  await generateMap(page);
  const [spot] = await cells(page, 1, true);
  const entry = await page.evaluate(({ x, y }) => {
    const wb = (window as unknown as Win).__wb;
    const r = wb.addEntry('settlement', 'Harrowgate');
    if (!r.ok) throw new Error(r.reason);
    const s = wb.getState().open;
    if (s.kind !== 'ready') throw new Error('not open');
    wb.setPlacedIcons([...s.world.map!.icons, { id: 'node-icon', kind: 'town', x, y, size: 4, variant: 0, color: '#b5523b', entry: r.value }]);
    return r.value;
  }, spot);
  await saved(page);
  await page.evaluate((id) => (window as unknown as Win).__wb.deleteEntry(id), entry);
  await saved(page);
  const world = await openWorld(page);
  expect(world.records[entry]).toBeUndefined();
  const icon = world.map!.icons.find((i) => i.id === 'node-icon');
  expect(icon).toBeDefined();
  expect(icon!.entry).toBeUndefined();
});
