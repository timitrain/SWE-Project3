import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { DEMO_PASSWORD, loginViaUi, resetDemo, runJob, setFault, setReference } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

async function search(page: import('@playwright/test').Page, text: string) {
  await page.getByLabel(/Search by brand name/).focus();
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

test('staff search the catalog by keyboard: brand, generic name and catalog ID', async ({ page }) => {
  await loginViaUi(page, 'verified.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy/catalog');
  await expect(page.getByRole('heading', { level: 1, name: 'Product catalog' })).toBeVisible();
  await search(page, 'allerclear');
  const table = page.getByTestId('catalog-table');
  await expect(table).toContainText('Allerclear');
  await expect(table).toContainText('Available without a prescription');
  await expectNoA11yViolations(page, 'catalog results');
  await page.getByLabel(/Search by brand name/).fill('');
  await search(page, 'metformin');
  await expect(table).toContainText('Prescription only');
  await page.getByLabel(/Search by brand name/).fill('');
  await search(page, 'PF-000205');
  await expect(table).toContainText('Pressurex');
  await expect(page.getByRole('button', { name: /edit|delete|save/i })).toHaveCount(0);
  await page.getByLabel(/Search by brand name/).fill('');
  await search(page, 'zzzz-nothing');
  await expect(page.getByText(/No products match/)).toBeVisible();
  await expectNoA11yViolations(page, 'catalog empty');
});

test('a changed reference is loaded by the refresh job and an unavailable one keeps the catalog', async ({ page, request }) => {
  await loginViaUi(page, 'verified.staff@pharmafind.demo', DEMO_PASSWORD);
  await setReference(request, 2);
  await runJob(request, 'refresh-catalog');
  await page.goto('/portal/pharmacy/catalog');
  await search(page, 'cetirex');
  await expect(page.getByTestId('catalog-table')).toContainText('Discontinued');
  await setFault(request, 'drug-reference', 'unavailable');
  await setReference(request, 1);
  await runJob(request, 'refresh-catalog');
  await page.getByLabel(/Search by brand name/).fill('');
  await search(page, 'cetirex');
  await expect(page.getByTestId('catalog-table')).toContainText('Discontinued'); // unchanged: the failed refresh did nothing
});

test('anonymous visitors are asked to log in', async ({ page }) => {
  await page.goto('/portal/pharmacy/catalog');
  await search(page, 'allerclear');
  await expect(page.getByRole('main').getByRole('link', { name: 'log in', exact: true })).toBeVisible();
});
