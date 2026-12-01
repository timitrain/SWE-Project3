import { expect, test } from '@playwright/test';
import { advanceClock, resetDemo, runJob, setFault } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

type Mail = { to: string; kind: string; subject: string; body: string };
const staleMail = async (request: import('@playwright/test').APIRequestContext, to: string) => {
  const { messages } = (await (await request.get('/api/demo/mailbox')).json()) as { messages: Mail[] };
  return messages.filter((m) => m.kind === 'stale_alert' && m.to === to);
};
const OWNER = 'verified2.staff@pharmafind.demo';

test('the stale check sends exactly one email for the seeded stale pharmacy, and none the second time', async ({ request, page }) => {
  await runJob(request, 'check-stale-data');
  const first = await staleMail(request, OWNER);
  expect(first).toHaveLength(1);
  expect(first[0]?.body).toMatch(/out of date/);
  await runJob(request, 'check-stale-data');
  expect(await staleMail(request, OWNER)).toHaveLength(1);
  await page.goto('/demo/mailbox');
  await expect(page.getByText(/out of date/).first()).toBeVisible();
});

test('with the email service down the alert is retried and delivered once after recovery', async ({ request }) => {
  await setFault(request, 'email', 'unavailable');
  await runJob(request, 'check-stale-data');
  expect(await staleMail(request, OWNER)).toHaveLength(0);
  await setFault(request, 'email', 'none');
  await advanceClock(request, 6);
  await runJob(request, 'retry-emails');
  expect(await staleMail(request, OWNER)).toHaveLength(1);
  await advanceClock(request, 6);
  await runJob(request, 'retry-emails');
  expect(await staleMail(request, OWNER)).toHaveLength(1);
});
