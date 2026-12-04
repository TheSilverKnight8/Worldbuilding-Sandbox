import { expect, test } from '@playwright/test';
import { generateMap, home, newWorld, openWorld, saved, type Win } from './helpers';

test('a world is made, renamed from its header, and listed under its new name', async ({ page }) => {
  await newWorld(page, 'Aldmoor');
  await page.getByRole('button', { name: 'Rename Aldmoor' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename world' });
  await expect(dialog.getByLabel('Name')).toHaveValue('Aldmoor');
  await dialog.getByLabel('Name').fill('  Westmarch  ');
  await dialog.getByRole('button', { name: 'Rename' }).click();
  await expect(page.getByRole('button', { name: 'Rename Westmarch' })).toBeVisible();
  await saved(page);
  await home(page);
  await expect(page.getByText('Westmarch', { exact: true })).toBeVisible();
  await expect(page.getByText('Aldmoor')).toHaveCount(0);
});

test('an empty name cannot be given', async ({ page }) => {
  await newWorld(page, 'Aldmoor');
  await page.getByRole('button', { name: 'Rename Aldmoor' }).click();
  const dialog = page.getByRole('dialog', { name: 'Rename world' });
  await dialog.getByLabel('Name').fill('   ');
  await expect(dialog.getByRole('button', { name: 'Rename' })).toBeDisabled();
});

test('no more than three worlds: a fourth is refused, made or imported', async ({ page }) => {
  await home(page);
  const results = await page.evaluate(async () => {
    const wb = (window as unknown as Win).__wb;
    const out = [];
    for (const name of ['One', 'Two', 'Three', 'Four']) out.push((await wb.createWorld(name)).ok);
    return out;
  });
  expect(results).toEqual([true, true, true, false]);
  await page.reload();
  await expect(page.getByRole('button', { name: 'New world' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Import world' }).click();
  await expect(page.getByRole('dialog', { name: '3 worlds already' })).toBeVisible();
});

test('a world is deleted after asking', async ({ page }) => {
  await home(page);
  await page.evaluate(() => (window as unknown as Win).__wb.createWorld('Doomed'));
  await page.reload();
  await expect(page.getByText('Doomed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  // Cancel keeps it.
  await page.getByRole('dialog', { name: 'Delete “Doomed”?' }).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Doomed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog', { name: 'Delete “Doomed”?' }).getByRole('button', { name: 'Delete world' }).click();
  await expect(page.getByText('Doomed', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New world' })).toHaveCount(3);
});

test('an exported world comes back the same when imported', async ({ page }, info) => {
  await newWorld(page, 'Roundtrip');
  await generateMap(page);
  await page.evaluate(() => {
    const wb = (window as unknown as Win).__wb;
    wb.addEntry('settlement', 'Harrowgate');
    wb.addEntry('nation', 'Kingdom of Vael');
  });
  await saved(page);
  const before = await openWorld(page);
  const land = await page.evaluate(() => Array.from((window as unknown as Win).__wb.getMap()!.land).join(''));

  await home(page);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const file = info.outputPath(((await downloading).suggestedFilename()));
  await (await downloading).saveAs(file);

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete world' }).click();
  await expect(page.getByText('Roundtrip', { exact: true })).toHaveCount(0);

  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByText('Roundtrip', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open' }).click();
  await page.waitForFunction(() => (window as unknown as Win).__wb.getState().open.kind === 'ready' && !!(window as unknown as Win).__wb.getMap());
  const after = await openWorld(page);
  expect(after.name).toBe('Roundtrip');
  expect(Object.values(after.records).map((r) => r.name).sort()).toEqual(Object.values(before.records).map((r) => r.name).sort());
  expect(after.map?.icons.length).toBe(before.map?.icons.length);
  expect(after.map?.rivers.length).toBe(before.map?.rivers.length);
  const landAfter = await page.evaluate(() => Array.from((window as unknown as Win).__wb.getMap()!.land).join(''));
  expect(landAfter).toBe(land);
});
