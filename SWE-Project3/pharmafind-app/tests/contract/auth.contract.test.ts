import { beforeEach, describe, expect, it } from 'vitest';
import { POST as signup } from '@/app/api/auth/signup/route';
import { POST as confirmEmail } from '@/app/api/auth/confirm-email/route';
import { POST as resendCode } from '@/app/api/auth/resend-code/route';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as logout } from '@/app/api/auth/logout/route';
import { GET as session } from '@/app/api/auth/session/route';
import { POST as resetRequest } from '@/app/api/auth/password-reset/request/route';
import { POST as resetConfirm } from '@/app/api/auth/password-reset/confirm/route';
import { SEED_ACCOUNTS } from '@/data/db/seed';
import { GOOD_PASSWORD } from '../helpers/fixtures';
import { body, getRequest, jsonRequest, sessionCookieFrom } from '../helpers/request-builder';
import { createTestContainer, installContainer, latestCode } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;

beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

const EMAIL = 'new.person@example.com';
type ErrBody = { error: { code: string; message: string; fields?: Record<string, string> } };

async function signUpAndConfirm(email = EMAIL, password = GOOD_PASSWORD) {
  expect((await signup(jsonRequest('POST', '/api/auth/signup', { email, password }))).status).toBe(201);
  const code = latestCode(c, email);
  expect(code).toMatch(/^\d{6}$/);
  expect((await confirmEmail(jsonRequest('POST', '/api/auth/confirm-email', { email, code }))).status).toBe(200);
}

async function loginAs(email: string, password: string) {
  return login(jsonRequest('POST', '/api/auth/login', { email, password }));
}

describe('POST /api/auth/signup', () => {
  it('rejects missing, malformed and weak input with per-field 422 messages', async () => {
    const r1 = await signup(jsonRequest('POST', '/api/auth/signup', {}));
    expect(r1.status).toBe(422);
    const b1 = await body<ErrBody>(r1);
    expect(b1.error.fields).toHaveProperty('email');
    expect(b1.error.fields).toHaveProperty('password');

    const r2 = await signup(jsonRequest('POST', '/api/auth/signup', { email: 'nope', password: 'weak' }));
    expect(r2.status).toBe(422);
    expect(Object.keys((await body<ErrBody>(r2)).error.fields ?? {})).toEqual(expect.arrayContaining(['email', 'password']));
  });

  it.each([['abcdefg1!'], ['Abcdefgh!'], ['Abcdefg12'], ['Abcde1!']])('rejects password %s', async (pw) => {
    const r = await signup(jsonRequest('POST', '/api/auth/signup', { email: EMAIL, password: pw }));
    expect(r.status).toBe(422);
  });

  it('ignores no role field: extra fields (such as role) are rejected and sign-up only ever creates staff (FR-008)', async () => {
    const r = await signup(jsonRequest('POST', '/api/auth/signup', { email: EMAIL, password: GOOD_PASSWORD, role: 'admin' }));
    expect(r.status).toBe(422);
    await signUpAndConfirm('plain@example.com');
    expect((await c.db.accounts.findByEmail('plain@example.com'))?.role).toBe('staff');
  });

  it('rejects invalid JSON, wrong content type and cross-origin requests', async () => {
    const bad = new Request('http://localhost:3000/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3000' }, body: '{nope' });
    expect((await signup(bad)).status).toBe(422);
    const text = new Request('http://localhost:3000/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: 'http://localhost:3000' }, body: 'x' });
    expect((await signup(text)).status).toBe(415);
    const cross = jsonRequest('POST', '/api/auth/signup', { email: EMAIL, password: GOOD_PASSWORD }, { origin: 'https://evil.example' });
    expect((await signup(cross)).status).toBe(403);
  });

  it('creates an unconfirmed account, emails a code, and refuses login until confirmed', async () => {
    const res = await signup(jsonRequest('POST', '/api/auth/signup', { email: EMAIL, password: GOOD_PASSWORD }));
    expect(res.status).toBe(201);
    expect(res.headers.get('x-request-id')).toBeTruthy();
    expect(latestCode(c, EMAIL)).toMatch(/^\d{6}$/);
    expect((await loginAs(EMAIL, GOOD_PASSWORD)).status).toBe(401);
  });

  it('refuses an email that already has a confirmed account (409) without exposing details', async () => {
    const r = await signup(jsonRequest('POST', '/api/auth/signup', { email: SEED_ACCOUNTS.verifiedStaff, password: GOOD_PASSWORD }));
    expect(r.status).toBe(409);
    const b = await body<ErrBody>(r);
    expect(b.error.code).toBe('email_taken');
    expect(JSON.stringify(b)).not.toMatch(/pharmacy|account id|acc_/i);
  });

  it('rate limits repeated sign-ups (429 with Retry-After)', async () => {
    const small = await createTestContainer({ config: { rateLimit: { windowSeconds: 600, signup: 2, codeRequest: 50, codeGuess: 100, login: 100 } } });
    installContainer(small);
    for (let i = 0; i < 2; i++) await signup(jsonRequest('POST', '/api/auth/signup', { email: 'rate@example.com', password: GOOD_PASSWORD }));
    const r = await signup(jsonRequest('POST', '/api/auth/signup', { email: 'rate@example.com', password: GOOD_PASSWORD }));
    expect(r.status).toBe(429);
    expect(r.headers.get('retry-after')).toBeTruthy();
  });
});

