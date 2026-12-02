// What giving and changing an award check alike (step 2.305): one winner, a person or a
// team; a round for a weekly award and none for a season's; and every one of them the
// season's own (the fence: of this league and season, a person by a roster place in it).
// A person is given only by someone who may see people (`people.read`, fix round 1): an
// editor, who may not, sees no person to choose and cannot name one by hand either.
import { z } from 'zod';
import type { CommandContext } from '../../../command/index.ts';
import { hasPermission, leagueScope } from '../../access/index.ts';
import type { AwardCadence, AwardWinner, ContentTx } from '../ports.ts';

export const awardWinnerInput = {
  roundId: z.uuid().nullable(),
  personId: z.uuid().nullable(),
  teamId: z.uuid().nullable(),
};

export type AwardWinnerError = {
  readonly code:
    | 'one-winner'
    | 'round-needed'
    | 'no-round-for-season-award'
    | 'not-in-season'
    | 'people-not-allowed';
};

export async function winnerProblem(
  context: CommandContext,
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
  if (winner.personId !== null && !(await hasPermission(context, tx, 'people.read', leagueScope))) {
    return { code: 'people-not-allowed' };
  }
  const held = await tx.content.seasonHoldsAll(seasonId, {
    roundIds: winner.roundId === null ? [] : [winner.roundId],
    teamIds: winner.teamId === null ? [] : [winner.teamId],
    personIds: winner.personId === null ? [] : [winner.personId],
    // Given by hand: a team or person in the bin is not offered, nor taken (fix round 1).
    notBinned: true,
  });
  return held ? undefined : { code: 'not-in-season' };
}
