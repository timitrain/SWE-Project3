import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { advanceClock, DEMO_PASSWORD, loginViaUi, resetDemo, runJob, setFault } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

async function connect(page: Page, address: string, interval: string) {
  await page.getByLabel(/^Feed address/).focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.type(address);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Control+A');
  await page.keyboard.type(interval);
  await page.keyboard.press('Enter');
}

test('connect a working feed by keyboard, run the pull job, and see the result on the dashboard; then disable it', async ({ page, request }) => {
  await loginViaUi(page, 'pending.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy/feed');
  await expect(page.getByRole('heading', { level: 1, name: 'Automatic feed' })).toBeVisible();
  await expectNoA11yViolations(page, 'feed not configured');

  await connect(page, 'https://pos.demo/feeds/lakeside', '10');
  await expect(page.getByTestId('error-summary')).toContainText(/15 to 1440/);
  await expectNoA11yViolations(page, 'feed interval error');

  await connect(page, 'https://pos.demo/feeds/lakeside', '60');
  await expect(page.getByTestId('feed-result')).toContainText('Connected');
  await expect(page.getByTestId('feed-state')).toContainText('Connected and enabled');
  await expectNoA11yViolations(page, 'feed connected');

  await runJob(request, 'pull-feeds');
  await page.goto('/portal/pharmacy/data');
  await expect(page.getByTestId('feed-attempt')).toContainText('Succeeded');
  await expect(page.getByTestId('import-feed')).toContainText('Accepted: every row was saved');

  await page.goto('/portal/pharmacy/feed');
  await page.getByRole('button', { name: 'Disable the feed' }).click();
  await expect(page.getByTestId('feed-state')).toContainText('Disabled');
});

test('a feed that refuses or never answers is not enabled and says so in text; unavailable is not an input error', async ({ page }) => {
  await loginViaUi(page, 'pending.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy/feed');
  await connect(page, 'https://pos.demo/feeds/refuses-key', '60');
  await expect(page.getByTestId('feed-result')).toContainText('The feed refused the connection');
  await connect(page, 'https://pos.demo/feeds/never-answers', '60');
  await expect(page.getByTestId('feed-result')).toContainText('connection problem, not a mistake in your details');
  await expect(page.getByTestId('feed-state')).toContainText('Disabled');
  await expectNoA11yViolations(page, 'feed failed test');
});

test('a failing feed keeps the listings and the dashboard shows the failed attempt', async ({ page, request }) => {
  await loginViaUi(page, 'verified2.staff@pharmafind.demo', DEMO_PASSWORD);
  await setFault(request, 'pos-feed', 'unavailable');
  await advanceClock(request, 5);
  await runJob(request, 'pull-feeds');
  await page.goto('/portal/pharmacy/data');
  await expect(page.getByTestId('feed-attempt')).toContainText('Failed');
  await expect(page.getByTestId('import-feed')).toContainText('Failed: nothing was changed');
  await expectNoA11yViolations(page, 'dashboard failed feed');
});
