import type { PharmacyScope } from '@/data/db/ports';
import { REFERENCE_VERSIONS, type ReferenceVersion } from '@/data/adapters/drug-reference/fixtures';
import type { Container } from '@/composition/container';
import { SEED_ACCOUNTS } from '@/data/db/seed';
import { KNOWN_ADDRESS, KNOWN_LICENSE, PDF_BYTES } from './fixtures';

type Seed = keyof typeof SEED_ACCOUNTS;

/** Registers a pharmacy for the seeded "new staff" account (service level) and returns its IDs. */
export async function registerNewPharmacy(
  c: Container,
  over: { license?: string; address?: typeof KNOWN_ADDRESS; accessibility?: 'yes' | 'no' | 'unknown'; staff?: Seed } = {},
) {
  const account = await c.db.accounts.findByEmail(SEED_ACCOUNTS[over.staff ?? 'newStaff']);
  if (!account) throw new Error('seed account missing');
  const file = new File([PDF_BYTES as BlobPart], 'license.pdf', { type: 'application/pdf' });
  const { pharmacy, request } = await c.registration.register(
    account,
    {
      name: 'Maple Drive Pharmacy',
      phone: '(214) 555-0199',
      address: over.address ?? KNOWN_ADDRESS,
      licenseNumber: over.license ?? KNOWN_LICENSE,
      accessibility: over.accessibility ?? 'yes',
    },
    await c.documents.prepare(file),
  );
  return { account, pharmacyId: pharmacy.id, requestId: request.id };
}

export async function seededPending(c: Container) {
  const admin = c.db.unscoped.forActor('admin:test');
  const [request] = await admin.listRequests({ status: 'pending' });
  if (!request) throw new Error('no pending request in seed');
  return request;
}

export async function seededPharmacyByStaff(c: Container, staff: Seed) {
  const account = await c.db.accounts.findByEmail(SEED_ACCOUNTS[staff]);
  if (!account?.pharmacyId) throw new Error('no pharmacy for ' + staff);
  const pharmacy = await c.db.unscoped.forActor('admin:test').getPharmacy(account.pharmacyId);
  if (!pharmacy) throw new Error('pharmacy missing');
  return pharmacy;
}

export const idOf = async (c: Container, email: string) => (await c.db.accounts.findByEmail(email))!.id;

// ---------- feature 002 ----------

/** Loads the catalog directly from a reference fixture version (bypasses the refresh service). */
export async function loadCatalog(c: Container, version: ReferenceVersion = 1) {
  const now = c.clock.now();
  return c.db.catalog.applyRefresh(REFERENCE_VERSIONS[version], { id: c.ids.next('ref'), startedAt: now, finishedAt: now });
}

/** An audited system scope for a seeded pharmacy's staff (as the feed puller obtains it). */
export async function scopeOfStaff(c: Container, staff: Seed): Promise<PharmacyScope> {
  const pharmacy = await seededPharmacyByStaff(c, staff);
  const scope = await c.db.unscoped.forActor('system:test').scopeFor(pharmacy.id);
  if (!scope) throw new Error('no scope');
  return scope;
}

export const SEEDED_STAFF_STALE: Seed = 'verifiedStaff2';

/** Seeded verified demo pharmacy by staff login (feature 003 adds verifiedStaff3 and verifiedStaff4). */
export async function verifiedPharmacyIds(c: Container) {
  const out: Record<string, string> = {};
  for (const k of ['verifiedStaff', 'verifiedStaff2', 'verifiedStaff3', 'verifiedStaff4'] as const) out[k] = (await seededPharmacyByStaff(c, k)).id;
  return out;
}
