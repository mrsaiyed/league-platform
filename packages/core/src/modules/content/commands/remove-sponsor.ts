// Removes a sponsor from its season's list (step 2.283, T-935): it is kept, marked removed,
// so a second transfer finds it by its id and does not bring it back. Checked against the
// version read. Allowed in an archived season, as adding is; a read-only league refuses it.
// Its logo goes with it, in the same transaction (step 2.323, T-971): a removed sponsor's
// row is kept, so nothing else would remove it.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import type { LogosTx } from '../../leagues/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';

export type RemoveSponsorError = { readonly code: 'sponsor-not-found' | 'changed-since-read' };

export const removeSponsor = defineCommand({
  name: 'content.remove_sponsor',
  permission: 'content.edit',
  input: z.object({ sponsorId: z.uuid(), version: z.number().int().positive() }),
  allowed: (context, _input, tx: ContentTx & LogosTx) => mayEditContent(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly removed: true }, RemoveSponsorError>> => {
    const sponsor = await tx.content.findSponsor(input.sponsorId);
    if (sponsor === undefined) return fail({ code: 'sponsor-not-found' });
    if (sponsor.version !== input.version) return fail({ code: 'changed-since-read' });
    if (!(await tx.content.removeSponsor(input.sponsorId, input.version))) {
      return fail({ code: 'changed-since-read' });
    }
    await tx.logos.removeSponsor(input.sponsorId);
    await recordActivity(tx, context, {
      action: 'content.remove_sponsor',
      target: { type: 'sponsor', id: input.sponsorId },
      details: { name: sponsor.name },
    });
    return ok({ removed: true });
  },
});
