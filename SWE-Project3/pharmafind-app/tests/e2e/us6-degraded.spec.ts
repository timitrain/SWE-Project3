import { expect, test } from '@playwright/test';
import { resetDemo, searchDemo } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

const typedSearch = async (page: import('@playwright/test').Page, term: string, line1 = '12 Willow Ct', zip = '75001') => {
  await page.goto('/pharmacies');
  await page.getByLabel(/^Medicine name/).fill(term);
  await page.getByLabel('Street address').fill(line1);
  await page.getByLabel('ZIP code').fill(zip);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
};

test('geocoding unavailable: typed address gives alphabetical results with no distances and a message; coordinates still rank by distance', async ({ page, request }) => {
  await request.post('/api/demo/faults', { data: { adapter: 'geocoding', mode: 'unavailable' } });
  await typedSearch(page, 'painease');
  await expect(page.getByTestId('notices')).toContainText('alphabetical order and distances are not shown');
  await expect(page.getByTestId('distance')).toHaveCount(0);
  const names = await page.getByTestId('pharmacy-result').locator('h3').allTextContents();
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  await searchDemo(page, 'painease'); // demo location is coordinates
  await expect(page.getByTestId('distance').first()).toBeVisible();
  await expect(page.getByTestId('notices')).toHaveCount(0);
});

test('an unknown address says the address was not found and shows no results', async ({ page }) => {
  await typedSearch(page, 'painease', '1 Nowhere Pl', '75099');
  await expect(page.getByRole('alert').first()).toContainText(/not find|current location/i);
  await expect(page.getByTestId('pharmacy-result')).toHaveCount(0);
});

test('a far-away origin shows the covered-area notice and still lists results', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 30.2672, longitude: -97.7431 });
  await page.goto('/pharmacies');
  await page.getByLabel(/^Medicine name/).fill('painease');
  await page.getByRole('button', { name: 'Use my current location' }).click();
  await expect(page.getByTestId('origin-chosen')).toBeVisible();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByTestId('notices')).toContainText('outside the area these pharmacies cover');
  await expect(page.getByTestId('pharmacy-result').first()).toBeVisible();
});

test('going offline clears results, selection and comparison and shows only the offline message; search works again when back online', async ({ page, context }) => {
  await searchDemo(page, 'painease');
  await page.getByRole('checkbox', { name: /^Compare Main Street.*200 mg/ }).check();
  await page.getByRole('checkbox', { name: /^Compare Oak Avenue.*200 mg/ }).check();
  await page.getByRole('button', { name: /Compare selected/ }).click();
  await expect(page.getByTestId('compare-table')).toBeVisible();
  await context.setOffline(true);
  const msg = page.getByTestId('offline-message');
  await expect(msg).toContainText('offline');
  await expect(msg).toBeFocused();
  await expect(page.getByTestId('compare-table')).toHaveCount(0);
  await expect(page.getByTestId('pharmacy-result')).toHaveCount(0);
  const text = await page.locator('body').innerText();
  expect(text).not.toMatch(/\$\d+\.\d{2}|In stock/);
  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url);
    return out;
  });
  expect(cached.filter((u) => /\/api\/|pharmacies/.test(u))).toEqual([]);
  await context.setOffline(false);
  await searchDemo(page, 'painease');
  await expect(page.getByTestId('pharmacy-result').first()).toBeVisible();
  await expect(page.getByTestId('offline-message')).not.toContainText('offline');
});
