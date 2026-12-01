import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/**
 * Protects a feed access key at rest (FR-012a, research R-07): AES-256-GCM with a key derived from
 * `FEED_SECRET` (HKDF-SHA256) and a random IV per value. The stored value is `iv.tag.ciphertext` in base64.
 * The plain key exists only in memory for the duration of a call and is never logged or returned.
 * Cites data-model.md FeedSettings.credentialCipher and FeedSettings.credentialLast4.
 */
export class FeedCredential {
  private readonly key: Buffer;

  constructor(secret: string) {
    this.key = Buffer.from(hkdfSync('sha256', secret, 'pharmafind-feed-credential', 'feed-credential-v1', 32));
  }

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
  }

  /** Throws when the value was tampered with or encrypted under another secret. */
  decrypt(stored: string): string {
    const [iv, tag, data] = stored.split('.').map((p) => Buffer.from(p, 'base64'));
    if (!iv || !tag || !data) throw new Error('bad credential');
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  }

  /** The last four characters, the only part ever shown again. */
  last4(plain: string): string {
    return plain.slice(-4);
  }
}
