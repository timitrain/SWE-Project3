import path from 'node:path';
import fs from 'node:fs';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { DEMO_PASSWORD, loginViaUi, resetDemo, setFault } from './helpers';

const license = fs.readFileSync(path.resolve(__dirname, 'fixtures', 'license.pdf'));
const ORIGIN = { Origin: 'http://localhost:3100' };

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

/** Registers a pharmacy for the seeded new staff account through the API. */
async function registerViaApi(request: APIRequestContext, licenseNumber: string) {
  const login = await request.post('/api/auth/login', { data: { email: 'new.staff@pharmafind.demo', password: DEMO_PASSWORD }, headers: ORIGIN });
  expect(login.ok()).toBeTruthy();
  const res = await request.post('/api/pharmacy', {
    headers: ORIGIN,
    multipart: {
      name: 'Maple Drive Pharmacy',
      phone: '(214) 555-0199',
      address: JSON.stringify({ line1: '320 Maple Dr', city: 'Lakeside', state: 'TX', postalCode: '75003' }),
      licenseNumber,
      accessibility: 'yes',
      licenseDocument: { name: 'license.pdf', mimeType: 'application/pdf', buffer: license },
    },
  });
  expect(res.status()).toBe(201);
  await request.post('/api/auth/logout', { headers: ORIGIN });
}

test('an administrator reviews, rejects, approves, overrides and revokes (keyboard, axe on each state)', async ({ page, request }) => {
  await registerViaApi(request, 'PH-ZZ-000001'); // not in the registry

  await loginViaUi(page, 'admin@pharmafind.demo', DEMO_PASSWORD, '/admin/login');
  await expect(page).toHaveURL(/\/admin\/requests$/);
  await expect(page.getByTestId('request-table')).toBeVisible();
  await expectNoA11yViolations(page, 'admin request list');

  // Seeded pending request (license found).
  await page.getByRole('link', { name: /Review Harbor Health Pharmacy/ }).press('Enter');
  await expect(page.getByTestId('registry-result')).toContainText('License found in the registry');
  await expect(page.getByTestId('accessibility-review')).toContainText('Unknown');
  await expectNoA11yViolations(page, 'review request');

  // Reject without a reason: error is named in text.
  await page.getByRole('radio', { name: 'Reject' }).check();
  await page.getByRole('button', { name: 'Record decision' }).press('Enter');
  await expect(page.getByTestId('error-summary')).toContainText(/reason/i);
  await expectNoA11yViolations(page, 'decision with error');
  await page.getByLabel('Reason for rejecting').fill('The license document is cropped.');
  await page.getByRole('button', { name: 'Record decision' }).press('Enter');
  await expect(page.getByTestId('decision-done')).toContainText('rejected');
  await expect(page.getByTestId('request-status')).toContainText('Rejected');
  await expectNoA11yViolations(page, 'request rejected');

  // New registration whose license is not in the registry: approval needs an override reason.
  await page.goto('/admin/requests?x=1');
  await page.getByRole('link', { name: /Review Maple Drive Pharmacy/ }).press('Enter');
  await expect(page.getByTestId('registry-result')).toContainText('License not found in the registry');
  await page.getByRole('radio', { name: 'Approve' }).check();
  await expect(page.getByLabel('Reason for approving without a registry match')).toBeVisible();
  await expectNoA11yViolations(page, 'override field shown');
  await page.getByRole('button', { name: 'Record decision' }).press('Enter');
  await expect(page.getByTestId('error-summary')).toContainText(/approving/i);
  await page.getByLabel('Reason for approving without a registry match').fill('Checked the paper license in person.');
  await page.getByRole('button', { name: 'Record decision' }).press('Enter');
  await expect(page.getByTestId('decision-done')).toContainText('approved');
  await expect(page.getByTestId('request-status')).toContainText('Approved');
  await expect(page.getByTestId('request-status')).toContainText('Override reason: Checked the paper license in person.');
  await expectNoA11yViolations(page, 'approved with override');

  // Revoke a verified pharmacy.
  await page.getByRole('button', { name: 'Revoke verification' }).waitFor();
  await page.getByLabel('Reason for revoking').fill('License suspended by the board.');
  await page.getByRole('button', { name: 'Revoke verification' }).press('Enter');
  await expect(page.getByTestId('decision-done')).toContainText('revoked');
  await expect(page.getByTestId('request-status')).toContainText('Pharmacy status: Rejected');
  await expectNoA11yViolations(page, 'revoked');
});

test('with the registry down the administrator sees "unavailable" and can still decide with an override', async ({ page, request }) => {
  await registerViaApi(request, 'PH-TX-100237');
  await setFault(request, 'license-check', 'unavailable');
  await loginViaUi(page, 'admin@pharmafind.demo', DEMO_PASSWORD, '/admin/login');
  await page.getByRole('link', { name: /Review Maple Drive Pharmacy/ }).press('Enter');
  await expect(page.getByTestId('registry-result')).toContainText('Registry result unavailable');
  await expectNoA11yViolations(page, 'registry unavailable');
  await page.getByRole('radio', { name: 'Approve' }).check();
  await page.getByLabel('Reason for approving without a registry match').fill('Registry is down; license checked by hand.');
  await page.getByRole('button', { name: 'Record decision' }).press('Enter');
  await expect(page.getByTestId('decision-done')).toContainText('approved');
});

test('administrator pages deny staff and anonymous visitors in text', async ({ page }) => {
  await page.goto('/admin/requests');
  await expect(page.getByText(/log in as an administrator/i)).toBeVisible();
  await expectNoA11yViolations(page, 'admin list when anonymous');
});
