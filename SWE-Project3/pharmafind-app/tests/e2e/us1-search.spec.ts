import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { resetDemo, searchDemo } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

async function typeTerm(page: Page, term: string) {
  await page.getByLabel(/^Medicine name/).fill(term);
}
const submit = (page: Page) => page.getByRole('button', { name: 'Search', exact: true }).click();

test('a visitor who is not logged in searches by keyboard from a typed address and sees the nearest pharmacies first, in miles', async ({ page }) => {
  await page.goto('/pharmacies');
  await expect(page.getByRole('heading', { level: 1, name: 'Find medicine' })).toBeVisible();
  await expectNoA11yViolations(page, 'search form idle');
  await page.getByLabel(/^Medicine name/).focus();
  await page.keyboard.type('cetirizine');
  await page.getByRole('button', { name: /12 Willow Ct/ }).click(); // demo help fills the address fields
  await expect(page.getByLabel('Street address')).toHaveValue('12 Willow Ct');
  await page.getByLabel(/^Medicine name/).focus();
  await page.keyboard.press('Enter');
  const heading = page.getByRole('heading', { name: 'Results for “cetirizine”' });
  await expect(heading).toBeVisible();
  await expect(heading).toBeFocused();
  const miles = await page.getByTestId('distance').allTextContents();
  expect(miles.length).toBeGreaterThanOrEqual(3);
  const numbers = miles.map((t) => Number.parseFloat(t));
  expect(miles.every((t) => /\d+\.\d (miles|mile) away/.test(t))).toBe(true);
  expect([...numbers].sort((a, b) => a - b)).toEqual(numbers);
  await expect(page.getByText('Harbor Health Pharmacy')).toHaveCount(0);
  await expectNoA11yViolations(page, 'search results');
});

test('the demo location works, and brand names in capitals and partial names find the product', async ({ page }) => {
  await searchDemo(page, 'ALLERCLEAR');
  await expect(page.getByTestId('pharmacy-result').first()).toContainText('Allerclear');
  await searchDemo(page, 'aller');
  await expect(page.getByTestId('pharmacy-result').first()).toContainText('Allerclear');
  await searchDemo(page, 'cetiriz');
  await expect(page.getByTestId('result-count')).toContainText('in stock');
});

test('clear messages for no match, nothing in stock, an invalid search and no location chosen', async ({ page }) => {
  await searchDemo(page, 'zzzz');
  await expect(page.getByTestId('outcome-message')).toContainText('No medicine matches');
  await expect(page.getByTestId('outcome-message')).toContainText('spelling');
  await expectNoA11yViolations(page, 'search no product match');
  await searchDemo(page, 'ironwell');
  await expect(page.getByTestId('outcome-message')).toContainText('in stock right now');
  await expectNoA11yViolations(page, 'search none in stock');

  await page.goto('/pharmacies');
  await typeTerm(page, 'a');
  await page.getByRole('button', { name: 'Use demo location' }).click();
  await submit(page);
  await expect(page.getByTestId('error-summary')).toContainText(/at least 2 characters/);
  await expectNoA11yViolations(page, 'search invalid term');
  await typeTerm(page, '!!!');
  await submit(page);
  await expect(page.getByTestId('error-summary')).toContainText(/letters and numbers/);

  await page.goto('/pharmacies');
  await typeTerm(page, 'cetirizine');
  await submit(page);
  await expect(page.getByTestId('error-summary')).toContainText(/current location|type an address/);
  await expectNoA11yViolations(page, 'search origin required');

  await page.getByLabel('Street address').fill('1 Nowhere Pl');
  await page.getByLabel('ZIP code').fill('75099');
  await submit(page);
  await expect(page.getByTestId('error-summary')).toContainText(/could not find that address/);
  await expect(page.getByTestId('pharmacy-result')).toHaveCount(0);
  await expectNoA11yViolations(page, 'search address not found');
});

test('the too-many-searches message is shown in words and the earlier results stay available', async ({ page }) => {
  await searchDemo(page, 'cetirizine');
  await page.getByRole('button', { name: 'Change your search' }).click();
  await page.route('**/api/public/search', (route) =>
    route.fulfill({ status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '30' }, body: JSON.stringify({ error: { code: 'rate_limited', message: 'Too many attempts. Please wait and try again.' } }) }),
  );
  await submit(page);
  await expect(page.getByTestId('rate-limited')).toContainText(/searched a lot/);
  await expect(page.getByTestId('rate-limited')).toContainText(/30 seconds/);
  await expect(page.getByRole('button', { name: /Back to your results for/ })).toBeVisible();
  await expectNoA11yViolations(page, 'search rate limited');
});

test('the home page leads to the search', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Find medicine' }).first().click();
  await expect(page).toHaveURL(/\/pharmacies$/);
});
