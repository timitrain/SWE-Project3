import { describe, expect, it } from 'vitest';
import { MemoryJobTable } from '@/data/db/memory/job-table';
import { MemoryStore } from '@/data/db/memory/store';
import { JobRunner } from '@/logic/scheduler/runner';
import { DemoClock } from '@/shared/clock';
import { RandomIdGenerator } from '@/shared/ids';
import { createMemoryLogger } from '@/shared/logger';

describe('job runner nextDelayMinutes', () => {
  const setup = (summary: Record<string, unknown>, withHook = true) => {
    const clock = new DemoClock(new Date('2026-11-29T03:00:00Z'));
    const table = new MemoryJobTable(new MemoryStore());
    const { logger } = createMemoryLogger();
    const runner = new JobRunner(table, clock, new RandomIdGenerator(), logger, [
      {
        name: 'refresh-catalog',
        type: 'refresh_catalog',
        intervalMinutes: 1440,
        run: async () => summary,
        nextDelayMinutes: withHook ? (s) => (s.failed ? 60 : undefined) : undefined,
      },
    ]);
    return { clock, table, runner };
  };

  it('schedules the next run sooner after a failed outcome', async () => {
    const { clock, table, runner } = setup({ failed: true });
    await runner.runJob('refresh-catalog');
    const row = await table.get('refresh_catalog');
    expect(row!.nextRunAt.getTime() - clock.now().getTime()).toBe(60 * 60_000);
  });

  it('uses the normal interval after success, and without the hook', async () => {
    const a = setup({ failed: false });
    await a.runner.runJob('refresh-catalog');
    expect((await a.table.get('refresh_catalog'))!.nextRunAt.getTime() - a.clock.now().getTime()).toBe(1440 * 60_000);
    const b = setup({ failed: true }, false);
    await b.runner.runJob('refresh-catalog');
    expect((await b.table.get('refresh_catalog'))!.nextRunAt.getTime() - b.clock.now().getTime()).toBe(1440 * 60_000);
  });
});
