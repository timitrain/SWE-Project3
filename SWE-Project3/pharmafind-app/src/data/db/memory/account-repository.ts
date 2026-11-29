import { conflict, notFound } from '@/shared/errors';
import type { Account } from '../entities';
import type { AccountRepository } from '../ports';
import { clone, type MemoryStore } from './store';

/**
 * In-memory accounts. Enforces: unique case-insensitive email (data-model.md Account.email), one
 * pharmacy per account (data-model.md Account.pharmacyId), and stores expiry / confirmation / session
 * version / lockout counters (data-model.md Account.expiresAt, Account.confirmedAt,
 * Account.sessionVersion, Account.failedLoginCount, Account.lockedUntil) and role (Account.role).
 */
export class MemoryAccountRepository implements AccountRepository {
  constructor(private readonly store: MemoryStore) {}

  async create(account: Account): Promise<Account> {
    const email = account.email.toLowerCase();
    for (const existing of this.store.accounts.values()) {
      if (existing.email.toLowerCase() === email) throw conflict('An account with this email already exists.');
    }
    if (account.pharmacyId) {
      for (const existing of this.store.accounts.values()) {
        if (existing.pharmacyId === account.pharmacyId) throw conflict('That pharmacy is already linked to an account.');
      }
    }
    const row = clone({ ...account, email });
    this.store.accounts.set(row.id, row);
    return clone(row);
  }

  async findByEmail(email: string): Promise<Account | null> {
    const wanted = email.toLowerCase();
    for (const a of this.store.accounts.values()) if (a.email.toLowerCase() === wanted) return clone(a);
    return null;
  }

  async findById(id: string): Promise<Account | null> {
    const a = this.store.accounts.get(id);
    return a ? clone(a) : null;
  }

  async update(id: string, patch: Partial<Omit<Account, 'id'>>): Promise<Account> {
    const current = this.store.accounts.get(id);
    if (!current) throw notFound('Account not found.');
    const next: Account = { ...current, ...clone(patch) };
    if (patch.pharmacyId && patch.pharmacyId !== current.pharmacyId) {
      for (const other of this.store.accounts.values()) {
        if (other.id !== id && other.pharmacyId === patch.pharmacyId) throw conflict('That pharmacy is already linked to an account.');
      }
    }
    this.store.accounts.set(id, next);
    return clone(next);
  }

  async remove(id: string): Promise<void> {
    this.store.accounts.delete(id);
  }

  async listUnconfirmedExpired(now: Date): Promise<Account[]> {
    const out: Account[] = [];
    for (const a of this.store.accounts.values()) {
      if (a.confirmedAt === null && a.expiresAt !== null && a.expiresAt.getTime() <= now.getTime()) out.push(clone(a));
    }
    return out;
  }
}
