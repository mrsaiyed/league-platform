// What giving and changing an award check alike (step 2.305): one winner, a person or a
// team; a round for a weekly award and none for a season's; and every one of them the
// season's own (the fence: of this league and season, a person by a roster place in it).
import { z } from 'zod';
import type { AwardCadence, AwardWinner, ContentTx } from '../ports.ts';

export const awardWinnerInput = {
  roundId: z.uuid().nullable(),
  personId: z.uuid().nullable(),
  teamId: z.uuid().nullable(),
};

export type AwardWinnerError = {
  readonly code: 'one-winner' | 'round-needed' | 'no-round-for-season-award' | 'not-in-season';
};

export async function winnerProblem(
  tx: ContentTx,
  seasonId: string,
  cadence: AwardCadence,
  winner: AwardWinner,
): Promise<AwardWinnerError | undefined> {
  if ((winner.personId === null) === (winner.teamId === null)) return { code: 'one-winner' };
  if (cadence === 'round' && winner.roundId === null) return { code: 'round-needed' };
  if (cadence === 'season' && winner.roundId !== null) {
    return { code: 'no-round-for-season-award' };
  }
  const held = await tx.content.seasonHoldsAll(seasonId, {
    roundIds: winner.roundId === null ? [] : [winner.roundId],
    teamIds: winner.teamId === null ? [] : [winner.teamId],
    personIds: winner.personId === null ? [] : [winner.personId],
  });
  return held ? undefined : { code: 'not-in-season' };
}
