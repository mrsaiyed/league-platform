// Our staff take a league down (U-9: abuse or non-payment, with notice), step 2.136.
// Staff only, with a reason (S-270), and the short name typed as shown, compared
// exactly, so the wrong league is never suspended. Under a lock on the league's row it
// must be in a state the table lets us suspend (draft, live or archived); the security
// log's entry, with the reason, is written in the same transaction, and a line in the
// league's own activity log by SR Leagues, without the reason (S-272). A suspended league
// is "not found" to everyone but its owner and admins (S-126), who can still export it.
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { leagueStatusChanged } from '../events.ts';
import { findTransition } from '../league-states.ts';
import { mayActAsPlatform } from '../policy.ts';
import type { StaffLeagueTx } from '../ports.ts';
import { staffActionInput } from '../staff-action-input.ts';

export type StaffLeagueError = {
  readonly code:
    | 'league-not-found'
    | 'short-name-differs'
    | 'illegal-transition'
    | 'changed-since-read';
};

export const suspendLeague = defineCommand({
  name: 'leagues.suspend',
  permission: 'platform-staff',
  input: staffActionInput,
  allowed: (context, _input, tx: StaffLeagueTx) => mayActAsPlatform(context, tx),
  run: async ({
    input,
    tx,
    context,
    emit,
  }): Promise<Result<{ version: number; logEntryId: string }, StaffLeagueError>> => {
    const league = await tx.staffLeague.lockedLeague();
    if (league === undefined) return fail({ code: 'league-not-found' });
    if (league.slug !== input.typedSlug) return fail({ code: 'short-name-differs' });
    if (findTransition(league.status, 'suspended')?.by !== 'platform') {
      return fail({ code: 'illegal-transition' });
    }
    const version = await tx.staffLeague.setStatus('suspended', league.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    const logEntryId = await tx.staffLeague.recordSecurity({
      kind: 'league.suspended',
      reason: input.reason,
      details: { from: league.status },
    });
    await tx.staffLeague.recordLeagueActivity({ action: 'leagues.suspend', details: {} });
    emit({ type: leagueStatusChanged, leagueId: context.leagueId });
    return ok({ version, logEntryId });
  },
});
