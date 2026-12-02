// Moves a league between draft, live, archived and suspended (U-9) along the
// allowed changes in league-states.ts. The owner and admins publish and archive; only our
// staff suspend and lift a suspension, through their own commands (step 2.136). Anything else is an "illegal-transition".
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { leagueStatusChanged } from '../events.ts';
import { findTransition } from '../league-states.ts';
import { leagueStatuses, type LeagueStatus } from '../league-values.ts';
import { mayChangeLeagueSettings } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';
import { readPublishChecks } from '../queries/read-publish-checks.ts';
import { firstUnmetCheck, type PublishCheckKey } from '../rules/publish-checks.ts';

export type SetLeagueStatusError = {
  readonly code:
    | 'illegal-transition'
    | 'changed-since-read'
    // P3 §3's "Must fix" list (step 2.240): publishing a draft waits for each, and the
    // first one not met is the refusal, each with its own sentence.
    | 'no-contact-email'
    | 'privacy-not-chosen';
};

const unmetCodes: Readonly<Record<PublishCheckKey, SetLeagueStatusError['code']>> = {
  contactEmail: 'no-contact-email',
  privacyChosen: 'privacy-not-chosen',
};

export const setLeagueStatus = defineCommand({
  name: 'leagues.set_status',
  // The owner's and admins' changes (publish, archive, bring back). Suspending and
  // lifting a suspension are refused to everyone here (step 2.136).
  permission: 'league.settings',
  input: z.object({ status: z.enum(leagueStatuses), version: z.number().int().positive() }),
  allowed: async (context, input, tx: LeaguesTx) => {
    const league = await tx.leagues.currentLeague();
    if (league === undefined) return false;
    // A change not in the table is refused by the command with its own error, to
    // anyone who could have made some change of the owner's or an admin's.
    // Suspending and lifting a suspension are our staff's own commands, each with a
    // reason and its security-log entry (suspend-league.ts, lift-suspension.ts; step
    // 2.136, T-911): nobody makes them here.
    if (findTransition(league.status, input.status)?.by === 'platform') return false;
    return mayChangeLeagueSettings(context, tx);
  },
  run: async ({
    context,
    input,
    tx,
    emit,
  }): Promise<Result<{ status: LeagueStatus; version: number }, SetLeagueStatusError>> => {
    const league = await tx.leagues.currentLeague();
    if (league === undefined) throw new Error('leagues.set_status: the league is gone.');
    if (league.version !== input.version) return fail({ code: 'changed-since-read' });
    if (findTransition(league.status, input.status) === undefined) {
      return fail({ code: 'illegal-transition' });
    }
    // Publishing (draft to live) is held back by what must be put right first; bringing
    // an archived league back is not publishing it anew.
    if (league.status === 'draft' && input.status === 'live') {
      const unmet = firstUnmetCheck(await readPublishChecks(tx));
      if (unmet !== undefined) return fail({ code: unmetCodes[unmet] });
    }
    const version = await tx.leagues.setStatus(input.status, input.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'leagues.set_status',
      target: { type: 'league', id: context.leagueId },
      details: { status: input.status },
    });
    emit({ type: leagueStatusChanged, leagueId: context.leagueId });
    return ok({ status: input.status, version });
  },
});