describe('POST /api/auth/confirm-email and resend-code', () => {
  it('rejects a wrong code (400) and a malformed one (422), then accepts the right one', async () => {
    await signup(jsonRequest('POST', '/api/auth/signup', { email: EMAIL, password: GOOD_PASSWORD }));
    const real = latestCode(c, EMAIL) as string;
    const wrong = real === '000000' ? '000001' : '000000';
    expect((await confirmEmail(jsonRequest('POST', '/api/auth/confirm-email', { email: EMAIL, code: wrong }))).status).toBe(400);
    expect((await confirmEmail(jsonRequest('POST', '/api/auth/confirm-email', { email: EMAIL, code: '12' }))).status).toBe(422);
    expect((await confirmEmail(jsonRequest('POST', '/api/auth/confirm-email', { email: EMAIL, code: real }))).status).toBe(200);
    // single use
    expect((await confirmEmail(jsonRequest('POST', '/api/auth/confirm-email', { email: EMAIL, code: real }))).status).toBe(400);
  });

  it('unknown email gives the same 400 as a wrong code', async () => {
    const r = await confirmEmail(jsonRequest('POST', '/api/auth/confirm-email', { email: 'ghost@example.com', code: '123456' }));
    expect(r.status).toBe(400);
  });

  it('resend-code answers 202 for unknown emails without sending mail, and validates the purpose', async () => {
    const before = c.email.mailbox().length;
    expect((await resendCode(jsonRequest('POST', '/api/auth/resend-code', { email: 'ghost@example.com', purpose: 'confirm_email' }))).status).toBe(202);
    expect(c.email.mailbox().length).toBe(before);
    expect((await resendCode(jsonRequest('POST', '/api/auth/resend-code', { email: EMAIL, purpose: 'other' }))).status).toBe(422);
  });

  it('resend-code replaces the earlier code', async () => {
    await signup(jsonRequest('POST', '/api/auth/signup', { email: EMAIL, password: GOOD_PASSWORD }));
    const first = latestCode(c, EMAIL) as string;
    expect((await resendCode(jsonRequest('POST', '/api/auth/resend-code', { email: EMAIL, purpose: 'confirm_email' }))).status).toBe(202);
    const second = latestCode(c, EMAIL) as string;
    if (first !== second) {
      expect((await confirmEmail(jsonRequest('POST', '/api/auth/confirm-email', { email: EMAIL, code: first }))).status).toBe(400);
    }
    expect((await confirmEmail(jsonRequest('POST', '/api/auth/confirm-email', { email: EMAIL, code: second }))).status).toBe(200);
  });
});

