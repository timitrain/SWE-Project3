import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { resetDemo, runJob, searchDemo } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

const card = (page: import('@playwright/test').Page, name: string) => page.getByTestId('pharmacy-result').filter({ hasText: name });

test('every result line shows the exact presentation, price, stock, last update, badge, prescription label and access, in words', async ({ page }) => {
  await searchDemo(page, 'painease');
  const main = card(page, 'Main Street Pharmacy');
  const line = main.getByTestId('result-line').first();
  await expect(line).toContainText('Painease (ibuprofen), tablet, 200 mg, 24 tablets');
  await expect(line.getByTestId('stock-status')).toHaveText('In stock');
  await expect(line.getByTestId('price')).toHaveText('$4.99');
  await expect(line.getByTestId('rx')).toHaveText('Available without a prescription');
  await expect(line.getByTestId('verified-badge')).toHaveText('Verified pharmacy');
  await expect(line.getByTestId('freshness')).toContainText('Last updated');
  await expect(line.getByTestId('accessibility')).toHaveText('Wheelchair accessible');
  await expect(main.getByTestId('result-line')).toHaveCount(2); // two presentations, one line each
  await expectNoA11yViolations(page, 'trust details fresh');
});

test('only the stale pharmacy is labelled likely out of date, and the label goes when its data is updated', async ({ page, request }) => {
  await searchDemo(page, 'painease');
  const oak = card(page, 'Oak Avenue Drugs');
  for (const l of await oak.getByTestId('result-line').all()) await expect(l.getByTestId('freshness')).toContainText('Likely out of date');
  await expect(card(page, 'Main Street Pharmacy').getByTestId('freshness').first()).not.toContainText('Likely out of date');
  await expect(oak.getByTestId('accessibility').first()).toHaveText('Not wheelchair accessible');
  await expectNoA11yViolations(page, 'trust details stale');
  await runJob(request, 'pull-feeds');
  await searchDemo(page, 'painease');
  await expect(card(page, 'Oak Avenue Drugs').getByTestId('freshness').first()).not.toContainText('Likely out of date');
});

test('no flag when accessibility was never reviewed, and the last reviewed value while a change is pending', async ({ page }) => {
  await searchDemo(page, 'painease');
  await expect(card(page, 'Birch Lane Pharmacy').getByTestId('accessibility')).toHaveCount(0);
  await expect(card(page, 'Ridge Road Health').getByTestId('accessibility').first()).toHaveText('Wheelchair accessible');
});

test('a prescription-only product is labelled, and a search for two medicines names each line\'s own medicine', async ({ page }) => {
  await searchDemo(page, 'cardiostat');
  await expect(page.getByTestId('rx').first()).toHaveText('Prescription only');
  await searchDemo(page, 'ca');
  await expect(page.getByTestId('medicines-notice')).toContainText(/different medicines and are not interchangeable/);
  const labels = await page.getByTestId('medicine-label').allTextContents();
  expect(new Set(labels).size).toBeGreaterThanOrEqual(2);
  await expectNoA11yViolations(page, 'two medicines');
});

test('the pharmacist notice is on the search screen and the results, and details are visible without extra taps', async ({ page }) => {
  await page.goto('/pharmacies');
  await expect(page.getByTestId('disclaimer')).toContainText(/not medical advice/i);
  await expect(page.getByTestId('disclaimer')).toContainText(/insurance or discounts/i);
  await searchDemo(page, 'cetirizine');
  await expect(page.getByTestId('disclaimer')).toContainText(/consult a pharmacist/i);
  await expect(page.getByTestId('result-line').first().getByTestId('price')).toBeVisible();
});
