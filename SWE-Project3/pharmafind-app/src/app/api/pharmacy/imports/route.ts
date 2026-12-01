import { getContainer } from '@/composition/container';
import { readCsvUpload } from '@/interface/http/csv-upload';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { importFailed, noPharmacy } from '@/shared/errors';
import { toImportDetail } from '@/logic/feed-import/import-view';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Headroom only: every file up to the row limit is checked and saved inside this request (research R-05). */
export const maxDuration = 60;

/**
 * POST /api/pharmacy/imports: upload a CSV in the standard format (staff only). The whole file is checked
 * and saved during this request; the summary is returned. A whole-file rejection is still 201 with outcome
 * `rejected_entirely` and nothing saved; a system problem is 500 `import_failed` and nothing was changed.
 */
export const POST = handle(
  async (req, { requestId }) => {
    const c = await getContainer();
    const { scope } = await c.guards.requireStaff(req);
    if (!scope) throw noPharmacy();
    const upload = await readCsvUpload(req);
    const result = await c.feedImport.importContent(scope, { source: 'csv', content: upload.bytes, fileName: upload.fileName, declaredType: upload.declaredType });
    if (result.kind === 'failed') throw importFailed();
    return jsonResponse(toImportDetail(result.import), requestId, { status: 201 });
  },
  { body: ['multipart'] },
);
