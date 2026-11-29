import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SEED_ACCOUNTS } from '@/data/db/seed';
import { createPharmacyScope } from '@/data/db/ports';
import { KNOWN_ADDRESS, PDF_BYTES, UNKNOWN_ADDRESS } from '../helpers/fixtures';
import { createTestContainer } from '../helpers/test-container';

let c: Awaited<ReturnType<typeof createTestContainer>>;

beforeEach(async () => {
  c = await createTestContainer();
});

const file = () => new File([PDF_BYTES as BlobPart], 'license.pdf', { type: 'application/pdf' });
const input = (over: Record<string, unknown> = {}) => ({
  name: 'Maple Drive Pharmacy',
  phone: '(214) 555-0199',
  address: KNOWN_ADDRESS,
  licenseNumber: 'PH-TX-100237',
  accessibility: 'yes' as const,
  ...over,
});
async function newStaff() {
  const account = await c.db.accounts.findByEmail(SEED_ACCOUNTS.newStaff);
  if (!account) throw new Error('seed missing');
  return account;
}

describe('registration service', () => {
  it('saves pending with a registration request and a stored document; the accessibility claim is not reviewed', async () => {
    const account = await newStaff();
    const stored = c.storage.count();
    const doc = await c.documents.prepare(file());
    const { pharmacy, request } = await c.registration.register(account, input(), doc);
    expect(pharmacy).toMatchObject({ verificationStatus: 'pending', locationStatus: 'confirmed', accessibilityClaimed: 'yes', accessibilityReviewed: null, version: 1 });
    expect(request).toMatchObject({ kind: 'registration', status: 'pending', registryResult: null });
    expect(c.storage.count()).toBe(stored + 1);
    const linked = await c.db.accounts.findById(account.id);
    expect(linked?.pharmacyId).toBe(pharmacy.id);
    const scope = createPharmacyScope(account.id, pharmacy.id);
    expect(await c.db.scoped.listRequests(scope)).toHaveLength(1);
    expect((await c.db.directory.listVerified()).some((p) => p.id === pharmacy.id)).toBe(false);
  });

  it('refuses when the address is not found: nothing saved and no file stored', async () => {
    const account = await newStaff();
    const stored = c.storage.count();
    const doc = await c.documents.prepare(file());
    await expect(c.registration.register(account, input({ address: UNKNOWN_ADDRESS }), doc)).rejects.toMatchObject({ code: 'validation' });
    expect(c.storage.count()).toBe(stored);
    expect((await c.db.accounts.findById(account.id))?.pharmacyId).toBeNull();
  });

  it('saves as not yet confirmed and schedules a retry when the address service is unavailable', async () => {
    c.faults.set('geocoding', 'unavailable');
    const account = await newStaff();
    const doc = await c.documents.prepare(file());
    const { pharmacy } = await c.registration.register(account, input(), doc);
    expect(pharmacy).toMatchObject({ verificationStatus: 'pending', locationStatus: 'not_yet_confirmed', location: null });
    expect(pharmacy.locationRetryAt).not.toBeNull();
  });

  it('a hanging address service is cut off by the timeout and handled the same way', async () => {
    c.faults.set('geocoding', 'slow');
    const account = await newStaff();
    const doc = await c.documents.prepare(file());
    const { pharmacy } = await c.registration.register(account, input(), doc);
    expect(pharmacy.locationStatus).toBe('not_yet_confirmed');
  });

  it('a failure while saving leaves no pharmacy, request or stored document (FR-013)', async () => {
    const account = await newStaff();
    const stored = c.storage.count();
    const doc = await c.documents.prepare(file());
    const spy = vi.spyOn(c.db.scoped, 'registerPharmacy').mockRejectedValueOnce(new Error('disk full'));
    await expect(c.registration.register(account, input(), doc)).rejects.toThrow('disk full');
    spy.mockRestore();
    expect(c.storage.count()).toBe(stored);
    expect((await c.db.accounts.findById(account.id))?.pharmacyId).toBeNull();
    // and registering again works
    const { pharmacy } = await c.registration.register(account, input(), await c.documents.prepare(file()));
    expect(pharmacy.verificationStatus).toBe('pending');
  });

  it('refuses a second pharmacy for the same account', async () => {
    const account = await newStaff();
    const first = await c.registration.register(account, input(), await c.documents.prepare(file()));
    const linked = await c.db.accounts.findById(account.id);
    expect(first.pharmacy.id).toBe(linked?.pharmacyId);
    await expect(c.registration.register(linked!, input({ name: 'Another One' }), await c.documents.prepare(file()))).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('document service', () => {
  it('sanitizes file names and detects type by content', async () => {
    const f = new File([PDF_BYTES as BlobPart], '../../etc/pass<wd>.pdf', { type: 'image/png' });
    const prepared = await c.documents.prepare(f);
    expect(prepared.mimeType).toBe('application/pdf');
    expect(prepared.fileName).not.toMatch(/[\\/<>]/);
    expect(prepared.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});
