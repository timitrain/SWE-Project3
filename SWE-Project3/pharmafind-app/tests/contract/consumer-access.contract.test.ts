import { beforeEach, describe, expect, it } from 'vitest';
import { GET as adminRequests } from '@/app/api/admin/requests/route';
import { GET as catalogGet } from '@/app/api/catalog/route';
import { DELETE as feedDelete, GET as feedGet, PUT as feedPut } from '@/app/api/pharmacy/feed/route';
import { GET as importsTemplate } from '@/app/api/pharmacy/imports/template/route';
import { POST as importsPost } from '@/app/api/pharmacy/imports/route';
import { GET as dashboardGet } from '@/app/api/pharmacy/dashboard/route';
import { GET as listingsGet } from '@/app/api/pharmacy/listings/route';
import { PUT as listingPut } from '@/app/api/pharmacy/listings/[catalogId]/route';
import { GET as pharmacyGet } from '@/app/api/pharmacy/route';
import { GET as previewGet } from '@/app/api/pharmacy/preview/route';
import { POST as searchPost } from '@/app/api/public/search/route';
import fs from 'node:fs';
import path from 'node:path';
import { formRequest, getRequest, jsonRequest, params } from '../helpers/request-builder';
import { publicPost, searchBody } from '../helpers/public';
import { staffVerified } from '../helpers/session';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

describe('consumers never reach staff or administrator data or functions (FR-031)', () => {
  it('with no cookie every pharmacy-side, catalog and admin route refuses and returns no data', async () => {
    const calls: Array<[string, Promise<Response>]> = [
      ['GET /api/pharmacy', pharmacyGet(getRequest('/api/pharmacy'))],
      ['GET /api/pharmacy/listings', listingsGet(getRequest('/api/pharmacy/listings'))],
      ['PUT /api/pharmacy/listings/{id}', listingPut(jsonRequest('PUT', '/api/pharmacy/listings/PF-000101', { stock: '1', price: '1.00' }), params({ catalogId: 'PF-000101' }))],
      ['GET /api/pharmacy/dashboard', dashboardGet(getRequest('/api/pharmacy/dashboard'))],
      ['GET /api/pharmacy/preview', previewGet(getRequest('/api/pharmacy/preview'))],
      ['GET /api/pharmacy/feed', feedGet(getRequest('/api/pharmacy/feed'))],
      ['PUT /api/pharmacy/feed', feedPut(jsonRequest('PUT', '/api/pharmacy/feed', { address: 'https://pos.demo/feeds/lakeside', intervalMinutes: 60 }))],
      ['DELETE /api/pharmacy/feed', feedDelete(jsonRequest('DELETE', '/api/pharmacy/feed'))],
      ['POST /api/pharmacy/imports', importsPost(formRequest('POST', '/api/pharmacy/imports', new FormData()))],
      ['GET /api/pharmacy/imports/template', importsTemplate(getRequest('/api/pharmacy/imports/template'))],
      ['GET /api/catalog', catalogGet(getRequest('/api/catalog'))],
      ['GET /api/admin/requests', adminRequests(getRequest('/api/admin/requests'))],
    ];
    for (const [label, p] of calls) {
      const res = await p;
      expect([401, 403, 404], label).toContain(res.status);
      const text = await res.text();
      expect(text, label).not.toMatch(/Main Street|Oak Avenue|license|PH-TX|credential|passwordHash/i);
    }
  });

  it('the public routes return no private field even when a staff cookie is sent', async () => {
    const cookie = await staffVerified();
    const res = await publicPost(searchPost as never, '/api/public/search', searchBody({ term: 'painease' }), { cookie });
    const text = await res.text();
    expect(res.status).toBe(200);
    expect(text).not.toMatch(/PH-TX|license|owner|credential|feedSettings|passwordHash|sessionVersion|claimed|pendingReview/i);
  });

  it('there is no purchase, order or reserve route (FR-032)', () => {
    const root = path.resolve(__dirname, '../../src/app/api');
    const routes: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) walk(full);
        else if (e.name === 'route.ts') routes.push(path.relative(root, full).replace(/\\/g, '/'));
      }
    };
    walk(root);
    expect(routes.filter((r) => /purchase|order|reserve|checkout|cart|basket|buy/i.test(r))).toEqual([]);
    const consumerText = routes.filter((r) => r.startsWith('public/')).map((r) => fs.readFileSync(path.join(root, r), 'utf8')).join('\n');
    expect(consumerText).not.toMatch(/purchase|reserve|checkout/i);
  });
});