describe('POST /api/auth/login, logout and GET session', () => {
  it('logs in a confirmed account, sets an HttpOnly SameSite cookie and reports the role', async () => {
    await signUpAndConfirm();
    const res = await loginAs(EMAIL, GOOD_PASSWORD);
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    const cookie = sessionCookieFrom(res) as string;
    const s = await session(getRequest('/api/auth/session', { cookie }));
    expect(await body(s)).toEqual({ role: 'staff' });
  });

  it('session is anonymous without a cookie or with a tampered one', async () => {
    expect(await body(await session(getRequest('/api/auth/session')))).toEqual({ role: 'anonymous' });
    expect(await body(await session(getRequest('/api/auth/session', { cookie: 'pf_session=abc.def.ghi' })))).toEqual({ role: 'anonymous' });
  });

  it('gives one generic 401 for wrong password, unknown email and unconfirmed account', async () => {
    await signup(jsonRequest('POST', '/api/auth/signup', { email: EMAIL, password: GOOD_PASSWORD }));
    const unconfirmed = await body<ErrBody>(await loginAs(EMAIL, GOOD_PASSWORD));
    const unknown = await body<ErrBody>(await loginAs('ghost@example.com', GOOD_PASSWORD));
    const wrong = await body<ErrBody>(await loginAs(SEED_ACCOUNTS.verifiedStaff, 'Wrong-Pass1!'));
    expect(unconfirmed.error.message).toBe(unknown.error.message);
    expect(wrong.error.message).toBe(unknown.error.message);
    expect(unknown.error.code).toBe('unauthenticated');
  });

  it('locks the account after five failures, then allows login after the lock expires (FR-006)', async () => {
    const email = SEED_ACCOUNTS.verifiedStaff;
    for (let i = 0; i < 5; i++) expect((await loginAs(email, 'Wrong-Pass1!')).status).toBe(401);
    const locked = await loginAs(email, 'Demo-Pass1!');
    expect(locked.status).toBe(429);
    expect(locked.headers.get('retry-after')).toBeTruthy();
    c.clock.advanceMinutes(16);
    expect((await loginAs(email, 'Demo-Pass1!')).status).toBe(200);
  });

  it('validates login input and logout clears the cookie', async () => {
    expect((await login(jsonRequest('POST', '/api/auth/login', { email: 'x' }))).status).toBe(422);
    const out = await logout(jsonRequest('POST', '/api/auth/logout'));
    expect(out.status).toBe(204);
    expect(out.headers.get('set-cookie')).toMatch(/Max-Age=0/);
  });
});

describe('password reset', () => {
  it('request always answers 202 and only emails real accounts', async () => {
    const before = c.email.mailbox().length;
    expect((await resetRequest(jsonRequest('POST', '/api/auth/password-reset/request', { email: 'ghost@example.com' }))).status).toBe(202);
    expect(c.email.mailbox().length).toBe(before);
    expect((await resetRequest(jsonRequest('POST', '/api/auth/password-reset/request', { email: SEED_ACCOUNTS.verifiedStaff }))).status).toBe(202);
    expect(latestCode(c, SEED_ACCOUNTS.verifiedStaff)).toMatch(/^\d{6}$/);
    expect((await resetRequest(jsonRequest('POST', '/api/auth/password-reset/request', { email: 'bad' }))).status).toBe(422);
  });

  it('confirm validates the new password, sets it, and logs out old sessions', async () => {
    const email = SEED_ACCOUNTS.verifiedStaff;
    const oldLogin = await loginAs(email, 'Demo-Pass1!');
    const oldCookie = sessionCookieFrom(oldLogin) as string;
    await resetRequest(jsonRequest('POST', '/api/auth/password-reset/request', { email }));
    const code = latestCode(c, email) as string;
    const weak = await resetConfirm(jsonRequest('POST', '/api/auth/password-reset/confirm', { email, code, newPassword: 'weak' }));
    expect(weak.status).toBe(422);
    const wrongCode = await resetConfirm(jsonRequest('POST', '/api/auth/password-reset/confirm', { email, code: code === '111111' ? '222222' : '111111', newPassword: 'Brand-New1!' }));
    expect(wrongCode.status).toBe(400);
    const ok = await resetConfirm(jsonRequest('POST', '/api/auth/password-reset/confirm', { email, code, newPassword: 'Brand-New1!' }));
    expect(ok.status).toBe(200);
    expect((await loginAs(email, 'Demo-Pass1!')).status).toBe(401);
    expect((await loginAs(email, 'Brand-New1!')).status).toBe(200);
    expect(await body(await session(getRequest('/api/auth/session', { cookie: oldCookie })))).toEqual({ role: 'anonymous' });
  });
});
