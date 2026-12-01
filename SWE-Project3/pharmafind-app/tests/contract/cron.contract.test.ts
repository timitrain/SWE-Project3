import { beforeEach, describe, expect, it } from 'vitest';
import { GET as cronGet } from '@/app/api/cron/[job]/route';
import { body, getRequest, params } from '../helpers/request-builder';
import { createTestContainer, installContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
  installContainer(c);
});

const call = (job: string, secret: string | null) =>
  cronGet(getRequest(`/api/cron/${job}`, { headers: secret ? { Authorization: `Bearer ${secret}` } : {} }), params({ job }));
const SECRET = 'test-cron-secret';

describe('GET /api/cron/{job} for the feature 002 jobs', () => {
  it.each(['refresh-catalog', 'pull-feeds', 'check-stale-data', 'retry-emails'])('%s needs the bearer secret', async (job) => {
    expect((await call(job, null)).status).toBe(401);
    expect((await call(job, 'wrong-secret')).status).toBe(401);
    const ok = await call(job, SECRET);
    expect(ok.status).toBe(200);
    expect(await body<{ job: string; ok: boolean; summary: Record<string, unknown> }>(ok)).toMatchObject({ job, ok: true });
  });

  it('an unknown job is 404 and the removed processing job does not exist', async () => {
    expect((await call('nope', SECRET)).status).toBe(404);
    expect((await call('process-imports', SECRET)).status).toBe(404);
  });

  it('check-stale-data and retry-emails run through cron: the alert is created and then delivered after an outage', async () => {
    c.faults.set('email', 'unavailable');
    const made = await body<{ summary: { created: number } }>(await call('check-stale-data', SECRET));
    expect(made.summary.created).toBe(1);
    expect(c.email.mailbox().filter((m) => m.kind === 'stale_alert')).toHaveLength(0);
    c.faults.set('email', 'none');
    c.clock.advanceMinutes(6);
    const retried = await body<{ summary: { sent: number } }>(await call('retry-emails', SECRET));
    expect(retried.summary.sent).toBe(1);
    expect(c.email.mailbox().filter((m) => m.kind === 'stale_alert')).toHaveLength(1);
  });

  it('pull-feeds and refresh-catalog report their summaries', async () => {
    const pulled = await body<{ summary: { due: number; succeeded: number } }>(await call('pull-feeds', SECRET));
    expect(pulled.summary).toMatchObject({ due: 1, succeeded: 1 });
    c.drugReference.setVersion(2);
    const refreshed = await body<{ summary: { added: number; discontinued: number } }>(await call('refresh-catalog', SECRET));
    expect(refreshed.summary).toMatchObject({ added: 3, discontinued: 3 });
  });
});
