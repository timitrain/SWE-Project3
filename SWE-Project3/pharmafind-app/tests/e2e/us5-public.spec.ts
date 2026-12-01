import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { DEMO_PASSWORD, resetDemo, searchDemo } from './helpers';

const ORIGIN = { Origin: 'http://localhost:3100' };

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

test('anonymous visitors find only verified pharmacies in the search results', async ({ page }) => {
  await searchDemo(page, 'painease');
  const results = page.getByTestId('pharmacy-result');
  await expect(results).toHaveCount(4);
  await expect(page.getByRole('heading', { name: 'Harbor Health Pharmacy' })).toHaveCount(0); // pending
  await expect(page.getByText('River Road Rx')).toHaveCount(0); // rejected
  await expect(page.getByTestId('disclaimer')).toContainText(/consult a pharmacist/i);
  await expectNoA11yViolations(page, 'public search results');
});

test('approval makes a pharmacy appear in the results and revocation removes it', async ({ page, request }) => {
  await searchDemo(page, 'calmol');
  await expect(page.getByRole('heading', { name: 'Harbor Health Pharmacy' })).toHaveCount(0);
  const before = await page.getByTestId('pharmacy-result').count();

  const login = await request.post('/api/auth/login', { data: { email: 'admin@pharmafind.demo', password: DEMO_PASSWORD }, headers: ORIGIN });
  expect(login.ok()).toBeTruthy();
  const list = await (await request.get('/api/admin/requests?status=pending')).json();
  const pending = list.requests.find((r: { pharmacyName: string }) => r.pharmacyName === 'Harbor Health Pharmacy');
  const approve = await request.post(`/api/admin/requests/${pending.id}/decision`, { data: { decision: 'approve' }, headers: ORIGIN });
  expect(approve.ok()).toBeTruthy();
  await searchDemo(page, 'calmol');
  await expect(page.getByRole('heading', { name: 'Harbor Health Pharmacy' })).toBeVisible();
  await expect(page.getByTestId('pharmacy-result')).toHaveCount(before + 1);

  const revoke = await request.post(`/api/admin/pharmacies/${pending.pharmacyId}/revoke`, { data: { reason: 'Revoked during the demo.' }, headers: ORIGIN });
  expect(revoke.ok()).toBeTruthy();
  await searchDemo(page, 'calmol');
  await expect(page.getByRole('heading', { name: 'Harbor Health Pharmacy' })).toHaveCount(0);
  await expect(page.getByTestId('pharmacy-result')).toHaveCount(before);
});
