// Makes a school (a club, T3 §4; step 2.353, fix 1, S-428): a name and a short name, unique
// among the league's schools not in the bin. Its place is given after, with
// `teams.set_club_place`, and teams are put in it with `teams.set_team_club`. A school
// belongs to the whole league, not to one program or season, so only the league's own
// admins make one (`teams.manage` across the league), as only they place one (S-427); not
// while the league is archived or suspended (U-9). No season guard applies.
import { z } from 'zod';
import { leagueScope, recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayChangeTeams } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import { teamSlug } from '../team-fields.ts';
import type { PlacesTx } from '../team-place.ts';

export type CreateClubError = { readonly code: 'club-short-name-taken' };

/** A school's name: 1 to 80 characters once trimmed (0070's clubs_name_length). */
export const clubName = z.string().trim().min(1).max(80);

export const createClub = defineCommand({
  name: 'teams.create_club',
  permission: 'teams.manage',
  input: z.object({ name: clubName, shortName: teamSlug }),
  allowed: (context, _input, tx: TeamsTx & PlacesTx) => mayChangeTeams(context, tx, leagueScope),
  run: async ({ context, input, tx }): Promise<Result<{ clubId: string }, CreateClubError>> => {
    const made = await tx.teamPlaces.createClub({ name: input.name, slug: input.shortName });
    if (made === 'slug-taken') return fail({ code: 'club-short-name-taken' });
    await recordActivity(tx, context, {
      action: 'teams.create_club',
      target: { type: 'club', id: made },
      details: { name: input.name },
    });
    return ok({ clubId: made });
  },
});
