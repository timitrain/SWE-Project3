import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

/**
 * scrypt password hashing (plan T037, research R-03): per-user random salt, parameters stored in the
 * hash string, constant-time comparison (data-model.md Account.passwordHash). Format:
 * scrypt$N$r$p$<salt b64>$<hash b64>.
 */
export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, stored: string): Promise<boolean>;
}

const KEY_LEN = 64;
const MAXMEM = 128 * 1024 * 1024;

function derive(password: string, salt: Buffer, N: number, r: number, p: number): Promise<Buffer> {
  const options: ScryptOptions = { N, r, p, maxmem: MAXMEM };
  return new Promise((resolve, reject) => {
    scrypt(password.normalize('NFKC'), salt, KEY_LEN, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export function createPasswordHasher(cost: { N: number; r: number; p: number } = { N: 2 ** 15, r: 8, p: 1 }): PasswordHasher {
  return {
    async hash(password: string): Promise<string> {
      const salt = randomBytes(16);
      const key = await derive(password, salt, cost.N, cost.r, cost.p);
      return ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64'), key.toString('base64')].join('$');
    },
    async verify(password: string, stored: string): Promise<boolean> {
      const parts = stored.split('$');
      if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
      const [, n, r, p, saltB64, hashB64] = parts as [string, string, string, string, string, string];
      const N = Number(n);
      const R = Number(r);
      const P = Number(p);
      if (!Number.isInteger(N) || !Number.isInteger(R) || !Number.isInteger(P)) return false;
      const expected = Buffer.from(hashB64, 'base64');
      const actual = await derive(password, Buffer.from(saltB64, 'base64'), N, R, P);
      return expected.length === actual.length && timingSafeEqual(expected, actual);
    },
  };
}
