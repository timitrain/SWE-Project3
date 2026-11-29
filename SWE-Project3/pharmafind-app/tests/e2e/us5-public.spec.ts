import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { DEMO_PASSWORD, resetDemo } from './helpers';

const ORIGIN = { Origin: 'http://localhost:3100' };

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

test('anonymous visitors see only verified pharmacies, with badge text and accessibility in words', async ({ page }) => {
  await page.goto('/pharmacies');
  await expect(page).toHaveTitle(/Verified pharmacies/);
  const items = page.getByTestId('pharmacy-item');
  await expect(items).toHaveCount(2);
  await expect(page.getByText('Harbor Health Pharmacy')).toHaveCount(0);
  await expect(page.getByText('River Road Rx')).toHaveCount(0);
  await expect(page.getByTestId('verified-badge').first()).toHaveText('Verified pharmacy');
  await expect(page.getByTestId('accessibility-text').first()).toContainText('Wheelchair accessible:');
  await expect(page.getByTestId('disclaimer')).toContainText(/consult a pharmacist/i);
  await expectNoA11yViolations(page, 'public pharmacy list');
});

test('approval makes a pharmacy appear and revocation removes it', async ({ page, request }) => {
  const login = await request.post('/api/auth/login', { data: { email: 'admin@pharmafind.demo', password: DEMO_PASSWORD }, headers: ORIGIN });
  expect(login.ok()).toBeTruthy();
  const list = await (await request.get('/api/admin/requests?status=pending')).json();
  const pending = list.requests[0];
  const approve = await request.post(`/api/admin/requests/${pending.id}/decision`, { data: { decision: 'approve' }, headers: ORIGIN });
  expect(approve.ok()).toBeTruthy();
  await page.goto('/pharmacies');
  await expect(page.getByText('Harbor Health Pharmacy')).toBeVisible();
  await expect(page.getByTestId('pharmacy-item')).toHaveCount(3);

  const revoke = await request.post(`/api/admin/pharmacies/${pending.pharmacyId}/revoke`, { data: { reason: 'Revoked during the demo.' }, headers: ORIGIN });
  expect(revoke.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByText('Harbor Health Pharmacy')).toHaveCount(0);
});
