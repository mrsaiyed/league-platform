// A kept logo, `/{league}/logos/{logoId}` (step 2.274, S-241): server/logos.ts answers.
// The league is worked out as for any of its pages (the gate), so a league hidden from
// this person, or deleted, answers "not found" like a logo that is not this league's.
import { logoViewerOf } from '../../../../server/logo-request.ts';
import { logoAnswer } from '../../../../server/logos.ts';
import { webPorts } from '../../../../server/container.ts';

type LogoRouteProps = {
  readonly params: Promise<{ readonly league: string; readonly logo: string }>;
};

export async function GET(_request: Request, { params }: LogoRouteProps): Promise<Response> {
  const { league, logo } = await params;
  const ports = await webPorts();
  return logoAnswer(await logoViewerOf(league, ports), logo, ports.logos);
}
