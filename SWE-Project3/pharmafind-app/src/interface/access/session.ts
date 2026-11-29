import { jwtVerify, SignJWT } from 'jose';
import type { Role } from '@/data/db/entities';

/**
 * Signed session cookie (plan T038, research R-03): `HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS.
 * The token carries only the account ID, the role and the session version (data-model.md
 * Account.sessionVersion, Account.role); the pharmacy is never taken from the token.
 */
export const SESSION_COOKIE = 'pf_session';

export interface SessionClaims {
  accountId: string;
  role: Role;
  sessionVersion: number;
}

export interface SessionTokens {
  sign(claims: SessionClaims, now: Date): Promise<string>;
  verify(token: string, now: Date): Promise<SessionClaims | null>;
  readonly maxAgeSeconds: number;
}

export function createSessionTokens(secret: string, hours: number): SessionTokens {
  const key = new TextEncoder().encode(secret);
  const maxAgeSeconds = Math.round(hours * 3600);
  return {
    maxAgeSeconds,
    async sign(claims, now) {
      const iat = Math.floor(now.getTime() / 1000);
      return new SignJWT({ role: claims.role, sv: claims.sessionVersion })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(claims.accountId)
        .setIssuedAt(iat)
        .setExpirationTime(iat + maxAgeSeconds)
        .sign(key);
    },
    async verify(token, now) {
      try {
        const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'], currentDate: now });
        const role = payload.role;
        const sv = payload.sv;
        if (typeof payload.sub !== 'string' || (role !== 'staff' && role !== 'admin') || typeof sv !== 'number') return null;
        return { accountId: payload.sub, role, sessionVersion: sv };
      } catch {
        return null;
      }
    },
  };
}

export function isSecureRequest(req: Request): boolean {
  const proto = req.headers.get('x-forwarded-proto') ?? new URL(req.url).protocol.replace(':', '');
  return proto === 'https';
}

export function sessionCookieHeader(token: string, maxAgeSeconds: number, secure: boolean): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`;
}

export function clearSessionCookieHeader(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}

export function readSessionCookie(req: Request): string | null {
  const header = req.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === SESSION_COOKIE) return rest.join('=') || null;
  }
  return null;
}
