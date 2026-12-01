import { createHash } from 'node:crypto';
import type { Clock } from '@/shared/clock';
import type { IdGenerator } from '@/shared/ids';
import type { FileStorage } from '../storage/port';
import type { Account, Accessibility, Address, GeoPoint, LicenseDocument, Pharmacy, RequestStatus, VerificationRequest, VerificationStatus } from './entities';
import type { Database } from './ports';
import { SEED_FEEDS, SEED_LAST_UPDATE_HOURS_AGO, SEED_LISTINGS, type SeedOwner } from './seed-data';

/**
 * Deterministic demo seed (plan T041, data-model.md "Seed data"): one administrator and staff accounts
 * for every state. Takes an injected password hasher because the data layer must not import `interface`.
 * All seeded accounts share one documented demo-only password (see .env.example).
 */
export interface SeedDeps {
  db: Database;
  storage: FileStorage;
  clock: Clock;
  ids: IdGenerator;
  hashPassword: (password: string) => Promise<string>;
  password: string;
}

export const SEED_ACCOUNTS = {
  admin: 'admin@pharmafind.demo',
  newStaff: 'new.staff@pharmafind.demo',
  pendingStaff: 'pending.staff@pharmafind.demo',
  verifiedStaff: 'verified.staff@pharmafind.demo',
  verifiedStaff2: 'verified2.staff@pharmafind.demo',
  verifiedStaff3: 'verified3.staff@pharmafind.demo',
  verifiedStaff4: 'verified4.staff@pharmafind.demo',
  rejectedStaff: 'rejected.staff@pharmafind.demo',
} as const;

