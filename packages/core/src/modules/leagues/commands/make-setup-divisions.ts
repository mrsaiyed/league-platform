// The set-up's "How many divisions?" (step 2.269, S-227): makes that many empty divisions in
// a season, at the top level after any it holds, and keeps about how many teams the league
// plans for, for "Generate schedule" (2.74). The names are sent by the screen, in the
// league's own word ("Conference 1"), so no text is made here; "You can name them later".
// It does only what "Add a division" does, once a name, in one transaction: a name the
// season holds already, or two the same whatever the capitals, refuses the whole save.
// Asked league-wide (the set-up is the whole league's), so an admin limited to one program
// cannot set the league's team count. Refused in an archived season (O-12) and in an
// archived or suspended league (U-9). Sent no season (a league made with `league:make
// --empty` that skipped the type screen), it uses the current season, or makes one by the
// name sent, in this same transaction (fix 2): a season an earlier broken try made under
// that name is reused, never refused as taken.
import { z } from 'zod';
import { leagueScope, recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { seasonIsArchived } from '../archived-season.ts';
import { divisionName } from '../division-fields.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';
import { seasonMadeOrReused, type SeasonMadeTx } from '../season-made-or-reused.ts';

export type MakeSetupDivisionsError = {
  readonly code:
    | 'season-not-found'
    | 'division-name-taken'
    | 'season-slug-taken'
    | 'changed-since-read';
};

/** The most divisions the set-up makes at once; more are added by hand. */
export const setupDivisionsMax = 20;

export const makeSetupDivisions = defineCommand({
  name: 'leagues.make_setup_divisions',
  permission: 'divisions.manage',
  refusedInArchivedSeason: (input: { readonly seasonId: string | null }, tx: LeaguesTx) =>
    input.seasonId === null
      ? Promise.resolve(false)
      : seasonIsArchived({ seasonId: input.seasonId }, tx),
  input: z.object({
    /** The season to make them in; null: the current one, made first when there is none. */
    seasonId: z.uuid().nullable(),
    /** The season to make when the league has none (or the one made earlier by this name). */
    newSeason: z
      .object({
        name: z.string().trim().min(1).max(120),
        slug: z
          .string()
          .max(60)
          .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
      })
      .optional(),
    names: z.array(divisionName).max(setupDivisionsMax),
    /** About how many teams; null clears it, left out keeps it. */
    plannedTeamCount: z.number().int().min(2).max(400).nullable().optional(),
  }),
  allowed: (context, _input, tx: SeasonMadeTx) =>
    mayEditLeague(context, tx, 'divisions.manage', leagueScope),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ divisionIds: readonly string[] }, MakeSetupDivisionsError>> => {
    let seasonId = input.seasonId;
    if (seasonId === null) {
      await tx.leagues.lockLeague();
      const program = await tx.leagues.findProgram(undefined);
      if (program === undefined) return fail({ code: 'season-not-found' });
      const current = (await tx.leagues.currentSeasonOf(program.id)) ?? null;
      if (current !== null) seasonId = current;
      else if (input.newSeason === undefined) return fail({ code: 'season-not-found' });
      else {
        const made = await seasonMadeOrReused(tx, context, program.id, input.newSeason);
        if (typeof made === 'string') return fail({ code: made });
        seasonId = made.seasonId;
      }
    } else if ((await tx.leagues.seasonProgramId(seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    const folded = input.names.map((name) => name.toLocaleLowerCase());
    if (new Set(folded).size !== folded.length) return fail({ code: 'division-name-taken' });
    const topLevel = (await tx.divisions.list(seasonId)).filter((d) => d.parentDivisionId === null);
    let sort = topLevel.reduce((next, d) => Math.max(next, d.sort + 1), 0);
    const divisionIds: string[] = [];
    for (const name of input.names) {
      const created = await tx.divisions.create({
        seasonId,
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
      target: { type: 'season', id: seasonId },
      details: { divisions: input.names.length },
    });
    return ok({ divisionIds });
  },
});
