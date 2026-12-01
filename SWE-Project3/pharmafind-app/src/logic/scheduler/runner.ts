import type { JobType, ScheduledJob } from '@/data/db/entities';
import type { JobTable } from '@/data/db/ports';
import { addMinutes, type Clock } from '@/shared/clock';
import type { IdGenerator } from '@/shared/ids';
import type { Logger } from '@/shared/logger';

/**
 * Job runner (plan T062, research R-11). Serverless has no resident worker, so the architecture's
 * "Job Scheduler and Background Worker" is realised as scheduled entry points (Vercel Cron routes and the
 * demo "run jobs now" control) that call this runner. Last and next run are kept in the job table
 * (data-model.md ScheduledJob.type, ScheduledJob.status).
 */
export interface JobDefinition {
  /** Route name, e.g. "purge-unconfirmed-accounts". */
  name: string;
  type: JobType;
  intervalMinutes: number;
  run: () => Promise<Record<string, unknown>>;
  /**
   * Optional: minutes until the next run, chosen from the job's own summary (for example a failed catalog
   * refresh is retried sooner than the next night). Defaults to `intervalMinutes`.
   */
  nextDelayMinutes?: (summary: Record<string, unknown>) => number | undefined;
}

export interface JobResult {
  job: string;
  ok: boolean;
  summary: Record<string, unknown>;
}

export class JobRunner {
  private readonly byName = new Map<string, JobDefinition>();

  constructor(
    private readonly table: JobTable,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly logger: Logger,
    definitions: JobDefinition[],
  ) {
    for (const d of definitions) this.byName.set(d.name, d);
  }

  names(): string[] {
    return [...this.byName.keys()];
  }

  has(name: string): boolean {
    return this.byName.has(name);
  }

  async runJob(name: string): Promise<JobResult> {
    const def = this.byName.get(name);
    if (!def) throw new Error(`Unknown job ${name}`);
    const now = this.clock.now();
    const existing = await this.table.get(def.type);
    const base: ScheduledJob = existing ?? {
      id: this.ids.next('job'),
      type: def.type,
      intervalMinutes: def.intervalMinutes,
      nextRunAt: now,
      lastRunAt: null,
      status: 'idle',
      lastError: null,
    };
    await this.table.upsert({ ...base, status: 'running' });
    try {
      const summary = await def.run();
      const done = this.clock.now();
      const delay = def.nextDelayMinutes?.(summary) ?? def.intervalMinutes;
      await this.table.upsert({ ...base, status: 'idle', lastRunAt: done, nextRunAt: addMinutes(done, delay), lastError: null });
      return { job: name, ok: true, summary };
    } catch (e) {
      const done = this.clock.now();
      this.logger.error('job_failed', { job: name, type: e instanceof Error ? e.name : 'unknown' });
      await this.table.upsert({ ...base, status: 'failed', lastRunAt: done, nextRunAt: addMinutes(done, def.intervalMinutes), lastError: e instanceof Error ? e.name : 'error' });
      return { job: name, ok: false, summary: {} };
    }
  }

  /** Runs every job whose next run time has arrived (jobs never run before are due). */
  async runDue(): Promise<JobResult[]> {
    const now = this.clock.now();
    const out: JobResult[] = [];
    for (const name of this.byName.keys()) {
      const def = this.byName.get(name);
      if (!def) continue;
      const row = await this.table.get(def.type);
      if (!row || row.nextRunAt.getTime() <= now.getTime()) out.push(await this.runJob(name));
    }
    return out;
  }

  async runAll(): Promise<JobResult[]> {
    const out: JobResult[] = [];
    for (const name of this.byName.keys()) out.push(await this.runJob(name));
    return out;
  }
}
