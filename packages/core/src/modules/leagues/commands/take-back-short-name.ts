// Our staff take back a short name (P2: "we can take back a name that impersonates
// another organization", in the terms), step 2.136, S-269. The name may be any the league
// holds: its current one, typed as shown, with a new short name our staff choose; or a
// former one that still forwards to it, whose forward is dropped (no new name then). The
// taken-back name does not forward (a forward would keep the impersonation working), is
// kept from THIS league so its owner cannot rename it back, and is free at once for every
// other league. Staff only, with a reason; the new name must pass the same rules as any
// short name (U-7, the blocked list). The security log keeps both names and the reason;
// the league's own activity log gets a line by SR Leagues, without the reason (S-272).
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
    | 'new-short-name-needed'
    | 'new-short-name-not-needed'
    | 'changed-since-read';
};

export const takeBackShortName = defineCommand({
  name: 'leagues.take_back_short_name',
  permission: 'platform-staff',
  input: z.object({
    typedSlug: z.string().min(1).max(100),
    newSlug: shortNameSchema.optional(),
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
    const taken = input.typedSlug;
    if (taken !== league.slug) {
      if (!league.formerSlugs.includes(taken)) return fail({ code: 'short-name-differs' });
      if (input.newSlug !== undefined) return fail({ code: 'new-short-name-not-needed' });
      await tx.staffLeague.dropForward(taken);
      await tx.staffLeague.withholdShortName(taken);
      const logEntryId = await tx.staffLeague.recordSecurity({
        kind: 'league.short_name_taken_back',
        reason: input.reason,
        details: { forward: taken },
      });
      await tx.staffLeague.recordLeagueActivity({
        action: 'leagues.take_back_short_name',
        details: { name: taken, slug: league.slug },
      });
      return ok({ version: league.version, logEntryId });
    }
    if (input.newSlug === undefined) return fail({ code: 'new-short-name-needed' });
    if (input.newSlug === league.slug) return fail({ code: 'same-short-name' });
    if (isBlockedShortName(input.newSlug)) return fail({ code: 'short-name-blocked' });
    const version = await tx.staffLeague.takeBackShortName(input.newSlug, league.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    if (version === 'taken') return fail({ code: 'short-name-taken' });
    // A league that renamed away from this name and back still forwards from it to
    // itself; drop that forward too, or the name keeps opening this league (S-269).
    await tx.staffLeague.dropForward(taken);
    await tx.staffLeague.withholdShortName(taken);
    const logEntryId = await tx.staffLeague.recordSecurity({
      kind: 'league.short_name_taken_back',
      reason: input.reason,
      details: { from: league.slug, to: input.newSlug },
    });
    await tx.staffLeague.recordLeagueActivity({
      action: 'leagues.take_back_short_name',
      details: { name: taken, slug: input.newSlug },
    });
    emit({ type: leagueShortNameChanged, leagueId: context.leagueId });
    return ok({ version, logEntryId });
  },
});
