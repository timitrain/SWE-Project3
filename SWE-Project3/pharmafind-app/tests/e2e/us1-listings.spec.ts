import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { DEMO_PASSWORD, loginViaUi, resetDemo } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

test('add and edit a listing with the keyboard; invalid values are named in an error summary', async ({ page }) => {
  await loginViaUi(page, 'verified.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy/listings');
  await expect(page.getByRole('heading', { level: 1, name: /Listings/ })).toBeVisible();
  await expect(page.getByTestId('feed-warning')).toHaveCount(0);

  await page.getByLabel(/Find a product in the catalog/).focus();
  await page.keyboard.type('PF-000103');
  await page.keyboard.press('Enter');
  await page.getByLabel(/^Product/).selectOption('PF-000103');
  await expect(page.getByTestId('selected-product')).toContainText('Painease Extra');

  await page.getByLabel(/^Stock/).fill('-3');
  await page.getByLabel(/^Price in US dollars/).fill('3.999');
  await page.getByRole('button', { name: 'Save listing' }).click();
  const summary = page.getByTestId('error-summary');
  await expect(summary).toBeFocused();
  await expect(summary).toContainText(/Stock must be a whole number/);
  await expect(summary).toContainText(/Price must be a number/);
  await expectNoA11yViolations(page, 'listing editor with errors');

  await page.getByLabel(/^Stock/).fill('12');
  await page.getByLabel(/^Price in US dollars/).fill('0.10');
  await page.getByRole('button', { name: 'Save listing' }).click();
  await expect(page.getByTestId('save-status')).toContainText('Saved Painease Extra');
  await expect(page.getByTestId('save-status')).toContainText('price $0.10');
  await expect(page.getByTestId('listing-table')).toContainText('$0.10');
  await expectNoA11yViolations(page, 'listing editor saved');

  // edit it again
  await page.getByRole('button', { name: /Edit Painease Extra/ }).click();
  await expect(page.getByLabel(/^Stock/)).toHaveValue('12');
  await page.getByLabel(/^Stock/).fill('0');
  await page.getByRole('button', { name: 'Save listing' }).click();
  await expect(page.getByTestId('listing-table')).toContainText('0 (out of stock)');
});

test('the automatic feed warning is visible for a pharmacy with an enabled feed', async ({ page }) => {
  await loginViaUi(page, 'verified2.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy/listings');
  await expect(page.getByTestId('feed-warning')).toContainText(/replaced at the next feed pull/);
  await expectNoA11yViolations(page, 'listing editor feed warning');
});
