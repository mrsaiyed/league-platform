// A source export brought into the made-up database at the web app's start (step 2.260,
// LOCAL_SOURCE_EXPORT): a draft league made as `npm run league:make` makes one (makeLeague),
// then THE SAME transfer `npm run transfer:source --apply` runs into it (step 2.79,
// transferSourceExport). Nothing here is a second transfer: it only chooses the made-up
// league and its owner. Run while the made-up database is still the tables' owner's
// session, as the script's database folder is, before madeUpDatabase hands it to the app's
// login. Made-up data only (T-201): the export's rows go into a database in memory.
//
// The transfer leaves every season it makes a draft season (hidden), as on the hosted
// database, where the owner then opens each one in Admin -> Season settings. So that the
// practice site has something to show, this then does what the owner does there, through
// the same commands (setSeasonRules, updateSeason) as the owner: each season given the rules
// the league was made with (the transfer makes seasons with none, so no table), the export's
// current season running and current, every other one finished (T-812). The league itself stays a draft.
import type { PGlite } from '@electric-sql/pglite';
import type { SeasonRules } from '@srleagues/contracts';
import {
  planNewLeague,
  rebuildStandings,
  setSeasonRules,
  sourceTransferId,
  updateSeason,
  type CommandDeps,
  type LeaguesTx,
  type StandingsTx,
  type SourceData,
} from '@srleagues/core';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import {
  accessStore,
  activityLogStore,
  divisionsStore,
  jobsStore,
  gamesStore,
  leaguesStore,
  scoringSessionsStore,
  standingsStore,
} from '../stores/index.ts';
import { openLeagueMakingTarget } from '../league-making/league-making-target.ts';
import { makeLeague } from '../league-making/make-league.ts';
import { transferSourceExport, type SourceTransferOutcome } from '../transfers/index.ts';
import { seedStaff } from './seed-data.ts';

/** What setSeasonRules and updateSeason need, as the owner's screens give them. */
type SeasonRulesTx = Parameters<typeof setSeasonRules>[2] extends CommandDeps<infer T> ? T : never;

/** The draft league the export goes into, and the made-up owner who sees it (T-811). */
export const transferredLeague = {
  slug: 'practice-transfer',
  name: 'Practice Transfer',
  owner: { email: 'owner@practice-transfer.example.test', displayName: 'Practice Owner' },
} as const;

export type ExportToTransfer = {
  /** What the export reader gave (readSourceExport's data). */
  readonly data: SourceData;
  /** The reader's optional tables the transfer does not bring. */
  readonly waiting: readonly { readonly table: string; readonly rows: number }[];
};

export type TransferIntoDraft =
  | { readonly ok: true; readonly outcome: Extract<SourceTransferOutcome, { ok: true }> }
  | { readonly ok: false; readonly problem: string };

/** Makes the draft league, then transfers the export into it. Never throws for a refusal. */
export async function transferIntoDraftLeague(
  pglite: PGlite,
  work: ExportToTransfer,
): Promise<TransferIntoDraft> {
  const planned = planNewLeague({
    name: transferredLeague.name,
    shortName: transferredLeague.slug,
    sport: 'basketball',
    whoPlays: 'adults',
    city: 'Springfield',
    timeZone: 'America/Chicago',
    contactEmail: transferredLeague.owner.email,
    ownerEmail: transferredLeague.owner.email,
    seasonName: 'First season',
    staffEmail: seedStaff.email,
  });
  if (!planned.ok) return { ok: false, problem: 'league-plan' };
  const opened = await openLeagueMakingTarget({ kind: 'pglite', pglite });
  if (!opened.ok) return { ok: false, problem: opened.problem.kind };
  let made: Awaited<ReturnType<typeof makeLeague>>;
  try {
    made = await makeLeague(opened.target, planned.plan);
  } finally {
    await opened.target.close();
  }
  if (!made.ok) return { ok: false, problem: made.problem.kind };
  const outcome = await transferSourceExport({
    pglite,
    league: transferredLeague.slug,
    actorEmail: transferredLeague.owner.email,
    data: work.data,
    waiting: work.waiting,
    dryRun: false,
  });
  if (!outcome.ok) return { ok: false, problem: outcome.problem };
  const { leagueId, ownerAccountId } = made.made;
  const db = createDatabase({ kind: 'pglite', pglite });
  try {
    const deps: CommandDeps<SeasonRulesTx> = {
      transaction: commandTransaction(db, (scope: LeagueScope) => ({
        jobs: jobsStore(scope),
        leagues: leaguesStore(scope),
        divisions: divisionsStore(scope),
        access: accessStore(scope),
        activity: activityLogStore(scope),
        standings: standingsStore(scope),
        games: gamesStore(scope),
        scoringSessions: scoringSessionsStore(scope),
      })),
      events: [],
      log: () => {},
      now: () => Date.now(),
    };
    // The current season last, so it ends up the current one.
    const seasons = [...work.data.seasons].sort(
      (a, b) => Number(a.isCurrent) - Number(b.isCurrent),
    );
    const versionOf = async (seasonId: string) =>
      (
        await pglite.query<{ version: number }>(
          'select version from seasons where league_id = $1 and id = $2',
          [leagueId, seasonId],
        )
      ).rows[0]?.version;
    // The rules the league was made with (its first season's: the platform's defaults, T-812).
    const rules = (
      await pglite.query<{ rules: SeasonRules }>(
        'select rules from seasons where league_id = $1 and id = $2',
        [leagueId, made.made.seasonId],
      )
    ).rows[0]?.rules;
    if (rules === undefined) return { ok: false, problem: 'no-rules' };
    for (const season of seasons) {
      const seasonId = await sourceTransferId(leagueId, 'season', season.id);
      const ruled = await setSeasonRules(
        { leagueId, accountId: ownerAccountId, requestId: `practice-rules-${season.id}` },
        { seasonId, version: (await versionOf(seasonId)) ?? 0, rules, confirmed: true },
        deps,
      );
      if (!ruled.ok) return { ok: false, problem: `season-rules (${ruled.error.code})` };
      // Its table worked out again under those rules, as Admin -> Standings does.
      const rebuilt = await rebuildStandings(
        { leagueId, accountId: ownerAccountId, requestId: `practice-table-${season.id}` },
        { seasonId },
        deps,
      );
      if (!rebuilt.ok) return { ok: false, problem: `season-table (${rebuilt.error.code})` };
      // A hidden season is opened first; only an open one can be finished (as on the screen).
      const steps = season.isCurrent
        ? [{ status: 'active', current: true } as const]
        : [{ status: 'active' } as const, { status: 'completed' } as const];
      for (const step of steps) {
        const version = await versionOf(seasonId);
        if (version === undefined) return { ok: false, problem: 'season-not-made' };
        const shown = await updateSeason(
          { leagueId, accountId: ownerAccountId, requestId: `practice-transfer-${season.id}` },
          { seasonId, version, ...step },
          deps,
        );
        if (!shown.ok) return { ok: false, problem: `season-not-shown (${shown.error.code})` };
      }
    }
  } finally {
    await db.close();
  }
  return { ok: true, outcome };
}
