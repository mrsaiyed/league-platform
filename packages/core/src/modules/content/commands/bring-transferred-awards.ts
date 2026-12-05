// Brings one season's awards from the old site (step 2.282, F-3): for the source
// transfer only, as keepForfeitOldScore is, so it is a caller-only command no form or
// job reaches (T-746). Every row comes with an id the transfer worked out from the
// source (T-608): one already there is left as it is (an admin's rename stands) and
// counted as found, so a second run changes nothing. Every round and team given must be
// the season's own (fix 1), and every person must hold a place on one of its teams
// (2.299): an award never lands under another season's week or on a stranger to it. It writes
// into a completed or archived season on purpose: bringing a finished season's awards is
// what a transfer is for (T-921), so it names no archived-season check.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';
import { awardTypeNameMax } from './rename-award-type.ts';

export type BringTransferredAwardsError = {
  readonly code: 'season-not-found' | 'not-in-season';
};

export type BroughtAwards = {
  readonly typesMade: number;
  readonly awardsMade: number;
  readonly awardsFound: number;
};

const sort = z.number().int().min(0).max(1000);

export const bringTransferredAwards = defineCommand({
  name: 'content.bring_transferred_awards',
  permission: 'content.edit',
  input: z.object({
    seasonId: z.uuid(),
    types: z
      .array(
        z.object({
          id: z.uuid(),
          name: z.string().trim().min(1).max(awardTypeNameMax),
          sourceKey: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
          sortOrder: sort,
          /** Weekly, or the season's own (step 2.305: champion, MVP and the rest). */
          cadence: z.enum(['round', 'season']),
        }),
      )
      .max(50),
    awards: z
      .array(
        z
          .object({
            id: z.uuid(),
            sourceKey: z.string().min(1).max(200),
            awardTypeId: z.uuid(),
            roundId: z.uuid().nullable(),
            personId: z.uuid().nullable(),
            teamId: z.uuid().nullable(),
            note: z.string().trim().min(1).max(120).nullable(),
            sortOrder: sort,
          })
          .refine(
            (a) => [a.personId, a.teamId, a.note].filter((x) => x !== null).length <= 1,
            'one winner',
          ),
      )
      .max(5000),
  }),
  allowed: (context, _input, tx: ContentTx) => mayEditContent(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<BroughtAwards, BringTransferredAwardsError>> => {
    if (!(await tx.content.seasonThere(input.seasonId))) return fail({ code: 'season-not-found' });
    const parts = {
      roundIds: input.awards.flatMap((a) => (a.roundId === null ? [] : [a.roundId])),
      teamIds: input.awards.flatMap((a) => (a.teamId === null ? [] : [a.teamId])),
      personIds: input.awards.flatMap((a) => (a.personId === null ? [] : [a.personId])),
    };
    if (!(await tx.content.seasonHoldsAll(input.seasonId, parts))) {
      return fail({ code: 'not-in-season' });
    }
    let typesMade = 0;
    for (const type of input.types) {
      if (await tx.content.insertAwardType(type)) typesMade += 1;
    }
    let awardsMade = 0;
    for (const award of input.awards) {
      if (await tx.content.insertAward({ ...award, seasonId: input.seasonId })) awardsMade += 1;
    }
    const brought = { typesMade, awardsMade, awardsFound: input.awards.length - awardsMade };
    if (typesMade + awardsMade > 0) {
      await recordActivity(tx, context, {
        action: 'content.bring_transferred_awards',
        target: { type: 'season', id: input.seasonId },
        details: { typesMade, awardsMade },
      });
    }
    return ok(brought);
  },
});
