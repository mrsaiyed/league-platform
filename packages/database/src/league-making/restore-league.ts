// Restoring a league its owner deleted, from this computer (step 2.133, O-10), for
// scripts/restore-league.mjs, the twin of removeLeague with the same logins and guard.
// `previewLeagueRestore` says what would happen and changes nothing; `restoreLeague` runs
// core's restoreDeletedLeague as our staff, in one transaction of the migration login set to
// that league and account (removal-transaction.ts): the database checks under its lock that
// the league is deleted and within its 30 days, writes the platform log's entry and clears
// the mark; the league's unfinished work is queued again in the same transaction (T-626).
// It never throws: anything unexpected comes back as `failed`, with an error code only.
import { restoreDeletedLeague, type RequeuedWork } from '@srleagues/core';
import { deletedLeague, type DeletedLeagueFacts } from './deleted-league.ts';
import type { LeagueMakingTarget } from './league-making-target.ts';
import { accountByEmail, leagueHoldingShortName } from './login-queries.ts';
import { targetProblem, type TargetProblem } from './make-league.ts';
import { migrationLoginMayRemove } from './probe-removal-login.ts';
import type { LeagueRemovalRequest } from './remove-league.ts';
import { removalTransaction } from './removal-transaction.ts';

export type LeagueRestorePreview =
  | { readonly ready: false; readonly problem: TargetProblem }
  | { readonly ready: true; readonly league: undefined }
  | {
      readonly ready: true;
      readonly league: DeletedLeagueFacts;
      readonly staffAccountId: string | undefined;
    };

export type RestoreLeagueProblem =
  | TargetProblem
  | { readonly kind: 'not-found' | 'staff-unknown' | 'not-deleted' | 'too-late' }
  | { readonly kind: 'failed'; readonly reason?: string };

export type RestoreLeagueOutcome =
  | {
      readonly ok: true;
      readonly restored: DeletedLeagueFacts & {
        readonly logEntryId: string;
        readonly requeued: RequeuedWork;
      };
    }
  | { readonly ok: false; readonly problem: RestoreLeagueProblem };

async function restoreTargetProblem(target: LeagueMakingTarget) {
  const problem = await targetProblem(target);
  if (problem !== undefined) return problem;
  if (await migrationLoginMayRemove(target.login)) return undefined;
  return { kind: 'login', problems: [{ login: 'migration', gaps: ['removal'] }] } as const;
}

/** What would happen. Reads only. */
export async function previewLeagueRestore(
  target: LeagueMakingTarget,
  request: LeagueRemovalRequest,
): Promise<LeagueRestorePreview> {
  const problem = await restoreTargetProblem(target);
  if (problem !== undefined) return { ready: false, problem };
  const leagueId = await leagueHoldingShortName(target.login, request.slug);
  const league = leagueId === undefined ? undefined : await deletedLeague(target.login, leagueId);
  if (league === undefined) return { ready: true, league: undefined };
  const staff = await accountByEmail(target.login, request.staffEmail);
  return { ready: true, league, staffAccountId: staff?.accountId };
}

function reasonOf(error: unknown): string | undefined {
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  return typeof code === 'string' && /^[A-Z0-9_]{2,24}$/.test(code) ? code : undefined;
}

/** Restores the league. Never throws. */
export async function restoreLeague(
  target: LeagueMakingTarget,
  request: LeagueRemovalRequest,
): Promise<RestoreLeagueOutcome> {
  try {
    const problem = await restoreTargetProblem(target);
    if (problem !== undefined) return { ok: false, problem };
    const leagueId = await leagueHoldingShortName(target.login, request.slug);
    const league = leagueId === undefined ? undefined : await deletedLeague(target.login, leagueId);
    if (leagueId === undefined || league === undefined) {
      return { ok: false, problem: { kind: 'not-found' } };
    }
    const staff = await accountByEmail(target.login, request.staffEmail);
    if (staff === undefined) return { ok: false, problem: { kind: 'staff-unknown' } };
    const result = await restoreDeletedLeague(
      { leagueId, accountId: staff.accountId, requestId: `restore-league-${league.slug}` },
      { typedSlug: request.slug },
      {
        transaction: removalTransaction(target.login, [staff.accountId]),
        events: [],
        log: () => {},
        now: () => Date.now(),
      },
    );
    if (result.ok) return { ok: true, restored: { ...league, ...result.value } };
    const { code } = result.error;
    if (code === 'league-not-deleted') return { ok: false, problem: { kind: 'not-deleted' } };
    if (code === 'too-late') return { ok: false, problem: { kind: 'too-late' } };
    if (code === 'league-not-found' || code === 'short-name-differs') {
      return { ok: false, problem: { kind: 'not-found' } };
    }
    return { ok: false, problem: { kind: 'failed', reason: code } };
  } catch (error) {
    const reason = reasonOf(error);
    return {
      ok: false,
      problem: reason === undefined ? { kind: 'failed' } : { kind: 'failed', reason },
    };
  }
}
