// Puts back a league its owner deleted (O-10, step 2.133 part 1): for our own staff,
// through the internal tool only, within the 30 days, as removing a draft league is
// (step 2.150). The league is the context's; the input is its short name as typed,
// compared exactly. The database checks under a lock on the league that it is deleted
// and still within its 30 days, writes the platform log's entry and clears the mark
// (restore_deleted_league, 0039), so everything comes back as it was. The league's
// unfinished work is read first, in the same transaction, once the store has locked the
// league's row (fix round 2), and queued again once it is restored (T-626 as rewritten, restore-work.ts): the jobs that did nothing while it
// was deleted are not lost.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayActAsPlatform } from '../policy.ts';
import type { LeagueRemovalTx } from '../ports.ts';
import { restoreJobs, type RequeuedWork } from '../restore-work.ts';

export type RestoreDeletedLeagueError = {
  readonly code: 'league-not-found' | 'short-name-differs' | 'league-not-deleted' | 'too-late';
};

const errorCodes = {
  'not-found': 'league-not-found',
  'short-name-differs': 'short-name-differs',
  'not-deleted': 'league-not-deleted',
  'too-late': 'too-late',
} as const;

export const restoreDeletedLeague = defineCommand({
  name: 'leagues.restore_deleted',
  permission: 'platform-staff',
  input: z.object({ typedSlug: z.string().min(1).max(100) }),
  allowed: (context, _input, tx: LeagueRemovalTx) => mayActAsPlatform(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<
    Result<{ logEntryId: string; requeued: RequeuedWork }, RestoreDeletedLeagueError>
  > => {
    const work = await tx.leagueRemoval.unfinishedWork();
    const outcome = await tx.leagueRemoval.restoreDeletedLeague(input.typedSlug);
    if (outcome.restored) {
      const { jobs, said } = restoreJobs(work, context.leagueId);
      for (const job of jobs) await tx.jobs.enqueue(job);
      return ok({ logEntryId: outcome.logEntryId, requeued: said });
    }
    return fail({ code: errorCodes[outcome.why] });
  },
});
