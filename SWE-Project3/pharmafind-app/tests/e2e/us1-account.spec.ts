import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { codeFor, fillByKeyboard, GOOD_PASSWORD, resetDemo } from './helpers';

const EMAIL = 'e2e.person@example.com';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

test('staff can sign up, confirm the email, log in, log out and reset the password (keyboard only)', async ({ page, request }) => {
  await page.goto('/portal/signup');
  await expect(page).toHaveTitle(/Create a pharmacy staff account/);
  await expectNoA11yViolations(page, 'signup');

  // Validation errors are announced and name the field in text.
  await page.getByLabel('Email address').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('error-summary')).toBeVisible();
  await expect(page.getByTestId('error-summary')).toBeFocused();
  await expectNoA11yViolations(page, 'signup with errors');

  await fillByKeyboard(page, 'Email address', [EMAIL, GOOD_PASSWORD]);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/portal\/confirm-email\?email=/);
  await expectNoA11yViolations(page, 'confirm email');

  // Wrong code first.
  await fillByKeyboard(page, '6-digit code', ['000000']);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('error-summary')).toContainText(/wrong|expired|used/i);

  const code = await codeFor(request, EMAIL);
  await page.getByLabel('6-digit code').fill(code);
  await page.keyboard.press('Enter');
  await expect(page.getByText('Your email is confirmed.')).toBeVisible();
  await expectNoA11yViolations(page, 'email confirmed');

  await page.goto('/portal/login');
  await expectNoA11yViolations(page, 'login');
  await fillByKeyboard(page, 'Email address', [EMAIL, 'Wrong-Pass1!']);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('error-summary')).toContainText('not correct');
  await page.getByLabel('Password').fill(GOOD_PASSWORD);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /Log out/ })).toBeVisible();

  await page.getByRole('button', { name: /Log out/ }).press('Enter');
  await expect(page.getByRole('link', { name: 'Pharmacy staff log in' })).toBeVisible();

  // Password reset.
  await page.goto('/portal/forgot-password');
  await expectNoA11yViolations(page, 'forgot password');
  await fillByKeyboard(page, 'Email address', [EMAIL]);
  await page.keyboard.press('Enter');
  await expect(page.getByText(/we sent a 6-digit code/)).toBeVisible();
  await page.getByRole('link', { name: 'Enter the code' }).press('Enter');
  await expect(page).toHaveURL(/reset-password/);
  await expectNoA11yViolations(page, 'reset password');
  const resetCode = await codeFor(request, EMAIL);
  await page.getByLabel('6-digit code').fill(resetCode);
  await page.getByLabel('New password').fill('weak');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('error-summary')).toBeVisible();
  await page.getByLabel('New password').fill('Brand-New1!');
  await page.keyboard.press('Enter');
  await expect(page.getByText(/Your password was changed/)).toBeVisible();

  await page.goto('/portal/login');
  await fillByKeyboard(page, 'Email address', [EMAIL, GOOD_PASSWORD]);
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('error-summary')).toBeVisible();
  await page.getByLabel('Password').fill('Brand-New1!');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /Log out/ })).toBeVisible();
});

test('@mobile sign-up page reflows without horizontal scrolling at a narrow width', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/portal/signup');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test('demo pages work and the persistent pharmacist notice is on every page', async ({ page }) => {
  for (const path of ['/', '/demo', '/demo/mailbox', '/portal/login']) {
    await page.goto(path);
    await expect(page.getByTestId('disclaimer')).toContainText(/consult a pharmacist/i);
  }
  await page.goto('/demo');
  await expectNoA11yViolations(page, 'demo controls');
  await page.goto('/demo/mailbox');
  await expectNoA11yViolations(page, 'demo mailbox');
});
