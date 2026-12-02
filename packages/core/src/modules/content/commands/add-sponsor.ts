// Adds a sponsor to a season (step 2.283, T-935), last in its order: League settings →
// Your site, of the whole season or of one of its divisions. A sponsor list changes no result, so it is allowed in an archived season
// (an admin mends a finished season's list); a read-only league refuses it (U-9).
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';
import {
  sponsorDivision,
  sponsorLink,
  sponsorName,
  sponsorTier,
  sponsorsPerSeasonMax,
} from './sponsor-fields.ts';

export type AddSponsorError = {
  readonly code: 'season-not-found' | 'division-not-found' | 'too-many-sponsors';
};

export const addSponsor = defineCommand({
  name: 'content.add_sponsor',
  permission: 'content.edit',
  input: z.object({
    seasonId: z.uuid(),
    divisionId: sponsorDivision,
    tier: sponsorTier,
    name: sponsorName,
    link: sponsorLink,
  }),
  allowed: (context, _input, tx: ContentTx) => mayEditContent(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly sponsorId: string }, AddSponsorError>> => {
    if (!(await tx.content.seasonThere(input.seasonId))) return fail({ code: 'season-not-found' });
    // The division chosen must be the season's own (the fence: of this league and season).
    if (
      input.divisionId !== null &&
      !(await tx.content.seasonHoldsDivisions(input.seasonId, [input.divisionId]))
    ) {
      return fail({ code: 'division-not-found' });
    }
    const there = await tx.content.listSponsors(input.seasonId);
    if (there.length >= sponsorsPerSeasonMax) return fail({ code: 'too-many-sponsors' });
    const sponsorId = await tx.content.addSponsor(input);
    await recordActivity(tx, context, {
      action: 'content.add_sponsor',
      target: { type: 'sponsor', id: sponsorId },
      details: { name: input.name },
    });
    return ok({ sponsorId });
  },
});
