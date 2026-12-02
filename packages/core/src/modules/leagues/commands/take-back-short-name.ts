// Our staff take back a short name (P2: "we can take back a name that impersonates
// another organization", in the terms), step 2.136, S-269. The league is given a new
// short name our staff choose; the old one does not forward (a forward would keep the
// impersonation working) and is free at once for whoever it belongs to. Staff only, with
// a reason, and the old short name typed as shown; the new name must pass the same rules
// as any short name (U-7, the blocked list). The security log keeps both names.
import { z } from 'zod';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { leagueShortNameChanged } from '../events.ts';
import { mayActAsPlatform } from '../policy.ts';
import type { StaffLeagueTx } from '../ports.ts';
import { isBlockedShortName, shortNameSchema } from '../short-names.ts';
import { staffReason } from '../staff-action-input.ts';

export type TakeBackShortNameError = {
  readonly code:
    | 'league-not-found'
    | 'short-name-differs'
    | 'short-name-blocked'
    | 'short-name-taken'
    | 'same-short-name'
    | 'changed-since-read';
};

export const takeBackShortName = defineCommand({
  name: 'leagues.take_back_short_name',
  permission: 'platform-staff',
  input: z.object({
    typedSlug: z.string().min(1).max(100),
    newSlug: shortNameSchema,
    reason: staffReason,
  }),
  allowed: (context, _input, tx: StaffLeagueTx) => mayActAsPlatform(context, tx),
  run: async ({
    input,
    tx,
    context,
    emit,
  }): Promise<Result<{ version: number; logEntryId: string }, TakeBackShortNameError>> => {
    const league = await tx.staffLeague.lockedLeague();
    if (league === undefined) return fail({ code: 'league-not-found' });
    if (league.slug !== input.typedSlug) return fail({ code: 'short-name-differs' });
    if (input.newSlug === league.slug) return fail({ code: 'same-short-name' });
    if (isBlockedShortName(input.newSlug)) return fail({ code: 'short-name-blocked' });
    const version = await tx.staffLeague.takeBackShortName(input.newSlug, league.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    if (version === 'taken') return fail({ code: 'short-name-taken' });
    const logEntryId = await tx.staffLeague.recordSecurity({
      kind: 'league.short_name_taken_back',
      reason: input.reason,
      details: { from: league.slug, to: input.newSlug },
    });
    emit({ type: leagueShortNameChanged, leagueId: context.leagueId });
    return ok({ version, logEntryId });
  },
});
