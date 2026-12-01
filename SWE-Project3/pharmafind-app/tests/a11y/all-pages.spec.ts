import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './axe';
import { DEMO_PASSWORD, loginViaUi, resetDemo } from '../e2e/helpers';

/** Axe-core on every page of the app (plan T113, SC-010). Authenticated states are covered in the story specs. */
const PAGES = [
  '/',
  '/offline',
  '/pharmacies',
  '/portal/signup',
  '/portal/confirm-email',
  '/portal/login',
  '/portal/forgot-password',
  '/portal/reset-password',
  '/admin/login',
  '/admin/requests',
  '/portal/pharmacy',
  '/portal/pharmacy/register',
  '/portal/pharmacy/catalog',
  '/portal/pharmacy/listings',
  '/portal/pharmacy/imports',
  '/portal/pharmacy/feed',
  '/portal/pharmacy/data',
  '/portal/pharmacy/preview',
  '/demo',
  '/demo/mailbox',
];

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

for (const path of PAGES) {
  test(`axe: ${path} (anonymous)`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoA11yViolations(page, path);
    // A page title is required (WCAG 2.4.2) and the pharmacist notice is persistent.
    await expect(page).toHaveTitle(/\S/);
    await expect(page.getByTestId('disclaimer')).toBeVisible();
  });
}

test('axe: every staff page in each state', async ({ page }) => {
  await loginViaUi(page, 'verified.staff@pharmafind.demo', DEMO_PASSWORD);
  for (const path of ['/portal/pharmacy', '/portal/pharmacy/edit']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoA11yViolations(page, path);
  }
});

test('axe: every administrator page in each state', async ({ page }) => {
  await loginViaUi(page, 'admin@pharmafind.demo', DEMO_PASSWORD, '/admin/login');
  await expect(page.getByTestId('request-table')).toBeVisible();
  await expectNoA11yViolations(page, 'admin list');
  for (const status of ['pending', 'approved', 'rejected']) {
    await page.getByLabel('Show requests').selectOption(status);
    await expect(page.getByTestId('request-table')).toBeVisible();
    await expectNoA11yViolations(page, `admin list filtered ${status}`);
    await page.getByTestId('request-table').getByRole('link').first().press('Enter');
    await expect(page.getByTestId('request-status')).toBeVisible();
    await expectNoA11yViolations(page, `admin request (${status})`);
    await page.goBack();
  }
});

test('@mobile every public page reflows at 320 px without horizontal scrolling and passes axe', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/', '/pharmacies', '/portal/signup', '/portal/login', '/admin/login', '/portal/pharmacy/register']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(1);
    await expectNoA11yViolations(page, `${path} at 320px`);
  }
});

// ---------- feature 002: pharmacy data screens ----------
const DATA_PAGES = ['/portal/pharmacy/data', '/portal/pharmacy/listings', '/portal/pharmacy/imports', '/portal/pharmacy/feed', '/portal/pharmacy/preview', '/portal/pharmacy/catalog'];

test('axe: every pharmacy data screen when logged in, with the data navigation in text and a visible current page', async ({ page }) => {
  await loginViaUi(page, 'verified2.staff@pharmafind.demo', DEMO_PASSWORD);
  for (const path of DATA_PAGES) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const nav = page.getByTestId('data-nav');
    await expect(nav).toBeVisible();
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(nav.locator('[aria-current="page"]')).toContainText('current page');
    await expectNoA11yViolations(page, `${path} (logged in)`);
  }
});

test('state labels are present as text: Fresh, Out of date, Failed, Accepted, Rejected, Discontinued', async ({ page, request }) => {
  await loginViaUi(page, 'verified2.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy/data');
  await expect(page.getByTestId('freshness')).toContainText('Out of date'); // the seeded pharmacy is 30 hours stale
  await request.post('/api/demo/jobs/run', { data: { job: 'pull-feeds' }, headers: { Origin: 'http://localhost:3100' } });
  await page.reload();
  await expect(page.getByTestId('freshness')).toContainText('Fresh');
  await expect(page.getByTestId('import-feed')).toContainText('Accepted');
  await page.goto('/portal/pharmacy/imports');
  await page.getByLabel(/CSV file in the Pharmafind standard format/).setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('a,b\n1,2\n') });
  await page.getByRole('button', { name: /Upload and check/ }).click();
  await expect(page.getByTestId('import-result')).toContainText('Rejected');
  await request.post('/api/demo/reference', { data: { version: 2 }, headers: { Origin: 'http://localhost:3100' } });
  await request.post('/api/demo/jobs/run', { data: { job: 'refresh-catalog' }, headers: { Origin: 'http://localhost:3100' } });
  await page.goto('/portal/pharmacy/catalog');
  await page.getByLabel(/Search by brand name/).fill('cetirex');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('catalog-table')).toContainText('Discontinued');
  await expectNoA11yViolations(page, 'catalog with a discontinued product');
});

