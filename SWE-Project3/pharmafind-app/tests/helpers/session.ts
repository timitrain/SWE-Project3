import { POST as login } from '@/app/api/auth/login/route';
import { SEED_ACCOUNTS } from '@/data/db/seed';
import { jsonRequest, sessionCookieFrom } from './request-builder';

/** Logs in through the real login route and returns the session cookie. */
export async function cookieFor(email: string, password = 'Demo-Pass1!'): Promise<string> {
  const res = await login(jsonRequest('POST', '/api/auth/login', { email, password }));
  const cookie = sessionCookieFrom(res);
  if (!cookie) throw new Error(`Login failed for ${email}: ${res.status}`);
  return cookie;
}

export const staffNew = () => cookieFor(SEED_ACCOUNTS.newStaff);
export const staffPending = () => cookieFor(SEED_ACCOUNTS.pendingStaff);
export const staffVerified = () => cookieFor(SEED_ACCOUNTS.verifiedStaff);
export const staffVerified2 = () => cookieFor(SEED_ACCOUNTS.verifiedStaff2);
export const staffVerified3 = () => cookieFor(SEED_ACCOUNTS.verifiedStaff3);
export const staffVerified4 = () => cookieFor(SEED_ACCOUNTS.verifiedStaff4);
export const staffRejected = () => cookieFor(SEED_ACCOUNTS.rejectedStaff);
export const admin = () => cookieFor(SEED_ACCOUNTS.admin);
