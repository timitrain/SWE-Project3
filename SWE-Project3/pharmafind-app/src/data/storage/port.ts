/** File Storage port (contracts/adapter-ports.md). Reached only by L3 (License Document handling). */
export interface FileStorage {
  store(bytes: Uint8Array, meta: { mimeType: string }): Promise<{ storagePath: string }>;
  retrieve(storagePath: string): Promise<Uint8Array | null>;
  remove(storagePath: string): Promise<void>;
}
