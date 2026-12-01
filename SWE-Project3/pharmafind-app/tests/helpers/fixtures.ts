/** Shared test fixtures (plan T047). */
export const GOOD_PASSWORD = 'Strong-Pass1!';
export const PDF_BYTES = new TextEncoder().encode('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n');
export const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
export const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0]);
export const EXE_BYTES = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0, 0, 0]);

export const KNOWN_ADDRESS = { line1: '320 Maple Dr', city: 'Lakeside', state: 'TX', postalCode: '75003' };
export const UNKNOWN_ADDRESS = { line1: '1 Nowhere Pl', city: 'Lakeside', state: 'TX', postalCode: '75099' };
export const KNOWN_LICENSE = 'PH-TX-100237';
export const UNKNOWN_LICENSE = 'PH-ZZ-000001';

export function registrationForm(over: Partial<{
  name: string;
  phone: string;
  contactEmail: string;
  address: object;
  licenseNumber: string;
  accessibility: string;
  file: { bytes: Uint8Array; name: string; type: string } | null;
}> = {}): FormData {
  const f = new FormData();
  f.set('name', over.name ?? 'Maple Drive Pharmacy');
  f.set('phone', over.phone ?? '(214) 555-0199');
  if (over.contactEmail) f.set('contactEmail', over.contactEmail);
  f.set('address', JSON.stringify(over.address ?? KNOWN_ADDRESS));
  f.set('licenseNumber', over.licenseNumber ?? KNOWN_LICENSE);
  if (over.accessibility !== undefined) f.set('accessibility', over.accessibility);
  const file = over.file === undefined ? { bytes: PDF_BYTES, name: 'license.pdf', type: 'application/pdf' } : over.file;
  if (file) f.set('licenseDocument', new File([file.bytes as BlobPart], file.name, { type: file.type }));
  return f;
}

/** CSV text in Pharmafind's standard format (feature 002). Pass rows as arrays of cell text, used exactly as written. */
export function csvOf(rows: string[][], header = 'catalog_id,stock,price'): string {
  return [header, ...rows.map((r) => r.join(','))].join('\n') + '\n';
}

/** A File for the multipart upload route. */
export function csvFile(text: string | Uint8Array, name = 'stock.csv', type = 'text/csv'): File {
  return new File([text as BlobPart], name, { type });
}

export function uploadForm(file: File | null): FormData {
  const f = new FormData();
  if (file) f.set('file', file);
  return f;
}

/** `count` valid rows using catalog IDs PF-000101.. (needs a catalog that holds them). */
export function bigCsv(count: number, ids: string[]): string {
  const rows: string[][] = [];
  for (let i = 0; i < count; i++) rows.push([ids[i % ids.length] ?? 'PF-000101', String(i % 50), '1.25']);
  // duplicates would be rejected, so keep only one row per ID for the first ids.length rows
  return csvOf(rows);
}
