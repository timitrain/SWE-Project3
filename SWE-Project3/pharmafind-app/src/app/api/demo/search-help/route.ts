import { getContainer } from '@/composition/container';
import { assertDemoMode } from '@/interface/http/demo-guard';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/demo/search-help: the typed addresses the mock Geocoding service knows, and a fixed demo location (DEMO_MODE only). */
export const GET = handle(async (_req, { requestId }) => {
  const c = await getContainer();
  assertDemoMode(c.config);
  return jsonResponse({ addresses: c.geocoder.knownAddresses(), demoLocation: c.config.demoLocation }, requestId);
});