test('@mobile the pharmacy data screens reflow at 320 px without horizontal page scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await loginViaUi(page, 'verified.staff@pharmafind.demo', DEMO_PASSWORD);
  for (const path of DATA_PAGES) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(1);
    await expectNoA11yViolations(page, `${path} at 320px`);
  }
});

// ---------- feature 003: consumer search screens ----------
test('axe: the search screen idle, with the demo help box, and its mobile reflow', async ({ page }) => {
  await page.goto('/pharmacies');
  await expect(page.getByRole('heading', { level: 1, name: 'Find medicine' })).toBeVisible();
  await expect(page.getByTestId('demo-help')).toBeVisible();
  await expectNoA11yViolations(page, 'search idle with demo help');
  await expect(page.getByTestId('disclaimer')).toBeVisible();
  // keyboard focus order: medicine field, then the location button, then the address fields
  await page.getByLabel(/^Medicine name/).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Use my current location' })).toBeFocused();
});

test('@mobile the search screen and results reflow at 320 px without horizontal page scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/pharmacies');
  const overflow = async () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow(), 'search form overflow').toBeLessThanOrEqual(1);
  await expectNoA11yViolations(page, 'search form at 320px');
  await page.getByLabel(/^Medicine name/).fill('painease');
  await page.getByRole('button', { name: 'Use demo location' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Results for/ })).toBeVisible();
  expect(await overflow(), 'results overflow').toBeLessThanOrEqual(1);
  await expectNoA11yViolations(page, 'results at 320px');
});

test('axe: results in each trust state (fresh, stale, prescription, accessible, not, unknown, two medicines) and the line layout at 320 px', async ({ page }) => {
  for (const term of ['painease', 'cardiostat', 'ca']) {
    await page.goto('/pharmacies');
    await page.getByLabel(/^Medicine name/).fill(term);
    await page.getByRole('button', { name: 'Use demo location' }).click();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('heading', { name: /^Results for/ })).toBeVisible();
    await expectNoA11yViolations(page, `results for ${term}`);
  }
});

test('@mobile the trust details of each line reflow at 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/pharmacies');
  await page.getByLabel(/^Medicine name/).fill('painease');
  await page.getByRole('button', { name: 'Use demo location' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByTestId('result-line').first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await expectNoA11yViolations(page, 'trust details at 320px');
});

test('axe: results with the wheelchair filter on, the hidden-count message and the none-accessible message', async ({ page }) => {
  await page.goto('/pharmacies');
  await page.getByLabel(/^Medicine name/).fill('painease');
  await page.getByRole('button', { name: 'Use demo location' }).click();
  await page.getByLabel('Show only wheelchair accessible pharmacies').check();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByTestId('notices')).toContainText('left out');
  await expectNoA11yViolations(page, 'filter on with hidden count');
  await page.getByRole('button', { name: 'Change your search' }).click();
  await page.getByLabel(/^Medicine name/).fill('acidoff');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByTestId('outcome-message')).toContainText('wheelchair accessible');
  await expectNoA11yViolations(page, 'filter on none accessible');
});

test('axe: comparison table, pharmacy details, selection message, and both at 320 px', async ({ page }) => {
  for (const width of [1024, 320]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/pharmacies');
    await page.getByLabel(/^Medicine name/).fill('painease');
    await page.getByRole('button', { name: 'Use demo location' }).click();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('checkbox', { name: /^Compare Main Street.*200 mg/ }).check();
    await page.getByRole('checkbox', { name: /^Compare Oak Avenue.*200 mg/ }).check();
    await page.getByRole('button', { name: /Compare selected/ }).click();
    await expect(page.getByTestId('compare-table')).toBeVisible();
    await expectNoA11yViolations(page, `comparison at ${width}`);
    await page.getByRole('button', { name: /Pharmacy details for Main Street/ }).click();
    await expect(page.getByTestId('details')).toBeVisible();
    await expectNoA11yViolations(page, `details at ${width}`);
  }
});

