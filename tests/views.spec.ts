import { expect, test } from '@playwright/test';
import { collectErrors, newWorld, type Win } from './helpers';

test('a strand made between two nations shows in the diplomacy web, named by its sides', async ({ page }) => {
  const errors = collectErrors(page);
  const id = await newWorld(page);
  const titles = await page.evaluate(async () => {
    const wb = (window as unknown as Win).__wb;
    const E = await import('/src/lib/world/entries.ts');
    const a = wb.addEntry('nation', 'Vael');
    const b = wb.addEntry('nation', 'Korrin');
    if (!a.ok || !b.ok) throw new Error('no nations');
    const s = wb.addStrand(a.value, b.value, 'war');
    if (!s.ok) throw new Error(s.reason);
    const open = wb.getState().open;
    if (open.kind !== 'ready') throw new Error('not open');
    return E.entryTitle(open.world, open.world.records[s.value]);
  });
  expect(titles).toContain('Vael');
  expect(titles).toContain('Korrin');
  await page.goto(`/world/${id}/diplomacy`);
  await expect(page.getByTestId('web-marker')).toHaveCount(2);
  await expect(page.getByTestId('strand-line')).toHaveCount(1);
  await expect(page.getByTestId('strand-line')).toHaveAttribute('data-type', 'war');
  expect(errors).toEqual([]);
});

test('an event belongs to every age its date falls in, and the list shows it there', async ({ page }) => {
  const id = await newWorld(page);
  await page.evaluate(() => {
    const wb = (window as unknown as Win).__wb;
    const add = (kind: 'timeline' | 'event', name: string, fields: Record<string, unknown>) => {
      const r = wb.addEntry(kind, name);
      if (!r.ok) throw new Error(r.reason);
      wb.updateEntry(r.value, { fields: fields as never });
    };
    add('timeline', 'Age of Salt', { start: { y: 100 }, end: { y: 300 } });
    add('timeline', 'Age of Iron', { start: { y: 250 }, end: { y: 600 } });
    add('event', 'Founding of Vael', { date: { y: 150 } });
    add('event', 'The Long War', { date: { y: 280 } });
    add('event', 'The Great Flood', { date: { y: 500 } });
  });
  await page.goto(`/world/${id}/timeline`);
  await page.getByRole('radio', { name: 'List', exact: true }).click();
  const list = page.getByLabel('Timeline list');
  await expect(list).toContainText('Age of Salt');
  await expect(list).toContainText('Age of Iron');
  // The Long War (280) is in both ages; the others in one each.
  await expect(list.getByText('The Long War')).toHaveCount(2);
  await expect(list.getByText('Founding of Vael')).toHaveCount(1);
  await expect(list.getByText('The Great Flood')).toHaveCount(1);
});

test("names are made from a language's rules, and fit them", async ({ page }) => {
  const id = await newWorld(page);
  const lang = await page.evaluate(() => {
    const wb = (window as unknown as Win).__wb;
    const r = wb.addEntry('language', 'Old Vaelic');
    if (!r.ok) throw new Error(r.reason);
    wb.updateEntry(r.value, { fields: { examples: 'Aldren, Thessa, Morvai, Kaelith, Rhosen', avoid: 'q, x', personalAffixes: '-ric' } });
    return r.value;
  });
  const made = await page.evaluate(async (lang) => {
    const N = await import('/src/lib/world/names.ts');
    const open = (window as unknown as Win).__wb.getState().open;
    if (open.kind !== 'ready') throw new Error('not open');
    const rules = N.rulesOf(open.world.records[lang]);
    let seed = 1;
    const names = N.generateNames(rules, 'personal', 30, () => ((seed = (seed * 16807) % 2147483647) / 2147483647));
    return { names, scores: names.map((n) => N.fitScore(rules, n)) };
  }, lang);
  expect(made.names.length).toBeGreaterThan(10);
  for (const n of made.names) {
    expect(n).toMatch(/^[A-ZÀ-Ý]/);
    expect(n.toLowerCase()).not.toMatch(/[qx]/);
  }
  expect(made.scores.every((s) => s !== null)).toBe(true);

  // On the language's page.
  await page.goto(`/world/${id}/entries/${lang}`);
  await page.getByRole('button', { name: 'Make names' }).click();
  await expect(page.getByLabel('Made names').locator('li').first()).toBeVisible();
});
