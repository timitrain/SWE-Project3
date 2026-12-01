import { beforeEach, describe, expect, it } from 'vitest';
import { scopeOfStaff } from '../helpers/scenarios';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const ADDR = 'https://pos.demo/feeds/lakeside';
const connect = async (input: { address: string; intervalMinutes: number; credential?: string | null }, staff: 'verifiedStaff' | 'pendingStaff' = 'pendingStaff') =>
  c.feedSettings.connect(await scopeOfStaff(c, staff), input);

describe('feed connection and test (US3, FR-012, FR-013, FR-016)', () => {
  it('a passing test enables and schedules the feed', async () => {
    const r = await connect({ address: ADDR, intervalMinutes: 60 });
    expect(r).toMatchObject({ enabled: true, testOutcome: 'passed' });
    expect(r.state).toMatchObject({ configured: true, enabled: true, testOutcome: 'passed', intervalMinutes: 60, address: ADDR });
    expect(r.state.nextPullAt).not.toBeNull();
    expect(r.state.message).toMatch(/Connected/);
  });

  it('refused, unavailable and slow leave the feed disabled with different messages', async () => {
    const refused = await connect({ address: 'https://pos.demo/feeds/refuses-key', intervalMinutes: 60, credential: 'KEY-1234' });
    expect(refused).toMatchObject({ enabled: false, testOutcome: 'refused' });
    expect(refused.state.message).toMatch(/refused the connection/);
    const silent = await connect({ address: 'https://pos.demo/feeds/never-answers', intervalMinutes: 60 });
    expect(silent).toMatchObject({ enabled: false, testOutcome: 'unavailable' });
    expect(silent.state.message).toMatch(/not a mistake in your details/);
    c.faults.set('pos-feed', 'unavailable');
    expect((await connect({ address: ADDR, intervalMinutes: 60 })).testOutcome).toBe('unavailable');
    c.faults.set('pos-feed', 'slow');
    const slow = await connect({ address: ADDR, intervalMinutes: 60 });
    expect(slow).toMatchObject({ enabled: false, testOutcome: 'unavailable' });
    expect(slow.state.nextPullAt).toBeNull();
  });

  it('editing re-tests; a failed re-test leaves the feed disabled; disabling stops pulls', async () => {
    await connect({ address: ADDR, intervalMinutes: 60 });
    const failed = await connect({ address: 'https://pos.demo/feeds/never-answers', intervalMinutes: 30 });
    expect(failed.enabled).toBe(false);
    expect(failed.state.address).toBe('https://pos.demo/feeds/never-answers');
    const back = await connect({ address: ADDR, intervalMinutes: 30 });
    expect(back.enabled).toBe(true);
    const scope = await scopeOfStaff(c, 'pendingStaff');
    const off = await c.feedSettings.disable(scope);
    expect(off).toMatchObject({ enabled: false, nextPullAt: null });
    expect((await c.db.unscoped.forActor('system:t').listEnabledFeedsDue(new Date(c.clock.now().getTime() + 1e9))).some((f) => f.pharmacyId === scope.pharmacyId)).toBe(false);
  });

  it('disabling with no feed is a not-found', async () => {
    await expect(c.feedSettings.disable(await scopeOfStaff(c, 'pendingStaff'))).rejects.toMatchObject({ code: 'not_found' });
  });

  it.each([
    ['http://pos.demo/feeds/lakeside', /https:\/\//],
    ['https://user:pw@pos.demo/feeds/lakeside', /user name or password/],
    ['https://localhost/feed', /public internet/],
    ['https://127.0.0.1/feed', /public internet/],
    ['https://10.1.2.3/feed', /public internet/],
    ['https://192.168.0.5/feed', /public internet/],
    ['https://172.20.0.1/feed', /public internet/],
    ['https://169.254.1.1/feed', /public internet/],
    ['https://printer.local/feed', /public internet/],
    ['https://intranet/feed', /public internet/],
    ['https://[::1]/feed', /public internet/],
    ['not a url', /valid web address/],
    ['', /Enter the feed address/],
    [`https://pos.demo/${'a'.repeat(2050)}`, /2,048/],
  ])('rejects the address %j naming the address field', async (address, message) => {
    await expect(connect({ address, intervalMinutes: 60 })).rejects.toMatchObject({ code: 'validation', fields: { address: expect.stringMatching(message) } });
  });

  it.each([14, 15, 1440, 1441])('interval boundary %i', async (intervalMinutes) => {
    const ok = intervalMinutes === 15 || intervalMinutes === 1440;
    if (ok) expect((await connect({ address: ADDR, intervalMinutes })).enabled).toBe(true);
    else await expect(connect({ address: ADDR, intervalMinutes })).rejects.toMatchObject({ fields: { intervalMinutes: expect.stringMatching(/15 to 1440/) } });
  });

  it('rejects a fractional interval', async () => {
    await expect(connect({ address: ADDR, intervalMinutes: 60.5 })).rejects.toMatchObject({ code: 'validation' });
  });

  it('the credential is never in API output, logs or error messages; keep, replace and remove work', async () => {
    const secret = 'SUPER-SECRET-KEY-9876';
    const r = await connect({ address: ADDR, intervalMinutes: 60, credential: secret });
    expect(JSON.stringify(r)).not.toContain(secret);
    expect(r.state.credentialHint).toMatch(/9876$/);
    const stored = await c.db.dataAccess.getFeedSettings(await scopeOfStaff(c, 'pendingStaff'));
    expect(stored?.credentialCipher).toBeTruthy();
    expect(JSON.stringify(stored)).not.toContain(secret);
    // omitted: the stored key is kept and still used for the test
    expect((await connect({ address: ADDR, intervalMinutes: 30 })).state.credentialHint).toMatch(/9876$/);
    // refused address with the key: nothing leaks into the message
    const refused = await connect({ address: 'https://pos.demo/feeds/refuses-key', intervalMinutes: 60 });
    expect(JSON.stringify(refused)).not.toContain(secret);
    // removed
    const removed = await connect({ address: ADDR, intervalMinutes: 60, credential: null });
    expect(removed.state.credentialHint).toBeNull();
    c.faults.set('pos-feed', 'unavailable');
    await connect({ address: ADDR, intervalMinutes: 60, credential: secret });
    expect(c.logLines.join('\n')).not.toContain(secret);
  });

  it('feed settings of two pharmacies are separate', async () => {
    await connect({ address: ADDR, intervalMinutes: 60 }, 'pendingStaff');
    const other = await c.feedSettings.get(await scopeOfStaff(c, 'verifiedStaff'));
    expect(other.configured).toBe(false);
    const verified2 = await c.feedSettings.get(await scopeOfStaff(c, 'verifiedStaff2'));
    expect(verified2.configured).toBe(true);
  });
});
