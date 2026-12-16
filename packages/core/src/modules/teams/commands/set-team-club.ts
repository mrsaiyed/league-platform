// Puts a team in a school (a club, T3 §4), or takes it out with null (step 2.353, fix 1,
// S-428). The team then takes the school's place unless it has a home venue or a place of
// its own (S-415). Only those who manage the season's teams do it (`teams.manage` at its
// program), as they say where the team is; never in an archived season (O-12). The school
// must be the league's and not in the bin.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { teamInArchivedSeason } from '../archived-season.ts';
import { mayChangeTeams, teamScope } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import type { PlacesTx } from '../team-place.ts';

export type SetTeamClubError = {
  readonly code: 'team-not-found' | 'club-not-found' | 'changed-since-read';
};

export const setTeamClub = defineCommand({
  name: 'teams.set_team_club',
  permission: 'teams.manage',
  refusedInArchivedSeason: teamInArchivedSeason,
  input: z.object({
    teamId: z.uuid(),
    version: z.number().int().positive(),
    /** A school of the league, or null for none. */
    clubId: z.uuid().nullable(),
  }),
  allowed: async (context, input, tx: TeamsTx & PlacesTx) =>
    mayChangeTeams(context, tx, await teamScope(tx, input.teamId)),
  run: async ({ context, input, tx }): Promise<Result<{ version: number }, SetTeamClubError>> => {
    const team = await tx.teams.find(input.teamId);
    if (team === undefined || team.binned) return fail({ code: 'team-not-found' });
    if (team.version !== input.version) return fail({ code: 'changed-since-read' });
    if (input.clubId !== null) {
      // Held shared: a bin of the school waits for this, or is seen here (fix 2).
      const club = await tx.teamPlaces.lockClubShared(input.clubId);
      if (club === undefined || club.binned) return fail({ code: 'club-not-found' });
    }
    const version = await tx.teamPlaces.setTeamClub(team.id, input.clubId, team.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'teams.set_team_club',
      target: { type: 'team', id: team.id },
      details: { inClub: input.clubId !== null },
    });
    return ok({ version });
  },
});
