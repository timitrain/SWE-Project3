import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { resetDemo, searchDemo } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

test('turn the wheelchair filter on and off by keyboard without retyping; the hidden count is stated in words', async ({ page }) => {
  await searchDemo(page, 'painease');
  await expect(page.getByTestId('pharmacy-result')).toHaveCount(4);
  const filter = page.getByLabel('Show only wheelchair accessible pharmacies');
  await filter.focus();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('pharmacy-result')).toHaveCount(2);
  await expect(page.getByTestId('notices')).toContainText('1 pharmacy was left out because their wheelchair accessibility is not known');
  for (const t of await page.getByTestId('accessibility').allTextContents()) expect(t).toBe('Wheelchair accessible');
  await expect(page.getByText('Oak Avenue Drugs')).toHaveCount(0);
  await expect(filter).toBeFocused();
  await expectNoA11yViolations(page, 'results with the filter on and the hidden count');
  await page.keyboard.press('Space');
  await expect(page.getByTestId('pharmacy-result')).toHaveCount(4);
  await expect(page.getByTestId('notices')).toHaveCount(0);
});

test('when no accessible pharmacy has the item the visitor is told and can turn the filter off', async ({ page }) => {
  await searchDemo(page, 'acidoff'); // only Oak Avenue Drugs, recorded "not accessible"
  await expect(page.getByTestId('pharmacy-result')).toHaveCount(1);
  await page.getByLabel('Show only wheelchair accessible pharmacies').check();
  await expect(page.getByTestId('outcome-message')).toContainText(/No wheelchair accessible pharmacy has/);
  await expect(page.getByTestId('outcome-message')).toContainText(/Turn the wheelchair filter off/);
  await expectNoA11yViolations(page, 'results none accessible');
  await page.getByLabel('Show only wheelchair accessible pharmacies').uncheck();
  await expect(page.getByTestId('pharmacy-result')).toHaveCount(1);
});
