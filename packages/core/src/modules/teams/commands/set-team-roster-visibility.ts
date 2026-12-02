// Sets whether a team's roster is public (S-259): shown (every team's starting value) or
// staff only, where its own staff and the league's admins still see its people and
// everyone else is sent none of them. Only the league's admins set it: the owner and an
// admin of the whole league (`teams.manage` across the league, T-889). An admin limited to
// one program is refused, as it is not sent a staff-only roster either (record 085); a
// coach's own say waits for stage 4. Not while the league is archived or suspended (U-9).
// It may be set on a team of a completed (archived) season, an exception to O-12 for this
// command alone (fix 3 of step 2.219): it changes what the public site shows, never a
// result, and a team not tied to the next season by lineage can be reached no other way.
// The setting belongs to the team's lineage (the same team in other seasons, T-605), not
// to one season (fix 5 of step 2.219): it is saved on EVERY team of the lineage, earlier
// and later, in the bin or not, whatever its season's status, in the one transaction, and
// the public site withholds a lineage when any of its teams says "staff only"
// (roster-visibility-sql.ts), so no order of seasons decides. Each team touched is checked
// at its own program, and one the admin may not change refuses the whole change. The save
// names the version of the team it was asked for (T-46); the others are saved as they are.
import { z } from 'zod';
import { leagueScope, recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayChangeTeams, teamScope } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import { teamRosterVisibility } from '../team-fields.ts';

export type SetTeamRosterVisibilityError = {
  readonly code: 'team-not-found' | 'changed-since-read';
};

export const setTeamRosterVisibility = defineCommand({
  name: 'teams.set_roster_visibility',
  permission: 'teams.manage',
  input: z.object({
    teamId: z.uuid(),
    version: z.number().int().positive(),
    rosterVisibility: teamRosterVisibility,
  }),
  allowed: async (context, input, tx: TeamsTx) => {
    if (!(await mayChangeTeams(context, tx, leagueScope))) return false;
    const touched = [input.teamId, ...(await tx.teams.lineageTeamIds(input.teamId))];
    for (const teamId of touched) {
      if (!(await mayChangeTeams(context, tx, await teamScope(tx, teamId)))) return false;
    }
    return true;
  },
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ version: number }, SetTeamRosterVisibilityError>> => {
    const team = await tx.teams.find(input.teamId);
    if (team === undefined || team.binned) return fail({ code: 'team-not-found' });
    if (team.version !== input.version) return fail({ code: 'changed-since-read' });
    let version = team.version;
    const changed: string[] = [];
    if (team.rosterVisibility !== input.rosterVisibility) {
      const updated = await tx.teams.update(
        team.id,
        { rosterVisibility: input.rosterVisibility },
        team.version,
      );
      if (typeof updated !== 'number') return fail({ code: 'changed-since-read' });
      version = updated;
      changed.push(team.id);
    }
    changed.push(...(await tx.teams.setLineageRosterVisibility(team.id, input.rosterVisibility)));
    for (const id of changed) {
      await recordActivity(tx, context, {
        action: 'teams.set_roster_visibility',
        target: { type: 'team', id },
        details: { rosterVisibility: input.rosterVisibility },
      });
    }
    return ok({ version });
  },
});
