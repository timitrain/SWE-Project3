import { validationError } from '@/shared/errors';
import { readForm } from './validate';

/**
 * Reads the multipart CSV upload (L2): exactly one `file` part, returned as bytes with its name and declared
 * type. It does no CSV parsing and applies no format rule: Feed Import (L3) decides conformity. The size
 * limit is enforced there too, so an oversized file is recorded as a whole-file rejection with a message.
 * Cites data-model.md Import.fileName.
 */
export interface CsvUpload {
  bytes: Uint8Array;
  fileName: string;
  declaredType: string;
}

export async function readCsvUpload(req: Request): Promise<CsvUpload> {
  const form = await readForm(req);
  const parts = form.getAll('file');
  const file = parts[0];
  if (parts.length !== 1 || !(file instanceof File)) {
    throw validationError('Choose one CSV file to upload.', { file: 'Choose one CSV file to upload.' });
  }
  return { bytes: new Uint8Array(await file.arrayBuffer()), fileName: file.name, declaredType: file.type };
}
