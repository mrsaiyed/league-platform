// GET /api/v1/health/everything: the one outside check of both programs, the website and
// the worker (step 2.209 part 2, T-682). Never cached.
import { webPorts } from '../../../../../server/container.ts';
import { everythingHealth } from '../../../../../server/everything-health.ts';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  const { httpStatus, body } = await everythingHealth({ started: webPorts });
  return Response.json(body, { status: httpStatus, headers: { 'Cache-Control': 'no-store' } });
}
