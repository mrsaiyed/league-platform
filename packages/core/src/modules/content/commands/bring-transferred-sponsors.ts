// Brings one season's sponsors from the old site (step 2.283, T-935): for the source
// transfer only, as bringTransferredAwards is, so it is a caller-only command no form or
// job reaches (T-746). Every row comes with an id the transfer worked out from the source
// (T-608): one already there, even one an admin removed, is left as it is and counted as
// found, so a second run changes nothing and a removed sponsor does not come back. Every
// division given must be the season's own. It writes into a completed or archived season
// on purpose: bringing a finished season's sponsors is what a transfer is for.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';
import { sponsorName, sponsorTier, sponsorsPerSeasonMax } from './sponsor-fields.ts';

export type BringTransferredSponsorsError = {
  readonly code: 'season-not-found' | 'not-in-season';
};

export type BroughtSponsors = { readonly sponsorsMade: number; readonly sponsorsFound: number };

export const bringTransferredSponsors = defineCommand({
  name: 'content.bring_transferred_sponsors',
  permission: 'content.edit',
  input: z.object({
    seasonId: z.uuid(),
    sponsors: z
      .array(
        z.object({
          id: z.uuid(),
          sourceKey: z.string().min(1).max(200),
          divisionId: z.uuid().nullable(),
          tier: sponsorTier,
          name: sponsorName,
          sortOrder: z.number().int().min(0).max(1000),
        }),
      )
      .max(sponsorsPerSeasonMax),
  }),
  allowed: (context, _input, tx: ContentTx) => mayEditContent(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<BroughtSponsors, BringTransferredSponsorsError>> => {
    if (!(await tx.content.seasonThere(input.seasonId))) return fail({ code: 'season-not-found' });
    const divisionIds = input.sponsors.flatMap((s) =>
      s.divisionId === null ? [] : [s.divisionId],
    );
    if (!(await tx.content.seasonHoldsDivisions(input.seasonId, divisionIds))) {
      return fail({ code: 'not-in-season' });
    }
    let sponsorsMade = 0;
    for (const sponsor of input.sponsors) {
      if (await tx.content.insertTransferredSponsor({ ...sponsor, seasonId: input.seasonId })) {
        sponsorsMade += 1;
      }
    }
    if (sponsorsMade > 0) {
      await recordActivity(tx, context, {
        action: 'content.bring_transferred_sponsors',
        target: { type: 'season', id: input.seasonId },
        details: { sponsorsMade },
      });
    }
    return ok({ sponsorsMade, sponsorsFound: input.sponsors.length - sponsorsMade });
  },
});
