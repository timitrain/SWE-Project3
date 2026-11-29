import type { LicenseDocument, Pharmacy, VerificationRequest } from '@/data/db/entities';
import type { PharmacyScope, PharmacyScopedAccess } from '@/data/db/ports';
import { notFound } from '@/shared/errors';
import type { DocumentService } from './document-service';
import { toOwnView, type OwnPharmacyView } from './own-view';

/** Reads for the staff member's own pharmacy (plan T075/T076). Always scoped (constitution Principle II). */
export class OwnPharmacyService {
  constructor(
    private readonly scoped: PharmacyScopedAccess,
    private readonly documents: DocumentService,
  ) {}

  /** View for a pharmacy the caller just created or changed (already authorised by the operation). */
  viewOf(pharmacy: Pharmacy, requests: VerificationRequest[]): OwnPharmacyView {
    return toOwnView(pharmacy, requests);
  }

  async getOwnView(scope: PharmacyScope): Promise<OwnPharmacyView | null> {
    const pharmacy = await this.scoped.getPharmacy(scope);
    if (!pharmacy) return null;
    const requests = await this.scoped.listRequests(scope);
    return toOwnView(pharmacy, requests);
  }

  /**
   * The caller's own license document (FR-027, plan T101). A document that is not the caller's is
   * indistinguishable from one that does not exist.
   */
  async getOwnDocument(scope: PharmacyScope, documentId: string): Promise<{ meta: LicenseDocument; bytes: Uint8Array }> {
    const meta = await this.scoped.getDocument(scope, documentId);
    if (!meta) throw notFound();
    const bytes = await this.documents.read(meta);
    if (!bytes) throw notFound();
    return { meta, bytes };
  }
}
