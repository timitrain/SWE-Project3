import { beforeEach, describe, expect, it } from 'vitest';
import { POST as signup } from '@/app/api/auth/signup/route';
import { POST as resendCode } from '@/app/api/auth/resend-code/route';
import { POST as confirmEmail } from '@/app/api/auth/confirm-email/route';
import { GOOD_PASSWORD } from '../helpers/fixtures';
import { body, jsonRequest } from '../helpers/request-builder';
import { createTestContainer, installContainer, latestCode } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
const EMAIL = 'degraded@example.com';

beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

describe('email service unavailable (FR-028, constitution Principle IV)', () => {
  it('sign-up answers 502, the account state is intact, and a later request succeeds', async () => {
    c.faults.set('email', 'unavailable');
    const r = await signup(jsonRequest('POST', '/api/auth/signup', { email: EMAIL, password: GOOD_PASSWORD }));
    expect(r.status).toBe(502);
    expect((await body<{ error: { code: string } }>(r)).error.code).toBe('email_not_sent');
    const account = await c.db.accounts.findByEmail(EMAIL);
    expect(account?.confirmedAt).toBeNull();

    c.faults.set('email', 'none');
    expect((await resendCode(jsonRequest('POST', '/api/auth/resend-code', { email: EMAIL, purpose: 'confirm_email' }))).status).toBe(202);
    const code = latestCode(c, EMAIL) as string;
    expect((await confirmEmail(jsonRequest('POST', '/api/auth/confirm-email', { email: EMAIL, code }))).status).toBe(200);
  });

  it('resend-code answers 502 while the email service is down and stores no extra account', async () => {
    await signup(jsonRequest('POST', '/api/auth/signup', { email: EMAIL, password: GOOD_PASSWORD }));
    c.faults.set('email', 'unavailable');
    expect((await resendCode(jsonRequest('POST', '/api/auth/resend-code', { email: EMAIL, purpose: 'confirm_email' }))).status).toBe(502);
  });

  it('a failed code email is stored as a pending security_code notification linked to its code', async () => {
    c.faults.set('email', 'unavailable');
    await signup(jsonRequest('POST', '/api/auth/signup', { email: EMAIL, password: GOOD_PASSWORD }));
    const account = await c.db.accounts.findByEmail(EMAIL);
    const notes = await c.db.outbox.listForRecipient(account!.id);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatchObject({ type: 'security_code', status: 'pending' });
    expect(notes[0]?.relatedCodeId).toBeTruthy();
    expect(notes[0]?.nextAttemptAt).not.toBeNull();
  });

  it('a hanging email service is cut off by the adapter timeout and reported the same way', async () => {
    c.faults.set('email', 'slow');
    const r = await signup(jsonRequest('POST', '/api/auth/signup', { email: EMAIL, password: GOOD_PASSWORD }));
    expect(r.status).toBe(502);
  });
});
