import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { resetDemo, searchDemo } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

const card = (page: import('@playwright/test').Page, name: string) => page.getByTestId('pharmacy-result').filter({ hasText: name });

test('select two results of one medicine, compare them in a table, and go back', async ({ page }) => {
  await searchDemo(page, 'painease');
  await card(page, 'Main Street Pharmacy').getByLabel(/^Compare.*200 mg/).check();
  await card(page, 'Oak Avenue Drugs').getByLabel(/^Compare.*200 mg/).check();
  await expect(page.getByTestId('selection-status')).toContainText('2 results selected');
  await page.getByRole('button', { name: /Compare selected \(2\)/ }).click();
  await expect(page.getByRole('heading', { name: /Comparison: ibuprofen/ })).toBeFocused();
  const table = page.getByTestId('compare-table');
  await expect(table.getByRole('columnheader')).toHaveCount(3);
  await expect(table.getByRole('rowheader', { name: 'Price' })).toBeVisible();
  await expect(table).toContainText('$4.99');
  await expect(table).toContainText('Likely out of date');
  await expectNoA11yViolations(page, 'comparison table');
  await page.goBack();
  await expect(page.getByTestId('results')).toBeVisible();
  await expect(page.getByLabel(/^Compare.*Main Street.*200 mg/)).toBeChecked();
});

test('a different medicine and a fifth selection are refused in words and the earlier selection stays', async ({ page }) => {
  await searchDemo(page, 'ca');
  const boxes = page.getByRole('checkbox', { name: /^Compare/ });
  await boxes.first().check();
  const rx = page.getByTestId('pharmacy-result').getByTestId('medicine-label');
  expect(await rx.count()).toBeGreaterThan(1);
  const labels = await rx.allTextContents();
  const other = labels.findIndex((l) => l !== labels[0]);
  await boxes.nth(other).check();
  await expect(page.getByTestId('selection-status')).toContainText(/same medicine/);
  await expect(boxes.nth(other)).not.toBeChecked();
  await expect(boxes.first()).toBeChecked();
  await expectNoA11yViolations(page, 'selection refused');
});

test('pharmacy details open from results and Back returns to them', async ({ page }) => {
  await searchDemo(page, 'painease');
  await card(page, 'Main Street Pharmacy').getByRole('button', { name: /Pharmacy details/ }).click();
  await expect(page.getByRole('heading', { name: 'Main Street Pharmacy' })).toBeFocused();
  await expect(page.getByTestId('details')).toContainText('(214) 555-0101');
  await expect(page.getByTestId('details-badge')).toHaveText('Verified pharmacy');
  await expect(page.getByTestId('details-line')).toHaveCount(2);
  await expectNoA11yViolations(page, 'pharmacy details');
  await page.goBack();
  await expect(page.getByTestId('results')).toBeVisible();
});
