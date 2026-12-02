// The set-up's own read (step 2.269, S-227): whether the admin home offers the short set-up,
// the kind of league last applied, about how many teams, and the season the divisions screen
// makes its divisions in (the default program's current one; null when the league has none,
// as a league made with `league:make --empty`). Offered while the league has not been set up
// and is not read-only (archived or suspended, U-9); a league already set up is never offered
// it again. The owner and admins read it (`league.settings`, P4 §4).
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { readOnlyStatuses } from '../league-states.ts';
import { mayChangeLeagueSettings } from '../policy.ts';
import type { LeagueSetup, LeaguesTx, ProgramSport } from '../ports.ts';

export type LeagueSetupView = LeagueSetup & {
  readonly offered: boolean;
  readonly currentSeasonId: string | null;
  /** The default program's sport (step 2.290): the set-up's first screen starts from it. */
  readonly sport: ProgramSport | null;
};

export const readLeagueSetup = defineCommand({
  name: 'leagues.read_setup',
  permission: 'league.settings',
  input: z.object({}),
  allowed: (context, _input, tx: LeaguesTx) => mayChangeLeagueSettings(context, tx),
  run: async ({ tx }): Promise<Result<LeagueSetupView, never>> => {
    const league = await tx.leagues.currentLeague();
    const setup = await tx.leagues.leagueSetup();
    // The policy just read the league in this same transaction.
    if (league === undefined || setup === undefined) {
      throw new Error('leagues.read_setup: the league is gone.');
    }
    const program = await tx.leagues.findProgram(undefined);
    const currentSeasonId =
      program === undefined ? undefined : await tx.leagues.currentSeasonOf(program.id);
    const sport = program === undefined ? undefined : await tx.leagues.programSport(program.id);
    return ok({
      ...setup,
      offered: setup.setUpAt === null && !readOnlyStatuses.includes(league.status),
      currentSeasonId: currentSeasonId ?? null,
      sport: sport ?? null,
    });
  },
});
