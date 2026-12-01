import type { Container } from '@/composition/container';
import { CONSUMER_TEST_ADDRESSES } from '@/data/adapters/geocoding/mock';
import type { Account, LicenseDocument, Pharmacy, VerificationRequest } from '@/data/db/entities';
import { jsonRequest, params } from './request-builder';

/** Helpers for the public consumer routes (feature 003): requests with no cookie, bodies, and generated data. */
export const INSIDE = CONSUMER_TEST_ADDRESSES[0]!; // inside the city, near Main Street
export const INSIDE_2 = CONSUMER_TEST_ADDRESSES[1]!;
export const FAR = CONSUMER_TEST_ADDRESSES[3]!; // another city

export const coordsOf = (a: { point: { lat: number; lng: number } }) => ({ kind: 'coords' as const, lat: a.point.lat, lng: a.point.lng });
export const addressOf = (a: { address: object }) => ({ kind: 'address' as const, address: a.address });

export function searchBody(over: Record<string, unknown> = {}) {
  return { term: 'cetirizine', origin: coordsOf(INSIDE), ...over };
}

type Handler = (req: Request, ctx?: never) => Promise<Response>;

/** A JSON POST with no cookie, from a chosen caller address (so tests do not share a rate limit). */
export function publicPost(handler: Handler, path: string, body: unknown, opts: { ip?: string; routeParams?: Record<string, string>; cookie?: string | null; origin?: string | null } = {}): Promise<Response> {
  const req = jsonRequest('POST', path, body, { cookie: opts.cookie ?? null, origin: opts.origin, headers: { 'x-forwarded-for': opts.ip ?? '10.0.0.1' } });
  return (handler as (r: Request, c?: unknown) => Promise<Response>)(req, opts.routeParams ? params(opts.routeParams) : undefined);
}

/**
 * Creates `n` verified pharmacies with `listingsEach` in-stock listings each, through the data layer (accounts,
 * registration, approval, listings and a counting update with a system scope). For the 300-pharmacy test:
 * never the seed. Locations are spread deterministically around the demo city.
 */
export async function generatePharmacies(c: Container, n: number, listingsEach: number, prefix = 'Generated'): Promise<string[]> {
  const catalogIds = (await c.db.catalog.search('', null, 200)).items.map((p) => p.catalogId);
  const now = c.clock.now();
  const ids: string[] = [];
  const system = c.db.unscoped.forActor('system:generate');
  for (let i = 0; i < n; i++) {
    const acc: Account = {
      id: c.ids.next('acc'), email: `${prefix.toLowerCase()}${i}@gen.example`, passwordHash: 'h', role: 'staff', confirmedAt: now, expiresAt: null,
      sessionVersion: 1, failedLoginCount: 0, lockedUntil: null, pharmacyId: null, createdAt: now,
    };
    await c.db.accounts.create(acc);
    const pharmacyId = c.ids.next('ph');
    const requestId = c.ids.next('req');
    const documentId = c.ids.next('doc');
    const address = { line1: `${100 + i} Gen St`, city: 'Lakeside', state: 'TX', postalCode: '75001' };
    const lat = 32.81 + (((i * 37) % 200) - 100) / 1000;
    const lng = -96.78 + (((i * 53) % 200) - 100) / 1000;
    const pharmacy: Pharmacy = {
      id: pharmacyId, ownerAccountId: acc.id, name: `${prefix} Pharmacy ${String(i).padStart(3, '0')}`, phone: '(214) 555-0000', contactEmail: null, address,
      licenseNumber: 'PH-TX-100234', location: { lat, lng }, locationStatus: 'confirmed', locationRetryAt: null, accessibilityClaimed: 'unknown',
      accessibilityReviewed: i % 3 === 0 ? 'yes' : i % 3 === 1 ? 'no' : null, accessibilityPendingReview: null, verificationStatus: 'pending',
      latestRejectionReason: null, verifiedAt: null, createdAt: now, updatedAt: now, version: 1,
    };
    const request: VerificationRequest = {
      id: requestId, pharmacyId, kind: 'registration', status: 'pending', submittedAt: now,
      submission: { name: pharmacy.name, phone: pharmacy.phone, contactEmail: null, address, licenseNumber: pharmacy.licenseNumber, accessibility: 'unknown' },
      currentReviewedAccessibility: null, requestedAccessibility: null, documentId, registryResult: null, decidedBy: null, decidedAt: null, reason: null,
      overrideReason: null, revokedBy: null, revokedAt: null, revokeReason: null, version: 1,
    };
    const document: LicenseDocument = { id: documentId, requestId, pharmacyId, fileName: 'l.pdf', mimeType: 'application/pdf', sizeBytes: 5, storagePath: 'files/x', sha256: 'abc', uploadedAt: now };
    await c.db.scoped.registerPharmacy(acc.id, { pharmacy, request, document });
    const out = await system.decide({
      requestId, expectedRequestVersion: 1, requestPatch: { status: 'approved', decidedAt: now, decidedBy: 'admin:generate' },
      pharmacyPatch: { verificationStatus: 'verified', verifiedAt: now }, auditAction: 'approve',
    });
    if (out.kind !== 'ok') throw new Error('could not verify a generated pharmacy');
    const scope = await system.scopeFor(pharmacyId);
    if (!scope) throw new Error('no scope');
    for (let j = 0; j < listingsEach; j++) {
      const catalogId = catalogIds[(i + j) % catalogIds.length]!;
      await c.db.dataAccess.upsertListing(scope, { catalogId, stock: 1 + ((i + j) % 40), priceCents: 199 + ((i * 7 + j * 13) % 3000), syncIfChanged: null });
    }
    await c.db.dataAccess.recordSync(scope, { id: c.ids.next('syn'), pharmacyId, source: 'manual', at: now, counts: true, importId: null });
    ids.push(pharmacyId);
  }
  return ids;
}
