// One team as the admin's Teams screens show it (step 2.293, T-928): its season, so a
// team's own page and its forms work on the team's own season, whichever program it is
// of, not on the league's current one. It changes nothing, but runs in the same shape as
// a command (record 014), and only for those who may manage the team (`teams.manage` at
// its season's program, P4 §4): an admin limited to one program is refused another
// program's team. A team in the bin is answered too, marked, so its page can offer it back.
// It still answers in an archived league.
import { z } from 'zod';
import { hasPermission } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { teamScope } from '../policy.ts';
import type { TeamRecord, TeamsTx } from '../ports.ts';

export type GetTeamError = { readonly code: 'team-not-found' };

export const getTeam = defineCommand({
  name: 'teams.get_team',
  permission: 'teams.manage',
  input: z.object({ teamId: z.uuid() }),
  allowed: async (context, input, tx: TeamsTx) =>
    hasPermission(context, tx, 'teams.manage', await teamScope(tx, input.teamId)),
  run: async ({ input, tx }): Promise<Result<TeamRecord, GetTeamError>> => {
    const team = await tx.teams.find(input.teamId);
    if (team === undefined) return fail({ code: 'team-not-found' });
    return ok(team);
  },
});
