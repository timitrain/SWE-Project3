import type { JobType, ScheduledJob } from '../entities';
import type { JobTable } from '../ports';
import { clone, type MemoryStore } from './store';

/** The job table (data-model.md ScheduledJob.type, ScheduledJob.status). */
export class MemoryJobTable implements JobTable {
  constructor(private readonly store: MemoryStore) {}

  async get(type: JobType): Promise<ScheduledJob | null> {
    const j = this.store.jobs.get(type);
    return j ? clone(j) : null;
  }

  async upsert(job: ScheduledJob): Promise<ScheduledJob> {
    this.store.jobs.set(job.type, clone(job));
    return clone(job);
  }

  async list(): Promise<ScheduledJob[]> {
    return [...this.store.jobs.values()].map(clone);
  }
}
