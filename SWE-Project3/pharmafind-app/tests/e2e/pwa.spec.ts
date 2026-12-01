import { expect, test } from '@playwright/test';

/** PWA checks (plan T115, research R-10): installable manifest, app-shell-only service worker, offline page. */
test('the web app manifest is valid and its icons are served', async ({ request }) => {
  const res = await request.get('/manifest.webmanifest');
  expect(res.ok()).toBeTruthy();
  const m = await res.json();
  expect(m).toMatchObject({ name: 'Pharmafind', start_url: '/pharmacies', display: 'standalone' });
  const sizes = m.icons.map((i: { sizes: string }) => i.sizes);
  expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
  expect(m.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
  for (const icon of m.icons as Array<{ src: string; type: string }>) {
    const r = await request.get(icon.src);
    expect(r.status(), icon.src).toBe(200);
    expect(r.headers()['content-type']).toContain('image/png');
  }
});

test('the service worker is served without caching and never handles API traffic', async ({ request }) => {
  const res = await request.get('/sw.js');
  expect(res.ok()).toBeTruthy();
  expect(res.headers()['cache-control']).toMatch(/no-cache/);
  const source = await res.text();
  expect(source).toMatch(/startsWith\('\/api\/'\)\)\s*return/);
});

test('offline: navigations show only the offline page, and no API response or page data is cached', async ({ page, context }) => {
  await page.goto('/pharmacies');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload(); // now controlled by the service worker
  await page.evaluate(async () => {
    await fetch('/api/auth/session');
    await fetch('/api/public/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ term: 'cetirizine', origin: { kind: 'coords', lat: 32.8112, lng: -96.7855 } }) });
  });

  // Nothing from /api/ and no HTML page is in any cache.
  const cached = await page.evaluate(async () => {
    const out: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const req of await cache.keys()) out.push(new URL(req.url).pathname);
    }
    return out;
  });
  expect(cached.filter((p) => p.startsWith('/api/'))).toEqual([]);
  expect(cached).not.toContain('/pharmacies');
  expect(cached).not.toContain('/portal/pharmacy');
  expect(cached).toContain('/offline.html');

  await context.setOffline(true);
  await page.goto('/pharmacies');
  await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
  await expect(page.getByText('Main Street Pharmacy')).toHaveCount(0);
  await page.goto('/portal/pharmacy');
  await expect(page.getByRole('heading', { name: 'You are offline' })).toBeVisible();
  await expect(page.getByText(/No saved information is shown/)).toBeVisible();
  await expect(page.getByText('Main Street Pharmacy')).toHaveCount(0);
  await context.setOffline(false);
});
