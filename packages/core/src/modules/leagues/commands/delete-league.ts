// Deletes a league that has been used (O-10, step 2.133 part 1). The owner only (O-7:
// `league.delete` is one of the three things only the owner may do); asking for the
// password again first is the server's, as for every dangerous action (T-70). The
// league is the context's, never one named in the input; the input is the version the
// person saw, so a league changed meanwhile is not deleted on an old screen.
//
// Deleting hides the league at once from everyone: it is marked deleted (and by whom)
// and every read then treats it as in the bin, so its pages, the API and every command in
// it answer "not found" (T-613). Nothing else is changed, so our staff can put it back as
// it was for 30 days (leagues.restore_deleted); then the nightly timer erases it
// (purgeDeletedLeague, through purge_league_history, T-220). People's accounts are not
// deleted, only their records in this league (O-10). Its activity log keeps the entry
// until the league goes.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayDeleteLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export type DeleteLeagueError = { readonly code: 'changed-since-read' };

export const deleteLeague = defineCommand({
  name: 'leagues.delete',
  permission: 'league.delete',
  input: z.object({ version: z.number().int().positive() }),
  allowed: (context, _input, tx: LeaguesTx) => mayDeleteLeague(context, tx),
  run: async ({ context, input, tx }): Promise<Result<{ leagueId: string }, DeleteLeagueError>> => {
    const accountId = context.accountId;
    if (accountId === null) throw new Error('leagues.delete: allowed without an account.');
    const league = await tx.leagues.currentLeague();
    if (league === undefined) throw new Error('leagues.delete: the league is gone.');
    if (league.version !== input.version) return fail({ code: 'changed-since-read' });
    // Logged first, while the league is still in sight of every read.
    await recordActivity(tx, context, {
      action: 'leagues.delete',
      target: { type: 'league', id: context.leagueId },
    });
    const version = await tx.leagues.deleteLeague(input.version, accountId);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    return ok({ leagueId: context.leagueId });
  },
});
