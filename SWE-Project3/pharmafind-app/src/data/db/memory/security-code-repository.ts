import { notFound } from '@/shared/errors';
import type { CodePurpose, SecurityCode } from '../entities';
import type { SecurityCodeRepository } from '../ports';
import { clone, type MemoryStore } from './store';

/**
 * In-memory security codes. Stores only the keyed hash (data-model.md SecurityCode.codeHash), the
 * purpose (SecurityCode.purpose), expiry (SecurityCode.expiresAt), single use (SecurityCode.usedAt),
 * invalidation of older codes (SecurityCode.invalidatedAt) and failed guesses
 * (SecurityCode.failedAttempts, which burns the code after the configured limit).
 */
export class MemorySecurityCodeRepository implements SecurityCodeRepository {
  constructor(private readonly store: MemoryStore) {}

  async create(code: SecurityCode): Promise<SecurityCode> {
    this.store.codes.set(code.id, clone(code));
    return clone(code);
  }

  async findById(id: string): Promise<SecurityCode | null> {
    const c = this.store.codes.get(id);
    return c ? clone(c) : null;
  }

  async latestActive(accountId: string, purpose: CodePurpose): Promise<SecurityCode | null> {
    let best: SecurityCode | null = null;
    for (const c of this.store.codes.values()) {
      if (c.accountId !== accountId || c.purpose !== purpose) continue;
      if (c.usedAt !== null || c.invalidatedAt !== null) continue;
      if (!best || c.createdAt.getTime() >= best.createdAt.getTime()) best = c;
    }
    return best ? clone(best) : null;
  }

  async update(id: string, patch: Partial<Omit<SecurityCode, 'id'>>): Promise<SecurityCode> {
    const current = this.store.codes.get(id);
    if (!current) throw notFound('Code not found.');
    const next = { ...current, ...clone(patch) };
    this.store.codes.set(id, next);
    return clone(next);
  }

  async invalidateActive(accountId: string, purpose: CodePurpose, at: Date): Promise<void> {
    for (const c of this.store.codes.values()) {
      if (c.accountId === accountId && c.purpose === purpose && c.usedAt === null && c.invalidatedAt === null) {
        c.invalidatedAt = at;
      }
    }
  }

  async removeForAccount(accountId: string): Promise<void> {
    for (const [id, c] of this.store.codes) if (c.accountId === accountId) this.store.codes.delete(id);
  }
}
