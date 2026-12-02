// What Admin → Awards draws for one season (step 2.305): the awards given, and whom and when
// each may be given (its rounds, teams and rostered people). Staff see names in full, as on
// the people screens; a kept note is shown here, to those who may edit, only (T-921).
import { z } from 'zod';
import { hasPermission, leagueScope } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditContent } from '../policy.ts';
import type { AwardChoices, ContentTx, GivenAwardRecord } from '../ports.ts';

export type SeasonAwardsView = {
  readonly awards: readonly GivenAwardRecord[];
  readonly choices: AwardChoices;
  /** Whether the reader may give, change and remove now (the league not read-only). */
  readonly mayEdit: boolean;
};

export type ReadSeasonAwardsError = { readonly code: 'season-not-found' };

export const readSeasonAwards = defineCommand({
  name: 'content.read_season_awards',
  permission: 'content.edit',
  input: z.object({ seasonId: z.uuid() }),
  // A read: it works in an archived or suspended league too (U-9), for whoever may edit.
  allowed: (context, _input, tx: ContentTx) =>
    hasPermission(context, tx, 'content.edit', leagueScope),
  run: async ({ context, input, tx }): Promise<Result<SeasonAwardsView, ReadSeasonAwardsError>> => {
    if (!(await tx.content.seasonThere(input.seasonId))) return fail({ code: 'season-not-found' });
    return ok({
      awards: await tx.content.listGivenAwards(input.seasonId),
      choices: await tx.content.awardChoices(input.seasonId),
      mayEdit: await mayEditContent(context, tx),
    });
  },
});
