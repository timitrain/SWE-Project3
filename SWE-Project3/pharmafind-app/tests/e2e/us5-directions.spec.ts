import { expect, test } from '@playwright/test';
import { resetDemo, searchDemo } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

const card = (page: import('@playwright/test').Page, name: string) => page.getByTestId('pharmacy-result').filter({ hasText: name });

test('directions from a result: the link opens in a new tab, follows the travel mode, and is not requested until asked', async ({ page }) => {
  let calls = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/public/directions')) calls++;
  });
  await searchDemo(page, 'painease');
  expect(calls).toBe(0);
  const panel = card(page, 'Main Street Pharmacy').getByTestId('directions-panel');
  await expect(panel.getByLabel('Driving')).toBeChecked();
  await panel.getByRole('button', { name: /Get directions/ }).click();
  const link = panel.getByTestId('directions-link');
  await expect(link).toHaveAttribute('href', /travelmode=driving/);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await panel.getByLabel('Walking').check();
  await panel.getByRole('button', { name: /Get directions/ }).click();
  await expect(panel.getByTestId('directions-link')).toHaveAttribute('href', /travelmode=walking/);
  expect(calls).toBe(2);
});

test('directions from a comparison column and from pharmacy details', async ({ page }) => {
  await searchDemo(page, 'painease');
  await card(page, 'Main Street Pharmacy').getByLabel(/^Compare.*200 mg/).check();
  await card(page, 'Oak Avenue Drugs').getByLabel(/^Compare.*200 mg/).check();
  await page.getByRole('button', { name: /Compare selected/ }).click();
  const col = page.getByTestId('compare-table').getByTestId('directions-panel').first();
  await col.getByLabel('Public transit').check();
  await col.getByRole('button', { name: /Get directions/ }).click();
  await expect(col.getByTestId('directions-link')).toHaveAttribute('href', /travelmode=transit/);
  await page.getByRole('button', { name: /Pharmacy details for Main Street/ }).click();
  const d = page.getByTestId('details').getByTestId('directions-panel');
  await d.getByRole('button', { name: /Get directions/ }).click();
  await expect(d.getByTestId('directions-link')).toBeVisible();
});

test('a failing directions service shows a message and the address, and search still works', async ({ page, request }) => {
  await request.post('/api/demo/faults', { data: { adapter: 'directions', mode: 'unavailable' } });
  await searchDemo(page, 'painease');
  const panel = card(page, 'Main Street Pharmacy').getByTestId('directions-panel');
  await panel.getByRole('button', { name: /Get directions/ }).click();
  await expect(panel.getByTestId('directions-result')).toContainText('Directions are unavailable right now');
  await expect(panel.getByTestId('directions-result')).toContainText('100 Main St');
  await expect(panel.getByTestId('directions-link')).toHaveCount(0);
  await searchDemo(page, 'cetirizine');
  await expect(page.getByTestId('pharmacy-result').first()).toBeVisible();
});

test('transit from far away says the mode is not available and another mode works', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 30.2672, longitude: -97.7431 }); // Austin, far from the demo city
  await page.goto('/pharmacies');
  await page.getByLabel(/^Medicine name/).fill('painease');
  await page.getByRole('button', { name: 'Use my current location' }).click();
  await expect(page.getByTestId('origin-chosen')).toBeVisible();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const panel = page.getByTestId('pharmacy-result').first().getByTestId('directions-panel');
  await panel.getByLabel('Public transit').check();
  await panel.getByRole('button', { name: /Get directions/ }).click();
  await expect(panel.getByTestId('directions-result')).toContainText('not available for this trip');
  await expect(panel.getByTestId('directions-result')).toContainText('The pharmacy is at');
  await panel.getByLabel('Driving').check();
  await panel.getByRole('button', { name: /Get directions/ }).click();
  await expect(panel.getByTestId('directions-link')).toBeVisible();
});
