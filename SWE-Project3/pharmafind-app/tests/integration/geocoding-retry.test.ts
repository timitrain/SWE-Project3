import { beforeEach, describe, expect, it } from 'vitest';
import { SEED_ACCOUNTS } from '@/data/db/seed';
import { retryGeocoding } from '@/logic/scheduler/jobs/retry-geocoding';
import { PDF_BYTES, KNOWN_ADDRESS, UNKNOWN_ADDRESS } from '../helpers/fixtures';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;
beforeEach(async () => {
  c = await createTestContainer();
});

const file = () => new File([PDF_BYTES as BlobPart], 'license.pdf', { type: 'application/pdf' });
const deps = () => ({ unscoped: c.db.unscoped, geocoder: c.geocoder, clock: c.clock, config: c.config, logger: c.logger });

async function registerWhileGeocodingDown(address: typeof KNOWN_ADDRESS) {
  c.faults.set('geocoding', 'unavailable');
  const account = (await c.db.accounts.findByEmail(SEED_ACCOUNTS.newStaff))!;
  const { pharmacy } = await c.registration.register(account, { name: 'Retry Pharmacy', phone: '(214) 555-0150', address, licenseNumber: 'PH-TX-100237', accessibility: 'unknown' }, await c.documents.prepare(file()));
  return pharmacy;
}

describe('geocoding retry job (FR-011a, FR-011b)', () => {
  it('waits until the retry time, keeps waiting while the service is down, then confirms the location', async () => {
    const p = await registerWhileGeocodingDown(KNOWN_ADDRESS);
    expect(await retryGeocoding(deps())).toEqual({ confirmed: 0, noMatch: 0, stillWaiting: 1 }); // not due yet
    c.clock.advanceMinutes(16);
    expect(await retryGeocoding(deps())).toEqual({ confirmed: 0, noMatch: 0, stillWaiting: 1 }); // due, still down
    c.faults.set('geocoding', 'none');
    expect(await retryGeocoding(deps())).toEqual({ confirmed: 0, noMatch: 0, stillWaiting: 1 }); // retry time moved forward
    c.clock.advanceMinutes(16);
    expect(await retryGeocoding(deps())).toEqual({ confirmed: 1, noMatch: 0, stillWaiting: 0 });
    const after = await c.db.unscoped.forActor('admin:test').getPharmacy(p.id);
    expect(after).toMatchObject({ locationStatus: 'confirmed', verificationStatus: 'pending' });
    expect(after?.location).not.toBeNull();
  });

  it('marks "no match" so staff are asked to correct the address, and the pharmacy stays pending', async () => {
    const p = await registerWhileGeocodingDown(UNKNOWN_ADDRESS);
    c.faults.set('geocoding', 'none');
    c.clock.advanceMinutes(16);
    expect(await retryGeocoding(deps())).toEqual({ confirmed: 0, noMatch: 1, stillWaiting: 0 });
    const after = await c.db.unscoped.forActor('admin:test').getPharmacy(p.id);
    expect(after).toMatchObject({ locationStatus: 'no_match', verificationStatus: 'pending', locationRetryAt: null });
    // A pharmacy with no_match is not retried again.
    expect(await retryGeocoding(deps())).toEqual({ confirmed: 0, noMatch: 0, stillWaiting: 0 });
  });

  it('can be run through the scheduler by name and records the run in the job table', async () => {
    await registerWhileGeocodingDown(KNOWN_ADDRESS);
    c.faults.set('geocoding', 'none');
    c.clock.advanceMinutes(16);
    const res = await c.scheduler.runJob('retry-geocoding');
    expect(res).toMatchObject({ ok: true, summary: { confirmed: 1 } });
    const row = await c.db.jobs.get('retry_geocoding');
    expect(row).toMatchObject({ status: 'idle' });
    expect(row?.lastRunAt).not.toBeNull();
  });
});
