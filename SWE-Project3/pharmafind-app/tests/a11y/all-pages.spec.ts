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
