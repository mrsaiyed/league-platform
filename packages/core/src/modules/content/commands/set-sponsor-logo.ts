// Keeps a sponsor's one small logo (step 2.323, S-328, T-971): the PNG League settings
// redrew in the browser at most 256 pixels a side, as a team's (set-team-logo.ts). The
// server checks the file itself (logo-png.ts) and keeps it beside the sponsor, in place of
// the one before; the league's home, its sponsors page and the sponsors-by-tier block show
// it beside the name. The same people who change sponsors set it (`content.edit`), in an
// archived season too, as the other sponsor commands; a read-only league refuses it.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { checkLogoPng, type LogoPngRefusal, type LogosTx } from '../../leagues/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';

export type SetSponsorLogoError = { readonly code: 'sponsor-not-found' | LogoPngRefusal };

export const setSponsorLogo = defineCommand({
  name: 'content.set_sponsor_logo',
  permission: 'content.edit',
  input: z.object({ sponsorId: z.uuid(), png: z.instanceof(Uint8Array) }),
  allowed: (context, _input, tx: ContentTx & LogosTx) => mayEditContent(context, tx),
  run: async ({ context, input, tx }): Promise<Result<{ logoId: string }, SetSponsorLogoError>> => {
    const sponsor = await tx.content.findSponsor(input.sponsorId);
    if (sponsor === undefined) return fail({ code: 'sponsor-not-found' });
    const checked = checkLogoPng(input.png);
    if (!checked.ok) return fail({ code: checked.code });
    const logoId = await tx.logos.putSponsor({
      sponsorId: sponsor.id,
      png: input.png,
      width: checked.width,
      height: checked.height,
    });
    await recordActivity(tx, context, {
      action: 'content.set_sponsor_logo',
      target: { type: 'sponsor', id: sponsor.id },
      details: { name: sponsor.name },
    });
    return ok({ logoId });
  },
});
