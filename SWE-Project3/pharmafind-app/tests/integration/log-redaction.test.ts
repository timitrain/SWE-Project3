import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as signup } from '@/app/api/auth/signup/route';
import { POST as confirmEmail } from '@/app/api/auth/confirm-email/route';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as resetRequest } from '@/app/api/auth/password-reset/request/route';
import { POST as resetConfirm } from '@/app/api/auth/password-reset/confirm/route';
import { POST as pharmacyPost } from '@/app/api/pharmacy/route';
import { GOOD_PASSWORD, registrationForm } from '../helpers/fixtures';
import { formRequest, jsonRequest, sessionCookieFrom } from '../helpers/request-builder';
import { seededPending } from '../helpers/scenarios';
import { createTestContainer, installContainer, latestCode } from '../helpers/test-container';

/** FR-009 and constitution Principle IV: no password, code, token or email body ever reaches a log line. */
let c: Awaited<ReturnType<typeof createTestContainer>>;
let stdout: string[];

beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
  stdout = [];
  vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Uint8Array) => {
    stdout.push(String(chunk));
    return true;
  }) as typeof process.stdout.write);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('log redaction across the main flows', () => {
  it('logs never contain passwords, security codes, session tokens or email bodies', async () => {
    const email = 'redact@example.com';
    const secrets: string[] = [GOOD_PASSWORD, 'Brand-New1!', 'Wrong-Pass1!'];

    // sign-up with the email service down, then recovery (exercises adapter failure logging)
    c.faults.set('email', 'unavailable');
    await signup(jsonRequest('POST', '/api/auth/signup', { email, password: GOOD_PASSWORD }));
    c.faults.set('email', 'none');
    c.clock.advanceMinutes(6);
    await c.notifications.retryPending();
    const code = latestCode(c, email);
    if (code) secrets.push(code);
    const confirm = await confirmEmail(jsonRequest('POST', '/api/auth/confirm-email', { email, code: code ?? '000000' }));
    expect(confirm.status).toBe(200);

    await login(jsonRequest('POST', '/api/auth/login', { email, password: 'Wrong-Pass1!' }));
    const ok = await login(jsonRequest('POST', '/api/auth/login', { email, password: GOOD_PASSWORD }));
    const cookie = sessionCookieFrom(ok) as string;
    secrets.push(cookie.split('=')[1] as string);

    await resetRequest(jsonRequest('POST', '/api/auth/password-reset/request', { email }));
    const resetCode = latestCode(c, email) as string;
    secrets.push(resetCode);
    await resetConfirm(jsonRequest('POST', '/api/auth/password-reset/confirm', { email, code: resetCode, newPassword: 'Brand-New1!' }));

    // registration, a failing license check and a decision with an emailed reason
    const newStaff = await login(jsonRequest('POST', '/api/auth/login', { email: 'new.staff@pharmafind.demo', password: 'Demo-Pass1!' }));
    await pharmacyPost(formRequest('POST', '/api/pharmacy', registrationForm(), { cookie: sessionCookieFrom(newStaff) }));
    c.faults.set('license-check', 'unavailable');
    c.faults.set('email', 'unavailable');
    const pending = await seededPending(c);
    await c.verification.open('adm_1', pending.id);
    await c.verification.decide('adm_1', pending.id, { decision: 'reject', reason: 'The scan is unreadable, please resend.' });

    const everything = [...c.logLines, ...stdout].join('\n');
    expect(everything.length).toBeGreaterThan(0); // adapter failures were logged
    for (const secret of secrets) expect(everything, `leaked ${secret}`).not.toContain(secret);
    expect(everything).not.toContain('The scan is unreadable');
    expect(everything).not.toMatch(/Your confirmation code|Use this code|verification code is/i);
    expect(everything).not.toMatch(/\b\d{6}\b/);
  });

  it('adapter failures are logged with only the adapter, operation, failure type and duration', async () => {
    c.faults.set('geocoding', 'unavailable');
    const account = (await c.db.accounts.findByEmail('new.staff@pharmafind.demo'))!;
    const doc = await c.documents.prepare(new File([new TextEncoder().encode('%PDF-1.4 x')], 'l.pdf'));
    await c.registration.register(account, { name: 'Log Test Pharmacy', phone: '(214) 555-0123', address: { line1: '1 Nowhere Pl', city: 'Lakeside', state: 'TX', postalCode: '75099' }, licenseNumber: 'PH-TX-100237', accessibility: 'unknown' }, doc);
    const line = c.logLines.find((l) => l.includes('adapter_unavailable'));
    expect(line).toBeDefined();
    const parsed = JSON.parse(line as string) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(['adapter', 'durationMs', 'event', 'failure', 'level', 'operation']);
    expect(c.logLines.join('')).not.toContain('Log Test Pharmacy');
    expect(c.logLines.join('')).not.toContain('Nowhere');
  });
});

describe('feed credential redaction (FR-012a)', () => {
  it('a feed access key never reaches a log line, import summary, error or API response', async () => {
    const { scopeOfStaff } = await import('../helpers/scenarios');
    const { PUT: feedPut } = await import('@/app/api/pharmacy/feed/route');
    const { cookieFor } = await import('../helpers/session');
    const secret = 'LEAK-CANARY-KEY-7788';
    const cookie = await cookieFor('pending.staff@pharmafind.demo');
    const responses: string[] = [];
    for (const address of ['https://pos.demo/feeds/lakeside', 'https://pos.demo/feeds/refuses-key', 'https://pos.demo/feeds/never-answers']) {
      const res = await feedPut(jsonRequest('PUT', '/api/pharmacy/feed', { address, intervalMinutes: 60, credential: secret }, { cookie }));
      responses.push(await res.text());
    }
    // a pull with the key stored, a failing pull, and a pull of non-conforming data
    const scope = await scopeOfStaff(c, 'pendingStaff');
    await c.feedSettings.connect(scope, { address: 'https://pos.demo/feeds/lakeside', intervalMinutes: 60, credential: secret });
    await c.scheduler.runJob('pull-feeds');
    c.faults.set('pos-feed', 'unavailable');
    c.clock.advanceMinutes(61);
    await c.scheduler.runJob('pull-feeds');
    c.faults.set('pos-feed', 'none');
    const stored = await c.db.dataAccess.getFeedSettings(scope);
    const imports = await c.db.dataAccess.latestImports(scope);
    const everything = [...stdout, ...c.logLines, ...responses, JSON.stringify(imports), JSON.stringify(await c.feedSettings.get(scope)), JSON.stringify(await c.dashboard.dashboard(scope)), JSON.stringify(stored)].join(' | ');
    expect(everything).not.toContain(secret);
  });
});
