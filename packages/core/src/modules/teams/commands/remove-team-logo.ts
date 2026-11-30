// Removes a team's logo (step 2.274, S-241): the team is shown by its initials and color
// again. Removing a logo that is not kept changes nothing and logs nothing.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import type { LogosTx } from '../../leagues/index.ts';
import { mayChangeTeams, teamScope } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import { teamInArchivedSeason } from '../archived-season.ts';

export type RemoveTeamLogoError = { readonly code: 'team-not-found' };

export const removeTeamLogo = defineCommand({
  name: 'teams.remove_logo',
  permission: 'teams.manage',
  refusedInArchivedSeason: teamInArchivedSeason,
  input: z.object({ teamId: z.uuid() }),
  allowed: async (context, input, tx: TeamsTx & LogosTx) =>
    mayChangeTeams(context, tx, await teamScope(tx, input.teamId)),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ removed: boolean }, RemoveTeamLogoError>> => {
    const team = await tx.teams.find(input.teamId);
    if (team === undefined || team.binned) return fail({ code: 'team-not-found' });
    const removed = await tx.logos.remove(team.id);
    if (removed) {
      await recordActivity(tx, context, {
        action: 'teams.remove_logo',
        target: { type: 'team', id: team.id },
      });
    }
    return ok({ removed });
  },
});
