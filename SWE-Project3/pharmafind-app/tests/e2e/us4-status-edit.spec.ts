import path from 'node:path';
import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { DEMO_PASSWORD, loginViaUi, resetDemo, runJobs, setFault, advanceClock } from './helpers';

const license = path.resolve(__dirname, 'fixtures', 'license.pdf');
const licenseBytes = fs.readFileSync(license);
const ORIGIN = { Origin: 'http://localhost:3100' };

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

/** The public search (feature 003) from the demo location: the consumer view of which pharmacies are listed. */
async function publicSearch(request: import('@playwright/test').APIRequestContext) {
  const res = await request.post('/api/public/search', { data: { term: 'painease', origin: { kind: 'coords', lat: 32.8112, lng: -96.7855 } }, headers: ORIGIN });
  return res.json();
}

test('staff see each status in words; a rejected pharmacy shows the reason and can be resubmitted', async ({ page }) => {
  // Rejected: reason shown, resubmit available.
  await loginViaUi(page, 'rejected.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy');
  await expect(page.getByTestId('verification-status')).toContainText('Rejected');
  await expect(page.getByTestId('rejection-reason')).toContainText('could not be confirmed');
  await expectNoA11yViolations(page, 'status rejected');

  await page.getByRole('link', { name: 'Correct details and resubmit' }).press('Enter');
  await expect(page).toHaveURL(/resubmit/);
  await expect(page.getByLabel('Pharmacy name')).toHaveValue('River Road Rx');
  await expectNoA11yViolations(page, 'resubmit form');
  await page.getByLabel('License number').fill('PH-TX-100238');
  await page.getByLabel('License document').setInputFiles(license);
  await page.getByLabel('License number').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/portal\/pharmacy$/);
  await expect(page.getByTestId('verification-status')).toContainText('Pending');
  await expectNoA11yViolations(page, 'status pending after resubmission');
});

test('verified staff: contact edit needs a warning confirmation; accessibility-only change stays live and shows "under review"', async ({ page, request }) => {
  await loginViaUi(page, 'verified.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy');
  await expect(page.getByTestId('verification-status')).toContainText('Verified and live');
  await expectNoA11yViolations(page, 'status verified');

  await page.getByRole('link', { name: 'Edit contact details or accessibility' }).press('Enter');
  await expect(page).toHaveURL(/\/edit/);
  await expectNoA11yViolations(page, 'edit form');

  // Accessibility only: no warning needed.
  await page.getByLabel('Is your pharmacy wheelchair accessible?').selectOption('no');
  await page.getByLabel('Phone number').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/portal\/pharmacy$/);
  await expect(page.getByTestId('verification-status')).toContainText('Verified and live');
  await expect(page.getByTestId('accessibility-under-review')).toContainText('Accessibility change under review');
  await expect(page.getByTestId('accessibility-public')).toContainText('Yes');
  await expectNoA11yViolations(page, 'status with accessibility change under review');
  // The public list still shows the last reviewed value.
  const pub = await publicSearch(request);
  expect(pub.pharmacies.find((p: { name: string }) => p.name === 'Main Street Pharmacy').accessibility.state).toBe('yes');

  // Contact change: warning and explicit confirmation, then hidden and pending.
  await page.goto('/portal/pharmacy/edit');
  await page.getByLabel('Phone number').fill('(214) 555-0777');
  await expect(page.getByText(/sends your pharmacy back to pending review/)).toBeVisible();
  await expectNoA11yViolations(page, 'edit form with warning');
  await page.getByLabel('Phone number').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('error-summary')).toContainText(/understand/i);
  await page.getByLabel('I understand and want to continue').check();
  await page.getByLabel('Phone number').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/portal\/pharmacy$/);
  await expect(page.getByTestId('verification-status')).toContainText('Pending');
  await expect(page.getByTestId('verification-status')).toContainText(/hidden from consumers/);
  const pub2 = await publicSearch(request);
  expect(pub2.pharmacies.map((p: { name: string }) => p.name)).not.toContain('Main Street Pharmacy');
});

test('an administrator reviews an accessibility change: approving publishes the new value', async ({ page, request }) => {
  // Staff submits an accessibility-only change through the API.
  const login = await request.post('/api/auth/login', { data: { email: 'verified.staff@pharmafind.demo', password: DEMO_PASSWORD }, headers: ORIGIN });
  expect(login.ok()).toBeTruthy();
  const patch = await request.patch('/api/pharmacy', { data: { accessibility: 'no' }, headers: ORIGIN });
  expect(patch.ok()).toBeTruthy();
  await request.post('/api/auth/logout', { headers: ORIGIN });

  await loginViaUi(page, 'admin@pharmafind.demo', DEMO_PASSWORD, '/admin/login');
  await page.getByRole('link', { name: /Review Main Street Pharmacy/ }).press('Enter');
  await expect(page.getByTestId('request-status')).toContainText('Wheelchair accessibility change');
  await expect(page.getByTestId('accessibility-review')).toContainText('Current reviewed value: Yes');
  await expect(page.getByTestId('accessibility-review')).toContainText('Requested new value: No');
  await expectNoA11yViolations(page, 'accessibility change review');
  await page.getByRole('radio', { name: 'Approve' }).check();
  await page.getByRole('button', { name: 'Record decision' }).press('Enter');
  await expect(page.getByTestId('decision-done')).toContainText('approved');
  const pub = await publicSearch(request);
  expect(pub.pharmacies.find((p: { name: string }) => p.name === 'Main Street Pharmacy').accessibility.state).toBe('no');
});

test('a pending pharmacy whose address was not confirmed can correct only the address', async ({ page, request }) => {
  await setFault(request, 'geocoding', 'unavailable');
  const login = await request.post('/api/auth/login', { data: { email: 'new.staff@pharmafind.demo', password: DEMO_PASSWORD }, headers: ORIGIN });
  expect(login.ok()).toBeTruthy();
  const reg = await request.post('/api/pharmacy', {
    headers: ORIGIN,
    multipart: {
      name: 'Maple Drive Pharmacy',
      phone: '(214) 555-0199',
      address: JSON.stringify({ line1: '1 Nowhere Pl', city: 'Lakeside', state: 'TX', postalCode: '75099' }),
      licenseNumber: 'PH-TX-100237',
      licenseDocument: { name: 'license.pdf', mimeType: 'application/pdf', buffer: licenseBytes },
    },
  });
  expect(reg.status()).toBe(201);
  await request.post('/api/auth/logout', { headers: ORIGIN });
  await setFault(request, 'geocoding', 'none');
  await advanceClock(request, 16);
  await runJobs(request);

  await loginViaUi(page, 'new.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy');
  await expect(page.getByTestId('location-status')).toContainText('Address not found, please correct it');
  await expectNoA11yViolations(page, 'status with address not found');
  await page.getByRole('link', { name: 'Correct the address' }).press('Enter');
  await expect(page).toHaveURL(/correct-address/);
  await expectNoA11yViolations(page, 'correct address form');
  await page.getByLabel('Street address').fill('1 Nowhere Pl');
  await page.getByLabel('Street address').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('error-summary')).toContainText(/find that address/i);
  await page.getByLabel('Street address').fill('320 Maple Dr');
  await page.getByLabel('City').fill('Lakeside');
  await page.getByLabel('State').fill('TX');
  await page.getByLabel('Postal code').fill('75003');
  await page.getByLabel('Street address').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/portal\/pharmacy$/);
  await expect(page.getByTestId('location-status')).toContainText('Address confirmed');
});
