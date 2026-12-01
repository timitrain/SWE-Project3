import { z } from 'zod';
import { getContainer } from '@/composition/container';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';
import { parseQuery } from '@/interface/http/validate';
import { toImportDetail } from '@/logic/feed-import/import-view';
import { noPharmacy, notFound } from '@/shared/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({ page: z.string().regex(/^[0-9]{1,5}$/, 'The page number is not valid.').default('1') });

/**
 * GET /api/pharmacy/imports/{importId}: one kept import (the latest CSV or feed import) with a page of
 * rejected rows. Another pharmacy's import ID is a plain 404 (FR-026).
 */
export const GET = handle(async (req, { requestId, params }) => {
  const c = await getContainer();
  const { scope } = await c.guards.requireStaff(req);
  if (!scope) throw noPharmacy();
  const { page } = parseQuery(req, querySchema, ['page']);
  const imp = await c.db.dataAccess.getImport(scope, params.importId ?? '');
  if (!imp) throw notFound();
  return jsonResponse(toImportDetail(imp, Number.parseInt(page, 10)), requestId);
});
