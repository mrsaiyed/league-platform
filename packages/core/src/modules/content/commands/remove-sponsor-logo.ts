// Removes a sponsor's logo (step 2.323, S-328): the sponsor is shown by its name alone
// again. Removing a logo that is not kept changes nothing and logs nothing.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import type { LogosTx } from '../../leagues/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';

export type RemoveSponsorLogoError = { readonly code: 'sponsor-not-found' };

export const removeSponsorLogo = defineCommand({
  name: 'content.remove_sponsor_logo',
  permission: 'content.edit',
  input: z.object({ sponsorId: z.uuid() }),
  allowed: (context, _input, tx: ContentTx & LogosTx) => mayEditContent(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ removed: boolean }, RemoveSponsorLogoError>> => {
    const sponsor = await tx.content.findSponsor(input.sponsorId);
    if (sponsor === undefined) return fail({ code: 'sponsor-not-found' });
    const removed = await tx.logos.removeSponsor(sponsor.id);
    if (removed) {
      await recordActivity(tx, context, {
        action: 'content.remove_sponsor_logo',
        target: { type: 'sponsor', id: sponsor.id },
        details: { name: sponsor.name },
      });
    }
    return ok({ removed });
  },
});
