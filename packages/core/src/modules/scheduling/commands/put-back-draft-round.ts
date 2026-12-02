// "Put it back" for a round (P7 §4.3, step 2.183): drops the draft's removal of a round, so
// the draft holds it again with its own number, name and date, listed where its date puts
// it (S-61). Refused, changing nothing, when the draft does not remove the round.
import { z } from 'zod';
import { defineCommand, type Result } from '../../../command/index.ts';
import { draftBasis, editDraft, type DraftEditError, type DraftEditValue } from '../draft-edit.ts';
import { mayEditSchedule } from '../policy.ts';
import type { SchedulingTx } from '../ports.ts';
import { seasonArchivedForSchedule } from '../archived-season.ts';

export type PutBackDraftRoundError = DraftEditError;

export const putBackDraftRound = defineCommand({
  name: 'scheduling.put_back_draft_round',
  permission: 'schedule.edit',
  refusedInArchivedSeason: seasonArchivedForSchedule,
  input: z.object({ ...draftBasis, roundId: z.uuid() }),
  allowed: (context, input, tx: SchedulingTx) => mayEditSchedule(context, tx, input.seasonId),
  run: async ({ context, input, tx }): Promise<Result<DraftEditValue, PutBackDraftRoundError>> =>
    editDraft({
      context,
      tx,
      action: 'scheduling.put_back_draft_round',
      input,
      change: { kind: 'put-back-round', roundId: input.roundId },
    }),
});
