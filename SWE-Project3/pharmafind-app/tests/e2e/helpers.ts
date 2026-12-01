import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const DEMO_PASSWORD = 'Demo-Pass1!';
export const GOOD_PASSWORD = 'Strong-Pass1!';

/** Reads the newest 6-digit security code emailed to `email` from the demo mailbox API. */
export async function codeFor(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.get('/api/demo/mailbox');
  expect(res.ok()).toBeTruthy();
  const { messages } = (await res.json()) as { messages: Array<{ to: string; body: string; kind: string }> };
  const m = messages.find((x) => x.to.toLowerCase() === email.toLowerCase() && x.kind === 'security_code');
  const code = m ? /\b(\d{6})\b/.exec(m.body)?.[1] : undefined;
  if (!code) throw new Error(`No security code for ${email}`);
  return code;
}

export async function resetDemo(request: APIRequestContext): Promise<void> {
  const res = await request.post('/api/demo/reset', { headers: { Origin: 'http://localhost:3100' } });
  expect(res.status()).toBe(204);
}

export async function setFault(request: APIRequestContext, adapter: string, mode: string): Promise<void> {
  const res = await request.post('/api/demo/faults', { data: { adapter, mode }, headers: { Origin: 'http://localhost:3100' } });
  expect(res.ok()).toBeTruthy();
}

export async function runJobs(request: APIRequestContext): Promise<void> {
  const res = await request.post('/api/demo/jobs/run', { headers: { Origin: 'http://localhost:3100' } });
  expect(res.ok()).toBeTruthy();
}

export async function runJob(request: APIRequestContext, job: string): Promise<void> {
  const res = await request.post('/api/demo/jobs/run', { data: { job }, headers: { Origin: 'http://localhost:3100' } });
  expect(res.ok()).toBeTruthy();
}

export async function setReference(request: APIRequestContext, version: number): Promise<void> {
  const res = await request.post('/api/demo/reference', { data: { version }, headers: { Origin: 'http://localhost:3100' } });
  expect(res.ok()).toBeTruthy();
}

export async function advanceClock(request: APIRequestContext, minutes: number): Promise<void> {
  const res = await request.post('/api/demo/clock', { data: { advanceMinutes: minutes }, headers: { Origin: 'http://localhost:3100' } });
  expect(res.ok()).toBeTruthy();
}

/** Keyboard-only: focus the first field, type, Tab to the next, then press Enter to submit. */
export async function fillByKeyboard(page: Page, firstLabel: string | RegExp, values: string[]): Promise<void> {
  await page.getByLabel(firstLabel).first().focus();
  for (let i = 0; i < values.length; i++) {
    await page.keyboard.type(values[i] ?? '');
    if (i < values.length - 1) await page.keyboard.press('Tab');
  }
}

export async function loginViaUi(page: Page, email: string, password: string, path = '/portal/login'): Promise<void> {
  await page.goto(path);
  await fillByKeyboard(page, 'Email address', [email, password]);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /Log out/ })).toBeVisible();
}

/** Opens the search page, uses the demo location (DEMO_MODE) and searches; waits for the results heading. */
export async function searchDemo(page: Page, term: string): Promise<void> {
  await page.goto('/pharmacies');
  await page.getByLabel(/^Medicine name/).fill(term);
  await page.getByRole('button', { name: 'Use demo location' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Results for/ })).toBeVisible();
}
