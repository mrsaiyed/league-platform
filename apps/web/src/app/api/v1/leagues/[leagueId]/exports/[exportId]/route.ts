// GET /api/v1/leagues/{leagueId}/exports/{exportId}: the export's zip, for the account that
// asked for it, within its 24 hours (step 2.132, O-9). The league gate runs first
// (leagueEndpoint), refusing someone signed out; the answer is server/exports.ts's.
import { exportDownloadAnswer } from '../../../../../../../server/exports.ts';
import { leagueEndpoint } from '../../../../../../../server/league-api-route.ts';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ exportId: string }> },
): Promise<Response> {
  const { exportId } = await params;
  const endpoint = await leagueEndpoint(['exports', exportId]);
  return exportDownloadAnswer(endpoint, exportId);
}
