import { getContainer } from '@/composition/container';
import { assertDemoMode } from '@/interface/http/demo-guard';
import { jsonResponse } from '@/interface/http/responses';
import { handle } from '@/interface/http/route';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/demo/mailbox: the mock email outbox, to read security codes (DEMO_MODE only). */
export const GET = handle(async (_req, { requestId }) => {
  const c = await getContainer();
  assertDemoMode(c.config);
  return jsonResponse(
    {
      messages: c.email.mailbox().map((m) => ({ messageId: m.messageId, to: m.to, subject: m.subject, body: m.body, kind: m.kind, sentAt: m.sentAt.toISOString() })),
    },
    requestId,
  );
});
