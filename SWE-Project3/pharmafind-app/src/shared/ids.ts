import { randomUUID } from 'node:crypto';

/** Opaque random ID generator (plan T014). */
export interface IdGenerator {
  next(prefix?: string): string;
}

export class RandomIdGenerator implements IdGenerator {
  next(prefix = 'id'): string {
    return `${prefix}_${randomUUID().replace(/-/g, '')}`;
  }
}
