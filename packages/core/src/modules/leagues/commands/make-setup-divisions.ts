// The set-up's "How many divisions?" (step 2.269, S-227): makes that many empty divisions in
// a season, at the top level after any it holds, and keeps about how many teams the league
// plans for, for "Generate schedule" (2.74). The names are sent by the screen, in the
// league's own word ("Conference 1"), so no text is made here; "You can name them later".
// It does only what "Add a division" does, once a name, in one transaction: a name the
// season holds already, or two the same whatever the capitals, refuses the whole save.
// Asked league-wide (the set-up is the whole league's), so an admin limited to one program
// cannot set the league's team count. Refused in an archived season (O-12) and in an
// archived or suspended league (U-9).
import { z } from 'zod';
import { leagueScope, recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { seasonIsArchived } from '../archived-season.ts';
import { divisionName } from '../division-fields.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export type MakeSetupDivisionsError = {
  readonly code: 'season-not-found' | 'division-name-taken';
};

/** The most divisions the set-up makes at once; more are added by hand. */
export const setupDivisionsMax = 20;

export const makeSetupDivisions = defineCommand({
  name: 'leagues.make_setup_divisions',
  permission: 'divisions.manage',
  refusedInArchivedSeason: seasonIsArchived,
  input: z.object({
    seasonId: z.uuid(),
    names: z.array(divisionName).max(setupDivisionsMax),
    /** About how many teams; null clears it, left out keeps it. */
    plannedTeamCount: z.number().int().min(2).max(400).nullable().optional(),
  }),
  allowed: (context, _input, tx: LeaguesTx) =>
    mayEditLeague(context, tx, 'divisions.manage', leagueScope),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ divisionIds: readonly string[] }, MakeSetupDivisionsError>> => {
    if ((await tx.leagues.seasonProgramId(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    const folded = input.names.map((name) => name.toLocaleLowerCase());
    if (new Set(folded).size !== folded.length) return fail({ code: 'division-name-taken' });
    const topLevel = (await tx.divisions.list(input.seasonId)).filter(
      (d) => d.parentDivisionId === null,
    );
    let sort = topLevel.reduce((next, d) => Math.max(next, d.sort + 1), 0);
    const divisionIds: string[] = [];
    for (const name of input.names) {
      const created = await tx.divisions.create({
        seasonId: input.seasonId,
        parentDivisionId: null,
        name,
        color: null,
        sort: Math.min(sort, 100000),
      });
      if (created === 'name-taken') return fail({ code: 'division-name-taken' });
      divisionIds.push(created);
      sort += 1;
    }
    if (input.plannedTeamCount !== undefined) {
      const kept = await tx.leagues.changeSetup({ plannedTeamCount: input.plannedTeamCount });
      if (kept === undefined) throw new Error('leagues.make_setup_divisions: the league is gone.');
    }
    await recordActivity(tx, context, {
      action: 'leagues.make_setup_divisions',
      target: { type: 'season', id: input.seasonId },
      details: { divisions: input.names.length },
    });
    return ok({ divisionIds });
  },
});
