import type { IdGenerator } from '@/shared/ids';
import type { FileStorage } from './port';

/**
 * In-memory File Storage mock (plan T028). Paths are opaque and generated
 * (data-model.md LicenseDocument.storagePath); the original file name is never part of the path.
 * A total size cap keeps a demo instance from growing without bound.
 */
export class MemoryFileStorage implements FileStorage {
  private files = new Map<string, { bytes: Uint8Array; mimeType: string }>();
  private total = 0;

  constructor(
    private readonly ids: IdGenerator,
    private readonly capBytes = 64 * 1024 * 1024,
  ) {}

  async store(bytes: Uint8Array, meta: { mimeType: string }): Promise<{ storagePath: string }> {
    if (this.total + bytes.byteLength > this.capBytes) throw new Error('File storage is full');
    const storagePath = `files/${this.ids.next('f')}`;
    this.files.set(storagePath, { bytes: new Uint8Array(bytes), mimeType: meta.mimeType });
    this.total += bytes.byteLength;
    return { storagePath };
  }

  async retrieve(storagePath: string): Promise<Uint8Array | null> {
    const f = this.files.get(storagePath);
    return f ? new Uint8Array(f.bytes) : null;
  }

  async remove(storagePath: string): Promise<void> {
    const f = this.files.get(storagePath);
    if (!f) return;
    this.total -= f.bytes.byteLength;
    this.files.delete(storagePath);
  }

  /** Test/demo helper. */
  count(): number {
    return this.files.size;
  }

  clear(): void {
    this.files.clear();
    this.total = 0;
  }
}
