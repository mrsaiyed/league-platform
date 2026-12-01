// POST /api/v1/email/status: the email service calling us back about an email we sent
// (step 2.137, server/email-status.ts). Each message is proved by its signature first.
// Where no signing secret is set, there is no such address.
import { webPorts } from '../../../../../server/container.ts';

export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<Response> {
  const { emailStatus } = await webPorts();
  if (emailStatus === null) {
    return Response.json(
      { error: 'not-found' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  return emailStatus(request);
}
