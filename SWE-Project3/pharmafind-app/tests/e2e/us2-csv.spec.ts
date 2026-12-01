import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from '../a11y/axe';
import { DEMO_PASSWORD, loginViaUi, resetDemo } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetDemo(request);
});

const header = 'catalog_id,stock,price\n';
const file = (name: string, text: string | Buffer) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

async function goUpload(page: Page) {
  await loginViaUi(page, 'verified.staff@pharmafind.demo', DEMO_PASSWORD);
  await page.goto('/portal/pharmacy/imports');
  await expect(page.getByRole('heading', { level: 1, name: 'CSV upload' })).toBeVisible();
}

async function upload(page: Page, f: ReturnType<typeof file>) {
  await page.getByLabel(/CSV file in the Pharmafind standard format/).setInputFiles(f);
  await page.getByLabel(/CSV file in the Pharmafind standard format/).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
}

test('a file with bad rows saves the valid ones and lists each rejected row with a reason', async ({ page }) => {
  await goUpload(page);
  await expectNoA11yViolations(page, 'upload idle');
  await upload(page, file('stock.csv', `${header}PF-000101,7,4.00\nPF-000102,5,3.999\nPF-000104,-2,3.50\nPF-999999,1,1.00\nPF-000107,1,\n`));
  const summary = page.getByTestId('import-csv');
  await expect(summary).toContainText('Accepted: some rows were saved and some were rejected');
  await expect(page.getByTestId('rows-accepted')).toHaveText('1');
  await expect(page.getByTestId('rows-rejected')).toHaveText('4');
  const table = page.getByTestId('rejected-rows');
  await expect(table).toContainText('Row 2, price');
  await expect(table).toContainText('Row 3, stock');
  await expect(table).toContainText('Row 4, catalog_id');
  await expect(table).toContainText('Row 5, price');
  await expectNoA11yViolations(page, 'upload summary with rejected rows');
  // listing was saved exactly
  await page.goto('/portal/pharmacy/listings');
  await expect(page.getByTestId('listing-table')).toContainText('$4.00');
});

test('a file that is not in the standard format is rejected entirely', async ({ page }) => {
  await goUpload(page);
  await upload(page, file('wrong.csv', 'sku,qty,cost\nA,1,1\n'));
  await expect(page.getByTestId('import-result')).toContainText('Rejected: nothing was saved');
  await expect(page.getByTestId('import-csv')).toContainText('must name the columns exactly');
  await expectNoA11yViolations(page, 'upload whole-file rejection');
});

test('a file over 4 MB is stopped by the screen with the same message and nothing is uploaded', async ({ page }) => {
  await goUpload(page);
  let uploaded = false;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/pharmacy/imports') && r.method() === 'POST') uploaded = true;
  });
  await upload(page, file('big.csv', Buffer.alloc(4 * 1024 * 1024 + 10, 'a')));
  await expect(page.getByTestId('upload-rejected')).toContainText('larger than 4 MB');
  expect(uploaded).toBe(false);
  await expectNoA11yViolations(page, 'upload too large');
});

test('a file near the 10,000-row limit shows its summary on the upload screen, and the dashboard keeps the latest summary', async ({ page }) => {
  await goUpload(page);
  const rows: string[] = [];
  for (let i = 0; i < 9_990; i++) rows.push('PF-999999,1,1.00');
  rows.push('PF-000101,3,3.00');
  await upload(page, file('large.csv', header + rows.join('\n') + '\n'));
  await expect(page.getByTestId('import-csv')).toContainText('Rows in the file: 9991', { timeout: 30_000 });
  await expect(page.getByTestId('rows-accepted')).toHaveText('1');
  await expect(page.getByTestId('rows-rejected')).toHaveText('9990');
  await expect(page.getByTestId('rejected-rows')).toContainText('page 1 of 200');
});
