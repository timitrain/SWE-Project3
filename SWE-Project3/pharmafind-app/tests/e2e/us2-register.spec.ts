import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { advanceClock, loginViaUi, resetDemo, runJobs, setFault } from './helpers';

const NEW_STAFF = 'new.staff@pharmafind.demo';
const DEMO_PASSWORD = 'Demo-Pass1!';
const license = path.resolve(__dirname, 'fixtures', 'license.pdf');

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

async function fillRegistration(page: Page, over: { address?: string } = {}) {
  await page.getByLabel('Pharmacy name').fill('Maple Drive Pharmacy');
  await page.getByLabel('Phone number').fill('(214) 555-0199');
  await page.getByLabel('Street address').fill(over.address ?? '320 Maple Dr');
  await page.getByLabel('City').fill('Lakeside');
  await page.getByLabel('State').fill('TX');
  await page.getByLabel('Postal code').fill('75003');
  await page.getByLabel('License number').fill('PH-TX-100237');
  await page.getByLabel('Is your pharmacy wheelchair accessible?').selectOption('yes');
  await page.getByLabel('License document').setInputFiles(license);
}

test('staff register a pharmacy and see it pending and hidden (keyboard submit, axe on each state)', async ({ page }) => {
  await loginViaUi(page, NEW_STAFF, DEMO_PASSWORD);
  await expect(page.getByRole('button', { name: /Log out/ })).toBeVisible();
  await page.goto('/portal/pharmacy');
  await expect(page.getByText('You have not registered a pharmacy yet.')).toBeVisible();
  await expectNoA11yViolations(page, 'status without pharmacy');

  await page.getByRole('link', { name: 'Register your pharmacy' }).press('Enter');
  await expect(page).toHaveURL(/\/portal\/pharmacy\/register/);
  await expectNoA11yViolations(page, 'registration form');

  // Empty submit: field errors are named in text and announced.
  await page.getByLabel('Pharmacy name').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('error-summary')).toBeFocused();
  await expect(page.getByTestId('error-summary')).toContainText(/pharmacy name/i);
  await expectNoA11yViolations(page, 'registration form with errors');

  // Unknown address is refused by the server with a message on the address.
  await fillRegistration(page, { address: '1 Nowhere Pl' });
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('error-summary')).toContainText(/find that address/i);

  await page.getByLabel('Street address').fill('320 Maple Dr');
  await page.getByLabel('License number').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/portal\/pharmacy$/);
  await expect(page.getByTestId('verification-status')).toContainText('Pending');
  await expect(page.getByTestId('verification-status')).toContainText(/hidden from consumers/);
  await expect(page.getByTestId('location-status')).toContainText('Address confirmed');
  await expect(page.getByTestId('accessibility-public')).toContainText('No information is shown yet');
  await expectNoA11yViolations(page, 'status pending');
});

test('with the address service down the registration is saved and the address is confirmed later', async ({ page, request }) => {
  await setFault(request, 'geocoding', 'unavailable');
  await loginViaUi(page, NEW_STAFF, DEMO_PASSWORD);
  await page.goto('/portal/pharmacy/register');
  await fillRegistration(page);
  await page.getByLabel('License number').focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/portal\/pharmacy$/);
  await expect(page.getByTestId('location-status')).toContainText('Address still being confirmed');
  await expect(page.getByTestId('verification-status')).toContainText('Pending');
  await expectNoA11yViolations(page, 'status with address still being confirmed');

  await setFault(request, 'geocoding', 'none');
  await advanceClock(request, 16);
  await runJobs(request);
  await page.reload();
  await expect(page.getByTestId('location-status')).toContainText('Address confirmed');
});
