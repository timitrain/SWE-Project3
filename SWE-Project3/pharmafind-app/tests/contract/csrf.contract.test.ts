import { beforeEach, describe, expect, it } from 'vitest';
import { POST as signup } from '@/app/api/auth/signup/route';
import { POST as confirmEmail } from '@/app/api/auth/confirm-email/route';
import { POST as resendCode } from '@/app/api/auth/resend-code/route';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as logout } from '@/app/api/auth/logout/route';
import { POST as resetRequest } from '@/app/api/auth/password-reset/request/route';
import { POST as resetConfirm } from '@/app/api/auth/password-reset/confirm/route';
import { POST as pharmacyPost, PATCH as pharmacyPatch } from '@/app/api/pharmacy/route';
import { POST as resubmit } from '@/app/api/pharmacy/resubmit/route';
import { POST as decision } from '@/app/api/admin/requests/[requestId]/decision/route';
import { POST as revoke } from '@/app/api/admin/pharmacies/[pharmacyId]/revoke/route';
import { POST as demoClock } from '@/app/api/demo/clock/route';
import { POST as demoFaults } from '@/app/api/demo/faults/route';
import { POST as demoJobs } from '@/app/api/demo/jobs/run/route';
import { POST as demoReset } from '@/app/api/demo/reset/route';
import { params } from '../helpers/request-builder';
import { createTestContainer, installContainer } from '../helpers/test-container';

/** CSRF defence on every mutating route (plan T116, research R-03): origin check and content type. */
type Handler = (req: Request, ctx?: { params: Promise<Record<string, string>> }) => Promise<Response>;
const JSON_ROUTES: Array<[string, string, string, Handler, Record<string, string>?]> = [
  ['signup', 'POST', '/api/auth/signup', signup as Handler],
  ['confirm-email', 'POST', '/api/auth/confirm-email', confirmEmail as Handler],
  ['resend-code', 'POST', '/api/auth/resend-code', resendCode as Handler],
  ['login', 'POST', '/api/auth/login', login as Handler],
  ['logout', 'POST', '/api/auth/logout', logout as Handler],
  ['password-reset request', 'POST', '/api/auth/password-reset/request', resetRequest as Handler],
  ['password-reset confirm', 'POST', '/api/auth/password-reset/confirm', resetConfirm as Handler],
  ['PATCH pharmacy', 'PATCH', '/api/pharmacy', pharmacyPatch as Handler],
  ['decision', 'POST', '/api/admin/requests/req_x/decision', decision as Handler, { requestId: 'req_x' }],
  ['revoke', 'POST', '/api/admin/pharmacies/ph_x/revoke', revoke as Handler, { pharmacyId: 'ph_x' }],
  ['demo clock', 'POST', '/api/demo/clock', demoClock as Handler],
  ['demo faults', 'POST', '/api/demo/faults', demoFaults as Handler],
  ['demo jobs', 'POST', '/api/demo/jobs/run', demoJobs as Handler],
  ['demo reset', 'POST', '/api/demo/reset', demoReset as Handler],
];
const MULTIPART_ROUTES: Array<[string, string, string, Handler]> = [
  ['POST pharmacy', 'POST', '/api/pharmacy', pharmacyPost as Handler],
  ['resubmit', 'POST', '/api/pharmacy/resubmit', resubmit as Handler],
];

beforeEach(async () => {
  installContainer(await createTestContainer());
});

const req = (method: string, path: string, headers: Record<string, string>, body = '{}') =>
  new Request(`http://localhost:3000${path}`, { method, headers: { Host: 'localhost:3000', ...headers }, body });

describe('every mutating route rejects cross-site and mistyped requests', () => {
  it.each([...JSON_ROUTES, ...MULTIPART_ROUTES])('%s: a cross-origin request gets 403', async (_n, method, path, handler, p) => {
    const res = await handler(req(method, path, { Origin: 'https://evil.example', 'Content-Type': 'application/json' }), p ? params(p) : undefined);
    expect(res.status).toBe(403);
  });

  it.each([...JSON_ROUTES, ...MULTIPART_ROUTES])('%s: Sec-Fetch-Site cross-site without an Origin gets 403', async (_n, method, path, handler, p) => {
    const res = await handler(req(method, path, { 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'application/json' }), p ? params(p) : undefined);
    expect(res.status).toBe(403);
  });

  it.each([...JSON_ROUTES, ...MULTIPART_ROUTES])('%s: a text/plain body gets 415', async (_n, method, path, handler, p) => {
    const res = await handler(req(method, path, { Origin: 'http://localhost:3000', 'Content-Type': 'text/plain' }, 'x'), p ? params(p) : undefined);
    expect(res.status).toBe(415);
  });

  it.each(MULTIPART_ROUTES)('%s: a JSON body gets 415', async (_n, method, path, handler) => {
    const res = await handler(req(method, path, { Origin: 'http://localhost:3000', 'Content-Type': 'application/json' }));
    expect(res.status).toBe(415);
  });

  it('a same-origin JSON request passes the checks (and reaches validation)', async () => {
    const res = await signup(req('POST', '/api/auth/signup', { Origin: 'http://localhost:3000', 'Content-Type': 'application/json' }));
    expect(res.status).toBe(422);
  });

  it('forwarded-host deployments (such as Vercel) are accepted when the Origin matches', async () => {
    const res = await signup(
      new Request('http://internal:3000/api/auth/signup', {
        method: 'POST',
        headers: { Origin: 'https://pharmafind.example', 'X-Forwarded-Host': 'pharmafind.example', 'X-Forwarded-Proto': 'https', 'Content-Type': 'application/json' },
        body: '{}',
      }),
    );
    expect(res.status).toBe(422);
  });

  it('the session cookie is SameSite=Lax and HttpOnly, Secure over HTTPS', async () => {
    const c = await createTestContainer();
    installContainer(c);
    const res = await login(
      new Request('https://pharmafind.example/api/auth/login', {
        method: 'POST',
        headers: { Origin: 'https://pharmafind.example', 'Content-Type': 'application/json', 'X-Forwarded-Proto': 'https', 'X-Forwarded-Host': 'pharmafind.example' },
        body: JSON.stringify({ email: 'verified.staff@pharmafind.demo', password: 'Demo-Pass1!' }),
      }),
    );
    expect(res.status).toBe(200);
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Secure/);
  });
});