/** A tiny but real PDF header + body, used as the seeded license document. */
const SEED_PDF = new TextEncoder().encode('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

interface SeedPharmacy {
  owner: keyof typeof SEED_ACCOUNTS;
  name: string;
  phone: string;
  address: Address;
  point: GeoPoint;
  license: string;
  claimed: Accessibility;
  reviewed: Accessibility | null;
  status: VerificationStatus;
  rejectionReason: string | null;
  contactEmail: string | null;
  /** A change to the accessibility answer awaiting administrator review (feature 003 demo). */
  pendingAccessibility?: Accessibility;
}

const PHARMACIES: SeedPharmacy[] = [
  {
    owner: 'verifiedStaff',
    name: 'Main Street Pharmacy',
    phone: '(214) 555-0101',
    address: { line1: '100 Main St', city: 'Lakeside', state: 'TX', postalCode: '75001' },
    point: { lat: 32.8101, lng: -96.7902 },
    license: 'PH-TX-100234',
    claimed: 'yes',
    reviewed: 'yes',
    status: 'verified',
    rejectionReason: null,
    contactEmail: 'hello@mainstreet.example',
  },
  {
    owner: 'verifiedStaff2',
    name: 'Oak Avenue Drugs',
    phone: '(214) 555-0102',
    address: { line1: '250 Oak Ave', city: 'Lakeside', state: 'TX', postalCode: '75001' },
    point: { lat: 32.8156, lng: -96.7811 },
    license: 'PH-TX-100235',
    claimed: 'no',
    reviewed: 'no',
    status: 'verified',
    rejectionReason: null,
    contactEmail: null,
  },
  {
    owner: 'verifiedStaff3',
    name: 'Birch Lane Pharmacy',
    phone: '(214) 555-0105',
    address: { line1: '88 Birch Ln', city: 'Lakeside', state: 'TX', postalCode: '75005' },
    point: { lat: 32.8, lng: -96.77 },
    license: 'PH-TX-100238',
    claimed: 'unknown',
    reviewed: null,
    status: 'verified',
    rejectionReason: null,
    contactEmail: 'care@birchlane.example',
  },
  {
    owner: 'verifiedStaff4',
    name: 'Ridge Road Health',
    phone: '(214) 555-0106',
    address: { line1: '600 Ridge Rd', city: 'Lakeside', state: 'TX', postalCode: '75006' },
    point: { lat: 32.93, lng: -96.64 },
    license: 'PH-TX-100239',
    claimed: 'no',
    reviewed: 'yes',
    status: 'verified',
    rejectionReason: null,
    contactEmail: null,
    pendingAccessibility: 'no',
  },
  {
    owner: 'pendingStaff',
    name: 'Harbor Health Pharmacy',
    phone: '(214) 555-0103',
    address: { line1: '5 Harbor Way', city: 'Lakeside', state: 'TX', postalCode: '75004' },
    point: { lat: 32.7853, lng: -96.8222 },
    license: 'PH-TX-100236',
    claimed: 'unknown',
    reviewed: null,
    status: 'pending',
    rejectionReason: null,
    contactEmail: null,
  },
  {
    owner: 'rejectedStaff',
    name: 'River Road Rx',
    phone: '(214) 555-0104',
    address: { line1: '15 River Rd', city: 'Lakeside', state: 'TX', postalCode: '75003' },
    point: { lat: 32.7988, lng: -96.8014 },
    license: 'PH-XX-999999',
    claimed: 'yes',
    reviewed: null,
    status: 'rejected',
    rejectionReason: 'The license number could not be confirmed with the licensing registry.',
    contactEmail: null,
  },
];

export async function seedDatabase(d: SeedDeps): Promise<void> {
  const now = d.clock.now();
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
  const passwordHash = await d.hashPassword(d.password);

  const accountIds = new Map<keyof typeof SEED_ACCOUNTS, string>();
  const make = async (key: keyof typeof SEED_ACCOUNTS, role: Account['role']) => {
    const account: Account = {
      id: d.ids.next('acc'),
      email: SEED_ACCOUNTS[key],
      passwordHash,
      role,
      confirmedAt: daysAgo(30),
      expiresAt: null,
      sessionVersion: 1,
      failedLoginCount: 0,
      lockedUntil: null,
      pharmacyId: null,
      createdAt: daysAgo(30),
    };
    await d.db.accounts.create(account);
    accountIds.set(key, account.id);
  };
  await make('admin', 'admin');
  for (const k of ['newStaff', 'pendingStaff', 'verifiedStaff', 'verifiedStaff2', 'verifiedStaff3', 'verifiedStaff4', 'rejectedStaff'] as const) await make(k, 'staff');

  const adminId = accountIds.get('admin');
  const pharmacyIds = new Map<keyof typeof SEED_ACCOUNTS, string>();
  for (const sp of PHARMACIES) {
    const ownerId = accountIds.get(sp.owner);
    if (!ownerId || !adminId) continue;
    const pharmacyId = d.ids.next('ph');
    const requestId = d.ids.next('req');
    const documentId = d.ids.next('doc');
    const { storagePath } = await d.storage.store(SEED_PDF, { mimeType: 'application/pdf' });
    const requestStatus: RequestStatus = sp.status === 'verified' ? 'approved' : sp.status === 'rejected' ? 'rejected' : 'pending';
    const decided = sp.status !== 'pending';

    const pharmacy: Pharmacy = {
      id: pharmacyId,
      ownerAccountId: ownerId,
      name: sp.name,
      phone: sp.phone,
      contactEmail: sp.contactEmail,
      address: sp.address,
      licenseNumber: sp.license,
      location: sp.point,
      locationStatus: 'confirmed',
      locationRetryAt: null,
      accessibilityClaimed: sp.claimed,
      accessibilityReviewed: sp.reviewed,
      accessibilityPendingReview: sp.pendingAccessibility ?? null,
      verificationStatus: sp.status,
      latestRejectionReason: sp.rejectionReason,
      verifiedAt: sp.status === 'verified' ? daysAgo(20) : null,
      createdAt: daysAgo(25),
      updatedAt: daysAgo(20),
      version: 1,
    };
    const request: VerificationRequest = {
      id: requestId,
      pharmacyId,
      kind: 'registration',
      status: requestStatus,
      submittedAt: daysAgo(25),
      submission: {
        name: sp.name,
        phone: sp.phone,
        contactEmail: sp.contactEmail,
        address: sp.address,
        licenseNumber: sp.license,
        accessibility: sp.claimed,
      },
      currentReviewedAccessibility: null,
      requestedAccessibility: null,
      documentId,
      registryResult: sp.status === 'pending' ? null : sp.license === 'PH-XX-999999' ? 'not_found' : 'found',
      decidedBy: decided ? `admin:${adminId}` : null,
      decidedAt: decided ? daysAgo(20) : null,
      reason: sp.rejectionReason,
      overrideReason: null,
      revokedBy: null,
      revokedAt: null,
      revokeReason: null,
      version: decided ? 2 : 1,
    };
    const document: LicenseDocument = {
      id: documentId,
      requestId,
      pharmacyId,
      fileName: 'license.pdf',
      mimeType: 'application/pdf',
      sizeBytes: SEED_PDF.byteLength,
      storagePath,
      sha256: createHash('sha256').update(SEED_PDF).digest('hex'),
      uploadedAt: daysAgo(25),
    };
    await d.db.scoped.registerPharmacy(ownerId, { pharmacy, request, document });
    pharmacyIds.set(sp.owner, pharmacyId);
  }

  // Feature 002 demo data (data-model.md "Seed data (demo)"): listings, sync records and a feed. The catalog is
  // loaded afterwards by a real refresh from the mock drug reference (research R-14).
  const system = d.db.unscoped.forActor('system:seed');
  for (const owner of Object.keys(SEED_LISTINGS) as SeedOwner[]) {
    const pharmacyId = pharmacyIds.get(owner);
    if (!pharmacyId) continue;
    const scope = await system.scopeFor(pharmacyId);
    if (!scope) continue;
    for (const l of SEED_LISTINGS[owner]) {
      await d.db.dataAccess.upsertListing(scope, { catalogId: l.catalogId, stock: l.stock, priceCents: l.priceCents, syncIfChanged: null });
    }
    const hoursAgo = SEED_LAST_UPDATE_HOURS_AGO[owner];
    if (hoursAgo !== undefined) {
      await d.db.dataAccess.recordSync(scope, {
        id: d.ids.next('syn'),
        pharmacyId,
        source: 'manual',
        at: new Date(now.getTime() - hoursAgo * 3_600_000),
        counts: true,
        importId: null,
      });
    }
    if (owner === 'verifiedStaff4') {
      // An accessibility-only change awaiting review: consumers keep seeing the last reviewed value ("yes")
      // until an administrator approves it. Submitted after the seeded pending registration, so the
      // administrator list still starts with that registration.
      const pharmacy = await system.getPharmacy(pharmacyId);
      if (pharmacy) {
        await d.db.scoped.submitChange(scope, {
          expectedVersion: pharmacy.version,
          patch: {},
          newRequest: {
            id: d.ids.next('req'),
            pharmacyId,
            kind: 'accessibility_change',
            status: 'pending',
            submittedAt: new Date(now.getTime() - 3_600_000),
            submission: {
              name: pharmacy.name,
              phone: pharmacy.phone,
              contactEmail: pharmacy.contactEmail,
              address: pharmacy.address,
              licenseNumber: pharmacy.licenseNumber,
              accessibility: 'no',
            },
            currentReviewedAccessibility: 'yes',
            requestedAccessibility: 'no',
            documentId: null,
            registryResult: null,
            decidedBy: null,
            decidedAt: null,
            reason: null,
            overrideReason: null,
            revokedBy: null,
            revokedAt: null,
            revokeReason: null,
            version: 1,
          },
        });
      }
    }
    const feed = SEED_FEEDS[owner];
    if (feed) {
      await d.db.dataAccess.saveFeedSettings(scope, {
        pharmacyId,
        address: feed.address,
        intervalMinutes: feed.intervalMinutes,
        credentialCipher: null,
        credentialLast4: null,
        enabled: true,
        lastTest: { at: daysAgo(1), outcome: 'passed' },
        lastPull: null,
        nextPullAt: now,
        updatedAt: now,
      });
    }
  }
}
