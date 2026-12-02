// Our staff lift a suspension (U-9, step 2.136): the league goes back to draft, whatever
// it was before, so nothing is published by surprise; its owner or an admin publishes it
// again. Staff only, with a reason (S-270) and the short name typed as shown; the
// security log's entry is written in the same transaction.
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { leagueStatusChanged } from '../events.ts';
import { findTransition } from '../league-states.ts';
import { mayActAsPlatform } from '../policy.ts';
import type { StaffLeagueTx } from '../ports.ts';
import { staffActionInput } from '../staff-action-input.ts';
import type { StaffLeagueError } from './suspend-league.ts';

export const liftSuspension = defineCommand({
  name: 'leagues.lift_suspension',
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
    if (league.status !== 'suspended' || findTransition('suspended', 'draft')?.by !== 'platform') {
      return fail({ code: 'illegal-transition' });
    }
    const version = await tx.staffLeague.setStatus('draft', league.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    const logEntryId = await tx.staffLeague.recordSecurity({
      kind: 'league.suspension_lifted',
      reason: input.reason,
      details: { to: 'draft' },
    });
    await tx.staffLeague.recordLeagueActivity({ action: 'leagues.lift_suspension', details: {} });
    emit({ type: leagueStatusChanged, leagueId: context.leagueId });
    return ok({ version, logEntryId });
  },
});
