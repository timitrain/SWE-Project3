import type { AuditEntry } from '../entities';
import type { AuditLog } from '../ports';
import { AUDIT_LIMIT, clone, type MemoryStore } from './store';

/** Audit entries (data-model.md AuditEntry fields: id, at, actor, action, targetType, targetId, detail). */
export class MemoryAuditLog implements AuditLog {
  constructor(private readonly store: MemoryStore) {}

  async append(entry: AuditEntry): Promise<void> {
    this.store.audit.push(clone(entry));
    if (this.store.audit.length > AUDIT_LIMIT) this.store.audit.splice(0, this.store.audit.length - AUDIT_LIMIT);
  }

  async list(): Promise<AuditEntry[]> {
    return this.store.audit.map(clone);
  }
}