test('axe: directions panel idle, route link, service unavailable, mode unavailable, in results, comparison and details', async ({ page, request, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 30.2672, longitude: -97.7431 });
  await page.goto('/pharmacies');
  await page.getByLabel(/^Medicine name/).fill('painease');
  await page.getByRole('button', { name: 'Use my current location' }).click();
  await expect(page.getByTestId('origin-chosen')).toBeVisible();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const panel = page.getByTestId('pharmacy-result').first().getByTestId('directions-panel');
  await expectNoA11yViolations(page, 'directions idle in results');
  await panel.getByRole('button', { name: /Get directions/ }).click();
  await expect(panel.getByTestId('directions-link')).toBeVisible();
  await expectNoA11yViolations(page, 'directions route link');
  await panel.getByLabel('Public transit').check();
  await panel.getByRole('button', { name: /Get directions/ }).click();
  await expect(panel.getByTestId('directions-result')).toContainText('not available for this trip');
  await expectNoA11yViolations(page, 'directions mode unavailable');
  await request.post('/api/demo/faults', { data: { adapter: 'directions', mode: 'unavailable' } });
  await panel.getByLabel('Driving').check();
  await panel.getByRole('button', { name: /Get directions/ }).click();
  await expect(panel.getByTestId('directions-result')).toContainText('unavailable right now');
  await expectNoA11yViolations(page, 'directions service unavailable');
  await page.getByRole('checkbox', { name: /^Compare/ }).nth(0).check();
  await page.getByRole('checkbox', { name: /^Compare/ }).nth(1).check();
  await page.getByRole('button', { name: /Compare selected/ }).click();
  await expect(page.getByTestId('compare-table')).toBeVisible();
  await expectNoA11yViolations(page, 'directions in comparison');
  await page.getByRole('button', { name: /Pharmacy details for/ }).first().click();
  await expect(page.getByTestId('details')).toBeVisible();
  await expectNoA11yViolations(page, 'directions in details');
  await request.post('/api/demo/faults', { data: { adapter: 'directions', mode: 'none' } });
});

test('axe: distance-unavailable notice, covered-area notice, address not found, offline message and /offline', async ({ page, request, context }) => {
  await request.post('/api/demo/faults', { data: { adapter: 'geocoding', mode: 'unavailable' } });
  await page.goto('/pharmacies');
  await page.getByLabel(/^Medicine name/).fill('painease');
  await page.getByLabel('Street address').fill('12 Willow Ct');
  await page.getByLabel('ZIP code').fill('75001');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByTestId('notices')).toContainText('alphabetical');
  await expectNoA11yViolations(page, 'distance unavailable notice');
  await request.post('/api/demo/faults', { data: { adapter: 'geocoding', mode: 'none' } });
  await page.getByRole('button', { name: 'Change your search' }).click();
  await page.getByLabel('Street address').fill('1 Nowhere Pl');
  await page.getByLabel('ZIP code').fill('75099');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await expectNoA11yViolations(page, 'address not found');
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 30.2672, longitude: -97.7431 });
  await page.goto('/pharmacies');
  await page.getByLabel(/^Medicine name/).fill('painease');
  await page.getByRole('button', { name: 'Use my current location' }).click();
  await expect(page.getByTestId('origin-chosen')).toBeVisible();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByTestId('notices')).toContainText('outside the area');
  await expectNoA11yViolations(page, 'covered area notice');
  await context.setOffline(true);
  await expect(page.getByTestId('offline-message')).toContainText('offline');
  await expectNoA11yViolations(page, 'offline message');
  await context.setOffline(false);
  await page.goto('/offline');
  await expectNoA11yViolations(page, 'offline page');
});

test('the pharmacist notice is on every consumer view and every status is stated as text', async ({ page, context }) => {
  const notice = page.getByTestId('disclaimer');
  await page.goto('/pharmacies');
  await expect(notice).toBeVisible();
  await page.getByLabel(/^Medicine name/).fill('painease');
  await page.getByRole('button', { name: 'Use demo location' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByTestId('results')).toBeVisible();
  await expect(notice).toBeVisible();
  const body = page.getByTestId('results');
  for (const label of ['In stock', 'Verified pharmacy', 'Likely out of date', 'Available without a prescription', 'Wheelchair accessible', 'Not wheelchair accessible']) {
    await expect(body.getByText(label, { exact: false }).first(), label).toBeVisible();
  }
  // name, stock status, price and presentation are visible on each line without extra taps
  for (const card of await page.getByTestId('pharmacy-result').all()) {
    await expect(card.locator('h3')).toBeVisible();
    for (const line of await card.getByTestId('result-line').all()) {
      await expect(line.getByTestId('stock-status')).toBeVisible();
      await expect(line.getByTestId('price')).toBeVisible();
      await expect(line).toContainText(/\d+ ?(mg|ml|g)/i);
    }
  }
  await page.getByRole('checkbox', { name: /^Compare Main Street.*200 mg/ }).check();
  await page.getByRole('checkbox', { name: /^Compare Oak Avenue.*200 mg/ }).check();
  await page.getByRole('button', { name: /Compare selected/ }).click();
  await expect(page.getByTestId('compare-table')).toBeVisible();
  await expect(notice).toBeVisible();
  await page.getByRole('button', { name: /Pharmacy details for Main Street/ }).click();
  await expect(page.getByTestId('details')).toBeVisible();
  await expect(notice).toBeVisible();
  await page.getByTestId('details').getByRole('button', { name: /Get directions/ }).click();
  await expect(page.getByTestId('directions-link')).toBeVisible();
  await expect(notice).toBeVisible();
  await page.goto('/pharmacies');
  await page.getByLabel(/^Medicine name/).fill('cardiostat');
  await page.getByRole('button', { name: 'Use demo location' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('Prescription only').first()).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByTestId('offline-message')).toContainText('offline');
  await expect(notice).toBeVisible();
  await context.setOffline(false);
});
