import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { advanceClock, DEMO_PASSWORD, loginViaUi, resetDemo } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

test('the dashboard shows the last update and a text warning once data is more than 24 hours old; the preview follows', async ({ page, request }) => {
  await loginViaUi(page, 'verified.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy/data');
  await expect(page.getByRole('heading', { level: 1, name: 'Data dashboard' })).toBeVisible();
  await expect(page.getByTestId('freshness')).toContainText('Fresh');
  await expect(page.getByTestId('last-update')).toContainText('manual entry');
  await expectNoA11yViolations(page, 'dashboard fresh');

  await advanceClock(request, 25 * 60);
  // the session lasts 2 hours of demo time, so log in again after moving the clock
  await loginViaUi(page, 'verified.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy/data');
  await expect(page.getByTestId('freshness')).toContainText('Out of date');
  await expect(page.getByTestId('freshness-text')).toContainText(/more than 24 hours/);
  await expectNoA11yViolations(page, 'dashboard out of date');

  // keyboard-only: reach the preview link from the dashboard
  await page.getByRole('link', { name: /See how your listings look to consumers/ }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Consumer preview' })).toBeVisible();
  await expect(page.getByTestId('preview-verified')).toContainText('Verified');
  await expect(page.getByTestId('preview-table')).toContainText('Out of stock');
  await expect(page.getByTestId('preview-table')).toContainText('Prescription only');
  await expect(page.getByTestId('preview-table')).toContainText('likely out of date');
  await expectNoA11yViolations(page, 'preview verified stale');
});

test('a pending pharmacy sees that consumers cannot see its listings yet, and why', async ({ page }) => {
  await loginViaUi(page, 'pending.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy/preview');
  await expect(page.getByTestId('not-visible')).toContainText(/Consumers cannot see these listings yet/);
  await expect(page.getByTestId('not-visible')).toContainText(/waiting for an administrator/);
  await expect(page.getByTestId('preview-verified')).toContainText('Not verified');
  await expectNoA11yViolations(page, 'preview not verified');
  await page.goto('/portal/pharmacy/data');
  await expect(page.getByTestId('freshness')).toContainText(/Not verified|Fresh/);
  await expectNoA11yViolations(page, 'dashboard pending');
});
