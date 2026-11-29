import type { Account, Role } from '@/data/db/entities';
import { createPharmacyScope, type AccountRepository, type PharmacyScope } from '@/data/db/ports';
import type { Clock } from '@/shared/clock';
import { forbidden, unauthenticated } from '@/shared/errors';
import { readSessionCookie, type SessionTokens } from './session';

/**
 * Session guards and the ONLY constructor of PharmacyScope (plan T039; architecture test T098).
 * The account is re-read on every request: the session version must match (a password reset logs out
 * all sessions) and the account must be confirmed. The pharmacy is derived from the account's link
 * (data-model.md Account.pharmacyId) and never from the request or the token. Role comes from
 * data-model.md Account.role. 401 when not logged in, 403 for the wrong role.
 */
export class AccessGuards {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly tokens: SessionTokens,
    private readonly clock: Clock,
  ) {}

  /** The logged-in account or null (anonymous). */
  async session(req: Request): Promise<Account | null> {
    const token = readSessionCookie(req);
    if (!token) return null;
    const claims = await this.tokens.verify(token, this.clock.now());
    if (!claims) return null;
    const account = await this.accounts.findById(claims.accountId);
    if (!account) return null;
    if (account.sessionVersion !== claims.sessionVersion) return null;
    if (account.confirmedAt === null) return null;
    if (account.role !== claims.role) return null;
    return account;
  }

  async requireSession(req: Request): Promise<Account> {
    const account = await this.session(req);
    if (!account) throw unauthenticated();
    return account;
  }

  async requireRole(req: Request, role: Role): Promise<Account> {
    const account = await this.requireSession(req);
    if (account.role !== role) throw forbidden();
    return account;
  }

  /** Staff only. `scope` is null while the account has no pharmacy yet. */
  async requireStaff(req: Request): Promise<{ account: Account; scope: PharmacyScope | null }> {
    const account = await this.requireRole(req, 'staff');
    const scope = account.pharmacyId ? createPharmacyScope(account.id, account.pharmacyId) : null;
    return { account, scope };
  }
}
