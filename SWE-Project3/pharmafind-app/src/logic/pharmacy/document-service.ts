import { createHash } from 'node:crypto';
import type { DocumentMime, LicenseDocument } from '@/data/db/entities';
import type { FileStorage } from '@/data/storage/port';
import type { Clock } from '@/shared/clock';
import type { AppConfig } from '@/shared/config';
import { validationError } from '@/shared/errors';
import type { IdGenerator } from '@/shared/ids';

/**
 * License documents (plan T073, FR-011, FR-027, research R-07). Validates the file signature (PDF, JPEG,
 * PNG; never just the name or declared type) and the size, stores the bytes through the FileStorage port
 * under an opaque path, and keeps sanitized metadata and a SHA-256: data-model.md LicenseDocument.fileName,
 * LicenseDocument.mimeType, LicenseDocument.sizeBytes (at most 4 MB), LicenseDocument.storagePath,
 * LicenseDocument.sha256.
 */
export interface PreparedDocument {
  fileName: string;
  mimeType: DocumentMime;
  bytes: Uint8Array;
  sha256: string;
}

export const DOCUMENT_FIELD = 'licenseDocument';

function detectMime(b: Uint8Array): DocumentMime | null {
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'application/pdf';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  return null;
}

export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'document';
  const cleaned = base.replace(/[^A-Za-z0-9._ -]/g, '_').replace(/^\.+/, '').slice(0, 100);
  return cleaned.length > 0 ? cleaned : 'document';
}

export class DocumentService {
  constructor(
    private readonly storage: FileStorage,
    private readonly config: AppConfig,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {}

  /** Checks size first (cheap), then reads the bytes and checks the signature. */
  async prepare(file: { name: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> }): Promise<PreparedDocument> {
    const limitMb = Math.round(this.config.maxDocumentBytes / (1024 * 1024));
    if (file.size === 0) throw validationError('The license document is empty.', { [DOCUMENT_FIELD]: 'The file is empty. Choose your license document.' });
    if (file.size > this.config.maxDocumentBytes) {
      throw validationError('The license document is too large.', { [DOCUMENT_FIELD]: `The file is larger than ${limitMb} MB. Choose a smaller PDF, JPG or PNG file.` });
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength > this.config.maxDocumentBytes) {
      throw validationError('The license document is too large.', { [DOCUMENT_FIELD]: `The file is larger than ${limitMb} MB. Choose a smaller PDF, JPG or PNG file.` });
    }
    const mimeType = detectMime(bytes);
    if (!mimeType) {
      throw validationError('The license document type is not accepted.', { [DOCUMENT_FIELD]: 'Upload a PDF, JPG or PNG file.' });
    }
    return { fileName: sanitizeFileName(file.name), mimeType, bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
  }

  /** Stores the file and returns its metadata record (not yet saved in the database). */
  async persist(doc: PreparedDocument, ownerIds: { requestId: string; pharmacyId: string }): Promise<LicenseDocument> {
    const { storagePath } = await this.storage.store(doc.bytes, { mimeType: doc.mimeType });
    return {
      id: this.ids.next('doc'),
      requestId: ownerIds.requestId,
      pharmacyId: ownerIds.pharmacyId,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      sizeBytes: doc.bytes.byteLength,
      storagePath,
      sha256: doc.sha256,
      uploadedAt: this.clock.now(),
    };
  }

  async remove(storagePath: string): Promise<void> {
    await this.storage.remove(storagePath);
  }

  async read(doc: LicenseDocument): Promise<Uint8Array | null> {
    return this.storage.retrieve(doc.storagePath);
  }
}
