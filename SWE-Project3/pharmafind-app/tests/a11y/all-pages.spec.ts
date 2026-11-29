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
