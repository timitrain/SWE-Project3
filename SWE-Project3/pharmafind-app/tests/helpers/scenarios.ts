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
