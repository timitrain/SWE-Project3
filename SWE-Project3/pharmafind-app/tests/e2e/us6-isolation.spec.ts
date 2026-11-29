import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { DEMO_PASSWORD, loginViaUi, resetDemo } from './helpers';

const ORIGIN = { Origin: 'http://localhost:3100' };

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

test('staff cannot reach another pharmacy\'s document or any administrator page', async ({ page, request }) => {
  // Staff B signs in through the API context; staff A through the browser.
  const loginB = await request.post('/api/auth/login', { data: { email: 'verified2.staff@pharmafind.demo', password: DEMO_PASSWORD }, headers: ORIGIN });
  expect(loginB.ok()).toBeTruthy();
  const bOwn = await (await request.get('/api/pharmacy')).json();
  const docB: string = bOwn.pharmacy.documentId;
  expect(docB).toBeTruthy();

  await loginViaUi(page, 'verified.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy');
  await expect(page.getByRole('heading', { name: 'Main Street Pharmacy' })).toBeVisible();
  await expect(page.getByText('Oak Avenue Drugs')).toHaveCount(0);
  await expectNoA11yViolations(page, 'own pharmacy status (verified)');

  // A tries B's document by ID: plain 404, the same as a document that does not exist.
  const other = await page.request.get(`/api/pharmacy/documents/${docB}`);
  const missing = await page.request.get('/api/pharmacy/documents/doc_doesnotexist');
  expect(other.status()).toBe(404);
  expect(missing.status()).toBe(404);
  expect(await other.json()).toEqual(await missing.json());

  // A's own document downloads.
  const aOwn = await (await page.request.get('/api/pharmacy')).json();
  const own = await page.request.get(`/api/pharmacy/documents/${aOwn.pharmacy.documentId}`);
  expect(own.status()).toBe(200);
  expect(own.headers()['content-disposition']).toMatch(/attachment/);

  // Administrator pages and APIs deny staff in words.
  const adminApi = await page.request.get('/api/admin/requests');
  expect(adminApi.status()).toBe(403);
  await page.goto('/admin/requests');
  await expect(page.getByText('This page is for administrators.')).toBeVisible();
  await expectNoA11yViolations(page, 'admin page denied to staff');
});

test('anonymous visitors are asked to log in on staff pages', async ({ page }) => {
  await page.goto('/portal/pharmacy');
  await expect(page.getByText(/to see your pharmacy/)).toBeVisible();
  await expectNoA11yViolations(page, 'staff page when anonymous');
  await page.goto('/portal/pharmacy/register');
  await expect(page.getByRole('heading', { name: 'Register your pharmacy' })).toBeVisible();
});
